// Blade-element propeller with one dynamic-inflow state pair (axial, swirl) per annulus.
// Works from static to windmilling and in oblique flow, so torque, P-factor, side force and
// rotational damping all come out of the same integration.
// Blade planform: generic thin-electric shape, measured geometry averaged from the UIUC
// propeller site (UIUC 2011, AIAA 2011-1255). Section constants tuned on the
// APC-E 10x5, 10x7 and 11x5.5 data of the same site (see tests/reference.mjs).
const CH = [
  [0.15, 0.127],
  [0.25, 0.17],
  [0.35, 0.193],
  [0.45, 0.195],
  [0.55, 0.181],
  [0.65, 0.156],
  [0.75, 0.125],
  [0.85, 0.093],
  [0.95, 0.057],
  [1, 0.035],
]
const chordAt = (x) => {
  for (let i = 1; i < CH.length; i++)
    if (x <= CH[i][0]) {
      const a = CH[i - 1],
        b = CH[i]
      return a[1] + (b[1] - a[1]) * Math.max(0, (x - a[0]) / (b[0] - a[0]))
    }
  return 0.035
}
export const BLADE = {
  a: 6.63,
  a0: -0.0483,
  a1: -0.0295,
  clMax: 1.58,
  c1: 0.024,
  cd0: 0.0253,
  cx: 0.063,
  k: 0.0046,
  twist: 0.0094,
  stall: 0.43,
  clMin: 0.8,
}
const NU = 1.46e-5
const NR = 7,
  NA = 6

export class Propeller {
  constructor({ diameter, pitch, blades = 2, chord = 1 }) {
    this.R = diameter / 2
    this.B = blades
    this.n = NR
    this.r = new Float64Array(NR)
    this.dr = new Float64Array(NR)
    this.c = new Float64Array(NR)
    this.beta = new Float64Array(NR)
    this.vi = new Float64Array(NR)
    this.wt = new Float64Array(NR)
    const r0 = 0.15
    for (let i = 0; i < NR; i++) {
      const x = r0 + ((1 - r0) * (i + 0.5)) / NR
      this.r[i] = x * this.R
      this.dr[i] = ((1 - r0) * this.R) / NR
      this.c[i] = chordAt(x) * this.R * chord
      this.beta[i] = Math.atan(pitch / (2 * Math.PI * this.r[i])) + BLADE.twist
    }
    this.cs = Float64Array.from({ length: NA }, (_, k) => Math.cos(((k + 0.5) * 2 * Math.PI) / NA))
    this.sn = Float64Array.from({ length: NA }, (_, k) => Math.sin(((k + 0.5) * 2 * Math.PI) / NA))
    this.scale = 1 // blade area factor, lowered when broken
    // Outputs in the disc frame: a = shaft forward, 1 and 2 across (1 x 2 = a).
    this.T = 0
    this.Q = 0
    this.F1 = 0
    this.F2 = 0
    this.M1 = 0
    this.M2 = 0
    this.viMean = 0
  }
  reset() {
    this.vi.fill(0)
    this.wt.fill(0)
    this.viMean = 0
  }
  // Va: hub speed along shaft; V1,V2: hub speed across; w1,w2: airframe rates about axes 1,2.
  step(om, Va, V1, V2, w1, w2, rho, dt) {
    let T = 0,
      Q = 0,
      F1 = 0,
      F2 = 0,
      M1 = 0,
      M2 = 0,
      vs = 0,
      as = 0
    const Vp2 = V1 * V1 + V2 * V2,
      B = this.B,
      R = this.R
    for (let i = 0; i < NR; i++) {
      const r = this.r[i],
        c = this.c[i] * this.scale,
        b = this.beta[i]
      const vi = this.vi[i],
        wt = this.wt[i],
        area = 2 * Math.PI * r * this.dr[i]
      let dT = 0,
        dQ = 0,
        sp = 0
      const kk = (0.5 * rho * c * this.dr[i] * B) / NA
      // Section constants drift with the chord Reynolds number (ln Re/60 000, measured range only).
      const lr = Math.max(
        -1.6,
        Math.min(
          1.1,
          0.5 * Math.log((om * r * (om * r) + (Va + vi) * (Va + vi) + 1) * (c / (6e4 * NU)) ** 2),
        ),
      )
      const a0 = BLADE.a0 + BLADE.a1 * lr,
        clMax = BLADE.clMax + BLADE.c1 * lr,
        cd0 = BLADE.cd0 * Math.exp(-BLADE.cx * lr)
      for (let k = 0; k < NA; k++) {
        const cs = this.cs[k],
          sn = this.sn[k]
        // e_r = cs*1 + sn*2 ; e_t = a x e_r = cs*2 - sn*1
        const ax = Va + vi + r * (w1 * sn - w2 * cs)
        const tg = om * r + V2 * cs - V1 * sn - wt
        const V2t = ax * ax + tg * tg,
          V = Math.sqrt(V2t) + 1e-6
        const al = b - Math.atan2(ax, tg)
        const sa = Math.sin(al),
          ca = Math.cos(al)
        const lin = BLADE.a * (al - a0)
        let cl, cd
        const up = lin >= 0,
          e = Math.abs(al - a0 * 0.5) - BLADE.stall
        const x = e < -0.4 ? 1 : 1 / (1 + Math.exp(Math.min(40, e / 0.05)))
        const z = lin / (up ? clMax : BLADE.clMin),
          att = lin / Math.sqrt(Math.sqrt(1 + z * z * z * z))
        const cn = (1.6 * sa) / (0.56 + 0.44 * Math.abs(sa))
        cl = x * att + (1 - x) * cn * ca
        cd = cd0 + x * (BLADE.k * att * att + 0.1 * Math.min(1, Math.abs(lin - att))) + (1 - x) * cn * sa
        const sph = ax / V,
          cph = tg / V,
          qk = kk * V2t
        const t = qk * (cl * cph - cd * sph),
          h = qk * (cl * sph + cd * cph)
        dT += t
        dQ += h
        sp += Math.abs(sph)
        F1 += h * sn
        F2 -= h * cs // in-plane drag along -e_t
        M1 += r * sn * t
        M2 -= r * cs * t // r e_r x (t a)
      }
      T += dT
      Q += dQ * r
      sp = Math.max(sp / NA, 0.02)
      const f = (B * (R - r)) / (2 * r * sp)
      const F = Math.max(0.1, (2 / Math.PI) * Math.acos(Math.exp(-Math.min(f, 30))))
      const Vm = Math.sqrt((Va + vi) * (Va + vi) + Vp2) + 0.05
      const m = 0.85 * R // apparent mass of the disc flow (Pitt & Peters)
      this.vi[i] += (dt * (dT / area / rho - 2 * F * vi * Vm)) / m
      this.wt[i] += (dt * (dQ / area / rho - 2 * F * wt * Vm)) / m
      vs += this.vi[i] * area
      as += area
    }
    this.T = T
    this.Q = Q
    this.F1 = F1
    this.F2 = F2
    this.M1 = M1
    this.M2 = M2
    this.viMean = vs / as
  }
}

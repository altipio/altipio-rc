// Air density, mean wind with ground shear, frozen turbulence field built from random
// solenoidal Fourier modes (Kraichnan 1970) with a -5/3 energy spectrum. Seeded.
export function rng(seed) {
  // mulberry32
  let a = seed | 0 || 1
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const N = 28
export class Atmosphere {
  // Another flying site, with its own ground and its own air. None on the field.
  site = null
  flow = [0, 0, 1]
  constructor({ speed = 0, fromDeg = 0, turbulence = 0, seed = 1, rho = 1.225 } = {}) {
    this.rho = rho
    this.seed = seed
    this.build()
    this.set(speed, fromDeg, turbulence)
  }
  // Wind blows FROM `fromDeg` (0 = north = runway heading 0, 90 = east).
  set(speed, fromDeg, turbulence) {
    this.speed = speed
    this.fromDeg = fromDeg
    this.turb = turbulence
    const a = (fromDeg * Math.PI) / 180
    this.wx = -Math.cos(a) * speed
    this.wy = -Math.sin(a) * speed
    // A single gain preserves k dot u = 0 for every Fourier mode.
    // Normalize the longitudinal standard deviation in the mean wind direction.
    let variance = 0
    for (let i = 0; i < N; i++) {
      const along = this.u[i * 3] * Math.cos(a) + this.u[i * 3 + 1] * Math.sin(a)
      variance += 0.5 * along * along
    }
    this.sigma = (speed * turbulence) / Math.sqrt(variance)
    this.surfaceScale = this.shear(Math.min(this.reference || 2, 2))
  }
  build() {
    const r = rng(this.seed * 7919 + 13),
      L0 = 45,
      L1 = 0.8
    this.k = new Float64Array(N * 3)
    this.u = new Float64Array(N * 3)
    this.ph = new Float64Array(N)
    this.kn = new Float64Array(N)
    this.om = new Float64Array(N)
    this.share = new Float64Array(N)
    let sum = 0
    const amp = []
    for (let i = 0; i < N; i++) {
      const k = ((2 * Math.PI) / L0) * Math.pow(L0 / L1, (i + r()) / N)
      const e = k * Math.pow(k * k + ((2 * Math.PI) / 25) ** 2, -5 / 6)
      amp.push(e)
      sum += e
      const z = 2 * r() - 1,
        t = 2 * Math.PI * r(),
        s = Math.sqrt(1 - z * z),
        d = [s * Math.cos(t), s * Math.sin(t), z]
      const z2 = 2 * r() - 1,
        t2 = 2 * Math.PI * r(),
        s2 = Math.sqrt(1 - z2 * z2),
        q = [s2 * Math.cos(t2), s2 * Math.sin(t2), z2]
      const c = [d[1] * q[2] - d[2] * q[1], d[2] * q[0] - d[0] * q[2], d[0] * q[1] - d[1] * q[0]],
        l = Math.hypot(...c) || 1
      this.kn[i] = k
      this.ph[i] = 2 * Math.PI * r()
      this.om[i] = 0.15 * k * (r() - 0.5)
      for (let j = 0; j < 3; j++) {
        this.k[3 * i + j] = d[j] * k
        this.u[3 * i + j] = c[j] / l
      }
    }
    // Each mode contributes a^2/2 of variance spread over 3 axes.
    for (let i = 0; i < N; i++) {
      this.share[i] = amp[i] / sum
      const a = Math.sqrt((6 * amp[i]) / sum)
      for (let j = 0; j < 3; j++) this.u[3 * i + j] *= a
    }
  }
  // MIL-F-8785C, low altitude: near the ground, air moves up and down about half as much as along the wind.
  upright(h) {
    return Math.min(1, Math.pow(0.177 + 0.0027 * h, 0.4))
  }
  // With no reference height, use uniform flow for isolated benchmarks.
  shear(h) {
    return this.reference ? Math.log1p(Math.max(h, 0) / 0.03) / Math.log1p(this.reference / 0.03) : 1
  }
  // Thermal model (1973): a warm core with sinking air around it. It grows from the ground, like any thermal.
  rising(x, y, h) {
    const { radius, strength } = this.thermal
    const r2 = ((x - this.thermal.x) ** 2 + (y - this.thermal.y) ** 2) / (radius * radius)
    return strength * Math.min(1, h / 25) * Math.exp(-r2) * (1 - r2)
  }
  // Wind velocity (NED) at a NED position and time. The ratio `turb` refers to the specified height.
  at(x, y, z, t, o) {
    const site = this.site && this.flow
    const h = Math.max(site ? -z - this.site.height(x, y) : -z, 0),
      s = this.shear(h)
    if (site) this.site.breeze(x, y, h, site)
    let u = 0,
      v = 0,
      w = 0
    // Eurocode EN 1991-1-4, 4.4: the standard deviation does not change with height, so near the grass
    // gusts are large compared with the slower mean wind; below 2 m both fade together.
    const sg = this.sigma * Math.min(1, s / this.surfaceScale) * (site ? site[2] : 1)
    if (sg > 0) {
      const X = x - this.wx * t,
        Y = y - this.wy * t,
        K = this.k,
        U = this.u
      let free = 0
      for (let i = 0; i < N; i++) {
        const c = Math.cos(
          K[3 * i] * X + K[3 * i + 1] * Y + K[3 * i + 2] * z + this.ph[i] + this.om[i] * this.speed * t,
        )
        const g = Math.min(1, this.kn[i] * h) // the ground blocks vertical motion of large eddies
        u += U[3 * i] * c
        v += U[3 * i + 1] * c
        w += U[3 * i + 2] * c * g
        free += this.share[i] * g * g
      }
      // What the ground already took away counts in the published ratio.
      w *= Math.min(1, this.upright(h) / Math.sqrt(free + 1e-9))
    }
    if (site) {
      // The wind follows the hill: it climbs in front of it and goes down behind.
      o[0] = this.wx * site[0] + u * sg
      o[1] = this.wy * site[0] + v * sg
      o[2] = w * sg - this.speed * site[1]
      return o
    }
    o[0] = this.wx * s + u * sg
    o[1] = this.wy * s + v * sg
    o[2] = w * sg
    if (this.thermal) o[2] -= this.rising(x, y, h)
    return o
  }
}

import { readFileSync as read } from 'node:fs'
import assert from 'node:assert/strict'
import { Simulation } from '../physics/sim.js'
import { polarPoint } from '../physics/analysis.js'

// Independent thin-wing vortex lattice. Each horseshoe is reflected
// symmetrically for incidence, antisymmetrically for roll.
function vlm(b, cr, ct, nc, ns, alpha) {
  // half wing panels cosine toward tip; alpha(eta, xc) antisym or sym (sign s)
  const P = [],
    c = (y) => cr + ((ct - cr) * y) / (b / 2)
  for (let j = 0; j < ns; j++) {
    const y1 = (b / 2) * Math.sin(((j / ns) * Math.PI) / 2),
      y2 = (b / 2) * Math.sin((((j + 1) / ns) * Math.PI) / 2),
      ym = (y1 + y2) / 2
    for (let i = 0; i < nc; i++) {
      const xb = (y) => c(y) * ((i + 0.25) / nc - 0.25)
      P.push({
        y1,
        y2,
        x1: xb(y1),
        x2: xb(y2),
        yc: ym,
        xc: c(ym) * ((i + 0.75) / nc - 0.25),
        f: (i + 0.75) / nc,
      })
    }
  }
  const hs = (x, y, xa, ya, xb, yb) => {
    // downwash of a unit horseshoe, planar
    const r1 = Math.hypot(x - xa, y - ya),
      r2 = Math.hypot(x - xb, y - yb),
      cr_ = (x - xa) * (y - yb) - (x - xb) * (y - ya)
    let w =
      Math.abs(cr_) > 1e-12
        ? (((xb - xa) * (x - xa) + (yb - ya) * (y - ya)) / r1 -
            ((xb - xa) * (x - xb) + (yb - ya) * (y - yb)) / r2) /
          cr_
        : 0
    w += -(1 + (x - xa) / r1) / (y - ya) + (1 + (x - xb) / r2) / (y - yb)
    return w / 4 / Math.PI
  }
  return (sg) => {
    const n = P.length,
      M = [],
      r = []
    for (const p of P) {
      M.push(
        P.map((q) => hs(p.xc, p.yc, q.x1, q.y1, q.x2, q.y2) + sg * hs(p.xc, p.yc, q.x2, -q.y2, q.x1, -q.y1)),
      )
      r.push(-alpha(p.yc / (b / 2), p.f))
    }
    for (let i = 0; i < n; i++) {
      let k = i
      for (let j = i; j < n; j++) if (Math.abs(M[j][i]) > Math.abs(M[k][i])) k = j
      ;[M[i], M[k]] = [M[k], M[i]]
      ;[r[i], r[k]] = [r[k], r[i]]
      for (let j = i + 1; j < n; j++) {
        const f = M[j][i] / M[i][i]
        if (f) {
          for (let l = i; l < n; l++) M[j][l] -= f * M[i][l]
          r[j] -= f * r[i]
        }
      }
    }
    const g = Array(n)
    for (let i = n - 1; i >= 0; i--) {
      let s = r[i]
      for (let l = i + 1; l < n; l++) s -= M[i][l] * g[l]
      g[i] = s / M[i][i]
    }
    const S = (b * (cr + ct)) / 2
    let L = 0,
      R = 0
    P.forEach((p, i) => {
      L += g[i] * (p.y2 - p.y1)
      R += g[i] * (p.y2 - p.y1) * p.yc
    })
    return [(4 * L) / S, (4 * R) / S / b]
  }
}
for (const ar of [4, 6, 8]) {
  const j = JSON.parse(read('avions/alouette.json'))
  const chord = 0.2,
    b = ar * chord
  j.profiles = {
    ideal: {
      thickness: 0.1,
      camber: 0,
      cm0: 0,
      polar: [1e5, 2e5].map((re) => [re, 2 * Math.PI, 0, 3, -3, 40, 0.01, 0, 0]),
    },
  }
  Object.assign(j.wing, {
    profile: 'ideal',
    span: b,
    rootChord: chord,
    tipChord: chord,
    dihedralDeg: 0,
    incidenceDeg: 0,
    twistDeg: 0,
  })
  const s = new Simulation(j).reset()
  s.scale.fill(0, 20)
  s.a.stations = s.a.stations.slice(0, 2).map((q) => ({ ...q, dx: 0, dY: 0, dZ: 0 }))
  s.a.cda = s.a.wet = s.clBetaZ = 0
  const damping = vlm(b, chord, chord, 8, 24, (y) => y)(-1)[1]
  const slope = vlm(b, chord, chord, 8, 24, () => 1)(1)[0]
  const roll = polarPoint(s, 15, 0, { p: 0.2, iters: 500 }).Cl / ((0.2 * b) / 30)
  const lift = (polarPoint(s, 15, 2, { iters: 500 }).CL * 90) / Math.PI
  console.log('AR, reference and actual damping, reference and actual slope', ar, -damping, roll, slope, lift)
  assert(Math.abs(roll / damping + 1) < 0.1 && Math.abs(lift / slope - 1) < 0.06)
}

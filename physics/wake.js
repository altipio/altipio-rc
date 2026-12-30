// The three-quarter chord normal wash sets incidence. The quarter chord
// velocity sets the force direction. Mirroring the vortices adds ground effect.
import { clamp } from './constants.js'
export function buildAIC(state) {
  if (state.a.inducedScale === undefined) {
    state.a.inducedScale = 1
    if (state.a.elevons && !state.a.vortex) state.a.inducedScale = farOverNear(state)
  }
  const n = state.n,
    W = state.normalInfluence,
    Q = state.vectorInfluence,
    d = state.wake,
    R = state.m,
    h = -state.z - state.floor
  const ground = h < 2 * state.a.wing.b
  const g0 = R[6],
    g1 = R[7],
    g2 = R[8] // world "down" in body axes
  const { centres, starts, ends, chords, surfaceIds, normals, chordAxes } = state,
    K = 1 / (4 * Math.PI)
  const passes = ground ? 2 : 1,
    own1 = state.a.inducedScale
  for (let j = 0; j < n; j++) {
    const a = 3 * j,
      cj = surfaceIds[j] >> 1,
      core0 = 0.012 * chords[j] * chords[j]
    let Ax = starts[a],
      Ay = starts[a + 1],
      Az = starts[a + 2],
      Bx = ends[a],
      By = ends[a + 1],
      Bz = ends[a + 2]
    // On its own surface a wake stays in the plane of flight: legs skewed sideways would cut
    // through neighbouring control points and give a flat wing a false dihedral effect.
    let ox = d[0],
      oy = d[1],
      oz = d[2],
      ex = d[0],
      ey = cj === 2 ? d[1] : 0,
      ez = cj === 2 ? 0 : d[2],
      sg = K
    const le = 1 / Math.sqrt(ex * ex + ey * ey + ez * ez)
    ex *= le
    ey *= le
    ez *= le
    for (let pass = 0; pass < passes; pass++) {
      if (pass === 1) {
        // mirror vortex below the ground, opposite strength
        const low = 0.15 * chords[j] // a wing lying in the grass must not meet its own mirror image
        const pa = 2 * Math.max(low, h - (Ax * g0 + Ay * g1 + Az * g2)),
          pb = 2 * Math.max(low, h - (Bx * g0 + By * g1 + Bz * g2))
        Ax += pa * g0
        Ay += pa * g1
        Az += pa * g2
        Bx += pb * g0
        By += pb * g1
        Bz += pb * g2
        const dg = 2 * (ox * g0 + oy * g1 + oz * g2),
          eg = 2 * (ex * g0 + ey * g1 + ez * g2)
        ox -= dg * g0
        oy -= dg * g1
        oz -= dg * g2
        ex -= eg * g0
        ey -= eg * g1
        ez -= eg * g2
        sg = -K
      }
      const lx = Bx - Ax,
        ly = By - Ay,
        lz = Bz - Az,
        l2 = lx * lx + ly * ly + lz * lz
      for (let i = 0; i < n; i++) {
        const b = 3 * i,
          own = surfaceIds[i] >> 1 === cj,
          core = own && pass === 0 ? 1e-8 : core0,
          dx = own ? ex : ox,
          dy = own ? ey : oy,
          dz = own ? ez : oz
        for (let k = 0; k < 2; k++) {
          const back = k === 0 ? 0.5 * chords[i] : 0 // k=0: 3/4-chord point, k=1: 1/4-chord point
          const X = centres[b] - back * chordAxes[b],
            Y = centres[b + 1] - back * chordAxes[b + 1],
            Z = centres[b + 2] - back * chordAxes[b + 2]
          const x1 = X - Ax,
            y1 = Y - Ay,
            z1 = Z - Az,
            x2 = X - Bx,
            y2 = Y - By,
            z2 = Z - Bz
          const r1 = Math.sqrt(x1 * x1 + y1 * y1 + z1 * z1) + 1e-9,
            r2 = Math.sqrt(x2 * x2 + y2 * y2 + z2 * z2) + 1e-9
          let vx = 0,
            vy = 0,
            vz = 0
          if (!(k === 1 && i === j && pass === 0)) {
            // bound filament A -> B
            const cx = y1 * z2 - z1 * y2,
              cy = z1 * x2 - x1 * z2,
              cz = x1 * y2 - y1 * x2
            const f =
              ((lx * x1 + ly * y1 + lz * z1) / r1 - (lx * x2 + ly * y2 + lz * z2) / r2) /
              (cx * cx + cy * cy + cz * cz + core * l2)
            vx = f * cx
            vy = f * cy
            vz = f * cz
          }
          {
            // trailing leg leaving B
            const cx = dy * z2 - dz * y2,
              cy = dz * x2 - dx * z2,
              cz = dx * y2 - dy * x2
            const f = (1 + (x2 * dx + y2 * dy + z2 * dz) / r2) / (cx * cx + cy * cy + cz * cz + core)
            vx += f * cx
            vy += f * cy
            vz += f * cz
          }
          {
            // trailing leg arriving at A
            const cx = dy * z1 - dz * y1,
              cy = dz * x1 - dx * z1,
              cz = dx * y1 - dy * x1
            const f = (1 + (x1 * dx + y1 * dy + z1 * dz) / r1) / (cx * cx + cy * cy + cz * cz + core)
            vx -= f * cx
            vy -= f * cy
            vz -= f * cz
          }
          const e = i * n + j
          if (k === 0) {
            const w = sg * (vx * normals[b] + vy * normals[b + 1] + vz * normals[b + 2])
            if (pass === 0)
              W[e] = i === j ? w + 1 / (Math.PI * chords[i]) : w // the polar already holds its own 2D wash
            else W[e] += w
          } else {
            const f = own && cj === 0 ? sg * own1 : sg
            if (pass === 0) Q[3 * e] = Q[3 * e + 1] = Q[3 * e + 2] = 0
            Q[3 * e] += f * vx
            Q[3 * e + 1] += f * vy
            Q[3 * e + 2] += f * vz
          }
        }
      }
    }
  }
}
// Munk: for a given lift distribution sweep does not change the induced drag, and the far wake gives
// it exactly. On a short, strongly swept wing the wash read at the quarter chord gives less than the
// possible minimum. This is the ratio of the two for an elliptic distribution, from the geometry alone.
function farOverNear(state) {
  const { n, starts, ends, centres, normals, widths, vectorInfluence: Q } = state,
    m = state.a.wingStrips,
    { wake, z } = state
  state.wake = [-1, 0, 0]
  state.z = -1e3
  buildAIC(state)
  state.wake = wake
  state.z = z
  const load = (i) => Math.sqrt(Math.max(0, 1 - ((2 * centres[3 * i + 1]) / state.a.wing.b) ** 2))
  let near = 0,
    far = 0
  for (let i = 0; i < m; i++) {
    const a = 3 * i
    let wash = 0,
      deep = 0
    for (let j = 0; j < m; j++) {
      const e = 3 * (i * n + j),
        g = load(j)
      wash += g * (Q[e] * normals[a] + Q[e + 1] * normals[a + 1] + Q[e + 2] * normals[a + 2])
      for (const [leg, sign] of [[starts, 1], [ends, -1]]) {
        const y = centres[a + 1] - leg[3 * j + 1],
          h = centres[a + 2] - leg[3 * j + 2]
        deep += (sign * g * y) / (4 * Math.PI * (y * y + h * h + 1e-9))
      }
    }
    near += load(i) * widths[i] * wash
    far += load(i) * widths[i] * deep
  }
  return Math.abs(far / near)
}
export function updateWake(state) {
  const U = state.U,
    d = state.wake
  let blown = 0
  for (const { prop } of state.engines) blown += prop.viMean
  let x = -Math.max(U[0], 0) - 3 - 1.2 * Math.max(0, blown / state.engines.length),
    y = -U[1],
    z = -U[2]
  // The sheet sinks with its own downwash (2 CL / pi A), which keeps it closer to the tail.
  let g = 0
  for (let j = 0; j < state.a.wingStrips; j++) g += state.circulation[j] * state.widths[j]
  z += clamp((0.85 * 4 * g) / (Math.PI * state.a.wing.b ** 2), -3, 3)
  const t = Math.hypot(y, z),
    lim = -x
  if (t > lim) {
    y *= lim / t
    z *= lim / t
  }
  const l = Math.hypot(x, y, z)
  d[0] += 0.3 * (x / l - d[0])
  d[1] += 0.3 * (y / l - d[1])
  d[2] += 0.3 * (z / l - d[2])
  buildAIC(state)
}

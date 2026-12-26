import { clamp } from './constants.js'
const OCV = [
  [0, 3.3],
  [0.05, 3.6],
  [0.1, 3.68],
  [0.2, 3.73],
  [0.3, 3.77],
  [0.4, 3.8],
  [0.5, 3.83],
  [0.6, 3.87],
  [0.7, 3.92],
  [0.8, 3.98],
  [0.9, 4.06],
  [1, 4.2],
]
function ocv(s) {
  if (s <= 0) return 3.3
  for (let i = 1; i < OCV.length; i++)
    if (s <= OCV[i][0]) {
      const a = OCV[i - 1],
        b = OCV[i]
      return a[1] + ((b[1] - a[1]) * (s - a[0])) / (b[0] - a[0])
    }
  return 4.2
}
export function propulsion(state, dt, U, frozen) {
  const p = state.a.prop,
    a = p.a,
    e1 = p.e1,
    e2 = p.e2,
    r = p.r,
    w = state.rates,
    P = state.prop
  const ux = U[0] + w[1] * r[2] - w[2] * r[1],
    uy = U[1] + w[2] * r[0] - w[0] * r[2],
    uz = U[2] + w[0] * r[1] - w[1] * r[0]
  const Va = ux * a[0] + uy * a[1] + uz * a[2],
    V1 = ux * e1[0] + uy * e1[1] + uz * e1[2],
    V2 = ux * e2[0] + uy * e2[1] + uz * e2[2]
  if (state.damage.prop || (p.folding && state.throttle < 0.001 && state.omega < 45)) {
    state.limited = state.overload = false
    P.reset()
    P.T = P.Q = P.F1 = P.F2 = P.M1 = P.M2 = 0
    state.omega = state.amps = state.angularAcceleration = state.wakeVi = 0
    return
  }
  P.step(
    state.omega,
    Va,
    V1,
    V2,
    w[0] * e1[0] + w[1] * e1[1] + w[2] * e1[2],
    w[0] * e2[0] + w[1] * e2[1] + w[2] * e2[2],
    state.atm.rho,
    dt,
  )
  if (!frozen) {
    let duty = state.charge > 0.01 && !state.damage.prop ? state.throttle : 0,
      emf = state.omega * p.kt,
      voc = ocv(state.charge) * p.cells
    let I = 0
    if (duty > 0.02) I = Math.max(0, (duty * voc - emf) / (p.Rm + p.Resc + duty * duty * p.Rb))
    else if (state.brake) I = -emf / (p.Rm + p.Resc)
    // A controller limiting battery current reduces PWM duty. Solve
    // (Voc - Imax Rb) d² - emf d - Imax (Rm + Resc) = 0 at the limit.
    const limit = state.limitAmps
    state.limited = limit > 0 && duty * I > limit
    if (state.limited) {
      const available = voc - limit * p.Rb
      duty = (emf + Math.sqrt(emf * emf + 4 * available * limit * (p.Rm + p.Resc))) / (2 * available)
      I = limit / duty
    }
    state.amps = Math.max(0, duty * I)
    state.overload = p.ratedAmps > 0 && state.amps > p.ratedAmps + 1e-6
    if (state.overload || state.limited) state.alertUntil = state.time + 0.65
    if (state.overload || state.limited) state.alertAmps = state.amps
    state.voltage = voc - state.amps * p.Rb
    state.charge = Math.max(0, state.charge - (state.amps * dt) / p.cap)
    let q = I * p.kt
    // Catalogue no-load current is quoted at 10 V. Its torque is about half hysteresis and bearings
    // (constant), half eddy currents (proportional to speed): classical loss formula, 0.2 mm sheets, 14 poles.
    const fr = p.I0 * p.kt * (0.5 + (0.5 * Math.abs(emf)) / 10)
    const before = state.omega
    let acc = (q - P.Q) / p.J,
      rates = state.omega + acc * dt // blades first, then dry friction
    rates = rates > 0 ? Math.max(0, rates - (fr / p.J) * dt) : Math.min(0, rates + (fr / p.J) * dt)
    rates = Math.max(0, rates)
    state.omega = rates
    state.angularAcceleration = (rates - before) / dt
  }
  state.slip.Va = Va
  state.slip.V1 = V1
  state.slip.V2 = V2
  const k = Math.min(1, (dt * Math.max(4, Math.abs(Va) + 2 * P.viMean)) / 0.6)
  state.wakeVi += (P.viMean - state.wakeVi) * k
}
// The propeller and the sampling point share a rigid body frame.
export function jetStation(p, r) {
  const x = r[0] - p.r[0],
    y = r[1] - p.r[1],
    z = r[2] - p.r[2]
  const along = (v) => x * v[0] + y * v[1] + z * v[2]
  const d = -along(p.a)
  return {
    d,
    far: d > 2.5 * p.R,
    dev: 1 + d / Math.sqrt(d * d + p.R * p.R),
    edge: 0.12 * p.R + 0.08 * d,
    lateral: along(p.e1),
    vertical: along(p.e2),
  }
}
export function jet(state, station, o) {
  const p = state.a.prop,
    P = state.prop,
    a = p.a,
    R = p.R,
    s = state.slip
  const { d, far, dev, edge } = station
  o[0] = o[1] = o[2] = 0
  const vm = far ? state.wakeVi : P.viMean
  if (d <= 0 || Math.abs(vm) < 0.02) return 0
  const conv = Math.max(1, s.Va + 1.6 * vm)
  if (s.Va + vm < 0.5) return 0
  const Rs = R * Math.sqrt(clamp((s.Va + vm) / (s.Va + vm * dev), 0.5, 1.6))
  const c1 = (-s.V1 * d) / conv,
    c2 = (-s.V2 * d) / conv
  const y1 = station.lateral - c1,
    y2 = station.vertical - c2
  const q = Math.sqrt(y1 * y1 + y2 * y2)
  const cover = clamp((Rs - q) / (2 * edge) + 0.5, 0, 1)
  if (cover === 0) return 0
  const f = clamp(((q / Rs - 0.15) / 0.85) * P.n - 0.5, 0, P.n - 1.001),
    i = f | 0,
    t = f - i
  const ratio = far && Math.abs(P.viMean) > 0.05 ? clamp(state.wakeVi / P.viMean, -2, 2) : 1
  const va = (P.vi[i] * (1 - t) + P.vi[i + 1] * t) * ratio * dev * cover
  // The wing and fuselage straighten part of the swirl before it reaches the tail.
  const vt =
    (P.wt[i] * (1 - t) + P.wt[i + 1] * t) *
    ratio *
    Math.min(1, q / (0.2 * R)) *
    (R / Rs) *
    cover *
    (far ? 0.6 : 1)
  const iq = 1 / (q + 1e-6),
    t1 = -y2 * iq * vt,
    t2 = y1 * iq * vt
  for (let k = 0; k < 3; k++) o[k] = -a[k] * va + p.e1[k] * t1 + p.e2[k] * t2
  return cover
}

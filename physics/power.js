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
// One damage entry for each propeller. The first keeps the name used by every older log.
export const propKey = (i) => (i ? 'prop' + (i + 1) : 'prop')

// Every motor has its own controller. They share the battery: the current of one lowers the
// voltage of the other, through the value of the step before.
export function propulsion(state, dt, U, frozen) {
  const { engines } = state,
    { props } = state.a
  const total = state.amps
  let alive = false
  for (let i = 0; i < engines.length; i++)
    alive = turn(state, engines[i], props[i], !!state.damage[propKey(i)], total - engines[i].amps, dt, U, frozen) || alive
  let amps = 0,
    peak = 0,
    limited = false
  for (const engine of engines) {
    amps += engine.amps
    peak = Math.max(peak, engine.amps)
    limited ||= engine.limited
  }
  state.amps = amps
  state.limited = limited
  if (!alive) state.overload = false
  if (frozen || !alive) return
  const p = state.a.prop
  // Ratings are those of one motor and its controller.
  state.overload = p.ratedAmps > 0 && peak > p.ratedAmps + 1e-6
  if (state.overload || state.limited) {
    state.alertUntil = state.time + 0.65
    state.alertAmps = peak
  }
  state.voltage = ocv(state.charge) * p.cells - amps * p.Rb
  state.charge = Math.max(0, state.charge - (amps * dt) / p.cap)
}
// Returns false once the propeller has gone or is folded.
function turn(state, engine, p, broken, others, dt, U, frozen) {
  const a = p.a,
    e1 = p.e1,
    e2 = p.e2,
    r = p.r,
    // The frame of a left-hand propeller is the mirror image of the usual one. Speeds and forces
    // follow the frame, rotations and moments also change sign.
    s = p.spin,
    w = state.rates,
    P = engine.prop
  const ux = U[0] + w[1] * r[2] - w[2] * r[1],
    uy = U[1] + w[2] * r[0] - w[0] * r[2],
    uz = U[2] + w[0] * r[1] - w[1] * r[0]
  const Va = ux * a[0] + uy * a[1] + uz * a[2],
    V1 = ux * e1[0] + uy * e1[1] + uz * e1[2],
    V2 = ux * e2[0] + uy * e2[1] + uz * e2[2]
  if (broken || (p.folding && state.throttle < 0.001 && engine.omega < 45)) {
    P.reset()
    P.T = P.Q = P.F1 = P.F2 = P.M1 = P.M2 = 0
    engine.omega = engine.amps = engine.angularAcceleration = engine.wakeVi = 0
    engine.limited = false
    return false
  }
  const w1 = s * (w[0] * e1[0] + w[1] * e1[1] + w[2] * e1[2]),
    w2 = s * (w[0] * e2[0] + w[1] * e2[1] + w[2] * e2[2])
  // The air crosses a small disc in less than one step.
  for (let i = 0; i < p.substeps; i++) P.step(engine.omega, Va, V1, V2, w1, w2, state.atm.rho, dt / p.substeps)
  if (!frozen) {
    // A controller gives the motor more than the stick asks between the two ends. Benches of three
    // makers keep 31, 37 and 43 % of the thrust at half throttle, a plain proportion 30 %.
    let duty = state.charge > 0.01 ? state.throttle ** p.curve : 0,
      emf = engine.omega * p.kt,
      voc = ocv(state.charge) * p.cells - others * p.Rb
    let I = 0
    if (duty > 0.02) I = Math.max(0, (duty * voc - emf) / (p.Rm + p.Resc + duty * duty * p.Rb))
    else if (state.brake) I = -emf / (p.Rm + p.Resc)
    // A controller limiting battery current reduces PWM duty. Solve
    // (Voc - Imax Rb) d² - emf d - Imax (Rm + Resc) = 0 at the limit.
    const limit = state.limitAmps
    engine.limited = limit > 0 && duty * I > limit
    if (engine.limited) {
      const available = voc - limit * p.Rb
      duty = (emf + Math.sqrt(emf * emf + 4 * available * limit * (p.Rm + p.Resc))) / (2 * available)
      I = limit / duty
    }
    engine.amps = Math.max(0, duty * I)
    let q = I * p.kt
    // Catalogue no-load current is quoted at 10 V. Its torque is about half hysteresis and bearings
    // (constant), half eddy currents (proportional to speed): classical loss formula, 0.2 mm sheets, 14 poles.
    const fr = p.I0 * p.kt * (0.5 + (0.5 * Math.abs(emf)) / 10)
    const before = engine.omega
    let acc = (q - P.Q) / p.J,
      rates = engine.omega + acc * dt // blades first, then dry friction
    rates = rates > 0 ? Math.max(0, rates - (fr / p.J) * dt) : Math.min(0, rates + (fr / p.J) * dt)
    rates = Math.max(0, rates)
    engine.omega = rates
    engine.angularAcceleration = (rates - before) / dt
  }
  engine.Va = Va
  engine.V1 = V1
  engine.V2 = V2
  const k = Math.min(1, (dt * Math.max(4, Math.abs(Va) + 2 * P.viMean)) / 0.6)
  engine.wakeVi += (P.viMean - engine.wakeVi) * k
  return true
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
// Air blown by every propeller at one point of the aircraft.
export function jet(state, stations, o) {
  o[0] = o[1] = o[2] = 0
  for (let i = 0; i < stations.length; i++) blow(state.a.props[i], state.engines[i], stations[i], o)
}
function blow(p, engine, station, o) {
  const P = engine.prop,
    a = p.a,
    R = p.R
  const { d, far, dev, edge } = station
  const vm = far ? engine.wakeVi : P.viMean
  if (d <= 0 || Math.abs(vm) < 0.02) return
  const conv = Math.max(1, engine.Va + 1.6 * vm)
  if (engine.Va + vm < 0.5) return
  const Rs = R * Math.sqrt(clamp((engine.Va + vm) / (engine.Va + vm * dev), 0.5, 1.6))
  const c1 = (-engine.V1 * d) / conv,
    c2 = (-engine.V2 * d) / conv
  const y1 = station.lateral - c1,
    y2 = station.vertical - c2
  const q = Math.sqrt(y1 * y1 + y2 * y2)
  const cover = clamp((Rs - q) / (2 * edge) + 0.5, 0, 1)
  if (cover === 0) return
  const f = clamp(((q / Rs - 0.15) / 0.85) * P.n - 0.5, 0, P.n - 1.001),
    i = f | 0,
    t = f - i
  const ratio = far && Math.abs(P.viMean) > 0.05 ? clamp(engine.wakeVi / P.viMean, -2, 2) : 1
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
  for (let k = 0; k < 3; k++) o[k] += -a[k] * va + p.e1[k] * t1 + p.e2[k] * t2
}

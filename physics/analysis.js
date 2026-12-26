// Handbook quantities computed with the very same solver used in flight.
import { Simulation } from './sim.js'
import { g as G } from './constants.js'
const D = Math.PI / 180

// Aerodynamic state at fixed attitude, engine off: converge circulation, return coefficients.
export function polarPoint(
  sim,
  V,
  alphaDeg,
  {
    elevator = 0,
    altitude = 200,
    q = 0,
    betaDeg = 0,
    p = 0,
    aileron = 0,
    rudder = 0,
    flaps = 0,
    iters = 260,
  } = {},
) {
  const a = alphaDeg * D,
    b = betaDeg * D
  sim.atm.set(0, 0, 0)
  sim.setAttitude(0, 0, 0)
  sim.x = sim.y = 0
  sim.z = -altitude
  sim.vel.set([V * Math.cos(a) * Math.cos(b), V * Math.sin(b), V * Math.sin(a) * Math.cos(b)])
  sim.rates.set([p, q, 0])
  sim.omega = 0
  for (const { prop } of sim.engines) {
    prop.scale = 0
    prop.reset()
    prop.viMean = 0
  }
  sim.throttle = 0
  sim.controls = { throttle: 0, aileron: 0, elevator, rudder: 0, flaps }
  sim.servo = { aileron, elevator: elevator + sim.a.trim.elevator, rudder, flaps }
  sim.windAtCG.fill(0)
  sim.windGradientX.fill(0)
  sim.windGradientY.fill(0)
  sim.wakeVi = 0
  sim.U.set(sim.vel)
  sim.updateWake()
  const n = [0, 0, 0, 0, 0, 0]
  const avg = 60
  for (let i = 0; i < iters; i++) {
    sim.forces(true)
    if (i % 20 === 19 && i < iters - avg) sim.updateWake()
    if (i >= iters - avg) {
      for (let k = 0; k < 3; k++) {
        n[k] += sim.aeroF[k] / avg
        n[k + 3] += sim.aeroM[k] / avg
      }
    }
  }
  const qS = 0.5 * sim.atm.rho * V * V * sim.a.wing.S,
    w = sim.a.wing
  return {
    CL: (n[0] * Math.sin(a) - n[2] * Math.cos(a)) / qS,
    CD: -(n[0] * Math.cos(a) * Math.cos(b) + n[1] * Math.sin(b) + n[2] * Math.sin(a) * Math.cos(b)) / qS,
    Cm: n[4] / qS / w.mac,
    Cl: n[3] / qS / w.b,
    Cn: n[5] / qS / w.b,
    CY: n[1] / qS,
    stall: sim.separation,
  }
}

// Lift = weight and no pitching moment at speed V: incidence and elevator stick, motor off.
export function trimAt(sim, V) {
  const ac = sim.a,
    S = ac.wing.S,
    rho = 1.225,
    at = (V, a, o) => polarPoint(sim, V, a, o),
    W = ac.mass * G
  const need = W / (0.5 * rho * V * V * S)
  let a = 2,
    e = 0,
    r
  for (let k = 0; k < 9; k++) {
    r = at(V, a, { elevator: e, iters: 180 })
    const ra = at(V, a + 0.5, { elevator: e, iters: 180 }),
      re = at(V, a, { elevator: e + 0.05, iters: 180 })
    const J = [(ra.CL - r.CL) / 0.5, (re.CL - r.CL) / 0.05, (ra.Cm - r.Cm) / 0.5, (re.Cm - r.Cm) / 0.05],
      det = J[0] * J[3] - J[1] * J[2]
    const f = need - r.CL,
      g = -r.Cm
    if (Math.abs(f) < 2e-3 && Math.abs(g) < 1e-3) break
    a += Math.max(-3, Math.min(3, (f * J[3] - g * J[1]) / det))
    e += Math.max(-0.4, Math.min(0.4, (J[0] * g - J[2] * f) / det))
  }
  return {
    V,
    alpha: a,
    elevator: e,
    LD: r.CL / r.CD,
    CL: r.CL,
    CD: r.CD,
    ok: Math.abs(need - r.CL) < 0.02 && Math.abs(r.Cm) < 0.01,
  }
}

// Use the complete lifting surfaces and tail at zero power. Cache the
// clean reference per configuration for the log, workshop and approach.
const stallCache = new Map()
export function stallPoint(json, computed) {
  const key = JSON.stringify(json)
  if (computed) stallCache.set(key, computed)
  if (stallCache.has(key)) return stallCache.get(key)
  const sim = new Simulation(json).reset({ altitude: 200 })
  const ref = Math.sqrt((2 * sim.a.mass * G) / (sim.atm.rho * sim.a.wing.S))
  let clMax = 0,
    aMax = 0
  const sample = (a) => {
    const { CL } = polarPoint(sim, ref, a, { iters: 200 })
    if (CL > clMax) {
      clMax = CL
      aMax = a
    }
  }
  for (let a = 6; a <= 18; a++) sample(a)
  // A wing of low aspect ratio stalls later.
  if (sim.a.wing.AR < 4) for (let a = 19; aMax === a - 1 && a <= 32; a++) sample(a)
  const peak = aMax
  sample(peak - 0.5)
  sample(peak + 0.5)
  const result = { clMax, aMax, Vs: ref / Math.sqrt(clMax) }
  if (stallCache.size >= 24) stallCache.clear()
  stallCache.set(key, result)
  return result
}

// quick: coarser sweep for the workshop screen, same solver.
export function analyse(json, quick = false) {
  const sim = new Simulation(json).reset(),
    ac = sim.a,
    W = ac.mass * G,
    S = ac.wing.S,
    rho = 1.225
  const at = (V, a, o) => polarPoint(sim, V, a, o)
  const Vref = Math.sqrt((2 * W) / (rho * S * 0.5))
  // Neutral point from dCm/dCL at the CG.
  const a1 = at(Vref, 1),
    a2 = at(Vref, 4)
  const sm = -(a2.Cm - a1.Cm) / (a2.CL - a1.CL)
  const cgPct = ((ac.xcg - ac.wing.xLe) / ac.wing.mac) * 100
  // Trimmed polar: elevator found for each lift, drag then read.
  const trim = (V) => trimAt(sim, V)
  const { clMax, aMax, Vs } = stallPoint(json)
  const polar = []
  let best = { LD: 0 }
  for (const f of quick ? [1.25, 1.45] : [1.15, 1.3, 1.5, 1.75, 2.0, 2.4]) {
    const p = trim(Vs * f)
    if (p.ok) {
      polar.push(p)
      if (p.LD > best.LD) best = p
    }
  }
  // Same glide with the motor off and the propeller turning in the wind.
  let glide = 0
  if (best.V) {
    const g = new Simulation(json)
    g.reset({ altitude: 100, speed: best.V })
    for (let i = 0; i < (quick ? 1500 : 3000); i++) {
      g.vel.set([best.V, 0, 0])
      g.rates.fill(0)
      g.forces()
    }
    glide = W / (W / best.LD - g.thrust)
  }
  // Static thrust with battery sag.
  const s2 = new Simulation(json)
  s2.reset({ altitude: 50 })
  s2.controls.throttle = 1
  for (let i = 0; i < (quick ? 900 : 1500); i++) {
    s2.vel.fill(0)
    s2.rates.fill(0)
    s2.forces()
  }
  return {
    name: json.name,
    mass: ac.mass,
    S,
    AR: ac.wing.AR,
    mac: ac.wing.mac,
    loading: (ac.mass * 10) / S,
    cgPct,
    neutralPct: cgPct + sm * 100,
    staticMargin: sm * 100,
    clMax,
    alphaStall: aMax,
    Vs,
    clAlpha: (a2.CL - a1.CL) / (3 * D),
    best,
    glide,
    polar,
    thrust: s2.thrust,
    tw: s2.thrust / W,
    amps: s2.amps,
    // The most loaded motor, to compare with its rating.
    motorAmps: Math.max(...s2.engines.map((e) => e.amps)),
    volts: s2.voltage,
    rpm: (s2.omega * 30) / Math.PI,
    inertia: ac.I,
    batteryShift: ac.batteryShift,
    xcg: ac.xcg,
  }
}

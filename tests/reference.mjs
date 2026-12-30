import { readFileSync as read } from 'node:fs'
import assert from 'node:assert/strict'
import { create, step, rho, dt } from '../physics/flight.mjs'
import { Propeller } from '../physics/propeller.js'
import { Atmosphere } from '../physics/atmosphere.js'
import { Simulation } from '../physics/sim.js'
import { analyse, polarPoint } from '../physics/analysis.js'
const school = JSON.parse(read('avions/alouette.json'))
const near = (x, y, tol = 1e-8) => assert(Math.abs(x - y) < tol, x + ' vs ' + y)
const s = create(school)
const z = s.z
for (let i = 0; i < 100; i++) step(s)
console.log('Settled gear displacement (m)', s.z - z)
near(s.z, z, 1e-6)
const launch = { altitude: 60, speed: 13, pitchDeg: 3 }
function first() {
  s.reset(launch)
  s.step()
  return [...s.F, ...s.moments]
}
const initial = first()
s.reset({ ...launch, pitchDeg: 35 })
for (let i = 0; i < 100; i++) s.step()
assert.deepEqual(first(), initial)
for (const v of [0, 0.001]) {
  const x = create(school, { altitude: 60, speed: v }, { speed: 3 })
  near(x.vx, v - 3)
  near(x.speed, v)
}
for (const angle of [0, 38, 90]) {
  const wind = new Atmosphere({ speed: 3, fromDeg: angle, turbulence: 0.15 })
  wind.reference = 2
  wind.set(3, angle, 0.15)
  near(3 * wind.shear(10), 4.14, 0.02)
  let sum = 0,
    squares = 0,
    w = []
  for (let i = 0; i < wind.k.length; i += 3)
    near(wind.k[i] * wind.u[i] + wind.k[i + 1] * wind.u[i + 1] + wind.k[i + 2] * wind.u[i + 2], 0)
  for (let i = 0; i < 20000; i++) {
    wind.at(i * 0.9, (i % 97) * 31, -2, 0, w)
    const longitudinal = (wind.wx * w[0] + wind.wy * w[1]) / 9
    sum += longitudinal
    squares += longitudinal ** 2
  }
  const ratio = Math.sqrt(squares / 20000 - (sum / 20000) ** 2)
  console.log('Turbulence, degrees / ratio', angle, ratio)
  near(ratio, 0.15, 0.006)
}
const staticRun = (limit) => {
  const j = structuredClone(school)
  j.propulsion.limitAmps = limit
  j.propulsion.ratedAmps = 16
  const x = create(j, { altitude: 50 })
  x.controls.throttle = 1
  for (let i = 0; i < 2000; i++) {
    x.forces()
    if (i === 0) assert.equal(x.throttle, 1)
    if (limit) assert(x.amps <= limit + 1e-6)
  }
  console.log('Static, limit / battery A / N', limit, x.amps, x.thrust)
  assert(x.alertUntil > 0)
  return x
}
const full = staticRun(0),
  reduced = staticRun(15)
assert(full.overload && !reduced.overload && reduced.limited && full.thrust > reduced.thrust)
near(reduced.amps, 15)
for (const brake of [false, true]) {
  const x = create(school, { altitude: 100, speed: 14 })
  x.brake = brake
  for (let i = 0; i < 4000; i++) x.forces()
  console.log('Windmill, brake / rpm / N', brake, (x.omega * 30) / Math.PI, x.thrust)
  assert(x.thrust < 0 && (brake ? x.omega < 50 : x.omega > 100))
}
// Spot measurements, not tuning curves. D and pitch in inches, rpm, J, CT and CP.
// UIUC Propeller Database, thin electric series, volumes 1 and 4.
let et = 0,
  ep = 0
for (const [diameter, pitch, rpm, J, ct, cp] of [
  [10, 5, 5000, 0.329, 0.0528, 0.0314],
  [10, 7, 6500, 0.376, 0.0887, 0.0536],
  [11, 5.5, 3010, 0.356, 0.0372, 0.0235],
  [11, 8, 6000, 0.308, 0.0963, 0.0531],
  [13, 6.5, 7000, 0.294, 0.0782, 0.0352],
  [13, 6.5, 3030, 0.359, 0.0438, 0.0246],
  [11, 7, 5988, 0.309, 0.0897, 0.048],
  [12, 6, 5007, 0.4, 0.0427, 0.0245],
]) {
  const D = 0.0254 * diameter,
    n = rpm / 60
  const p = new Propeller({ diameter: D, pitch: pitch * 0.0254 })
  for (let i = 0; i < 1500; i++) p.step(n * 2 * Math.PI, J * n * D, 0, 0, 0, 0, rho, 0.0005)
  et += (p.T / (rho * n * n * D ** 4) - ct) ** 2
  ep += ((2 * Math.PI * p.Q) / (rho * n * n * D ** 5) - cp) ** 2
}
console.log('Eight series CT/CP RMS', Math.sqrt(et / 8), Math.sqrt(ep / 8))
assert(Math.sqrt(et / 8) < 0.012 && Math.sqrt(ep / 8) < 0.007)
const prop = new Propeller({ diameter: 0.305, pitch: 0.152 })
let worst = -Infinity
for (let v = 0; v <= 40; v += 4)
  for (let w = 100; w <= 1300; w += 100) {
    prop.reset()
    for (let i = 0; i < 400; i++) prop.step(w, v, 0, 0, 0, 0, rho, dt)
    worst = Math.max(worst, prop.T * v - prop.Q * w)
  }
console.log('Largest propulsive power surplus, W', worst)
assert(worst < 0)

for (const name of ['alouette', 'fleche', 'sillage']) {
  const model = JSON.parse(read('avions/' + name + '.json'))
  const limit = model.propulsion.limitAmps
  assert(limit > 0)
  for (const setting of [0, limit]) {
    model.propulsion.limitAmps = setting
    const test = create(model, { altitude: 100, speed: 12 })
    let peak = 0,
      roll = 0
    for (let i = 0; i < 200; i++) {
      step(test, { throttle: 1 })
      peak = Math.max(peak, test.amps)
      roll = Math.max(roll, (Math.abs(test.p) * 180) / Math.PI)
    }
    console.log(name, 'limit, peak current, roll rate', setting, peak, roll)
    if (setting) assert(peak <= limit + 1e-6 && peak > 0)
    else assert(peak > limit)
  }
}
// Near the ground the air moves up and down about half as much as along the wind (MIL-F-8785C, low altitude).
for (const [h, low, high] of [[1, 0.42, 0.58], [2, 0.44, 0.58], [6, 0.45, 0.62], [20, 0.5, 0.66], [80, 0.62, 0.8]]) {
  const sum = [0, 0]
  for (let seed = 1; seed <= 40; seed++) {
    const wind = new Atmosphere({ seed }), out = [0, 0, 0]
    wind.reference = 2
    wind.set(5, 0, 0.15)
    const mean = -5 * wind.shear(h)
    for (let i = 0; i < 300; i++) {
      wind.at(i * 3.7, i * 1.3, -h, i * 2, out)
      sum[0] += (out[0] - mean) ** 2
      sum[1] += out[2] ** 2
    }
  }
  const ratio = Math.sqrt(sum[1] / sum[0])
  console.log('Vertical over longitudinal gusts at', h, 'm:', ratio.toFixed(2))
  assert(ratio > low && ratio < high, `${h} m: ${ratio}`)
}
// A flying wing has no tailplane to damp its pitching: the sections do it themselves.
{
  const wing = new Simulation(JSON.parse(read('avions/raie.json'))).reset({ altitude: 200 }), rate = 0.6, speed = 15
  const cm = (q) => polarPoint(wing, speed, 3, { q }).Cm
  const damping = (cm(rate) - cm(0)) / ((rate * wing.a.wing.mac) / 2 / speed)
  console.log('Pitch damping of the flying wing', damping.toFixed(2))
  assert(damping < -0.8 && damping > -2)
  // Munk: no planar wing does better than the elliptic one. Below the possible induced drag this was 11.2.
  const { LD } = analyse(wing.a.json).best
  console.log('Best glide of the flying wing', LD.toFixed(1))
  assert(LD > 9.7 && LD < 10.8)
}
// The inflow of a small propeller in fast flight settles: no ringing from one step to the next.
for (const name of ['etincelle', 'raie', 'mesange']) {
  const s = new Simulation(JSON.parse(read('avions/' + name + '.json'))).reset({ altitude: 200 })
  const { substeps, R } = s.a.prop, blades = s.engines[0].prop, seen = []
  for (let i = 0; i < 2000; i++) {
    for (let k = 0; k < substeps; k++) blades.step((2600 * 0.076) / R, 70, 1, 0, 0, 0, 1.225, 0.001 / substeps)
    if (i > 1900) seen.push(blades.Q)
  }
  const ripple = (Math.max(...seen) - Math.min(...seen)) / Math.abs(seen[0])
  console.log('Ripple of the propeller torque at 70 m/s', name, ripple.toFixed(4))
  assert(ripple < 0.001, name + ' ' + ripple)
}
// The steps of the flight add no drag of their own: a level pass at full throttle keeps the
// drag that the settled lifting line gives at the same speed and incidence.
for (const [name, least] of [['fleche', 33.5], ['sillage', 25.6], ['alouette', 22.5]]) {
  const s = create(JSON.parse(read('avions/' + name + '.json')), { altitude: 100, speed: 18, pitchDeg: 2 })
  const hold = (x, a) => Math.max(-a, Math.min(a, x))
  let lean = 0,
    height = 0
  while (s.time < 12) {
    const climb = -s.vz
    height = -s.z - 100
    lean += hold(-0.02 * height - 0.05 * climb, 0.2) * dt
    const pitch = Math.asin(hold(-s.m[6], 1)),
      bank = Math.atan2(s.m[7], s.m[8])
    const want = hold(-0.15 * height - 0.25 * climb, 0.3) + lean
    step(s, {
      throttle: 1,
      elevator: hold(1.5 * (want - pitch) - 0.12 * s.q, 1),
      aileron: hold(-1.2 * bank - 0.1 * s.p, 0.6),
      rudder: hold(s.beta, 0.4),
    })
  }
  console.log('Level speed at full throttle', name, s.speed.toFixed(1), 'm/s, height kept within', Math.abs(height).toFixed(1), 'm')
  assert(s.speed > least && Math.abs(height) < 1)
}

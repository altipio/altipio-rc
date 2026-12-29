// Fixed gear, three flap settings and a high thrust line on the school aircraft.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { analyse, polarPoint } from '../physics/analysis.js'
import { clamp, create, ready, step, angles, dt, rad, restPitch, evaluate } from '../physics/flight.mjs'
import { Hands, handling } from '../physics/navigator.mjs'
import { propulsion } from '../physics/power.js'
import { Simulation } from '../physics/sim.js'
import { approach } from '../physics/approach.mjs'
import { begin, Session } from '../src/session.js'

const load = (name) => JSON.parse(readFileSync(new URL('../avions/' + name + '.json', import.meta.url)))
const model = load('loriot')
const { mass, xcg, amps } = analyse(model, true)
assert(Math.abs(mass - 0.878) < 0.005 && Math.abs(xcg - 0.334) < 0.002)
assert(amps <= model.propulsion.ratedAmps)
// A comparable 1400 Kv / 8 x 4 bench at 12 V gives 9.12 N at 12020 rpm.
// Compare with the axial inflow used by the propeller tables, at full charge.
for (const [speed, reference] of [[0, 9.12], [12, 6.14], [16, 5]]) {
  const s = create(model, { altitude: 20 })
  const axis = s.a.prop
  assert(Math.abs(-axis.r[2] - 0.12) < 0.003)
  const flow = axis.a.map(x => speed * x)
  s.throttle = 1
  for (let i = 0; i < 2 / dt; i++) {
    s.charge = 1
    propulsion(s, dt, flow, false)
    assert(s.amps <= 20 + 1e-6)
  }
  const thrust = s.engines[0].prop.T, rpm = s.omega * 30 / Math.PI
  console.log('Axial speed, thrust, rpm, A', speed, thrust, rpm, s.amps)
  assert(Math.abs(thrust / reference - 1) < 0.07)
  if (!speed) assert(Math.abs(rpm - 12020) < 500 && Math.abs(s.amps - 16.4) < 1)
}
assert(ready(load('mesange')).held)
const habits = handling(model)
const state = begin({ model, habits, demo: true, field: 'vinon' })
const [caster, ...mains] = model.gear.wheels
assert(!state.held && state.a.gear.tailwheel && state.a.gear.steer === caster.steerDeg)
assert(caster.radius > 0 && caster.x > xcg && caster.steerDeg > 0)
assert(mains.length === 2 && mains.every(w => w.x < xcg && w.radius > 0))
assert(angles(state)[1] / rad > 7 && angles(state)[1] / rad < 8)
const flight = new Session(state, true, habits)
let height = 0, touched = false, tailDown = false, level = false
for (let i = 0; i < 1800 && !flight.recorder.done; i++) {
  flight.advance(0.05, {}, () => {})
  if (state.ground && height < 1) {
    const pitch = angles(state)[1] / rad
    if (state.speed > 2 && pitch > 7) tailDown = true
    if (tailDown && state.speed > 6 && Math.abs(pitch) < 3) level = true
  }
  height = Math.max(height, -state.z)
  if (height > 5 && state.ground && !touched) {
    assert(state.surfAngle.flap / rad > 29)
    touched = true
  }
}
assert(level && touched && flight.recorder.result.landed && !state.broken)
assert.deepEqual({ ...state.damage }, {})

// Taxi straight for a second, then turn around on each side at walking speed.
for (const side of [-1, 1]) {
  const s = begin({ model, field: 'vinon', wind: {} })
  const start = angles(s)[2]
  let turn = 0
  for (let i = 0; i < 5 / dt && turn < 178 * rad; i++) {
    const throttle = Math.max(0.05, Math.min(0.4, 0.25 + 0.1 * (1.7 - s.speed))) ** 1.25
    step(s, { throttle, rudder: s.time > 0.9 ? side : 0, elevator: 0.35 })
    const yaw = angles(s)[2] - start
    turn = side * Math.atan2(Math.sin(yaw), Math.cos(yaw))
    assert(Math.abs(s.y) < 3.5 && s.ground && !s.broken)
  }
  assert(turn > 177 * rad && s.speed < 2)
}

// With neutral rudder, raise the tail and lift off without leaving the centre strip.
for (const steady of [true, false]) {
  const s = begin({ model, field: 'vinon', wind: {}, steady })
  const run = new Session(s)
  const start = angles(s)[2]
  for (let i = 0; i < 500 && -s.z < 0.28; i++) {
    run.advance(0.01, { throttle: Math.min(0.8, i * 0.004), elevator: s.speed < 4 ? 0.18 : s.speed > 8 ? 0.25 : 0 }, () => {})
    const yaw = angles(s)[2] - start
    assert(Math.abs(s.y) < 1 && Math.cos(yaw) > Math.cos((steady ? 6 : 14) * rad))
  }
  assert(!s.broken && -s.z >= 0.28)
}

// Begin 4 mm above the surface with the motor cut and flaps down.
// Measure the delay between the mains and tail, then follow the full rollout.
for (const grass of [false, true]) for (const three of [false, true]) {
  const s = ready(model, {}, true)
  s.x = -35
  s.y = grass ? 12 : 0
  s.setAttitude(0, three ? restPitch(s.a) : 2 * rad, 0)
  const [rear, left, right] = s.wheels
  const depth = ([x, y, z]) => s.z + s.m[6] * x + s.m[7] * y + s.m[8] * z
  s.z -= depth(left) + 0.004
  s.vx = three ? 5.9 : 8.1
  s.vz = 0.42
  s.servo.flaps = 1
  s.brake = true
  evaluate(s)
  let main, back
  for (let i = 0; i < 12 / dt; i++) {
    step(s, { elevator: three ? 0.33 : 0.1, flaps: 1, rudder: Math.min(0.5, Math.max(-0.5, -angles(s)[2] * 2 - s.r * 0.3)) })
    if (Math.max(depth(left), depth(right)) >= -0.00035) main ??= s.time
    if (depth(rear) >= -0.00035) back ??= s.time
    assert(!s.broken && angles(s)[1] > -2 * rad)
    if (s.time > 0.9 && Math.hypot(s.vx, s.vy) < 0.12) break
  }
  assert(three ? Math.abs(back - main) < 0.01 : back - main > 0.3)
  assert(Math.hypot(s.vx, s.vy) < 0.12)
  assert.deepEqual(s.damage, {})
}

// Compare at the same incidence and speed, before the pilot compensates.
let lift = 0, drag = 0
for (const flaps of [0, 0.5, 1]) {
  const sim = new Simulation(model).reset()
  const { CL, CD } = polarPoint(sim, 10, 3, { flaps })
  assert(Math.abs(sim.surfAngle.flap / rad - 30 * flaps) < 0.01)
  assert(CL > lift && CD > drag)
  lift = CL
  drag = CD
}

// Stabilise at 11 m/s, freeze the controls and change only power.
function pitch(power) {
  const s = create(model, { altitude: 80, speed: 11 })
  const hands = new Hands(model, habits)
  let gas = 0.35, cmd
  for (let i = 0; i < 5 / dt; i++) {
    gas += 0.1 * (11 - s.speed) * dt
    cmd = { ...hands.climb(s, 0, 0.6 * (80 + s.z)), throttle: gas + 0.1 * (11 - s.speed) }
    step(s, cmd)
  }
  const start = angles(s)[1]
  for (let i = 0; i < 0.2 / dt; i++) step(s, { ...cmd, throttle: power })
  return (angles(s)[1] - start) / rad
}
assert(pitch(0.7) < 0 && pitch(0) > 0)

// Hold the wings level, leaving pitch free. Check both the initial dip and the recovery.
function fly(s, throttle, seconds, flaps = 0, charge = 0.8) {
  const pitch = angles(s)[1], z = s.z
  let low = 0, dip = 0, highest = -90, slow = Infinity
  for (let i = 0; i < seconds / dt; i++) {
    const roll = angles(s)[0]
    s.charge = charge
    step(s, {
      throttle, flaps, elevator: 0,
      aileron: clamp(-1.2 * roll - 0.12 * s.p, -0.6, 0.6),
      rudder: clamp(s.beta, -0.4, 0.4),
    })
    const angle = angles(s)[1]
    low = Math.min(low, z - s.z)
    dip = Math.min(dip, (angle - pitch) / rad)
    highest = Math.max(highest, angle / rad)
    slow = Math.min(slow, s.speed)
    assert(!s.ground && !s.broken)
  }
  return { low, dip, highest, slow, gain: z - s.z }
}
const cruise = create(model, { altitude: 25, speed: 12.7, pitchDeg: 1.4 })
cruise.omega = 760
fly(cruise, 0.46, 18)
const levelRun = fly(cruise, 0.46, 10)
console.log('Cruise, m/s', cruise.speed, levelRun.gain / 10)
assert(Math.abs(levelRun.gain) < 1 && cruise.speed > 12 && cruise.speed < 14)
const climb = fly(cruise, 1, 7)
console.log('Full power from cruise', climb)
assert(climb.dip < -1 && climb.dip > -6 && climb.low > -1 && climb.gain > 10 && climb.slow > 9 && climb.highest < 45)

const glide = create(model, { altitude: 100, speed: 11.6 })
fly(glide, 0, 20)
const x = glide.x, y = glide.y
const sink = -fly(glide, 0, 12).gain / 12
const ratio = Math.hypot(glide.x - x, glide.y - y) / (sink * 12)
console.log('Glide, m/s, sink, ratio', glide.speed, sink, ratio)
assert(glide.speed > 10 && glide.speed < 13 && sink > 0 && sink < 1.9 && ratio > 6.5)

// Use the actual Final start and its approach trim. Extend the flaps while descending.
// Even an abrupt go-around must clear the runway without help from the elevator.
for (const throttle of [0.75, 1]) {
  const s = approach(model)
  fly(s, 0, 2, 1, 1)
  assert(s.surfAngle.flap > 29 * rad && s.trimActive)
  const start = -s.z, up = fly(s, throttle, 9, 1, 1)
  console.log('Go-around', throttle, start, up)
  assert(start + up.low > 1 && up.gain > 12 && up.slow > 7 && up.highest < 45)
  assert(!s.trimActive && s.surfAngle.flap > 29 * rad)
}
console.log('Loriot OK')

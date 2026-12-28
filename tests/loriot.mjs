// Fixed gear, three flap settings and a high thrust line on the school aircraft.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { analyse, polarPoint } from '../physics/analysis.js'
import { create, ready, step, angles, dt, rad } from '../physics/flight.mjs'
import { Hands, handling } from '../physics/navigator.mjs'
import { Simulation } from '../physics/sim.js'
import { begin, Session } from '../src/session.js'

const load = (name) => JSON.parse(readFileSync(new URL('../avions/' + name + '.json', import.meta.url)))
const model = load('loriot')
const { mass, xcg, amps } = analyse(model, true)
assert(Math.abs(mass - 0.89) < 0.005 && Math.abs(xcg - 0.334) < 0.002)
assert(amps <= model.propulsion.ratedAmps)
assert(ready(load('mesange')).held)
const habits = handling(model)
const state = begin({ model, habits, demo: true, field: 'vinon' })
assert(!state.held && state.wheels.length === 3 && state.a.gear.steer > 0)
assert(model.gear.wheels[0].x < xcg && model.gear.wheels.slice(1).every(w => w.x > xcg))
const flight = new Session(state, true, habits)
let height = 0, touched = false
for (let i = 0; i < 1800 && !flight.recorder.done; i++) {
  flight.advance(0.05, {}, () => {})
  height = Math.max(height, -state.z)
  if (height > 5 && state.ground && !touched) {
    assert(state.surfAngle.flap / rad > 29)
    touched = true
  }
}
assert(touched && flight.recorder.result.landed && !state.broken)
assert.deepEqual({ ...state.damage }, {})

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
console.log('Loriot OK')

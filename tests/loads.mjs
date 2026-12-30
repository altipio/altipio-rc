import { readFileSync as read } from 'node:fs'
import assert from 'node:assert/strict'
import { create, step } from '../physics/flight.mjs'
let error = 0
for (const { name, pitchDeg, force, moment, rates } of JSON.parse(read('tests/data/loads.json'))) {
  const model = JSON.parse(read('avions/' + name + '.json'))
  // The reference was computed before the trim of Fleche moved to its cruise. The loads are
  // compared at the same servo positions and motor angle.
  if (name === 'fleche') {
    model.trims.elevator = 0.044
    model.propulsion.axis.downDeg = 0
  }
  const s = create(model, {
    altitude: 60,
    speed: 15,
    pitchDeg: pitchDeg,
  })
  // It also used the shorter lag of the lift. These transient loads are compared with that lag.
  for (const strip of s.a.strips) strip.lag = 8
  s.reset({ altitude: 60, speed: 15, pitchDeg })
  for (let i = 0; i < 200; i++) step(s, { aileron: 0.3, elevator: 0.11, rudder: -0.15 })
  const ref = force.concat(moment, rates)
  const diff = Math.max(...[...s.F, ...s.moments, ...s.rates].map((x, i) => Math.abs(x - ref[i])))
  console.log(name, pitchDeg, diff)
  error = Math.max(error, diff)
}
assert(error < 1e-8)

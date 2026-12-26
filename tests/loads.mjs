import { readFileSync as read } from 'node:fs'
import assert from 'node:assert/strict'
import { create, step } from '../physics/flight.mjs'
let error = 0
for (const { name, pitchDeg, force, moment, rates } of JSON.parse(read('tests/data/loads.json'))) {
  const s = create(JSON.parse(read('avions/' + name + '.json')), {
    altitude: 60,
    speed: 15,
    pitchDeg: pitchDeg,
  })
  for (let i = 0; i < 200; i++) step(s, { aileron: 0.3, elevator: 0.11, rudder: -0.15 })
  const ref = force.concat(moment, rates)
  const diff = Math.max(...[...s.F, ...s.moments, ...s.rates].map((x, i) => Math.abs(x - ref[i])))
  console.log(name, pitchDeg, diff)
  error = Math.max(error, diff)
}
assert(error < 1e-8)

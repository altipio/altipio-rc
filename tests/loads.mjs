// Loads after 200 steps of 1 ms, for two aircraft at three attitudes, against calculated references.
// `--write` replaces the exact reference, after a deliberate change of the flight model.
import { readFileSync as read, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { create, step } from '../physics/flight.mjs'
const exact = 'tests/data/loads-062.json',
  written = []
const fly = (name, pitchDeg, change = () => {}) => {
  const model = JSON.parse(read('avions/' + name + '.json'))
  change(model)
  const s = create(model, { altitude: 60, speed: 15, pitchDeg })
  for (let i = 0; i < 200; i++) step(s, { aileron: 0.3, elevator: 0.11, rudder: -0.15 })
  return s
}
// The first reference dates from before several corrections: real roll inertia, air carried by the
// wing, pitch damping of each section, length of the wake, lag of the lift. It is kept as it was.
// The forces must stay close to it.
for (const { name, pitchDeg, force, moment, rates } of JSON.parse(read('tests/data/loads.json'))) {
  // It also dates from before the trim of Fleche moved to its cruise.
  const s = fly(name, pitchDeg, (model) => {
    if (name !== 'fleche') return
    model.trims.elevator = 0.044
    model.propulsion.axis.downDeg = 0
  })
  const far = (now, then) => Math.hypot(...now.map((x, i) => x - then[i])) / Math.hypot(...then)
  const [f, r] = [far([...s.F], force), far([...s.rates], rates)]
  console.log(name, pitchDeg, 'since the first version: force', (100 * f).toFixed(1), '%, rates', (100 * r).toFixed(1), '%')
  assert(f < 0.1 && r < 0.15)
  const now = fly(name, pitchDeg)
  written.push({ name, pitchDeg, loads: [...now.F, ...now.moments, ...now.rates] })
}
if (process.argv[2] === '--write') writeFileSync(exact, JSON.stringify(written, null, 1) + '\n')
JSON.parse(read(exact)).forEach(({ name, pitchDeg, loads }, k) => {
  assert(name === written[k].name && pitchDeg === written[k].pitchDeg)
  loads.forEach((x, i) => assert(Math.abs(x - written[k].loads[i]) < 1e-8, `${name} ${pitchDeg}: ${x} is now ${written[k].loads[i]}`))
})
console.log('Loads OK')

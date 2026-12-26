import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { ready, create, step, release } from '../physics/flight.mjs'
import { Recorder, medianSheet } from '../physics/recorder.mjs'
const [school, sport, glider] = ['alouette', 'fleche', 'sillage'].map((n) =>
  JSON.parse(readFileSync('avions/' + n + '.json')),
)
function fly(s, pilot, seconds) {
  const log = new Recorder(s)
  for (let i = 0; i < 1000 * seconds; i++) {
    const cmd = pilot(s)
    step(s, cmd)
    if (log.update(s, cmd)) break
  }
  console.log(s.a.name, log.result.turn, log.result.three, log.result.overrun)
  return log.result
}
const roll = fly(
  create(sport, { altitude: 200, speed: 19, pitchDeg: 2 }),
  (s) => ({ throttle: 0.55, aileron: s.time > 0.25 && s.time < 3.65 ? 1 : 0 }),
  4.85,
)
assert(roll.turn > 0.3 && roll.turn < 1 && roll.three > roll.turn * 2 && roll.overrun > 0)
const series = [1, 4, 8, 2, 6].map((turn) => ({ ...roll, turn }))
assert(medianSheet([...series, { ...roll, turn: 9 }], roll).turn === 4)
assert(medianSheet([{ ...roll, demo: true }, ...series.slice(1)], roll).turn === undefined)
console.log('Flight log OK')

import { assess, mark } from '../physics/approach.mjs'
const s = create(school)
s.touchdown = { x: 0, y: 0, bank: 0, crab: 0, sink: 0.3, air: 10, lateral: 0 }
const l = mark(s)
l.long = 0
assert.equal(assess(l).score, 10)
for (const sign of [-1, 1]) {
  const score = (crab) => assess({ ...l, crab: sign * crab }).score
  assert(score(45) < score(20) && score(90) === 0)
}
s.damage[1] = 1
assert.equal(assess(l).score, 5)
s.damage[1] = 2
assert.equal(assess(l).score, 2)
for (const damage of [{ prop: true }, { spar: -1 }]) assert.equal(assess(l, damage).score, 2)

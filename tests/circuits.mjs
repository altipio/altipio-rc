import { readFileSync as read } from 'node:fs'
import assert from 'node:assert/strict'
import { ready, step, release } from '../physics/flight.mjs'
import { circuit } from '../physics/pilot.mjs'
import { Recorder } from '../physics/recorder.mjs'
export function fly(name, weather = {}, hold = true) {
  const s = ready(JSON.parse(read('avions/' + name + '.json')), weather, true),
    pilot = circuit()
  s.x = -5
  const recorder = new Recorder(s)
  if (s.held) release(s)
  const peaks = []
  let phase = -1,
    height = 0
  for (let i = 0; i < 75000; i++) {
    const cmd = pilot(s)
    if (!hold && cmd.phase === 7) cmd.elevator = 0
    step(s, cmd)
    if (s.ground && recorder.clear >= 0.01) peaks.push(Math.round(1000 * recorder.clear))
    if (cmd.phase !== phase) {
      assert.equal(cmd.phase, phase + (phase === -1 && s.a.launch ? 2 : 1))
      phase = cmd.phase
    }
    height = Math.max(height, -s.z)
    if (recorder.update(s, cmd) || s.broken) break
  }
  const d = recorder.result,
    l = d.landing
  console.log(name, weather, {
    phase,
    height,
    run: d.run,
    x: l?.x,
    y: l?.y,
    sink: l?.sink,
    rebounds: l?.bounces,
    peaksMm: peaks,
    damage: s.damage,
    crash: s.crash,
    stop: s.x,
  })
  assert(phase === 7 && height > 6 && d.landed && !s.broken)
  assert.deepEqual(s.damage, {})
  assert(Math.abs(l.x) < 90 && Math.abs(l.y) < 5 && l.sink < 1.6 && Math.abs(s.x) < 90)
  return d
}
fly('alouette')
const held = fly('fleche').landing
const free = fly('fleche', {}, false).landing
assert.equal(free.sink, held.sink)
assert(held.bounces < free.bounces)
fly('sillage')
for (const name of ['alouette', 'fleche'])
  fly(name, { speed: 4, fromDeg: 30, turbulence: 0.15, seed: 3, referenceHeight: 10 })

import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { create, step, dt } from '../physics/flight.mjs'

import { approach, assess } from '../physics/approach.mjs'
import { Recorder } from '../physics/recorder.mjs'

const load = (name) => JSON.parse(readFileSync('avions/' + name + '.json'))
const a = load('alouette')
const weather = { speed: 2.5, fromDeg: 0, turbulence: 0.15, referenceHeight: 2, seed: 271 }
const fly = (s, pilot) => {
  const log = new Recorder(s)
  const peaks = []
  for (let i = 0; i < 32000; i++) {
    const cmd = pilot(s)
    step(s, cmd)
    if (s.ground && log.clear >= 0.01) peaks.push(Math.round(1000 * log.clear))
    if (log.update(s, cmd)) break
  }
  assert(log.done)
  if (peaks.length) console.log('Clearance peaks, mm', peaks)
  return log.result
}
for (const name of ['alouette', 'fleche', 'sillage']) {
  const model = load(name)
  for (const wind of [{}, weather]) {
    const s = approach(model, wind)
    assert(s.x < -60 && !s.ground && !s.held && !s.amps && s.trimActive)
    const v = s.speed,
      sink = s.vz,
      trim = { ...s.approachTrim }
    let contact
    const d = fly(s, () => {
      if (s.time <= 1.5) {
        assert(Math.abs(s.speed - v) < (wind.speed ? 1.8 : 0.12))
        if (!wind.speed) assert(Math.abs(s.vz - sink) < 0.06)
      }
      if (s.ground) contact ??= s.time
      return {}
    })
    const l = d.landing
    console.log(
      name,
      wind.speed || 0,
      'trim',
      trim.elevator - s.a.trim.elevator,
      'speed, time, sink, long, lateral, rebounds',
      v,
      contact,
      l.sink,
      l.long,
      l.y,
      l.bounces,
    )
    assert.deepEqual(s.approachTrim, trim)
    assert(contact > 2.8 && contact < 4.4 && l.sink > 0.4)
    assert(Math.abs(l.long) < (wind.speed ? 5 : 2) && Math.abs(l.y) < (wind.speed ? 4 : 0.3))
    assert(Math.abs(v / l.vs - 1.4) < 1e-6)
  }
  const off = approach(model, {})
  off.trimActive = false
  for (let i = 0; i < 180; i++) step(off)
  assert.equal(off.servo.elevator, off.a.trim.elevator)
}
// An actual touch and go must not be interpreted as a bounce or a full stop.
const pass = create(a, { altitude: 0.42, speed: 10, pitchDeg: 3 })
pass.vz = 0.7
const redo = fly(pass, (s) => (s.impact ? { throttle: 1, elevator: 0.23 } : {}))
assert(redo.goAround && !redo.landed && !pass.broken)

// With sticks centred only the transmitter mix responds to the throttle.
for (const name of ['alouette', 'fleche', 'sillage']) {
  const s = approach(load(name))
  for (let i = 0; i < 300; i++) step(s)
  const height = -s.z
  let pitch = 0,
    bank = 0
  for (let i = 0; i < 2500; i++) {
    step(s, { throttle: 1 })
    assert(!s.ground && !s.broken)
    const [phi, theta] = s.euler()
    pitch = Math.max(pitch, (theta * 180) / Math.PI)
    bank = Math.max(bank, (Math.abs(phi) * 180) / Math.PI)
  }
  console.log(name, 'go-around pitch and bank', pitch, bank)
  // Back within half a metre of its height, and climbing.
  assert(-s.z > height - 0.5 && s.vz < -2 && bank < 60 && pitch < 50)
  assert(Math.abs(s.servo.elevator - s.fastElevator) < 1e-8)
  let last = s.trimFade
  for (let i = 0; i < 2200; i++) {
    step(s, { throttle: 0.6 })
    assert(s.trimFade >= last && s.trimFade - last <= 0.000501)
    last = s.trimFade
  }
  assert(!s.trimActive && !s.approachTrim)
  assert(Math.abs(s.servo.elevator - s.normalElevator) < 1e-8)
}

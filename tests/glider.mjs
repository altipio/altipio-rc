import assert from 'node:assert/strict'
import { ready, release, angles, step } from '../physics/flight.mjs'
import { readFileSync } from 'node:fs'
import { Recorder } from '../physics/recorder.mjs'
const a = JSON.parse(readFileSync('avions/sillage.json'))
const hand = ready(a, {}, true)
for (let i = 0; i < 80; i++) step(hand, { throttle: 0.35 })
assert(hand.held && hand.x === 0)
release(hand)
for (let i = 0; i < 22000; i++) step(hand, {})
console.log('Unpowered toss, distance and impact', hand.x, hand.impact)
assert(!hand.broken && hand.ground && hand.speed < 0.1 && hand.x > 15 && hand.x < 100)
let s = ready(a),
  reference
const log = new Recorder(s)

for (let i = 0; i < 62000; i++) {
  const [phi, theta, psi] = angles(s)
  const t = s.time
  const target = t < 4 ? 0.26 : t < 5 ? 0.26 - (t - 4) * 0.277 : -0.017
  let cmd = {
    throttle: t < 4 ? 0.63 : t < 5 ? 0.63 * (5 - t) : 0,
    aileron: -0.9 * phi - 0.12 * s.p - 0.16 * psi,
    rudder: s.beta,
    elevator: 1.04 * (target - theta) - 0.16 * s.q,
  }
  step(s, cmd)
  log.update(s, cmd)
  if (i === 3999) assert(!s.held && -s.z > 9 && s.amps > 0)
  if (i === 13999) {
    assert(s.omega < 1 && s.amps === 0)
    reference = { x: s.x, z: s.z }
  }
  if (i === 21999) {
    const ratio = (s.x - reference.x) / (s.z - reference.z)
    console.log('Glide L/D, speed, sink', ratio, s.speed, s.vz)
    assert(Math.abs(log.result.ratio / ratio - 1) < 0.1 && log.result.glideTime > 3)
    assert(ratio > 12 && ratio < 30 && s.speed > 6 && s.speed < 15 && s.vz < 1)
  }
  if (s.broken || (s.ground && s.time > 22)) break
}
assert(!s.broken && s.ground && s.impact < 0.9)

// There is no attitude feedback during a neutral-stick launch.
for (const throttle of [0.6, 1]) {
  for (const wind of [{}, { speed: 2.5, fromDeg: 0, turbulence: 0.15, referenceHeight: 2, seed: 271 }]) {
    const launched = ready(a, wind, true)
    let pitch = 0,
      bank = 0
    for (let i = 0; i < 10000; i++) {
      step(launched, { throttle })
      const [phi, theta] = angles(launched)
      pitch = Math.max(pitch, (theta * 180) / Math.PI)
      bank = Math.max(bank, (Math.abs(phi) * 180) / Math.PI)
      assert(!launched.ground && !launched.broken)
    }
    console.log(
      'Launch throttle, wind, pitch, bank, altitude',
      throttle,
      wind.speed || 0,
      pitch,
      bank,
      -launched.z,
    )
    assert(pitch < 50 && bank < 70 && -launched.z > 10)
  }
}

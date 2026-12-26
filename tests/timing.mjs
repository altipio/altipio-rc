import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { create, step, dt, rad } from '../physics/flight.mjs'
import { Radio } from '../src/radio.js'
import { pilotView, framing } from '../src/framing.js'

const head = pilotView()
for (let i = -500; i <= 500; i++) {
  const az = Math.atan2(-7, i / 5),
    el = Math.atan2(8, Math.hypot(i / 5, 7))
  const shot = head(az, el, 0, 1.6, 1 / 60, i === -500)
  assert(Math.abs(shot.fov / rad - 49) < 1e-8)
  assert(Math.abs(shot.yaw - az) < 0.4)
  assert(Math.abs(shot.pitch - el) < 0.32)
  if (i === -70) assert(Math.abs(shot.yaw - az) > 0.1)
}
const lens = framing()
const angle = Math.asin((11.9 - 1.7) / 70)
const shot = lens(70, angle, 0, 13.4, 1, 1.6, 0.016, true)
assert(shot.groundInFrame && shot.pitch - shot.fov / 2 < -0.025)
console.log('70 m, FOV and lowest angle deg', shot.fov / rad, (shot.pitch - 0.5 * shot.fov) / rad)
let prev = shot.fov
for (let i = 0; i < 130; i++) {
  const current = lens(70, angle, 0, 13.4, 2, 1.6, 1 / 60, false)
  assert(Math.abs(current.fov - prev) < rad * 0.24)
  if (i === 129) assert(!current.groundInFrame)
  prev = current.fov
}

const axes = [0, -1, 0, 0]
const pad = { axes, buttons: [], id: 'timed', connected: true }
Object.defineProperty(navigator, 'getGamepads', { value: () => [pad] })
const radio = new Radio()
radio.poll(0.016, false)
radio.config.map = Object.fromEntries(
  ['rudder', 'throttle', 'aileron', 'elevator'].map((key, index) => [
    key,
    { index, low: -1, center: 0, high: 1 },
  ]),
)
for (let i = 0; i < 8; i++) radio.poll(1 / 60, false)
assert(radio.ready)
for (const name of ['alouette', 'fleche']) {
  const a = JSON.parse(readFileSync('avions/' + name + '.json'))
  const control = { trim: a.trims.aileron }
  const samples = []
  const probe = create(a, { altitude: 80, speed: 14 })
  for (let n = 0; n < 151; n++) {
    const s = probe
    s.servo.aileron = control.trim
    axes[2] = 0
    radio.poll(1 / 60, false)
    axes[2] = 1
    const start = performance.now()
    radio.poll(1 / 60, false)
    step(s, radio.sample)
    const duration = performance.now() - start
    assert(s.servo.aileron > control.trim)
    if (n >= 50) samples.push(duration)
  }
  samples.sort((a, b) => a - b)
  const s = create(a, { altitude: 80, speed: 14 })
  s.servo.aileron = control.trim
  const times = []
  for (const threshold of [0.01, 0.1, 0.5, 0.9]) {
    while (s.servo.aileron < control.trim + threshold * (1 - control.trim) && s.time < 0.5)
      step(s, radio.sample)
    times.push(s.ticks * dt * 1000)
  }
  console.log(
    name,
    'poll + first servo step, CPU median ms',
    samples[50].toFixed(3),
    'servo 1/10/50/90% ms',
    ...times,
  )
  assert(times[0] <= 2 && times[2] < 65 && times[3] < 160)
}

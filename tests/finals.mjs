import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { create, attitude, angles, evaluate, rad, step } from '../physics/flight.mjs'
const plane = JSON.parse(readFileSync('avions/alouette.json'))
// Prescribe the state just above contact to isolate one error at a time.
// The high flare starts earlier to include the loss of speed and lift.
const cases = {
  normal: {},
  fast: { v: 15 },
  slow: { v: 6.6, pitch: 12, sink: 2 },
  high: { v: 9, pitch: 9, sink: 0, gap: 1.65, pull: 0.65 },
  late: { v: 11, pitch: 1, sink: 2.45, gap: 0.09, pull: 0.4 },
  straight: { v: 11, pitch: 0, sink: 1.5 },
  bank10: { bank: 10 },
  bank20: { bank: 20 },
  crab10: { yaw: 10 },
  crab20: { yaw: 20 },
  cross2: { cross: 2 },
  cross4: { cross: 4 },
  nose: { v: 12, pitch: -6, sink: 1.95 },
  grass: { grass: true, v: 11, pitch: 0, sink: 1.5 },
  tip: { bank: 32, sink: 1.4 },
  noseSoft: { v: 10.5, pitch: -3, sink: 1.15 },
  drop: { v: 8, sink: 3.43, pitch: 0 },
}
function trial({
  v = 9.5,
  pitch = 5,
  sink = 0.45,
  gap = 0.006,
  bank = 0,
  yaw = 0,
  cross = 0,
  pull = 0,
  grass,
}) {
  const s = create(plane, { altitude: 2 }, { speed: cross, fromDeg: 90 })
  attitude(s, bank * rad, pitch * rad, yaw * rad)
  const reach = () =>
    Math.max(
      ...s.wheels.map(([x, y, z], i) =>
        s.damage?.[i] === 2 ? -Infinity : s.m[6] * x + s.m[7] * y + s.m[8] * z,
      ),
      ...s.hull.filter((p) => !p.prop).map(({ x, y, z }) => s.m[6] * x + s.m[7] * y + s.m[8] * z),
    )
  s.z = -gap - Math.max(reach(), ...s.hull.map(({ x, y, z }) => s.m[6] * x + s.m[7] * y + s.m[8] * z))
  s.vx = v
  s.vy = -cross
  s.vz = sink
  s.y = grass ? 9 : 0
  s.omega = 30 * v
  Object.assign(s.servo, s.a.trim)
  evaluate(s)
  let nose = false,
    tail = false,
    hit,
    count = 0,
    first = 0,
    peak = 0,
    lateral = 0,
    minPitch = 90,
    tip = false,
    prop = false,
    maxVz = 0
  let peakPitch = -90,
    stall = false
  for (let i = 0; i < 30000; i++) {
    const { vz, speed, x } = s
    const theta = angles(s)[1] / rad
    const offset = s.y - (grass ? 9 : 0)
    step(s, { elevator: !hit ? pull : 0 })
    if (!hit && (s.ground || s.broken)) hit = { vz, speed, x, theta }
    if (!hit) continue
    for (const p of s.hull) {
      if (s.z + s.m[6] * p.x + s.m[7] * p.y + s.m[8] * p.z >= 0) {
        if (p.prop) prop = true
        if (p.y) tip = true
        if (p.x < -0.65) tail = true
        if (p.x > 0.3 && !p.prop) nose = true
      }
    }
    stall ||= !s.ground && speed > 5 && s.separation > 0.1
    maxVz = Math.max(maxVz, vz)
    lateral = Math.max(lateral, Math.abs(offset))
    nose ||= s.z + s.m[6] * s.a.body.nose + s.m[8] * s.a.body.height * 0.28 >= 0
    minPitch = Math.min(minPitch, theta)
    peakPitch = Math.max(peakPitch, theta)
    if (!s.ground && !s.broken) peak = Math.max(peak, -s.z - reach())
    else {
      if (peak >= 0.01) {
        if (!count) first = peak
        count++
      }
      peak = 0
    }
    if (s.broken || (i > 260 && s.ground && Math.hypot(s.vx, s.vy) < 0.2)) break
  }
  assert(hit && Number.isFinite(s.x))
  return {
    ...hit,
    count,
    first,
    lateral,
    nose,
    tail,
    prop,
    tip,
    minPitch,
    peakPitch,
    maxVz,
    stall,
    roll: s.x - hit.x,
    damage: s.damage || {},
    crash: s.crash,
  }
}
const result = Object.fromEntries(Object.entries(cases).map(([name, params]) => [name, trial(params)]))
if (process.argv.includes('--check')) {
  // Check trends rather than exact trajectories after the airframe change.
  assert.equal(result.normal.count, 0)
  assert.deepEqual(result.normal.damage, {})
  assert(result.fast.roll > result.normal.roll && result.fast.first > 0)
  assert(result.slow.damage[1] && result.slow.damage[2])
  assert(Object.keys(result.high.damage).length > 0)
  assert(result.late.first > result.straight.first && result.straight.first > result.grass.first)
  assert(result.grass.roll < result.straight.roll)
  assert(result.bank20.lateral > result.bank10.lateral && result.tip.tip)
  assert(result.crab20.lateral > result.crab10.lateral && result.crab10.lateral > 1)
  assert(result.cross4.lateral > result.cross2.lateral && result.cross4.tip)
  assert(result.nose.damage[0] && result.nose.first > result.noseSoft.first)
  assert(result.drop.damage[0] && result.drop.roll > 0)
  console.log('Seventeen landing cases OK')
} else console.log(JSON.stringify(result, (k, v) => (typeof v === 'number' ? +v.toFixed(3) : v), 2))

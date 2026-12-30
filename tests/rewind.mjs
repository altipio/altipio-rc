// « Rends-moi l'avion »: the state taken back is the state that was flown, to the last bit, for
// every aircraft, with wind, after a crash that breaks parts, on the field and on the slope.
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { begin, Session, straight } from '../src/session.js'
import { remember, recall, BACK } from '../src/rewind.js'
import { Recorder, medianSheet } from '../physics/recorder.mjs'
import { crashCause } from '../src/after.js'
import { release, step } from '../physics/flight.mjs'

const models = readdirSync('avions').filter((f) => f.endsWith('.json')).map((f) => JSON.parse(readFileSync('avions/' + f)))
// `node tests/rewind.mjs sillage` tries one aircraft only.
const chosen = process.argv[2]
const wind = { speed: 3, fromDeg: 20, turbulence: 0.2, seed: 271, referenceHeight: 2 }
const flat = (s) => JSON.stringify(remember(s).map(([, content]) => (ArrayBuffer.isView(content) ? [...content] : content.filter(([, v]) => typeof v !== 'object'))))
const pose = (s) => [s.x, s.y, s.z, ...s.quat, ...s.vel, ...s.rates, s.omega, s.charge].join()
let cost = 0,
  copies = 0
for (const model of models.filter((m) => !chosen || m.category === chosen))
  for (const site of model.launch ? [null, 'slope'] : [null]) {
    const s = begin({ model, wind: site ? { ...wind, fromDeg: 270, speed: 6 } : wind, site, brake: false })
    const session = new Session(s)
    if (s.held) release(s)
    // Full power, a climb, then a dive into the ground. Less stick at high speed, where a full
    // one breaks the spar long before the ground.
    const gentle = () => Math.min(1, (45 / s.speed) ** 2)
    // Raie is trimmed forward and damps its own pitching: with this much stick it still dives into the ground.
    const held = model.category === 'raie' ? 0.06 : 0
    const cmd = (t) => ({ throttle: t < 0.2 ? 0 : 0.9, elevator: held + (t < 4 ? (s.speed > 11 ? 0.2 : 0) : -0.9 * gentle() * (Math.asin(-s.m[6]) + 0.9)), aileron: t > 3 ? 0.15 : 0, rudder: 0, flaps: 0 })
    const commands = new Map()
    let done = null
    const poses = new Map()
    const fly = (n) => {
      for (let i = 0; i < n && !done; i++) {
        const c = cmd(s.time)
        commands.set(s.ticks, c)
        session.advance(0.001000001, c, (r) => (done = r))
        poses.set(s.ticks, pose(s))
      }
    }
    fly(24000)
    assert(done?.crash, model.name + ' should crash')
    assert(done.shock.air > 3 && crashCause(done), JSON.stringify(done.shock))
    const end = s.time
    const start = performance.now()
    remember(s)
    cost += performance.now() - start
    copies++
    assert(session.rewind())
    const back = end - s.time
    assert(!s.broken && !Object.keys(s.damage).length, model.name + ' whole again')
    assert(back >= Math.min(BACK, end - 0.15) - 0.01 && back <= BACK + 0.62, model.name + ' goes back ' + back)
    const from = s.ticks
    assert.equal(pose(s), poses.get(from) ?? pose(s))
    // The same commands lead to the same crash, bit for bit.
    let result = null
    for (let i = 0; i < 9000 && !result; i++) session.advance(0.001000001, cmd(s.time), (r) => (result = r))
    assert.equal(s.time, end, model.name)
    assert.equal(pose(s), poses.get(s.ticks), model.name)
    assert(result.resumed && result.crash === done.crash)
    // It never counts in the medians, neither does what follows.
    const log = Array.from({ length: 5 }, () => ({ ...result, resumed: false, maxSpeed: 10 }))
    assert.equal(medianSheet(log, log[0]).maxSpeed, 10)
    assert.equal(medianSheet([{ ...log[0], resumed: true }, ...log.slice(1)], log[0]).maxSpeed, undefined)
    // Other commands lead somewhere else.
    session.rewind()
    const other = s.ticks
    for (let i = 0; i < 1500; i++) session.advance(0.001000001, { throttle: 0.9, elevator: 0.3, aileron: 0, rudder: 0, flaps: 0 }, () => {})
    assert(!s.broken && s.ticks > other + 1400, model.name + ' can be saved')
    // A round trip changes nothing at all.
    const kept = remember(s),
      before = flat(s)
    for (let i = 0; i < 300; i++) step(s, { throttle: 1, elevator: 0.1 })
    recall(kept)
    assert.equal(flat(s), before)
    console.log(model.name, site || 'field', 'crash', done.crash, crashCause(done), 'after', end.toFixed(1), 's, back', back.toFixed(2), 's')
  }
console.log('One copy', (cost / copies).toFixed(2), 'ms')

// The school setting: every aircraft with wheels leaves the ground along the runway.
const turned = (model, steady, gas) => {
  const s = begin({ model, wind: { speed: 0 }, steady, brake: false })
  const session = new Session(s)
  let gone = 0
  for (let i = 0; i < 9000 && -s.z - s.clearance < 1.5 && !s.broken; i++) {
    session.advance(0.001000001, { throttle: Math.min(gas, i / 1000), elevator: s.speed > 11 ? 0.25 : 0, aileron: 0, rudder: 0, flaps: 0 }, () => {})
    gone = Math.max(gone, Math.abs(s.y))
  }
  return [Math.abs(Math.atan2(s.m[3], s.m[0]) * 57.3), gone]
}
const trainer = models.find((m) => m.category === 'alouette')
for (const gas of [0.8, 1]) {
  const free = turned(trainer, false, gas),
    held = turned(trainer, true, gas)
  console.log('Take-off, throttle', gas, 'free', free.map((x) => x.toFixed(1)).join(' ° / '), 'm, held', held.map((x) => x.toFixed(1)).join(' ° / '), 'm')
  assert(free[0] > 20 && held[0] < 4 && held[1] < 1.2)
}
for (const model of models.filter((m) => !m.launch && m.category !== 'tourbillon')) assert(turned(model, true, 0.8)[0] < 8, model.name)
{
  // The pilot's rudder comes first, and nothing is held once in the air or at idle.
  const s = begin({ model: trainer, wind: { speed: 0 }, steady: true, brake: false })
  const c = { throttle: 0.8, elevator: 0, aileron: 0, rudder: 0.4 }
  assert.equal(straight(s, c), c)
  const idle = { ...c, throttle: 0, rudder: 0 }
  assert.equal(straight(s, idle), idle)
  assert.notEqual(straight(s, { ...c, rudder: 0 }).rudder, undefined)
}
{
  // One cause for each way to meet the ground.
  const at = (o) => crashCause({ crash: 'airframe', shock: { bank: 0, pitch: 0, sink: 1, air: 12, separated: 0, ...o } })
  assert.equal(at({ bank: 168, sink: 21.9, air: 24 }), 'roof')
  assert.equal(at({ bank: -70, sink: 6 }), 'side')
  assert.equal(at({ pitch: -45, sink: 9 }), 'dive')
  assert.equal(at({ separated: 0.4, sink: 5 }), 'stall')
  assert.equal(at({ sink: 3 }), 'hard')
  assert.equal(crashCause({ crash: 'tree', shock: { bank: 170, sink: 9, air: 20 } }), 'tree')
}
console.log('Rewind, axis and causes OK')

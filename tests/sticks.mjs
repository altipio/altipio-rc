import assert from 'node:assert/strict'
import { TouchSticks } from '../src/touch.js'
import { collect, parse, restore } from '../src/backup.js'

// Four modes, two thumbs. Position follows the finger from the first contact.
const where = { 1: [1, 0], 2: [0, 1], 3: [0, 1], 4: [1, 0] }
const roll = { 1: 1, 2: 1, 3: 0, 4: 0 }
for (const mode of [1, 2, 3, 4]) {
  const s = new TouchSticks()
  Object.assign(s, { mode, radius: 100 })
  const [gas, pitch] = where[mode]
  s.down(1, gas, 300, 300)
  s.down(2, pitch, 600, 300)
  assert.deepEqual(s.read(0), { throttle: 0, aileron: 0, elevator: 0, rudder: 0 })
  s.move(1, 300, 200)
  s.move(2, 600, 350)
  assert.equal(s.sample.throttle, 0.5)
  assert.equal(s.sample.elevator, 0.5)
  s.up(2)
  assert.equal(s.sample.elevator, 0)
  assert.equal(s.sample.throttle, 0.5)
  assert(s.holds('throttle') && !s.holds('elevator'))
  // The next contact elsewhere continues from the current throttle.
  s.up(1)
  s.down(3, gas, 20, 20)
  s.move(3, 20, 20)
  assert.equal(s.sample.throttle, 0.5)
  // Past the stop, coming back responds at once.
  s.move(3, 20, -400)
  assert.equal(s.sample.throttle, 1)
  s.move(3, 20, -380)
  assert(Math.abs(s.sample.throttle - 0.9) < 1e-9)
  s.up(3)
  s.down(4, roll[mode], 500, 100)
  s.move(4, 450, 100)
  assert.equal(s.sample.aileron, -0.5)
  assert.equal(s.sample.rudder, 0)
  // A second finger on the same side is ignored.
  s.down(5, roll[mode], 520, 100)
  s.move(5, 700, 100)
  assert.equal(s.sample.aileron, -0.5)
  s.reset()
  assert.deepEqual(s.read(0.3), { throttle: 0, aileron: 0, elevator: 0, rudder: 0 })
}

// Backup. A small in-memory storage stands in for the browser.
class Memory {
  constructor(entries = {}, limit = Infinity) {
    this.map = new Map(Object.entries(entries))
    this.limit = limit
  }
  get length() {
    return this.map.size
  }
  key(i) {
    return [...this.map.keys()][i]
  }
  getItem(k) {
    return this.map.get(k) ?? null
  }
  removeItem(k) {
    this.map.delete(k)
  }
  setItem(k, v) {
    if (v.length > this.limit) throw new Error('quota')
    this.map.set(k, v)
  }
}
const channel = { index: 0, low: -1, high: 1, center: 0 }
const profile = {
  mode: 1,
  type: 'rc',
  map: { throttle: channel, elevator: channel, aileron: channel, rudder: channel },
  bindings: { KeyG: { button: 4 }, KeyV: { axis: 5, mid: 0, sign: 1 } },
}
const kept = {
  'volrc.settings': JSON.stringify({ wind: 3, windRatio: true }),
  'volrc.radio.USB (Vendor: 1209 & co)#2': JSON.stringify(profile),
  'volrc.selected.USB (Vendor: 1209 & co)': '2',
  'volrc.workshop.Alouette': JSON.stringify({ span: 5 }),
  'volrc.flights': JSON.stringify([{ ratings: [1, 0, 0, 0, 0, 0], damage: {} }]),
}
const file = collect(new Memory({ ...kept, 'other.site': '1' }))
assert(!file.includes('other'))
const read = parse(file)
assert.deepEqual([read.flights, read.radios, read.aircraft], [1, 1, 1])
const target = new Memory({ 'volrc.old': '1', 'other.site': '1' })
restore(target, read.data)
assert.deepEqual(Object.fromEntries(target.map), { 'other.site': '1', ...kept })
// A full disk leaves everything as it was.
const full = new Memory({ 'volrc.settings': '{}', 'volrc.flights': '[]' }, 60)
assert.throws(() => restore(full, read.data))
assert.deepEqual(Object.fromEntries(full.map), { 'volrc.settings': '{}', 'volrc.flights': '[]' })
const wrap = (data) => JSON.stringify({ format: 'vol-rc-backup', version: 1, data })
for (const bad of [
  '',
  'null',
  '{}',
  '[]',
  wrap({ settings: { wind: '<img>' } }),
  wrap({ settings: [] }),
  wrap({ unknown: 1 }),
  wrap({ 'radio.x': { map: { throttle: channel } } }),
  wrap({ 'radio.x': { bindings: [1] } }),
  wrap({ 'workshop.<b>': {} }),
  wrap({ 'workshop.Alouette': { span: '5' } }),
  wrap({ flights: [{}] }),
  wrap({ flights: [{ ratings: [], crash: '<script>' }] }),
  wrap({ 'selected.x': 7 }),
])
  assert.throws(() => parse(bad), undefined, bad)
assert.throws(() =>
  parse(wrap({ flights: [{ ratings: [] }] }), () => {
    throw new Error('unreadable')
  }),
)

// A slow device starts and stays in the economical range.
console.log('Touch sticks, backup files OK')

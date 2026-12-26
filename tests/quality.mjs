// The automatic picture level, the regularity of pictures and the advice of the guided trial.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Auto, Pace, Rhythm } from '../src/quality.js'
import { Tuning, advise, verdict } from '../src/tuning.js'
import { Radio } from '../src/radio.js'

const P = 1000 / 60
// A television whose picture takes 4, 6, 9 and 20 ms. It climbs by one level at a time, tries
// the last one, comes back, and never tries it again.
{
  const cost = [4, 6, 9, 20]
  const auto = new Auto(0)
  const seen = [0]
  for (let i = 0; i < 200; i++) if (auto.calm(cost[auto.level], P)) seen.push(auto.level)
  assert.deepEqual(seen, [0, 1, 2])
  // Seven milliseconds would fit, but the next level could not. No climb without a margin.
  const bold = new Auto(2)
  cost[2] = 6
  const path = []
  for (let i = 0; i < 300; i++) if (bold.calm(cost[bold.level], P)) path.push(bold.level)
  assert.deepEqual(path, [3, 2])
  assert.equal(bold.ceiling, 2)
}
// In flight the definition only goes down, the level never moves, and regular pictures at
// 50 or 60 Hz change nothing.
for (const period of [P, 20, 1000 / 30]) {
  const auto = new Auto(2)
  for (let i = 0; i < 4000; i++) assert(!auto.flight(period + (i % 7 === 0 ? 0.4 : -0.05), period))
  assert.equal(auto.scale, 1)
}
{
  const auto = new Auto(2)
  const scales = []
  let time = 0
  // Heavy drawing: the interval follows the number of pixels.
  for (let i = 0; i < 1500; i++) {
    const interval = 32 * auto.scale ** 2 < P ? P : 2 * P
    time += interval
    if (auto.flight(interval, P)) scales.push([auto.scale, Math.round(time / 100) / 10])
  }
  assert(scales.length && scales[0][1] < 2.5, 'The definition must go down within three seconds')
  for (let i = 1; i < scales.length; i++) assert(scales[i][0] < scales[i - 1][0])
  assert.equal(auto.level, 2)
  assert.equal(auto.landed(), false)
  assert.equal(auto.scale, 1)
  // Still slow with the lowest definition: one level less for the next flight.
  for (let i = 0; i < 1500; i++) auto.flight(auto.step ? 33 / (1 + 0.1 * auto.step) : 33, P)
  assert.equal(auto.level, 2)
  assert.equal(auto.landed(), true)
  assert.deepEqual([auto.level, auto.ceiling], [1, 1])
  // Fewer pixels change nothing when the calculation is slow. Keep the picture.
  const calc = new Auto(2)
  let steps = 0
  for (let i = 0; i < 2500; i++) steps += calc.flight(40, P)
  assert(steps <= 2)
  assert.equal(calc.landed(), false)
}
// The average hides what the pilot sees.
{
  const rhythm = new Rhythm()
  for (let i = 0; i < 3600; i++) rhythm.add(i === 3000 ? 620 : i % 600 === 599 ? 2 * P : P, i === 3000 ? 600 : 4)
  const r = rhythm.summary(P)
  assert(Math.abs(r.seconds - 30) < 0.7 && r.fps > 58)
  assert.equal(r.worst, 620)
  assert.equal(r.missed, 36 + 3)
  assert.equal(r.jolts, 4)
  assert.equal(r.busy, 1)
  assert(Math.abs(r.lost - (620 - P) - 3 * P) < 1)
  const steady = new Rhythm()
  for (let i = 0; i < 300; i++) steady.add(2 * P)
  assert.equal(steady.summary(P).jolts, 0)
  assert.equal(steady.summary(P).missed, 300)
  const pace = new Pace()
  assert.equal(pace.period, P)
  for (let i = 0; i < 40; i++) pace.add(33.3, true)
  assert(pace.period > 33 && !pace.sure)
  for (let i = 0; i < 20; i++) pace.add(20 + (i % 3) * 0.1, false)
  assert(Math.abs(pace.period - 20) < 0.2 && pace.sure)
}
// The advice, from measurements of invented devices.
{
  const row = (level, fps, missed, draw, cost, more = {}) => ({ level, fps, missed, draw, cost, worst: 40, lost: 0, ...more })
  const say = (rows, period = P) => {
    const a = advise(rows, period)
    assert(!/[{}]/.test(verdict(a, period)))
    return a
  }
  assert.deepEqual(say([row(0, 60, 0, 3, 300), row(1, 60, 1, 6, 300), row(2, 52, 60, 14, 300), row(3, 30, 200, 28, 300)]),
    { level: 1, engine: 0, limit: 'draw', at: 2 })
  assert.equal(say([row(0, 60, 0, 1, 100), row(1, 60, 0, 1, 100), row(2, 60, 0, 1, 100), row(3, 60, 2, 1, 100)]).limit, 'none')
  assert.equal(say([row(0, 24, 90, 2, 900), row(1, 24, 90, 3, 900), row(2, 23, 90, 5, 900)]).limit, 'calc')
  assert.equal(say([row(0, 55, 25, 2, 200), row(1, 55, 25, 3, 200)]).limit, 'display')
  assert.equal(say([row(0, 30, 0, 2, 200), row(1, 30, 0, 3, 200)], 1000 / 30).limit, 'screen')
  // The second core is advised only for a clear gain.
  const both = (missed) => say([row(0, 57, 20, 4, 304), row(1, 56, 22, 8, 304), row(1, 59, missed, 8, 304, { engine: 2, beside: true })])
  assert.equal(both(3).engine, 2)
  assert.equal(both(18).engine, 0)
  // The trial stops before the slide shows, and still compares the two cores.
  const t = new Tuning([{ level: 0 }, { level: 1 }, { level: 2 }, { level: 3 }, { engine: 2 }], P)
  const view = { width: 1, height: 1, calls: 1 }
  for (const fps of [60, 9, 60]) {
    assert.equal(t.advance(0.2), '')
    t.probes.push(4, 4, 4, 4)
    assert.equal(t.advance(2.1), 'fly')
    assert.equal(t.advance(7.1), 'end')
    t.record({ fps, missed: 0, worst: 17, lost: 0, cost: 300 }, view, P)
  }
  assert(t.done && t.results.length === 3 && t.results[2].level === 0 && t.results[2].engine === 2)
}
// The devices seen on a real television. The receiver of the remote control never leads.
{
  const { radio: tx, receiver } = JSON.parse(readFileSync('tests/data/television-tx12.json'))
  const store = new Map()
  globalThis.localStorage = {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, v),
  }
  const list = []
  Object.defineProperty(navigator, 'getGamepads', { value: () => list, configurable: true })
  const pad = (index, d) => ({ index, id: d.id, connected: true, axes: [...d.axes], buttons: Array.from({ length: d.buttons }, () => ({ pressed: false })), mapping: '' })
  const radio = new Radio()
  const tick = (n = 3) => { for (let i = 0; i < n; i++) radio.poll(1 / 60, false) }
  list.push(pad(0, receiver))
  tick()
  list.push(pad(1, tx))
  tick()
  assert.equal(radio.id, receiver.id)
  list[1].axes[0] = 0.8
  tick()
  assert.equal(radio.id, tx.id)
  list[0].axes[1] = 1
  tick()
  assert.equal(radio.id, tx.id, 'An arrow of the remote control must not take over')
  // Known now. It goes to sleep, and the receiver stays silent whatever arrow is pressed.
  const channel = (index) => ({ index, low: -1, center: 0, high: 1 })
  store.set('volrc.radio.' + tx.id, JSON.stringify({ mode: 1, type: 'rc', map: Object.fromEntries(Object.entries(tx.channels).map(([k, i]) => [k, channel(i)])) }))
  Object.defineProperty(globalThis.localStorage, 'volrc.radio.' + tx.id, { value: '', enumerable: true })
  const again = new Radio()
  const poll = (n = 3) => { let key; for (let i = 0; i < n; i++) key = again.poll(1 / 60, false) || key; return key }
  list.length = 0
  list.push(pad(0, receiver), pad(1, tx))
  poll()
  assert.equal(again.id, tx.id)
  assert.deepEqual([again.sample.aileron < 0, again.sample.throttle, again.axes.length, again.buttons.length], [true, 0, 8, 17])
  list.pop()
  for (const [axis, v] of [[0, 1], [0, -1], [1, 1], [1, 0]]) {
    list[0].axes[axis] = v
    assert.equal(poll(), undefined)
    assert.equal(again.id, '')
  }
  list.push(pad(1, tx))
  poll()
  assert.equal(again.id, tx.id)
}
console.log('Automatic level, regularity, advice and the devices of a real television OK')

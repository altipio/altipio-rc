import assert from 'node:assert/strict'
import { Radio, modes, neutral, functions, throttleStep } from '../src/radio.js'

const storage = new Map()
globalThis.localStorage = { getItem: (k) => storage.get(k), setItem: (k, v) => storage.set(k, v) }
let pad = null
Object.defineProperty(navigator, 'getGamepads', { value: () => [null, pad] })
const radio = new Radio()
const tick = (menu = true) => radio.poll(0.02, menu)
function wait(n) {
  for (let i = 0; i < n; i++) tick()
}
for (let mode = 1; mode <= 4; mode++) {
  for (const standard of [false, true]) {
    const axes = [0.09, -0.07, 0.04, -0.04, 0.07, -0.04, 0.12, 0.02]
    const index = (axis) => (standard ? [0, 1, 2, 3] : [3, 0, 6, 2])[modes[mode - 1].indexOf(axis)]
    const move = (axis, v) => {
      axes[index(axis)] = v
    }
    move('throttle', 0.84)
    const rest = [...axes]
    pad = { connected: true, id: 'test ' + mode + standard, axes, buttons: [] }
    tick()
    assert(!radio.config.map)
    radio.config.mode = mode
    move('aileron', -0.75)
    assert.equal(tick(false), 'Calibrate')
    radio.begin()
    axes.splice(0, 8, ...rest)
    wait(100)
    for (const [axis, positive, negative] of [
      ['aileron', -0.94, 0.88],
      ['elevator', 0.91, -0.92],
      ['rudder', -0.89, 0.93],
      ['throttle', -0.94, 0.84],
    ]) {
      const channel = index(axis)
      assert(radio.describe().title.length > 5)
      move(axis, positive * 0.74)
      tick()
      move(axis, positive)
      wait(axis === 'throttle' ? 95 : 26)
      move(axis, negative * 0.86)
      tick()
      move(axis, negative)
      wait(22)
      move(axis, rest[channel])
      wait(axis === 'throttle' ? 80 : 20)
    }
    assert(radio.wizard.done && !radio.ready)
    assert.equal(radio.wizard.type, 'rc')
    assert.equal(radio.wizard.other, 0)
    radio.confirm()
    for (let i = 0; i < 5; i++) tick(false)
    assert(!radio.wizard)
    assert(radio.ready)
    assert.deepEqual(JSON.parse(JSON.stringify(radio.sample)), neutral())
    move('aileron', -0.94)
    move('elevator', -0.92)
    move('rudder', 0.93)
    for (let i = 0; i < 98; i++) assert(!tick(false))
    let result
    for (let i = 0; i < 5; i++) result = tick(false) || result
    assert.equal(result, 'Escape')
    // Pulled with the same crossed sticks: a flat spin, not the menu.
    move('elevator', 0.91)
    for (let i = 0; i < 200; i++) assert(!tick(false))
    axes.splice(0, 8, ...rest)
    tick()
    move('elevator', 0.91)
    assert.equal(tick(), 'ArrowDown')
    axes.splice(0, 8, ...rest)
    tick()
    move('rudder', -0.89)
    assert.equal(tick(), 'Enter')
    axes.splice(0, 8, ...rest)
    tick()
    move('throttle', -0.94)
    tick(false)
    assert.equal(radio.sample.throttle, 1)
    const spare = new Radio()
    spare.poll(0.02, false)
    assert(!spare.ready)
    assert.equal(spare.config.mode, mode)
    assert.deepEqual(spare.config.map, radio.config.map)
    const map = spare.config.map
    assert.equal(map.aileron.high, -0.94)
    assert.equal(map.rudder.low, 0.93)
    console.log('Radio mode', mode, standard, 'OK')
  }
}
pad = null
tick()
assert(!radio.ready)

// Hot plug after the first gesture. Dormant channels and auxiliary
// switches can all expose -1, even on receivers with an existing binding.
for (const count of [6, 8]) {
  const axes = Array(count).fill(-1)
  pad = { connected: true, id: 'adapter-' + count, axes, buttons: [] }
  tick()
  axes[0] = 0.8
  assert.equal(tick(false), 'Calibrate')
  axes[0] = 0
  radio.begin()
  wait(100)
  const order = [0, count - 2, 2, 1]
  for (const [j, i] of order.entries()) {
    const throttle = j === 3
    if (!throttle) axes[i] = 0
    wait(22)
    axes[count - 1] = 1
    wait(2)
    assert.equal(radio.wizard.stage, 1)
    axes[i] = 0.26
    wait(3)
    axes[i] = 0.92
    wait(throttle ? 95 : 25)
    assert.equal(radio.wizard.channel, i)
    axes[i] = -1
    wait(26)
    if (!throttle) axes[i] = 0
    axes[count - 1] = -1
    wait(throttle ? 80 : 24)
  }
  assert.equal(radio.wizard.type, 'rc')
  radio.confirm()
  for (let i = 0; i < 5; i++) tick(false)
  assert(radio.ready && !radio.wizard)
  assert.equal(radio.config.map.throttle.index, 1)
  axes[1] = 0.44
  wait(20)
  assert(Math.abs(radio.sample.throttle - 0.75) < 0.001)
  assert.equal(radio.sample.rudder, 0)
  console.log('Late connection, dormant sticks, switch axes and free throttle:', count, 'axes OK')
  pad = null
  tick()
}
const axes = [0, 0, 0, 0, -1, -1]
pad = {
  connected: true,
  id: 'spring',
  axes,
  buttons: Array.from({ length: 14 }, () => ({ pressed: false })),
}
tick()
radio.begin()
wait(100)
function learn(i, sign) {
  axes[i] = sign
  wait(28)
  axes[i] = -sign
  wait(27)
  axes[i] = 0
  wait(23)
}
learn(2, 1)
learn(3, 1)
learn(0, 1)
axes[1] = -1
wait(26)
axes[1] = 0
wait(70)
axes[1] = 1
wait(28)
axes[1] = 0
wait(80)
assert.equal(radio.wizard.type, 'game')
assert(radio.wizard.done && !radio.ready)
assert(!radio.config.map)
radio.confirm()
axes[1] = -1
for (let i = 0; i < 10; i++) tick(false)
assert(!radio.ready)
axes[1] = 0
for (let i = 0; i < 10; i++) tick(false)
assert(radio.ready)
let gas = 0
for (const [v, result] of [
  [-1, 0.56],
  [0.05, 0.56],
  [0, 0.56],
  [1, 0],
]) {
  axes[1] = v
  for (let i = 0; i < 50; i++) {
    tick(false)
    gas = throttleStep(gas, radio.stick, radio.config.speed, radio.config.dead, 0.02)
  }
  assert(Math.abs(gas - result) < 1e-8)
}
assert.equal(throttleStep(0, 1, 1, 0.05, 0.1), 0.1)
axes[1] = 0
const original = structuredClone(radio.config.map)
radio.begin('rudder')
wait(100)
learn(0, -1)
radio.confirm()
assert.deepEqual(radio.config.map.throttle, original.throttle)
assert.equal(radio.config.map.rudder.high, -1)
for (const [i, key] of Object.keys(functions).entries()) {
  radio.bind(key)
  pad.buttons[i].pressed = true
  assert(!tick())
  assert.equal(radio.config.bindings[key].button, i)
  pad.buttons[i].pressed = false
  tick()
  pad.buttons[i].pressed = true
  assert.equal(tick(false), key)
  assert(!tick(false))
  pad.buttons[i].pressed = false
  tick()
}
radio.bind('KeyL')
axes[2] = 1
tick()
assert(radio.learning)
axes[2] = 0
axes[5] = 1
tick()
assert(!radio.learning)
tick(false)
axes[5] = -1
assert(!tick(false))
axes[5] = 1
assert.equal(tick(false), 'KeyL')
radio.config.bindings.KeyL.both = true
axes[5] = -1
assert.equal(tick(false), 'KeyL')
radio.select(2)
assert(!radio.config.map)
radio.config.mode = 4
radio.store()
radio.select(1)
assert.equal(radio.config.type, 'game')
assert.equal(radio.config.mode, 1)
assert.equal(radio.config.bindings.KeyL.axis, 5)
radio.select(2)
assert.equal(radio.config.mode, 4)
console.log('Spring throttle, neutral, rate, one-axis edit, button and switch bindings, profiles OK')
// A sleeping receiver must not unlock merely because the other three
// channels have woken up while a stale -1 remains on the throttle axis.
pad = { connected: true, id: 'adapter-6', axes: Array(6).fill(-1), buttons: [] }
tick(false)
for (const [k, c] of Object.entries(radio.config.map)) if (k !== 'throttle') pad.axes[c.index] = c.center
for (let i = 0; i < 30; i++) tick(false)
assert(radio.dormant && !radio.ready)
pad.axes[1] = 0.92
for (let i = 0; i < 10; i++) tick(false)
assert(!radio.ready)
pad.axes[1] = -1
for (let i = 0; i < 10; i++) tick(false)
assert(radio.ready && radio.sample.throttle === 0)
console.log('Dormant receiver, stale low, live full and low throttle interlock OK')
pad = { connected: true, id: 'short spring', axes: Array(6).fill(0), buttons: [] }
tick()
radio.begin('throttle')
wait(100)
const prompt = radio.describe().action
pad.axes[2] = 0.62
wait(50)
assert.equal(radio.describe().action, prompt)
wait(110)
assert.match(radio.describe().action, /Augmentez/)
assert(!radio.ready && radio.wizard.stage === 1)
pad.axes[2] = 0.65
wait(45)
pad.axes[2] = 0
wait(45)
pad.axes[2] = -0.65
wait(30)
pad.axes[2] = 0
wait(60)
assert(radio.wizard.done && radio.wizard.type === 'game')
console.log('Short spring travel warning and recovery OK')

// A gamepad changes mode without a new setup. Every stick direction keeps its channel.
const swap = new Radio()
const channel = (index) => ({ index, low: -1, high: 1, center: 0 })
swap.config.mode = 1
// Down is positive: pulling the elevator is high, opening the throttle is low.
swap.config.map = { rudder: channel(0), elevator: channel(1), aileron: channel(2), throttle: { index: 3, low: 1, high: -1, center: 0 } }
const first = structuredClone(swap.config.map)
swap.remap(2)
assert.deepEqual(swap.config.map.throttle, { index: 1, low: 1, high: -1, center: 0 })
assert.deepEqual(swap.config.map.elevator, { index: 3, low: -1, high: 1, center: 0 })
for (const mode of [3, 4, 2, 1]) swap.remap(mode)
assert.deepEqual(swap.config.map, first)
console.log('Mode change of a gamepad, there and back OK')

// A throttle without a spring, hesitating in the middle, is still a transmitter.
pad = { connected: true, id: 'hesitant', axes: [0, 0, -1, 0], buttons: [] }
tick()
radio.begin('throttle')
wait(150)
for (const v of [-0.5, 0, 0.6, 1]) {
  pad.axes[2] = v
  wait(5)
}
pad.axes[2] = 0
wait(100)
pad.axes[2] = -1
wait(120)
assert(!radio.wizard.done)
wait(150)
assert(radio.wizard.done && radio.wizard.type === 'rc')
console.log('Hesitant throttle without a spring OK')

// Expo of the aircraft: roll and pitch only, and the larger of the two values instead of their sum.
{
  const soft = new Radio()
  soft.config.map = Object.fromEntries(['aileron', 'elevator', 'throttle', 'rudder'].map((k, index) => [k, { index, low: -1, high: 1, center: 0 }]))
  Object.assign(soft.config, { type: 'rc', centerDead: 0 })
  const half = (own, plane) => {
    soft.config.expo = own
    soft.soft = plane
    pad = { connected: true, id: 'expo', axes: [0.5, -0.5, -1, 0.5], buttons: [] }
    soft.id = 'expo'
    const { config } = soft
    soft.poll(0.02, false)
    assert.equal(soft.config, config)
    return soft.sample
  }
  near(half(0, 0), [0.5, -0.5, 0.5])
  near(half(0, 0.6), [0.275, -0.275, 0.5])
  near(half(0.3, 0.6), [0.275, -0.275, 0.3875])
  near(half(0.8, 0.6), [0.2, -0.2, 0.2])
  function near(s, values) {
    ;['aileron', 'elevator', 'rudder'].forEach((k, i) => assert(Math.abs(s[k] - values[i]) < 1e-9, k + ' ' + s[k]))
  }
}
console.log('Expo of the aircraft OK')

// A trim set for an earlier Étincelle becomes the centre once, for this aircraft alone.
{
  const calibrated = (more = {}) => ({ type: 'rc', mode: 2, expo: 0.3, map: Object.fromEntries(['throttle', 'elevator', 'aileron', 'rudder'].map((k, index) => [k, { index, low: -1, high: 0.98, center: k === 'throttle' ? 0 : 0.01 }])), ...more })
  const stored = () => JSON.parse(storage.get('volrc.radio.old'))
  const begin = (config) => config && storage.set('volrc.radio.old', JSON.stringify(config))
  // A new visit: rest before take-off, then one second in flight.
  const visit = (elevator, { craft = 'etincelle', rest = 60, throttle = -1, menu = false } = {}) => {
    const radio = new Radio()
    pad = { connected: true, id: 'old', axes: [throttle, elevator, 0.01, 0.01], buttons: [] }
    Object.assign(radio, { craft, parked: true })
    for (let i = 0; i < rest; i++) radio.poll(0.02, menu)
    radio.parked = false
    pad.axes[0] = 0.2
    for (let i = 0; i < 50; i++) radio.poll(0.02, menu)
    return radio
  }
  const trim = -0.0657 // seven and a half percent of the travel below the centre
  begin(calibrated())
  const before = storage.get('volrc.radio.old')
  assert(visit(trim, { craft: null }).sample.elevator < -0.05 * 0.6)
  assert.equal(storage.get('volrc.radio.old'), before, 'other aircraft change nothing')
  assert(!visit(-0.6).recentred && !visit(trim, { throttle: 0.5 }).recentred && !visit(trim, { rest: 10 }).recentred && !visit(trim, { menu: true }).recentred)
  assert.equal(storage.get('volrc.radio.old'), before, 'a held stick, an open throttle or a menu change nothing')
  let r = visit(trim)
  assert(r.recentred && r.sample.elevator === 0)
  assert.equal(stored().trims.etincelle.old, -0.075)
  assert.deepEqual({ ...stored(), trims: 0 }, { ...stored(), ...calibrated(), trims: 0 }, 'the calibration is untouched')
  const after = storage.get('volrc.radio.old')
  // Full travel both ways, and a second passage.
  for (const [v, wanted] of [[-1, -1], [0.98, 1]]) {
    pad.axes[1] = v
    r.poll(0.02, false)
    assert(Math.abs(r.sample.elevator - wanted) < 1e-9)
  }
  r = visit(trim)
  assert(!r.recentred && r.sample.elevator === 0)
  assert.equal(storage.get('volrc.radio.old'), after, 'the second passage changes nothing')
  assert(visit(trim, { craft: 'raie' }).sample.elevator < 0)
  // A new click of the trim counts from the new centre.
  assert(visit(trim + 0.03).sample.elevator > 0.015)
  // Measured again by an earlier version, which keeps the entry: the new centre already holds the trim.
  begin({ ...stored(), map: { ...stored().map, elevator: { ...stored().map.elevator, center: trim } } })
  assert.equal(visit(trim).sample.elevator, 0)
  begin(JSON.parse(after))
  // The player centres the trim itself: nothing is left over.
  assert.equal(visit(0.01).sample.elevator, 0)
  assert(stored().trims.etincelle.over && stored().trims.etincelle.old === -0.075)
  assert(visit(trim).sample.elevator < 0)
  // Already centred, or measured by this version: no message, now or later.
  begin(calibrated())
  assert(!visit(0.01).recentred && visit(0.01).sample.elevator === 0)
  assert.deepEqual(stored().trims, {})
  r = visit(trim)
  assert(!r.recentred && r.sample.elevator < 0)
  begin(calibrated({ type: 'game' }))
  assert(!visit(trim).recentred)
}
console.log('Trim of an earlier version OK')

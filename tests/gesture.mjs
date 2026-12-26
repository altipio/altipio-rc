// The menu gesture against every test flight, then against the manoeuvres that come close.
import { spawn } from 'node:child_process'
import assert from 'node:assert/strict'
import { Radio, GESTURE, modes } from '../src/radio.js'
const programs = ['aerobatics', 'circuits', 'glider', 'flight', 'finals --check', 'roundout', 'landing', 'sheet']
const measure = (program) =>
  new Promise((done, fail) => {
    const [name, ...args] = program.split(' ')
    const child = spawn(process.execPath, ['--import', './tests/gesture-hook.mjs', 'tests/' + name + '.mjs', ...args])
    let text = ''
    child.stdout.resume()
    child.stderr.on('data', (d) => (text += d))
    child.on('exit', (code) => {
      const line = text.match(/STICKS (.*)/)
      code || !line ? fail(new Error(program + ' ' + code + '\n' + text)) : done(JSON.parse(line[1]))
    })
  })
const total = { flights: 0, seconds: 0, idle: 0, longest: 0 }
for (let i = 0; i < programs.length; i += 4)
  for (const r of await Promise.all(programs.slice(i, i + 4).map(measure))) {
    for (const k of ['flights', 'seconds', 'idle']) total[k] += r[k]
    total.longest = Math.max(total.longest, r.longest['pushed, crossed'])
  }
assert(total.flights > 40 && total.seconds > 500)
assert(total.longest < GESTURE.still)
console.log(
  `${total.flights} flights, ${Math.round(total.seconds)} s, throttle closed for ${Math.round(total.idle)} s, gesture held at most ${total.longest.toFixed(2)} s`,
)

// Sticks of aerobatic figures, held for five seconds: throttle, aileron, elevator, rudder.
const figures = {
  'spin to the left': [0, 0, 1, -1],
  'spin to the right': [0, 0, 1, 1],
  'flat spin to the left, ailerons crossed': [0, 1, 1, -1],
  'flat spin to the right, ailerons crossed': [0, -1, 1, 1],
  'accelerated spin, ailerons into it': [0, -1, 1, -1],
  'inverted spin to the left': [0, 0, -1, -1],
  'inverted spin, ailerons with the rudder': [0, -1, -1, -1],
  'steep slip': [0, 1, 0, -1],
  'slip with the nose held down': [0, 1, -0.5, -1],
  'snap roll': [0.6, -1, 1, -1],
  'tumble': [1, 1, -1, -1],
  'vertical dive': [0, 0, -1, 0],
  'full stall': [0, 0, 1, 0],
  'inverted flat spin to the left, ailerons crossed': [0, 1, -1, -1],
}
globalThis.localStorage = { getItem: () => null, setItem() {} }
let pad = null
Object.defineProperty(navigator, 'getGamepads', { value: () => [pad] })
const caught = []
for (const mode of [1, 2, 3, 4])
  for (const [name, sticks] of Object.entries(figures)) {
    const radio = new Radio()
    pad = { connected: true, index: 0, id: 'figures', axes: [-1, 0, 0, 0], buttons: [] }
    radio.poll(0.01, false)
    radio.config.mode = mode
    radio.config.map = Object.fromEntries(
      ['throttle', 'aileron', 'elevator', 'rudder'].map((k, index) => [k, { index, low: -1, high: 1, center: 0 }]),
    )
    pad.axes = [2 * sticks[0] - 1, ...sticks.slice(1)]
    let key
    for (let i = 0; i < 500; i++) key ||= radio.poll(0.01, false)
    if (key || radio.held > GESTURE.still) caught.push(name)
  }
assert.deepEqual([...new Set(caught)], ['inverted flat spin to the left, ailerons crossed'])
assert.equal(modes.length, 4)
console.log(Object.keys(figures).length - 1 + ' figures ignored. The only one that opens the menu: ' + caught[0])

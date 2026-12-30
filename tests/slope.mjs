// The slope: the air over the hill, the contacts on it, five minutes without a motor, and the
// demonstration of each aircraft. `node tests/slope.mjs --map` prints the wind around the hill.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import * as hill from '../physics/hill.mjs'
import { ready, step, create, evaluate } from '../physics/flight.mjs'
import { handling } from '../physics/navigator.mjs'
import { soar } from '../physics/soarer.mjs'
import { begin, Session } from '../src/session.js'
import { cards } from '../src/cards.js'
const { abs, hypot, max, min, sqrt, cos, sin, PI } = Math
const model = (name) => JSON.parse(readFileSync(new URL('../avions/' + name + '.json', import.meta.url)))
const names = ['mesange', 'sillage', 'raie', 'etincelle']

if (!isMainThread) {
  const [name, what] = workerData,
    m = model(name),
    power = handling(m)
  if (what === 'long') {
    const wind = { speed: cards[name].slope, fromDeg: 270, turbulence: 0.15, seed: 3, referenceHeight: 2 }
    const s = ready(m, wind, hill)
    s.unpowered = true
    const fly = soar(m, power, { seconds: 999 })
    let low = Infinity,
      high = -Infinity,
      used = 0
    while (s.time < 300 && !s.broken) {
      step(s, fly(s))
      if (s.time > 10) low = min(low, -s.z)
      high = max(high, -s.z)
      used = max(used, s.throttle)
    }
    parentPort.postMessage({ name, what, time: s.time, low, high, used, crash: s.crash, charge: s.charge })
  } else if (typeof what === 'number') {
    // The same demonstration in other gusts than those of the game.
    const s = ready(m, { speed: cards[name].slope, fromDeg: 270, turbulence: 0.15, seed: what, referenceHeight: 2 }, hill)
    s.unpowered = true
    const fly = soar(m, power, { seconds: 75 })
    let still = 0
    while (s.time < 220 && !s.broken && still < 1) {
      const sticks = fly(s)
      step(s, sticks)
      still = sticks.phase === 5 && s.ground && hypot(s.vx, s.vy) < 0.4 ? still + 0.001 : 0
    }
    parentPort.postMessage({ name, what, time: s.time, result: { landed: still >= 1 }, damage: s.damage, x: s.x, y: s.y, crash: s.crash })
  } else {
    const s = begin({ model: m, demo: true, habits: power, site: 'slope', advised: cards[name].slope, wind: {} })
    const session = new Session(s, true, power)
    let result
    while (!result && s.time < 200) session.advance(1 / 60, {}, (r) => (result = r))
    parentPort.postMessage({ name, what, time: s.time, result, damage: s.damage, x: s.x, y: s.y, crash: s.crash })
  }
} else if (process.argv[2] === '--map') {
  const o = [0, 0, 0]
  console.log('Wind for 1 m/s, 2 m above the head of the crest: along / up, at heights above the ground')
  console.log('distance  ground ' + [1, 2, 5, 10, 20, 40, 80].map((h) => String(h).padStart(11)).join(''))
  for (const d of [-200, -140, -120, -100, -80, -60, -40, -30, -20, -10, 0, 10, 20, 40, 60, 80, 100, 150, 200, 300]) {
    const row = [1, 2, 5, 10, 20, 40, 80].map((h) => (hill.breeze(0, d, h, o), (o[0].toFixed(2) + '/' + o[1].toFixed(2)).padStart(11)))
    console.log(String(d).padStart(8), hill.height(0, d).toFixed(1).padStart(7), row.join(''))
  }
} else {
  const near = (value, wanted, error, what) => assert(abs(value - wanted) <= error, what + ': ' + value + ' instead of ' + wanted)
  const o = [0, 0, 0],
    g = [0, 0, 0]

  // Shapes whose exact flow is in every textbook: half a cylinder and half an ellipse on a plane.
  for (const [a, b] of [[20, 20], [60, 20]]) {
    const shape = (d) => (abs(d) < a ? b * sqrt(1 - (d / a) ** 2) : 0)
    const flow = hill.overflow(shape, 0, -a * 0.9999, a, a / 40)
    near(flow(0, b, o)[0], 1 + b / a, 0.01, 'speed on the top')
    if (a === b)
      for (const [r, q] of [[1.3, 50], [1.5, 90], [2, 120], [3, 60]]) {
        const t = (q * PI) / 180
        flow(r * a * cos(t), r * a * sin(t), o)
        near(o[0], 1 - cos(2 * t) / r ** 2, 0.012, 'cylinder, along')
        near(o[1], -sin(2 * t) / r ** 2, 0.012, 'cylinder, up')
      }
  }

  // The air follows the ground of the hill, and no air is created: the divergence is zero.
  let leak = 0
  for (const x of [-140, -60, 0, 45, 110]) {
    for (let d = -118; d < 200; d += 1.7) {
      const y = d + hill.crest(x)
      hill.breeze(x, y, 0.5, o)
      hill.ground(x, y, g)
      // Half a metre above, the direction is that of the ground within its curvature.
      leak = max(leak, abs(o[1] - o[0] * g[2]) / hypot(o[0], o[1]))
    }
  }
  assert(leak < 0.09, 'the air enters the ground: ' + leak)
  const at = (x, y, z) => {
    hill.breeze(x, y, z - hill.height(x, y), o)
    return [o[0], o[1]]
  }
  let divergence = 0
  for (const [y, z] of [[-60, 0], [-40, 15], [-25, 5], [-15, 20], [5, 12], [30, 15], [60, 30], [120, 20]]) {
    const e = 3
    divergence = max(divergence, abs((at(0, y + e, z)[0] - at(0, y - e, z)[0]) / (2 * e) + (at(0, y, z + e)[1] - at(0, y, z - e)[1]) / (2 * e)))
  }
  assert(divergence < 0.012, 'divergence ' + divergence)

  // What a slope pilot expects. Heights above the head of the crest, for 6 m/s.
  const up = (y, z) => 6 * at(0, y, z)[1]
  hill.breeze(0, 1, 2, o)
  near(o[0], 1, 0.01, 'the wind is the one chosen, 2 m above the crest')
  assert(up(-20, 5) > 2 && up(-20, 5) < 3.5, 'lift in front of the crest')
  for (const y of [-40, -20, -8]) for (const [a, b] of [[10, 25], [25, 50], [50, 90]]) assert(up(y, a) > up(y, b), 'lift fades with height')
  for (const [a, b] of [[-45, -80], [-80, -120], [-120, -200]]) assert(up(a, 5) > up(b, 5), 'lift fades with distance')
  assert(up(-200, 5) < 0.7, 'hardly any lift far in front')
  assert(abs(up(45, 3)) < 0.15, 'no lift near the ground of the flat top')
  for (const y of [100, 130, 200]) assert(up(y, -hill.height(0, y) * -1 + 6) < -0.5, 'the air sinks behind')
  const rough = (y, h) => hill.breeze(0, y, h, o)[2]
  assert(rough(130, 5) > 2 * rough(-20, 5), 'torn air behind the hill')
  assert(hill.height(0, 0) === 0 && hill.height(0, 50) === 0 && hill.height(0, -200) < -61)

  // At rest on inclined ground the aircraft stays on it, and the contact pushes along its normal.
  {
    const s = create(model('mesange'), { altitude: 1 }, {}, hill)
    const y = -45
    hill.ground(0, y, g)
    s.setAttitude(0, Math.atan(g[2]), -PI / 2 + PI)
    Object.assign(s, { x: 0, y })
    s.z = -g[0] - 0.14
    s.vel.fill(0)
    evaluate(s)
    let sunk = 0
    for (let i = 0; i < 4000 && !s.broken; i++) {
      step(s, {})
      sunk = max(sunk, s.z + hill.height(s.x, s.y))
    }
    assert(!s.broken && s.ground && sunk < 0.02, 'resting on the slope ' + s.crash + ' ' + sunk)
    assert(hypot(...s.vel) < 8, 'grass holds it back')
  }

  const work = [...names.map((n) => [n, 'long']), ...names.map((n) => [n, 'demo']), ...[5, 6, 10, 14].map((n) => ['sillage', n]), ...[14, 15, 17, 24].map((n) => ['etincelle', n])]
  const results = []
  const next = () => {
    const job = work.shift()
    if (!job) return
    return new Promise((resolve, reject) => {
      const worker = new Worker(new URL(import.meta.url), { workerData: job })
      worker.on('message', (r) => results.push(r))
      worker.on('error', reject)
      worker.on('exit', resolve)
    }).then(next)
  }
  await Promise.all([next(), next(), next(), next()])
  results.sort((a, b) => String(a.what).localeCompare(String(b.what)) || names.indexOf(a.name) - names.indexOf(b.name))
  for (const r of results)
    if (r.what === 'long')
      console.log(r.name.padEnd(10), 'five minutes, motor stopped, wind', cards[r.name].slope, 'm/s: between', r.low.toFixed(0), 'and', r.high.toFixed(0), 'm above the crest', r.crash)
    else
      console.log(r.name.padEnd(10), (r.what === 'demo' ? '' : 'gusts ' + r.what + ', ') + 'demonstration:', r.time.toFixed(0), 's, landed', hypot(r.x - hill.mark.x, r.y - hill.mark.y).toFixed(0), 'm from the cross', r.crash, JSON.stringify(r.damage))
  for (const r of results)
    if (r.what === 'long') {
      assert(r.time >= 300 && !r.crash && r.low > 4 && r.used === 0 && r.charge === 1, r.name + ' does not stay up')
    } else {
      assert(r.result?.landed && !r.crash && !Object.keys(r.damage).length, r.name + ' demonstration')
      const d = r.y - hill.crest(r.x)
      assert(d > 0 && d < hill.FLAT, r.name + ' did not land on the flat top')
    }
  console.log('Slope OK')
}

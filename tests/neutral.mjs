// Sticks released: every aircraft holds its height at its own cruise power, sinks below it and
// climbs above it, without swinging between a dive and a stall. The wings are kept level by the ailerons, the elevator is never touched.
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import { fileURLToPath } from 'node:url'
import { create, ready, release, step, angles } from '../physics/flight.mjs'
import { stallPoint } from '../physics/analysis.js'

// Throttle that holds the height with the sticks released. Sillage keeps the trim of its glide,
// the 6S twin has more than four times its weight in thrust.
const cruise = { alouette: 0.52, mesange: 0.44, loriot: 0.46, tourbillon: 0.46, epervier: 0.54, raie: 0.41, etincelle: 0.38, ritournelle: 0.49, percheron: 0.52, fleche: 0.49, sillage: 0.31, rafale4s: 0.5, rafale6s: 0.355 }
const clamp = (x, a) => Math.max(-a, Math.min(a, x))
function climb(model, throttle, start, pitchDeg = 2) {
  const s = create(model, { altitude: 400, speed: start, pitchDeg })
  s.brake = !!(s.a.prop.folding || s.a.prop.brake)
  s.omega = 60 * start
  const energy = () => -s.z + s.speed ** 2 / 19.62
  let from, slow = 99, fast = 0
  while (s.time < 34) {
    s.charge = 0.8
    const phi = angles(s)[0]
    step(s, { throttle, elevator: 0, aileron: clamp(-1.2 * phi - 0.12 * s.p, 0.6), rudder: clamp(s.beta, 0.4) })
    if (s.time > 12) from ??= energy()
    if (s.time > 24) {
      slow = Math.min(slow, s.speed)
      fast = Math.max(fast, s.speed)
    }
  }
  return [(energy() - from) / 22, fast / slow]
}
if (!isMainThread) {
  const model = JSON.parse(readFileSync(new URL('../avions/' + workerData + '.json', import.meta.url))), { Vs } = stallPoint(model), t = cruise[workerData]
  // Steep climb of the racer: with 1 degree of downthrust the swing used to grow into loops.
  if (workerData === 'etincelle')
    for (const [gas, speed, pitch, limit] of [[0.6, 26, 20, 1.2], [0.7, 26, 30, 1.4]]) {
      const [rate, swing] = climb(model, gas, speed, pitch)
      console.log('Steep climb at', gas, rate.toFixed(1), 'm/s, swing', swing.toFixed(2))
      assert(rate > 7 && swing < limit, `Steep climb at ${gas}: ${rate} m/s, swing ${swing}`)
    }
  if (workerData === 'etincelle')
    for (const gas of [0.6, 0.8, 1]) {
      const s = ready(model, {}, true)
      s.omega = 900
      release(s)
      let low = 9
      while (s.time < 4 && !s.ground) {
        step(s, { throttle: gas, aileron: clamp(-1.2 * angles(s)[0] - 0.12 * s.p, 0.6) })
        low = Math.min(low, -s.z)
      }
      console.log('Hand launch with the elevator released at', gas, 'lowest', low.toFixed(2), 'm')
      assert(low > 1.3, `Hand launch at ${gas} sinks to ${low} m`)
    }
  parentPort.postMessage([workerData, ...[t - 0.1, t, t + 0.1].map((gas) => climb(model, gas, (1.1 + 1.8 * t) * Vs))])
} else {
  const queue = readdirSync(new URL('../avions', import.meta.url)).map((f) => f.slice(0, -5))
  assert.deepEqual([...queue].sort(), Object.keys(cruise).sort())
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (queue.length)
      await new Promise((done, fail) => {
        const w = new Worker(fileURLToPath(import.meta.url), { workerData: queue.shift() })
        w.on('error', fail)
        w.on('exit', done)
        w.on('message', ([name, [below], [at], [above, swing]]) => {
          console.log(name.padEnd(12), Math.round(cruise[name] * 100) + ' %', [below, at, above].map((v) => v.toFixed(2)).join('  '), 'm/s', 'swing', swing.toFixed(2))
          try {
            assert(Math.abs(at) < 0.8, `${name} does not hold its height: ${at}`)
            assert(swing < 1.35, `${name} swings from ${swing} to 1`)
            assert(below < at - 0.4 && above > at + 0.4, name)
          } catch (e) { fail(e) }
        })
      })
  }))
  console.log('Level flight with the sticks released OK')
}

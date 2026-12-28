// The character of every added aircraft, measured in flight by the demonstration pilot.
// node tests/fleet.mjs [aircraft ...] prints the figures of the selected ones only.
import { readFileSync, readdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import { fileURLToPath } from 'node:url'
import { create, ready, step, angles, rad, dt } from '../physics/flight.mjs'
import { analyse, trimAt } from '../physics/analysis.js'
import { Simulation } from '../physics/sim.js'
import { handling, Hands, tour } from '../physics/navigator.mjs'
import { approach, prepareApproach } from '../physics/approach.mjs'
import { Recorder } from '../physics/recorder.mjs'
const load = (name) => JSON.parse(readFileSync(new URL('../avions/' + name + '.json', import.meta.url)))

function circuitOf(model, h, wind) {
  const s = ready(model, wind, true),
    pilot = tour(model, h),
    log = new Recorder(s)
  s.x = -40
  let top = 0,
    up = false,
    mean = { elevator: 0, aileron: 0 },
    n = 0
  for (let i = 0; i < 80000; i++) {
    const c = pilot(s)
    step(s, c)
    top = Math.max(top, -s.z)
    up ||= s.gearDown === 0
    if (c.phase === 3) {
      n++
      mean.elevator += c.elevator
      mean.aileron += c.aileron
    }
    if (log.update(s, c) || s.broken) break
  }
  const l = log.result.landing || {}
  return {
    landed: log.result.landed && !s.broken,
    crash: s.crash,
    damage: { ...s.damage },
    sink: l.sink,
    air: l.air / h.Vs,
    offset: Math.max(Math.abs(l.y), 0),
    at: l.x,
    stop: [s.x, s.y],
    bounces: l.bounces,
    top,
    retracted: up,
    gear: s.gearDown,
    stick: { elevator: mean.elevator / n, aileron: mean.aileron / n },
  }
}
// Level flight held by the pilot, then a test.
function level(model, h, speed, seconds, wind) {
  const s = create(model, { altitude: 80, speed }, wind),
    hands = new Hands(model, h)
  let gas = 0.4
  const hold = (n, throttle, each) => {
    for (let i = 0; i < n / dt; i++) {
      gas = Math.min(1, Math.max(0, gas + 0.1 * (speed - s.speed) * dt))
      step(s, { ...hands.climb(s, 0, 0.6 * (80 + s.z)), throttle: throttle ?? Math.min(1, Math.max(0, gas + 0.1 * (speed - s.speed))) })
      each?.()
    }
  }
  hold(seconds)
  return { s, hands, hold }
}
function measure(name) {
  const model = load(name),
    r = analyse(model, true),
    h = handling(model),
    { Vs } = h
  const out = { name, mass: r.mass, area: r.S, loading: r.mass / r.S, Vs, glide: r.glide, thrust: r.tw, margin: r.staticMargin, watts: r.amps * r.volts, trim: h.trim }
  {
    const { s, hold } = level(model, h, 1.8 * Vs, 2)
    hold(14, 1)
    out.top = s.speed
    // The unsteady flight must agree with the steady solution at the highest speed.
    // Throttle closed first: the slipstream adds its own drag.
    hold(0.3, 0)
    const still = new Simulation(model).reset({ altitude: 100 })
    still.gearDown = s.gearDown
    const steady = trimAt(still, s.speed)
    out.agree = s.drag / (steady.CD * 0.5 * 1.225 * s.speed ** 2 * r.S)
  }
  out.roll = Math.min(
    ...[-1, 1].map((side) => {
      const { s } = level(model, h, 1.8 * Vs, 2)
      let p = 0
      for (let i = 0; i < 900; i++) {
        step(s, { aileron: side, throttle: 0.5 })
        p = Math.max(p, Math.abs(s.p))
      }
      return p / rad
    }),
  )
  {
    // Slow down in level flight, throttle closed, until the wing gives up. Then keep pulling
    // for a second and a half, and recover with neutral sticks and power.
    const { s, hands } = level(model, h, 1.45 * Vs, 2)
    let slow = s.speed,
      dropped = 0,
      z = 0,
      bank = 0,
      pull = 0
    for (let i = 0; i < 12000; i++) {
      const c = hands.climb(s, 0, 0.6 * (80 + s.z))
      if (!dropped && (s.vz > 0.16 * Vs || i > 9000)) {
        dropped = i
        z = s.z
      }
      if (!dropped) {
        pull = c.elevator
        slow = Math.min(slow, s.speed)
        step(s, { ...c, throttle: 0 })
      } else if (i < dropped + 1500) {
        // A little rudder: nobody stalls perfectly straight.
        step(s, { elevator: 1, throttle: 0, rudder: 0.15 })
        bank = Math.max(bank, Math.abs(angles(s)[0]) / rad)
      } else {
        const away = i - dropped - 1500
        step(s, { ...(away < 300 ? {} : hands.climb(s, 0, Math.min(1, away / 1500))), throttle: 0.7 })
        if (away > 300 && s.vz < 0) break
      }
    }
    Object.assign(out, { slow, drop: bank, lost: s.z - z, pull })
  }
  {
    // Loads and bank in strong gusts, the pilot holding the wings level.
    const { s, hold } = level(model, h, 1.7 * Vs, 2, { speed: 6, fromDeg: 40, turbulence: 0.25, seed: 11, referenceHeight: 2 })
    let n = 0,
      a = 0,
      b = 0
    hold(10, undefined, () => {
      n++
      a += (s.gLoad - 1) ** 2
      b += (angles(s)[0] / rad) ** 2
    })
    out.shake = Math.sqrt(a / n)
    out.sway = Math.sqrt(b / n)
  }
  out.calm = circuitOf(model, h, {})
  out.breeze = circuitOf(model, h, { speed: 4, fromDeg: 30, turbulence: 0.15, seed: 3, referenceHeight: 2 })
  {
    // The final exercise of the game, sticks released.
    prepareApproach(model)
    const s = approach(model, {}),
      log = new Recorder(s)
    for (let i = 0; i < 30000; i++) {
      step(s, {})
      if (log.update(s, {}) || s.broken) break
    }
    const l = log.result.landing || {}
    out.final = { sink: l.sink, long: l.long, broken: s.broken, damage: { ...s.damage } }
  }
  if (name === 'tourbillon') {
    // Hang on the propeller: nose up, almost no speed, for ten seconds.
    const s = create(model, { altitude: 40, speed: 1, pitchDeg: 88 })
    s.omega = 700
    let gas = 0.4,
      lean = 0,
      drift = 0
    for (let i = 0; i < 10000; i++) {
      const m = s.m
      // Where the nose should point, in the world, then seen from the body. It leans against
      // the sideways speed.
      const w = [-0.1 * s.vx, -0.1 * s.vy, -1]
      const u = [0, 1, 2].map((k) => (m[k] * w[0] + m[3 + k] * w[1] + m[6 + k] * w[2]) / Math.hypot(...w))
      gas = Math.min(0.9, Math.max(0.1, gas + (0.15 * s.vz + 0.02 * (s.z + 40)) * dt * 4))
      step(s, {
        throttle: Math.min(1, Math.max(0, gas + 0.12 * s.vz + 0.05 * (s.z + 40))),
        elevator: -2.5 * u[2] - 0.35 * s.q,
        rudder: 6 * u[1] - 1.5 * s.r - 0.2,
        // Full ailerons are not enough against the torque: it rolls slowly on its tail.
        aileron: -0.4 * s.p,
      })
      if (i > 3000) {
        lean = Math.max(lean, Math.acos(Math.min(1, u[0])) / rad)
        drift = Math.max(drift, Math.abs(s.z + 40))
      }
    }
    out.hover = { lean, drift, speed: s.speed, gas }
  }
  return out
}
if (!isMainThread) parentPort.postMessage(measure(workerData))
else {
  const chosen = process.argv.slice(2)
  const names = chosen.length ? chosen : ['mesange', 'tourbillon', 'epervier', 'raie', 'etincelle', 'ritournelle', 'percheron', 'alouette', 'fleche', 'sillage', 'rafale4s', 'rafale6s', 'loriot']
  assert(readdirSync(new URL('../avions', import.meta.url)).length === names.length || chosen.length)
  const queue = [...names],
    fleet = {}
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      while (queue.length)
        await new Promise((done, fail) => {
          const w = new Worker(fileURLToPath(import.meta.url), { workerData: queue.shift(), argv: [] })
          w.on('message', (r) => (fleet[r.name] = r))
          w.on('error', fail)
          w.on('exit', done)
        })
    }),
  )
  const f = (x, d = 1) => (Number.isFinite(x) ? x.toFixed(d) : '—')
  for (const n of names) {
    const r = fleet[n]
    console.log(
      n.padEnd(11), `${f(r.mass * 1000, 0)} g, ${f(r.loading * 10, 0)} g/dm², stall ${f(r.Vs)} / seen ${f(r.slow)} m/s, drop ${f(r.drop, 0)}° ${f(r.lost)} m, top ${f(r.top)} m/s (drag ratio ${f(r.agree, 2)}), roll ${f(r.roll, 0)}°/s, glide ${f(r.glide)}, thrust ${f(r.thrust, 2)}, margin ${f(r.margin, 0)} %, gusts ${f(r.shake, 2)} g ${f(r.sway)}°, trim ${f(r.trim, 2)}`,
    )
    for (const k of ['calm', 'breeze']) {
      const c = r[k]
      console.log('   ', k, c.landed ? 'landed' : 'LOST ' + c.crash, `sink ${f(c.sink, 2)} at ${f(c.air, 2)} Vs, x ${f(c.at, 0)} off ${f(c.offset)}, bounces ${c.bounces}, stop ${c.stop.map((x) => f(x, 0))}`, JSON.stringify(c.damage), `stick ${f(c.stick.elevator, 3)} ${f(c.stick.aileron, 3)}`)
    }
    console.log('    final', JSON.stringify(r.final, (k, v) => (typeof v === 'number' ? +v.toFixed(2) : v)), r.hover ? 'hover ' + JSON.stringify(r.hover) : '')
  }
  if (!chosen.length) (await import('./fleet-character.mjs')).default(fleet)
}

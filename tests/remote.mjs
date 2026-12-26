// The flight worker must reproduce the page calculation to the last bit.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { begin, actions, Session } from '../src/session.js'
import { host, Remote, snapshot } from '../src/remote.js'
import { prepareApproach } from '../physics/approach.mjs'
const wind = { speed: 4, fromDeg: 30, turbulence: 0.2, seed: 271, referenceHeight: 2 }
const models = ['alouette', 'fleche', 'sillage'].map((n) => JSON.parse(readFileSync('avions/' + n + '.json')))
// Messages are copied as a browser would do, and delivered later.
function link(delay = 0) {
  const queue = []
  const worker = { postMessage: (m) => queue.push(structuredClone(m)), terminate() {} }
  const receive = host((m) => {
    const copy = structuredClone(m)
    replies.push(copy)
  })
  const replies = []
  const pump = (all) => {
    while (queue.length > (all ? 0 : delay)) receive(queue.shift())
    while (replies.length) worker.onmessage({ data: replies.shift() })
  }
  return { worker, pump }
}
let random = 7
const rand = () => (random = (random * 16807) % 2147483647) / 2147483647
let flights = 0,
  ends = 0
for (const model of models)
  for (const kind of ['field', 'final', 'demo'])
    for (const delay of [0, 1]) {
      const options = {
        model,
        solution: prepareApproach(model),
        demo: kind === 'demo',
        final: kind === 'final',
        wind,
        brake: false,
        guarded: false,
      }
      const local = new Session(begin(options), options.demo)
      const { worker, pump } = link(delay)
      const mirror = begin(options)
      const localEnds = [],
        remoteEnds = []
      let clock = 0,
        failed = false,
        sheet
      const remote = new Remote(worker, {
        failed: () => (failed = true),
        update: (m) => {
          sheet = m
          remoteEnds.push(...m.finished)
        },
      })
      remote.start(options, mirror)
      for (let i = 0; i < 1500 && !localEnds.length; i++) {
        const elapsed = 0.004 + 0.02 * rand() * (delay ? 0.5 : 1)
        clock += elapsed * 1000
        const t = local.state.time
        const cmd = {
          throttle: kind === 'final' ? (t > 1 && t < 3 ? 0.9 : 0) : 0.8,
          elevator: 0.3 * Math.sin(3 * t),
          aileron: 0.4 * Math.sin(2.1 * t),
          rudder: 0.2 * Math.cos(t),
          flaps: 0,
        }
        if (i === 60 && kind !== 'demo') {
          const value = { wind: { ...wind, speed: 6 }, guarded: true, brake: true }
          actions.conditions(local.state, value)
          remote.act('conditions', value)
        }
        if (i === 20 && kind === 'final') {
          actions.trim(local.state)
          remote.act('trim')
        }
        if (i === 5 && local.state.held) {
          actions.release(local.state)
          remote.act('release')
        }
        assert.equal(remote.tick(elapsed, cmd, clock), elapsed)
        local.advance(elapsed, cmd, (r) => localEnds.push(structuredClone(r)))
        // Display must never disturb the flight.
        remote.show(clock + 8 * rand())
        pump()
      }
      pump(true)
      flights++
      ends += localEnds.length
      assert(!failed)
      assert(local.state.ticks > 1000)
      const truth = remote.last.epoch && !remoteEnds.at(-1)?.goAround ? remote.last : sheet
      assert.deepEqual(truth.state, structuredClone(snapshot(local.state)))
      assert.deepEqual(remoteEnds, localEnds)
      assert.equal(truth.sheet, local.sheet)
      if (local.recorder.active) assert.deepEqual(truth.result, local.recorder.result)
    }
assert(ends > 4)

// Taken back a few seconds before a crash, the flight is the same on both sides again.
{
  const options = { model: models[0], wind, brake: false }
  const local = new Session(begin(options))
  const { worker, pump } = link()
  const mirror = begin(options)
  const ends = [[], []]
  const remote = new Remote(worker, { update: (m) => ends[1].push(...m.finished), failed() {} })
  remote.start(options, mirror)
  let clock = 0
  const fly = (n, elevator) => {
    for (let i = 0; i < n; i++) {
      const cmd = { throttle: 0.9, elevator: local.state.time < 5 ? (local.state.speed > 11 ? 0.2 : 0) : elevator, aileron: 0.1, rudder: 0, flaps: 0 }
      const before = ends[0].length
      local.advance(0.016, cmd, (r) => ends[0].push(structuredClone(r)))
      remote.tick(0.016, cmd, (clock += 16))
      pump(true)
      if (ends[0].length > before) return
    }
  }
  fly(1500, -0.5)
  assert(local.state.broken && mirror.broken && ends[1].length === 1)
  let answered
  local.rewind()
  remote.rewind((sheet) => (answered = sheet))
  pump(true)
  assert.equal(answered, local.sheet)
  assert(!mirror.broken && !Object.keys(mirror.damage).length)
  assert.deepEqual(snapshot(mirror), snapshot(local.state))
  fly(60, 0.3)
  assert.deepEqual(snapshot(mirror), snapshot(local.state))
  fly(1500, -0.5)
  assert.equal(ends[1].length, 2)
  assert.deepEqual(ends[1], ends[0])
  assert(ends[1][1].resumed && !ends[1][0].resumed)
}

// A worker that never answers holds the flight, then gives up.
const silent = { postMessage() {}, terminate() {} }
let failures = 0
const remote = new Remote(silent, { update() {}, failed: () => failures++ })
remote.start({}, {})
let accepted = 0
for (let t = 0; t < 20000; t += 50) if (remote.worker) accepted += remote.tick(0.05, {}, t)
assert(Math.abs(accepted - 0.2) < 1e-9)
assert.equal(failures, 1)

// Image times between and beyond two states of a steady turn.
const state = begin({ model: models[0], wind: {}, final: false })
const shown = new Remote(silent, { update() {}, failed() {} })
shown.start({}, state)
const pose = (t) => ({ ...snapshot(state), time: t, x: 20 * t, vel: [20, 0, 0], rates: [0, 0, 1], quat: [Math.cos(t / 2), 0, 0, Math.sin(t / 2)], broken: false, held: false, omega: 0 })
// The steps last one millisecond, the readings arrive between them.
const send = (id, t, rest) => shown.receive({ flight: 1, id, epoch: 0, cost: 60, rest, at: 1000 * (t + rest), state: structuredClone(pose(t)), finished: [] })
shown.tick(0.01, {}, 1000)
shown.tick(0.01, {}, 1016)
send(1, 1, 0.0002)
send(2, 1.016, 0.0007)
for (const t of [1.004, 1.012, 1.016, 1.03]) {
  shown.show(t * 1000)
  assert(Math.abs(state.x - 20 * t) < 1e-9)
  assert(Math.abs(Math.atan2(state.m[3], state.m[0]) - t) < 2e-5)
}
console.log(flights + ' flights identical to the last bit in the page and through the worker protocol')

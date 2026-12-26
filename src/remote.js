// Both ends of the flight worker. Ordinary messages only, so that no special
// server header is needed.
import { begin, actions, Session } from './session.js'
import { clamp } from '../physics/flight.mjs'

const plain = [
  'time ticks x y z charge throttle gap impact held ground broken crash damage foldAngle',
  'spared alertUntil alertAmps limited overload amps approachTrim trimActive trimFade powerTime lowPoint',
  'launchTime surfAngle servo controls floor',
].flatMap((line) => line.split(' '))
const vectors = ['vel', 'rates', 'quat', 'windAtCG']
export function snapshot(s) {
  const out = { engines: s.engines.map(({ omega, phase, prop }) => ({ omega, phase, thrust: prop.T })) }
  for (const k of plain) out[k] = s[k]
  for (const k of vectors) out[k] = s[k]
  return out
}
export function restore(s, from) {
  for (const k of plain) s[k] = from[k]
  for (const k of vectors) s[k].set(from[k])
  from.engines.forEach(({ omega, phase, thrust }, i) => {
    const engine = s.engines[i]
    engine.omega = omega
    engine.phase = phase
    engine.prop.T = thrust
  })
  s.updateRot()
}

// Worker side.
export function host(post) {
  let session,
    flight = 0,
    epoch = 0,
    cost = 0
  return (m) => {
    if (m.start) {
      session = new Session(begin(m.start), m.start.demo, m.start.habits)
      flight = m.flight
      epoch = 0
      return
    }
    if (!session || m.flight !== flight) return
    if (m.rewind) {
      const done = session.rewind()
      post({ flight, rewound: done ? snapshot(session.state) : null, sheet: session.sheet })
      return
    }
    if (m.action) {
      actions[m.action](session.state, m.value)
      return
    }
    // The page sent this before it knew that the flight had ended.
    if (m.epoch !== epoch) {
      post({ flight, id: m.id })
      return
    }
    const finished = []
    const start = performance.now()
    const cmd = session.advance(m.elapsed, m.cmd, (result) => finished.push(structuredClone(result)))
    // Milliseconds of calculation for one second of flight.
    if (m.elapsed > 0.001) cost += 0.05 * ((performance.now() - start) / m.elapsed - cost)
    if (finished.length && !finished.at(-1).goAround) epoch++
    const { recorder } = session
    post({
      flight,
      id: m.id,
      epoch,
      cost,
      // Time received but shorter than one step.
      rest: session.acc,
      at: m.at,
      state: snapshot(session.state),
      cmd: session.pilot && cmd,
      sheet: session.sheet,
      active: !!recorder.active,
      done: !!recorder.done,
      result: recorder.active ? recorder.result : null,
      finished,
    })
  }
}

// Page side. `state` is a copy for display, the worker owns the flight.
// Work left to the worker when new commands arrive, in milliseconds. More would only
// delay the sticks. Its answers can wait for the end of an image, so the page estimates
// this from the usual cost. The second value limits the unanswered time in any case.
const BEHIND = 50
const LIMIT = 0.2
export class Remote {
  flight = 0
  pending = new Map()
  waiting = 0
  delay = 6
  cost = 0
  free = 0
  constructor(worker, { update, failed }) {
    this.worker = worker
    this.failed = failed
    this.update = update
    worker.onmessage = ({ data }) => this.receive(data)
    worker.onerror = (e) => {
      e.preventDefault?.()
      this.fail()
    }
  }
  fail() {
    if (!this.worker) return
    this.close()
    this.failed()
  }
  close() {
    this.worker?.terminate()
    this.worker = null
  }
  start(options, state) {
    this.flight++
    this.state = state
    this.epoch = 0
    this.pending.clear()
    this.waiting = 0
    this.free = 0
    this.last = this.before = null
    this.worker.postMessage({ flight: this.flight, start: options })
  }
  act(action, value) {
    this.worker?.postMessage({ flight: this.flight, action, value })
  }
  // Ask for the aircraft as it was a few seconds ago. `done` runs once the page shows it.
  rewind(done) {
    this.rewound = done
    this.worker?.postMessage({ flight: this.flight, rewind: true })
  }
  // Return the time that was accepted. A worker that falls behind slows the flight down
  // instead of building up a delay between the sticks and the aircraft.
  tick(elapsed, cmd, at, soon = false) {
    const accepted = this.free - at > BEHIND ? 0 : clamp(LIMIT - this.waiting, 0, elapsed)
    if (accepted <= 0) {
      const [first] = this.pending.values()
      if (first && at - first.at > (this.last ? 3000 : 15000)) this.fail()
      return 0
    }
    const id = (this.id = (this.id || 0) + 1)
    this.pending.set(id, { elapsed: accepted, at, soon })
    this.waiting += accepted
    this.free = Math.max(this.free, at) + accepted * this.cost
    this.worker.postMessage({ flight: this.flight, id, epoch: this.epoch, elapsed: accepted, cmd, at })
    return accepted
  }
  receive(m) {
    if (m.flight !== this.flight) return
    if ('rewound' in m) {
      if (!m.rewound) return this.rewound(null)
      this.last = this.before = null
      restore(this.state, m.rewound)
      this.rewound(m.sheet)
      return
    }
    const sent = this.pending.get(m.id)
    this.pending.delete(m.id)
    this.waiting = this.pending.size ? this.waiting - sent.elapsed : 0
    if (!this.pending.size) this.free = 0
    if (!m.state) return
    // Only the reading made just before an image finds the page idle.
    if (sent.soon) this.delay += 0.1 * (Math.min(50, performance.now() - m.at) - this.delay)
    this.before = this.last
    this.last = m
    this.epoch = m.epoch
    this.cost = m.cost
    restore(this.state, m.state)
    this.update(m)
  }
  // Place the aircraft at the time of the image, between the last two states or
  // slightly beyond the last one. Waiting for a later state would add a delay.
  show(at) {
    const { last, before, state } = this
    if (!last) return
    const b = last.state
    let h = clamp(at - last.at, -100, 100) / 1000 + last.rest
    if (b.held || b.broken || last.done) h = 0
    if (h < 0 && before && before.state.time < b.time) {
      const a = before.state
      const span = b.time - a.time
      const k = clamp((span + h) / span, 0, 1)
      for (const c of ['x', 'y', 'z']) state[c] = a[c] + (b[c] - a[c]) * k
      blend(state.quat, a.quat, b.quat, k)
      h = 0
    } else {
      h = Math.max(0, h)
      state.x = b.x + b.vel[0] * h
      state.y = b.y + b.vel[1] * h
      state.z = b.z + b.vel[2] * h
      turn(state.quat, b.quat, b.rates, h)
    }
    b.engines.forEach(({ omega, phase }, i) => (state.engines[i].phase = phase + omega * h))
    state.updateRot()
  }
}
function normalize(q) {
  const l = 1 / Math.hypot(...q)
  for (let i = 0; i < 4; i++) q[i] *= l
}
function blend(out, a, b, k) {
  const sign = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -1 : 1
  for (let i = 0; i < 4; i++) out[i] = a[i] + (sign * b[i] - a[i]) * k
  normalize(out)
}
function turn(out, [a, b, c, d], [p, q, r], h) {
  const k = h / 2
  out[0] = a - k * (b * p + c * q + d * r)
  out[1] = b + k * (a * p + c * r - d * q)
  out[2] = c + k * (a * q - b * r + d * p)
  out[3] = d + k * (a * r + b * q - c * p)
  normalize(out)
}

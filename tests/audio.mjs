import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { readFileSync as read } from 'node:fs'
const WORKLET = read('src/engine-worklet.js', 'utf8')
function near(assert, label, x, expected, pct) {
  console.log(label, x, expected)
  assert(Math.abs(x / expected - 1) < pct / 100)
}
function synth(params, secs, move) {
  // runs the worklet outside the browser
  let C
  const sr = 48000,
    port = {}
  vm.runInNewContext(WORKLET, {
    AudioWorkletProcessor: class {
      constructor() {
        this.port = port
      }
    },
    registerProcessor: (n, c) => {
      C = c
    },
    sampleRate: sr,
    Math: Object.assign(Object.create(Math), { random: () => 0.5 }),
    Float32Array,
    Object,
  })
  const p = new C(),
    out = []
  for (let i = 0; i < (secs * sr) / 128; i++) {
    port.onmessage({ data: { ...params, ...(move ? move((i * 128) / sr) : {}) } })
    const L = new Float32Array(128),
      R = new Float32Array(128)
    p.process([], [[L, R]])
    out.push(...L)
  }
  return out
}
const tail = (a, s) => a.slice(-s * 48000),
  rms = (a) => Math.sqrt(a.reduce((s, v) => s + v * v, 0) / a.length)
function tone(a, f0, f1) {
  let best = 0,
    bf = 0
  for (let f = f0; f <= f1; f += 0.5) {
    let c = 0,
      s = 0
    const n = Math.min(a.length, 24000)
    for (let i = 0; i < n; i += 2) {
      const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n),
        t = (2 * Math.PI * f * i) / 48000
      c += a[i] * w * Math.cos(t)
      s += a[i] * w * Math.sin(t)
    }
    const m = c * c + s * s
    if (m > best) {
      best = m
      bf = f
    }
  }
  return bf
}
const P = { rps: 150, load: 0.7, tip: 0.72, air: 0.4, blades: 2, poles: 14, wind: 0, pan: 0, level: 1 }
test('Blade passage, level and distance', () => {
  const a = tail(synth({ ...P, dist: 15 }, 1.5), 0.6),
    b = tail(synth({ ...P, dist: 100 }, 1.8), 0.6),
    z = tail(synth({ ...P, rps: 0, load: 0, tip: 0, air: 0, dist: 15 }, 1.2), 0.4)
  near(assert, 'Blade frequency (2 x 150 rev/s)', tone(a, 280, 320), 300, 1, 'Hz')
  assert.ok(Math.max(...a.map(Math.abs)) < 1.35)
  assert.ok(rms(a) > 0.04 && rms(a) < 0.5, 'rms ' + rms(a))
  assert.ok(rms(b) < rms(a) * 0.4)
  assert.ok(rms(z) < 0.004, 'silence ' + rms(z))
})
test('Approach Doppler', () => {
  const v = 25,
    a = tail(
      synth({ ...P, dist: 70 }, 2.4, (t) => ({ dist: 70 - v * Math.max(0, t - 0.2) })),
      0.6,
    )
  near(assert, 'Received at 25 m/s towards the pilot', tone(a, 290, 350), 300 * (1 + v / 340), 1.5, 'Hz')
})
test('Propagation delay at fixed ranges', () => {
  for (const dist of [15, 120, 200]) {
    const signal = synth({ ...P, air: 0, dist, reset: false }, 2.4, (t) =>
      t < 1.6 ? { rps: 0, tip: 0, load: 0 } : {},
    )
    const delay = signal.findIndex((x) => Math.abs(x) > 1e-5) / 48000 - 1.6
    console.log('Range and delay', dist, delay)
    assert(Math.abs(delay - dist / 340) < 1 / 48000)
  }
})

import { readFileSync as read } from 'node:fs'
import { Simulation } from '../physics/sim.js'
import { g as G, dt as DT } from '../physics/constants.js'
import { rng } from '../physics/atmosphere.js'
import { polarPoint, trimAt } from '../physics/analysis.js'
import assert from 'node:assert/strict'
import test from 'node:test'
const load = (n) => JSON.parse(read('avions/' + n + '.json'))
test('Pitch damping correction to the phugoid period', () => {
  const s = new Simulation(load('alouette'))
  s.reset({ altitude: 300, speed: 12.5, pitchDeg: 1 })
  s.a.trim.aileron = 0
  const v = []
  s.prop.scale = 0
  for (let i = 0; i < 26 / DT; i++) {
    s.controls.aileron = Math.max(-1, Math.min(1, -s.euler()[0] * 1.5 - s.rates[0] * 0.2))
    s.step()
    if (i % 10 === 0) v.push(-s.vel[2])
  }
  // Period from successive maxima of climb speed, after the short period has died out.
  const pk = []
  for (let i = 150; i < v.length - 60; i++) {
    let ok = true
    for (let k = 1; k < 60; k++)
      if (v[i] < v[i - k] || v[i] < v[i + k]) {
        ok = false
        break
      }
    if (ok) pk.push(i * 0.01)
  }
  const T = (pk[pk.length - 1] - pk[0]) / (pk.length - 1)
  const V = Math.hypot(...s.vel)
  // Lanchester T = pi sqrt(2) V/g assumes no pitch damping; the first-order correction is
  // sqrt(manoeuvre margin / static margin) (Dynamics of Flight, ch. 6).
  const r = new Simulation(load('alouette')).reset(),
    q = 0.5,
    a = polarPoint(r, V, 2),
    b = polarPoint(r, V, 4),
    c = polarPoint(r, V, 2, { q })
  const w = r.a.wing,
    Cmq = (c.Cm - a.Cm) / ((q * w.mac) / (2 * V)),
    sm = -(b.Cm - a.Cm) / (b.CL - a.CL),
    mm = sm - (1.225 * w.S * w.mac * Cmq) / (4 * r.a.mass)

  const theory = ((Math.PI * Math.SQRT2 * V) / G) * Math.sqrt(mm / sm)
  console.log('Phugoid, measured / predicted', T, theory)
  assert(Math.abs(T / theory - 1) < 0.1)
})
for (const n of ['alouette', 'fleche']) {
  test(`Power off, random control inputs, energy bound (${n})`, () => {
    let worst = -1e9
    const r = rng(5)
    for (let k = 0; k < 4; k++) {
      const s = new Simulation(load(n))
      s.reset({ altitude: 400, speed: 16, pitchDeg: 2 })
      let E = s.energy()
      for (let i = 0; i < 4 / DT; i++) {
        if (i % 300 === 0)
          s.controls = { throttle: 0, aileron: 2 * r() - 1, elevator: 2 * r() - 1, rudder: 2 * r() - 1 }
        s.step()
        if (i % 50 === 49) {
          const e = s.energy() + 0.5 * s.a.prop.J * s.omega ** 2
          worst = Math.max(worst, (e - E) / s.energy())
          E = e
        }
      }
    }

    assert.ok(worst <= 1e-6, String(worst))
  })
}
test('Trim, centre of gravity, stall and flaps', () => {
  const j = load('alouette')
  const s = new Simulation(j).reset()
  const trim = trimAt(s, 13)
  assert(trim.ok && trim.LD > 5)
  function margin(s) {
    const a = polarPoint(s, 13, 1),
      b = polarPoint(s, 13, 4)
    return -(b.Cm - a.Cm) / (b.CL - a.CL)
  }
  const forward = margin(s)
  j.masses.cgPercent += 5
  const aft = margin(new Simulation(j).reset())
  console.log('Trim and margins', trim, forward, aft)
  assert(forward > 0 && Math.abs(forward - aft - 0.05) < 0.015)
  const peaks = [0, 1].map((flaps) =>
    Math.max(...Array.from({ length: 18 }, (_, i) => polarPoint(s, 9, i + 4, { flaps }).CL)),
  )
  const speed = Math.sqrt((2 * s.a.mass * G) / (1.225 * s.a.wing.S * peaks[0]))
  console.log('CL peaks, clean stall speed', peaks, speed)
  assert(peaks[1] > peaks[0] && speed > 7 && speed < 10)
})

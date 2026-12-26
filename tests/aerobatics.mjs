import assert from 'node:assert/strict'
import test from 'node:test'
import { Simulation } from '../physics/sim.js'
import { dt as DT, rad as D } from '../physics/constants.js'
import { readFileSync as read } from 'node:fs'
const model = () => JSON.parse(read('avions/fleche.json'))
const cl = (v, a = 1) => Math.max(-a, Math.min(a, v))
function hold(roll, thr, secs, laws) {
  const s = new Simulation(model())
  s.reset({ altitude: 80, speed: 22, rollDeg: roll, pitchDeg: 0 })
  const I = { a: 0, b: 0 }
  let e2 = 0,
    r2 = 0
  for (let i = 0; i < secs / DT; i++) {
    s.controls.throttle = thr
    laws(s, I)
    s.step()
    if (i > 2 / DT) {
      e2 = Math.max(e2, Math.abs(-s.z - 80))
      r2 = Math.max(
        r2,
        Math.abs(Math.atan2(Math.sin(s.euler()[0] - roll * D), Math.cos(s.euler()[0] - roll * D))),
      )
    }
  }
  return { s, e2, r2 }
}
test('Sustained inverted flight', () => {
  const { s, e2, r2 } = hold(180, 0.65, 8, (s, I) => {
    const h = 80 + s.z,
      vz = -s.vel[2],
      th = cl(0.02 * h * 1 - 0.06 * vz + I.a, 0.4)
    I.a = cl(I.a + h * DT * 0.01, 0.2)
    const e = th + 0.06 - s.euler()[1]
    s.controls.elevator = cl(-2.5 * e - 0.15 * s.rates[1])
    const [ph] = s.euler()
    s.controls.aileron = cl(
      -1.2 * Math.atan2(Math.sin(ph - Math.PI), Math.cos(ph - Math.PI)) - 0.05 * s.rates[0],
    )
  })
  console.log(
    `Inverted, 8 s, height error ${e2.toFixed(1)} m, elevator ${s.controls.elevator.toFixed(2)} (push)`,
  )
  assert.ok(e2 < 8 && r2 < 0.3 && s.controls.elevator < 0 && !s.broken)
})
for (const sd of [1, -1])
  test(`Knife edge ${sd > 0 ? 'right' : 'left'} with rudder`, () => {
    const { s, e2, r2 } = hold(90 * sd, 0.85, 7, (s, I) => {
      const h = 80 + s.z,
        vz = -s.vel[2]
      I.a = cl(I.a + h * DT * 0.02, 0.35)
      const w = cl(0.04 * h - 0.1 * vz + I.a + 0.25, 0.6),
        nose = Math.asin(cl(-s.m[6]))
      s.controls.rudder = cl(-sd * cl(3 * (w - nose)) - 0.12 * s.rates[2])
      s.controls.elevator = cl(-0.35 * s.rates[1] - 0.05)
      s.controls.aileron = cl(1.6 * Math.atan2(sd * s.m[8], sd * s.m[7]) - 0.06 * s.rates[0])
    })
    const o = s
    console.log(
      `Knife edge ${sd > 0 ? 'right' : 'left'} 7 s, height error ${e2.toFixed(1)} m, rudder ${s.controls.rudder.toFixed(2)}, sideslip ${(o.beta / D).toFixed(0)} deg, ${o.speed.toFixed(0)} m/s`,
    )
    assert.ok(e2 < 8 && r2 < 0.2 && !s.broken && s.controls.rudder * sd < 0)
  })
test('Sustained spin and recovery', () => {
  const s = new Simulation(model())
  s.reset({ altitude: 150, speed: 11, pitchDeg: 5 })
  let r = 0,
    n = 0,
    vz = 0
  for (let i = 0; i < 9 / DT; i++) {
    const t = i * DT
    s.controls =
      t < 1.2
        ? { throttle: 0, aileron: 0, elevator: 0.6, rudder: 0 }
        : t < 6.5
          ? { throttle: 0, aileron: 0, elevator: 1, rudder: 1 }
          : { throttle: 0, aileron: 0, elevator: -0.15, rudder: t < 7.3 ? -1 : 0 }
    s.step()
    if (t > 4 && t < 6.5) {
      r += Math.hypot(...s.rates)
      vz -= s.vel[2]
      n++
    }
  }
  const after = Math.hypot(...s.rates) / D
  console.log(
    `Spin ${(r / n / D).toFixed(0)} deg/s, sink ${(vz / n).toFixed(1)} m/s ; ${after.toFixed(0)} deg/s after 2.5 s of recovery`,
  )
  assert.ok(r / n / D > 120 && after < 60)
})

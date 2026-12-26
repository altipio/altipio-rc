// Two motors on one battery: directions of rotation, torque on the airframe, loss of a propeller.
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { create, ready, step, angles, rad, g } from '../physics/flight.mjs'
import { Simulation } from '../physics/sim.js'
import { Hands, handling } from '../physics/navigator.mjs'
import { design } from '../src/workshop.js'

const load = (name) => JSON.parse(readFileSync(new URL('../avions/' + name + '.json', import.meta.url)))
const near = (x, y, e, what) => assert(Math.abs(x - y) <= e, `${what}: ${x} is not ${y}`)

// The same airframe with three installations of the same total power. The single motor drives a
// disc as large as the two others together, at the same tip speed and advance ratio: diameter and
// pitch grow by √2, the speed of rotation drops by √2. Kv, resistance, no-load current and
// inertia follow from that. No aerodynamic value changes.
function mounts(twin) {
  const same = structuredClone(twin),
    single = structuredClone(twin),
    k = Math.SQRT2
  same.propulsion.rotation = 'same'
  const p = single.propulsion
  delete p.axis.y
  p.motor.kv /= k
  p.motor.resistance /= 2
  p.motor.idleAmps *= 2
  p.motor.inertia *= 4
  p.escResistance /= 2
  p.propeller.diameter *= k
  p.propeller.pitch *= k
  // Two propellers and two motors weigh as much as the single ones, on the axis.
  p.propeller.mass *= 2
  p.ratedAmps *= 2
  p.limitAmps *= 2
  for (const e of single.masses.elements) if (['motor', 'propeller'].includes(e.name)) e.y = 0
  return { single, same, opposite: twin }
}
// Full throttle at an imposed speed, wings free to roll only. `stick` holds the ailerons.
function rolling(model, speed, stick = 0, seconds = 1.2) {
  const s = create(model, { altitude: 60, speed })
  s.brake = false
  const { alpha } = level(model, speed)
  let peak = 0
  for (let i = 0; i < seconds * 1000; i++) {
    const roll = s.p
    s.setAttitude(0, alpha, 0)
    s.vel.set([speed, 0, 0])
    s.rates.set([roll, 0, 0])
    step(s, { throttle: 1, aileron: stick })
    peak = Math.max(peak, Math.abs(s.p))
  }
  return { rate: s.p, peak, watts: s.amps * s.voltage, thrust: s.thrust }
}
const incidence = new Map()
function level(model, speed) {
  const key = model.name + speed
  if (!incidence.has(key)) {
    const s = new Simulation(model).reset({ altitude: 60, speed }),
      load = (s.a.mass * g) / (0.5 * 1.225 * speed ** 2 * s.a.wing.S)
    // Lift slope of this short wing, at most the angle of a hand launch.
    incidence.set(key, { alpha: Math.min(14 * rad, load / 2.7) })
  }
  return incidence.get(key)
}
// Aileron that stops the roll, found by halving. Beyond full stick the torque wins.
function answer(model, speed) {
  const sign = -Math.sign(rolling(model, speed).rate)
  if (Math.abs(rolling(model, speed).rate) < 0.5 * rad) return 0
  if (rolling(model, speed, sign).rate * sign < 0) return Infinity
  let lo = 0,
    hi = 1
  for (let i = 0; i < 8; i++) {
    const mid = (lo + hi) / 2
    if (rolling(model, speed, sign * mid).rate * sign < 0) lo = mid
    else hi = mid
  }
  return (lo + hi) / 2
}
// Thrown at full throttle, sticks released.
function thrown(model) {
  const s = ready(model)
  let rate = 0,
    turned = 0
  for (let i = 0; i < 500 && !s.ground && !s.broken; i++) {
    step(s, { throttle: 1 })
    rate = Math.abs(s.p) > Math.abs(rate) ? s.p : rate
    turned += (s.p / rad) * 0.001
  }
  return { rate: rate / rad, turned }
}

for (const name of ['rafale4s', 'rafale6s']) {
  const set = mounts(load(name)),
    seen = {}
  for (const [mount, model] of Object.entries(set)) {
    const r = (seen[mount] = { thrown: thrown(model), at: {} })
    for (const speed of [10, 20, 35]) {
      const { rate, watts, thrust } = rolling(model, speed)
      r.at[speed] = { rate: rate / rad, stick: answer(model, speed), watts, thrust }
    }
    console.log(
      `${name} ${mount.padEnd(8)} throw ${r.thrown.rate.toFixed(0)}°/s, ${r.thrown.turned.toFixed(0)}° in 0.5 s · ` +
        Object.entries(r.at)
          .map(([v, a]) => `${v} m/s ${a.rate.toFixed(0)}°/s, ${a.stick > 1 ? 'full stick is not enough' : `stick ${(100 * a.stick).toFixed(0)} %`}, ${a.watts.toFixed(0)} W ${a.thrust.toFixed(1)} N`)
          .join(' · '),
    )
  }
  for (const speed of [10, 20, 35]) near(seen.single.at[speed].watts / seen.opposite.at[speed].watts, 1, 0.05, 'same power')
}

for (const name of ['rafale4s', 'rafale6s']) {
  const model = load(name)
  // A state and its mirror image give mirrored loads, each propeller answering for the other.
  const hub = (s, i) => {
    const { a, e1, e2, spin } = s.a.props[i],
      { prop } = s.engines[i]
    const along = (x, y, z) => [0, 1, 2].map((k) => x * a[k] + y * e1[k] + z * e2[k])
    return [...along(prop.T, prop.F1, prop.F2), ...along(-spin * prop.Q, spin * prop.M1, spin * prop.M2)]
  }
  const tilted = (sign) => {
    const s = create(model, { altitude: 60, speed: 20 })
    for (let i = 0; i < 600; i++) {
      s.setAttitude(0, 0.15, 0)
      s.vel.set([20, 5 * sign, 2])
      s.rates.set([3 * sign, 1.5, 0.8 * sign])
      s.controls.throttle = 0.9
      s.forces()
    }
    return s
  }
  const one = tilted(1),
    two = tilted(-1)
  for (const i of [0, 1]) {
    const x = hub(one, i),
      y = hub(two, 1 - i)
    // Forces across and moments about the other two axes change sign in a mirror.
    ;[1, -1, 1, -1, 1, -1].forEach((sign, k) => near(x[k], sign * y[k], 1e-9, name + ' mirror ' + k))
    assert(Math.abs(x[1]) > 1e-3 && Math.abs(x[3]) > 1e-3)
  }

  // The same with a whole flight, sticks and spin included: one propeller gone, and its mirror image.
  const flown = (sign) => {
    const s = create(model, { altitude: 60, speed: 20 })
    s.rates.set([4 * sign, 3, 0])
    s.damage[sign > 0 ? 'prop' : 'prop2'] = true
    for (let i = 0; i < 700; i++) step(s, { throttle: 0.8, elevator: 0.4, aileron: 0.3 * sign })
    return s
  }
  const right = flown(1),
    left = flown(-1)
  near(right.p, -left.p, 0.3, name + ' mirrored roll')
  near(right.q, left.q, 0.3, name + ' mirrored pitch')
  near(right.r, -left.r, 0.3, name + ' mirrored yaw')
  near(right.vz, left.vz, 0.3, name + ' mirrored climb')
  near(right.y, -left.y, 0.3, name + ' mirrored path')

  // Both motors draw on one battery: alone, a motor finds more voltage.
  const bench = (lost) => {
    const s = create(model, { altitude: 60 })
    if (lost) s.damage[lost] = true
    for (let i = 0; i < 1500; i++) {
      s.vel.fill(0)
      s.rates.fill(0)
      s.controls.throttle = 1
      s.forces()
    }
    return s
  }
  const both = bench(),
    alone = bench('prop')
  near(both.amps, 2 * both.engines[0].amps, 1e-6, 'equal shares')
  near(both.voltage, both.a.prop.cells * 4.2 - both.amps * both.a.prop.Rb, 0.2, 'common voltage')
  assert(alone.voltage > both.voltage && alone.engines[1].omega > both.engines[1].omega && alone.engines[0].amps === 0)
  assert(alone.thrust > 0.5 * both.thrust && alone.thrust < 0.6 * both.thrust)
  near(both.charge, 1 - (both.amps * 1.5) / both.a.prop.cap, 1e-3, 'charge')

  // One propeller lost in flight: the nose goes to its side at once.
  for (const [lost, side] of [['prop', -1], ['prop2', 1]]) {
    const s = create(model, { altitude: 60, speed: 20, pitchDeg: 5 })
    for (let i = 0; i < 500; i++) step(s, { throttle: 0.6 })
    s.damage[lost] = true
    step(s, { throttle: 0.6 })
    const yaw = s.moments[2]
    let slip = 0,
      turn = 0
    for (let i = 0; i < 800; i++) {
      step(s, { throttle: 0.6 })
      if (Math.abs(s.beta) > Math.abs(slip)) slip = s.beta
      if (Math.abs(s.r) > Math.abs(turn)) turn = s.r
    }
    assert(s.thrust > 0 && Number.isFinite(s.x))
    assert(yaw * side > 0 && turn * side > 0, `${name} turns to the wrong side`)
    near(yaw / (s.a.props[1].r[1] * s.thrust) * side, 1, 0.35, 'arm')
    console.log(`${name} ${lost} lost at 60 %: ${yaw.toFixed(2)} N·m, yaw ${(turn / rad).toFixed(0)}°/s, sideslip ${(slip / rad).toFixed(0)}°, bank ${(angles(s)[0] / rad).toFixed(0)}° after 0.8 s`)
  }

  // Blades reach below the belly. Turning fast they break in the grass, one side first when the
  // wings are not level. Stopped by the controller they do not.
  const s = create(model, { altitude: 0.2, speed: 12, pitchDeg: 4 })
  s.setAttitude(12 * rad, 4 * rad, 0)
  s.vz = 1
  let first
  for (let i = 0; i < 400 && !first; i++) {
    step(s, { throttle: 0.5 })
    first = Object.keys(s.damage).find((k) => k.startsWith('prop'))
  }
  assert.equal(first, 'prop2')
  assert(!s.damage.prop && s.engines[0].omega > 500 && s.engines[1].omega === 0 && s.throttle > 0)
}
{
  // Larger propellers of the workshop keep a steady thrust, on motors moved apart with their mass.
  for (const name of ['rafale4s', 'rafale6s'])
    for (const pitch of [-2, 0]) {
      const model = design(load(name), { diameter: 2, pitch }),
        s = create(model, { altitude: 60, speed: 45 }),
        seen = []
      for (let i = 0; i < 1000; i++) {
        s.setAttitude(0, 0, 0)
        s.vel.set([45, 0, 0])
        s.rates.fill(0)
        step(s, { throttle: 1 })
        if (i >= 900) seen.push(s.thrust)
      }
      near(Math.max(...seen), Math.min(...seen), 0.3, name + ' steady thrust')
      const { y } = model.propulsion.axis
      for (const e of model.masses.elements) if (e.name === 'motor') near(Math.abs(e.y), y, 1e-9, 'motor place')
    }
  // Three stopped blades: only one that hangs down reaches the ground.
  for (const phase of [0, Math.PI]) {
    const s = create(load('rafale6s'), { altitude: 0.2, speed: 25 }),
      p = s.a.props[0]
    s.setAttitude(0, 0, 0)
    s.vel.set([25, 0, 0])
    s.z = -(p.r[2] + 0.75 * p.R)
    for (const e of s.engines) Object.assign(e, { phase, omega: 0 })
    step(s, { throttle: 0 })
    assert.equal(!!s.damage.prop, phase > 0, 'stopped blades at ' + phase)
  }
}
for (const name of ['rafale4s', 'rafale6s']) {
  const { single, same, opposite } = Object.fromEntries(Object.entries(mounts(load(name))).map(([k, m]) => [k, Math.abs(rolling(m, 10).rate / rad)]))
  // What its owners saw on the real aircraft: with one motor it turned by itself.
  assert(single > 150 && same > 100 && single > 1.2 * same && opposite < 3, `${name} ${single} ${same} ${opposite}`)
}
// Thrown as in the recordings, sticks released: both climb at once and never sink.
for (const [name, height] of [['rafale4s', 2.5], ['rafale6s', 6]])
  for (const throttle of [0.6, 1]) {
    const s = ready(load(name)),
      start = -s.z
    let low = start
    for (let i = 0; i < 1000; i++) {
      step(s, { throttle })
      low = Math.min(low, -s.z)
    }
    assert(low > start - 0.05 && -s.z > height && !s.broken, `${name} thrown at ${throttle}: ${low} then ${-s.z}`)
  }
{
  // Sound of a real flight: two-blade propellers near 26 600 rpm, at 32 to 34 m/s.
  const model = load('rafale4s'),
    s = create(model, { altitude: 80, speed: 33 }),
    hands = new Hands(model, handling(model))
  let gas = 0.6
  for (let i = 0; i < 6000; i++) {
    const slow = 33 - s.speed
    gas = Math.min(1, Math.max(0, gas + 0.0003 * slow))
    step(s, { ...hands.climb(s, 0, 0.6 * (80 + s.z)), throttle: Math.min(1, Math.max(0, gas + 0.2 * slow)) })
  }
  const rpm = (s.omega * 30) / Math.PI
  console.log(`rafale4s level at ${s.speed.toFixed(1)} m/s: ${rpm.toFixed(0)} rpm, throttle ${(100 * s.throttle).toFixed(0)} %, ${(s.amps * s.voltage).toFixed(0)} W`)
  near(rpm / 26600, 1, 0.04, 'propeller speed in flight')
  assert(s.throttle > 0.65 && s.throttle < 0.95)
}
console.log('Two motors: directions, torque, battery and broken propellers OK')

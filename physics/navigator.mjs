// A demonstration pilot for any aircraft. It only moves the four sticks. Its gains come from
// the aircraft itself: how much each control turns it at a given speed.
import { Simulation } from './sim.js'
import { polarPoint, trimAt, stallPoint } from './analysis.js'
import { angles, clamp, g } from './flight.mjs'
import { rad } from './constants.js'
const { abs, cos, sin, atan2, PI, hypot, min, max, tan, atan } = Math
const wrap = (x) => atan2(sin(x), cos(x))

// Control power per unit of stick and of dynamic pressure, in newton metres.
export function handling(model) {
  const { Vs } = stallPoint(model)
  const sim = new Simulation(model).reset({ altitude: 200 })
  const { S, b, mac } = sim.a.wing
  const V = 1.7 * Vs
  const cruise = trimAt(sim, V)
  const at = (o) => polarPoint(sim, V, cruise.alpha, { elevator: cruise.elevator, iters: 180, ...o })
  const zero = at({}),
    roll = at({ aileron: 0.3 }),
    pitch = at({ elevator: cruise.elevator + 0.15 }),
    yaw = at({ rudder: 0.3 }),
    spin = at({ q: 1 }),
    turn = at({ p: 1 }),
    nose = polarPoint(sim, V, cruise.alpha + 2, { elevator: cruise.elevator, iters: 180 })
  const perStick = (pitch.Cm - zero.Cm) / 0.15
  const slope = (nose.CL - zero.CL) / (2 * rad)
  // Static thrust over weight, after one second.
  sim.reset({ altitude: 200 })
  sim.controls.throttle = 1
  for (let i = 0; i < 1000; i++) {
    sim.vel.fill(0)
    sim.rates.fill(0)
    sim.forces()
  }
  return {
    Vs,
    aileron: ((roll.Cl - zero.Cl) / 0.3) * S * b,
    elevator: perStick * S * mac,
    rudder: ((yaw.Cn - zero.Cn) / 0.3) * S * b,
    // Angle of attack for no lift, and lift for each radian.
    none: cruise.alpha * rad - zero.CL / slope,
    slope,
    loading: (sim.a.mass * g) / S,
    alpha: cruise.alpha * rad,
    trim: cruise.elevator,
    // Stick for one more radian of incidence, and for one radian per second at the test speed.
    stiff: -(nose.Cm - zero.Cm) / (2 * rad) / perStick,
    damp: (-(spin.Cm - zero.Cm) / perStick) * V,
    // Ailerons that keep one radian per second at the test speed.
    rolling: (-(turn.Cl - zero.Cl) / ((roll.Cl - zero.Cl) / 0.3)) * V,
    power: sim.thrust / (sim.a.mass * g),
    glide: zero.CL / zero.CD,
  }
}

// Angles to sticks. `hold` asks for a bank and a climb angle, in radians.
export class Hands {
  constructor(model, h = handling(model)) {
    this.h = h
    this.lift = this.push = 0
  }
  // A pitch angle, for the take-off run and the flare. `alpha` is the expected incidence.
  sticks(s, bank, theta, alpha = this.h.alpha, dt = 0.001) {
    const { h } = this,
      [phi, pitch] = angles(s)
    const q = 0.5 * 1.225 * max(0.6 * h.Vs, s.speed) ** 2
    const { xx, yy, zz } = s.a.I
    const v = max(h.Vs, s.speed)
    const p = clamp(4 * wrap(bank - phi), -2.5, 2.5)
    const aileron = (h.rolling * p) / v + (8 * xx * (p - s.p)) / (q * h.aileron)
    // In a turn the nose must also travel along the circle.
    const turn = s.speed > 0.8 * h.Vs ? (g * tan(clamp(phi, -1.2, 1.2)) * sin(phi)) / s.speed : 0
    const error = theta - pitch
    const rate = turn + 3 * error * cos(phi)
    if (!s.ground) this.push = clamp(this.push + 0.5 * error * dt, -0.3, 0.3)
    const elevator = h.trim + h.stiff * (alpha - h.alpha) + (h.damp * rate) / v + (7 * yy * (rate - s.q)) / (q * h.elevator) + this.push
    // A plain fin leaves the turn to the bank alone.
    const rudder = !s.a.controls.rudder ? 0 : clamp((-zz * (9 * -s.beta + 1.5 * (s.r - (g * sin(phi)) / max(6, s.speed)))) / (q * h.rudder), -0.6, 0.6)
    return { aileron: clamp(aileron), elevator: clamp(elevator), rudder }
  }
  // A vertical speed. The remaining error is learnt slowly.
  climb(s, bank, vertical, dt = 0.001) {
    const { h } = this,
      phi = angles(s)[0],
      v = max(s.speed, h.Vs)
    const load = 1 / max(0.4, cos(phi))
    const alpha = min(h.none + (load * h.loading) / (0.5 * 1.225 * v * v * h.slope), h.none + 1.1 / h.slope)
    const error = vertical + s.vz
    this.lift = clamp(this.lift + 0.03 * error * dt, -0.1, 0.1)
    return this.sticks(s, bank, clamp(alpha * cos(phi) + (vertical + 0.8 * error) / v + this.lift, -0.7, 0.9), alpha, dt)
  }
}

// Take-off or hand launch, one circuit on the chosen side of the field, landing. It can also
// start in the air, at a later phase.
export function tour(model, power = handling(model), phase = 0, side = -1) {
  const hands = new Hands(model, power),
    { Vs } = power
  // A powerful aircraft needs less stick for the same change.
  let scale = Math.sqrt(1.3 / power.power),
    gas = 0.45 * scale,
    descent = clamp(0.95 / power.glide, 0.06, 0.13),
    flare = 0,
    flown = 0
  return (s) => {
    const dt = 0.001
    const [, theta, psi] = angles(s),
      low = Math.cos(theta) * s.a.gear.height - Math.sin(theta) * s.a.gear.main
    const h = -s.z - max(0.03, low),
      { x, y, speed: v } = s,
      over = max(5, hypot(s.vx, s.vy))
    if (s.held) return { throttle: 0.9, elevator: 0, aileron: 0, rudder: 0, phase }
    flown += dt
    if (phase === 0 && h > 1.2 && v > 1.25 * Vs) phase++
    if (phase === 1 && x > 48) phase++
    if (phase === 2 && x < 48 && side * y > 28) phase++
    if (phase === 3 && x < -86) phase++
    if (phase === 4 && x > -86 && abs(wrap(psi)) < 0.4) phase++
    if (phase === 5 && h < 0.13 * Vs) phase++
    if (phase === 6 && s.ground) phase++
    const R = 28
    let course,
      feed = 0
    if (phase === 2 || phase === 4) {
      const offset = x - (phase === 2 ? 48 : -86),
        away = hypot(y - side * R, offset)
      course = atan2(y - side * R, offset) + side * PI / 2 + side * atan((away - R) / (1.7 * over))
      feed = side * atan((over * over) / (R * g))
    } else if (phase === 3) course = PI + atan((y - side * 2 * R) / (2.4 * over))
    else course = -atan(y / (2.4 * over))
    const wind = s.wind.speed || 0,
      from = (s.wind.fromDeg || 0) * rad
    const crab = Math.asin(clamp((wind * sin(from - course)) / max(Vs, v), -0.5, 0.5))
    const error = wrap(course + (phase >= 6 ? 0 : crab) - (phase < 6 ? atan2(s.vy, s.vx) + crab : psi))
    const limit = phase === 0 ? 0.35 : phase < 5 ? 1.05 : phase === 5 ? 0.6 : 0.12
    const bank = clamp(feed + (1.1 * over * error) / g, -limit, limit)
    const head = max(0, wind * cos(from))
    // Speeds follow the stall speed. The descent aims a little before the middle of the runway.
    const target = phase < 3 ? 1.75 * Vs : phase === 3 ? 1.6 * Vs : (phase === 4 ? 1.45 : 1.3) * Vs + 0.4 * head
    // Follow what the aircraft loses by itself, along the arc and then the runway axis.
    const togo = max(0, -36 - (phase === 4 ? min(x, -86) : x)) + (phase === 4 ? R * clamp(abs(wrap(psi)), 0, PI) : 0)
    const height = phase < 4 ? 14 : min(14, togo * descent)
    if (phase) gas = clamp(gas + 0.06 * scale * (target - v) * dt, 0, 0.75)
    if (phase === 0) {
      const rolling = s.ground && !s.a.launch
      const throttle = s.a.launch ? 1 : min(0.85, Math.sqrt(0.62 / power.power), 0.2 + 0.4 * flown)
      const lifted = clamp((v - 0.7 * Vs) / (0.5 * Vs), 0, 1)
      const pitch = rolling ? (s.a.gear.tailwheel ? 0.035 + 0.1 * clamp((v - 1.12 * Vs) / (0.15 * Vs), 0, 1) : 0.12 * lifted) : 0.16
      const c = hands.sticks(s, 0, pitch)
      if (rolling) {
        c.rudder = clamp(1.6 * wrap(-atan(y / 14) - psi) - 0.3 * s.r, -0.7, 0.7)
        if (v < 0.45 * Vs) c.elevator = s.a.gear.tailwheel ? 0.25 : 0
      }
      return { ...c, throttle, phase }
    }
    if (phase === 7) {
      const c = hands.sticks(s, 0, max(0, min(theta, 0.12)))
      const { tailwheel, skid } = s.a.gear
      // A tailwheel steers only under load, and the aircraft wants to swap ends: the stick comes
      // fully back as soon as the wing has stopped flying, and the rudder answers at once.
      const slow = v < 0.85 * Vs
      const astray = wrap(-atan(y / 14) - psi)
      return {
        aileron: 0.4 * c.aileron,
        elevator: tailwheel ? (slow ? 1 : clamp(0.12 - 0.1 * s.q, 0, 0.35)) : 0,
        rudder: skid ? 0 : tailwheel ? clamp(4 * astray - 1.2 * s.r) : clamp(1.4 * astray - 0.3 * s.r, -0.6, 0.6),
        throttle: 0,
        flaps: 1,
        phase,
      }
    }
    if (phase === 6) {
      flare += dt
      const sink = 0.22 + 0.55 * clamp(h / (0.13 * Vs), 0, 1)
      const c = hands.climb(s, clamp(bank - 0.12 * s.vy, -0.1, 0.1), -sink)
      c.rudder = clamp(1.2 * wrap(-psi) - 0.25 * s.r, -0.5, 0.5)
      return { ...c, throttle: head > 2 && !s.a.gear.skid ? 0.12 : 0, flaps: 1, phase }
    }
    const climb = clamp(0.8 * (height - h) - (phase > 3 && togo * descent < 14 ? descent * v : 0), -0.24 * Vs, 0.3 * Vs)
    const throttle = clamp(gas + scale * (0.07 * (target - v) + 0.05 * climb + 0.16 * (1 / max(0.4, cos(bank)) - 1)), 0, 1)
    return { ...hands.climb(s, bank, climb), throttle, flaps: phase > 4 ? 1 : 0, phase }
  }
}

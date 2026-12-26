import { create, attitude, rad, evaluate, g, clamp } from './flight.mjs'
import { runway } from './field.mjs'
import { stallPoint, trimAt } from './analysis.js'

// Solve the power-off glide with the actual propeller, including shaft
// friction. Only the initial state and fixed servo offsets are returned.
const glideCache = new Map()
function glide(model, brake) {
  const key = JSON.stringify([model, brake])
  if (glideCache.has(key)) return glideCache.get(key)
  const speed = 1.4 * stallPoint(model).Vs
  const s = create(model, { altitude: 100, speed })
  s.brake = brake
  s.omega = brake ? 0 : 30 * speed
  const trim = { ...s.a.trim }
  s.approachTrim = trim
  s.trimActive = true
  let alpha = 4 * rad
  const weight = s.a.mass * g
  function balance(a, e, r, y, steps) {
    Object.assign(trim, { elevator: e, aileron: r, rudder: y })
    Object.assign(s.servo, trim)
    s.vel.set([speed * Math.cos(a), 0, speed * Math.sin(a)])
    for (let i = 0; i < steps; i++) {
      s.forces()
      if (i % 16 === 0) s.updateWake()
    }
    const lift = s.F[0] * Math.sin(a) - s.F[2] * Math.cos(a)
    const drag = -s.F[0] * Math.cos(a) - s.F[2] * Math.sin(a)
    return {
      normal: Math.hypot(lift, drag) - weight,
      pitch: s.moments[1],
      roll: s.moments[0],
      yaw: s.moments[2],
      slope: Math.atan2(drag, lift),
    }
  }
  function correction(base, u, v, k, l) {
    const a = u[k] - base[k],
      b = v[k] - base[k],
      c = u[l] - base[l],
      d = v[l] - base[l]
    const det = a * d - b * c
    if (Math.abs(det) < 1e-10) return [0, 0]
    return [(b * base[l] - d * base[k]) / det, (c * base[k] - a * base[l]) / det]
  }
  let e = trim.elevator,
    r = trim.aileron,
    y = trim.rudder
  for (let i = 0; i < 4; i++) {
    const b = balance(alpha, e, r, y, i ? 220 : 650)
    if (
      Math.abs(b.normal) < 0.002 * weight &&
      Math.abs(b.pitch) < 0.001 &&
      Math.abs(b.roll) + Math.abs(b.yaw) < 0.002
    )
      break
    const [da, de] = correction(
      b,
      balance(alpha + rad, e, r, y, 180),
      balance(alpha, e + 0.05, r, y, 180),
      'normal',
      'pitch',
    )
    const [dr, dy] = correction(
      b,
      balance(alpha, e, r + 0.05, y, 180),
      balance(alpha, e, r, y + 0.05, 180),
      'roll',
      'yaw',
    )
    alpha += clamp(da, -3, 3) * rad
    e = clamp(e + clamp(0.05 * de, -0.3, 0.3))
    r = clamp(r + 0.05 * dr)
    y = clamp(y + 0.05 * dy)
  }
  const { slope } = balance(alpha, e, r, y, 360)
  // A fixed transmitter mix, independent of attitude and airspeed in flight.
  // Choose its full-power endpoint from the clean, faster glide trim.
  const fast = trimAt(create(model, { altitude: 100 }), speed * (1.8 / 1.4))
  const fastElevator = s.a.trim.elevator + (fast.ok ? fast.elevator : 0)
  const solution = { speed, alpha, slope, trim, omega: s.omega, fastElevator }
  if (glideCache.size >= 24) glideCache.clear()
  glideCache.set(key, solution)
  return solution
}

// Build-time results are keyed by the exact aircraft, never by its name.
// A workshop edit gets a fresh calculation with the edited geometry.
export function prepareApproach(model, computed) {
  const stall = stallPoint(model, computed?.stall)
  const states = {}
  for (const brake of model.propulsion.propeller.folding ? [true] : [false, true]) {
    const value = computed?.states[brake] ?? glide(model, brake)
    states[brake] = value
    glideCache.set(JSON.stringify([model, brake]), value)
  }
  return { stall, states }
}

export function approach(model, wind = {}, scenery = true, brake = model.propulsion.brake) {
  const duration = 3.5,
    site = scenery?.breeze ? scenery : null
  const s = create(model, { altitude: 6 }, wind, scenery)
  s.brake = !!(s.a.prop.folding || brake)
  const { speed, alpha, slope, trim, omega, fastElevator } = glide(model, s.brake)
  const horizontal = speed * Math.cos(slope),
    sink = speed * Math.sin(slope)
  // Allow the same time to flare on each aircraft. Derive the
  // starting range from mean advection along the descending path.
  const height = s.clearance + duration * sink
  let advance = 0
  for (let k = 0; k < 8; k++) {
    if (site) {
      advance += Math.max(0.35 * horizontal, horizontal - s.atm.speed * site.breeze(site.mark.x, site.mark.y + 14, 1.5, [0, 0, 0])[0]) / 8
      continue
    }
    const mean = s.atm.shear(s.clearance + ((height - s.clearance) * (k + 0.5)) / 8)
    const cross = clamp(mean * s.atm.wy, -0.9 * horizontal, 0.9 * horizontal)
    advance += (Math.sqrt(horizontal * horizontal - cross * cross) + mean * s.atm.wx) / 8
  }
  s.x = runway.aim - duration * Math.max(3, advance)
  s.z = -height
  if (site) {
    s.y = site.mark.y + duration * Math.max(3, advance)
    s.x = site.mark.x
  }
  s.sampleWind()
  const yaw = site ? site.heading : Math.asin(clamp(-s.windAtCG[1] / horizontal, -0.9, 0.9))
  attitude(s, 0, alpha - slope, yaw)
  s.vel.set([
    horizontal * Math.cos(yaw) + s.windAtCG[0],
    horizontal * Math.sin(yaw) + s.windAtCG[1],
    sink + s.windAtCG[2],
  ])
  s.approachTrim = { ...trim }
  s.fastElevator = fastElevator
  s.trimActive = true
  Object.assign(s.servo, trim)
  s.omega = omega
  evaluate(s)
  return s
}

// This observer has no path back to forces, controls or damage.
export function mark(s) {
  // On another site, seen as if the aircraft had come along the runway.
  const d = { ...s.touchdown, ...s.site?.landing(s.touchdown) }
  const a = s.a
  d.long = d.x - runway.aim
  d.maxOffset = Math.abs(d.y)
  d.bounces = 0
  d.first = 0
  // Keep the live damage record through rollout and subsequent bounces.
  d.damage = s.damage
  d.vs = stallPoint(a.json).Vs
  return d
}
export function assess(d, damage = d.damage) {
  const { abs, min, max } = Math
  const bank = abs(d.bank),
    crab = abs(d.crab),
    side = abs(d.y)
  const nose = d.kind === 'front' || d.kind === 'nose'
  const wing = ['left', 'right'].includes(d.kind)
  const hard = d.sink > 0.85
  const fast = d.air > 1.5 * d.vs
  const slow = d.air < 0.98 * d.vs
  const cause = wing
    ? 'wingStrike'
    : nose
      ? 'noseFirst'
      : d.separated > 0.1
        ? 'lostLift'
        : slow
          ? 'lowSpeed'
          : bank > 6
            ? 'uneven'
            : crab > 6
              ? 'crab'
              : abs(d.lateral) > 1
                ? 'drift'
                : hard
                  ? 'late'
                  : fast
                    ? 'fast'
                    : d.bounces
                      ? 'rebound'
                      : side > 1
                        ? 'offAxis'
                        : abs(d.long) > 5
                          ? d.long > 0
                            ? 'long'
                            : 'short'
                          : d.maxOffset > 5
                            ? 'excursion'
                            : 'smooth'
  const penalty =
    min(4, max(0, d.sink - 0.5) * 2 + (nose || wing ? 2 : 0) + (fast || slow ? 1 : 0)) +
    min(2, (max(0, bank - 3) + max(0, crab - 4)) / 7 + max(0, abs(d.lateral) - 0.5)) +
    max(0, crab - 20) / 5 +
    min(2, max(0, side - 0.5) + max(0, abs(d.long) - 3) / 8) +
    min(2, d.bounces + (d.maxOffset > 5 ? 2 : 0))
  let ceiling = 10
  for (const [part, level] of Object.entries(damage || {})) {
    if (!level) continue
    const lost = level === 2 || part.startsWith('prop') || part === 'spar'
    ceiling = min(ceiling, lost ? 2 : 5)
  }
  return { cause, score: max(0, min(ceiling, Math.round(10 - penalty))) }
}

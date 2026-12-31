import { paved, collision } from './field.mjs'
import { propKey } from './power.js'
const { abs, sin, cos, atan2, max, min, hypot, tanh } = Math
const rad = Math.PI / 180

// Single equivalent cantilever in series with the tyre. See SOURCES.md.
export function legSpec(gear) {
  const d = gear.wire || 0.004
  const arm = gear.arm || 0.135
  const stiffness = (3 * 200e9 * Math.PI * d ** 4) / (64 * arm ** 3)
  return {
    k: gear.wire ? 1 / (1 / stiffness + 1 / gear.tire) : gear.spring,
    yieldForce: (1.25e9 * Math.PI * d ** 3) / (32 * arm),
    travel: arm * 0.16,
  }
}
function stop(s, reason) {
  s.broken = true
  s.crash = reason
}
function velocity(s, x, y, z) {
  const { p, q, r, m } = s
  const u = q * z - r * y,
    v = r * x - p * z,
    w = p * y - q * x
  return [
    s.vx + m[0] * u + m[1] * v + m[2] * w,
    s.vy + m[3] * u + m[4] * v + m[5] * w,
    s.vz + m[6] * u + m[7] * v + m[8] * w,
  ]
}
function touch(s, kind, dz) {
  // A skid transfers the local normal impact to the shell. The first
  // damage level leaves the skid usable. Deep penetration still stops it.
  const limit = s.a.gear.shellImpactSpeed
  if (limit && dz >= limit && ['skid', 'belly', 'nose', 'rear', 'roof'].includes(kind)) {
    if (s.protectedGear) s.spared = true
    else s.damage.shell = 1
  }
  if (!s.ground && !s.wasOnGround) {
    s.touchdown = {
      x: s.x,
      y: s.y,
      sink: s.vz,
      air: s.speed,
      bank: atan2(s.m[7], s.m[8]) / rad,
      crab: atan2(s.m[3] * s.vx - s.m[0] * s.vy, s.m[0] * s.vx + s.m[3] * s.vy) / rad,
      kind,
      lateral: s.vy,
      ...(s.site && { vx: s.vx }),
      separated: s.separation,
    }
    s.contact = kind
    s.contactSink = dz
  }
  s.ground = true
  s.impact = max(s.impact, dz)
}
function force(s, add, x, y, z, X, Y, normal) {
  const m = s.m
  add(
    s,
    x,
    y,
    z,
    m[0] * X + m[3] * Y - m[6] * normal,
    m[1] * X + m[4] * Y - m[7] * normal,
    m[2] * X + m[5] * Y - m[8] * normal,
  )
}
function scrape(s, add, point) {
  const { m, a, damage } = s
  let { x, y, z, prop, kind } = point
  if (prop) {
    const engine = s.engines[point.engine],
      p = a.props[point.engine],
      key = propKey(point.engine)
    if (damage[key] || (p.folding && engine.omega < 45)) return
    // Envelope of the swept disc, individual blade projection at low RPM.
    const { r, R, e1, e2 } = p
    const down = (v) => m[6] * v[0] + m[7] * v[1] + m[8] * v[2]
    const u = down(e1),
      v = down(e2)
    let reach = hypot(u, v)
    if (engine.omega <= 80) {
      // Older aircraft keep the two blade rule of their recorded flights.
      if (p.blades === 2 || a.props.length === 1) reach = abs(-u * cos(engine.phase) + v * sin(engine.phase))
      else {
        // The lowest of the blades.
        const lead = engine.phase + atan2(v, u),
          step = (2 * Math.PI) / p.blades
        reach *= cos(lead - step * Math.round(lead / step))
      }
    }
    if (s.z + down(r) + R * reach < 0) return
    const [dx, dy, dz] = velocity(s, x, y, z)
    const energy = 0.5 * p.inertia * engine.omega ** 2 + 0.5 * p.blow * (dx * dx + dy * dy + dz * dz)
    if (energy > 0.32) {
      if (s.protectedGear) {
        s.spared = true
        return
      }
      // The other motor, if any, keeps pulling: the thrust is no longer on the axis.
      damage[key] = true
      s.amps -= engine.amps
      engine.omega = engine.amps = 0
      if (s.propsLost) s.amps = s.throttle = 0
    }
    return
  }
  const depth = s.z + m[6] * x + m[7] * y + m[8] * z
  s.gap = min(s.gap, -depth)
  if (depth < 0) return
  const [dx, dy, dz] = velocity(s, x, y, z)
  touch(s, kind, dz)
  const tip = !!y
  const k = tip ? 1350 : 6800
  const normal = max(0, k * depth + (tip ? 7 : 38) * dz)
  if (tip && depth > 0.01) {
    if (s.protectedGear) s.spared = true
    else damage[kind] = true
  }
  if (depth > (tip ? 0.048 : 0.03)) return stop(s, tip ? 'wing' : 'airframe')
  const friction = (-normal * (tip ? 0.35 : 0.48)) / max(0.25, hypot(dx, dy))
  force(s, add, x, y, z, friction * dx, friction * dy, normal)
}
// On a hill the same contacts are worked out in axes laid on the ground under the aircraft.
const land = [0, 0, 0]
const kept = { m: new Float64Array(9), vel: new Float64Array(3) }
export function slopeContacts(s, add, dt) {
  const { site, m, vel, x, y, z } = s
  const [height, px, py] = site.ground(x, y, land)
  s.floor = height
  const object = s.probes && site.collision(s)
  if (object) return stop(s, object)
  if (!px && !py) return contacts(s, add, dt)
  // Rotation that takes the normal of the ground to the vertical.
  const c = 1 / Math.sqrt(1 + px * px + py * py),
    a = -px * c,
    b = -py * c,
    k = 1 / (1 + c)
  // The normal points to (a, b, -c) in north, east, down.
  const R = [1 - k * a * a, -k * a * b, a, -k * a * b, 1 - k * b * b, b, -a, -b, c]
  kept.m.set(m)
  kept.vel.set(vel)
  for (let i = 0; i < 3; i++) {
    const [d, e, f] = [R[3 * i], R[3 * i + 1], R[3 * i + 2]]
    for (let j = 0; j < 3; j++) m[3 * i + j] = d * kept.m[j] + e * kept.m[3 + j] + f * kept.m[6 + j]
    vel[i] = d * kept.vel[0] + e * kept.vel[1] + f * kept.vel[2]
  }
  s.z = (z + height) * c
  contacts(s, add, dt)
  m.set(kept.m)
  vel.set(kept.vel)
  s.z = z
}
export function contacts(s, add, dt) {
  if (!s.field?.height) return flatContacts(s, add, dt)
  // The flying area stays level. Outside it, use local ground for the
  // undercarriage and absolute elevations for buildings and trees.
  s.floor = s.field.height(s.x, s.y)
  const z = s.z
  s.z += s.floor
  flatContacts(s, add, dt)
  s.z = z
}
// At rest a tyre holds: its rubber bends by about 2 mm, then it slips. The bend grows with the
// slightest movement, and disappears as soon as the wheel really moves.
const BEND = 0.002,
  SLOW = 0.25
function hold(bend, i, along, lateral, dt) {
  const still = max(0, 1 - hypot(along, lateral) / SLOW)
  let x = bend[i] + (along * dt) / BEND,
    y = bend[i + 1] + (lateral * dt) / BEND
  const most = (2.5 * still) / max(2.5 * still, hypot(x, y), 1e-9)
  bend[i] = x * most
  bend[i + 1] = y * most
}
function flatContacts(s, add, dt) {
  const { a, m, legs, damage } = s,
    b = a.gear
  s.wasOnGround = s.ground
  s.touchdown = null
  s.ground = false
  s.gap = -s.z
  if (s.probes && !s.site) {
    const object = collision(s)
    if (object) return stop(s, object)
  }
  if (-s.z > max(a.wing.span * 0.6, a.body.nose + b.height, -a.body.rear)) return
  for (const point of s.hull) {
    scrape(s, add, point)
    if (s.broken) return
  }
  for (let i = 0; i < s.wheels.length; i++) {
    if (damage[i] === 2 || s.gearDown < 0.97) continue
    const [x, y, z] = s.wheels[i],
      bend = s.bend
    const Xw = s.x + m[0] * x + m[1] * y + m[2] * z,
      Yw = s.y + m[3] * x + m[4] * y + m[5] * z
    const grass = !!s.site || !paved(s.field, Xw, Yw)
    const rough = grass ? 0.0025 * sin(Xw * 5 + Yw * 2) * sin(Yw * 7 - Xw * 3) : 0
    const depth = s.z + m[6] * x + m[7] * y + m[8] * z + rough
    s.gap = min(s.gap, -depth)
    if (depth < 0) {
      bend[2 * i] = bend[2 * i + 1] = 0
      continue
    }
    const [dx, dy, dz] = velocity(s, x, y, z)
    touch(s, b.skid ? 'skid' : i === 0 ? (b.tailwheel ? 'tail' : 'front') : 'main', dz)
    const tail = b.tailwheel && i === 0
    const steer = i === 0 ? (tail ? -1 : 1) * b.steer * rad * s.servo.rudder : 0
    const yaw = atan2(m[3], m[0]) + steer,
      c = cos(yaw),
      d = sin(yaw)
    const along = c * dx + d * dy,
      lateral = c * dy - d * dx
    hold(bend, 2 * i, along, lateral, dt)
    const slip = lateral / (0.24 + 0.12 * abs(along)) + bend[2 * i + 1]
    const friction = (b.skid ? 0.42 : grass ? 0.52 : 0.83) * (tail ? 0.72 : 1)
    const corner = -friction * tanh(slip) * (1 - (0.32 * slip ** 2) / (4 + slip ** 2))
    const k = legs.k * (grass ? 0.7 : 1) * (tail ? 0.47 : 1)
    const damping = b.damping * (grass ? 1.65 : 1) * (tail ? 0.46 : 1)
    let elastic = k * depth
    if (!b.skid) {
      // Return to the yield surface. Plastic work is lost, the unloaded
      // wheel remains higher even on a subsequent bounce or go-around.
      const limit = (legs.yieldForce * (tail ? 0.48 : 1)) / hypot(1, corner)
      if (elastic > limit && s.protectedGear) s.spared = true
      else if (elastic > limit) {
        s.wheels[i][2] -= (elastic - limit) / k
        elastic = limit
        const set = a.wheels[i][2] - s.wheels[i][2]
        damage[i] = 1
        if (set > legs.travel * (tail ? 0.5 : 1)) {
          damage[i] = 2
          continue
        }
      }
    } else if (depth > 0.03) return stop(s, 'skid')
    const normal = max(0, elastic + damping * dz)
    const side = normal * corner
    const resistance = b.skid ? (grass ? 0.38 : 0.23) : grass ? 0.136 : 0.053
    let roll = -resistance * normal * tanh(along * 5 + bend[2 * i])
    if (!b.skid) {
      // Wheel inertia divided by radius squared. Limit the impulse to
      // reach pure rolling and the tyre's remaining friction circle.
      const mass = tail ? 0.005 : 0.013
      const grip = normal * Math.sqrt(max(0, friction ** 2 - corner ** 2))
      const spin = min(grip, max(-grip, ((along - s.rim[i]) * mass) / dt))
      s.rim[i] += (spin * dt) / mass
      roll -= spin
    }
    force(s, add, x, y, z, c * roll - d * side, d * roll + c * side, normal)
  }
}

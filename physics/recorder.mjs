import { mark } from './approach.mjs'
import { dt, rad, clamp } from './flight.mjs'
const { abs, hypot, max, min, atan2, asin, PI } = Math
const wrap = (x) => atan2(Math.sin(x), Math.cos(x))
export function conditions(s) {
  const w = s.wind
  return [
    w.speed || 0,
    w.fromDeg || 0,
    w.turbulence || 0,
    s.a.prop.folding ? 'fold' : s.brake ? 'brake' : 'free',
    ...(w.referenceHeight && w.speed ? [w.referenceHeight] : []),
  ].join('/')
}

// Observe completed physics ticks. Never send inputs to the flight model.
export class Recorder {
  constructor(s, demo = false) {
    this.demo = demo
    this.result = {
      name: s.a.name,
      configuration: JSON.stringify([
        s.a.wing.span,
        s.a.mass,
        s.a.xcg,
        s.a.prop.diameter,
        s.a.prop.pitch,
        s.a.prop.cells,
        s.limitAmps,
      ]),
      span: s.a.wing.span,
      hand: !!s.a.launch,
      tailwheel: !!s.a.gear.tailwheel,
      demo,
      conditions: conditions(s),
      ratings: [],
    }
    this.previousRoll = atan2(s.m[7], s.m[8])
    this.wasGround = !s.held && -s.z - s.floor < s.clearance + 0.05
    this.runDistance = 0
    this.lastVz = s.vz
  }
  update(s, c) {
    if (s.held || this.done) return
    const { elevator = 0, aileron = 0, rudder = 0 } = c,
      throttle = s.unpowered ? 0 : c.throttle || 0
    const t = s.time,
      d = this.result,
      h = -s.z - s.floor - s.clearance,
      gs = hypot(s.vx, s.vy)
    if (this.active || s.broken) {
      d.damage = s.damage
      if (s.touchdown && !d.landing) {
        d.landing = mark(s)
        d.touchSpeed = s.contactSink
        this.clear = 0
      }
      const l = d.landing
      if (l) {
        l.maxOffset = max(l.maxOffset, abs(s.site ? s.site.landing(s).y : s.y))
        if (s.ground) {
          if (this.clear >= 0.01) {
            if (!l.bounces) l.first = this.clear
            l.bounces++
          }
          this.clear = 0
        } else {
          this.clear = max(this.clear, s.gap)
          if (h > 1 && throttle > 0.25 && !s.broken) {
            d.goAround = true
            this.done = true
            return true
          }
        }
      }
    }
    if (s.broken) {
      if (this.active || this.start != null) {
        d.crash = s.crash
        if (this.last) d.shock = this.last
        this.done = true
        return true
      }
      return
    }
    // The last state before a contact that breaks the aircraft.
    const l = (this.last ??= {})
    l.sink = s.vz
    l.air = s.speed
    l.bank = atan2(s.m[7], s.m[8]) / rad
    l.pitch = asin(clamp(-s.m[6])) / rad
    l.separated = s.separation
    if (!this.active) {
      if (this.wasGround && this.start == null && (gs > 0.35 || throttle > 0.08)) {
        this.start = t - dt
        this.runDistance = 0
      }
      if (s.ground) {
        this.wasGround = true
        this.off = null
        if (gs < 0.18 && throttle < 0.04) this.start = null
        if (this.start != null) this.runDistance += gs * dt
        return
      }
      this.off ??= t
      if (this.wasGround && (h < 0.12 || t - this.off < 0.1)) return
      this.active = true
      d.conditions = conditions(s)
      d.takeoffTime = this.off
      if (this.start != null) {
        d.run = this.runDistance
        d.runTime = this.off - this.start
        d.spans = d.run / d.span
      }
    }
    if (s.ground) {
      if (this.touch == null) {
        d.touchSpeed ??= s.impact
        this.high = null
        this.glide = null
        this.roll = null
        this.rudder = null
        this.lastVz = 0
      }
      this.touch ??= t
      if (t - this.touch > 0.45 && gs < 0.32 && (throttle < 0.08 || s.damage.prop)) {
        d.landed = true
        this.done = true
        return true
      }
      return
    }
    this.touch = null
    d.duration = t - d.takeoffTime
    d.peak = max(d.peak || 0, h + s.floor)
    d.path = (d.path || 0) + gs * dt
    d.maxSpeed = max(d.maxSpeed || 0, s.speed)
    const phi = atan2(s.m[7], s.m[8]),
      theta = asin(clamp(-s.m[6]))
    const delta = wrap(phi - this.previousRoll)
    this.previousRoll = phi
    if (h < 0.5) {
      this.high = null
      this.glide = null
      return
    }
    const level = abs(phi) < 12 * rad && abs(s.vz) < 1.5
    if (level && throttle > 0.94) d.top = max(d.top || 0, s.speed)
    // Integrate the actual bank, not body p (a pitch loop can also cross ±pi).
    if (!this.roll && level && abs(aileron) > 0.15 && throttle >= 0.28 && throttle <= 0.75)
      this.roll = { t: t - dt, sign: Math.sign(aileron), angle: 0, turns: 0, peak: 0 }
    const r = this.roll
    if (r) {
      r.peak = max(r.peak, aileron * r.sign)
      r.angle += delta * r.sign
      if (abs(theta) > 65 * rad || t - r.t > 16) this.roll = null
      else if (r.stop != null) {
        if (abs(s.p) < 0.15 || s.p * r.sign <= 0 || t - r.stop > 1 || aileron * r.sign < -0.1) {
          if (d.overrun == null && aileron * r.sign >= -0.1) d.overrun = max(0, (r.angle - r.release) / rad)
          this.roll = null
        }
      } else {
        if (r.angle >= (r.turns + 1) * 2 * PI && r.peak >= 0.55) {
          r.turns++
          if (r.turns === 1) d.turn ??= t - r.t
          if (r.turns === 3) d.three ??= t - r.t
        }
        if (aileron * r.sign < 0.12) {
          if (r.angle > 1.8 * PI && r.peak >= 0.55) {
            r.stop = t
            r.release = r.angle
          } else this.roll = null
        }
      }
    }
    const idle = throttle < 0.025
    if (idle && abs(phi) < 10 * rad && s.vz > 0.15 && abs(s.q) < 0.16 && s.speed > 3) {
      const g = (this.glide ??= { t, z: s.z, x: s.x, y: s.y, v: s.speed, air: 0 })
      if (abs(s.speed - g.v) > g.v * 0.07) this.glide = null
      else {
        const loss = s.z - g.z,
          distance = hypot(s.x - g.x, s.y - g.y)
        const vertical = s.airVertical
        if (t > g.t) g.air += Math.sqrt(max(0, s.speed ** 2 - vertical ** 2)) * dt
        if (t - g.t >= 1.5 && loss > 0.5 && t - g.t > (d.glideTime || 0)) {
          d.glideTime = t - g.t
          d.loss = loss
          d.distance = distance
          d.ratio = distance / loss
          d.airRatio = g.air / loss
        }
      }
    } else this.glide = null
    // Look back to the peak of wing CL before a clear loss of lift.
    if (
      !d.stall &&
      idle &&
      elevator > 0.05 &&
      s.alpha > 6 * rad &&
      abs(phi) < 20 * rad &&
      abs(aileron) < 0.25
    ) {
      if (!this.peak || s.wingCL > this.peak.cl || t - this.peak.t > 2) {
        this.peak = { t, cl: s.wingCL, v: s.speed, h, theta, phi }
      }
      const p = this.peak
      if (s.separation > 0.1 && s.wingCL < 0.95 * p.cl) {
        d.stall = p.v
        this.drop = p
        d.wing = 0
        d.dip = 0
        d.drop = 0
      }
    } else this.peak = null
    const p = this.drop
    if (p) {
      d.dip = max(d.dip, (p.theta - theta) / rad)
      d.drop = max(d.drop, p.h - h)
      const excursion = wrap(phi - p.phi) / rad
      if (abs(excursion) > abs(d.wing)) d.wing = excursion
      if (t - p.t >= 3 || (t - p.t > 0.6 && d.dip > 5 && s.vz <= 0)) this.drop = null
    }
    if (level && abs(rudder) > 0.36 && abs(rudder) < 0.65 && abs(aileron) < 0.08) this.rudder ??= { t, phi }
    if (this.rudder) {
      if (abs(rudder) < 0.36 || abs(rudder) > 0.65 || abs(aileron) > 0.08) this.rudder = null
      else if (t - this.rudder.t >= 1.5) {
        d.rudder ??= wrap(phi - this.rudder.phi) / rad
        this.rudder = null
      }
    }
    if (abs(elevator) < 0.05 && abs(aileron) < 0.08 && abs(rudder) < 0.08 && abs(phi) < 15 * rad) {
      if (this.lastVz < 0 && s.vz >= 0) {
        if (this.high != null && t - this.high > 2) d.oscillation ??= t - this.high
        this.high = t
      }
    } else this.high = null
    this.lastVz = s.vz
    if (theta > 78 * rad && s.speed < 2.5 && throttle > 0.15) {
      this.hover ??= { t, sum: 0, p: 0, n: 0 }
      const b = this.hover
      b.n++
      b.sum += throttle
      b.p += s.p / rad
      if (t - b.t > 0.75) {
        d.hover = b.sum / b.n
        d.hoverRoll = b.p / b.n
      }
    } else this.hover = null
  }
}

// Only compare like-for-like flights, using five observations per quantity.
export function medianSheet(log, ref) {
  const same = log.filter(
    (f) =>
      f.name === ref.name &&
      f.configuration === ref.configuration &&
      f.conditions === ref.conditions &&
      !f.demo &&
      !f.mixed &&
      !f.resumed,
  )
  const result = { ...ref, median: true, ratings: [] }
  for (const key of new Set(same.concat(ref).flatMap(Object.keys)))
    if (
      !['span', 'saved'].includes(key) &&
      (typeof ref[key] === 'number' || same.some((f) => typeof f[key] === 'number'))
    ) {
      const series = same
        .map((f) => f[key])
        .filter(Number.isFinite)
        .slice(0, 5)
      result[key] = series.length === 5 ? series.sort((a, b) => a - b)[2] : undefined
    }
  return result
}

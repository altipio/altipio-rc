// Six-degree-of-freedom flight model. No DOM, no 3D, no clock, no Math.random.
// World axes: north, east, down (ground at z = 0). Body axes: forward, right, down. SI, radians.
//
// Lift comes from a non-linear lifting line: every strip of every surface carries a horseshoe
// vortex whose strength follows its own section polar, and every strip feels all the others.
// Induced drag, tail downwash, aileron adverse yaw, tip stall and ground effect (mirror
// vortices) are therefore results, not inputs.
import { buildAircraft } from './aircraft.js'
import { Propeller } from './propeller.js'
import { Atmosphere } from './atmosphere.js'
import { dt as DT, g as G, rad, clamp } from './constants.js'
import { contacts, slopeContacts, legSpec } from './contact.mjs'
import { collisionProbes, foldTip, wheels, hull, restHeight } from './geometry.js'
import { buildAIC, updateWake } from './wake.js'
import { jetStation, propKey } from './power.js'
import { forces } from './loads.js'
const AIC_EVERY = 16 // steps between two rebuilds of the influence matrices
export class Simulation {
  constructor(json, { wind = {}, rho = 1.225 } = {}) {
    this.a = buildAircraft(json)
    this.atm = new Atmosphere({ rho })
    // Flying site, when it is not the field, and height of its ground under the aircraft.
    this.site = null
    this.floor = 0
    this.wind = wind
    const s = this.a.strips,
      n = (this.n = s.length),
      F = (k) => Float64Array.from({ length: n * 3 }, (_, i) => s[(i / 3) | 0][k][i % 3])
    for (const strip of s) {
      strip.stations = this.a.props.map((p) => jetStation(p, strip.r))
      strip.flapDrag = 1.7 * Math.pow(strip.e, 1.38)
    }
    for (const point of this.a.stations) point.stations = this.a.props.map((p) => jetStation(p, point.r))
    this.centres = F('r')
    this.chordAxes = F('c')
    this.normals = F('n')
    this.spanAxes = F('m')
    this.starts = F('A')
    this.ends = F('E')
    this.chords = Float64Array.from(s, (q) => q.chord)
    this.widths = Float64Array.from(s, (q) => q.span)
    this.surfaceIds = Int32Array.from(s, (q) => q.surf)
    this.normalInfluence = new Float64Array(n * n) // normal wash at 3/4 chord per unit circulation
    this.vectorInfluence = new Float64Array(n * n * 3) // wash vector at 1/4 chord per unit circulation
    this.wash = new Float64Array(4 * n)
    this.pass = 0
    this.circulation = new Float64Array(n)
    this.delayedCirculation = new Float64Array(n)
    this.attached = new Float64Array(n)
    this.deflections = new Float64Array(n)
    this.incidence = new Float64Array(n)
    this.re = new Float64Array(n)
    const I = this.a.I,
      // The air carried by the wing resists a change of roll rate like a mass, but does not turn with it.
      xx = I.xx + 1.225 * this.a.carried,
      det = xx * I.zz - I.xz * I.xz
    this.inv = { xx: I.zz / det, zz: xx / det, xz: I.xz / det, yy: 1 / I.yy }
    // One entry for each motor: its propeller, speeds and current. `amps` below is their sum.
    this.engines = this.a.props.map((p) => ({
      prop: new Propeller(p),
      omega: 0,
      phase: 0,
      amps: 0,
      wakeVi: 0,
      angularAcceleration: 0,
      limited: false,
      Va: 0,
      V1: 0,
      V2: 0,
    }))
    this.polar = {}
    this.sectionResult = {}
    this.windSample = [0, 0, 0]
    this.controls = { throttle: 0, aileron: 0, elevator: 0, rudder: 0, flaps: 0 }
    this.vel = new Float64Array(3)
    this.rates = new Float64Array(3)
    this.quat = new Float64Array(4)
    this.m = new Float64Array(9)
    this.F = new Float64Array(3)
    this.moments = new Float64Array(3)
    this.aeroF = new Float64Array(3)
    this.aeroM = new Float64Array(3)
    this.U = new Float64Array(3)
    this.gx = new Float64Array(3)
    this.gy = new Float64Array(3)
    this.jetVelocity = new Float64Array(3)
    this.netForce = new Float64Array(3)
    this.netMoment = new Float64Array(3)
    this.surfAngle = { ailR: 0, ailL: 0, elv: 0, rud: 0, flap: 0 }
    this.windAtCG = new Float64Array(3)
    this.windGradientX = new Float64Array(3)
    this.windGradientY = new Float64Array(3)

    // Fuselage-height dihedral effect (DATCOM §5.2.2, item 1 form, 1.2 sqrt(A) (zw/b)(2d/b) per rad).
    const wg = this.a.wing
    this.clBetaZ = 1.2 * Math.sqrt(wg.AR) * (this.a.zWing / wg.b) * ((2 * this.a.dFus) / wg.b)
  }

  set wind(wind) {
    this.weather = wind
    if (this.atm.seed !== (wind.seed ?? 1)) {
      this.atm.seed = wind.seed ?? 1
      this.atm.build()
    }
    this.atm.reference = wind.referenceHeight ?? 0
    this.atm.thermal = wind.thermal || null
    this.atm.set(wind.speed || 0, wind.fromDeg || 0, wind.turbulence || 0)
  }
  get wind() {
    return this.weather
  }
  get vx() {
    return this.vel[0]
  }
  set vx(v) {
    this.vel[0] = v
  }
  get vy() {
    return this.vel[1]
  }
  set vy(v) {
    this.vel[1] = v
  }
  get vz() {
    return this.vel[2]
  }
  set vz(v) {
    this.vel[2] = v
  }
  get p() {
    return this.rates[0]
  }
  set p(v) {
    this.rates[0] = v
  }
  get q() {
    return this.rates[1]
  }
  set q(v) {
    this.rates[1] = v
  }
  get r() {
    return this.rates[2]
  }
  set r(v) {
    this.rates[2] = v
  }

  // The first propeller stands for all in displays and measurements. Writing a speed or an angle
  // sets every motor.
  get prop() {
    return this.engines[0].prop
  }
  get omega() {
    return this.engines[0].omega
  }
  set omega(v) {
    for (const engine of this.engines) engine.omega = v
  }
  get phase() {
    return this.engines[0].phase
  }
  set phase(v) {
    for (const engine of this.engines) engine.phase = v
  }
  get wakeVi() {
    return this.engines[0].wakeVi
  }
  set wakeVi(v) {
    for (const engine of this.engines) engine.wakeVi = v
  }
  get thrust() {
    let sum = 0
    for (const { prop } of this.engines) sum += prop.T
    return sum
  }
  get load() {
    let sum = 0
    for (const { prop } of this.engines) sum += prop.Q
    return sum
  }
  get propsLost() {
    return this.engines.every((_, i) => this.damage[propKey(i)])
  }
  get airVertical() {
    return this.vz - this.windAtCG[2]
  }
  get speed() {
    return Math.hypot(this.vx - this.windAtCG[0], this.vy - this.windAtCG[1], this.airVertical)
  }
  get alpha() {
    const R = this.m,
      x = this.vx - this.windAtCG[0],
      y = this.vy - this.windAtCG[1],
      z = this.airVertical
    return Math.atan2(x * R[2] + y * R[5] + z * R[8], x * R[0] + y * R[3] + z * R[6])
  }
  get beta() {
    const R = this.m
    return Math.asin(
      clamp(
        ((this.vx - this.windAtCG[0]) * R[1] +
          (this.vy - this.windAtCG[1]) * R[4] +
          this.airVertical * R[7]) /
          Math.max(this.speed, 1e-9),
      ),
    )
  }
  get lift() {
    return this.aeroF[0] * Math.sin(this.alpha) - this.aeroF[2] * Math.cos(this.alpha)
  }
  get drag() {
    return (
      -(this.aeroF[0] * this.U[0] + this.aeroF[1] * this.U[1] + this.aeroF[2] * this.U[2]) /
      Math.max(1e-9, Math.hypot(...this.U))
    )
  }
  forces(frozen = false) {
    forces(this, frozen)
  }
  updateWake() {
    updateWake(this)
  }
  // altitude above ground of the CG; speed is airspeed; flight path horizontal unless slopeDeg given.
  reset({
    altitude = 0,
    speed = 0,
    pitchDeg = 0,
    rollDeg = 0,
    headingDeg = 0,
    slopeDeg = 0,
    x = 0,
    y = 0,
    onGround = false,
    soc = 1,
  } = {}) {
    const R = Math.PI / 180
    this.approachTrim = null
    this.launchTime = undefined
    this.trimActive = false
    this.trimFade = 0
    this.powerTime = 0
    this.lowPoint = -Infinity
    this.fastElevator = undefined
    this.time = 0
    this.ticks = 0
    this.setAttitude(rollDeg * R, pitchDeg * R, headingDeg * R)
    this.x = x
    this.y = y
    this.z = -altitude
    this.floor = this.site ? this.site.height(x, y) : 0
    this.rates.fill(0)
    this.vel.fill(0)
    this.broken = false
    this.crash = ''
    if (this.probes && this.foldAngle) this.probes = collisionProbes(this.a)
    this.foldAngle = 0
    this.damage = {}
    this.ground = false
    this.touchdown = null
    this.clearance = restHeight(this.a)
    this.wheels = wheels(this.a)
    this.legs = legSpec(this.a.gear)
    this.hull = hull(this.a)
    this.gap = this.impact = 0
    this.phase = 0
    this.rim = [0, 0, 0]
    this.bend = Array(2 * this.wheels.length).fill(0)
    this.brake = !!(this.a.prop.folding || this.a.prop.brake)
    this.wake = [-1, 0, 0]
    this.controls = { throttle: 0, aileron: 0, elevator: 0, rudder: 0, flaps: 0 }
    this.peakG = 1
    this.gearDown = 1
    this.gearUp = false
    this.gearTime = 0
    this.scale = new Float64Array(this.n).fill(1)
    for (const engine of this.engines) {
      engine.prop.scale = 1
      engine.prop.reset()
      engine.amps = 0
      engine.limited = false
    }
    this.circulation.fill(0)
    this.delayedCirculation.fill(0)
    this.attached.fill(1)
    this.wash.fill(0)
    this.pass = 0
    this.servo = { aileron: 0, elevator: 0, rudder: 0, flaps: 0 }
    this.throttle = 0
    this.charge = soc
    this.omega = 0
    this.limitAmps = this.a.prop.limitAmps || 0
    this.alertUntil = 0
    this.limited = this.overload = false
    this.amps = 0
    this.voltage = 0
    this.spared = false
    this.held = false
    this.wakeVi = 0
    this.separation = 0
    if (onGround) this.settle()
    const h = headingDeg * R,
      g = slopeDeg * R,
      w = this.atm.at(this.x, this.y, this.z, 0, this.windSample)
    if (!onGround || speed > 0)
      this.vel.set([
        speed * Math.cos(g) * Math.cos(h) + w[0],
        speed * Math.cos(g) * Math.sin(h) + w[1],
        -speed * Math.sin(g) + w[2],
      ])
    this.updateRot()
    buildAIC(this)
    this.sampleWind()
    this.forces()
    if (speed > 0) for (let i = 0; i < 150; i++) this.forces(true) // converge circulation before t = 0

    return this
  }

  setAttitude(phi, th, psi) {
    const c1 = Math.cos(phi / 2),
      s1 = Math.sin(phi / 2),
      c2 = Math.cos(th / 2),
      s2 = Math.sin(th / 2),
      c3 = Math.cos(psi / 2),
      s3 = Math.sin(psi / 2)
    this.quat.set([
      c1 * c2 * c3 + s1 * s2 * s3,
      s1 * c2 * c3 - c1 * s2 * s3,
      c1 * s2 * c3 + s1 * c2 * s3,
      c1 * c2 * s3 - s1 * s2 * c3,
    ])
    this.updateRot()
  }
  updateRot() {
    const q = this.quat,
      w = q[0],
      x = q[1],
      y = q[2],
      z = q[3],
      R = this.m
    R[0] = 1 - 2 * (y * y + z * z)
    R[1] = 2 * (x * y - w * z)
    R[2] = 2 * (x * z + w * y)
    R[3] = 2 * (x * y + w * z)
    R[4] = 1 - 2 * (x * x + z * z)
    R[5] = 2 * (y * z - w * x)
    R[6] = 2 * (x * z - w * y)
    R[7] = 2 * (y * z + w * x)
    R[8] = 1 - 2 * (x * x + y * y)
  }
  euler() {
    const R = this.m
    return [Math.atan2(R[7], R[8]), Math.asin(clamp(-R[6], -1, 1)), Math.atan2(R[3], R[0])]
  }

  // Put the model on its wheels: solve pitch and height for static equilibrium of the legs.
  settle() {
    const W = this.a.mass * G,
      psi = this.euler()[2]
    let th = 0,
      h = 0.2
    const bal = (th, h) => {
      let N = 0,
        My = 0
      for (const [i, r] of this.wheels.entries()) {
        const w = { r, rad: 0, k: this.legs.k * (i === 0 && this.a.gear.tailwheel ? 0.47 : 1) }
        const z = -Math.sin(th) * w.r[0] + Math.cos(th) * w.r[2] + w.rad - h,
          x = Math.cos(th) * w.r[0] + Math.sin(th) * w.r[2]
        if (z > 0) {
          N += w.k * z
          My += w.k * z * x
        }
      }
      return [N, My]
    }
    const height = (th) => {
      let a = -0.2,
        b = 1
      for (let i = 0; i < 50; i++) {
        const m = (a + b) / 2
        if (bal(th, m)[0] > W) a = m
        else b = m
      }
      return (a + b) / 2
    }
    let lo = -0.5,
      hi = 0.6
    for (let i = 0; i < 50; i++) {
      th = (lo + hi) / 2
      h = height(th)
      if (bal(th, h)[1] > 0) lo = th
      else hi = th
    }
    // Up-force ahead of the CG pitches the nose up, so positive moment means "raise the nose".
    const [N, My] = bal(th, h)
    if (Math.abs(My) > 0.02 * W || Math.abs(N - W) > 0.05 * W) {
      // CG outside the wheelbase: set it down level and let it tip
      th = 0
      h = Math.max(...this.wheels.map((w) => w[2]), ...this.hull.map((c) => c.z))
    }
    this.setAttitude(0, th, psi)
    this.z = -h
    this.groundPitch = th
  }

  sampleWind() {
    const a = this.atm,
      o = this.windSample,
      R = this.m,
      b = this.a.wing.b * 0.4,
      l = 0.5
    this.windGradientX.fill(0)
    this.windGradientY.fill(0)
    if (a.speed === 0 && !a.thermal) {
      this.windAtCG.fill(0)
      this.windGradientX.fill(0)
      this.windGradientY.fill(0)
      return
    }
    a.at(this.x, this.y, this.z, this.time, o)
    const x = o[0],
      y = o[1],
      z = o[2]
    if (a.turb > 0 || a.reference || a.thermal || a.site) {
      const d = (dx, dy, s, out) => {
        const X = R[0] * dx + R[1] * dy,
          Y = R[3] * dx + R[4] * dy,
          Z = R[6] * dx + R[7] * dy
        a.at(this.x + X, this.y + Y, this.z + Z, this.time, o)
        const p = o[0],
          q = o[1],
          r = o[2]
        a.at(this.x - X, this.y - Y, this.z - Z, this.time, o)
        out[0] = (p - o[0]) / (2 * s)
        out[1] = (q - o[1]) / (2 * s)
        out[2] = (r - o[2]) / (2 * s)
      }
      d(l, 0, l, this.windGradientX)
      d(0, b, b, this.windGradientY)
    }
    this.windAtCG[0] = x
    this.windAtCG[1] = y
    this.windAtCG[2] = z
  }
  get normalElevator() {
    const { launch, trim } = this.a,
      powerMix = this.a.powerMix || 0
    if (!powerMix && !launch?.powerMix) return trim.elevator
    // Transmitter launch phase, independent of flight state.
    const blend =
      this.launchTime !== undefined && launch?.transitionSeconds
        ? clamp((this.time - this.launchTime) / launch.transitionSeconds, 0, 1)
        : 1
    const mix = powerMix + (1 - blend) * ((launch?.powerMix ?? powerMix) - powerMix)
    return trim.elevator + mix * clamp(this.controls.throttle, 0, 1)
  }
  updateApproachTrim(dt) {
    // Change transmitter phases only after sustained power and a real climb.
    // Once started, finish the transfer even if the pilot throttles back.
    if (!this.trimFade) {
      this.lowPoint = Math.max(this.lowPoint, this.z)
      this.powerTime = this.controls.throttle >= 0.4 ? this.powerTime + dt : 0
      if (this.powerTime < 2.5 || this.lowPoint - this.z < 3) return
    }
    this.trimFade = Math.min(1, this.trimFade + dt / 2)
    if (this.trimFade === 1) {
      this.trimActive = false
      this.approachTrim = null
    }
  }
  get elevatorTrim() {
    if (!this.trimActive) return this.normalElevator
    const base = this.approachTrim.elevator
    const final = base + clamp(this.controls.throttle, 0, 1) * ((this.fastElevator ?? base) - base)
    return final + this.trimFade * (this.normalElevator - final)
  }
  servos(dt) {
    const c = this.controls,
      s = this.servo,
      a = this.a,
      r = a.servoRate * dt
    if (dt && this.trimActive) this.updateApproachTrim(dt)
    const trim = this.trimActive ? this.approachTrim : a.trim
    const fade = this.trimActive ? this.trimFade : 0
    const go = (k, target, full) => {
      const d = target - s[k],
        m = r / Math.max(full, 0.05)
      s[k] += clamp(d, -m, m)
    }
    go('aileron', clamp(c.aileron + trim.aileron + fade * (a.trim.aileron - trim.aileron), -1, 1), a.defl.up)
    go('elevator', clamp(c.elevator + this.elevatorTrim, -1.1, 1.1), a.defl.elvUp)
    // Coordinated turns for a beginner: the ailerons bring some rudder.
    const yaw = a.rudderMix ? c.rudder + a.rudderMix * c.aileron : c.rudder
    go('rudder', clamp(yaw + trim.rudder + fade * (a.trim.rudder - trim.rudder), -1, 1), a.defl.rud)
    s.flaps =
      (s.flaps || 0) + clamp(clamp(c.flaps || 0, 0, 1) - (s.flaps || 0), -dt / a.flapTime, dt / a.flapTime) // slow servo, optional surface
    if (dt) this.throttle = this.propsLost ? 0 : clamp(c.throttle, 0, 1)
    const df = a.defl,
      ail = s.aileron,
      el = s.elevator
    // Surface angles, + trailing edge down (for the fin: + trailing edge left).
    const g = this.surfAngle
    g.ailR = ail > 0 ? -ail * df.up : -ail * df.dn
    g.ailL = ail > 0 ? ail * df.dn : ail * df.up
    g.elv = el > 0 ? -el * df.elvUp : -el * df.elvDn
    if (a.elevons) {
      g.ailR += g.elv
      g.ailL += g.elv
    }
    g.rud = -s.rudder * df.rud
    g.flap = s.flaps * df.flap
    const st = a.strips
    for (let i = 0; i < this.n; i++) if (st[i].ctl) this.deflections[i] = this.surfAngle[st[i].ctl]
  }
  // Retractable gear on an altitude and throttle switch, as fitted in some models: up after a
  // clear climb under power, down again when low with the throttle closed.
  retract(dt) {
    const { throttle } = this.controls,
      height = -this.z - this.floor
    const wanted = this.gearUp ? !(height < 25 && throttle < 0.35) : height > 7 && this.vz < -0.5 && throttle > 0.4
    this.gearTime = wanted === this.gearUp ? 0 : this.gearTime + dt
    if (this.gearTime > 0.6) this.gearUp = wanted
    const { seconds } = this.a.gear.retract
    this.gearDown = clamp(this.gearDown + (this.gearUp ? -dt : dt) / seconds, 0, 1)
  }
  // Ultimate normal load is specified for the entire aircraft. On rupture
  // the more heavily bent half folds and no longer carries circulation.
  // Keep the mass attached. This is not a fracture or debris solver.
  failSpar(load) {
    const side = Math.abs(this.leftBending) > Math.abs(this.rightBending) ? -1 : 1
    this.damage.spar = side
    this.foldAngle = (-side * Math.sign(load) * Math.PI) / 2
    for (let i = 0; i < this.n; i++) {
      if (i >= this.a.wingStrips || this.centres[3 * i + 1] * side <= 0) continue
      this.circulation[i] = this.delayedCirculation[i] = this.scale[i] = 0
    }
    for (const tip of this.hull)
      if (tip.kind === (side > 0 ? 'right' : 'left')) foldTip(this.a, tip, this.foldAngle, tip.wing)
    if (this.probes) this.probes = collisionProbes(this.a, side, this.foldAngle)
  }
  step() {
    if (this.broken) {
      this.time = ++this.ticks * DT
      return
    }
    const dt = DT,
      ac = this.a,
      w = this.rates
    if (ac.gear.retract) this.retract(dt)
    if (this.ticks % 4 === 0) this.sampleWind()
    if (this.ticks % AIC_EVERY === 0) this.updateWake()
    this.forces()
    const F = this.netForce,
      M = this.netMoment
    F.set(this.F)
    M.set(this.moments)
    const gl = -this.F[2] / (ac.mass * G)
    this.gLoad = gl
    if (Math.abs(gl) > this.peakG) this.peakG = Math.abs(gl)

    if (ac.loadFactor > 0 && Math.abs(gl) > ac.loadFactor && !this.damage.spar) {
      if (this.protectedGear) this.spared = true
      else this.failSpar(gl)
    }
    if (!this.ground) for (let i = 0; i < 3; i++) this.rim[i] *= 1 - dt / 3
    if (this.site) slopeContacts(this, addContact, dt)
    else contacts(this, addContact, dt)
    if (this.damage.left && this.damage.spar !== -1) this.scale[0] = 0.5
    if (this.damage.right && this.damage.spar !== 1) this.scale[2 * ac.halfStrips - 1] = 0.5
    if (this.broken) {
      this.vel.fill(0)
      this.rates.fill(0)
      this.omega = 0
      for (const engine of this.engines) engine.amps = 0
      this.amps = this.throttle = 0
      this.time = ++this.ticks * dt
      return
    }
    for (const engine of this.engines) engine.phase = (engine.phase + engine.omega * dt) % (2 * Math.PI)
    this.integrate(F, M, dt)
  }
  integrate(F, M, dt) {
    const ac = this.a,
      w = this.rates
    // Rotation: total angular momentum is airframe plus spinning rotor.
    const I = ac.I,
      p = ac.prop
    // The motors share one axis direction. Opposite rotations cancel.
    let H = 0,
      Hd = 0
    for (let i = 0; i < this.engines.length; i++) {
      const { J, spin } = ac.props[i],
        engine = this.engines[i]
      H += spin * J * engine.omega
      Hd += spin * J * engine.angularAcceleration
    }
    // The gyroscopic moment is taken halfway through the step. Taken at its start, it would feed a tumble.
    const v = this.inv,
      [w0, w1, w2] = w
    let a0 = w0,
      a1 = w1,
      a2 = w2
    for (let k = 0; k < 2; k++) {
      const hx = I.xx * a0 - I.xz * a2 + H * p.a[0],
        hy = I.yy * a1 + H * p.a[1],
        hz = -I.xz * a0 + I.zz * a2 + H * p.a[2]
      const tx = M[0] - (a1 * hz - a2 * hy) - Hd * p.a[0],
        ty = M[1] - (a2 * hx - a0 * hz) - Hd * p.a[1],
        tz = M[2] - (a0 * hy - a1 * hx) - Hd * p.a[2]
      w[0] = w0 + dt * (v.xx * tx + v.xz * tz)
      w[1] = w1 + dt * v.yy * ty
      w[2] = w2 + dt * (v.xz * tx + v.zz * tz)
      a0 = (w0 + w[0]) / 2
      a1 = (w1 + w[1]) / 2
      a2 = (w2 + w[2]) / 2
    }
    for (let i = 0; i < 3; i++) w[i] = clamp(w[i], -60, 60)
    const Q = this.quat,
      a = Q[0],
      b = Q[1],
      c = Q[2],
      d = Q[3],
      h = 0.5 * dt
    let q0 = a - h * (b * w[0] + c * w[1] + d * w[2]),
      q1 = b + h * (a * w[0] + c * w[2] - d * w[1]),
      q2 = c + h * (a * w[1] - b * w[2] + d * w[0]),
      q3 = d + h * (a * w[2] + b * w[1] - c * w[0])
    const R = this.m,
      m = 1 / ac.mass
    const ax = m * (R[0] * F[0] + R[1] * F[1] + R[2] * F[2]),
      ay = m * (R[3] * F[0] + R[4] * F[1] + R[5] * F[2]),
      az = m * (R[6] * F[0] + R[7] * F[1] + R[8] * F[2]) + G
    const V = this.vel
    V[0] += ax * dt
    V[1] += ay * dt
    V[2] += az * dt
    this.x += V[0] * dt
    this.y += V[1] * dt
    this.z += V[2] * dt
    const l = 1 / Math.sqrt(q0 * q0 + q1 * q1 + q2 * q2 + q3 * q3)
    Q[0] = q0 * l
    Q[1] = q1 * l
    Q[2] = q2 * l
    Q[3] = q3 * l
    this.updateRot()
    this.ticks++
    this.time = this.ticks * dt
  }

  energy() {
    // mechanical energy of the airframe (ground frame, still air)
    const v = this.vel,
      w = this.rates,
      I = this.a.I
    return (
      0.5 * this.a.mass * (v[0] ** 2 + v[1] ** 2 + v[2] ** 2) -
      this.a.mass * G * this.z +
      0.5 * (I.xx * w[0] ** 2 + I.yy * w[1] ** 2 + I.zz * w[2] ** 2) -
      I.xz * w[0] * w[2]
    )
  }
}

function addContact(s, x, y, z, X, Y, Z) {
  const F = s.netForce,
    M = s.netMoment
  F[0] += X
  F[1] += Y
  F[2] += Z
  M[0] += y * Z - z * Y
  M[1] += z * X - x * Z
  M[2] += x * Y - y * X
}

// Fixed-step entry points for the shared scenario and radio command vocabulary.
import { Simulation } from './sim.js'
import { collisionProbes } from './geometry.js'
import { clamp, dt, rad } from './constants.js'
export * from './constants.js'
export * from './geometry.js'

export function create(model, departure = {}, wind = {}, scenery = false) {
  // The shared scenario format is also a public JS input, not just CSV.
  const altitude = departure.altitude ?? departure.altitude_m
  const s = new Simulation(model, {
    wind: {
      speed: wind.speed ?? wind.vitesse_ms ?? 0,
      fromDeg: wind.fromDeg ?? wind.direction_deg ?? 0,
      seed: wind.seed ?? wind.graine,
      referenceHeight: wind.referenceHeight ?? wind.hauteur_m,
      turbulence: wind.turbulence,
    },
  })
  if (scenery) s.probes = collisionProbes(s.a)
  // A flying site instead of the field: see hill.mjs.
  if (scenery?.breeze) s.site = s.atm.site = scenery
  return s.reset({
    altitude,
    speed: departure.speed ?? departure.vitesse_ms,
    pitchDeg: departure.pitchDeg ?? departure.tangage_deg,
    onGround: !altitude,
  })
}
export const angles = (s) => s.euler()
export const attitude = (s, roll, pitch, yaw) => s.setAttitude(roll, pitch, yaw)
// Establish circulation at an imposed test or approach state, without advancing the clock.
export function evaluate(s) {
  s.sampleWind()
  s.forces(true)
  s.updateWake()
  for (let i = 0; i < 150; i++) s.forces(true)
}
export function ready(a, wind = {}, scenery = false) {
  const l = a.launch
  const s = create(a, l ? { altitude: l.height, pitchDeg: l.pitch } : {}, wind, scenery)
  s.held = !!l
  if (s.site) placeAt(s, s.site.start)
  return s
}
// Held by the pilot, nose into the wind.
function placeAt(s, { x, y }) {
  const [phi, theta] = angles(s)
  s.x = x
  s.y = y
  s.floor = s.site.height(x, y)
  attitude(s, phi, theta, s.site.heading)
}
export function release(s) {
  const l = s.a.launch
  if (!s.held || !l) return
  s.held = false
  s.launchTime = s.time
  const out = l.speed * Math.cos(l.elevation * rad),
    heading = s.site ? s.site.heading : 0
  s.vel.set([out * Math.cos(heading), out * Math.sin(heading), -l.speed * Math.sin(l.elevation * rad)])
  evaluate(s)
}
export function step(s, cmd = {}) {
  if (s.held) {
    if ((cmd.throttle ?? cmd.gaz) >= 0.55) release(s)
    else {
      // In the hand only the flaps answer, so that they can be seen before the throw.
      const { flapTime, defl } = s.a, out = s.servo.flaps || 0
      s.servo.flaps = out + clamp(clamp(cmd.flaps ?? 0, 0, 1) - out, -dt / flapTime, dt / flapTime)
      s.surfAngle.flap = s.servo.flaps * defl.flap
      return
    }
  }
  const c = s.controls
  c.aileron = cmd.aileron || 0
  c.elevator = cmd.elevator ?? cmd.profondeur ?? 0
  c.rudder = cmd.rudder ?? cmd.derive ?? 0
  c.throttle = s.unpowered ? 0 : cmd.throttle ?? cmd.gaz ?? 0
  c.flaps = cmd.flaps ?? cmd.volets ?? 0
  // Optional transmitter mix for a high pusher. Subtract a delayed copy of
  // the throttle channel, so only opening the throttle adds temporary up
  // elevator. The gain follows flap travel, with no attitude or speed input.
  const rise = s.a.json.trims?.throttleRise
  if (rise) {
    const throttle = clamp(c.throttle, 0, 1)
    const change = throttle - (c.delayedThrottle ?? 0)
    c.delayedThrottle = throttle - change * (1 - dt / Math.max(dt, rise.seconds))
    c.elevator += Math.max(0, change) * (rise.clean + (rise.flapped - rise.clean) * s.servo.flaps)
  }
  s.step()
}

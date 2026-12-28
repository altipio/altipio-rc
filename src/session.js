import { clubs } from '../physics/fields/clubs.mjs'
import { runway } from '../physics/fields/home.mjs'
// One flight, from its first state to its log entry. The page and the flight worker
// both run this code, so the location of the calculation cannot change a flight.
import { create, ready, release, step, dt } from '../physics/flight.mjs'
import { stallPoint } from '../physics/analysis.js'
import { circuit } from '../physics/pilot.mjs'
import { tour } from '../physics/navigator.mjs'
import { soar } from '../physics/soarer.mjs'
import * as hill from '../physics/hill.mjs'
import { approach, prepareApproach } from '../physics/approach.mjs'
import { Recorder } from '../physics/recorder.mjs'
import { Memory } from './rewind.js'

// Air of the demonstration on the slope: enough for each aircraft to stay up.
const breeze = (speed) => ({ speed, fromDeg: 270, turbulence: 0.15, seed: 3, referenceHeight: 2 })
export function begin({ model, solution, demo, habits, final, aside, aloft, wind, brake, guarded, steady, site, field, unpowered, advised, contest }) {
  if (solution) prepareApproach(model, solution)
  let s
  if (final) {
    s = approach(model, wind, site ? hill : true, brake)
    s.brake = !!(s.a.prop.folding || brake)
    if (aside) {
      // Further on the same slope, then a little high and beside the runway.
      const { back, side, high } = aside
      if (site) {
        s.y += back
        s.x += side
      } else {
        s.x -= back
        s.y += side
      }
      s.z -= high + (back * s.vz) / Math.hypot(s.vx, s.vy)
    }
  } else if (aloft) {
    // Released in the air, gliding away from the field.
    s = create(model, { altitude: aloft.height, speed: 1.4 * stallPoint(model).Vs }, {}, true)
    s.x = aloft.x
    s.y = aloft.y
    s.wind = wind
    s.brake = !!(s.a.prop.folding || brake)
  } else if (site) {
    s = ready(model, demo ? breeze(advised) : wind, hill)
    s.brake = true
  } else {
    s = ready(model, demo ? {} : wind, true)
    s.x = demo ? (habits ? -40 : -5) : -14
    if (demo) s.wind = { speed: 0, fromDeg: 0, turbulence: 0 }
    else if (!s.a.prop.folding) s.brake = brake
  }
  const layout = !site && clubs.get(field)
  if (layout) {
    s.field = layout
    if (contest && final) s.x += layout.course.mark - runway.aim
    else if (contest && !aloft) s.x = layout.course.start
  }
  s.protectedGear = guarded
  s.steady = !!steady
  // On the slope the motor may stay silent after the throw.
  s.unpowered = !!(site && (demo || unpowered))
  return s
}
// Pilot actions outside the four sticks.
export const actions = {
  release,
  trim(s) {
    if (!s.approachTrim) return
    s.trimActive = !s.trimActive
    s.trimFade = s.powerTime = 0
    s.lowPoint = s.z
  },
  conditions(s, { wind, guarded, steady, brake }) {
    s.wind = wind
    s.steady = !!steady
    s.protectedGear = guarded
    s.brake = !!(s.a.prop.folding || brake)
  },
}
// The school setting keeps the aircraft on the runway until it has climbed a little: the torque
// of the motor turns it by thirty degrees otherwise. The pilot's own rudder comes first.
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x))
export function straight(s, cmd) {
  const height = -s.z - s.floor - s.clearance
  if (!s.steady || s.site || s.a.launch || s.climbed) return cmd
  if (height > 4) {
    s.climbed = true
    return cmd
  }
  if (Math.abs(cmd.rudder) > 0.1 || cmd.throttle < 0.1) return cmd
  const heading = Math.atan2(s.m[3], s.m[0]),
    wanted = clamp(-0.06 * s.y, -0.2, 0.2)
  // Turned around on the ground, the aircraft follows its pilot.
  if (Math.abs(heading) > 1) return cmd
  const rudder = clamp(2.2 * (wanted - heading) - 0.35 * s.r, -1, 1) * clamp((4 - height) / 3, 0, 1)
  return { ...cmd, rudder }
}
export class Session {
  acc = 0
  // Number of log entries started since the beginning of this flight.
  sheet = 0
  constructor(state, demo = false, habits = null) {
    this.state = state
    // The trainer keeps its own pilot. The others share one, told how each of them answers.
    this.pilot = !demo ? null : state.site ? soar(state.a.json, habits, { seconds: 75 }) : habits ? tour(state.a.json, habits) : circuit()
    this.recorder = new Recorder(state, demo)
    if (!demo) this.memory = new Memory()
  }
  // Give the aircraft back a few seconds before the crash. The rest of the flight has its own
  // entry in the log, left out of every comparison.
  rewind() {
    if (!this.memory?.back(this.state)) return false
    this.renew()
    this.recorder.result.resumed = true
    this.acc = 0
    return true
  }
  renew() {
    const { resumed } = this.recorder.result
    this.recorder = new Recorder(this.state, !!this.pilot)
    if (resumed) this.recorder.result.resumed = true
    this.sheet++
  }
  // `finished` receives every completed log entry. A go-around continues the flight.
  advance(elapsed, cmd, finished) {
    const { state, pilot } = this
    if (this.recorder.done && !state.broken && !pilot && state.ground && cmd.throttle > 0.08) this.renew()
    this.acc += elapsed
    while (this.acc >= dt) {
      if (pilot) cmd = pilot(state)
      step(state, state.steady && !pilot ? straight(state, cmd) : cmd)
      if (this.memory && state.ticks % 100 === 0) this.memory.watch(state)
      this.acc -= dt
      if (this.recorder.update(state, cmd)) {
        const { result } = this.recorder
        finished(result)
        if (result.goAround) {
          this.renew()
          continue
        }
        this.acc = 0
        break
      }
    }
    return cmd
  }
}

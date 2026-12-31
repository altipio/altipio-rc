// A demonstration pilot for the slope. It never uses the motor: it stays in the rising air in
// front of the crest, always turns towards the wind, then lands on the flat top.
import { angles, clamp, g } from './flight.mjs'
import { Hands, handling } from './navigator.mjs'
const { abs, sin, atan2, atan, asin, PI, max, min, hypot, tan } = Math
const wrap = (x) => atan2(sin(x), Math.cos(x))

export const usual = { half: 62, y: -13, height: 16 }
// `beat` is where it flies to and fro, `pace` how fast compared with the stall.
export function soar(model, power = handling(model), { seconds = 300, phase = 0, beat = { ...usual, half: max(usual.half, 9 * power.Vs) }, pace = 1.5, boost = 0.9 } = {}) {
  const hands = new Hands(model, power),
    { Vs } = power,
    // A fast aircraft without brakes slides a long way on the grass: it touches down before the mark.
    slide = 10 * max(0, 1.5 * Vs - 13)
  let side = 1,
    since = 0,
    turns = 0,
    line = 1,
    turned = false
  return (s) => {
    const dt = 0.001,
      psi = angles(s)[2]
    const { site, x, y, speed: v } = s,
      h = -s.z - s.clearance,
      low = h - s.floor
    if (s.held) return { throttle: 0.9, elevator: 0, aileron: 0, rudder: 0, phase }
    since += dt
    let west = wrap(psi - site.heading)
    // The last turn goes through the wind, never with the wind behind.
    if (phase > 1 && west * line > 0 && abs(west) > 1.5) west -= 2 * PI * line
    const wind = hypot(s.windAtCG[0], s.windAtCG[1]),
      rise = -s.windAtCG[2]
    // Heading that keeps a course over the ground, the wind blowing along +y. All the angles
    // are measured from the wind, positive to the right, which is towards +x.
    const track = (course) => course + asin(clamp((wind * sin(course)) / max(v, 1.05 * Vs), -0.95, 0.95)) * -1
    let target = 1.5 * Vs,
      aim,
      limit = 0.8,
      flaps = 0
    if (phase === 0 && since > 1.2 && v > 1.15 * Vs) phase++
    // Time to land: leave the ridge at one end, towards the middle of the flat top. A fast aircraft
    // needs height for the last turn.
    if (phase === 1 && since > seconds && turned && (!slide || low > 1.7 * Vs) && x * side < -0.55 * beat.half && y < beat.y + 4 && h < beat.height + 0.8 * Vs) {
      phase = 2
      line = -side
    }
    const { mark } = site,
      along = y - mark.y,
      across = x - mark.x
    // Distance covered over the ground while the remaining height is lost, facing the wind.
    const slow = 1.32 * Vs + 0.15 * wind,
      sinking = (1.5 * Vs) / power.glide + 0.08 * Vs,
      reach = (max(0, h - 0.4) * max(3, 1.5 * Vs - wind)) / sinking
    // The last turn takes time, and the wind carries the aircraft back meanwhile.
    const steep = clamp(Math.acos(min(1, (1.2 * Vs) / v) ** 2), 0.5, 1),
      radius = (v * v) / (g * tan(steep)),
      // Coming in with the wind behind, it first has to turn across it.
      behind = slide && phase === 2 ? 1.5 * radius * max(0, 0.77 - sin(min(abs(west), PI)) + ((abs(west) - 2.25) * wind) / v) : 0,
      back = (wind * 2 * radius) / v + 0.3 * (v + wind) + behind,
      // A fast aircraft loses much height in it.
      late = max(0, v - 13),
      gate = clamp(reach - back - 3 * late + 0.8 * slide, -14 - 3 * late, 32)
    if (phase === 2 && along > gate && (x * line < 1.6 * radius + 12 + 3 * late || along > 30)) phase = 3
    if (phase === 3 && along < -22 && abs(west) < 0.8 && (h > 3 || along < -30)) {
      // Too high: once more round.
      phase = 1
      since = seconds
      turned = false
    }
    if (phase === 3 && low < 0.16 * Vs && along < 40) phase = 4
    if (phase === 4 && s.ground) phase = 5
    // Beyond the edge, or lifted by a gust: the ridge again.
    if ((phase === 5 && low > 1.5) || (phase === 4 && (along < -mark.y - 3 || low > 0.4 * Vs))) {
      phase = 1
      since = seconds
      turned = false
    }
    if (phase === 5) return { ...hands.sticks(s, 0, 0.03), rudder: 0, throttle: 0, flaps: 1, phase, turns }
    if (phase <= 1) {
      if (phase === 0) aim = 0
      else {
        if (x * side > beat.half) {
          side = -side
          turns++
          turned = true
        }
        // Along the ridge, and back in front of it when the wind pushes behind.
        const off = y - beat.y - site.crest(x)
        aim = track(side * clamp(PI / 2 - atan(off / 12), 0.15, 2.2))
      }
      // Height in excess is turned into speed.
      const top = since > seconds - 15 ? 0.5 * beat.height : beat.height
      target = (phase ? pace : 1.4) * Vs + clamp(0.09 * (h - top), 0, boost) * Vs
    } else if (phase === 2) {
      aim = track(-line * (PI / 2 + atan2(gate + 6 - along, max(1, x * line - 1.6 * radius))))
      target = (1.35 + clamp(0.04 * (h - 14), 0, 0.3)) * Vs
      limit = steep
      flaps = 1
    } else {
      aim = clamp(-atan(across / (1.2 * v)), -0.8, 0.8) - clamp((0.8 * s.vx) / v, -0.4, 0.4)
      limit = phase === 3 ? steep : 0.12
      target = slow
      flaps = 1
    }
    // It also leaves the steep turn with more speed than it needs. What was learnt there, kept with
    // the wings level, would lift it again just above the ground.
    if (slide && phase > 2 && abs(angles(s)[0]) < 0.6) {
      hands.push -= 5 * hands.push * dt
      hands.lift -= 5 * hands.lift * dt
    }
    if (phase === 4) {
      const c = hands.climb(s, clamp((v * (aim - west)) / g, -limit, limit), -(slide ? 1.6 : 1) * (0.2 + 0.6 * clamp(low / (0.16 * Vs), 0, 1)))
      return { ...c, throttle: 0, flaps, phase, turns }
    }
    const error = aim - west
    const bank = clamp((1.3 * v * error) / g, -limit, limit)
    const load = 1 / max(0.5, Math.cos(bank))
    const free = (target) => rise - (v / power.glide) * load + clamp(0.7 * (v - target * Math.sqrt(load)), -0.35 * Vs, (phase === 2 ? 0.6 : 0.35) * Vs)
    // On the last line it aims at the mark, as far as its speed allows. A slow aircraft keeps more in
    // hand, for the gusts near the ground. A fast one spreads the height it has left over its turn.
    let vertical = phase === 3 && abs(west) < 0.6 ? clamp((-(low - 0.3) * max(3.5, hypot(s.vx, s.vy))) / max(3, along - slide - 2), free(1.75 * Vs), free((slide ? 1.18 : 1.3) * Vs)) : free(target)
    if (slide && phase === 3 && abs(angles(s)[0]) > 0.25) vertical = max(vertical, min(free(1.2 * Vs), -max(0.5, low - 0.2 * Vs) / (0.3 + (abs(west) * radius) / v + 0.8 * abs(angles(s)[0]))))
    return { ...hands.climb(s, bank, vertical), throttle: 0, flaps, phase, turns }
  }
}

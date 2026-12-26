import { angles, clamp, g, rad } from './flight.mjs'
const { cos, sin, atan2, PI, hypot, min, max } = Math
const wrap = (x) => atan2(sin(x), cos(x))

// Test pilot. The only outputs are normalized radio commands.
export function circuit() {
  let phase = 0
  return (s) => {
    const [phi, theta, psi] = angles(s),
      h = -s.z - s.a.gear.height
    const { x, y, vz, speed: v } = s
    if (phase === 0 && h > 0.8) phase++
    if (phase === 1 && x > 51) phase++
    if (phase === 2 && x < 51) phase++
    if (phase === 3 && x < -82) phase++
    if (phase === 4 && x > -82) phase++
    if (phase === 5 && h < 1.25) phase++
    if (phase === 6 && s.ground) phase++
    const turn = phase === 2 || phase === 4
    let course = 0,
      feed = 0
    if (turn) {
      const offset = x - (phase === 2 ? 51 : -82)
      const angle = atan2(y + 28, offset)
      course = angle - PI / 2 - Math.atan((hypot(y + 28, offset) - 28) / 15)
      feed = -Math.atan((v * v) / (28 * g))
    } else if (phase === 3) course = PI + Math.atan((y + 56) / 21)
    else course = -Math.atan(y / 20)
    const wind = s.wind.speed || 0
    const cross = wind * sin((s.wind.fromDeg || 0) * rad - course)
    const crab = Math.asin(clamp(cross / max(8, v), -0.52, 0.52))
    const airborne = phase === 7 ? 0 : phase === 6 ? clamp(h / 0.78, 0, 1) : 1
    const error = wrap(course + crab * airborne - psi)
    const track = phase === 5 || phase === 6 ? -0.14 * s.vy : 0
    const bank = clamp(feed + track + 1.24 * error + 1.8 * crab * (1 - airborne), -0.84, 0.84)
    const head = phase >= 5 ? max(0, wind * cos((s.wind.fromDeg || 0) * rad)) : 0
    const glider = !!s.a.launch
    const target =
      phase < 4
        ? glider
          ? 7.5
          : 12
        : phase === 4
          ? glider
            ? 3.5
            : 5.4
          : max(0, (-x - 49 + 4 * head) * 0.107)
    let climb = clamp(0.85 * (target - h) + (phase === 5 ? -1.2 : 0), -2.1, phase === 0 ? 2 : 3.2)
    if (phase === 6) climb = -0.31 - 0.45 * h + min(0.35, 0.12 * head)
    const speed = phase < 5 ? 13.5 : phase === 5 ? 11.2 : 10
    const pitch = clamp(
      0.028 +
        (glider ? -0.07 : phase === 6 ? 0.035 : 0) +
        (phase === 6 ? min(0.06, head * 0.02) : 0) +
        climb / speed +
        0.055 * (climb + vz) +
        0.13 * (1 - cos(phi)) +
        0.014 * (13 - speed),
      -0.19,
      0.34,
    )
    let throttle =
      phase === 0
        ? 0.85
        : phase >= 6
          ? phase === 6
            ? min(0.25, head * 0.08)
            : 0
          : clamp(0.455 + 0.086 * climb + 0.063 * (speed - v) + 0.1 * (1 - cos(phi)), 0, 0.9)
    const elevator =
      phase === 7
        ? s.a.gear.tailwheel
          ? clamp(0.9 * (0.018 + 0.16 * clamp((13 - v) / 4, 0, 1) - theta) - 0.18 * s.q, -0.4, 0.4)
          : 0
        : clamp(0.95 * (pitch - theta) - 0.127 * s.q + 0.06 * (1 - cos(phi)), -0.36, 0.41)
    const aileron = clamp(1.05 * (bank - phi) - 0.115 * s.p, -0.8, 0.8)
    const rudder = clamp(
      s.ground
        ? 1.27 * wrap(course - psi) - 0.27 * s.r - 0.53 * crab
        : (1.15 * s.beta + 0.1 * aileron) * airborne + (1 - airborne) * (error - 2.0 * crab - 0.25 * s.r),
      -0.64,
      0.64,
    )
    if (glider && phase >= 4) throttle = 0
    return { throttle, elevator, aileron, rudder, phase }
  }
}

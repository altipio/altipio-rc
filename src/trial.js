// The aircraft on the page where the sticks are tried. It leans and its surfaces move
// like the real ones, without any flight.
export function trialPose(s, sticks, rate) {
  const { aileron, elevator, rudder } = sticks
  const df = s.a.defl
  const [a, e, r] = [aileron, elevator, rudder].map((x) => x * rate)
  s.trial = true
  s.surfAngle.ailR = a > 0 ? -a * df.up : -a * df.dn
  s.surfAngle.ailL = a > 0 ? a * df.dn : a * df.up
  s.surfAngle.elv = e > 0 ? -e * df.elvUp : -e * df.elvDn
  if (s.a.elevons) {
    s.surfAngle.ailR += s.surfAngle.elv
    s.surfAngle.ailL += s.surfAngle.elv
  }
  s.surfAngle.rud = -r * df.rud
  const half = [0.45 * aileron, 0.3 * elevator, 0.4 * rudder].map((x) => x / 2)
  const [sr, sp, sy] = half.map(Math.sin),
    [cr, cp, cy] = half.map(Math.cos)
  s.quat[0] = cr * cp * cy + sr * sp * sy
  s.quat[1] = sr * cp * cy - cr * sp * sy
  s.quat[2] = cr * sp * cy + sr * cp * sy
  s.quat[3] = cr * cp * sy - sr * sp * cy
  s.omega = 110 * sticks.throttle
  s.phase += 0.7 * sticks.throttle
}

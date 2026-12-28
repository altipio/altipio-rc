import { clamp, rad } from '../physics/flight.mjs'

export function pilotY(field, setback = 7) {
  return (field?.pilotSide ?? 1) * Math.max(field?.minSetback ?? 0, setback)
}

// Angular quantities in radians. A critically damped lens anticipates closing passes.
export function framing() {
  let field = 0,
    rate = 0,
    shift = 0
  return (distance, elevation, closing, speed, zoom, aspect, elapsed, reset) => {
    const predicted = Math.max(distance * 0.68, distance - 0.27 * Math.max(closing, 0))
    const near = (1.1 + 180 / (predicted + 1) + (145 * speed) / (predicted + 10) ** 1.75) * rad
    // Leave space below the true horizon, but stop widening at steep sightlines.
    const ground = clamp(
      1.76 * elevation + 1.6 * rad,
      0,
      Math.min(23 * rad, (21 * rad * 70) / Math.max(70, distance)),
    )
    const wanted = clamp(Math.max(near, ground) / zoom, 3 * rad, 64 * rad)
    const bias =
      clamp((elevation / Math.max(wanted, 0.001)) * 0.4, -0.17, 0.218) *
      clamp((1.45 - elevation) / 0.85, 0, 1)
    if (reset || !field) {
      field = wanted
      rate = 0
      shift = bias
    }
    const speedK = field < wanted ? 8 : 4
    const change = field - wanted
    const t = (rate + speedK * change) * elapsed
    const decay = Math.exp(-speedK * elapsed)
    field = wanted + (change + t) * decay
    rate = (rate - speedK * t) * decay
    shift += (bias - shift) * (1 - Math.exp(-elapsed * 6))
    const fov = Math.min(field * Math.max(1, 1.23 / aspect), 100 * rad)
    const pitch = elevation - shift * fov
    return { fov, pitch, groundInFrame: pitch < fov * 0.42 }
  }
}

// A standing pilot follows with the head only once the eye reaches the edge
// of a comfortable sector. Limit the lag during a close pass or a climb.
export function pilotView() {
  let yaw = 0,
    pitch = 0
  return (az, el, zoom, aspect, elapsed, reset, degrees = 49) => {
    const fov = (degrees * rad) / (1 + zoom)
    const half = Math.atan(Math.tan(fov / 2) * aspect)
    const target = clamp(el * 0.26, 0, 6 * rad)
    const desired = Math.max(target, el - fov * 0.23)
    if (reset) {
      yaw = az
      pitch = desired
    }
    const turn = Math.atan2(Math.sin(az - yaw), Math.cos(az - yaw))
    const slack = Math.min(half * 0.26, 11 * rad)
    const k = 1 - Math.exp(-elapsed * 5)
    yaw = az - clamp(turn - (turn - clamp(turn, -slack, slack)) * k, -half * 0.62, half * 0.62)
    pitch = el - clamp(el - pitch - (desired - pitch) * k, -fov * 0.3, fov * 0.31)
    return { yaw, pitch, fov, groundInFrame: pitch < fov * 0.42 }
  }
}

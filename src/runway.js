// The map stays in surveyed coordinates. Only the pilot flying a scripted circuit
// needs a frame with the positive x axis pointing along the take-off run.
export const direction = (field, wind) =>
  field?.reverse && (!wind?.speed || wind.fromDeg == null || (wind.fromDeg >= 90 && wind.fromDeg <= 270)) ? -1 : 1

export const opposite = (degrees = 0) => (degrees + 180) % 360

export function runwayPilot(pilot, sign) {
  if (sign !== -1) return pilot
  let view
  return s => {
    if (!view || Object.getPrototypeOf(view) !== s) {
      view = Object.create(s, {
        vx: { get: () => -s.vx },
        vy: { get: () => -s.vy },
        wind: { value: { ...s.wind, fromDeg: opposite(s.wind.fromDeg) } },
      })
      view.m = new Float64Array(9)
      view.windAtCG = new Float64Array(3)
    }
    view.windAtCG.set(s.windAtCG)
    view.windAtCG[0] *= -1
    view.windAtCG[1] *= -1
    view.x = -s.x
    view.y = -s.y
    for (let i = 0; i < 9; i++) view.m[i] = i < 6 ? -s.m[i] : s.m[i]
    return pilot(view)
  }
}

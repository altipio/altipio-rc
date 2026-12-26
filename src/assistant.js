import { modes, names } from './radio.js'
import { ui, number } from './i18n/index.js'
import { clamp } from '../physics/flight.mjs'

// Where the throttle is, for each mode, and which functions share the other movements.
export function layoutPicture(mode) {
  const layout = modes[mode - 1]
  return (
    '<svg class="modes" viewBox="0 0 132 60">' +
    [0, 2]
      .map((i) => {
        const x = i * 36
        const gas = layout[i + 1] === 'throttle'
        return (
          '<rect x="' + (x + 2) + '" y="2" width="56" height="56" rx="8" class="' + (gas ? 'gas' : '') + '"/>' +
          (gas
            ? '<path d="M' + (x + 30) + ' 10v40m-6-33 6-7 6 7" class="gas"/><circle cx="' + (x + 30) + '" cy="44" r="8" class="gas"/>'
            : '<path d="M' + (x + 30) + ' 12v36M' + (x + 12) + ' 30h36"/><circle cx="' + (x + 30) + '" cy="30" r="8"/>')
        )
      })
      .join('') +
    '</svg>'
  )
}
// Corners of the menu gesture for each stick: right is 1, up is -1.
const corners = (mode) => {
  const layout = modes[mode - 1]
  const target = { throttle: 1, elevator: -1, rudder: -1, aileron: 1 }
  return [0, 2].map((i) => [target[layout[i]], target[layout[i + 1]]])
}
export const cornerArrows = (mode) =>
  corners(mode)
    .map(([x, y], i) => (i ? ui.rightPad : ui.leftPad).toLowerCase() + ' ' + ui.corners[y < 0 ? 0 : 1][x < 0 ? 0 : 1])
    .join(', ')
export const cornerPicture = (mode, share) =>
  '<svg viewBox="0 0 132 60">' +
  corners(mode)
    .map(
      ([x, y], i) =>
        '<rect x="' + (72 * i + 2) + '" y="2" width="56" height="56" rx="8"/><path d="M' + (72 * i + 30) + ' 30l' +
        x * 16 + ' ' + y * 16 + '"/><circle class="gas" cx="' + (72 * i + 30 + x * 18) + '" cy="' + (30 + y * 18) + '" r="8"/>',
    )
    .join('') +
  '</svg><div class="track"><div style="width:' + Math.round(share * 100) + '%"></div></div>'

export function diagram(radio, brief = false) {
  const w = radio.wizard
  const d = w && !w.done ? radio.describe() : null
  const layout = modes[(w?.mode ?? radio.config.mode) - 1]
  const sample = { ...radio.sample, throttle: radio.stick || 0 }
  const map = w?.map || radio.config.map || {}
  for (const [key, c] of Object.entries(map)) {
    const center = key === 'throttle' ? (c.high + c.low) / 2 : c.center
    const x = radio.axes[c.index] - center
    sample[key] =
      clamp(x / ((x * (c.high - center) > 0 ? c.high : c.low) - center)) *
      (x * (c.high - center) > 0 ? 1 : -1)
  }
  if (d) {
    for (const k of layout) if (!map[k]) sample[k] = 0
    if (w.channel !== undefined) {
      const x = radio.axes[w.channel],
        base = w.base[w.channel]
      sample[d.axis] = clamp(
        ((x - base) / (w.high - base)) * (d.axis === 'throttle' && Math.abs(base) > 0.6 ? 2 : 1) -
          (d.axis === 'throttle' && Math.abs(base) > 0.6 ? 1 : 0),
      )
    } else if (w.stage === 1) {
      let motion = 0
      for (const [i, x] of radio.axes.entries()) {
        if (!Object.values(map).some((c) => c.index === i)) motion = Math.max(motion, Math.abs(w.base[i] - x))
      }
      sample[d.axis] = clamp(motion, 0, 1)
    }
  }
  const sticks = [0, 2]
    .map((i) => {
      const x = sample[layout[i]],
        y = sample[layout[i + 1]] * (layout[i + 1] === 'throttle' ? -1 : 1)
      const highlight = d && w.stage && Math.floor(d.pos / 2) === i / 2
      return (
        '<div><div class="stick ' +
        (highlight ? 'lit' : '') +
        '"><div style="transform:translate(' +
        x * 39 +
        'px,' +
        y * 39 +
        'px)"></div></div><small>' +
        names[layout[i]] +
        ' · ' +
        names[layout[i + 1]] +
        '</small></div>'
      )
    })
    .join('')
  const raw = radio.axes
    .map(
      (v, i) =>
        '<div>A' +
        (i + 1) +
        '<div class="track"><div style="width:' +
        Math.round((v + 1) * 50) +
        '%"></div></div>' +
        number(v, 2) +
        '</div>',
    )
    .join('')
  return '<div class="diagram">' + sticks + '</div>' + (brief ? '' : '<div class="raw">' + raw + '</div>')
}

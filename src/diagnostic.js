import { ui, number } from './i18n/index.js'
import { modes, names } from './radio.js'

// Everything needed to understand a device from a photograph. Nothing is sent.
const escape = (text) => String(text).replace(/[&<>"]/g, (c) => '&#' + c.charCodeAt(0) + ';')
function browser() {
  const agent = navigator.userAgent
  // A WebView announces "Version/4.0" before the version of Chrome, the one that matters.
  const [, name, number] =
    agent.match(/(Firefox|Edg|Chrome)\/([\d.]+)/) || agent.match(/(Version)\/([\d.]+)/) || [, agent.slice(0, 40), '']
  const android = agent.match(/Android [\d.]+/)?.[0]
  return [
    (name === 'Version' ? 'Safari' : name) + ' ' + number + (/; wv\)/.test(agent) ? ' WebView' : ''),
    android || agent.match(/\(([^;)]+)/)?.[1] || '',
  ].join(' · ')
}
// The last seconds of flight: what an average of sixty pictures each second hides.
function regularity(r, period) {
  if (!r) return ui.diag.noFlight
  return (
    number(r.fps) + ui.diag.images + ' · ' + ui.diag.worst + number(r.worst) + ' ms · ' +
    r.missed + ui.diag.missed + ' (' + number(r.lost) + ' ms)' +
    (r.jolts ? ' · ' + r.jolts + ui.diag.jolts + r.busy + ui.diag.busy : '') +
    (r.seconds < 28 ? ' · ' + ui.diag.over + number(r.seconds) + ' s' : '')
  )
}
export function report({ radio, version, offline, cost, beside, mode, trouble, card, picture, level, period, rhythm }) {
  const pads = Array.from(navigator.getGamepads?.() || []).filter((p) => p?.connected)
  const line = (name, value) => '<div class="row">' + name + '<b>' + escape(value) + '</b></div>'
  const pad = pads.find((p) => p.index === radio.deviceIndex)
  const used = (i) => {
    const found = Object.entries(radio.config.map || {}).find(([, c]) => c.index === i)
    return found ? names[found[0]] : ''
  }
  const axes = (pad?.axes || [])
    .map(
      (v, i) =>
        '<div><small>A' + (i + 1) + ' ' + used(i) + '</small><strong>' + number(v, 2) +
        '</strong><div class="track"><div style="width:' + Math.round((Math.max(-1, Math.min(1, v)) + 1) * 50) + '%"></div></div></div>',
    )
    .join('')
  const pressed = (pad?.buttons || []).flatMap((b, i) => (b.pressed ? [i + 1] : []))
  const others = pads.filter((p) => p !== pad).map((p) => p.id + ' (' + p.axes.length + ')')
  const density = Math.round(devicePixelRatio * 100) / 100
  // Two ordinary columns. A grid of rows squeezed them on top of each other when a value
  // needed two lines and the page was full.
  return (
    '<div class="columns"><div>' +
    line(ui.diag.game, (version || '—') + (offline ? ui.offlineReady : '')) +
    line(ui.diag.browser, browser()) +
    line(ui.diag.screen, innerWidth + ' × ' + innerHeight + ' · × ' + number(density, Number.isInteger(density) ? 0 : 2) + ' · ' + number(1000 / period, 1) + ' Hz') +
    line(ui.diag.drawn, (picture ? picture.width + ' × ' + picture.height + ' · ' : '') + level) +
    '</div><div>' +
    line(ui.diag.graphics, card.chip) +
    line(
      ui.diag.drawing,
      'WebGL ' + card.webgl + ' · ' + ui.diag.depth + card.depth + ui.diag.bits + card.high + ' / ' + card.medium +
        (card.extensions.length ? ' · ' + card.extensions.join(', ') : ''),
    ) +
    line(
      ui.diag.speed,
      (cost ? Math.round(cost) + ui.diag.cost : '') + (navigator.hardwareConcurrency || '?') + ui.diag.cores +
        (beside ? ui.engineNow[1] : ui.engineNow[0]),
    ) +
    '</div></div>' +
    line(ui.diag.flight, regularity(rhythm, period)) +
    (pad
      ? line(
          ui.diag.device,
          pad.id + ' · ' + pad.axes.length + ui.diag.axes + pad.buttons.length + ui.diag.buttons +
            (pad.mapping ? ' · ' + pad.mapping : ''),
        ) +
        '<div class="axes">' + axes + '</div>' +
        '<div class="columns"><div>' +
        line(ui.diag.pressed, pressed.join(' ') || ui.diag.none) +
        '</div><div>' +
        line(
          ui.diag.setup,
          (radio.config.map
            ? (radio.config.type === 'rc' ? ui.transmitter : ui.gamepad) + ' · ' + ui.modeShort + mode
            : ui.diag.unset) + (trouble ? ' · ' + trouble : ''),
        ) +
        '</div></div>'
      : line(ui.diag.device, ui.diag.nothing)) +
    (others.length ? line(ui.diag.others, others.join(', ')) : '')
  )
}

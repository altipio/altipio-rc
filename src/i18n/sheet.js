import { assess } from '../../physics/approach.mjs'
import { crashCause, crashMoment } from '../after.js'
import { ui, after, reportText as t, number, lengthIn, lengthValue, speedValue, display } from './format.js'
export const crashName = (id) =>
  ({
    tree: t.tree,
    obstacle: t.obstacle,
    windsock: t.windsock,
    wing: t.wing,
    airframe: t.airframe,
    skid: t.skid,
    hangar: t.hangar,
  })[id] || t.field
export const criteria = [
  t.neutral,
  t.rollStop,
  t.knife,
  t.warning,
  t.float,
  t.depth,
]
const n = (x, unit = '', digits = 1) =>
  Number.isFinite(x) ? number(x, digits) + unit : '—'
const sec = (x) => n(x, ' s', 2),
  metres = (x) => lengthValue(x),
  speed = (x) => speedValue(x)
// The summary and verdict stay visible when the measurements scroll.
export const sheet = (d, end) => sheetParts(d, end).join('')
export function sheetParts(d, end = false) {
  if (!d) return [t.empty, '']
  const [v, dir, gust, brake] = d.conditions.split('/')
  const wind = +v
    ? t.wind + speed(+v) + t.from + dir + t.gust + Math.round(+gust * 100) + ' %'
    : t.calm
  const gear = { brake: t.brake, free: t.free, fold: t.fold }[brake]
  const card = (title, value, sub) =>
    '<div><small>' + title + '</small><strong>' + value + '</strong><span>' + sub + '</span></div>'
  const side =
    d.wing == null
      ? t.unknown
      : Math.abs(d.wing) < 10
        ? t.level
        : (d.wing > 0 ? t.right : t.left) + ' · ' + n(Math.abs(d.wing), '°', 0)
  const label =
    d.goAround && !d.median
      ? t.go
      : d.median
        ? t.median
        : d.crash
          ? t.impact + crashName(d.crash)
          : d.landed
            ? t.landed
            : d.saved
              ? t.saved
              : t.ongoing
  const cards = [
    card(t.path, metres(d.path), t.peak + metres(d.peak)),
    card(t.max, speed(d.maxSpeed), t.top + speed(d.top)),
    card(
      t.takeoff,
      d.hand ? t.hand : metres(d.run),
      d.hand ? t.run : sec(d.runTime) + ' · ' + n(d.spans, t.spans),
    ),
    card(
      t.roll,
      sec(d.turn),
      d.turn ? t.three + sec(d.three) + t.stop + n(d.overrun, '°', 0) : t.half,
    ),
    card(
      t.ratio,
      n(d.ratio, '', 2),
      d.ratio ? t.air + n(d.airRatio, '', 2) + ' · ' + sec(d.glideTime) : t.steady,
    ),
    card(
      t.glide,
      metres(d.distance),
      d.ratio ? t.loss + metres(d.loss) : t.flat,
    ),
    card(t.stall, speed(d.stall), d.stall ? side : t.slow),
    card(
      t.dip,
      n(d.dip, '°', 0),
      d.stall ? t.loss + metres(d.drop) : t.lift,
    ),
  ]
  return [
    '<div class="summary"><b>' +
    d.name +
    (d.demo && !d.median ? t.demo : '') +
    '</b><span>' +
    label +
    ' · ' +
    sec(d.duration) +
    '</span></div>' +
    verdict(d),
    '<div class="details">' +
    wind +
    '　·　' +
    gear +
    (d.mixed ? t.mixed : '') +
    (d.resumed ? ' · ' + after.resumedShort : '') +
    '</div>' +
    (end && (d.landing || d.crash)
      ? d.crash ? crashCard(d, card) : landingCard(d, card)
      : '<div class="measurements">' +
        cards.join('') +
        '</div><div class="details">' + t.touch +
        speed(d.touchSpeed) +
        t.rudder +
        n(d.rudder, '°', 0) +
        t.osc +
        sec(d.oscillation) +
        '</div>' +
        (d.hover != null
          ? '<div class="details">' + t.hover +
            n(d.hover * 100, ' %', 0) +
            ' · ' +
            n(d.hoverRoll, '°/s') +
            '</div>'
          : '')),
  ]
}

export function failures(parts = {}, tail = false) {
  const damaged = []
  for (const [key, value] of Object.entries(parts)) {
    if (key === 'shell') damaged.push(t.shell)
    else if (key === 'spar') damaged.push(value > 0 ? t.rightSpar : t.leftSpar)
    else if (key.startsWith('prop')) damaged.includes(t.prop) || damaged.push(t.prop)
    else if (key === 'right' || key === 'left')
      damaged.push(key === 'right' ? t.damageR : t.damageL)
    else
      damaged.push(
        [tail ? t.tailwheel : t.frontleg, t.rightleg, t.leftleg][key] +
          (value === 2 ? t.torn : t.bent),
      )
  }
  return damaged.join(' · ')
}
function landingCard(d, card) {
  const l = d.landing
  const where = (x, neg, pos) => metres(Math.abs(x)) + (Math.abs(x) < 0.05 ? '' : x < 0 ? neg : pos)
  const deg = (x) => n(x, '°')
  const contact = {
    main: t.gear,
    front: t.front,
    tail: t.tailwheel,
    skid: t.pad,
    nose: t.nose,
    left: t.lt,
    right: t.rt,
    rear: t.tail,
    roof: t.roof,
    belly: t.belly,
    fin: t.fin,
  }
  return (
    '<div class="measurements">' +
    [
      card(t.sink, sinkRate(l.sink, 2), contact[l.kind]),
      card(t.airspeed, speed(l.air), t.first),
      card(
        t.bank,
        deg(l.bank),
        wingLow(l.bank),
      ),
      card(t.crab, deg(l.crab), t.track),
      card(t.offset, where(l.y, t.toLeft, t.toRight), t.maximum + metres(l.maxOffset)),
      card(t.target, where(l.long, t.short, t.long), t.along),
    ].join('') +
    '</div><div class="summary"><span>' +
    l.bounces +
    (new Intl.PluralRules(ui.locale).select(l.bounces) === 'one' ? t.bounce : t.bounces) +
    (l.first ? t.firstBounce + bounceHeight(l.first) : '') +
    '</span></div>' +
    damageDetails(d)
  )
}

const wingLow = bank => Math.abs(bank) < 0.1 ? t.level : bank >= 0 ? t.lowR : t.lowL
const sinkRate = (x, digits) => n(lengthIn(x), ' ' + display.distance + '/s', digits)
const bounceHeight = x => display.distance === 'ft' ? lengthValue(x, 2) : n(x * 100, ' cm', 0)
function verdict(d) {
  if (d.median || !(d.landing || d.crash)) return ''
  const box = (score, text) => '<div class="verdict"><strong>' + number(score) + ' / 10</strong><span>' + text + '</span></div>'
  if (d.crash) {
    const cause = crashCause(d)
    const air = crashMoment(d)?.air
    const action = after.causes[cause] + (air > 1 ? after.at + speedValue(air) : '')
    return box(0, action + '.<small>' + after.advice[cause] + '</small>')
  }
  const { cause, score } = assess(d.landing, d.damage)
  return box(score, ui[cause])
}
const damageDetails = d => '<div class="details damage">' +
  (failures(d.damage, d.tailwheel) || (d.crash ? t.hit + crashName(d.crash) : t.clean)) + '</div>'

function crashCard(d, card) {
  const m = crashMoment(d)
  return '<div class="measurements three">' +
    (m ? card(t.sink, sinkRate(m.sink, 1), t.airspeed + ' ' + speed(m.air)) +
      card(t.bank, n(Math.abs(m.bank), '°', 0), wingLow(m.bank)) +
      (m.pitch == null ? '' : card(after.attitude, n(Math.abs(m.pitch), '°', 0), m.pitch < 0 ? after.noseDown : after.noseUp))
      : '') + '</div>' + damageDetails(d)
}

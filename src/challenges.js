// Short flights with a score. A challenge only watches the flight: it reads the state shown on the
// screen and the flight log, so it works the same when another core calculates.
import { challenges as text, number as fmt, lengthIn, lengthValue, speedValue, display } from './i18n/index.js'
import { load, save } from './radio.js'
import { cards } from './cards.js'
import { angles } from '../physics/flight.mjs'
import { course as home } from '../physics/field.mjs'
import { course as slope, crest, mark } from '../physics/hill.mjs'

const { abs, hypot, max, sign, PI, sin, cos } = Math
const prompt = (key, values) => text.live[key].replace(/\{(\w+)\}/g, (_, field) => values[field])
const TURN = 2 * PI

// `less` marks a value that must be small. `start` says how the flight begins.
export const kinds = {
  precision: { digits: 1, less: true, start: 'final' },
  pass: { digits: 0 },
  pylons: { digits: 1, less: true },
  thermal: { digits: 0, start: 'aloft', calm: true },
  hover: { digits: 1 },
  rolls: { digits: 2, less: true },
  short: { digits: 1, less: true },
  // On the slope, without a motor. `as` names the challenge of the field that works the same way.
  race: { digits: 1, less: true, slope: true, silent: true, as: 'pylons' },
  lift: { digits: 0, slope: true, silent: true, as: 'thermal' },
  summit: { digits: 1, less: true, start: 'final', slope: true, silent: true, as: 'precision' },
}
const opening = { pass: 'climb', pylons: 'gate', hover: 'hang', rolls: 'roll', short: 'short', race: 'edge', lift: 'edge' }
// Values for one, two and three stars. tests/challenges.mjs flies every one of them with the
// sticks alone and refuses a limit that its pilot cannot reach.
export const offers = {
  mesange: { thermal: [35, 55, 80], precision: [20, 10, 4] },
  alouette: { precision: [20, 10, 4], short: [65, 48, 36], pass: [55, 75, 90] },
  loriot: { precision: [20, 10, 4], short: [65, 48, 36], pass: [55, 75, 90] },
  sillage: { thermal: [40, 65, 95], precision: [20, 10, 4], pass: [60, 80, 95] },
  percheron: { short: [45, 34, 25], precision: [20, 10, 4], pass: [60, 80, 96] },
  raie: { pylons: [48, 38, 30], rolls: [5, 3, 2.1], pass: [80, 110, 132] },
  fleche: { rolls: [5.5, 3.5, 2.5], pass: [80, 103, 124], precision: [20, 10, 4] },
  ritournelle: { rolls: [5.5, 3.5, 2.5], precision: [20, 10, 4], short: [68, 50, 37] },
  epervier: { pass: [65, 85, 102], precision: [20, 10, 4], pylons: [48, 38, 30] },
  tourbillon: { hover: [3, 10, 25], rolls: [5.5, 3.5, 2.5], precision: [20, 10, 4] },
  etincelle: { pylons: [38, 29, 22], pass: [120, 165, 205], precision: [20, 10, 4] },
}

export const slopes = {
  mesange: { lift: [20, 34, 46], race: [170, 148, 126], summit: [20, 10, 4] },
  sillage: { race: [140, 118, 98], lift: [30, 48, 64], summit: [20, 10, 4] },
  raie: { race: [140, 119, 98], summit: [20, 10, 4] },
  etincelle: { race: [115, 92, 74], lift: [28, 44, 58], summit: [20, 10, 4] },
}
const allOf = (category, away) => (away ? slopes : offers)[category] || {}

export const stars = (kind, limits, value) =>
  value == null ? 0 : limits.filter((x) => (kinds[kind].less ? value <= x : value >= x)).length
// Existing scores stay in metres, seconds and km/h, independent of display units.
export function written(kind, value) {
  const { digits } = kinds[kind]
  if (kind === 'pass') return speedValue(value / 3.6, display.speed === 'km/h' ? 0 : 1)
  if (['precision', 'thermal', 'short', 'summit', 'lift'].includes(kind)) return lengthValue(value, digits)
  return fmt(value, digits) + ' s'
}
const log = () => load('records', {}) || {}
// Version 0.4.0 had no field tag. Keep those keys on the original field.
// The eastern road limits westbound finals. Keep old eastbound results intact.
const past = (category, kind, field) =>
  (field ? field.id + '.' : '') + (field?.course.records ? field.course.records + '.' : '') + category + '.' + kind
// Two aircraft received a smaller motor. Their fast pass starts a new record, the old one stays.
const remotored = { percheron: ['pass'], epervier: ['pass'] }
const changed = (category, kind) => !!remotored[category]?.includes(kind)
// One aircraft became faster. Its limits rose by as much, and new results have their own place.
// A result flown for the former limits stays the record until it is beaten, and keeps its stars.
const raised = { fleche: { pass: [70, 90, 108] } }
const formerLimits = (category, kind) => raised[category]?.[kind]
const key = (category, kind, field) =>
  past(category, kind, field) + (changed(category, kind) || formerLimits(category, kind) ? '.2' : '')
const earlier = (category, kind, field) =>
  formerLimits(category, kind) ? log()[past(category, kind, field)] : undefined
export const record = (category, kind, field) => {
  const now = log()[key(category, kind, field)],
    then = earlier(category, kind, field)
  if (now == null || then == null) return now ?? then
  return kinds[kind].less ? Math.min(now, then) : max(now, then)
}
// The best of both: nothing won is ever lost.
const won = (category, kind, field) =>
  max(stars(kind, offers[category]?.[kind] ?? slopes[category][kind], log()[key(category, kind, field)]),
    stars(kind, formerLimits(category, kind) ?? [], earlier(category, kind, field)))
// The result of 0.4.1, no longer comparable: another motor, or the other way at Vinon.
export const formerRecord = (category, kind, field) =>
  field?.course.records ? log()[field.id + '.' + category + '.' + kind]
    : changed(category, kind) ? log()[past(category, kind, field)] : undefined
export function available(category, away, field) {
  return Object.entries(allOf(category, away)).filter(([kind]) =>
    !field || (kind === 'precision' ? field.course.final && field.course.mark != null : field.course[kind]))
}
// Those of the field, or those of the slope.
export const list = (category, away = false, field) =>
  available(category, away, field).map(([kind, limits]) => {
    const best = record(category, kind, field)
    return { kind, limits, best, former: formerRecord(category, kind, field), stars: won(category, kind, field) }
  })
// Stars won and stars offered by one aircraft.
export const total = (category, field) => {
  const all = field ? list(category, false, field) : [...list(category), ...list(category, true)]
  return [all.reduce((sum, { stars }) => sum + stars, 0), 3 * all.length]
}
export const picture = (n) => '<span class="stars">' + '★'.repeat(n) + '<i>' + '★'.repeat(3 - n) + '</i></span>'

// The same places on the small map, in metres.
export function mapOf(kind, course = home) {
  if (!course.area) return markers(kind, course)
  const { left, right, near, far } = course.area
  const area = `<rect x="${left}" y="${near}" width="${right-left}" height="${far-near}" fill="#64dbb122" stroke="#81efcd" stroke-dasharray="4 3"/>`
  return area + markers(kind, course)
}
function markers(kind, course) {
  const dot = (x, y, r, more = '') => '<circle class="place" cx="' + x + '" cy="' + y + '" r="' + r + '"' + more + '/>'
  if (kind === 'pass' && course.area) {
    const { half, flag } = course.pass
    return dot(-half, flag, 3) + dot(half, flag, 3)
  }
  if (kind === 'pylons') return dot(-course.pylons.half, course.pylons.y, 5) + dot(course.pylons.half, course.pylons.y, 5)
  if (kind === 'thermal') return dot(course.thermal.x, course.thermal.y, 0.6 * course.thermal.radius, ' fill-opacity=".45"')
  if (kind === 'precision') return dot(course.mark, 0, 5)
  if (kind === 'summit') return dot(mark.x, mark.y, 5)
  if (kind === 'race') return [-1, 1].map((k) => dot(k * slope.race.half, crest(k * slope.race.half), 4)).join('')
  return ''
}

export class Challenge {
  constructor(category, kind, field) {
    Object.assign(this, { category, kind, limits: { ...offers[category], ...slopes[category] }[kind], rule: kinds[kind] })
    this.away = !!this.rule.slope
    this.field = this.away ? undefined : field
    this.course = this.away ? slope : field?.course ?? home
    const speed = this.rule.calm ? 0 : cards[category][this.away ? 'slope' : 'wind']
    // Always the same air, so that two results can be compared.
    this.wind = { speed, fromDeg: this.away ? 270 : field?.reverse ? 180 : 0, turbulence: speed ? 0.15 : 0, seed: 271, referenceHeight: 2 }
    if (kind === 'thermal') this.wind.thermal = this.course.thermal
    this.aloft = this.rule.start === 'aloft' ? this.course.release : null
    this.final = this.rule.start === 'final'
    this.aside = this.final ? this.course.final : null
    this.renew()
  }
  // Another try.
  renew() {
    Object.assign(this, { value: null, failed: '', over: false, step: 0, climb: 0, since: null, last: null, text: text.live[opening[this.kind]] || '' })
  }
  end(value, failed = '') {
    if (this.over) return
    this.over = true
    this.failed = failed
    if (failed) return
    value = Math.round(value * 100) / 100
    this.value = value
    this.before = record(this.category, this.kind, this.field)
    this.best = this.before == null || (this.rule.less ? value < this.before : value > this.before)
    if (this.best) save('records', { ...log(), [key(this.category, this.kind, this.field)]: value })
  }
  get stars() {
    return stars(this.kind, this.limits, this.value)
  }
  outside({ x, y }) {
    const area = this.course.area
    return area && (x < area.left || x > area.right || y < area.near || y > area.far)
  }
  offRunway({ x, y }) {
    return this.field && (abs(x) > this.field.runway.halfLength || abs(y) > this.field.runway.halfWidth)
  }
  // One entry of the flight log is complete: a landing or a crash.
  landed(result, s) {
    if (this.over) return
    if (result.crash) this.end(null, text.crashed)
    else if (!['precision', 'short', 'summit'].includes(this.kind)) this.end(null, text.early[this.kind])
    else if (Object.keys(result.damage || {}).length) this.end(null, text.damaged)
    else if (!result.landing) this.end(null, text.crashed)
    else if (this.outside(s)) this.end(null, text.outside)
    else if (this.offRunway(result.landing) || (this.kind === 'short' && this.offRunway(s)))
      this.end(null, text.offRunway)
    else if (this.kind !== 'short') {
      const along = this.field ? result.landing.x - this.course.mark : result.landing.long
      this.end(hypot(along, result.landing.y))
    }
    // Contests for short take-offs add the two distances.
    else if (!this.step) this.end(null, text.early.short)
    else this.end((result.run || 0) + hypot(s.x - result.landing.x, s.y - result.landing.y))
  }
  // Once for each picture of the flight.
  watch(s, result) {
    if (this.over || s.held) return
    if (this.outside(s)) return this.end(null, text.outside)
    if (s.ground && this.kind === 'short' && this.offRunway(s)) return this.end(null, text.offRunway)
    const last = this.last,
      h = -s.z - s.clearance
    const now = { t: s.time, x: s.x, y: s.y, h, roll: angles(s)[0] }
    // Two pictures of the same instant tell nothing.
    if (last && now.t <= last.t) return
    this.last = now
    this[this.rule.as || this.kind](s, now, last, result)
  }
  precision(s, { h }) {
    const [x, y] = this.away ? [mark.x, mark.y] : [this.course.mark, 0]
    this.text = h < 0.3 ? text.live.flare : prompt('precision', { distance: lengthValue(hypot(s.x - x, s.y - y), 0) })
  }
  pass(s, { t, x, y, h }, last) {
    const { half, top, side } = this.course.pass
    if (this.step === 0) {
      this.text = text.live.climb
      if (h > 10) this.step = 1
    } else if (this.step === 1) {
      this.text = text.live.dive
      if (last && abs(x) < half && abs(last.x) >= half) {
        this.step = 2
        // The line was crossed between two pictures.
        this.since = last.t + ((t - last.t) * (abs(last.x) - half)) / max(1e-6, abs(last.x) - abs(x))
        this.side = sign(last.x)
      }
    } else {
      if (h > top || abs(y) > side || s.ground) {
        this.step = 1
        return
      }
      this.text = prompt('low', { height: lengthValue(max(0, h)) })
      if (abs(x) >= half) {
        if (sign(x) === this.side) this.step = 1
        else {
          const end = last.t + ((t - last.t) * (half - abs(last.x))) / max(1e-6, abs(x) - abs(last.x))
          this.end(((2 * half) / (end - this.since)) * 3.6)
        }
      }
    }
  }
  pylons(s, { t, x, h }, last) {
    const { half, top, lengths } = this.away ? slope.race : this.course.pylons
    const beyond = abs(x) > half ? sign(x) : 0
    if (this.step === 0) {
      this.text = this.away ? text.live.marker : text.live.gate
      if (beyond) {
        this.from = beyond
        this.step = 1
      }
      return
    }
    if (this.step === 1) {
      // The clock starts when the aircraft comes back between the pylons.
      this.text = this.away ? text.live.marker : text.live.gate
      if (beyond) this.from = beyond
      else {
        this.since = last.t
        this.step = 2
      }
      return
    }
    const done = this.step - 2
    this.text = h > top ? text.live[this.away ? 'tooHighUp' : 'tooHigh'] :
      prompt('pylon', { n: fmt(done + 1), all: fmt(lengths), time: fmt(t - this.since, 1) })
    if (beyond === -this.from && h <= top) {
      this.from = beyond
      this.step++
      if (this.step - 2 === lengths) this.end(t - this.since)
    }
  }
  thermal(s, { t, h }, last) {
    this.since ??= t
    const left = (this.away ? slope.lift : this.course.release).seconds - (t - this.since)
    if (last) this.climb += (1 - Math.exp(-(t - last.t) / 0.5)) * (-s.vz - this.climb)
    this.text = prompt('thermal', {
      climb: (this.climb < 0 ? '−' : '+') + fmt(lengthIn(abs(this.climb)), 1) + ' ' + display.distance + '/s',
      height: lengthValue(this.away ? h : max(0, h), 0), left: fmt(max(0, left)),
    })
    if (left <= 0) this.end(h)
    else if (s.ground) this.end(null, text.early[this.kind])
  }
  hover(s, { t, h }) {
    const up = angles(s)[1] > 65 * (PI / 180) && s.speed < 4 && h > 0.5
    if (up) this.since ??= t
    const held = this.since == null ? 0 : t - this.since
    this.text = held > 0.3 ? prompt('hold', { time: fmt(held, 1) }) : text.live.hang
    if (held >= this.course.hover) this.end(this.course.hover)
    else if (!up) {
      if (held >= 1) this.end(held)
      this.since = null
    }
  }
  rolls(s, { t, roll }, last) {
    if (!last) return
    this.text = this.since == null || this.angle < 1 ? text.live.roll : prompt('rolling', { n: fmt(Math.min(3, 1 + Math.floor(this.angle / TURN))), time: fmt(t - this.since, 1) })
    const turned = Math.atan2(sin(roll - last.roll), cos(roll - last.roll))
    // It starts with the bank, and any stop in the middle starts it again.
    if (s.ground || abs(turned) < 0.8 * (t - last.t) || (this.since != null && sign(turned) !== this.way)) {
      this.since = null
      return
    }
    if (this.since == null) Object.assign(this, { since: last.t, way: sign(turned), angle: 0 })
    this.angle += abs(turned)
    if (this.angle >= 3 * TURN) this.end(t - ((this.angle - 3 * TURN) / abs(turned)) * (t - last.t) - this.since)
  }
  short(s, { h }, last, result) {
    if (h > 3) this.step = 1
    const rolled = result?.landing ? hypot(s.x - result.landing.x, s.y - result.landing.y) : 0
    this.text = !this.step ? text.live.short : result?.landing ? prompt('stop', { run: lengthValue(rolled, 0) }) : prompt('back', { run: lengthValue(result?.run ?? 0) })
  }
}

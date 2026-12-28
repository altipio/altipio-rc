import { hangar as text, contribute, characters, after, number as fmt, lengthValue, speedIn, speedValue } from './i18n/index.js'
import { buildAircraft } from '../physics/aircraft.js'
import { asset } from './device.js'
import { load, save } from './radio.js'
import { cards, levelOf } from './cards.js'
import { available, total } from './challenges.js'
import { kinds } from './contribute.js'
import { clubAt, places, placeAt } from './places.js'

const types = Object.keys(text.types)
const rows = ['level', 'type', 'list', 'actions', 'place']

const isNew = (log, category) => !log.first && !!cards[category]?.since && !log[category]
const isStart = (log, category) => !!log.first && category === 'alouette' && !log[category]

// Somebody outside the project gave this aircraft. The drawing is explained by its label.
const gift = () =>
  '<svg class="gift" viewBox="0 0 16 16" role="img" aria-label="' + contribute.mark + '"><path fill="currentColor" d="M8 1.2a3.4 3.4 0 1 0 0 6.8 3.4 3.4 0 0 0 0-6.8zM1.5 15a6.5 6.5 0 0 1 13 0z"/></svg>'

// The page itself: which aircraft are shown, which one is chosen, where the arrows act.
// It knows nothing about the flight. `run` receives the chosen action.
export class Hangar {
  // `place` is 1 for the slope. Only an aircraft thrown by hand can go there.
  constructor(planes, originals, current, place = 0) {
    this.place = place
    this.planes = planes
    this.originals = originals
    this.log = load('hangar', {}) || {}
    this.level = 0
    this.type = 0
    this.row = 'list'
    this.action = 0
    this.index = current
    // The square after the last aircraft, to offer another one. It keeps the chosen aircraft.
    this.adding = false
    this.order = Object.keys(cards)
      .map((id) => originals.findIndex((m) => m.category === id))
      .filter((i) => i >= 0)
    // Aircraft added to the folder without a card come last.
    originals.forEach((_, i) => this.order.includes(i) || this.order.push(i))
    this.filter()
  }
  static fresh(originals) {
    const log = load('hangar', {}) || {}
    return originals.filter(({ category }) => isNew(log, category)).length
  }
  // Nothing is new for somebody who has just arrived. The trainer is where to start.
  static begin() {
    const log = load('hangar', {}) || {}
    if (!Object.keys(log).length) save('hangar', { first: Date.now() })
  }
  static used(category) {
    const log = load('hangar', {}) || {}
    log[category] = Date.now()
    save('hangar', log)
  }
  selectedPlace() {
    return this.place === 1 && !this.away() ? 0 : this.place
  }
  away(i = this.index) {
    return !!(this.place === 1 && this.originals[i].launch)
  }
  card(i = this.index) {
    return cards[this.originals[i].category] || { difficulty: 3, types: [], wind: 1.5 }
  }
  filter() {
    this.list = this.order.filter((i) => {
      const card = this.card(i)
      return (!this.level || levelOf(card) === this.level) && (!this.type || card.types.includes(types[this.type]))
    })
    if (this.list.length && !this.list.includes(this.index)) this.index = this.list[0]
    this.adding = false
  }
  move(dir) {
    const n = this.list.length,
      at = (this.adding || !n ? n : this.list.indexOf(this.index)) + dir,
      next = (at + n + 1) % (n + 1)
    this.adding = next === n
    if (!this.adding) this.index = this.list[next]
  }
  modified(i) {
    return JSON.stringify(this.planes[i]) !== JSON.stringify(this.originals[i])
  }
  actions() {
    if (this.adding) return kinds
    return ['fly', 'advised', ...(available(this.originals[this.index]?.category, this.away(), clubAt(this.selectedPlace())).length ? ['challenge'] : []), 'demo', 'workshop', ...(placeAt(this.selectedPlace()) ? ['about'] : [])]
  }
  // Come back to one aircraft, with one of its actions ready.
  offer(kind) {
    this.adding = true
    this.row = 'actions'
    this.action = kinds.indexOf(kind)
  }
  show(index, action) {
    this.index = index
    this.row = 'actions'
    this.action = Math.max(0, this.actions().indexOf(action))
  }
  // Keys, remote control and sticks all arrive here as the same words. Returns what to do.
  key(key) {
    // Written from right to left, the next aircraft stands on the left.
    const step = { ArrowLeft: -1, ArrowRight: 1 }[key] * (document.documentElement.dir === 'rtl' ? -1 : 1)
    if (key === 'ArrowUp' || key === 'ArrowDown') {
      const at = rows.indexOf(this.row) + (key === 'ArrowUp' ? -1 : 1)
      this.row = rows[Math.min(rows.length - 1, Math.max(0, at))]
      if (this.row === 'actions') this.action = 0
      if (this.row === 'actions' && !this.list.length && !this.adding) this.row = 'list'
      if (this.row === 'place' && (this.adding || !this.list.length)) this.row = 'actions'
    } else if (step) {
      if (this.row === 'list') this.move(step)
      else if (this.row === 'place') {
        const choices = [0, ...(this.originals[this.index].launch ? [1] : []), ...places.map((_, i) => i + 2)]
        const i = choices.indexOf(this.selectedPlace())
        this.place = choices[(i + step + choices.length) % choices.length]
      } else if (this.row === 'actions') this.action = (this.action + step + this.actions().length) % this.actions().length
      else {
        const n = this.row === 'level' ? text.levels.length : types.length
        this[this.row] = (this[this.row] + step + n) % n
        this.filter()
      }
    } else if (key === 'Enter') {
      if (this.row === 'actions') return this.actions()[this.action]
      if (this.row === 'list') return this.adding ? kinds[0] : this.list.length ? 'fly' : null
      this.row = this.row === 'place' ? 'actions' : 'list'
    }
    return null
  }
  // A finger points at things directly.
  touch(code) {
    const [, what, value] = code.split('-')
    if (what === 'pick') {
      this.row = 'list'
      this.adding = false
      this.index = Number(value)
    } else if (what === 'add') {
      this.row = 'list'
      this.adding = true
    } else if (what === 'place') {
      this.place = Number(value)
      // The sheet of a field leaves with it.
      this.action = 0
    }
    else if (what === 'step') this.move(Number(value) || -1)
    else if (what === 'level' || what === 'type') {
      this[what] = Number(value)
      this.row = 'list'
      this.filter()
    } else return what
    return null
  }
  facts(i = this.index) {
    // Mass and size of the aircraft as the player changed it.
    const model = this.planes[i],
      a = buildAircraft(model),
      card = this.card(i)
    // Speeds follow the wing loading of a modified aircraft.
    const base = buildAircraft(this.originals[i]),
      k = Math.sqrt(a.mass / a.wing.S / (base.mass / base.wing.S))
    const u = text.units
    return [
      [text.span, lengthValue(a.wing.span, 2)],
      [text.mass, fmt(a.mass * 1000) + u.grams],
      [text.loading, fmt(a.mass / a.wing.S / 0.1) + u.loading],
      ...(card.top ? [[text.speeds, fmt(speedIn(card.stall * k), 1) + text.to + speedValue(card.top, 1)]] : []),
    ]
  }
  advice(i = this.index) {
    const card = this.card(i),
      wind = this.away(i) ? card.slope : card.wind
    return (
      (wind ? text.windOf + speedValue(wind) : text.calmAir) +
      ', ' +
      text.starts[this.originals[i].launch ? 'hand' : 'ground']
    )
  }
  render(node) {
    const latest = Object.entries(this.log).filter(([k]) => k !== 'first').sort((a, b) => b[1] - a[1])[0]?.[0]
    if (!node.querySelector('.hangar')) {
      const chips = (name, labels) =>
        '<div class="chips" data-chips="' + name + '"><small>' + text[name] + '</small>' +
        labels.map((label, i) => '<span data-code="hangar-' + name + '-' + i + '">' + label + '</span>').join('') +
        '</div>'
      node.innerHTML =
        '<div class="hangar"><div class="filters">' + chips('level', text.levels) + chips('type', Object.values(text.types)) + '</div>' +
        '<div class="who"></div>' +
        chips('place', [...text.places, ...places.map(({ name }) => name)]) +
        '<span class="turn left" data-code="hangar-step--1" aria-label="' + text.previous + '">‹</span>' +
        '<span class="turn right" data-code="hangar-step-1" aria-label="' + text.next + '">›</span>' +
        '<div class="card"></div>' +
        '<div class="line">' +
        this.order
          .map((i) => {
            const { name, category, contributed } = this.originals[i]
            return (
              '<div class="plane" data-code="hangar-pick-' + i + '"><img alt="" width="200" height="120" src="' +
              asset('avion-' + category + '.webp') + '"><b>' + name + '</b><i class="mark"></i>' + (contributed ? gift() : '') + '</div>'
            )
          })
          .join('') +
        '<div class="plane add" role="button" aria-label="' + contribute.pages.aircraft.title + '" data-code="hangar-add"><svg viewBox="0 0 200 120" aria-hidden="true"><path d="M100 32v56M72 60h56" fill="none" stroke="currentColor" stroke-width="9" stroke-linecap="round"/></svg><b>' + contribute.tile + '</b></div>' +
        '</div></div>'
    }
    for (const chips of node.querySelectorAll('.chips')) {
      const name = chips.dataset.chips
      chips.classList.toggle('active', this.row === name)
      const selected = name === 'place' ? this.selectedPlace() : this[name]
      chips.querySelectorAll('span').forEach((chip, i) => {
        chip.classList.toggle('on', selected === i)
        if (name === 'place' && i === 1) chip.hidden = !this.originals[this.index].launch
      })
    }
    node.querySelector('[data-chips="place"]').hidden = this.adding || !this.list.length
    const line = node.querySelector('.line')
    line.classList.toggle('active', this.row === 'list')
    this.order.forEach((i, k) => {
      const plane = line.children[k],
        { category } = this.originals[i]
      const fresh = isNew(this.log, category),
        start = isStart(this.log, category),
        changed = this.modified(i)
      plane.hidden = !this.list.includes(i)
      plane.classList.toggle('on', !this.adding && i === this.index)
      const mark = plane.querySelector('.mark')
      mark.className = 'mark' + (changed ? ' changed' : fresh || start ? ' fresh' : category === latest ? ' latest' : '')
      mark.textContent = changed ? text.modified : start ? after.start : fresh ? text.fresh : category === latest ? text.latest : ''
    })
    line.lastElementChild.classList.toggle('on', this.adding)
    const empty = !this.list.length && !this.adding
    node.querySelector('.hangar').classList.toggle('empty', empty)
    const who = node.querySelector('.who'),
      card = node.querySelector('.card')
    if (empty) {
      who.innerHTML = '<p>' + text.empty + '</p>'
      card.innerHTML = ''
      return
    }
    const buttons = (label) =>
      '<div class="actions' + (this.row === 'actions' ? ' active' : '') + '">' +
      this.actions()
        .map((id, k) => '<span data-code="hangar-' + id + '" class="' + id + (this.row === 'actions' && this.action === k ? ' on' : '') + '">' + label(id) + '</span>')
        .join('') +
      '</div>'
    if (this.adding) {
      who.innerHTML = '<strong>' + contribute.tileTitle + '</strong><span>' + contribute.tileKind + '</span>'
      card.innerHTML = '<p class="character">' + contribute.tileText + '</p>' + buttons((id) => contribute.pages[id].title)
    } else this.present(who, card, latest, buttons)
    // Keep the chosen aircraft in view on a narrow screen, without moving the page.
    const chosen = line.querySelector('.on')
    if (chosen && line.scrollWidth > line.clientWidth)
      line.scrollLeft = chosen.offsetLeft - (line.clientWidth - chosen.offsetWidth) / 2
  }
  present(who, card, latest, buttons) {
    const i = this.index,
      { name, category, designer, contributed } = this.originals[i],
      { difficulty } = this.card(i)
    const [kind, character] = characters[category] || ['', ''],
      [won, all] = total(category, clubAt(this.selectedPlace()))
    const badge = (type, label) => '<em class="' + type + '">' + label + '</em>'
    who.innerHTML =
      '<strong>' + name + '</strong><span>' + kind + '</span>' +
      (designer ? '<small>' + text.designer + ' · ' + designer + '</small>' : '') +
      (contributed ? badge('contributed', contribute.mark) : '') +
      (this.modified(i) ? badge('changed', text.modifiedText) : '') +
      (isNew(this.log, category) ? badge('fresh', text.fresh) : '') +
      (isStart(this.log, category) ? badge('fresh', after.start) : '') +
      (category === latest ? badge('latest', text.latest) : '') +
      (won ? badge('won', '★ ' + won + '/' + all) : '')
    card.innerHTML =
      '<p class="character">' + character + '</p>' +
      '<div class="facts">' +
      this.facts().map(([k, v]) => '<div><small>' + k + '</small><b>' + v + '</b></div>').join('') +
      '</div><div class="fact"><small>' + text.difficulty + '</small><b class="dots">' +
      [1, 2, 3, 4, 5].map((n) => '<i' + (n <= difficulty ? ' class="on"' : '') + '></i>').join('') +
      '</b></div><div class="fact"><small>' + text.advice + '</small><b>' + this.advice() + '</b></div>' + buttons((id) => id === 'about' ? text.field.title : text[id])
  }
  hint(kind) {
    if (this.adding && kind === 'touch') return ''
    if (this.adding && this.row === 'list') return contribute[kind === 'remote' ? 'remoteKeys' : 'keys']
    const suffix = { list: '', level: 'Filter', type: 'Filter', actions: 'Actions', place: 'Place' }[this.row],
      more = this.row === 'actions' && !this.adding ? text.keysPlaceBelow : ''
    return kind === 'touch' ? text.touchKeys : kind === 'remote' ? text['remoteKeys' + suffix] + more : text['keys' + suffix] + more
  }
}

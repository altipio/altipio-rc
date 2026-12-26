// How regular the pictures are, and which picture level the device can hold.

// The refresh period of the screen, in milliseconds. Pictures where nothing was drawn show it
// best. While drawing, the shortest common interval is the closest value.
export class Pace {
  still = []
  drawn = []
  get period() {
    const pick = (list, share) => [...list].sort((a, b) => a - b)[Math.floor(list.length * share)]
    if (this.still.length >= 15) return pick(this.still, 0.5)
    return this.drawn.length >= 30 ? pick(this.drawn, 0.2) : 1000 / 60
  }
  // True once the value comes from the screen itself.
  get sure() {
    return this.still.length >= 15
  }
  add(interval, drew) {
    if (!(interval > 4 && interval < 60)) return
    const list = drew ? this.drawn : this.still
    list.push(interval)
    if (list.length > 60) list.shift()
  }
}

// Every interval between pictures of the last `span` milliseconds of flight.
export class Rhythm {
  constructor(span = 30000) {
    this.span = span
    this.clear()
  }
  clear() {
    this.items = []
    this.total = 0
    this.from = 0
  }
  // `work` is what the page itself did for the previous picture, in milliseconds.
  add(interval, work = 0) {
    if (!(interval > 0)) return
    this.items.push([interval, work])
    this.total += interval
    while (this.total - this.items[this.from][0] > this.span) this.total -= this.items[this.from++][0]
    if (this.from > 3000) {
      this.items = this.items.slice(this.from)
      this.from = 0
    }
  }
  // Pictures the screen repeated because the next one was not ready, the time this lasted
  // beyond the normal interval, and the number of separate jolts.
  summary(period) {
    const items = this.items.slice(this.from)
    if (!items.length) return null
    let missed = 0,
      lost = 0,
      jolts = 0,
      busy = 0,
      worst = 0
    const usual = items.map((x) => x[0]).sort((a, b) => a - b)[Math.floor(items.length / 2)]
    for (const [interval, work] of items) {
      worst = Math.max(worst, interval)
      const n = Math.round(interval / period) - 1
      if (n > 0) {
        missed += n
        lost += interval - period
      }
      // A steady 30 pictures each second is slow, not jerky.
      if (interval > 1.5 * usual) {
        jolts++
        if (work > 0.7 * period) busy++
      }
    }
    return { seconds: this.total / 1000, fps: (1000 * items.length) / this.total, worst, missed, lost, jolts, busy }
  }
}

// The automatic level. Outside a flight it measures the whole time of a picture and moves by
// one level. During a flight only the definition goes down, never up again, so nothing goes
// back and forth in front of the pilot. A level that failed is remembered as too high.
const SCALES = [1, 0.85, 0.7, 0.6]
export class Auto {
  constructor(level = 0, ceiling = 3) {
    this.level = level
    this.ceiling = Math.max(ceiling, level)
    this.takeoff()
    this.rest()
  }
  get scale() {
    return SCALES[this.step]
  }
  takeoff() {
    this.step = 0
    this.mean = 0
    this.slow = 0
    this.wait = 1
    this.before = 0
    this.useless = 0
    this.overdue = 0
    this.flown = 0
  }
  rest() {
    this.good = this.bad = 0
    this.skip = 1
  }
  // One picture of a flight: its interval, the refresh period and the time of the page's own
  // calculation, in milliseconds. Return true when the definition changes.
  flight(interval, period) {
    if (!(interval > 0) || interval > 250) return false
    const seconds = interval / 1000
    this.flown += seconds
    this.mean = this.mean ? this.mean + (interval - this.mean) * (1 - Math.exp(-seconds * 2.5)) : interval
    if (this.wait > 0) {
      this.wait -= seconds
      return false
    }
    const late = this.mean > 1.25 * period
    this.slow = late ? this.slow + seconds : 0
    if (late) this.overdue += seconds
    if (this.slow < 0.8) return false
    this.slow = 0
    if (this.before && this.mean > 0.93 * this.before) this.useless++
    // Fewer pixels changed nothing: something else is slow.
    if (this.useless > 1 || this.step === SCALES.length - 1) return false
    this.before = this.mean
    this.step = Math.min(SCALES.length - 1, this.step + (this.mean > 2 * period ? 2 : 1))
    this.mean = 0
    this.wait = 1
    return true
  }
  // After a flight. A lower definition that was not enough costs one level.
  landed() {
    const failed = this.overdue > Math.max(2, 0.12 * this.flown) && this.useless < 2
    this.takeoff()
    if (!failed || !this.level) return false
    this.ceiling = --this.level
    this.rest()
    return true
  }
  // One complete picture measured while nothing flies: drawing and calculation together, in
  // milliseconds. Return true when the level changes.
  calm(work, period) {
    // The first picture of a level is not representative.
    if (this.skip-- > 0) return false
    this.good = work < 0.42 * period ? this.good + 1 : 0
    this.bad = work > 0.85 * period ? this.bad + 1 : 0
    if (this.bad >= 2 && this.level > 0) this.ceiling = --this.level
    else if (this.good >= 4 && this.level < this.ceiling) this.level++
    else return false
    this.rest()
    return true
  }
}

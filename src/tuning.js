import { ui, number } from './i18n/index.js'

// The guided trial. The same demonstration flight is shown with every picture level, then
// the measurements choose a level and say what limits the device.
export const FLIGHT = 7
// The first level also waits for the browser to finish preparing the page.
const HOLD = 1.1
const median = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)] || 0

export class Tuning {
  results = []
  step = 0
  done = false
  // `steps` are levels, or a level with the flight calculated somewhere else.
  constructor(steps, period) {
    this.steps = steps
    this.period = period
    this.prepare()
  }
  get current() {
    const step = this.steps[Math.min(this.step, this.steps.length - 1)]
    // The other place of calculation is tried with the level found so far.
    if (step.level === undefined) step.level = advise(this.results, this.period).level
    return step
  }
  get level() {
    return this.current.level
  }
  text() {
    const { level, engine } = this.current
    const left = this.phase === 'hold' ? ui.tuning.ready : Math.ceil(Math.max(0, FLIGHT - this.time)) + ui.seconds
    return [
      ui.tuning.step + (this.step + 1) + ' / ' + this.steps.length,
      ui.levels[level] + (engine ? ui.engineNow[engine - 1] : ''),
      left,
    ].join(' · ')
  }
  prepare() {
    this.phase = 'hold'
    this.time = 0
    this.probes = []
  }
  // Follow the time. Return what the page must do: start the flight, or go to the next step.
  advance(seconds) {
    this.time += seconds
    if (this.phase === 'hold' && this.time >= (this.step ? HOLD : 2 * HOLD) && this.probes.length >= 4) {
      this.phase = 'fly'
      this.time = 0
      return 'fly'
    }
    if (this.phase === 'fly' && this.time >= FLIGHT) return 'end'
    return ''
  }
  record(summary, view, period) {
    const draw = median(this.probes)
    this.results.push({ ...this.current, ...summary, draw, width: view.width, height: view.height, calls: view.calls })
    this.period = period
    this.step++
    // Heavier levels would only repeat a slide show.
    if (summary.fps < 12) this.steps = this.steps.filter((s, i) => i < this.step || s.engine)
    this.done = this.step >= this.steps.length
    if (!this.done) this.prepare()
  }
}

// Calculation time of one picture in the page, in milliseconds.
const calculation = (r, period) => (r.beside ? 0 : (r.cost * period) / 1000)
const smooth = (r, period) => r.fps > 0.95 * (1000 / period) && r.missed <= 4
export function advise(results, period) {
  const levels = results.filter((r) => !r.engine)
  const good = levels.filter((r) => smooth(r, period))
  const fastest = Math.max(...levels.map((r) => r.fps))
  // Without any smooth level, take the best looking one among the fastest.
  const best = good.length ? good[good.length - 1] : levels.filter((r) => r.fps > 0.95 * fastest).pop()
  // The other core is worth it only when it clearly removes missed pictures.
  const other = results.find((r) => r.engine)
  const same = other && levels.find((r) => r.level === other.level)
  const engine = other && same.missed - other.missed >= 3 && other.missed < 0.6 * same.missed ? other.engine : 0
  const next = good.length ? levels.find((r) => r.level > best.level) : best
  let limit = 'none'
  if (next) {
    const draw = next.draw / period,
      calc = next.beside ? Math.max(0, next.cost / 1000 - 0.5) : calculation(next, period) / period
    limit = draw + calc < 0.75 ? 'display' : draw >= calc ? 'draw' : 'calc'
  } else if (period > 25) limit = 'screen'
  return { level: best.level, engine, limit, at: next?.level }
}

export function table(results, period, advice) {
  const cell = (x) => '<td>' + x + '</td>'
  const t = ui.tuning
  const body = results.map((r) => {
    const calc = calculation(r, period)
    const part = (x) => number(x, 1) + ' <small>' + number((100 * x) / period) + ' %</small>'
    return (
      '<tr' + (r.level === advice.level && (r.engine || 0) === advice.engine ? ' class="best"' : '') + '><th>' +
      ui.levels[r.level] + (r.engine ? ' · ' + t.beside : '') + '</th>' +
      cell(number(r.fps)) +
      cell(number(r.worst) + ' ms') +
      cell(number(r.missed)) +
      cell(number(r.lost) + ' ms') +
      cell(part(r.draw)) +
      cell(r.beside ? t.apart : part(calc)) +
      cell(r.width + ' × ' + r.height) +
      '</tr>'
    )
  })
  return (
    '<table><tr><th></th>' + t.columns.map((c) => '<th>' + c + '</th>').join('') + '</tr>' + body.join('') + '</table>'
  )
}
export function verdict(advice, period) {
  const t = ui.tuning
  const hertz = number(1000 / period)
  return t.limits[advice.limit].replace('{level}', ui.levels[advice.at] || '').replace('{hertz}', hertz)
}

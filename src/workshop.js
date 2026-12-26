import { buildAircraft } from '../physics/aircraft.js'
import { ready } from '../physics/flight.mjs'
import { workshopText as text, number, lengthValue, speedValue } from './i18n/index.js'
import { load, save } from './radio.js'
import { asset } from './device.js'
const inch = 0.0254
// Values are offsets from the original, except for the absolute current limit.
const fields = {
  span: [-25, 35, 5],
  cg: [-8, 8, 1],
  ballast: [0, 500, 25],
  diameter: [-2, 2, 0.5],
  pitch: [-2, 2, 0.5],
  cells: [-1, 2, 1],
  rated: [-15, 35, 5],
  limit: [0, 100, 5],
}
export function design(base, edits = {}) {
  const j = structuredClone(base)
  const change = {}
  for (const [key, [lo, hi]] of Object.entries(fields)) {
    const value = Number(edits?.[key])
    change[key] = Number.isFinite(value) ? Math.min(hi, Math.max(lo, value)) : 0
  }
  const p = j.propulsion,
    parts = j.masses.elements
  j.wing.span *= 1 + change.span / 100
  if (j.lowerWing) j.lowerWing.span *= 1 + change.span / 100
  if (change.cg) j.masses.cgPercent = (j.masses.cgPercent ?? 30) + change.cg
  const scale = 1 + (inch * change.diameter) / p.propeller.diameter
  p.propeller.diameter += inch * change.diameter
  p.propeller.pitch += inch * change.pitch
  // Same blade family, constant thickness ratio and material density.
  p.propeller.mass *= scale ** 3
  for (const part of parts) if (part.name === 'propeller') part.mass = p.propeller.mass
  // Side by side, larger discs need motors further apart.
  if (p.axis.y && change.diameter > 0) {
    const y = Math.max(p.axis.y, p.propeller.diameter / 2 + 0.003)
    for (const part of parts) if (['motor', 'propeller'].includes(part.name)) part.y = Math.sign(part.y) * y
    p.axis.y = y
  }
  const battery = parts.find((x) => x.name === 'battery')
  const size = 1 + change.cells / p.battery.elements
  if (battery) {
    battery.mass *= size
    if (battery.size) battery.size[2] *= size
  }
  p.battery.resistance *= size
  p.battery.elements += change.cells
  p.ratedAmps = (p.ratedAmps ?? 40) + change.rated
  if (Object.hasOwn(edits || {}, 'limit')) {
    p.limitAmps = change.limit
    delete p.limitAlert
  }
  if (change.ballast) {
    const { xcg, zcg } = buildAircraft(j)
    parts.push({ name: 'ballast', mass: change.ballast / 1000, x: xcg, z: zcg })
  }
  return j
}
const fmt = (x, n = 1) => number(x, n)
const key = (base) => 'workshop.' + base.name
export const savedModel = (base) => design(base, load(key(base), {}))
export class Workshop {
  constructor(base, render) {
    this.base = base
    this.edits = load(key(base), {}) || {}
    this.id = 0
    this.render = render
    this.refresh()
  }
  refresh() {
    this.model = design(this.base, this.edits)
    this.preview = ready(this.model)
    const id = ++this.id
    this.report = null
    this.failed = false
    clearTimeout(this.timer)
    this.timer = setTimeout(() => {
      this.worker?.terminate()
      const fail = () => {
        if (this.id === id) {
          this.failed = true
          this.render()
        }
      }
      try {
        this.worker = new Worker(asset('analysis.js'))
        this.worker.onmessage = ({ data }) => {
          if (data.id !== this.id) return
          if (data.error) return fail()
          this.report = data.report
          this.render()
        }
        this.worker.onerror = fail
        this.worker.postMessage({ id, model: this.model })
      } catch {
        fail()
      }
    }, 180)
  }
  close() {
    ++this.id
    clearTimeout(this.timer)
    this.worker?.terminate()
  }
  change(field, delta) {
    const [low, high, step] = fields[field]
    const before = this.edits[field] ?? (field === 'limit' ? this.base.propulsion.limitAmps || 0 : 0)
    const next = before + delta * step
    this.edits[field] = next > high ? low : next < low ? high : next
    this.refresh()
  }
  rows(apply) {
    const j = this.model,
      p = j.propulsion,
      h = p.propeller
    // Currents are those of one motor.
    const each = p.axis.y ? '2 × ' : ''
    const values = {
      span: lengthValue(j.wing.span, 2),
      cg: fmt(j.masses.cgPercent, 1) + ' %',
      ballast: '+' + (this.edits.ballast || 0) + ' g',
      diameter: fmt(h.diameter / inch) + text.inch,
      pitch: fmt(h.pitch / inch) + text.inch,
      cells: p.battery.elements + ' S',
      rated: each + p.ratedAmps + ' A',
      limit: p.limitAmps ? each + p.limitAmps + ' A' : text.unlimited,
    }
    return [
      ...Object.keys(fields).map((k) => ({
        name: text[k],
        label: '‹  ' + values[k] + '  ›',
        change: (d) => this.change(k, d),
      })),
      {
        name: text.save,
        label: '↵',
        run: () => {
          save(key(this.base), this.edits)
          apply(this.model)
        },
      },
      {
        name: text.reset,
        label: '↶',
        run: () => {
          this.edits = {}
          this.refresh()
        },
      },
      { name: text.export, label: 'JSON', run: () => this.download() },
    ]
  }
  download() {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(this.model, null, 2) + '\n'], { type: 'application/json' }),
    )
    const link = document.createElement('a')
    link.download = this.model.name + '.json'
    link.href = url
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 2000)
  }
  hint() {
    const a = this.preview.a
    if (!a.batteryLimited) return text.cancel
    return text.batteryLimit + fmt((100 * (a.xcg - a.wing.xLe)) / a.wing.mac) + ' %'
  }
  summary() {
    const a = this.preview.a,
      r = this.report
    const metric = (label, value, warn = false) =>
      '<div' + (warn ? ' class="warning"' : '') + '><small>' + label + '</small><b>' + value + '</b></div>'
    return (
      '<div class="metrics" data-ready="' +
      !!r +
      '">' +
      [
        metric(text.mass, fmt(a.mass * 1000, 0) + ' g'),
        metric(text.area, fmt(a.wing.S * 100) + ' dm²'),
        metric(text.roll, fmt(a.I.xx, 3) + ' kg·m²'),
        ...(r
          ? [
              metric(text.stall, speedValue(r.Vs)),
              metric(text.glide, fmt(r.glide)),
              metric(text.margin, fmt(r.staticMargin) + ' %', r.staticMargin < 0),
              metric(text.thrust, fmt(r.tw, 2)),
              metric(text.current, (a.props.length > 1 ? '2 × ' + fmt(r.motorAmps) : fmt(r.amps)) + ' A', r.motorAmps > a.prop.ratedAmps),
              metric(text.shift, fmt(r.batteryShift * 1000, 0) + ' mm', a.batteryLimited),
            ]
          : [metric('', this.failed ? text.failed : text.calculating)]),
      ].join('') +
      '</div>'
    )
  }
}

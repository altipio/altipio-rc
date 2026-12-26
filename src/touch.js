import { clamp } from '../physics/flight.mjs'
import { modes, neutral, shaped } from './radio.js'

// Two virtual sticks. A finger moves the stick from where it is, wherever it lands,
// so touching the screen never makes a control jump. Throttle stays where it is left.
const DEAD = 0.05
export class TouchSticks {
  on = false
  sample = neutral()
  fingers = new Map()
  mode = 2
  radius = 75
  release() {
    this.fingers.clear()
    this.settle()
  }
  reset() {
    this.release()
    this.sample.throttle = 0
  }
  // Raw stick positions, -1 to 1, right and down positive.
  position(side) {
    const [h, v] = modes[this.mode - 1].slice(2 * side, 2 * side + 2)
    return [h, v].map((k) => (k === 'throttle' ? 1 - 2 * this.sample.throttle : this.sample[k]))
  }
  down(id, side, x, y) {
    if ([...this.fingers.values()].some((f) => f.side === side)) return
    this.fingers.set(id, { side, x, y, from: this.position(side) })
  }
  move(id, x, y) {
    const f = this.fingers.get(id)
    if (!f) return
    const layout = modes[this.mode - 1].slice(2 * f.side, 2 * f.side + 2)
    const delta = [x - f.x, y - f.y]
    layout.forEach((k, i) => {
      const value = clamp(f.from[i] + delta[i] / this.radius)
      // Reversing direction at a stop responds at once.
      const over = f.from[i] + delta[i] / this.radius - value
      if (over) f[i ? 'y' : 'x'] += over * this.radius
      this.sample[k] = k === 'throttle' ? (1 - value) / 2 : value
    })
  }
  up(id) {
    this.fingers.delete(id)
    this.settle()
  }
  settle() {
    const held = new Set([...this.fingers.values()].map((f) => f.side))
    modes[this.mode - 1].forEach((k, i) => {
      if (k !== 'throttle' && !held.has(i >> 1)) this.sample[k] = 0
    })
  }
  holds(axis) {
    const side = modes[this.mode - 1].indexOf(axis) >> 1
    return [...this.fingers.values()].some((f) => f.side === side)
  }
  read(expo, soft = 0) {
    const out = neutral()
    out.throttle = this.sample.throttle
    for (const k of ['aileron', 'elevator', 'rudder']) {
      const x = this.sample[k]
      out[k] = Math.sign(x) * shaped(clamp((Math.abs(x) - DEAD) / (1 - DEAD), 0, 1), k === 'rudder' ? expo : Math.max(expo, soft))
    }
    return out
  }
}

// Taps, press-and-hold steppers and stick fingers. Mouse and keyboard events are left alone.
export function touchInput(sticks, { accepts, flying, first, tap, step, lifted }) {
  let press = null,
    repeat
  const stop = () => {
    clearTimeout(repeat)
    press = null
  }
  const target = (e, selector) => document.elementFromPoint(e.clientX, e.clientY)?.closest(selector)
  const hold = (delay) => {
    repeat = setTimeout(() => {
      if (!press) return
      press.held = true
      step(press.row, press.dir)
      hold(80)
    }, delay)
  }
  window.addEventListener('pointerdown', (e) => {
    if (!accepts(e)) return
    // The first contact enlarges the page. Remember what was under the finger before that.
    const chosen = !sticks.on && { ...target(e, '[data-code],[data-row]')?.dataset }
    if (!sticks.on) first()
    if (!chosen.code && !target(e, '[data-code]') && flying()) {
      sticks.down(e.pointerId, Number(e.clientX > innerWidth / 2), e.clientX, e.clientY)
      return
    }
    if (press) return
    press = { id: e.pointerId, x: e.clientX, y: e.clientY, chosen }
    if (chosen) return
    const arrow = target(e, '[data-dir]')
    if (arrow) {
      press.dir = Number(arrow.dataset.dir)
      press.row = Number(arrow.closest('[data-row]').dataset.row)
      hold(420)
    }
  })
  window.addEventListener('pointermove', (e) => {
    sticks.move(e.pointerId, e.clientX, e.clientY)
    if (press?.id === e.pointerId && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 14) stop()
  })
  window.addEventListener('pointerup', (e) => {
    if (!accepts(e)) return
    sticks.up(e.pointerId)
    if (press?.id === e.pointerId) {
      const { held, row, dir, chosen } = press
      stop()
      if (dir && !held) step(row, dir)
      // Look up the element again, the page may have been redrawn under the finger.
      else if (chosen) tap(chosen)
      else if (!dir) tap(target(e, '[data-code],[data-row]')?.dataset)
    }
    lifted()
  })
  window.addEventListener('pointercancel', (e) => {
    sticks.up(e.pointerId)
    if (press?.id === e.pointerId) stop()
  })
  window.addEventListener('contextmenu', (e) => sticks.on && e.preventDefault())
}

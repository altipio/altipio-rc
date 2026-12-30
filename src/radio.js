import { ui } from './i18n/index.js'
import { clamp } from '../physics/flight.mjs'
export const neutral = () => ({ throttle: 0, aileron: 0, elevator: 0, rudder: 0 })
export const modes = [
  ['rudder', 'elevator', 'aileron', 'throttle'],
  ['rudder', 'throttle', 'aileron', 'elevator'],
  ['aileron', 'throttle', 'rudder', 'elevator'],
  ['aileron', 'elevator', 'rudder', 'throttle'],
]
export const names = {
  throttle: ui.throttleName,
  aileron: ui.rollName,
  elevator: ui.pitchName,
  rudder: ui.rudderName,
}
const instructions = {
  throttle: [ui.fullPower, ui.cutPower],
  aileron: [ui.rightStick, ui.leftStick],
  elevator: [ui.pullStick, ui.pushStick],
  rudder: [ui.rightStick, ui.leftStick],
}
export function load(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem('volrc.' + key)) ?? fallback
  } catch {
    return fallback
  }
}
export function save(key, value) {
  try {
    localStorage.setItem('volrc.' + key, JSON.stringify(value))
  } catch {}
}
export const shaped = (x, expo) => x * (1 - expo + expo * x * x)
const scale = (x, center, end) => clamp((x - center) / (end - center), 0, 1)

export const functions = {
  Enter: ui.enterAction,
  Escape: ui.backAction,
  Menu: ui.menuAction,
  KeyR: ui.resetAction,
  KeyC: ui.viewAction,
  KeyV: ui.flapAction,
  KeyB: ui.ratesAction,
  KeyL: ui.loupeAction,
  KeyP: ui.pauseAction,
  KeyG: ui.finalAction,
  KeyX: ui.trimAction,
}
const defaults = () => ({
  guided: true,
  expo: 0,
  centerDead: 0,
  type: 'rc',
  dead: 0.08,
  speed: 0.56,
  bindings: {
    Enter: { button: 0 },
    Escape: { button: 1 },
    KeyC: { button: 2 },
    KeyR: { button: 3 },
    Menu: { button: 9 },
  },
})
// Menu gesture, chosen because no ordinary manoeuvre holds it: throttle closed, elevator
// pushed, rudder left and ailerons right. The flight waits as soon as it is recognised.
export const GESTURE = { still: 0.3, full: 2 }
// Time a stick is held to answer on the pages where sticks move something else.
export const HOLD = { answer: 2, move: 1.2 }
const crosses = (value, bind) => (value - bind.mid) * bind.sign > 0.08
// `soft` is the expo of the aircraft on roll and pitch. The larger of the two counts, never both.
function read(raw, map, expo, dead = 0, soft = 0) {
  const input = neutral()
  for (const [axis, { index, low, high, center }] of Object.entries(map)) {
    const v = raw[index] ?? center
    if (axis === 'throttle') input.throttle = scale(v, low, high)
    else {
      const x = scale(v, center, high) - scale(v, center, low)
      input[axis] = Math.sign(x) * shaped(clamp((Math.abs(x) - dead) / (1 - dead), 0, 1), axis === 'rudder' ? expo : Math.max(expo, soft))
    }
  }
  return input
}
export function throttleStep(value, stick, speed, dead, dt) {
  return clamp(
    value + Math.sign(stick) * clamp((Math.abs(stick) - dead) / (1 - dead), 0, 1) * speed * dt,
    0,
    1,
  )
}
const remoteButtons = { 0: 'Enter', 1: 'Escape', 12: 'ArrowUp', 13: 'ArrowDown', 14: 'ArrowLeft', 15: 'ArrowRight' }
export class Radio {
  id = ''
  buttons = []
  axes = []
  config = defaults()
  profile = 1
  sample = neutral()
  soft = 0
  // Mode of the only stick setting, used until this device has its own channels.
  preferred = 1
  still = 0
  motion = { count: 0, still: 0, flicks: [] }
  disarm() {
    this.lowTime = 0
    this.waiting = 0
    this.ready = false
    this.held = 0
    this.stick = 0
  }
  select(profile) {
    this.profile = profile
    this.config = { ...defaults(), mode: this.preferred, ...load(this.key(), {}) }
    // Preserve profiles already calibrated in the early preview.
    const map = this.config.map
    if (map?.gaz)
      this.config.map = {
        throttle: map.gaz,
        elevator: map.profondeur,
        rudder: map.derive,
        aileron: map.aileron,
      }
    if (
      this.config.map &&
      Object.values(this.config.map).some((channel) => channel.index >= this.axes.length)
    )
      delete this.config.map
    this.sample = neutral()
    this.disarm()
    this.nav = 'blocked'
    this.switches = {}
    if (this.id) save('selected.' + this.id, profile)
  }
  key() {
    return 'radio.' + this.id + (this.profile === 1 ? '' : '#' + this.profile)
  }
  store() {
    if (this.id) save(this.key(), this.config)
  }
  bind(code, ignoreAxis) {
    this.learning = { code, base: [...this.axes], ignoreAxis }
  }
  assign(code, bind) {
    const map = this.config.bindings
    if (bind) {
      for (const [key, old] of Object.entries(map)) {
        if (bind.button !== undefined ? old.button === bind.button : old.axis === bind.axis) delete map[key]
      }
      map[code] = bind
    } else delete map[code]
    this.switches = {}
    this.learning = null
    this.nav = 'blocked'
    this.store()
  }
  shortcuts(axes, buttons) {
    const pressed = buttons.findIndex((v, i) => v && !this.buttons[i])
    this.buttons = buttons
    const l = this.learning
    if (l) {
      if (pressed >= 0) this.assign(l.code, { button: pressed })
      else {
        const axis = axes.findIndex(
          (v, i) =>
            i !== l.ignoreAxis &&
            Math.abs(v - l.base[i]) > 0.72 &&
            !Object.values(this.config.map).some((c) => c.index === i),
        )
        if (axis >= 0)
          this.assign(l.code, {
            axis,
            mid: (axes[axis] + l.base[axis]) / 2,
            sign: Math.sign(axes[axis] - l.base[axis]),
          })
      }
      return
    }
    for (const [code, b] of Object.entries(this.config.bindings)) {
      if (b.button !== undefined) {
        if (b.button === pressed) return code
      } else if (Number.isFinite(axes[b.axis])) {
        const prev = this.switches[code]
        if (Math.abs(axes[b.axis] - b.mid) < 0.09) continue
        const current = crosses(axes[b.axis], b)
        this.switches[code] = current
        if (prev !== undefined && current !== prev && (current || b.both)) return code
      }
    }
    return ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'][pressed - 12]
  }
  // Movement of sticks whose channels are not known. A flick is a wide movement away from
  // the resting place. The way back does not count, whether a spring or a hand does it.
  watch(dt) {
    const { axes } = this
    let m = this.motion
    if (m.home?.length !== axes.length)
      m = this.motion = { home: [...axes], last: [...axes], still: 0, count: 0, time: 0, flicks: [], out: false }
    m.time += dt
    m.flick = false
    if (axes.some((v, i) => Math.abs(v - m.last[i]) > 0.05)) {
      m.last = [...axes]
      m.still = 0
    } else m.still += dt
    const away = (limit) => axes.some((v, i) => Math.abs(v - m.home[i]) > limit)
    if (!m.out && away(0.6)) {
      m.out = m.flick = true
      m.count++
      m.flicks = [...m.flicks, m.time].filter((t) => m.time - t < 6)
    } else if (m.out && !away(0.3)) m.out = false
    // A throttle left open, or a sleeping channel that has just woken up.
    else if (m.out && m.still > 1.5) {
      m.home = [...axes]
      m.out = false
    }
  }
  // Three wide movements restart the setup when nothing else can.
  rescued() {
    if (this.motion.flicks.length < 3) return false
    this.motion.flicks = []
    return true
  }
  // A trim lives on the transmitter: the game only sees a stick that rests beside its centre.
  // One set for an aircraft before its settings changed is taken once as the new centre, for this
  // aircraft and this transmitter. `craft` is that aircraft in flight, `parked` before take-off.
  // Channels measured by version 0.6.1 or later carry `trims`, so nothing is due for them.
  // Earlier versions ignore this entry and fly with the trim as before.
  centred(map, dt) {
    const { craft, config } = this,
      c = map.elevator
    if (!craft || config.type === 'game') return map
    const raw = this.axes[c.index],
      off = scale(raw, c.center, c.high) - scale(raw, c.center, c.low)
    this.still = Math.abs(raw - this.resting) < 0.004 ? this.still + dt : 0
    if (!this.still) this.resting = raw
    let own = config.trims?.[craft]
    // Measured again since, by an earlier version too: the new centre already holds the trim.
    if (own && (own.index !== c.index || own.center !== c.center)) own = undefined
    const idle = ({ index, center }) => Math.abs(this.axes[index] - center) < 0.1
    if (this.parked && this.still >= 0.5 && this.lowTime > 0 && idle(map.aileron) && idle(map.rudder)) {
      const middle = Math.abs(off) < 0.01
      if (!config.trims) {
        // Further away, a hand holds the stick.
        if (middle) config.trims = {}
        else if (Math.abs(off) < 0.15) {
          own = { index: c.index, center: c.center, rest: raw, old: +off.toFixed(3) }
          config.trims = { [craft]: own }
          this.recentred = true
        }
        if (config.trims) this.store()
      } else if (own && !own.over && middle) {
        // The trim itself is back in the middle.
        own.over = true
        this.store()
      }
    }
    return own && !own.over ? { ...map, elevator: { ...c, center: own.rest } } : map
  }
  // Why a device that is present does not control anything, or null.
  trouble(menu) {
    const { map, type } = this.config
    if (!this.id || this.wizard) return null
    if (!map) return this.motion.count ? { kind: 'unset' } : null
    // Holding a stick to repeat an arrow is normal.
    if (menu ? !this.nav || this.nav.startsWith('Arrow') : this.ready) return null
    if (!menu && this.dormant) return { kind: 'asleep' }
    const limit = menu ? 0.32 : 0.35
    for (const axis of ['elevator', 'aileron', 'rudder']) {
      const { index, low, high, center } = map[axis]
      const raw = this.axes[index]
      if (!Number.isFinite(raw)) return { kind: 'lost', axis, index }
      const value = scale(raw, center, high) - scale(raw, center, low)
      if (Math.abs(menu ? value : raw - center) >= limit) return { kind: 'center', axis, index, value }
    }
    if (menu) return null
    const { index } = map.throttle
    return Number.isFinite(this.axes[index])
      ? { kind: type === 'game' ? 'spring' : 'throttle', axis: 'throttle', index, value: this.sample.throttle }
      : { kind: 'lost', axis: 'throttle', index }
  }
  // Give every stick direction the function it has in another mode, without measuring again.
  remap(mode, map = this.wizard?.map || this.config.map) {
    const from = modes[(this.wizard?.mode ?? this.config.mode) - 1]
    const old = { ...map }
    modes[mode - 1].forEach((axis, i) => {
      const c = old[from[i]]
      // Pulling is a high elevator value, but the same movement closes the throttle.
      const turned = (axis === 'throttle') !== (from[i] === 'throttle')
      map[axis] = turned ? { ...c, high: c.low, low: c.high } : c
    })
    if (this.wizard) this.wizard.mode = mode
    else this.config.mode = mode
  }
  // Phones may list built-in sensors as controllers. Prefer a configured device,
  // then the first one, until another one without a rival clearly moves.
  choose() {
    const pads = Array.from(navigator.getGamepads?.() || []).filter((p) => p?.connected && p.axes.length >= 4)
    this.few = pads.length
      ? 0
      : Math.max(0, ...Array.from(navigator.getGamepads?.() || [], (p) => (p?.connected ? p.axes.length : 0)))
    this.pads = pads
    const list = pads.map((p) => p.index + ' ' + p.id).join('\n')
    if (list !== this.list) {
      this.list = list
      this.travel = new Map(pads.map((p) => [p.index, { rest: [...p.axes], axes: new Set() }]))
      if (!pads.some((p) => p.index === this.chosen && p.id === this.id)) {
        // The receiver of a remote control or a keyboard can look like a transmitter. While
        // the known one is away, it waits for a movement no remote control can make.
        this.known = Object.keys(globalThis.localStorage || {}).some(
          (k) => k.startsWith('volrc.radio.') && load(k.slice(6), {})?.map,
        )
        const ready = pads.find((p) => load('radio.' + p.id, {})?.map)
        const most = pads.reduce((a, p) => (a && a.axes.length >= p.axes.length ? a : p), undefined)
        this.chosen = (ready || (this.known ? undefined : most))?.index
      }
    }
    for (const p of pads) {
      const { rest, axes } = this.travel.get(p.index)
      p.axes.forEach((v, i) => Math.abs(v - rest[i]) > 0.4 && axes.add(i))
    }
    const w = this.wizard
    const now = pads.find((p) => p.index === this.chosen)
    if ((!now || !this.config.map) && (!w || (w.index === 0 && w.channel === undefined)))
      for (const p of pads) {
        if (p === now) continue
        const moved = this.travel.get(p.index).axes.size
        // A device already in use only gives way to one with more channels.
        const rival = now && this.travel.get(now.index).axes.size && p.axes.length <= now.axes.length
        if (!rival && moved >= (now || !this.known ? 1 : 3)) {
          this.chosen = p.index
          break
        }
      }
    return pads.find((p) => p.index === this.chosen)
  }
  // Android lists some remote controls as gamepads. Chromium then keeps their arrows for
  // itself and shows them as the four buttons of a directional pad, without any key event.
  // Read them on every device that does not fly the aircraft.
  arrows(pads, dt) {
    this.remote = null
    const down = pads
      .filter((p) => p.index !== this.chosen)
      .flatMap((p) => p.buttons.flatMap((b, i) => (b.pressed && remoteButtons[i] ? [remoteButtons[i]] : [])))[0]
    this.holding = down && down === this.pressing ? this.holding + dt : 0
    if (down && (down !== this.pressing || (down.startsWith('Arrow') && this.holding > 0.5))) {
      this.remote = down
      if (this.holding) this.holding -= 0.12
    }
    this.pressing = down
  }
  // `trial` is a page where the sticks move the aircraft. Answers must be held there.
  poll(dt, menu, trial = false) {
    const pad = this.choose()
    this.arrows(this.pads, dt)
    if ((pad?.id || '') !== this.id || pad?.index !== this.deviceIndex) {
      this.id = pad?.id || ''
      this.deviceIndex = pad?.index
      this.axes = pad ? [...pad.axes] : []
      this.buttons = pad ? pad.buttons.map((b) => b.pressed) : []
      this.wizard = this.learning = this.prev = null
      this.dismissed = false
      this.motion = { count: 0, still: 0, flicks: [] }
      this.select(load('selected.' + this.id, 1))
      // If the whole adapter is asleep, a synthetic -1 is not proof of low throttle.
      this.dormant = !!this.config.map && this.axes.every((v) => v < -0.99)
    }
    if (!pad) return
    this.axes = [...pad.axes]
    this.watch(dt)
    const learning = this.learning
    let key = this.shortcuts(
      this.axes,
      pad.buttons.map((b) => b.pressed),
    )
    if (learning) {
      if (this.learning) {
        const rudder = read(this.axes, this.config.map, 0).rudder
        if (Math.abs(rudder) < 0.3) this.nav = null
        if (rudder < -0.7) return 'Escape'
        if (!this.nav && rudder > 0.7) {
          this.nav = 'blocked'
          return 'Enter'
        }
      }
      return
    }
    const w = this.wizard
    if (w && !w.done) {
      if (key === 'Escape' && w.index > 0) return 'Backspace'
      this.calibrate(dt)
      if (!w.done) return key === 'Escape' ? key : null
      key = null
    }
    const map = w?.map || this.config.map
    if (!map) {
      this.prev ??= this.axes
      if (this.dismissed ? this.rescued() : this.axes.some((v, i) => Math.abs(v - this.prev[i]) > 0.4))
        key = 'Calibrate'
      return key
    }
    const input = read(this.axes, w || menu || trial ? map : this.centred(map, dt), this.config.expo, this.config.centerDead, this.soft)
    this.sample = input
    const game = (w?.type || this.config.type) === 'game'
    const { index, high, low, center } = map.throttle
    const raw = this.axes[index]
    this.stick =
      game && (center - low) * (center - high) < 0
        ? scale(raw, center, high) - scale(raw, center, low)
        : input.throttle * 2 - 1
    if (this.dormant && Math.abs(raw + 1) > 0.09) this.dormant = false
    if (!w && !menu) {
      const valid =
        !this.dormant &&
        Number.isFinite(raw) &&
        Object.entries(map).every(
          ([k, c]) => k === 'throttle' || Math.abs(this.axes[c.index] - c.center) < 0.35,
        )
      const safe = game ? Math.abs(this.stick) <= this.config.dead : input.throttle <= 0.045
      this.lowTime = safe && valid ? this.lowTime + dt : 0
      if (this.lowTime >= 0.075) this.ready = true
    }
    this.waiting = !w && this.trouble(menu) ? this.waiting + dt : 0
    // Movements made before the trouble was shown do not count.
    if (this.waiting < 2) this.motion.flicks = []
    else if (!trial && this.rescued()) return 'Calibrate'
    // Gesture thresholds refer to physical stick throw, independent of flight expo.
    const { aileron: a, rudder: r, elevator: e, throttle: t } = read(this.axes, map, 0)
    if (!menu) {
      this.nav = null
      this.held =
        (game ? this.stick < -0.56 : t < 0.05) && e < -0.7 && a > 0.7 && r < -0.7 ? this.held + dt : 0
      if (this.held > GESTURE.full) {
        this.held = 0
        this.nav = 'blocked'
        return 'Escape'
      }
    } else if (trial) {
      this.held = 0
      if (Math.abs(r) < 0.32) this.nav = null
      // A throttle taken for an elevator never comes back to the middle.
      if (Math.abs(e) < 0.32) this.level = true
      const k =
        !this.nav && Math.abs(r) > 0.7
          ? r > 0
            ? 'Enter'
            : 'Again'
          : this.level && Math.abs(r) < 0.32 && Math.abs(e) > 0.7
            ? e > 0
              ? 'ArrowDown'
              : 'ArrowUp'
            : null
      this.answer = k ? { key: k, time: this.answer?.key === k ? this.answer.time + dt : 0 } : null
      if (k && this.answer.time > (k.startsWith('Arrow') ? HOLD.move : HOLD.answer)) {
        this.answer = null
        this.nav = 'blocked'
        this.level = false
        return k
      }
    } else {
      this.held = 0
      const k =
        e > 0.54
          ? 'ArrowDown'
          : e < -0.54
            ? 'ArrowUp'
            : a > 0.54
              ? 'ArrowRight'
              : a < -0.54
                ? 'ArrowLeft'
                : r > 0.54
                  ? 'Enter'
                  : r < -0.54
                    ? 'Escape'
                    : null
      if (Math.max(Math.abs(e), Math.abs(a), Math.abs(r)) < 0.32) this.nav = null
      if (!this.nav && k) {
        this.nav = k
        this.repeat = 0
        key = k
      } else if (this.nav === k && k?.startsWith('Arrow')) {
        this.repeat += dt
        if (this.repeat > 0.51) {
          this.repeat = 0.36
          key = k
        }
      }
    }
    return key
  }
  begin(single, mode = this.config.mode) {
    const map = single ? { ...this.config.map } : {}
    if (single) delete map[single]
    this.disarm()
    this.wizard = {
      stage: 0,
      index: 0,
      delay: 1.75,
      centered: [],
      spans: new Set(),
      shortTravel: 0,
      waited: 0,
      mode,
      map,
      order: single ? [single] : ['aileron', 'elevator', 'rudder', 'throttle'],
    }
  }
  previous() {
    const w = this.wizard
    if (!w) return
    if (w.index > 0) w.index--
    delete w.map[w.order[w.index]]
    Object.assign(w, { stage: 0, waited: 0, sticky: false, delay: 1.5, centered: [], channel: undefined, type: undefined, done: false })
    w.shortTravel = 0
    w.spans.clear()
    this.disarm()
  }
  describe() {
    const w = this.wizard,
      axis = w.order[w.index]
    const pos = modes[w.mode - 1].indexOf(axis)
    const side = pos < 2 ? ui.left : ui.right
    const direction = pos % 2 ? ui.vertical : ui.horizontal
    const action =
      w.stage === 0
        ? w.delay > 0 || this.motion.still > 0.3
          ? ui.centerSticks
          : ui.keepStill + this.unsteady().join(', ')
        : w.stage === 3
          ? axis === 'throttle'
            ? ui.throttleDown
            : ui.releaseCenter
          : w.stage === 4
            ? ui.releaseStick
            : axis === 'throttle' && w.stage === 2
              ? ui.letGo
              : instructions[axis][w.stage - 1]
    // Keep asking for the same endpoint while it is still being measured.
    const holding =
      (w.stage === 2 && w.delay > (axis === 'throttle' ? 1.06 : 0)) ||
      (w.stage === 3 && w.delay > 0) ||
      (w.stage === 4 && w.delay > 0.94)
    const prompt = holding ? instructions[axis][w.stage === 2 ? 0 : 1] : action
    return {
      action: axis === 'throttle' && w.stage === 1 && w.shortTravel >= 3 ? ui.shortTravel : prompt,
      title: w.stage === 0 ? ui.prepare : names[axis] + ui.stickName + side + ' ' + direction,
      step: w.index + 1,
      axis,
      pos,
    }
  }
  // Channels that keep moving, numbered from one.
  unsteady() {
    return this.axes.flatMap((v, i) => (Math.abs(v - (this.wizard.seen?.[i] ?? v)) > 0.05 ? ['A' + (i + 1)] : []))
  }
  calibrate(dt) {
    const w = this.wizard,
      axis = w.order[w.index],
      throttle = axis === 'throttle'
    const raw = this.axes[w.channel],
      center = w.base?.[w.channel]
    const sign = Math.sign(w.high - center)
    if (w.stage >= 2) {
      if (sign * (raw - w.high) > 0) w.high = raw
      if (w.stage >= 3 && sign * (raw - w.low) < 0) w.low = raw
    }
    w.delay -= dt
    if (w.delay > 0) return
    if (w.stage === 0) {
      // A center read during a movement would be wrong. A channel that never rests
      // must not hold the setup forever.
      w.waited += dt
      const { still } = this.motion
      if (still > 0.3) w.seen = [...this.axes]
      if (still < 0.6 && w.waited < 10) return
      w.base = [...this.axes]
      w.stage = 1
      return
    }
    if (w.stage === 1) {
      let delta = throttle ? 0.63 : 0.4
      for (const [index, value] of this.axes.entries()) {
        if (Object.values(w.map).some((m) => m.index === index)) continue
        const span = Math.abs(value - w.base[index])
        // Dormant centering axes wake at -1 on some USB receivers.
        if (!throttle && Math.abs(w.base[index]) > 0.7) {
          w.centered[index] = Math.abs(value) < 0.26 ? (w.centered[index] || 0) + dt : 0
          if (w.centered[index] > 0.12) w.base[index] = value
          // A throttle taken for the elevator starts at the bottom. After a full sweep,
          // back at the bottom, count it as pulled.
          if (span > 1.4) w.swept = index
          if (axis === 'elevator' && w.swept === index && span < 0.3 && this.motion.still > 0.6) w.base[index] = 0
          continue
        }
        if (throttle) {
          if (span > 0.14 && span < 1.6) w.spans.add(index)
          if (!w.spans.has(index)) continue
        }
        if (span > delta) {
          delta = span
          w.channel = index
          w.high = value
          w.delay = throttle ? 1.65 : 0.43
        }
      }
      if (w.channel !== undefined) w.stage = 2
      else if (throttle && [...w.spans].some((i) => Math.abs(w.base[i]) < 0.35)) w.shortTravel += dt
      return
    }
    if (throttle) {
      if (w.stage === 2) {
        w.released = raw
        w.low = raw
        w.stage = 3
        return
      }
      if (w.stage === 3) {
        if (
          sign * (w.high - raw) <
          Math.max(1.1, (Math.abs(center) < 0.35 ? 1.55 : 0.93) * Math.abs(w.high - center))
        )
          return
        w.stage = 4
        w.delay = 1.35
        return
      }
      const middle = (v) => Math.abs(scale(v, w.low, w.high) - 0.5) < 0.17
      // Only a spring brings the released stick back to the middle. A stick without one may
      // have been in the middle earlier by chance, but it stays down now.
      if (middle(w.released) && !middle(raw) && this.motion.still < 4) return
      const spring = middle(raw)
      w.type = spring ? 'game' : 'rc'
      w.map.throttle = {
        index: w.channel,
        high: w.high,
        low: w.low,
        center: spring ? raw : (w.low + w.high) / 2,
      }
    } else {
      if (w.stage === 2) {
        if (sign * (raw - center) < -0.39) {
          w.low = raw
          w.stage = 3
          w.delay = 0.36
        }
        return
      }
      const middle = (w.high + w.low) / 2
      let rest = center
      if (Math.abs(raw - center) > 0.16) {
        const { still } = this.motion
        // The first reading was taken away from the middle, the spring is right.
        if (still > 0.5 && Math.abs(scale(raw, w.low, w.high) - 0.5) < 0.17) rest = raw
        // This stick has no spring. Go on, the last page explains.
        else if (still > 3) {
          rest = Math.abs(center - middle) < 0.35 ? center : middle
          if (axis === 'elevator') w.sticky = true
        } else return
      }
      w.map[axis] = { index: w.channel, high: w.high, low: w.low, center: rest }
    }
    w.shortTravel = 0
    w.spans.clear()
    w.index++
    w.stage = 1
    w.channel = undefined
    w.delay = 0.28
    if (w.index === w.order.length) {
      // The throttle springs back and the elevator does not: the sticks of the other mode.
      w.other = w.order.length === 4 && w.type === 'game' && w.sticky ? [2, 1, 4, 3][w.mode - 1] : 0
      w.done = true
      this.level = false
      this.nav = 'blocked'
    }
  }
  // Use the measured channels with the sticks of the other mode.
  exchange() {
    const w = this.wizard
    this.remap(w.other)
    w.type = 'rc'
    w.other = 0
    this.nav = 'blocked'
  }
  confirm() {
    const w = this.wizard
    if (!w?.done) return
    this.dormant = false
    this.config.map = w.map
    this.config.trims = {}
    if (w.mode) this.config.mode = w.mode
    if (w.type) this.config.type = w.type
    for (const [key, b] of Object.entries(this.config.bindings))
      if (Object.values(w.map).some((c) => c.index === b.axis)) delete this.config.bindings[key]
    this.wizard = null
    this.disarm()
    this.store()
  }
  cancel() {
    this.wizard = this.learning = null
    this.dismissed = true
  }
}

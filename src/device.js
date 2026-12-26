import { ready, step, dt } from '../physics/flight.mjs'
import { update, watchUpdate } from './news.js'
// Browser services for phones and televisions. Every feature is optional.
export const version = globalThis.document?.querySelector('meta[name=version]')?.content || ''
export const asset = (file) => './' + file + (version ? '?v=' + version : '')

// Remote controls often omit `code`. Return a keyboard code and whether a remote sent it.
const remoteCodes = {
  Select: 'Enter',
  Accept: 'Enter',
  Enter: 'Enter',
  GoBack: 'Escape',
  BrowserBack: 'Escape',
  Escape: 'Escape',
  ContextMenu: 'Menu',
  MediaPlayPause: 'KeyP',
  ChannelUp: 'PageUp',
  ChannelDown: 'PageDown',
  ' ': 'Space',
}
const legacy = {
  13: 'Enter',
  27: 'Escape',
  37: 'ArrowLeft',
  38: 'ArrowUp',
  39: 'ArrowRight',
  40: 'ArrowDown',
  461: 'Escape',
  10009: 'Escape',
}
export function keyCode(e) {
  if (e.code && e.code !== 'Unidentified') {
    const mapped = ['Select', 'BrowserBack', 'MediaPlayPause', 'ChannelUp', 'ChannelDown'].includes(e.code)
    return mapped ? { code: remoteCodes[e.code], remote: true } : { code: e.code, remote: false }
  }
  const code =
    remoteCodes[e.key] ||
    legacy[e.keyCode] ||
    (/^[a-z]$/i.test(e.key || '') ? 'Key' + e.key.toUpperCase() : e.key || '')
  return { code, remote: true }
}

export const installed = () =>
  navigator.standalone === true || matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches
export const handheld = () => matchMedia('(pointer: coarse)').matches || /Android|TV/i.test(navigator.userAgent)

// Time a short run of the flight model, in milliseconds per simulated second.
export function physicsCost(model) {
  const s = ready(model, {}, true)
  const command = { throttle: 0.6, aileron: 0, elevator: 0, rudder: 0, flaps: 0 }
  let best = Infinity
  for (let k = 0; k < 8; k++) {
    const start = performance.now()
    for (let i = 0; i < 50; i++) step(s, command)
    best = Math.min(best, (performance.now() - start) / (50 * dt))
  }
  return best
}
// Above this share of real time, save on the picture from the start.
export const SLOW = 400
// Above this one, a second core shortens the delay of the sticks (tests/latency.mjs).
// Below, the messages cost more than they save.
export const HEAVY = 500

let mine = false,
  asked = -Infinity
// Some systems take the focus away for a moment while the display changes.
export const settling = () => performance.now() - asked < 1000
export const leaveFullscreen = () => {
  mine = false
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
}
export async function enterFullscreen() {
  if (document.fullscreenElement || installed() || !document.documentElement.requestFullscreen) return
  asked = performance.now()
  try {
    await document.documentElement.requestFullscreen({ navigationUI: 'hide' })
    mine = true
    await screen.orientation?.lock?.('landscape')
  } catch {
    // Unsupported, refused, or not started by a gesture.
  }
}
export function onLeaveFullscreen(action) {
  document.addEventListener('fullscreenchange', () => {
    if (document.fullscreenElement || !mine) return
    mine = false
    action()
  })
}

let lock,
  wanted = false,
  pending = false
export async function keepAwake(value) {
  wanted = value
  if (pending || !navigator.wakeLock || document.visibilityState !== 'visible') return
  if (!value) {
    const old = lock
    lock = null
    old?.release().catch(() => {})
    return
  }
  if (lock && !lock.released) return
  pending = true
  try {
    lock = await navigator.wakeLock.request('screen')
    if (!wanted) keepAwake(false)
  } catch {
    // Low battery or unsupported. Try again on the next change.
    lock = null
  } finally {
    pending = false
  }
}
export const awake = () => !!lock && !lock.released

// The system Back key returns one step at a time, then leaves from the main menu.
// Back stays in the game. `leaves` is true for a moment after Back has closed the menu.
export function backGuard(leaves, back) {
  let armed = false,
    active = false
  const sync = () => {
    if (!active || armed) return
    armed = true
    history.pushState({ volrc: true }, '')
  }
  window.addEventListener('popstate', () => {
    if (!active) return
    armed = false
    // Our own entry is gone already: one step more leaves the site.
    if (leaves()) {
      history.back()
      return
    }
    back()
    sync()
  })
  return {
    sync,
    enable() {
      active = true
    },
    // The page is about to start again, with its own history.
    disable() {
      active = false
    },
  }
}

export let offline = false
export let newer = false
let worker,
  looked = 0
export const reloadNewer = () => update(worker)
// A television stays open for days. Look again when the menu opens, now and then.
export function lookForUpdate() {
  if (!worker || performance.now() - looked < 6e5) return
  looked = performance.now()
  worker.update().catch(() => {})
}
export function registerOffline(ready = () => {}) {
  if (!version || !window.isSecureContext || !navigator.serviceWorker) return
  const { serviceWorker } = navigator
  window.flightRegistration
    ?.then(async (registration) => {
      if (!registration) return
      worker = registration
      watchUpdate(registration, version, () => {
        newer = true
        ready()
      })
      // An installed application can stay open for days.
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') registration.update().catch(() => {})
      })
      await serviceWorker.ready
      // A language change may install behind the worker that still controls this tab.
      // The manifest is committed only after every required asset passed verification.
      const check = async () => {
        if (offline) return
        const url = asset(document.documentElement.lang + '.webmanifest')
        if (await caches.match(url)) {
          offline = true
          ready()
        }
      }
      const watch = () => registration.installing?.addEventListener('statechange', () => check().catch(() => {}))
      registration.addEventListener('updatefound', watch)
      watch()
      await check()
    })
    .catch(() => {})
  if (installed()) navigator.storage?.persist?.().catch(() => {})
}

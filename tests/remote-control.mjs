// A transmitter with eight channels and a remote control that Android lists as a gamepad, both
// from a real television: either one first, then without one or the other. The loop is stepped.
import { chromium } from 'playwright-core'
import { once } from 'node:events'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { serve } from '../server.mjs'
import { picture, stepped, undrawn } from './stepped.mjs'
const { radio, receiver } = JSON.parse(readFileSync(new URL('data/television-tx12.json', import.meta.url)))
const server = serve(0)
await once(server, 'listening')
const url = 'http://localhost:' + server.address().port + '/'
const browser = await chromium.launch({
  ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' }),
  args: ['--enable-unsafe-swiftshader', '--disable-background-networking'],
})
async function trial(order, known) {
  const context = await browser.newContext({ locale: 'fr-FR',
    viewport: { width: 960, height: 540 },
    serviceWorkers: 'block',
    userAgent:
      'Mozilla/5.0 (Linux; Android 11; TV; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/159 Safari/537.36',
  })
  const page = await context.newPage()
  page.setDefaultTimeout(60000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(undrawn)
  await page.addInitScript(stepped)
  await page.addInitScript(
    ({ radio, receiver, known }) => {
      const pad = (d, buttons) => ({ id: d.id, connected: true, axes: [...d.axes], buttons: Array.from({ length: buttons }, () => ({ pressed: false })), mapping: '' })
      window.devices = { tx: pad(radio, radio.buttons), remote: pad(receiver, 17) }
      // Same slots as the browser: the first free index.
      window.plug = (name) => {
        const i = window.pads.findIndex((p) => !p)
        const index = i < 0 ? window.pads.length : i
        window.pads[index] = Object.assign(window.devices[name], { index })
      }
      window.unplug = (name) => (window.pads[window.devices[name].index] = null)
      // Arrows never reach the page as keys, OK and Back do.
      window.press = (key) => {
        const button = { ArrowUp: 12, ArrowDown: 13, ArrowLeft: 14, ArrowRight: 15 }[key]
        if (button) {
          window.devices.remote.buttons[button].pressed = true
          window.advance(2, 50)
          window.devices.remote.buttons[button].pressed = false
        } else document.body.dispatchEvent(new KeyboardEvent('keydown', { key, code: '', bubbles: true, cancelable: true }))
        window.advance(2, 50)
      }
      if (localStorage.length) return
      const map = Object.fromEntries(Object.entries(radio.channels).map(([k, index]) => [k, { index, low: -1, center: 0, high: 1 }]))
      if (known) localStorage.setItem('volrc.radio.' + radio.id, JSON.stringify({ mode: radio.mode, type: 'rc', map }))
      localStorage.setItem('volrc.settings', JSON.stringify({ detail: 0, engine: 1, modeAsked: 1, windRatio: true, wind: 0, gust: 0 }))
    },
    { radio, receiver, known },
  )
  await page.goto(url)
  const run = (f, x) => page.evaluate(f, x)
  const text = (id) => page.textContent('#' + id)
  const advance = (n) => run((n) => window.advance(n, 50), n)
  const press = async (...keys) => { for (const k of keys) await run((k) => window.press(k), k) }
  const plug = (name) => run((n) => { window.plug(n); window.advance(3, 50) }, name)
  const unplug = (name) => run((n) => { window.unplug(n); window.advance(3, 50) }, name)
  const closed = () => run(() => document.getElementById('overlay').hidden)
  const sticks = () => run(() => ['left', 'right'].map((id) => document.getElementById(id).style.transform.replace(/-?0px/g, '0')).join())
  await advance(2)
  for (const name of order) await plug(name)
  if (!known) {
    // First use. The remote control walks through the menus, whichever comes first, and no
    // setup starts until a stick moves.
    await press('ArrowDown', 'ArrowRight', 'ArrowUp')
    assert(await closed())
    await press('Enter')
    assert.equal(await text('title'), 'Vol libre')
    const first = await page.textContent('.row.active')
    await press('ArrowDown')
    assert.notEqual(await page.textContent('.row.active'), first)
    await press('ArrowUp', 'Enter')
    assert(await closed())
    await run(() => { window.devices.tx.axes[0] = 0.9; window.advance(2, 50); window.devices.tx.axes[0] = 0; window.advance(2, 50) })
    assert.equal(await text('title'), 'Où sont les gaz ?')
    await context.close()
    assert.deepEqual(errors, [])
    return
  }
  // The transmitter flies. No arrow reaches the controls, neither as a button nor as a key.
  assert((await text('input')).includes('M1'), await text('input'))
  await run(() => { window.devices.tx.axes[0] = 0.5; window.advance(3, 50) })
  const held = await sticks()
  await run(() => {
    window.devices.remote.buttons[12].pressed = true
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', code: 'ArrowLeft', bubbles: true, cancelable: true }))
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'PageUp', code: 'PageUp', bubbles: true, cancelable: true }))
    window.advance(10, 50)
    window.devices.remote.buttons[12].pressed = false
  })
  assert.equal(await sticks(), held)
  assert.equal(await text('throttle'), '0 %')
  await run(() => { window.devices.tx.axes[0] = 0; window.advance(3, 50) })
  // Back opens the menu, arrows walk, OK resumes. Its keys now come first in the texts.
  assert(await closed())
  await press('GoBack')
  assert.equal(await text('title'), 'Vol libre')
  const foot = await text('footer')
  assert(foot.indexOf('OK') >= 0 && foot.indexOf('OK') < foot.indexOf('Manche'), foot)
  await press('ArrowDown')
  assert((await page.textContent('.row.active')).startsWith('Hangar'))
  await press('ArrowUp', 'Enter')
  assert(await closed())
  await press('MediaPlayPause')
  assert(/OK ou dérive à droite pour reprendre/.test(await text('status')), await text('status'))
  if (order[0] === 'tx') await picture(page, 'captures/tv-telecommande.jpg')
  await press('Enter')
  assert(!(await text('status')).includes('Pause'))
  assert((await text('hint')).startsWith('OK ou Retour'))
  await run(() => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'h', code: 'KeyH', bubbles: true })))
  await advance(2)
  if (order[0] === 'tx') await picture(page, 'captures/tv-aide-telecommande.jpg')
  assert.deepEqual(
    await run(() => { const c = document.getElementById('content'); return Math.max(0, c.scrollHeight - c.clientHeight - 1) }), 0, 'help is cut')
  await press('GoBack')
  assert(await closed())
  // The remote control goes to sleep during a flight: nothing changes.
  await unplug('remote')
  assert(await closed())
  assert((await text('input')).includes('M1'))
  await plug('remote')
  assert(await closed())
  // The transmitter is switched off: the menu, never the setup, whatever the remote sends.
  await unplug('tx')
  assert.equal(await text('title'), 'Vol libre')
  await press('ArrowDown', 'ArrowDown', 'ArrowUp', 'ArrowUp', 'Enter')
  assert(await closed())
  await run(() => { for (const v of [1, 0, -1, 0]) { window.devices.remote.axes[0] = v; window.advance(2, 50) } })
  await press('ArrowRight', 'ArrowDown')
  assert(await closed(), 'The setup must not open for a remote control')
  await plug('tx')
  assert.equal(await text('title'), 'Vol libre')
  await run(() => { window.advance(3, 50) })
  await press('Enter')
  await advance(8)
  assert((await text('input')).includes('M1'))
  assert.deepEqual(errors, [])
  await context.close()
}
try {
  await Promise.all([
    trial(['tx', 'remote'], true),
    trial(['remote', 'tx'], true),
    trial(['remote', 'tx'], false),
  ])
  console.log('Transmitter and remote control together, in both orders, and without one or the other OK')
} finally {
  await browser.close()
  server.close()
}

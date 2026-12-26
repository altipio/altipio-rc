// A real transmitter on an emulated Android phone. The pilot moves the stick named on the page.
import { chromium } from 'playwright-core'
import { once } from 'node:events'
import { serve } from '../server.mjs'
import assert from 'node:assert/strict'
import { stepped, undrawn } from './stepped.mjs'
const server = serve(0)
await once(server, 'listening')
const url = 'http://localhost:' + server.address().port + '/'
const browser = await chromium.launch({
  ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' }),
  args: ['--enable-unsafe-swiftshader', '--disable-background-networking', '--disable-component-update', '--disable-sync'],
})
// Channels sent by the transmitter, in Android order: roll, pitch, yaw, channel 5, throttle, channel 6.
const slot = { aileron: 0, elevator: 1, rudder: 2, throttle: 4 }
const layouts = {
  1: { 'gauche horizontal': 'rudder', 'gauche vertical': 'elevator', 'droit horizontal': 'aileron', 'droit vertical': 'throttle' },
  2: { 'gauche horizontal': 'rudder', 'gauche vertical': 'throttle', 'droit horizontal': 'aileron', 'droit vertical': 'elevator' },
}
async function trial(name, real, end, before, choice = 'Gaz à droite') {
  const context = await browser.newContext({ locale: 'fr-FR',
    viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, serviceWorkers: 'block',
    userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel) AppleWebKit/537.36 Chrome/159 Mobile Safari/537.36',
  })
  const page = await context.newPage()
  page.setDefaultTimeout(40000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(undrawn)
  await page.addInitScript(stepped)
  await page.addInitScript(() => {
    window.pads = []
    navigator.getGamepads = () => window.pads
    localStorage.setItem('volrc.settings', JSON.stringify({ quality: 0, engine: 1, wind: 0, gust: 0, windRatio: true, modeAsked: 1, fullscreen: 0 }))
  })
  await page.goto(url)
  const advance = (n = 1) => page.evaluate((n) => window.advance(n, 50), n)
  const text = (id) => page.textContent('#' + id)
  const tap = async (selector) => {
    const e = page.locator(selector).first()
    await e.scrollIntoViewIfNeeded()
    const b = await e.boundingBox()
    await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2)
    await advance(2)
  }
  const line = (label) => '.row:has-text("' + label + '")'
  // Up is a low value for pitch and a high value for throttle, as transmitters do.
  const put = async (i, v, n = 6) => {
    const from = await page.evaluate((i) => window.pads[0].axes[i], i)
    for (let k = 1; k <= 8; k++) await page.evaluate(([i, v]) => { window.pads[0].axes[i] = v; window.advance(1, 50) }, [i, from + ((v - from) * k) / 8])
    await advance(n)
  }
  await advance(2)
  await page.evaluate(() => window.pads.push({ connected: true, index: 0, id: 'Radio USB', axes: [0, 0, 0, -1, -1, -1], buttons: [] }))
  await advance(3)
  await put(0, 1)
  // The mode is asked before any measurement.
  assert.equal(await text('title'), 'Où sont les gaz ?')
  if (name.endsWith('après un refus')) {
    // Going back works while a stick is still held away from its first position.
    for (let k = 0; k < 3; k++) { await page.keyboard.press('Escape'); await advance(6) }
    assert(await page.locator('#overlay').isHidden(), 'the question came back')
    // Large movements offer the setup again.
    for (let k = 0; k < 4 && (await page.locator('#overlay').isHidden()); k++) { await put(0, -1); await put(0, 1) }
    assert.equal(await text('title'), 'Où sont les gaz ?')
  }
  await put(0, 0)
  await tap(line(choice))
  assert.equal(await text('title'), 'Assistant des manches')
  const seen = []
  const follow = async () => {
    for (let guard = 0; guard < 90; guard++) {
      const title = await text('title'), body = (await text('content')).toLowerCase()
      if (!/assistant/i.test(title)) return title
      const place = Object.keys(layouts[1]).find((p) => body.includes(p)) || Object.keys(layouts[1]).find((p) => body.includes(p.replace(' ', ', ')))
      const asked = (await page.textContent('#content h2')).toLowerCase()
      const step = body.replace(/\s+/g, ' ').slice(0, 170)
      if (seen.at(-1) !== step) seen.push(step)
      if (!place) { await advance(10); continue }
      const f = layouts[real][place], i = slot[f], up = f === 'throttle' ? 1 : -1
      const v = /tout en bas|tirez/.test(asked) ? -up : /plein gaz|poussez à fond/.test(asked) ? up
        : /revenir seul/.test(asked) ? 0 : /à droite|vers la droite/.test(asked) ? 1 : /à gauche|vers la gauche/.test(asked) ? -1 : null
      // A stick that does not answer is brought back to the middle first, as the page says.
      if (v !== null) { if ((await page.evaluate((i) => window.pads[0].axes[i], i)) === v) await put(i, 0, 8); await put(i, v, 10) }
      else { if (!/lâchez/.test(asked)) await put(i, 0, 12); else await advance(12) }
    }
    return 'bloqué : ' + (await text('content')).slice(0, 200)
  }
  if (before) await before({ page, advance, tap, put })
  const last = await follow()
  if (process.env.VERBOSE) console.log(name, seen.join('\n   '))
  const rest = async () => { for (const f of ['aileron', 'elevator', 'rudder']) await put(slot[f], 0, 2); await put(slot.throttle, -1, 6) }
  let note = ''
  try { note = (await end({ page, tap, line, text, advance, follow, rest })) || '' } catch (e) { note = 'geste impossible : ' + e.message.split('\n')[0] }
  await rest()
  for (let k = 0; k < 6 && !(await page.locator('#overlay').isHidden()); k++) { await page.keyboard.press('Escape'); await advance(2) }
  // Does the radio fly?
  await advance(8)
  await put(slot.throttle, 0.4)
  const gas = await text('throttle')
  await put(slot.throttle, -1)
  // Does it move in the menus?
  await page.keyboard.press('KeyM'); await advance(2)
  let menu = !(await page.locator('#overlay').isHidden())
  if (!menu) { await page.keyboard.press('Escape'); await advance(2); menu = !(await page.locator('#overlay').isHidden()) }
  const active = () => page.evaluate(() => document.querySelector('.row.active')?.textContent)
  const a = await active(); await put(slot.elevator, 1, 3); const b = await active(); await put(slot.elevator, 0, 3)
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('volrc.radio.Radio USB') || '{}'))
  console.log(JSON.stringify({ name, fin: last, note, gaz: gas, menus: menu ? a !== b : 'pas ouvert', mode: stored.mode, type: stored.type, map: stored.map && Object.fromEntries(Object.entries(stored.map).map(([k, v]) => [k, v.index])), errors }))
  await context.close()
  assert.deepEqual(stored.map && Object.fromEntries(Object.entries(stored.map).map(([k, v]) => [k, v.index])), slot, name)
  assert.equal(stored.mode, real, name)
  assert(parseInt(gas) > 60, name + ', throttle ' + gas)
  assert(menu && a !== b, name + ', menus')
  assert.deepEqual(errors, [], name)
}
const confirm = ({ tap, line }) => tap(line('C’est bon'))
const trials = [
  ['radio mode 1, confirmé', 1, confirm],
  ['radio mode 1, quitté sans confirmer', 1, ({ page, advance }) => page.keyboard.press('Escape').then(() => advance(2))],
  ['radio mode 2, refait depuis la dernière page', 2, async (t) => { await t.tap(t.line('Recommencer')); await t.tap('#navModeUp'); const x = await t.follow(); await confirm(t); return x }],
  ['radio mode 2, choisi à la première page', 2, confirm, null, 'Gaz à gauche'],
  ['radio mode 2, choisi en route', 2, confirm, async ({ page, advance, tap, put }) => { await advance(40); await put(0, 1, 12); await put(0, -1, 12); await put(0, 0, 14); await page.touchscreen.tap(20, 200); await advance(2); await tap('#navModeUp') }],
  ['radio mode 1, après un refus', 1, confirm],
]
const only = process.argv[2]
try { await Promise.all(trials.filter((_, i) => !only || only.includes(i)).map((t) => trial(...t))) } finally { await browser.close(); server.close() }

// Touch controls on an emulated phone. The page loop is stepped by hand.
import { chromium } from 'playwright-core'
import { once } from 'node:events'
import { serve } from '../server.mjs'
import assert from 'node:assert/strict'
import { picture, stepped, undrawn } from './stepped.mjs'
const server = serve(0)
await once(server, 'listening')
const url = 'http://localhost:' + server.address().port + '/'
let browser
try {
  browser = await chromium.launch({
    ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' }),
    args: ['--enable-unsafe-swiftshader', '--disable-background-networking', '--disable-component-update', '--disable-sync'],
  })
  const context = await browser.newContext({ locale: 'fr-FR',
    viewport: { width: 844, height: 390 },
    deviceScaleFactor: 1,
    isMobile: true,
    hasTouch: true,
    serviceWorkers: 'block',
    userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel) AppleWebKit/537.36 Chrome/159 Mobile Safari/537.36',
  })
  const page = await context.newPage()
  page.setDefaultTimeout(20000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
  await page.addInitScript(undrawn)
  await page.addInitScript(stepped)
  await page.addInitScript(() => {
    window.locks = 0
    Object.defineProperty(navigator, 'wakeLock', {
      value: {
        request: async () => {
          window.locks++
          const lock = { released: false }
          lock.release = async () => {
            lock.released = true
            window.locks--
          }
          return lock
        },
      },
    })
    if (!localStorage.getItem('volrc.settings'))
      localStorage.setItem('volrc.settings', JSON.stringify({ touchMode: 2, quality: 0, engine: 1, wind: 0, gust: 0, windRatio: true, modeAsked: 1, fullscreen: 0 }))
  })
  await page.goto(url)
  const cdp = await context.newCDPSession(page)
  const fingers = new Map()
  const send = (type) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: [...fingers].map(([id, [x, y]]) => ({ id, x, y })),
    })
  const down = (id, x, y) => (fingers.set(id, [x, y]), send('touchStart'))
  const move = async (id, x, y) => {
    fingers.set(id, [x, y])
    await send('touchMove')
    await page.evaluate(() => window.delivered())
  }
  // DevTools can only lift every finger at once. See sticks.mjs for one of several.
  const up = () => (fingers.clear(), send('touchEnd'))
  const advance = (n, ms) => page.evaluate(([n, ms]) => window.advance(n, ms), [n, ms])
  const text = (id) => page.textContent('#' + id)
  const shown = (selector) => page.locator(selector).first().isVisible()
  const touch = async (x, y) => {
    await down(9, x, y)
    await up()
    await advance(1)
  }
  const tap = async (selector) => {
    const element = page.locator(selector).first()
    await element.scrollIntoViewIfNeeded()
    const box = await element.boundingBox()
    await touch(box.x + box.width / 2, box.y + box.height / 2)
  }
  const line = (name) => '.row:has-text("' + name + '")'
  const shot = (name) => picture(page, 'captures/mobile-' + name + '.jpg')

  await advance(2)
  assert(!(await shown('.pad')) && !(await shown('#flightbar')))
  assert((await text('hint')).includes('Touchez'))
  await shot('avant')
  // The first contact must not move anything.
  await down(1, 180, 250)
  await advance(2)
  assert(await shown('#pad0'))
  assert.equal(await text('throttle'), '0 %')
  // Mode 2, throttle left without a spring, pitch right with a spring.
  await move(1, 180, 175)
  await advance(2)
  assert.equal(await text('throttle'), '50 %')
  await shot('vol')
  await up()
  await advance(4)
  assert.equal(await text('throttle'), '50 %')
  await down(2, 700, 200)
  await move(2, 740, 260)
  await advance(1)
  const knob = (n) => page.evaluate((n) => document.getElementById('knob' + n).style.transform, n)
  assert(/translate\([1-9][\d.]*px, ?[1-9]/.test(await knob(1)), await knob(1))
  await up()
  await advance(1)
  assert(/translate\(0px(, ?0px)?\)/.test(await knob(1)), await knob(1))
  assert.equal(await text('throttle'), '50 %')
  // A finger resting on a side never steals the other one.
  await down(1, 100, 300)
  await down(2, 750, 300)
  await down(3, 60, 200)
  await move(1, 100, 400 - 175)
  await advance(1)
  assert.equal(await text('throttle'), '100 %')
  await move(1, 100, 389)
  await advance(1)
  assert.equal(await text('throttle'), '0 %')
  await up()
  // Pause and resume from the bar, then the menu.
  await tap('#goPause')
  assert((await text('status')).includes('Pause'))
  await tap('#goPause')
  assert(!(await text('status')).includes('Pause'))
  await advance(22)
  assert.equal(await page.evaluate(() => window.locks), 1)
  await tap('[data-code=Escape]')
  assert.equal(await text('title'), 'Vol libre')
  await shot('menu')
  // The version line stays inside the menu, it only leaves the text flow on the welcome page.
  assert(await page.evaluate(() => {
    const line = document.querySelector('#content .row.release').getBoundingClientRect(), panel = document.querySelector('#overlay article').getBoundingClientRect()
    return line.left >= panel.left && line.right <= panel.right
  }))
  await advance(22)
  assert.equal(await page.evaluate(() => window.locks), 0)
  // Every mode moves the expected control.
  await tap(line('Langue, atelier, crédits'))
  await tap(line('Écran tactile'))
  assert.equal(await text('title'), 'Écran tactile')
  await shot('reglages')
  for (const [mode, side] of [
    [3, 0],
    [4, 1],
    [1, 1],
    [2, 0],
  ]) {
    await tap('.row:has-text("Mode des manches") [data-dir="1"]')
    assert((await page.textContent(line('Mode des manches'))).includes(mode + ' · gaz à ' + (side ? 'droite' : 'gauche')))
    for (let i = 0; i < 3; i++) await tap('#navBack')
    await tap('[data-code=KeyR]')
    await down(1, side ? 700 : 150, 300)
    await move(1, side ? 700 : 150, 225)
    await advance(1)
    assert.equal(await text('throttle'), '50 %', 'mode ' + mode)
    await up()
    // The other stick is centred and leaves the throttle alone.
    await down(1, side ? 150 : 700, 300)
    await move(1, side ? 150 : 700, 225)
    await advance(1)
    assert.equal(await text('throttle'), '50 %', 'mode ' + mode)
    await up()
    await tap('[data-code=Escape]')
    await tap(line('Langue, atelier, crédits'))
    await tap(line('Écran tactile'))
  }
  // Hold an arrow to repeat, scroll without selecting.
  const box = await page.locator(line('Course des manches') + ' [data-dir="1"]').boundingBox()
  await down(9, box.x + 20, box.y + 20)
  await page.waitForFunction(() => /1\d\d px/.test(document.getElementById('content').textContent), null, { polling: 30 })
  await up()
  await tap('#navBack')
  await tap('#navBack')
  const before = await page.evaluate(() => document.querySelector('.row.active').dataset.row)
  await down(9, 300, 300)
  for (const y of [280, 240, 200, 150]) await move(9, 300, y)
  await up()
  assert.equal(await text('title'), 'Vol libre')
  assert.equal(await page.evaluate(() => document.querySelector('.row.active').dataset.row), before)
  // Workshop and settings pages.
  await tap(line('Langue, atelier, crédits'))
  await tap(line('Modifier l’avion'))
  await page.waitForSelector('.metrics[data-ready=true]', { timeout: 60000 })
  await tap(line('Envergure') + ' [data-dir="1"]')
  await shot('atelier')
  await tap('#navBack')
  await tap('#navBack')
  await tap(line('Terrain, vue et son'))
  await tap(line('Heure') + ' [data-dir="-1"]')
  assert((await page.textContent(line('Heure'))).includes('14 h'))
  await tap('#navBack')
  await tap(line('Aide au pilotage'))
  await shot('aide')
  await tap('#navBack')
  // Final approach, and a flight that survives a rotation.
  await tap('[data-code=KeyG]')
  await advance(4)
  assert(parseFloat(await text('height')) > 1)
  assert(await shown('#goTrim'))
  await shot('finale')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.waitForFunction(() => innerWidth < 500, null, { polling: 30 })
  await advance(1)
  assert(await shown('#rotate'))
  const held = await text('height')
  await advance(10)
  assert.equal(await text('height'), held)
  await page.setViewportSize({ width: 844, height: 390 })
  await page.waitForFunction(() => innerWidth > 500, null, { polling: 30 })
  await advance(4)
  assert(!(await shown('#rotate')))
  assert.notEqual(await text('height'), held)
  // A configured transmitter replaces the sticks. A real key hides everything.
  await page.evaluate(() => {
    const map = Object.fromEntries(
      ['aileron', 'elevator', 'throttle', 'rudder'].map((name, index) => [name, { index, low: -1, high: 1, center: 0 }]),
    )
    localStorage.setItem('volrc.radio.usb', JSON.stringify({ mode: 2, type: 'rc', map }))
    window.pads = [{ index: 0, connected: true, id: 'usb', axes: [0, 0, -1, 0], buttons: [] }]
  })
  await advance(6)
  assert(!(await shown('.pad')) && (await shown('#flightbar')))
  await page.evaluate(() => {
    window.pads[0].axes[2] = 0
  })
  await advance(2)
  assert.equal(await text('throttle'), '50 %')
  await shot('radio')
  await page.keyboard.press('KeyR')
  await advance(1)
  assert(!(await shown('#flightbar')))
  // The real loop, in full screen. Leaving it with the system Back key opens the menu.
  const live = await context.newPage()
  live.on('pageerror', (e) => errors.push(e.message))
  await live.addInitScript(undrawn)
  await live.goto(url)
  await live.evaluate(() => localStorage.setItem('volrc.settings', JSON.stringify({ quality: 0, engine: 1, windRatio: true, modeAsked: 1 })))
  await live.reload()
  await live.waitForFunction(() => document.getElementById('hour').textContent)
  await live.touchscreen.tap(500, 200)
  await live.waitForFunction(() => document.fullscreenElement && document.body.classList.contains('sticks'))
  await live.waitForTimeout(1500)
  assert(await live.evaluate(() => document.getElementById('overlay').hidden))
  await live.evaluate(() => document.exitFullscreen())
  await live.waitForFunction(() => !document.getElementById('overlay').hidden)
  assert.deepEqual(errors, [])
  console.log('Touch sticks in four modes, menus, workshop, rotation, wake lock and transmitter OK')
} finally {
  await browser?.close()
  server.close()
}

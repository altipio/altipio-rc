// The hangar with a keyboard, the remote control of a television, a transmitter alone and a
// finger. Every way in must reach a flight. The loop is stepped by hand.
import { chromium } from 'playwright-core'
import { once } from 'node:events'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { serve } from '../server.mjs'
import assert from 'node:assert/strict'
import { picture, stepped, undrawn } from './stepped.mjs'

const files = readdirSync('avions').map((f) => JSON.parse(readFileSync('avions/' + f, 'utf8')))
for (const { category } of files) assert(statSync('dist/avion-' + category + '.webp').size > 2000, category)

const server = serve(0)
await once(server, 'listening')
const url = 'http://localhost:' + server.address().port + '/'
const browser = await chromium.launch({
  ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' }),
  args: ['--enable-unsafe-swiftshader', '--disable-background-networking', '--disable-component-update', '--disable-sync'],
})
const errors = []
async function open(options, settings = {}) {
  const context = await browser.newContext({ locale: 'fr-FR', serviceWorkers: 'block', ...options })
  const page = await context.newPage()
  page.setDefaultTimeout(20000)
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('response', (r) => r.status() >= 400 && errors.push(r.url()))
  await page.addInitScript(undrawn)
  await page.addInitScript(stepped)
  await page.addInitScript((s) => {
    if (!localStorage.getItem('volrc.settings')) localStorage.setItem('volrc.settings', s)
  }, JSON.stringify({ detail: 0, engine: 1, windRatio: true, modeAsked: 1, ...settings }))
  await page.goto(url)
  const advance = (n = 1, ms = 100) => page.evaluate(([n, ms]) => window.advance(n, ms), [n, ms])
  await advance(2)
  const text = (selector) => page.textContent(selector)
  return {
    context,
    page,
    advance,
    text,
    name: () => text('.who strong'),
    shown: () => page.locator('.plane:not(.add):visible b').allTextContents(),
    closed: () => page.evaluate(() => document.getElementById('overlay').hidden),
    stored: (key) => page.evaluate((k) => JSON.parse(localStorage.getItem('volrc.' + k)), key),
    async press(...keys) {
      for (const key of keys) {
        await page.keyboard.press(key)
        await advance()
      }
    },
    // Nothing of the page may leave the screen or cover something else.
    async tidy() {
      const boxes = await page.evaluate(() =>
        ['.filters', '.who strong', '.card', '.line', 'footer'].map((s) => {
          const e = document.querySelector('.aircraft ' + s) || document.querySelector(s)
          const { left, top, right, bottom } = e.getBoundingClientRect()
          return { s, left, top, right, bottom }
        }).filter((b) => b.right > b.left && b.bottom > b.top),
      )
      const { width, height } = page.viewportSize()
      for (const b of boxes) assert(b.left >= 0 && b.top >= 0 && b.right <= width && b.bottom <= height, JSON.stringify(b))
      for (const [i, a] of boxes.entries())
        for (const b of boxes.slice(i + 1)) {
          const over = Math.min(a.right, b.right) - Math.max(a.left, b.left) > 2 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 2
          assert(!over, a.s + ' covers ' + b.s + ' ' + JSON.stringify([a, b]))
        }
    },
  }
}
const tv = {
  viewport: { width: 960, height: 540 },
  userAgent: 'Mozilla/5.0 (Linux; Android 12; BRAVIA 4K) AppleWebKit/537.36 Chrome/159 Safari/537.36',
}
const phone = {
  viewport: { width: 800, height: 360 },
  hasTouch: true,
  isMobile: true,
  userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel) AppleWebKit/537.36 Chrome/140 Mobile Safari/537.36',
}
try {
  {
    // Keyboard. One key opens the hangar, one key flies.
    const t = await open({ viewport: { width: 1280, height: 720 } })
    await t.press('Escape', 'ArrowDown')
    assert((await t.text('.row.active')).includes('9 nouveaux'))
    await t.press('Enter')
    assert.equal(await t.text('#title'), 'Le hangar')
    assert.equal(await t.name(), 'Alouette')
    assert.equal((await t.shown()).length, files.length)
    await t.tidy()
    await t.press('ArrowRight')
    const second = await t.name()
    assert.notEqual(second, 'Alouette')
    assert.equal(await t.text('.plane.on b'), second)
    // The card tells the truth about every aircraft.
    for (let i = 0; i < files.length; i++) {
      const name = await t.name()
      const model = files.find((m) => m.name === name)
      const card = await t.text('.card')
      assert(card.includes(model.wing.span.toFixed(2).replace('.', ',') + ' m'), name + card)
      assert((await t.text('.character')).length > 30)
      await t.tidy()
      await t.press('ArrowRight')
      // The square to offer an aircraft stands between the last one and the first.
      if (await t.page.locator('.plane.add.on').count()) await t.press('ArrowRight')
    }
    assert.equal(await t.name(), second)
    await t.press('ArrowLeft', 'ArrowLeft')
    // Filters. Going up twice reaches the level, then the type.
    await t.press('ArrowUp', 'ArrowRight', 'ArrowRight')
    assert.deepEqual(await t.shown(), ['Mésange', 'Sillage'])
    await t.press('ArrowUp', 'ArrowRight', 'ArrowRight', 'ArrowRight')
    assert.deepEqual(await t.shown(), [])
    assert((await t.text('.who')).includes('Aucun'))
    await t.press('ArrowDown', 'ArrowDown', 'Enter')
    assert.equal(await t.text('#title'), 'Le hangar')
    await t.press('ArrowUp', 'ArrowLeft', 'ArrowLeft', 'ArrowDown')
    assert.deepEqual(await t.shown(), ['Épervier', 'Tourbillon', 'Rafale 4S', 'Étincelle', 'Rafale 6S'])
    // Fly the last but one of them, past the square.
    await t.press('ArrowLeft', 'ArrowLeft', 'ArrowLeft')
    const chosen = await t.name()
    await t.press('Enter')
    assert(await t.closed())
    assert.equal(await t.text('#model'), chosen)
    assert.equal((await t.stored('settings')).plane, 4)
    await t.press('KeyO')
    assert.equal(await t.name(), chosen)
    assert((await t.text('.who')).includes('Dernier vol'))
    assert(!(await t.text('.who')).includes('Nouveau'))
    // Escape changes nothing and returns to the flight it was opened from.
    await t.press('ArrowRight', 'Escape')
    assert(await t.closed())
    await t.press('Escape', 'ArrowDown')
    assert((await t.text('.row.active')).includes(chosen))
    assert((await t.text('.row.active')).includes('8 nouveaux'))
    assert.equal(await t.text('#model'), chosen)
    // Changed in the workshop, marked in the hangar, with its own mass.
    await t.press('Enter', 'ArrowDown', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'Enter')
    assert.equal(await t.text('#title'), 'Atelier')
    // Back to the hangar, and in again.
    await t.press('Escape')
    assert.equal(await t.text('#title'), 'Le hangar')
    assert.equal(await t.name(), chosen)
    await t.press('ArrowDown', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'Enter')
    await t.press('ArrowDown', 'ArrowDown', 'ArrowRight', ...Array(6).fill('ArrowDown'), 'Enter')
    assert(await t.closed())
    await t.press('KeyO')
    assert((await t.text('.who')).includes('atelier'))
    assert.equal(await t.text('.plane.on .mark'), 'Modifié')
    assert((await t.text('.card')).includes('1083 g'))
    // The demonstration flies the chosen aircraft, up to its landing.
    await t.press('ArrowDown', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'Enter')
    assert(await t.closed())
    assert((await t.text('#status')).includes('Démo'))
    await t.advance(60)
    assert(Number((await t.text('#height')).replace(',', '.')) > 3)
    await t.context.close()
  }
  {
    // Remote control, 960 × 540. The arrows and OK are enough.
    const t = await open(tv)
    await t.press('Enter', 'ArrowDown', 'Enter')
    assert.equal(await t.text('#title'), 'Le hangar')
    assert((await t.text('footer')).includes('OK'))
    await t.tidy()
    await picture(t.page, 'captures/hangar-tele.jpg')
    // Every card fits, whatever the length of its text.
    for (let i = 0; i <= files.length; i++) {
      await t.press('ArrowRight')
      await t.tidy()
    }
    await t.press('ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowDown', 'ArrowRight', 'Enter')
    assert(await t.closed())
    // The advised conditions of this aircraft.
    const { wind } = await t.stored('settings')
    assert.equal(wind, 3)
    assert((await t.text('#status')).includes('conseillés'))
    await t.context.close()
  }
  {
    // A transmitter alone: mode 1, throttle on the right. No key, no finger.
    const t = await open(tv, { touchMode: 1 })
    const channel = (index, low = -1) => ({ index, low, high: 1, center: 0 })
    await t.page.evaluate((map) => {
      window.pads = [{ index: 0, id: 'transmitter', connected: true, axes: [0, 0, 0, -1, -1, -1, -1, 0], buttons: [], mapping: '' }]
      const config = { type: 'rc', mode: 1, map, bindings: {}, speed: 0.56, dead: 0.12, expo: 0, centerDead: 0.02 }
      localStorage.setItem('volrc.radio.transmitter', JSON.stringify(config))
    }, { aileron: channel(0), elevator: channel(1), rudder: channel(2), throttle: channel(4) })
    await t.page.evaluate(() => {
      window.stick = (axis, value) => (window.pads[0].axes[axis] = value)
    })
    await t.advance(8)
    const move = async (axis, value) => {
      await t.page.evaluate(([a, v]) => window.stick(a, v), [axis, value])
      await t.advance(4)
      await t.page.evaluate((a) => window.stick(a, 0), axis)
      await t.advance(4)
    }
    // The menu opens with the corner gesture, tested elsewhere. Here the sticks do the rest.
    await t.press('Escape')
    await t.advance(6)
    const seen = await t.text('footer')
    assert(seen.includes('Manche'), seen)
    for (let i = 0; i < 20 && !(await t.text('.row.active')).startsWith('Hangar'); i++) await move(1, 1)
    assert((await t.text('.row.active')).startsWith('Hangar'), await t.text('.row.active'))
    await move(2, 1)
    assert.equal(await t.text('#title'), 'Le hangar')
    const before = await t.name()
    await move(0, 1)
    assert.notEqual(await t.name(), before)
    const chosen = await t.name()
    await move(2, 1)
    assert(await t.closed())
    assert.equal(await t.text('#model'), chosen)
    await t.context.close()
  }
  {
    // A finger on a phone.
    const t = await open(phone)
    const tap = async (selector) => {
      await t.page.locator(selector).first().tap({ force: true })
      await t.advance(2)
    }
    await t.page.touchscreen.tap(400, 150)
    await t.advance(2)
    await tap('[data-code="Escape"]')
    await tap('[data-row="1"]')
    assert.equal(await t.text('#title'), 'Le hangar')
    await t.tidy()
    await tap('[data-code="hangar-step-1"]')
    assert.equal(await t.name(), 'Loriot')
    await tap('[data-code="hangar-type-3"]')
    assert.deepEqual(await t.shown(), ['Raie', 'Flèche', 'Ritournelle', 'Tourbillon', 'Rafale 4S', 'Rafale 6S'])
    await tap('.plane:visible >> nth=2')
    assert.equal(await t.name(), 'Ritournelle')
    await picture(t.page, 'captures/hangar-telephone.jpg')
    await tap('[data-code="hangar-fly"]')
    assert(await t.closed())
    assert.equal(await t.text('#model'), 'Ritournelle')
    await t.context.close()
  }
  assert.deepEqual(errors, [])
  console.log('Hangar OK')
} finally {
  await browser.close()
  server.close()
}

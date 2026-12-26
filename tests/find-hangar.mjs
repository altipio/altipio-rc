// Somebody who knows no shortcut looks for the hangar: from the welcome page, during a flight
// and in the menu, with a mouse, arrows, a finger, a remote control or a radio.
import { chromium } from 'playwright-core'
import { once } from 'node:events'
import { readdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import { serve } from '../server.mjs'
import { stepped, undrawn, picture } from './stepped.mjs'
import { readCatalog } from '../catalog.mjs'
import { codes } from '../src/i18n/languages.js'

const fleet = readdirSync('avions').filter((f) => f.endsWith('.json')).length
const server = serve(0)
await once(server, 'listening')
const root = 'http://localhost:' + server.address().port + '/'
const browser = await chromium.launch({
  ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' }),
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-background-networking'],
})
const errors = []
const phone = 'Mozilla/5.0 (Linux; Android 14; Pixel) AppleWebKit/537.36 Chrome/140 Mobile Safari/537.36'
const devices = {
  tv: { viewport: { width: 960, height: 540 }, userAgent: 'Mozilla/5.0 (Linux; Android 12; BRAVIA 4K) AppleWebKit/537.36 Chrome/140 Safari/537.36' },
  pc: { viewport: { width: 1440, height: 900 } },
  portrait: { viewport: { width: 360, height: 640 }, userAgent: phone, hasTouch: true, isMobile: true },
  landscape: { viewport: { width: 740, height: 360 }, userAgent: phone, hasTouch: true, isMobile: true },
}
async function open(code, device, settings) {
  const context = await browser.newContext({ ...devices[device], locale: readCatalog(code).ui.locale, serviceWorkers: 'block' })
  const page = await context.newPage()
  page.setDefaultTimeout(30000)
  page.on('pageerror', (e) => errors.push([code, device, e.message]))
  page.on('console', (m) => m.type() === 'error' && errors.push([code, device, m.text()]))
  await page.addInitScript(() => {
    window.pads = []
    navigator.getGamepads = () => window.pads
  })
  await page.addInitScript(undrawn)
  await page.addInitScript(stepped)
  if (settings) await page.addInitScript((s) => localStorage.getItem('volrc.settings') || localStorage.setItem('volrc.settings', JSON.stringify(s)), settings)
  await page.goto(root)
  const t = {
    page,
    context,
    text: (id) => page.textContent(id),
    ready: async () => {
      await page.waitForSelector('body:not(.boot)', { state: 'attached' })
      await page.evaluate(() => window.advance(3))
    },
    async press(...keys) {
      for (const key of keys) await page.keyboard.press(key)
      await page.evaluate(() => window.advance(2))
    },
    async touch(selector) {
      const target = page.locator(selector).first()
      if (devices[device].hasTouch) await target.tap()
      else await target.click()
      await page.evaluate(() => window.advance(2))
    },
    closed: () => page.evaluate(() => document.getElementById('overlay').hidden),
    hangar: () => page.evaluate(() => document.getElementById('overlay').classList.contains('aircraft') && !document.getElementById('overlay').hidden),
  }
  return t
}
const welcomed = async (t) => {
  await t.page.waitForSelector('#welcome')
  await t.page.waitForFunction(() => document.activeElement?.id === 'fly')
}
// The three choices are complete on the screen, apart from each other, and nothing scrolls.
const choices = (page) =>
  page.evaluate(() => {
    const boxes = ['fly', 'choose', 'watch'].map((id) => document.getElementById(id).getBoundingClientRect())
    const inside = boxes.every((b) => b.width > 40 && b.height >= 43 && b.left >= 0 && b.right <= innerWidth && b.top >= 0 && b.bottom <= innerHeight)
    const apart = boxes.every((a, i) => boxes.every((b, j) => i === j || a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top))
    const w = document.getElementById('welcome')
    return { inside, apart, still: w.scrollHeight <= innerHeight + 1 }
  })
async function find(code, device) {
  const { page: words, ui } = readCatalog(code)
  const finger = !!devices[device].hasTouch
  {
    // A first visit, from the welcome page.
    const t = await open(code, device)
    await welcomed(t)
    assert.deepEqual(await choices(t.page), { inside: true, apart: true, still: true }, code + ' ' + device)
    if (device === 'portrait') {
      await t.page.setViewportSize({ width: 320, height: 568 })
      assert.deepEqual(await choices(t.page), { inside: true, apart: true, still: true }, code + ' small ' + device)
      await t.page.setViewportSize(devices[device].viewport)
    }
    const button = await t.text('#choose')
    assert(button.includes(words.choose) && button.includes('· ' + fleet), button)
    if (process.env.SHOTS) await t.page.screenshot({ path: process.env.SHOTS + '/welcome-' + code + '-' + device + '.jpg', type: 'jpeg', quality: 88 })
    if (finger) await t.page.locator('#choose').tap()
    else {
      await t.page.keyboard.press('ArrowRight')
      assert.equal(await t.page.evaluate(() => document.activeElement.id), 'choose')
      await t.page.keyboard.press('Enter')
    }
    await t.ready()
    assert(await t.hangar(), code + ' ' + device + ' no hangar from the welcome page')
    // Back leads to the page it was opened from, ready for another choice.
    // On a telephone also with the Back of the system, on a television with its key.
    if (device === 'landscape') {
      await t.page.waitForFunction(() => history.state?.volrc, null, { polling: 30 })
      await t.page.goBack()
    } else if (finger) await t.page.locator('#navBack').tap()
    else if (device === 'tv')
      await t.page.evaluate(() => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'GoBack', bubbles: true, cancelable: true })))
    else await t.page.keyboard.press('Escape')
    await welcomed(t)
    if (finger) await t.page.locator('#choose').tap()
    else {
      await t.page.keyboard.press('ArrowRight')
      await t.page.keyboard.press('Enter')
    }
    await t.ready()
    assert(await t.hangar())
    assert(!t.page.url().includes('#'))
    // Flying from there starts the first flight, after the question about the sticks away from a computer.
    if (finger) await t.touch('[data-code="hangar-fly"]')
    else await t.press('Enter')
    if (device !== 'pc') {
      assert.equal(await t.text('#title'), ui.modesTitle)
      if (finger) await t.touch('[data-row="0"]')
      else await t.press('Enter')
    }
    assert(await t.closed(), code + ' ' + device + ' ' + (await t.text('#title')))
    await t.context.close()
  }
  {
    // Known visitor in the light picture, during a flight, then in the menu.
    const t = await open(code, device, { detail: 1, engine: 0, modeAsked: 1, school: 0, windRatio: true, fullscreen: 0 })
    await t.ready()
    const back = () => (finger ? t.touch('#navBack') : t.press('Escape'))
    if (device === 'tv') assert((await t.text('#hint')).toLowerCase().includes('hangar'), await t.text('#hint'))
    else {
      assert.equal(await t.page.isVisible('.identity .into'), true)
      await t.touch('.identity')
      assert(await t.hangar(), code + ' ' + device + ' the plate opens nothing')
      if (device === 'pc') await t.touch('#navBack')
      else await back()
      assert(await t.closed(), 'back in flight')
      if (device === 'pc') assert((await t.text('.keys')).includes('O ' + words.hangar))
      if (device === 'landscape') {
        // Under the thumb too, once the sticks are on the screen.
        for (const way of ['.identity', '#flightbar [data-code="KeyO"]']) {
          await t.touch(way)
          assert(await t.hangar(), code + ' ' + way)
          await back()
          assert(await t.closed())
        }
        if (process.env.SHOTS) await picture(t.page, process.env.SHOTS + '/flight-' + code + '.jpg')
      }
    }
    if (device === 'portrait') await t.touch('#rotate [data-code="Escape"]')
    else if (finger) await t.touch('#flightbar [data-code="Escape"]')
    else await t.press(device === 'tv' ? 'Enter' : 'Escape')
    const second = await t.text('[data-row="1"]')
    assert(second.startsWith(words.hangar) && second.includes('Alouette'), second)
    const lines = await t.page.locator('.row').allTextContents()
    assert.equal(lines.filter((x) => x.includes(words.hangar)).length, 1)
    assert(!lines.some((x) => x.startsWith(ui.aircraft + ' ')), lines.join(' | '))
    if (process.env.SHOTS) await picture(t.page, process.env.SHOTS + '/menu-' + code + '-' + device + '.jpg')
    if (device === 'pc')
      for (const [width, height] of [[1440, 900], [1440, 780], [1280, 720]]) {
        await t.page.setViewportSize({ width, height })
        await t.page.evaluate(() => window.advance(2))
        const [full, seen] = await t.page.evaluate(() => {
          const a = document.querySelector('#overlay article'), c = document.getElementById('content')
          return [Math.max(a.scrollHeight - a.clientHeight, c.scrollHeight - c.clientHeight), a.getBoundingClientRect().bottom <= innerHeight]
        })
        assert(full <= 1 && seen, code + ' menu cut by ' + full + ' at ' + height)
      }
    if (finger) await t.touch('[data-row="1"]')
    else if (device === 'pc') await t.touch('[data-row="1"]')
    else await t.press('ArrowDown', 'Enter')
    assert(await t.hangar())
    await back()
    assert.equal(await t.text('#title'), ui.freeFlight)
    assert((await t.text('.row.active')).startsWith(words.hangar))
    // The grouped page keeps everything that left the menu, and comes back to its own line.
    const last = lines.findIndex((x) => x.includes(words.extras))
    if (finger) await t.touch('[data-row="' + last + '"]')
    else await t.press(...Array(last - 1).fill('ArrowDown'), 'Enter')
    assert.equal(await t.text('#title'), words.extras)
    const grouped = (await t.page.locator('.row').allTextContents()).join('|')
    for (const name of [words.language, words.install, ui.credits, readCatalog(code).workshopText.open]) assert(grouped.includes(name), grouped)
    if (process.env.SHOTS) await picture(t.page, process.env.SHOTS + '/extras-' + code + '-' + device + '.jpg')
    await back()
    assert((await t.text('.row.active')).includes(words.extras))
    await t.context.close()
  }
  console.log(code, device, 'OK')
}
async function radio() {
  // Only a USB radio: a wide movement goes to the next choice, stillness confirms.
  const t = await open('fr', 'tv')
  await welcomed(t)
  const move = (axis, v) => t.page.evaluate(([i, v]) => (window.pads[0].axes[i] = v), [axis, v])
  const focus = () => t.page.evaluate(() => document.activeElement.id)
  await t.page.evaluate(() => window.pads.push({ index: 0, id: 'Radio', connected: true, mapping: '', axes: [0, 0, -1, 0].map((v, i) => (i === 2 ? -0.5 : v)), buttons: [] }))
  await t.page.waitForTimeout(400)
  assert.equal(await focus(), 'fly')
  const flick = async () => {
    await move(1, 0.9)
    await t.page.waitForTimeout(250)
    await move(1, 0)
    await t.page.waitForTimeout(250)
  }
  await flick()
  assert.equal(await focus(), 'fly', 'the first movement only wakes the radio')
  assert((await t.text('#firstTip')).includes('immobile'), await t.text('#firstTip'))
  await flick()
  assert.equal(await focus(), 'choose')
  if (process.env.SHOTS) await t.page.screenshot({ path: process.env.SHOTS + '/welcome-radio.jpg', type: 'jpeg', quality: 88 })
  await t.ready()
  // Its channels are unknown, so they are set up first. The hangar follows by itself.
  assert.notEqual(await t.text('#title'), readCatalog('fr').hangar.title)
  assert(!(await t.closed()))
  await t.press('Escape')
  assert(await t.hangar(), 'the hangar waits behind the setup, ' + (await t.text('#title')))
  // Again, with the whole setup done with the sticks.
  await t.page.goto('about:blank')
  await t.page.goto(root + '#welcome')
  await welcomed(t)
  await t.page.evaluate(() => window.pads.push({ index: 0, id: 'Radio', connected: true, mapping: '', axes: [0, 0, -1, 0], buttons: [] }))
  // Lying there with its throttle down, it chooses nothing.
  await t.page.waitForTimeout(6000)
  assert(await t.page.isVisible('#welcome'))
  assert(!(await t.text('#firstTip')).includes('immobile'))
  await flick()
  await flick()
  await t.ready()
  const advance = (n) => t.page.evaluate((n) => window.advance(n, 50), n)
  const go = async (axis, v, n) => {
    await move(axis, v)
    await advance(n)
  }
  const title = () => t.text('#title')
  await go(0, 0.9, 5)
  await go(0, 0, 5)
  for (let i = 0; i < 60 && (await title()) !== readCatalog('fr').ui.wizard; i++) await advance(5)
  for (let i = 0; i < 12; i++) await go(0, i % 2 ? 0.3 : -0.3, 1)
  await go(0, 0, 60)
  for (const axis of [0, 1, 3]) for (const v of [1, -1, 0]) await go(axis, v, 14)
  for (const v of [-0.5, 0, 0.5, 1]) await go(2, v, 3)
  await advance(40)
  await go(2, -1, 40)
  assert.equal(await title(), 'Essayez vos manches')
  // The first line may offer to exchange two sticks before the confirmation.
  for (let i = 0; i < 3 && !(await t.hangar()); i++) {
    if ((await t.text('.row.active')).includes('↔')) await t.press('ArrowDown')
    await go(3, 1, 50)
    await go(3, 0, 5)
  }
  assert(await t.hangar(), 'the hangar follows the setup, ' + (await title()))
  await t.context.close()
  // A radio already set up goes straight in.
  const u = await open('fr', 'tv')
  await welcomed(u)
  await u.page.evaluate(() => {
    const map = Object.fromEntries(['aileron', 'elevator', 'throttle', 'rudder'].map((n, index) => [n, { index, low: -1, high: 1, center: 0 }]))
    localStorage.setItem('volrc.radio.Radio', JSON.stringify({ mode: 1, type: 'rc', map }))
    window.pads.push({ index: 0, id: 'Radio', connected: true, mapping: '', axes: [0, 0, -1, 0], buttons: [{ pressed: false, value: 0 }] })
  })
  const press = (v) => u.page.evaluate((v) => (window.pads[0].buttons[0] = { pressed: v, value: +v }), v)
  await u.page.waitForTimeout(300)
  await u.page.keyboard.press('ArrowRight')
  await press(true)
  await u.page.waitForSelector('body:not(.boot)', { state: 'attached' })
  await press(false)
  await u.ready()
  assert(await u.hangar(), await u.text('#title'))
  await u.context.close()
  console.log('radio OK')
}
try {
  const chosen = process.argv.length > 2 ? process.argv.slice(2) : codes
  const jobs = chosen.filter((code) => codes.includes(code)).flatMap((code) => Object.keys(devices).map((device) => () => find(code, device)))
  if (chosen.includes('radio') || process.argv.length === 2) jobs.push(radio)
  await Promise.all(Array.from({ length: 4 }, async () => { for (let job; (job = jobs.shift()); ) await job() }))
  assert.deepEqual(errors, [])
  console.log('Finding the hangar OK')
} finally {
  await browser.close()
  server.close()
}

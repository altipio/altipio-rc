// The sheet of a club field: its data, then the page from the hangar by keyboard, remote control,
// transmitter alone and finger, in every language and on a small phone. Nothing leaves before a
// click. SHOTS=folder.
import { chromium } from 'playwright-core'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { serve } from '../server.mjs'
import { picture, stepped, undrawn } from './stepped.mjs'
import { readCatalog } from '../catalog.mjs'
import { codes } from '../src/i18n/languages.js'
import { checkFields, readFields } from '../fields.mjs'
import { readSupporters } from '../supporters.mjs'
import { paved } from '../physics/field.mjs'
import * as vinon from '../physics/fields/vinon.mjs'

const [place] = readFields(), { clubs } = readSupporters(), club = clubs.find(({ name }) => name === place.club)
const shots = process.env.SHOTS
// The sheet tells what the scenery draws, and the marker stands on the main runway.
assert(Math.abs(place.runways[0].length - 2 * vinon.runway.halfLength) < 1 && Math.abs(place.runways[0].width - 2 * vinon.runway.halfWidth) < 1)
assert(Math.abs(place.runways[0].heading - vinon.heading) < 1)
assert(Math.abs(place.runways[1].width - vinon.strips[0].width) < 1)
{
  const [lat, lon] = place.position,
    // The aerial extract: 1200 pixels for 500 m around 43.7432 N, 5.7914 E.
    [x, y] = vinon.plan(600 + (lon - 5.7914) * 111320 * Math.cos(lat * Math.PI / 180) * 2.4, 600 - (lat - 43.7432) * 111120 * 2.4)
  assert(Math.hypot(x, y) < 2 && paved(vinon, x, y), 'marker ' + [x, y])
}
const { map, ...plain } = place
assert.equal(map, 'https://www.openstreetmap.org/?mlat=43.74303&mlon=5.79138#map=17/43.74303/5.79138')
for (const wrong of [{ club: 'Unknown' }, { name: '<b>' }, { altitude: '278' }, { position: [5] }, { phone: '1' }, { runways: [] }])
  assert.throws(() => checkFields([{ ...plain, ...wrong }], clubs), /fields\.json/)
assert.throws(() => checkFields([plain, plain], clubs))

const server = serve(0)
await once(server, 'listening')
const origin = 'http://localhost:' + server.address().port
const browsers = [],
  errors = []
const sizes = {
  computer: { viewport: { width: 1440, height: 900 } },
  television: { viewport: { width: 960, height: 540 }, userAgent: 'Android TV' },
  small: { viewport: { width: 320, height: 568 }, hasTouch: true, isMobile: true, userAgent: 'Android Mobile' },
  phone: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, userAgent: 'Android Mobile' },
  landscape: { viewport: { width: 640, height: 320 }, hasTouch: true, isMobile: true, userAgent: 'Android Mobile' },
  tablet: { viewport: { width: 1024, height: 768 }, hasTouch: true, isMobile: true, userAgent: 'Android' },
}
async function open(browser, code, size) {
  const context = await browser.newContext({ locale: readCatalog(code).ui.locale, serviceWorkers: 'block', ...sizes[size] })
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin })
  const asked = []
  await context.route((url) => url.hostname !== 'localhost', (route) => {
    asked.push(route.request().url())
    return route.fulfill({ contentType: 'text/html', body: '<title>away</title>' })
  })
  const page = await context.newPage()
  page.setDefaultTimeout(30000)
  page.on('pageerror', (e) => errors.push(code + ' ' + size + ' ' + e.message))
  return { context, page, asked, words: readCatalog(code) }
}
async function hangar(t) {
  await t.page.addInitScript(undrawn)
  await t.page.addInitScript(stepped)
  await t.page.addInitScript(() => localStorage.setItem('volrc.settings', JSON.stringify({ modeAsked: 1, fullscreen: 0, detail: 0 })))
  await t.page.goto(origin + '/#fly')
  await t.page.waitForSelector('body:not(.boot)', { state: 'attached' })
  t.tick = (n = 2) => t.page.evaluate((n) => window.advance(n), n)
  t.press = async (...all) => {
    for (const key of all) {
      await t.page.keyboard.press(key)
      await t.tick()
    }
  }
  await t.tick()
  await t.press('KeyO')
}
const title = (t) => t.page.textContent('#title')
const fits = (page) =>
  page.evaluate(() => {
    const wrong = []
    for (const e of document.querySelectorAll('#overlay:not([hidden]) :is(.row, .dossier, .dossier *, .card, .who, .plane b, .actions span, .chips, .chips span, #footer), .guidePage *')) {
      const b = e.getBoundingClientRect()
      if (b.width && ((!e.closest('.line') && (b.left < -1 || b.right > innerWidth + 1)) || (e.clientWidth && getComputedStyle(e).display !== 'inline' && e.scrollWidth > e.clientWidth + 1)))
        wrong.push((e.className || e.tagName) + ' ' + e.textContent.slice(0, 40))
    }
    return wrong
  })
const inside = (t) =>
  t.page.evaluate(() => {
    const row = document.querySelector('.row.active').getBoundingClientRect()
    // A row under the fixed footer is inside the window but still clipped on TV.
    const area = document.querySelector('#content').getBoundingClientRect()
    return row.top >= Math.max(0, area.top) - 1 && row.bottom <= Math.min(innerHeight, area.bottom) + 1
  })
const jobs = []
const tile = '[data-code=hangar-place-2]'
// The name of the field covers nothing and stays on one line.
const clear = (page) => page.evaluate((tile) => {
  const box = (e) => e.getBoundingClientRect(),
    chips = document.querySelector('[data-chips=place]'),
    a = box(chips), b = box(document.querySelector(tile))
  const hidden = ['#title', '.who strong', '.card', '.filters', '.line'].filter((s) => {
    const o = box(document.querySelector(s))
    return o.width && getComputedStyle(document.querySelector(s)).visibility === 'visible' && a.left < o.right - 1 && a.right > o.left + 1 && a.top < o.bottom - 1 && a.bottom > o.top + 1
  })
  if (b.height > 40 || b.left < a.left || b.right > a.right) hidden.push('chip')
  return hidden
}, tile)
for (const code of codes)
  for (const size of Object.keys(sizes)) jobs.push(async (browser) => {
    const t = await open(browser, code, size),
      { page, words } = t,
      text = words.hangar.field,
      where = code + ' ' + size,
      touch = !!sizes[size].hasTouch,
      linked = size !== 'television'
    await hangar(t)
    const press = async (selector) => {
      await page.locator(selector).first().tap()
      await t.tick()
    }
    if (touch) {
      await page.touchscreen.tap(sizes[size].viewport.width / 2, 3)
      await t.tick()
      // An aircraft thrown by hand shows the three places.
      const thrown = page.locator('.plane:has-text("Mésange")')
      await thrown.scrollIntoViewIfNeeded()
      await thrown.tap()
      await t.tick()
      assert.equal(await page.locator('[data-code=hangar-about]').count(), 0, where)
      await press(tile)
    } else await t.press('ArrowDown', 'ArrowDown', 'ArrowRight')
    assert.equal(await page.textContent('[data-chips=place] .on'), 'Vinon-sur-Verdon')
    assert.deepEqual(await fits(page), [], where)
    assert.deepEqual(await clear(page), [], where)
    if (shots) await picture(page, `${shots}/lieu-${code}-${size}.jpg`)
    if (touch) await press('[data-code=hangar-about]')
    else await t.press('ArrowUp', 'ArrowLeft', 'Enter')
    assert.equal(await title(t), 'Vinon-sur-Verdon', where)
    const all = await page.textContent('#content')
    for (const part of [text.draft.replace('{provider}', 'IGN'), text.game, place.club, text.independent, ...text.runways, text.west, text.hard, '113', '293', '159', '339', place.source])
      assert(all.includes(part), where + ' ' + part)
    assert(all.includes(code === 'en' ? '912 ft' : '278 m') || all.includes('278 m'), where)
    assert(!/undefined|NaN|\{/.test(all), where)
    assert.deepEqual(await fits(page), [], where)
    assert.equal(await page.locator('#overlay a').count(), 0)
    if (shots) await picture(page, `${shots}/fiche-terrain-${code}-${size}.jpg`)
    const names = await page.locator('#content .row').allTextContents()
    assert.equal(names.length, linked ? 2 + club.links.length : 1, where)
    if (!linked) {
      assert(all.includes(map.slice(12)) && club.links.every((url) => all.includes(url.replace(/^https:\/\/(www\.)?|\/$/g, ''))))
    }
    if (!touch) {
      const seen = new Set()
      for (let i = 0; i < 40 && seen.size < names.length; i++) {
        if (await inside(t)) seen.add(await page.getAttribute('.row.active', 'data-row'))
        await t.press('ArrowDown')
      }
      assert.equal(seen.size, names.length, where + ' ' + [...seen])
    }
    assert.deepEqual(t.asked, [], 'nothing before a click on a link')
    if (linked && code === 'fr') for (const [i, url] of [map, ...club.links].entries()) {
      const line = page.locator('#content [data-row="' + i + '"]')
      await line.evaluate((e) => e.scrollIntoView({ block: 'center' }))
      await page.mouse.move(5, 5)
      await page.mouse.move(9, 9)
      const [tab] = await Promise.all([t.context.waitForEvent('page'), (touch ? line.tap() : line.click()).then(() => t.tick())])
      await tab.waitForLoadState()
      assert.equal(tab.url(), url)
      assert.equal(await tab.evaluate(() => window.opener), null)
      await tab.close()
    }
    if (touch) await press('#navBack')
    else await t.press('Escape')
    assert.equal(await title(t), words.hangar.title)
    assert.equal(await page.textContent('[data-chips=place] .on'), 'Vinon-sur-Verdon')
    // The sheet leaves with its field.
    if (touch) await press('[data-code=hangar-place-0]')
    else await t.press('ArrowDown', 'ArrowLeft')
    assert.equal(await page.locator('[data-code=hangar-about]').count(), 0, where)
    await t.context.close()
  })
// A transmitter alone reaches the sheet and comes back.
jobs.push(async (browser) => {
  const t = await open(browser, 'fr', 'television')
  await hangar(t)
  const channel = (index) => ({ index, low: -1, high: 1, center: 0 })
  await t.page.evaluate((map) => {
    window.pads = [{ index: 0, id: 'transmitter', connected: true, axes: [0, 0, 0, -1, -1, -1, -1, 0], buttons: [], mapping: '' }]
    localStorage.setItem('volrc.radio.transmitter', JSON.stringify({ type: 'rc', mode: 1, map, bindings: {}, speed: 0.56, dead: 0.12, expo: 0, centerDead: 0.02 }))
  }, { aileron: channel(0), elevator: channel(1), rudder: channel(2), throttle: channel(4) })
  await t.tick(10)
  const move = async (axis, value) => {
    await t.page.evaluate(([a, v]) => (window.pads[0].axes[a] = v), [axis, value])
    await t.tick(4)
    await t.page.evaluate((a) => (window.pads[0].axes[a] = 0), axis)
    await t.tick(4)
  }
  if ((await title(t)) !== t.words.hangar.title) await t.press('KeyO')
  const on = (selector) => t.page.locator(selector).count()
  for (let i = 0; i < 5 && !(await on('[data-chips=place].active')); i++) await move(1, 1)
  for (let i = 0; i < 4 && !(await on(tile + '.on')); i++) await move(0, 1)
  await move(1, -1)
  for (let i = 0; i < 8 && !(await on('.actions .about.on')); i++) await move(0, 1)
  await move(2, 1)
  assert.equal(await title(t), 'Vinon-sur-Verdon')
  for (let i = 0; i < 20 && !(await inside(t)); i++) await move(1, 1)
  assert(await inside(t), 'the transmitter must scroll the return row into view')
  assert.equal(await t.page.locator('.row').count(), 1)
  await move(2, 1)
  assert.equal(await title(t), t.words.hangar.title)
  assert.deepEqual(t.asked, [])
  await t.context.close()
})
const only = process.env.ONLY
if (only) jobs.splice(0, jobs.length, ...jobs.filter((_, i) => only.split(',').includes(String(i))))
try {
  await Promise.all([1, 2, 3].map(async () => {
    const browser = await chromium.launch({
      ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' }),
      args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-background-networking', '--disable-component-update', '--disable-sync'],
    })
    browsers.push(browser)
    while (jobs.length) await jobs.shift()(browser)
  }))
  assert.deepEqual(errors, [])
  console.log('Sheet of a club field, keyboard, remote, transmitter, finger, ' + codes.length + ' languages OK')
} finally {
  await Promise.all(browsers.map((browser) => browser.close()))
  server.close()
  server.closeAllConnections()
}

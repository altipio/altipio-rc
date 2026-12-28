// The square after the last aircraft and its two pages: keyboard, remote control, transmitter
// alone, finger, light page, every language. Nothing leaves before a click. SHOTS=folder.
import { chromium } from 'playwright-core'
import { once } from 'node:events'
import { readFileSync, readdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import { serve } from '../server.mjs'
import { picture, stepped, undrawn } from './stepped.mjs'
import { readCatalog } from '../catalog.mjs'
import { codes } from '../src/i18n/languages.js'
import { kinds, sheet } from '../src/contribute.js'
import { site } from '../share.mjs'

const { bugs, funding, contact } = JSON.parse(readFileSync('package.json', 'utf8'))
const models = readdirSync('avions').map((f) => JSON.parse(readFileSync('avions/' + f, 'utf8')))
const shots = process.env.SHOTS
// The forms exist under the names the links use, and take no required personal data.
for (const kind of kinds) {
  const form = readFileSync('.github/ISSUE_TEMPLATE/' + kind + '.yml', 'utf8')
  assert(/^name: .+\ndescription: .+\ntitle: .+\nbody:\n/m.test(form) && !/assignees/.test(form), kind)
}
assert(!contact || /^[^@\s]+@[^@\s]+$/.test(contact))
for (const { contributed } of models) assert(contributed === undefined || contributed === true)

const server = serve(0)
await once(server, 'listening')
const origin = 'http://localhost:' + server.address().port
const browsers = [],
  errors = []
const sizes = {
  computer: { viewport: { width: 1440, height: 900 } },
  television: { viewport: { width: 960, height: 540 }, userAgent: 'Android TV' },
  phone: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, userAgent: 'Android Mobile' },
  landscape: { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, userAgent: 'Android Mobile' },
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
    for (const e of document.querySelectorAll('#overlay:not([hidden]) :is(.row, .dossier, .dossier *, .card, .who, .plane b, .actions span, #footer), .guidePage *')) {
      const b = e.getBoundingClientRect()
      if (b.width && ((!e.closest('.line') && (b.left < -1 || b.right > innerWidth + 1)) || (e.clientWidth && getComputedStyle(e).display !== 'inline' && e.scrollWidth > e.clientWidth + 1)))
        wrong.push((e.className || e.tagName) + ' ' + e.textContent.slice(0, 40))
    }
    return wrong
  })
const inside = (t) =>
  t.page.evaluate(() => {
    const row = document.querySelector('.row.active').getBoundingClientRect()
    return row.top >= -1 && row.bottom <= innerHeight + 1
  })
const jobs = []
for (const code of codes)
  for (const size of Object.keys(sizes)) jobs.push(async (browser) => {
    const t = await open(browser, code, size),
      { page, words } = t,
      text = words.contribute,
      where = code + ' ' + size,
      touch = !!sizes[size].hasTouch,
      linked = size !== 'television'
    await hangar(t)
    if (touch) {
      await page.touchscreen.tap(sizes[size].viewport.width / 2, 3)
      await t.tick()
    }
    const press = async (selector) => {
      await page.locator(selector).first().tap()
      await t.tick()
    }
    // Same size as an aircraft, after the last of them, whatever the filters.
    const tiles = await page.locator('.line .plane').evaluateAll((all) => all.map((e) => [e.offsetWidth, e.offsetHeight].join()))
    assert.equal(tiles.length, models.length + 1)
    assert.equal(new Set(tiles).size, 1, where + tiles)
    assert.equal(await page.locator('.gift').count(), models.filter((m) => m.contributed).length)
    assert.equal(await page.getAttribute('.gift', 'aria-label'), text.mark)
    if (shots) {
      // One of the contributed aircraft, with its mark.
      if (touch) await page.locator('.plane:has(.gift)').first().scrollIntoViewIfNeeded().then(() => press('.plane:has(.gift)'))
      else for (let i = 0; i < 20 && !(await page.locator('.who .contributed').count()); i++) await t.press('ArrowRight')
      assert.equal(await page.textContent('.who .contributed'), text.mark)
      await picture(page, `${shots}/fiche-${code}-${size}.jpg`)
    }
    if (touch) {
      await page.locator('.plane.add').scrollIntoViewIfNeeded()
      await press('.plane.add')
    } else for (let i = 0; i < 20 && !(await page.locator('.plane.add.on').count()); i++) await t.press('ArrowRight')
    assert.equal(await page.textContent('.who strong'), text.tileTitle)
    assert.deepEqual(await fits(page), [], where)
    if (shots) await picture(page, `${shots}/plus-${code}-${size}.jpg`)
    for (const kind of kinds) {
      if (touch) await press('[data-code="hangar-' + kind + '"]')
      else if (kind === 'aircraft') await t.press('Enter')
      else await t.press('ArrowRight', 'Enter')
      assert.equal(await title(t), text.pages[kind].title, where)
      assert((await page.textContent('#content')).includes(text.pages[kind].support))
      assert((await page.textContent('#content')).includes(text.supportText))
      assert.deepEqual(await fits(page), [], where + ' ' + kind)
      if (shots) await picture(page, `${shots}/${kind}-${code}-${size}.jpg`)
      const names = await page.locator('#content .row').evaluateAll((all) => all.map((e) => e.firstChild.textContent))
      if (linked) {
        assert(names.includes(text.form) && names.includes(text.copy) && names.filter((n) => n === words.ui.support).length === funding.length)
      } else {
        assert.equal(names.length, 2, 'a television opens nothing')
        const all = await page.textContent('#content')
        assert(all.includes(site.slice(8) + '?contribute=' + kind) && funding.every((url) => all.includes(url.replace(/^https:\/\/(www\.)?/, ''))))
      }
      if (!touch) {
        // The arrows read the whole text and reach every row, always on screen when it is chosen.
        const seen = new Set()
        for (let i = 0; i < 60 && seen.size < names.length; i++) {
          await t.press('ArrowDown')
          if (await inside(t)) seen.add(await page.getAttribute('.row.active', 'data-row'))
        }
        assert.equal(seen.size, names.length, where + ' ' + [...seen])
        if (shots && kind === 'aircraft') await picture(page, `${shots}/bas-${code}-${size}.jpg`)
        for (let i = 0; i < 40; i++) await t.press('ArrowUp')
        assert.equal(await page.evaluate(() => Math.max(document.querySelector('article').scrollTop, document.querySelector('#content').scrollTop)), 0, where)
      }
      if (linked) {
        const at = names.indexOf(text.copy)
        const go = async (i) => {
          await page.locator('[data-row="' + i + '"]').evaluate((e) => e.scrollIntoView({ block: 'center' }))
          if (touch) return press('[data-row="' + i + '"]')
          await page.mouse.move(5, 5)
          await page.mouse.move(9, 9)
          await page.click('[data-row="' + i + '"]')
          await t.tick()
        }
        await go(at)
        // The pictures are stepped by hand here, so Playwright cannot wait on them.
        for (let i = 0; i < 40 && !(await page.textContent('footer')).includes(text.copied); i++) await t.tick(1)
        assert((await page.textContent('footer')).includes(text.copied), where + ' not copied')
        assert.equal(await page.evaluate(() => navigator.clipboard.readText()), sheet(text, kind))
        assert.deepEqual(t.asked, [], 'nothing before a click on a link')
        if (code === 'fr') {
          const [tab] = await Promise.all([t.context.waitForEvent('page'), go(0)])
          await tab.waitForLoadState()
          assert.equal(tab.url(), bugs + '/new?template=' + kind + '.yml')
          assert.equal(await tab.evaluate(() => window.opener), null)
          await tab.close()
          t.asked.length = 0
        }
      }
      if (touch) await press('#navBack')
      else await t.press('Escape')
      assert.equal(await title(t), words.hangar.title)
      assert.equal(await page.locator('.plane.add.on').count(), 1, 'back on the square')
      if (!touch) assert.equal(await page.locator('.actions .on').count(), 1)
    }
    // Leaving the square gives the aircraft back.
    if (!touch) {
      await t.press('ArrowUp', 'ArrowRight')
      assert.equal(await page.locator('.hangar .fly').count(), 1)
    }
    assert.deepEqual(t.asked, [])
    await t.context.close()
  })
// A transmitter alone reaches the square and its page.
jobs.push(async (browser) => {
  const t = await open(browser, 'fr', 'television'),
    text = t.words.contribute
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
  for (let i = 0; i < 20 && !(await t.page.locator('.plane.add.on').count()); i++) await move(0, 1)
  await move(2, 1)
  assert.equal(await title(t), text.pages.aircraft.title)
  for (let i = 0; i < 40 && !(await t.page.textContent('.row.active')).startsWith(text.pages.field.title); i++) await move(1, 1)
  for (let i = 0; i < 9 && !(await inside(t)); i++) await move(1, 1)
  await move(2, 1)
  assert.equal(await title(t), text.pages.field.title)
  await t.context.close()
})
// The light page, with its own address, without the game.
for (const code of codes)
  for (const size of ['computer', 'phone']) jobs.push(async (browser) => {
    const t = await open(browser, code, size),
      { page, words } = t,
      text = words.contribute
    for (const kind of kinds) {
      await page.goto(origin + '/?contribute=' + kind + '&lang=' + code)
      await page.waitForSelector('.guidePage h1')
      assert.equal(await page.textContent('h1'), text.pages[kind].title)
      assert.deepEqual(await fits(page), [], code)
      const links = await page.locator('a[target=_blank]').evaluateAll((all) => all.map((a) => [a.href, a.rel].join()))
      assert.deepEqual(links, [bugs + '/new?template=' + kind + '.yml', ...funding].map((url) => url + ',noopener noreferrer'))
      await page.click('.choices button')
      await page.waitForFunction((x) => document.querySelector('.choices button').textContent.includes(x), text.copied)
      assert.equal(await page.evaluate(() => navigator.clipboard.readText()), sheet(text, kind))
      if (shots) await page.screenshot({ path: `${shots}/page-${kind}-${code}-${size}.png`, fullPage: true })
    }
    assert.equal(await page.evaluate(() => [...document.scripts].some((s) => /volrc/.test(s.src))), false)
    await page.locator('.choices a', { hasText: text.pages.aircraft.title }).click()
    await page.waitForFunction((x) => document.querySelector('h1')?.textContent === x, text.pages.aircraft.title)
    assert.deepEqual(t.asked, [])
    await t.context.close()
  })
const only = process.env.ONLY
if (only) jobs.splice(0, jobs.length, ...jobs.filter((_, i) => only.split(',').includes(String(i))))
try {
  await Promise.all([1, 2, 3, 4].map(async () => {
    const browser = await chromium.launch({
      ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' }),
      args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-background-networking', '--disable-component-update', '--disable-sync'],
    })
    browsers.push(browser)
    while (jobs.length) await jobs.shift()(browser)
  }))
  assert.deepEqual(errors, [])
  console.log('Aircraft and field pages, keyboard, remote, transmitter, finger, ' + codes.length + ' languages OK')
} finally {
  await Promise.all(browsers.map((browser) => browser.close()))
  server.close()
  server.closeAllConnections()
}

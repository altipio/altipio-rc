// The release on screen: welcome page and menu, five languages, remote and sticks, and a newer
// version waiting in the cache, which never reloads by itself. SHOTS=folder keeps pictures.
import { chromium } from 'playwright-core'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { extname } from 'node:path'
import assert from 'node:assert/strict'
import { stepped, undrawn, picture } from './stepped.mjs'
import { readCatalog } from '../catalog.mjs'
import { readReleases } from '../releases.mjs'

const [latest] = readReleases(readCatalog('fr').news)
mkdirSync('.tmp', { recursive: true })
const dir = mkdtempSync('.tmp/version-')
const www = dir + '/www'
cpSync('dist', www, { recursive: true })
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp', '.webmanifest': 'application/manifest+json' }
let down = false
const server = createServer((req, res) => {
  if (down) return req.socket.destroy()
  const file = req.url.split('?')[0].slice(1) || 'index.html'
  try {
    const data = readFileSync(www + '/' + file)
    res.writeHead(200, { 'Content-Type': (mime[extname(file)] || 'text/plain') + '; charset=utf-8' })
    res.end(data)
  } catch {
    res.writeHead(404)
    res.end()
  }
}).listen(0, 'localhost')
await once(server, 'listening')
const url = 'http://localhost:' + server.address().port + '/'
const browser = await chromium.launch({
  ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' }),
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-background-networking', '--disable-component-update', '--disable-sync'],
})
const errors = []
const sizes = {
  390: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, userAgent: 'Android Mobile' },
  1440: { viewport: { width: 1440, height: 900 } },
  1920: { viewport: { width: 1920, height: 1080 }, userAgent: 'Android TV' },
}
async function open(locale, size = 1440, options = {}) {
  const context = await browser.newContext({ locale, serviceWorkers: 'block', ...sizes[size], ...options })
  const page = await context.newPage()
  page.setDefaultTimeout(60000)
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(undrawn)
  await page.addInitScript(stepped)
  await page.goto(url)
  await page.waitForSelector('#version:not(:empty)')
  return { context, page }
}
const shot = async (page, name) => {
  if (!process.env.SHOTS) return
  const path = process.env.SHOTS + '/' + name + '.jpg'
  // The welcome page has no picture to draw yet.
  if (await page.$('#welcome')) await page.screenshot({ path, quality: 88 })
  else await picture(page, path)
}
const focus = (page) => page.evaluate(() => document.activeElement.id)
// Keys of a remote control, with the name only.
const key = (page, key) =>
  page.evaluate((key) => {
    document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
    document.activeElement.dispatchEvent(new KeyboardEvent('keyup', { key, bubbles: true }))
    // The welcome page has no loop to step.
    if (!document.getElementById('welcome')) window.advance(2)
  }, key)
const active = (page) => page.textContent('.row.active')
async function start(page) {
  await page.evaluate(() => document.getElementById('fly').click())
  await page.waitForSelector('body:not(.boot)', { state: 'attached' })
  await page.evaluate(() => window.advance(2))
  // The first visit asks where the throttle is.
  if (await page.isVisible('#overlay')) await key(page, 'Enter')
  assert(await page.isHidden('#overlay'))
}

try {
  // The date in the language and the order of the player.
  for (const [locale, code, date] of [
    ['fr-FR', 'fr', /28 décembre 2026/],
    ['en-GB', 'en', /28 December 2026/],
    ['en-US', 'en', /December 28, 2026/],
    ['de-DE', 'de', /28\. Dezember 2026/],
    ['es-ES', 'es', /28 de diciembre de 2026/],
    ['it-IT', 'it', /28 dicembre 2026/],
  ]) {
    const { context, page } = await open(locale)
    const words = readCatalog(code)
    const line = await page.textContent('#version')
    assert.equal(latest.date, '2026-12-28', 'update the dates of this test with a new release')
    assert(line.startsWith(words.ui.version + latest.version + ' · '), line)
    assert.match(line, date)
    await page.click('#version')
    const text = await page.textContent('#newsText')
    for (const note of Object.values(words.news).flat()) assert(text.includes(note), code + ' ' + note)
    assert.match(text, new RegExp(words.ui.build + '[0-9a-f]{12}'))
    assert.equal(await page.textContent('#newsTitle'), words.ui.news)
    await page.keyboard.press('Escape')
    assert(await page.isHidden('#news'))
    assert.equal(await focus(page), 'version')
    await context.close()
  }

  for (const size of [390, 1440, 1920]) {
    const { context, page } = await open('fr-FR', size)
    const fits = () =>
      page.evaluate(() => {
        const b = document.getElementById('version').getBoundingClientRect()
        return b.top >= 0 && b.bottom <= innerHeight && b.left >= 0 && b.right <= innerWidth
      })
    assert(await fits(), 'welcome ' + size)
    await shot(page, size + '-accueil')
    await page.click('#version')
    await shot(page, size + '-nouveautes')
    await page.click('#newsClose')
    if (size === 390) {
      // A telephone, by touch only.
      await page.tap('#fly')
      await page.waitForSelector('body:not(.boot)', { state: 'attached' })
      await page.evaluate(() => window.advance(2))
      const tap = async (selector) => {
        await page.locator(selector).first().tap()
        await page.evaluate(() => window.advance(2))
      }
      if (await page.isVisible('#overlay')) await tap('[data-row="0"]')
      // Held upright, the flight shows its own way back to the menu.
      await tap((await page.isVisible('#rotate')) ? '#rotate [data-code="Escape"]' : '#flightbar [data-code="Escape"]')
      await page.locator('.row.release').scrollIntoViewIfNeeded()
      await shot(page, size + '-menu')
      await tap('.row.release')
      assert.equal(await page.textContent('#title'), readCatalog('fr').ui.news)
      await shot(page, size + '-menu-nouveautes')
      await tap('#navBack')
      assert((await active(page)).includes(latest.version), 'back on the version line')
    } else {
      await start(page)
      await key(page, 'Escape')
      // One step up from the first line reaches the last one.
      await key(page, 'ArrowUp')
      assert((await active(page)).includes(latest.version), await active(page))
      await shot(page, size + '-menu')
      await key(page, 'Enter')
      assert.equal(await page.textContent('#title'), readCatalog('fr').ui.news)
      await shot(page, size + '-menu-nouveautes')
      await key(page, size === 1920 ? 'GoBack' : 'Escape')
      assert((await active(page)).includes(latest.version), 'back on the version line')
    }
    await context.close()
  }

  // A television remote on the welcome page.
  {
    const { context, page } = await open('fr-FR', 1920)
    await key(page, 'ArrowUp')
    assert.equal(await focus(page), 'support')
    await key(page, 'ArrowUp')
    assert.equal(await focus(page), 'share')
    await key(page, 'ArrowUp')
    assert.equal(await focus(page), 'version')
    await key(page, 'Enter')
    assert(await page.isVisible('#news'))
    await key(page, 'ArrowDown')
    await key(page, 'GoBack')
    assert(await page.isHidden('#news'))
    assert(await page.isVisible('#welcome'))
    await context.close()
  }

  // The sticks of a transmitter alone: a movement goes on, stillness opens, a movement closes.
  {
    const { context, page } = await open('fr-FR', 1920)
    await page.evaluate(() => window.pads.push({ index: 0, id: 'Radio', connected: true, mapping: '', axes: [0, 0, -1, 0], buttons: [] }))
    const flick = async () => {
      for (const v of [0.9, 0]) {
        await page.evaluate((v) => (window.pads[0].axes[1] = v), v)
        await page.waitForTimeout(250)
      }
    }
    await page.waitForTimeout(300)
    // The throttle down has already shown the radio: three movements lead to the version.
    for (let i = 0; i < 3; i++) await flick()
    assert.equal(await focus(page), 'version')
    await page.waitForSelector('#news', { state: 'visible', timeout: 10000 })
    await page.waitForTimeout(6000)
    assert(await page.isVisible('#news'), 'reading is never hurried')
    await flick()
    assert(await page.isHidden('#news'))
    await page.waitForTimeout(6000)
    assert(await page.isVisible('#welcome'), 'nothing starts by itself afterwards')
    await context.close()
  }

  // A newer version stored behind the one in use.
  {
    const { ui } = readCatalog('fr')
    const context = await browser.newContext({ locale: 'fr-FR', ...sizes[1440] })
    await context.addInitScript(undrawn)
    await context.addInitScript(stepped)
    let current = readFileSync(www + '/index.html', 'utf8').match(/name="version" content="(\w+)"/)[1]
    const publish = (next) => {
      for (const file of ['index.html', 'sw.js'])
        writeFileSync(www + '/' + file, readFileSync(www + '/' + file, 'utf8').replaceAll(current, next))
      current = next
    }
    const page = await context.newPage()
    page.setDefaultTimeout(60000)
    page.on('pageerror', (e) => errors.push(e.message))
    await page.goto(url)
    await page.waitForFunction(() => navigator.serviceWorker.controller, null, { polling: 100 })
    assert(await page.isHidden('#update'))
    const look = () => page.evaluate(async () => (await (await navigator.serviceWorker.ready).update()) && 0)
    const waiting = () =>
      page.waitForFunction(async () => !!(await navigator.serviceWorker.ready).waiting, null, { polling: 100 })
    const version = () => page.getAttribute('meta[name=version]', 'content')

    const first = current
    publish('aaaaaaaaaaaa')
    await page.evaluate(() => (window.untouched = true))
    await look()
    await page.waitForSelector('#update', { state: 'visible' })
    assert.equal(await page.textContent('#update'), ui.newVersion)
    assert.equal(await page.evaluate(() => window.untouched), true)
    assert.equal(await version(), first)
    await shot(page, '1440-accueil-nouvelle-version')
    // Without a network the stored version still comes in.
    down = true
    await Promise.all([page.waitForNavigation(), page.click('#update')])
    await page.waitForSelector('#version:not(:empty)')
    assert.equal(await version(), 'aaaaaaaaaaaa')
    assert(await page.isHidden('#update'))
    down = false

    await start(page)
    await page.evaluate(() => (window.untouched = true))
    publish('bbbbbbbbbbbb')
    await look()
    await waiting()
    // In the air, on final approach.
    await key(page, 'g')
    await key(page, 'Escape')
    await page.waitForFunction((text) => document.getElementById('content').textContent.includes(text), ui.newVersionLater, { polling: 100 })
    await key(page, 'ArrowUp')
    assert((await active(page)).includes(ui.newVersionLater))
    await key(page, 'Enter')
    await page.waitForTimeout(1500)
    assert.equal(await page.evaluate(() => window.untouched), true, 'no reload in flight')
    await shot(page, '1440-menu-en-vol')
    // Placed again on the runway, the reload is offered.
    await key(page, 'Escape')
    await key(page, 'r')
    await key(page, 'Escape')
    await key(page, 'ArrowUp')
    assert((await active(page)).includes(ui.newVersion), await active(page))
    await shot(page, '1440-menu-nouvelle-version')

    // With a second tab open, the waiting version is not forced on it.
    const other = await context.newPage()
    await other.goto(url + 'LICENSE')
    await page.evaluate(async () => (await navigator.serviceWorker.ready).waiting.postMessage('activate'))
    await page.waitForTimeout(1000)
    assert(await page.evaluate(async () => !!(await navigator.serviceWorker.ready).waiting))
    await other.close()
    down = true
    await Promise.all([page.waitForNavigation(), key(page, 'Enter').catch(() => {})])
    await page.waitForFunction(() => document.querySelector('meta[name=version]')?.content === 'bbbbbbbbbbbb', null, { polling: 100 })
    await context.close()
  }
  assert.deepEqual(errors, [])
  console.log('Version line, notes, remote, sticks and waiting version OK')
} finally {
  await browser.close()
  server.close()
  server.closeAllConnections()
  if (!process.env.KEEP_TEST_OUTPUT) rmSync(dir, { recursive: true, force: true })
}

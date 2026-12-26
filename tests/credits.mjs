// The support line and the names in the credits: keyboard, mouse, touch and remote, five
// languages. The names are made up here, in a separate build. SHOTS=folder keeps pictures.
import { chromium } from 'playwright-core'
import { execFileSync } from 'node:child_process'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { extname } from 'node:path'
import assert from 'node:assert/strict'
import { stepped, undrawn, picture } from './stepped.mjs'
import { readCatalog } from '../catalog.mjs'
import { codes } from '../src/i18n/languages.js'

const address = 'tipeee.com/altipio'
const names = ['Autogyro', 'Red <b>Wing</b>', 'zephyr']
mkdirSync('.tmp', { recursive: true })
const dir = mkdtempSync('.tmp/credits-')
const real = JSON.parse(readFileSync('supporters.json', 'utf8')).thanks
const made = (file, supporters, thanks = real) => {
  writeFileSync(dir + '/' + file + '.json', JSON.stringify({ supporters, thanks }))
  execFileSync(process.execPath, ['build.mjs'], {
    env: { ...process.env, SUPPORTERS: dir + '/' + file + '.json', BUILD_DIR: dir + '/' + file },
    stdio: 'pipe',
  })
}
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp', '.webmanifest': 'application/manifest+json' }
const server = createServer((req, res) => {
  const [, folder, name] = req.url.split('?')[0].split('/')
  const file = name || 'index.html'
  try {
    const data = readFileSync(dir + '/' + folder + '/' + file)
    res.writeHead(200, { 'Content-Type': (mime[extname(file)] || 'text/plain') + '; charset=utf-8' })
    res.end(data)
  } catch {
    res.writeHead(404)
    res.end()
  }
}).listen(0, 'localhost')
await once(server, 'listening')
const errors = []
const browsers = []
const launch = async () => {
  const browser = await chromium.launch({
    ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' }),
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-background-networking', '--disable-component-update', '--disable-sync'],
  })
  browsers.push(browser)
  return browser
}
const sizes = {
  390: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, userAgent: 'Android Mobile' },
  1440: { viewport: { width: 1440, height: 900 } },
  1920: { viewport: { width: 1920, height: 1080 }, userAgent: 'Android TV' },
}
async function open(browser, folder, code, size, app) {
  const context = await browser.newContext({ locale: readCatalog(code).ui.locale, serviceWorkers: 'block', ...sizes[size] })
  // Nothing leaves this machine, not even the page that opens.
  const asked = []
  await context.route((url) => url.hostname !== 'localhost', (route) => {
    asked.push(route.request().url())
    return route.fulfill({ contentType: 'text/html', body: '<title>away</title>' })
  })
  const page = await context.newPage()
  page.setDefaultTimeout(60000)
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(undrawn)
  await page.addInitScript(stepped)
  if (app) await page.addInitScript(() => (window.VolRcNatif = { quitter() {} }))
  await page.goto('http://localhost:' + server.address().port + '/' + folder + '/')
  // The television application starts without the welcome page.
  if (!app) {
    await page.waitForSelector('#version:not(:empty)')
    assert(!(await page.textContent('body')).includes(address), 'nothing on the welcome page')
    await page.evaluate(() => document.getElementById('fly').click())
  }
  await page.waitForSelector('body:not(.boot)', { state: 'attached' })
  const tick = () => page.evaluate(() => window.advance(2))
  await tick()
  const press = async (...keys) => {
    for (const key of keys) {
      await page.keyboard.press(key)
      await tick()
    }
  }
  const tap = async (selector) => {
    await page.locator(selector).first().tap()
    await tick()
  }
  const text = (selector) => page.textContent(selector)
  const to = async (name) => {
    for (let i = 0; i < 30 && !(await text('.row.active')).startsWith(name); i++) await press('ArrowDown')
    assert((await text('.row.active')).startsWith(name), name)
  }
  return { context, page, asked, tick, press, tap, text, to }
}
// Opens the menu next to the credits.
async function extras(t, code, size) {
  const words = readCatalog(code)
  if (size === 390) {
    // The first visit asks one or two questions.
    for (let i = 0; i < 3 && (await t.page.isVisible('#overlay')); i++) await t.tap('[data-row="0"]')
    // Before the first touch nothing is drawn for a finger, a key still opens the menu.
    const door = ['#rotate [data-code="Escape"]', '#flightbar [data-code="Escape"]']
    const seen = await Promise.all(door.map((selector) => t.page.isVisible(selector)))
    if (seen.includes(true)) await t.tap(door[seen.indexOf(true)])
    else await t.press('Escape')
    await t.tap('.row:has-text("' + words.page.extras + '")')
  } else {
    for (let i = 0; i < 3 && (await t.page.isVisible('#overlay')); i++) await t.press('Enter')
    assert(!(await t.text('body')).includes(address), 'nothing in flight')
    await t.press('Escape')
    await t.to('◎ ' + words.page.extras)
    await t.press('Enter')
  }
  assert.equal(await t.text('#title'), words.page.extras)
}
const shot = async (t, name) => {
  if (process.env.SHOTS) await picture(t.page, process.env.SHOTS + '/' + name + '.jpg')
}
const fits = (t) =>
  t.page.evaluate(() => {
    const c = document.getElementById('content')
    return c.scrollWidth <= c.clientWidth + 1 && [...c.querySelectorAll('.row, .thanks li')].every((n) => n.scrollWidth <= n.clientWidth + 1)
  })
// A new tab on the page of donations, which knows nothing about the game.
async function opens(t, act) {
  const [tab] = await Promise.all([t.context.waitForEvent('page'), act()])
  await tab.waitForLoadState()
  assert.equal(tab.url(), 'https://www.' + address)
  assert.equal(await tab.evaluate(() => window.opener), null)
  assert.equal(await tab.evaluate(() => document.referrer), '')
  await tab.close()
  assert.equal(t.asked.length, 1, t.asked.join())
  t.asked.length = 0
}

try {
  made('empty', [])
  made('three', [
    { name: names[2], until: '2999-12-31' },
    { name: names[1], until: '2999-12-31' },
    { name: names[0], until: '2999-12-31' },
    { name: 'Long gone', until: '2000-01-01' },
  ])
  made('eight', ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'].map((name) => ({ name, until: '2999-12-31' })), [{ name: '<i>Kite</i>', kind: 'tester' }])
  assert.throws(() => made('wrong', [{ name: 'zephyr', until: '2999-12-31' }, { name: 'ZEPHYR ', until: '2999-12-31' }]), /already in the list/)

  // The cases do not depend on each other: three browsers share them.
  const jobs = []
  for (const folder of ['empty', 'three'])
    for (const size of [390, 1440, 1920]) jobs.push(async (browser) => {
      const { ui } = readCatalog('fr')
      const t = await open(browser, folder, 'fr', size)
      await extras(t, 'fr', size)
      if (folder === 'three') await shot(t, size + '-menu')
      if (size === 390) {
        await opens(t, () => t.tap('.row:has-text("' + ui.support + '")'))
        await t.tap('.row:has-text("' + ui.credits + '"):not(:has-text("' + ui.support + '"))')
      } else {
        await t.to(ui.support)
        if (size === 1440) {
          await opens(t, () => t.press('Enter'))
          await t.to(ui.credits)
        }
        await t.press('Enter')
      }
      assert.equal(await t.text('#title'), ui.credits)
      const content = await t.text('#content')
      assert(content.includes(address) && content.includes(ui.supportText))
      assert(await fits(t), folder + ' ' + size)
      await shot(t, size + (folder === 'empty' ? '-credits-vide' : '-credits-trois-noms'))
      assert.equal(await t.text('.thanks h2'), ui.thanks)
      const given = folder === 'three' ? names : []
      const free = t.page.locator('.thanks .free')
      assert.deepEqual(await t.page.locator('.thanks .names li').allTextContents(), given)
      assert.deepEqual(await t.page.locator('.thanks .crew li').allTextContents(), ui.crew.slice(0, 8 - given.length))
      assert.deepEqual(await free.allTextContents(), [ui.freePlace])
      assert.equal(await t.page.locator('.thanks li *').count(), 0, 'a name is never HTML')
      assert.deepEqual(await t.page.locator('.thanks .also').allTextContents(), [ui.crewText, ui.alsoThanks.project + real.map(({ name }) => name).join(', ')])
      assert.equal(await t.page.locator('#content a').count(), 0)
      if (size === 390) {
        await opens(t, () => t.tap('.row:has-text("' + ui.support + '")'))
        await opens(t, () => t.tap('.thanks .free'))
        await t.tap('#navBack')
      } else if (size === 1440) {
        assert((await t.text('.row.active')).startsWith(ui.diagnostic))
        await t.press('ArrowDown')
        assert((await t.text('.row.active')).startsWith(ui.support))
        await opens(t, () => t.press('Enter'))
        assert.equal(await t.text('#title'), ui.credits)
        await opens(t, async () => {
          await t.page.mouse.move(700, 400)
          await t.page.locator('.row', { hasText: ui.support }).click()
        })
        await opens(t, () => free.last().click())
        await t.press('ArrowDown', 'ArrowDown', 'ArrowUp', 'ArrowUp', 'ArrowUp', 'ArrowUp')
        assert((await t.text('.row.active')).startsWith(ui.diagnostic), 'back to the first line')
        await t.press('Escape')
      } else {
        // The address is there to read. The only line to choose stays the diagnostic.
        assert.equal(await t.page.locator('[data-row]').count(), 1)
        assert(!content.includes('↗'))
        await t.press('ArrowDown', 'ArrowDown', 'Enter')
        assert.equal(await t.text('#title'), ui.diagnostic)
        await t.press('Escape', 'Escape')
      }
      assert((await t.text('.row.active')).startsWith(ui.credits), 'back on the line of the credits')
      assert.equal(t.context.pages().length, 1)
      assert.deepEqual(t.asked, [])
      await t.context.close()
    })

  // The television application, even with a finger, never leaves the game.
  for (const size of [390, 1920]) jobs.push(async (browser) => {
    const { ui } = readCatalog('fr')
    const t = await open(browser, 'three', 'fr', size, true)
    await extras(t, 'fr', size)
    if (size === 390) await t.tap('.row:has-text("' + ui.support + '")')
    else {
      await t.to(ui.support)
      await t.press('Enter')
    }
    assert.equal(await t.text('#title'), ui.credits)
    if (size === 390) {
      await t.page.locator('.row', { hasText: ui.support }).tap()
      await t.page.locator('.thanks .free').first().tap()
    }
    await t.page.waitForTimeout(300)
    assert.equal(t.context.pages().length, 1)
    assert.deepEqual(t.asked, [])
    await t.context.close()
  })

  // Sticks cannot open a tab: the address to copy takes the place of a silent failure.
  jobs.push(async (browser) => {
    const { ui } = readCatalog('fr')
    const t = await open(browser, 'three', 'fr', 1440)
    await extras(t, 'fr', 1440)
    await t.to(ui.support)
    // The test tool acts as a person would, so the refusal of the browser is simulated.
    await t.page.evaluate(() => Object.defineProperty(navigator, 'userActivation', { value: { isActive: false } }))
    await t.press('Enter')
    assert((await t.text('footer')).includes(ui.supportOpen + address), await t.text('footer'))
    assert.equal(t.context.pages().length, 1)
    assert.deepEqual(t.asked, [])
    await t.press('ArrowDown')
    assert(!(await t.text('footer')).includes(address))
    await t.context.close()
  })

  // Eight names send the whole crew home, and a tester is thanked apart.
  jobs.push(async (browser) => {
    const { ui } = readCatalog('fr')
    const t = await open(browser, 'eight', 'fr', 1440)
    await extras(t, 'fr', 1440)
    await t.to(ui.credits)
    await t.press('Enter')
    assert.deepEqual(await t.page.locator('.thanks li').allTextContents(), ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'])
    assert.equal(await t.page.locator('.thanks .free').count(), 1)
    assert.deepEqual(await t.page.locator('.thanks .also').allTextContents(), [ui.alsoThanks.tester + '<i>Kite</i>'])
    await t.context.close()
  })

  // Every language, on the narrowest and the farthest screen.
  for (const code of codes)
    for (const size of [390, 1920]) jobs.push(async (browser) => {
      const { ui } = readCatalog(code)
      const t = await open(browser, 'three', code, size)
      await extras(t, code, size)
      assert(await fits(t), code + ' menu ' + size)
      const lines = await t.page.locator('.row').allTextContents()
      assert(lines.some((line) => line.startsWith(ui.support) && line.includes(address)), lines.join('|'))
      if (size === 390) await t.page.locator('.row').nth(lines.findIndex((line) => line.startsWith(ui.credits))).tap()
      else {
        await t.to(ui.credits)
        await t.press('Enter')
      }
      await t.tick()
      assert.equal(await t.text('.thanks h2'), ui.thanks)
      assert.equal(await t.text('.thanks .free'), ui.freePlace)
      assert((await t.text('#content')).includes(ui.supportText))
      assert(await fits(t), code + ' credits ' + size)
      await t.context.close()
    })
  await Promise.all([1, 2, 3].map(async () => {
    const browser = await launch()
    while (jobs.length) await jobs.shift()(browser)
  }))
  assert.deepEqual(errors, [])
  console.log('Support line, names, new tab, television and five languages OK')
} finally {
  await Promise.all(browsers.map((browser) => browser.close()))
  server.close()
  server.closeAllConnections()
  if (!process.env.KEEP_TEST_OUTPUT) rmSync(dir, { recursive: true, force: true })
}

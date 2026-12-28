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

const addresses = ['github.com/sponsors/nicolas-albert', 'tipeee.com/altipio']
const urls = ['https://github.com/sponsors/nicolas-albert', 'https://www.tipeee.com/altipio']
const both = (text) => addresses.every((address) => text.includes(address))
const names = ['Autogyro', 'Red <b>Wing</b>', 'zephyr']
mkdirSync('.tmp', { recursive: true })
const dir = mkdtempSync('.tmp/credits-')
const { thanks: real, clubs } = JSON.parse(readFileSync('supporters.json', 'utf8'))
const made = (file, supporters, thanks = real) => {
  writeFileSync(dir + '/' + file + '.json', JSON.stringify({ supporters, thanks, clubs }))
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
    assert(await page.isVisible('#support') && (await page.isHidden('#supportLinks')), 'folded on the welcome page')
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
    const flying = await t.page.innerText('body')
    assert(!addresses.some((address) => flying.includes(address)), 'nothing in flight')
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
async function opens(t, act, which = 0) {
  const [tab] = await Promise.all([t.context.waitForEvent('page'), act()])
  await tab.waitForLoadState()
  assert.equal(tab.url(), urls[which])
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

  // The cases do not depend on each other: five browsers share them.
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
      assert(both(content) && content.includes(ui.supportText))
      assert(await fits(t), folder + ' ' + size)
      await shot(t, size + (folder === 'empty' ? '-credits-vide' : '-credits-trois-noms'))
      assert.equal(await t.text('.thanks h2'), ui.thanks)
      const given = folder === 'three' ? names : []
      const free = t.page.locator('.thanks .free')
      assert.deepEqual(await t.page.locator('.thanks .names li').allTextContents(), given)
      assert.deepEqual(await t.page.locator('.thanks .crew li').allTextContents(), ui.crew.slice(0, 8 - given.length))
      assert.deepEqual(await free.allTextContents(), [ui.freePlace])
      assert.equal(await t.page.locator('.thanks li *').count(), 0, 'a name is never HTML')
      assert.deepEqual(await t.page.locator('.thanks .also').allTextContents(), [ui.crewText, ...['project', 'designer'].map((kind) => ui.alsoThanks[kind] + real.filter((entry) => entry.kind === kind).map(({ name }) => name).join(', ')), ...clubs.map(({ name }) => ui.clubText.replace('{club}', name))])
      // The pages of the club: lines to open, or only text on a television.
      for (const { name, links } of clubs) {
        assert.equal(await t.page.locator('.row', { hasText: name }).count(), size === 1920 ? 0 : links.length)
        if (size === 1920) for (const link of links) assert(content.includes(link.replace(/^https:\/\/(www\.)?|\/$/g, '')))
        else for (const [i, link] of links.entries()) {
          const row = t.page.locator('.row', { hasText: name }).nth(i)
          const [tab] = await Promise.all([t.context.waitForEvent('page'), size === 390 ? row.tap() : t.page.mouse.move(700, 400).then(() => t.page.mouse.move(705, 400)).then(() => row.click())])
          await tab.waitForLoadState()
          assert.equal(tab.url(), link)
          assert.equal(await tab.evaluate(() => window.opener), null)
          await tab.close()
          assert.deepEqual(t.asked.splice(0).length, 1)
        }
      }
      if (size === 1440) await t.press('ArrowUp', 'ArrowUp', 'ArrowUp', 'ArrowUp', 'ArrowUp', 'ArrowUp')
      assert.equal(await t.page.locator('#content a').count(), 0)
      if (size === 390) {
        await opens(t, () => t.tap('.row:has-text("' + ui.support + '")'))
        await opens(t, () => t.tap('.row:has-text("' + addresses[1] + '")'), 1)
        await opens(t, () => t.tap('.thanks .free'))
        await t.tap('#navBack')
      } else if (size === 1440) {
        assert((await t.text('.row.active')).startsWith(ui.diagnostic))
        await t.press('ArrowDown')
        assert((await t.text('.row.active')).startsWith(ui.support))
        await opens(t, () => t.press('Enter'))
        await t.press('ArrowDown')
        await opens(t, () => t.press('Enter'), 1)
        assert.equal(await t.text('#title'), ui.credits)
        await opens(t, async () => {
          await t.page.mouse.move(700, 400)
          await t.page.locator('.row', { hasText: ui.support }).first().click()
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
      await t.page.locator('.row', { hasText: ui.support }).first().tap()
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
    assert((await t.text('footer')).includes(ui.supportOpen + addresses[0]), await t.text('footer'))
    assert.equal(t.context.pages().length, 1)
    assert.deepEqual(t.asked, [])
    await t.press('ArrowDown')
    assert(!(await t.text('footer')).includes(ui.supportOpen))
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
    assert.deepEqual(await t.page.locator('.thanks .also').allTextContents(), [ui.alsoThanks.tester + '<i>Kite</i>', ...clubs.map(({ name }) => ui.clubText.replace('{club}', name))])
    await t.context.close()
  })

  // The welcome page: a button that only the player unfolds, two plain links, five languages.
  const phones = { portrait: { width: 390, height: 844 }, landscape: { width: 844, height: 390 }, small: { width: 320, height: 568 } }
  for (const code of codes)
    for (const size of ['portrait', 'landscape', 'small', 1440, 1920]) jobs.push(async (browser) => {
      const phone = phones[size]
      const context = await browser.newContext({ locale: readCatalog(code).ui.locale, serviceWorkers: 'block', ...sizes[phone ? 390 : size], ...(phone && { viewport: phone }) })
      const asked = []
      await context.route((url) => url.hostname !== 'localhost', (route) => {
        asked.push(route.request().url())
        return route.fulfill({ contentType: 'text/html', body: '<title>away</title>' })
      })
      const page = await context.newPage()
      page.on('pageerror', (e) => errors.push(e.message))
      await page.goto('http://localhost:' + server.address().port + '/three/')
      await page.waitForFunction(() => document.activeElement?.id === 'fly')
      const open = () => page.isVisible('#supportLinks'),
        focus = () => page.evaluate(() => document.activeElement.id),
        t = { context, page, asked }
      // Whole on the screen and clear of the rest of the page, folded or not.
      const clear = () =>
        page.evaluate(() => {
          const box = (s) => document.querySelector(s).getBoundingClientRect(),
            apart = (a, b) => a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top
          const button = box('#support'),
            list = box('#supportLinks')
          return [button, list].every((b) => b.left >= 0 && b.right <= innerWidth && b.bottom <= innerHeight) && button.height >= 40 &&
            ['#guide', '#fly', '#choose', '#watch', 'h1', '.kicker'].every((s) => apart(button, box(s))) &&
            (!list.height || ['#fly', '#choose', '#watch'].every((s) => apart(list, box(s))))
        })
      assert(!(await open()) && (await clear()), code + ' ' + size + ' folded')
      const text = await page.textContent('#support')
      assert(text.includes('♥') && text.includes(readCatalog(code).ui.supportShort))
      if (phone) await page.locator('#support').tap()
      else {
        await page.keyboard.press('ArrowUp')
        assert.equal(await focus(), 'support')
        await page.keyboard.press('Enter')
      }
      assert(await open())
      assert(await clear(), code + ' ' + size + ' unfolded')
      assert(both(await page.innerText('#supportLinks')))
      if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '/soutenir-' + code + '-' + size + '.jpg', type: 'jpeg', quality: 88 })
      if (size === 1920) assert.equal(await page.locator('#supportLinks a').count(), 0, 'only text on a television')
      else {
        assert.deepEqual(await page.locator('#supportLinks a').evaluateAll((all) => all.map((a) => [a.href, a.target, a.rel].join())), urls.map((url) => url + ',_blank,noopener noreferrer'))
        for (const i of [0, 1]) {
          if (!phone) await page.keyboard.press('ArrowDown')
          await opens(t, () => (phone ? page.locator('#supportLinks a').nth(i).tap() : page.keyboard.press('Enter')), i)
        }
      }
      if (phone) await page.touchscreen.tap(phone.width / 2, phone.height - 6)
      else if (size === 1440) await page.keyboard.press('Escape')
      else await page.evaluate(() => document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'GoBack', bubbles: true, cancelable: true })))
      assert(!(await open()), code + ' ' + size + ' closed')
      assert(await page.isVisible('#support'))
      if (!phone) assert.equal(await focus(), 'support')
      if (size === 1440) {
        await page.click('#support')
        assert(await open())
        await page.mouse.click(500, 880)
        assert(!(await open()), 'closed by a click beside')
      }
      assert.deepEqual(asked, [])
      await context.close()
    })
  // The sticks of a transmitter reach the button. Stillness does not press it, a button does.
  jobs.push(async (browser) => {
    const context = await browser.newContext({ locale: 'fr-FR', serviceWorkers: 'block', ...sizes[1440] })
    const page = await context.newPage()
    page.on('pageerror', (e) => errors.push(e.message))
    await page.addInitScript(() => {
      window.pad = { index: 0, id: 'Radio', mapping: '', axes: [0, 0, 0, 0, 0, 0], buttons: [{ pressed: false }] }
      navigator.getGamepads = () => [window.pad]
    })
    await page.goto('http://localhost:' + server.address().port + '/three/')
    await page.waitForFunction(() => document.activeElement?.id === 'fly')
    await page.waitForTimeout(250)
    const move = async (value) => {
      await page.evaluate((v) => (window.pad.axes[0] = v), value)
      await page.waitForTimeout(250)
    }
    for (let i = 0; i < 7 && (await page.evaluate(() => document.activeElement.id)) !== 'support'; i++) {
      await move(1)
      await move(0)
    }
    assert.equal(await page.evaluate(() => document.activeElement.id), 'support')
    await page.waitForTimeout(6500)
    assert(await page.isVisible('#welcome') && (await page.isHidden('#supportLinks')), 'nothing by itself')
    await page.evaluate(() => (window.pad.buttons[0].pressed = true))
    await page.waitForSelector('#supportLinks:visible')
    await context.close()
  })

  // Every language, on the narrowest and the farthest screen.
  for (const code of codes)
    for (const size of [390, 1920]) jobs.push(async (browser) => {
      const { ui } = readCatalog(code)
      const t = await open(browser, 'three', code, size)
      await extras(t, code, size)
      assert(await fits(t), code + ' menu ' + size)
      const lines = await t.page.locator('.row').allTextContents()
      assert(size === 390 ? addresses.every((address) => lines.some((line) => line.startsWith(ui.support) && line.includes(address))) : lines.some((line) => line.startsWith(ui.support) && line.includes('GitHub Sponsors · Tipeee')), lines.join('|'))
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
  await Promise.all([1, 2, 3, 4, 5].map(async () => {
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

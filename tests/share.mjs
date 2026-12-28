// The share button of the start screen and the line of the menu: phone, computer, television and
// application, five languages, without network. SHOTS=folder keeps pictures.
import { chromium } from 'playwright-core'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { serve } from '../server.mjs'
import { stepped, undrawn, picture } from './stepped.mjs'
import { readCatalog } from '../catalog.mjs'
import { codes } from '../src/i18n/languages.js'
import { networks, site } from '../share.mjs'
import { downward, shareLinks } from '../src/share.js'

const address = site.slice(8, -1),
  shots = process.env.SHOTS
const phone = { hasTouch: true, isMobile: true, userAgent: 'Android Mobile' }
const sizes = {
  portrait: { ...phone, viewport: { width: 390, height: 844 } },
  landscape: { ...phone, viewport: { width: 844, height: 390 } },
  small: { ...phone, viewport: { width: 320, height: 568 } },
  computer: { viewport: { width: 1440, height: 900 } },
  television: { viewport: { width: 1920, height: 1080 }, userAgent: 'Android TV' },
}
const server = serve(0)
await once(server, 'listening')
const origin = 'http://localhost:' + server.address().port
const browsers = [],
  errors = []
// `sheet`: the system has a sharing sheet, that answers this way.
async function open(browser, code, size, { sheet, app } = {}) {
  const context = await browser.newContext({ locale: readCatalog(code).ui.locale, serviceWorkers: 'block', ...sizes[size] })
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin })
  const asked = []
  await context.route((url) => url.hostname !== 'localhost', (route) => {
    asked.push(route.request().url())
    return route.fulfill({ contentType: 'text/html', body: '<title>away</title>' })
  })
  const page = await context.newPage()
  page.setDefaultTimeout(45000)
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(([sheet, app]) => {
    window.sent = []
    const share = sheet && (async (data) => {
      window.sent.push(data)
      if (sheet !== 'done') throw new DOMException('no', sheet)
    })
    Object.defineProperty(navigator, 'share', { value: share || undefined })
    if (app) window.VolRcNatif = { quitter() {} }
  }, [sheet, app])
  return { context, page, asked, words: readCatalog(code) }
}
const welcome = async (t) => {
  // Never the address on screen, even with a parameter.
  await t.page.goto(origin + '/?ami=1')
  await t.page.waitForFunction(() => document.activeElement?.id === 'fly')
}
const sent = (t) => t.page.evaluate(() => window.sent)
const card = ({ words }) => ({ title: words.name || 'Altipio RC', text: words.ui.shareText, url: site })
const pasted = (page) => page.evaluate(() => navigator.clipboard.readText())
// Buttons apart from the title, list whole on the screen.
const clear = (page) =>
  page.evaluate(() => {
    const box = (s) => document.querySelector(s).getBoundingClientRect(),
      apart = (a, b) => a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top
    const buttons = ['#guide', '#share', '#support'].map(box),
      list = box('#shareLinks'),
      wrong = []
    buttons.forEach((a, i) => {
      if (a.left < 0 || a.right > innerWidth || a.height < 38) wrong.push('button ' + i + ' ' + [a.left, a.right, a.height])
      for (const s of ['h1', '.kicker', '#fly']) if (!apart(a, box(s))) wrong.push(i + ' on ' + s)
      for (const b of buttons.slice(i + 1)) if (!apart(a, b)) wrong.push('buttons')
    })
    if (Math.abs(buttons[0].top - buttons[2].top) > 1) wrong.push('two lines')
    if (list.height && (list.left < 0 || list.right > innerWidth || list.bottom > innerHeight)) wrong.push('list ' + [list.left, list.right, list.bottom])
    if ([...document.querySelectorAll('#shareLinks > :not([aria-label])')].some((e) => e.scrollWidth > e.clientWidth + 1)) wrong.push('cut')
    return wrong
  })
// Logos: name in the language of the page, regular cells for a finger, whole and undistorted.
const logos = (page, cells) =>
  page.locator(cells).evaluateAll((all) =>
    all.map((e) => {
      const { width, height } = e.getBoundingClientRect(),
        { width: w, height: h } = e.firstElementChild.getBoundingClientRect()
      return { name: e.getAttribute('aria-label'), ok: !e.textContent && Math.abs(e.getBoundingClientRect().left + width / 2 - e.firstElementChild.getBoundingClientRect().left - w / 2) < 1 && width >= 44 && height >= 44 && w === h && w > 15, size: [width, height].map(Math.round).join() }
    }))
// Names shown at this moment: inside the screen, above everything, on no logo.
const tips = (page, cells) =>
  page.evaluate((cells) => {
    const all = [...document.querySelectorAll(cells)]
    return all.filter((e) => getComputedStyle(e, '::after').visibility === 'visible').map((e) => {
      const style = getComputedStyle(e, '::after'),
        box = e.getBoundingClientRect(),
        zoom = box.width / e.offsetWidth,
        half = (parseFloat(style.width) + 14) / 2 * zoom,
        top = box.top + parseFloat(style.top) * zoom,
        middle = box.left + box.width / 2,
        bottom = top + 24 * zoom
      if (middle - half < 0 || middle + half > innerWidth || bottom > innerHeight) return 'out of the screen'
      for (const other of all) {
        const r = other.firstElementChild.getBoundingClientRect()
        if (r.left < middle + half && r.right > middle - half && r.top < bottom && r.bottom > top) return 'on a logo'
      }
      return style.content.slice(1, -1)
    })
  }, cells)
const jobs = []
for (const code of codes)
  for (const size of Object.keys(sizes)) jobs.push(async (browser) => {
    const t = await open(browser, code, size, { sheet: size === 'computer' ? 'done' : '' }),
      { page, words: { ui } } = t,
      touch = !!sizes[size].hasTouch,
      where = code + ' ' + size,
      shown = () => page.isVisible('#shareLinks')
    await welcome(t)
    assert(!(await shown()) && (await page.textContent('#share')).includes(ui.shareShort))
    assert.deepEqual(await clear(page), [], where)
    if (touch) await page.tap('#share')
    else {
      await page.keyboard.press('ArrowUp')
      await page.keyboard.press('ArrowUp')
      assert.equal(await page.evaluate(() => document.activeElement.id), 'share')
      await page.keyboard.press('Enter')
    }
    await page.waitForSelector('#shareLinks:visible')
    assert.deepEqual(await clear(page), [], where + ' unfolded')
    assert((await page.innerText('#shareLinks')).includes(address))
    if (shots) await page.screenshot({ path: `${shots}/accueil-${code}-${size}.png` })
    if (size === 'television') assert.equal(await page.locator('#shareLinks a, #shareLinks button').count(), 0)
    else {
      assert.deepEqual(await sent(t), [], 'no system sheet on a computer')
      const links = shareLinks({ ui, name: 'Altipio RC' }, { url: site, list: networks })
      assert.deepEqual(
        await page.locator('#shareLinks a').evaluateAll((all) => all.map((a) => [a.getAttribute('href'), a.target, a.rel].join())),
        links.map(({ url, mail }) => url + (mail ? ',,' : ',_blank,noopener noreferrer')),
      )
      const cells = await logos(page, '#shareLinks a')
      assert.deepEqual(cells.map(({ name }) => name), links.map(({ name }) => name))
      assert(cells.every(({ ok, size }) => ok && size === cells[0].size), where + JSON.stringify(cells))
      assert.deepEqual(await tips(page, '#shareLinks a'), [])
      if (!touch) {
        // Every name with the keyboard alone, then under the mouse.
        const seen = []
        await page.keyboard.press('ArrowDown')
        for (let i = 0; i < 9; i++) {
          await page.keyboard.press('ArrowDown')
          seen.push(...(await tips(page, '#shareLinks a')))
        }
        assert.deepEqual(seen, downward(links.map(({ name }) => name)), where)
        await page.keyboard.press('ArrowLeft')
        if (shots) await page.screenshot({ path: `${shots}/clavier-${code}.png` })
        assert.deepEqual(await tips(page, '#shareLinks a'), ['Mastodon'])
        await page.focus('#share')
        for (const [i, { name }] of links.entries()) {
          await page.locator('#shareLinks a').nth(i).hover()
          assert.deepEqual(await tips(page, '#shareLinks a'), [name], where)
        }
        if (shots) {
          await page.locator('#share-Bluesky').hover()
          await page.screenshot({ path: `${shots}/bulle-${code}.png` })
        }
        await page.mouse.move(5, 400)
      }
      // Copying needs no network.
      await t.context.setOffline(true)
      if (touch) await page.tap('#share-copy')
      else {
        await page.keyboard.press('ArrowDown')
        await page.keyboard.press('Enter')
      }
      await page.waitForFunction((x) => document.querySelector('#share-copy b').textContent.includes(x), ui.shareCopied)
      assert.equal(await pasted(page), site)
      await t.context.setOffline(false)
      // One list at a time.
      if (touch) await page.tap('#support')
      else await page.click('#support')
      assert(!(await shown()) && (await page.isVisible('#supportLinks')))
      if (touch) await page.tap('#share')
      else await page.click('#share')
      await page.waitForSelector('#shareLinks:visible')
      if (code === 'fr') {
        const [tab] = await Promise.all([t.context.waitForEvent('page'), touch ? page.locator('#share-Telegram').tap() : page.click('#share-Telegram')])
        await tab.waitForLoadState()
        assert.equal(tab.url(), links[3].url)
        assert.equal(await tab.evaluate(() => window.opener), null)
        assert.equal(await tab.evaluate(() => document.referrer), '')
        await tab.close()
        assert.equal(t.asked.splice(0).length, 1)
      }
    }
    if (!touch) {
      await page.keyboard.press('Escape')
      assert(!(await shown()))
      assert.equal(await page.evaluate(() => document.activeElement.id), 'share')
    }
    assert.deepEqual(t.asked, [])
    await t.context.close()
  })
// The sheet of a phone: sent, closed by the player, refused by the system.
for (const [sheet, list] of [['done', false], ['AbortError', false], ['NotAllowedError', true]]) jobs.push(async (browser) => {
  const t = await open(browser, 'fr', 'portrait', { sheet })
  await welcome(t)
  await t.page.tap('#share')
  await t.page.waitForTimeout(200)
  assert.deepEqual(await sent(t), [card(t)])
  assert.equal(await t.page.isVisible('#shareLinks'), list, sheet)
  assert.deepEqual(t.asked, [])
  await t.context.close()
})
// The menu of the game.
const game = async (t, app) => {
  await t.page.addInitScript(undrawn)
  await t.page.addInitScript(stepped)
  await t.page.goto(origin + '/')
  if (!app) {
    await t.page.waitForFunction(() => document.activeElement?.id === 'fly')
    await t.page.evaluate(() => document.getElementById('fly').click())
  }
  await t.page.waitForSelector('body:not(.boot)', { state: 'attached' })
  const tick = () => t.page.evaluate(() => window.advance(2))
  await tick()
  const press = async (key) => {
    await t.page.keyboard.press(key)
    await tick()
  }
  const active = () => t.page.locator('.row.active').evaluate((e) => e.getAttribute('aria-label') || e.textContent)
  const to = async (name) => {
    for (let i = 0; i < 30 && !(await active()).startsWith(name); i++) await press('ArrowDown')
    assert((await active()).startsWith(name), name)
  }
  for (let i = 0; i < 3 && (await t.page.isVisible('#overlay')); i++) await press('Enter')
  assert(!(await t.page.innerText('body')).includes(address), 'nothing in flight')
  await press('Escape')
  await to('◎ ' + t.words.page.extras)
  await press('Enter')
  await to(t.words.ui.share)
  return { press, to, active, tick }
}
for (const code of codes)
  for (const size of ['computer', 'television', 'portrait']) jobs.push(async (browser) => {
    const t = await open(browser, code, size, { sheet: size === 'portrait' ? 'done' : '' }),
      { page, words: { ui } } = t,
      { press, to, active, tick } = await game(t)
    if (size === 'portrait') {
      // The first touch gives the page its layout for fingers.
      await page.touchscreen.tap(195, 3)
      await tick()
      await page.locator('.row', { hasText: ui.share }).first().tap()
      await tick()
      assert.deepEqual(await sent(t), [card(t)])
      assert.equal(await page.textContent('#title'), t.words.page.extras)
      return t.context.close()
    }
    await press('Enter')
    assert.equal(await page.textContent('#title'), ui.share)
    assert((await page.textContent('#content')).includes(address))
    if (shots) await picture(page, `${shots}/menu-${code}-${size}.jpg`)
    const fits = await page.evaluate(() => [...document.querySelectorAll('#content .row')].every((n) => n.scrollWidth <= n.clientWidth + 1) && document.querySelector('article').getBoundingClientRect().bottom <= innerHeight)
    assert(fits, code + ' ' + size)
    if (size === 'television') {
      assert.equal(await page.locator('[data-row]').count(), 1, 'only the way back')
      await press('Enter')
    } else {
      assert((await active()).startsWith(ui.shareCopy))
      assert(await page.isVisible('.row.active .labelled') && (await page.innerText('.row.active')).includes(ui.shareCopy))
      await press('Enter')
      await tick()
      // The copy ends on its own time.
      for (let i = 0; i < 60 && !(await page.textContent('footer')).includes(ui.shareCopied); i++) await tick()
      assert((await page.textContent('footer')).includes(ui.shareCopied))
      assert.equal(await pasted(page), site)
      const names = shareLinks({ ui, name: '' }, { url: site, list: networks }).map(({ name }) => name),
        cells = await logos(page, '.icon'),
        seen = []
      assert.deepEqual(cells.map(({ name }) => name), names)
      assert(cells.every(({ ok, size }) => ok && size === cells[0].size), code + JSON.stringify(cells))
      for (let i = 0; i < 9; i++) {
        await press('ArrowDown')
        seen.push(...(await tips(page, '.icon')))
        if (shots && i === 4) await picture(page, `${shots}/menu-bulle-${code}.jpg`)
      }
      assert.deepEqual(seen, downward(names))
      await press('ArrowLeft')
      assert.equal(await active(), 'Mastodon')
      await page.locator('.icon').nth(1).hover()
      assert.deepEqual(await tips(page, '.icon'), ['Facebook', 'Mastodon'], 'under the mouse and selected')
      await page.mouse.move(5, 5)
      await to('WhatsApp')
      const [tab] = await Promise.all([t.context.waitForEvent('page'), press('Enter')])
      await tab.waitForLoadState()
      assert.equal(tab.url(), shareLinks({ ui, name: 'Altipio RC' }, { url: site, list: networks })[0].url)
      assert.equal(await tab.evaluate(() => window.opener), null)
      await tab.close()
      t.asked.length = 0
      await press('Escape')
    }
    assert.equal(await page.textContent('#title'), t.words.page.extras)
    assert((await active()).startsWith(ui.share), 'back on the same line')
    assert.deepEqual(t.asked, [])
    await t.context.close()
  })
// The television application never leaves the game.
jobs.push(async (browser) => {
  const t = await open(browser, 'fr', 'television', { app: true, sheet: 'done' }),
    { press } = await game(t, true)
  await press('Enter')
  assert((await t.page.textContent('#content')).includes(address))
  assert.equal(await t.page.locator('[data-row]').count(), 1)
  assert.deepEqual(await sent(t), [])
  assert.deepEqual(t.asked, [])
  assert.equal(t.context.pages().length, 1)
  await t.context.close()
})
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
  console.log('Share button, system sheet, networks, copy, television and five languages OK')
} finally {
  await Promise.all(browsers.map((browser) => browser.close()))
  server.close()
  server.closeAllConnections()
}

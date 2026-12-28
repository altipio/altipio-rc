import assert from 'node:assert/strict'
import { once } from 'node:events'
import { chromium } from 'playwright-core'
import { course } from '../physics/fields/vinon.mjs'
import { readCatalog } from '../catalog.mjs'
import { serve } from '../server.mjs'
import { stepped, undrawn, picture } from './stepped.mjs'

const locale = process.argv[2] || 'fr'
const { challenges } = readCatalog(locale)
const server = serve(0)
await once(server, 'listening')
const url = 'http://localhost:' + server.address().port + '/'
const browser = await chromium.launch({ channel: 'chrome', args: [
  '--disable-background-networking', '--disable-component-update', '--disable-sync',
  '--enable-unsafe-swiftshader', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost',
] })
try {
  const page = await browser.newPage({ locale, viewport: process.env.SHOTS ? { width: 1280, height: 720 } : { width: 844, height: 390 } })
  const errors = [], seen = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('response', r => {
    if (r.url().includes('vinon.webp')) seen.push([r.status(), r.fromServiceWorker()])
    if (!r.url().startsWith(url) && !/^(data:|blob:)/.test(r.url())) errors.push(r.url())
  })
  await page.addInitScript(undrawn)
  await page.addInitScript(stepped)
  await page.addInitScript(() => {
    localStorage['volrc.records'] ||= JSON.stringify({ 'alouette.precision': 1.5, 'vinon.alouette.precision': 1, 'vinon.west.alouette.pass': 90 })
    localStorage['volrc.settings'] ||= JSON.stringify({ detail: 0, plane: 0, modeAsked: 1, windRatio: true })
  })
  const advance = () => page.evaluate(() => window.advance(2, 100))
  async function open() {
    if (page.url().startsWith(url)) await page.reload()
    else await page.goto(url + '#fly')
    await page.waitForSelector('body:not(.boot)', { state: 'attached' })
    await advance()
  }
  await open()
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true))
  const cached = () => caches.match('./vinon.webp?v=' + document.querySelector('meta[name=version]').content).then(Boolean)
  assert.equal(await page.evaluate(cached), false)
  assert.equal(seen.length, 0)
  for (const key of ['KeyO', 'ArrowDown', 'ArrowDown', 'ArrowRight', 'Enter', 'Enter']) {
    await page.keyboard.press(key)
    await advance()
  }
  await page.waitForFunction(cached, null, { polling: 100 })
  assert.equal(await page.locator('#strips rect').count(), 4)
  assert.equal(seen.length, 1)
  await page.context().setOffline(true)
  const response = page.waitForResponse(r => r.url().includes('vinon.webp'))
  await open()
  const offline = await response
  assert(offline.ok() && offline.fromServiceWorker())
  assert.equal(await page.locator('#strips rect').count(), 4)
  assert.equal(await page.getAttribute('html', 'lang'), locale)
  async function press(...keys) {
    for (const key of keys) {
      await page.keyboard.press(key)
      await advance()
    }
  }
  await press('KeyO', 'ArrowDown', 'ArrowRight', 'ArrowRight', 'Enter')
  assert((await page.textContent('#title')).includes('Vinon-sur-Verdon'))
  assert((await page.textContent('.goal')).includes(challenges.noRecord))
  assert((await page.textContent('.goal')).includes(challenges.area))
  await press('ArrowDown', 'ArrowDown')
  assert((await page.textContent('.goal')).includes(challenges.record))
  if (process.env.SHOTS) await picture(page, process.env.SHOTS + '/defis-menu.jpg')
  await press('Enter')
  assert.equal(await page.locator('#course circle').count(), 2)
  assert.equal(Number(await page.getAttribute('#course circle', 'cy')), course.pass.flag)
  assert.equal(Number(await page.getAttribute('#course rect', 'x')), course.area.left)
  if (process.env.SHOTS) await picture(page, process.env.SHOTS + '/defis-passage.jpg')
  assert.deepEqual(errors, [])
  console.log(locale, 'Vinon selected on demand and restored offline', seen)
} finally {
  await browser.close()
  server.close()
}

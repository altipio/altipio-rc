import assert from 'node:assert/strict'
import { once } from 'node:events'
import { chromium } from 'playwright-core'
import { serve } from '../server.mjs'
import { stepped, undrawn } from './stepped.mjs'

const server = serve(0)
await once(server, 'listening')
const url = 'http://localhost:' + server.address().port + '/'
const browser = await chromium.launch({ channel: 'chrome', args: [
  '--disable-background-networking', '--disable-component-update', '--disable-sync',
  '--enable-unsafe-swiftshader', '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost',
] })
try {
  const page = await browser.newPage({ locale: 'fr-FR', viewport: { width: 844, height: 390 } })
  const errors = [], seen = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('response', r => {
    if (r.url().includes('vinon.webp')) seen.push([r.status(), r.fromServiceWorker()])
    if (!r.url().startsWith(url) && !/^(data:|blob:)/.test(r.url())) errors.push(r.url())
  })
  await page.addInitScript(undrawn)
  await page.addInitScript(stepped)
  await page.addInitScript(() => {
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
  assert.deepEqual(errors, [])
  console.log('Vinon selected on demand and restored offline', seen)
} finally {
  await browser.close()
  server.close()
}

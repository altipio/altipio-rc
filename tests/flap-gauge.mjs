// The flap gauge: absent when they are in or do not exist, the angle otherwise, on phones,
// computers and televisions, in every language, over nothing else. The flaps move on the
// aircraft as well. SHOTS=folder keeps pictures.
import { chromium } from 'playwright-core'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { serve } from '../server.mjs'
import { stepped, undrawn, picture } from './stepped.mjs'
import { readCatalog } from '../catalog.mjs'
import { codes } from '../src/i18n/languages.js'

const places = {
  phone: [{ isMobile: true, hasTouch: true, userAgent: 'Android Mobile' }, [844, 390], [667, 375], [640, 360], [568, 320]],
  tablet: [{ isMobile: true, hasTouch: true, userAgent: 'Android Mobile' }, [1024, 768]],
  computer: [{}, [1280, 720], [1024, 768], [900, 600], [700, 900], [390, 844]],
  television: [{ userAgent: 'Android TV' }, [960, 540], [1920, 1080]],
}
const server = serve(0)
await once(server, 'listening')
const browser = await chromium.launch({
  ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' }),
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-background-networking', '--disable-component-update', '--disable-sync'],
})
const wrong = []
const overlaps = () => {
  const strip = document.querySelector('#flapGauge').getBoundingClientRect(), issues = []
  if (!strip.width) return issues
  if (strip.left < 0 || strip.top < 0 || strip.right > innerWidth || strip.bottom > innerHeight) issues.push('off screen')
  for (const e of document.querySelectorAll('#hud .plate, #hint, .keys, #flightbar, #flightbar button, .pad, #status, #loupe, #attitude')) {
    const b = e.getBoundingClientRect(), style = getComputedStyle(e)
    if (b.width && b.height && style.visibility === 'visible' && style.opacity > 0 && (e.children.length || e.textContent) && strip.left < b.right - 1 && strip.right > b.left + 1 && strip.top < b.bottom - 1 && strip.bottom > b.top + 1)
      issues.push('over ' + (e.id || e.className))
  }
  return issues
}
async function run(code, place) {
  const [options, ...sizes] = places[place], ui = readCatalog(code).ui
  const context = await browser.newContext({ locale: ui.locale, serviceWorkers: 'block', viewport: { width: sizes[0][0], height: sizes[0][1] }, ...options })
  const page = await context.newPage(), tag = code + ' ' + place
  page.on('pageerror', (e) => wrong.push(tag + ' ' + e.message))
  await page.addInitScript(undrawn)
  await page.addInitScript(stepped)
  // Step physics on the page clock too. A worker runs on its own wall clock.
  const open = async (plane) => {
    await page.addInitScript((plane) => localStorage.setItem('volrc.settings', JSON.stringify({ modeAsked: 1, fullscreen: 0, detail: 0, engine: 1, plane })), plane)
    await page.goto('http://localhost:' + server.address().port + '/#fly')
    await page.reload()
    await page.waitForSelector('body:not(.boot)', { state: 'attached' })
    await tick(4)
    if (await page.isVisible('#overlay')) await press('Escape')
  }
  const tick = (n = 2) => page.evaluate((n) => window.advance(n), n)
  const press = async (key) => { await page.keyboard.press(key); await tick() }
  // A finger presses the button of the flight bar, the others the key.
  const flap = () => (options.hasTouch ? page.tap('#goFlaps', { force: true }).then(() => tick()) : press('KeyV'))
  const angle = async () => (await page.isVisible('#flapGauge')) ? Number(await page.textContent('#flapAngle')) : null
  await open(0)
  assert.equal(await angle(), null, tag + ' gauge there with the flaps in')
  // The first touch brings the sticks, the figures go to the top.
  if (options.hasTouch) {
    await page.touchscreen.tap(300, 200)
    await tick()
    assert(await page.locator('body.touch, .touch').count(), tag + ' no sticks')
  }
  await flap()
  await tick(40)
  assert.equal(await angle(), 15, tag)
  await flap()
  const moving = await angle()
  await tick(40)
  assert.equal(await angle(), 30, tag)
  assert(moving >= 15 && moving < 30, tag + ' the angle does not follow the servo')
  const name = (await page.textContent('#flapName')).trim()
  assert(name && ui.flapsPrefix.startsWith(name), tag + ' ' + name)
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height })
    await tick()
    for (const issue of await page.evaluate(overlaps)) wrong.push(`${tag} ${width}x${height} ${issue}`)
    if (process.env.SHOTS && ['fr', 'de'].includes(code)) await picture(page, `${process.env.SHOTS}/${code}-${place}-${width}.jpg`)
  }
  await flap()
  await tick(60)
  assert.equal(await angle(), null, tag + ' gauge still there')
  if (code === 'en') {
    // Check both stops on the Loriot with its 1.8 s flap servo.
    await open(12)
    await press('KeyV')
    await tick(40)
    assert.equal(await angle(), 15, tag + ' Loriot half flaps')
    await press('KeyV')
    await tick(40)
    assert.equal(await angle(), 30, tag + ' Loriot full flaps')
    // Sillage, still in the hand, shows them too. Fleche has none.
    await open(2)
    await press('KeyV')
    await tick(40)
    assert.equal(await angle(), 15, tag + ' flaps in the hand')
    await open(1)
    await press('KeyV')
    await tick(40)
    assert.equal(await angle(), null, tag + ' gauge without flaps')
  }
  await context.close()
}
try {
  // Two pages at a time.
  const queue = Object.keys(places).flatMap((place) => codes.map((code) => [code, place]))
  await Promise.all([1, 2].map(async () => { while (queue.length) await run(...queue.shift()) }))
  assert.deepEqual(wrong, [])
  console.log('Flap gauge, 4 kinds of screens, ' + codes.length + ' languages OK')
} finally {
  await browser.close()
  server.close()
  server.closeAllConnections()
}

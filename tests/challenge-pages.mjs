// The pages of the challenges: from the hangar to a score, with the remote control of a
// television, stepped by hand, then in real time with the flight calculated on another core.
import { chromium } from 'playwright-core'
import { once } from 'node:events'
import { serve } from '../server.mjs'
import assert from 'node:assert/strict'
import { picture, stepped, undrawn } from './stepped.mjs'

const server = serve(0)
await once(server, 'listening')
const url = 'http://localhost:' + server.address().port + '/'
const browser = await chromium.launch({
  ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' }),
  args: ['--enable-unsafe-swiftshader', '--disable-background-networking', '--disable-component-update', '--disable-sync'],
})
const errors = []
const userAgent = 'Mozilla/5.0 (Linux; Android 12; BRAVIA 4K) AppleWebKit/537.36 Chrome/159 Safari/537.36'
async function open(settings = {}, more = {}, real = false) {
  const context = await browser.newContext({ locale: 'fr-FR', serviceWorkers: 'block', viewport: { width: 960, height: 540 }, userAgent })
  const page = await context.newPage()
  page.setDefaultTimeout(20000)
  page.on('pageerror', (e) => {
    errors.push(e.message)
    console.log(e.stack.slice(0, 400))
  })
  await page.addInitScript(undrawn)
  if (!real) await page.addInitScript(stepped)
  await page.addInitScript((entries) => {
    if (localStorage.getItem('volrc.settings')) return
    for (const [key, value] of Object.entries(entries)) localStorage.setItem('volrc.' + key, JSON.stringify(value))
  }, { settings: { detail: 0, engine: 1, windRatio: true, modeAsked: 1, wind: 4, ...settings }, ...more })
  await page.goto(url)
  const advance = (n = 1, ms = 100) => real ? page.waitForTimeout(60 * n) : page.evaluate(([n, ms]) => window.advance(n, ms), [n, ms])
  await advance(2)
  const text = (selector) => page.textContent(selector)
  return {
    context, page, advance, text,
    closed: () => page.evaluate(() => document.getElementById('overlay').hidden),
    stored: (key) => page.evaluate((k) => JSON.parse(localStorage.getItem('volrc.' + k)), key),
    async press(...keys) {
      for (const key of keys) {
        await page.keyboard.press(key)
        await advance()
      }
    },
    async until(title) {
      for (let i = 0; i < 60; i++) {
        if (!(await page.evaluate(() => document.getElementById('overlay').hidden))) break
        await advance(10)
      }
      assert.equal(await text('#title'), title)
    },
  }
}
// Reach the glider with the remote even when another trainer joins the hangar.
async function toList(t) {
  await t.press('KeyO')
  const count = await t.page.locator('.line .plane').count()
  for (let i = 0; i < count && await t.text('.who strong') !== 'Sillage'; i++) await t.press('ArrowRight')
  assert.equal(await t.text('.who strong'), 'Sillage')
  await t.press('ArrowDown', 'ArrowRight', 'ArrowRight', 'Enter')
}
let value
try {
  {
    // The aircraft was heavily modified in the workshop. A challenge flies the original one.
    const t = await open({}, { 'workshop.Sillage': { ballast: 400 } })
    await toList(t)
    assert.equal(await t.text('#title'), 'Défis · Sillage')
    assert.equal(await t.page.locator('#content .row').count(), 3)
    assert((await t.text('.goal')).includes('oiseaux') && (await t.text('.goal')).includes('Pas encore de record'))
    await t.press('ArrowDown')
    assert((await t.text('.goal')).includes('repères blancs'))
    await t.press('ArrowUp', 'Enter')
    // Released without motor, in calm air, whatever the settings say.
    assert(await t.closed())
    await t.advance(10)
    assert.equal(await t.text('#windValue'), 'Air calme')
    assert.equal(await t.text('#type'), 'La pompe')
    assert(/m\/s · \d+ m · encore 8\d s/.test(await t.text('#status')), await t.text('#status'))
    await t.page.keyboard.down('PageUp')
    await t.advance(10)
    assert.equal(await t.text('#throttle'), '0 %')
    await t.page.keyboard.up('PageUp')
    // Left alone, it comes down long before the end.
    await t.until('La pompe')
    assert((await t.text('.score')).includes('Défi manqué'))
    assert.equal(await t.stored('records'), null)
    // Another challenge, from the result.
    await t.press('ArrowDown', 'Enter', 'ArrowDown', 'Enter')
    assert.equal(await t.text('#type'), 'Posé de précision')
    await t.advance(5)
    assert(/Repères à \d+ m/.test(await t.text('#status')))
    // Pause, and the same flight goes on.
    await t.press('Escape')
    assert.equal(await t.text('#title'), 'Posé de précision')
    await t.press('Escape')
    await t.until('Posé de précision')
    const records = await t.stored('records')
    value = records['sillage.precision']
    assert(value > 4 && value < 30, String(value))
    assert((await t.text('.score')).includes(value.toFixed(1).replace('.', ',') + ' m'))
    assert((await t.text('.score')).includes('Nouveau record'))
    await picture(t.page, 'captures/defi-resultat.jpg')
    // The same flight again gives the same value, which is no longer a record.
    await t.press('Enter')
    assert(await t.closed())
    await t.until('Posé de précision')
    assert((await t.text('.score')).includes('Record : ' + value.toFixed(1).replace('.', ',')))
    // Free flight brings back the settings and the modified aircraft.
    await t.press('ArrowUp', 'Enter')
    await t.advance(5)
    assert((await t.text('#windValue')).includes('4,0 m/s'))
    assert.notEqual(await t.text('#type'), 'Posé de précision')
    await t.press('KeyO')
    assert((await t.text('.who')).includes('★ 1/18'))
    assert((await t.text('.who')).includes('Réglé dans votre atelier'))
    // Back leaves one page at a time and returns to the chosen action.
    await t.press('ArrowDown', 'ArrowRight', 'ArrowRight', 'Enter')
    await picture(t.page, 'captures/defi-liste.jpg')
    await t.press('Escape')
    assert.equal(await t.text('#title'), 'Le hangar')
    assert.equal(await t.page.locator('.actions .challenge.on').count(), 1)
    await t.context.close()
  }
  {
    // On another core the page receives the flight in pieces. The score must stay the same.
    const t = await open({ engine: 2 }, {}, true)
    await toList(t)
    await t.press('ArrowDown', 'Enter')
    assert(await t.closed())
    await t.page.waitForFunction(() => !document.getElementById('overlay').hidden, null, { polling: 100, timeout: 60000 })
    assert.equal(await t.text('#title'), 'Posé de précision')
    const other = (await t.stored('records'))['sillage.precision']
    assert(Math.abs(other - value) < 0.05, other + ' ' + value)
    await t.context.close()
  }
  assert.deepEqual(errors, [])
  console.log('Challenge pages OK, ' + value + ' m')
} finally {
  await browser.close()
  server.close()
}

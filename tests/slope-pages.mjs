// The slope from the hangar: remote control, keyboard and finger, the wind of the crest, the
// demonstration, the three challenges, and the field found again as it was.
import { chromium } from 'playwright-core'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { serve } from '../server.mjs'
import { picture, stepped, undrawn } from './stepped.mjs'
const server = serve(0)
await once(server, 'listening')
const url = 'http://localhost:' + server.address().port + '/'
const browser = await chromium.launch({
  ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' }),
  args: ['--enable-unsafe-swiftshader', '--disable-background-networking', '--disable-component-update', '--disable-sync'],
})
const errors = []
async function open(options, settings = {}) {
  const context = await browser.newContext({ locale:'fr-FR', serviceWorkers: 'block', ...options })
  const page = await context.newPage()
  page.setDefaultTimeout(20000)
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('response', (r) => r.status() >= 400 && errors.push(r.url()))
  await page.addInitScript(undrawn)
  await page.addInitScript(stepped)
  await page.addInitScript((s) => {
    if (!localStorage.getItem('volrc.settings')) localStorage.setItem('volrc.settings', s)
  }, JSON.stringify({ detail: 0, engine: 1, windRatio: true, modeAsked: 1, ...settings }))
  await page.goto(url)
  await page.waitForSelector('body:not(.boot)', { state:'attached' })
  const advance = (n = 1, ms = 100) => page.evaluate(([n, ms]) => window.advance(n, ms), [n, ms])
  await advance(2)
  const text = (selector) => page.textContent(selector)
  return {
    context, page, advance, text,
    number: async (selector) => Number((await text(selector)).replace(',', '.').replace('−', '-')),
    stored: (key) => page.evaluate((k) => JSON.parse(localStorage.getItem('volrc.' + k)), key),
    closed: () => page.evaluate(() => document.getElementById('overlay').hidden),
    async press(...keys) {
      for (const key of keys) {
        await page.keyboard.press(key)
        await advance()
      }
    },
    // The choice of the place covers nothing.
    async clear() {
      const over = await page.evaluate(() => {
        const box = (s) => document.querySelector(s).getBoundingClientRect()
        const a = box('[data-chips=place]')
        if (a.left < 0 || a.top < 0 || a.right > innerWidth || a.bottom > innerHeight) return 'outside'
        return ['.filters', '.who strong', '.who > span', '.card', '.line'].filter((s) => {
          const b = box('.hangar ' + s)
          return Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1
        }).join()
      })
      assert.equal(over, '')
    },
  }
}
const agent = (s) => 'Mozilla/5.0 (Linux; Android 14; ' + s
const tv = { viewport: { width: 960, height: 540 }, userAgent: agent('BRAVIA 4K) AppleWebKit/537.36 Chrome/159 Safari/537.36') }
const phone = { viewport: { width: 800, height: 360 }, hasTouch: true, isMobile: true, userAgent: agent('Pixel) AppleWebKit/537.36 Chrome/140 Mobile Safari/537.36') }
const chip = (t) => t.text('[data-chips=place] .on')
try {
  {
    // Remote control. Down twice from the aircraft reaches the place.
    const t = await open(tv, { plane: 2 })
    await t.press('KeyO')
    assert.equal(await chip(t), 'Terrain')
    assert((await t.text('.card')).includes('vent 1,5 m/s'))
    await t.clear()
    await t.press('ArrowDown')
    assert((await t.text('footer')).includes('lieu'))
    await t.press('ArrowDown', 'ArrowRight')
    assert.equal(await chip(t), 'La pente')
    assert((await t.text('.card')).includes('vent 6,0 m/s'))
    assert.equal((await t.stored('settings')).site, 1)
    await picture(t.page, 'captures/pente-hangar.jpg')
    // A rolling aircraft can switch fields, but the slope is unavailable.
    await t.press('ArrowUp', 'ArrowUp', 'ArrowLeft')
    assert.equal(await t.text('.who strong'), 'Loriot')
    assert(!(await t.page.isVisible('[data-code=hangar-place-1]')))
    assert.equal(await chip(t), 'Terrain')
    await t.press('ArrowLeft')
    assert.equal(await t.text('.who strong'), 'Alouette')
    assert(!(await t.page.isVisible('[data-code=hangar-place-1]')))
    assert.equal(await chip(t), 'Terrain')
    await t.press('ArrowDown', 'ArrowDown', 'ArrowRight')
    assert.equal(await chip(t), 'Vinon-sur-Verdon')
    await t.press('ArrowLeft', 'ArrowUp')
    await t.press('ArrowUp', 'ArrowRight', 'ArrowRight')
    assert.equal(await t.text('.who strong'), 'Sillage')
    await t.press('ArrowDown', 'ArrowDown', 'ArrowRight', 'Enter', 'Enter')
    assert(await t.closed())
    assert((await t.text('#windValue')).includes('6,0 m/s · face'), await t.text('#windValue'))
    // Thrown, it climbs in front of the crest. The height is counted from the pilot.
    await t.press('Enter')
    await t.advance(25)
    assert(Math.abs(await t.number('#height')) > 1)
    // The wind of the slope has its own setting and its own direction.
    await t.press('Escape', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'Enter', 'ArrowDown')
    assert((await t.text('.row.active')).includes('Vent sur la crête'), await t.text('.row.active'))
    await t.press('ArrowRight')
    const { slopeWind, wind } = await t.stored('settings')
    assert.deepEqual([slopeWind, wind], [6.5, 2.5])
    assert(!(await t.text('#content')).includes('Direction'))
    await t.context.close()
  }
  {
    // Keyboard: the demonstration soars without a motor, then lands on the flat top.
    const t = await open({ viewport: { width: 1280, height: 720 } }, { plane: 2, site: 1 })
    await t.press('KeyO', 'ArrowDown', 'ArrowRight', 'ArrowRight', 'ArrowRight', 'Enter')
    assert(await t.closed())
    await t.advance(120)
    assert((await t.text('#status')).includes('moteur coupé'), await t.text('#status'))
    assert((await t.number('#height')) > 4)
    assert.equal(await t.text('#charge'), '100 %')
    await picture(t.page, 'captures/pente-vol.jpg')
    for (let i = 0; i < 12 && (await t.closed()); i++) await t.advance(100)
    assert.equal(await t.text('#title'), 'Fiche de vol')
    assert((await t.text('#content')).length > 60)
    // The final approach comes over the flat top, facing the wind.
    await t.press('Escape')
    await t.press('KeyG')
    await t.advance(3)
    assert((await t.number('#height')) < 5)
    // The field is unchanged when one comes back.
    await t.press('KeyO', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'Enter', 'Enter')
    assert((await t.text('#windValue')).includes('2,5 m/s · face'), await t.text('#windValue'))
    await t.context.close()
  }
  {
    // A finger chooses the place, then one of its three challenges.
    const t = await open(phone, { plane: 2 })
    const tap = async (selector) => {
      await t.page.locator(selector).first().tap()
      await t.advance(2)
    }
    await t.press('KeyO')
    await t.clear()
    await tap('[data-code=hangar-place-1]')
    assert.equal(await chip(t), 'La pente')
    await tap('[data-code=hangar-challenge]')
    const rows = await t.page.locator('.row').allTextContents()
    assert.deepEqual(rows.slice(0, 3).map((r) => r.replace(/[★\s]+$/, '')), ['Course de pente', 'Porté par le vent', 'Posé au sommet'])
    // The text under the list belongs to the slope, not to the field.
    const { goals } = (await import('../src/i18n/index.js')).challenges
    assert((await t.text('.goal')).includes(goals.race), await t.text('.goal'))
    await t.press('ArrowDown')
    assert((await t.text('.goal')).includes(goals.lift), await t.text('.goal'))
    await t.press('Enter')
    assert(await t.closed())
    assert.equal(await t.text('#type'), 'Porté par le vent')
    await t.press('Enter')
    await t.advance(10)
    assert((await t.text('#status')).includes('m/s ·'), await t.text('#status'))
    // Without a motor, full throttle uses nothing.
    await t.page.keyboard.down('ShiftLeft')
    await t.advance(20)
    await t.page.keyboard.up('ShiftLeft')
    assert.equal(await t.text('#charge'), '100 %')
    await t.context.close()
  }
  {
    // A tap on Vinon must select the same layout in flight and in the map.
    const t = await open(phone, { plane: 0 })
    await t.press('KeyO')
    await t.clear()
    await t.page.locator('[data-code=hangar-place-2]').tap()
    await t.advance(2)
    assert.equal(await chip(t), 'Vinon-sur-Verdon')
    await t.press('Enter')
    assert(await t.closed())
    assert.equal(await t.page.locator('#strips rect').count(), 4)
    assert.equal((await t.stored('settings')).site, 2)
    await t.press('KeyO', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'Enter', 'Enter')
    assert.equal(await t.page.locator('#strips rect').count(), 1)
    await t.context.close()
  }
  {
    // A phone held upright still shows everything.
    const t = await open({ ...phone, viewport: { width: 390, height: 780 } }, { plane: 5, site: 1 })
    await t.press('KeyO')
    await t.clear()
    await t.context.close()
  }
  assert.deepEqual(errors, [])
  console.log('Slope pages OK')
} finally {
  await browser.close()
  server.close()
}

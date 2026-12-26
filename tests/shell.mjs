// The television application: Back closes the menu, one line leaves, and the magnifier
// stays at the lowest picture level.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { chromium } from 'playwright-core'
import { serve } from '../server.mjs'

const server = serve(0)
await once(server, 'listening')
const browser = await chromium.launch({
  ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' }),
  args: ['--enable-unsafe-swiftshader', '--disable-background-networking'],
})
try {
  for (const app of [true, false]) {
    const page = await browser.newPage({ locale: 'fr-FR',
      viewport: { width: 960, height: 540 },
      deviceScaleFactor: 1,
      serviceWorkers: 'block',
      userAgent: 'Mozilla/5.0 (Linux; Android 11; Smart TV) AppleWebKit/537.36 Chrome/150 Safari/537.36',
    })
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.addInitScript((app) => {
      localStorage.setItem('volrc.settings', JSON.stringify({ modeAsked: 1, detail: 0 }))
      window.left = 0
      if (app) window.VolRcNatif = { quitter: () => window.left++ }
      const frame = window.requestAnimationFrame.bind(window)
      window.requestAnimationFrame = (f) => frame(f)
    }, app)
    await page.goto('http://localhost:' + server.address().port)
    await page.waitForFunction(() => document.getElementById('hint')?.textContent, null, { timeout: 60000 })
    const press = async (key) => {
      const kept = await page.evaluate((key) => {
        const e = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
        document.body.dispatchEvent(e)
        document.body.dispatchEvent(new KeyboardEvent('keyup', { key, bubbles: true }))
        return e.defaultPrevented
      }, key)
      await page.waitForTimeout(150)
      return kept
    }
    const closed = () => page.evaluate(() => document.getElementById('overlay').hidden)
    if (!(await closed())) await press('Enter')
    assert(await closed(), 'flight')
    assert(await press('Enter'))
    if (await closed()) await press('GoBack')
    assert(!(await closed()), 'menu')
    const lines = await page.locator('.row').allTextContents()
    assert.equal(lines.some((x) => x.startsWith('Quitter ')), app, lines.join(' | '))
    assert(await press('GoBack'), 'Back closes the menu')
    assert(await closed())
    if (!app) assert.equal(await press('GoBack'), false, 'A second Back leaves the site')
    if (app) {
      for (let i = 0; i < 6; i++) {
        assert(await press('GoBack'))
        assert.equal(await closed(), i % 2 === 1, 'Back ' + i)
      }
      if (await closed()) await press('GoBack')
      for (let i = 0; i < 20 && !(await page.textContent('.row.active')).includes('Quitter'); i++) await press('ArrowDown')
      if (process.argv[2]) await page.screenshot({ path: process.argv[2] + '/coquille-menu.png' })
      await press('Enter')
      assert.equal(await page.evaluate(() => window.left), 1)
      if (!(await closed())) await press('GoBack')
      await page.keyboard.press('KeyG')
      await page.waitForFunction(() => !document.getElementById('loupe').hidden, null, { timeout: 60000 })
      const box = await page.locator('#loupe').boundingBox()
      assert(box.width > 200 && box.x + box.width <= 960 - 40, JSON.stringify(box))
      await page.waitForTimeout(1500)
      if (process.argv[2]) await page.screenshot({ path: process.argv[2] + '/coquille-loupe.png' })
    }
    assert.deepEqual(errors, [])
    await page.close()
  }
  console.log('Television application: Back, way out and magnifier.')
} finally {
  await browser.close()
  server.close()
}

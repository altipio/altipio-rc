import { chromium } from 'playwright-core'
import { once } from 'node:events'
import { serve } from '../server.mjs'
import assert from 'node:assert/strict'
const server = serve(0)
await once(server, 'listening')
let browser
try {
  browser = await chromium.launch({
    ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' }),
    headless: true,
    args: [
      '--enable-unsafe-swiftshader',
      '--disable-background-networking',
      '--disable-component-update',
      '--disable-sync',
      '--no-first-run',
    ],
  })
  const page = await browser.newPage({ locale: 'fr-FR', serviceWorkers: 'block', viewport: { width: 1440, height: 900 } })
  const failures = []
  page.on('console', (m) => {
    if (m.type() === 'error') failures.push(m.text())
    console.log(m.text().slice(0, 600))
  })
  page.on('pageerror', (err) => {
    console.log(err)
    failures.push(err.message)
  })
  const url = 'http://localhost:' + server.address().port + '/'
  page.on('request', (r) => {
    if (!r.url().startsWith(url)) failures.push(r.url())
  })
  await page.addInitScript(() => {
    let next, clock
    window.requestAnimationFrame = (cb) => {
      next = cb
    }
    window.advance = (n = 1) => {
      clock ??= performance.now()
      for (let i = 0; i < n; i++) next((clock += 100))
    }
    // Fix pixel density for repeatable images even with synthetic 100 ms frames.
    localStorage.setItem('volrc.settings', JSON.stringify({ quality: 1, modeAsked: 1 }))
    window.pads = []
    navigator.getGamepads = () => window.pads
  })
  await page.goto(url)
  const advance = (n) => page.evaluate((n) => window.advance(n), n)
  const press = async (...codes) => {
    for (const key of codes) await page.keyboard.press(key)
  }
  const shot = async (name) => {
    await page.screenshot({ path: name + '.jpg', quality: 92, timeout: 60000 })
    console.log(name)
  }
  await advance(2)
  assert((await page.textContent('#windValue')).includes('2,5 m/s'))
  await shot('captures/piste')
  await press('Escape')
  await shot('.tmp/menu')
  await press('Escape', 'KeyC', 'KeyC', 'KeyC')
  await advance(1)
  await shot('.tmp/board')
  if (process.argv.includes('--quick')) {
    assert.deepEqual(failures, [])
  } else {
    await press('KeyC', 'Escape', ...Array(6).fill('ArrowDown'), 'Enter')
    await page.setViewportSize({ width: 480, height: 300 })
    await advance(68)
    await page.setViewportSize({ width: 1440, height: 900 })
    await advance(1)
    await shot('captures/virage')
    assert.notEqual(await page.getAttribute('#attitude', 'hidden'), null)
    assert.equal(await page.getAttribute('#loupe', 'hidden'), null)
    await press('KeyL')
    await advance(1)
    assert.notEqual(await page.getAttribute('#loupe', 'hidden'), null)
    await press('KeyL', 'KeyC')
    await advance(1)
    await shot('captures/suivi')
    await press('Equal', 'Equal', 'Equal', 'Equal', 'Equal', 'Equal', 'Equal', 'Equal')
    await advance(7)
    assert.equal(await page.getAttribute('#attitude', 'hidden'), null)
    await shot('.tmp/zoom')
    await press(...Array(8).fill('Minus'), 'KeyC')
    await advance(1)
    await shot('captures/poursuite')
    await press('KeyC')
    await advance(1)
    await shot('captures/embarquee')
    await press(...Array(8).fill('Minus'))
    await press('KeyR', 'KeyC', 'Escape', 'ArrowDown', 'ArrowRight', 'Escape')
    await advance(2)
    await shot('.tmp/fleche')
    assert.equal(await page.textContent('#model'), 'Flèche')
    await page.keyboard.down('KeyW')
    await advance(5)
    await page.keyboard.up('KeyW')
    assert.equal(await page.textContent('#throttle'), '28 %')
    await press('Space', 'KeyR', 'Escape', 'ArrowDown', 'ArrowRight', 'Escape')
    await advance(2)
    assert.equal(await page.textContent('#model'), 'Sillage')
    assert((await page.textContent('#hint')).includes('Lancer'))
    await shot('captures/sillage')
    await press('Enter')
    await advance(2)
    assert(parseFloat(await page.textContent('#speed')) >= 9)
    await press('KeyR')
    await page.setViewportSize({ width: 480, height: 300 })
    await page.evaluate(() => {
      const map = {}
      for (const [index, name] of ['rudder', 'throttle', 'aileron', 'elevator'].entries())
        map[name] = { index, low: -1, center: 0, high: 1 }
      localStorage.setItem('volrc.radio.mock', JSON.stringify({ mode: 2, expo: 0.3, map }))
      window.pads.push({ connected: true, id: 'mock', buttons: [], axes: [0, -1, 0, 0] })
    })
    await advance(1)
    assert.equal(await page.textContent('#input'), 'Radio · M2')
    await page.evaluate(() => (window.pads[0].axes = [-1, -1, 1, -1]))
    await advance(22)
    assert.equal(await page.textContent('#title'), 'Vol libre')
    assert.equal(await page.getAttribute('#overlay', 'hidden'), null)
    await page.evaluate(() => (window.pads[0].axes = [0, -1, 0, 0]))
    await advance(1)
    await page.evaluate(() => (window.pads[0].axes = [1, -1, 0, 0]))
    await advance(1)
    assert.notEqual(await page.getAttribute('#overlay', 'hidden'), null)
    console.log('Gamepad menu OK')
    assert.deepEqual(failures, [])
  }
} finally {
  if (browser) await browser.close()
  server.close()
}

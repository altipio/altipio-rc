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
  const page = await browser.newPage({ locale: 'fr-FR', serviceWorkers: 'block', viewport: { width: 1080, height: 720 } })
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

  const title = async (expected) => assert.equal(await page.textContent('#title'), expected)
  const move = async (i, v, n = 1) =>
    page.evaluate(
      ([i, v, n]) => {
        window.pads[0].axes[i] = v
        window.advance(n)
      },
      [i, v, n],
    )
  await advance()
  await page.evaluate(() =>
    window.pads.push({ connected: true, id: 'spring-test', axes: [0, 0, 0, 0, -1, -1], buttons: [] }),
  )
  await advance(3)
  await title('Où sont les gaz ?')
  await shot('captures/mode')
  await press('ArrowDown', 'Enter')
  await advance(22)
  await title('Assistant des manches')
  await move(2, 1, 6)
  await shot('captures/assistant')
  await move(2, -1, 6)
  await move(2, 0, 5)
  await press('Backspace')
  await advance(19)
  assert((await page.textContent('#content')).includes('Ailerons'))
  for (const i of [2, 3, 0]) {
    await move(i, 1, 6)
    await move(i, -1, 6)
    await move(i, 0, 5)
  }
  await move(1, -1, 8)
  await move(1, 0, 12)
  await move(1, 1, 7)
  await move(1, 0, 14)
  await title('Essayez vos manches')
  // Rudder, aileron, elevator and the four surfaces.
  await move(2, 0.9, 2)
  await shot('captures/essai')
  await move(2, 0, 2)
  await move(0, 1, 22)
  await title('Affectation')
  await move(0, 0)
  await page.evaluate(() => {
    window.pads[0].buttons = [{ pressed: true }]
    window.advance(2)
  })
  assert((await page.textContent('#content')).includes('Retour'))
  await page.evaluate(() => {
    window.pads[0].buttons = [{ pressed: false }]
    window.advance(2)
  })
  await move(0, 1)
  await move(0, 0)
  assert((await page.textContent('#content')).includes('Menu'))
  await move(0, -1)
  await move(0, 0)
  await title('Boutons et interrupteurs')
  for (let n = 0; n < 6; n++) {
    await move(3, 1)
    await move(3, 0)
  }
  assert.equal(await page.textContent('.row.active b'), 'Libre')
  await move(0, 1)
  await move(0, 0)
  await title('Affectation')
  assert((await page.textContent('#content')).includes('Pause'))
  await move(5, 1, 2)
  await title('Boutons et interrupteurs')
  await shot('captures/boutons')
  await move(0, -1)
  await move(0, 0)
  await title('Radio et commandes')
  await shot('.tmp/config')
  await move(3, 1)
  await move(3, 0)
  await move(0, 1)
  await move(0, 0)
  await title('Vérification')
  await move(2, 0.8, 2)
  await shot('.tmp/verify')
  await move(2, 0)
  await press('Escape', 'Escape', 'Escape')
  await advance(2)
  assert.equal(await page.textContent('#throttle'), '0 %')
  await page.setViewportSize({ width: 480, height: 300 })
  await move(1, -1, 5)
  await move(1, 0, 2)
  assert.equal(await page.textContent('#throttle'), '28 %')
  await move(1, 1, 6)
  assert.equal(await page.textContent('#throttle'), '0 %')
  await move(5, -1)
  await move(5, 1)
  assert((await page.textContent('#status')).includes('Pause'))
  await press('KeyR')
  await page.evaluate(() => {
    const map = Object.fromEntries(
      ['rudder', 'throttle', 'aileron', 'elevator'].map((name, index) => [
        name,
        { index, low: -1, high: 1, center: 0 },
      ]),
    )
    localStorage.setItem('volrc.radio.direct', JSON.stringify({ mode: 2, type: 'rc', map }))
    window.pads[0] = { connected: true, id: 'direct', axes: [0, 1, 0, 0, -1, -1], buttons: [] }
  })
  await advance(2)
  await press('Escape')
  await advance(3)
  assert.equal(await page.textContent('#throttle'), '0 %')
  await move(1, -1, 2)
  assert.equal(await page.textContent('#throttle'), '0 %')
  await move(1, 0.5)
  assert.equal(await page.textContent('#throttle'), '75 %')
  await press('KeyR')
  await advance(3)
  assert.equal(await page.textContent('#throttle'), '0 %')
  await move(1, -1, 2)
  assert.equal(await page.textContent('#throttle'), '0 %')
  assert.deepEqual(failures, [])
  console.log('Browser wizard, rate hold, switch pause and RC interlock OK')
} finally {
  if (browser) await browser.close()
  server.close()
}

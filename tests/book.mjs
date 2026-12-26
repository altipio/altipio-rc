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
  const page = await browser.newPage({ locale: 'fr-FR', serviceWorkers: 'block', viewport: { width: 1200, height: 760 } })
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
    // Skip triangle submission during the fast forward only.
    for (const name of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) {
      const original = WebGL2RenderingContext.prototype[name]
      WebGL2RenderingContext.prototype[name] = function (...args) {
        if (!window.fast) return original.apply(this, args)
      }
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
  await press('KeyJ')
  assert((await page.textContent('#content')).includes('première fiche'))
  await press('Escape', 'Escape', ...Array(6).fill('ArrowDown'), 'Enter')
  const fly = async (n) => {
    await page.setViewportSize({ width: 200, height: 136 })
    await page.evaluate((n) => {
      window.fast = true
      window.advance(n)
      window.fast = false
    }, n)
    await page.setViewportSize({ width: 1200, height: 760 })
    await advance(2)
  }
  await fly(700)
  assert.equal(await page.textContent('#title'), 'Fiche de vol')
  assert((await page.textContent('#content')).includes('Descente au toucher'))
  await shot('captures/atterrissage')
  // The next flight is chosen first, the measurements are above it.
  assert((await page.textContent('.row.active')).includes('Remise en piste'))
  await press('ArrowUp', 'ArrowUp', 'ArrowRight', 'ArrowUp')
  const latest = () => page.evaluate(() => JSON.parse(localStorage.getItem('volrc.flights'))[0])
  const run = (await latest()).run
  assert(run > 6 && run < 8)
  assert((await page.textContent('#content')).includes(run.toFixed(1).replace('.', ',') + ' m'))
  await shot('captures/fiche')
  await press('ArrowDown', 'ArrowDown', 'Enter', 'ArrowRight', 'ArrowRight')
  assert.equal(await page.textContent('#title'), 'Ressenti du pilote')
  await press('Escape', 'KeyR', 'Escape', 'ArrowDown', 'ArrowRight', 'ArrowRight', 'Escape')
  await advance(2)
  assert.equal(await page.textContent('#model'), 'Sillage')
  await press(
    'Escape',
    'ArrowDown',
    'ArrowDown',
    'ArrowDown',
    'Enter',
    'ArrowDown',
    'ArrowLeft',
    'ArrowLeft',
    'ArrowLeft',
    'ArrowLeft',
    'ArrowLeft',
    'Escape',
    'Escape',
  )
  await advance(1)
  assert.equal(await page.textContent('#windValue'), 'Air calme')
  await press('Enter')
  await fly(220)
  assert.equal(await page.textContent('#title'), 'Fiche de vol')
  // The next flight is chosen first, the measurements are above it.
  assert((await page.textContent('.row.active')).includes('Remise en piste'))
  await press('ArrowUp', 'ArrowUp', 'ArrowRight', 'ArrowUp')
  assert((await page.textContent('#content')).includes('Lancé à la main'))
  // The unpowered hand launch does not settle long enough to measure glide.
  const toss = await latest()
  assert(toss.hand && toss.path > 30 && toss.path < 100)
  assert.equal(toss.ratio, undefined)
  assert((await page.textContent('#content')).includes('Gaz coupés, vitesse stable'))
  await shot('captures/fiche-planeur')
  await page.reload()
  await advance(2)
  await press('KeyJ', 'ArrowRight')
  assert((await page.textContent('#content')).includes('Alouette'))
  assert((await page.textContent('#content')).includes('1 / 6'))
  await press('Escape', 'Escape', 'ArrowDown', 'ArrowRight', 'ArrowDown', 'ArrowDown', 'Enter')
  await press(...Array(4).fill('ArrowDown'), 'ArrowRight')
  assert((await page.textContent('#content')).includes('Freinée'))
  await press('ArrowLeft', 'Escape', 'Escape')
  await advance(1)
  await page.evaluate(() => {
    const map = Object.fromEntries(
      ['rudder', 'throttle', 'aileron', 'elevator'].map((name, index) => [
        name,
        { index, low: -1, center: 0, high: 1 },
      ]),
    )
    localStorage.setItem('volrc.radio.mock', JSON.stringify({ map }))
    window.pads.push({ connected: true, id: 'mock', buttons: [], axes: [0, -1, 0, 0] })
    window.advance(2)
  })
  await press('Escape')
  await page.evaluate(() => {
    const a = window.pads[0].axes
    window.advance()
    const rows = [...document.querySelectorAll('.row')]
    const sheet = rows.findIndex(row => row.querySelector('b')?.textContent === 'J')
    for (let i = sheet; i < rows.length; i++) {
      a[3] = -1
      window.advance()
      a[3] = 0
      window.advance()
    }
    a[0] = 1
    window.advance()
    a[0] = 0
    window.advance()
    a[2] = 1
    window.advance()
  })
  assert.equal(await page.textContent('#title'), 'Fiche de vol')
  assert((await page.textContent('#content')).includes('Alouette'))
  await page.evaluate(() => {
    window.pads[0].axes = [0, -1, 0, 0]
    window.advance()
  })
  await press('Escape', 'Escape', 'ArrowDown', 'ArrowLeft', 'Escape')
  await advance()
  assert.equal(await page.textContent('#model'), 'Alouette')
  await press('Escape', 'ArrowUp', 'ArrowUp', 'ArrowUp', 'ArrowLeft')
  assert((await page.textContent('#content')).includes('École'))
  await press('Escape')
  await advance(2)
  assert.equal(await page.textContent('#windValue'), 'Air calme')
  await press('Escape', 'ArrowUp', 'ArrowUp', 'ArrowUp', 'ArrowRight')
  await shot('captures/reglages')
  await press('KeyG')
  await advance(2)
  assert((await page.textContent('#windValue')).includes('2,5 m/s'))
  assert((await page.textContent('#windValue')).includes('rafales'))
  assert(parseFloat((await page.textContent('#height')).replace(',', '.')) > 4)
  assert.equal(await page.textContent('#throttle'), '0 %')
  assert((await page.textContent('#hint')).includes('Trim profondeur +16 %'))
  await press('KeyX')
  await advance()
  assert((await page.textContent('#hint')).includes('coupé'))
  await press('KeyX')
  await advance()
  assert((await page.textContent('#hint')).includes('Trim profondeur'))
  await press('KeyG')
  await advance(2)
  await shot('captures/finale')
  await fly(230)
  assert((await page.textContent('#content')).includes('Roulette avant'))
  await shot('captures/erreur')
  await press('KeyG')
  await advance()
  assert.equal(await page.getAttribute('#overlay', 'hidden'), '')
  assert(parseFloat((await page.textContent('#height')).replace(',', '.')) > 4)
  assert.deepEqual(failures, [])
  console.log('Sheet, automatic landing, ratings, brake, persisted flights and radio OK')
} finally {
  await browser?.close()
  server.close()
}

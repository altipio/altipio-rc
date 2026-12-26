import { chromium } from 'playwright-core'
import { serve } from '../server.mjs'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync } from 'node:fs'
const server = serve(0)
await once(server, 'listening')
let browser
try {
  browser = await chromium.launch({
    ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' }),
    args: ['--enable-unsafe-swiftshader', '--disable-background-networking'],
  })
  const page = await browser.newPage({ locale: 'fr-FR', serviceWorkers: 'block', viewport: { width: 1280, height: 800 } })
  const errors = []
  page.on('pageerror', (e) => {
    errors.push(e.message)
    console.error(e.message)
  })
  const root = 'http://localhost:' + server.address().port + '/'
  page.on('request', (req) => {
    if (!req.url().startsWith(root) && !req.url().startsWith('blob:')) errors.push(req.url())
  })
  const press = async (...keys) => {
    for (const k of keys) await page.keyboard.press(k)
  }
  await page.goto(root + '#setup')
  await page.waitForSelector('body:not(.boot)', {state:'attached'})
  // First visit: the sticks, then the realistic setting.
  await press('Enter', 'ArrowDown', 'Enter')
  await press('Escape', 'ArrowUp', 'ArrowUp', 'Enter', 'ArrowUp', 'ArrowUp', 'Enter')
  assert.equal(await page.textContent('#title'), 'Crédits')
  for (const name of ['Three.js', 'UIUC', 'NACA', 'Hitec', 'SOURCES.md'])
    assert((await page.textContent('#content')).includes(name))
  assert(
    await page
      .locator('.sources cite')
      .evaluateAll(
        (items) => items.length === 2 && items.every((node) => getComputedStyle(node).display === 'inline'),
      ),
  )
  await page.screenshot({ path: 'captures/credits.png' })
  await press('Escape', 'Escape')
  await press(
    'KeyK',
    ...Array(5).fill('ArrowLeft'),
    'ArrowDown',
    ...Array(8).fill('ArrowLeft'),
    ...Array(4).fill('ArrowDown'),
    'ArrowLeft',
  )
  assert((await page.textContent('#footer')).includes('Batterie en butée'))
  await press('Escape', 'Escape', 'KeyK', 'ArrowRight', 'ArrowRight', 'ArrowDown', 'ArrowRight')
  await page.waitForSelector('.metrics[data-ready=true]', { timeout: 100000 })
  assert((await page.textContent('#specs')).includes('1,54'))
  mkdirSync('captures', { recursive: true })
  await page.screenshot({ path: 'captures/workshop.png' })
  await press(...Array(9).fill('ArrowDown'))
  const file = page.waitForEvent('download')
  await press('Enter')
  const j = JSON.parse(readFileSync(await (await file).path()))
  assert.equal(j.wing.span, 1.54)
  assert.equal(j.masses.cgPercent, 34)
  await press('ArrowUp', 'ArrowUp', 'Enter')
  await page.waitForFunction(() => document.querySelector('#overlay').hidden)
  // Delay only the edited-aircraft polar computation. G must leave
  // the UI responsive and must not fall back to a synchronous solve.
  await page.addInitScript(() => {
    const send = Worker.prototype.postMessage
    Worker.prototype.postMessage = function (data, ...args) {
      if (data.final && !window.resumeSolve) window.resumeSolve = () => send.call(this, data, ...args)
      else send.call(this, data, ...args)
    }
  })
  await page.reload()
  assert((await page.textContent('#type')).includes('1,54'))
  await press('KeyK', 'ArrowLeft', 'Escape', 'Escape')
  assert((await page.textContent('#type')).includes('1,54'))
  await press('KeyG')
  await page.waitForFunction(() => document.querySelector('#status').textContent.includes('Calcul du trim'))
  await page.evaluate(() => window.resumeSolve())
  await page.waitForFunction(() => parseFloat(document.getElementById('height').textContent) > 1)
  await press(
    'KeyR',
    'KeyK',
    ...Array(7).fill('ArrowDown'),
    ...Array(7).fill('ArrowLeft'),
    'ArrowDown',
    'Enter',
  )
  await page.keyboard.down('KeyZ')
  await page.waitForFunction(() =>
    document.querySelector('#status').textContent.includes('Limite de courant'),
  )
  await page.keyboard.up('KeyZ')
  assert((await page.textContent('#status')).includes('5 A'))
  await page.screenshot({ path: 'captures/current.png' })
  await press('KeyR', 'Escape', 'ArrowUp', 'ArrowUp', 'ArrowUp', 'ArrowLeft', 'Escape')
  const config = () => page.evaluate(() => JSON.parse(localStorage.getItem('volrc.settings')))
  assert.equal((await config()).school, 1)
  assert.equal((await config()).schoolDamage, 1)
  await press('Escape', ...Array(3).fill('ArrowDown'), 'Enter', ...Array(3).fill('ArrowUp'), 'ArrowRight')
  assert.equal((await config()).schoolDamage, 0)
  await press('ArrowUp', 'ArrowRight', 'ArrowUp', 'ArrowRight')
  assert.equal((await config()).setback, 8)
  assert.equal((await config()).fieldAngle, 50)
  await press(...Array(8).fill('ArrowUp'), 'ArrowRight')
  assert.equal((await config()).gust, 0.05)
  assert.deepEqual(errors, [])
  console.log('Worker results, export, persistence, cancel and flight OK')
} finally {
  await browser?.close()
  server.close()
}

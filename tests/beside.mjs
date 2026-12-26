// The real page with the flight calculated beside it, on an emulated phone, in real time.
import { chromium } from 'playwright-core'
import { once } from 'node:events'
import { serve } from '../server.mjs'
import assert from 'node:assert/strict'
import { undrawn } from './stepped.mjs'
const server = serve(0)
await once(server, 'listening')
const url = 'http://localhost:' + server.address().port + '/'
let browser
try {
  browser = await chromium.launch({
    ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' }),
    args: ['--enable-unsafe-swiftshader', '--disable-background-networking', '--disable-component-update', '--disable-sync'],
  })
  const errors = []
  const open = async (settings, prepare) => {
    const context = await browser.newContext({ locale: 'fr-FR',
      viewport: { width: 844, height: 390 },
      isMobile: true,
      hasTouch: true,
      serviceWorkers: 'block',
      userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel) AppleWebKit/537.36 Chrome/159 Mobile Safari/537.36',
    })
    const page = await context.newPage()
    page.setDefaultTimeout(30000)
    page.on('pageerror', (e) => errors.push(e.message))
    await prepare?.(page)
    await page.addInitScript(undrawn)
    await page.addInitScript((settings) => {
      localStorage.setItem('volrc.settings', JSON.stringify({ quality: 0, wind: 0, gust: 0, windRatio: true, modeAsked: 1, fullscreen: 0, ...settings }))
      const Original = window.Worker
      window.answers = 0
      if (!Original) return
      window.Worker = class extends Original {
        constructor(...args) {
          super(...args)
          if (!String(args[0]).includes('flight.js')) return
          window.beside = this
          this.addEventListener('message', ({ data }) => {
            window.answers++
            if (data.state) window.flight = data
          })
        }
      }
    }, settings)
    await page.goto(url)
    await page.waitForFunction(() => document.getElementById('hint').textContent)
    const text = (id) => page.textContent('#' + id)
    return {
      page,
      text,
      press: async (...keys) => {
        for (const key of keys) await page.keyboard.press(key)
      },
      // Wait for a condition on the last state received from the worker.
      until: (test, arg) => page.waitForFunction(test, arg, { polling: 30 }),
      flight: () => page.evaluate(() => structuredClone(window.flight)),
      select: async (name) => {
        for (let i = 0; i < 20; i++) {
          if ((await page.textContent('.row.active')).includes(name)) return
          await page.keyboard.press('ArrowDown')
        }
        throw new Error('Not reached: ' + name)
      },
      close: () => context.close(),
    }
  }

  const everyday = async () => {
    const game = await open({ engine: 2 })
    const { page, text, press, until, flight, select } = game
    await until(() => window.flight?.state.time > 0.3)
    // Keys reach the aircraft.
    await page.keyboard.down('w')
    await until(() => window.flight.state.vel[0] > 3 && window.flight.active)
    await page.keyboard.up('w')
    // Pause, then resume from the same state.
    await press('p')
    await page.waitForTimeout(400)
    const held = await flight()
    await page.waitForTimeout(500)
    assert.equal((await flight()).state.time, held.state.time)
    await press('p')
    await until((t) => window.flight.state.time > t + 0.1, held.state.time)
    const resumed = await flight()
    assert(resumed.state.time < held.state.time + 1)
    // Back to the start. The interrupted flight goes to the log.
    await press('r')
    await until(() => window.flight.state.time < 2 && Math.abs(window.flight.state.x + 14) < 0.1 && !window.flight.active)
    const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('volrc.flights') || '[]'))
    assert.equal((await saved()).length, 1)
    // Final approach down to the sheet, without touching the sticks.
    await press('g')
    await until(() => window.flight.state.z < -2)
    assert((await flight()).active)
    await press('x')
    await until(() => !window.flight.state.trimActive)
    await press('x')
    await until(() => window.flight.state.trimActive)
    await until(() => !document.getElementById('overlay').hidden)
    assert.equal(await text('title'), 'Fiche de vol')
    let log = await saved()
    assert.equal(log.length, 2)
    const end = await flight()
    assert(end.done)
    assert.equal(log[0].duration, end.finished[0]?.duration ?? log[0].duration)
    assert(log[0].landing || log[0].crash)
    // Final again from the sheet, then the workshop during the flight.
    await press('g')
    await until(() => window.flight.state.z < -2 && window.flight.state.time < 3)
    await press('k')
    assert.equal(await text('title'), 'Atelier')
    await page.waitForTimeout(300)
    const waiting = (await flight()).state.time
    await page.waitForTimeout(400)
    assert.equal((await flight()).state.time, waiting)
    await press('Escape')
    // Demonstration, takeoff and climb.
    await select('Circuit de démonstration')
    await press('Enter')
    await until(() => window.flight.state.z < -4 && window.flight.state.time > 4)
    await press('Escape')
    // Calculation back to the page, from the menu.
    await select('Terrain, vue et son')
    await press('Enter')
    await select('Calcul du vol')
    assert((await page.textContent('.row.active')).includes('À côté'))
    await press('ArrowLeft')
    assert((await page.textContent('.row.active')).includes('Dans la page'))
    const answers = await page.evaluate(() => window.answers)
    await press('Escape', 'Escape')
    await page.waitForTimeout(500)
    assert.equal(await page.evaluate(() => window.answers), answers)
    await game.close()
    return 'keys, pause, reset, log, final, trim, workshop, demonstration'
  }
  const glider = async () => {
    const game = await open({ engine: 2, plane: 2 })
    await game.until(() => window.flight?.state.held)
    await game.press('Enter')
    await game.until(() => !window.flight.state.held && window.flight.state.time > 0.5)
    await game.close()
    return 'hand launch'
  }
  // The automatic choice. The clock runs faster or slower while the page measures the device.
  const automatic = async () => {
    for (const [factor, cores, expected] of [
      [40, 4, 'à côté'],
      [40, 1, 'dans la page'],
      [0.05, 4, 'dans la page'],
    ]) {
      const game = await open({}, (page) =>
        page.addInitScript(
          ([factor, cores]) => {
            Object.defineProperty(navigator, 'hardwareConcurrency', { value: cores })
            const now = performance.now.bind(performance)
            performance.now = () => now() * factor
            const frame = requestAnimationFrame.bind(window)
            window.requestAnimationFrame = (f) => {
              performance.now = now
              return frame(f)
            }
          },
          [factor, cores],
        ),
      )
      await game.press('Escape')
      await game.select('Terrain, vue et son')
      await game.press('Enter')
      await game.select('Loupe')
      assert((await game.page.textContent('.row.active')).includes('Selon le niveau'), 'magnifier')
      await game.select('Calcul du vol')
      assert((await game.page.textContent('.row.active')).includes('Auto · ' + expected), expected)
      await game.close()
    }
    return 'automatic choice'
  }
  const finger = async () => {
    const game = await open({ engine: 2, touchMode: 2 })
    const cdp = await game.page.context().newCDPSession(game.page)
    const touch = (type, x, y) =>
      cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ id: 1, x, y }] })
    await touch('touchStart', 200, 250)
    await touch('touchEnd')
    await touch('touchStart', 200, 300)
    await touch('touchMove', 200, 240)
    await touch('touchMove', 200, 180)
    await game.until(() => window.flight?.state.throttle > 0.5 && window.flight.state.vel[0] > 1)
    await touch('touchEnd')
    await game.close()
    return 'finger'
  }
  // The worker breaks during a flight.
  const broken = async () => {
    const game = await open({ engine: 2 })
    await game.until(() => window.flight?.state.time > 0.2)
    await game.page.evaluate(() => window.beside.dispatchEvent(new Event('error', { cancelable: true })))
    await game.until(() => document.body.textContent.includes('Calcul repris dans la page'))
    await inPage(game)
    return 'worker lost'
  }
  // The file is missing on the server.
  const missing = async () => {
    const game = await open({ engine: 2 }, (page) => page.route('**/flight.js*', (r) => r.fulfill({ status: 404 })))
    await inPage(game)
    return 'file missing'
  }
  const absent = async () => {
    const game = await open({ engine: 2 }, (page) => page.addInitScript(() => delete window.Worker))
    await inPage(game)
    return 'no worker'
  }
  async function inPage(game) {
    const answers = await game.page.evaluate(() => window.answers)
    await game.press('Escape')
    await game.select('Circuit de démonstration')
    await game.press('Enter')
    await game.until(() => parseFloat(document.getElementById('height').textContent.replace(',', '.')) > 4)
    assert.equal(await game.page.evaluate(() => window.answers), answers)
    await game.close()
  }
  const done = []
  for (const group of [[everyday, glider], [broken, missing, absent], [automatic, finger]]) done.push(...(await Promise.all(group.map((f) => f()))))
  assert.deepEqual(errors, [])
  console.log('Flight beside the page: ' + done.join(', ') + ' OK')
} finally {
  await browser?.close()
  server.close()
  server.closeAllConnections()
}

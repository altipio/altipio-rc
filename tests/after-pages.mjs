// « Après le choc »: one check for each fault that a new player found. Television, computer and
// phone, stepped by hand. The last flight runs in real time, calculated on another core.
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
const mobile = 'Mozilla/5.0 (Linux; Android 14; Pixel) AppleWebKit/537.36 Chrome/159 Mobile Safari/537.36'
const devices = {
  tv: { viewport: { width: 960, height: 540 }, userAgent: 'Mozilla/5.0 (Linux; Android 12; BRAVIA 4K) AppleWebKit/537.36 Chrome/159 Safari/537.36' },
  pc: { viewport: { width: 1280, height: 720 } },
  phone: { viewport: { width: 740, height: 360 }, userAgent: mobile, hasTouch: true, isMobile: true },
  upright: { viewport: { width: 390, height: 780 }, userAgent: mobile, hasTouch: true, isMobile: true },
}
const errors = []
const known = { detail: 0, engine: 1, windRatio: true, modeAsked: 1, school: 0, wind: 0, gust: 0, fullscreen: 0 }
// `settings` null is a first visit.
async function open(device, settings = {}, more = {}, real = false) {
  const context = await browser.newContext({ locale:'fr-FR', serviceWorkers: 'block', ...devices[device] })
  const page = await context.newPage()
  page.setDefaultTimeout(45000)
  page.on('pageerror', (e) => {
    errors.push(e.message)
    console.log(e.stack.slice(0, 400))
  })
  await page.addInitScript(undrawn)
  if (!real) await page.addInitScript(stepped)
  await page.addInitScript((entries) => {
    if (location.protocol === 'about:' || localStorage.getItem('volrc.ready')) return
    localStorage.setItem('volrc.ready', '1')
    for (const [key, value] of Object.entries(entries)) localStorage.setItem('volrc.' + key, JSON.stringify(value))
  }, { ...(settings && { settings: { ...known, ...settings } }), ...more })
  await page.goto(url + (settings ? '' : '#setup'))
  await page.waitForSelector('body:not(.boot)', {state:'attached'})
  const advance = (n = 1, ms = 50) => (real ? page.waitForTimeout(40 * n) : page.evaluate(([n, ms]) => window.advance(n, ms), [n, ms]))
  await advance(2)
  const t = {
    context, page, advance,
    text: (selector) => page.textContent(selector),
    closed: () => page.evaluate(() => document.getElementById('overlay').hidden),
    stored: (key) => page.evaluate((k) => JSON.parse(localStorage.getItem('volrc.' + k)), key),
    number: async (id) => parseFloat((await page.textContent('#' + id)).replace(',', '.').replace('−', '-')),
    active: () => page.textContent('.row.active'),
    async press(...keys) {
      for (const key of keys) {
        await page.keyboard.press(key)
        await advance()
      }
    },
    async tap(selector) {
      const b = await page.locator(selector).first().boundingBox()
      await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2)
      await advance(2)
    },
    // Full power, a climb, then the nose goes down until the end. Ends on the image of the crash.
    async crash(stay = 0) {
      await page.keyboard.down('PageUp')
      let phase = 0,
        up = 0
      for (let i = 0; i < 700; i++) {
        await advance(real ? 2 : 1)
        const status = await t.text('#status')
        if (status.startsWith('Choc')) break
        assert(i < 699, 'no crash: ' + status)
        const speed = await t.number('speed'),
          height = await t.number('height')
        if (!phase && speed > 11) {
          await page.keyboard.down('ArrowDown')
          phase = 1
        } else if (phase === 1 && height > 1) {
          await page.keyboard.up('ArrowDown')
          phase = 2
        } else if (phase === 2 && height > (stay ? 6 : 14) && ++up > stay) {
          await page.keyboard.down('ArrowUp')
          phase = 3
        }
      }
      for (const key of ['PageUp', 'ArrowDown', 'ArrowUp']) await page.keyboard.up(key)
    },
    // Entirely inside the page and not hidden by anything.
    seen: (selector) => page.evaluate((selector) => {
      const node = document.querySelector(selector),
        b = node?.getBoundingClientRect()
      if (!b?.width || b.top < 0 || b.left < 0 || b.bottom > innerHeight || b.right > innerWidth) return false
      return [b.top + 3, (b.top + b.bottom) / 2, b.bottom - 3].every((y) => {
        const top = document.elementFromPoint((b.left + b.right) / 2, y)
        return node.contains(top) || top?.contains(node)
      })
    }, selector),
  }
  return t
}
const checks = {
  // Faults 1, 2, 6 and 7: the crash is seen, then its sheet has the cause above and the way out below.
  async sheet() {
    for (const device of ['tv', 'pc', 'phone']) {
      const t = await open(device)
      await t.crash()
      assert(await t.closed(), 'the crash is hidden at once')
      await t.advance(36)
      assert(await t.closed(), 'less than two seconds to see it')
      await t.advance(6)
      assert(!(await t.closed()))
      if (device === 'phone') await t.tap('#title')
      assert.equal(await t.text('#title'), 'Fiche de vol')
      const verdict = await t.text('.verdict')
      assert(/^0 \/ 10/.test(verdict) && /(piqué|dos|tranche|Décroché)/.test(verdict) && !/cible|axe/.test(verdict), verdict)
      assert((await t.active()).includes('Remise en piste'))
      for (const part of ['.verdict', '.row.active', '[data-row="4"]']) assert(await t.seen(part), device + ' hides ' + part)
      await picture(t.page, 'captures/choc-' + device + '.jpg')
      // Walking through the list keeps the result and the way out in place.
      if (device !== 'phone') {
        for (let i = 0; i < 5; i++) {
          await t.press('ArrowDown')
          for (const part of ['.verdict', '.row.active', '[data-row="3"]']) assert(await t.seen(part), device + ' ' + i + ' hides ' + part)
        }
        await t.press('Enter')
      } else await t.tap('[data-row="3"]')
      assert(await t.closed())
      assert(!(await t.text('#status')).includes('Choc'))
      assert((await t.number('speed')) < 1, device + ' ' + (await t.text('#speed')) + ' m/s, ' + (await t.text('#status')))
      if (device === 'pc') {
        // The wait can be cut short.
        await t.crash()
        await t.press('Enter')
        assert.equal(await t.text('#title'), 'Fiche de vol')
        await t.press('KeyR')
        assert(await t.closed())
        // Placing the aircraft again during the wait never opens a sheet later.
        await t.crash()
        await t.press('KeyR')
        await t.advance(60)
        assert(await t.closed())
      }
      await t.context.close()
    }
  },
  // Fault 3: answered with the remote control, the question of the throttle never comes back.
  async mode() {
    const t = await open('tv', null)
    assert.equal(await t.text('#title'), 'Où sont les gaz ?')
    const choice = () => t.text('.row.active')
    if (!(await choice()).includes('gauche')) await t.press('ArrowDown')
    const kept = await choice()
    assert(kept.includes('gauche'))
    // A transmitter moves on the same page: the answer given by hand stays.
    const push = (value, n = 3) => t.page.evaluate(([v, n]) => {
      if (!window.pads.length) window.pads.push({ connected: true, index: 0, id: 'Radio USB', axes: [0, 0, 0, -1, -1, -1], buttons: [] })
      window.pads[0].axes[0] = v
      window.advance(n, 50)
    }, [value, n])
    await push(0)
    for (let i = 0; i < 4; i++) {
      await push(1, 8)
      await push(-1, 8)
    }
    await push(0, 8)
    assert.equal(await t.text('#title'), 'Où sont les gaz ?')
    assert.equal(await choice(), kept)
    await t.press('Enter')
    assert.equal(await t.text('#title'), 'Assistant des manches')
    assert((await t.text('#content')).startsWith('Mode 2'))
    await t.context.close()

    // The transmitter comes later: straight to its setup, with the same answer.
    const u = await open('tv', null)
    if (!(await u.active()).includes('gauche')) await u.press('ArrowDown')
    await u.press('Enter', 'Enter')
    assert(await u.closed())
    await u.page.evaluate(() => {
      window.pads.push({ connected: true, index: 0, id: 'Radio USB', axes: [0, 0, 0, -1, -1, -1], buttons: [] })
      window.advance(4, 50)
      window.pads[0].axes[0] = 1
      window.advance(12, 50)
    })
    assert.equal(await u.text('#title'), 'Assistant des manches')
    assert((await u.text('#content')).startsWith('Mode 2'), await u.text('#content'))
    assert.equal((await u.stored('settings')).touchMode, 2)
    await u.context.close()
  },
  // Faults 4 and 5: the first flight proposes the school setting, then says one thing at a time.
  async coach() {
    const t = await open('pc', null)
    await t.press('Enter')
    assert.equal(await t.text('#title'), 'Votre premier vol')
    assert((await t.active()).includes('École'))
    await picture(t.page, 'captures/premier-vol.jpg')
    await t.press('Enter')
    assert(await t.closed())
    const s = await t.stored('settings')
    assert(s.school === 1 && s.wind === 0 && s.rate === 0.7, JSON.stringify(s))
    const steps = [],
      hint = async () => {
        const text = (await t.text('#hint')).trim()
        if (text && steps.at(-1) !== text) steps.push(text)
      }
    await t.page.keyboard.down('KeyW')
    for (let i = 0; i < 400 && (await t.number('height')) < 5.5; i++) {
      await t.advance()
      await hint()
      if (steps.at(-1).includes('Tirez')) await t.page.keyboard.down('ArrowDown')
      if (steps.length === 3 && i % 3) await t.page.keyboard.up('ArrowDown')
    }
    await t.page.keyboard.up('KeyW')
    await t.page.keyboard.up('ArrowDown')
    await t.advance(2)
    await hint()
    await picture(t.page, 'captures/consigne.jpg')
    await t.page.keyboard.down('KeyS')
    await t.advance(16)
    await t.page.keyboard.up('KeyS')
    await t.advance(2)
    assert.equal(steps.filter((x) => /(axe est tenu|Tirez|Laissez monter|50 %)/.test(x)).length, 4, steps.join(' | '))
    assert(!/(axe est tenu|Tirez|Laissez monter|50 %)/.test(await t.text('#hint')))
    // It came only once, and never comes back by itself on the next visit.
    await t.page.reload()
    await t.page.waitForSelector('body:not(.boot)', {state:'attached'})
    await t.advance(2)
    assert(await t.closed())
    await t.context.close()
    // Realistic: the pilot keeps the runway.
    const u = await open('pc')
    await u.page.keyboard.down('KeyW')
    await u.advance(10)
    assert((await u.text('#hint')).includes('rester sur la piste'))
    await u.context.close()
  },
  // Fault 8: no letters on a television, and a sign while the list goes on.
  async list() {
    const t = await open('tv')
    await t.press('Enter')
    const labels = await t.page.locator('#content .row b').allTextContents()
    assert(labels.length > 10 && !labels.some((x) => /^[A-Z]$/.test(x)), labels.join())
    assert(await t.page.locator('#more').getAttribute('hidden') === null && (await t.text('#more')).includes('Suite'))
    await picture(t.page, 'captures/menu-suite.jpg')
    for (let i = 0; i < 40 && !(await t.page.evaluate(() => document.getElementById('more').hidden)); i++) await t.press('ArrowDown')
    assert(await t.page.evaluate(() => document.getElementById('more').hidden))
    await t.press('Escape')
    await t.page.keyboard.down('PageUp')
    await t.advance(6)
    assert.equal(await t.text('#hint'), 'Gaz à 80 % · La dérive garde la piste')
    await t.context.close()
    const u = await open('pc')
    await u.press('Escape')
    assert((await u.page.locator('#content .row b').allTextContents()).includes('R'))
    await u.context.close()
  },
  // Faults 9, 10 and 11.
  async phone() {
    const t = await open('upright', null)
    await t.tap('#title')
    assert((await t.text('#content')).includes('paysage'))
    await t.tap('.row')
    await t.tap('.row')
    assert(await t.closed())
    assert(await t.seen('#rotate button'))
    assert((await t.text('#rotate')).includes('verrou'))
    await picture(t.page, 'captures/portrait.jpg')
    await t.tap('#rotate [data-code="Escape"]')
    assert.equal(await t.text('#title'), 'Vol libre')
    assert(!(await t.page.locator('#rotate').isVisible()))
    await t.context.close()

    const u = await open('phone')
    await u.tap('#world')
    const hidden = (yes) => u.page.waitForFunction((yes) => document.getElementById('overlay').hidden === yes, yes, { polling: 20 })
    await u.page.goBack()
    await hidden(false)
    assert.equal(await u.text('#title'), 'Vol libre')
    await u.page.goBack()
    await hidden(true)
    await u.advance(1)
    assert((await u.text('#status')).includes('Encore Retour'))
    // Later, Back opens the menu again instead of leaving.
    await u.page.waitForTimeout(2100)
    await u.page.goBack()
    await hidden(false)
    const colours = await u.page.evaluate(() => [0, 1].map((i) => getComputedStyle(document.getElementById('knob' + i)).backgroundColor))
    assert(colours[0] !== colours[1], colours.join())
    // Twice in a row leaves for good.
    await u.page.evaluate(() => {
      history.back()
      addEventListener('popstate', () => setTimeout(() => history.back(), 50), { once: true })
    })
    await u.page.waitForURL('about:blank')
    await u.context.close()
  },
  // Fault 12: nothing is new for somebody who has just arrived.
  async hangar() {
    const t = await open('pc', null)
    await t.press('Enter', 'Enter', 'KeyO')
    const marks = await t.page.locator('.line .mark').allTextContents()
    assert(!marks.includes('Nouveau') && marks.includes('Pour commencer'), marks.join())
    await t.context.close()
    const u = await open('pc', {}, { hangar: { alouette: 1 } })
    await u.press('KeyO')
    assert((await u.page.locator('.line .mark').allTextContents()).includes('Nouveau'))
    await u.context.close()
  },
  // « Rends-moi l'avion »: back in the air five seconds before, after a countdown.
  async rewind() {
    const t = await open('tv')
    await t.crash(110)
    await t.advance(44)
    const flights = (await t.stored('flights')).length
    await t.press('ArrowDown')
    assert((await t.active()).includes('Rends-moi'))
    await t.press('Enter')
    assert(await t.closed())
    await t.advance(8)
    assert((await t.text('#status')).includes('Retour en arrière'))
    await t.advance(30)
    assert((await t.text('#status')).includes('Reprenez'))
    assert.equal(await t.text('#count'), '3')
    const height = await t.number('height'),
      speed = await t.number('speed')
    assert(height > 0.5 && speed > 9, height + ' m, ' + speed + ' m/s')
    await picture(t.page, 'captures/reprise.jpg')
    await t.advance(50)
    assert.equal(await t.number('height'), height)
    await t.advance(12)
    assert(!(await t.page.locator('#count').isVisible()))
    assert((await t.text('#status')).includes('hors records'))
    assert((await t.number('speed')) > 5)
    assert(parseInt(await t.text('#throttle')) > 50, 'the motor goes on')
    // The next crash is marked, and can be taken back as well.
    await t.page.keyboard.down('ArrowUp')
    for (let i = 0; i < 200 && !(await t.text('#status')).startsWith('Choc'); i++) await t.advance()
    await t.page.keyboard.up('ArrowUp')
    await t.advance(44)
    const log = await t.stored('flights')
    assert.equal(log.length, flights + 1)
    assert(log[0].resumed && !log[1].resumed)
    assert((await t.text('.details')).includes('Vol repris'))
    assert(await t.page.locator('[data-row="4"]').count())
    await t.context.close()
  },
  // A challenge ends there: its record is never beaten by a flight taken back.
  async challenge() {
    const t = await open('tv')
    await t.press('Enter')
    for (let i = 0; i < 25 && !(await t.active()).startsWith('Défis'); i++) await t.press('ArrowDown')
    await t.press('Enter', 'Enter')
    assert(await t.closed())
    await t.crash()
    await t.advance(44)
    assert((await t.text('.score')).length > 5)
    for (let i = 0; i < 6 && !(await t.active()).includes('Rends-moi'); i++) await t.press('ArrowDown')
    const records = await t.stored('records')
    await t.press('Enter')
    await t.advance(105)
    assert(!(await t.page.locator('#count').isVisible()))
    assert((await t.text('#type')).includes('m'))
    assert(!(await t.text('#status')).includes('Choc'))
    assert.deepEqual(await t.stored('records'), records)
    await t.context.close()
  },
  // The same with the flight calculated on another core, in real time.
  async beside() {
    const t = await open('tv', { engine: 2 }, {}, true)
    await t.crash()
    await t.page.waitForFunction(() => !document.getElementById('overlay').hidden)
    await t.press('ArrowDown', 'Enter')
    await t.page.waitForFunction(() => document.getElementById('count').textContent === '3')
    const height = await t.number('height')
    assert(height > 0.3)
    await t.page.waitForFunction(() => document.getElementById('count').hidden)
    await t.page.waitForTimeout(150)
    assert(!(await t.text('#status')).startsWith('Choc'))
    assert(Math.abs((await t.number('height')) - height) < 9)
    await t.context.close()
  },
}
const only = process.argv[2]
let bad = 0
try {
  for (const [name, check] of Object.entries(checks)) {
    if (only && !only.split(',').includes(name)) continue
    const start = Date.now()
    try {
      await check()
      console.log('OK', name, ((Date.now() - start) / 1000).toFixed(1) + ' s')
    } catch (e) {
      bad++
      console.log('FAILED', name, e.stack.split('\n').slice(0, 6).join('\n'))
    }
  }
  assert.deepEqual(errors, [])
  assert.equal(bad, 0)
  console.log('After the crash, pages OK')
} finally {
  await browser.close()
  server.close()
}

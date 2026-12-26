// A television without a touchscreen, then a transmitter alone. No page key has a code,
// as with many remotes. The loop is stepped by hand.
import { chromium } from 'playwright-core'
import { once } from 'node:events'
import { serve } from '../server.mjs'
import assert from 'node:assert/strict'
import { picture, stepped, undrawn } from './stepped.mjs'
const server = serve(0)
await once(server, 'listening')
const url = 'http://localhost:' + server.address().port + '/'
let browser
try {
  browser = await chromium.launch({
    ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' }),
    args: ['--enable-unsafe-swiftshader', '--disable-background-networking', '--disable-component-update', '--disable-sync'],
  })
  const context = await browser.newContext({ locale: 'fr-FR',
    viewport: { width: 960, height: 540 },
    serviceWorkers: 'block',
    userAgent: 'Mozilla/5.0 (Linux; Android 12; BRAVIA 4K) AppleWebKit/537.36 Chrome/159 Safari/537.36',
  })
  const page = await context.newPage()
  page.setDefaultTimeout(20000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(undrawn)
  await page.addInitScript(stepped)
  await page.addInitScript(() => {
    window.remote = (key, keyCode = 0) => {
      const e = new KeyboardEvent('keydown', { key, code: '', keyCode, cancelable: true, bubbles: true })
      document.body.dispatchEvent(e)
      document.body.dispatchEvent(new KeyboardEvent('keyup', { key, code: '', keyCode, bubbles: true }))
      return e.defaultPrevented
    }
    if (!localStorage.getItem('volrc.settings'))
      localStorage.setItem('volrc.settings', JSON.stringify({ quality: 0, engine: 1, windRatio: true, modeAsked: 1 }))
  })
  await page.goto(url)
  const text = (id) => page.textContent('#' + id)
  const title = async (expected) => assert.equal(await text('title'), expected)
  const advance = (n, ms = 100) => page.evaluate(([n, ms]) => window.advance(n, ms), [n, ms])
  const press = async (...list) => {
    let handled
    for (const key of list) handled = await page.evaluate((k) => window.remote(k), key)
    await advance(1)
    return handled
  }
  const shot = (name) => picture(page, 'captures/tv-' + name + '.jpg')
  const inside = async () =>
    page.evaluate(() => {
      const r = document.querySelector('.row.active').getBoundingClientRect()
      return r.top >= 0 && r.bottom <= innerHeight
    })
  // Walk with the arrows until a line is selected. Every step must stay on screen.
  const select = async (name) => {
    for (let i = 0; i < 20; i++) {
      if ((await page.textContent('.row.active')).includes(name)) return
      await press('ArrowDown')
      assert(await inside(), name)
    }
    throw new Error('Not reached: ' + name)
  }
  await advance(2)
  assert((await text('hint')).includes('OK'))
  await shot('depart')
  await press('Enter')
  await title('Vol libre')
  await shot('menu')
  // Back closes the main menu. Only a second one right after is left to the system.
  assert.equal(await press('GoBack'), true)
  assert(await page.evaluate(() => document.getElementById('overlay').hidden))
  assert((await text('status')).includes('Encore Retour'))
  assert.equal(await press('GoBack'), false)
  await press('Enter')
  await title('Vol libre')
  await select('Terrain, vue et son')
  await press('Enter')
  await select('Heure')
  await press('ArrowRight')
  assert((await page.textContent('.row.active')).includes('16 h'))
  await select('Son')
  assert.equal(await press('GoBack'), true)
  await title('Vol libre')
  for (const [name, expected] of [
    ['Radio et commandes', 'Radio et commandes'],
    ['Aide au pilotage', 'Aide au pilotage'],
    ['Fiche de vol', 'Fiche de vol'],
    ['Modifier l’avion', 'Atelier'],
    ['Langue et unités', 'Langue et unités'],
    ['Crédits', 'Crédits'],
  ]) {
    const grouped = ['Atelier', 'Langue et unités', 'Crédits'].includes(expected)
    if (grouped) {
      await select('Langue, atelier, crédits')
      await press('Enter')
    }
    await select(name)
    await press('Enter')
    await title(expected)
    if (name.startsWith('Aide')) await shot('aide')
    await press('GoBack')
    if (grouped) {
      await title('Langue, atelier, crédits')
      await press('GoBack')
    }
    // Help and the empty log return to the flight.
    if (await page.evaluate(() => document.getElementById('overlay').hidden)) await press('Enter')
    await title('Vol libre')
  }
  await select('Radio et commandes')
  await press('Enter')
  await select('Sauvegarde')
  await press('Enter')
  await title('Sauvegarde des réglages')
  await press('GoBack')
  await title('Radio et commandes')
  assert((await page.textContent('.row.active')).includes('Sauvegarde'))
  await press('GoBack')
  // The history entry behind the system Back key goes up one page at a time.
  await select('Radio et commandes')
  await press('Enter')
  await page.waitForFunction(() => history.state?.volrc, null, { polling: 30 })
  await page.goBack()
  await title('Vol libre')
  // From the main menu it goes back to the flight, and stays in the game.
  await page.goBack()
  await page.waitForFunction(() => document.getElementById('overlay').hidden, null, { polling: 30 })
  await advance()
  assert((await text('status')).includes('Encore Retour'))
  assert(await page.evaluate(() => history.state?.volrc))
  await press('Enter')
  await title('Vol libre')
  // Fly with the keys of the remote, pause from its media key.
  await select('Reprendre')
  await press('Enter')
  await press('MediaPlayPause')
  assert((await text('status')).includes('OK'))
  await press('Enter')
  assert(!(await text('status')).includes('Pause'))

  // From here on, the transmitter only. Android order: X Y RX RY Z RZ and two extras.
  const move = (i, v, n = 1) =>
    page.evaluate(
      ([i, v, n]) => {
        window.pads.at(-1).axes[i] = v
        window.advance(n, 100)
      },
      [i, v, n],
    )
  const [ROLL, PITCH, YAW, GAS] = [0, 1, 2, 4]
  await page.evaluate(() => {
    const pad = (index, id, axes) => ({ index, id, connected: true, axes, buttons: [], mapping: '' })
    window.pads = [pad(0, 'built-in', [0, 0, 0, 0]), pad(1, 'transmitter', [0, 0, 0, -1, -1, -1, -1, 0])]
  })
  await advance(5)
  assert(await page.evaluate(() => document.getElementById('overlay').hidden))
  await move(ROLL, 1, 2)
  await move(ROLL, 0, 2)
  await title('Où sont les gaz ?')
  await page.keyboard.press('Enter')
  await advance(24)
  await title('Assistant des manches')
  await shot('assistant')
  for (const i of [ROLL, PITCH, YAW]) {
    await move(i, 1, 6)
    await move(i, -1, 6)
    await move(i, 0, 5)
  }
  for (const v of [-0.6, -0.2, 0.3, 0.8]) await move(GAS, v)
  await move(GAS, 1, 22)
  await move(GAS, -1, 18)
  await title('Essayez vos manches')
  const nudge = async (i, v) => {
    await move(i, v)
    await move(i, 0)
  }
  await move(YAW, 1, 22)
  await move(YAW, 0)
  // Four spare channels: a switch may pause, another one restart.
  await title('Affectation')
  assert((await text('content')).includes('Pause'))
  await move(5, 1, 2)
  assert((await text('content')).includes('Remise en piste'))
  await nudge(YAW, 1)
  assert(await page.evaluate(() => document.getElementById('overlay').hidden))
  await move(5, -1, 2)
  await move(5, 1, 2)
  assert((await text('status')).includes('Pause'))
  await nudge(YAW, -1)
  await title('Vol libre')
  // Every page opens and closes with the sticks.
  const seek = async (name) => {
    for (let i = 0; i < 20; i++) {
      if ((await page.textContent('.row.active')).includes(name)) return
      await nudge(PITCH, 1)
    }
    throw new Error('Not reached: ' + name)
  }
  await seek('Volets')
  await nudge(ROLL, 1)
  assert((await page.textContent('.row.active')).includes('50 %'))
  await nudge(ROLL, -1)
  await seek('Reprendre')
  await nudge(YAW, 1)
  assert(await page.evaluate(() => document.getElementById('overlay').hidden))
  await advance(3)
  await move(GAS, 0, 1)
  assert.equal(await text('throttle'), '50 %')
  await move(GAS, -1, 1)
  // Menu gesture, new flight, final approach.
  await page.evaluate(() => {
    Object.assign(window.pads.at(-1).axes, { 0: 1, 1: -1, 2: -1 })
    window.advance(21, 100)
    Object.assign(window.pads.at(-1).axes, { 0: 0, 1: 0, 2: 0 })
    window.advance(1)
  })
  await title('Vol libre')
  await seek('Recommencer en finale')
  await nudge(YAW, 1)
  await advance(4)
  assert(parseFloat(await text('height')) > 1)
  await shot('finale')
  // Remembered at the next visit, even behind the built-in device.
  await page.evaluate(() => {
    window.name = JSON.stringify(window.pads)
  })
  await page.reload()
  await page.evaluate(() => {
    window.pads = JSON.parse(window.name)
    window.advance(4)
  })
  assert((await text('input')).startsWith('Radio'))
  // Old Android browsers expose four channels and lose the throttle.
  await page.evaluate(() => {
    localStorage.clear()
  })
  await page.reload()
  await page.evaluate(() => {
    window.pads = [{ index: 0, id: 'old', connected: true, axes: [0, 0, 0, 0], buttons: [] }]
    window.advance(3, 100)
  })
  await move(0, 1, 2)
  await move(0, 0, 3)
  await page.keyboard.press('Enter')
  await advance(24)
  for (const i of [0, 1, 2]) {
    await move(i, 1, 6)
    await move(i, -1, 6)
    await move(i, 0, 5)
  }
  await advance(80)
  assert((await text('footer')).includes('voie 6'))
  assert.deepEqual(errors, [])
  console.log('Remote control, late transmitter without a layout and transmitter alone OK')
} catch (error) {
  await browser?.contexts()[0]?.pages()[0]?.screenshot({ path: '.tmp/television.png' }).catch(() => {})
  throw error
} finally {
  await browser?.close()
  server.close()
}

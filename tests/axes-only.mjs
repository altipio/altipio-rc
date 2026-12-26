// A transmitter with four axes and nothing else: no button, key, mouse, finger or remote.
// Everything below is done by moving two sticks. The throttle has no spring.
import { chromium } from 'playwright-core'
import { once } from 'node:events'
import { serve } from '../server.mjs'
import assert from 'node:assert/strict'
import { picture, stepped, undrawn } from './stepped.mjs'
const server = serve(0)
await once(server, 'listening')
const url = 'http://localhost:' + server.address().port + '/'
const physical = {
  1: ['rudder', 'elevator', 'aileron', 'throttle'],
  2: ['rudder', 'throttle', 'aileron', 'elevator'],
}
let browser
async function trial(mode, size, order) {
  const context = await browser.newContext({ locale: 'fr-FR',
    viewport: size,
    serviceWorkers: 'block',
    userAgent: 'Mozilla/5.0 (Linux; Android 12; BRAVIA 4K) AppleWebKit/537.36 Chrome/159 Safari/537.36',
  })
  const page = await context.newPage()
  page.setDefaultTimeout(20000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(undrawn)
  await page.addInitScript(stepped)
  // Economy picture and no worker, for a loop stepped by hand. Nothing else is prepared.
  await page.addInitScript(() => {
    if (!localStorage.length) localStorage.setItem('volrc.settings', JSON.stringify({ quality: 0, engine: 1, wind: 0, gust: 0, windRatio: true }))
  })
  await page.goto(url)
  const text = (id) => page.textContent('#' + id)
  const title = async (expected) => assert.equal(await text('title'), expected)
  const advance = (n, ms = 50) => page.evaluate(([n, ms]) => window.advance(n, ms), [n, ms])
  const hidden = () => page.evaluate(() => document.getElementById('overlay').hidden)
  const active = () => page.textContent('.row.active')
  // Physical positions: left then right, horizontal then vertical, right and up positive.
  const spot = Object.fromEntries(physical[mode].map((name, i) => [name, i]))
  const put = (i, v, n = 3) =>
    page.evaluate(
      ([channel, v, n]) => {
        const { axes } = window.pads[0]
        const from = axes[channel]
        for (let k = 1; k <= 3; k++) {
          axes[channel] = from + ((v - from) * k) / 3
          window.advance(1, 50)
        }
        window.advance(n, 50)
      },
      [order[i], v, n],
    )
  // Pulling the elevator is down.
  const go = (name, v, n) => put(spot[name], name === 'elevator' ? -v : v, n)
  const nudge = async (name, v) => {
    await go(name, v, 1)
    await go(name, 0, 2)
  }
  const seek = async (name) => {
    for (let i = 0; i < 24; i++) {
      if ((await active()).includes(name)) return
      await nudge('elevator', 1)
    }
    throw new Error('Not reached: ' + name + ' in ' + (await text('title')))
  }
  const enter = () => nudge('rudder', 1)
  const back = () => nudge('rudder', -1)
  // Seen from three metres: text of 13 pixels at least on a 540 line screen, mostly 16 and
  // more, and five percent free around it.
  const legible = async () => {
    const found = await page.evaluate(() => {
      const unit = innerHeight / 540
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
      const list = []
      const clip = document.getElementById('content').getBoundingClientRect()
      while (walker.nextNode()) {
        const e = walker.currentNode.parentElement
        if (!walker.currentNode.data.trim() || !e.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue
        const r = e.getBoundingClientRect()
        // Lines outside the scrolled list are not on screen.
        if (e.closest('#content') && (r.bottom > clip.bottom + 1 || r.top < clip.top - 1)) continue
        let zoom = 1
        for (let p = e; p; p = p.parentElement) zoom *= Number(getComputedStyle(p).zoom) || 1
        const size = (parseFloat(getComputedStyle(e).fontSize) * zoom) / unit
        if (size < 12.9) list.push('size ' + size.toFixed(1) + ' ' + e.textContent.slice(0, 40))
        if (r.left < 46 * unit || r.right > innerWidth - 46 * unit || r.top < 25 * unit || r.bottom > innerHeight - 25 * unit)
          list.push('margin ' + [r.left, r.top, r.right, r.bottom].map(Math.round) + ' ' + e.textContent.slice(0, 40))
      }
      return list
    })
    assert.deepEqual(found, [], await text('title'))
  }
  // Every page must tell which stick answers, inside the screen.
  const helped = async () => {
    const [foot, inside] = await page.evaluate(() => {
      const f = document.getElementById('footer'),
        r = f.getBoundingClientRect()
      return [f.textContent, r.bottom <= innerHeight && r.height > 10]
    })
    assert(/manche|dérive/i.test(foot), (await text('title')) + ' without help: ' + foot)
    assert(inside, (await text('title')) + ', help outside the screen')
    await legible()
  }
  const gesture = async (n) => {
    await page.evaluate(
      ([list, n]) => {
        for (const [i, v] of list) window.pads[0].axes[i] = v
        window.advance(n, 50)
      },
      [[['throttle', -1], ['elevator', 1], ['rudder', -1], ['aileron', 1]].map(([k, v]) => [order[spot[k]], v]), n],
    )
  }
  const release = async () => {
    for (const k of ['elevator', 'rudder', 'aileron']) await go(k, 0, 1)
  }

  // First launch. The mode is asked, and nothing moves without the pilot.
  await advance(3)
  await title('Où sont les gaz ?')
  assert((await active()).includes('Gaz à droite'))
  await page.evaluate(() => window.pads.push({ index: 0, id: 'four axes', connected: true, axes: [0, 0, 0, 0], buttons: [] }))
  await page.evaluate((i) => (window.pads[0].axes[i] = -1), order[spot.throttle])
  await advance(5)
  await nudge('aileron', 1)
  assert((await active()).includes('Gaz à droite'), 'the first movement only wakes the radio')
  await helped()
  if (mode === 2) {
    await advance(12)
    // The throttle stays where it is put. Its way back must not change the choice again.
    await go('throttle', 1, 6)
    assert((await active()).includes('Gaz à gauche'))
    await go('throttle', -1, 6)
    assert((await active()).includes('Gaz à gauche'))
  }
  await picture(page, 'captures/tv-mode.jpg')
  await advance(70)
  await title('Où sont les gaz ?')
  for (let i = 0; i < 40 && (await text('title')) !== 'Assistant des manches'; i++) await advance(5)
  await title('Assistant des manches')
  // The setup waits for the sticks to rest before reading their center.
  for (let i = 0; i < 12; i++) await put(spot.aileron, i % 2 ? 0.3 : -0.3, 0)
  assert.match(await text('content'), /Bouge encore/)
  await put(spot.aileron, 0, 60)
  assert.match(await text('content'), /Ailerons/)
  await go('aileron', 1, 14)
  await go('aileron', -1, 14)
  await go('aileron', 0, 12)
  await go('elevator', 1, 14)
  await go('elevator', -1, 14)
  await go('elevator', 0, 12)
  await go('rudder', 1, 14)
  await go('rudder', -1, 14)
  await go('rudder', 0, 12)
  for (const v of [-0.5, 0, 0.5, 1]) await go('throttle', v, 2)
  await advance(40)
  await go('throttle', -1, 40)
  await title('Essayez vos manches')
  await helped()
  assert(!(await text('content')).includes('échangés'))
  // Trying the sticks, even the rudder, does not leave the page.
  for (const k of ['aileron', 'elevator', 'rudder'])
    for (const v of [1, -1]) await go(k, v, 12)
  await release()
  await title('Essayez vos manches')
  await go('aileron', 0.9, 2)
  await picture(page, 'captures/tv-essai.jpg')
  await go('aileron', 0, 2)
  await go('rudder', 1, 45)
  await go('rudder', 0, 3)
  // The first visit goes on with the choice of the first flight, with the sticks alone.
  await title('Votre premier vol')
  assert((await active()).includes('École'))
  await helped()
  await seek('Réaliste')
  await enter()
  assert(await hidden(), 'flight after the setup')
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('volrc.radio.four axes')))
  assert.equal(stored.mode, mode)
  assert.equal(stored.type, 'rc')
  for (const [k, c] of Object.entries(stored.map)) assert.equal(c.index, order[spot[k]], k)

  // Take off, then pause in the air. The aircraft waits from the start of the gesture.
  await advance(6)
  assert.equal(await text('throttle'), '0 %')
  const height = async () => parseFloat((await text('height')).replace(',', '.'))
  const climb = async () => {
    await go('throttle', 0.7, 70)
    await go('elevator', 0.3, 0)
    for (let i = 0; i < 60 && (await height()) < 2; i++) await advance(2)
    await go('elevator', 0.04, 0)
    for (let i = 0; i < 80 && (await height()) < 25; i++) await advance(5)
    await go('elevator', 0, 0)
    assert((await height()) >= 25, 'airborne ' + (await height()) + ' ' + (await text('status')))
  }
  await climb()
  await gesture(8)
  const held = await height()
  assert.match(await text('status'), /attente/)
  await legible()
  await gesture(14)
  assert.equal(await height(), held)
  assert(await hidden())
  // Changed mind: the flight goes on.
  await release()
  assert(await hidden())
  await go('throttle', 0.8, 10)
  await gesture(44)
  await title('Vol libre')
  // The throttle can be opened again before resuming, and never moves the selection.
  await release()
  const before = await active()
  await go('throttle', 0.7, 30)
  assert.equal(await active(), before)
  await helped()
  await enter()
  assert(await hidden())
  await advance(2)
  assert.equal(await text('throttle'), '85 %')

  // Every page opens, explains itself, and closes. Parked, as two pages return to the flight.
  await gesture(44)
  await release()
  await seek('Remise en piste')
  await enter()
  await advance(3)
  await gesture(44)
  await release()
  for (const [name, expected] of [
    ['Terrain, vue et son', 'Terrain, vue et son'],
    ['Radio et commandes', 'Radio et commandes'],
    ['Aide au pilotage', 'Aide au pilotage'],
    ['Fiche de vol', 'Fiche de vol'],
    ['Modifier l’avion', 'Atelier'],
    ['Langue et unités', 'Langue et unités'],
    ['Crédits', 'Crédits'],
  ]) {
    const grouped = ['Atelier', 'Langue et unités', 'Crédits'].includes(expected)
    if (grouped) {
      await seek('Langue, atelier, crédits')
      await enter()
      await helped()
    }
    await seek(name)
    await enter()
    await title(expected)
    if (name === 'Langue et unités') {
      await nudge('aileron', 1)
      assert((await active()).includes('Français'))
      await nudge('aileron', 1)
      assert((await active()).includes('English'))
    }
    await helped()
    await back()
    if (grouped) {
      await title('Langue, atelier, crédits')
      await back()
    }
    if (await hidden()) {
      await advance(3)
      await gesture(44)
      await release()
    }
    await title('Vol libre')
  }
  // Settings one by one, there and back.
  await seek('Terrain, vue et son')
  await enter()
  const count = await page.evaluate(() => document.querySelectorAll('.row').length)
  for (let i = 0; i < count - 1; i++) {
    const old = await active()
    // The guided trial is a page, see tuning.mjs.
    if (!old.includes('‹')) {
      await nudge('elevator', 1)
      continue
    }
    await nudge('aileron', 1)
    assert.notEqual(await active(), old)
    await nudge('aileron', -1)
    assert.equal(await active(), old)
    await nudge('elevator', 1)
  }
  await back()
  await seek('Radio et commandes')
  await enter()
  for (const [name, expected] of [
    ['Mode des manches', 'Où sont les gaz ?'],
    ['Boutons et interrupteurs', 'Boutons et interrupteurs'],
    ['Corriger une voie', 'Corriger une voie'],
    ['Sauvegarde', 'Sauvegarde des réglages'],
  ]) {
    await seek(name)
    await enter()
    await title(expected)
    await helped()
    await back()
    await title('Radio et commandes')
    assert((await active()).includes(name))
  }
  await seek('Boutons et interrupteurs')
  await enter()
  await enter()
  await title('Affectation')
  await helped()
  await back()
  await back()
  await title('Radio et commandes')
  await seek('Vérifier les voies')
  await enter()
  await title('Vérification')
  await go('rudder', -1, 12)
  await title('Vérification')
  await go('rudder', -1, 40)
  await go('rudder', 0, 3)
  await title('Radio et commandes')
  await back()
  await seek('Langue, atelier, crédits')
  await enter()
  await seek('Crédits')
  await enter()
  await enter()
  await title('Diagnostic')
  assert.match(await text('content'), /4 voies, 0 boutons/)
  await helped()
  await picture(page, 'captures/tv-diagnostic.jpg')
  await go('rudder', -1, 45)
  await go('rudder', 0, 3)
  await title('Crédits')
  await back()
  await back()
  // Another aircraft, then a crash and a new start.
  await seek('Hangar')
  const plane = await active()
  await nudge('aileron', 1)
  assert.notEqual(await active(), plane)
  await nudge('aileron', -1)
  await go('throttle', -1, 2)
  await seek('Remise en piste')
  await enter()
  assert(await hidden())
  await advance(5)
  await go('throttle', 1, 70)
  await go('elevator', 0.6, 30)
  await go('elevator', -1, 0)
  for (let i = 0; i < 60 && (await hidden()); i++) await advance(5)
  await title('Fiche de vol')
  await helped()
  // The elevator is still pushed. Nothing may answer until it is released.
  assert((await active()).includes('Remise en piste'))
  await advance(40)
  assert((await active()).includes('Remise en piste'))
  assert.match(await text('notice'), /Profondeur.*centre/)
  await go('elevator', 0, 3)
  await go('throttle', -1, 2)
  await enter()
  assert(await hidden())
  await advance(4)
  assert(!(await text('status')).includes('Choc'))
  // Reasons shown when the transmitter does not fly.
  await go('throttle', 0.4, 2)
  await gesture(44)
  await release()
  await go('throttle', -0.5, 2)
  await seek('Remise en piste')
  await enter()
  await advance(40)
  assert.match(await text('status'), /Gaz.*Baissez les gaz/)
  await go('throttle', -1, 4)
  assert.equal(await text('throttle'), '0 %')
  // A channel that no longer comes back to the middle blocks the menus. Three wide
  // movements of any stick start the setup again.
  await gesture(44)
  await go('elevator', 0, 1)
  await go('aileron', 0, 1)
  await go('rudder', -0.45, 100)
  assert.match(await text('notice'), /Dérive.*centre.*trois fois/)
  for (let i = 0; i < 3; i++) await nudge('aileron', 1)
  await title('Où sont les gaz ?')
  await helped()
  // Setup abandoned: it closes by itself, says so, and three movements open it again.
  await page.evaluate(() => localStorage.clear())
  await page.reload()
  await page.evaluate(() => (window.pads = [{ index: 0, id: 'four axes', connected: true, axes: [0, 0, 0, 0], buttons: [] }]))
  await advance(4)
  await nudge('aileron', 1)
  await advance(210)
  await title('Assistant des manches')
  await advance(640)
  assert.match(await text('footer'), /Sortie dans/)
  for (let i = 0; i < 60 && !(await hidden()); i++) await advance(5)
  assert(await hidden())
  assert.match(await text('status'), /Assistant quitté/)
  await advance(130)
  assert.match(await text('status'), /trois fois/)
  for (let i = 0; i < 3; i++) await nudge('aileron', 1)
  await title('Où sont les gaz ?')
  assert.deepEqual(errors, [])
  await context.close()
}
// Mode 2 chosen for a transmitter in mode 1: the exchanged sticks are noticed.
async function exchanged() {
  const page = await browser.newPage({ locale: 'fr-FR', serviceWorkers: 'block', viewport: { width: 960, height: 540 } })
  page.setDefaultTimeout(20000)
  await page.addInitScript(undrawn)
  await page.addInitScript(stepped)
  await page.addInitScript(() => localStorage.setItem('volrc.settings', JSON.stringify({ quality: 0, windRatio: true, modeAsked: 1, touchMode: 2 })))
  await page.goto(url)
  const put = (i, v, n = 14) =>
    page.evaluate(
      ([i, v, n]) => {
        const { axes } = window.pads[0]
        const from = axes[i]
        for (let k = 1; k <= 6; k++) {
          axes[i] = from + ((v - from) * k) / 6
          window.advance(1, 50)
        }
        window.advance(n, 50)
      },
      [i, v, n],
    )
  const text = (id) => page.textContent('#' + id)
  // Channels: aileron 0, elevator 1 (left, spring), throttle 2 (right, no spring), rudder 3.
  await page.evaluate(() => {
    window.pads.push({ index: 0, id: 'mode one', connected: true, axes: [0, 0, -1, 0], buttons: [] })
    window.advance(4, 50)
  })
  assert.equal(await text('title'), 'Où sont les gaz ?')
  await page.keyboard.press('Enter')
  await page.evaluate(() => window.advance(60, 50))
  await put(0, 1)
  await put(0, -1)
  await put(0, 0)
  // "Right stick, vertical, pull": the stick is already down, so it is swept up and down.
  assert.match(await text('content'), /Profondeur.*droit vertical/)
  await put(2, 1, 4)
  await put(2, -1, 20)
  await put(2, 1, 80)
  await put(3, 1)
  await put(3, -1)
  await put(3, 0)
  // "Left stick, vertical, full power": this one springs back.
  assert.match(await text('content'), /Gaz.*gauche vertical/)
  await put(1, 1, 40)
  await put(1, 0, 20)
  await put(1, -1, 20)
  await put(1, 0, 40)
  assert.equal(await text('title'), 'Essayez vos manches')
  assert.match(await text('content'), /échangés.*mode 1/)
  await put(3, 1, 45)
  await put(3, 0, 2)
  assert.doesNotMatch(await text('content'), /échangés/)
  await put(3, 1, 45)
  await put(3, 0, 2)
  const { map, mode, type } = await page.evaluate(() => JSON.parse(localStorage.getItem('volrc.radio.mode one')))
  assert.deepEqual([mode, type, map.throttle.index, map.elevator.index], [1, 'rc', 2, 1])
  // Up opens the throttle and pushes the elevator. Up is positive on both channels here.
  assert(map.throttle.high > 0.9 && map.throttle.low < -0.9)
  assert(map.elevator.high < -0.9 && map.elevator.low > 0.9)
  await put(2, -1, 6)
  await put(2, 0, 2)
  assert.equal(await text('throttle'), '50 %')
  await page.close()
}
try {
  browser = await chromium.launch({
    ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' }),
    args: ['--enable-unsafe-swiftshader', '--disable-background-networking', '--disable-component-update', '--disable-sync'],
  })
  await Promise.all([
    trial(1, { width: 960, height: 540 }, [2, 1, 0, 3]),
    trial(2, { width: 1920, height: 1080 }, [3, 2, 0, 1]),
    exchanged(),
  ])
  console.log('Four axes alone: first launch, setup, flight, pause, menus, settings, crash, faults and exits OK')
} catch (error) {
  let i = 0
  for (const context of browser?.contexts() || [])
    await context.pages()[0]?.screenshot({ path: '.tmp/axes-' + i++ + '.png' }).catch(() => {})
  throw error
} finally {
  await browser?.close()
  server.close()
}

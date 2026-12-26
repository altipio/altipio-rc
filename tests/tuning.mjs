// The guided trial and the diagnostic page, on the devices of a real television and with the
// sticks alone. Real time: every level is shown for several seconds.
// CHROME_ARGS adds browser options, for example a graphics card.
import { chromium } from 'playwright-core'
import { once } from 'node:events'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { serve } from '../server.mjs'
const { screen, radio, receiver } = JSON.parse(readFileSync(new URL('data/television-tx12.json', import.meta.url)))
const server = serve(0)
await once(server, 'listening')
const url = 'http://localhost:' + server.address().port + '/'
const browser = await chromium.launch({
  ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' }),
  args: (process.env.CHROME_ARGS || '--enable-unsafe-swiftshader').split(' ').concat('--disable-background-networking'),
})
try {
  const page = await browser.newPage({ locale: 'fr-FR',
    viewport: { width: screen.width, height: screen.height },
    deviceScaleFactor: screen.ratio,
    serviceWorkers: 'block',
    userAgent:
      'Mozilla/5.0 (Linux; Android 11; TV Build/RTT0; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/159 Safari/537.36',
  })
  page.setDefaultTimeout(60000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(
    ({ radio, receiver }) => {
      const pad = (index, d) => ({ index, id: d.id, connected: true, axes: [...d.axes], buttons: Array.from({ length: d.buttons }, () => ({ pressed: false, value: 0 })), mapping: '' })
      window.pads = [pad(0, receiver), pad(1, radio)]
      navigator.getGamepads = () => window.pads
      if (localStorage.length) return
      const map = Object.fromEntries(Object.entries(radio.channels).map(([k, index]) => [k, { index, low: -1, center: 0, high: 1 }]))
      localStorage.setItem('volrc.radio.' + radio.id, JSON.stringify({ mode: radio.mode, type: 'rc', map }))
      localStorage.setItem('volrc.settings', JSON.stringify({ modeAsked: 1, windRatio: true, wind: 0, gust: 0 }))
    },
    { radio, receiver },
  )
  const { aileron, elevator, rudder } = radio.channels
  const text = (id) => page.textContent('#' + id)
  const set = (values) => page.evaluate((v) => Object.assign(window.pads[1].axes, v), values)
  const flick = async (axis, value) => {
    await set({ [axis]: value })
    await page.waitForTimeout(170)
    await set({ [axis]: 0 })
    await page.waitForTimeout(200)
  }
  await page.goto(url)
  await page.waitForFunction(() => !document.getElementById('hud').hidden)
  await page.waitForTimeout(700)
  await set({ [aileron]: 1, [elevator]: -1, [rudder]: -1 })
  await page.waitForFunction(() => !document.getElementById('overlay').hidden)
  await set({ [aileron]: 0, [elevator]: 0, [rudder]: 0 })
  await page.waitForTimeout(300)
  const choose = async (name) => {
    for (let i = 0; i < 25; i++) {
      if ((await page.textContent('.row.active')).includes(name)) return flick(rudder, 1)
      await flick(elevator, -1)
    }
    throw new Error('Not reached: ' + name)
  }
  await choose('Langue, atelier, crédits')
  await choose('Trouver le bon réglage')
  await page.waitForFunction(() => document.getElementById('status').textContent.startsWith('Essai 1'))
  // The receiver of the remote control moves during the trial. Nothing may stop.
  await page.evaluate(() => (window.pads[0].axes[0] = 1))
  const seen = new Set()
  while (await page.evaluate(() => document.getElementById('overlay').hidden)) {
    seen.add((await text('status')).split(' · ').slice(0, 2).join(' '))
    await page.waitForTimeout(300)
  }
  console.log([...seen].join(' | '))
  assert.equal(await text('title'), 'Trouver le bon réglage')
  // Nothing overlaps, nothing is cut, and every text can be read from three metres.
  const layout = (name) =>
    page.evaluate((name) => {
      const content = document.getElementById('content')
      const faults = []
      if (content.scrollHeight > content.clientHeight + 1) faults.push(name + ' is cut: ' + content.scrollHeight + ' > ' + content.clientHeight)
      const boxes = [...content.querySelectorAll('.row, .axes > div, tr, p')].map((e) => {
        // The text itself, not the box that should contain it.
        const range = document.createRange()
        range.selectNodeContents(e)
        return [e.textContent, range.getBoundingClientRect()]
      })
      for (const [i, [a, r]] of boxes.entries())
        for (const [b, q] of boxes.slice(i + 1))
          if (r.left < q.right - 1 && q.left < r.right - 1 && r.top < q.bottom - 1 && q.top < r.bottom - 1) faults.push(a + ' / ' + b)
      for (const e of content.querySelectorAll('*'))
        if (e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflow === 'hidden') faults.push('hidden: ' + e.textContent)
        else if (e.firstChild?.nodeType === 3 && parseFloat(getComputedStyle(e).fontSize) < 12.9) faults.push('small: ' + e.textContent)
      return faults
    }, name)
  const shot = (name) => page.screenshot({ path: 'captures/tv-' + name + '.jpg', quality: 88, scale: 'css', timeout: 60000 })
  console.log(await page.evaluate(() => document.querySelector('.limit').textContent + '\n' + [...document.querySelectorAll('tr')].map((r) => [...r.children].map((c) => c.textContent).join(' | ')).join('\n')))
  await shot('reglage')
  assert.deepEqual(await layout('trial'), [])
  // One movement takes the advice.
  const advice = (await page.textContent('.row.active')).trim()
  assert(advice.startsWith('Prendre '), advice)
  await flick(rudder, 1)
  assert(await page.evaluate(() => document.getElementById('overlay').hidden))
  const { detail } = await page.evaluate(() => JSON.parse(localStorage.getItem('volrc.settings')))
  assert(advice.includes(['Minimal', 'Léger', 'Moyen', 'Beau'][detail]))
  // Then the diagnostic, with the values of the photograph.
  await page.evaluate(() => (location.hash = 'diag'))
  await page.waitForFunction(() => document.getElementById('title').textContent === 'Diagnostic')
  await page.waitForTimeout(400)
  const page1 = await text('content')
  for (const part of ['Chrome 159', 'WebView', 'Android 11', 'WebGL 2', '8 voies, 17 boutons', '0e8f:2517', 'pire ', 'manquées', 'Radio RC · mode 1'])
    assert(page1.includes(part), part + ' in ' + page1)
  assert(!page1.includes('Safari'))
  await shot('diagnostic-tx12')
  assert.deepEqual(await layout('diagnostic'), [])
  assert.deepEqual(errors, [])
  console.log('Guided trial and diagnostic with the devices of a real television OK')
} finally {
  await browser.close()
  server.close()
}

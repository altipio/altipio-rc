// Export with the keyboard, then import the file on an empty browser.
import { chromium } from 'playwright-core'
import { once } from 'node:events'
import { readFileSync } from 'node:fs'
import { serve } from '../server.mjs'
import assert from 'node:assert/strict'
import { stepped, undrawn } from './stepped.mjs'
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
  const start = async () => {
    const context = await browser.newContext({ locale: 'fr-FR', viewport: { width: 800, height: 600 }, serviceWorkers: 'block' })
    const page = await context.newPage()
    page.setDefaultTimeout(20000)
    page.on('pageerror', (e) => errors.push(e.message))
    // Interception must be active well before the key press.
    page.on('filechooser', () => {})
    await page.addInitScript(undrawn)
    await page.addInitScript(stepped)
    await page.goto(url + '#setup')
    await page.waitForSelector('body:not(.boot)', {state:'attached'})
    // Choose a stick mode and a first flight.
    await page.keyboard.press('Enter')
    await page.keyboard.press('Enter')
    return page
  }
  const press = async (page, ...codes) => {
    for (const code of codes) await page.keyboard.press(code)
    await page.evaluate(() => window.advance(1))
  }
  const openData = async (page) => {
    await press(page, 'Escape', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'Enter')
    for (let i = 0; i < 20 && !(await page.textContent('.row.active')).includes('Sauvegarde'); i++)
      await press(page, 'ArrowDown')
    await press(page, 'Enter')
    assert.equal(await page.textContent('#title'), 'Sauvegarde des réglages')
  }
  const keep = (page) =>
    page.evaluate(() => Object.fromEntries(Object.keys(localStorage).filter((k) => k !== 'volrc.picture').sort().map((k) => [k, JSON.parse(localStorage[k])])))

  let page = await start()
  await page.evaluate(() => {
    const map = Object.fromEntries(
      ['aileron', 'elevator', 'throttle', 'rudder'].map((n, index) => [n, { index, low: -1, high: 1, center: 0 }]),
    )
    localStorage.setItem('volrc.records', JSON.stringify({ 'alouette.pass': 81, 'vinon.alouette.pass': 96 }))
    localStorage.setItem('volrc.radio.test', JSON.stringify({ mode: 1, type: 'rc', map }))
    localStorage.setItem('volrc.display', JSON.stringify({language:'fr',distance:'m',speed:'km/h'}))
    localStorage.setItem('volrc.workshop.Alouette', JSON.stringify({ span: 5 }))
    window.advance(2)
  })
  // A real flight, crashed, so the log holds a genuine sheet.
  await press(page, 'KeyG')
  await page.evaluate(() => window.advance(150, 100))
  await page.evaluate(() => window.advance(5, 100))
  await page.keyboard.press('KeyR')
  await press(page, 'KeyC')
  await press(page, 'Escape', 'ArrowDown', 'ArrowDown', 'ArrowDown', 'Enter', 'ArrowRight')
  await press(page, 'Escape', 'Escape')
  const before = await keep(page)
  assert(before['volrc.flights']?.length > 0 && before['volrc.settings'].hour === 16)
  await openData(page)
  const [file] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Enter')])
  assert(/^[a-z-]+-sauvegarde-\d{4}-\d\d-\d\d\.json$/.test(file.suggestedFilename()))
  const path = await file.path()
  // Everything but the picture level found for this screen.
  const saved = Object.keys(JSON.parse(readFileSync(path, 'utf8')).data)
  assert.deepEqual(saved.sort(), Object.keys(before).map((k) => k.slice(6)).sort())

  page = await start()
  await page.evaluate(() => {
    localStorage.setItem('volrc.workshop.Sillage', '{"span":10}')
    window.advance(2)
  })
  await openData(page)
  await press(page, 'ArrowDown')
  const choose = async (files) => {
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.keyboard.press('Enter')])
    await chooser.setFiles(files)
  }
  await choose({ name: 'photo.json', mimeType: 'application/json', buffer: Buffer.from('{"a":1}') })
  await page.waitForFunction(() => document.getElementById('content').textContent.includes('pas une sauvegarde'), null, { polling: 50 })
  await press(page, 'ArrowDown')
  await choose(path)
  await page.waitForFunction(() => document.getElementById('content').textContent.includes('Remplacer'), null, { polling: 50 })
  const summary = await page.textContent('#content')
  assert(summary.includes('1 profil de radio') && summary.includes('1 avion modifié'), summary)
  // Cancelling keeps everything.
  await press(page, 'Escape')
  assert((await keep(page))['volrc.workshop.Sillage'])
  await press(page, 'ArrowDown')
  await choose(path)
  await page.waitForFunction(() => document.getElementById('content').textContent.includes('Remplacer'), null, { polling: 50 })
  await Promise.all([page.waitForNavigation(), page.keyboard.press('Enter')])
  assert.deepEqual(await keep(page), before)
  await page.evaluate(() => window.advance(2))
  assert.equal(await page.textContent('#hour'), '16 h')
  assert.equal(await page.textContent('.telemetry em'), 'km/h')
  await press(page, 'KeyJ')
  assert.equal(await page.textContent('#title'), 'Fiche de vol')
  assert.deepEqual(errors, [])
  console.log('Backup exported, checked, cancelled and restored OK')
} finally {
  await browser?.close()
  server.close()
}

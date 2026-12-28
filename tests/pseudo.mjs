// Two invented languages, each added by a single file: one with words 30 % longer, one written
// from right to left. Their vowels carry accents, so a text that does not come from the catalogue
// shows itself. Also checks the fallback to English, numbers and units. SHOTS=folder.
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { readCatalog } from '../catalog.mjs'
import { stepped, undrawn, picture } from './stepped.mjs'

const work = mkdtempSync(join(tmpdir(), 'altipio-languages-')),
  shots = process.env.SHOTS
const accents = { a: 'å', e: 'é', i: 'î', o: 'ö', u: 'û', A: 'Å', E: 'É', I: 'Î', O: 'Ö', U: 'Û' }
// Placeholders and tags stay as they are.
const disguise = (text) => text.split(/(\{\w+\}|<[^>]+>|&\w+;)/).map((part, i) => (i % 2 ? part : part.replace(/[aeiou]/gi, (v) => accents[v]))).join('')
const longer = (text) => {
  const letters = text.replace(/\{\w+\}|<[^>]+>/g, '').match(/\p{L}/gu)?.length || 0
  if (letters < 3) return disguise(text)
  // Words get longer where the text allows it, never at a join.
  let left = Math.ceil(letters * 0.3)
  return disguise(text).split(/(\{\w+\}|<[^>]+>)/).map((part, i) => (i % 2 ? part : part.replace(/\p{L}{3,}/gu, (word) => {
    const more = Math.min(left, Math.ceil(word.length * 0.4))
    left -= more
    return word + 'n'.repeat(more)
  }))).join('')
}
const map = (value, change) =>
  typeof value === 'string' ? change(value) : Array.isArray(value) ? value.map((v) => map(v, change)) : Object.fromEntries(Object.entries(value).map(([k, v]) => [k, map(v, change)]))
const english = readCatalog('en')
for (const [code, dir, locale, change] of [['qaa', 'ltr', 'de-DE', longer], ['qab', 'rtl', 'ar-EG', disguise]]) {
  const catalogue = map(english, change)
  catalogue.language = { label: disguise('Trial ' + dir), dir }
  catalogue.ui.locale = locale
  if (code === 'qab') delete catalogue.contribute.delayText
  writeFileSync(join(work, code + '.json'), JSON.stringify(catalogue))
}
const env = { ...process.env, CATALOGUES: work, BUILD_DIR: join(work, 'site') }
mkdirSync(env.BUILD_DIR)
execFileSync(process.execPath, ['build.mjs'], { env, stdio: ['ignore', 'inherit', 'pipe'] })
process.env.BUILD_DIR = env.BUILD_DIR
const { serve } = await import('../server.mjs')
const server = serve(0)
await once(server, 'listening')
const origin = 'http://localhost:' + server.address().port
const browser = await chromium.launch({
  ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' }),
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-background-networking', '--disable-component-update', '--disable-sync'],
})
// Names, addresses and symbols, the same in every language.
const same = new RegExp([
  ...readdirSync('avions').map((f) => JSON.parse(readFileSync('avions/' + f, 'utf8'))).flatMap(({ name, designer }) => [name, designer]).filter(Boolean),
  ...JSON.parse(readFileSync('supporters.json', 'utf8')).thanks.map(({ name }) => name),
  ...JSON.parse(readFileSync('supporters.json', 'utf8')).clubs.flatMap(({ name, links }) => [name, ...links.flatMap((url) => [url.replace(/^https:\/\/(www\.)?|\/$/g, ''), new URL(url).hostname.replace(/^www\./, '')])]).map((text) => text.replace(/[.?]/g, '\\$&')),
  'Altipio RC', 'Altipio', 'GitHub Sponsors', 'GitHub', 'Tipeee', 'WhatsApp', 'Facebook', 'Telegram', 'Reddit', 'LinkedIn', 'Bluesky', 'Mastodon', 'Français', 'English', 'Deutsch', 'Español', 'Italiano',
  'Vinon-sur-Verdon', 'openstreetmap\\.org[\\w./?=&#-]*', 'IGN', 'BD ORTHO', 'RGE ALTI', 'BD ALTI', 'BD TOPO', 'Licence Ouverte', 'Three\\.js', 'LICENSE', 'MIT', 'UIUC', 'NACA', 'AIAA', 'Hitec', 'Airfoils at Low Speeds', 'Propeller Database', 'Dynamics of Flight', 'Slender beam', 'University at Albany', 'Suhm', 'vol\\.',
  // The short code of the build, after the number of the release: its letters can look like a word.
  '(?<=\\d · )[0-9a-f]{12}(?![\\p{L}\\d])',
  '\\d+\\. \\p{L}+ \\d{4}',   '[\\w./-]+\\.(?:io|com|txt)[\\w./?=-]*', 'km/h', 'mph', 'WebGL', 'Hz', 'fps',
].join('|'), 'gu')
const look = () => {
  const wrong = [], words = [],
    root = document.querySelector('#welcome:not([hidden])') || document.querySelector('.guidePage') || document.querySelector('#overlay:not([hidden])') || document.querySelector('#hud')
  for (const e of root.querySelectorAll('*')) {
    const b = e.getBoundingClientRect(), style = getComputedStyle(e)
    if (!b.width || !b.height || style.visibility === 'hidden' || e.closest('svg') || e.matches('option')) continue
    for (const n of e.childNodes) if (n.nodeType === 3 && n.data.trim()) words.push(n.data.trim())
    for (const a of ['aria-label', 'title', 'alt']) if (e.getAttribute(a)) words.push(e.getAttribute(a))
    if (!e.closest('.line') && (b.left < -1 || b.right > innerWidth + 1) || (style.display !== 'inline' && !e.matches('.line,select,select *') && e.clientWidth && e.scrollWidth > e.clientWidth + 2))
      wrong.push((e.id || e.className || e.tagName) + ' “' + e.textContent.trim().slice(0, 40) + '” ' + [b.left, b.right, e.scrollWidth, e.clientWidth].map(Math.round))
  }
  return { wrong, words }
}
const errors = new Set()
async function run(code, options, label) {
  const context = await browser.newContext({ locale: 'fr-FR', serviceWorkers: 'block', ...options })
  await context.route((url) => url.hostname !== 'localhost', (route) => { errors.add('asked ' + route.request().url()); return route.abort() })
  const page = await context.newPage()
  page.on('pageerror', (e) => errors.add(code + ' ' + e.message))
  await page.addInitScript(undrawn)
  await page.addInitScript(stepped)
  await page.addInitScript((language) => {
    localStorage.setItem('volrc.display', JSON.stringify({ language }))
    if (!location.hash) return
    localStorage.setItem('volrc.settings', JSON.stringify({ modeAsked: 1, fullscreen: 0, detail: 0 }))
  }, code)
  const check = async (step) => {
    const { wrong, words } = await page.evaluate(look)
    for (const w of wrong) errors.add(`${label} ${step}: ${w}`)
    for (const text of words) {
      const left = text.replace(same, '')
      // A word with a plain vowel does not come from the catalogue.
      const plain = left.match(/[\p{L}]{3,}/gu)?.filter((w) => /[aeiou]/i.test(w) && !/[åéîöû]/i.test(w))
      if (plain?.length) errors.add(`${label} ${step}: not translated “${text.slice(0, 60)}”`)
    }
    if (shots) await picture(page, `${shots}/${code}-${label}-${step}.jpg`).catch(() => page.screenshot({ path: `${shots}/${code}-${label}-${step}.png` }))
  }
  await page.goto(origin + '/')
  await page.waitForFunction(() => document.activeElement?.id === 'fly')
  assert.equal(await page.evaluate(() => document.documentElement.dir), code === 'qab' ? 'rtl' : 'ltr')
  assert.equal(await page.locator('#language option[value=' + code + ']').count(), 1, 'one file adds the language')
  await check('welcome')
  for (const kind of ['aircraft', 'field']) {
    await page.goto(origin + '/?contribute=' + kind + '&lang=' + code)
    await page.waitForSelector('.guidePage h1')
    // One text was left out of the second file. English takes its place.
    if (code === 'qab') assert((await page.textContent('body')).includes(english.contribute.delayText))
    else await check('page-' + kind)
  }
  await page.goto(origin + '/#fly')
  await page.waitForSelector('body:not(.boot)', { state: 'attached' })
  const tick = () => page.evaluate(() => window.advance(2))
  const press = async (...keys) => { for (const key of keys) { await page.keyboard.press(key); await tick() } }
  await tick()
  await check('flight')
  await press('Escape')
  await check('menu')
  const count = () => page.locator('.row').count()
  const text = () => page.textContent('#title')
  const main = await text()
  await press('KeyO')
  const planes = await page.locator('.plane').count()
  for (let i = 0; i < planes; i++) {
    await check('hangar')
    await press('ArrowRight')
  }
  // Every number follows the locale, never a point written by hand.
  if (code === 'qaa') assert.match(await page.textContent('.facts'), /\d,\d/)
  else assert.match(await page.textContent('.facts'), /[٠-٩]٫[٠-٩]/)
  // Past the square and back on the first aircraft: the place, then the sheet of the club field.
  await press('ArrowDown', 'ArrowDown', 'ArrowRight')
  if (!(await page.locator('[data-code=hangar-place-2].on').count())) await press('ArrowLeft', 'ArrowLeft')
  await check('place')
  await press('ArrowUp', code === 'qab' ? 'ArrowRight' : 'ArrowLeft', 'Enter')
  assert.equal(await text(), 'Vinon-sur-Verdon')
  await check('field')
  await press('Escape')
  await press('Escape')
  if ((await text()) !== main) await press('Escape')
  // Pages behind the lines of the settings, those that only show something.
  const names = map([english.page.extras, english.page.controls, english.ui.credits, english.ui.share], code === 'qaa' ? longer : disguise)
  const enter = async (name) => {
    for (let i = 0; i < 30 && !(await page.textContent('.row.active')).includes(name); i++) await press('ArrowDown')
    if (!(await page.textContent('.row.active')).includes(name)) return errors.add(label + ' no line ' + name)
    await press('Enter')
    await check(name.replace(/\W/g, ''))
  }
  await enter(names[0])
  for (const name of [names[2], names[3]]) {
    await enter(name)
    await press('Escape')
  }
  await context.close()
}
try {
  const tv = { viewport: { width: 960, height: 540 }, userAgent: 'Android TV' }
  const desk = { viewport: { width: 1280, height: 720 } }
  const phone = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, userAgent: 'Android Mobile' }
  await Promise.all([run('qaa', desk, 'desk'), run('qaa', tv, 'television'), run('qaa', phone, 'phone'), run('qab', desk, 'desk'), run('qab', tv, 'television')])
  assert.deepEqual([...errors], [])
  console.log('A language in one file, 30 % longer texts, right to left, fallback to English OK')
} finally {
  await browser.close()
  server.close()
  server.closeAllConnections()
}

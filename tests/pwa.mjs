// Install, go offline, publish a new version. A plain file server, in a subfolder.
import { chromium } from 'playwright-core'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { extname } from 'node:path'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { undrawn } from './stepped.mjs'
mkdirSync('.tmp', { recursive: true })
const dir = mkdtempSync('.tmp/pwa-')
const www = dir + '/www'
cpSync('dist', www, { recursive: true })
const folder = '/altipio-rc/'
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webp': 'image/webp', '.webmanifest': 'application/manifest+json' }
let down = false
const server = createServer((req, res) => {
  // An interrupted connection, also for the requests of the service worker itself.
  if (down) return req.socket.destroy()
  const path = req.url.split('?')[0]
  try {
    if (!path.startsWith(folder)) throw Error()
    const file = path.slice(folder.length) || 'index.html'
    const data = readFileSync(www + '/' + file)
    // Long browser caching is the unfavourable case for updates.
    res.writeHead(200, { 'Content-Type': mime[extname(file)] || 'text/plain', 'Cache-Control': 'max-age=86400' })
    res.end(data)
  } catch {
    res.writeHead(404)
    res.end()
  }
}).listen(0, 'localhost')
await once(server, 'listening')
const base = 'http://localhost:' + server.address().port + folder
let context
try {
  context = await chromium.launchPersistentContext(dir + '/profile', { locale: 'fr-FR',
    ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' }),
    headless: true,
    viewport: { width: 640, height: 360 },
    args: ['--enable-unsafe-swiftshader', '--disable-background-networking', '--disable-component-update', '--disable-sync'],
  })
  await context.addInitScript(undrawn)
  context.setDefaultTimeout(20000)
  const errors = []
  const visit = async () => {
    const page = await context.newPage()
    page.on('pageerror', (e) => errors.push(e.message))
    await page.goto(base + '#setup', { waitUntil: 'commit' })
    await page.waitForFunction(() => document.getElementById('hour')?.textContent.includes('h'), null, { polling: 100 })
    return page
  }
  const version = (page) => page.getAttribute('meta[name=version]', 'content')
  const active = (page) =>
    page.waitForFunction(async () => (await navigator.serviceWorker.ready).active?.state === 'activated', null, { polling: 100 })
  const first = readFileSync(www + '/index.html', 'utf8').match(/name="version" content="(\w+)"/)[1]

  let page = await visit()
  await active(page)
  assert.equal(await version(page), first)
  const cdp = await context.newCDPSession(page)
  const { errors: problems } = await cdp.send('Page.getAppManifest')
  assert.deepEqual(problems, [])
  const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors')
  // Headless Chrome runs without a visible window. Other reasons would block installation.
  console.log('Installability', installabilityErrors.map((e) => e.errorId))
  assert.deepEqual(
    installabilityErrors.filter((e) => !['in-incognito', 'prefer-related-applications'].includes(e.errorId)),
    [],
  )
  await page.close()

  // No network. The workshop needs its worker, sound needs its processor.
  down = true
  page = await visit()
  assert.equal(await version(page), first)
  // First visit: answer the question about the sticks, then choose the first flight.
  await page.keyboard.press('Enter')
  await page.keyboard.press('Enter')
  await page.keyboard.press('KeyK')
  await page.waitForSelector('.metrics[data-ready=true]', { timeout: 60000 })
  assert.equal(
    await page.evaluate(async () => (await fetch('./engine-worklet.js' + document.querySelector('link[rel=stylesheet]').href.match(/\?.*/)[0])).status),
    200,
  )
  await page.close()
  down = false

  // New version, first with a file missing from the upload.
  const next = 'abcdef123456'
  const script = readFileSync(www + '/volrc.js', 'utf8') + '\nwindow.updated = true\n'
  const sum = (text) => createHash('sha256').update(text).digest('hex')
  const old = sum(readFileSync(www + '/volrc.js'))
  for (const file of ['index.html', 'sw.js'])
    writeFileSync(www + '/' + file, readFileSync(www + '/' + file, 'utf8').replaceAll(first, next).replace(old, sum(script)))
  page = await visit()
  assert.equal(await version(page), next)
  await page.evaluate(() => navigator.serviceWorker.ready.then((r) => r.update()).catch(() => {}))
  await page.waitForTimeout(1500)
  assert.equal(await page.evaluate(async () => (await navigator.serviceWorker.ready).waiting), null)
  assert.equal(await page.evaluate(async () => !!(await caches.match(document.querySelector('link[rel=manifest]').href))), false)
  await page.close()
  down = true
  page = await visit()
  assert.equal(await version(page), first)
  assert.equal(await page.evaluate(() => window.updated), undefined)
  await page.close()
  down = false

  // Complete upload. The new version replaces the old one after a restart.
  writeFileSync(www + '/volrc.js', script)
  page = await visit()
  assert.equal(await version(page), next)
  await page.evaluate(() => navigator.serviceWorker.ready.then((r) => r.update()))
  await page.waitForFunction(
    async () => {
      const r = await navigator.serviceWorker.ready
      return !!r.waiting || !r.installing
    },
    null,
    { polling: 100 },
  )
  await page.close()
  down = true
  let offline
  for (let i = 0; i < 20; i++) {
    page = await visit()
    offline = await version(page)
    if (offline === next) break
    await page.close()
    await new Promise((r) => setTimeout(r, 250))
  }
  assert.equal(offline, next)
  assert.equal(await page.evaluate(() => window.updated), true)
  const names = await page.evaluate(() => caches.keys())
  assert.equal(names.length, 1, names.join())
  assert(names[0].includes(folder) && names[0].endsWith(next))
  assert.deepEqual(errors, [])
  console.log('Installable in a subfolder, complete offline, updated without mixing versions OK')
} finally {
  await context?.close()
  server.close()
  server.closeAllConnections()
  if (!process.env.KEEP_TEST_OUTPUT) rmSync(dir, { recursive: true, force: true })
}

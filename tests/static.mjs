import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { once } from 'node:events'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { createInterface } from 'node:readline'

mkdirSync('.tmp', { recursive: true })
const dir = mkdtempSync('.tmp/static-')
const path = '/altipio-rc/'
let server, browser
try {
  cpSync('dist', dir + '/www' + path, { recursive: true })
  execFileSync(
    'openssl',
    [
      'req',
      '-x509',
      '-newkey',
      'ec',
      '-pkeyopt',
      'ec_paramgen_curve:prime256v1',
      '-nodes',
      '-keyout',
      'temporary-key',
      '-out',
      'temporary-cert',
      '-days',
      '1',
      '-subj',
      '/CN=localhost',
      '-addext',
      'subjectAltName=DNS:localhost',
    ],
    { cwd: dir, stdio: 'ignore' },
  )
  // Stock file handler, ephemeral port, no application code or URL rewriting.
  server = spawn(
    'python3',
    [
      '-c',
      `
import http.server, os, ssl
ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
ctx.load_cert_chain('temporary-cert', 'temporary-key')
os.chdir('www')
with http.server.ThreadingHTTPServer(('localhost', 0), http.server.SimpleHTTPRequestHandler) as server:
    server.socket = ctx.wrap_socket(server.socket, server_side=True)
    print(server.server_port, flush=True)
    server.serve_forever()
`,
    ],
    { cwd: dir, stdio: ['ignore', 'pipe', 'pipe'] },
  )
  let requests = ''
  server.stderr.on('data', (data) => {
    requests += data
  })
  const lines = createInterface({ input: server.stdout })
  const { value: port } = await lines[Symbol.asyncIterator]().next()
  assert(Number(port) > 0)
  const base = 'https://localhost:' + port + path
  browser = await chromium.launch({
    ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' }),
    args: [
      '--enable-unsafe-swiftshader',
      '--disable-background-networking',
      '--disable-component-update',
      '--disable-sync',
    ],
  })
  const page = await browser.newPage({ locale: 'fr-FR', serviceWorkers: 'block', ignoreHTTPSErrors: true, viewport: { width: 640, height: 400 } })
  // The manifest and the icons are fetched by the browser itself. See pwa.mjs.
  const version = readFileSync('dist/index.html', 'utf8').match(/name="version" content="(\w+)"/)[1]
  const allowed = new Map(
    [
      ['', 'index.html'],
      ['volrc.js', 'volrc.js'],
      ['fr.js', 'fr.js'],
      ['style.css', 'style.css'],
      ['analysis.js', 'analysis.js'],
      ['engine-worklet.js', 'engine-worklet.js'],
    ].map(([url, file]) => [base + url + (url && '?v=' + version), file]),
  )
  allowed.set(base + 'icon-192.png', 'icon-192.png')
  const errors = [],
    responses = []
  page.on('pageerror', (err) => errors.push(err.message))
  page.on('response', (res) => responses.push(res))
  page.on('websocket', (socket) => errors.push(socket.url()))
  await page.route('**/*', (route) => {
    const req = route.request()
    if (req.method() === 'GET' && allowed.has(req.url())) return route.continue()
    errors.push(req.url())
    return route.abort()
  })
  await page.goto(base + '#setup')
  assert(await page.evaluate(() => window.isSecureContext))
  const names = readdirSync('avions')
    .filter((f) => f.endsWith('.json'))
    .map((f) => JSON.parse(readFileSync('avions/' + f)).name)
  assert.deepEqual(
    (
      await page.evaluate(() => JSON.parse(document.getElementById('fleet').textContent).map((a) => a.name))
    ).sort(),
    names.sort(),
  )
  // First visit: the mode is asked, with the throttle on the right already chosen.
  assert.match(await page.textContent('.row.active'), /Gaz à droite/)
  await page.keyboard.press('Enter')
  assert.equal(await page.textContent('#title'), 'Votre premier vol')
  await page.keyboard.press('Enter')
  const models = []
  for (let i = 0; i < names.length; i++) {
    await page.keyboard.press('g')
    await page.waitForFunction(() => parseFloat(document.getElementById('height').textContent) > 1)
    models.push(await page.textContent('#model'))
    await page.keyboard.press('Escape')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('Escape')
  }
  assert.deepEqual(models.sort(), names)
  await page.keyboard.press('KeyK')
  await page.waitForSelector('.metrics[data-ready=true]', { timeout: 100000 })
  assert.deepEqual(errors, [])
  // Some browser builds hide AudioWorklet fetches from the page CDP session.
  assert(
    requests.includes('GET ' + path + 'engine-worklet.js?v=' + version + ' HTTP/1.0" 200') ||
      requests.includes('GET ' + path + 'engine-worklet.js?v=' + version + ' HTTP/1.1" 200'),
    requests,
  )
  const seen = new Set(responses.map((r) => r.url()))
  seen.add(base + 'engine-worklet.js?v=' + version)
  // Favicon loads are browser-dependent.
  seen.delete(base + 'icon-192.png')
  assert.deepEqual([...seen].sort(), [...allowed.keys()].filter(x => !x.endsWith('.png')).sort())
  for (const res of responses) {
    assert.equal(res.status(), 200)
    assert.deepEqual(await res.body(), readFileSync('dist/' + allowed.get(res.url())))
  }
  console.log(base, models.join(', '), 'OK. Static files only. No external requests.')
} finally {
  await browser?.close()
  if (server && server.exitCode === null && server.signalCode === null) {
    const stopped = once(server, 'exit')
    server.kill()
    await stopped
  }
  if (!process.env.KEEP_TEST_OUTPUT) rmSync(dir, { recursive: true, force: true })
}

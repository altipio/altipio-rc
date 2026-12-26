// Stick to control surface to image, and flight speed, in the page and beside it.
// The DevTools slowdown stops the page only. The worker gets the same slowdown here
// by waiting for the measured processor time of timeline.mjs, times the slowdown.
// Usage: latency.mjs [slowdowns] [JSON output] [rounds]
import { chromium } from 'playwright-core'
import { build } from 'esbuild'
import { once } from 'node:events'
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { serve } from '../server.mjs'
import { COST } from './timeline.mjs'
const rates = (process.argv[2] || '1,4,6,12').split(',').map(Number)
// The real page with its real view. Each drawn state is noted next to it.
const { outputFiles } = await build({
  entryPoints: ['src/main.js'],
  bundle: true,
  minify: true,
  write: false,
  plugins: [
    {
      name: 'observer',
      setup(b) {
        b.onResolve({ filter: /^\.\/view\.js$/ }, () => ({ path: 'view', namespace: 'observer' }))
        b.onLoad({ filter: /.*/, namespace: 'observer' }, () => ({
          resolveDir: resolve('src'),
          contents: `import { view as real } from ${JSON.stringify(resolve('src/view.js'))}
            export const view = (canvas, slow) => {
              const draw = real(canvas, slow)
              return Object.assign((s, ...rest) => {
                const start = performance.now(), result = draw(s, ...rest)
                window.images.push([performance.now(), s.surfAngle.elv, s.time, s.x, s.y, window.frameTime, performance.now() - start])
                return result
              }, draw)
            }`,
        }))
      },
    },
  ],
})
const slowed = (rate) => `;
  const send = self.postMessage.bind(self); let out = []
  self.postMessage = (m) => out.push(m);
  ${readFileSync('dist/flight.js', 'utf8')}
  const receive = self.onmessage
  self.onmessage = (e) => {
    const start = performance.now()
    receive(e)
    const { elapsed } = e.data
    let spent = performance.now() - start
    if (elapsed) {
      const until = start + Math.max(spent, ${COST.worker * rate} * elapsed * 1000)
      while (performance.now() < until);
      spent = until - start
    }
    for (const m of out) send({ ...m, spent, cost: ${COST.worker * rate * 1000} })
    out = []
  }`
const server = serve(0)
await once(server, 'listening')
const quantile = (list, q) => list.sort((a, b) => a - b)[Math.min(list.length - 1, Math.floor(q * list.length))]
let browser
try {
  browser = await chromium.launch({
    ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' }),
    args: process.env.SOFTWARE
      ? ['--enable-unsafe-swiftshader', '--disable-background-networking']
      : ['--use-gl=angle', '--use-angle=gl-egl', '--ignore-gpu-blocklist', '--disable-background-networking'],
  })
  const report = []
  let renderer
  // The machine is shared. Alternate the engines and pool the rounds.
  const rounds = Number(process.argv[4] || 3)
  const pool = {}
  for (const rate of rates)
  for (let round = 0; round < rounds; round++)
  for (const [name, settings] of [
      ['before', { engine: 1, loupe: 2 }],
      ['page, no magnifier', { engine: 1, loupe: 0 }],
      ['beside', { engine: 2, loupe: 0 }],
    ]) {
      const context = await browser.newContext({ locale: 'fr-FR', viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' })
      const page = await context.newPage()
      page.setDefaultTimeout(40000)
      page.on('pageerror', (e) => console.log(e.message))
      await page.route('**/volrc.js*', (r) => r.fulfill({ contentType: 'text/javascript', body: outputFiles[0].text }))
      await page.route('**/flight.js*', (r) => r.fulfill({ contentType: 'text/javascript', body: slowed(rate) }))
      await page.addInitScript((settings) => {
        window.images = []
        window.steps = []
        const Original = window.Worker
        window.spent = 0
        window.Worker = class extends Original {
          constructor(...args) {
            super(...args)
            this.addEventListener('message', (e) => (window.spent += e.data.spent || 0))
          }
        }
        const frame = requestAnimationFrame.bind(window)
        window.requestAnimationFrame = (f) => frame((t) => ((window.frameTime = t), f(t)))
        const map = Object.fromEntries(['aileron', 'elevator', 'throttle', 'rudder'].map((n, index) => [n, { index, low: -1, high: 1, center: 0 }]))
        localStorage.setItem('volrc.radio.test', JSON.stringify({ mode: 2, type: 'rc', map }))
        localStorage.setItem('volrc.settings', JSON.stringify({ windRatio: true, modeAsked: 1, volume: 0, detail: 1, ...settings }))
        // The stick moves at its own times, whatever the page is doing.
        window.stick = (t) => window.steps.findLast((s) => s[0] <= t)?.[1] || 0
        navigator.getGamepads = () => [{ index: 0, id: 'test', connected: true, buttons: [], axes: [0, window.stick(performance.now()), -1, 0] }]
      }, settings)
      const cdp = await context.newCDPSession(page)
      await page.goto('http://localhost:' + server.address().port, { waitUntil: 'commit' })
      await page.waitForFunction(() => window.images?.length > 20)
      await cdp.send('Emulation.setCPUThrottlingRate', { rate })
      await page.waitForTimeout(1500)
      const count = 12
      await page.evaluate((count) => {
        let t = performance.now() + 100
        for (let i = 0; i < count; i++) window.steps.push([(t += 260 + 90 * ((i * 0.618) % 1)), i % 2 ? 0 : -0.5])
        window.images = []
      }, count)
      await page.waitForFunction(() => performance.now() > window.steps.at(-1)[0] + 500, null, { polling: 100 })
      const { images, steps } = await page.evaluate(() => ({ images: window.images, steps: window.steps }))
      const delays = { 10: [], 50: [], 90: [] }
      for (const [i, [t]] of steps.entries()) {
        const until = steps[i + 1]?.[0] ?? t + 400
        const seen = images.filter((m) => m[0] >= t && m[0] < until + 30)
        const from = images.findLast((m) => m[0] < t)?.[1],
          to = seen.at(-1)?.[1]
        for (const share in delays) {
          const hit = seen.find((m) => (m[1] - from) / (to - from) >= share / 100)
          if (hit) delays[share].push(hit[0] - t)
        }
      }
      // The demonstration circuit for speed, image rate and regular motion.
      await page.evaluate(() => (window.steps = []))
      for (const key of ['Escape', ...Array(6).fill('ArrowDown'), 'Enter']) await page.keyboard.press(key)
      await page.waitForTimeout(3000)
      const metrics = async () =>
        Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]))
      await cdp.send('Performance.enable')
      await page.evaluate(() => (window.images = []) && (window.spent = 0))
      const m0 = await metrics()
      await page.waitForTimeout(3000)
      const m1 = await metrics()
      const share = (name) => Math.round((100 * (m1[name] - m0[name])) / (m1.Timestamp - m0.Timestamp))
      const spent = await page.evaluate(() => window.spent)
      const flight = await page.evaluate(() => window.images)
      const [a, b] = [flight[0], flight.at(-1)]
      const jitter = []
      for (let i = 1; i + 1 < flight.length; i++) {
        const [p, q, r] = [flight[i - 1], flight[i], flight[i + 1]]
        const k = (q[5] - p[5]) / (r[5] - p[5])
        jitter.push(Math.abs(q[3] - p[3] - k * (r[3] - p[3])) * 1000)
      }
      const all = (pool[rate + ' ' + name] ??= { delays: { 10: [], 50: [], 90: [] }, runs: [] })
      for (const k in delays) all.delays[k].push(...delays[k])
      all.runs.push({
        images: ((flight.length - 1) * 1000) / (b[5] - a[5]),
        'real time %': (100000 * (b[2] - a[2])) / (b[5] - a[5]),
        'draw ms': quantile(flight.map((m) => m[6]), 0.5),
        'page %': share('TaskDuration'),
        'worker %': spent / 10 / (m1.Timestamp - m0.Timestamp),
        'uneven mm': quantile(jitter, 0.9),
      })
      if (settings.engine === 2 && !spent) throw new Error('The worker was not used')
      if (!renderer)
        renderer = await page.evaluate(() => {
          const gl = document.createElement('canvas').getContext('webgl2')
          return gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)
        })
      await context.close()
    }
  for (const [name, { delays, runs }] of Object.entries(pool)) {
    const row = { case: 'x' + name, 'delay 50 %': Math.round(quantile(delays[50], 0.5)), 'delay 90 %': Math.round(quantile(delays[90], 0.5)), 'worst tenth': Math.round(quantile(delays[50], 0.9)) }
    for (const k of Object.keys(runs[0])) row[k] = +quantile(runs.map((r) => r[k]), 0.5).toFixed(k.endsWith('m') || k.endsWith('ms') ? 1 : 0)
    report.push(row)
  }
  console.log(renderer)
  console.table(report)
  if (process.argv[3]) writeFileSync(process.argv[3], JSON.stringify(report, null, 2) + '\n')
} finally {
  await browser?.close()
  server.close()
}

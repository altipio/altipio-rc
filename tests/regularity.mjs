// Regularity of the real game during a take-off, from the intervals between pictures.
// node tests/regularity.mjs [folder of another build ...]. CPU=2.5 slows the page down (not
// the flight worker: Chrome cannot). Uses the graphics card.
import { chromium } from 'playwright-core'
import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
const folders = process.argv.length > 2 ? process.argv.slice(2) : ['dist']
const types = { html: 'text/html', js: 'text/javascript', css: 'text/css' }
const seconds = +(process.env.SECONDS || 13)
const browser = await chromium.launch({
  ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' }),
  args: ['--use-gl=angle', '--use-angle=gl-egl', '--ignore-gpu-blocklist', '--js-flags=--expose-gc'],
})
try {
  for (const folder of folders)
    for (const engine of (process.env.ENGINES || '1,2').split(',').map(Number)) {
      const server = createServer((q, r) => {
        const path = q.url.split('?')[0]
        try {
          const body = readFileSync(folder + (path === '/' ? '/index.html' : path))
          r.writeHead(200, { 'content-type': types[path.split('.').pop()] || (path === '/' ? types.html : 'application/octet-stream') })
          r.end(body)
        } catch {
          r.writeHead(404).end()
        }
      })
      await new Promise((done) => server.listen(0, 'localhost', done))
      const page = await browser.newPage({ locale: 'fr-FR',
        viewport: { width: 960, height: 540 },
        deviceScaleFactor: 2,
        serviceWorkers: 'block',
        userAgent: 'Mozilla/5.0 (Linux; Android 11; TV; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/159 Safari/537.36',
      })
      const cdp = await page.context().newCDPSession(page)
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: +(process.env.CPU || 2.5) })
      await page.addInitScript(
        ({ engine, detail }) => {
          localStorage.setItem('volrc.settings', JSON.stringify({ modeAsked: 1, engine, ...detail, windRatio: true, wind: 0, gust: 0, volume: 0 }))
          const log = (window.log = [])
          const P = WebGL2RenderingContext.prototype
          let programs = 0
          const link = P.linkProgram
          P.linkProgram = function (p) {
            programs++
            link.call(this, p)
          }
          const frame = window.requestAnimationFrame.bind(window)
          window.requestAnimationFrame = (cb) =>
            frame((now) => {
              const start = performance.now(),
                before = programs
              cb(now)
              log.push([now, performance.now() - start, programs - before])
            })
        },
        // The same picture for both versions unless DETAIL says otherwise.
        { engine, detail: process.env.DETAIL ? { detail: +process.env.DETAIL } : { quality: +(process.env.QUALITY ?? 1) } },
      )
      await page.goto('http://localhost:' + server.address().port)
      await page.waitForTimeout(1500)
      await page.keyboard.press('Escape')
      await page.waitForTimeout(400)
      if (await page.evaluate(() => document.getElementById('overlay').hidden)) await page.keyboard.press('Escape')
      await page.evaluate(() => {
        const row = [...document.querySelectorAll('.row')].findIndex((r) => r.textContent.includes('émo'))
        for (let i = 0; i < row; i++) document.body.dispatchEvent(new KeyboardEvent('keydown', { code: 'ArrowDown', key: 'ArrowDown', bubbles: true }))
        document.body.dispatchEvent(new KeyboardEvent('keydown', { code: 'Enter', key: 'Enter', bubbles: true }))
        window.log.length = 0
      })
      await page.waitForTimeout(seconds * 1000)
      const log = await page.evaluate(() => window.log)
      const status = await page.textContent('#status')
      // The aircraft is being placed during the first instants.
      while (log.length > 2 && log[0][0] < log.at(-1)[0] - (seconds - 0.8) * 1000) log.shift()
      const intervals = log.slice(1).map((x, i) => [x[0] - log[i][0], log[i][1], log[i][2]])
      const work = log.map((x) => x[1]).sort((a, b) => a - b)
      const missed = intervals.reduce((n, [d]) => n + Math.max(0, Math.round(d / (1000 / 60)) - 1), 0)
      console.log(
        folder.padEnd(22), engine === 2 ? 'beside' : 'page  ',
        'pictures/s', (intervals.length / ((log.at(-1)[0] - log[0][0]) / 1000)).toFixed(1),
        '| worst ms', Math.max(...intervals.map((x) => x[0])).toFixed(0),
        '| missed', missed,
        '| page work ms: median', work[work.length >> 1].toFixed(1), 'p99', work[Math.floor(work.length * 0.99)].toFixed(1), 'max', work.at(-1).toFixed(0),
        '| programs in flight', intervals.reduce((n, x) => n + x[2], 0), '|', status.slice(0, 40),
      )
      await page.close()
      server.close()
    }
} finally {
  await browser.close()
}

// Main-thread cost on slower processors. The rasterizer runs in another process and is excluded here.
import { writeFileSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { build } from 'esbuild'
import { once } from 'node:events'
import { serve } from '../server.mjs'
const source = `
 import { view } from './src/view.js'
 import { create, step, dt } from './physics/flight.mjs'
 import { circuit } from './physics/pilot.mjs'
 import { physicsCost } from './src/device.js'
 import trainer from './avions/alouette.json'
 window.probe = physicsCost(trainer)
 const canvas = document.createElement('canvas')
 document.body.appendChild(canvas)
 const draw = view(canvas)
 let s = create(trainer, {}, { speed: 2.5, turbulence: .15, seed: 271, referenceHeight: 2 }), ap = circuit()
 s.x = -5
 for (let i = 0; i < 9000; i++) step(s, ap(s))
 window.measure = (options, frames, ticks) => {
   let physics = 0, submit = 0
   for (let n = 0; n < frames; n++) {
     const a = performance.now()
     for (let i = 0; i < ticks; i++) step(s, ap(s))
     const b = performance.now()
     draw(s, ticks * dt, options)
     physics += b - a
     submit += performance.now() - b
   }
   if (s.broken) throw Error('Invalid sample')
   return [physics / (frames * ticks * dt), submit / frames]
 }
`
const server = serve(0)
await once(server, 'listening')
let browser
try {
  const r = await build({
    stdin: { contents: source, resolveDir: process.env.BENCH_DIR || process.cwd() },
    bundle: true,
    minify: true,
    write: false,
  })
  browser = await chromium.launch({
    ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' }),
    args: ['--enable-unsafe-swiftshader', '--disable-background-networking'],
  })
  const context = await browser.newContext({ locale: 'fr-FR',
    viewport: { width: 844, height: 390 },
    deviceScaleFactor: 3,
    serviceWorkers: 'block',
  })
  const base = { hour: 15, zoom: 1, camera: 0, pilotZoom: 0, fieldAngle: 49, setback: 7 }
  const median = (list) => list.sort((a, b) => a - b)[list.length >> 1]
  const report = []
  const rates = (process.argv[3] || '1,4,6,12').split(',').map(Number)
  for (const rate of rates) {
    // A new page for each processor, so the launch probe also runs before any optimization.
    const page = await context.newPage()
    await page.route('**/volrc.js*', (route) =>
      route.fulfill({ contentType: 'text/javascript', body: r.outputFiles[0].text }),
    )
    const cdp = await context.newCDPSession(page)
    await cdp.send('Emulation.setCPUThrottlingRate', { rate })
    page.setDefaultTimeout(120000)
    const start = performance.now()
    await page.goto('http://localhost:' + server.address().port + '/#setup', { waitUntil: 'commit' })
    await page.waitForFunction(() => window.measure)
    const launch = +((performance.now() - start) / 1000).toFixed(1)
    const probe = Math.round(await page.evaluate(() => window.probe))
    for (const [name, quality, loupe] of [
      ['usual', 2, 1],
      ['lowest', 0, 1],
      ['lowest, no magnifier', 0, 0],
    ]) {
      await page.evaluate((o) => window.measure(o, 5, 16), { ...base, detail: quality, loupe })
      const samples = []
      for (let i = 0; i < 5; i++)
        samples.push(await page.evaluate((o) => window.measure(o, 3, 17), { ...base, detail: quality, loupe }))
      const physics = median(samples.map((x) => x[0])),
        image = median(samples.map((x) => x[1]))
      // The loop never advances more than 0.1 s per image, hence at least 10 images each second.
      report.push({
        slowdown: rate,
        launchSeconds: launch,
        probe,
        image: name,
        physicsMsPerSecond: Math.round(physics),
        imageMs: +image.toFixed(1),
        framesPerSecond: Math.max(0, Math.min(60, Math.floor((1000 - physics) / image))),
        loadAt10Images: +((physics + 10 * image) / 1000).toFixed(2),
      })
    }
    await page.close()
  }
  console.table(report)
  if (process.argv[2]) writeFileSync(process.argv[2], JSON.stringify(report, null, 2) + '\n')
} finally {
  await browser?.close()
  server.close()
}

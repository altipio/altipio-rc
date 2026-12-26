import { readFileSync, mkdirSync } from 'node:fs'
import { build } from 'esbuild'
import { chromium } from 'playwright-core'
import { once } from 'node:events'
import { serve } from '../server.mjs'
import assert from 'node:assert/strict'
const server = serve(0)
await once(server, 'listening')
let browser
try {
  browser = await chromium.launch({
    ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' }),
    headless: true,
    args: [
      '--enable-unsafe-swiftshader',
      '--disable-background-networking',
      '--disable-component-update',
      '--disable-sync',
      '--no-first-run',
    ],
  })
  const page = await browser.newPage({ locale: 'fr-FR', serviceWorkers: 'block', viewport: { width: 1152, height: 720 } })
  const failures = []
  page.on('console', (m) => {
    if (m.type() === 'error') failures.push(m.text())
    console.log(m.text().slice(0, 600))
  })
  page.on('pageerror', (err) => {
    console.log(err)
    failures.push(err.message)
  })
  const url = 'http://localhost:' + server.address().port + '/'
  page.on('request', (r) => {
    if (!r.url().startsWith(url)) failures.push(r.url())
  })
  await page.addInitScript(() => {
    let next, clock
    window.requestAnimationFrame = (cb) => {
      next = cb
    }
    window.advance = (n = 1) => {
      clock ??= performance.now()
      for (let i = 0; i < n; i++) next((clock += 100))
    }
    // Fix pixel density for repeatable images even with synthetic 100 ms frames.
    localStorage.setItem('volrc.settings', JSON.stringify({ quality: 1, modeAsked: 1 }))
    window.pads = []
    navigator.getGamepads = () => window.pads
  })
  mkdirSync('captures/pilote', { recursive: true })
  const src =
    readFileSync('src/main.js', 'utf8') +
    `
    import {attitude,rad} from '../physics/flight.mjs'
    window.reframe=()=>{settings.setback=12;settings.fieldAngle=59;return window.pose(70,'approche')}
    window.pose=(d,name)=>{
      const turn=name==='virage',final=name==='approche'
      const h=final?Math.max(.7,(d-18)*.068):turn?Math.min(d*.34,23):9
      const y=final?0:turn?-d*.49:-d*.24
      const x=Math.sqrt(d*d-(y-7)**2-(h-1.7)**2)*(final?-1:1)
      Object.assign(state,{x,y,z:-h,vx:final?10:turn?7.42:-14,vy:turn?-11.87:0})
      attitude(state,turn?45*rad:0,(final?1:4)*rad,turn?-58*rad:final?0:Math.PI)
      const r=draw(state,1/60,settings)
      hud(r)
      const angle=parseFloat(document.getElementById('wind').style.transform.slice(7))
      const expected=180-Math.atan2(y-settings.setback,x)/rad
      const error=(angle-expected)*rad
      if(Math.abs(Math.atan2(Math.sin(error),Math.cos(error)))>.001)throw new Error('Wind arrow does not track the pilot heading')
      return [r.distance,r.fov,r.groundInFrame,r.marker]
    }
  `
  const bundle = await build({
    stdin: { contents: src, resolveDir: process.cwd() + '/src' },
    bundle: true,
    write: false,
  })
  await page.route('**/volrc.js*', (route) =>
    route.fulfill({ contentType: 'text/javascript', body: bundle.outputFiles[0].text }),
  )
  await page.goto(url)
  for (const name of ['palier', 'virage', 'approche'])
    for (const d of [30, 70, 120, 200]) {
      const [range, fov, ground, marker] = await page.evaluate(([d, n]) => window.pose(d, n), [d, name])
      assert(Math.abs(d - range) < 1e-6 && fov === 49 && ground && marker.x > 0 && marker.x < 1152)
      await page.screenshot({
        path: 'captures/pilote/' + name + '-' + d + '.jpg',
        quality: 92,
        timeout: 60000,
      })
      console.log(name, d, fov)
    }
  const [offset, angle] = await page.evaluate(() => window.reframe())
  assert(Math.abs(offset - Math.sqrt(70 ** 2 + 12 ** 2 - 7 ** 2)) < 1e-6 && Math.abs(angle - 59) < 1e-6)
  assert.equal(await page.getAttribute('#pilotDot', 'cy'), '12')
  assert.deepEqual(failures, [])
} finally {
  if (browser) await browser.close()
  server.close()
}

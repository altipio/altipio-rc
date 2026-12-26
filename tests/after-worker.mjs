// Take off and climb before a dive. Recover by touch on a small phone with
// flight dynamics in the real worker, including the rewind and countdown.
import { chromium } from 'playwright-core'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { serve } from '../server.mjs'
import { readCatalog } from '../catalog.mjs'
import { undrawn } from './stepped.mjs'

const server = serve(0)
await once(server, 'listening')
const url = 'http://localhost:' + server.address().port + '/'
const browser = await chromium.launch({
  ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' }),
  args: ['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-background-networking','--disable-component-update','--disable-sync'],
})
try {
  const { after } = readCatalog('de')
  const p = await browser.newPage({locale:'de-DE', viewport:{width:640,height:360},
    isMobile:true, hasTouch:true, userAgent:'Android Mobile', serviceWorkers:'block'})
  const errors = []
  p.setDefaultTimeout(45000)
  p.on('pageerror', e => errors.push(e.message))
  p.on('request', r => {if (!r.url().startsWith(url)) errors.push(r.url())})
  await p.addInitScript(undrawn)
  await p.addInitScript(() => {
    localStorage.setItem('volrc.settings', JSON.stringify({
      plane:0, modeAsked:1, school:0, windRatio:true, wind:0, gust:0, rate:1,
      detail:0, fullscreen:0, engine:2,
    }))
    window.Worker = class extends Worker {
      constructor(...args) {
        super(...args)
        if (!String(args[0]).includes('flight.js')) return
        this.addEventListener('message', ({data}) => {
          if (data.rewound) window.recovered = data.rewound
          if (data.state) window.current = data
        })
      }
    }
  })
  await p.goto(url)
  await p.waitForFunction(() => window.current?.state.time > 0.1)
  const above = (id, value) => p.waitForFunction(([id,value]) =>
    parseFloat(document.getElementById(id).textContent.replace(',','.')) > value, [id,value], {polling:30})
  await p.keyboard.down('PageUp')
  await above('speed',11)
  await p.keyboard.down('ArrowDown')
  await above('height',1)
  await p.keyboard.up('ArrowDown')
  await above('height',14)
  await p.keyboard.up('PageUp')
  await p.keyboard.down('ArrowUp')
  await p.waitForSelector('.verdict')
  await p.keyboard.up('ArrowUp')
  const time = await p.evaluate(() => window.current.state.time)
  const rewind = p.locator('.row').filter({hasText:after.rewind})
  await rewind.waitFor()
  await p.touchscreen.tap(8, 8)
  await p.waitForSelector('body.touch', {state:'attached'})
  const clipped = await p.evaluate(() => [...document.querySelectorAll('.verdict, .verdict small, .bottom .row,footer')]
    .filter(el => {
      const r = el.getBoundingClientRect()
      return r.left < -1 || r.right > innerWidth+1 || r.bottom > innerHeight+1 || r.top < -1 ||
        el.clientWidth && el.scrollWidth > el.clientWidth+2
    }).map(el => el.textContent))
  assert.deepEqual(clipped, [])
  if (process.env.SHOTS) {
    await p.evaluate(() => {window.drawing=true; window.dispatchEvent(new Event('resize'))})
    await p.waitForTimeout(800)
    await p.screenshot({path:process.env.SHOTS+'/after-touch-de.jpg',quality:92})
    await p.evaluate(() => {window.drawing=false})
  }
  await rewind.tap()
  await p.waitForFunction(() => !!window.recovered)
  const {time:back, broken} = await p.evaluate(() => window.recovered)
  assert(!broken && back < time && back <= Math.max(0.5,time-4.9))
  await p.waitForFunction(() => document.getElementById('count').textContent === '3')
  await p.waitForFunction(() => document.getElementById('count').hidden)
  await p.waitForFunction(() => window.current.result?.resumed && window.current.state.time > window.recovered.time + 0.2)
  assert.deepEqual(errors, [])
  console.log('German, 640 × 360, touch, flight worker. Crash at', time.toFixed(2), 's, resumed from', back.toFixed(2), 's.')
} finally {
  await browser.close()
  server.close()
  server.closeAllConnections()
}

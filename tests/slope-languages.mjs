// Follow the first slope flight in every language and check the wind and the units.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { chromium } from 'playwright-core'
import { serve } from '../server.mjs'
import { stepped, undrawn, picture } from './stepped.mjs'
import { codes } from '../src/i18n/languages.js'
import { readCatalog } from '../catalog.mjs'

const server = serve(0)
await once(server,'listening')
const url = 'http://localhost:' + server.address().port + '/'
const browser = await chromium.launch({
  ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' }),
  args: ['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-background-networking','--disable-component-update','--disable-sync'],
})
const errors = []
async function run(code) {
  const cat = readCatalog(code)
  const p = await browser.newPage({locale:code==='en'?'en-US':code,serviceWorkers:'block',
    viewport:{width:960,height:540},userAgent:'Android TV'})
  p.on('pageerror', e=>errors.push(e.message))
  p.on('response', r=>{if(r.status()>=400||!r.url().startsWith(url)) errors.push(r.url())})
  await p.addInitScript(undrawn)
  await p.addInitScript(stepped)
  await p.addInitScript(()=>{
    localStorage.setItem('volrc.settings',JSON.stringify({modeAsked:1,plane:2,windRatio:true,wind:2.5,detail:1,engine:1,fullscreen:0}))
  })
  await p.goto(url)
  await p.waitForSelector('body:not(.boot)',{state:'attached'})
  const tick = (n=1)=>p.evaluate(n=>window.advance(n,100),n)
  const press = async (...keys)=>{
    for (const key of keys) {
      await p.keyboard.press(key)
      await tick()
    }
  }
  const shot = async name=>{
    if (process.env.SHOTS && ['de','en'].includes(code))
      await picture(p, process.env.SHOTS+'/slope-'+name+'-'+code+'.jpg')
  }
  await tick(2)
  await press('KeyO','ArrowDown','ArrowDown','ArrowRight')
  assert.equal(await p.textContent('.who strong'),'Sillage')
  assert.equal(await p.textContent('[data-chips=place] .on'),cat.hangar.places[1])
  assert.equal((await p.textContent('#footer')).trim(),cat.hangar.remoteKeysPlace)
  await p.evaluate(()=>Promise.all([...document.querySelectorAll('.plane img')].map(img=>img.decode())))
  await shot('site')
  await press('Enter','ArrowRight','ArrowRight','ArrowRight','Enter')
  await tick(120)
  const status = await p.textContent('#status')
  const wind = await p.textContent('#windValue')
  assert(status.includes(cat.slope.phases[1]),status)
  assert(wind.includes(code==='en'?'13.4 mph':'6,0 m/s'),wind)
  assert.equal((await p.textContent('#charge')).replace(/\s/g,''),'100%')
  assert(await p.locator('#field.slope').count())
  assert(await p.isVisible('#vario') && !await p.isVisible('#distance'))
  assert.equal(await p.textContent('.telemetry .climb em'),code==='en'?'ft/s':'m/s')
  assert.equal(await p.textContent('.telemetry .climb small'),cat.page.vario)
  assert.match(await p.textContent('#vario'),/^[−+]?\d+[.,]\d$/)
  const overflow = await p.evaluate(()=>['#status','#windValue','#height','#speed','#vario','.telemetry .climb small'].filter(s=>{
    const el = document.querySelector(s)
    const b = el.getBoundingClientRect()
    return b.left < -1 || b.right > innerWidth+1 || b.bottom > innerHeight+1 || (el.clientWidth && el.scrollWidth>el.clientWidth+1)
  }))
  assert.deepEqual(overflow,[])
  await shot('flight')
  await press('KeyR','Escape')
  const main=await p.textContent('#content')
  assert(main.includes(cat.slope.demo) && main.includes(cat.slope.presets),main)
  await press('ArrowDown','ArrowDown','ArrowDown','Enter')
  const field=await p.textContent('#content')
  assert(field.includes(cat.slope.wind) && field.includes(cat.slope.windHint.split('{ref}')[1]),field)
  assert(!field.includes('{ref}'))
  await p.close()
  console.log(code, status,wind,'OK')
}
try {
  for (const code of (process.argv.length>2 ? process.argv.slice(2) : codes)) await run(code)
  assert.deepEqual(errors,[])
} finally {
  await browser.close()
  server.close()
  server.closeAllConnections()
}

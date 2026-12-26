// Pick a different site with a thumb, read each task and launch without a transmitter.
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
  const p = await browser.newPage({locale:code==='en'?'en-US':code,serviceWorkers:'block',isMobile:true,hasTouch:true,
    viewport:{width:640,height:360},userAgent:'Android Mobile'})
  p.on('pageerror', e=>errors.push(e.message))
  await p.addInitScript(undrawn)
  await p.addInitScript(stepped)
  await p.addInitScript(()=>{
    localStorage.setItem('volrc.settings',JSON.stringify({modeAsked:1,plane:2,windRatio:true,wind:2.5,detail:0,engine:1,fullscreen:0}))
  })
  await p.goto(url)
  await p.waitForSelector('body:not(.boot)',{state:'attached'})
  const tick = (n=2)=>p.evaluate(n=>window.advance(n,100),n)
  const tap = async selector=>{
    await p.locator(selector).first().tap()
    await tick()
  }
  await tick()
  await p.keyboard.press('o')
  await tick()
  await tap('[data-code=hangar-place-1]')
  assert.equal(await p.textContent('[data-chips=place] .on'),cat.hangar.places[1])
  await tap('[data-code=hangar-challenge]')
  for (const [j,kind] of ['race','lift','summit'].entries()) {
    if(j) await tap('[data-row="'+j+'"]')
    const goal=await p.textContent('.goal p')
    for (const phrase of cat.challenges.goals[kind].split(/\{\w+\}/))
      assert(goal.includes(phrase),code+' '+kind+' '+goal)
    const overflow = await p.evaluate(()=>{
      const panel=document.querySelector('#overlay article')
      const bad=[...panel.querySelectorAll('h1,.goal,.row,.limits,.small,b,footer')].filter(el=>{
        const b=el.getBoundingClientRect()
        return b.left < -1 || b.right > innerWidth+1 || (el.clientWidth && el.scrollWidth>el.clientWidth+1)
      }).map(el=>el.className || el.tagName)
      const content=document.querySelector('#content')
      const end=document.querySelector('.goal').getBoundingClientRect().bottom
      if(end>content.getBoundingClientRect().bottom+1) bad.push('goal')
      return bad
    })
    if(overflow.length)errors.push([code,kind,overflow])
    if(process.env.SHOTS && code==='de' && kind==='summit')
      await picture(p, process.env.SHOTS+'/slope-phone.jpg')
  }
  await tap('[data-row="1"]')
  await tap('[data-row="1"]')
  assert.equal(await p.textContent('#type'),cat.challenges.names.lift)
  await tick()
  assert(await p.isVisible('#vario'))
  if(process.env.SHOTS && code==='de') await picture(p,process.env.SHOTS+'/slope-launch.jpg')
  await tap('#goLaunch')
  await tick(35)
  assert(!await p.isVisible('#goLaunch'))
  const clear=await p.evaluate(()=>{
    const box=id=>document.getElementById(id).getBoundingClientRect()
    return box('agl').bottom <= box('flightbar').top + 1
  })
  assert(clear,code+' ground clearance covered by the touch controls')
  if(process.env.SHOTS && code==='de') await picture(p, process.env.SHOTS+'/slope-airborne.jpg')
  await p.close()
  console.log(code,'640 × 360',cat.challenges.names.lift,'OK')
}
try {
  for (const code of (process.argv.length>2 ? process.argv.slice(2) : codes)) await run(code)
  assert.deepEqual(errors,[])
} finally {
  await browser.close()
  server.close()
  server.closeAllConnections()
}

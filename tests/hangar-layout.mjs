import { chromium } from 'playwright-core'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { serve } from '../server.mjs'
import { stepped, undrawn, picture } from './stepped.mjs'
import { codes } from '../src/i18n/languages.js'
const server=serve(0)
await once(server,'listening')
const url='http://localhost:'+server.address().port+'/#fly'
const problems = new Set()
const browser=await chromium.launch({
  ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' }),
  args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-background-networking','--disable-component-update','--disable-sync'],
})
async function run(code,phone,speed){
  const p=await browser.newPage({locale:code, isMobile:phone,hasTouch:phone,serviceWorkers:'block',
    userAgent:phone?'Android Mobile':'Android TV',viewport:phone?{width:844,height:390}:{width:960,height:540}})
  p.on('pageerror',e=>problems.add(e.message))
  await p.addInitScript(undrawn)
  await p.addInitScript(stepped)
  await p.addInitScript(()=>localStorage.setItem('volrc.settings',JSON.stringify({modeAsked:1,fullscreen:0})))
  if(speed) await p.addInitScript(speed=>localStorage.setItem('volrc.display',JSON.stringify({speed,distance:'ft'})),speed)
  await p.goto(phone ? url.replace('#fly','#welcome') : url)
  if(phone) await p.tap('#fly')
  await p.waitForSelector('body:not(.boot)',{state:'attached'})
  await p.evaluate(()=>window.advance(2))
  if(phone) {
    await p.tap('#flightbar [data-code="Escape"]')
    await p.tap('[data-row="1"]')
  } else await p.keyboard.press('o')
  await p.waitForSelector('.hangar .card')
  await p.evaluate(()=>Promise.all([...document.querySelectorAll('.plane img')].map(img=>img.decode())))
  const views=phone?[[844,390],[640,360],[360,740]]:[[960,540]]
  for(const [width,height] of views){
    await p.setViewportSize({width,height})
    const results=await p.evaluate((phone)=>{
      const issues=new Set()
      const rect=sel=>document.querySelector(sel)?.getBoundingClientRect() ?? {}
      const overlap=(a,b)=>a.left<b.right-1 && b.left<a.right-1 && a.top<b.bottom-1 && b.top<a.bottom-1
      const sections=['.card','.line','.filters','[data-chips=place]','.who strong','.who span','.who > small','#title','#footer','.turn.left','.turn.right','#navBack']
      const n=document.querySelectorAll('.plane').length
      const visited=new Set()
      for(let i=0;i<n;i++){
        const model=document.querySelector('.who strong').textContent
        visited.add(model)
        window.advance(2)
        for(const [j,key] of sections.entries()){
          const b=rect(key)
          if(!b.width || !b.height)continue
          if(b.left < -1 || b.right>innerWidth+1 || b.top < -1 || b.bottom>innerHeight+1)
            issues.add(model+' '+key+' clipped')
          for(const other of sections.slice(j+1)){
            const r=rect(other)
            if(r.width && r.height && overlap(b,r)) issues.add(model+' '+key+' overlaps '+other)
          }
        }
        for(const el of document.querySelectorAll('.facts div,.plane b,.chips,.who,.card,.fact,.card .actions')){
          if(el.scrollWidth>el.clientWidth+1) issues.add(model+' '+(el.className || el.textContent)+' too wide')
        }
        if(phone) {
          const plane=document.querySelectorAll('.plane')[(i+2)%n]
          const parent=plane.parentNode
          parent.scrollLeft=plane.offsetLeft-(parent.clientWidth-plane.offsetWidth)/2
          const box=plane.getBoundingClientRect()
          for (const type of ['pointerdown','pointerup'])
            document.body.dispatchEvent(new PointerEvent(type,{bubbles:true,pointerType:'touch',pointerId:9,
              clientX:box.left+box.width/2,clientY:box.top+box.height/2}))
        } else for(const type of ['keydown','keyup'])
          document.body.dispatchEvent(new KeyboardEvent(type,{key:'ArrowRight',code:'ArrowRight',bubbles:true,cancelable:true}))
      }
      if(visited.size!==n)issues.add('Reached only '+visited.size+' aircraft')
      return {n,issues:[...issues]}
    },phone)
    assert(results.n>=10)
    if(process.env.SHOTS && code==='de' && !speed) {
      await picture(p, process.env.SHOTS+'/hangar-'+width+'.jpg')
      if (phone) {
        await p.locator('[data-code="hangar-pick-2"]').tap()
        await p.evaluate(()=>window.advance(2))
        await picture(p, process.env.SHOTS+'/hangar-site-'+width+'.jpg')
        await p.locator('[data-code="hangar-pick-0"]').tap()
        await p.evaluate(()=>window.advance(2))
      }
    }
    console.log(code,speed||'m/s',width,results.n, results.issues.join(', ')||'OK')
    for (const issue of results.issues) problems.add(code+' '+(speed||'m/s')+' '+width+' '+issue)
  }
  await p.close()
}
try {
  for (const code of (process.argv.length>2 ? process.argv.slice(2) : codes)) {
    for(const phone of [false,true]) await run(code,phone)
    await run(code,false,'km/h')
    if(code==='en') await run(code,false,'mph')
  }
  assert.deepEqual([...problems],[])
} finally {
  await browser.close()
  server.close()
  server.closeAllConnections()
}

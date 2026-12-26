// Take off with the keyboard, crash, read the advice and take control again.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { chromium } from 'playwright-core'
import { serve } from '../server.mjs'
import { codes } from '../src/i18n/languages.js'
import { readCatalog } from '../catalog.mjs'
import { stepped, undrawn, picture } from './stepped.mjs'

const server = serve(0)
await once(server, 'listening')
const url = 'http://localhost:' + server.address().port + '/'
const browser = await chromium.launch({
  ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' }),
  args: ['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-background-networking','--disable-component-update','--disable-sync'],
})
const errors = []
const plain = html => html.replace(/<[^>]*>/g, '').replace(/\s+/g,' ').trim()
async function check(code) {
  const cat = readCatalog(code), t = cat.after
  const p = await browser.newPage({locale:code === 'en' ? 'en-US' : code, serviceWorkers:'block',
    userAgent:'Android TV', viewport:{width:960,height:540}})
  p.on('pageerror', e => errors.push(e.message))
  p.on('request', r => {if (!r.url().startsWith(url)) errors.push(r.url())})
  await p.addInitScript(undrawn)
  await p.addInitScript(stepped)
  await p.addInitScript(() => {
    window.VolRcNatif = {quitter:()=>{window.quit=true}}
    if (localStorage.getItem('volrc.settings')) return
    localStorage.setItem('volrc.settings', JSON.stringify({
      plane:0, modeAsked:0, schoolDamage:1, detail:1, fullscreen:0, engine:1,
    }))
    localStorage.setItem('volrc.records', JSON.stringify({'alouette.pass':81}))
  })
  const advance = (n=1) => p.evaluate(n => window.advance(n,50), n)
  const hint = async () => plain(await p.textContent('#hint'))
  const shot = async name => {
    if (process.env.SHOTS && ['de','en'].includes(code))
      await picture(p, process.env.SHOTS+'/after-'+name+'-'+code+'.jpg')
  }
  const fits = async selectors => {
    const issues = await p.evaluate(sel => [...document.querySelectorAll(sel)].flatMap(el => {
      const r = el.getBoundingClientRect()
      if (!r.width || !r.height) return []
      return r.left < -1 || r.right > innerWidth+1 || r.top < -1 || r.bottom > innerHeight+1 ||
        el.clientWidth && el.scrollWidth > el.clientWidth+2 ? [el.textContent] : []
    }), selectors)
    assert.deepEqual(issues, [], code)
  }
  await p.goto(url)
  await p.waitForSelector('body:not(.boot)', {state:'attached'})
  await advance(3)
  assert.equal(await p.textContent('#title'), cat.ui.modesTitle)
  await p.keyboard.press('ArrowDown')
  await p.keyboard.press('Enter')
  assert.equal(await p.textContent('#title'), t.first)
  assert((await p.textContent('.row.active')).includes(t.easy))
  await fits('#content .row, #content p, footer')
  await shot('first')
  await p.keyboard.press('Enter')
  await advance(2)
  const settings = () => p.evaluate(() => JSON.parse(localStorage.getItem('volrc.settings')))
  assert.equal((await settings()).touchMode, 2)
  assert.equal((await settings()).school, 1)
  const gas = code === 'fr' ? 'KeyZ' : 'KeyW'
  await p.keyboard.down(gas)
  await advance(28)
  await p.keyboard.up(gas)
  assert.equal(await hint(), plain(t.takeoff.sticks.steady))
  await fits('#hint')
  await shot('axis')
  const pull = plain(t.takeoff.sticks.pull)
  for (let n=0; n<100 && await hint()!==pull; n++) await advance()
  assert.equal(await hint(), pull)
  await p.keyboard.down('ArrowDown')
  await advance(7)
  await p.keyboard.up('ArrowDown')
  await advance(72)
  await p.keyboard.down('ArrowUp')
  const frames = await p.evaluate(() => {
    for(let i=0;i<220;i++) {
      window.advance(1,50)
      if (JSON.parse(localStorage.getItem('volrc.flights') || '[]')[0]?.crash) return i
    }
    return -1
  })
  assert(frames >= 0)
  await advance(36)
  assert(await p.isHidden('#overlay'))
  await advance(6)
  assert(await p.isVisible('#overlay'))
  assert((await p.textContent('.row.active')).includes(cat.ui.reposition))
  await p.keyboard.up('ArrowUp')
  const flight = () => p.evaluate(() => JSON.parse(localStorage.getItem('volrc.flights') || '[]')[0])
  const first = await flight()
  assert(first?.crash && !first.resumed, code + ' expected a crash')
  const description = await p.textContent('.verdict')
  const cause = Object.keys(t.causes).find(k => description.includes(t.causes[k]))
  assert(cause && description.includes(t.advice[cause]), description)
  assert(description.includes(code==='en'?'mph':'m/s'), description)
  const rewind = p.locator('.row').filter({hasText:t.rewind})
  assert.equal(await rewind.count(),1)
  await fits('.verdict,.verdict small,.bottom .row,footer')
  const visible = await p.evaluate(() => [...document.querySelectorAll('.verdict,.bottom .row')].every(el => {
    const r=el.getBoundingClientRect()
    return [r.top+3,r.bottom-3].every(y => el.contains(document.elementFromPoint((r.left+r.right)/2,y)))
  }))
  assert(visible,code+' clipped verdict or actions')
  await shot('crash')
  for(let n=0;n<10 && !(await p.textContent('.row.active')).includes(t.rewind);n++)
    await p.keyboard.press('ArrowDown')
  assert((await p.textContent('.row.active')).includes(t.rewind))
  await p.keyboard.press('Enter')
  await advance(40)
  assert.equal(await p.textContent('#count'),'3')
  assert((await p.textContent('#status')).includes(t.ready))
  if (await p.isVisible('#loupe')) assert(await p.isHidden('#map'), 'Map covers the enlarged view')
  await shot('recover')
  await advance(65)
  assert(await p.isHidden('#count'))
  await p.keyboard.down('ArrowUp')
  await advance(240)
  await p.keyboard.up('ArrowUp')
  assert((await flight()).resumed, code + ' expected a separate resumed flight')
  assert.deepEqual(await p.evaluate(() => JSON.parse(localStorage.getItem('volrc.records'))),{'alouette.pass':81})
  await p.reload()
  await p.waitForSelector('body:not(.boot)', {state:'attached'})
  await advance(3)
  assert(await p.isHidden('#overlay'))
  await p.evaluate(() => {
    window.pads.push({connected:true,index:0,id:'USB RC',axes:[0,0,0,-1,-1,-1],buttons:[]})
    window.advance(4)
    window.pads[0].axes[0]=1
    window.advance(12)
  })
  assert.equal(await p.textContent('#title'),cat.ui.wizard)
  assert.equal((await settings()).touchMode,2)
  assert.equal((await settings()).modeAsked,2)
  console.log(code, 'TV, takeoff, 2 s delay,', cause, 'and advice, visible actions, rewind, separate log, records intact, Mode 2 on reconnect')
  await p.close()
}
try {
  for (const code of codes) await check(code)
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
  server.close()
  server.closeAllConnections()
}

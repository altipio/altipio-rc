// Exercise existing settings, records and the TV bridge under every language.
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { chromium } from 'playwright-core'
import { serve } from '../server.mjs'
import { readCatalog } from '../catalog.mjs'
import { codes } from '../src/i18n/languages.js'
import { offers, slopes } from '../src/challenges.js'
import { name } from '../brand.mjs'
import { stepped, undrawn, picture } from './stepped.mjs'

const prefix = '/assets/'
const server = serve(0,prefix)
await once(server,'listening')
const url = 'http://localhost:' + server.address().port + prefix + 'index.html'
const browser = await chromium.launch({
  ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' }),
  args: ['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-background-networking','--disable-component-update','--disable-sync'],
})
const records = Object.fromEntries([...Object.entries(offers),...Object.entries(slopes)].flatMap(([id, kinds]) =>
  Object.entries(kinds).map(([kind, limits])=>[id+'.'+kind, limits[1]])))
const profile = {
  settings: { modeAsked:1, plane:0, touchMode:2, wind:4.5, windRatio:true, detail:0, engine:1, fullscreen:0 },
  hangar: { sillage:1700000000000 }, records,
  'workshop.Sillage': { ballast:150 },
  'radio.test': { mode:2, profile:1 },
}
const errors = []
async function check(code) {
  const cat = readCatalog(code)
  const p = await browser.newPage({locale:code==='en'?'en-US':code, userAgent:'Android TV',
    viewport:{width:960,height:540}})
  p.on('pageerror', e=>errors.push(e.message))
  p.on('response', r=>{if(r.status()>=400||!r.url().startsWith(new URL('./',url).href)) errors.push(r.url())})
  await p.addInitScript(undrawn)
  await p.addInitScript(stepped)
  await p.addInitScript(profile=>{
    window.left = 0
    window.VolRcNatif = {quitter(){window.left++}}
    if (!localStorage.getItem('volrc.settings')) {
      for (const [key,value] of Object.entries(profile)) localStorage.setItem('volrc.'+key,JSON.stringify(value))
    }
  },profile)
  await p.goto(url)
  await p.waitForSelector('body:not(.boot)',{state:'attached'})
  assert.equal(await p.getAttribute('html','lang'),code)
  assert((await p.title()).includes(name))
  const key = async k => p.evaluate(k=>{
    for(const type of ['keydown','keyup'])
      document.body.dispatchEvent(new KeyboardEvent(type,{key:k,code:k,bubbles:true,cancelable:true}))
    window.advance()
  },k)
  await p.evaluate(()=>window.advance(2))
  await key('KeyO')
  await p.waitForSelector('.hangar .facts')
  const seen = new Set()
  const fleet = await p.evaluate(()=>JSON.parse(document.getElementById('fleet').textContent))
  for(let i=0;i<fleet.length;i++) {
    // Past the square that offers another aircraft.
    if(await p.locator('.plane.add.on').count()) await key('ArrowRight')
    const model = await p.textContent('.who strong')
    const { category } = fleet.find(a=>a.name===model)
    for (const table of [offers, slopes]) {
      if (!table[category]) continue
      await key('ArrowDown')
      if (table===slopes) {
        await key('ArrowDown')
        await key('ArrowRight')
        assert.equal(await p.textContent('[data-chips=place] .on'),cat.hangar.places[1])
        await key('ArrowUp')
      }
      await key('ArrowRight')
      await key('ArrowRight')
      await key('Enter')
      assert.equal(await p.textContent('#title'),cat.challenges.title+' · '+model)
      const kinds = Object.keys(table[category])
      for(const [j,kind] of kinds.entries()){
        if(j) await key('ArrowDown')
        const line = await p.textContent('.row.active')
        assert(line.startsWith(cat.challenges.names[kind]),line)
        const text = await p.textContent('.goal')
        assert(!/undefined|NaN|\{\w+\}/.test(text),text)
        // The record of a former motor stays in sight, beside the one to set again.
        const again = kind==='pass' && ['percheron','epervier'].includes(category)
        assert.equal(text.includes(cat.challenges.record),!again,text)
        assert.equal(text.includes(cat.challenges.formerRecord),again,text)
        const goal = await p.textContent('.goal p')
        for (const phrase of cat.challenges.goals[kind].split(/\{\w+\}/))
          assert(goal.includes(phrase),code+' '+kind+' '+goal)
        if (kind==='race') assert(goal.includes(code==='en'?'328 ft':'100 m'),goal)
        if (kind==='summit' || kind==='lift') assert(line.includes(code==='en'?'ft':' m'),line)
        if (category==='sillage' && kind==='race' && process.env.SHOTS && ['de','en'].includes(code))
          await picture(p, process.env.SHOTS+'/ridge-race-'+code+'.jpg')
        const metrics = await p.evaluate(()=>{
          const panel = document.querySelector('#overlay article')
          const tooWide = [...panel.querySelectorAll('.goal,.row,.limits,.small,b,footer')].find(
            el=>el.scrollWidth>el.clientWidth+2 && el.clientWidth)
          const b = document.querySelector('.goal').getBoundingClientRect()
          return [tooWide?.textContent || '', b.left>=0 && b.right<=innerWidth && b.bottom<=innerHeight+1]
        })
        if(metrics[0] || !metrics[1]) errors.push([code,category,kind,metrics])
        if (kind==='pass') assert((again ? text : line).includes(code==='en'?'mph':'m/s'),line)
        if (kind==='precision') assert(line.includes(code==='en'?'ft':' m'),line)
        if (category==='sillage' && kind==='thermal' && process.env.SHOTS && ['de','en'].includes(code))
          await picture(p, process.env.SHOTS+'/challenge-'+code+'.jpg')
        seen.add(category+'.'+kind)
      }
      await key('Escape')
      if (table===slopes) {
        await key('ArrowDown')
        await key('ArrowLeft')
        assert.equal(await p.textContent('[data-chips=place] .on'),cat.hangar.places[0])
        await key('ArrowUp')
      }
      await key('ArrowUp')
    }
    await key('ArrowRight')
  }
  assert.equal(seen.size,Object.keys(records).length)
  await key('Escape')
  // The hangar was opened during a flight, and returns there.
  if (await p.isHidden('#overlay')) await key('Enter')
  const choose = async label=>{
    const i = (await p.locator('.row').allTextContents()).findIndex(s=>s.startsWith(label))
    assert(i>=0,label)
    for (let j=0;j<25 && Number(await p.getAttribute('.row.active','data-row'))!==i;j++) await key('ArrowDown')
  }
  await choose('◎ '+cat.page.extras)
  await key('Enter')
  await choose(cat.page.language)
  await key('Enter')
  assert.equal(await p.textContent('#title'),cat.page.language)
  const target = code==='fr'?'en':'fr'
  for(let i=0;i<=codes.indexOf(target);i++) await key('ArrowRight')
  for(let i=0;i<3;i++) await key('ArrowDown')
  await Promise.all([p.waitForNavigation(),p.keyboard.press('Enter')])
  await p.waitForSelector('body:not(.boot)',{state:'attached'})
  assert.equal(await p.getAttribute('html','lang'),target)
  const saved = await p.evaluate(keys=>Object.fromEntries(keys.map(k=>[k,JSON.parse(localStorage.getItem('volrc.'+k))])),Object.keys(profile))
  for(const [k,v] of Object.entries(profile))
    for(const [item,value] of Object.entries(v)) assert.deepEqual(saved[k][item],value,k+'.'+item)
  await p.evaluate(()=>window.advance(2))
  await key('Enter')
  await choose(readCatalog(target).ui.quit.replace('{name}',name))
  await key('Enter')
  assert.equal(await p.evaluate(()=>window.left),1)
  await p.close()
  console.log(code,seen.size,'challenges, old records, settings, language switch and TV exit OK')
}
try {
  for (const code of (process.argv.length>2 ? process.argv.slice(2) : codes)) await check(code)
  assert.deepEqual(errors,[])
} finally {
  await browser.close()
  server.close()
  server.closeAllConnections()
}

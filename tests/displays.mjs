import { chromium } from 'playwright-core'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { serve } from '../server.mjs'
import { stepped, undrawn, picture } from './stepped.mjs'
import { readCatalog } from '../catalog.mjs'
import { codes } from '../src/i18n/languages.js'
const server = serve(0)
await once(server,'listening')
const url = 'http://localhost:' + server.address().port + '/'
const errors = []
const browser = await chromium.launch({
  ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' }),
  args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-background-networking','--disable-component-update','--disable-sync'],
})
function bounds() {
  const panel = document.querySelector('#overlay')
  const welcome = document.getElementById('welcome')
  const root = welcome || (panel.hidden ? document.querySelector('#hud') : panel)
  const issues = []
  for (const el of [root,...root.querySelectorAll('div,article,footer,button,select,b,small,em,h1,p,nav,header,strong')]) {
    const b = el.getBoundingClientRect()
    if (!b.width || !b.height || getComputedStyle(el).visibility === 'hidden') continue
    const name = el.id || el.className || el.textContent.slice(0,30)
    if (b.left < -1 || b.right > innerWidth+1 || el.clientWidth && el.scrollWidth>el.clientWidth+2)
      issues.push([name, 'horizontal', Math.round(b.left), Math.round(b.right), el.scrollWidth, el.clientWidth])
    if ((el.matches('article,.row.active,footer,#welcome,#flightbar,#hint,.telemetry,.weather,#status') &&
        (b.top < -1 || b.bottom > innerHeight + 1)) || (el===welcome && el.scrollHeight > innerHeight + 2))
      issues.push([name, 'vertical', b.top, b.bottom, el.scrollHeight])
  }
  return issues
}
async function run(code,phone) {
  const context = await browser.newContext({
    serviceWorkers:'block', locale: readCatalog(code).ui.locale,
    isMobile:phone,hasTouch:phone,
    userAgent:phone ? 'Android Mobile' : 'Android TV',
    viewport:phone ? {width:844,height:390} : {width:960,height:540},
  })
  const p = await context.newPage()
  const tag = code + (phone ? ' phone' : ' TV')
  const check = async step => {
    const issues = await p.evaluate(bounds)
    if (issues.length) {console.log(tag,step,issues); errors.push([tag, step, issues])}
  }
  const shot = async file => {
    if (process.env.SHOTS && code === 'de') await picture(p, process.env.SHOTS+'/'+file+'.jpg')
  }
  p.on('pageerror', e => errors.push([tag,e.message]))
  await p.addInitScript(undrawn)
  await p.addInitScript(stepped)
  await p.goto(url)
  await p.waitForSelector('#fly')
  await check('welcome')
  // A finger needs 44 points.
  if (phone) assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('.preferences select')].filter((e) => e.offsetHeight < 44).map((e) => e.id)), [])
  if(phone) {
    await p.setViewportSize({width:375,height:667})
    await check('portrait')
    await p.setViewportSize({width:844,height:390})
    await p.tap('#fly')
  } else await p.keyboard.press('Enter')
  await p.waitForSelector('body:not(.boot)',{state:'attached'})
  const tick = () => p.evaluate(()=>window.advance(2))
  const key = async key => p.evaluate(key=>{
    document.body.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}))
    document.body.dispatchEvent(new KeyboardEvent('keyup',{key,bubbles:true}))
    window.advance(2)
  },key)
  const row = async i => {
    if (phone) await p.locator('[data-row="'+i+'"]').tap()
    else {
      for (let j=0;j<24 && Number(await p.getAttribute('.row.active','data-row'))!==i;j++) await key('ArrowDown')
      await key('Enter')
    }
    await tick()
  }
  const back = () => phone ? p.tap('#navBack') : key('GoBack')
  const menu = () => phone ? p.tap('#flightbar [data-code="Escape"]') : key('Enter')
  await tick()
  assert.equal(await p.textContent('#title'),readCatalog(code).ui.modesTitle)
  await check('modes')
  if(phone) await shot('03-phone')
  await row(0)
  await check('hud')
  if(phone) {
    await p.setViewportSize({width:640,height:360})
    await tick()
    await check('small')
  }
  await menu()
  await tick()
  await check('main')
  if(!phone) await shot('04-tv')
  for(const [index,title] of [[3,'field'],[4,'controls']]) {
    await row(index)
    await check(title)
    await back()
    await tick()
    if (await p.isHidden('#overlay')) await menu()
  }
  const extrasRow = (await p.locator('.row').allTextContents()).findIndex(t=>t.includes(readCatalog(code).page.extras))
  assert(extrasRow >= 0)
  await row(extrasRow)
  await check('extras')
  await row(1)
  await p.waitForSelector('.metrics[data-ready=true]')
  await check('workshop')
  await back()
  await tick()
  const installRow = (await p.locator('.row').allTextContents()).findIndex(t=>t.includes(readCatalog(code).page.install))
  assert(installRow >= 0)
  await row(installRow)
  await check('install')
  assert((await p.textContent('#content')).includes(readCatalog(code).page.offlineSteps))
  await back()
  await tick()
  const guideRow = (await p.locator('.row').allTextContents()).findIndex(t=>t.includes(readCatalog(code).page.guide))
  assert(guideRow >= 0)
  await row(guideRow)
  await check('guide')
  assert.match(await p.textContent('.firstFlight'), /TX12/)
  await back()
  await tick()
  const languageRow = (await p.locator('.row').allTextContents()).findIndex(t=>t.includes(readCatalog(code).page.language))
  assert(languageRow >= 0)
  await row(languageRow)
  await check('language')
  assert.equal(await p.textContent('#title'),readCatalog(code).page.language)
  if(phone) {
    await p.setViewportSize({width:360,height:740})
    await check('language portrait')
  }
  console.log(tag,'checked')
  await context.close()
}
try {
  for(const code of (process.argv.length>2 ? process.argv.slice(2) : codes))
    for (const phone of [false,true]) await run(code,phone)
  assert.deepEqual(errors,[])
} finally {
  await browser.close()
  server.close()
  server.closeAllConnections()
}

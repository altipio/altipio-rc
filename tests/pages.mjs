import { chromium } from 'playwright-core'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { serve } from '../server.mjs'
import { name, slug } from '../brand.mjs'
import { stepped, undrawn, picture } from './stepped.mjs'
import { mkdirSync, readFileSync } from 'node:fs'

const prefix = '/' + slug + '/'
const server = serve(0, prefix)
await once(server, 'listening')
const base = 'http://localhost:' + server.address().port + prefix
const output = process.env.SHOTS
if (output) mkdirSync(output, {recursive:true})
const errors = [], seen = new Set()
let browser
try {
  browser = await chromium.launch({
    ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' }),
    args: ['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-background-networking','--disable-component-update','--disable-sync'],
  })
  const context = await browser.newContext({locale:'en-US', viewport:{width:1280,height:720}})
  context.setDefaultTimeout(45000)
  context.on('request', r => {
    if (!r.url().startsWith(base) || r.method() !== 'GET') errors.push(r.method() + ' ' + r.url())
    seen.add(r.url().slice(base.length).split('?')[0])
  })
  const visit = async () => {
    const p = await context.newPage()
    p.on('pageerror', e => { console.error(e.message); errors.push(e.message) })
    p.on('response', r => { if (r.status() >= 400) errors.push(r.status() + ' ' + r.url()) })
    p.on('websocket', s => errors.push(s.url()))
    await p.addInitScript(undrawn)
    await p.addInitScript(stepped)
    await p.goto(base)
    return p
  }
  // A share crawler gets the title, summary and a real image without running the app.
  const source = await (await fetch(base)).text()
  const origin = 'https://altipio.github.io' + prefix
  assert(source.includes('property="og:url" content="' + origin + '"'))
  assert(source.includes('property="og:image" content="' + origin + 'share.jpg"'))
  assert(source.includes('property="og:title"') && source.includes('property="og:description"'))
  const card = await fetch(base + 'share.jpg')
  assert.equal(card.status, 200)
  assert.equal(card.headers.get('content-type'), 'image/jpeg')
  assert.deepEqual(Buffer.from(await card.arrayBuffer()), readFileSync('docs/share.jpg'))
  for (const [file, original] of [['LICENSE','LICENSE'],['NOTICE','NOTICE'],['THREE-LICENSE.txt','notices/three.txt']]) {
    const response = await fetch(base + file)
    assert.equal(response.status, 200)
    assert.equal(await response.text(), readFileSync(original, 'utf8'))
  }
  const page = await visit()
  assert.equal(await page.getAttribute('html','lang'), 'en')
  assert((await page.title()).includes(name))
  await page.waitForSelector('#fly')
  if (output) await page.screenshot({path:output+'/01-welcome.png'})
  const registration = await page.evaluate(async () => (await navigator.serviceWorker.ready).scope)
  assert.equal(registration, base)
  const files = await page.evaluate(async () => {
    const cache = await caches.open((await caches.keys())[0])
    return (await cache.keys()).map(r=>new URL(r.url).pathname)
  })
  assert(files.includes(prefix+'en.js'))
  assert(!files.some(s => /\/(fr|it|de|es)\./.test(s)))
  const manifest = await page.evaluate(async () =>
    (await fetch(document.querySelector('link[rel=manifest]').href)).json())
  assert.equal(manifest.name, name)
  assert.equal(manifest.lang, 'en')
  for (const key of ['scope','start_url','id']) assert.equal(new URL(manifest[key], base).href,base)
  assert(manifest.icons.every(i=>new URL(i.src,base).href.startsWith(base)))
  console.log('Offline cache', files.sort())
  assert.equal(await page.textContent('#guide'), 'First flight')
  await page.click('#watch')
  await page.waitForSelector('body:not(.boot)',{state:'attached'})
  await page.evaluate(()=>window.advance(85))
  assert.match(await page.textContent('#status'),/Demo/)
  if (output) await picture(page,output+'/02-circuit.jpg')
  await page.keyboard.press('r')
  await page.evaluate(()=>window.advance())
  assert.equal(await page.textContent('#input'),'Keyboard')
  await page.keyboard.press('Escape')
  const rows = page.locator('.row')
  // The language and the installation are grouped just above the version, the last line.
  const group = async () => {
    await page.keyboard.press('ArrowUp')
    await page.keyboard.press('ArrowUp')
    await page.keyboard.press('Enter')
  }
  await group()
  const index = (await rows.allTextContents()).findIndex(x=>x.startsWith('Language'))
  assert(index>=0)
  for(let i=0;i<index;i++) await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  assert.equal(await page.textContent('#title'),'Language & units')
  const press = async (...keys) => {for(const key of keys) await page.keyboard.press(key)}
  await press('ArrowRight','ArrowRight','ArrowRight','ArrowDown','ArrowRight','ArrowDown','ArrowRight','ArrowRight','ArrowDown')
  await Promise.all([page.waitForNavigation(),press('Enter')])
  await page.waitForSelector('body:not(.boot)',{state:'attached'})
  assert.equal(await page.getAttribute('html','lang'),'de')
  assert.deepEqual(await page.locator('.telemetry em').allTextContents(),['km/h','m','m','m/s'])
  await page.waitForFunction(async () => (await navigator.serviceWorker.getRegistration())?.waiting?.state === 'installed' ||
    (await navigator.serviceWorker.getRegistration())?.active?.scriptURL.endsWith('lang=de'),null,{polling:100})
  if (await page.isVisible('#overlay')) {
    assert.equal(await page.textContent('#title'), 'Wo ist das Gas?')
    await page.keyboard.press('Enter')
  }
  await page.keyboard.press('Escape')
  await group()
  const install = (await rows.allTextContents()).findIndex(x => x.startsWith('Installation'))
  assert(install > 0)
  for(let i=0;i<install;i++) await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await page.waitForFunction(()=>document.querySelector('#content').textContent.includes('Offline bereit'), null, {polling:100})
  await page.close()
  const check = await visit()
  await check.waitForSelector('body:not(.boot)',{state:'attached'})
  await check.waitForFunction(() => navigator.serviceWorker.controller?.scriptURL.endsWith('lang=de'),null,{polling:100})
  await check.close()
  await new Promise(resolve => {server.close(resolve); server.closeAllConnections()})
  console.log('Server stopped')
  const offline = await visit()
  await offline.waitForSelector('body:not(.boot)',{state:'attached'})
  await offline.evaluate(()=>window.advance())
  assert.equal(await offline.getAttribute('html','lang'),'de')
  assert.match(await offline.textContent('#windValue'),/9,0 km\/h/)
  if (await offline.isVisible('#overlay')) {
    assert.equal(await offline.textContent('#title'), 'Wo ist das Gas?')
    await offline.keyboard.press('Enter')
  }
  await offline.keyboard.press('o')
  await offline.waitForSelector('.hangar .facts')
  const thumbnails = await offline.evaluate(async ()=>{
    const images = [...document.querySelectorAll('.plane img')]
    await Promise.all(images.map(img=>img.decode()))
    return images.length
  })
  assert(thumbnails >= 10)
  assert.match(await offline.textContent('.hangar .facts'), /km\/h/)
  console.log(thumbnails, 'aircraft thumbnails decoded offline')
  await offline.keyboard.press('Escape')
  await offline.keyboard.press('k')
  assert.equal(await offline.textContent('#title'),'Werkstatt')
  await offline.waitForSelector('.metrics[data-ready=true]')
  const proof = await offline.evaluate(async ()=>{
    const url = file => './' + file + '?v=' + document.querySelector('meta[name=version]').content
    const worker = new Worker(url('flight.js'))
    const response = await fetch(url('flight.js'))
    const ctx = new AudioContext()
    await ctx.audioWorklet.addModule(url('engine-worklet.js'))
    const node = new AudioWorkletNode(ctx,'rc-sound')
    node.connect(ctx.destination)
    await ctx.close()
    worker.terminate()
    return [response.status, document.title]
  })
  assert.equal(proof[0],200)
  const guide = await context.newPage()
  guide.on('pageerror', e => errors.push(e.message))
  await guide.goto(base + '?guide&lang=de')
  await guide.waitForSelector('.guidePage')
  assert.equal(await guide.textContent('h1'), 'Erster Flug')
  assert.match(await guide.textContent('.firstFlight'), /TX12/)
  await guide.close()
  assert.deepEqual(errors,[])
  assert(![...seen].some(s=>/^(fr|es|it)\./.test(s)))
  console.log(proof[1], 'offline with both workers and sound. Requests in scope only', [...seen].sort())
} finally {
  await browser?.close()
  server.close()
  server.closeAllConnections()
}

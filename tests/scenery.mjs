import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { build } from 'esbuild'
import { chromium } from 'playwright-core'
import { once } from 'node:events'
import { serve } from '../server.mjs'
import assert from 'node:assert/strict'
const gpu = process.env.GPU === '1'
const dir = 'captures/decor/' + (process.argv[2] || 'apres')
mkdirSync(dir, { recursive: true })
const server = serve(0)
await once(server, 'listening')
let browser
try {
  const src =
    readFileSync('src/main.js', 'utf8') +
    `
  import {attitude,rad} from '../physics/flight.mjs'
  // The lowest level replaces the canvas.
  const context=()=>$('world').getContext('webgl2'),proto=WebGL2RenderingContext.prototype
  let calls=0, faces=0
  for(const name of ['drawArrays','drawElements','drawArraysInstanced','drawElementsInstanced']){
    const fn=proto[name]
    proto[name]=function(...args){
      calls++
      faces+=args[name.includes('Arrays')?2:1]/3*(name.endsWith('Instanced')?args.at(-1):1)
      return fn.apply(this,args)
    }
  }
  window.pose=(name)=>{
    reset(false,name==='finale')
    settings.detail=2
    settings.camera=name==='embarquee'?3:0
    messageTime=0
    state.time=4
    if(name.startsWith('120')){
      const h=name.endsWith('ciel')?27:4.7
      const angle=Math.atan2(-102.516-7,136.96)
      const r=Math.sqrt(120**2-(h-1.7)**2)
      Object.assign(state,{x:r*Math.cos(angle),y:7+r*Math.sin(angle),z:-h,vx:12,vy:6,omega:600})
      attitude(state,34*rad,3*rad,26*rad)
    }
    const result=draw(state,1/60,settings)
    hud(result)
    return [result.distance,result.marker]
  }
  const bytes=new Uint8Array(32*32*4)
  function sample(){
    const {marker}=draw(state,1/60,settings)
    const gl=context()
    gl.readPixels(Math.round(marker.x)-16,innerHeight-Math.round(marker.y)-16,32,32,gl.RGBA,gl.UNSIGNED_BYTE,bytes)
    return bytes.slice()
  }
  window.contrast=()=>{
    window.hideModel=true
    const back=sample()
    window.hideModel=false
    const plane=sample()
    const lin=c=>c<=10?c/3294.6:((c/255+.055)/1.055)**2.4
    const y=(p,i)=>.2126*lin(p[i])+.7152*lin(p[i+1])+.0722*lin(p[i+2])
    const diffs=[]
    let total=0
    for(let i=0;i<bytes.length;i+=4){
      const a=y(back,i), b=y(plane,i)
      diffs.push((Math.max(a,b)+.05)/(Math.min(a,b)+.05))
      total+=Math.abs(a-b)
    }
    diffs.sort((a,b)=>b-a)
    return {top5:diffs.slice(0,5).reduce((a,b)=>a+b)/5,pixels:diffs.filter(d=>d>=1.5).length,delta:total}
  }
  window.overhead=()=>{
    settings.detail=2
    settings.camera=3
    Object.assign(state,{x:-5,y:18,z:-39})
    attitude(state,0,-23*rad,-136*rad)
    hud(draw(state,1/60,settings))
  }
  window.menuPose=()=>{
    settings.detail=2
    open('main')
    frame(performance.now())
  }
  window.pacing=async q=>{
    window.pose('120-bois')
    settings.detail=q?2:0
    const frames=[],submits=[]
    let previous,ratio
    for(let i=0;i<241;i++){
      const now=await new Promise(window.nextImage)
      const seconds=i?(now-previous)*.001:1/60
      previous=now
      state.time+=seconds
      const start=performance.now()
      const result=draw(state,seconds,settings)
      hud(result)
      const submitted=performance.now()-start
      if(i>60){
        frames.push(seconds*1000)
        submits.push(submitted)
      }
      ratio=result.ratio
    }
    const stats=a=>{
      a.sort((x,y)=>x-y)
      return [a[89],a[170],a.reduce((x,y)=>x+y,0)/a.length].map(x=>+x.toFixed(2))
    }
    return {ratio,intervalMs:stats(frames),submitHudMs:stats(submits)}
  }
  window.cost=q=>{
    settings.detail=q?2:0
    calls=faces=0
    const start=performance.now()
    const r=draw(state,1/60,settings)
    const submit=performance.now()
    const gl=context()
    gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,bytes)
    return [submit-start,performance.now()-start,calls,Math.round(faces),gl.drawingBufferWidth,gl.drawingBufferHeight]
  }
  `
  const bundle = await build({
    stdin: { contents: src, resolveDir: process.cwd() + '/src' },
    bundle: true,
    write: false,
    plugins: [
      {
        name: 'contrast',
        setup(b) {
          b.onLoad({ filter: /[\/]view\.js$/ }, ({ path }) => ({
            contents: readFileSync(path, 'utf8').replace(
              'plane.update(s, elapsed)',
              'plane.update(s, elapsed); plane.visible=!window.hideModel',
            ),
          }))
        },
      },
    ],
  })
  browser = await chromium.launch({
    ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' }),
    args: gpu
      ? [
          '--use-gl=angle',
          '--use-angle=vulkan',
          '--enable-features=Vulkan',
          '--disable-vulkan-surface',
          '--disable-background-networking',
        ]
      : ['--enable-unsafe-swiftshader', '--disable-background-networking'],
  })
  const page = await browser.newPage({ locale: 'fr-FR', serviceWorkers: 'block', viewport: { width: 1280, height: 720 } })
  const failures = []
  page.on('console', (m) => {
    if (m.type() === 'error') {
      failures.push(m.text())
      console.error(m.text())
    }
  })
  page.on('pageerror', (err) => {
    failures.push(err.message)
    console.error(err)
  })
  await page.addInitScript(() => {
    window.nextImage = window.requestAnimationFrame.bind(window)
    window.requestAnimationFrame = () => 0
  })
  await page.route('**/volrc.js*', (r) =>
    r.fulfill({ contentType: 'text/javascript', body: bundle.outputFiles[0].text }),
  )
  await page.goto('http://localhost:' + server.address().port + '/#setup')
  const report = {}
  if (gpu) {
    report.renderer = await page.evaluate(() => {
      const ctx = document.querySelector('canvas').getContext('webgl2')
      return ctx.getParameter(ctx.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)
    })
    console.log(report.renderer)
    assert(!/swiftshader|llvmpipe/i.test(report.renderer))
    for (const level of [1, 0, 3]) {
      const row = await page.evaluate((q) => window.pacing(q), level)
      console.log(level, row)
      report['quality' + level] = row
    }
  } else {
    for (const name of ['piste', 'finale', 'embarquee', '120-ciel', '120-bois']) {
      const [range] = await page.evaluate((n) => window.pose(n), name)
      if (name.startsWith('120')) {
        assert(Math.abs(range - 120) < 1e-6)
        report[name] = await page.evaluate(() => window.contrast())
        assert(report[name].delta > 0.01)
      }
      await page.screenshot({ path: dir + '/' + name + '.png', timeout: 60000 })
      console.log(name, range, report[name] || '')
    }
    if (!process.env.PREVIEW)
      for (const level of [1, 0]) {
        const rows = []
        for (let i = 0; i < 9; i++) {
          const row = await page.evaluate((q) => window.cost(q), level)
          if (i >= 2) rows.push(row)
        }
        report['quality' + level] = rows[0].map((_, i) => rows.map((r) => r[i]).sort((a, b) => a - b)[3])
        console.log(level, report['quality' + level])
      }
    await page.evaluate(() => window.overhead())
    await page.screenshot({ path: dir + '/ombres.png', timeout: 60000 })
    await page.evaluate(() => window.menuPose())
    await page.screenshot({ path: dir + '/menu.png', timeout: 60000 })
  }
  assert.deepEqual(failures, [])
  writeFileSync(dir + (gpu ? '/gpu.json' : '/mesures.json'), JSON.stringify(report, null, 2) + '\n')
} finally {
  await browser?.close()
  server.close()
}

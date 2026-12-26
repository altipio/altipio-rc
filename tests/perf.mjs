import { writeFileSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { build } from 'esbuild'
import { once } from 'node:events'
import { serve } from '../server.mjs'
const server = serve(0)
await once(server, 'listening')
let browser
try {
  const source = `
 import { view } from './src/view.js'
 import { create,step,dt } from './physics/flight.mjs'
 import { circuit } from './physics/pilot.mjs'
 import trainer from './avions/alouette.json'
 const canvas=document.createElement('canvas')
 document.body.appendChild(canvas)
 const draw=view(canvas),gl=canvas.getContext('webgl2')
 const pixel=new Uint8Array(4)
 let calls=0,triangles=0
 for(const name of ['drawArrays','drawElements','drawArraysInstanced','drawElementsInstanced']){
   const fn=gl[name].bind(gl)
   gl[name]=(...args)=>{
     calls++
     triangles+=args[name.includes('Arrays')?2:1]/3*(name.endsWith('Instanced')?args.at(-1):1)
     return fn(...args)
   }
 }
 let s,ap
 window.restart=()=>{
   s=create(trainer,{}, {fromDeg:0,speed:0})
   ap=circuit()
   s.x=-5
   for(let i=0;i<6900;i++)step(s,ap(s))
 }
 const options={detail:2,hour:15,zoom:1,camera:Number(${process.env.FOLLOW || 0}),pilotZoom:0,loupe:1,onboard:false}
 window.measure=quality=>{
   options.detail=quality?2:0
   calls=triangles=0
   const start=performance.now()
   for(let i=0;i<Math.round(1/60/dt);i++)step(s,ap(s))
   const physics=performance.now()
   draw(s,1/60,options)
   const submit=performance.now()
   gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel)
   if(s.broken||gl.isContextLost())throw Error("Invalid sample")
   return [physics-start,submit-physics,performance.now()-start,calls,Math.round(triangles),canvas.width,canvas.height]
 }
 `
  const r = await build({
    stdin: { contents: source, resolveDir: process.env.BENCH_DIR || process.cwd() },
    bundle: true,
    write: false,
  })
  browser = await chromium.launch({
    ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' }),
    args: ['--enable-unsafe-swiftshader', '--disable-background-networking'],
  })
  const page = await browser.newPage({ locale: 'fr-FR', serviceWorkers: 'block', viewport: { width: 1280, height: 800 } })
  await page.route('**/volrc.js*', (route) =>
    route.fulfill({ contentType: 'text/javascript', body: r.outputFiles[0].text }),
  )
  await page.goto('http://localhost:' + server.address().port + '/#setup')
  const report = {
    samples: 90,
    warmup: 30,
    columns: [
      'physicsMs',
      'submissionMs',
      'totalWithReadbackMs',
      'drawCalls',
      'triangles',
      'width',
      'height',
    ],
  }
  for (const q of [1, 0]) {
    await page.evaluate(() => window.restart())
    const rows = []
    for (let i = 0; i < report.samples + report.warmup; i++) {
      const row = await page.evaluate((n) => window.measure(n), q)
      if (i >= report.warmup) rows.push(row)
    }
    const percentile = (p) =>
      rows[0].map(
        (_, i) =>
          +rows
            .map((row) => row[i])
            .sort((a, b) => a - b)
            [Math.ceil(p * rows.length) - 1].toFixed(3),
      )
    report[q] = { median: percentile(0.5), p95: percentile(0.95) }
  }
  console.log(report)
  if (process.argv[2]) writeFileSync(process.argv[2], JSON.stringify(report, null, 2) + '\n')
} finally {
  await browser?.close()
  server.close()
}

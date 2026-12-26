import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { build } from 'esbuild'
import { once } from 'node:events'
import { serve } from '../server.mjs'
import assert from 'node:assert/strict'
const dir = process.argv[2] || '.tmp/visibility'
mkdirSync(dir, { recursive: true })
const src =
  readFileSync('src/main.js', 'utf8') +
  `
  import {attitude,rad,step,dt} from '../physics/flight.mjs'
  const size=140
  const pixels=()=>new Uint8Array(size*size*4)
  const back=pixels(),front=pixels()
  const linear=Array.from({length:256},(_,c)=>c<=10?c/3294.6:((c/255+.055)/1.055)**2.4)
  const Y=(a,i)=>.05+.2126*linear[a[i]]+.7152*linear[a[i+1]]+.0722*linear[a[i+2]]
  window.sample=(renderer,scene,camera,plane)=>{
    if(window.skip)return
    // The lowest level replaces the canvas.
    const gl=renderer.getContext()
    if(!window.measure){renderer.render(scene,camera);return}
    const p=plane.position.clone().project(camera)
    const x=Math.round((1+p.x)*gl.drawingBufferWidth/2)-size/2,y=Math.round((1+p.y)*gl.drawingBufferHeight/2)-size/2
    const ratio=renderer.getPixelRatio()
    renderer.setScissor(x/ratio,y/ratio,size/ratio,size/ratio)
    renderer.setScissorTest(true)
    // Count the aircraft without the shadow it carries at the lowest level.
    for(const o of plane.children)if(o.renderOrder<0)o.visible=false
    renderer.render(scene,camera)
    gl.readPixels(x,y,size,size,gl.RGBA,gl.UNSIGNED_BYTE,front)
    renderer.shadowMap.autoUpdate=false
    plane.visible=false
    renderer.render(scene,camera)
    gl.readPixels(x,y,size,size,gl.RGBA,gl.UNSIGNED_BYTE,back)
    plane.visible=true
    renderer.shadowMap.autoUpdate=true
    renderer.setScissorTest(false)
    let count=0,columns=0,peak=1
    for(let i=0;i<size;i++){
      let visible=false
      for(let j=0;j<size;j++){
        const k=4*(j*size+i)
        const a=Y(front,k),b=Y(back,k)
        const c=Math.max(a/b,b/a)
        peak=Math.max(peak,c)
        if(c>=2){count++;visible=true}
      }
      if(visible)columns++
    }
    window.result={count,columns,peak:+peak.toFixed(2)}
  }
  window.run=(type,model,q,stop)=>{
    settings.plane=model
    settings.camera=0
    // Usual level, or the lowest one.
    settings.detail=q?2:0
    reset(false,true)
    const s=state
    let rows=[]
    for(let i=0;i<650;i++){
      if(type==='G'){
        while(s.ticks<Math.round(i/60/dt))step(s,{})
        if(stop===undefined&&(s.broken||s.x>=-10||s.ground&&s.vx<.3))break
      }else{
        const face=type.startsWith('face')
        const r=70-i*(face?1:.2)
        if(r<15)break
        const h=face?Number(type.slice(4)||3.7):Math.max(0,(r-35)*5.5/35)
        s.z=-h-s.clearance
        s.x=-Math.sqrt(r*r-49-(s.z+1.7)**2)
        s.time=i/60
        attitude(s,0,face?Math.asin((s.z+1.7)/r):(-6+Math.min(1,Math.max(0,(r-34)/6))*-10+10)*rad,face?Math.atan2(7,-s.x):0)
      }
      if(stop==='near59' && Math.hypot(s.x, s.y-7, s.z+1.7)<=59.35) stop=i
      window.skip=stop!==undefined&&stop!==i
      window.measure=stop===undefined
      settings.loupe=stop===i
      const result=draw(s,1/60,settings)
      if(stop===i){messageTime=s.time<2?2:0;hud(result);return result.distance}
      if(result.distance<=70.1&&result.distance>=14.9)
      rows.push({i,d:+result.distance.toFixed(2),h:+(-s.z-s.clearance).toFixed(2),...window.result})
    }
    return rows
  }
`
const bundle = await build({
  stdin: { contents: src, resolveDir: process.cwd() + '/src' },
  define: { RELEASES: '[{"version":"0.0.0","date":"2026-01-01"}]' },
  bundle: true,
  write: false,
  plugins: [
    {
      name: 'readback',
      setup(b) {
        b.onLoad({ filter: /\/view\.js$/ }, ({ path }) => ({
          contents: readFileSync(path, 'utf8').replace(
            'renderer.render(scene, camera)\n    minSection',
            'window.sample(renderer, scene, camera, plane)\n    minSection',
          ),
        }))
      },
    },
  ],
})
const server = serve(0)
await once(server, 'listening')
const browser = await chromium.launch({
  ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' }),
  args: [
    '--use-gl=angle',
    '--use-angle=gl-egl',
    '--ignore-gpu-blocklist',
    '--disable-background-networking',
  ],
})
try {
  const page = await browser.newPage({ locale: 'fr-FR', serviceWorkers: 'block', viewport: { width: 1280, height: 800 } })
  page.on('pageerror', (e) => console.error(e.message.slice(0, 200)))
  page.on('console', (m) => {
    if (m.type() === 'error') console.error(m.text().slice(0, 600))
  })
  await page.addInitScript(() => (window.requestAnimationFrame = () => 0))
  await page.route('**/volrc.js*', (r) =>
    r.fulfill({ contentType: 'text/javascript', body: bundle.outputFiles[0].text }),
  )
  await page.goto('http://localhost:' + server.address().port + '/#setup')
  // The actual G launch can stop before 15 m. Also sweep the entire
  // approach on the centreline at 20 cm intervals, including the flare.
  const summary = {}
  const snap = async (name, ...args) => {
    const d = await page.evaluate((args) => window.run(...args), args)
    if (args.at(-1) === 'near59') assert(Math.abs(d - 59.3) < 0.2)
    await page.screenshot({ path: dir + '/' + name + '.png' })
  }
  await snap('finale-59m', 'G', 0, 1, 'near59')
  await snap('pose', 'G', 0, 1, 465)
  assert(!readFileSync(dir + '/pose.png').equals(readFileSync(dir + '/finale-59m.png')))
  const overlaps = []
  for (const width of [1280, 1171, 1080, 1060, 940, 911, 890, 720, 1440, 1920]) {
    await page.setViewportSize({ width, height: 800 })
    const collisions = await page.evaluate(() => {
      document.querySelector('#status').textContent =
        'Jambe avant arrachée · Jambe droite tordue · Hélice cassée'
      document.querySelector('#hint').textContent =
        'Gaz coupés, profondeur tirée, dérive à gauche et ailerons à droite · Menu'
      const entries = ['.weather', '.identity', '#status', '.keys', '#hint', '.control', '.telemetry', '#map']
      const boxes = entries.map((q) => document.querySelector(q).getBoundingClientRect())
      const bad = []
      for (let i = 0; i < boxes.length; i++) {
        const a = boxes[i]
        if (!a.width) continue
        for (let j = 0; j < i; j++) {
          const b = boxes[j]
          if (b.width && a.right > b.left && a.left < b.right && a.top < b.bottom && a.bottom > b.top)
            bad.push([innerWidth, entries[i], entries[j]])
        }
      }
      return bad
    })
    overlaps.push(...collisions)
  }
  if (!process.env.BASELINE) assert.deepEqual(overlaps, [])
  await page.setViewportSize({ width: 1280, height: 800 })
  if (!process.env.PREVIEW) {
    for (const [type, model, q] of [
      ['G', 0, 1],
      ['pente', 0, 1],
      ['face', 0, 1],
      ['face', 1, 1],
      ['face', 2, 1],
      ['face', 10, 1],
      ['G', 0, 0],
      ...[0, 1, 1.7, 2.4, 4.5, 5.8].map((h) => ['face' + h, 0, 1]),
    ]) {
      const rows = await page.evaluate((args) => window.run(...args), [type, model, q])
      const name = type + '-' + model + '-' + q
      const worst = rows
        .slice()
        .sort((a, b) => a.count - b.count || a.columns - b.columns || a.peak - b.peak)[0]
      summary[name] = {
        frames: rows.length,
        worst,
        minColumns: Math.min(...rows.map((r) => r.columns)),
        minPeak: Math.min(...rows.map((r) => r.peak)),
      }
      if (type === 'G')
        summary[name].mac = rows.reduce((a, b) => (Math.abs(a.d - 59.3) < Math.abs(b.d - 59.3) ? a : b))
      console.log(name, summary[name])
      if (q === 1 && (type === 'G' || (type === 'face' && model === 0) || type === 'pente'))
        await snap('worst-' + name, type, model, q, worst.i)
      writeFileSync(dir + '/results.json', JSON.stringify(summary, null, 2))
      writeFileSync(
        dir + '/' + name + '.csv',
        'frame,distance,height,pixels2,columns2,peak\n' +
          rows.map((r) => Object.values(r).join(',')).join('\n') +
          '\n',
      )
    }
  }
  if (!process.env.BASELINE)
    // The Rafale has a third of the span of the others and is a flat plate seen from the front.
    for (const [name, test] of Object.entries(summary)) {
      const [count, columns] = name === 'face-10-1' ? [4, 4] : [8, 6]
      assert(test.worst.count >= count && test.minColumns >= columns, JSON.stringify(test))
    }
} finally {
  await browser.close()
  server.close()
}

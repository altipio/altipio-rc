// Local WebGL bench. The overhead camera exists only in this test build.
import { languages } from '../src/i18n/languages.js'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { chromium } from 'playwright-core'
import { build } from 'esbuild'
import assert from 'node:assert/strict'
const dir = process.argv[2] || 'captures'
mkdirSync(dir, { recursive: true })
const source = `
import { view } from './src/view.js'
import { begin, Session } from './src/session.js'
import model from './avions/alouette.json'
import { plan, heading } from './physics/fields/vinon.mjs'
const canvas = document.body.appendChild(document.createElement('canvas'))
const draw = view(canvas)
const gl = draw.context()
const debug = gl.getExtension('WEBGL_debug_renderer_info')
window.renderer = debug && gl.getParameter(debug.UNMASKED_RENDERER_WEBGL)
const settings = { hour: 15, camera: 0, pilotZoom: 0, zoom: 1, loupe: 1, detail: 2, setback: 7 }
window.photo = (field, shot) => {
  dispatchEvent(new Event("resize"))
  const s = begin({model, field, wind: {speed: 2.5, fromDeg: 0}})
  const [x,y] = plan(600,600)
  const angle = (heading-90)*Math.PI/180
  settings.pose = shot === 'plan' ? {x, y, angle} : shot === 'club' ? {back:true} : null
  draw(s,1/60,settings)
  draw.sync()
  if (gl.getError() || gl.isContextLost()) throw Error('WebGL')
  return canvas.toDataURL()
}
window.bench = (field, detail, count) => {
  dispatchEvent(new Event("resize"))
  const state = begin({ model, field, demo: true })
  const flight = new Session(state, true)
  const options = {...settings, pose:null, detail}
  for (let i=0;i<138;i++) flight.advance(.05,{},()=>{})
  const samples = []
  for(let i=-10;i<count;i++){
    const start = performance.now()
    flight.advance(1/60,{},()=>{})
    draw(state,1/60,options)
    draw.sync()
    if(i>=0) samples.push(performance.now()-start)
  }
  if(state.broken || gl.getError() || gl.isContextLost()) throw Error('Invalid sample')
  samples.sort((a,b)=>a-b)
  return {field,detail,w:canvas.width,h:canvas.height,n:count,
    median:samples[Math.ceil(.5*count)-1],p95:samples[Math.ceil(.95*count)-1],
    fps:1000*count/samples.reduce((a,b)=>a+b)}
}
`
const script = await build({
  stdin: { contents: source, resolveDir: process.cwd() }, bundle: true, write: false,
  plugins: [{ name: 'camera', setup(builder) {
    builder.onLoad({filter: /i18n.*list\.js$/}, () => ({contents: "export default " + JSON.stringify(languages)}))
    builder.onLoad({filter: /\/src\/view\.js$/}, ({path}) => ({
      contents: readFileSync(path,'utf8').replace('renderer.debug.checkShaderErrors = false','renderer.debug.checkShaderErrors = true')
        .replace('camera.near = onboard', `
        if(settings.pose?.back) {
          camera.lookAt(-5,1.1,-28)
          camera.fov = 52
        } else if(settings.pose) {
          const {x,y,angle} = settings.pose
          camera.position.set(x,210,y)
          camera.up.set(-Math.sin(angle),0,-Math.cos(angle))
          camera.lookAt(x,0,y)
          camera.fov = 2*Math.atan(250/210)/rad
        }
        camera.near = onboard`)
    }))
  }}],
})
const browser = await chromium.launch({channel:'chrome', args:[
  '--disable-background-networking','--disable-component-update','--disable-sync',
  '--enable-unsafe-swiftshader','--host-resolver-rules=MAP * ~NOTFOUND',
]})
try {
  const page = await browser.newPage({offline:true,serviceWorkers:'block'})
  const errors = []
  page.on('console', m => { if(m.type()==='error') {errors.push(m.text()); console.error(m.text())} })
  await page.addScriptTag({content:script.outputFiles[0].text})
  console.log(await page.evaluate(()=>window.renderer))
  if (!process.env.BENCH_ONLY) {
    for (const [field,shot] of [[null,'pilote'],['vinon','pilote'],['vinon','club'],['vinon','plan'],[null,'plan']]) {
      await page.setViewportSize(shot==='plan'?{width:1200,height:1200}:{width:1440,height:810})
      const png = await page.evaluate(([field,shot])=>window.photo(field,shot),[field,shot])
      assert.deepEqual(errors,[])
      const name = (field || 'origine')+'-'+shot+'.png'
      writeFileSync(dir+'/'+name,Buffer.from(png.split(',')[1],'base64'))
      console.log(name)
    }
  }
  if (!process.env.PHOTOS_ONLY) {
    for (const [width,height] of [[844,390],[1280,720]]) {
      await page.setViewportSize({width,height})
      for (const field of [null,'vinon']) {
        const result = await page.evaluate(([field,n])=>window.bench(field,2,n),[field,Number(process.env.SAMPLES || 40)])
        assert.equal(result.w,width)
        assert.equal(result.h,height)
        console.log(JSON.stringify(result))
        assert.deepEqual(errors,[])
      }
    }
  }
} finally {
  await browser.close()
}

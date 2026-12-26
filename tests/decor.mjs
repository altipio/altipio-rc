import { build } from 'esbuild'
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'

// Build only the scenery. Neither the flight code nor the app may be bundled.
const bundle = await build({
  bundle: true,
  write: false,
  metafile: true,
  stdin: {
    resolveDir: process.cwd(),
    contents: `
    import * as T from 'three'
    import {field} from './src/decor/field.js'
    const scene=new T.Scene()
    const camera=new T.PerspectiveCamera(12,1,.1,2100)
    const renderer=new T.WebGLRenderer()
    renderer.setSize(256,256)
    const step=field(scene,{
      trees:[{x:20,y:20,h:10,pine:true}],
      hangars:[],pole:[-30,-11,2.9],
      runway:{halfLength:90,halfWidth:5,aim:-35}
    })
    camera.position.set(0,8,20)
    camera.lookAt(20,8,20)
    const gl=renderer.getContext()
    function crown(time,windZ,hour=15){
      step(camera, {time,windX:0,windZ,hour,position:{x:0,y:20,z:0},sockAngles:[0,0]})
      renderer.render(scene,camera)
      const bytes=new Uint8Array(136*120*4)
      gl.readPixels(60,70,136,120,gl.RGBA,gl.UNSIGNED_BYTE,bytes)
      return bytes
    }
    function changes(a,b){
      let n=0
      for(let i=0;i<a.length;i+=4) if(Math.abs(a[i+1]-b[i+1])>5)n++
      return n
    }
    const a=crown(0,0)
    window.check={
      calm:changes(a,crown(1.3,0)),
      breeze:changes(crown(0,6),crown(1.3,6)),
      daylight:changes(a,crown(0,0,7)),
      restored:changes(a,crown(0,0))
    }
  `,
  },
})
for (const path of Object.keys(bundle.metafile.inputs))
  assert(path.startsWith('src/decor/') || path.startsWith('node_modules/three/') || path === '<stdin>', path)
const browser = await chromium.launch({
  ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' }),
  args: ['--enable-unsafe-swiftshader', '--disable-background-networking'],
})
try {
  const page = await browser.newPage({ locale: 'fr-FR', serviceWorkers: 'block' })
  const errors = []
  page.on('pageerror', (err) => errors.push(err.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.addScriptTag({ content: bundle.outputFiles[0].text })
  assert.deepEqual(errors, [])
  const result = await page.evaluate(() => window.check)
  console.log('Changed canopy pixels', result)
  assert.equal(result.calm, 0)
  assert.equal(result.restored, 0)
  assert(result.breeze > 100)
  assert(result.daylight > 100)
} finally {
  await browser.close()
}

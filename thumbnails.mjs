import { languages } from './src/i18n/languages.js'
// Draws the small pictures of the hangar, one for each aircraft, into vignettes/.
// Run it again after changing a shape or a livery: npm run thumbnails
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { chromium } from 'playwright-core'

const WIDTH = 200,
  HEIGHT = 120
const code = `
import * as T from 'three'
import { aircraft } from './aircraft.js'
import { ready } from '../physics/flight.mjs'
const renderer = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
// Drawn four times larger, then reduced by the browser.
renderer.setSize(4 * ${WIDTH}, 4 * ${HEIGHT})
window.draw = (json) => {
  const scene = new T.Scene()
  scene.add(new T.HemisphereLight('#f4fbff', '#8d9a78', 2.6))
  const sun = new T.DirectionalLight('#fff3da', 2.8)
  sun.position.set(2.5, 5, 3)
  scene.add(sun)
  const s = ready(json)
  s.held = false
  const plane = aircraft(s.a)
  plane.update(s, 0)
  scene.add(plane)
  const box = new T.Box3().setFromObject(plane)
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 40)
  camera.position.set(1, 0.62, 1.15).setLength(10)
  camera.lookAt(0, 0, 0)
  camera.updateMatrixWorld()
  // The smallest frame around every point of the aircraft.
  const v = new T.Vector3(), low = new T.Vector2(1e9, 1e9), high = low.clone().negate()
  plane.updateMatrixWorld(true)
  plane.traverse((o) => {
    if (!o.isMesh || o.material.transparent) return
    const p = o.geometry.attributes.position
    for (let i = 0; i < p.count; i += 3) {
      v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld).applyMatrix4(camera.matrixWorldInverse)
      low.min(v)
      high.max(v)
    }
  })
  const ratio = ${WIDTH / HEIGHT}
  const half = 1.03 * Math.max((high.x - low.x) / 2, (ratio * (high.y - low.y)) / 2)
  const x = (low.x + high.x) / 2, y = (low.y + high.y) / 2
  Object.assign(camera, { left: x - half, right: x + half, top: y + half / ratio, bottom: y - half / ratio })
  camera.updateProjectionMatrix()
  renderer.render(scene, camera)
  const out = document.createElement('canvas')
  out.width = ${WIDTH}
  out.height = ${HEIGHT}
  const c = out.getContext('2d')
  c.imageSmoothingQuality = 'high'
  c.drawImage(renderer.domElement, 0, 0, ${WIDTH}, ${HEIGHT})
  return out.toDataURL('image/webp', 0.86).split(',')[1]
}`
const { outputFiles } = await build({
  stdin: { contents: code, resolveDir: fileURLToPath(new URL('src', import.meta.url)) },
  plugins: [{ name: 'languages', setup(builder) {
    builder.onLoad({ filter: /i18n[\\/]list\.js$/ }, () => ({ contents: 'export default ' + JSON.stringify(languages) }))
  } }],
  bundle: true,
  write: false,
  format: 'iife',
})
const browser = await chromium.launch({
  ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' }),
  args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--disable-background-networking', '--no-first-run'],
})
try {
  const page = await browser.newPage()
  page.on('pageerror', (e) => {
    throw e
  })
  await page.addScriptTag({ content: outputFiles[0].text })
  mkdirSync('vignettes', { recursive: true })
  const selected = process.argv.slice(2)
  for (const file of readdirSync('avions')) {
    if (selected.length && !selected.includes(file.replace(/\.json$/, ''))) continue
    const model = JSON.parse(readFileSync('avions/' + file, 'utf8'))
    const data = Buffer.from(await page.evaluate((m) => window.draw(m), model), 'base64')
    writeFileSync('vignettes/avion-' + model.category + '.webp', data)
    console.log(file, data.length)
  }
} finally {
  await browser.close()
}

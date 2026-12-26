// Cost of each picture level: calls, triangles, shaded pixels, graphics memory, time of a
// whole picture, and every program or texture sent during a take-off.
// node tests/levels.mjs [intel|software] [folder for pictures]
// PLACES=slope or field measures one place only.
import { chromium } from 'playwright-core'
import { build } from 'esbuild'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { serve } from '../server.mjs'
const [card = 'software', folder] = process.argv.slice(2)
const source = `
import { view } from './src/view.js'
import { create, step, dt } from './physics/flight.mjs'
import { circuit } from './physics/pilot.mjs'
import { LEVELS } from './src/decor/levels.js'
import trainer from './avions/alouette.json'
import glider from './avions/sillage.json'
import * as hill from './physics/hill.mjs'
import { ready, release } from './physics/flight.mjs'
import { soar } from './physics/soarer.mjs'
const P = WebGL2RenderingContext.prototype
const count = { programs: 0, textures: 0, sent: 0, memory: 0 }
const wrap = (name, before) => { const f = P[name]; P[name] = function (...a) { before.call(this, a); return f.apply(this, a) } }
wrap('linkProgram', () => count.programs++)
wrap('texSubImage2D', () => count.textures++)
wrap('texStorage2D', ([, levels, format, w, h]) => { count.textures++; count.memory += w * h * 4 * (levels > 1 ? 4 / 3 : 1) })
wrap('bufferData', ([, x]) => { const n = x?.byteLength ?? x; count.sent += n; count.memory += n })
wrap('bufferSubData', ([, , x, , n]) => { count.sent += n ? n * x.BYTES_PER_ELEMENT : x.byteLength })
const STEP = 8
let counting = false
if (location.hash === '#count') {
  const get = HTMLCanvasElement.prototype.getContext
  HTMLCanvasElement.prototype.getContext = function (kind, options) { return get.call(this, kind, kind === 'webgl2' ? { ...options, antialias: false } : options) }
  const shader = P.shaderSource
  P.shaderSource = function (s, text) {
    if (/pc_fragColor/.test(text) && this.getShaderParameter(s, this.SHADER_TYPE) === this.FRAGMENT_SHADER)
      text = text.replace(/void\\s+main\\s*\\(\\s*(void)?\\s*\\)/, 'void painted()') + '\\nvoid main(){painted();pc_fragColor=vec4(8./255.);}'
    return shader.call(this, s, text)
  }
  const clear = P.clearColor
  P.clearColor = function () { clear.call(this, 0, 0, 0, 0) }
  for (const name of ['drawElements', 'drawArrays']) {
    const f = P[name]
    P[name] = function (...a) {
      if (counting) { this.enable(this.BLEND); this.blendEquation(this.FUNC_ADD); this.blendFunc(this.ONE, this.ONE); this.disable(this.SAMPLE_ALPHA_TO_COVERAGE) }
      f.apply(this, a)
      if (counting) this.disable(this.BLEND)
    }
  }
}
const canvas = document.createElement('canvas')
canvas.id = 'test'
document.body.append(canvas)
let draw, s, ap, slope = false
window.go = (there) => (slope = there)
const look = (detail) => ({ detail, hour: 15, zoom: 1, camera: 0, pilotZoom: 0, loupe: LEVELS[detail].loupe, place: slope })
window.start = (detail) => {
  const before = count.memory
  const begin = performance.now()
  draw ??= view(canvas, detail)
  if (slope) { s = ready(glider, { speed: 6, fromDeg: 270, referenceHeight: 2 }, hill); s.unpowered = true; ap = soar(glider) }
  else { s = create(trainer, {}, { fromDeg: 0, speed: 0 }); ap = circuit(); s.x = -5 }
  draw(s, 0, look(detail)); draw.sync()
  return { ready: Math.round(performance.now() - begin) }
}
window.again = (detail) => {
  const first = { ...count }
  window.start(detail)
  return [count.programs - first.programs, count.textures - first.textures, count.sent - first.sent]
}
window.fly = (detail, seconds, every = 1) => {
  const events = [], times = []
  let r, stop = 0
  const first = { ...count }
  for (let i = 0; i < seconds * 60; i++) {
    const before = { ...count }
    for (let k = 0; k < Math.round(1 / 60 / dt); k++) step(s, ap(s))
    // The software renderer only draws one picture out of twelve.
    if (i % every) continue
    const t = performance.now()
    r = draw(s, every / 60, look(detail))
    const submit = performance.now() - t
    stop = Math.max(stop, submit)
    if (i % (6 * every) === 0 || every > 1) { draw.sync(); times.push(performance.now() - t) }
    if (count.programs !== before.programs || count.textures !== before.textures)
      events.push([+(i / 60).toFixed(2), +(-s.z).toFixed(1), count.programs - before.programs, count.textures - before.textures, +submit.toFixed(1)])
  }
  times.sort((a, b) => a - b)
  return { events, sent: count.sent - first.sent, height: +(-s.z).toFixed(1), median: +times[times.length >> 1].toFixed(1), high: +times[Math.floor(times.length * .95)].toFixed(1), stop: +stop.toFixed(1),
    calls: r.calls, triangles: r.triangles, size: r.width + ' × ' + r.height, memory: draw.memory() }
}
// Pixels written by every pass, counted by adding one step of grey for each of them. Leaves
// cut out of a tree are shaded without being written, so this is a lower bound.
window.filled = (detail, pose) => {
  const draw = view(document.createElement('canvas'), detail)
  const s = slope ? ready(glider, {}, hill) : create(trainer, {}, { fromDeg: 0, speed: 0 })
  Object.assign(s, pose)
  draw(s, 0, look(detail))
  const gl = draw.context()
  counting = true
  draw(s, 0, look(detail))
  const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, bytes = new Uint8Array(4 * w * h)
  gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, bytes)
  counting = false
  let sum = 0
  for (let i = 0; i < bytes.length; i += 4) sum += bytes[i]
  return [w * h, Math.round(sum / STEP)]
}
window.memory = () => count.memory
window.chip = () => { const gl = draw.context(); return gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL) }
`
const server = serve(0)
await once(server, 'listening')
const bundle = await build({ stdin: { contents: source, resolveDir: process.cwd() }, bundle: true, write: false })
const browser = await chromium.launch({
  ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' }),
  args:
    card === 'intel'
      ? ['--use-gl=angle', '--use-angle=gl-egl', '--ignore-gpu-blocklist']
      : ['--enable-unsafe-swiftshader', '--disable-background-networking'],
})
try {
  for (const slope of (process.env.PLACES || 'field,slope').split(',').map((x) => x === 'slope'))
  for (const detail of (process.env.LEVELS || '0,1,2,3').split(',').map(Number)) {
    const page = await browser.newPage({ locale: 'fr-FR', viewport: { width: 960, height: 540 }, deviceScaleFactor: 2, serviceWorkers: 'block' })
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
    await page.route('**/volrc.js*', (r) => r.fulfill({ contentType: 'text/javascript', body: bundle.outputFiles[0].text }))
    await page.goto('http://localhost:' + server.address().port + '/#setup')
    await page.waitForFunction(() => typeof window.go === 'function')
    await page.evaluate((x) => window.go(x), slope)
    const { ready } = await page.evaluate((d) => window.start(d), detail)
    if (detail === 0 && process.argv[4]) console.log(await page.evaluate(() => window.chip()))
    const shot = async (name) => {
      if (!folder) return
      const data = await page.evaluate((d) => { window.fly(d, 1 / 60); return document.getElementById('test').toDataURL('image/jpeg', 0.93) }, detail)
      const { writeFileSync } = await import('node:fs')
      writeFileSync(folder + '/' + name + '-' + detail + '.jpg', Buffer.from(data.split(',')[1], 'base64'))
    }
    await shot('ground')
    const r = await page.evaluate(([d, every]) => window.fly(d, 6, every), [detail, card === 'intel' ? 1 : 12])
    const memory = await page.evaluate(() => window.memory())
    await shot('air')
    console.log((slope ? 'slope ' : 'field ') + JSON.stringify({ detail, ready, ...r, megabytes: Math.round(memory / 1e6) }))
    assert.deepEqual(errors, [])
    assert.deepEqual(r.events, [], 'Nothing may be compiled or sent once the flight has started')
    // Back on the runway with the same aircraft.
    const again = await page.evaluate((d) => window.again(d), detail)
    assert.deepEqual(again, [0, 0, 0], 'The same aircraft must not be sent again')
    await page.goto('http://localhost:' + server.address().port + '/?count#count')
    await page.evaluate((x) => window.go(x), slope)
    const parts = {}
    for (const [name, pose] of [['ground', slope ? {} : { x: -5 }], ['turn', { x: 40, y: -45, z: -14 }]])
      parts[name] = await page.evaluate(([d, p]) => window.filled(d, p), [detail, pose])
    console.log('  pixels', Object.entries(parts).map(([k, [size, sum]]) => k + ' ' + (sum / 1e6).toFixed(2) + ' M = ' + (sum / size).toFixed(2) + ' × the picture').join(', '))
    await page.close()
  }
} finally {
  await browser.close()
  server.close()
}

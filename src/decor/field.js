import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { texture, mesh, tube, box } from './shapes.js'
import { daylight } from './light.js'
import { grove } from './grove.js'
import { meadow, laid } from './meadow.js'
import { panorama, village } from './horizon.js'
import { ridge } from './ridge.js'
import { hillside } from './hill.js'
import { USUAL } from './levels.js'
const { PI } = Math

function markings(scene, u, { halfLength: L, halfWidth: W, aim }) {
  const paint = laid(new T.MeshLambertMaterial({ color: '#ded8bc' }))
  paint.onBeforeCompile = (shader) => {
    shader.uniforms.weather = u.noise
    shader.fragmentShader =
      'uniform sampler2D weather;\n' +
      shader.fragmentShader.replace(
        '#include <map_fragment>',
        `
      vec2 point=(vec4(-vViewPosition,1.)*viewMatrix).xz+cameraPosition.xz;
      vec3 flakes=texture2D(weather,point*.53).rgb;
      if(flakes.b<.115 && flakes.g<.5)discard;
      diffuseColor.rgb*=.57+.42*flakes.b+.31*flakes.g;
    `,
      )
  }
  const markings = [],
    edges = []
  function mark(x, z, w, h, list = markings) {
    list.push(new T.PlaneGeometry(w, h).rotateX(-PI / 2).translate(x, 0.001, z))
  }
  for (let i = -16; i <= 16; i++) mark(i * 5, 0, 2.4, 0.11)
  for (const s of [-1, 1]) {
    mark(aim, s * 2.35, 2.5, 0.8)
    mark(0, s * (W - 0.22), 2 * L - 1, 0.115, edges)
    for (let i = -4; i <= 4; i++) if (i !== 0) mark(s * (L - 3), i * 0.94, 4, 0.48)
    for (let i = -4; i <= 4; i++) mark(i * 20, s * (W - 0.54), 0.75, 0.22)
  }
  mesh(scene, mergeGeometries(markings), paint).renderOrder = -3
  // The lowest level draws these two lines with the ground.
  const sides = mesh(scene, mergeGeometries(edges), paint)
  sides.renderOrder = -3
  const code = texture(512, 512, (c) => {
    c.fillStyle = '#fffde6'
    c.font = '900 378px sans-serif'
    c.textAlign = 'center'
    c.fillText('09', 256, 392)
  })
  for (const s of [-1, 1]) {
    const label = mesh(
      scene,
      new T.PlaneGeometry(4.5, 4),
      laid(new T.MeshLambertMaterial({ map: code })),
      0,
      0.005,
    )
    label.renderOrder = -2
    label.rotation.x = -PI / 2
    label.rotation.z = (s * PI) / 2
    label.position.x = s * (L - 7)
  }
  return {
    detail({ index }) {
      sides.visible = index > 0
      sides.userData.off = !index
    },
  }
}

function fixtures(scene, { hangars, pole, runway, blocks, slab, height, gliders }) {
  const group = new T.Group()
  scene.add(group)
  const chalk = '#fffbec',
    orange = '#ff5323',
    charcoal = '#34434a'
  if (blocks) {
    for (const [x, up, z, w, h, d, colour] of blocks) {
      if (colour !== 'wire') box(group, colour, x, up, z, w, h, d)
      else {
        for (let j = 1; j <= 6; j++)
          box(group, '#405744', x, up - h / 2 + h * j / 6, z, w, d, d)
        for (let u = -w / 2; u < w / 2; u += 0.1)
          box(group, '#405744', x + u, up, z, .003, h, .003)
      }
    }
    if (slab) box(group, '#dfc7a6', slab.x, 0, slab.y, slab.width, .012, slab.depth)
    // Parked sailplanes near the hangars.
    for (const x of gliders) {
      const y = 755, up = height(x, y)
      box(group, chalk, x, up + 1, y, 16, .16, 1.1)
      box(group, chalk, x, up + .7, y, .72, .68, 7)
      box(group, charcoal, x, up + 1.08, y - 2, .64, .4, 1.9)
      box(group, chalk, x, up + 1.2, y + 3, .15, 1.5, 1)
      box(group, chalk, x, up + 1.9, y + 3, 3, .1, .7)
    }
  } else for (const s of [-1, 1]) {
    for (let i = -5; i <= 5; i++) {
      const x = i * 17,
        z = s * (runway.halfWidth + 0.45)
      box(group, chalk, x, 0.105, z, 0.27, 0.21, 0.128)
      box(group, orange, x, 0.206, z, 0.28, 0.085, 0.133)
    }
  }
  for (const [x, z, w] of hangars) {
    // Galvanized roof, warm vertical siding, fascia and an inset door.
    for (let i = 0; i < Math.floor(w * 4); i++) {
      const dx = x - w / 2 + 0.125 + i * 0.25
      if (Math.abs(dx - x) > w * 0.4)
        box(group, i % 3 ? '#ac8660' : '#b18d68', dx, 2, z + 4.005, 0.227, 3.98, 0.034)
    }
    for (const side of [-1, 1]) {
      const e = x + side * (w * 0.5 + 0.003)
      for (let j = 0; j < 20; j++) {
        const h = 3.98 + (1 - Math.abs(j - 9.5) / 10) * 1.31
        box(group, j % 2 ? '#b3895f' : '#a47b56', e, h / 2, z - 3.8 + j * 0.4, 0.057, h, 0.394)
      }
      box(group, '#ded4b6', e, 2, z + 4, 0.135, 4, 0.15)
    }
    box(group, '#845a42', x, 2, z, w, 4, 8)
    for (const k of [-1, 1])
      box(group, '#344450', x, 4.69, z + k * 2.12, w + 0.71, 0.27, 4.7).rotation.x = 0.31 * k
    box(group, '#f0e2bd', x, 3.98, z + 4, w + 0.3, 0.3, 0.2)
    box(group, charcoal, x, 1.68, z + 4, w * 0.79, 3.36, 0.1)
    for (let j = -6; j <= 6; j++) box(group, '#46555b', x + w * 0.06 * j, 1.68, z + 4.064, 0.035, 3.36, 0.03)
    for (const side of [-1, 1]) box(group, '#f3eddb', x + side * w * 0.4, 1.75, z + 4.08, 0.14, 3.5, 0.18)
    for (let j = -1; j < 2; j++)
      box(group, '#91b6c4', x + w * 0.271 * j, 2.48, z + 4.066, w * 0.25, 0.53, 0.06)
  }
  const [px, pz, ph] = pole
  tube(group, chalk, [px, 0, pz], [px, ph + 0.05, pz], 0.05, 0.026)
  const sock = new T.Group()
  scene.add(sock)
  sock.position.set(px, ph, pz)
  for (let i = 0; i < 5; i++)
    tube(
      sock,
      i % 2 ? chalk : orange,
      [i * 0.29, 0, 0],
      [(i + 1) * 0.29, 0, 0],
      0.21 - i * 0.027,
      0.21 - (i + 1) * 0.027,
    )
  const pieces = []
  group.updateMatrixWorld()
  group.traverse((o) => {
    if (!o.isMesh) return
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry
    g.applyMatrix4(o.matrixWorld)
    const colors = new Float32Array(g.attributes.position.count * 3)
    for (let i = 0; i < colors.length; i += 3) o.material.color.toArray(colors, i)
    g.setAttribute('color', new T.BufferAttribute(colors, 3))
    pieces.push(g)
  })
  scene.remove(group)
  mesh(scene, mergeGeometries(pieces), new T.MeshLambertMaterial({ vertexColors: true }))
  return sock
}
// The scenery holds neither flight nor application code: `tools` brings what it needs of them.
export function field(scene, site, tools = {}) {
  const light = daylight(scene),
    { uniforms } = light
  function build(layout) {
    const start = scene.children.length
    const world = grove(scene, uniforms, layout)
    const grass = meadow(scene, uniforms, world.shade, layout, tools)
    const paint = layout.strips ? null : markings(scene, uniforms, layout.runway)
    if (layout.buildings) village(scene, layout)
    const mountains = layout.buildings ? panorama(scene, uniforms, layout, tools) : ridge(scene, uniforms)
    const sock = fixtures(scene, layout)
    const objects = scene.children.slice(start)
    return { world, grass, mountains, sock, objects, parts: [world, grass, paint, mountains].filter(Boolean) }
  }
  const home = build(site)
  const fields = new Map([[site, home]])
  let current = home
  const frustum = new T.Frustum(),
    clip = new T.Matrix4()
  let level = USUAL,
    hill = null,
    away = false
  const bake = (sun) => {
    for (const field of fields.values()) field.world.bake(sun)
    hill?.bake(sun)
  }
  const update = (camera, frame) => {
    const { world, mountains, grass, sock } = current
    const { position, sockAngles } = frame
    light.update(camera, frame, { bake })
    camera.updateMatrixWorld()
    frustum.setFromProjectionMatrix(clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
    if (away) hill.update(position, frustum, camera)
    else {
      mountains.cull(frustum, camera)
      world.cull(frustum, camera)
      grass.update(position, frustum, camera)
    }
    sock.rotation.order = 'YXZ'
    const [azimuth, pitch] = sockAngles
    sock.rotation.y = azimuth
    sock.rotation.z = pitch
  }
  // One of the picture levels in levels.js.
  update.detail = (next) => {
    level = next
    light.detail(level)
    for (const field of fields.values()) for (const part of field.parts) part.detail(level)
    hill?.detail(level)
  }
  // The slope borrows the original field’s sock, ground shadow and textures.
  update.place = (slope, layout = site) => {
    if (away) {
      scene.remove(...hill.objects)
      hill.settle(false)
    }
    scene.remove(...current.objects)
    if (!fields.has(layout)) {
      const field = build(layout)
      fields.set(layout, field)
      for (const part of field.parts) part.detail(level)
      field.world.bake(uniforms.sun.value)
    }
    current = fields.get(layout)
    const { world, grass, mountains, sock, objects } = current
    away = !!slope
    if (away) {
      if (!hill) {
        hill = hillside(scene, uniforms, slope, { mountains, world, tufts: grass.tufts, shadow: grass.shadow })
        hill.detail(level)
        hill.bake(uniforms.sun.value)
      }
      scene.add(...hill.objects, sock, grass.shadow)
      hill.settle(true)
    } else scene.add(...objects)
    const [x, z, h] = (slope || layout).pole
    sock.position.set(x, h, z)
  }
  update.detail(USUAL)
  update.ready = () => current.mountains.ready
  update.sun = uniforms.sun
  // Where the shadow of the aircraft falls on the hill.
  update.contact = () => hill.contact
  return update
}

import * as T from 'three'
import { mesh, texture, sectors, scalable } from './shapes.js'
import { palette, random } from './light.js'

const { sin, cos, PI } = Math
// Paint eight independent trees into a transparent atlas at startup. The
// lighting encoded in the pigments runs from the shaded core to new growth.
function canopy(foliage) {
  const rand = random(216)
  const map = texture(2048, 1024, (c) => {
    function stem(x, y, u, v, w, color) {
      c.strokeStyle = color
      c.lineWidth = w
      c.beginPath()
      c.moveTo(x, y)
      c.lineTo(u, v)
      c.stroke()
    }
    function leaf(x, y, w, h, color) {
      c.fillStyle = color
      c.beginPath()
      c.ellipse(x, y, w, h, rand() * 2, 0, PI * 2)
      c.fill()
    }
    for (let i = 0; i < 8; i++) {
      c.save()
      c.translate((i % 4) * 512 + 256, i < 4 ? 0 : 512)
      const trunk = i < 4 ? 10 : 17
      const bend = (rand() - 0.5) * 27
      for (let j = 0; j < 20; j++) {
        const f = j / 20
        stem(bend * f * f, 510 - j * 24, bend * (f + 0.05) ** 2, 485 - j * 24, (1 - f) * trunk + 2, '#443628')
        stem(
          bend * f * f - (1 - f) * trunk * 0.35,
          510 - j * 24,
          bend * (f + 0.05) ** 2 - (1 - f) * trunk * 0.35,
          485 - j * 24,
          (1 - f) * trunk * 0.23 + 1,
          '#886645',
        )
      }
      if (i < 4 && !foliage) {
        const dark = ['#122d29', '#193629', '#1f3a2f', '#203931']
        const mid = ['#29503a', '#36563d', '#3f6446', '#445c37']
        const light = ['#698746', '#628658', '#779258', '#8a964f']
        const tiers = 23 + i * 3
        for (let j = tiers; j >= 0; j--) {
          const f = (j + 1) / (tiers + 1)
          const base = 10 + f * (355 + i * 14) + rand() * 8
          const x = bend * ((510 - base) / 480) ** 2
          for (let branch = 0; branch < 7; branch++) {
            const angle = branch * 2.4 + j * 1.76
            const length = (8 + 92 * f ** 0.81) * (1 + rand() * 0.58)
            const width = length * cos(angle)
            const droop = length * (0.18 + rand() * 0.26 + 0.12 * sin(angle))
            const end = base + droop
            stem(x, base, x + width, end, 2 + 2 * f, dark[i])
            const lit = rand() + 0.32 * cos(angle) + 0.25 * (1 - f)
            for (let k = 0; k < 19; k++) {
              const t = k / 19
              const u = x + width * t,
                v = base + droop * t + sin(t * PI) * 7 * f
              const radius = 2 + (1 - t) * length * 0.16
              const alt = rand() * radius * 0.83
              stem(u, v, u + alt * Math.sign(width), v + radius, 3, dark[i])
              leaf(u, v, radius * 0.92, 3 + radius * 0.42, mid[i])
              if (lit > 0.78 || rand() > 0.86)
                leaf(u - 1, v - radius * 0.33, 2 + rand() * 5, rand() * 3 + 1, light[i])
            }
          }
        }
      } else {
        // The upper row can hold low, spreading crowns in place of pines.
        const dense = i < 4
        const colors = foliage?.[i % 4] ?? [
          ['#233d27', '#425f2b', '#768736', '#b2b953'],
          ['#1a392c', '#2e5837', '#5c803d', '#97ac49'],
          ['#3d3f27', '#766029', '#bc812a', '#eab642'],
          ['#273d22', '#566929', '#879e35', '#ccd573'],
        ][i - 4]
        const crown = (x, y, r) => {
          for (let k = 0; k < 60; k++) {
            const a = rand() * 2 * PI,
              d = Math.sqrt(rand()) * r
            const dx = d * cos(a),
              dy = d * sin(a)
            const level = Math.min(3, Math.max(0, Math.floor(1.4 - ((dx * 0.48 + dy) / r) * 1.9 + rand())))
            leaf(x + dx, y + dy, 4 + rand() * 10, 4 + rand() * 6, colors[level])
            leaf(x + dx - 5, y + dy - 5, rand() * 6 + 2, rand() * 4 + 1, colors[Math.min(3, level + 1)])
          }
        }
        const clusters = []
        for (let j = 0; j < 22; j++) {
          const a = j * 2.4,
            r = Math.sqrt(rand())
          const x = cos(a) * r * (dense ? 152 : i === 7 ? 83 : 130),
            y = dense ? 252 + sin(a) * r * 168 : 202 + sin(a) * r * 127
          stem(0, 365 + rand() * 58, x * 0.55, y + 44, 4 + rand() * 5, '#493928')
          for (let k = 0; k < 5; k++) {
            const u = x + rand() * 67 - 34,
              v = y + rand() * 64 - 32
            stem(x * 0.55, y + 44, u, v, 3, '#493928')
            clusters.push([u, v, 24 + rand() * 25])
          }
        }
        if (dense) {
          // A shaded skirt joins adjacent trees down to the ground.
          for (let j = -3; j <= 3; j++)
            clusters.push([j * 47, 402 - 5 * j * j + rand() * 18, 69 + rand() * 14])
        }
        clusters.sort((a, b) => b[1] - a[1])
        for (const args of clusters) crown(...args)
      }
      c.restore()
    }
  })
  map.anisotropy = 1
  return map
}

// World-space shadow mask. Only regenerate on an hour change, using the
// very same silhouettes as the visible trees and the hangars' roof edges.
function imprint(atlas, objects, { hangars, pole, blocks }) {
  const n = 2048
  const shade = texture(n, n, () => {}),
    picture = atlas.image
  const c = shade.image.getContext('2d')
  shade.colorSpace = T.NoColorSpace
  shade.anisotropy = 1
  const size = scalable(shade)
  let scale = 1
  const bake = (sun) => {
    const dx = -sun.x / sun.y,
      dz = -sun.z / sun.y
    const a = Math.atan2(dz, dx)
    c.setTransform(n / 512, 0, 0, n / 512, n / 2, n / 2)
    c.fillStyle = 'white'
    c.fillRect(-256, -256, 512, 512)
    for (const { x, y, h, tile } of objects) {
      if (Math.abs(x) > 265 || Math.abs(y) > 265) continue
      c.save()
      c.translate(x, y)
      c.fillStyle = '#484a50'
      c.beginPath()
      c.ellipse(0, 0, h * 0.23, h * 0.22, 0, 0, 2 * PI)
      c.fill()
      c.transform(sin(a), -cos(a), -dx, -dz, 0, 0)
      c.drawImage(picture, (tile % 4) * 512, Math.floor(tile / 4) * 512, 512, 512, -h / 2, -h, h, h)
      c.restore()
    }
    c.fillStyle = '#111318'
    for (const [x, z, width] of hangars) {
      c.fillRect(x - width / 2 - 0.16, z - 4.2, width + 0.32, 8.4)
      for (let i = 0; i < 40; i++) {
        c.fillRect(x + (dx * i) / 10 - width / 2 - 0.3, z + (dz * i) / 10 - 4.25, width + 0.6, 8.5)
      }
    }
    if (blocks) for (const [x, up, z, w, h, d, colour] of blocks) {
      if (colour === 'wire') continue
      for (let i = 0; i <= 8; i++) {
        const y = up + h * (i / 8 - 0.5)
        c.fillRect(x - w / 2 + dx * y, z - d / 2 + dz * y, w, d)
      }
    }
    c.strokeStyle = '#303137'
    c.lineWidth = 0.21
    c.beginPath()
    c.moveTo(pole[0], pole[1])
    c.lineTo(pole[0] + dx * pole[2], pole[1] + dz * pole[2])
    c.stroke()
    size(scale)
  }
  const resize = (next) => {
    scale = next
    size(scale)
  }
  return { shade, bake, resize }
}

export function grove(scene, uniforms, site) {
  const atlas = canopy(site.foliage),
    rand = random(1343)
  const objects = site.trees.map((t) => {
    const variant = rand() * 4
    // Keep the third (brown) variant to about one in eight.
    const tile = site.foliage && variant >= 2 && variant < 2.5 ? 0 : Math.floor(variant)
    return { ...t, tile: (t.pine || t.dense ? 0 : 4) + tile }
  })
  const solid = objects.length
  // Beyond the collision forest, build uneven belts at the foot of the hills.
  for (let i = 0; i < (site.parcels ? 0 : 2600); i++) {
    const a = 2 * PI * rand(),
      r = 221 + rand() * 80
    const h = (6 + rand() * 13) * (0.86 + 0.12 * cos(13 * a) + 0.14 * sin(23 * a))
    objects.push({ x: r * cos(a), y: r * sin(a), h, tile: Math.floor(rand() * 4) })
  }
  const pos = [],
    uv = [],
    kind = [],
    indices = []
  let near
  const world = imprint(atlas, objects, site)
  objects.forEach(({ x, y, h, tile, z = 0 }, order) => {
    if (order === solid) near = indices.length
    const base = pos.length / 3,
      tone = 0.76 + rand() * 0.45
    // A bendable vertical grid. The base is fixed at the collision point.
    const steps = x * x + y * y < 220 ** 2 ? (site.foliage ? 2 : 5) : 1
    for (let i = 0; i <= steps; i++) {
      for (const side of [-0.5, 0.5]) {
        pos.push(x, z + (h * i) / steps, y)
        uv.push(side, i / steps)
        kind.push(tile, h, tone)
      }
      const k = base + i * 2
      if (i < steps) indices.push(k, k + 1, k + 2, k + 2, k + 1, k + 3)
    }
  })
  if (solid === objects.length) near = indices.length
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  g.setAttribute('kind', new T.Float32BufferAttribute(kind, 3))
  const mat = new T.ShaderMaterial({
    uniforms: { ...uniforms, atlas: { value: atlas } },
    side: T.DoubleSide,
    vertexShader: `
    ${palette}
    attribute vec3 kind;
    uniform vec2 breeze;
    uniform float clock;
    varying vec2 tex;
    varying vec4 fog;
    varying float shade;
    void main(){
      vec2 view=normalize(cameraPosition.xz-position.xz);
      vec2 right=vec2(view.y,-view.x);
      float wave=sin(clock*2.+dot(position.xz,vec2(.34,.17)))+.42*sin(clock*4.6+uv.y*5.+position.z);
      vec3 location=position;
      location.xz+=right*kind.y*uv.x+breeze*(.42+.32*wave)*uv.y*uv.y*kind.y*.007;
      fog=mist(location-cameraPosition);
      ${site.buildings ? "fog.a*=.36;" : ""}
      shade=kind.z*(.57+.59*uv.y);
      ${site.foliage ? `
      // Light the sunward edge of the whole crown, even at small mip levels.
      shade*=1.+.95*dot(right,sun.xz)*uv.x+.55*(uv.y-.5);
      ` : ''}
      tex=vec2((mod(kind.x,4.)+uv.x+.5)*.25,(1.-floor(kind.x*.25)+uv.y)*.5);
      gl_Position=projectionMatrix*viewMatrix*vec4(location,1.);
    }`,
    fragmentShader: `
    ${palette}
    uniform sampler2D atlas;
    varying vec2 tex;
    varying vec4 fog;
    varying float shade;
    void main(){
      vec4 f=texture2D(atlas,tex);
      if(f.a<.32)discard;
      vec3 rgb=f.rgb/max(.45,f.a)*shade*(skyLight*.37+beam*.68);
      gl_FragColor=vec4(mix(rgb,fog.rgb,fog.a),1.);
      #include <colorspace_fragment>
    }`,
  })
  mesh(scene, g, mat)
  let cull
  const resize = scalable(atlas)
  world.cull = (...args) => cull(...args)
  // The same trees can grow elsewhere.
  world.paint = mat
  world.picture = atlas.image
  world.detail = ({ belt, texture, anisotropy }) => {
    // Every tree that can be hit stays, the others are scenery.
    const far = Math.round(((indices.length - near) / 6) * belt) * 6
    cull = sectors(g, indices.slice(0, near + far), (p) => Math.floor(10 * Math.atan2(p.z, p.x)), {
      padding: 16,
      around: true,
    })
    resize(texture, anisotropy)
    world.resize(texture)
  }
  return world
}

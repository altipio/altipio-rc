import * as T from 'three'
import { mesh } from './shapes.js'

// Three full-width strips of 160 rows and a 112-row detail strip.
const atlasHeight = 592

// Optional, same version as the page. Fill the offline cache even on the first
// visit when the service worker may not yet control the page.
async function image({ asset, version }) {
  const url = asset('vinon.webp')
  const response = await fetch(asset('vinon.webp'))
  if (!response.ok) throw Error('Missing horizon')
  if (version && globalThis.caches) {
    const copy = response.clone()
    const name = 'volrc ' + new URL('./', location.href).href + ' ' + version
    caches.open(name).then(cache => cache.put(url, copy)).catch(() => {})
  }
  const blob = URL.createObjectURL(await response.blob())
  try {
    return await new T.TextureLoader().loadAsync(blob)
  } finally {
    URL.revokeObjectURL(blob)
  }
}

// Three concentric bands. Preserve their apparent height and parallax by
// scaling each about the camera before projection, inside the far clip plane.
export function panorama(scene, uniforms, layout, tools) {
  const group = new T.Group()
  scene.add(group)
  const map = { value: null }
  const material = new T.ShaderMaterial({
    uniforms: { panorama: map, sun: uniforms.sun },
    side: T.DoubleSide,
    blending: T.CustomBlending,
    blendSrc: T.SrcAlphaFactor,
    blendDst: T.OneMinusSrcAlphaFactor,
    vertexShader: `
      varying vec2 coord;
      varying float opacity;
      attribute float compression;
      void main(){
        coord=uv;
        // The two lower bands separate in flat country as the camera rises.
        // Feather only the low edge, leaving the skyline and hills intact.
        float low=1.-smoothstep(0.,24.,abs(position.y-1.7));
        opacity=1.-step(${1 - 160 / atlasHeight},uv.y)*low*smoothstep(12.,105.,cameraPosition.y);
        vec3 p=(position-cameraPosition)*compression;
        gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*p,1.);
      }`,
    fragmentShader: `
      uniform sampler2D panorama;
      uniform vec3 sun;
      varying vec2 coord;
      varying float opacity;
      void main(){
        vec4 c=texture2D(panorama,coord);
        if(c.a<.45)discard;
        gl_FragColor=vec4(c.rgb*(.43+.64*min(1.,sun.y*1.65)),opacity);
        #include <colorspace_fragment>
      }`,
  })
  const pos = [], uv = [], indices = [], scale = []
  const segments = 512
  // Preserve the measured skyline. Below it, distribute the agricultural
  // foreground over the angles revealed in flight instead of extruding
  // the last row of the atlas into vertical lines.
  const ridgeRadius = 4900
  const base = [[-.18, 158], [-.11, 156], [-.015, 112.64]]
  // Paint the nearest band last so it can blend over the valley.
  for (const [layer, radius] of [[1, ridgeRadius], [2, 62000], [0, 2110]]) {
    const rows = [...base]
    if (layer === 0) rows.push([0, 93.44], [.015, 74.24])
    rows.push([.069, 5.12])
    for (let i = 0; i <= segments; i++) {
      const t = i / segments
      const angle = (360 * t - layout.heading) * Math.PI / 180
      const k = pos.length / 3
      for (const [slope, row] of rows) {
        pos.push(layout.pilotX + radius * Math.cos(angle), 1.7 + slope * radius, -7 + radius * Math.sin(angle))
        uv.push(t, 1 - (layer * 160 + row) / atlasHeight)
        scale.push((1340 + layer * 180) / radius)
      }
      if (i) for (let j = k; j < k + rows.length - 1; j++) {
        const previous = j - rows.length
        indices.push(previous, j, j + 1, previous, j + 1, previous + 1)
      }
    }
  }
  // The small industrial skyline needs more than the ten pixels available
  // vertically in the valley strip. Set the hall in front of the ridge
  // and keep the pylons on the ridge as the camera rises.
  function detail(start, span, column, radius, depth) {
    const steps = Math.ceil(span * 2)
    for (let i = 0; i <= steps; i++) {
      const degrees = span * i / steps
      const angle = (start + degrees - layout.heading) * Math.PI / 180
      const k = pos.length / 3
      for (const row of [111, 1]) {
        const slope = (1.8 - (row - 4) / 70) * Math.PI / 180
        pos.push(layout.pilotX + radius * Math.cos(angle), 1.7 + slope * radius, -7 + radius * Math.sin(angle))
        uv.push((column + 70 * degrees) / 8192, 1 - (480 + row) / atlasHeight)
        scale.push(depth / radius)
      }
      if (i) indices.push(k - 2, k, k + 1, k - 2, k + 1, k - 1)
    }
  }
  detail(190, 10, 4, 4010, 1420)
  detail(196.6, 3.5, 710, ridgeRadius, 1480)
  const geometry = new T.BufferGeometry()
  geometry.setIndex(indices)
  geometry.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geometry.setAttribute('compression', new T.Float32BufferAttribute(scale, 1))
  const belt = mesh(group, geometry, material)
  belt.frustumCulled = false
  // The sky sphere does not write depth and is closer than the furthest band.
  belt.renderOrder = 11
  // Keep the entire belt out of warm-up until the atlas is decoded.
  group.visible = false
  group.userData.off = true
  const ready = image(tools).then(texture => {
    texture.colorSpace = T.SRGBColorSpace
    texture.wrapS = T.RepeatWrapping
    texture.minFilter = T.LinearFilter
    texture.generateMipmaps = false
    map.value = texture
    group.visible = true
    group.userData.off = false
  }).catch(() => { /* The first offline visit may have only the local landscape. */ })
  return { ready, detail() {}, cull() {} }
}

// One batch for the dwellings, silos and hangars. Local coordinates in
// metres so that roofs and intervening hills move independently in flight.
export function village(scene, site) {
  const pos = [], colors = [], indices = []
  function face(color, ...vertices) {
    const k = pos.length / 3
    const rgb = new T.Color(color)
    for (const v of vertices) {
      pos.push(...v)
      colors.push(rgb.r, rgb.g, rgb.b)
    }
    for (let j = 2; j < vertices.length; j++) indices.push(k, k+j-1, k+j)
  }
  for (const { x, y, w, d, z, h, kind, cos, sin } of site.buildings) {
    if (kind === 3) continue
    const point = (u, v, up) => [x + cos*u - sin*v, z + up, y + sin*u + cos*v]
    if (kind === 2 && w < 13 && h < 21) {
      // Narrow upright cylinders with alternating lit and shaded facets.
      const rim = (i, up) => point(w * .5 * Math.cos(i*Math.PI/6), d * .5 * Math.sin(i*Math.PI/6), up)
      for (let i = 0; i < 12; i++) {
        const c = ['#697378','#879092','#a6a8a2','#c0bdb4','#818487','#626970'][i % 6]
        face(c, rim(i,-1), rim(i+1,-1), rim(i+1,h-2), rim(i,h-2))
        face('#c8c0ab', rim(i,h-2), rim(i+1,h-2), rim(i+1,h), rim(i,h))
        face('#cac2ab', rim(i,h), rim(i+1,h), point(0,0,h))
      }
      continue
    }
    const roof = kind ? '#d3d4c9' : '#b47c60'
    const eave = h - (kind === 2 ? 0 : Math.min(d*.17, h*.29))
    for (const k of [-1, 1]) {
      const a = w*k/2, b = d*k/2
      face(kind ? '#a4a39a' : '#e1c6a5', point(a,-b,-2),point(a,b,-2),point(a,b,eave),point(a,0,h),point(a,-b,eave))
      face(kind ? '#d6d3bc' : '#cbb295', point(-a,b,-2),point(a,b,-2),point(a,b,eave),point(-a,b,eave))
      face(roof, point(-a,b,eave),point(a,b,eave),point(a,0,h),point(-a,0,h))
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  geo.setIndex(indices)
  mesh(scene, geo, new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide, fog: false }))
}

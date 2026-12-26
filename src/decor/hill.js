// The slope: one hill facing the wind, its valley, a village, and the same sky, mountains and
// trees as the field. `slope` gives the shape of the ground: see physics/hill.mjs.
import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { texture, mesh, tube, box, sectors, scalable } from './shapes.js'
import { palette, random } from './light.js'
const { PI, abs, sin, cos, sign, hypot, floor, max, min } = Math

// Rows follow the crest line. They are close together where the ground bends.
const steps = (list) => {
  const out = [list[0][0]]
  for (let i = 1; i < list.length; i++) {
    const [from] = list[i - 1],
      [to, n] = list[i]
    for (let k = 1; k <= n; k++) out.push(from + ((to - from) * k) / n)
  }
  return out
}
const ROWS = steps([[-1060], [-600, 5], [-300, 8], [-136, 9], [-88, 12], [-24, 8], [3, 16], [72, 9], [102, 8], [330, 14], [620, 7], [1060, 5]])
const COLUMNS = steps([[-1060], [-600, 5], [-260, 14], [-90, 16], [90, 26], [260, 16], [600, 14], [1060, 5]])
const HALF = 300 // of the square covered by the shadows of the trees

function land(scene, uniforms, slope, shade) {
  const pos = [],
    nor = [],
    index = [],
    n = COLUMNS.length,
    g = [0, 0, 0]
  ROWS.forEach((d, j) =>
    COLUMNS.forEach((x, i) => {
      const z = d + slope.crest(max(-520, min(520, x))) * (1 - min(1, max(0, (abs(d) - 200) / 200)))
      slope.ground(x, z, g)
      const l = 1 / Math.sqrt(1 + g[1] ** 2 + g[2] ** 2)
      pos.push(x, g[0], z)
      nor.push(-g[1] * l, l, -g[2] * l)
      const k = j * n + i
      if (i < n - 1 && j < ROWS.length - 1) index.push(k, k + n, k + 1, k + 1, k + n, k + n + 1)
    }),
  )
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  geo.setAttribute('normal', new T.Float32BufferAttribute(nor, 3))
  // From the crest outwards, so that the edge hides the slope and the valley before they are painted.
  const width = 6 * (n - 1)
  const order = ROWS.slice(0, -1)
    .map((d, j) => j)
    .sort((a, b) => abs(ROWS[a] - 2) - abs(ROWS[b] - 2))
  const front = order.flatMap((j) => index.slice(j * width, (j + 1) * width))
  geo.setIndex(front)
  const mat = new T.ShaderMaterial({
    defines: { DETAIL: 2 },
    uniforms: { ...uniforms, shadowAtlas: { value: shade } },
    vertexShader: `
    ${palette}
    varying vec3 location,face;
    varying vec4 fog;
    void main(){
      location=position;
      face=normal;
      fog=mist(position-cameraPosition);
      gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
    }`,
    fragmentShader: `
    ${palette}
    varying vec3 location,face;
    varying vec4 fog;
    uniform sampler2D noise,shadowAtlas;
    float hash(vec2 p){return fract(sin(dot(p,vec2(12.71,31.17)))*4375.85);}
    void main(){
      vec2 p=location.xz;
      vec3 large=texture2D(noise,p*.005).rgb;
      vec3 small=texture2D(noise,(p+location.y*vec2(.4,.7))*.043).rgb;
      vec3 soil=vec3(.5);
      #if DETAIL>0
      float r=distance(location,cameraPosition);
      float close=1.-smoothstep(10.,46.,r);
      if(close>0.)soil=mix(soil,texture2D(noise,(p+location.y*.6)*.49+small.rg*.4).rgb,close);
      #endif
      float steep=1.-face.y;
      // Mown grass on the top, tall dry grass on the slope, trodden by sheep along the contours.
      float age=large.r*.53+.32*small.g+.15*soil.g;
      vec3 grass=mix(vec3(.052,.109,.032),vec3(.234,.322,.082),smoothstep(.22,.62,age));
      grass=mix(grass,vec3(.5,.41,.17),smoothstep(.5,.95,age+steep*1.1));
      float lane=abs(fract(location.y*.42+.7*large.g+.3*small.r)-.5);
      grass*=1.-.34*smoothstep(.06,.12,steep)*(1.-smoothstep(.05,.17,lane))*smoothstep(.3,.6,small.g+.2);
      float bare=smoothstep(.6,.68,small.r+.55*steep*large.g+.1*soil.b)*smoothstep(.05,.13,steep);
      grass=mix(grass,vec3(.36,.3,.23)*(.7+.6*small.g),bare*.75);
      // The path behind the crest.
      float path=1.-smoothstep(.25,.6,abs(p.y-5.2-.9*sin(p.x*.09)-1.4*(small.g-.5)))*1.;
      grass=mix(grass,vec3(.3,.225,.13),path*.75*step(location.y,.1)*step(-.4,location.y));
      grass*=.47+.32*small.r+.36*soil.g+.26*soil.b+.3*small.b;
      // The valley: fields of many colours between hedges, a river and a road.
      float valley=smoothstep(-50.,-59.5,location.y);
      vec2 q=mat2(.94,.34,-.34,.94)*p+9.*(large.rg-.5);
      vec2 size=vec2(74.,46.);
      q.x+=31.*floor(q.y/size.y);
      vec2 cell=floor(q/size),edge=(.5-abs(fract(q/size)-.5))*size;
      float pick=hash(cell);
      vec3 crop=pick<.3?vec3(.13,.21,.05):pick<.5?vec3(.42,.33,.11):pick<.68?vec3(.22,.3,.07):pick<.82?vec3(.2,.135,.08):vec3(.33,.36,.1);
      float rows=.5+.5*sin((hash(cell+3.)>.5?q.x:q.y)*2.6);
      #if DETAIL>0
      rows=mix(rows,.5,smoothstep(80.,190.,r));
      #else
      rows=.5;
      #endif
      crop*=.68+.42*small.g+.24*rows;
      float hedge=1.-smoothstep(1.,2.1,min(edge.x,edge.y)+1.3*(small.r-.5));
      crop=mix(crop,vec3(.045,.078,.03)*(.7+small.b),hedge);
      float stream=abs(p.y+203.+26.*sin(p.x*.0105+.8)+9.*sin(p.x*.031))-4.6;
      crop=mix(crop,vec3(.05,.085,.03),1.-smoothstep(2.,5.,stream));
      vec3 albedo=mix(grass,crop,valley);
      float shadow=texture2D(shadowAtlas,vec2(.5)+vec2(p.x,-p.y)/${(2 * HALF).toFixed(1)}).r;
      shadow=mix(shadow,1.,smoothstep(${(HALF * 0.86).toFixed(1)},${(HALF * 0.98).toFixed(1)},max(abs(p.x),abs(p.y))));
      vec3 n=normalize(face+vec3(small.r-.5,0.,small.g-.5)*.22);
      float sunny=max(0.,dot(sun,n));
      vec3 light=skyLight*(.42+.17*n.y)+beam*sunny*.89*(.12+.88*shadow);
      vec3 rgb=albedo*light;
      vec3 ray=(location-cameraPosition)/max(1.,distance(location,cameraPosition));
      vec3 water=skyColor(vec3(ray.x,abs(ray.y),ray.z))*(.6+.25*small.r);
      rgb=mix(rgb,water,valley*(1.-smoothstep(-.7,.5,stream)));
      gl_FragColor=vec4(mix(rgb,fog.rgb,fog.a),1.);
      #include <colorspace_fragment>
    }`,
  })
  const floorMesh = mesh(scene, geo, mat)
  floorMesh.renderOrder = -4
  const cull = sectors(geo, front, (p) => floor((p.x + 1100) / 70), {})
  return { object: floorMesh, mat, cull }
}

// Shadows of the trees, seen from above.
function imprint(objects, picture) {
  const n = 1024,
    shade = texture(n, n, () => {}),
    c = shade.image.getContext('2d')
  shade.colorSpace = T.NoColorSpace
  shade.anisotropy = 1
  const size = scalable(shade)
  let scale = 1
  return {
    shade,
    resize: (next) => size((scale = next)),
    bake(sun) {
      if (!sun.y) return
      const dx = -sun.x / sun.y,
        dz = -sun.z / sun.y,
        a = Math.atan2(dz, dx),
        k = n / (2 * HALF)
      c.setTransform(k, 0, 0, k, n / 2, n / 2)
      c.fillStyle = 'white'
      c.fillRect(-HALF, -HALF, 2 * HALF, 2 * HALF)
      for (const { x, y, h, tile, slant } of objects) {
        if (abs(x) > HALF || abs(y) > HALF) continue
        c.save()
        c.translate(x, y)
        c.fillStyle = '#484a50'
        c.beginPath()
        c.ellipse(0, 0, h * 0.23, h * 0.22, 0, 0, 2 * PI)
        c.fill()
        c.transform(sin(a), -cos(a), -dx * slant, -dz * slant, 0, 0)
        c.drawImage(picture, (tile % 4) * 512, floor(tile / 4) * 512, 512, 512, -h / 2, -h, h, h)
        c.restore()
      }
      size(scale)
    },
  }
}

// Every small thing in one mesh, with colours at the corners.
function merged(scene, build) {
  const group = new T.Group(),
    pieces = []
  build(group)
  group.updateMatrixWorld()
  group.traverse((o) => {
    if (!o.isMesh) return
    const g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry
    g.deleteAttribute('uv')
    g.applyMatrix4(o.matrixWorld)
    const colors = new Float32Array(g.attributes.position.count * 3)
    for (let i = 0; i < colors.length; i += 3) o.material.color.toArray(colors, i)
    g.setAttribute('color', new T.BufferAttribute(colors, 3))
    pieces.push(g)
  })
  return mesh(scene, mergeGeometries(pieces), new T.MeshLambertMaterial({ vertexColors: true }))
}
function furniture(group, slope) {
  const rand = random(4711)
  const [px, pz, ph] = slope.pole
  tube(group, '#fffbec', [px, 0, pz], [px, ph + 0.05, pz], 0.05, 0.026)
  // Marks of the landing area: four white corners and a cross.
  const { x: mx, y: mz } = slope.mark
  for (const [dx, dz] of [[-6, -9], [6, -9], [-6, 9], [6, 9]]) {
    box(group, '#fffbec', mx + dx - sign(dx) * 0.6, 0.02, mz + dz, 1.4, 0.04, 0.16)
    box(group, '#fffbec', mx + dx, 0.02, mz + dz - sign(dz) * 0.6, 0.16, 0.04, 1.4)
  }
  box(group, '#ff5323', mx, 0.02, mz, 1.8, 0.04, 0.2)
  box(group, '#ff5323', mx, 0.02, mz, 0.2, 0.04, 1.8)
  // A fence at the back of the flat top, following the crest line.
  for (let x = -120; x < 120; x += 3.4) {
    const z = 71 + slope.crest(x) + rand() * 0.2,
      next = 71 + slope.crest(x + 3.4)
    box(group, '#7d6a52', x, 0.5, z, 0.11, 1.15 + rand() * 0.12, 0.11)
    for (const h of [0.45, 0.88]) tube(group, '#9a866a', [x, h, z], [x + 3.4, h, next], 0.035, 0.035, 3)
  }
  // A cairn, a bench and the box of the pilots.
  for (let i = 0; i < 34; i++) {
    const level = i / 34,
      a = i * 2.4,
      r = 0.75 * (1 - level) ** 0.8
    const stone = mesh(group, new T.DodecahedronGeometry(0.17 + rand() * 0.1), ['#8d897e', '#a29c8d', '#77746c', '#b1aa97'][i % 4], 15 + r * cos(a), 0.08 + level * 1.35, 7 + r * sin(a))
    stone.rotation.set(rand() * 3, rand() * 3, 0)
    stone.scale.y = 0.65
  }
  for (const s of [-1, 1]) box(group, '#5d5348', -5.5 + s * 0.75, 0.22, 8.4, 0.1, 0.44, 0.36)
  box(group, '#a47b56', -5.5, 0.46, 8.4, 2, 0.06, 0.42)
  // A few stones on the slope.
  for (let i = 0; i < 90; i++) {
    const x = (rand() - 0.5) * 340,
      d = -12 - rand() * 112,
      z = d + slope.crest(x),
      size = 0.18 + rand() ** 3 * 1.1
    const stone = mesh(group, (size > 0.7 ? new T.DodecahedronGeometry(size) : new T.OctahedronGeometry(size)), i % 3 ? '#8f8a7d' : '#a8a08e', x, slope.height(x, z) + size * 0.2, z)
    stone.rotation.set(rand() * 3, rand() * 3, rand() * 3)
    stone.scale.y = 0.6
  }
  // Sheep, on the slope and lower down.
  for (let i = 0; i < 46; i++) {
    const herd = [[-92, -58], [118, -70], [40, -128], [-30, -150]][i % 4]
    const x = herd[0] + (rand() - 0.5) * 44,
      z = herd[1] + (rand() - 0.5) * 26 + slope.crest(herd[0]),
      y = slope.height(x, z),
      a = rand() * 6.3
    const body = mesh(group, new T.SphereGeometry(0.42, 6, 4), '#efe9da', x, y + 0.62, z)
    body.scale.set(1.35, 0.85, 0.8)
    body.rotation.y = a
    const head = mesh(group, new T.OctahedronGeometry(0.19), i % 7 ? '#d9d0be' : '#2f2a26', x + 0.62 * cos(a), y + 0.72, z - 0.62 * sin(a))
    head.scale.set(1.2, 0.9, 0.8)
    for (const s of [-1, 1]) box(group, '#4d453b', x + 0.25 * s * cos(a), y + 0.16, z - 0.25 * s * sin(a), 0.1, 0.34, 0.24)
  }
  // The village by the river.
  const house = (x, z, w, l, h, turn, wall, roof) => {
    const home = new T.Group()
    home.position.set(x, slope.height(x, z), z)
    home.rotation.y = turn
    group.add(home)
    box(home, wall, 0, h / 2, 0, w, h, l)
    const top = new T.CylinderGeometry(w * 0.62, w * 0.62, l + 0.8, 3, 1).rotateX(PI / 2).rotateZ(PI)
    const r = mesh(home, top, roof, 0, h + w * 0.12, 0)
    r.scale.y = 0.62
    for (let i = -1; i <= 1; i++) for (const s of [-1, 1]) box(home, '#4a5157', s * (w / 2 + 0.03), h * 0.55, (i * l) / 3.4, 0.08, 1.2, 1)
    return home
  }
  for (let i = 0; i < 24; i++) {
    const x = 14 + (i % 8) * 15 + rand() * 6,
      z = -254 - floor(i / 8) * 14 - rand() * 4
    house(x, z, 7 + rand() * 2.5, 9 + rand() * 6, 4 + rand() * 2.4, rand() * 0.7 + (i % 3 ? 0 : PI / 2), ['#e9dfc8', '#d9c6a4', '#f3ecdc', '#cdb594'][i % 4], ['#a4472e', '#8c3b2a', '#b55a3a', '#6d5148'][(i * 3) % 4])
  }
  const church = house(84, -293, 9, 20, 8, 0.3, '#e6dcc6', '#5b5a60')
  box(church, '#ded2b8', 0, 9, 12, 5.4, 18, 5.4)
  mesh(church, new T.ConeGeometry(4.3, 11, 4).rotateY(PI / 4), '#4f5a66', 0, 23.5, 12)
  // A bridge for the road.
  box(group, '#b9ad97', 62, slope.height(62, -237) + 1, -237, 5, 1.1, 22)
}
// Height of the first mountains, 512 lines of 11 points going outward, for the trees at their foot.
function footOf(points) {
  const along = (i, r) => {
    const first = (i % 512) * 11,
      far = (j) => hypot(points.getX(first + j), points.getZ(first + j))
    if (r < far(0)) return -Infinity
    let j = 1
    while (j < 10 && far(j) < r) j++
    const u = (r - far(j - 1)) / (far(j) - far(j - 1))
    return points.getY(first + j - 1) * (1 - u) + points.getY(first + j) * u
  }
  return (x, z) => {
    const r = hypot(x, z),
      t = ((Math.atan2(z, x) / (2 * PI) + 1) % 1) * 512,
      i = floor(t)
    const a = along(i, r),
      b = along(i + 1, r)
    return min(a, b) > -Infinity ? a + (b - a) * (t - i) : max(a, b)
  }
}
export function hillside(scene, uniforms, slope, { mountains, world, tufts, shadow }) {
  // The same mountains, around a deeper valley.
  const range = mountains.object.geometry.clone().translate(0, -54, 0)
  const foot = footOf(range.attributes.position)
  const rand = random(888)
  const objects = slope.trees.map((t) => ({ ...t, z: max(t.z, foot(t.x, t.y) - 0.4), tile: (t.pine ? 0 : 4) + floor(rand() * 4) }))
  const solid = objects.length
  // Hedgerow trees, riverside trees and the foot of the mountains, too far to be hit.
  for (let i = 0; i < 1900; i++) {
    const river = i < 240,
      a = 2 * PI * rand(),
      r = 252 + rand() * 90
    let x = r * cos(a),
      y = r * sin(a)
    if (river) {
      x = (rand() - 0.5) * 1000
      y = -203 - 26 * sin(x * 0.0105 + 0.8) - 9 * sin(x * 0.031) + sign(rand() - 0.5) * (8 + rand() * 7)
    } else if (y < -120 && rand() < 0.72) continue
    if (hypot(x - 70, y + 272) < 66 && y < -248) continue
    const h = river ? 4 + rand() * 7 : 6 + rand() * 12
    const tile = river ? 4 + floor(rand() * 4) : floor(rand() * 5)
    const valley = slope.height(x, y),
      rise = foot(x, y) - 0.4 - valley
    // The river disappears under the mountains, its trees do not climb them.
    if (!river || rise < 1) objects.push({ x, y, h, z: valley + max(0, rise), tile })
  }
  const g = [0, 0, 0]
  for (const t of objects) t.slant = slope.ground(t.x, t.y, g) && 1 / max(0.6, 1 + 0.5 * hypot(g[1], g[2]))
  const print = imprint(objects, world.picture)
  const before = scene.children.length
  const floorOf = land(scene, uniforms, slope, print.shade)

  const pos = [],
    uv = [],
    kind = [],
    indices = []
  let near
  objects.forEach(({ x, y, z, h, tile }, order) => {
    if (order === solid) near = indices.length
    const base = pos.length / 3,
      tone = 0.76 + rand() * 0.45
    for (let i = 0; i < 2; i++)
      for (const side of [-0.5, 0.5]) {
        pos.push(x, z - 0.15 + h * i, y)
        uv.push(side, i)
        kind.push(tile, h, tone)
      }
    indices.push(base, base + 1, base + 2, base + 2, base + 1, base + 3)
  })
  const woods = new T.BufferGeometry()
  woods.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  woods.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  woods.setAttribute('kind', new T.Float32BufferAttribute(kind, 3))
  // Before the ground, so that nothing is painted twice behind a trunk or a house.
  mesh(scene, woods, world.paint).renderOrder = -5

  // Grass around the pilot, on the flat top and the edge.
  const blades = { p: [], uv: [], tone: [], index: [] }
  for (let i = 0; i < 5200; i++) {
    const x = (rand() - 0.5) * (i % 2 ? 26 : 90),
      z = slope.crest(x) - 3.4 + rand() ** 1.4 * 17
    if (hypot(x, z - 2) < 0.5 || abs(z - 5.2 - 0.9 * sin(x * 0.09)) < 0.5) continue
    const h = 0.05 + rand() ** 2 * 0.15,
      width = h * 1.5,
      yaw = rand() * PI,
      dx = width * cos(yaw),
      dz = width * sin(yaw),
      k = blades.p.length / 3,
      tile = floor(rand() * 4) / 4,
      y = slope.height(x, z) - 0.01,
      light = 0.64 + rand() * 0.45 + 0.19 * cos(x * 0.8 + z * 0.6)
    blades.p.push(x - dx, y, z - dz, x + dx, y, z + dz, x - dx, y + h, z - dz, x + dx, y + h, z + dz)
    blades.uv.push(tile, 0, tile + 0.25, 0, tile, 1, tile + 0.25, 1)
    blades.tone.push(light, light, light, light)
    blades.index.push(k, k + 1, k + 2, k + 1, k + 3, k + 2)
  }
  const lawn = new T.BufferGeometry()
  lawn.setAttribute('position', new T.Float32BufferAttribute(blades.p, 3))
  lawn.setAttribute('uv', new T.Float32BufferAttribute(blades.uv, 2))
  lawn.setAttribute('tone', new T.Float32BufferAttribute(blades.tone, 1))
  const grass = mesh(scene, lawn, tufts)
  merged(scene, (group) => furniture(group, slope)).renderOrder = -5

  mesh(scene, range, mountains.object.material).renderOrder = 2
  const list = scene.children.slice(before)
  let cullTrees, cullGrass, cullRange
  const contact = { ground: { value: new T.Vector3() }, lean: { value: new T.Vector3(0, 1, 0) } }
  const flat = new T.Vector3(0, 1, 0)
  let limit = 12
  return {
    objects: list,
    contact,
    bake: print.bake,
    update({ x, y, z }, frustum, camera) {
      floorOf.cull(frustum, camera)
      cullTrees(frustum, camera)
      cullRange(frustum, camera)
      if (grass.visible) cullGrass(frustum, camera)
      // Where the ray of the sun through the aircraft meets the ground.
      const sun = uniforms.sun.value
      let k = 0
      for (let i = 0; i < 12; i++) k += (0.8 * (y - k * sun.y - slope.height(x - k * sun.x, z - k * sun.z))) / sun.y
      const u = x - k * sun.x,
        v = z - k * sun.z
      slope.ground(u, v, g)
      contact.lean.value.set(-g[1], 1, -g[2]).normalize()
      contact.ground.value.set(u, g[0], v).addScaledVector(contact.lean.value, 0.045)
      const above = y - slope.height(x, z)
      shadow.position.copy(contact.ground.value)
      shadow.quaternion.setFromUnitVectors(flat, contact.lean.value)
      shadow.scale.setScalar(4 / sun.y)
      shadow.material.opacity = (0.67 / (1 + 0.08 * max(0, above))) * min(1, max(0, (limit - above) / 3))
      shadow.visible = !shadow.userData.off && above < limit
    },
    // The shadow of the aircraft must hide behind the edge of the hill.
    settle(here) {
      shadow.material.depthTest = here
      if (!here) shadow.quaternion.identity()
    },
    detail(level) {
      const { index, belt, texture: scale, grass: share, relief, shadowHeight } = level
      floorOf.mat.defines.DETAIL = index
      floorOf.mat.needsUpdate = true
      limit = shadowHeight
      const far = Math.round(((indices.length - near) / 6) * belt) * 6
      cullTrees = sectors(woods, indices.slice(0, near + far), (p) => floor(10 * Math.atan2(p.z, p.x)), { padding: 16, around: true })
      cullRange = sectors(range, mountains.faces(relief), (p) => floor(10 * Math.atan2(p.z, p.x)), { around: true })
      grass.visible = share > 0
      grass.userData.off = !share
      cullGrass = sectors(lawn, blades.index, (p) => floor(p.x / 4), { padding: 0.35, reach: 51, share })
      print.resize(scale)
    },
  }
}

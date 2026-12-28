import * as T from 'three'
import { mesh, sectors } from './shapes.js'
import { palette, random } from './light.js'

// Periodic noise along each contour, with spurs bending across the slopes.
function skyline(seed) {
  const rand = random(seed)
  const octaves = []
  for (let n = 8; n <= 64; n *= 2) octaves.push(Float32Array.from({ length: n }, () => rand() - 0.5))
  return (t) => {
    let h = 0,
      weight = 1
    for (const a of octaves) {
      const x = (t + 3) * a.length,
        i = Math.floor(x),
        u = x - i,
        s = u * u * (3 - 2 * u)
      h += weight * ((1 - s) * a[i % a.length] + s * a[(i + 1) % a.length])
      weight *= 0.59
    }
    return h
  }
}
// Independent world-space height samples, so detail has a finite length
// down the slope as well as along the skyline.
function terrain(seed) {
  const rand = random(seed)
  const h = Float32Array.from({ length: 65536 }, () => rand() - 0.5)
  const at = (i, j) => h[(i & 255) + 256 * (j & 255)]
  const smooth = (u) => u * u * (3 - 2 * u)
  return (x, z) => {
    const i = Math.floor(x),
      j = Math.floor(z),
      u = smooth(x - i),
      v = smooth(z - j)
    return (
      (1 - v) * ((1 - u) * at(i, j) + u * at(i + 1, j)) + v * ((1 - u) * at(i, j + 1) + u * at(i + 1, j + 1))
    )
  }
}
export function ridge(scene, uniforms, { height: rise = 1, distance = 1 } = {}) {
  const points = [],
    color = []
  const n = 512
  const relief = terrain(303),
    rings = []
  for (const [offset, start, radius, base, height, depth] of [
    [0, 301, 510, 21, 54, 10],
    [1, 445, 844, 93, 145, 16],
    [2, 715, 1220, 146, 224, 14],
  ]) {
    rings.push([points.length / 3, depth])
    const peaks = skyline(326 + offset),
      faces = skyline(1290 + offset)
    for (let i = 0; i < n; i++) {
      const t = i / n,
        a = t * Math.PI * 2
      // Bend the spurs across the slope. Independent contours break up
      // the long radial strips that a single extruded skyline would make.
      for (let j = 0; j <= depth; j++) {
        const f = j / depth,
          g = 1 - f
        const local = t + 0.027 * g * Math.sin(5 * a + offset + 1.9 * g)
        const valley = 0.75 + 0.21 * Math.cos(4 * a + offset * 1.6) + 0.09 * Math.sin(13 * a)
        const r = start + (radius - start) * f + height * f * 0.21 * faces(local)
        const x = r * Math.cos(a),
          z = r * Math.sin(a)
        const channel =
          relief(x / 100, z / 100) + 0.45 * relief(z / 53, x / 53) + 0.17 * relief(x / 27, z / 27)
        const peak = peaks(local) * f + g * faces(t + g * 0.037)
        const elevation = (base + height * (0.73 + 0.77 * peak)) * valley
        const y = -6 + f * elevation + height * (0.11 * f + 0.22 * Math.sin(f * Math.PI)) * channel
        points.push(x * distance, y * rise, z * distance)
        color.push(offset, f, channel)
      }
    }
  }
  const geo = new T.BufferGeometry()
  // Larger triangles use one point out of `step` around the pilot, and out of two uphill.
  const faces = (step) => {
    const indices = [],
      up = step > 1 ? 2 : 1
    for (const [first, depth] of rings)
      for (let i = 0; i < n; i += step)
        for (let j = 0; j < depth; j += up) {
          const k = first + i * (depth + 1) + j,
            l = first + ((i + step) % n) * (depth + 1) + j
          indices.push(k, l, k + up, k + up, l, l + up)
        }
    return indices
  }
  geo.setIndex(faces(1))
  geo.setAttribute('position', new T.Float32BufferAttribute(points, 3))
  geo.setAttribute('slope', new T.Float32BufferAttribute(color, 3))
  geo.computeVertexNormals()
  const mat = new T.ShaderMaterial({
    uniforms,
    defines: { DETAIL: 2 },
    side: T.DoubleSide,
    vertexShader: `
    varying vec3 pt,face,ridge;
    varying vec4 fog;
    ${palette}
    attribute vec3 slope;
    void main(){
      pt=position;
      fog=mist(pt-cameraPosition);
      face=normal;
      ridge=slope;
      gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
    }`,
    fragmentShader: `
    ${palette}
    varying vec3 pt,face,ridge;
    varying vec4 fog;
    uniform sampler2D noise;
    void main(){
      vec2 uv=pt.xz+pt.y*vec2(.73,-.46);
      vec3 bands=texture2D(noise,uv*.007).rgb;
      #if DETAIL>0
      vec3 fleck=texture2D(noise,(pt.zx+pt.y*vec2(.67,.89))*.027).rgb;
      #else
      vec3 fleck=vec3(.5);
      #endif
      vec3 n=normalize(mix(face,vec3(0.,1.,0.),.37)+vec3(bands.g-.5,fleck.g-.5,bands.r-.5)*.24);
      float cliff=smoothstep(.22,.62,1.-n.y+.25*bands.g);
      float cracks=dot(bands,vec3(.39,.52,.09))+.31*fleck.g;
      vec3 fir=mix(vec3(.016,.052,.044),vec3(.118,.178,.063),smoothstep(.15,.97,cracks+.18*ridge.z));
      vec3 rock=mix(vec3(.126,.112,.104),vec3(.52,.441,.362),smoothstep(.24,1.05,cracks));
      float line=pt.y+ridge.z*18.+bands.r*29.;
      vec3 base=mix(fir,rock,max(cliff,smoothstep(82.,145.,line)));
      float snow=smoothstep(195.,211.,line+fleck.g*37.-cliff*51.);
      base=mix(base,vec3(.92,.9,.84),snow);
      float slopeLight=smoothstep(-.1,.79,dot(sun,n)+.18*(cracks-.6));
      base*=skyLight*.48+beam*slopeLight;
      gl_FragColor=vec4(mix(base,fog.rgb,fog.a),1.);
      #include <colorspace_fragment>
    }`,
  })
  const o = mesh(scene, geo, mat)
  o.renderOrder = 2
  let cull
  return {
    object: o,
    faces,
    cull: (...args) => cull(...args),
    detail({ index, relief }) {
      mat.defines.DETAIL = index
      mat.needsUpdate = true
      cull = sectors(geo, faces(relief), (p) => Math.floor(10 * Math.atan2(p.z, p.x)), { around: true })
    },
  }
}

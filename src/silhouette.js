import * as T from 'three'
import { section } from '../physics/flight.mjs'
import { laid } from './decor/meadow.js'

// The shadow of the lowest picture level: a flat outline thrown on the ground by the graphics
// chip, in one call and without a shadow map. The parts meet without overlapping, because
// two layers of a transparent colour would be darker.
export function silhouette(a, sun, slope) {
  const points = [],
    strip = (stations) => {
      for (let i = 1; i < stations.length; i++) {
        const [p, q] = [stations[i - 1], stations[i]]
        points.push(...p[0], ...p[1], ...q[0], ...q[0], ...p[1], ...q[1])
      }
    }
  const surface = (key) =>
    [-1, -0.001, 0.001, 1].map((f) => {
      const { x, y, z, chord } = section(a, key, f)
      return [0.25, -0.75].map((k) => [x + k * chord, -z, y])
    })
  const wing = surface('wing'),
    tail = a.tail && surface('tail')
  strip(wing)
  if (tail) strip(tail)
  const { sections } = a.body
  const width = (x) => {
    const i = Math.max(1, sections.findIndex((s) => s.x <= x))
    const [p, q] = [sections[i - 1], sections[i]]
    return p.width + ((q.width - p.width) * (p.x - x)) / (p.x - q.x || 1)
  }
  const body = (from, to) => {
    if (from <= to) return
    const xs = [from, ...sections.map((s) => s.x).filter((x) => x < from && x > to), to]
    strip(xs.map((x) => [-0.5, 0.5].map((k) => [x, 0, k * width(x)])))
  }
  const [front, back] = [0, 1].map((k) => wing[1][k][0])
  body(sections[0].x, front)
  body(back, Math.max(tail ? tail[1][0][0] : -Infinity, sections[sections.length - 1].x))
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(points, 3))
  const material = laid(
    new T.ShaderMaterial({
      uniforms: { sun, opacity: { value: 0 }, ...slope },
      ...(slope && { defines: { SLOPE: 1 } }),
      side: T.DoubleSide,
      vertexShader: `uniform vec3 sun;
      #ifdef SLOPE
      uniform vec3 ground,lean;
      #endif
      void main(){
        vec4 p=modelMatrix*vec4(position,1.);
        #ifdef SLOPE
        // On a hill, along the sun to the plane that touches the ground there.
        p.xyz-=sun*(dot(p.xyz-ground,lean)/dot(sun,lean));
        gl_Position=projectionMatrix*viewMatrix*vec4(p.xyz,1.);
        #else
        p.xyz-=sun*(p.y/sun.y);
        gl_Position=projectionMatrix*viewMatrix*vec4(p.x,.003,p.z,1.);
        #endif
      }`,
      fragmentShader: `uniform float opacity;
      void main(){gl_FragColor=vec4(.012,.016,.02,opacity);
        #include <colorspace_fragment>
      }`,
    }),
  )
  if (slope) material.depthTest = true
  const object = new T.Mesh(geometry, material)
  object.renderOrder = -1
  object.frustumCulled = false
  return object
}

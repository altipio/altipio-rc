// What a challenge adds to the field: two pylons, two pennants, or birds in the rising air.
import * as T from 'three'
import { mesh, tube, dispose } from './decor/shapes.js'
import { laid } from './decor/meadow.js'
import { course as slope, crest } from '../physics/hill.mjs'

const red = 0xd8392b,
  white = 0xf6f3ea
const paint = (color) => new T.MeshLambertMaterial({ color, side: T.DoubleSide })
function pennant(group, material, x, y, height, size) {
  const shape = new T.BufferGeometry()
  shape.setAttribute('position', new T.Float32BufferAttribute([0, 0, 0, 0, -size, 0, 1.7 * size, -size / 2, 0], 3))
  shape.computeVertexNormals()
  const flag = new T.Mesh(shape, material)
  flag.position.set(x, height, y)
  group.add(flag)
}
export function courseOf(kind, course) {
  const group = new T.Group()
  const colors = [paint(red), paint(white)]
  if (kind === 'precision' && course.area) {
    const paint = laid(new T.MeshBasicMaterial({ color: white }))
    for (const side of [-1, 1]) {
      const strip = new T.PlaneGeometry(0.9, 2.4).rotateX(-Math.PI / 2)
      mesh(group, strip, paint, course.mark, 0, side * 2.35).renderOrder = -3
    }
  } else if (kind === 'pylons') {
    const { half, y, height } = course.pylons
    for (const x of [-half, half]) {
      const bands = 6
      for (let i = 0; i < bands; i++)
        tube(group, colors[i % 2], [x, (i * height) / bands, y], [x, ((i + 1) * height) / bands, y], 0.28 - 0.02 * i, 0.26 - 0.02 * i, 10)
      pennant(group, colors[0], x, y, height, 1.5)
    }
  } else if (kind === 'pass') {
    const { half, top, side, flag = -side - 1 } = course.pass
    for (const x of [-half, half]) {
      tube(group, colors[1], [x, 0, flag], [x, top, flag], 0.045, 0.035, 8)
      pennant(group, colors[0], x, flag, top, 0.8)
    }
  } else if (kind === 'race') {
    for (const x of [-slope.race.half, slope.race.half]) {
      const y = crest(x) + 1.5
      for (let i = 0; i < 5; i++) tube(group, colors[i % 2], [x, i * 1.1, y], [x, (i + 1) * 1.1, y], 0.07, 0.06, 8)
      pennant(group, colors[0], x, y, 5.5, 1.1)
    }
  } else if (kind === 'thermal' || kind === 'lift') {
    const { x, y } = kind === 'lift' ? slope.lift : course.thermal
    const dark = paint(0x1d2024)
    const wing = (dir) => {
      const g = new T.BufferGeometry()
      const p = [0.16, 0, 0, -0.17, 0, 0, 0.1, 0, 0.5, -0.17, 0, 0, -0.12, 0, 0.52, 0.1, 0, 0.5, 0.1, 0, 0.5, -0.12, 0, 0.52, -0.16, -0.05, 1.05]
      g.setAttribute('position', new T.Float32BufferAttribute(p.map((v, i) => (i % 3 === 2 ? v * dir : v)), 3))
      g.computeVertexNormals()
      return g
    }
    const wings = [wing(1), wing(-1)]
    const body = new T.ConeGeometry(0.09, 0.75, 6).rotateZ(-PI2)
    const birds = [
      [38, 9, 0, 0.5],
      [47, 13, 2.2, 0.42],
      [60, 11, 4.1, 0.46],
    ].map(([height, radius, start, rate]) => {
      const bird = new T.Group(),
        sides = wings.map((g) => new T.Mesh(g, dark))
      bird.add(...sides, new T.Mesh(body, dark))
      bird.scale.setScalar(1.5)
      group.add(bird)
      return { bird, sides, height, radius, start, rate }
    })
    group.userData.update = (time) => {
      for (const { bird, sides, height, radius, start, rate } of birds) {
        const a = start + rate * time
        bird.position.set(x + radius * Math.cos(a), height + 2 * Math.sin(0.13 * time + start), y + radius * Math.sin(a))
        // Yaw first, then bank towards the centre of the circle.
        bird.rotation.set(0.42, -a - PI2, 0, 'YXZ')
        // A few wing beats now and then.
        const beat = Math.sin(0.4 * time + start) > 0.93 ? 0.4 * Math.sin(14 * time) : 0
        sides[0].rotation.x = -0.12 - beat
        sides[1].rotation.x = 0.12 + beat
      }
    }
    group.userData.update(0)
  }
  group.traverse((o) => {
    if (o.isMesh) o.castShadow = kind !== 'precision' && kind !== 'thermal' && kind !== 'lift'
  })
  return group
}
const PI2 = Math.PI / 2
export { dispose as removeCourse }

import * as T from 'three'
import { mesh, grid, tube, texture } from './decor/shapes.js'

// An aircraft cut out of flat sheets, with two pusher propellers. Outlines are a few points in
// metres, x rearward from the nose, y to the right, z up, like the aircraft file.
// White foam with a slight sheen, printed parts and propellers in red.
const colors = {
  foam: '#f1f3f1',
  belly: '#e6e9e7',
  tape: '#e2e6e5',
  rod: '#43484c',
  dark: '#1c1e21',
  glass: '#b3122a',
  print: '#c8152c',
  nut: '#2563c4',
}
// Our own angular letters for the wings, in a box one unit wide and high, y towards the nose.
const letters = {
  4: [[[0.5, 0], [0.76, 0], [0.76, 0.2], [0.98, 0.2], [0.98, 0.42], [0.76, 0.42], [0.76, 1], [0.48, 1], [0.02, 0.4], [0.02, 0.2], [0.5, 0.2]], [[0.5, 0.42], [0.3, 0.42], [0.5, 0.69]]],
  6: [
    [[0.2, 0], [0.8, 0], [0.98, 0.15], [0.98, 0.45], [0.8, 0.6], [0.3, 0.6], [0.3, 0.7], [0.38, 0.78], [0.94, 0.78], [0.94, 1], [0.24, 1], [0.02, 0.8], [0.02, 0.15]],
    [[0.36, 0.21], [0.3, 0.26], [0.3, 0.39], [0.64, 0.39], [0.7, 0.34], [0.7, 0.26], [0.64, 0.21]],
  ],
  S: [[[0.04, 0], [0.8, 0], [0.98, 0.15], [0.98, 0.47], [0.8, 0.61], [0.36, 0.61], [0.3, 0.66], [0.3, 0.73], [0.36, 0.78], [0.94, 0.78], [0.94, 1], [0.2, 1], [0.02, 0.85], [0.02, 0.54], [0.2, 0.4], [0.64, 0.4], [0.7, 0.35], [0.7, 0.27], [0.64, 0.22], [0.04, 0.22]]],
}
const { PI, abs, sin, cos, sqrt, max, min } = Math
// Half of the upper sheet, with its fixed strakes in front of the wing.
const deck = [[0.148, 0.029], [0.224, 0.041], [0.278, 0.059], [0.306, 0.073], [0.332, 0.091], [0.357, 0.111], [0.379, 0.135], [0.433, 0.135], [0.42, 0.07], [0.542, 0.06], [0.644, 0.058], [0.753, 0.064], [0.895, 0.077]]
const floor = [[0.263, 0.037], [0.321, 0.038], [0.346, 0.077], [0.497, 0.063], [0.627, 0.058], [0.873, 0.075]]
const wing = [[0.401, 0], [0.401, 0.05], [0.416, 0.064], [0.43, 0.063], [0.731, 0.3], [0.813, 0.3], [0.813, 0]]
// A slit separates the elevon from the body.
const elevon = [[0.0012, 0.077], [0.0545, 0.084], [0.0365, 0.3], [0.0012, 0.3]]
const fin = [[0.574, 0.067], [0.622, 0.073], [0.644, 0.08], [0.665, 0.09], [0.874, 0.232], [0.893, 0.234], [0.921, 0.223], [0.851, 0.067]]
const tip = [[0.729, 0.035], [0.737, 0.026], [0.77, 0.024], [0.815, 0.028], [0.849, 0.024], [0.85, 0.045], [0.815, 0.042], [0.775, 0.046], [0.735, 0.043]]
// Half widths of the box behind the air intakes, and of the nose box in front of it.
const rear = [[0.343, 0.077], [0.497, 0.063], [0.614, 0.058], [0.753, 0.064], [0.895, 0.077]]
const nose = [
  // x, half width, bottom, top
  [0.008, 0.002, 0.03, 0.04], [0.03, 0.009, 0.022, 0.046], [0.07, 0.017, 0.013, 0.054], [0.148, 0.029, 0.004, 0.0645], [0.263, 0.036, 0, 0.0665], [0.36, 0.039, 0, 0.0665],
]
const between = (rows, x, k) => {
  let i = 1
  while (i < rows.length - 1 && rows[i][0] < x) i++
  const [p, q] = [rows[i - 1], rows[i]]
  return p[k] + ((q[k] - p[k]) * (x - p[0])) / (q[0] - p[0])
}

export function plates(a) {
  const plane = new T.Group(),
    parts = [],
    wide = a.wing.span / 0.6
  const at = (x, y, z) => [a.xcg - x, z - a.zcg, y]
  // A sheet between two levels. `place` turns outline and level into picture axes.
  function sheet(parent, color, outline, low, high, place, holes = []) {
    const points = (list) => list.map(([x, y]) => new T.Vector2(x, y)),
      shape = new T.Shape(points(outline))
    shape.holes = holes.map((hole) => new T.Path(points(hole)))
    const flat = new T.ExtrudeGeometry(shape, { depth: high - low, bevelEnabled: false, curveSegments: 1 })
    const p = flat.attributes.position
    for (let i = 0; i < p.count; i++) p.setXYZ(i, ...place(p.getX(i), p.getY(i), low + p.getZ(i)))
    flat.computeVertexNormals()
    const o = mesh(parent, flat, color)
    o.material.side = T.DoubleSide
    if (o.material.color && color !== skin) o.material.roughness = 0.42
    return o
  }
  const flat = at
  const both = (half) => [...half, ...half.map(([x, y]) => [x, -y]).reverse()]

  // Wings: a material of its own, thickened when it is thinner than a pixel, see view.js.
  // Three columns: top of the right wing, top of the left wing, underside.
  const skin = new T.MeshStandardMaterial({
    map: texture(1536, 768, (c, w, h) => {
      c.fillStyle = colors.foam
      c.fillRect(0, 0, w, h)
      for (const column of [0, 1, 2]) {
        const path = (color, outlines) => {
          c.fillStyle = color
          c.beginPath()
          for (const outline of outlines) outline.forEach(([x, y], i) => c[i ? 'lineTo' : 'moveTo'](((column + y / 0.3) * w) / 3, (h * (x - 0.35)) / 0.52))
          c.fill('evenodd')
        }
        // Reinforcing tape, hardly visible, along the leading edge and the rod.
        path(colors.tape, [[[0.43, 0.063], [0.731, 0.3], [0.765, 0.3], [0.464, 0.063]]])
        path(colors.tape, [[[0.67, 0.01], [0.735, 0.3], [0.765, 0.3], [0.705, 0.01]]])
        path(colors.rod, [[[0.6865, 0.01], [0.749, 0.3], [0.7505, 0.3], [0.6885, 0.01]]])
        // The cells of the battery on the left wing, S on the right one, both read from behind.
        const letter = column < 2 && letters[a.number[1 - column]]
        if (letter) path(colors.print, letter.map((outline) => outline.map(([u, v]) => [0.792 - 0.15 * v, column ? 0.222 - 0.13 * u : 0.092 + 0.13 * u])))
      }
    }),
    roughness: 0.42,
  })
  skin.defines = { ...skin.defines, MAIN_WING: 1 }
  function lifting(parent, outline, side, place) {
    const o = sheet(parent, skin, outline, 0.032, 0.038, place),
      p = o.geometry.attributes.position,
      uv = o.geometry.attributes.uv,
      data = []
    for (let i = 0; i < p.count; i++) {
      const f = min(1, abs(p.getZ(i)) / (a.wing.span / 2)),
        up = p.getY(i) + a.zcg > 0.035
      // A little over one pixel at the least: a plate has no curve to thin its edges, and more
      // would turn it into a slab.
      data.push(up ? 0.75 : -0.75, 0.006, f)
      uv.setXY(i, ((up ? (side > 0 ? 0 : 1) : 2) + 0.004 + 0.992 * f) / 3, 1 - (a.xcg - p.getX(i) - 0.35) / 0.52)
    }
    o.geometry.setAttribute('sectionData', new T.Float32BufferAttribute(data, 3))
    return o
  }
  const wings = []
  for (const side of [-1, 1]) {
    const group = new T.Group()
    plane.add(group)
    wings.push(group)
    lifting(group, wing, side, (x, y, z) => at(x, side * y * wide, z))
    // The elevon turns about the rear edge of the wing.
    const piece = new T.Group(),
      hinge = at(0.8135, 0, 0.035)
    group.add(piece)
    const moving = lifting(piece, elevon.map(([x, y]) => [0.8135 + x, y]), side, (x, y, z) => at(x, side * y * wide, z))
    moving.position.set(...hinge.map((v) => -v))
    piece.position.set(...hinge)
    parts.push({ piece, hingeAxis: new T.Vector3(0, 0, side), axis: 'aileron', side })
    // Printed fairing at the tip.
    const end = 0.3 * wide
    sheet(group, colors.print, tip, end - 0.004, end + 0.002, (x, z, y) => at(x, side * y, z))
    const led = mesh(group, new T.SphereGeometry(0.005, 8, 6), new T.MeshBasicMaterial({ color: side > 0 ? 0x38ff87 : 0xff1520 }))
    led.position.set(...at(0.735, side * (end + 0.003), 0.035))
  }

  // Body: two sheets, the sides between them, open air intakes and a tapering nose.
  sheet(plane, colors.foam, both(deck), 0.061, 0.067, flat)
  sheet(plane, colors.belly, both(floor), 0, 0.006, flat)
  const wall = (color, rows, point) =>
    grid(plane, new T.MeshStandardMaterial({ color, roughness: 0.65 }), rows.length - 1, 1, (u, v, i) => [...point(rows[i], v), u, v])
  for (const side of [-1, 1]) {
    wall(colors.belly, rear, ([x, y], v) => at(x, side * y, 0.0005 + 0.0655 * v))
    wall(colors.belly, nose, ([x, y, low, high], v) => at(x, side * y, low + (high - low) * v))
    // Front of the intake, set back a little under the strake.
    wall(colors.dark, [0, 1], (k, v) => at(0.35, side * (0.038 + 0.037 * k), 0.006 + 0.055 * v))
  }
  wall(colors.foam, nose, ([x, y, , high], v) => at(x, y * (2 * v - 1), high))
  wall(colors.belly, nose, ([x, y, low], v) => at(x, y * (2 * v - 1), low))
  wall(colors.belly, [0, 1], (k, v) => at(0.008, 0.002 * (2 * k - 1), 0.03 + 0.01 * v))
  // Printed motor mount, an open black frame with an arm to each motor.
  const { axis } = a.json.propulsion
  const y = axis.y,
    side = (list) => both(list)
  sheet(
    plane,
    colors.dark,
    side([[0.007, 0.02], [0.014, y - 0.012], [0.02, y + 0.013], [0.05, y + 0.015], [0.06, y - 0.004], [0.06, 0.02]]).map(([z, u]) => [u, z]),
    0.872,
    0.881,
    (u, z, x) => at(x, u, z),
    [side([[0.013, 0.018], [0.023, y - 0.021], [0.037, y - 0.0165], [0.052, y - 0.026], [0.054, 0.018]]).map(([z, u]) => [u, z])],
  )
  // Slot of the mount in the upper sheet.
  sheet(plane, colors.print, both([[0.853, 0.03], [0.857, 0.03]]), 0.067, 0.0674, flat)

  // Canopy: blue glass in front, then a black fairing that runs out on the back.
  const plan = [[0.173, 0.002], [0.187, 0.019], [0.209, 0.026], [0.243, 0.03], [0.291, 0.03], [0.333, 0.027], [0.392, 0.021], [0.508, 0.001]]
  const rise = [[0.173, 0], [0.19, 0.011], [0.215, 0.021], [0.25, 0.03], [0.285, 0.032], [0.33, 0.029], [0.4, 0.019], [0.508, 0]]
  const dome = (from, to, material) =>
    grid(plane, material, 12, 12, (u, v) => {
      const x = from + (to - from) * u,
        angle = PI * v
      return [...at(x, -cos(angle) * between(plan, x, 1), 0.067 + sin(angle) * between(rise, x, 1)), u, v]
    })
  dome(0.173, 0.284, new T.MeshStandardMaterial({ color: colors.glass, metalness: 0.25, roughness: 0.18 }))
  dome(0.284, 0.508, new T.MeshStandardMaterial({ color: colors.dark, roughness: 0.45 }))

  // Fixed fin and the bar near its top.
  sheet(plane, colors.foam, fin, -0.003, 0.003, (x, z, y) => at(x, y, z))
  sheet(plane, colors.print, [[0.797, 0.19], [0.92, 0.19], [0.92, 0.205], [0.797, 0.205]], -0.004, 0.004, (x, z, y) => at(x, y, z))

  // Tape and rod in the fin.
  sheet(plane, colors.tape, [[0.69, 0.07], [0.74, 0.07], [0.885, 0.226], [0.862, 0.215]], -0.0034, 0.0034, (x, z, y) => at(x, y, z))
  sheet(plane, colors.rod, [[0.722, 0.07], [0.7245, 0.07], [0.878, 0.226], [0.8755, 0.225]], -0.0037, 0.0037, (x, z, y) => at(x, y, z))

  // Two motors behind the body, each with a propeller of its own hand.
  const vector = ([x, y, z]) => new T.Vector3(x, -z, y)
  const rotors = a.props.map((prop) => {
    const hub = new T.Group(),
      rotor = new T.Group(),
      { R, spin } = prop,
      [hx, hy, hz] = vector(prop.r).toArray()
    plane.add(hub)
    hub.position.set(hx, hy, hz)
    hub.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(vector(prop.a), vector(prop.e1), vector(prop.e2.map((v) => spin * v))))
    hub.add(rotor)
    tube(hub, colors.dark, [0.033, 0, 0], [0.007, 0, 0], 0.0135, 0.0135, 18)
    tube(hub, '#2f8f9b', [0.0085, 0, 0], [0.007, 0, 0], 0.0095, 0.0095, 18)
    tube(hub, colors.print, [0.005, 0, 0], [-0.004, 0, 0], 0.0065, 0.0065, 14)
    tube(hub, colors.nut, [-0.004, 0, 0], [-0.0095, 0, 0], 0.0042, 0.0038, 6)
    for (let i = 0; i < prop.blades; i++) {
      const one = new T.Group()
      one.rotation.x = (2 * PI * i) / prop.blades
      rotor.add(one)
      grid(one, new T.MeshStandardMaterial({ color: colors.print, roughness: 0.3 }), 8, 4, (u, v) => {
        const t = 0.1 + 0.9 * u,
          r = t * R,
          chord = R * 0.26 * sqrt(max(0.05, 1 - max(0, (t - 0.8) / 0.21) ** 2)) * min(1, 0.45 + 1.4 * t),
          angle = Math.atan(prop.pitch / (2 * PI * max(0.25 * R, r))),
          w = (v - 0.5) * chord
        return [w * sin(angle), r, spin * w * cos(angle), u, v]
      })
    }
    const blur = mesh(
      hub,
      new T.CircleGeometry(R, 32),
      new T.MeshBasicMaterial({ color: 0x9c1a2a, transparent: true, opacity: 0.16, side: T.DoubleSide, depthWrite: false }),
    )
    blur.rotation.y = PI / 2
    const folded = new T.Group()
    hub.add(folded)
    return { rotor, folded, blur }
  })
  return { plane, parts, wings, gear: [], rotors }
}

import { brand } from './i18n/index.js'
import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { section, wheels } from '../physics/flight.mjs'
import { box, tube, mesh, grid, texture } from './decor/shapes.js'
import { airframe } from './airframe.js'
import { plates } from './plates.js'
import { propKey } from '../physics/power.js'

const white = '#fffdf4',
  black = '#191d25',
  metal = '#87909c'
function poly(c, color, ...points) {
  c.fillStyle = color
  c.beginPath()
  for (let i = 0; i < points.length; i += 2) c.lineTo(points[i], points[i + 1])
  c.closePath()
  c.fill()
}
function livery(a, key) {
  const [red, navy, gold] = a.paint
  const map = texture(1024, 512, (c, w, h) => {
    c.fillStyle = white
    c.fillRect(0, 0, w, h)
    if (key === 'bottom') {
      c.fillStyle = '#09122c'
      c.fillRect(0, 0, w, h)
      c.fillStyle = white
      for (const x of [484, 732]) c.fillRect(x, 0, 122, h)
    } else if (key === 'wing') {
      poly(c, red, 0, 0, w, 0, w, h, 868, h, 711, 126, 0, 94)
      poly(c, gold, 610, 0, 839, 0, 934, h, 829, h)
      c.fillStyle = navy
      c.font = 'italic 900 110px sans-serif'
      c.fillText(brand.toUpperCase(), 110, 308, 490)
      c.fillStyle = red
      c.fillRect(0, 428, 684, 24)
    } else if (key === 'body') {
      poly(c, red, 0, 0, 1024, 0, 1024, 300, 340, 330, 0, 390)
      poly(c, navy, 0, 295, 575, 323, 960, 205, 690, 354, 0, 405)
      poly(c, gold, 0, 417, 740, 359, 980, 240, 740, 385, 0, 450)
      c.fillStyle = navy
      c.font = 'italic 900 68px sans-serif'
      c.fillText(brand.toUpperCase(), 125, 279, 370)
    } else if (key === 'fin') {
      c.fillStyle = red
      c.fillRect(0, 0, w, h)
      poly(c, navy, 0, 512, 1024, 512, 1024, 325, 0, 464)
      poly(c, gold, 0, 445, 1024, 273, 1024, 310, 0, 455)
      c.fillStyle = white
      c.font = 'italic 900 248px sans-serif'
      c.fillText(a.number, 295, 296)
    } else {
      poly(c, red, 0, 0, 1024, 0, 1024, 512, 821, 512, 708, 212, 0, 90)
      poly(c, navy, 0, 115, 693, 243, 790, 512, 643, 512, 601, 312)
      poly(c, gold, 717, 220, 900, 0, 956, 0, 797, 394)
    }
  })
  return new T.MeshStandardMaterial({ map, roughness: 0.47 })
}
function surface(group, a, key, side, parts) {
  const s = a[key],
    profile = a.profiles[s.profile],
    fin = key === 'fin'
  const axis = key === 'wing' ? 'aileron' : fin ? 'rudder' : 'elevator'
  const control = a.controls[axis],
    hinge = 1 - control.fraction
  const upper = livery(a, key),
    lower = fin
      ? upper
      : key === 'wing'
        ? livery(a, 'bottom')
        : new T.MeshStandardMaterial({ color: a.paint[1] })
  const wing = key === 'wing'
  if (wing) for (const mat of [upper, lower]) mat.defines = { ...mat.defines, MAIN_WING: 1 }
  // Preserve the camber line and the hinge when the section is subpixel.
  let sectionData
  function patch(parent, material, n, m, point) {
    if (wing) sectionData = []
    const part = grid(parent, material, n, m, point)
    if (wing) part.geometry.setAttribute('sectionData', new T.Float32BufferAttribute(sectionData, 3))
    sectionData = null
  }
  function position(f, t, sign) {
    const b = section(a, key, side * f)
    const thick =
      5 *
      profile.thickness *
      (0.2969 * Math.sqrt(t) - 0.126 * t - 0.3516 * t * t + 0.2843 * t ** 3 - 0.1036 * t ** 4)
    if (wing && sectionData)
      sectionData.push((2 * sign * thick) / profile.thickness, profile.thickness * b.chord, f)
    const lift = b.chord * (sign * thick + profile.camber * 4 * t * (1 - t) + (0.25 - t) * b.incidence)
    const x = b.x + b.chord * (0.25 - t)
    return [x, -b.z + lift * b.nz, b.y - lift * b.ny, fin ? 1 - t : side === 1 ? f : 1 - f, fin ? f : 1 - t]
  }
  function panel(lo, hi, start, end, moving) {
    const piece = new T.Group()
    group.add(piece)
    const pos = (u, v, k) => position(lo + (hi - lo) * u, start + (end - start) * v ** 1.5, k)
    for (const sign of [-1, 1]) {
      const mat = sign === 1 ? upper : lower
      patch(piece, mat, 6, moving ? 5 : 18, (u, v) => {
        const vertex = pos(u, v, sign)
        if (!fin && side < 0) vertex[3] = u * (hi - lo) + lo
        return vertex
      })
    }
    for (const u of [0, 1]) patch(piece, upper, 14, 1, (v, k) => pos(u, v, 2 * k - 1))
    if (moving) {
      const origin = new T.Vector3(...pos(0, 0, 0))
      const hingeAxis = new T.Vector3(...pos(1, 0, 0)).sub(origin).normalize()
      for (const child of piece.children) child.position.sub(origin)
      piece.position.copy(origin)
      parts.push(
        moving === 'flap'
          ? { piece, hingeAxis, axis: 'flaps', side, control: a.controls.flaps }
          : { piece, hingeAxis, axis, side, control },
      )
    }
  }
  panel(0, 1, 0, hinge, false)
  if (key === 'wing' && a.controls.flaps) {
    panel(0, a.controls.flaps.from, hinge, 1, false)
    panel(a.controls.flaps.from, control.from, hinge + 0.005, 1, 'flap')
  } else if (control.from) panel(0, control.from, hinge, 1, false)
  panel(control.from, 1, hinge + 0.005, 1, true)
}

// Bake fixed transforms once. Every moving hinge remains a separate batch.
function batch(root, moving) {
  const groups = new Map()
  const solid = new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide, roughness: 0.65 })
  const inverse = root.matrixWorld.clone().invert()
  root.traverse((o) => {
    if (!o.isMesh || o.material.transparent || o.material.isMeshBasicMaterial) return
    let node = o.parent
    while (node !== root) {
      if (moving.has(node)) return
      node = node.parent
    }
    const mat = o.material.map || o.material.metalness ? o.material : solid
    if (!groups.has(mat)) groups.set(mat, [])
    const geo = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()
    geo.applyMatrix4(new T.Matrix4().multiplyMatrices(inverse, o.matrixWorld))
    if (mat === solid) {
      const colors = new Float32Array(geo.attributes.position.count * 3)
      for (let j = 0; j < colors.length; j += 3) o.material.color.toArray(colors, j)
      geo.setAttribute('color', new T.BufferAttribute(colors, 3))
    }
    groups.get(mat).push([o, geo])
  })
  for (const [mat, items] of groups) {
    mesh(root, mergeGeometries(items.map(([, geo]) => geo)), mat)
    for (const [o, geo] of items) {
      o.removeFromParent()
      o.geometry.dispose()
      geo.dispose()
    }
  }
}

// The shapes of the three first aircraft are written here, those of the others in airframe.js,
// or in plates.js for the one cut out of flat sheets.
// Both are moved in the same way.
export function aircraft(a) {
  const { plane, parts, wings, gear, rotors } = a.style === 'plates' ? plates(a) : single(a.style ? airframe(a) : first(a))
  plane.updateMatrixWorld(true)
  const moving = new Set([...rotors.flatMap((r) => [r.folded, r.rotor]), ...wings, ...gear.map((g) => g.leg), ...parts.map((p) => p.piece)])
  if (a.gear.retract) for (const g of gear) moving.add(g.swing)
  if (a.style === 'oriole') moving.add(gear[0].swing)
  for (const node of moving) batch(node, moving)
  batch(plane, moving)
  plane.update = (s, elapsed) => {
    gear.forEach(({ leg, z, swing, fold }, i) => {
      leg.visible = s.damage[i] !== 2
      if (!i && a.style === 'oriole') swing.rotation.y = -a.gear.steer * s.surfAngle.rud / a.json.rudder.control.travelDeg
      leg.position.y = z - s.wheels[i][2]
      if (fold) {
        swing.quaternion.identity().slerp(fold, 1 - s.gearDown)
        leg.position.y *= s.gearDown
      }
    })
    for (let i = 0; i < 2; i++) {
      const angle = s.damage.spar === 2 * i - 1 ? s.foldAngle : 0
      wings[i].rotation.x = angle
      wings[i].position.set(0, a.wing.z * (Math.cos(angle) - 1), a.wing.z * Math.sin(angle))
    }
    rotors.forEach(({ rotor, folded, blur }, i) => {
      const { omega, phase } = s.engines[i],
        lost = s.damage[propKey(i)]
      rotor.rotation.x = -phase * a.props[i].spin
      folded.visible = !lost && !!a.prop.folding && omega < 45
      rotor.visible = !lost && !folded.visible && omega < 140
      blur.visible = omega >= 140
    })
    for (const { piece, hingeAxis, axis, side } of parts) {
      const deflection = s.surfAngle
      const angle =
        axis === 'aileron'
          ? side * (side > 0 ? deflection.ailR : deflection.ailL)
          : axis === 'flaps'
            ? side * deflection.flap
            : axis === 'elevator'
              ? side * deflection.elv
              : -deflection.rud
      piece.setRotationFromAxisAngle(hingeAxis, angle)
    }
  }
  return plane
}

const single = ({ rotor, folded, blur, ...rest }) => ({ ...rest, rotors: [{ rotor, folded, blur }] })

function first(a) {
  const plane = new T.Group(),
    parts = []
  const b = a.body,
    [red, navy, gold] = a.paint
  const trainer = a.wing.z < -0.04
  const wings = []
  for (const side of [-1, 1]) {
    const wing = new T.Group()
    plane.add(wing)
    wings.push(wing)
    surface(wing, a, 'wing', side, parts)
    surface(plane, a, 'tail', side, parts)
  }
  surface(plane, a, 'fin', 1, parts)
  // Loft a superelliptical fuselage and a separate glazed cabin.
  const stations = b.sections.map((p) => [p.x, p.width / b.width, p.height / b.height, -p.z]).reverse()
  // Close the loft at the firewall and at the tail post.
  const first = stations[0],
    last = stations.at(-1)
  stations.unshift([first[0], 0, 0, first[3]])
  stations.push([last[0], 0, 0, last[3]])
  function loft(rows, mat, exponent) {
    const pow = (x) => Math.sign(x) * Math.abs(x) ** exponent
    for (const side of [-1, 1])
      grid(plane, mat, rows.length - 1, 24, (u, v, i) => {
        const [x, w, h, y] = rows[i],
          angle = v * Math.PI
        return [
          x,
          y - (pow(Math.cos(angle)) * h * b.height) / 2,
          (side * pow(Math.sin(angle)) * w * b.width) / 2,
          side > 0 ? (x - b.rear) / (b.nose - b.rear) : (b.nose - x) / (b.nose - b.rear),
          v,
        ]
      })
  }
  loft(stations, livery(a, 'body'), trainer ? 0.63 : 0.9)
  const glass = new T.MeshStandardMaterial({ color: '#244567', metalness: 0.25, roughness: 0.15 })
  const cabin = []
  const length = b.sections[0].x - b.rear
  const start = a.gear.skid ? 0.055 : trainer ? 0.14 : 0.24
  const span = a.gear.skid ? 0.18 : trainer ? 0.32 : 0.34
  for (const [t, h] of [
    [0, 0],
    [0.22, 0.7],
    [0.55, 1],
    [0.84, 0.64],
    [1, 0],
  ]) {
    const x = b.sections[0].x - length * (start + t * span)
    const i = b.sections.findIndex((p) => p.x <= x)
    const p = b.sections[i - 1],
      q = b.sections[i]
    const mix = (k) => p[k] + ((q[k] - p[k]) * (x - p.x)) / (q.x - p.x)
    const roof = -mix('z') + 0.5 * mix('height')
    cabin.push([
      x,
      (0.88 * mix('width')) / b.width,
      (trainer ? 0.21 : 0.35) * h + 0.08,
      roof - 0.035 * b.height,
    ])
  }
  loft(cabin.reverse(), glass, trainer ? 0.36 : 1)
  for (const side of [-1, 1]) {
    if (trainer) {
      const tip = section(a, 'wing', side * 0.6)
      const mid = b.sections[Math.floor(b.sections.length / 2)]
      tube(
        plane,
        metal,
        [mid.x, -mid.z - 0.26 * mid.height, side * mid.width * 0.46],
        [tip.x, -tip.z, tip.y],
        0.0042,
      )
    }
    const led = mesh(
      plane,
      new T.SphereGeometry(0.009, 10, 6),
      new T.MeshBasicMaterial({ color: side > 0 ? 0x38ff87 : 0xff1520 }),
    )
    wings[side > 0 ? 1 : 0].add(led)
    const tip = section(a, 'wing', side)
    led.position.set(tip.x, -tip.z, tip.y)
  }
  const gear = []
  if (a.gear.skid) {
    const [front, main, other, tail] = wheels(a)
    for (const skid of [main, other]) {
      tube(plane, navy, [skid[0], 0.01 - skid[2], skid[1]], [front[0], 0.01 - front[2], 0], 0.01)
    }
    tube(plane, black, [tail[0], 0.006 - tail[2], 0], [b.rear + 0.09, -b.sections.at(-1).z, 0], 0.006)
  } else
    for (const [x, y, z] of wheels(a)) {
      const leg = new T.Group()
      plane.add(leg)
      gear.push({ leg, z })
      const r = y === 0 && a.gear.tailwheel ? a.gear.tailRadius : a.gear.radius,
        cy = r - z
      tube(
        leg,
        navy,
        [x + 0.016, y === 0 && a.gear.tailwheel ? 0 : -0.043, 0],
        [x, cy, y],
        y === 0 ? 0.006 : 0.009,
      )
      mesh(leg, new T.TorusGeometry(r * 0.71, r * 0.29, 10, 30), black, x, cy, y)
      tube(leg, white, [x, cy, y - 0.01], [x, cy, y + 0.01], r * 0.53, r * 0.53, 20)
      tube(leg, navy, [x, cy, y - 0.012], [x, cy, y + 0.012], r * 0.23)
    }
  const rotor = new T.Group()
  const hub = new T.Group()
  plane.add(hub)
  const vector = ([x, y, z]) => new T.Vector3(x, -z, y)
  hub.position.copy(vector(a.prop.r))
  hub.quaternion.setFromRotationMatrix(
    new T.Matrix4().makeBasis(vector(a.prop.a), vector(a.prop.e1), vector(a.prop.e2)),
  )
  hub.add(rotor)
  const R = a.prop.diameter * 0.5
  for (const side of [-1, 1]) {
    const blade = mesh(rotor, new T.SphereGeometry(1, 16, 12), black, 0, side * R * 0.5, 0)
    blade.scale.set(0.004, R * 0.5, 0.013)
    blade.rotation.y = 0.33
    box(rotor, gold, 0, side * R * 0.87, 0, 0.007, 0.013, 0.017)
  }
  const blur = mesh(
    hub,
    new T.CircleGeometry(R, 48),
    new T.MeshBasicMaterial({
      color: 0x282938,
      transparent: true,
      opacity: 0.115,
      side: T.DoubleSide,
      depthWrite: false,
    }),
    0,
  )
  blur.rotation.y = Math.PI / 2
  const folded = new T.Group()
  hub.add(folded)
  if (a.prop.folding) {
    for (const side of [-1, 1])
      tube(folded, black, [0, -0.003, side * 0.02], [-R, -0.013, side * 0.038], 0.006)
  }
  const cap = a.prop.folding ? 0.52 : 1
  tube(
    hub,
    navy,
    [-Math.max(0.01, b.nose - b.sections[0].x + 0.01), 0, 0],
    [0.012, 0, 0],
    0.04 * cap,
    0.034 * cap,
    28,
  )
  tube(hub, red, [0.012, 0, 0], [0.058, 0, 0], 0.034 * cap, 0.004, 28)
  return { plane, parts, wings, gear, hub, rotor, folded, blur }
}

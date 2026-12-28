import * as T from 'three'
import { section } from '../physics/flight.mjs'
import { mesh, grid, tube } from './decor/shapes.js'
import { place, sheet } from './liveries.js'

// The aircraft added after the first three. The lifting surfaces, the fuselage, the wheels and
// the propeller come from the same file as the flight. The rest, canopy, struts or pilot, is
// for the eye. Builder axes here: x rearward from the nose, y to the right, z up.
const black = '#191d25',
  metal = '#a9b2bc',
  rubber = '#1c1d21',
  { abs, sin, cos, sign, sqrt, min, max, PI } = Math

// Rounded tips: from which station, and how much of the chord disappears at the end.
const looks = {
  oriole: { round: 0.88, cut: 0.47, fin: 0.42, exponent: 0.73, rough: 0.65, canopy: [0.065, 0.276, 0.86, 0.72], spinner: '#f25a42', blade: '#122633', tip: '#ffca24', leg: '#233946' },
  foam: { round: 0.86, cut: 0.62, fin: 0.7, exponent: 0.85, rough: 0.82, canopy: [0.085, 0.3, 0.92, 0.6], spinner: '#ff6f4e', blade: '#2a2d33', tip: '#ff6f4e' },
  burst: { round: 0.95, cut: 0.3, fin: 0.8, exponent: 0.8, canopy: [0.24, 0.62, 0.86, 0.55], spinner: '#c8ff2e', blade: '#20222a', tip: '#c8ff2e', pants: '#7a2cff', leg: '#20222a' },
  fighter: { round: 0.62, cut: 0.8, fin: 0.45, exponent: 0.92, canopy: [0.33, 0.56, 0.62, 0.62], frames: '#4c6446', spinner: '#f0b429', blade: '#23262b', tip: '#f0b429', leg: '#c3c8c9' },
  ray: { round: 0.9, cut: 0.55, fin: 0.35, exponent: 1, canopy: [0.24, 0.6, 0.62, 0.62], spinner: '#ff8a1f', blade: '#20222a', tip: '#ff8a1f' },
  racer: { round: 0.93, cut: 0.6, fin: 0.7, exponent: 1, canopy: [0.24, 0.52, 0.72, 0.42], spinner: '#d7dde2', blade: '#20222a', tip: '#ff2d2d' },
  checker: { round: 0.84, cut: 0.7, fin: 0.35, exponent: 0.9, spinner: '#d7dde2', blade: '#7a4a24', tip: '#e8c890', leg: '#17335c', pants: '#c21f3a' },
  tug: { round: 0.96, cut: 0.35, fin: 0.75, exponent: 0.66, canopy: [0.17, 0.42, 0.97, 0.3], spinner: '#d4242b', blade: '#2b2d31', tip: '#fff7df', leg: '#1b2733' },
}

export function airframe(a) {
  const plane = new T.Group(),
    parts = [],
    look = looks[a.style]
  const map = sheet(a)
  const paint = new T.MeshStandardMaterial({ map, roughness: look.rough || 0.42 })
  // The main wing is thickened when it is smaller than a pixel, see view.js.
  const skin = paint.clone()
  skin.defines = { ...skin.defines, MAIN_WING: 1 }
  const glass = new T.MeshStandardMaterial({ map, metalness: 0.2, roughness: 0.16 })
  // From builder to picture axes.
  const at = (x, y, z) => [a.xcg - x, z - a.zcg, y]
  const rod = (color, from, to, r, r2, n = 8) => tube(plane, color, at(...from), at(...to), r, r2, n)
  const ball = (parent, color, [x, y, z], rx, ry = rx, rz = rx, n = 14) => {
    const o = mesh(parent, new T.SphereGeometry(1, n, Math.ceil(n * 0.7)), color, x, y, z)
    o.scale.set(rx, ry, rz)
    return o
  }

  function surface(group, key, side) {
    const s = a[key],
      wing = key === 'wing' || key === 'lower',
      fin = key === 'fin',
      profile = a.profiles[s.profile]
    const axis = wing ? 'aileron' : fin ? 'rudder' : 'elevator'
    const control = key === 'lower' ? a.controls.lower : a.controls[axis],
      hinge = 1 - control.fraction,
      flaps = key === 'wing' && a.controls.flaps
    const [round, cut] = fin ? [look.fin, 0.6] : wing ? [look.round, look.cut] : [0.7, 0.5]
    const material = wing ? skin : paint
    let data
    const point = (f, t, sg) => {
      const b = section(a, key, side * f)
      const over = max(0, (f - round) / (1 - round))
      // The tip narrows around the hinge, which stays straight.
      const size = 1 - cut * (1 - sqrt(1 - 0.98 * over * over))
      const chord = b.chord * size
      const front = b.x + b.chord * (0.25 - hinge * (1 - size))
      const thick = 5 * profile.thickness * (0.2969 * sqrt(t) - 0.126 * t - 0.3516 * t * t + 0.2843 * t ** 3 - 0.1036 * t ** 4)
      data?.push((2 * sg * thick) / profile.thickness, profile.thickness * chord, f)
      const lift = chord * (sg * thick + profile.camber * 4 * t * (1 - t)) + (b.x - front + chord * t) * -b.incidence
      const v = hinge * (1 - size) + t * size
      const uv = fin
        ? place(sg > 0 ? 'finRight' : 'finLeft', sg > 0 ? 1 - v : v, 1 - f)
        : place(wing ? (sg > 0 ? 'wing' : 'under') : 'tail', (1 + (sg < 0 && wing ? -1 : 1) * side * f) / 2, v)
      return [front - chord * t, -b.z + lift * b.nz, b.y - lift * b.ny * (fin ? -1 : 1), ...uv]
    }
    const patch = (parent, n, m, where) => {
      data = wing ? [] : null
      const o = grid(parent, material, n, m, where)
      if (wing) o.geometry.setAttribute('sectionData', new T.Float32BufferAttribute(data, 3))
    }
    function panel(lo, hi, start, end, moving) {
      const piece = new T.Group()
      group.add(piece)
      // More stations where the tip turns.
      const n = hi > round ? 14 : 3
      const f = (u) => (hi > round ? lo + (hi - lo) * (1 - (1 - u) ** 1.8) : lo + (hi - lo) * u)
      const pos = (u, v, sg) => point(f(u), start + (end - start) * v ** 1.5, sg)
      for (const sg of [-1, 1]) patch(piece, n, moving ? 4 : 14, (u, v) => pos(u, v, sg))
      for (const u of [0, 1]) patch(piece, moving ? 5 : 12, 1, (v, k) => pos(u, v, 2 * k - 1))
      // Front of a control, seen when it moves.
      if (moving) patch(piece, n, 1, (u, k) => pos(u, 0, 2 * k - 1))
      if (!moving) return
      data = null
      const origin = new T.Vector3(...pos(0, 0, 0))
      const hingeAxis = new T.Vector3(...pos(1, 0, 0)).sub(origin).normalize()
      for (const child of piece.children) child.position.sub(origin)
      piece.position.copy(origin)
      parts.push({ piece, hingeAxis, axis: moving === 'flap' ? 'flaps' : axis, side })
    }
    panel(0, 1, 0, hinge)
    if (flaps) {
      panel(0, flaps.from, hinge, 1)
      panel(flaps.from, control.from, hinge + 0.005, 1, 'flap')
    } else if (control.from) panel(0, control.from, hinge, 1)
    panel(control.from, 1, hinge + 0.005, 1, true)
  }
  const wings = []
  for (const side of [-1, 1]) {
    const wing = new T.Group()
    plane.add(wing)
    wings.push(wing)
    surface(wing, 'wing', side)
    if (a.lower) surface(wing, 'lower', side)
    if (a.tail) surface(plane, 'tail', side)
    const tip = section(a, 'wing', side)
    const led = mesh(wing, new T.SphereGeometry(0.008, 8, 6), new T.MeshBasicMaterial({ color: side > 0 ? 0x38ff87 : 0xff1520 }))
    led.position.set(tip.x - 0.25 * tip.chord, -tip.z, tip.y)
  }
  surface(plane, 'fin', 1)

  // Fuselage through its sections, without edges between them.
  const rows = a.json.fuselage.sections
  const [nose, tailEnd] = [rows[0].x, rows.at(-1).x]
  function hull(x) {
    let i = 1
    while (i < rows.length - 1 && rows[i].x < x) i++
    const [p, q] = [rows[i - 1], rows[i]],
      h = q.x - p.x,
      t = min(1, max(0, (x - p.x) / h))
    const slope = (j, k) => {
      const [l, r] = [rows[max(0, j - 1)], rows[min(rows.length - 1, j + 1)]]
      return (r[k] - l[k]) / (r.x - l.x)
    }
    const mix = (k) => {
      const [m, n] = [slope(i - 1, k) * h, slope(i, k) * h],
        u = 1 - t
      return u * u * (1 + 2 * t) * p[k] + t * t * (3 - 2 * t) * q[k] + t * u * u * m - t * t * u * n
    }
    return { w: mix('width') / 2, h: mix('height') / 2, z: mix('z') }
  }
  // A shell of revolution, more or less square. `ring` gives half width, half height and centre.
  function loft(material, n, m, ring, uv, exponent = look.exponent) {
    const pow = (x) => sign(x) * abs(x) ** exponent
    for (const side of [-1, 1]) {
      const part = grid(plane, material, n, m, (u, v) => {
        const { x, y = 0, w, h, z } = ring(u),
          angle = v * PI
        return [...at(x, y + side * pow(sin(angle)) * w, z - pow(cos(angle)) * h), ...uv(u, v, side)]
      })
      // The two halves share their normals along the seams.
      const normal = part.geometry.attributes.normal
      for (let i = 0; i <= n; i++)
        for (const k of [i, m * (n + 1) + i]) {
          const [x, y] = [normal.getX(k), normal.getY(k)],
            l = Math.hypot(x, y) || 1
          normal.setXYZ(k, x / l, y / l, 0)
        }
    }
  }
  const skinOf = (u, v, side) => place(side > 0 ? 'right' : 'left', side > 0 ? 1 - u : u, 1 - v)
  const engine = a.style === 'checker'
  loft(
    paint,
    30,
    14,
    (u) => {
      // Closed at both ends.
      const t = min(1, max(0, (u - 0.012) / 0.976)),
        x = nose + t * (tailEnd - nose),
        s = hull(x),
        k = u === 0 || u === 1 ? 0 : 1
      return { x, w: s.w * k, h: s.h * k, z: s.z }
    },
    skinOf,
  )
  const length = tailEnd - nose
  if (look.canopy) {
    const [from, to, width, height] = look.canopy
    const profile = (u) => (a.style === 'tug' ? min(1, sin(PI * min(1, u * 1.02)) * 1.9) : sin(PI * u ** 0.8) ** 0.75)
    const dome = (grow) => (u) => {
      const x = nose + (from + u * (to - from)) * length,
        s = hull(x),
        k = max(0, profile(u))
      return { x, w: s.w * width * (0.25 + 0.75 * k) * grow, h: s.h * (0.35 + height * k) * grow, z: s.z + s.h * (0.6 - 0.02) }
    }
    loft(glass, 18, 12, dome(1), (u, v) => place('glass', u, 1 - max(0, 2 * v - 1)), a.style === 'tug' ? 0.6 : 0.95)
    if (look.frames)
      for (const u of [0.24, 0.45, 0.7]) {
        const one = dome(1.02)
        loft(new T.MeshStandardMaterial({ color: look.frames, roughness: 0.7 }), 1, 12, (k) => one(u + (k - 0.5) * 0.028), (x, y) => [x, y], 0.95)
      }
  }

  // Wheels. Each leg moves with its spring, and swings outward into the wing when it retracts.
  const gear = []
  const wheel = (parent, [x, y, z], r, thick) => {
    const o = mesh(parent, new T.TorusGeometry(r - thick, thick, 10, 24), rubber, x, y, z)
    const d = thick * 0.72
    tube(parent, '#e9ecef', [x, y, z - d], [x, y, z + d], (r - thick) * 0.98, (r - thick) * 0.98, 18)
    tube(parent, look.spinner, [x, y, z - d * 1.25], [x, y, z + d * 1.25], (r - thick) * 0.4, (r - thick) * 0.4, 10)
    return o
  }
  if (!a.gear.skid) {
    const [tailwheel, ...mains] = a.json.gear.wheels
    ;[tailwheel, ...mains].forEach((w, i) => {
      const leg = new T.Group(),
        swing = new T.Group(),
        r = w.radius,
        hub = at(w.x, w.y || 0, w.z)
      plane.add(leg)
      const folds = i && a.gear.retract
      let pivot = [0, 0, 0],
        folded
      if (!i) {
        const s = hull(w.x)
        if (a.style === 'oriole') {
          // Fixed bearing on the tail boom. The fork turns with the rudder.
          pivot = [hub[0] + 0.005, hub[1] + r, 0]
          tube(leg, metal, at(w.x - 0.005, 0, s.z), pivot, 0.0026)
          tube(swing, look.leg, pivot, [hub[0], hub[1] + r * 1.05, 0], 0.003)
        } else tube(swing, metal, at(w.x - 0.05 * length * 0.6, 0, s.z - s.h * 0.7), [hub[0], hub[1] + r * 1.05, 0], 0.0035)
        for (const side of [-1, 1]) tube(swing, metal, [hub[0], hub[1] + r * 1.05, side * r * 0.45], [hub[0], hub[1], side * r * 0.45], 0.0025)
        wheel(swing, hub, r, r * 0.34)
      } else {
        const side = sign(w.y)
        if (folds) {
          // From the front of the wing, raked forward. Folded, it lies along the wing with the
          // wheel flat.
          const f = abs(w.y) / (a.wing.span / 2),
            s = section(a, 'wing', side * f)
          pivot = [s.x + 0.08 * s.chord, -s.z, s.y]
          const foot = [hub[0], hub[1] + r * 1.35, s.y]
          tube(swing, look.leg, pivot, foot, 0.0085, 0.0075)
          tube(swing, metal, foot, [hub[0], hub[1], s.y], 0.0055)
          tube(swing, metal, [hub[0], hub[1], s.y - side * 0.012], [hub[0], hub[1], s.y], 0.0055)
          const along = new T.Vector3(hub[0] - pivot[0], hub[1] - pivot[1], 0),
            reach = along.length()
          along.normalize()
          const door = mesh(swing, new T.BoxGeometry(0.052, reach * 0.62, 0.003), '#5d7f52', ...pivot)
          door.position.add(along.clone().multiplyScalar(reach * 0.42)).add(new T.Vector3(0, 0, side * 0.013))
          door.rotation.z = Math.atan2(along.x, -along.y)
          const basis = (d, z) => new T.Matrix4().makeBasis(d, z, d.clone().cross(z))
          folded = new T.Quaternion().setFromRotationMatrix(
            basis(new T.Vector3(-0.34, -0.02, side).normalize(), new T.Vector3(0, side, 0.02).normalize()).multiply(
              basis(along, new T.Vector3(0, 0, 1)).transpose(),
            ),
          )
        } else {
          const s = hull(w.x)
          const top = at(w.x + 0.012, side * s.w * 0.55, s.z - s.h * 0.86)
          // Flat spring leg, or two legs in a V.
          if (engine) {
            for (const dx of [-0.035, 0.05]) tube(swing, look.leg, at(w.x + dx, side * s.w * 0.6, s.z - s.h * 0.8), [hub[0], hub[1] + 0.004, hub[2] - side * 0.022], 0.0048)
            tube(swing, metal, [hub[0], hub[1], 0], [hub[0], hub[1], hub[2]], 0.0032)
          } else {
            const wide = a.wing.chord * 0.075
            grid(swing, new T.MeshStandardMaterial({ color: look.leg, roughness: 0.5 }), 8, 1, (u, v) => {
              const bend = u ** 1.6,
                x = top[0] + (hub[0] - top[0]) * u + (v - 0.5) * 2 * wide * (1 - 0.45 * u)
              return [x, top[1] + (hub[1] - top[1]) * bend, top[2] + (hub[2] - side * r * 0.42 - top[2]) * u ** 0.8, u, v]
            })
            tube(swing, metal, [hub[0], hub[1], hub[2] - side * r * 0.5], [hub[0], hub[1], hub[2] + side * r * 0.3], 0.004)
          }
        }
        wheel(swing, hub, r, r * (a.style === 'tug' ? 0.42 : 0.3))
        if (look.pants) {
          const shell = ball(swing, look.pants, [hub[0] - r * 0.35, hub[1] + r * 0.42, hub[2]], r * 1.75, r * 0.86, r * 0.62, 20)
          shell.rotation.z = 0.06
        }
      }
      // Turning about the root of the leg.
      for (const o of swing.children) o.position.sub(new T.Vector3(...pivot))
      swing.position.set(...pivot)
      leg.add(swing)
      gear.push({ leg, swing, z: a.wheels[i][2], fold: folded })
    })
  } else {
    // A strip of hard plastic under the belly.
    const [from, to] = [a.json.gear.wheels[0].x, a.json.gear.wheels[1].x]
    grid(plane, new T.MeshStandardMaterial({ color: '#30343c', roughness: 0.8 }), 10, 4, (u, v) => {
      const x = from + (to - from) * u,
        s = hull(x),
        w = (v - 0.5) * 2
      return [...at(x, w * s.w * 0.3, s.z - s.h - 0.003 + abs(w) ** 3 * 0.006), u, v]
    })
  }

  // Propeller with twisted blades, and its spinner on the free side.
  const vector = ([x, y, z]) => new T.Vector3(x, -z, y)
  const hub = new T.Group(),
    rotor = new T.Group(),
    folded = new T.Group()
  plane.add(hub)
  hub.position.copy(vector(a.prop.r))
  hub.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(vector(a.prop.a), vector(a.prop.e1), vector(a.prop.e2)))
  hub.add(rotor, folded)
  const R = a.prop.diameter / 2,
    pusher = a.prop.r[0] < a.body.nose - 0.05
  const blade = (parent, color, from, to) => {
    const o = grid(parent, new T.MeshStandardMaterial({ color, roughness: 0.5 }), 6, 6, (u, v) => {
      const r = (from + (to - from) * u) * R,
        t = r / R
      const chord = R * 0.2 * sqrt(max(0.02, 1 - max(0, (t - 0.72) / 0.29) ** 2)) * (0.55 + 0.9 * t * (1.25 - t)),
        angle = Math.atan(a.prop.pitch / (2 * PI * max(0.25 * R, r))),
        w = (v - 0.5) * chord
      const thick = 0.09 * chord * (1 - (2 * v - 1) ** 2)
      return [w * sin(angle) + thick * cos(angle), r, w * cos(angle) - thick * sin(angle), u, v]
    })
    return o
  }
  const n = a.prop.blades
  for (let i = 0; i < n; i++) {
    const one = new T.Group()
    one.rotation.x = (2 * PI * i) / n
    rotor.add(one)
    blade(one, look.blade, 0.1, 0.86)
    blade(one, look.tip, 0.86, 1)
  }
  const blur = mesh(
    hub,
    new T.CircleGeometry(R, 40),
    new T.MeshBasicMaterial({ color: a.style === 'checker' ? 0x5a4632 : 0x282938, transparent: true, opacity: 0.115, side: T.DoubleSide, depthWrite: false }),
  )
  blur.rotation.y = PI / 2
  if (a.prop.folding)
    for (const side of [-1, 1]) tube(folded, black, [0, 0, side * 0.018], [-R * (pusher ? 1 : 0.98), -0.004, side * (pusher ? 0.03 : 0.036)], 0.0055, 0.004)
  const front = rows[0],
    r0 = a.style === 'racer' ? front.width / 2 : engine ? 0.021 : pusher ? 0.017 : min(front.width / 2 - 0.006, 0.05)
  const turned = (color, profile, material) => {
    const geo = new T.LatheGeometry(
      profile.map(([x, r]) => new T.Vector2(r, x)),
      22,
    )
    const o = mesh(hub, geo, material || color)
    o.rotation.z = -PI / 2
    return o
  }
  const long = pusher ? -r0 * 1.9 : r0 * (a.style === 'racer' ? 2.4 : 1.9)
  const spinner = new T.MeshStandardMaterial({ color: look.spinner, roughness: 0.28, metalness: a.style === 'racer' || engine ? 0.35 : 0 })
  turned(
    null,
    Array.from({ length: 10 }, (_, i) => {
      const t = i / 9
      return [(pusher ? 0.012 : -0.012) + t * long, r0 * sqrt(max(0, 1 - t ** 1.9))]
    }),
    spinner,
  )
  // Motor behind the propeller.
  if (!pusher) turned(metal, [[-0.04, 0], [-0.04, r0 * 0.75], [-0.008, r0 * 0.75], [-0.008, 0]])

  const { style } = a,
    { x: px, z: pz } = a.json.propulsion.axis
  if (style === 'oriole') {
    // Two swept supports leave daylight below the raised motor fairing.
    const slope = a.prop.a[2] / a.prop.a[0], offset = a.prop.a[1] / a.prop.a[0]
    for (const side of [-1, 1])
      tube(plane, a.paint[1], at(px - 0.12, side * 0.035, 0.044), at(px - 0.04, 0.04 * offset + side * 0.009, pz - 0.01), 0.012, 0.008)
    loft(paint, 14, 8, (u) => {
      const dx = 0.117 - 0.111 * u
      const r = 0.021 * sqrt(1 - (u - 0.62) ** 2 * 2.58)
      return { x: px - dx, y: dx * offset, w: r, h: r, z: pz - dx * slope }
    }, (u, v) => place('tail', 0.18 + u * 0.53, 1 - v), 0.9)
    tube(plane, metal, at(px - 0.011, 0.011 * offset, pz - 0.011 * slope), at(px, 0, pz), 0.013, 0.011)
  }
  if (style === 'foam') {
    // Motor pod on a pylon.
    loft(paint, 12, 8, (u) => ({ x: px - 0.105 + 0.1 * u, w: 0.0185 * sqrt(sin(PI * (0.06 + 0.8 * u))), h: 0.0185 * sqrt(sin(PI * (0.06 + 0.8 * u))), z: pz }), (u, v, side) => skinOf(0.24 + 0.05 * u, 0.9 - 0.05 * v, side), 1)
    grid(plane, paint, 1, 12, (u, v) => {
      const angle = 2 * PI * v,
        chord = 0.085 - 0.015 * u,
        x = px - 0.125 + 0.05 * u
      return [...at(x + chord * (0.5 + 0.5 * cos(angle)), 0.009 * sin(angle) * (1 - 0.4 * cos(angle)), 0.05 + u * (pz - 0.055)), ...skinOf(0.3, 0.8 + 0.05 * u, 1)]
    })
  }
  if (style === 'burst') {
    for (const side of [-1, 1]) {
      // Air intakes beside the spinner.
      const s = hull(0.02)
      ball(plane, '#05040c', at(0.004, side * s.w * 0.62, s.z + s.h * 0.1), 0.012, s.h * 0.5, s.w * 0.24)
    }
  }
  if (style === 'fighter') {
    const s = hull(0.45)
    // Cooler under the belly, exhaust stubs, mast and wire.
    loft(paint, 10, 10, (u) => ({ x: 0.4 + 0.2 * u, w: 0.033 * sqrt(max(0, sin(PI * (0.12 + 0.88 * u)))), h: 0.026 * sqrt(max(0, sin(PI * (0.12 + 0.88 * u)))), z: hull(0.4 + 0.2 * u).z - hull(0.4 + 0.2 * u).h }), (u, v, side) => skinOf(0.36 + 0.1 * u, 0.02 + 0.03 * v, side), 0.8)
    ball(plane, '#14181a', at(0.402, 0, s.z - s.h * 1.03), 0.004, 0.017, 0.025)
    for (const side of [-1, 1])
      for (let i = 0; i < 6; i++) {
        const x = 0.075 + i * 0.022,
          q = hull(x)
        rod('#5b4636', [x, side * q.w * 0.86, q.z + q.h * 0.36], [x + 0.016, side * (q.w * 0.93 + 0.012), q.z + q.h * 0.34], 0.0055, 0.0048)
      }
    const back = hull(0.7),
      finTop = a.json.rudder.position.z + a.json.rudder.height
    rod('#23262b', [0.7, 0, back.z + back.h * 0.8], [0.7, 0, back.z + back.h + 0.05], 0.0022)
    rod('#23262b', [0.7, 0, back.z + back.h + 0.05], [1.05, 0, finTop - 0.02], 0.0007, 0.0007, 4)
  }
  if (style === 'ray') {
    // The two horns of the ray, and the motor at the back.
    for (const side of [-1, 1])
      grid(plane, paint, 10, 10, (u, v) => {
        const angle = 2 * PI * v,
          k = sqrt(max(0, 1 - u ** 2.2))
        const [x, y, z] = [0.12 - 0.11 * u, side * (0.06 - 0.022 * sin(1.7 * u)), -0.012 - 0.006 * u * u]
        return [...at(x, y + side * 0.013 * k * cos(angle), z + 0.01 * k * sin(angle)), ...skinOf(0.3, 0.75, side)]
      })
    loft(paint, 8, 10, (u) => ({ x: px - 0.075 + 0.07 * u, w: 0.023 - 0.003 * u, h: 0.023 - 0.003 * u, z: pz }), (u, v, side) => skinOf(0.1 + 0.02 * u, 0.84 + 0.02 * v, side), 1)
    turned(metal, [[0.028, 0], [0.028, 0.017], [0.004, 0.017], [0.004, 0]])
  }
  if (style === 'checker') {
    // Seven cylinders in front of an open ring.
    const s = hull(0.03)
    for (let i = 0; i < 7; i++) {
      const angle = (2 * PI * i) / 7,
        [c, d] = [cos(angle), sin(angle)]
      rod('#5d6269', [-0.004, 0.02 * d, 0.02 * c], [-0.004, 0.055 * d, 0.055 * c], 0.0095, 0.0085, 10)
      rod('#b98a4a', [-0.012, 0.016 * d + 0.012 * c, 0.016 * c - 0.012 * d], [-0.012, 0.052 * d + 0.012 * c, 0.052 * c - 0.012 * d], 0.0018, 0.0018, 5)
    }
    ball(plane, '#3b3f46', at(-0.004, 0, 0), 0.016, 0.026, 0.026)
    const ring = mesh(plane, new T.TorusGeometry(s.w * 0.96, 0.0065, 8, 36), '#f4f0e6', ...at(-0.002, 0, 0))
    ring.rotation.y = PI / 2
    // Open cockpit: rim, windshield and the pilot in a scarf.
    const x = 0.5,
      c = hull(x),
      top = c.z + c.h
    const rim = mesh(plane, new T.TorusGeometry(0.036, 0.006, 8, 24), '#5a3a22', ...at(x, 0, top - 0.003))
    rim.rotation.x = PI / 2
    rim.scale.set(1.35, 1, 1)
    const pit = mesh(plane, new T.CircleGeometry(0.035, 20), '#1a1310', ...at(x, 0, top - 0.0005))
    pit.rotation.x = -PI / 2
    pit.scale.set(1.35, 1, 1)
    ball(plane, '#6b4a2f', at(x + 0.008, 0, top + 0.004), 0.02, 0.022, 0.03)
    ball(plane, '#e0a77c', at(x + 0.004, 0, top + 0.036), 0.0175, 0.0195, 0.0165)
    ball(plane, '#4a2e1c', at(x + 0.008, 0, top + 0.041), 0.0185, 0.019, 0.018)
    for (const side of [-1, 1]) ball(plane, '#a7d8ee', at(x - 0.0125, side * 0.0068, top + 0.039), 0.0035, 0.0052, 0.0056, 10)
    rod('#fff3d6', [x + 0.002, -0.014, top + 0.02], [x + 0.002, 0.014, top + 0.02], 0.008)
    rod('#fff3d6', [x + 0.014, 0.008, top + 0.021], [x + 0.075, 0.018, top + 0.03], 0.006, 0.003)
    grid(plane, glass, 8, 3, (u, v) => {
      const angle = (u - 0.5) * 2.1
      return [...at(x - 0.052 + 0.02 * (1 - cos(angle)) + 0.016 * v, 0.036 * sin(angle), top - 0.006 + v * 0.032), ...place('glass', u, 0.55 - 0.5 * v)]
    })
    // Struts and wires.
    const { wing, lowerWing } = a.json
    const high = (f, k) => wing.position.z + 0.002 + ((f * wing.span) / 2) * Math.tan((wing.dihedralDeg * PI) / 180),
      low = (f) => lowerWing.position.z + ((f * lowerWing.span) / 2) * Math.tan((lowerWing.dihedralDeg * PI) / 180)
    const X = (w, f, k) => w.position.x + ((f * w.span) / 2) * Math.tan((w.sweepDeg * PI) / 180) + k * w.rootChord
    wings.forEach((group, j) => {
      const side = 2 * j - 1
      const y = (0.68 * lowerWing.span) / 2,
        [fu, fl] = [(2 * y) / wing.span, 0.68]
      const strut = (color, p, q, r) => tube(group, color, at(...p), at(...q), r, r, 6)
      const [a1, a2, b1, b2] = [
        [X(wing, fu, 0.14), side * y, high(fu)],
        [X(wing, fu, 0.68), side * y, high(fu)],
        [X(lowerWing, fl, 0.14), side * y, low(fl)],
        [X(lowerWing, fl, 0.68), side * y, low(fl)],
      ]
      strut('#17335c', a1, b1, 0.0046)
      strut('#17335c', a2, b2, 0.0046)
      strut('#17335c', a2, b1, 0.0038)
      const root = 0.05
      for (const [p, q] of [
        [a1, [X(lowerWing, 0.1, 0.14), side * root, low(0.1)]],
        [b1, [X(wing, 0.1, 0.14), side * root, high(0.1)]],
        [a2, [X(lowerWing, 0.1, 0.68), side * root, low(0.1)]],
      ])
        strut('#c9ced4', p, q, 0.0009)
      // Short struts between the fuselage and the upper wing.
      for (const [k, dx] of [[0.12, 0.02], [0.72, 0.02]]) {
        const q = hull(X(wing, 0, k) + dx)
        strut('#17335c', [X(wing, 0.1, k), side * 0.055, high(0.1)], [X(wing, 0, k) + dx, side * q.w * 0.7, q.z + q.h * 0.7], 0.0044)
      }
    })
  }
  if (style === 'tug') {
    const { wing } = a.json
    wings.forEach((group, j) => {
      const side = 2 * j - 1,
        f = 0.47,
        y = (side * f * wing.span) / 2,
        z = wing.position.z + abs(y) * Math.tan((wing.dihedralDeg * PI) / 180) - 0.02
      const s = hull(0.5)
      const foot = [0.5, side * s.w * 0.9, s.z - s.h * 0.72]
      tube(group, '#1b2733', at(...foot), at(wing.position.x + 0.08, y, z), 0.0075, 0.0065, 8)
      tube(group, '#1b2733', at(foot[0] + 0.02, foot[1], foot[2]), at(wing.position.x + 0.27, y, z), 0.0065, 0.006, 8)
    })
    // Exhaust, and the hook that the gliders are waiting for.
    const s = hull(0.14)
    rod('#8b9198', [0.12, 0.04, s.z - s.h * 0.8], [0.2, 0.06, s.z - s.h * 1.18], 0.011, 0.011, 10)
    const end = hull(tailEnd - 0.05)
    rod('#d4242b', [tailEnd - 0.06, 0, end.z + end.h * 0.4], [tailEnd + 0.03, 0, end.z + end.h * 0.4], 0.004)
    const hook = mesh(plane, new T.TorusGeometry(0.014, 0.0035, 6, 18), '#d4242b', ...at(tailEnd + 0.042, 0, end.z + end.h * 0.4))
    hook.rotation.x = PI / 2
    for (const side of [-1, 1]) {
      const q = hull(0.02)
      ball(plane, '#0f151b', at(0.002, side * q.w * 0.58, q.z + q.h * 0.05), 0.01, q.h * 0.42, q.w * 0.25)
    }
  }
  return { plane, parts, wings, gear, hub, rotor, folded, blur }
}

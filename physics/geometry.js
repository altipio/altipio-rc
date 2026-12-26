import { rad } from './constants.js'
const { abs, cos, sin } = Math
export const area = (s) => (s.span * s.chord * (1 + s.taper)) / 2

export function section(a, key, f) {
  const s = a[key],
    d = (s.dihedral || 0) * rad,
    vertical = key === 'fin'
  const chord = s.chord * (1 - (1 - s.taper) * abs(f))
  const y = vertical ? 0 : (f * s.span) / 2
  return {
    x: (s.x || 0) - s.sweep * abs(f),
    y,
    z: s.z - (vertical ? f * s.span : abs(y) * Math.tan(d)),
    chord,
    incidence: ((s.incidence || 0) - (s.washout || 0) * abs(f)) * rad,
    ny: vertical ? 1 : Math.sign(f) * sin(d),
    nz: vertical ? 0 : cos(d),
  }
}

export function wheels(a) {
  const b = a.gear
  return [
    ...a.wheels.map((w) => w.slice()),
    ...(b.skid
      ? [
          [a.body.rear + 0.045, 0, 0.014],
          [a.body.nose - 0.02, 0, 0.027],
        ]
      : []),
  ]
}

export function restPitch(a) {
  const b = a.gear
  return b.tailwheel ? Math.atan((b.height - b.tailHeight) / (b.main - b.front)) : 0
}
export function restHeight(a) {
  const pitch = restPitch(a)
  return Math.cos(pitch) * a.gear.height - Math.sin(pitch) * a.gear.main
}
export function foldTip(a, tip, angle, key = 'wing') {
  const root = a[key].z
  const y = tip.y
  tip.y = -(tip.z - root) * Math.sin(angle)
  tip.z = root + y * Math.sin(angle)
}
export function collisionProbes(a, failedSide, angle) {
  const probes = []
  const segment = (from, to, r) => {
    const length = Math.hypot(...from.map((v, i) => to[i] - v))
    const n = Math.max(1, Math.ceil(length / (1.3 * r)))
    for (let i = 0; i <= n; i++) probes.push([...from.map((v, j) => v + ((to[j] - v) * i) / n), r])
  }
  for (const key of ['wing', 'lower', 'tail', 'fin']) {
    if (!a[key]) continue
    for (const side of key === 'fin' ? [1] : [-1, 1]) {
      const root = section(a, key, 0),
        tip = section(a, key, side)
      if ((key === 'wing' || key === 'lower') && side === failedSide) foldTip(a, tip, angle, key)
      for (const edge of [0, 0.45, 0.82]) {
        const vertex = (p) => [p.x + (0.25 - edge) * p.chord, p.y, p.z]
        segment(vertex(root), vertex(tip), 0.046)
      }
    }
  }
  const sections = a.body.sections
  for (let i = 1; i < sections.length; i++) {
    const p = sections[i - 1],
      q = sections[i]
    segment([p.x, 0, p.z], [q.x, 0, q.z], (p.width + q.width + p.height + q.height) / 8)
  }
  for (const prop of a.props) {
    const rim = (sign) => prop.r.map((x, i) => x + sign * prop.R * prop.e1[i])
    segment(rim(-1), rim(1), 0.03)
  }
  for (const point of wheels(a)) probes.push([...point, a.gear.radius])
  return probes
}
export function hull(a) {
  const lower = [],
    upper = []
  const sections = a.body.sections
  for (const p of sections) {
    const kind = p === sections[0] ? 'nose' : p === sections.at(-1) ? 'rear' : 'belly'
    lower.push({ x: p.x, y: 0, z: p.z + p.height / 2, kind })
    upper.push({ x: p.x, y: 0, z: p.z - p.height / 2, kind: 'roof' })
  }
  // Test the lowest part first. The remaining stations can touch
  // earlier when the aircraft pitches up or down.
  lower.sort((p, q) => q.z - p.z)
  return [
    { ...section(a, 'wing', 1), kind: 'right' },
    { ...section(a, 'wing', -1), kind: 'left' },
    ...(a.lower ? [1, -1].map((f) => ({ ...section(a, 'lower', f), kind: f > 0 ? 'right' : 'left', wing: 'lower' })) : []),
    { ...section(a, 'fin', 1), kind: 'fin' },
    ...lower,
    ...upper,
    ...a.props.map(({ r, R, a: axis }, engine) => {
      const norm = Math.sqrt(1 - axis[2] ** 2)
      return {
        x: r[0] - (R * axis[0] * axis[2]) / norm,
        y: r[1] - (R * axis[1] * axis[2]) / norm,
        z: r[2] + R * norm,
        prop: true,
        engine,
      }
    }),
  ]
}

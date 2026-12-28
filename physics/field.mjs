import * as home from './fields/home.mjs'
import { runway } from './fields/home.mjs'
export * from './fields/home.mjs'

// Places and limits of the challenges.
export const course = {
  mark: runway.aim,
  final: { back: 32, side: -12, high: 2 },
  pass: { half: 30, top: 4, side: 6 },
  pylons: { half: 75, y: -25, height: 9, top: 40, lengths: 4 },
  // Rising air: up to `strength` in the middle, sinking slowly around it.
  thermal: { x: 25, y: -52, radius: 26, strength: 2.6 },
  release: { x: -45, y: -30, height: 40, seconds: 90 },
  hover: 60,
}
export function sockAngles(time, wind) {
  return [
    Math.PI - ((wind.fromDeg || 0) * Math.PI) / 180,
    -1.42 + 0.067 * Math.sin(time * 4) + Math.min(1, (wind.speed || 0) / 5) * 1.34,
  ]
}
// Keep one spatial index per immutable layout, shared by simultaneous flights.
const forests = new WeakMap()
const cell = (x, y) => Math.floor(x / 10) * 1024 + Math.floor(y / 10)
function forestIndex(trees) {
  if (forests.has(trees)) return forests.get(trees)
  const cells = new Map()
  for (const obj of trees) {
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) {
        const id = cell(obj.x + i * 10, obj.y + j * 10)
        if (!cells.has(id)) cells.set(id, [])
        cells.get(id).push(obj)
      }
  }
  forests.set(trees, cells)
  return cells
}

// Rectangular pavement in runway coordinates, including the link to the apron.
export function paved(field, x, y) {
  const { halfLength, halfWidth } = field?.runway ?? runway
  if (Math.abs(x) <= halfLength && Math.abs(y) <= halfWidth) return true
  if (!field?.strips) return false
  return field.strips.some((p) => {
    const u = x - p.x, v = y - p.y
    return Math.abs(u * p.c + v * p.s) <= p.length / 2 && Math.abs(v * p.c - u * p.s) <= p.width / 2
  })
}
export function forestHit(tree, x, y, h, r) {
  const H = tree.h
  if (h > H * 1.01 + r) return false
  const d = (x - tree.x) ** 2 + (y - tree.y) ** 2
  if (h < 0.41 * H && d < (0.025 * H + r) ** 2) return true
  if (!tree.pine) return d < (0.31 * H + r) ** 2 * (1 - ((h - 0.56 * H) / (0.42 * H + r)) ** 2)
  return (
    h > 0.12 * H - r &&
    d < (Math.min(0.22 * H, Math.max((0.76 * H - h) * 0.345, (1.005 * H - h) * 0.28)) + r) ** 2
  )
}
function fixtureHit(s, x, y, h, r, { hangars, pole, blocks }) {
  const fence = s.field?.fence
  if (fence && Math.abs(x - fence[0]) < r + 0.02 && y >= fence[1] - r && y <= fence[2] + r && h < fence[3] + r)
    return 'obstacle'
  if (blocks) for (const [cx, up, cy, w, height, depth] of blocks) {
    if (Math.abs(x - cx) < w / 2 + r && Math.abs(y - cy) < depth / 2 + r && Math.abs(h - up) < height / 2 + r)
      return 'obstacle'
  }
  for (const [cx, cy, width] of hangars) {
    const side = Math.abs(y - cy)
    if (Math.abs(x - cx) < width * 0.5 + 0.35 + r && side < 4.3 + r && h < 5.5 - 0.32 * side + r)
      return 'hangar'
  }
  const dx = x - pole[0],
    dy = y - pole[1],
    dz = h - pole[2]
  if (dz < 0.05 + r && dx * dx + dy * dy < (0.045 + r) ** 2) return 'windsock'
  if (dx * dx + dy * dy + dz * dz > (1.7 + r) ** 2) return
  const [az, pitch] = sockAngles(s.time, s.wind)
  const u = Math.cos(az) * Math.cos(pitch),
    v = -Math.sin(az) * Math.cos(pitch),
    w = Math.sin(pitch)
  const along = Math.min(1.45, Math.max(0, dx * u + dy * v + dz * w))
  if ((dx - along * u) ** 2 + (dy - along * v) ** 2 + (dz - along * w) ** 2 < (0.21 - 0.093 * along + r) ** 2)
    return 'windsock'
}
export function collision(s) {
  if (-s.z > (s.field ? 40 : 13)) return
  const field = s.field ?? home
  const { pole, hangars, trees, bounds } = field
  const nearFixture =
    -s.z < 7 &&
    ((bounds && s.x > bounds.left && s.x < bounds.right && s.y > bounds.back && s.y < bounds.front) ||
      (Math.abs(s.x - pole[0]) < 3 && Math.abs(s.y - pole[1]) < 3) ||
      hangars.some(([x, y, d]) => Math.abs(s.x - x) < d * 0.5 + 2 && Math.abs(s.y - y) < 6))
  const nearby = forestIndex(trees).get(cell(s.x, s.y))
  const buildings = field.nearby?.(s.x, s.y)
  if (!nearFixture && !nearby && !buildings) return
  const { m } = s
  for (const [u, v, w, r] of s.probes) {
    const x = s.x + m[0] * u + m[1] * v + m[2] * w
    const y = s.y + m[3] * u + m[4] * v + m[5] * w
    const h = -s.z - m[6] * u - m[7] * v - m[8] * w
    if (nearFixture) {
      const hit = fixtureHit(s, x, y, h, r, field)
      if (hit) return hit
    }
    const up = h + (s.field ? s.floor : 0)
    if (nearby) for (const obj of nearby) if (forestHit(obj, x, y, up - (obj.z ?? 0), r)) return 'tree'
    if (buildings) for (const b of buildings) {
      if (up > b.z + b.h + r) continue
      const u = x - b.x, v = y - b.y
      if (Math.abs(u * b.cos + v * b.sin) < b.w / 2 + r && Math.abs(v * b.cos - u * b.sin) < b.d / 2 + r)
        return 'obstacle'
    }
  }
}

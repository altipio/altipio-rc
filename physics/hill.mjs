// The slope: a grass hill facing the wind, and the air that flows over it. Metres, seconds.
//
// The ground only depends on the distance to the crest line, `d`, positive behind it. The crest
// line itself winds slowly along x. The pilot stands at x = 0, d = 1, height 0, and the wind
// comes from the west, from negative y.
import { rng } from './atmosphere.js'
import { forestHit, runway } from './field.mjs'
const { abs, sin, cos, exp, log, log1p, hypot, max, min, sqrt, PI, floor, tanh } = Math
const rad = PI / 180
const smooth = (a, b, x) => {
  const t = min(1, max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

export const FLAT = 74 // width of the flat top
const BASE = -62 // the valley
const STEP = 0.5,
  FROM = -420,
  TO = 520
// Angle of the ground along the wind, positive when it climbs.
const front = (d) => 31 * rad * smooth(-136, -91, d) * (1 - smooth(-15, 0, d))
const back = (d) => 12.5 * rad * smooth(FLAT, FLAT + 26, d)
const profile = (() => {
  const n = (TO - FROM) / STEP + 1,
    at = (i) => FROM + i * STEP,
    zero = -FROM / STEP
  const out = new Float64Array(n)
  for (let i = zero; i > 0; i--) out[i - 1] = out[i] - Math.tan(front(at(i - 0.5))) * STEP
  // The front is scaled a little to arrive in the valley exactly.
  const scale = BASE / out[0]
  for (let i = 0; i < zero; i++) out[i] *= scale
  // Behind, the ground goes down to the valley too, and ends with a long foot.
  let h = 0
  for (let i = zero; i < n - 1; i++) {
    h -= Math.tan(back(at(i + 0.5)) * smooth(0, 16, h - BASE) + 0.0004 * (h < -1)) * STEP
    out[i + 1] = max(BASE, h)
  }
  return out
})()
// Height and slope of the ground at a distance from the crest, smooth between samples.
function sample(d, slope) {
  const u = min(TO - 1.01, max(FROM + 1, d)) - FROM,
    i = floor(u / STEP),
    t = u / STEP - i
  const a = profile[i - 1],
    b = profile[i],
    c = profile[i + 1],
    e = profile[i + 2]
  const m = (c - a) / 2,
    k = (e - b) / 2
  if (slope) return ((6 * t * t - 6 * t) * (b - c) + (3 * t * t - 4 * t + 1) * m + (3 * t * t - 2 * t) * k) / STEP
  return (2 * t ** 3 - 3 * t * t + 1) * b + (t ** 3 - 2 * t * t + t) * m + (3 * t * t - 2 * t ** 3) * c + (t ** 3 - t * t) * k
}
// The crest line, a bowl on the pilot's left and a spur on the right, straight where one stands.
const bend = (x) => 13 * (1 - exp(-((x / 95) ** 2))) * sin(x / 88 + 0.35) + (x / 210) ** 2 * 9
const bendSlope = (x) => (bend(x + 0.05) - bend(x - 0.05)) / 0.1
export const crest = bend
// Far to the left and to the right the hill gets lower.
const share = (x) => 1 - 0.72 * smooth(230, 520, abs(x))
export const height = (x, y) => {
  const d = y - bend(x),
    k = share(x)
  return d >= 0 && d <= FLAT ? (1 - k) * BASE : BASE + k * (sample(d) - BASE)
}
// Height of the ground, and how it climbs along x and y.
export function ground(x, y, out) {
  const d = y - bend(x)
  if (d >= 0 && d <= FLAT && abs(x) <= 230) {
    out[0] = out[1] = out[2] = 0
    return out
  }
  const k = share(x),
    h = sample(d) - BASE,
    s = k * sample(d, true)
  out[0] = BASE + k * h
  out[1] = -s * bendSlope(x) + ((share(x + 0.1) - share(x - 0.1)) / 0.2) * h
  out[2] = s
  return out
}

// Steady flow without friction over a ground of any shape, in two dimensions. Vortices hidden
// under the ground, each with its mirror image below the base, are chosen so that the ground is
// a streamline: the flow follows it exactly, however steep it is.
export function overflow(shape, base, from, to, step = 6) {
  // Closer together where the ground is low, since they must hide in it.
  const sources = [],
    points = []
  for (let d = from; d < to; ) {
    const h = shape(d) - base,
      size = min(step, max(0.07 * step, 0.45 * h))
    if (h > size) sources.push([d, h - 1.7 * size > 0.2 * h ? h - 1.7 * size : 0.2 * h])
    for (let i = 0; i < 3; i++) points.push(d + (size * i) / 3)
    d += size
  }
  const n = sources.length
  // Least squares, slightly damped.
  const A = Array.from({ length: n }, () => new Float64Array(n + 1))
  const row = new Float64Array(n)
  for (const d of points) {
    const h = shape(d) - base
    if (h < 0.02) continue
    for (let i = 0; i < n; i++) {
      const [x, z] = sources[i]
      row[i] = 0.5 * log(((d - x) ** 2 + (h - z) ** 2) / ((d - x) ** 2 + (h + z) ** 2))
    }
    for (let i = 0; i < n; i++) {
      for (let k = i; k < n; k++) A[i][k] += row[i] * row[k]
      A[i][n] -= row[i] * h
    }
  }
  for (let i = 0; i < n; i++) {
    A[i][i] *= 1 + 1e-9
    A[i][i] += 1e-7
    for (let k = 0; k < i; k++) A[i][k] = A[k][i]
  }
  for (let i = 0; i < n; i++) {
    let best = i
    for (let k = i + 1; k < n; k++) if (abs(A[k][i]) > abs(A[best][i])) best = k
    ;[A[i], A[best]] = [A[best], A[i]]
    for (let k = i + 1; k < n; k++) {
      const f = A[k][i] / A[i][i]
      if (f) for (let l = i; l <= n; l++) A[k][l] -= f * A[i][l]
    }
  }
  const g = new Float64Array(n)
  for (let i = n - 1; i >= 0; i--) {
    let v = A[i][n]
    for (let k = i + 1; k < n; k++) v -= A[i][k] * g[k]
    g[i] = v / A[i][i]
  }
  // For a wind of 1 m/s: speed along d, speed upwards, and height above the base, far upwind, of
  // the air that passes here.
  return (d, up, out) => {
    const h = up - base
    let along = 1,
      rise = 0,
      origin = h
    for (let i = 0; i < n; i++) {
      const [x, z] = sources[i],
        X = d - x,
        a = h - z,
        b = h + z,
        p = X * X + a * a,
        q = X * X + b * b
      along += g[i] * (a / p - b / q)
      rise -= g[i] * (X / p - X / q)
      origin += 0.5 * g[i] * log(p / q)
    }
    out[0] = along
    out[1] = rise
    out[2] = origin
    return out
  }
}

// The flow is kept in a table, by distance to the crest and height above the ground.
const D = 2,
  EDGE = 400,
  LAYERS = [0, 0.5, 1, 1.75, 2.75, 4, 6, 8.5, 12, 16, 21, 28, 37, 48, 62, 80, 105, 140, 190, 260]
const ROUGH = 0.03 // short grass, as on the field
let table
function prepare() {
  const flow = overflow((d) => sample(d), BASE, FROM + 20, TO - 20)
  const columns = (2 * EDGE) / D + 1,
    n = LAYERS.length
  const data = new Float32Array(columns * n * 3),
    out = [0, 0, 0]
  for (let i = 0; i < columns; i++) {
    const d = i * D - EDGE,
      g = sample(d)
    for (let k = 0; k < n; k++) {
      flow(d, g + LAYERS[k], out)
      if (!k) out[2] = 0
      data.set([out[0], out[1], max(0, out[2])], 3 * (i * n + k))
    }
  }
  return data
}
const layerOf = Uint8Array.from({ length: 261 * 4 }, (_, i) => {
  let k = LAYERS.length - 2
  while (k > 0 && LAYERS[k] > i / 4) k--
  return k
})
const air = [0, 0, 0]
function lookup(d, h) {
  table ??= prepare()
  const n = LAYERS.length
  const u = (min(EDGE - 0.001, max(-EDGE, d)) + EDGE) / D,
    i = floor(u),
    s = u - i
  const over = min(259.9, max(0, h)),
    k = layerOf[floor(over * 4)],
    t = (over - LAYERS[k]) / (LAYERS[k + 1] - LAYERS[k])
  for (let c = 0; c < 3; c++) {
    const a = 3 * (i * n + k) + c,
      b = a + 3 * n
    air[c] = (1 - s) * ((1 - t) * table[a] + t * table[a + 3]) + s * ((1 - t) * table[b] + t * table[b + 3])
  }
  return air
}
// Wind of the free air as a share of its value `far` above the valley. Each streamline keeps the
// speed it had upwind, slower near the ground: the usual logarithmic profile.
const sheared = (origin) => log1p(origin / ROUGH)
let reference, calm
// Mean wind, for a wind of 1 m/s measured 2 m above the head of the crest: along y, upwards, and
// how much rougher the air is than in front of the hill.
export function breeze(x, y, h, out) {
  if (!reference) {
    const a = lookup(1, 2)
    reference = a[0] * sheared(a[2])
    // The gusts of the plain arrive unchanged in a wind that has grown: the air of the crest is
    // smoother than its speed would tell.
    const b = lookup(-300, 2)
    calm = (b[0] * sheared(b[2])) / reference
  }
  const d = y - bend(x),
    a = lookup(d, h),
    f = sheared(a[2]) / reference
  // Far above and far away the wind stops growing.
  out[0] = a[0] * f
  out[1] = a[1] * f * share(x)
  // Behind the flat top the air is torn. Its turbulence spreads with the distance.
  const behind = d - FLAT + 8
  const wake = behind > 0 ? max(0, 1 - abs(h + sample(d) + 6) / (13 + 0.12 * behind)) * smooth(0, 35, behind) * (1 - smooth(120, 330, behind)) : 0
  out[2] = calm * (1 + 2.2 * wake)
  return out
}
export const slopeOf = (d) => Math.atan(sample(d, true)) / rad

// What stands on the hill. The trees can be hit, like those of the field.
export const pole = [-9, 9, 3.2]
export const mark = { x: 0, y: 32 }
export const start = { x: 0, y: -0.5 }
export const stand = 1.6 // the pilot, on the edge
// Places and limits of the challenges of the slope. Ten lengths of 100 m, as in slope races.
export const course = {
  race: { half: 50, top: 60, lengths: 10 },
  lift: { x: -24, y: -24, seconds: 90 },
  final: { back: 8, side: -9, high: 2 },
}
export const trees = (() => {
  const rand = rng(77),
    list = []
  while (list.length < 420) {
    const x = (rand() - 0.5) * 860,
      d = -330 + rand() * 640
    const y = d + bend(x)
    // Woods in the valley and behind the hill. The slope itself, the top and its approach are free.
    const flying = abs(x) < 210 && d > -190 && d < FLAT + 105
    const woods = sin(x / 47 + 1.3) + sin(d / 39 + x / 90) + 0.6 * sin(x / 21)
    if (flying || woods < 0.25 || hypot(x, y) > 430) continue
    list.push({ x, y, h: 5 + rand() * 9, pine: rand() < 0.45 + 0.25 * sin(x / 60) })
  }
  // A few bushes and thorn trees where the wind leaves them alone.
  for (const [x, d, h] of [[-150, -62, 2.6], [-132, -84, 3.1], [146, -44, 2.4], [168, -71, 3.4], [121, -103, 2.8], [-176, -34, 2.2], [-96, -128, 3.2], [92, -139, 3.6], [-104, 62, 3.2], [-118, 48, 2.7], [128, 60, 3.3], [141, 66, 2.9]])
    list.push({ x, y: d + bend(x), h, pine: false })
  return list.map((t) => ({ ...t, z: height(t.x, t.y) }))
})()
const cells = new Map()
const cell = (x, y) => floor(x / 10) * 1024 + floor(y / 10)
for (const tree of trees)
  for (let i = -1; i <= 1; i++)
    for (let j = -1; j <= 1; j++) {
      const id = cell(tree.x + i * 10, tree.y + j * 10)
      if (!cells.has(id)) cells.set(id, [])
      cells.get(id).push(tree)
    }

// Where the nose points, into the wind, and a landing told in the axes of the runway.
export const heading = -PI / 2
export const landing = ({ x, y, vx }) => ({ x: runway.aim + mark.y - y, y: x - mark.x, ...(vx != null && { lateral: vx }) })

export function collision(s) {
  const nearby = cells.get(cell(s.x, s.y)),
    by = abs(s.x - pole[0]) < 4 && abs(s.y - pole[1]) < 4 && -s.z < 7
  if (!nearby && !by) return
  const { m } = s
  for (const [u, v, w, r] of s.probes) {
    const x = s.x + m[0] * u + m[1] * v + m[2] * w
    const y = s.y + m[3] * u + m[4] * v + m[5] * w
    const up = -s.z - m[6] * u - m[7] * v - m[8] * w
    if (by && up < pole[2] + 0.05 + r && (x - pole[0]) ** 2 + (y - pole[1]) ** 2 < (0.045 + r) ** 2) return 'windsock'
    if (nearby) for (const tree of nearby) if (forestHit(tree, x, y, up - tree.z, r)) return 'tree'
  }
}

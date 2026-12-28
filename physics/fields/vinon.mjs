import surroundings from './vinon-surroundings.json' with { type: 'json' }
// Metres along the main runway towards the east, then across it towards the south.
export const heading = 112.6
// Usual departure towards the west, opposite the positive survey axis.
export const reverse = true
const angle = (heading - 90) * Math.PI / 180
const cos = Math.cos(angle), sin = Math.sin(angle)
export function plan(u, v) {
  const east = (u - 596.5) / 2.4, south = (v - 645) / 2.4
  return [(east * cos + south * sin), (south * cos - east * sin)]
}
export const runway = { halfLength: 57.7, halfWidth: 5.2, aim: 35 }
function strip(x, y, length, width, degrees) {
  const a = degrees * Math.PI / 180
  return { x, y, length, width, c: Math.cos(a), s: Math.sin(a) }
}
// The public, equipment and road are on the negative-y side. Keep the
// circuit on the opposite side and stop short of the road to the east.
export const id = 'vinon'
export const course = {
  area: { left: -195, right: 142, near: -4.5, far: 145 },
  records: 'west',
  start: 40,
  mark: 26,
  final: { back: 32, side: 12, high: 2 },
  pass: { half: 30, top: 4, side: 4.5, flag: 5.5 },
  pylons: { half: 75, y: 54, height: 9, top: 40, lengths: 4 },
  thermal: { x: -25, y: 56, radius: 26, strength: 2.6 },
  release: { x: 45, y: 34, height: 40, seconds: 90 },
  hover: 60,
  rolls: true,
  short: true,
}
export const strips = [
  strip(-18.5, 27.3, 69, 7.5, 46.5),
  strip(-18, -17.5, 25, 2, 90),
  strip(-15, -29, 28, 3.8, 0),
]
export const pole = [-16, -24, 4]
export const hangars = []
export const pilotX = -8
export const pilotSide = -1
export const minSetback = 8
export const slab = { x: pilotX, y: -7.6, width: 0.65, depth: 0.45 }
// Evergreen oaks in the two plantations, with a few muted brown crowns.
// Each palette runs from the shaded interior to the tips in direct sun.
export const foliage = [
  ['#1b2b24', '#30452c', '#526637', '#889357'],
  ['#202e21', '#3c502b', '#64753e', '#9ca562'],
  ['#302d26', '#574737', '#80654b', '#ac9069'],
  ['#182c27', '#294534', '#476441', '#7f935f'],
]
export const trees = []
// Rows run roughly perpendicular to the northern road. Keep gaps in the western orchard.
function orchard(u, v, rows, spacing, step, height, dense = false) {
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < 420 / step; j++) {
      if (i === 3 && rows > 6 && j % 4) continue
      const [x, y] = plan(u + spacing * i + j * step * 0.34, v + spacing * i * 0.34 - j * step)
      const h = height * (1 + 0.17 * Math.sin(i * 84 + j * 7))
      trees.push({ x, y, h, pine: false, dense })
    }
  }
}
orchard(192, 335, 11, 16, 16, 5.4)
orchard(896, 583, 5, 18, 19, 9.2, true)

// Shared drawing and collision boxes [x, elevation, y, width, height, depth, colour].
export const blocks = []
const steel = '#525f63', white = '#edece5', stone = '#bdb6a6'
function block(x, up, y, w, h, d, colour) {
  blocks.push([x, up, y, w, h, d, colour])
}
// Open shelter, corrugated roof, back wall and half-height partition.
block(1.3, 2.68, -26.7, 4.8, 0.14, 6, white)
for (let i = 0; i < 20; i++) block(-1 + 0.24 * i, 2.77, -26.7, 0.056, 0.05, 6, '#d7dce0')
for (const x of [-0.9, 3.5]) {
  for (const y of [-29.5, -23.9]) block(x, 1.3, y, 0.11, 2.6, 0.11, steel)
  block(x, 2.54, -26.7, 0.12, 0.15, 5.8, steel)
}
block(1.3, 1.3, -29.5, 4.4, 2.6, 0.12, '#d1c5a5')
block(-0.9, 0.45, -26.7, 0.1, 0.9, 5.5, white)
function table(x, y, across = false) {
  block(x, 0.85, y, across ? 1 : 2.4, 0.14, across ? 2.4 : 1, stone)
  for (const k of [-0.84, 0.84])
    block(x + (across ? 0 : k), 0.39, y + (across ? k : 0), across ? 0.85 : 0.2, 0.78, across ? 0.2 : 0.85, '#978e7a')
}
for (const x of [-28, -25.4, -22.8, -20.2, -13.2, -10.6, -8, -5.4]) table(x, -26.7)
for (const [x, y] of [[5, -35], [12, -39], [10, -33], [15, -35]]) table(x, y, x === 5 || x === 15)
// A few parked cars from the drone views. Keep the entrance clear.
for (const [x, colour] of [[-27, '#526785'], [-24, '#8e3932'], [-12, white], [-4, '#afbdc5']]) {
  block(x, 0.62, -34.5, 1.82, 0.76, 4.25, colour)
  block(x, 1.2, -34.7, 1.62, 0.42, 2.64, '#35434b')
  block(x, 1.46, -34.7, 1.6, 0.1, 2.5, colour)
  for (const side of [-1, 1]) {
    block(x + side * 0.6, 0.8, -32.35, 0.4, 0.14, 0.06, '#f4eccd')
    for (const axle of [-1.35, 1.35]) block(x + side * 0.81, 0.25, -34.5 + axle, 0.23, 0.5, 0.52, '#26282b')
  }
}
// Leave the taxiway clear. The fence runs from its eastern edge to the
// shelter, with 1.5 m of grass between the posts and the runway edge.
const post = 0.036
const first = strips[1].x + strips[1].width / 2 + post / 2
const last = 1.3
const line = -runway.halfWidth - 1.5 - post / 2
for (let i = 0; i <= 6; i++)
  block(first + (last - first) * i / 6, 0.41, line, post, 0.82, post, '#214631')
// One collision box for the entire mesh. The renderer draws individual wires.
block((first + last) / 2, 0.3, line, last - first, 0.6, 0.004, 'wire')
export const bounds = {
  left: Math.min(...blocks.map(([x,,, w]) => x - w / 2)) - 3,
  right: Math.max(...blocks.map(([x,,, w]) => x + w / 2)) + 3,
  back: Math.min(...blocks.map(([,, y,,, d]) => y - d / 2)) - 3,
  front: Math.max(...blocks.map(([,, y,,, d]) => y + d / 2)) + 3,
}

// Control points on the 1200 px, north-up reference. Only the surveyed
// geometry is used to paint the landscape, including the unpaved parking.
export const parcels = [
  ['#ac9468', [[-800,-600],[385,-600],[67,330],[-800,40]]],
  ['#888352', [[385,-600],[740,-600],[364,435],[67,330]]],
  ['#526537', [[740,-600],[1340,-600],[874,600],[364,435]]],
  ['#807c4a', [[1340,-600],[1580,-600],[980,632],[874,600]]],
  ['#627143', [[1580,-600],[2000,-600],[2000,980],[980,632]]],
  ['#898354', [[-800,40],[450,460],[-95,2000],[-800,2000]]],
  ['#ae965f', [[980,632],[2000,980],[2000,2000],[860,2000]]],
  ['#a8a16b', [[406,613],[433,533],[453,500],[627,551],[753,592],[791,647],[782,705],[742,752],[670,777],[555,812],[509,802],[474,703],[443,662]]],
  ['#c5b794', [[548,547],[623,576],[630,559],[555,529]]],
  ['#b2a689', [[552,562],[630,595],[634,577],[558,547]]],
]
export const roads = [
  [7, [[-800,32],[443,463],[920,623],[980,632],[2000,975]]],
  [5, [[985,636],[1580,-1000]]],
  [8, [[978,630],[963,678],[910,1110],[810,2000]]],
  [6, [[953,739],[1140,834],[1600,1080]]],
  [3.5, [[628,527],[619,540],[600,544],[587,557]]],
]
// Ground samples are relative to the field, spaced 20 m apart. Match the
// two triangles of each rendered cell. The club itself stays level.
export const { airfield, woods } = surroundings
const samples = Uint8Array.from(atob(surroundings.grid), c => c.charCodeAt(0))
export function height(x, y) {
  const u = Math.max(0, Math.min(120, x / 20 + 60))
  const v = Math.max(0, Math.min(120, y / 20 + 60))
  const i = Math.min(119, Math.floor(u)), j = Math.min(119, Math.floor(v))
  const a = u - i, b = v - j, k = i + j * 121
  const z = a + b < 1
    ? samples[k] * (1 - a - b) + samples[k + 1] * a + samples[k + 121] * b
    : samples[k + 122] * (a + b - 1) + samples[k + 1] * (1 - b) + samples[k + 121] * (1 - a)
  return (z - 64) / 2
}
for (const [x, y] of surroundings.trees)
  trees.push({ x, y, z: height(x, y), h: 5 + 2.2 * Math.cos(x * y), pine: false })

// Simplified footprints from BD TOPO. The parking positions of gliders
// on the apron are illustrative, unlike the mapped hangar footprints.
export const buildings = surroundings.buildings.map(([x, y, w, d, h, angle, kind]) =>
  ({ x, y, w, d, h, z: height(x, y), angle: angle * Math.PI / 180, kind }))
// The head house rises above the storage bins. The IGN surface grid
// reaches 323 m here, about 25 m above ground.
buildings.push({ x: 643, y: -148, w: 8, d: 9, h: 25, z: height(643, -148), angle: 0, kind: 2 })
export const gliders = [-192, -169, -146]
for (const x of gliders) {
  const y = 755, z = height(x, y)
  for (const [w, d, h, offset] of [[16, 1.1, 1.1, 0], [.72, 7, 1.28, 0], [3, .7, 1.95, 3]])
    buildings.push({ x, y: y + offset, w, d, h, z, angle: 0, kind: 3 })
}
const cells = new Map()
const cell = (x, y) => Math.floor(x / 50) * 1024 + Math.floor(y / 50)
for (const house of buildings) {
  const { x, y, w, d, angle } = house
  house.cos = Math.cos(angle)
  house.sin = Math.sin(angle)
  const r = Math.hypot(w, d) / 2 + 3
  for (let u = x - r; u <= x + r + 50; u += 50)
    for (let v = y - r; v <= y + r + 50; v += 50) {
      const key = cell(u, v)
      if (!cells.has(key)) cells.set(key, [])
      cells.get(key).push(house)
    }
}
export const nearby = (x, y) => cells.get(cell(x, y))

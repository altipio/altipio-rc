import assert from 'node:assert/strict'
import * as vinon from '../physics/fields/vinon.mjs'
import { Challenge, available, list, mapOf, record, total } from '../src/challenges.js'
import { collect, parse, restore } from '../src/backup.js'

const data = new Map()
const storage = globalThis.localStorage = {
  get length() { return data.size },
  key: i => [...data.keys()][i],
  getItem: key => data.get(key) ?? null,
  setItem: (key, value) => data.set(key, value),
  removeItem: key => data.delete(key),
}
// A 0.4.0 file can have Vinon selected but cannot tell us where a score was won.
const legacy = { 'alouette.pass': 81, 'sillage.race': 120, 'mesange.precision': 4 }
const old = JSON.stringify({ format: 'vol-rc-backup', version: 1, data: { settings: { site: 2 }, records: legacy } })
restore(storage, parse(old).data)
assert.equal(record('alouette', 'pass', vinon), undefined)
assert.deepEqual(total('alouette'), [2, 9])
assert.deepEqual(total('alouette', vinon), [0, 9])
const pass = () => new Challenge('alouette', 'pass', vinon)
pass().end(96)
pass().end(75)
assert.equal(list('alouette', false, vinon).find(c => c.kind === 'pass').best, 96)
assert.deepEqual(total('alouette', vinon), [3, 9])
const exported = collect(storage)
data.clear()
restore(storage, parse(exported).data)
assert.deepEqual(parse(collect(storage)).data.records, { ...legacy, 'vinon.alouette.pass': 96 })
new Challenge('alouette', 'pass').end(103)
assert.equal(record('alouette', 'pass', vinon), 96)
assert.equal(record('alouette', 'pass'), 103)
restore(storage, parse(old).data)
assert.deepEqual(parse(collect(storage)).data.records, legacy)

const { area, mark, pylons, thermal, pass: gate } = vinon.course
assert.deepEqual(available('alouette', false, { course: { short: true } }).map(([k]) => k), ['short'])
assert(mapOf('precision', vinon.course).includes('cx="' + mark + '"'))
assert(mapOf('pylons', vinon.course).includes('cy="' + pylons.y + '"'))
assert(mapOf('thermal', vinon.course).includes('cy="' + thermal.y + '"'))
assert(gate.half < vinon.runway.halfLength && gate.side <= vinon.runway.halfWidth)
assert(thermal.y - thermal.radius > 0 && thermal.y + thermal.radius < area.far)
assert(area.near > vinon.bounds.front && area.near > vinon.pole[1] + 2)
for (const { x, y, h } of vinon.trees)
  assert(x + h < area.left || x - h > area.right || y + h < area.near || y - h > area.far)
for (const { x, y, w, d } of vinon.buildings) {
  const r = Math.hypot(w, d) / 2
  assert(x + r < area.left || x - r > area.right || y + r < area.near || y - r > area.far)
}
// Sample the entire width of each road with one metre to spare.
for (const [width, path] of vinon.roads) {
  const points = path.map(p => vinon.plan(...p))
  const r = width / 2 + 1
  for (let i = 1; i < points.length; i++) {
    const [u, v] = points[i-1], [x, y] = points[i]
    const n = Math.ceil(Math.hypot(x-u, y-v))
    for (let j = 0; j <= n; j++) {
      const a = u + (x-u)*j/n, b = v + (y-v)*j/n
      assert(a+r < area.left || a-r > area.right || b+r < area.near || b-r > area.far)
    }
  }
}
const attempt = pass()
attempt.watch({ x: 0, y: -7 })
assert(attempt.over && attempt.failed)
const missed = new Challenge('alouette', 'precision', vinon)
missed.landed({ landing: { x: mark, y: 6 } }, { x: mark, y: 6 })
assert(missed.failed)
assert.deepEqual(parse(collect(storage)).data.records, legacy)

// The wheeled trainer and the hand-launched glider have independent scores.
new Challenge('loriot', 'precision', vinon).end(2)
new Challenge('loriot', 'precision').end(3)
assert.equal(record('mesange', 'precision'), 4)
assert.equal(record('mesange', 'precision', vinon), undefined)
assert.equal(record('loriot', 'precision'), 3)
assert.equal(record('loriot', 'precision', vinon), 2)

console.log('Challenge area, records, old and new backups OK')

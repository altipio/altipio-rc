import assert from 'node:assert/strict'
import * as vinon from '../physics/fields/vinon.mjs'
import { Challenge, available, list, mapOf, record, formerRecord, total } from '../src/challenges.js'
import { collect, parse, restore } from '../src/backup.js'

const data = new Map()
const storage = globalThis.localStorage = {
  get length() { return data.size },
  key: i => [...data.keys()][i],
  getItem: key => data.get(key) ?? null,
  setItem: (key, value) => data.set(key, value),
  removeItem: key => data.delete(key),
}
// Preserve both the original untagged results and eastbound Vinon results.
const legacy = { 'alouette.pass': 81, 'sillage.race': 120, 'mesange.precision': 4, 'vinon.alouette.pass': 102 }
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
assert.deepEqual(parse(collect(storage)).data.records, { ...legacy, 'vinon.west.alouette.pass': 96 })
new Challenge('alouette', 'pass').end(103)
assert.equal(record('alouette', 'pass', vinon), 96)
assert.equal(record('alouette', 'pass'), 103)
restore(storage, parse(old).data)
assert.deepEqual(parse(collect(storage)).data.records, legacy)

const { area, mark, start, release, pylons, thermal, pass: gate } = vinon.course
assert.equal(pass().wind.fromDeg, 180)
assert(start > mark && mark > 0 && start < vinon.runway.halfLength)
assert(release.x > thermal.x && release.y > 0)
assert(vinon.strips[0].x < 0 && mark > vinon.strips[0].x + vinon.strips[0].length / 2)
assert.deepEqual(available('alouette', false, { course: { short: true } }).map(([k]) => k), ['short'])
assert(mapOf('precision', vinon.course).includes('cx="' + mark + '"'))
assert(mapOf('pylons', vinon.course).includes('cy="' + pylons.y + '"'))
assert(mapOf('thermal', vinon.course).includes('cy="' + thermal.y + '"'))
assert(gate.half < vinon.runway.halfLength && gate.side <= vinon.runway.halfWidth)
assert(thermal.y - thermal.radius > 0 && thermal.y + thermal.radius < area.far)
// The collision search extends 3 m beyond the actual fixtures. Measure
// clearance to the surfaces, including the posts and the wire itself.
for (const [, , y, , , depth] of vinon.blocks) assert(area.near >= y + depth / 2 + 2)
assert(area.near > vinon.pole[1] + 2)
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

// Two aircraft received a smaller motor: a new record for the fast pass, the old one still shown.
const kept = JSON.parse(storage.getItem('volrc.records'))
storage.setItem('volrc.records', JSON.stringify({ ...kept, 'percheron.pass': 107, 'percheron.short': 33, 'vinon.percheron.pass': 106 }))
assert.equal(record('percheron', 'pass'), undefined)
new Challenge('percheron', 'pass').end(89)
assert.equal(record('percheron', 'pass'), 89)
assert.equal(formerRecord('percheron', 'pass'), 107)
assert.equal(formerRecord('percheron', 'pass', vinon), 106)
assert.equal(record('percheron', 'short'), 33)
assert.equal(formerRecord('percheron', 'short'), undefined)
assert.equal(formerRecord('alouette', 'pass'), undefined)
// Results of 0.4.1 at Vinon, flown the other way, stay in sight as well.
assert.equal(formerRecord('alouette', 'pass', vinon), 102)
assert.equal(list('alouette', false, vinon).find((c) => c.kind === 'pass').former, 102)
const both = list('percheron').find((c) => c.kind === 'pass')
assert.deepEqual([both.best, both.former, both.stars], [89, 107, 2])

console.log('Challenge area, records, old and new backups OK')

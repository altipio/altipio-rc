import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { begin, Session } from '../src/session.js'
import { collision, paved } from '../physics/field.mjs'
import * as vinon from '../physics/fields/vinon.mjs'

const model = JSON.parse(readFileSync('avions/alouette.json'))
const s = begin({ model, field: 'vinon', wind: {} })
assert.equal(s.field, vinon)
const branch = vinon.strips[0]
assert(paved(vinon, branch.x, branch.y))
assert(!paved(null, branch.x, branch.y))
assert(!paved(vinon, branch.x - 4 * branch.s, branch.y + 4 * branch.c))
assert(paved(vinon, -18, -12))
assert(!paved(vinon, 59, 0))
assert(paved(null, 59, 0))

// Probe the openings as well as solid parts of the shelter, table and rail.
s.probes = [[0, 0, 0, 0.02]]
const hit = (x, y, h) => collision(Object.assign(s, { x, y, z: -h }))
assert.equal(hit(1.3, -26, 1.5), undefined)
assert.equal(hit(1.3, -26, 2.7), 'obstacle')
assert.equal(hit(-28, -26.7, 0.85), 'obstacle')
assert.equal(hit(-28, -26.7, 0.4), undefined)
assert.equal(hit(-24, -34, 1.2), 'obstacle')
assert.equal(hit(-26, -31, 0.94), 'obstacle')
assert.equal(hit(-16, -24, 2), 'windsock')
const tree = vinon.trees[0]
assert.equal(hit(tree.x, tree.y, tree.h / 2), 'tree')
assert.equal(hit(-58, -38, 1), undefined)

assert.equal(hit(-19.15, -20.5, 0.4), 'obstacle')
assert.equal(hit(-19.15, -20.5, 1), undefined)
const silo = vinon.buildings.find(b => b.kind === 2)
assert(silo.h > 15 && silo.z > 10)
s.floor = silo.z
assert.equal(hit(silo.x, silo.y, 10), 'obstacle')
assert.equal(hit(silo.x, silo.y, 30), undefined)
assert.equal(vinon.height(0, 0), 0)
assert(readFileSync('src/decor/vinon.webp').length <= 400000)

function circuit(field) {
  const state = begin({ model, field, demo: true })
  const flight = new Session(state, true)
  let peak = 0, result
  for (let i = 0; i < 1500 && !result; i++) {
    flight.advance(0.05, {}, d => { result = d })
    peak = Math.max(peak, -state.z)
  }
  assert(result?.landed && !state.broken && peak > 6 && result.run > 0)
  assert.deepEqual(state.damage, {})
  const { x, y, sink } = result.landing
  assert(paved(state.field, x, y) && paved(state.field, state.x, state.y))
  const data = { run: result.run, peak, x, y, sink, stop: state.x }
  console.log(field ?? 'home', data)
  return data
}
assert.deepEqual(circuit('vinon'), circuit())

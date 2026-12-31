import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { begin, actions, Session } from '../src/session.js'
import { pilotY } from '../src/framing.js'
import { collision, paved } from '../physics/field.mjs'
import * as vinon from '../physics/fields/vinon.mjs'

const model = JSON.parse(readFileSync('avions/alouette.json'))
const s = begin({ model, field: 'vinon', wind: {} })
assert.equal(s.field, vinon)
assert(s.x > 0 && s.m[0] < 0 && s.wind.fromDeg === 180)
const glider = JSON.parse(readFileSync('avions/mesange.json'))
for (const sign of [-1, 1]) {
  const options = { field: 'vinon', wind: { speed: 2, fromDeg: sign < 0 ? 180 : 0 } }
  const start = begin({ model, ...options })
  assert(sign * start.x < 0 && sign * start.m[0] > 0)
  const final = begin({ model, ...options, final: true })
  assert.equal(final.aim, -sign * 35)
  assert(sign * final.x < -35 && sign * final.vx > 0 && sign * final.windAtCG[0] < 0)
  const held = begin({ model: glider, ...options })
  actions.release(held)
  assert(sign * held.vx > 0 && sign * held.m[0] > 0)
}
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
assert.equal(hit(-26, -31, 0.94), undefined)
assert.equal(hit(-16, -24, 2), 'windsock')
const tree = vinon.trees[0]
assert.equal(hit(tree.x, tree.y, tree.h / 2), 'tree')
assert.equal(hit(-58, -38, 1), undefined)

const [cx, , cy, width] = vinon.blocks.find(b => b[6] === 'wire')
assert.equal(pilotY(vinon, 7), -8)
assert.equal(pilotY(vinon, 12), -12)
assert.equal(pilotY(null, 7), 7)
assert(pilotY(vinon) < vinon.slab.y && vinon.slab.y < cy)
assert.equal(hit(-8, -7.6, 0.02), undefined)
assert.equal(hit(-8, cy, 0.4), 'obstacle')
assert.equal(hit(-8, cy, 0.7), undefined)
assert.equal(hit(cx + width / 2, cy, 0.75), 'obstacle')
assert.equal(hit(cx - width / 2, cy, 0.75), 'obstacle')
for (let y = -24; y < -5.2; y += 0.1) {
  assert.equal(hit(-18, y, 0.4), undefined)
  assert.equal(hit(-19.15, y, 0.4), undefined)
}
// The full grass margin remains clear right up to the face of each post.
for (let x = -17; x <= 1.4; x += 0.02)
  assert.equal(hit(x, -vinon.runway.halfWidth - 1.47, 0.4), undefined)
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
const west = circuit('vinon'), home = circuit()
assert(west.x > 0 && home.x < 0)
for (const key of ['peak', 'sink', 'run']) assert(Math.abs(west[key] - home[key]) < 0.01)
for (const key of ['x', 'y', 'stop']) assert(Math.abs(west[key] + home[key]) < 0.05)

// Give only the demonstration pilot an offset reference for the circuit.
// Fly the real aircraft over the grass margin, touching down next to the mesh.
const wide = begin({ model, field: 'vinon', demo: true })
const session = new Session(wide, true)
const steer = session.pilot
const guide = Object.create(wide, { x: { writable: true }, y: { writable: true } })
let approach = false, finish
session.pilot = state => {
  guide.x = state.x + 47
  if (guide.x > 80) approach = true
  guide.y = state.y + (approach ? vinon.runway.halfWidth + 0.33 : 0)
  return steer(guide)
}
for (let i = 0; i < 1500 && !finish; i++) session.advance(0.05, {}, result => { finish = result })
assert(finish?.landed && !wide.broken && wide.x < cx - width / 2)
assert.deepEqual(wide.damage, {})
const { x, y } = finish.landing
assert(Math.abs(x - cx) < width / 2)
assert(y < -vinon.runway.halfWidth && y - wide.a.wing.span / 2 > cy)
console.log('Vinon grass margin', { x, y, stop: wide.x })

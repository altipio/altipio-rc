import { readdirSync, readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { create, angles, rad, step } from '../physics/flight.mjs'
import { trees, pole, hangars } from '../physics/field.mjs'
const [trainer, sport] = ['alouette', 'fleche'].map((n) => JSON.parse(readFileSync('avions/' + n + '.json')))
const tree = trees.find((t) => t.h > 6)
for (const [label, x, y, h] of [
  ['tree', tree.x, tree.y, 1],
  ['hangar', hangars[0][0], hangars[0][1], 2],
  ['windsock', pole[0], pole[1] + 0.5, 2],
]) {
  const s = create(trainer, { speed: 16, altitude: h }, {}, true)
  s.x = x - (label === 'hangar' ? 8 : 1.1)
  s.y = y
  for (let i = 0; i < 140; i++) step(s, {})
  assert.equal(s.crash, label)
  assert(s.broken && s.vx === 0)
}
const flyover = create(trainer, { speed: 16, altitude: 15 }, {}, true)
flyover.x = pole[0] - 1
flyover.y = pole[1]
for (let i = 0; i < 150; i++) step(flyover)
assert(!flyover.broken)
console.log('Scenery contacts OK')
// The school option suppresses permanent damage, not contact or sink speed.
const drop = (protectedGear) => {
  const s = create(trainer, { altitude: 0.24 })
  s.protectedGear = protectedGear
  s.vz = 3.4
  let touch
  for (let i = 0; i < 200; i++) {
    step(s)
    if (s.touchdown && !touch) touch = s.touchdown
  }
  return { touch, damage: s.damage, spared: s.spared }
}
const real = drop(false),
  school = drop(true)
assert.deepEqual(real.touch, school.touch)
assert(real.damage[0] && school.spared)
assert.deepEqual(school.damage, {})
console.log('Same contact, optional protection OK')

for (const [model, speed] of [
  [trainer, 38],
  [sport, 62],
]) {
  const launch = { altitude: 200, speed }
  const s = create(model, launch, {}, true)
  const probes = structuredClone(s.probes)
  for (let i = 0; i < 600 && !s.damage.spar; i++) {
    step(s, { elevator: 1 })
    assert.equal(!!s.damage.spar, Math.abs(s.gLoad) > model.loadFactor)
  }
  assert(Math.abs(s.damage.spar) === 1)
  assert.notDeepEqual(s.probes, probes)
  assert(s.probes.flat().every(Number.isFinite))
  step(s)
  for (const [i, t] of s.a.strips.entries()) {
    const lost = t.surf < 2 && t.r[1] * s.damage.spar > 0
    assert.equal(s.scale[i], lost ? 0 : 1)
    if (lost) assert.equal(s.circulation[i], 0)
  }
  s.reset(launch)
  assert.deepEqual(s.probes, probes)
  assert(s.scale.every((k) => k === 1))
  s.protectedGear = true
  for (let i = 0; i < 600; i++) step(s, { elevator: 1 })
  assert(s.spared && !s.damage.spar)
}
console.log('Wing overload, loss of circulation, reset and optional protection OK')

const sailplane = JSON.parse(readFileSync('avions/sillage.json'))
for (const sink of [2.9, 3.4, 3.6, 4, 6]) {
  const s = create(sailplane, { altitude: 1, speed: 9 })
  s.z = -Math.max(...s.wheels.map((w) => w[2]), ...s.hull.filter((p) => !p.prop).map((p) => p.z)) - 0.001
  s.vz = sink
  for (let i = 0; i < 80; i++) step(s)
  console.log('Flat skid impact', sink, s.damage)
  assert.equal(!!s.damage.shell, sink >= 3.5)
}
// Motor stopped, a parked aircraft neither turns nor creeps in a crosswind that its tyres can hold.
for (const file of readdirSync('avions')) {
  const model = JSON.parse(readFileSync('avions/' + file))
  const s = create(model, {}, { speed: 5, fromDeg: 90, turbulence: 0, referenceHeight: 2 })
  // A glider rocks on its narrow skid for two seconds.
  for (let i = 0; i < 3000; i++) step(s, { throttle: 0 })
  const [heading, x, y] = [s.euler()[2], s.x, s.y]
  for (let i = 0; i < 5000; i++) step(s, { throttle: 0 })
  const turned = (Math.abs(s.euler()[2] - heading) * 180) / Math.PI
  assert(!s.broken && turned < 0.2 && Math.hypot(s.x - x, s.y - y) < 0.005, `${file} turns ${turned} degrees when parked`)
}
console.log('Parked in a crosswind OK')

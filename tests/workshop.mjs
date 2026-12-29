import { readFileSync as read } from 'node:fs'
import assert from 'node:assert/strict'
import { design } from '../src/workshop.js'
import { analyse } from '../physics/analysis.js'
import { create, ready, step } from '../physics/flight.mjs'
import { Recorder, medianSheet } from '../physics/recorder.mjs'
const source = JSON.parse(read('avions/alouette.json'))
const draft = design(source, { span: 10, cg: 2, ballast: 50, cells: 1, limit: 20 })
const a = ready(source),
  b = ready(JSON.parse(JSON.stringify(draft)))
assert.equal(a.a.wing.b, 1.4)
assert.equal(b.a.wing.b, 1.54)
assert(b.a.mass > a.a.mass + 0.05 && b.a.I.xx > a.a.I.xx)
const first = new Recorder(a).result,
  other = new Recorder(b).result
assert(!medianSheet(Array(5).fill({ ...first, turn: 1 }), other).turn)
const report = analyse(draft)
console.log(
  'Mass / CG / inertia / stall / glide / current',
  report.mass,
  report.cgPct,
  report.inertia.xx,
  report.Vs,
  report.glide,
  report.amps,
)
assert(Math.abs(report.cgPct - 35) < 1e-5)
assert(report.mass === b.a.mass && report.inertia.xx === b.a.I.xx && report.Vs > 6 && report.glide > 4)
assert(report.amps <= 20.0001)
for (let i = 0; i < 3500; i++) step(b, { throttle: 0.8, elevator: b.speed > 10 ? 0.15 : 0 })
assert(b.x > 10 && !b.broken)

// Added mass at the CG does not force the pack forward or inflate inertia.
for (const name of ['alouette', 'fleche', 'sillage']) {
  const model = JSON.parse(read('avions/' + name + '.json'))
  const original = ready(model).a
  const heavy = ready(design(model, { ballast: 500 })).a
  for (const key of ['xcg', 'zcg', 'batteryShift']) assert(Math.abs(heavy[key] - original[key]) < 1e-10)
  assert(Math.abs(heavy.I.yy - original.I.yy) < 1e-10)
}
const limited = ready(design(source, { cg: -8, span: -25, cells: -1, ballast: 500 })).a
const pack = limited.elements.find((e) => e.name === 'battery')
assert(limited.batteryLimited)
assert(Math.abs(pack.x - pack.sx / 2 - source.fuselage.sections[0].x) < 1e-10)
assert(Math.abs(limited.elements.reduce((m, e) => m + e.m * e.x, 0) / limited.mass - limited.xcg) < 1e-10)
console.log('Pack stop, achieved CG', pack.x, (100 * (limited.xcg - limited.wing.xLe)) / limited.wing.mac)

// Workshop changes saved with an earlier version: the new trims still climb at full throttle, sticks released.
const racer = JSON.parse(read('avions/etincelle.json'))
for (const edits of [{ cg: -8 }, { span: 20 }, { span: 35 }]) {
  const s = create(design(racer, edits), { altitude: 400, speed: 23 })
  while (s.time < 14) step(s, { throttle: 1, aileron: Math.max(-0.6, Math.min(0.6, -1.2 * Math.atan2(s.m[7], s.m[8]) - 0.12 * s.p)) })
  console.log('Saved change', edits, 'height after 14 s', Math.round(-s.z))
  assert(-s.z > 500, JSON.stringify(edits))
}

import assert from 'node:assert/strict'
import { readCatalog, complete } from '../catalog.mjs'
import { codes, resolveLanguage, preferences } from '../src/i18n/languages.js'
const count = x => typeof x === 'string' ? 1 : Object.values(x).reduce((n,v) => n + count(v),0)
const fr = readCatalog('fr')
for (const code of codes) {
  const issues = []
  const data = complete(readCatalog(code), fr, issues)
  assert.deepEqual(issues, [], code + ' ' + issues.join('\n'))
  assert.equal(new Intl.Locale(data.ui.locale).language, code)
  assert.equal(data.workshopText.title, data.ui.workshop)
  assert.equal(data.ui.rollName, data.ui.ailerons)
  assert.notEqual(data.ui.cutPower, data.ui.space)
  assert.equal(data.after.easy, data.ui.school)
  assert.equal(data.after.real, data.ui.realistic)
  assert(data.after.presets.includes(data.ui.field))
  assert(data.after.firstText.includes(data.ui.preset))
  assert.deepEqual(Object.keys(data.after.advice).sort(), Object.keys(data.after.causes).sort())
  console.log(code, count(data), 'strings')
}
const partial = structuredClone(readCatalog('en'))
delete partial.ui.touch.help[1][1]
partial.ui.unused = '!'
partial.after.presets = 'no placeholder'
const errors = []
assert.equal(complete(partial, fr, errors).ui.touch.help[1][1], fr.ui.touch.help[1][1])
assert.equal(errors.length, 3)
assert.equal(resolveLanguage('es',['de']), 'es')
assert.equal(resolveLanguage('', ['ja-JP','de-AT']), 'de')
assert.equal(resolveLanguage('bad', ['zh-Hant']), 'en')
assert.equal(preferences(null, ['en-US']).distance, 'ft')
assert.equal(preferences(null, ['en-GB']).speed, 'm/s')
const {lengthValue, speedValue, display} = await import('../src/i18n/index.js')
display.distance = 'ft'
display.speed = 'mph'
assert.equal(lengthValue(0.3048), '1,0 ft')
assert.equal(speedValue(0.44704), '1,0 mph')
display.speed = 'km/h'
assert.equal(speedValue(10), '36,0 km/h')
const { readdirSync, readFileSync } = await import('node:fs')
for (const file of readdirSync('avions').filter(f=>f.endsWith('.json'))) {
  const {category} = JSON.parse(readFileSync('avions/'+file))
  assert(fr.categories[category], 'Missing aircraft category '+category)
}

// Flying a low pass records km/h. Changing the display must leave existing scores alone.
const { written, stars } = await import('../src/challenges.js')
const { parse } = await import('../src/backup.js')
const previous = { records: { 'alouette.pass': 90, 'sillage.precision': 4.12 }, hangar: { alouette: 100 } }
const { data } = parse(JSON.stringify({format:'vol-rc-backup',version:1,data:previous}))
for (const [speed, expected] of [['m/s','25,0 m/s'], ['mph','55,9 mph'], ['km/h','90 km/h']]) {
  display.speed = speed
  assert.equal(written('pass',data.records['alouette.pass']), expected)
  assert.equal(stars('pass',[55,75,90],data.records['alouette.pass']),3)
}
display.distance = 'ft'
assert.equal(written('precision',data.records['sillage.precision']), '13,5 ft')
assert.equal(written('summit', 3.048), '10,0 ft')
assert.equal(written('lift', -30.48), '-100 ft')
assert.equal(written('race', 85.3), '85,3 s')
assert.deepEqual(data, previous)

// A resumed flight keeps its status in the log. Only the displayed units change.
const { sheetParts, after } = await import('../src/i18n/index.js')
const report = {name:'Alouette', conditions:'0/0/0/free', crash:'tree', resumed:true,
  shock:{air:10, sink:3, bank:4, pitch:-12}}
for (const [distance,speed] of [['ft','mph'], ['m','km/h'], ['m','m/s']]) {
  Object.assign(display, {distance,speed})
  const [summary, detail] = sheetParts(report, true)
  assert(summary.includes(after.causes.tree + after.at + speedValue(10)))
  assert(summary.includes(after.advice.tree))
  assert(detail.includes(after.resumedShort))
  assert(detail.includes(lengthValue(3) + '/s'))
  assert(detail.includes(after.noseDown))
  assert(!/undefined|NaN|\{wind\}/.test(summary + detail + after.presets))
}
assert(sheetParts({...report, crash:'wing', shock:{air:6, separated:0.6}}, true)[0].includes(after.advice.stall))

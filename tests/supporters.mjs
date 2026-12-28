// The names in the credits: a mistake in the file stops the build, a past date hides the name.
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { readCatalog } from '../catalog.mjs'
import { codes } from '../src/i18n/languages.js'
import { checkSupporters, kinds, readSupporters } from '../supporters.mjs'
import { crewLeft, shown } from '../src/supporters.js'
import { describe, supportPages } from '../src/support.js'

const until = '2000-03-31'
const supporters = (list) => checkSupporters({ supporters: list, thanks: [] }).supporters
const thanks = (list) => checkSupporters({ supporters: [], thanks: list }).thanks
assert.deepEqual(supporters([]), [])
assert.deepEqual(supporters([{ name: ' Blue Kite ', until }]), [{ name: 'Blue Kite', until }])
for (const data of [[], null, {}, { supporters: [] }, { supporters: [], thanks: [], other: [] }])
  assert.throws(() => checkSupporters(data), /expected "supporters" and "thanks"/)
for (const [why, list] of [
  [/must be a list/, { name: 'Blue Kite', until }],
  [/entry 1: expected/, ['Blue Kite']],
  [/entry 1: expected/, [null]],
  [/entry 1: expected/, [{ name: 'Blue Kite' }]],
  [/nothing else/, [{ name: 'Blue Kite', until, note: 'x' }]],
  [/empty/, [{ name: '', until }]],
  [/empty/, [{ name: ' \u00a0 ', until }]],
  [/empty/, [{ name: '\u200b', until }]],
  [/single line/, [{ name: 'Blue\nKite', until }]],
  [/single line/, [{ name: 7, until }]],
  [/not a date/, [{ name: 'Blue Kite', until: '2000-02-30' }]],
  [/not a date/, [{ name: 'Blue Kite', until: '31/03/2000' }]],
  [/not a date/, [{ name: 'Blue Kite', until: '' }]],
  [/not a date/, [{ name: 'Blue Kite', until: null }]],
  [/entry 2: this name is already/, [{ name: 'Blue Kite', until }, { name: ' bluekite', until: '2000-05-01' }]],
])
  assert.throws(() => supporters(list), why)
// Thanks for something else than money have a kind and no end.
for (const kind of ['project', 'tester', 'designer']) assert.deepEqual(thanks([{ name: 'Glue', kind }]), [{ name: 'Glue', kind }])
for (const [why, list] of [
  [/must be one of/, [{ name: 'Glue', kind: 'sponsor' }]],
  [/nothing else/, [{ name: 'Glue', kind: 'project', until }]],
  [/empty/, [{ name: ' ', kind: 'tester' }]],
  [/entry 2: this name is already/, [{ name: 'Glue', kind: 'project' }, { name: 'GL UE', kind: 'tester' }]],
])
  assert.throws(() => thanks(list), why)

// A club has a name and addresses, nothing else.
const club = (entry) => checkSupporters({ supporters: [], thanks: [], clubs: [entry] }).clubs
assert.deepEqual(club({ name: 'Kites', links: ['https://a.example/b'] }), [{ name: 'Kites', links: ['https://a.example/b'] }])
for (const links of [[], 'https://a.example/', ['http://a.example/'], ['javascript:alert(1)']]) assert.throws(() => club({ name: 'Kites', links }), /https/)

// The last day counts in full, on the calendar of the player.
const list = [
  { name: 'zephyr', until: '2000-03-31' },
  { name: 'Red <b>Wing</b>', until: '2000-04-01' },
  { name: 'Éclair', until: '2000-03-31' },
  { name: 'Autogyro', until: '2000-03-30' },
]
assert.deepEqual(shown(list, new Date(2000, 2, 30, 12), 'fr'), ['Autogyro', 'Éclair', 'Red <b>Wing</b>', 'zephyr'])
assert.deepEqual(shown(list, new Date(2000, 2, 31, 0, 0), 'fr'), ['Éclair', 'Red <b>Wing</b>', 'zephyr'])
assert.deepEqual(shown(list, new Date(2000, 2, 31, 23, 59), 'fr'), ['Éclair', 'Red <b>Wing</b>', 'zephyr'])
assert.deepEqual(shown(list, new Date(2000, 3, 1), 'fr'), ['Red <b>Wing</b>'])
assert.deepEqual(shown(list, new Date(2000, 3, 2), 'fr'), [])
assert.equal(list.length, 4)
// One character leaves for each real name. All are named after an aircraft, in every language.
const fleet = readdirSync('avions').map((file) => JSON.parse(readFileSync('avions/' + file, 'utf8')).name)
for (const code of codes) {
  const { crew } = readCatalog(code).ui
  assert.deepEqual([0, 1, 7, 8, 9].map((n) => crewLeft(crew, n).length), [8, 7, 1, 0, 0])
  assert.equal(new Set(crew.map((name) => fleet.find((plane) => name.endsWith(plane) || name.includes(plane + ' ')))).size, 8, code)
  for (const name of crew) assert(fleet.some((plane) => name.includes(plane)) && !fleet.includes(name), code + ' ' + name)
}
assert.deepEqual(supportPages, [], 'only the build knows the addresses')
const { funding } = JSON.parse(readFileSync('package.json', 'utf8'))
assert.deepEqual(funding.map(describe).map(({ name, address }) => name + ' ' + address), ['GitHub Sponsors github.com/sponsors/nicolas-albert', 'Tipeee tipeee.com/altipio'])
// The card in the hangar and the credits name the same designers.
const designers = readdirSync('avions').map((file) => JSON.parse(readFileSync('avions/' + file, 'utf8')).designer).filter(Boolean)
assert.deepEqual([...new Set(designers)], readSupporters().thanks.filter(({ kind }) => kind === 'designer').map(({ name }) => name))
for (const code of codes) assert.deepEqual(Object.keys(readCatalog(code).ui.alsoThanks).sort(), [...kinds].sort(), code)
console.log('Supporters', readSupporters().supporters.length, 'in the file, dates and names OK')

// One source for the number and the date of a release: a contradiction stops the build.
import assert from 'node:assert/strict'
import { readReleases, releases } from '../releases.mjs'
import { readCatalog } from '../catalog.mjs'
import { codes } from '../src/i18n/languages.js'

const log = '# Changelog\n\n## 1.1.0 · 2000-02-02\n\n- b\n\n## 1.0.0 · 2000-01-01\n\n- a\n'
const notes = { '1.1.0': ['b'], '1.0.0': ['a'] }
assert.deepEqual(releases(log, '1.1.0', '1.1.0', notes)[0], { version: '1.1.0', date: '2000-02-02' })
for (const [why, args] of [
  [/package\.json says 1\.2\.0/, [log, '1.2.0', '1.2.0', notes]],
  [/package-lock/, [log, '1.1.0', '1.0.0', notes]],
  [/Release notes/, [log, '1.1.0', '1.1.0', { '1.0.0': ['a'] }]],
  [/expected/, [log.replace('2000-02-02', '2000-02-31'), '1.1.0', '1.1.0', notes]],
  [/expected/, [log.replace('## 1.1.0 ·', '## Unreleased ·'), '1.1.0', '1.1.0', notes]],
  [/newest to oldest/, [log.replace('2000-02-02', '1999-12-31'), '1.1.0', '1.1.0', notes]],
])
  assert.throws(() => releases(...args), why)
const published = readReleases(readCatalog('fr').news)
for (const code of codes)
  assert.deepEqual(Object.keys(readCatalog(code).news).sort(), published.map((r) => r.version).sort(), code)
console.log('Release', published[0].version, published[0].date, 'agrees everywhere')

// The number comes from package.json, the date of each release from CHANGELOG.md, written by
// hand. The build stops when they disagree, or when the notes of the players are missing.
import { readFileSync } from 'node:fs'

export function releases(changelog, number, locked, notes) {
  const list = []
  for (const line of changelog.split('\n').filter((line) => line.startsWith('## '))) {
    const [, version, date] = /^## (\d+\.\d+\.\d+) · (\d{4}-\d{2}-\d{2})\s*$/.exec(line) || []
    const day = new Date(date + 'T00:00:00Z')
    if (!version || isNaN(day) || day.toISOString().slice(0, 10) !== date)
      throw Error('CHANGELOG.md: expected "## 1.2.3 · 2000-01-31", found "' + line + '"')
    const last = list.at(-1)
    if (last && (last.version.localeCompare(version, 'en', { numeric: true }) <= 0 || last.date < date))
      throw Error('CHANGELOG.md: releases must go from newest to oldest, see ' + version)
    list.push({ version, date })
  }
  if (list[0]?.version !== number)
    throw Error('package.json says ' + number + ', CHANGELOG.md starts with ' + list[0]?.version)
  if (locked !== number) throw Error('package.json says ' + number + ', package-lock.json says ' + locked)
  const told = Object.keys(notes).sort().join(', ')
  const known = list.map((r) => r.version).sort().join(', ')
  if (told !== known) throw Error('Release notes cover ' + told + ', CHANGELOG.md has ' + known)
  return list
}

const read = (file) => readFileSync(new URL(file, import.meta.url), 'utf8')
export const readReleases = (notes) =>
  releases(
    read('CHANGELOG.md'),
    JSON.parse(read('package.json')).version,
    JSON.parse(read('package-lock.json')).packages[''].version,
    notes,
  )

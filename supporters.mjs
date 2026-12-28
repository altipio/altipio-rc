// The names in the credits come from supporters.json, written by hand. See CONTRIBUTING.md.
// The build stops on a mistake. It never compares a date with today, to stay reproducible.
import { readFileSync } from 'node:fs'

export const kinds = ['project', 'tester', 'designer']
const fields = (value) => (value && typeof value === 'object' && !Array.isArray(value) ? Object.keys(value).sort().join() : '')

function checkNames(list, part, second, example, check) {
  if (!Array.isArray(list)) throw Error('supporters.json: "' + part + '" must be a list')
  const seen = new Set()
  return list.map((entry, i) => {
    const fail = (why) => {
      throw Error('supporters.json, "' + part + '", entry ' + (i + 1) + ': ' + why)
    }
    if (fields(entry) !== ['name', second].sort().join()) fail('expected ' + example + ' and nothing else')
    const { name } = entry
    if (typeof name !== 'string' || /\p{Cc}/u.test(name)) fail('the name must be text on a single line')
    // Case, spaces and invisible characters do not make another name.
    const same = name.normalize('NFKC').replace(/[\s\p{Cf}]/gu, '').toLowerCase()
    if (!same) fail('the name is empty')
    if (seen.has(same)) fail('this name is already in the list')
    seen.add(same)
    check(entry[second], fail)
    return { name: name.trim(), [second]: entry[second] }
  })
}

export function checkSupporters(data) {
  // The clubs of the designers are optional.
  const { clubs = [], ...people } = data || {}
  if (Array.isArray(data) || fields(people) !== 'supporters,thanks') throw Error('supporters.json: expected "supporters" and "thanks"')
  return {
    supporters: checkNames(data.supporters, 'supporters', 'until', '{ "name": "…", "until": "YYYY-MM-DD" }', (until, fail) => {
      const day = new Date(until + 'T00:00:00Z')
      if (!/^\d{4}-\d{2}-\d{2}$/.test(until) || isNaN(day) || day.toISOString().slice(0, 10) !== until)
        fail('"until" is not a date like 2000-01-31')
    }),
    thanks: checkNames(data.thanks, 'thanks', 'kind', '{ "name": "…", "kind": "project" }', (kind, fail) => {
      if (!kinds.includes(kind)) fail('"kind" must be one of ' + kinds.join(', '))
    }),
    clubs: checkNames(clubs, 'clubs', 'links', '{ "name": "…", "links": ["https://…"] }', (links, fail) => {
      if (!Array.isArray(links) || !links.length || !links.every((link) => /^https:\/\/[\w.-]+\/[^\s"<>]*$/.test(link))) fail('"links" must be addresses in https')
    }),
  }
}

// SUPPORTERS names another file, for the tests.
export const readSupporters = () =>
  checkSupporters(JSON.parse(readFileSync(process.env.SUPPORTERS || new URL('supporters.json', import.meta.url), 'utf8')))

// The sheets of the club fields come from fields.json, written by hand. See CONTRIBUTING.md.
// The build stops on a mistake and writes the address of the map.
import { readFileSync } from 'node:fs'
import { readSupporters } from './supporters.mjs'

const parts = ['id', 'name', 'club', 'runways', 'altitude', 'position', 'provider', 'source']
const text = (value) => typeof value === 'string' && value.trim() === value && value && !/[\p{Cc}<>&]/u.test(value)
const within = (value, low, high) => Number.isFinite(value) && value >= low && value <= high

export function checkFields(list, clubs) {
  if (!Array.isArray(list)) throw Error('fields.json: expected a list')
  const seen = new Set()
  return list.map((field, i) => {
    const fail = (why) => {
      throw Error('fields.json, entry ' + (i + 1) + ': ' + why)
    }
    if (Object.keys(field || {}).sort().join() !== [...parts].sort().join()) fail('expected ' + parts.join(', ') + ' and nothing else')
    for (const part of ['name', 'club', 'provider', 'source']) if (!text(field[part])) fail('"' + part + '" must be plain text')
    if (!/^[a-z]+$/.test(field.id) || seen.has(field.id)) fail('"id" must be a new short word')
    seen.add(field.id)
    if (!clubs.some(({ name }) => name === field.club)) fail('the club is not in supporters.json')
    if (!Array.isArray(field.runways) || !field.runways.length) fail('a runway is missing')
    for (const { length, width, heading, surface } of field.runways)
      if (!within(length, 10, 2000) || !within(width, 1, 100) || !within(heading, 0, 179) || !['hard', 'grass'].includes(surface))
        fail('a runway needs a length, a width, a heading from 0 to 179 and a surface, hard or grass')
    if (!within(field.altitude, -10, 5000)) fail('"altitude" is in metres')
    const [lat, lon] = field.position
    if (field.position.length !== 2 || !within(lat, -90, 90) || !within(lon, -180, 180)) fail('"position" is latitude, longitude')
    return { ...field, map: `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lon}#map=17/${lat}/${lon}` }
  })
}
export const readFields = () => checkFields(JSON.parse(readFileSync('fields.json', 'utf8')), readSupporters().clubs)

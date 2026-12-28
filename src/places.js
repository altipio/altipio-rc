// The sheets of the club fields: facts from fields.json, written by the build, and words from
// the catalogue. Every club gets the same page.
import { clubs } from '../physics/fields/clubs.mjs'
import { number, lengthIn, lengthValue, display } from './i18n/format.js'

export const places = typeof FIELDS === 'undefined' ? [] : FIELDS
// In the hangar the club fields come after the original field and the slope.
export const placeAt = (site) => places[site - 2]
export const clubAt = (site) => clubs.get(placeAt(site)?.id)
const size = (x) => (display.distance === 'ft' || Number.isInteger(x) ? 0 : 1)
export const runwayText = (text, { length, width, heading, surface }) =>
  number(lengthIn(length), size(length)) + ' × ' + lengthValue(width, size(width)) + ' · ' +
  number(heading) + '° / ' + number(heading + 180) + '° · ' + text[surface]
export function placeSheet(text, place) {
  const box = document.createElement('section')
  box.className = 'firstFlight dossier'
  const add = (tag, content) => box.append(Object.assign(document.createElement(tag), { textContent: content }))
  add('p', text.draft.replace('{provider}', place.provider))
  add('p', text.game)
  add('h2', text.club)
  add('p', place.club + '. ' + text.independent)
  place.runways.forEach((runway, i) => {
    add('h2', text.runways[Math.min(i, 1)])
    add('p', runwayText(text, runway))
    if (!i && clubs.get(place.id)?.reverse) add('p', text.west)
  })
  add('h2', text.altitude + ' (' + place.provider + ')')
  add('p', lengthValue(place.altitude, 0))
  add('h2', text.source)
  add('p', place.source)
  return box
}

import french from './fr/catalog.js'
// Node checks exercise the original French interface. The browser build omits it.
const source = typeof SITE_BUILD !== 'undefined' ? window.flightLocale : globalThis.flightLocale || french
export const { ui, phaseNames, page, reportText, categories, workshopText, hangar, characters, challenges, slope, after, contribute } = source
export const display = source.display || { distance: 'm', speed: 'm/s' }
export const brand = source.name || 'RC'
const formats = new Map()
export function number(x, digits = 0) {
  if (!Number.isFinite(x)) return '—'
  if (!formats.has(digits))
    formats.set(digits, new Intl.NumberFormat(ui.locale, {
      minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: false,
    }))
  return formats.get(digits).format(x)
}
export const lengthIn = x => display.distance === 'ft' ? x / 0.3048 : x
export const speedIn = x => x * ({ 'm/s': 1, 'km/h': 3.6, mph: 3600 / 1609.344 })[display.speed]
export const lengthValue = (x, digits = 1) =>
  Number.isFinite(x) ? number(lengthIn(x), digits) + ' ' + display.distance : '—'
export const speedValue = (x, digits = 1) =>
  Number.isFinite(x) ? number(speedIn(x), digits) + ' ' + display.speed : '—'
const height = x => lengthValue(x, display.distance === 'ft' ? 1 : 0)
ui.loupeOn = ui.loupeOn.replace('{range}', height(20))
slope.windHint = slope.windHint.replace('{ref}', height(2))
ui.terrainHint = ui.terrainHint.replace('{ref}', height(2))
after.presets = after.presets.replace('{wind}', speedValue(2.5))
const rotate = speedValue(11, display.speed === 'm/s' ? 0 : 1)
for (const part of [ui, ui.touch])
  part.tutorial = part.tutorial.replace('{rotate}', rotate)
// The data behind the club fields. Their sheets are in places.js, which needs this file.
const places = typeof FIELDS === 'undefined' ? [] : FIELDS
ui.creditsText = `<div class="sources">
  <p>${brand} · MIT · LICENSE</p>
  <strong>${page.render}</strong>
  <p>Three.js 0.180.0 · ${page.contributors} · MIT · THREE-LICENSE.txt</p>
  <strong>${page.sections}</strong>
  <p>UIUC · <cite>Airfoils at Low Speeds</cite> (1989) · E387, vol. 4 · NACA TN 3361.</p>
  <p>AIAA 2011-1255 · UIUC Propeller Database, vol. 1 + 4.</p>
  <strong>${page.checks}</strong>
  <p><cite>Dynamics of Flight</cite>, 6 · Slender beam · A228 (Suhm) · University at Albany · Hitec.</p>
  ${places.map(({ name, source }) => `<p>${name} · ${source}</p>`).join('')}
  <p>${page.assumptions}</p>
</div>`

characters.etincelle[1] = characters.etincelle[1].replace('{speed}', speedValue(200 / 3.6, 0))

// Only replace the fixed heights here. In-flight values are filled from the current state.
const limits = { leg: lengthValue(100, 0), ridge: height(60), climb: height(10), gate: height(4), ceiling: height(40), minimum: height(3) }
for (const [section, keys] of [
  ['goals', ['pass', 'pylons', 'race']], ['live', ['climb', 'dive', 'tooHigh', 'tooHighUp']], ['early', ['short']],
]) {
  const part = challenges[section]
  for (const key of keys) part[key] = part[key].replace(/\{(\w+)\}/g, (_, field) => limits[field])
}

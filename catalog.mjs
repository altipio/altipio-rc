import { readFileSync } from 'node:fs'
import reference from './src/i18n/fr/catalog.js'
import { paths } from './src/i18n/list.js'
export const readCatalog = code => code === 'fr' ? reference :
  JSON.parse(readFileSync(paths[code], 'utf8'))

// Fill individual leaves before shipping, from English in the build. French defines the keys.
// The fallback costs no second download.
export function complete(value, base = reference, mistakes = [], path = '') {
  if (typeof base === 'string') {
    const slots = s => (s.match(/\{\w+\}/g) || []).sort().join(',')
    if (typeof value === 'string' && value.trim() && slots(value) === slots(base)) return value
    mistakes.push('Missing or invalid ' + path)
    return base
  }
  if (!value || typeof value !== 'object' || Array.isArray(base) !== Array.isArray(value)) {
    mistakes.push('Missing or invalid ' + path)
    return base
  }
  const result = Array.isArray(base) ? [] : {}
  for (const key of Object.keys(base))
    result[key] = complete(value[key], base[key], mistakes, path + '.' + key)
  for (const key of Object.keys(value))
    if (!Object.hasOwn(base, key)) mistakes.push('Extra ' + path + '.' + key)
  return result
}

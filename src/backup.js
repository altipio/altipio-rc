// Everything the game keeps in the browser, in one readable file.
const PREFIX = 'volrc.'
const FORMAT = 'vol-rc-backup'
const allowed = /^(display|settings|flights|hangar|records|radio\..{0,200}|selected\..{0,200}|workshop\.[^<>&]{1,80})$/s
const LIMIT = 4e6

export function collect(storage, date = new Date()) {
  const data = {}
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i)
    if (!key.startsWith(PREFIX) || !allowed.test(key.slice(PREFIX.length))) continue
    try {
      data[key.slice(PREFIX.length)] = JSON.parse(storage.getItem(key))
    } catch {
      // A damaged entry would be ignored by the game as well.
    }
  }
  return JSON.stringify({ format: FORMAT, version: 1, date: date.toISOString(), data }, null, 1) + '\n'
}

// Labels from the file reach innerHTML. Reject markup instead of guessing what it means.
function safe(value, depth = 0) {
  if (depth > 12) return false
  if (typeof value === 'string') return value.length < 5000 && !/[<>]/.test(value)
  if (typeof value === 'number') return Number.isFinite(value)
  if (value === null || typeof value === 'boolean') return true
  if (Array.isArray(value)) return value.length <= 5000 && value.every((v) => safe(v, depth + 1))
  return Object.entries(value).every(([k, v]) => k !== '__proto__' && safe(k) && safe(v, depth + 1))
}
const record = (x) => !!x && typeof x === 'object' && !Array.isArray(x)
const channel = (c) =>
  record(c) && Number.isInteger(c.index) && [c.low, c.high, c.center].every((v) => typeof v === 'number')
function radioProfile(x) {
  if (!record(x)) return false
  if (x.bindings !== undefined && !(record(x.bindings) && Object.values(x.bindings).every(record))) return false
  const names = [
    ['throttle', 'elevator', 'aileron', 'rudder'],
    ['gaz', 'profondeur', 'aileron', 'derive'],
  ]
  return x.map == null || (record(x.map) && names.some((set) => set.every((k) => channel(x.map[k]))))
}

// `readable` renders one flight. A sheet that cannot be drawn would block the logbook.
export function parse(text, readable = () => {}) {
  if (typeof text !== 'string' || text.length > LIMIT) throw new Error('size')
  const file = JSON.parse(text)
  if (file?.format !== FORMAT || file.version !== 1 || !record(file.data)) throw new Error('format')
  for (const [key, value] of Object.entries(file.data)) {
    if (!allowed.test(key) || !safe(value)) throw new Error('content')
    const bad =
      key === 'display'
        ? !record(value) || !Object.values(value).every(s => typeof s === 'string')
        : key === 'flights'
        ? !Array.isArray(value) || value.length > 40 || !value.every((f) => record(f) && Array.isArray(f.ratings))
        : key.startsWith('selected.')
          ? ![1, 2, 3].includes(value)
          : key.startsWith('radio.')
            ? !radioProfile(value)
            : key.startsWith('workshop.')
              ? !record(value) || !Object.values(value).every((v) => typeof v === 'number')
              : !record(value) || !Object.values(value).every((v) => ['number', 'boolean'].includes(typeof v))
    if (bad) throw new Error('content')
    if (key === 'flights') value.forEach(readable)
  }
  return {
    data: file.data,
    date: typeof file.date === 'string' ? new Date(file.date) : null,
    flights: file.data.flights?.length || 0,
    radios: Object.keys(file.data).filter((k) => k.startsWith('radio.')).length,
    aircraft: Object.entries(file.data).filter(([k, v]) => k.startsWith('workshop.') && Object.keys(v).length).length,
  }
}

// Replace everything or nothing: restore the previous entries when the quota is reached.
export function restore(storage, data) {
  const previous = {}
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i)
    // The picture level found for this screen is not part of a backup.
    if (key.startsWith(PREFIX) && key !== PREFIX + 'picture') previous[key] = storage.getItem(key)
  }
  const write = (entries) => {
    for (const key of Object.keys(entries)) storage.setItem(key, entries[key])
  }
  Object.keys(previous).forEach((k) => storage.removeItem(k))
  try {
    write(Object.fromEntries(Object.entries(data).map(([k, v]) => [PREFIX + k, JSON.stringify(v)])))
  } catch (error) {
    for (const k of Object.keys(data)) storage.removeItem(PREFIX + k)
    write(previous)
    throw error
  }
}

export function download(text, name) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }))
  const link = document.createElement('a')
  link.download = name
  link.href = url
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}
// The field stays in the page. A detached one may be collected before the answer.
let field
export function choose(done) {
  field?.remove()
  field = document.createElement('input')
  field.type = 'file'
  field.accept = '.json,application/json'
  field.hidden = true
  field.onchange = () => {
    const file = field.files[0]
    if (!file) return
    if (file.size > LIMIT) done(null)
    else
      file.text().then(done, () => done(null))
  }
  document.body.append(field)
  field.click()
}

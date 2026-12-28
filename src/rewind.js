// Memory of the last seconds of a flight. The whole state is copied, so a flight taken back
// goes on exactly as if nothing had happened since.
// The definition of the aircraft and the site never change during a flight.
const fixed = ['a', 'site', 'field']
function copy(value, seen, list) {
  if (!value || typeof value !== 'object' || seen.has(value)) return
  seen.add(value)
  if (ArrayBuffer.isView(value)) {
    list.push([value, value.slice()])
    return
  }
  const entries = Object.entries(value).filter(([k, v]) => typeof v !== 'function' && !fixed.includes(k))
  list.push([value, entries])
  for (const [, v] of entries) copy(v, seen, list)
}
// Contents go back into the same objects, so everything that shares one still does.
export function remember(s) {
  const list = []
  copy(s, new Set(), list)
  return list
}
export function recall(list) {
  for (const [target, content] of list) {
    if (ArrayBuffer.isView(target)) target.set(content)
    else if (Array.isArray(target)) {
      target.length = content.length
      for (const [i, v] of content) target[i] = v
    } else {
      const kept = new Set(content.map(([k]) => k))
      for (const k of Object.keys(target)) if (!kept.has(k) && typeof target[k] !== 'function' && !fixed.includes(k)) delete target[k]
      for (const [k, v] of content) target[k] = v
    }
  }
}
// One picture of the state every half second, for a little more than the time taken back.
export const BACK = 5
const EVERY = 0.5
export class Memory {
  kept = []
  watch(s) {
    const last = this.kept.at(-1)
    if (s.held || s.broken || (last && s.time - last.time < EVERY)) return
    this.kept.push({ time: s.time, list: remember(s) })
    if (this.kept[1] && s.time - this.kept[1].time >= BACK) this.kept.shift()
  }
  // The flight goes back `BACK` seconds, or to its first moment.
  back(s) {
    const until = s.time - BACK
    const at = [...this.kept].reverse().find((m) => m.time <= until) || this.kept[0]
    if (!at) return false
    recall(at.list)
    this.kept = this.kept.filter((m) => m.time < at.time)
    return true
  }
}

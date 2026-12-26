// Preloaded by gesture.mjs. Records the sticks of every flight calculated by a program,
// and how long each candidate gesture would have been held.
import { registerHooks } from 'node:module'
const DT = 0.001
const corners = {}
for (const elevator of [-1, 1])
  for (const across of [-1, 1])
    corners[(elevator < 0 ? 'pushed' : 'pulled') + (across < 0 ? ', crossed' : ', together')] = [elevator, across]
const flights = new WeakMap()
const report = { flights: 0, seconds: 0, idle: 0, longest: Object.fromEntries(Object.keys(corners).map((k) => [k, 0])) }
globalThis.recordSticks = (s) => {
  let f = flights.get(s)
  if (!f) {
    flights.set(s, (f = {}))
    report.flights++
  }
  const { throttle = 0, aileron = 0, elevator = 0, rudder = 0 } = s.controls
  report.seconds += DT
  if (throttle < 0.05) report.idle += DT
  for (const [name, [e, across]] of Object.entries(corners)) {
    // Same thresholds as the game.
    const held =
      throttle < 0.05 && elevator * e > 0.7 && Math.abs(aileron) > 0.7 && Math.abs(rudder) > 0.7 && aileron * rudder * across > 0
    f[name] = held ? (f[name] || 0) + DT : 0
    report.longest[name] = Math.max(report.longest[name], f[name])
  }
}
registerHooks({
  load(url, context, next) {
    const result = next(url, context)
    if (!url.endsWith('/physics/sim.js')) return result
    const source = String(result.source)
    const changed = source.replace('\n  step() {\n', '\n  step() {\n    globalThis.recordSticks(this)\n')
    if (changed === source) throw new Error('step() not found')
    return { ...result, source: changed }
  },
})
process.on('exit', () => console.error('STICKS ' + JSON.stringify(report)))

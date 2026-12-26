import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { create, step } from '../physics/flight.mjs'

// Five seconds to warm the JIT, then five in the same flight. Report
// scheduling stalls separately from the cost of the physics thread.
const model = JSON.parse(readFileSync('avions/alouette.json'))
const cmd = { throttle: 0.5 }
const cpu = [],
  wall = []
for (let trial = 0; trial < 5; trial++) {
  const s = create(model, { altitude: 50, speed: 14 }, { speed: 3, turbulence: 0.15 })
  for (let i = 0; i < 5000; i++) step(s, cmd)
  const usage = process.threadCpuUsage()
  const start = performance.now()
  for (let i = 0; i < 5000; i++) step(s, cmd)
  const elapsed = performance.now() - start
  const { user, system } = process.threadCpuUsage(usage)
  assert(!s.broken && !s.ground && s.time === 10)
  cpu.push((user + system) / 5000)
  wall.push(elapsed / 5)
}
const median = (a) => a.slice().sort((x, y) => x - y)[2]
console.log({ cpu, wall, threadMsPerSecond: median(cpu), wallMsPerSecond: median(wall) })

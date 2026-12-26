// Exact timeline of page, flight worker and display from measured processor times.
// It has no noise from other programs, unlike latency.mjs, and says nothing about the GPU.
// The control path is: stick, reading, servo (12 ms to half of a half throw), image on screen.
const V = 1000 / 60
export const COST = { image: 2.85, loupe: 0.75, page: 0.066, worker: 0.074, message: 0.08 }
const SERVO = 12
function random(seed) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647
}
export function run({ rate, beside, loupe, behind = 50, margin = 2, spread = 0.25, seconds = 40, early = true }) {
  const rand = random(11),
    vary = () => 1 - spread / 2 + spread * rand() + (rand() < 0.02 ? spread : 0)
  const D = (COST.image + (loupe ? COST.loupe : 0)) * rate,
    m = COST.message * rate
  // Each displayed state: screen time and the list of [reading time, simulated time of its first step].
  const shown = [],
    reads = []
  let t = 0,
    sim = 0,
    images = 0
  if (!beside) {
    let last = 0
    while (t < seconds * 1000) {
      const start = Math.ceil(t / V - 1e-9) * V
      const elapsed = Math.min(100, start - last)
      last = start
      reads.push([start, sim])
      sim += elapsed
      t = start + (COST.page * rate * elapsed + D) * vary()
      shown.push([Math.ceil(t / V) * V, sim])
      images++
    }
  } else {
    let read = 0,
      free = 0,
      waiting = 0,
      delay = 6,
      guess = 0,
      queue = []
    const receive = (now) => {
      while (queue.length && queue[0].end <= now) {
        const q = queue.shift()
        waiting -= q.elapsed
        if (q.soon) delay += 0.1 * (Math.min(50, now - q.at) - delay)
        state = q.sim
        if (!queue.length) guess = 0
      }
    }
    let state = 0
    const tick = (now, soon) => {
      receive(now)
      const elapsed = Math.min(100, now - read)
      read = now
      const accepted = guess - now > behind ? 0 : Math.min(elapsed, 200 - waiting)
      if (accepted <= 0) return
      reads.push([now, sim])
      sim += accepted
      waiting += accepted
      guess = Math.max(guess, now) + COST.worker * rate * accepted
      free = Math.max(free, now + m) + (COST.worker * rate * accepted + m) * vary()
      queue.push({ end: free, elapsed: accepted, at: now, soon, sim })
    }
    while (t < seconds * 1000) {
      const start = Math.ceil(t / V - 1e-9) * V
      tick(start, false)
      receive(start)
      const state0 = state
      t = start + D * vary() + m
      shown.push([Math.ceil(t / V) * V, state0])
      images++
      if (early) {
        const next = Math.ceil(t / V - 1e-9) * V
        const at = Math.max(t, start + Math.max(V, next - start) - delay - margin)
        if (at < next) {
          tick(at, true)
          t = at + m
          // Messages received while the page is idle keep the measured time short.
          const own = queue.at(-1)
          if (own?.soon && own.end < next) receive(own.end)
        }
      }
    }
  }
  // First image whose state has followed the new stick position for the servo time.
  const delays = []
  for (let k = 0; k < 3000; k++) {
    const event = 1000 + rand() * (seconds * 1000 - 3000)
    const r = reads.find((x) => x[0] >= event)
    const image = r && shown.find((x) => x[0] >= r[0] && x[1] >= r[1] + SERVO)
    if (image) delays.push(image[0] - event)
  }
  delays.sort((a, b) => a - b)
  return {
    delay: Math.round(delays[delays.length >> 1]),
    worst: Math.round(delays[Math.floor(delays.length * 0.9)]),
    images: Math.round(images / (t / 1000)),
    realTime: Math.round((100 * sim) / t),
  }
}
if (process.argv[1].endsWith('timeline.mjs')) {
  const rows = []
  for (const rate of (process.argv[2] || '1,4,6,8,10,12').split(',').map(Number))
    for (const [name, o] of [
      ['page, magnifier', { loupe: true }],
      ['page', {}],
      ['beside', { beside: true, behind: Number(process.argv[3] || 50) }],
    ])
      rows.push({ slowdown: rate, engine: name, ...run({ rate, ...o }) })
  console.table(rows)
}

// Every challenge is flown here by a program that only moves the sticks. It proves that each one
// can be done, that one star is easy, and that the values shown are those of the flight.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import { availableParallelism } from 'node:os'

const store = {}
globalThis.localStorage = { getItem: (k) => store[k] ?? null, setItem: (k, v) => (store[k] = v), removeItem: (k) => delete store[k] }
const { offers, slopes, kinds, Challenge, written, record, stars } = await import('../src/challenges.js')
const { begin, Session } = await import('../src/session.js')
const { Hands, handling, tour } = await import('../physics/navigator.mjs')
const { angles, clamp, g } = await import('../physics/flight.mjs')
const { soar, usual } = await import('../physics/soarer.mjs')
const vinon = await import('../physics/fields/vinon.mjs')
const field = (isMainThread ? process.argv.includes('--vinon') : workerData.vinon) ? vinon : undefined
const { course } = field ?? await import('../physics/fields/home.mjs')
const { runwayPilot } = await import('../src/runway.js')
const sign = field?.reverse ? -1 : 1
const side = sign * Math.sign(course.pylons.y)
const { abs, atan, atan2, hypot, sin, cos, sqrt, PI, min, max } = Math
const wrap = (x) => atan2(sin(x), cos(x))
const model = (name) => JSON.parse(readFileSync(new URL('../avions/' + name + '.json', import.meta.url)))

// Follow a course over the ground.
function steer(s, h, heading, feed, limit) {
  const over = max(5, hypot(s.vx, s.vy))
  return clamp(feed + (1.1 * over * wrap(heading - atan2(s.vy, s.vx))) / g, -limit, limit)
}
const line = (s, y, dir) => (dir > 0 ? -1 : 1) * atan((s.y - y) / (2.4 * max(5, hypot(s.vx, s.vy)))) + (dir > 0 ? 0 : PI)
function circle(s, x, y, R, dir) {
  const over = max(5, hypot(s.vx, s.vy)),
    away = hypot(s.y - y, s.x - x)
  return [atan2(s.y - y, s.x - x) + dir * (PI / 2 + atan((away - R) / (1.7 * over))), dir * atan(over ** 2 / (R * g))]
}
// The third star of this pass asks for the wind behind: a second half circuit, then the low line.
function downwind(m, h) {
  const usual = tour(m, h, 0, side),
    hands = new Hands(m, h),
    R = 28,
    near = field ? -95 : -135,
    end = 130
  let leg = 0
  return (s) => {
    const c = usual(s),
      height = -s.z - s.clearance
    if (!leg && c.phase < 3) return c
    leg ||= 1
    if (leg === 1 && s.x < near) leg = 2
    if (leg === 2 && s.x > near && side * s.y < 3 * R) leg = 3
    if (leg === 3 && s.x > end) leg = 4
    if (leg === 4 && s.x < end && side * s.y < 20) leg = 5
    const [heading, feed] =
      leg === 2 ? circle(s, near, side * 3 * R, R, side)
      : leg === 4 ? circle(s, end, side * R, R, -side)
      : [line(s, side * R * [0, 4, 0, 2, 0, 0][leg], leg === 3 ? 1 : -1), 0]
    const climb = clamp(1.2 * ((leg < 5 ? 16 : s.x > -32 ? 2.2 : 25) - height), -5, 5)
    return { ...hands.climb(s, steer(s, h, heading, feed, leg === 5 ? 0.5 : 1), climb), throttle: leg === 5 ? 1 : clamp(0.4 + 0.1 * (1.7 * h.Vs - s.speed), 0, 1) }
  }
}
const pilots = {
  // Aim at the marks along a straight slope, then round out.
  precision(m, h) {
    const hands = new Hands(m, h)
    let flare = 0
    return (s) => {
      // Follow the centre line with the steerable tailwheel throughout the rollout.
      if (s.ground && m.category === 'loriot') {
        const rudder = clamp(1.4 * wrap(-atan(s.y / 14) - angles(s)[2]) - 0.3 * s.r, -0.6, 0.6)
        return { elevator: 0.2, rudder, throttle: 0, flaps: 1 }
      }
      const height = -s.z - s.clearance,
        togo = sign * course.mark - 0.55 * s.speed - s.x
      if (s.ground) return { elevator: s.a.gear.tailwheel ? 0.2 : 0, throttle: 0, flaps: 1 }
      const bank = steer(s, h, line(s, 0, 1), 0, height < 1 ? 0.12 : 0.5)
      if (flare || height < 0.09 * h.Vs) {
        flare = 1
        const c = hands.climb(s, clamp(bank, -0.1, 0.1), -0.25 - 0.5 * clamp(height / (0.1 * h.Vs), 0, 1))
        return { ...c, throttle: 0, flaps: 1 }
      }
      const over = max(5, hypot(s.vx, s.vy))
      const slope = clamp(height / max(6, togo), 0.03, 0.4)
      return { ...hands.climb(s, bank, -slope * over), throttle: clamp(0.25 * (1.25 * h.Vs + 0.4 * s.wind.speed - s.speed), 0, 0.6), flaps: 1 }
    }
  },
  pass(m, h) {
    if (m.category === 'fleche') return downwind(m, h)
    const usual = tour(m, h, 0, side),
      hands = new Hands(m, h)
    let leg = 0,
      drift = field && m.category === 'fleche' ? 4 : 0
    return (s) => {
      const c = usual(s),
        height = -s.z - s.clearance,
        R = 28,
        turn = field?.reverse ? -99 : -135
      if (!leg && c.phase < 3) return c
      leg ||= 1
      if (leg === 1 && s.x < turn) leg = 2
      if (leg === 2 && s.x > turn && side * s.y < 20) leg = 3
      const [heading, feed] = leg === 2 ? circle(s, turn, side * R, R, side) : [line(s, leg === 1 ? side * 2 * R : -drift, leg === 1 ? -1 : 1), 0]
      if (leg === 3) drift = clamp(drift + 0.0008 * s.y, -8, 8)
      const low = m.category === 'etincelle' || (field?.reverse && m.category === 'epervier') ? 1.7 : 2.2
      const climb = clamp(1.2 * ((leg < 3 ? 16 : s.x < 32 ? low : 25) - height), -5, 5)
      return { ...hands.climb(s, steer(s, h, heading, feed, leg === 3 ? 0.5 : 1), climb), throttle: leg === 3 ? 1 : clamp(0.4 + 0.1 * (1.7 * h.Vs - s.speed), 0, 1) }
    }
  },
  pylons(m, h) {
    const usual = tour(m, h, 0, side),
      hands = new Hands(m, h)
    let far = 0
    const { half } = course.pylons, y = sign * course.pylons.y
    return (s) => {
      const c = usual(s)
      if (!far && c.phase === 2) far = 1
      if (!far) return c
      const height = -s.z - s.clearance
      // Leave space to turn inside the road on the eastern end.
      const tight = field?.reverse && m.category !== 'etincelle'
      const R = clamp(s.speed ** 2 / (g * 2.6), 12, 40)
      const turn = half + 2
      if (far === 1 && s.x < turn && side * (s.y - y) > 0) far = 2
      if (far === 2 && s.x < -turn) far = 3
      if (far === 3 && s.x > -turn && side * (s.y - y) < 0) far = 4
      if (far === 4 && s.x > turn) far = 1
      const [heading, feed] = far === 1 ? circle(s, turn, y, R, side) : far === 3 ? circle(s, -turn, y, R, side) : [line(s, far === 2 ? y + side * R : y - side * R, far === 2 ? -1 : 1), 0]
      return { ...hands.climb(s, steer(s, h, heading, feed, far % 2 ? 1.2 : 0.6), clamp(0.8 * (18 - height), -4, 5)), throttle: tight ? clamp(0.5 + 0.1 * (21 - s.speed), 0.12, 1) : field && s.speed > 30 ? 0.24 : s.speed > 3.7 * h.Vs ? 0.5 : 1 }
    }
  },
  thermal(m, h) {
    const hands = new Hands(m, h)
    const x = sign * course.thermal.x, y = sign * course.thermal.y
    return (s) => {
      const away = hypot(s.x - x, s.y - y),
        R = 12
      const near = away < 2.2 * R
      const [heading, feed] = near ? circle(s, x, y, R, 1) : [atan2(y + 8 - s.y, x - s.x), 0]
      const target = (near ? 1.3 : 1.5) * h.Vs
      const pitch = clamp(-0.03 + 0.05 * (s.speed - target), -0.3, 0.25)
      return { ...hands.sticks(s, steer(s, h, heading, feed, 0.75), pitch), throttle: 0 }
    }
  },
  rolls(m, h) {
    const usual = tour(m, h, 0, side),
      hands = new Hands(m, h)
    let phase = 0
    return (s) => {
      const c = usual(s),
        height = -s.z - s.clearance
      if (phase === 0 && c.phase < 1) return c
      phase ||= 1
      const [, pitch] = angles(s)
      if (phase === 1 && (height > 30 || abs(s.x) > (field ? 66 : 90))) phase = 2
      if (phase === 2 && pitch > 0.3 && s.speed > 1.7 * h.Vs) phase = 3
      if (phase === 1) return { ...hands.climb(s, steer(s, h, line(s, field?.reverse ? -18 : 0, 1), 0, 0.5), 0.35 * h.Vs), throttle: 1 }
      if (phase === 2) return { ...hands.sticks(s, 0, 0.35), throttle: 1 }
      return { aileron: 1, elevator: 0, rudder: 0, throttle: 0.7 }
    }
  },
  short: (m, h) => tour(m, h, 0, side),
  // The slope: the pilot of the demonstration, told where to fly.
  race: (m, h) => soar(m, h, { seconds: 999, boost: 1.6, beat: { half: 50, y: -9, height: 2 } }),
  lift: (m, h) => soar(m, h, { seconds: 999, pace: 1.35, beat: { ...usual, y: -20, height: 90 } }),
  summit: (m, h) => soar(m, h, { phase: 3 }),
  hover(m, h) {
    const usual = tour(m, h, 0, side),
      hands = new Hands(m, h)
    let leg = 0,
      gas = 0.44,
      top // height to hold, a little above the one where the nose comes up
    return (s) => {
      const c = usual(s),
        [, theta] = angles(s)
      if (!leg && c.phase < 1) return c
      leg ||= 1
      if (leg === 1 && -s.z > 12) leg = 2
      if (leg === 1) return { ...hands.climb(s, field?.reverse ? -0.3 : 0, 4), throttle: 0.42 }
      if (leg === 2 && theta > 1.1) {
        leg = 3
        top = 3 - s.z
      }
      if (leg === 2) return { ...hands.sticks(s, 0, 1.3), throttle: 0.37 }
      // Where the nose should point, seen from the body. It leans against the sideways speed.
      const a = s.m,
        w = [-0.1 * s.vx, -0.1 * s.vy - (field?.reverse ? 0.025 : 0), -1],
        z = s.z + top
      const u = [0, 1, 2].map((k) => (a[k] * w[0] + a[3 + k] * w[1] + a[6 + k] * w[2]) / hypot(...w))
      gas = clamp(gas + (0.15 * s.vz + 0.02 * z) * 0.004, 0.1, 0.9)
      return {
        throttle: clamp(gas + 0.12 * s.vz + 0.05 * z, 0.3, 1),
        elevator: clamp(-2.5 * u[2] - 0.35 * s.q),
        rudder: clamp(6 * u[1] - 1.5 * s.r - 0.2),
        aileron: clamp(-0.4 * s.p),
      }
    }
  },
}

// Fly at 60 pictures each second, as the page does.
export function fly(category, kind, { log = false, pace = 1 / 60, alone = false } = {}) {
  const m = model(category),
    challenge = new Challenge(category, kind, field)
  const state = begin({ model: m, field: field?.id, contest: true, wind: challenge.wind, final: challenge.final, aside: challenge.aside, aloft: challenge.aloft, site: challenge.away ? 'slope' : null, unpowered: challenge.rule.silent, guarded: false, brake: m.propulsion.brake })
  const path = []
  assert.equal(state.field?.id, field?.id)
  const session = new Session(state)
  session.pilot = alone ? () => ({ throttle: 0 }) : runwayPilot(pilots[kind](m, handling(m)), sign)
  for (let t = 0, i = 0; t < 220 && !challenge.over; t += pace, i++) {
    let done
    const cmd = session.advance(pace, {}, (result) => (done = result))
    if (process.env.TRACKS && !alone && i % 6 === 0)
      path.push([state.x, state.y, -state.z].map(x => +x.toFixed(2)))
    challenge.watch(state, session.recorder.result)
    if (done && !done.goAround) challenge.landed(done, state)
    if (log && i % Math.round((+process.argv[4] || 0.5) / pace) === 0) {
      const [phi, theta] = angles(state).map((a) => ((a * 180) / PI).toFixed(0))
      console.log(t.toFixed(1), 'x', state.x.toFixed(0), 'y', state.y.toFixed(0), 'h', (-state.z).toFixed(1), 'v', state.speed.toFixed(1), 'phi', phi, 'th', theta, 'gas', cmd.throttle?.toFixed(2), challenge.text)
    }
    if (state.broken && !done) break
  }
  if (process.env.TRACKS && !alone)
    writeFileSync(process.env.TRACKS + '/' + category + '-' + kind + '.json', JSON.stringify(path))
  return { category, kind, value: challenge.value, failed: challenge.failed, stars: challenge.stars, x: state.x.toFixed(1), y: state.y.toFixed(1), stored: record(category, kind, field) }
}
if (!isMainThread) {
  for (const [category, kind] of workerData.work) {
    // An aircraft left alone must not win what starts in the air.
    const alone = ['precision', 'thermal', 'summit'].includes(kind) ? fly(category, kind, { alone: true }) : null
    parentPort.postMessage({ ...fly(category, kind), alone })
  }
} else if (process.argv[3] && process.argv[2] !== '--vinon') console.log(fly(process.argv[2], process.argv[3], { log: true }))
else {
  const all = Object.keys(offers).map((c) => [c, field ? offers[c] : { ...offers[c], ...slopes[c] }])
  const work = all.flatMap(([c, own]) => Object.keys(own).map((k) => [c, k]))
  assert.equal(work.length, field ? 32 : 43)
  const limitsOf = Object.fromEntries(all)
  // Both places keep separate names, so that their records never mix.
  for (const c in slopes) for (const k in slopes[c]) assert(kinds[k].slope && !offers[c][k])
  const n = min(Number(process.env.FLIGHT_WORKERS || 5), availableParallelism())
  const results = (
    await Promise.all(
      Array.from({ length: n }, (_, i) => {
        const mine = work.filter((_, j) => j % n === i)
        return new Promise((resolve, reject) => {
          const out = [],
            worker = new Worker(new URL(import.meta.url), { workerData: { work: mine, vinon: !!field } })
          worker.on('message', (r) => {
            out.push(r)
            if (process.env.TRACE) console.log(r.category, r.kind, r.value, r.failed, r.x, r.y, r.stars)
          })
          worker.on('error', reject)
          worker.on('exit', () => resolve(out))
        })
      }),
    )
  ).flat()
  const failures = []
  for (const [category, kind] of work) {
    const r = results.find((x) => x.category === category && x.kind === kind)
    console.log(category.padEnd(12), kind.padEnd(10), r?.value == null ? '— ' + r?.failed : written(kind, r.value).padEnd(11) + '★'.repeat(r.stars), '  ', limitsOf[category][kind].join(' / '), r?.alone ? '   alone: ' + (r.alone.failed || written(kind, r.alone.value)) : '')
    if (r?.alone?.stars > 1) failures.push(category + ' ' + kind + ' alone')
    if (!r?.stars || abs(r.stored - r.value) > 0.006) failures.push(category + ' ' + kind)
  }
  // The limits go in the right direction and a better value never loses a star.
  for (const [category, kind] of work) {
    const limits = limitsOf[category][kind]
    assert.deepEqual(limits.map((x) => stars(kind, limits, x)), [1, 2, 3], category + ' ' + kind)
  }
  assert.deepEqual(failures, [])
  console.log('Challenges OK')
}

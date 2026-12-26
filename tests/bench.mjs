import assert from 'node:assert/strict'
import { writeFileSync, mkdtempSync, unlinkSync, rmdirSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
const fields = 't,x,y,z,vx,vy,vz,p,q,r,roulis,tangage,lacet,alpha,beta,portance,trainee,poussee'
const dir = mkdtempSync('./.csv-'),
  file = dir + '/test.json'
const near = (x, y, e = 0.0001) => assert(Math.abs(x - y) < e, x + ' != ' + y)
function run(cmd, vent = {}, start = { altitude_m: 100, vitesse_ms: 15, tangage_deg: 3 }) {
  writeFileSync(
    file,
    JSON.stringify({
      depart: start,
      vent,
      duree_s: 0.32,
      pas_sortie_s: 0.002,
      commandes: [{ t: 0.04, ...cmd }],
    }),
  )
  const [head, ...lines] = execFileSync(
    process.execPath,
    ['banc.mjs', '--avion', 'avions/alouette.json', '--scenario', file],
    { encoding: 'utf8' },
  )
    .trim()
    .split('\n')
  assert.equal(head, fields)
  assert.equal(lines.length, 161)
  const data = lines.map((l, i) => {
    const values = l.split(',').map(Number)
    assert.equal(values.length, 18)
    assert(values.every(Number.isFinite))
    near(values[0], i * 0.002, 1e-8)
    return Object.fromEntries(fields.split(',').map((key, j) => [key, values[j]]))
  })
  return data
}
try {
  const { sin, cos, tan, atan2, hypot } = Math
  const base = run({})
  const first = base[0]
  for (const key of ['x', 'y', 'vy', 'vz', 'roulis', 'lacet', 'p', 'q', 'r', 'beta']) near(first[key], 0)
  assert(first.poussee < 0) // Axial drag from an unpowered fixed propeller.
  near(first.z, -100)
  near(first.vx, 15)
  near(first.tangage, Math.PI / 60)
  near(first.alpha, first.tangage)
  assert(first.portance > 17 && first.portance < 26 && first.trainee > 1 && first.trainee < 3)
  const calm = run({}, {}, { altitude_m: 100, vitesse_ms: 0, tangage_deg: 0 })
  near(calm[0].poussee, 0)
  near(calm[1].vz, 0.002 * 9.80665)
  assert(calm[1].z > calm[0].z)
  for (const [input, rate, angle] of [
    ['gaz', 'poussee', 'vx'],
    ['aileron', 'p', 'roulis'],
    ['profondeur', 'q', 'tangage'],
    ['derive', 'r', 'lacet'],
  ]) {
    for (const sign of input === 'gaz' ? [1] : [-1, 1]) {
      const trace = run({ [input]: 0.65 * sign })
      assert.deepEqual(trace[20], base[20])
      const index = input === 'gaz' ? 145 : 65,
        point = trace[index]
      for (const key of [rate, angle]) {
        const diff = point[key] - base[index][key]
        assert(diff * sign > 0.0005, input + ' ' + key + ' ' + diff)
      }
      console.log(
        input,
        sign,
        rate,
        point[rate] - base[index][rate],
        angle,
        point[angle] - base[index][angle],
      )
      for (let i = 2; i < trace.length - 1; i += 7) {
        const a = trace[i],
          b = trace[i + 1],
          c = trace[i - 1]
        const { roulis: f, tangage: t, lacet: j, p, q, r, vx, vy, vz } = a
        for (const axis of ['x', 'y', 'z'])
          near((b[axis] - c[axis]) / 0.004, a['v' + axis] + (b['v' + axis] - c['v' + axis]) / 8, 0.001)
        // Semi-implicit Euler advances position with end-of-step velocity.
        // Over four ticks its centred finite difference leads by half a tick.
        const angular = (key) => a[key] + (b[key] - c[key]) / 8
        const l = (angular('q') * sin(f) + angular('r') * cos(f)) / cos(t)
        for (const [axis, value] of [
          ['roulis', angular('p') + l * sin(t)],
          ['tangage', angular('q') * cos(f) - angular('r') * sin(f)],
          ['lacet', l],
        ])
          near((b[axis] - c[axis]) / 0.004, value, 0.002)
        const u = (vx * cos(j) + vy * sin(j)) * cos(t) - vz * sin(t)
        const w0 = (vx * cos(j) + vy * sin(j)) * sin(t) + vz * cos(t),
          v0 = vy * cos(j) - vx * sin(j)
        const w = w0 * cos(f) - v0 * sin(f),
          v = w0 * sin(f) + v0 * cos(f)
        near(a.alpha, atan2(w, u), 1e-7)
        near(a.beta, atan2(v, hypot(u, w)), 1e-7)
      }
    }
  }
  const cross = run({}, { direction_deg: 90, vitesse_ms: 3 })
  near(cross[0].beta, 0, 1e-7)
  near(cross[0].vy, -3)
  near(cross[0].vx, 15)
  near(run({}, { vitesse_ms: 3, direction_deg: 0 })[0].vx, 12)
  near(run({}, { vitesse_ms: 3, direction_deg: 180 })[0].vx, 18)
  assert(cross[85].vy < 0 && cross[85].y < 0)
  console.log('CSV frames, units, timing and controls OK')
} finally {
  if (!process.env.KEEP_TEST_OUTPUT) {
    unlinkSync(file)
    rmdirSync(dir)
  }
}

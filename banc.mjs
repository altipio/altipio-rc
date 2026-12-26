import { readFileSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { create, step, angles, dt } from './physics/flight.mjs'
const { values } = parseArgs({ options: { avion: { type: 'string' }, scenario: { type: 'string' } } })
const load = (file) => JSON.parse(readFileSync(file, 'utf8'))
const { depart, vent, duree_s, pas_sortie_s, commandes = [] } = load(values.scenario)
if (!(pas_sortie_s >= dt && duree_s >= 0))
  throw Error('Invalid duration or sampling interval (minimum 0.001 s)')
const s = create(load(values.avion), depart, vent)
console.log('t,x,y,z,vx,vy,vz,p,q,r,roulis,tangage,lacet,alpha,beta,portance,trainee,poussee')
let command = {},
  index = 0
for (let n = 0; n * pas_sortie_s <= duree_s + 1e-10; n++) {
  const tick = Math.round((n * pas_sortie_s) / dt)
  while (s.ticks < tick) {
    while (index < commandes.length && commandes[index].t <= s.time + 1e-10)
      Object.assign(command, commandes[index++])
    step(s, command)
  }
  console.log(
    [
      s.time,
      s.x,
      s.y,
      s.z,
      s.vx,
      s.vy,
      s.vz,
      s.p,
      s.q,
      s.r,
      ...angles(s),
      s.alpha,
      s.beta,
      s.lift,
      s.drag,
      s.thrust,
    ]
      .map((x) => +x.toFixed(9))
      .join(','),
  )
}

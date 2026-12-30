// What makes each aircraft itself, as limits on the figures measured by fleet.mjs.
import assert from 'node:assert/strict'
import { cards } from '../src/cards.js'

const added = ['mesange', 'loriot', 'tourbillon', 'epervier', 'raie', 'etincelle', 'ritournelle', 'percheron']

export default function check(fleet) {
  const f = fleet,
    all = Object.values(fleet)
  // The fastest and the strongest of the fictional aircraft. The two twins are judged apart.
  const first = (key, side = 1) => all.filter(({ name }) => !name.startsWith('rafale')).sort((a, b) => side * (b[key] - a[key]))[0].name
  const within = (name, key, low, high) => assert(f[name][key] >= low && f[name][key] <= high, `${name} ${key} ${f[name][key]} not in ${low}…${high}`)

  // The speeds written on the cards of the hangar.
  for (const { name, Vs, top } of all) {
    assert(Math.abs(cards[name].stall / Vs - 1) < 0.03, `${name} stalls at ${Vs}`)
    assert(Math.abs(cards[name].top / top - 1) < 0.03, `${name} reaches ${top}`)
  }
  // The best glide belongs to Sillage.
  assert(first('glide') === 'sillage')
  for (const name of added) {
    const r = f[name]
    // The flown stall confirms the computed one, and the flown drag the steady one.
    within(name, 'slow', 0.86 * r.Vs, 1.04 * r.Vs)
    // (The windmilling propeller shades the tail a little.)
    within(name, 'agree', 0.9, 1.06)
    assert(r.margin > 5 && r.lost < 20 && r.loading * 10 < 70)
    // Whole flights: take-off or hand launch, circuit, held landing near the runway axis.
    for (const wind of ['calm', 'breeze']) {
      const c = r[wind]
      assert(c.landed, `${name} did not land, ${wind}`)
      assert(c.sink < 1.2 && c.air < 1.65 && c.offset < 3 && c.at > -60 && c.at < 20, `${name} ${wind} ${JSON.stringify(c)}`)
      assert(!Object.keys(c.damage).length, `${name} damaged, ${wind}`)
      // The cross wind alone moves the rollout of Epervier by 2.8 m. One gust pattern adds up to 3.5 m.
      assert(Math.abs(c.stop[1]) < (wind === 'calm' ? 5 : 7), `${name} ${wind} stops ${c.stop[1]} m from the axis`)
    }
    // The circuit is flown slower than the cruise of the trim (tests/neutral.mjs): the pilot holds
    // the nose up a little, never more than a quarter of the stick.
    assert(Math.abs(r.calm.stick.elevator) < 0.25 && Math.abs(r.calm.stick.aileron) < 0.08)
    assert(!r.final.broken, `${name} breaks on the hands-off final`)
  }

  // Mesange: slow, light, steady, never fast.
  within('mesange', 'Vs', 5, 6.8)
  within('mesange', 'top', 20, 28)
  within('mesange', 'roll', 60, 130)
  assert(first('Vs', -1) === 'mesange')

  // Tourbillon: hangs on its propeller, huge controls.
  within('tourbillon', 'thrust', 2.2, 3)
  within('tourbillon', 'roll', 300, 480)
  within('tourbillon', 'Vs', 6, 7.8)
  assert(f.tourbillon.hover.lean < 5 && f.tourbillon.hover.drift < 1 && f.tourbillon.hover.speed < 1)
  assert(first('thrust') === 'tourbillon')

  // Epervier: heavy, drops a wing without warning, wheels away in flight and down to land.
  within('epervier', 'top', 27, 33)
  within('epervier', 'drop', 45, 180)
  assert(first('drop') === 'epervier' && f.epervier.calm.retracted && f.epervier.calm.gear === 1)
  assert(added.every((n) => n === 'epervier' || !f[n].calm.retracted))

  // Raie: no tail, lively in roll, mushes instead of stalling.
  within('raie', 'roll', 250, 380)
  within('raie', 'drop', 0, 20)
  within('raie', 'glide', 9, 13)

  // Etincelle: the fastest, slippery, long landings.
  within('etincelle', 'top', 52, 66)
  within('etincelle', 'glide', 12, 17)
  assert(first('top') === 'etincelle' && added.every((n) => n === 'etincelle' || f[n].calm.stop[0] < f.etincelle.calm.stop[0]))

  // Ritournelle: two wings, much drag, fast rolls.
  within('ritournelle', 'glide', 4.5, 6.5)
  within('ritournelle', 'roll', 300, 450)
  assert(first('glide', -1) === 'ritournelle')

  // Percheron: big and heavy, unhurried, hardly moved by the gusts.
  within('percheron', 'mass', 5.5, 7)
  within('percheron', 'roll', 60, 120)
  assert(first('mass') === 'percheron' && first('sway', -1) === 'percheron')
  // Rafale 4S and 6S: flat sheets, short wing, two motors. They mush, roll fast, glide badly and
  // land on the belly faster than the others.
  for (const [name, thrust, top, roll] of [
    ['rafale4s', [1.5, 2], [40, 47], [170, 290]],
    ['rafale6s', [4.2, 5.1], [68, 76], [390, 600]],
  ]) {
    const r = f[name]
    within(name, 'thrust', ...thrust)
    within(name, 'top', ...top)
    within(name, 'roll', ...roll)
    within(name, 'glide', 3.5, 5.5)
    within(name, 'drop', 0, 15)
    // Carried a little below the computed stall by the nose still rising.
    within(name, 'slow', 0.82 * r.Vs, 1.04 * r.Vs)
    within(name, 'agree', 0.9, 1.06)
    // The measured balance leaves little margin, but some.
    within(name, 'margin', 0.5, 5)
    for (const wind of ['calm', 'breeze']) {
      const c = r[wind]
      assert(c.landed && !Object.keys(c.damage).length, `${name} ${wind} ${JSON.stringify(c)}`)
      assert(c.sink < 1.6 && c.air < 1.65 && c.offset < 3 && c.at > -60 && c.at < 20)
    }
    assert(!r.final.broken && !Object.keys(r.final.damage).length)
    // Opposite rotations: nothing to hold on the ailerons.
    assert(Math.abs(r.calm.stick.aileron) < 0.05 && Math.abs(r.calm.stick.elevator) < 0.3)
  }
  assert(Math.abs(f.rafale4s.mass - 0.666) < 0.001 && Math.abs(f.rafale6s.mass - 1) < 0.001)
  console.log('Fleet characters OK')
}

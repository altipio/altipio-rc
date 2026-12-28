// Facts about each aircraft that need no words. `stall` and `top` are measured in metres per
// second by tests/fleet.mjs, which refuses a card that lies. `wind` and `start` are the first
// conditions to try, `slope` the wind for the hill. In order of difficulty, from 1 to 5.
export const cards = {
  mesange: { difficulty: 1, types: ['glider', 'calm'], stall: 6.2, top: 24.3, wind: 0, slope: 5, since: 11 },
  alouette: { difficulty: 1, types: ['calm'], stall: 7.9, top: 25.6, wind: 1.5 },
  loriot: { difficulty: 1, types: ['calm'], stall: 6.9, top: 25.6, wind: 1 },
  sillage: { difficulty: 2, types: ['glider'], stall: 6.8, top: 25, wind: 1.5, slope: 6 },
  percheron: { difficulty: 2, types: ['calm'], stall: 9.4, top: 33.1, wind: 3, since: 11 },
  raie: { difficulty: 3, types: ['speed', 'aerobatic'], stall: 6.5, top: 37.8, wind: 2, slope: 6.5, since: 11 },
  fleche: { difficulty: 3, types: ['aerobatic'], stall: 9.8, top: 30.9, wind: 2.5 },
  ritournelle: { difficulty: 3, types: ['aerobatic', 'classic'], stall: 9, top: 33.9, wind: 1.5, since: 11 },
  epervier: { difficulty: 4, types: ['classic', 'speed'], stall: 9.5, top: 38.3, wind: 2, since: 11 },
  tourbillon: { difficulty: 4, types: ['aerobatic'], stall: 7.2, top: 30.6, wind: 1, since: 11 },
  rafale4s: { difficulty: 4, types: ['speed', 'aerobatic'], stall: 6.4, top: 43.1, wind: 1.5, slope: 8, since: 12 },
  etincelle: { difficulty: 5, types: ['speed'], stall: 10.1, top: 60.7, wind: 1.5, slope: 7, since: 11 },
  rafale6s: { difficulty: 5, types: ['speed', 'aerobatic'], stall: 7.8, top: 71.8, wind: 1.5, slope: 10, since: 12 },
}
export const levelOf = ({ difficulty }) => (difficulty < 2 ? 1 : difficulty < 4 ? 2 : 3)

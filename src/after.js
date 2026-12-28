// What a crash was, from the first contact and from the last moment in the air.
const { abs } = Math
function posture({ bank, sink, air, pitch = 0, separated = 0, vs = 0 }) {
  if (abs(bank) > 110) return 'roof'
  if (separated > 0.1 && (!vs || air < 1.3 * vs)) return 'stall'
  if (abs(bank) > 40) return 'side'
  if (pitch < -25 || sink > 0.5 * air) return 'dive'
  return sink > 1.8 ? 'hard' : ''
}
const obstacles = ['tree', 'windsock', 'hangar', 'obstacle']
export function crashCause(d) {
  if (obstacles.includes(d.crash)) return d.crash
  const { landing, shock } = d
  return (landing && !landing.bounces && posture(landing)) || (shock && posture(shock)) || 'hard'
}
// The moment shown on the sheet: the first contact when it decided the end.
export const crashMoment = (d) =>
  obstacles.includes(d.crash) || !d.landing || d.landing.bounces ? d.shock || d.landing : { ...d.landing, pitch: d.shock?.pitch }

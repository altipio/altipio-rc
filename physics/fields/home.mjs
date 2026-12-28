// Plan coordinates and heights in metres. Shared by rendering and contacts.
export const hangars = [
  [-58, -38, 14],
  [-43, -40, 8],
  [45, -74, 15],
]
export const pole = [-30, -11, 2.9]
export const runway = { halfLength: 90, halfWidth: 5, aim: -35 }
function forest() {
  let seed = 501786
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const result = []
  for (let i = 0; i < 760; i++) {
    const angle = rand() * 2 * Math.PI
    const radius = i < 82 ? 74 + rand() * 55 : 123 + rand() * 88
    const x = radius * Math.cos(angle),
      y = radius * Math.sin(angle)
    if (Math.abs(x) < 119 && Math.abs(y) < 72) continue
    const valley = Math.abs(angle - 3.61) < 0.27
    if (valley && radius < 125) continue
    const h = (3 + rand() * 8) * (valley ? 0.41 : 1) * Math.min(1, radius / 142)
    if (Math.abs(y) < 62 && radius < 207) continue
    result.push({ x, y, h, angle, pine: i % 4 !== 0 })
  }
  return result
}
export const trees = forest()

// Places and limits of the challenges.
export const course = {
  mark: runway.aim,
  final: { back: 32, side: -12, high: 2 },
  pass: { half: 30, top: 4, side: 6 },
  pylons: { half: 75, y: -25, height: 9, top: 40, lengths: 4 },
  // Rising air: up to `strength` in the middle, sinking slowly around it.
  thermal: { x: 25, y: -52, radius: 26, strength: 2.6 },
  release: { x: -45, y: -30, height: 40, seconds: 90 },
  hover: 60,
}

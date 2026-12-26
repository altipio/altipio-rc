// Draw the application icons from the shapes of the page logo. No image file is stored.
import { deflateSync } from 'node:zlib'
import { shapes } from './brand.mjs'
function inside(shape, x, y) {
  let odd = false
  for (let i = 0, j = shape.length - 2; i < shape.length; j = i, i += 2) {
    const [xi, yi, xj, yj] = [shape[i], shape[i + 1], shape[j], shape[j + 1]]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) odd = !odd
  }
  return odd
}
const crc = (data) => {
  let c = ~0
  for (const byte of data) {
    c ^= byte
    for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1
  }
  return ~c >>> 0
}
function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length)
  out.writeUInt32BE(data.length)
  out.write(type, 4, 'latin1')
  data.copy(out, 8)
  out.writeUInt32BE(crc(out.subarray(4, 8 + data.length)), 8 + data.length)
  return out
}
// `scale` is the logo width as a fraction of the icon. Maskable icons keep it in the safe zone.
export function icon(size, scale) {
  const N = 4,
    unit = 14 / (size * scale)
  const rows = Buffer.alloc(size * (1 + 3 * size))
  const back = [0xff, 0xd3, 0x42],
    ink = [0x08, 0x28, 0x29]
  for (let py = 0; py < size; py++)
    for (let px = 0; px < size; px++) {
      let hits = 0
      for (let k = 0; k < N * N; k++) {
        const x = (px + ((k % N) + 0.5) / N - size / 2) * unit + 8
        const y = (py + (Math.floor(k / N) + 0.5) / N - size / 2) * unit + 8
        hits += shapes.some((s) => inside(s, x, y))
      }
      for (let c = 0; c < 3; c++)
        rows[py * (1 + 3 * size) + 1 + 3 * px + c] = Math.round(back[c] + ((ink[c] - back[c]) * hits) / (N * N))
    }
  const head = Buffer.alloc(13)
  head.writeUInt32BE(size)
  head.writeUInt32BE(size, 4)
  head.set([8, 2, 0, 0, 0], 8)
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', head),
    chunk('IDAT', deflateSync(rows, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

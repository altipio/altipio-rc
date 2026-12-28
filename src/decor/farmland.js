import { texture } from './shapes.js'
import { random } from './light.js'

// Paint field boundaries, wheel tracks and the cut swath once. At close range
// the ground shader supplies grain, grass and the exact edges of the asphalt.
export function farmland({ plan, parcels, roads, airfield, woods }) {
  const rand = random(725)
  return texture(2048, 2048, (c, n) => {
    c.translate(n / 2, n / 2)
    c.scale(n / 2400, n / 2400)
    c.fillStyle = '#8b805f'
    c.fillRect(-1200, -1200, 2400, 2400)
    for (let x = -1200; x < 1200; x += 125) for (let y = -1200; y < 1200; y += 180) {
      c.fillStyle = ['#a29a66','#a8956c','#858856','#868d62','#798250'][Math.floor(rand()*5)]
      c.fillRect(x,y,125,180)
    }
    function path(points) {
      c.beginPath()
      for (const p of points) c.lineTo(...plan(...p))
    }
    for (const [colour, points] of parcels) {
      c.save()
      path(points)
      c.closePath()
      c.fillStyle = colour
      c.fill()
      c.clip()
      c.rotate(-0.06)
      c.strokeStyle = '#382e111f'
      for (let x = -450; x < 450; x += 11) {
        c.lineWidth = 0.17
        for (const offset of [0, 1.8]) c.strokeRect(x + offset, -450, 0.04, 900)
        c.fillStyle = rand() > 0.5 ? '#ffeb9909' : '#2c2d150b'
        c.fillRect(x, -450, 5, 900)
      }
      c.restore()
    }
    function area(points, colour) {
      c.beginPath()
      for (const p of points) c.lineTo(...p)
      c.closePath()
      c.fillStyle = colour
      c.fill()
    }
    for (const points of woods) area(points, '#55663d')
    for (const [i, points] of airfield.entries()) if (i === 1) area(points, '#99985d')
    c.lineJoin = c.lineCap = 'round'
    for (const rim of [true, false]) for (const [width, points] of roads) {
      path(points)
      c.strokeStyle = rim ? '#908369' : '#d1c6b0'
      c.lineWidth = width + (rim ? 1.2 : 0)
      c.stroke()
    }
    for (const [i, points] of airfield.entries()) if (i !== 1) area(points, '#929087')
  })
}

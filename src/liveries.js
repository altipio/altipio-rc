import { texture } from './decor/shapes.js'

// One sheet of paint for each aircraft: a single picture sent to the graphics chip, whatever
// the number of surfaces. Every tile is drawn in its own units, 0 to 1. A wing half goes from
// root to tip and from leading to trailing edge, the fuselage from nose to tail and from roof
// to belly. The other side is the mirror image, except the writing.
const W = 1024,
  H = 1184
const tiles = {
  wing: [0, 0, W, 320],
  under: [0, 320, W, 256],
  left: [0, 576, W, 192],
  right: [0, 768, W, 192],
  tail: [0, 960, 512, 160],
  finLeft: [512, 960, 256, 160],
  finRight: [768, 960, 256, 160],
  glass: [0, 1120, 256, 64],
}
// Picture coordinates of a point of a tile, a little inside its edges.
export function place(tile, x, y) {
  const [left, top, w, h] = tiles[tile]
  return [(left + 1.5 + x * (w - 3)) / W, 1 - (top + 1.5 + y * (h - 3)) / H]
}

class Pen {
  // `stretch` is the real height of the tile divided by its real width.
  constructor(c, [x, y, w, h], mirrored, stretch) {
    Object.assign(this, { c, x, y, w, h, mirrored, stretch })
  }
  px(x) {
    return this.x + (this.mirrored ? 1 - x : x) * this.w
  }
  py(y) {
    return this.y + y * this.h
  }
  inside(draw) {
    const { c } = this
    c.save()
    c.beginPath()
    c.rect(this.x, this.y, this.w, this.h)
    c.clip()
    draw(c)
    c.restore()
  }
  fill(color) {
    this.c.fillStyle = color
    this.c.fillRect(this.x, this.y, this.w, this.h)
  }
  poly(color, ...p) {
    this.inside((c) => {
      c.fillStyle = color
      c.beginPath()
      for (let i = 0; i < p.length; i += 2) c.lineTo(this.px(p[i]), this.py(p[i + 1]))
      c.fill()
    })
  }
  band(color, x0, x1, y0 = 0, y1 = 1) {
    this.poly(color, x0, y0, x1, y0, x1, y1, x0, y1)
  }
  // Smooth outline through a list of points, open at the bottom or closed.
  curve(color, ...p) {
    this.inside((c) => {
      c.fillStyle = color
      c.beginPath()
      const at = (i) => [this.px(p[2 * i]), this.py(p[2 * i + 1])],
        n = p.length / 2
      c.moveTo(...at(0))
      for (let i = 1; i < n - 1; i++) {
        const [a, b] = [at(i), at(i + 1)]
        c.quadraticCurveTo(...a, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
      }
      c.lineTo(...at(n - 1))
      c.fill()
    })
  }
  // Round on the aircraft, with a radius counted in heights of the tile.
  disc(color, x, y, r, ry = r) {
    this.inside((c) => {
      c.fillStyle = color
      c.beginPath()
      c.ellipse(this.px(x), this.py(y), r * this.stretch * this.w, ry * this.h, 0, 0, 7)
      c.fill()
    })
  }
  line(color, width, ...p) {
    this.inside((c) => {
      c.strokeStyle = color
      c.lineWidth = width * this.h
      c.lineJoin = c.lineCap = 'round'
      c.beginPath()
      for (let i = 0; i < p.length; i += 2) c.lineTo(this.px(p[i]), this.py(p[i + 1]))
      c.stroke()
    })
  }
  // Writing keeps its proportions on the aircraft. `size` in heights of the tile.
  text(color, string, x, y, size, font = 'italic 900') {
    this.inside((c) => {
      c.translate(this.px(x), this.py(y))
      c.scale((size * this.stretch * this.w) / 100, (size * this.h) / 100)
      c.font = font + ' 100px sans-serif'
      c.textAlign = 'center'
      c.textBaseline = 'middle'
      c.fillStyle = color
      c.fillText(string, 0, 0)
    })
  }
  checks(one, two, nx, ny, x0 = 0, x1 = 1, y0 = 0, y1 = 1) {
    const dx = (x1 - x0) / nx,
      dy = (y1 - y0) / ny
    for (let i = 0; i < nx; i++)
      for (let j = 0; j < ny; j++)
        this.band((i + j) % 2 ? one : two, x0 + i * dx, x0 + (i + 1) * dx, y0 + j * dy, y0 + (j + 1) * dy)
  }
  // Rays from a point, one colour out of two.
  rays(color, x, y, n, from, to, reach = 3) {
    const step = (to - from) / (2 * n)
    for (let i = 0; i < n; i++) {
      const [a, b] = [from + 2 * i * step, from + (2 * i + 1) * step]
      const p = (t) => [x + reach * this.stretch * Math.cos(t), y + reach * Math.sin(t)]
      this.poly(color, x, y, ...p(a), ...p(b))
    }
  }
}

const gaps = (p, color) => {
  // Fine panel lines.
  for (const x of [0.12, 0.31, 0.52, 0.74, 0.92]) p.line(color, 0.005, x, 0, x, 1)
  p.line(color, 0.005, 0, 0.32, 1, 0.32)
}
const looks = {
  // Warm upper panels and dark undersides with two white bars for orientation.
  oriole: {
    wing(p, { paint: [sun, ink, coral] }) {
      p.fill(sun)
      p.curve(ink, 0.18, 1, 0.55, 0.84, 0.7, 0.31, 0.8, 0, 1, 0, 1, 1)
      p.poly('#fffbed', 0.49, 1, 0.79, 0, 0.83, 0, 0.6, 1)
      p.poly(coral, 0.86, 1, 0.93, 0, 1, 0, 1, 1)
      p.line('#533f294a', 0.008, 0.09, 0.77, 0.96, 0.77)
    },
    under(p, { paint: [sun, ink] }) {
      p.fill(ink)
      for (const x of [0.48, 0.68]) p.band('#fffbed', x, x + 0.105)
      p.band(sun, 0.88, 1)
    },
    body(p, { paint: [sun, ink, coral] }) {
      p.fill(sun)
      p.curve(ink, 0, 0.58, 0.18, 0.78, 0.39, 0.53, 0.56, 0.14, 1, 0.3, 1, 1, 0, 1)
      p.curve('#fffbed', 0, 0.63, 0.13, 0.84, 0.38, 0.67, 0.58, 0.2, 0.8, 0.26, 0.48, 0.36, 0.27, 0.92, 0, 0.86)
      p.band(coral, 0.67, 0.703)
      p.band('#fffbed', 0.71, 0.72)
    },
    tail(p, { paint: [sun, ink, coral] }) {
      p.fill(sun)
      p.poly(ink, 0.4, 1, 0.72, 0, 0.85, 0, 0.63, 1)
      p.poly(coral, 0.7, 1, 0.9, 0, 1, 0, 1, 1)
    },
    fin(p, { paint: [sun, ink, coral], number }) {
      p.fill(ink)
      p.poly(sun, 0, 0.84, 1, 0.66, 1, 1, 0, 1)
      p.poly(coral, 0, 0, 1, 0, 1, 0.14, 0, 0.23)
      p.text('#fffbed', number, 0.49, 0.49, 0.35)
    },
  },
  // A blue tit: blue cap and wings, yellow belly, white cheek, black line through the eye.
  foam: {
    wing(p, a, right) {
      p.fill('#2e7ccf')
      p.poly('#1d5ca6', 0, 0, 1, 0, 1, 0.12, 0, 0.17)
      p.poly('#fff8e2', 0.36, 1, 0.52, 0, 0.6, 0, 0.44, 1)
      p.poly('#ffd23a', 0.45, 1, 0.61, 0, 1, 0, 1, 1)
      p.poly('#ff6f4e', 0.86, 1, 0.9, 0, 1, 0, 1, 1)
      if (right) p.text('#fff8e2', a.number, 0.2, 0.56, 0.62)
    },
    under(p) {
      p.fill('#ffd23a')
      p.poly('#24508f', 0.3, 0, 0.42, 0, 0.42, 1, 0.3, 1)
      p.poly('#ff6f4e', 0.86, 0, 1, 0, 1, 1, 0.86, 1)
    },
    body(p) {
      p.fill('#ffd23a')
      p.curve('#fffaf0', 0, 0, 0, 0.62, 0.06, 0.72, 0.16, 0.7, 0.24, 0.5, 0.3, 0, 0.3, 0)
      p.curve('#2e7ccf', 0, 0, 0, 0.26, 0.1, 0.3, 0.2, 0.42, 0.34, 0.5, 0.6, 0.56, 1, 0.66, 1, 0)
      p.curve('#17263d', 0, 0.36, 0.05, 0.38, 0.12, 0.42, 0.21, 0.52, 0.24, 0.58, 0.2, 0.55, 0.1, 0.5, 0, 0.43)
      p.disc('#fffaf0', 0.062, 0.43, 0.1)
      p.disc('#101a2b', 0.063, 0.43, 0.075)
      p.disc('#ffffff', 0.057, 0.4, 0.026)
      p.line('#c99a10', 0.012, 0.16, 0.82, 0.4, 0.86)
    },
    tail(p) {
      p.fill('#2e7ccf')
      p.poly('#ffd23a', 0.62, 0, 1, 0, 1, 1, 0.55, 1)
      p.poly('#fff8e2', 0.55, 0, 0.62, 0, 0.55, 1, 0.48, 1)
    },
    fin(p, a) {
      p.fill('#2e7ccf')
      p.poly('#ffd23a', 0, 0, 1, 0, 1, 0.42, 0, 0.3)
      p.poly('#fff8e2', 0, 0.3, 1, 0.42, 1, 0.5, 0, 0.38)
      p.text('#fff8e2', a.number, 0.62, 0.72, 0.36)
    },
  },
  // Rays of a whirlwind, checks below.
  burst: {
    wing(p, a, right) {
      p.fill('#15122b')
      p.rays('#7a2cff', -0.1, 1.3, 9, -1.62, 0.1, 9)
      p.poly('#c8ff2e', 0.7, 1, 0.8, 0, 0.84, 0, 0.74, 1)
      p.poly('#f4f0ff', 0.76, 1, 0.86, 0, 1, 0, 1, 1)
      p.poly('#c8ff2e', 0.9, 1, 0.95, 0, 1, 0, 1, 1)
      if (right) p.text('#f4f0ff', a.number, 0.4, 0.44, 0.5)
    },
    under(p) {
      p.fill('#f4f0ff')
      p.checks('#c8ff2e', '#15122b', 6, 3, 0.22, 0.86)
      p.band('#7a2cff', 0.86, 1)
    },
    body(p, a) {
      p.fill('#15122b')
      p.curve('#7a2cff', 0, 0.2, 0.12, 0.44, 0.34, 0.6, 0.62, 0.44, 0.86, 0.1, 1, 0, 1, 0, 0, 0)
      p.curve('#c8ff2e', 0, 0.34, 0.14, 0.52, 0.38, 0.68, 0.64, 0.5, 0.92, 0.06, 1, 0, 1, 0.14, 0.94, 0.2, 0.66, 0.62, 0.38, 0.8, 0.14, 0.64, 0, 0.5)
      p.text('#f4f0ff', a.number, 0.62, 0.84, 0.24)
      p.disc('#05040c', 0.035, 0.5, 0.13)
    },
    tail(p) {
      p.fill('#15122b')
      p.rays('#7a2cff', -0.1, 1.2, 5, -1.6, 0.1, 6)
      p.poly('#c8ff2e', 0.76, 1, 0.86, 0, 1, 0, 1, 1)
    },
    fin(p) {
      p.fill('#15122b')
      p.poly('#7a2cff', 0, 1, 0.4, 0, 1, 0, 1, 0.3)
      p.poly('#c8ff2e', 0.1, 1, 1, 0.3, 1, 0.52, 0.45, 1)
    },
  },
  // A sparrowhawk: slate and moss above, cream barred with brown below, yellow eye.
  fighter: {
    wing(p, a, right) {
      p.fill('#5d7f52')
      p.curve('#3c4b45', 0.05, 0, 0.12, 0.5, 0.3, 0.62, 0.36, 1, 0.56, 1, 0.5, 0.52, 0.38, 0.34, 0.33, 0, 0.33, 0)
      p.curve('#3c4b45', 0.62, 0, 0.6, 0.42, 0.76, 0.6, 0.78, 1, 1, 1, 0.94, 0.4, 0.86, 0.2, 0.86, 0, 0.86, 0)
      gaps(p, '#2c382f66')
      p.band('#f0b429', 0.55, 1, 0, 0.045)
      p.disc('#f2e6c4', 0.7, 0.52, 0.31)
      p.disc('#b5532a', 0.7, 0.52, 0.24)
      p.disc('#f2e6c4', 0.7, 0.52, 0.13)
      p.poly('#2b231c', 0, 0, 0.09, 0, 0.09, 1, 0, 1)
      if (right) p.text('#f2e6c4', a.number, 0.25, 0.52, 0.42, '900')
    },
    under(p) {
      p.fill('#f2e6c4')
      for (let i = 0; i < 13; i++) {
        const x = 0.1 + i * 0.07
        p.curve('#7b5a3c', x, 0.02, x + 0.02, 0.35, x - 0.012, 0.7, x + 0.006, 1, x + 0.026, 1, x + 0.014, 0.7, x + 0.042, 0.35, x + 0.022, 0.02)
      }
      p.disc('#f2e6c4', 0.7, 0.52, 0.31)
      p.disc('#b5532a', 0.7, 0.52, 0.24)
      p.disc('#f2e6c4', 0.7, 0.52, 0.13)
    },
    body(p, a) {
      p.fill('#f2e6c4')
      for (let i = 0; i < 19; i++) p.line('#7b5a3c', 0.02, 0.1 + i * 0.045, 0.72, 0.093 + i * 0.045, 0.98)
      p.curve('#5d7f52', 0, 0, 0, 0.6, 0.2, 0.66, 0.5, 0.62, 0.8, 0.66, 1, 0.7, 1, 0)
      p.curve('#3c4b45', 0.06, 0, 0.1, 0.34, 0.24, 0.4, 0.3, 0.66, 0.44, 0.62, 0.44, 0.3, 0.38, 0, 0.38, 0)
      p.curve('#3c4b45', 0.56, 0, 0.58, 0.5, 0.7, 0.66, 0.78, 0.4, 0.76, 0, 0.76, 0)
      p.band('#f0b429', 0, 0.045)
      p.poly('#2b231c', 0.045, 0, 0.055, 0, 0.055, 1, 0.045, 1)
      p.band('#b5532a', 0.8, 0.845)
      p.text('#f2e6c4', a.number, 0.56, 0.42, 0.4, '900')
      p.disc('#f2e6c4', 0.7, 0.42, 0.19)
      p.disc('#b5532a', 0.7, 0.42, 0.145)
      p.disc('#f2e6c4', 0.7, 0.42, 0.08)
      for (const x of [0.17, 0.42, 0.52, 0.64, 0.78]) p.line('#2c382f66', 0.007, x, 0, x, 1)
    },
    tail(p) {
      p.fill('#5d7f52')
      p.curve('#3c4b45', 0.3, 0, 0.4, 0.6, 0.6, 0.6, 0.7, 1, 1, 1, 1, 0, 1, 0)
      p.band('#f2e6c4', 0.9, 1)
    },
    fin(p) {
      p.fill('#5d7f52')
      p.poly('#3c4b45', 0, 1, 1, 1, 1, 0.66, 0, 0.8)
      for (let i = 0; i < 4; i++) p.poly(i % 2 ? '#7b5a3c' : '#f2e6c4', 0, 0.1 * i, 1, 0.1 * i, 1, 0.1 * i + 0.1, 0, 0.1 * i + 0.1)
    },
  },
  // An eagle ray: spots on a teal back, white belly with gills.
  ray: {
    wing(p, a, right) {
      p.fill('#00a596')
      p.curve('#0b3b52', 0, 0, 0.1, 0.1, 0.3, 0.12, 0.6, 0.16, 1, 0.36, 1, 0, 1, 0)
      p.curve('#0b3b52', 0.45, 1, 0.7, 0.8, 0.86, 0.5, 1, 0.3, 1, 1, 1, 1)
      p.curve('#27d3bd', 0, 0.34, 0.16, 0.42, 0.34, 0.62, 0.42, 1, 0, 1, 0, 1)
      const spots = [
        [0.1, 0.27, 0.035], [0.2, 0.36, 0.045], [0.14, 0.55, 0.04], [0.27, 0.24, 0.03], [0.31, 0.5, 0.05], [0.24, 0.72, 0.038],
        [0.4, 0.34, 0.042], [0.45, 0.62, 0.05], [0.37, 0.82, 0.034], [0.54, 0.42, 0.052], [0.6, 0.7, 0.045], [0.55, 0.22, 0.034],
        [0.67, 0.5, 0.055], [0.72, 0.28, 0.045], [0.78, 0.66, 0.05], [0.84, 0.44, 0.055], [0.93, 0.62, 0.05],
      ]
      for (const [x, y, r] of spots) p.disc('#eafff8', x, y, r)
      p.band('#ff8a1f', 0.965, 1)
      if (right) p.text('#0b3b52', a.number, 0.1, 0.86, 0.17)
    },
    under(p) {
      p.fill('#f6fffb')
      for (let i = 0; i < 5; i++) p.line('#ff8a1f', 0.022, 0.13, 0.26 + i * 0.07, 0.24, 0.24 + i * 0.07)
      p.poly('#0b3b52', 0.52, 0, 0.66, 0, 0.66, 1, 0.52, 1)
      p.band('#ff8a1f', 0.86, 1)
    },
    body(p) {
      p.fill('#f6fffb')
      p.curve('#0b3b52', 0, 0, 0, 0.55, 0.2, 0.6, 0.6, 0.58, 1, 0.6, 1, 0)
      p.curve('#27d3bd', 0.3, 0, 0.36, 0.3, 0.6, 0.4, 1, 0.36, 1, 0)
      p.disc('#ff8a1f', 0.16, 0.34, 0.12)
      p.disc('#06141f', 0.16, 0.34, 0.08)
      p.disc('#ffffff', 0.15, 0.31, 0.028)
      for (const [x, y] of [[0.44, 0.22], [0.56, 0.3], [0.7, 0.2], [0.84, 0.28]]) p.disc('#eafff8', x, y, 0.045)
    },
    fin(p, a) {
      p.fill('#ff8a1f')
      p.poly('#0b3b52', 0, 0.62, 1, 0.46, 1, 1, 0, 1)
      p.poly('#eafff8', 0, 0.52, 1, 0.36, 1, 0.46, 0, 0.62)
      p.text('#0b3b52', a.number, 0.62, 0.2, 0.3)
    },
  },
  // A spark: red and white cut by a bolt, black finish checks.
  racer: {
    wing(p, a, right) {
      p.fill('#f7f7f2')
      p.poly('#ff2d2d', 0, 0, 0.4, 0, 0.33, 0.45, 0.42, 0.45, 0.28, 1, 0, 1)
      p.poly('#111318', 0.4, 0, 0.44, 0, 0.375, 0.4, 0.465, 0.4, 0.31, 1, 0.28, 1, 0.42, 0.45, 0.33, 0.45)
      p.poly('#ff2d2d', 0.72, 0, 1, 0, 1, 1, 0.66, 1)
      p.poly('#111318', 0.69, 0, 0.72, 0, 0.66, 1, 0.63, 1)
      if (right) p.text('#111318', a.number, 0.55, 0.52, 0.66)
      else p.checks('#111318', '#f7f7f2', 6, 3, 0.47, 0.62, 0.1, 0.9)
    },
    under(p, a, right) {
      p.fill(right ? '#ff2d2d' : '#111318')
      p.poly('#f7f7f2', 0.3, 0, 0.46, 0, 0.46, 1, 0.3, 1)
      p.band('#ffe23a', 0.86, 1)
    },
    body(p, a) {
      p.fill('#f7f7f2')
      p.poly('#ff2d2d', 0, 0, 0.52, 0, 0.46, 0.45, 0.56, 0.45, 0.4, 1, 0, 1)
      p.poly('#111318', 0.52, 0, 0.55, 0, 0.5, 0.38, 0.605, 0.38, 0.43, 1, 0.4, 1, 0.56, 0.45, 0.46, 0.45)
      p.text('#f7f7f2', a.number, 0.33, 0.56, 0.4)
      p.checks('#111318', '#f7f7f2', 10, 6, 0.86, 1)
    },
    tail(p) {
      p.fill('#ff2d2d')
      p.poly('#f7f7f2', 0.5, 0, 0.7, 0, 0.6, 1, 0.4, 1)
    },
    fin(p, a) {
      p.fill('#ff2d2d')
      p.poly('#111318', 0, 0.74, 1, 0.74, 1, 1, 0, 1)
      p.text('#f7f7f2', a.number, 0.6, 0.4, 0.48)
    },
  },
  // A fairground biplane: crimson, cream scallops, checked rudder.
  checker: {
    wing(p, a, right) {
      p.fill('#c21f3a')
      for (let i = 0; i < 5; i++) {
        const x = 0.06 + i * 0.19
        p.curve('#fff3d6', x, 0, x + 0.02, 0.5, x + 0.095, 1.1, x + 0.17, 0.5, x + 0.19, 0, x + 0.19, 0)
      }
      p.band('#17335c', 0, 1, 0, 0.09)
      p.band('#17335c', 0.93, 1)
      if (right) p.text('#17335c', a.number, 0.535, 0.4, 0.34, '900')
    },
    under(p) {
      p.fill('#fff3d6')
      p.checks('#17335c', '#fff3d6', 10, 2, 0.1, 0.9)
      p.band('#c21f3a', 0.9, 1)
    },
    body(p, a) {
      p.fill('#c21f3a')
      p.curve('#fff3d6', 0.14, 0.62, 0.3, 0.52, 0.6, 0.44, 0.9, 0.36, 1, 0.34, 1, 0.52, 0.9, 0.55, 0.6, 0.62, 0.3, 0.72, 0.14, 0.62)
      p.curve('#17335c', 0.14, 0.7, 0.3, 0.78, 0.6, 0.68, 1, 0.56, 1, 0.62, 0.6, 0.75, 0.3, 0.84, 0.14, 0.74)
      p.band('#f4f0e6', 0, 0.13)
      p.band('#17335c', 0.125, 0.145)
      p.disc('#fff3d6', 0.55, 0.4, 0.23)
      p.text('#17335c', a.number, 0.55, 0.41, 0.28, '900')
    },
    tail(p) {
      p.fill('#c21f3a')
      for (let i = 0; i < 3; i++) {
        const x = 0.1 + i * 0.28
        p.curve('#fff3d6', x, 0, x + 0.04, 0.5, x + 0.14, 1.1, x + 0.24, 0.5, x + 0.28, 0, x + 0.28, 0)
      }
    },
    fin(p) {
      p.checks('#17335c', '#fff3d6', 6, 5)
      p.poly('#c21f3a', 0, 0, 0.48, 0, 0.48, 1, 0, 1)
    },
  },
  // A draught horse: yellow, black harness, red shoes.
  tug: {
    wing(p, a, right) {
      p.fill('#ffcf1a')
      p.poly('#1b2733', 0, 0, 1, 0, 1, 0.1, 0, 0.1)
      p.poly('#1b2733', 0.62, 0, 0.67, 0, 0.67, 1, 0.62, 1)
      p.poly('#d4242b', 0.69, 0, 1, 0, 1, 1, 0.69, 1)
      p.poly('#fff7df', 0.86, 0, 0.93, 0, 0.93, 1, 0.86, 1)
      if (right) p.text('#1b2733', a.number, 0.33, 0.56, 0.62, '900')
    },
    under(p) {
      p.fill('#1b2733')
      for (const x of [0.16, 0.42, 0.68]) p.poly('#ffcf1a', x, 0, x + 0.13, 0, x + 0.13, 1, x, 1)
      p.band('#d4242b', 0.9, 1)
    },
    body(p, a) {
      p.fill('#ffcf1a')
      p.curve('#1b2733', 0, 0.74, 0.2, 0.72, 0.5, 0.62, 1, 0.5, 1, 1, 0, 1)
      p.curve('#d4242b', 0, 0.66, 0.2, 0.65, 0.5, 0.54, 1, 0.4, 1, 0.5, 0.5, 0.62, 0.2, 0.72, 0, 0.74)
      p.text('#1b2733', a.number, 0.6, 0.36, 0.34, '900')
      p.line('#8a6d00', 0.012, 0.18, 0.02, 0.18, 0.7)
      // Side windows of the cabin.
      p.poly('#173049', 0.215, 0.1, 0.3, 0.1, 0.3, 0.4, 0.2, 0.42)
      p.poly('#173049', 0.31, 0.1, 0.385, 0.1, 0.42, 0.34, 0.31, 0.4)
      p.poly('#6fa3c8', 0.225, 0.13, 0.25, 0.13, 0.232, 0.39, 0.212, 0.39)
      p.poly('#6fa3c8', 0.33, 0.13, 0.35, 0.13, 0.34, 0.37, 0.32, 0.38)
      p.disc('#1b2733', 0.05, 0.4, 0.1)
      p.disc('#1b2733', 0.09, 0.44, 0.08)
    },
    tail(p) {
      p.fill('#ffcf1a')
      p.poly('#d4242b', 0.66, 0, 1, 0, 1, 1, 0.66, 1)
      p.poly('#1b2733', 0.6, 0, 0.66, 0, 0.66, 1, 0.6, 1)
    },
    fin(p, a) {
      p.fill('#ffcf1a')
      p.poly('#d4242b', 0, 0, 1, 0, 1, 0.3, 0, 0.3)
      p.poly('#1b2733', 0, 0.3, 1, 0.3, 1, 0.37, 0, 0.37)
      p.text('#1b2733', a.number, 0.6, 0.66, 0.42, '900')
    },
  },
}

export function sheet(a) {
  const look = looks[a.style],
    { wing, tail, fin, body } = a
  const mean = (s) => (s.chord * (1 + s.taper)) / 2
  return texture(W, H, (c) => {
    const pen = (tile, mirrored, stretch, half) => {
      const [x, y, w, h] = tiles[tile]
      return new Pen(c, half === undefined ? [x, y, w, h] : [x + (half * w) / 2, y, w / 2, h], mirrored, stretch)
    }
    const slim = (2 * mean(wing)) / wing.span
    // From above, the left wing is on the left. From below, on the right.
    for (const right of [false, true]) {
      look.wing(pen('wing', !right, slim, +right), a, right)
      look.under(pen('under', right, slim, +!right), a, right)
      const side = pen(right ? 'right' : 'left', right, body.height / (body.sections[0].x - body.rear))
      look.body(side, a, right)
      look.fin(pen(right ? 'finRight' : 'finLeft', right, fin.span / mean(fin)), a, right)
      if (tail) look.tail(pen('tail', !right, (2 * mean(tail)) / tail.span, +right), a, right)
    }
    // Glass reflects the sky at the top and the grass below.
    const [x, y, w, h] = tiles.glass
    const sky = c.createLinearGradient(0, y, 0, y + h)
    for (const [t, color] of [[0, '#d9f1ff'], [0.22, '#7db4d8'], [0.5, '#285a85'], [0.62, '#16314d'], [1, '#0b1a2b']]) sky.addColorStop(t, color)
    c.fillStyle = sky
    c.fillRect(x, y, w, h)
    c.fillStyle = '#ffffff66'
    c.fillRect(x + 60, y, 26, h * 0.6)
    c.fillRect(x + 94, y, 8, h * 0.6)
  })
}

// Motor harmonics, blade passage, turbulent wake and airframe noise.
// Reading a moving delay tap supplies both propagation and Doppler shift.

class Rc extends AudioWorkletProcessor {
  constructor() {
    super()
    this.t = {
      rps: 0,
      load: 0,
      tip: 0,
      // The second motor of a twin, silent on the other aircraft.
      rps2: 0,
      load2: 0,
      tip2: 0,
      air: 0,
      dist: 20,
      blades: 2,
      poles: 14,
      wind: 0,
      pan: 0,
      level: 1,
      gear: 0,
    }
    this.c = { ...this.t }
    this.ph = this.ph2 = 0
    this.pm = this.pm2 = 0
    this.buf = new Float32Array(131072)
    this.w = 0
    this.n1 = 0
    this.n2 = 0
    this.n3 = 0
    this.d = 2000
    this.lp = 0
    this.lp2 = 0
    this.g = 0
    this.port.onmessage = (e) => {
      if (e.data.reset) {
        this.buf.fill(0)
        this.lp = this.lp2 = 0
        this.c.dist = e.data.dist
        this.d = Math.min(120000, (this.c.dist / 340) * sampleRate)
      }
      const { reset, ...data } = e.data
      Object.assign(this.t, data)
    }
  }
  // One motor and its propeller, from the angles of the shaft and of its magnets.
  motor(f, turn, magnets, load, tip) {
    const a = 6.2831853 * turn * this.c.blades
    // Blade passing tone: steeper wave front with load and tip speed; slight blade mismatch at shaft rate.
    const h = 0.25 + 0.75 * load,
      e = tip * tip
    let s = 0
    s += Math.sin(a) * 0.9
    s += Math.sin(2 * a + 0.4) * (0.25 + 0.55 * tip) * h * 1.2
    s += Math.sin(3 * a + 1.1) * (0.1 + 0.65 * e) * h
    s += Math.sin(4 * a + 0.3) * (0.05 + 0.6 * e) * h
    s += Math.sin(5 * a + 2) * 0.5 * e * h
    s += Math.sin(7 * a) * 0.35 * e * e * h
    s *= e * (0.35 + 0.65 * h)
    s += 0.14 * Math.sin(6.2831853 * turn) * tip * (0.4 + 0.6 * h)
    const wash = (this.n1 - this.n2) * (0.8 + 0.6 * Math.sin(a + 0.8)) * e * (0.5 + 1.2 * h)
    const m = 6.2831853 * magnets,
      whine =
        (Math.sin(m) * 0.5 + Math.sin(2 * m + 0.5) * 0.3 + Math.sin(6 * m) * 0.1) *
        (0.02 + 0.075 * load) *
        Math.min(1, f / 25)
    return s * 0.62 + wash * 0.8 + whine
  }
  process(_, out) {
    const L = out[0][0],
      R = out[0][1] || L,
      c = this.c,
      t = this.t,
      N = L.length,
      k = 0.012,
      sr = sampleRate
    for (let i = 0; i < N; i++) {
      if ((i & 15) === 0) for (const q in c) c[q] += (t[q] - c[q]) * (q === 'rps' || q === 'rps2' ? 0.06 : k) * 2
      const f = c.rps
      this.ph += f / sr
      if (this.ph > 1) this.ph -= 1
      this.pm += (f * c.poles * 0.5) / sr
      if (this.pm > 1) this.pm -= 1
      const f2 = c.rps2
      this.ph2 = (this.ph2 + f2 / sr) % 1
      this.pm2 = (this.pm2 + (f2 * c.poles * 0.5) / sr) % 1
      const wn = Math.random() * 2 - 1
      this.n1 += (wn - this.n1) * 0.22
      this.n2 += (this.n1 - this.n2) * 0.05
      this.n3 += (wn - this.n3) * 0.6
      const motors = this.motor(f, this.ph, this.pm, c.load, c.tip) + (f2 > 0.01 ? this.motor(f2, this.ph2, this.pm2, c.load2, c.tip2) : 0)
      const rush = (this.n3 - this.n1) * c.air * c.air * 0.1 + (this.n1 - this.n2) * c.air * c.air * 0.5
      this.buf[this.w] = motors + rush
      const target = Math.min(120000, Math.max(8, (c.dist / 340) * sr))
      this.d += (target - this.d) * 0.0006
      let r = this.w - this.d
      if (r < 0) r += 131072
      const j = r | 0,
        q = r - j
      let y = this.buf[j] * (1 - q) + this.buf[(j + 1) & 131071] * q
      this.w = (this.w + 1) & 131071
      // Air soaks up treble with distance; the ground adds a little body when close.
      const fc = Math.min(0.95, 38 / (c.dist + 18))
      this.lp += (y - this.lp) * fc
      this.lp2 += (this.lp - this.lp2) * 0.5
      y = this.lp * 0.6 + this.lp2 * 0.4
      const gain = 5.5 / (c.dist + 4.5)
      y *= gain * 2.1
      const amb = (this.n1 - this.n2) * 0.02 * c.wind + this.n2 * 0.06 * c.wind
      const v = Math.tanh(y * 1.15) * c.level
      const p = c.pan * 0.7
      L[i] = v * Math.sqrt(0.5 * (1 - p)) * 1.3 + amb * c.level
      R[i] = v * Math.sqrt(0.5 * (1 + p)) * 1.3 + amb * c.level * 0.95
    }
    return true
  }
}
registerProcessor('rc-sound', Rc)

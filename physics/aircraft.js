// Turns an aircraft JSON (builder's units and axes) into the arrays used by the solver.
// Builder axes: x rearward from the datum, y to the right, z up. Body axes: x fwd, y right, z down.
import { PROFILES, compileProfile, flapConstants } from './profiles.js'
const D = Math.PI / 180
const num = (v, d) => (typeof v === 'number' && isFinite(v) ? v : d)

function profile(json, name) {
  const p = (json.profiles && json.profiles[name]) || PROFILES[name]
  if (!p) throw new Error('Unknown airfoil: ' + name)
  return compileProfile(p)
}

// Mean aerodynamic chord of a straight-tapered wing, and where its leading edge sits.
// The files give the winding resistance of a catalogue, measured cold and without a propeller. On
// the bench, turning a propeller at full throttle, a motor loses about 2.3 times as much: 90 tests
// of T-Motor with measured torque and 585 of Scorpion. The catalogue value follows from Kv and mass,
// kt / sqrt(R) = 0.418 m^0.98 for 46 motors of 35 to 906 g. A file that gives more is kept.
// `underLoad` marks a resistance already set from a bench or a flight.
function underLoad({ motor }, elements) {
  const mass = elements.find((e) => e.name === 'motor')?.mass
  if (motor.underLoad || !(mass > 0)) return motor.resistance
  const kt = 60 / (2 * Math.PI * motor.kv)
  return Math.max(motor.resistance, 2.3 * (kt / (0.418 * mass ** 0.98)) ** 2)
}

export function planform(w) {
  const b = w.span,
    cr = w.rootChord,
    ct = num(w.tipChord, cr),
    l = ct / cr
  const S = (b * (cr + ct)) / 2,
    mac = ((2 / 3) * cr * (1 + l + l * l)) / (1 + l)
  const yMac = ((b / 6) * (1 + 2 * l)) / (1 + l),
    sw = Math.tan(num(w.sweepDeg, 0) * D)
  const xLe = w.position.x + cr / 4 + yMac * sw - mac / 4
  return { S, mac, yMac, xLe, AR: (b * b) / S, b, cr, ct }
}

const V = (x, y, z) => [x, y, z]
const sub = (a, b) => V(a[0] - b[0], a[1] - b[1], a[2] - b[2])
const cross = (a, b) => V(a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])
const unit = (a) => {
  const l = Math.hypot(...a)
  return V(a[0] / l, a[1] / l, a[2] / l)
}

export function buildAircraft(json) {
  const w = json.wing,
    h = json.tail,
    f = json.rudder,
    fus = json.fuselage
  // A biplane brings a second wing. A flying wing has no tailplane.
  const w2 = json.lowerWing
  const wp = planform(w),
    hp = h && planform(h),
    wp2 = w2 && planform(w2)

  // ---- Mass, centre of gravity, inertia ----------------------------------------------------
  const el = []
  const add = (name, m, x, y, z, sx = 0, sy = 0, sz = 0) => {
    el.push({ name, m, x, y, z, sx, sy, sz })
  }
  // Air that a rolling wing carries along, per unit of density. A flat plate in two dimensions
  // moves pi/4 c^2 per metre. The factor for the finite span is fitted on a potential flow lattice.
  let carried = 0
  const panels = (w, wp) => {
    const l = wp.ct / wp.cr,
      // Mean square of the spanwise position, for a mass spread like the chord.
      square = (wp.b ** 2 / 24) * ((1 + 3 * l) / (1 + l))
    carried += (((Math.PI / 4) * wp.cr ** 2 * wp.b ** 3) / 12) * ((1 + 3 * l + 6 * l * l) / 10) * (wp.AR / (wp.AR + 0.5 + 1.25 * l)) * Math.cos(num(w.sweepDeg, 0) * D)
    const dih = Math.tan(num(w.dihedralDeg, 0) * D)
    const mw = num(json.masses.wingDensity, 0.6) * wp.S
    for (const s of [-1, 1])
      add(
        'wing',
        mw / 2,
        w.position.x + 0.42 * wp.cr + wp.yMac * Math.tan(num(w.sweepDeg, 0) * D),
        s * wp.yMac,
        w.position.z + wp.yMac * dih,
        wp.mac * 0.8,
        Math.sqrt(12 * (square - wp.yMac ** 2)),
        0.02,
      )
  }
  panels(w, wp)
  if (w2) panels(w2, wp2)
  const mh = num(json.masses.tailDensity, 0.4)
  if (h) add('tail', mh * hp.S, h.position.x + hp.cr * 0.45, 0, h.position.z, hp.mac, hp.b, 0.01)
  const Sf = (f.height * (f.rootChord + f.tipChord)) / 2
  add(
    'rudder',
    mh * Sf,
    f.position.x + f.rootChord * 0.5,
    0,
    f.position.z + f.height * 0.45,
    f.rootChord,
    0.01,
    f.height,
  )
  for (const e of json.masses.elements) {
    const t = e.size || [0, 0, 0]
    add(e.name, e.mass, e.x, num(e.y, 0), num(e.z, 0), t[0], t[1], t[2])
  }
  let M = 0,
    mx = 0,
    mz = 0
  for (const e of el) {
    M += e.m
    mx += e.m * e.x
    mz += e.m * e.z
  }
  const xNatural = mx / M,
    zcg = mz / M
  // A requested CG is reached the way a builder does it: by sliding the battery.
  let xcg = xNatural,
    batteryLimited = false,
    batteryShift = 0
  if (typeof json.masses.cgPercent === 'number') {
    xcg = wp.xLe + (json.masses.cgPercent / 100) * wp.mac
    const bat = el.find((e) => e.name === 'battery')
    if (bat) {
      batteryShift = ((xcg - xNatural) * M) / bat.m
      const front = fus.sections[0].x + bat.sx / 2
      const rear = fus.sections.at(-1).x - bat.sx / 2
      if (front > rear) throw new RangeError('Battery longer than fuselage')
      if (bat.x + batteryShift < front || bat.x + batteryShift > rear) {
        batteryLimited = true
        batteryShift = Math.max(front, Math.min(rear, bat.x + batteryShift)) - bat.x
        xcg = xNatural + (batteryShift * bat.m) / M
      }
      bat.x += batteryShift
    } else xcg = xNatural
  }
  let Ixx = 0,
    Iyy = 0,
    Izz = 0,
    Ixz = 0
  for (const e of el) {
    const x = -(e.x - xcg),
      y = e.y,
      z = -(e.z - zcg)
    Ixx += e.m * (y * y + z * z + (e.sy ** 2 + e.sz ** 2) / 12)
    Iyy += e.m * (x * x + z * z + (e.sx ** 2 + e.sz ** 2) / 12)
    Izz += e.m * (x * x + y * y + (e.sx ** 2 + e.sy ** 2) / 12)
    Ixz += e.m * x * z
  }
  const B = (x, y, z) => V(-(x - xcg), y, -(z - zcg))

  // ---- Lifting strips ----------------------------------------------------------------------
  const strips = []
  const surfaces = []
  // Even and odd ids are the two halves of a surface. 0-1 wing, 2-3 tailplane, 4 fin, 6-7 lower wing.
  const addSurface = (id, name, prof, n, pointAt, chordAt, twistAt, up, control, half, AR) => {
    // pointAt(s): quarter-chord point for s in [0,1]; order goes left->right (or top->bottom).
    surfaces.push({ name, AR, first: strips.length, n })
    for (let i = 0; i < n; i++) {
      const s0 = i / n,
        s1 = (i + 1) / n,
        sm = (s0 + s1) / 2
      const c = chordAt(sm),
        tw = twistAt(sm)
      let A = pointAt(s0),
        E = pointAt(s1)
      // Streamwise strips: sweep only bends the vortex line, never the section itself.
      const ln = sub(E, A),
        span = Math.hypot(ln[1], ln[2]),
        m = V(0, ln[1] / span, ln[2] / span)
      // Chord line tilted by incidence about the span axis; n = "up" for this surface.
      const c0 = V(1, 0, 0)
      const n0 = unit(cross(m, c0)) // c x n = m  <=>  n = m x c
      const ch = V(
        c0[0] * Math.cos(tw) + n0[0] * Math.sin(tw),
        c0[1] * Math.cos(tw) + n0[1] * Math.sin(tw),
        c0[2] * Math.cos(tw) + n0[2] * Math.sin(tw),
      )
      const nn = unit(cross(m, ch))
      const mid = V((A[0] + E[0]) / 2, (A[1] + E[1]) / 2, (A[2] + E[2]) / 2)
      // Tip vortices leave slightly inboard: standard quarter-panel inset for uniform spacing.
      const tipA = half !== 1 && i === 0,
        tipB = half !== 0 && i === n - 1
      if (tipA) A = pointAt(s0 + 0.25 / n)
      if (tipB) E = pointAt(s1 - 0.25 / n)
      const st = {
        surf: id,
        name,
        r: mid,
        A,
        E,
        c: ch,
        n: nn,
        m,
        chord: c,
        span,
        prof,
        AR,
        ctl: null,
        e: 0,
        cover: 0,
        side: Math.sign(mid[1]),
      }
      if (control) {
        for (const q of [].concat(control)) {
          // a strip belongs to the control covering most of it
          const cov = q.cover(s0, s1)
          if (cov > st.cover) {
            st.ctl = q.name
            st.e = q.chord
            st.cover = cov
          }
        }
      }
      // Short lag of the lift. Neighbouring strips answer each other through their wash. Broad
      // chords cut in narrow strips need more time to settle than one step allows.
      st.lag = Math.max(8, (13 * c) / (Math.PI * span))
      const fc = flapConstants(st.e)
      st.tau = fc.tau
      st.cmf = fc.cm
      strips.push(st)
    }
  }
  const overlap = (a, b, c, d) => Math.max(0, Math.min(b, d) - Math.max(a, c)) / (b - a)
  const wingLike = (id, name, s, p, prof, nHalf, ctl) => {
    const di = num(s.dihedralDeg, 0) * D,
      sw = Math.tan(num(s.sweepDeg, 0) * D)
    const inc = num(s.incidenceDeg, 0) * D,
      tw = num(s.twistDeg, 0) * D
    for (const side of [0, 1]) {
      // 0 left (tip->root), 1 right (root->tip)
      const eta = (t) => (side ? t : 1 - t)
      const pt = (t) => {
        const y = (eta(t) * p.b) / 2
        return B(s.position.x + p.cr / 4 + y * sw, side ? y : -y, s.position.z + y * Math.tan(di))
      }
      addSurface(
        id + side,
        name,
        prof,
        nHalf,
        pt,
        (t) => p.cr + (p.ct - p.cr) * eta(t),
        (t) => inc + tw * eta(t),
        null,
        [].concat(ctl).map((q) => ({
          ...q,
          name: q.pair ? q.name + (side ? 'R' : 'L') : q.name,
          cover: (a, b) => (side ? overlap(a, b, q.from, q.to) : overlap(1 - b, 1 - a, q.from, q.to)),
        })),
        side,
        p.AR,
      )
    }
  }
  const ail = w.ailerons || { start: 0, end: 0, chord: 0.25, upDeg: 0, downDeg: 0 }
  // Without a tailplane the two ailerons are also the elevator.
  const elv = h ? h.control : { chord: ail.chord, upDeg: ail.pitchUpDeg, downDeg: ail.pitchDownDeg },
    // A plain fin has no moving part.
    rud = f.control || { chord: 0, travelDeg: 0 }
  const half = num(w.strips, 10)
  const ailerons = (a) => ({ name: 'ail', pair: true, chord: a.chord, from: a.start, to: a.end })
  wingLike(0, 'wing', w, wp, profile(json, w.profile), half, [
    ailerons(ail),
    ...(w.flaps ? [{ name: 'flap', chord: w.flaps.chord, from: w.flaps.start, to: w.flaps.end }] : []),
  ])
  // Sharp swept leading edge that sheds a vortex: sweep of the edge, and place of each strip.
  let vortex = null
  if (w.vortex) {
    const sweep = Math.atan(Math.tan(num(w.sweepDeg, 0) * D) + (wp.cr - wp.ct) / (2 * wp.b))
    vortex = { sweep, strake: w.vortex.strake || null }
    for (const s of strips)
      s.vortex = {
        edge: 1 / Math.cos(sweep),
        loss: w.vortex.loss,
        // Middle of the strip, from the apex to the trailing edge.
        station: (Math.abs(s.r[1]) * Math.tan(sweep) + s.chord / 2) / wp.cr,
      }
  }
  if (w2) wingLike(6, 'wing', w2, wp2, profile(json, w2.profile), half, w2.ailerons ? ailerons(w2.ailerons) : [])
  if (h)
    wingLike(2, 'stab', h, hp, profile(json, h.profile), 4, {
      name: 'elv',
      chord: elv.chord,
      from: num(elv.start, 0),
      to: num(elv.end, 1),
    })
  const fSw = Math.tan(num(f.sweepDeg, 0) * D)
  addSurface(
    4,
    'rudder',
    profile(json, f.profile),
    5,
    (t) => {
      const u = 1 - t
      return B(f.position.x + f.rootChord / 4 + u * f.height * fSw, 0, f.position.z + u * f.height)
    },
    (t) => f.tipChord + (f.rootChord - f.tipChord) * t,
    () => 0,
    null,
    {
      name: 'rud',
      chord: rud.chord,
      cover: (a, b) => overlap(1 - b, 1 - a, num(rud.start, 0), num(rud.end, 1)),
    },
    0,
    (1.6 * f.height ** 2) / Sf,
  )

  // ---- Fuselage stations -------------------------------------------------------------------
  const sec = fus.sections,
    stations = []
  let wet = 0
  for (let i = 0; i < sec.length - 1; i++) {
    const a = sec[i],
      b = sec[i + 1],
      nn = 2
    for (let k = 0; k < nn; k++) {
      const t0 = k / nn,
        t1 = (k + 1) / nn,
        l = (q, t) => a[q] + (b[q] - a[q]) * t,
        tm = (t0 + t1) / 2
      const dx = (b.x - a.x) / nn
      wet += dx * 0.9 * 2 * (l('width', tm) + l('height', tm))
      const strake = vortex?.strake && l('x', tm) > vortex.strake.from && l('x', tm) < vortex.strake.to
      stations.push({
        ...(strake && { sharp: vortex.strake.crossCd }),
        r: B(l('x', tm), 0, l('z', tm)),
        w: l('width', tm),
        h: l('height', tm),
        dx, // apparent cross-flow mass per length: pi/4 h^2 sideways, pi/4 w^2 up and down
        dY: (Math.PI / 4) * (l('height', t1) ** 2 - l('height', t0) ** 2),
        dZ: (Math.PI / 4) * (l('width', t1) ** 2 - l('width', t0) ** 2),
      })
    }
  }
  const frontal = Math.max(...sec.map((s) => 0.88 * s.width * s.height))
  const cda = num(fus.frontalCd, 0.2) * frontal + num(json.parasiteArea, 0.0005)

  // ---- Propulsion --------------------------------------------------------------------------
  const p = json.propulsion,
    down = num(p.axis.downDeg, 0) * D,
    right = num(p.axis.rightDeg, 0) * D
  const a = unit(V(Math.cos(down) * Math.cos(right), Math.sin(right), Math.sin(down) * Math.cos(right)))
  const e1 = unit(cross(V(0, 1, 0), a)),
    e2 = cross(a, e1) // e1 ~ down... completes e1 x e2 = a
  const Rp = p.propeller.diameter / 2
  const prop = {
    r: B(p.axis.x, p.axis.y ? -p.axis.y : 0, p.axis.z),
    a,
    e1,
    e2,
    R: Rp,
    diameter: 2 * Rp,
    pitch: p.propeller.pitch,
    blades: num(p.propeller.blades, 2),
    chord: num(p.propeller.relativeChord, 1),
    J: p.propeller.mass * (2 * Rp) ** 2 * 0.045 + num(p.motor.inertia, 6e-6),
    kt: 60 / (2 * Math.PI * p.motor.kv),
    Rm: underLoad(p, json.masses.elements),
    Resc: num(p.escResistance, 0.005),
    curve: num(p.escCurve, 0.8), // see turn() in power.js
    I0: p.motor.idleAmps,
    brake: !!p.brake,
    cells: p.battery.elements,
    cap: p.battery.capacityAh * 3600,
    Rb: p.battery.resistance,
    poles: num(p.motor.poles, 14),
    // The air crosses a small disc within two steps of a fast flight: the inflow then needs a finer
    // step, or it rings from one step to the next and shakes the wing and the tail behind.
    substeps: p.axis.y ? Math.max(3, Math.ceil(0.15 / Rp)) : Math.ceil(0.1 / Rp),
    spin: 1, // clockwise seen from behind, as every single propeller here
    blow: num(p.propeller.strikeMass, 0.012), // blade mass that meets the ground
  }

  // Build quarter-chord geometry once in body axes. The renderer and probes
  // consume the same dimensions, measured from the computed centre of mass.
  function surface(panel, plan) {
    const span = panel.span ?? panel.height
    const chord = panel.rootChord
    return {
      ...plan,
      span,
      chord,
      taper: panel.tipChord / chord,
      sweep: (Math.tan((panel.sweepDeg || 0) * D) * span) / (plan ? 2 : 1),
      dihedral: panel.dihedralDeg || 0,
      washout: -(panel.twistDeg || 0),
      incidence: panel.incidenceDeg || 0,
      profile: panel.profile,
      x: xcg - panel.position.x - chord / 4,
      z: zcg - panel.position.z,
    }
  }
  const wheels = json.gear.wheels.map((w) => [xcg - w.x, w.y || 0, zcg - w.z + w.radius])
  const [front, main] = wheels
  const body = {
    // A pusher propeller turns behind the nose.
    nose: p.axis.x > sec[0].x + 0.05 ? xcg - sec[0].x : prop.r[0],
    sections: sec.map(({ x, z, width, height }) => ({ x: xcg - x, z: zcg - z, width, height })),
    rear: xcg - sec.at(-1).x,
    width: Math.max(...sec.map((v) => v.width)),
    height: Math.max(...sec.map((v) => v.height)),
  }
  const gear = {
    ...json.gear,
    front: front[0],
    main: main[0],
    height: main[2],
    tailHeight: front[2],
    track: 2 * Math.abs(main[1]),
    steer: json.gear.wheels[0].steerDeg || 0,
    radius: json.gear.wheels[1].radius,
    tailRadius: json.gear.wheels[0].radius,
  }
  prop.inertia = prop.J
  prop.folding = !!p.propeller.folding
  prop.ratedAmps = p.ratedAmps
  prop.limitAmps = p.limitAmps
  // `y` in the axis brings a pair of motors, the left one first. They turn in opposite
  // directions unless the file says "same". Mass elements stay explicit.
  const props = [prop]
  if (p.axis.y) {
    const spin = p.rotation === 'same' ? 1 : -1
    props.push({ ...prop, r: B(p.axis.x, p.axis.y, p.axis.z), spin, e2: spin < 0 ? e2.map((x) => -x) : e2 })
  }
  // Control surfaces just in front of a propeller: reach of the disc ahead, share of the span.
  if (vortex)
    for (const s of strips)
      if (s.vortex && s.e) {
        s.behind = props.map((q) => {
          const ahead = s.r[0] - (0.75 - s.e / 2) * s.chord - q.r[0],
            y = s.r[1],
            half = s.span / 2
          return {
            reach: ahead > 0 ? 1 - ahead / Math.hypot(ahead, q.R) : 0,
            cover: overlap(y - half, y + half, q.r[1] - q.R, q.r[1] + q.R),
          }
        })
      }
  const controls = {
    aileron: { from: ail.start, fraction: ail.chord },
    elevator: h && { from: elv.start || 0, fraction: elv.chord },
    rudder: f.control && { from: rud.start || 0, fraction: rud.chord },
  }
  if (w.flaps) controls.flaps = { from: w.flaps.start, fraction: w.flaps.chord }
  if (w2?.ailerons) controls.lower = { from: w2.ailerons.start, fraction: w2.ailerons.chord }
  const wing = surface(w, wp)
  // Coefficients refer to the whole lifting area.
  if (w2) wing.S += wp2.S
  return {
    ...json.appearance,
    launch: json.launch,
    profiles: { ...PROFILES, ...json.profiles },
    body,
    gear,
    controls,
    wheels,
    json,
    name: json.name,
    mass: M,
    xcg,
    zcg,
    I: { xx: Ixx, yy: Iyy, zz: Izz, xz: Ixz },
    carried,
    // From the quarter chord of the wing to that of the tail, or of the fin without a tailplane.
    wakePath: Math.max(0.2, (h || f).position.x + (h || f).rootChord / 4 - w.position.x - w.rootChord / 4),
    elements: el,
    batteryShift,
    batteryLimited,
    xNatural,
    wing,
    lower: w2 && surface(w2, wp2),
    tail: h && surface(h, hp),
    wingStrips: 2 * half * (w2 ? 2 : 1),
    halfStrips: half,
    elevons: !h,
    gearArea: num(json.gear.dragArea, 0),
    rudderMix: num(json.trims?.rudderMix, 0),
    fin: surface(f, null),
    finArea: Sf,
    strips,
    surfaces,
    stations,
    wet,
    cda,
    cdCross: num(fus.crossCd, 1.1),
    ...(vortex && { vortex }),
    prop,
    props,
    B,
    zWing: -(w.position.z - (fus.axisHeight ?? 0)),
    dFus: Math.sqrt((frontal * 4) / Math.PI),
    defl: {
      up: num(ail.upDeg, 20) * D,
      dn: num(ail.downDeg, 20) * D,
      elvUp: elv.upDeg * D,
      elvDn: elv.downDeg * D,
      rud: rud.travelDeg * D,
      flap: num(w.flaps?.angleDeg, 0) * D,
    },
    flapTime: num(w.flaps?.seconds, 1.5),
    powerMix: num(json.trims?.powerMix, 0),
    trim: {
      elevator: num(json.trims?.elevator, 0),
      aileron: num(json.trims?.aileron, 0),
      rudder: num(json.trims?.rudder, 0),
    },
    servoRate: num(json.servos?.degreesPerSecond, 400) * D,
    loadFactor: json.loadFactor,
  }
}

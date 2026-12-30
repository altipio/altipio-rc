// All force and moment sums are in body axes, excluding gravity and contact.
import { dt as DT, clamp } from './constants.js'
import { jet as sampleSlipstream, propulsion } from './power.js'
import { polarAt, attachment, section, flapEta } from './profiles.js'
import { authority, breakdown, deepness, drawn, ordinary, plateSection, strakeVortex } from './vortex.js'
const NU = 1.48e-5
export function forces(state, frozen = false) {
  const ac = state.a,
    R = state.m,
    v = state.vel,
    w = state.rates,
    n = state.n,
    rho = state.atm.rho,
    dt = DT
  const W0 = state.windAtCG,
    wx = state.windGradientX,
    wy = state.windGradientY
  const U = state.U,
    gx = state.gx,
    gy = state.gy,
    vx = v[0] - W0[0],
    vy = v[1] - W0[1],
    vz = v[2] - W0[2]
  for (let k = 0; k < 3; k++) {
    // world -> body
    U[k] = R[k] * vx + R[3 + k] * vy + R[6 + k] * vz
    gx[k] = R[k] * wx[0] + R[3 + k] * wx[1] + R[6 + k] * wx[2]
    gy[k] = R[k] * wy[0] + R[3 + k] * wy[1] + R[6 + k] * wy[2]
  }
  state.servos(frozen ? 0 : dt)
  propulsion(state, dt, U, frozen)
  surfaceLoads(state, frozen)
}

function surfaceLoads(state, frozen) {
  const ac = state.a,
    U = state.U,
    w = state.rates,
    n = state.n,
    rho = state.atm.rho,
    dt = DT,
    gx = state.gx,
    gy = state.gy
  const {
      centres,
      chordAxes,
      normals,
      spanAxes,
      chords,
      widths,
      normalInfluence: W,
      vectorInfluence: Q,
      circulation,
      delayedCirculation,
      attached,
      deflections,
      scale,
      surfaceIds,
      wash,
    } = state,
    st = ac.strips,
    P = state.polar,
    o = state.sectionResult,
    jet = state.jetVelocity
  let wingLift = 0,
    leftBending = 0,
    rightBending = 0
  let Fx = 0,
    Fy = 0,
    Fz = 0,
    Mx = 0,
    My = 0,
    Mz = 0,
    sep = 0,
    nw = 0
  const speed = Math.hypot(U[0], U[1], U[2])
  const lag = Math.max(speed, 3) * dt
  for (let i = 0; i < n; i++)
    delayedCirculation[i] += (circulation[i] - delayedCirculation[i]) * Math.min(1, lag / 0.6)
  // At high incidence the tailplane shields the lower part of the fin (NACA tail-damping practice).
  const shield = clamp((Math.abs(Math.atan2(U[2], Math.abs(U[0]) + 1e-6)) - 0.35) / 0.45, 0, 1) * 0.6
  const s0fin = n - 5
  const tailless = ac.elevons && !ac.vortex
  // Vortex of a sharp swept edge, for the aircraft that have one.
  let front = 1,
    keep = 1,
    deep = 0
  if (ac.vortex) {
    const alpha = Math.atan2(U[2], U[0])
    front = breakdown(alpha, ac.vortex.sweep)
    keep = authority(alpha)
    deep = deepness(alpha)
  }
  for (let i = 0; i < n; i++) {
    if (scale[i] === 0) {
      circulation[i] = 0
      continue
    }
    const a = 3 * i,
      x = centres[a],
      y = centres[a + 1],
      z = centres[a + 2],
      c = chords[i],
      s = st[i],
      back = 0.5 * c
    sampleSlipstream(state, s.stations, jet)
    // Section velocity relative to the air at 1/4 chord, without the vortex wash.
    const bx = U[0] + w[1] * z - w[2] * y - jet[0] - gx[0] * x - gy[0] * y
    const by = U[1] + w[2] * x - w[0] * z - jet[1] - gx[1] * x - gy[1] * y
    const bz = U[2] + w[0] * y - w[1] * x - jet[2] - gx[2] * x - gy[2] * y
    // Vortex wash changes over several ms: each strip refreshes it every other step.
    if (((i + state.pass) & 1) === 0 || frozen) {
      let a0 = 0,
        a1 = 0,
        a2 = 0,
        a3 = 0,
        k = i * n,
        k3 = 3 * k
      const si = surfaceIds[i] >> 1
      for (let j = 0; j < n; j++, k++, k3 += 3) {
        const g = surfaceIds[j] >> 1 === si ? circulation[j] : delayedCirculation[j]
        a0 += W[k] * g
        a1 += Q[k3] * g
        a2 += Q[k3 + 1] * g
        a3 += Q[k3 + 2] * g
      }
      const e = 4 * i
      wash[e] = a0
      wash[e + 1] = a1
      wash[e + 2] = a2
      wash[e + 3] = a3
    }
    const wn = wash[4 * i],
      qx = wash[4 * i + 1],
      qy = wash[4 * i + 2],
      qz = wash[4 * i + 3]
    const cx = chordAxes[a],
      cy = chordAxes[a + 1],
      cz = chordAxes[a + 2],
      nx = normals[a],
      ny = normals[a + 1],
      nz = normals[a + 2],
      mx = spanAxes[a],
      my = spanAxes[a + 1],
      mz = spanAxes[a + 2]
    // Rotation adds normal velocity at 3/4 chord: -back * (omega x c) . n = +back * (omega . m)
    const rot = back * (w[0] * mx + w[1] * my + w[2] * mz)
    const u3 = bx * cx + by * cy + bz * cz,
      w3 = -(bx * nx + by * ny + bz * nz) + wn + rot
    const al = Math.atan2(w3, u3)
    state.incidence[i] = al
    const rx = bx - qx,
      ry = by - qy,
      rz = bz - qz
    const u = rx * cx + ry * cy + rz * cz,
      windSample = -(rx * nx + ry * ny + rz * nz),
      V2 = u * u + windSample * windSample,
      V = Math.sqrt(V2) + 1e-6
    const re = (V * c) / NU
    state.re[i] = re
    polarAt(s.prof, re, P)
    const d = deflections[i] * s.cover,
      eta = d !== 0 ? flapEta(d) : 0,
      da = s.tau * eta * d
    const xs = attachment(al, P, da)
    attached[i] += (xs - attached[i]) * Math.min(1, (dt * Math.max(V, 1)) / (3 * c))
    // Far from the usual incidences, and all the way to reversed flow, a plate like any other.
    const usual = s.vortex ? ordinary(al) : 0
    if (usual > 0) {
      section(al, attached[i], P, s, d, eta, da, o)
      const { cl, cd, cm } = o
      plateSection(al, attached[i], front, s.behind ? keep * drawn(state, s, V) : keep, deep, P, s, d, eta, da, o)
      // A pitching chord meets the air like a cambered one: thin airfoil theory, -pi/8 q c / V.
      o.cm -= (0.125 * P.a * rot) / Math.max(V, 2)
      o.cl = cl + (o.cl - cl) * usual
      o.cd = cd + (o.cd - cd) * usual
      o.cm = cm + (o.cm - cm) * usual
    } else {
      section(al, attached[i], P, s, d, eta, da, o)
      // Without a tailplane this is most of the pitch damping. With one it is a few percent, and is left out.
      if (tailless) o.cm -= (0.125 * P.a * rot * attached[i]) / Math.max(V, 2)
    }
    const tau = clamp(c / V, s.lag * dt, 0.06)
    circulation[i] += ((0.5 * V * c * o.cl - circulation[i]) * dt) / tau
    const S = widths[i] * scale[i] * (s.surf === 4 ? 1 - (shield * (i - s0fin)) / 4 : 1),
      L = rho * V * circulation[i] * S,
      q = 0.5 * rho * V2 * c * S,
      Dg = q * o.cd,
      M = q * c * o.cm
    const iv = 1 / V,
      fc = (L * windSample - Dg * u) * iv,
      fn = (L * u + Dg * windSample) * iv
    const fx = cx * fc + nx * fn,
      fy = cy * fc + ny * fn,
      fz = cz * fc + nz * fn
    Fx += fx
    Fy += fy
    Fz += fz
    Mx += y * fz - z * fy + M * mx
    My += z * fx - x * fz + M * my
    Mz += x * fy - y * fx + M * mz
    if (s.surf < 2 || s.surf > 5) {
      wingLift += L
      if (y < 0) leftBending += y * fz
      else rightBending += y * fz
      sep += (1 - attached[i]) * S * c
      nw += S * c
    }
  }
  state.leftBending = leftBending
  state.rightBending = rightBending
  state.wingCL = wingLift / (0.5 * rho * Math.max(0.1, speed * speed) * ac.wing.S)
  state.pass ^= 1
  state.separation = nw > 0 ? sep / nw : 0
  const net = state.aeroF,
    moments = state.aeroM
  net[0] = Fx
  net[1] = Fy
  net[2] = Fz
  moments[0] = Mx
  moments[1] = My
  moments[2] = Mz
  bodyLoads(state, speed)
  hubLoads(state)
}

function bodyLoads(state, speed) {
  const ac = state.a,
    U = state.U,
    w = state.rates,
    jet = state.jetVelocity,
    rho = state.atm.rho
  let [Fx, Fy, Fz] = state.aeroF,
    [Mx, My, Mz] = state.aeroM
  // Fuselage: slender-body lift, cross-flow drag, skin friction and lumped parasite drag.
  const Ux = U[0]
  // The vortices of the strakes hold longer than those of the wing, which is less swept.
  const strakes = ac.vortex ? strakeVortex(Math.atan2(U[2], Ux)) : 0
  for (const q of ac.stations) {
    const r = q.r
    sampleSlipstream(state, q.stations, jet)
    const ax = Ux - 0.5 * jet[0],
      ay = U[1] + w[2] * r[0] - w[0] * r[2],
      az = U[2] + w[0] * r[1] - w[1] * r[0]
    const vc = Math.sqrt(ay * ay + az * az),
      k = 0.5 * rho * ac.cdCross * q.dx * vc // ~1.1 round body, ~1.6 slab sides
    // Where the body closes, separation keeps most of the lift gained at the nose (more so with sharp edges).
    const clo = 0.5 / ac.cdCross,
      m = -rho * ax,
      fy = -k * q.h * ay + m * q.dY * (ax * q.dY > 0 ? 0.95 : clo) * ay,
      fz = -k * (q.sharp ? 1 + (q.sharp / ac.cdCross - 1) * strakes : 1) * q.w * az + m * q.dZ * (ax * q.dZ > 0 ? 0.95 : clo) * az
    Fy += fy
    Fz += fz
    Mx += r[1] * fz - r[2] * fy
    My += -r[0] * fz
    Mz += r[0] * fy
  }
  {
    sampleSlipstream(state, ac.stations[1].stations, jet)
    const ax = Ux - 0.6 * jet[0],
      Vt = Math.sqrt(ax * ax + U[1] * U[1] + U[2] * U[2])
    const cf = (0.455 / Math.pow(Math.log10(Math.max(1e4, (Vt * 1.0) / NU)), 2.58)) * 1.3
    const f = -0.5 * rho * Vt * ax * (cf * ac.wet + ac.cda + state.gearDown * ac.gearArea)
    Fx += f
    const g = -0.5 * rho * speed * ac.cda * 0.5
    Fy += g * U[1]
    Fz += g * U[2]
  }
  // Wing height on the fuselage acts like a little dihedral.
  if (speed > 1)
    Mx += 0.5 * rho * Math.abs(Ux) * U[1] * ac.wing.S * ac.wing.b * state.clBetaZ * (1 - state.separation)
  const af = state.aeroF,
    am = state.aeroM
  af[0] = Fx
  af[1] = Fy
  af[2] = Fz
  am[0] = Mx
  am[1] = My
  am[2] = Mz
}
function hubLoads(state) {
  const ac = state.a
  let [Fx, Fy, Fz] = state.aeroF,
    [Mx, My, Mz] = state.aeroM
  // Propeller loads at each hub. Moments change sign with the direction of rotation.
  for (let i = 0; i < ac.props.length; i++) {
    const p = ac.props[i],
      pr = state.engines[i].prop,
      a = p.a,
      e1 = p.e1,
      e2 = p.e2,
      r = p.r,
      Q = p.spin * pr.Q,
      M1 = p.spin * pr.M1,
      M2 = p.spin * pr.M2
    const hx = pr.T * a[0] + pr.F1 * e1[0] + pr.F2 * e2[0],
      hy = pr.T * a[1] + pr.F1 * e1[1] + pr.F2 * e2[1],
      hz = pr.T * a[2] + pr.F1 * e1[2] + pr.F2 * e2[2]
    Fx += hx
    Fy += hy
    Fz += hz
    Mx += r[1] * hz - r[2] * hy - Q * a[0] + M1 * e1[0] + M2 * e2[0]
    My += r[2] * hx - r[0] * hz - Q * a[1] + M1 * e1[1] + M2 * e2[1]
    Mz += r[0] * hy - r[1] * hx - Q * a[2] + M1 * e1[2] + M2 * e2[2]
  }
  const ft = state.F,
    mt = state.moments
  ft[0] = Fx
  ft[1] = Fy
  ft[2] = Fz
  mt[0] = Mx
  mt[1] = My
  mt[2] = Mz
}

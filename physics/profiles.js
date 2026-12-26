// Section aerodynamics: attached flow from low-Reynolds wind-tunnel readings, separated flow
// from flat-plate normal-force laws. All angles in radians, valid over +-180 deg.
//
// Numbers read by us from published plots/tables (facts, no file copied):
//  clarky : "Airfoils at Low Speeds", SoarTech 8 (1989), fig. 12.3-12.4
//  sd8020 : same book, fig. 12.157-12.158
//  cm0 of Clark-Y: thin-airfoil value for 3.55 % camber.
// Columns: Re, clAlpha [1/rad], alpha0 [deg], clMax, clMin, stall angle [deg], cdMin, cl at cdMin, k
const D = Math.PI / 180
export const PROFILES = {
  clarky: {
    thickness: 0.117,
    camber: 0.0355,
    cm0: -0.08,
    polar: [
      [60e3, 5.6, -2.0, 1.14, -0.6, 12.0, 0.0235, 0.1, 0.01],
      [100e3, 5.7, -3.0, 1.2, -0.65, 13.5, 0.018, 0.45, 0.008],
      [200e3, 5.7, -3.7, 1.18, -0.7, 14.0, 0.0098, 0.42, 0.018],
      [300e3, 5.8, -3.8, 1.2, -0.75, 14.0, 0.0085, 0.42, 0.017],
    ],
  },
  sd8020: {
    thickness: 0.101,
    camber: 0,
    cm0: 0,
    polar: [
      [60e3, 5.0, 0, 0.7, -0.7, 10.5, 0.0135, 0, 0.022],
      [100e3, 5.3, 0, 0.79, -0.79, 10.5, 0.0115, 0, 0.02],
      [150e3, 5.4, 0, 0.83, -0.83, 11.0, 0.0095, 0, 0.02],
      [200e3, 5.5, 0, 0.85, -0.85, 11.0, 0.0082, 0, 0.019],
      [300e3, 5.6, 0, 0.88, -0.88, 11.0, 0.0072, 0, 0.019],
    ],
  },
}

// A JSON aircraft may bring its own profile with the same columns.
export function compileProfile(def) {
  const rows = def.polar.map((r) => [Math.log(r[0]), r[1], r[2] * D, r[3], r[4], r[5] * D, r[6], r[7], r[8]])
  return { thickness: def.thickness, camber: def.camber, cm0: def.cm0, rows }
}

// Interpolated polar parameters at a Reynolds number, written into `o`.
export function polarAt(p, re, o) {
  const rows = p.rows,
    n = rows.length
  const lr = Math.log(Math.max(re, 8e3))
  let i = 0
  while (i < n - 2 && lr > rows[i + 1][0]) i++
  const a = rows[i],
    b = rows[Math.min(i + 1, n - 1)]
  let t = n > 1 ? (lr - a[0]) / (b[0] - a[0]) : 0
  t = t < 0 ? 0 : t > 1 ? 1 : t
  o.a = a[1] + (b[1] - a[1]) * t
  o.a0 = a[2] + (b[2] - a[2]) * t
  o.max = a[3] + (b[3] - a[3]) * t
  o.min = a[4] + (b[4] - a[4]) * t
  o.st = a[5] + (b[5] - a[5]) * t
  o.cd = a[6] + (b[6] - a[6]) * t
  o.cld = a[7] + (b[7] - a[7]) * t
  o.k = a[8] + (b[8] - a[8]) * t
  // Outside the measured range: laminar-like scaling below, turbulent-like above.
  if (lr < rows[0][0]) {
    const f = Math.exp(0.5 * (rows[0][0] - lr))
    o.cd *= f
    const g = Math.max(0.6, 1 - 0.15 * (rows[0][0] - lr))
    o.max *= g
    o.min *= g
  } else if (lr > rows[n - 1][0]) o.cd *= Math.exp(-0.2 * (lr - rows[n - 1][0]))
}

// Plain-flap constants from thin-airfoil theory (Glauert). e = flap chord fraction.
export function flapConstants(e) {
  if (!(e > 0)) return { tau: 0, cm: 0 }
  const th = Math.acos(2 * Math.min(e, 1) - 1)
  return { tau: 1 - (th - Math.sin(th)) / Math.PI, cm: -0.5 * Math.sin(th) * (1 - Math.cos(th)) }
}
// Viscous loss of flap effectiveness (fit to DATCOM §6.1.1, item 1 K': 0.74 at 20 deg, 0.6 at 30 deg,
// less a few % for hinge gaps at model scale).
export const flapEta = (d) => 0.9 / (1 + 0.8 * (d / (35 * D)) ** 2)

// Normal force once separated. Hoerner shape above 20 deg; the 90 deg value falls to
// 1.11 + 0.018 AR (Viterna & Corrigan 1981) as 3D relief sets in. Just past the stall the
// low-Reynolds measurements are flat (SD8020: cl 0.70 from 12 to 17 deg), hence the plateau.
export function plateCn(alpha, ar) {
  const s = Math.sin(alpha),
    a = Math.abs(s)
  let w = (a - 0.26) / (0.64 - 0.26)
  w = w < 0 ? 0 : w > 1 ? 1 : w
  w = w * w * (3 - 2 * w)
  const c90 = 1.65 + (Math.min(1.98, 1.11 + 0.018 * ar) - 1.65) * w
  const hoerner = (c90 * a) / (0.56 + 0.44 * a),
    flat = 0.7 * Math.min(1, a / 0.12)
  return Math.sign(s) * Math.max(hoerner, flat)
}

const softcap = (z) => z / Math.cbrt(Math.sqrt(1 + z * z * z * z * z * z))

// Static attachment (1 attached, 0 separated).
export function attachment(alpha, P, dAlphaFlap) {
  const c = P.a0 * 0.5 - 0.5 * dAlphaFlap
  const up = P.st - 0.5 * dAlphaFlap,
    dn = -P.st * Math.min(1, -P.min / P.max + 0.25) - 0.5 * dAlphaFlap
  const e = alpha > c ? alpha - up : dn - alpha
  const z = e / (0.9 * D)
  return z > 30 ? 0 : z < -30 ? 1 : 1 / (1 + Math.exp(z))
}

// Section coefficients for a given attachment x. d = flap deflection (+ trailing edge down).
export function section(alpha, x, P, strip, d, eta, da, o) {
  const { prof, AR: ar, e, cmf } = strip
  const lin = P.a * (alpha - P.a0 + da)
  const shift = 0.45 * P.a * da
  const cap = lin >= 0 ? Math.max(0.2, P.max + shift) : Math.max(0.2, -(P.min + shift))
  const att = cap * softcap(lin / cap)
  const sd = Math.sin(d)
  const flapDrag = d !== 0 ? strip.flapDrag * sd * sd : 0 // McCormick plain flap
  const dc = att - P.cld
  const cdA = P.cd + P.k * Math.min(dc * dc, 2) + 0.1 * Math.min(Math.abs(lin - att), 1) + flapDrag
  const ca = Math.cos(alpha),
    sa = Math.sin(alpha)
  const as = alpha + (-0.5 * P.a0 + 0.8 * e * d) * ca
  const cn = plateCn(as, ar)
  const clS = cn * ca,
    cdS = P.cd + Math.max(0, cn * sa)
  const aa = Math.abs(alpha)
  const cmS = -cn * (0.075 + (0.35 * aa) / Math.PI)
  o.cl = x * att + (1 - x) * clS
  o.cd = x * cdA + (1 - x) * cdS
  o.cm = x * (prof.cm0 + cmf * eta * d) + (1 - x) * cmS
}

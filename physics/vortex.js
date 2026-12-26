// Thin swept plates with sharp edges, for the aircraft that declare `wing.vortex`. The flow leaves
// the leading edge and rolls up into a vortex that stays above the wing.
//
// Leading-edge suction analogy (Polhamus, NASA TN D-3767, 1966): the suction lost at the edge comes
// back as a normal force. Total lift is Kp sin a cos2 a + Kv cos a sin2 a. Here it is applied strip
// by strip, with the incidence of the strip, so that neither Kp nor Kv has to be given.
//
// The vortex breaks down from the trailing edge forward. On a wing swept at 50 degrees, breakdown
// passes the trailing edge near 10 degrees and is close to the apex above 15 to 20 (Ol, Caltech,
// 2001). It is less abrupt than on slender wings (Gursul, Gordnier and Visbal, 2005): part of the
// lift remains, further back on the chord. What remains is an estimate, see SOURCES.md.
import { clamp } from './constants.js'
import { plateCn } from './profiles.js'
const D = Math.PI / 180
const smooth = (t) => {
  t = clamp(t, 0, 1)
  return t * t * (3 - 2 * t)
}
// Place where the vortex breaks down, from 1 at the trailing edge to 0 at the apex.
export const breakdown = (alpha, sweep) => 1 - (Math.abs(alpha) - sweep * 0.18) / (sweep * 0.27)
// From a weakened vortex to no vortex at all.
export const deepness = (alpha) => smooth((Math.abs(alpha) - 25 * D) / (20 * D))
// Share of the control effect left at high incidence.
export const authority = (alpha) => 1 - 0.55 * smooth((Math.abs(alpha) - 15 * D) / (25 * D))

// Share of this model at the incidence of a strip: whole to 40 degrees, none beyond 60.
export const ordinary = (alpha) => 1 - smooth((Math.abs(alpha) - 40 * D) / (20 * D))

// `x` is the attachment of the section, `front` the place of breakdown, `keep` the share of the
// control effect. Same results as `section`.
export function plateSection(alpha, x, front, keep, deep, P, strip, d, eta, da, o) {
  const { vortex, cmf, flapDrag } = strip
  const sa = Math.sin(alpha),
    ca = Math.cos(alpha),
    gain = da * keep,
    sd = Math.sin(d)
  const potential = P.a * (sa + gain) * ca,
    suction = P.a * sa * sa * vortex.edge * Math.sign(sa)
  const burst = smooth((vortex.station - front) / 0.5 + 0.5),
    whole = potential + suction,
    plate = plateCn(alpha, strip.AR) + P.a * gain * ca * 0.5,
    // Share of the strip that behaves like a plate in separated flow.
    lost = burst * (vortex.loss + (1 - vortex.loss) * deep)
  const cn = whole + (plate - whole) * lost
  // Quarter chord for the potential part, a little in front for the vortex, then towards the middle.
  const cm =
    (1 - lost) * 0.05 * suction * (1 - burst) -
    lost * plate * (0.075 + (0.35 * Math.abs(alpha)) / Math.PI) +
    cmf * eta * d * keep * (1 - 0.5 * lost)
  // Attached part: the section keeps the suction of its edge.
  const lift = P.a * (alpha + gain),
    dc = lift - P.cld
  const cd = P.cd + (d !== 0 ? flapDrag * sd * sd : 0)
  o.cl = x * lift + (1 - x) * cn * ca
  o.cd = cd + x * P.k * Math.min(dc * dc, 2) + (1 - x) * Math.max(0, cn * sa)
  o.cm = x * cmf * eta * d + (1 - x) * cm
}
// Vortex lift of the strakes, whole up to 25 degrees and gone at 50.
export const strakeVortex = (alpha) => 1 - smooth((Math.abs(alpha) - 25 * D) / (25 * D))
// Air drawn over the trailing edge by a propeller turning just behind it: momentum theory gives the
// speed ahead of a disc. Square of the speed at the hinge over that of the strip, at most 4.
export function drawn(state, strip, speed) {
  let extra = 0
  for (let i = 0; i < strip.behind.length; i++) {
    const { reach, cover } = strip.behind[i]
    extra += Math.max(0, state.engines[i].prop.viMean) * reach * cover
  }
  return Math.min(4, (1 + extra / Math.max(speed, 2)) ** 2)
}

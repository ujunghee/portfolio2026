// Skerra Lodd 31 — hull lines. Pure functions of (u, t): u = 0 at the transom, 1 at the stem;
// t runs up a station's cross-section. Units are metres, y up, waterline at y = 0, bow toward +x.
// The same functions feed the loft (yacht.js), the water cut-out and the foam line (ocean.js).
export const LOA = 31.2;
export const HALF = LOA / 2;
export const BULWARK = 0.95; // bulwark height above the main deck

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const lerp = (a, b, t) => a + (b - a) * t;

export const uOf = (x) => (x + HALF) / LOA;
export const xOf = (u) => u * LOA - HALF;

// sheer (top of bulwark): rises toward a tall plumb bow
export const sheer = (u) => 3.0 + 1.05 * u * u;
export const deckY = (u) => sheer(u) - BULWARK;
// keel line: shallow at the transom (immersed transom 0.55 m), full draft from a third aft, forefoot rising
export const keel = (u) => -0.55 - 1.3 * smooth(0, 0.32, u) + 0.62 * Math.pow(smooth(0.84, 1, u), 2);
// chine: low and long aft, sweeping up into the bow
export const chineY = (u) => 0.32 + 0.95 * Math.pow(smooth(0.5, 1, u), 1.4);

// plan-form: half-breadth at the bulwark top, with the entry exponent varying with height so
// the bow flares (full at the deck, fine at the forefoot) — that is what makes a plumb stem read right
const base = (u) => 3.38 + 0.28 * smooth(0, 0.32, u);
const taper = (u, p) => (u < 0.46 ? 1 : 1 - Math.pow((u - 0.46) / 0.54, p));
export const sheerHalf = (u) => base(u) * taper(u, 2.35);
export const chineRatio = (u) => lerp(0.985, 0.86, smooth(0.35, 1, u));
export const chineHalf = (u) => base(u) * chineRatio(u) * taper(u, 1.55);

// topsides: chine → sheer, slight convexity; y is linear in t (garage door + windows depend on that)
export function topside(u, t) {
  const yc = chineY(u), ys = sheer(u), bc = chineHalf(u), bs = sheerHalf(u);
  const bulge = 0.05 * Math.sin(Math.PI * t) * taper(u, 2);
  return [xOf(u), lerp(yc, ys, t), lerp(bc, bs, t) + bulge];
}
// bottom: keel → chine, a convex deadrise (quadratic Bezier through a low control point)
export function bottom(u, t) {
  const k = keel(u), yc = chineY(u), bc = chineHalf(u);
  const qx = bc * 0.58, qy = k + (yc - k) * 0.16;
  const a = (1 - t) * (1 - t), b = 2 * (1 - t) * t, c = t * t;
  return [xOf(u), a * k + b * qy + c * yc, b * qx + c * bc];
}
// half-breadth of the hull at a height y (used for the water cut-out and contact foam)
export function halfAt(u, y) {
  const yc = chineY(u);
  if (y >= yc) { const t = clamp((y - yc) / (sheer(u) - yc), 0, 1); return topside(u, t)[2]; }
  // invert the bottom curve coarsely
  let best = 0;
  for (let i = 0; i <= 24; i++) { const p = bottom(u, i / 24); if (p[1] <= y) best = p[2]; }
  return best;
}
// the inner face of the bulwark (12 cm plating + framing)
export const innerHalf = (u) => Math.max(0, sheerHalf(u) - 0.12);
// y of a topside point → t
export const tAtY = (u, y) => (y - chineY(u)) / (sheer(u) - chineY(u));

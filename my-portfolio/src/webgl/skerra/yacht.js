// Skerra Lodd 31 — the boat, modelled in code. Every surface is built from the hull lines in hull.js:
// the hull is lofted from ~150 stations (bottom and topsides as two surfaces so the chine stays crisp),
// the superstructure decks are lofted between a bottom and a raked top plan outline, the glass bands
// follow those same walls, and each part gets its own material so the configurator can repaint it.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries as mergeRaw } from 'three/addons/utils/BufferGeometryUtils.js';
// merge anything: drop to non-indexed when the inputs disagree, keep only position/normal/uv
function mergeGeometries(list) {
  const idx = list.every((g) => g.index), some = list.some((g) => g.index);
  const norm = list.map((g) => { let h = (some && !idx && g.index) ? g.toNonIndexed() : g;
    if (h === g) h = g.clone();
    for (const k of Object.keys(h.attributes)) if (!['position', 'normal', 'uv'].includes(k)) h.deleteAttribute(k);
    h.morphAttributes = {}; h.clearGroups(); return h; });
  return mergeRaw(norm);
}
import {
  HALF, uOf, xOf, sheer, deckY, topside, bottom, sheerHalf, innerHalf, tAtY, chineY, lerp,
} from './hull.js';

export const X_T = -HALF; // transom plane
export const DOOR = { x0: -11.2, x1: -7.6, y0: 0.8, y1: 1.98 }; // starboard tender garage
export const POOL = { x0: -12.4, x1: -10.6, z: 0.7, floor: 1.38 };

// ---------- geometry helpers ----------
function gridGeo(nu, nv, at, { skip, uv } = {}) {
  const pos = [], uvs = [], idx = [];
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const p = at(i, j); pos.push(p[0], p[1], p[2]);
    const t = uv ? uv(p, i, j) : [p[0] * 0.5, p[1] * 0.5]; uvs.push(t[0], t[1]);
  }
  for (let i = 0; i < nu - 1; i++) for (let j = 0; j < nv - 1; j++) {
    if (skip && skip(i, j)) continue;
    const a = i * nv + j, b = (i + 1) * nv + j, c = (i + 1) * nv + j + 1, d = i * nv + j + 1;
    idx.push(a, b, c, a, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
function mirrorZ(g) {
  const m = g.clone(); m.applyMatrix4(new THREE.Matrix4().makeScale(1, 1, -1));
  const ix = m.index.array; for (let k = 0; k < ix.length; k += 3) { const t = ix[k + 1]; ix[k + 1] = ix[k + 2]; ix[k + 2] = t; }
  m.computeVertexNormals(); return m;
}
const both = (g) => mergeGeometries([g, mirrorZ(g)]);
function insertSorted(arr, vals) { const s = [...arr, ...vals].sort((a, b) => a - b); return s.filter((v, k) => k === 0 || v - s[k - 1] > 1e-5); }

// plan outline (x,z), closed: starboard side aft→fwd, around the nose, port side fwd→aft, aft corners
function planOutline({ x0, x1, w, nose, rA = 0.4, n = 26, nn = 22, na = 6 }) {
  const pts = [], xn = x1 - nose, wN = w(xn), w0 = w(x0 + rA);
  for (let k = 0; k <= n; k++) { const x = lerp(x0 + rA, xn, k / n); pts.push([x, w(x)]); }
  for (let k = 1; k < nn; k++) { const th = (k / nn) * Math.PI; const s = Math.sin(th); pts.push([xn + nose * Math.pow(s, 0.8), wN * Math.cos(th)]); }
  for (let k = 0; k <= n; k++) { const x = lerp(xn, x0 + rA, k / n); pts.push([x, -w(x)]); }
  for (let k = 1; k < na; k++) { const a = -Math.PI / 2 - (k / na) * Math.PI / 2; pts.push([x0 + rA + rA * Math.cos(a), -w0 + rA + rA * Math.sin(a)]); }
  pts.push([x0, -w0 + rA]); pts.push([x0, 0]); pts.push([x0, w0 - rA]);
  for (let k = 1; k < na; k++) { const a = Math.PI + (k / na) * Math.PI / 2; pts.push([x0 + rA + rA * Math.cos(a), w0 - rA + rA * Math.sin(a)]); }
  return pts;
}
function offsetOutline(pts, d) { // outward offset in plan
  const n = pts.length;
  return pts.map((p, k) => {
    const a = pts[(k - 1 + n) % n], b = pts[(k + 1) % n];
    let tx = b[0] - a[0], tz = b[1] - a[1]; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
    return [p[0] - tz * d, p[1] + tx * d]; // t × up = (-tz, tx) → outward
  });
}
const mixOutline = (A, B, f) => A.map((p, k) => [lerp(p[0], B[k][0], f), lerp(p[1], B[k][1], f)]);
// wall between outline A at y0 and outline B at y1 (same point count)
function wallGeo(A, B, y0, y1, rows = 1) {
  const n = A.length, per = [0];
  for (let k = 1; k <= n; k++) { const p = A[k % n], q = A[k - 1]; per.push(per[k - 1] + Math.hypot(p[0] - q[0], p[1] - q[1])); }
  return gridGeo(n + 1, rows + 1, (i, j) => { const f = j / rows, a = A[i % n], b = B[i % n]; return [lerp(a[0], b[0], f), lerp(y0, y1, f), lerp(a[1], b[1], f)]; },
    { uv: (p, i, j) => [per[i] / 4, j / rows] });
}
function capGeo(P, y, up = true) {
  const contour = P.map((p) => new THREE.Vector2(p[0], p[1]));
  const tris = THREE.ShapeUtils.triangulateShape(contour, []);
  const pos = []; P.forEach((p) => pos.push(p[0], y, p[1]));
  const idx = [];
  for (const t of tris) {
    const [a, b, c] = t; const ax = P[a], bx = P[b], cx = P[c];
    const ny = (bx[1] - ax[1]) * (cx[0] - ax[0]) - (bx[0] - ax[0]) * (cx[1] - ax[1]); // y of (b-a)×(c-a)
    if ((ny > 0) === up) idx.push(a, b, c); else idx.push(a, c, b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(P.flatMap((p) => [p[0] * 0.5, p[1] * 0.5]), 2));
  g.setIndex(idx); g.computeVertexNormals(); return g;
}
// a slab = walls + top + bottom between two outlines
function slabGeo(A, B, y0, y1) { return mergeGeometries([wallGeo(A, B, y0, y1), capGeo(B, y1, true), capGeo(A, y0, false)]); }
// a tube rail through plan points at height y (open path)
function railGeo(points, r = 0.024) {
  const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal');
  return new THREE.TubeGeometry(curve, Math.max(8, points.length * 4), r, 8, false);
}
function postsGeo(points, r, h) {
  const gs = points.map((p) => { const g = new THREE.CylinderGeometry(r, r, h, 8); g.translate(p.x, p.y - h / 2, p.z); return g; });
  return mergeGeometries(gs);
}
const rbox = (w, h, d, r = 0.06, seg = 3) => new RoundedBoxGeometry(w, h, d, seg, r);
function place(g, x, y, z, ry = 0, rx = 0, rz = 0) { const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1)); return g.clone().applyMatrix4(m); }

// ---------- the boat ----------
export function buildYacht(M) {
  const boat = new THREE.Group(); boat.name = 'lodd31';
  const parts = {}; // handles the app animates
  const add = (g, m, name, cast = true, recv = true) => { const o = new THREE.Mesh(g, m); o.name = name; o.castShadow = cast; o.receiveShadow = recv; boat.add(o); return o; };

  // stations along the hull, denser toward the bow, with the garage door edges as exact stations
  let us = []; for (let k = 0; k <= 150; k++) { const s = k / 150; us.push(1 - Math.pow(1 - s, 1.3)); }
  us = insertSorted(us, [uOf(DOOR.x0), uOf(DOOR.x1), 0.9995].filter((v) => v < 1)).filter((u) => u <= 0.9995);
  us.push(1);
  const uMid = uOf((DOOR.x0 + DOOR.x1) / 2);
  let ts = []; for (let k = 0; k <= 26; k++) ts.push(k / 26);
  ts = insertSorted(ts, [tAtY(uMid, DOOR.y0), tAtY(uMid, DOOR.y1)]);
  const iD0 = us.indexOf(uOf(DOOR.x0)), iD1 = us.indexOf(uOf(DOOR.x1));
  const jD0 = ts.indexOf(tAtY(uMid, DOOR.y0)), jD1 = ts.indexOf(tAtY(uMid, DOOR.y1));
  const inDoor = (i, j) => i >= iD0 && i < iD1 && j >= jD0 && j < jD1;

  const hullUV = (p) => [p[0] * 0.25, p[1] * 0.25];
  const topsS = gridGeo(us.length, ts.length, (i, j) => topside(us[i], ts[j]), { uv: hullUV, skip: inDoor });
  const topsP = mirrorZ(gridGeo(us.length, ts.length, (i, j) => topside(us[i], ts[j]), { uv: hullUV }));
  const bt = []; for (let k = 0; k <= 18; k++) bt.push(k / 18);
  const bot = both(gridGeo(us.length, bt.length, (i, j) => bottom(us[i], bt[j]), { uv: hullUV }));
  parts.hull = add(mergeGeometries([topsS, topsP, bot]), M.paint, 'hull');

  // transom with the beach-club opening
  const sec = [];
  for (let k = 0; k <= 18; k++) { const p = bottom(0, k / 18); sec.push([p[2], p[1]]); }
  for (let k = 1; k <= 26; k++) { const p = topside(0, k / 26); sec.push([p[2], p[1]]); }
  const shape = new THREE.Shape();
  shape.moveTo(0, sec[0][1]); sec.forEach((p) => shape.lineTo(p[0], p[1]));
  [...sec].reverse().forEach((p) => shape.lineTo(-p[0], p[1]));
  const hole = new THREE.Path(); hole.moveTo(-2.35, 0.48); hole.lineTo(2.35, 0.48); hole.lineTo(2.35, 1.98); hole.lineTo(-2.35, 1.98); hole.lineTo(-2.35, 0.48);
  shape.holes.push(hole);
  const tg = new THREE.ShapeGeometry(shape, 6);
  { const p = tg.attributes.position; for (let k = 0; k < p.count; k++) { const sx = p.getX(k), sy = p.getY(k); p.setXYZ(k, X_T, sy, sx); } tg.computeVertexNormals(); }
  add(tg, M.paint, 'transom');

  // main deck (teak), cut for the pool
  const deckUs = us.filter((u) => u < 0.985).concat([0.985]);
  const uP0 = uOf(POOL.x0), uP1 = uOf(POOL.x1);
  const dUs = insertSorted(deckUs, [uP0, uP1]);
  const sPool = POOL.z / innerHalf((uP0 + uP1) / 2);
  let ss = []; for (let k = 0; k <= 16; k++) ss.push(1 - 2 * k / 16);
  ss = insertSorted(ss, [sPool, -sPool]).reverse(); // +1 → -1
  const deck = gridGeo(dUs.length, ss.length, (i, j) => { const u = dUs[i]; return [xOf(u), deckY(u), ss[j] * innerHalf(u)]; },
    { uv: (p) => [p[0] / 2, p[2] / 2], skip: (i, j) => dUs[i] >= uP0 - 1e-6 && dUs[i + 1] <= uP1 + 1e-6 && Math.abs(ss[j]) <= sPool + 1e-6 && Math.abs(ss[j + 1]) <= sPool + 1e-6 });
  parts.deck = add(deck, M.teak, 'deck', false, true);

  // bulwark inner face (white) and teak capping rail
  const bw = both(gridGeo(deckUs.length, 2, (i, j) => { const u = deckUs[i]; const t = 1 - j; return [xOf(u), lerp(deckY(u), sheer(u), t), innerHalf(u)]; }));
  add(bw, M.white, 'bulwark', false, true);
  const capTop = both(gridGeo(us.length, 2, (i, j) => { const u = us[i]; const t = 1 - j; return [xOf(u), sheer(u) + 0.05, lerp(Math.max(0, innerHalf(u) - 0.02), sheerHalf(u) + 0.03, t)]; }, { uv: (p) => [p[0] / 2, p[2] / 2] }));
  const capOut = both(gridGeo(us.length, 2, (i, j) => { const u = us[i]; return [xOf(u), sheer(u) + 0.05 * j - 0.02, sheerHalf(u) + 0.03]; }));
  const capIn = both(gridGeo(deckUs.length, 2, (i, j) => { const u = deckUs[i]; return [xOf(u), sheer(u) + 0.05 * (1 - j) - 0.02, Math.max(0, innerHalf(u) - 0.02)]; }));
  add(capTop, M.teakCap, 'caprail');
  add(mergeGeometries([capOut, capIn]), M.white, 'caprail-edge');
  // inner face of the transom bulwark + its cap
  { const w = innerHalf(0.004); const g = new THREE.PlaneGeometry(2 * w, sheer(0) - deckY(0)); g.rotateY(Math.PI / 2); g.translate(X_T + 0.12, (sheer(0) + deckY(0)) / 2, 0); add(g, M.white, 'transom-in');
    const c = new THREE.BoxGeometry(0.16, 0.05, 2 * sheerHalf(0) + 0.06); c.translate(X_T + 0.06, sheer(0) + 0.025, 0); add(c, M.teakCap, 'transom-cap'); }

  // hull glazing: one raked band per side, split by mullions, laid exactly onto the topsides (alpha-cut grid)
  {
    const x0 = -5.6, x1 = 10.0, y0 = 1.25, y1 = 2.55, CW = 4096, CH = 384;
    const c = document.createElement('canvas'); c.width = CW; c.height = CH; const g2 = c.getContext('2d');
    const X = (x) => (x - x0) / (x1 - x0) * CW, Y = (y) => (1 - (y - y0) / (y1 - y0)) * CH;
    const band = (xa, xb, ya, yb, rise) => { // a parallelogram that climbs toward the bow, rounded aft, sharp fwd
      g2.beginPath(); g2.moveTo(X(xa + 0.25), Y(ya)); g2.lineTo(X(xb), Y(ya + rise)); g2.lineTo(X(xb - 0.5), Y(yb + rise));
      g2.lineTo(X(xa + 0.25), Y(yb)); g2.quadraticCurveTo(X(xa), Y(yb), X(xa), Y((ya + yb) / 2)); g2.quadraticCurveTo(X(xa), Y(ya), X(xa + 0.25), Y(ya)); g2.fill();
    };
    g2.fillStyle = '#fff'; band(-5.2, 9.5, 1.5, 1.98, 0.32);
    g2.fillStyle = '#000'; for (const x of [-1.6, 2.0, 5.6]) g2.fillRect(X(x), 0, X(x + 0.07) - X(x), CH);
    const alpha = new THREE.CanvasTexture(c);
    const nu = 90, nv = 8, pos = [], uv = [], idx = [];
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
      const x = lerp(x0, x1, i / nu), y = lerp(y0, y1, j / nv), u = uOf(x); const q = topside(u, tAtY(u, y));
      pos.push(x, y, q[2] + 0.012); uv.push(i / nu, j / nv);
    }
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = i * (nv + 1) + j, b = a + nv + 1; idx.push(a, b, b + 1, a, b + 1, a + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    const mat = M.glass.clone(); mat.alphaMap = alpha; mat.alphaTest = 0.5; mat.alphaToCoverage = true; M.hullGlass = mat;
    // hull glazing on explorers is a mirrored grey tint: it carries the sea and the sky, never a black hole
    mat.color.set(0x6f797f); mat.metalness = 0.62; mat.roughness = 0.035; mat.envMapIntensity = 1.2;
    parts.hullGlass = add(both(g), mat, 'hull-glazing', false, false);
  }

  // tender garage: door patch (same quads as the hole), cavity, tender
  {
    const pts = [];
    for (let i = iD0; i <= iD1; i++) for (let j = jD0; j <= jD1; j++) { const p = topside(us[i], ts[j]); pts.push(p); }
    const nv = jD1 - jD0 + 1, nu = iD1 - iD0 + 1;
    const pivotY = DOOR.y1, pivotZ = topside(uMid, ts[jD1])[2];
    const door = gridGeo(nu, nv, (i, j) => { const p = pts[i * nv + j]; return [p[0] - (DOOR.x0 + DOOR.x1) / 2, p[1] - pivotY, p[2] - pivotZ + 0.004]; }, { uv: (p) => [p[0] * 0.25, p[1] * 0.25] });
    const pivot = new THREE.Group(); pivot.position.set((DOOR.x0 + DOOR.x1) / 2, pivotY, pivotZ); boat.add(pivot);
    const dm = new THREE.Mesh(door, M.paint); dm.castShadow = true; pivot.add(dm);
    const back = new THREE.Mesh(door, M.white); back.material = M.innerWhite; pivot.add(back);
    parts.garage = pivot;
    const cav = new THREE.BoxGeometry(DOOR.x1 - DOOR.x0 - 0.1, DOOR.y1 - DOOR.y0 - 0.02, 2.5); cav.translate((DOOR.x0 + DOOR.x1) / 2, (DOOR.y0 + DOOR.y1) / 2, 3.65 - 1.25);
    add(cav, M.cavity, 'garage-cavity', false, true);
    const tender = buildTender(M); tender.position.set((DOOR.x0 + DOOR.x1) / 2, DOOR.y0 + 0.05, 2.35); boat.add(tender); parts.tender = tender;
  }

  // beach club behind the transom door
  {
    const club = new THREE.BoxGeometry(2.86, 1.5, 4.66); club.translate(X_T + 1.45, 1.23, 0);
    add(club, M.club, 'club', false, true);
    const floor = new THREE.PlaneGeometry(2.84, 4.64); floor.rotateX(-Math.PI / 2); floor.translate(X_T + 1.45, 0.5, 0);
    add(floor, M.teak, 'club-floor', false, true);
    const strip = new THREE.BoxGeometry(2.4, 0.03, 0.08); strip.translate(X_T + 1.5, 1.965, 0); add(strip, M.lamp, 'club-light', false, false);
    // lounge against the back wall to starboard, on a slatted teak panel; to port a glazed door into the boat
    const XB = X_T + 2.86, zs = 1.05;
    const sofaBase = rbox(0.75, 0.4, 2.3, 0.05); sofaBase.translate(XB - 0.46, 0.7, zs); add(sofaBase, M.white, 'club-sofa');
    const seat = rbox(0.7, 0.14, 2.2, 0.06); seat.translate(XB - 0.48, 0.96, zs);
    const backc = rbox(0.18, 0.5, 2.2, 0.07); backc.translate(XB - 0.14, 1.2, zs);
    const pill = []; for (const dz of [-0.6, 0.15, 0.8]) { const c = rbox(0.14, 0.36, 0.42, 0.06); c.rotateZ(-0.18); c.translate(XB - 0.3, 1.2, zs + dz); pill.push(c); }
    add(mergeGeometries([seat, backc, ...pill]), M.fabric, 'club-cushions');
    const panel = new THREE.PlaneGeometry(2.5, 1.36); panel.rotateY(-Math.PI / 2); panel.translate(XB - 0.012, 1.18, zs); add(panel, M.teakDark, 'club-panel', false, true);
    const zd = -1.15, frame = rbox(0.05, 1.3, 1.34, 0.02); frame.translate(XB - 0.03, 1.15, zd); add(frame, M.steel, 'club-door-frame');
    const door = new THREE.BoxGeometry(0.03, 1.2, 1.24); door.translate(XB - 0.05, 1.15, zd); add(door, M.glass, 'club-door', false, false);
    const handle = new THREE.CylinderGeometry(0.012, 0.012, 0.5, 8); handle.translate(XB - 0.085, 1.15, zd + 0.5); add(handle, M.steel, 'club-door-handle');
    const bar = rbox(0.5, 0.95, 0.9, 0.03); bar.translate(X_T + 1.6, 0.97, -1.7); add(bar, M.teakDark, 'club-bar');
    // swim platform (fixed) and the hinged transom door
    const plat = rbox(1.4, 0.22, 2 * sheerHalf(0) - 0.4, 0.04); plat.translate(X_T - 0.66, 0.36, 0); add(plat, M.white, 'platform');
    const platTop = new THREE.PlaneGeometry(1.36, 2 * sheerHalf(0) - 0.46); platTop.rotateX(-Math.PI / 2); platTop.translate(X_T - 0.66, 0.475, 0); add(platTop, M.teak, 'platform-teak', false, true);
    const pivot = new THREE.Group(); pivot.position.set(X_T, 0.48, 0); boat.add(pivot);
    const dg = new THREE.BoxGeometry(0.08, 1.5, 4.7); dg.translate(0.04, 0.75, 0);
    const d = new THREE.Mesh(dg, [M.teak, M.paint, M.white, M.white, M.white, M.white]); d.castShadow = true; pivot.add(d);
    parts.transomDoor = pivot;
    parts.clubLight = new THREE.PointLight(0xffc68a, 0, 7, 1.6); parts.clubLight.position.set(X_T + 1.2, 1.7, 0); boat.add(parts.clubLight);
  }

  // pool on the aft deck + its sliding teak cover
  {
    const L = POOL.x1 - POOL.x0, cx = (POOL.x0 + POOL.x1) / 2, top = deckY(uOf(cx));
    const tub = new THREE.BoxGeometry(L, top - POOL.floor, 2 * POOL.z); tub.translate(cx, (top + POOL.floor) / 2, 0);
    add(tub, M.mosaic, 'pool-tub', false, true);
    const water = new THREE.PlaneGeometry(L, 2 * POOL.z); water.rotateX(-Math.PI / 2); water.translate(cx, top - 0.12, 0);
    parts.poolWater = add(water, M.pool, 'pool-water', false, false);
    const cover = new THREE.Mesh(new THREE.BoxGeometry(L + 0.04, 0.04, 2 * POOL.z + 0.04), M.teak); cover.position.set(cx, top + 0.02, 0); cover.receiveShadow = true; cover.castShadow = true; boat.add(cover);
    parts.poolCover = cover; parts.poolCoverX = cx;
  }

  // ---------- superstructure ----------
  const W = (d) => (x) => Math.max(0.6, innerHalf(uOf(x)) - d);
  // main deck house
  const mdA = planOutline({ x0: -8.5, x1: 6.0, w: W(0.62), nose: 2.7, rA: 0.35 });
  const mdB = planOutline({ x0: -8.42, x1: 5.0, w: (x) => W(0.62)(x) - 0.06, nose: 2.9, rA: 0.35 });
  add(wallGeo(mdA, mdB, 1.98, 4.56), M.white, 'main-house');
  const mdGlassA = offsetOutline(mixOutline(mdA, mdB, (2.62 - 1.98) / 2.58), 0.016);
  const mdGlassB = offsetOutline(mixOutline(mdA, mdB, (3.98 - 1.98) / 2.58), 0.016);
  parts.mainGlass = add(wallGeo(mdGlassA, mdGlassB, 2.62, 3.98), M.glassLit, 'main-glass', false, false);
  // upper deck slab (main deck roof) overhanging the aft deck and side decks
  const sA = planOutline({ x0: -10.6, x1: 4.5, w: W(-0.02), nose: 3.2, rA: 0.6 });
  const sB = offsetOutline(sA, 0.05);
  add(slabGeo(sA, sB, 4.44, 4.72), M.white, 'upper-slab');
  add(postsGeo([new THREE.Vector3(-10.25, 4.45, 3.05), new THREE.Vector3(-10.25, 4.45, -3.05)], 0.06, 2.4), M.white, 'posts');
  // upper deck house with a strongly raked wraparound windscreen
  const udA = planOutline({ x0: -7.0, x1: 3.7, w: W(0.42), nose: 2.4, rA: 0.35 });
  const udB = planOutline({ x0: -6.9, x1: 2.2, w: (x) => W(0.42)(x) - 0.14, nose: 2.5, rA: 0.35 });
  add(wallGeo(udA, udB, 4.7, 6.92), M.white, 'upper-house');
  const ugA = offsetOutline(mixOutline(udA, udB, (5.2 - 4.7) / 2.22), 0.016), ugB = offsetOutline(mixOutline(udA, udB, (6.62 - 4.7) / 2.22), 0.016);
  parts.upperGlass = add(wallGeo(ugA, ugB, 5.2, 6.62), M.glassLit, 'upper-glass', false, false);
  // flybridge deck with visor over the windscreen
  const fA = planOutline({ x0: -8.4, x1: 2.75, w: W(0.3), nose: 2.3, rA: 0.5 });
  const fB = offsetOutline(fA, 0.04);
  add(slabGeo(fA, fB, 6.88, 7.12), M.white, 'fly-slab');
  // laid teak on the flybridge and on the upper aft deck (the part of the slab outside the upper house)
  add(capGeo(offsetOutline(fB, -0.1), 7.126, true), M.teak, 'fly-teak', false, true);
  add(capGeo(offsetOutline(sB, -0.1).filter((p) => p[0] < -6.5), 4.726, true), M.teak, 'upper-teak', false, true);
  // flybridge coaming (low wall) forward, rails aft
  const fcA = offsetOutline(fA.filter((p) => p[0] > -1.2), -0.04);
  { const pts = fcA.map((p) => new THREE.Vector3(p[0], 7.12, p[1]));
    const curve = new THREE.CatmullRomCurve3(pts); const g = new THREE.TubeGeometry(curve, 80, 0.07, 6, false); g.scale(1, 4.5, 1); g.translate(0, -7.12 * 3.5 + 0.18, 0);
    add(g, M.white, 'fly-coaming'); }
  // hardtop on four raked posts
  const hA = planOutline({ x0: -6.7, x1: 1.4, w: () => 2.85, nose: 1.3, rA: 0.5 });
  add(slabGeo(hA, offsetOutline(hA, 0.03), 9.22, 9.4), M.white, 'hardtop');
  { const g = [];
    for (const [x, z] of [[-6.2, 2.55], [-6.2, -2.55], [0.2, 2.45], [0.2, -2.45]]) { const p = rbox(0.16, 2.2, 0.1, 0.03); p.rotateZ(x > -3 ? -0.12 : 0.12); p.translate(x, 8.18, z); g.push(p); }
    add(mergeGeometries(g), M.white, 'hardtop-posts'); }
  // mast arch, radome, rotating open-array radar, antennas
  { const legs = [];
    for (const z of [0.85, -0.85]) { const l = rbox(0.24, 1.7, 0.16, 0.05); l.rotateZ(0.32); l.translate(-2.9, 10.2, z); legs.push(l); }
    const bar = rbox(0.3, 0.18, 2.1, 0.06); bar.translate(-3.15, 10.98, 0); legs.push(bar);
    add(mergeGeometries(legs), M.white, 'mast');
    const dome = new THREE.SphereGeometry(0.32, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2); dome.scale(1, 0.75, 1); dome.translate(-3.1, 11.07, 0.55);
    const domeBase = new THREE.CylinderGeometry(0.32, 0.32, 0.08, 24); domeBase.translate(-3.1, 11.07, 0.55);
    add(mergeGeometries([dome, domeBase]), M.white, 'radome');
    const radar = new THREE.Group(); radar.position.set(-3.1, 11.2, -0.5);
    const arr = new THREE.Mesh(rbox(0.12, 0.14, 1.9, 0.04), M.white); arr.position.y = 0.12; radar.add(arr);
    const ped = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.14, 16), M.dark); radar.add(ped);
    boat.add(radar); parts.radar = radar;
    const ant = []; for (const [x, z, h] of [[-3.3, 0.95, 1.6], [-3.3, -0.95, 1.2], [-3.0, 0.2, 0.7]]) { const a = new THREE.CylinderGeometry(0.012, 0.022, h, 6); a.translate(x, 11.05 + h / 2, z); ant.push(a); }
    add(mergeGeometries(ant), M.white, 'antennas');
  }
  // window mullions on both glass bands
  {
    const g = [];
    const mull = (A, y0, y1, every, xmin = -99) => {
      let acc = 0;
      for (let k = 1; k < A.length; k++) {
        const a = A[k - 1], b = A[k]; acc += Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (acc < every || b[0] < xmin) continue; acc = 0;
        const ang = Math.atan2(-(b[1] - a[1]), b[0] - a[0]);
        const m = new THREE.BoxGeometry(0.07, y1 - y0, 0.03); m.rotateY(ang); m.translate(b[0], (y0 + y1) / 2, b[1]); g.push(m);
      }
    };
    mull(offsetOutline(mixOutline(mdA, mdB, 0.5), 0.03), 2.62, 3.98, 1.9);
    mull(offsetOutline(mixOutline(udA, udB, 0.5), 0.03), 5.2, 6.62, 2.2);
    add(mergeGeometries(g), M.white, 'mullions', false, false);
  }
  // rails: upper aft deck and flybridge aft
  {
    const railAt = (A, xmax, y, inset) => {
      const pts = offsetOutline(A, -inset).filter((p) => p[0] < xmax).map((p) => new THREE.Vector3(p[0], y, p[1]));
      // order along the outline: the filter keeps the aft part, which wraps across the array end → rotate to start at stbd
      const k = pts.findIndex((p, i) => i > 0 && Math.abs(p.x - pts[i - 1].x) > 1.5);
      return k > 0 ? pts.slice(k).concat(pts.slice(0, k)) : pts;
    };
    const r1 = railAt(sA, -7.3, 5.72, 0.08), r2 = railAt(fA, -1.3, 8.08, 0.08);
    const posts = (pts, h) => pts.filter((_, i) => i % 3 === 0).map((p) => p.clone());
    add(mergeGeometries([railGeo(r1), railGeo(r2), postsGeo(posts(r1), 0.018, 1.0), postsGeo(posts(r2), 0.018, 0.96)]), M.steel, 'rails');
  }

  // ---------- furniture (fabric = the FURNITURE swatch) ----------
  {
    const base = [], cush = [], teakF = [];
    const dA = deckY(uOf(-14.5));
    // aft deck: sofa along the transom + table
    base.push(place(rbox(0.8, 0.4, 5.2, 0.05), X_T + 0.62, dA + 0.2, 0));
    cush.push(place(rbox(0.72, 0.14, 5.0, 0.06), X_T + 0.6, dA + 0.47, 0), place(rbox(0.2, 0.42, 5.0, 0.08), X_T + 0.3, dA + 0.68, 0));
    for (const z of [2.3, -2.3]) cush.push(place(rbox(0.36, 0.36, 0.36, 0.1), X_T + 0.55, dA + 0.66, z * 0.95));
    teakF.push(place(rbox(1.0, 0.05, 2.1, 0.02), -14.2, dA + 0.72, 0)); base.push(place(new THREE.CylinderGeometry(0.1, 0.16, 0.7, 16), -14.2, dA + 0.35, 0));
    // upper aft deck lounge
    const up = 4.72;
    base.push(place(rbox(2.2, 0.38, 0.75, 0.05), -9.4, up + 0.19, 2.4), place(rbox(2.2, 0.38, 0.75, 0.05), -9.4, up + 0.19, -2.4));
    cush.push(place(rbox(2.1, 0.14, 0.7, 0.06), -9.4, up + 0.45, 2.38), place(rbox(2.1, 0.14, 0.7, 0.06), -9.4, up + 0.45, -2.38));
    cush.push(place(rbox(2.1, 0.4, 0.18, 0.07), -9.4, up + 0.65, 2.7), place(rbox(2.1, 0.4, 0.18, 0.07), -9.4, up + 0.65, -2.7));
    teakF.push(place(rbox(1.3, 0.06, 0.8, 0.03), -9.4, up + 0.42, 0)); base.push(place(rbox(1.1, 0.36, 0.6, 0.03), -9.4, up + 0.2, 0));
    // flybridge dining: table for eight
    const fy = 7.12;
    teakF.push(place(rbox(2.6, 0.06, 1.15, 0.03), -4.4, fy + 0.74, 0)); base.push(place(new THREE.CylinderGeometry(0.09, 0.2, 0.72, 16), -4.4, fy + 0.36, 0));
    for (const x of [-5.3, -4.4, -3.5]) for (const s of [1, -1]) {
      cush.push(place(rbox(0.5, 0.1, 0.5, 0.05), x, fy + 0.47, s * 0.95));
      cush.push(place(rbox(0.5, 0.5, 0.08, 0.04), x, fy + 0.74, s * 1.22, 0, s * -0.12));
      base.push(place(rbox(0.44, 0.42, 0.44, 0.03), x, fy + 0.21, s * 0.95));
    }
    cush.push(place(rbox(0.5, 0.1, 0.5, 0.05), -6.0, fy + 0.47, 0), place(rbox(0.08, 0.5, 0.5, 0.04), -6.27, fy + 0.74, 0, 0, 0, 0.12)); base.push(place(rbox(0.44, 0.42, 0.44, 0.03), -6.0, fy + 0.21, 0));
    // flybridge aft sunpads
    base.push(place(rbox(1.4, 0.3, 4.2, 0.05), -7.55, fy + 0.15, 0)); cush.push(place(rbox(1.36, 0.14, 4.1, 0.07), -7.55, fy + 0.37, 0));
    // helm console + seats
    base.push(place(rbox(0.7, 0.85, 2.0, 0.08), 0.7, fy + 0.42, 0));
    for (const z of [0.45, -0.45]) { base.push(place(new THREE.CylinderGeometry(0.06, 0.12, 0.5, 12), -0.3, fy + 0.25, z)); cush.push(place(rbox(0.5, 0.14, 0.5, 0.06), -0.3, fy + 0.57, z), place(rbox(0.12, 0.55, 0.5, 0.06), -0.55, fy + 0.86, z)); }
    // foredeck sunpad
    const xf = 9.2, df = deckY(uOf(xf));
    base.push(place(rbox(3.2, 0.32, 2.7, 0.06), xf, df + 0.16, 0, 0, 0, 0.04)); cush.push(place(rbox(3.1, 0.16, 2.6, 0.08), xf, df + 0.4, 0, 0, 0, 0.04));
    for (const z of [0.9, 0, -0.9]) cush.push(place(rbox(0.3, 0.32, 0.8, 0.12), xf + 1.4, df + 0.6, z, 0, 0, -0.3));
    add(mergeGeometries(base), M.white, 'furniture-base');
    parts.fabric = add(mergeGeometries(cush), M.fabric, 'cushions');
    add(mergeGeometries(teakF), M.teakDark, 'tables');
    // helm screens
    const scr = place(new THREE.BoxGeometry(0.02, 0.32, 1.5), 0.36, fy + 0.95, 0, 0, 0, -0.5); add(scr, M.glass, 'helm-screens', false, false);
  }

  // foredeck hardware: windlass pair, cleats, anchor pocket
  {
    const g = []; const xw = 13.4, dw = deckY(uOf(xw));
    for (const z of [0.35, -0.35]) { const c = new THREE.CylinderGeometry(0.13, 0.15, 0.28, 18); c.translate(xw, dw + 0.14, z); g.push(c); const d = new THREE.CylinderGeometry(0.17, 0.17, 0.05, 18); d.translate(xw, dw + 0.3, z); g.push(d); }
    for (const [x, s] of [[12.1, 1], [12.1, -1], [-14.6, 1], [-14.6, -1], [-6.5, 1], [-6.5, -1]]) { const u = uOf(x); const c = new THREE.BoxGeometry(0.34, 0.06, 0.07); c.translate(x, deckY(u) + 0.12, s * (innerHalf(u) - 0.15)); g.push(c); const p = new THREE.CylinderGeometry(0.03, 0.03, 0.12, 8); p.translate(x, deckY(u) + 0.06, s * (innerHalf(u) - 0.15)); g.push(p); }
    add(mergeGeometries(g), M.steel, 'hardware');
    for (const side of [1, -1]) boat.add(anchorPocket(M, 13.75, 3.42, side));
  }

  // rubbing strake: a stainless-capped fender line along the sheer, 0.95 m down
  {
    const sideG = [];
    const pts = us.filter((u) => u < 0.985).map((u) => { const y = deckY(u) - 0.05; const p = topside(u, tAtY(u, y)); return new THREE.Vector3(p[0], y, p[2] + 0.035); });
    const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 180, 0.045, 6, false);
    sideG.push(g, mirrorZ(g));
    add(mergeGeometries(sideG), M.steel, 'strake');
  }

  // navigation lights (emissive bodies; the app drives intensity + glow sprites)
  {
    const mk = (c, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.09, 0.05), new THREE.MeshStandardMaterial({ color: 0x111111, emissive: c, emissiveIntensity: 0 })); m.position.set(x, y, z); boat.add(m); return m; };
    const zS = W(0.42)(2.3) + 0.05;
    parts.nav = [mk(0x2bff6a, 2.3, 5.05, zS), mk(0xff2a1a, 2.3, 5.05, -zS), mk(0xffffff, -3.15, 11.0, 0.0), mk(0xffffff, X_T - 0.03, 2.75, 0)];
    parts.nav[3].rotation.y = Math.PI / 2;
  }
  // hull decals: the mark near the bow, name on the transom
  parts.decalAnchor = { bow: [10.6, 2.92], transom: [X_T - 0.006, 2.35] };

  boat.userData.parts = parts;
  return boat;
}

// a 5.2 m RIB for the garage: lofted bottom + tube collar + console
// stainless anchor pocket let into the bow flare: a dark recess, a polished rim and a stowed plough anchor,
// laid on the hull's own tangent plane so it sits flush on either side
function anchorPocket(M, x, y, side) {
  const u = uOf(x), t = tAtY(u, y), du = 0.004, dt = 0.01;
  const P = topside(u, t), Px = topside(u + du, t), Pt = topside(u, Math.min(1, t + dt));
  const pz = (p) => new THREE.Vector3(p[0], p[1], p[2] * side);
  const O = pz(P), TX = pz(Px).sub(O).normalize(), TY = pz(Pt).sub(O).normalize();
  const Z = new THREE.Vector3().crossVectors(TX, TY).normalize(); if (Z.z * side < 0) Z.negate();
  const Y = new THREE.Vector3(0, 1, 0).addScaledVector(Z, -Z.y).normalize(); const X = new THREE.Vector3().crossVectors(Y, Z);
  const fx = X.x > 0 ? 1 : -1; // keep the fluke pointing forward on both sides
  const g = new THREE.Group(); g.matrixAutoUpdate = false;
  g.matrix.makeBasis(X, Y, Z).setPosition(O.addScaledVector(Z, 0.004)); g.name = 'anchor-pocket';
  const rr = (w, h, r) => { const s = new THREE.Shape(); const a = w / 2, b = h / 2;
    s.moveTo(-a + r, -b); s.lineTo(a - r, -b); s.quadraticCurveTo(a, -b, a, -b + r); s.lineTo(a, b - r); s.quadraticCurveTo(a, b, a - r, b);
    s.lineTo(-a + r, b); s.quadraticCurveTo(-a, b, -a, b - r); s.lineTo(-a, -b + r); s.quadraticCurveTo(-a, -b, -a + r, -b); return s; };
  const W = 0.92, H = 0.6;
  const rec = new THREE.Mesh(new THREE.ShapeGeometry(rr(W, H, 0.16), 6), M.dark); g.add(rec);
  const ring = rr(W + 0.1, H + 0.1, 0.21); ring.holes.push(rr(W, H, 0.16));
  const rim = new THREE.Mesh(new THREE.ExtrudeGeometry(ring, { depth: 0.012, bevelEnabled: true, bevelThickness: 0.01, bevelSize: 0.01, bevelSegments: 2, curveSegments: 8 }), M.steel); g.add(rim);
  // plough anchor seen side-on: the fluke forward and down, the shank running up and aft into the hawse
  const fl = new THREE.Shape(); const F = (a, b) => [a * fx, b];
  fl.moveTo(...F(-0.06, 0.06)); fl.quadraticCurveTo(...F(0.18, 0.04), ...F(0.36, -0.14)); fl.quadraticCurveTo(...F(0.12, -0.12), ...F(-0.1, -0.22));
  fl.quadraticCurveTo(...F(-0.02, -0.08), ...F(-0.06, 0.06));
  const ex = { depth: 0.05, bevelEnabled: true, bevelThickness: 0.015, bevelSize: 0.012, bevelSegments: 2, curveSegments: 10 };
  const fluke = new THREE.Mesh(new THREE.ExtrudeGeometry(fl, ex), M.steel); fluke.position.set(0.02 * fx, -0.02, 0.02); g.add(fluke);
  const sh = new THREE.Shape(); const L = 0.46, w = 0.034;
  sh.moveTo(...F(0, -w)); sh.lineTo(...F(-L, -w * 0.8)); sh.quadraticCurveTo(...F(-L - 0.04, 0), ...F(-L, w * 0.8)); sh.lineTo(...F(0, w)); sh.lineTo(...F(0, -w));
  const shank = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { ...ex, depth: 0.04 }), M.steel);
  shank.position.set(-0.02 * fx, -0.04, 0.03); shank.rotation.z = -0.5 * fx; g.add(shank);
  g.updateMatrixWorld(true); return g;
}

function buildTender(M) {
  const g = new THREE.Group();
  const L = 3.3, B = 0.7;
  const hw = (s) => B * Math.sin(Math.PI * Math.min(1, 0.15 + s * 0.85)) ** 0.6 * (s > 0.85 ? (1 - s) / 0.15 * 0.6 + 0.4 : 1);
  const pts = [];
  for (let k = 0; k <= 30; k++) { const s = k / 30; pts.push(new THREE.Vector3(s * L - L / 2, 0.3 + 0.12 * Math.max(0, s - 0.7) / 0.3, hw(s))); }
  const back = pts.slice().reverse().map((p) => new THREE.Vector3(p.x, p.y, -p.z));
  const ring = pts.concat(back.slice(1));
  const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(ring), 120, 0.17, 12, false);
  const t = new THREE.Mesh(tube, M.tube); t.castShadow = true; g.add(t);
  const hullG = new THREE.CylinderGeometry(0.01, 1, 1, 24, 1, false, 0, Math.PI); hullG.rotateX(Math.PI); hullG.scale(L * 0.48, 0.32, B * 0.95); hullG.rotateY(Math.PI / 2); hullG.translate(0, 0.18, 0);
  const h = new THREE.Mesh(hullG, M.white); g.add(h);
  const con = new THREE.Mesh(rbox(0.45, 0.5, 0.5, 0.05), M.white); con.position.set(0.1, 0.45, 0); g.add(con);
  return g;
}

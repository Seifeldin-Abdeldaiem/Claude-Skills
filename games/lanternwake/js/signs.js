/* Signposts you can trust. The roads of ground.js and lands.js become one graph; wherever three ways meet, and at the city's gates, stands a post whose boards point along the road
   itself and name the nearest places you really reach that way. Each post is built when somebody first comes near, one mesh with one sheet of painted names for all of them. */
import * as THREE from 'three';
import { MB, L, C, tint } from './mb.js';
import { surf } from './gfx.js';

const hyp = Math.hypot, STEP = 2;
/* gates of the city: the streets between them are one square */
export const GATES = [['north', 0, -31.6], ['south', 0, 35.6], ['east', 37.6, 0], ['west', -32.2, 0]];
/* the lines of all roads as points two metres apart, joined wherever two of them touch. inTown: points there all belong to the square */
export function graph(roads, inTown = () => false) {
  const X = [0], Z = [0], E = [[]], cell = new Map(), key = (x, z) => Math.floor(x / 3) + ',' + Math.floor(z / 3); let id = 0;
  const link = (a, b, d) => { if (a === b || E[a].some(e => e[0] === b)) return; E[a].push([b, d]); E[b].push([a, d]); };
  const at = (x, z, line, k) => { if (inTown(x, z)) return 0; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const q of cell.get(key(x + i * 3, z + j * 3)) || []) if ((q.line !== line || Math.abs(q.k - k) > 6) && hyp(X[q.n] - x, Z[q.n] - z) < 1.45) return q.n; const n = X.length; X.push(x); Z.push(z); E.push([]); const c = key(x, z); (cell.get(c) || cell.set(c, []).get(c)).push({ n, line, k }); return n; };
  for (const r of roads) { id++; let last = -1, k = 0; for (let i = 0; i < r.length - 1; i++) { const [ax, az] = r[i], [bx, bz] = r[i + 1], l = hyp(bx - ax, bz - az), m = Math.max(1, Math.round(l / STEP)); for (let j = i ? 1 : 0; j <= m; j++) { const x = ax + (bx - ax) * j / m, z = az + (bz - az) * j / m, n = at(x, z, id, k++); if (last >= 0) link(last, n, last && n ? hyp(X[n] - X[last], Z[n] - Z[last]) : hyp(x, z) || 1); last = n; } } }
  return { X, Z, E };
}
const near = (g, x, z) => { let b = -1, bd = 1e9; for (let i = 1; i < g.X.length; i++) { const d = hyp(g.X[i] - x, g.Z[i] - z); if (d < bd) { bd = d; b = i; } } return [b, bd]; };
/* every place's distance from every point of the graph */
function reach(g, from) { const D = new Float32Array(g.X.length).fill(1e9), Q = [[0, from]]; D[from] = 0; while (Q.length) { let m = 0; for (let i = 1; i < Q.length; i++) if (Q[i][0] < Q[m][0]) m = i; const [d, n] = Q[m]; Q[m] = Q[Q.length - 1]; Q.pop(); if (d > D[n]) continue; for (const [b, l] of g.E[n]) if (d + l < D[b] - 1e-4) { D[b] = d + l; Q.push([D[b], b]); } } return D; }
/* places: [name, x, z]. What stands at each fork: { x, z, arms: [name, dx, dz, metres] }, dx and dz along the first steps of that road */
export function forks(roads, places, inTown) {
  const g = graph(roads, inTown), goals = places.map(([n, x, z, town]) => { const [i, d] = town ? [0, 0] : near(g, x, z); return { n, i, D: reach(g, i), d }; }), out = [];
  /* two forks closer than nine metres are one place on the ground */
  const big = []; for (let i = 1; i < g.X.length; i++) if (g.E[i].length > 2) { const q = big.find(q => hyp(g.X[q[0]] - g.X[i], g.Z[q[0]] - g.Z[i]) < 9); if (q) q.push(i); else big.push([i]); }
  const spots = big.map(q => ({ q, x: g.X[q[0]], z: g.Z[q[0]] })); for (const [, x, z] of GATES) { const o = Math.sign(x) || 0, p = Math.sign(z) || 0, [i, d] = near(g, x + o * 5, z + p * 5); if (d < 8) spots.push({ q: [i], x, z, gate: 1 }); }
  for (const s of spots) {
    /* the ways out: whatever leaves a ring of seven metres around the fork */
    const seen = new Set(s.q), ring = [], Q = [...s.q]; while (Q.length) { const n = Q.pop(); for (const [b] of g.E[n]) { if (seen.has(b)) continue; seen.add(b); if (b === 0 || g.E[b].length === 1 || hyp(g.X[b] - s.x, g.Z[b] - s.z) > 7) ring.push(b); else Q.push(b); } }
    const arms = new Map(); for (const p of goals) { if (s.q.includes(p.i) || (p.i && seen.has(p.i) && !ring.includes(p.i))) continue; let b = -1, bd = 1e9; for (const n of ring) { const d = p.D[n]; if (d < bd) { bd = d; b = n; } } if (b < 0 || bd > 1e8) continue; (arms.get(b) || arms.set(b, []).get(b)).push([p.n, bd]); }
    const list = []; for (const [b, l] of arms) { l.sort((a, c) => a[1] - c[1]); let dx = (b ? g.X[b] : 0) - s.x, dz = (b ? g.Z[b] : 0) - s.z; const k = hyp(dx, dz) || 1; dx /= k; dz /= k; const city = l.find(q => q[0] === 'Lantern City' || (q[0] === 'Your Land' && q[1] < 200)), pick = s.gate && city?.[0] === 'Lantern City' ? [city] : [l[0]]; if (s.gate && b && l[1]) pick.push(l[1]); else if (city && !pick.includes(city) && arms.size < 4) pick.push(city); for (const [n, d] of pick) list.push([n, dx, dz, Math.round(d) + 7]); }
    if (list.length > 1 || s.gate) out.push({ x: s.x, z: s.z, gate: !!s.gate, arms: list.sort((a, c) => a[3] - c[3]).slice(0, 4) });
  }
  return out;
}

/* ---- the painted boards ---- */
const ROW = 64, COLS = 2, WIDE = 512, HUE = ['#f0d9a4', '#e6b98a', '#c9dcb4', '#bcd6e2'];
let sheet = null, names = [];
function paint() { const c = sheet.image, g = c.getContext('2d'); names.forEach((n, i) => { const x = i % COLS * WIDE, y = (i / COLS | 0) * ROW; g.save(); g.beginPath(); g.rect(x, y, WIDE, ROW); g.clip(); g.fillStyle = HUE[i % 4]; g.fillRect(x, y, WIDE, ROW); g.globalAlpha = .10; g.fillStyle = '#5a3018'; for (let k = 0; k < 9; k++) g.fillRect(x, y + 4 + k * 7 + (i * 13 + k * 5) % 4, WIDE, 1.6); g.globalAlpha = 1; g.fillStyle = '#3a2018'; g.textAlign = 'center'; g.textBaseline = 'middle'; let s = 50; do g.font = `500 ${s}px 'Kiwi Maru', Georgia, serif`; while (g.measureText(n).width > WIDE - 44 && --s > 24); g.fillText(n, x + WIDE / 2, y + ROW / 2 + 2); g.restore(); }); sheet.needsUpdate = true; }
export function initSigns(scene, list, hAt) {
  names = [...new Set(list.flatMap(s => s.arms.map(a => a[0])))]; const c = document.createElement('canvas'); c.width = WIDE * COLS; c.height = 1024; sheet = new THREE.CanvasTexture(c); sheet.colorSpace = THREE.SRGBColorSpace; sheet.anisotropy = 8; let drawn = 0; const wood = surf('solid', { nocut: true }), face = surf('solid', { nocut: true, still: true }); face.map = sheet;
  const LEN = 2.05, TALL = .40;
  function build(s) {
    const m = new MB(860), n = s.arms.length, top = 2.55 + n * .10; m.cyl(0, -.3, 0, .11, .09, top + .55, 0x7a5238, L.wood, { seg: 9 }); m.lathe(0, top + .22, 0, [[.15, 0], [.17, .06], [.05, .24], [0, .27]], 9, 0xc9973f, L.plain); m.cyl(0, -.05, 0, .24, .19, .22, 0x8d877c, L.rock, { seg: 9 });
    const P = [], N = [], U = [], I = []; s.arms.forEach(([name, dx, dz], i) => { const a = Math.atan2(-dz, dx), y = top - .02 - i * .46, k = names.indexOf(name), u0 = (k % COLS) / COLS, u1 = u0 + 1 / COLS, v1 = 1 - (k / COLS | 0) * ROW / 1024, v0 = v1 - ROW / 1024; m.push(0, y, 0, a); m.box(LEN / 2 - .22, 0, 0, LEN, TALL, .07, tint(C(HUE[k % 4]), .72), L.wood); m.box(LEN - .22, 0, 0, TALL * .707, TALL * .707, .069, tint(C(HUE[k % 4]), .72), L.wood, { rz: .7854 }); m.pop();
      const ca = Math.cos(a), sa = Math.sin(a), at = (x, yy, z) => P.push(x * ca + z * sa, y + yy, -x * sa + z * ca), h = TALL / 2 - .02, x0 = -.16, x1 = LEN - .20; for (const f of [1, -1]) { const b = P.length / 3, z = f * .038; at(x0, -h, z); at(x1, -h, z); at(x1, h, z); at(x0, h, z); for (let q = 0; q < 4; q++) N.push(f * sa, 0, f * ca); const l = f > 0 ? u0 : u1, r = f > 0 ? u1 : u0; U.push(l, v0, r, v0, r, v1, l, v1); f > 0 ? I.push(b, b + 1, b + 2, b, b + 2, b + 3) : I.push(b, b + 2, b + 1, b, b + 3, b + 2); } });
    const g = new THREE.BufferGeometry(), v = P.length / 3; g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(v * 3).fill(1), 3)); g.setAttribute('aux', new THREE.Float32BufferAttribute(new Float32Array(v * 4).map((_, i) => i % 4 === 3 ? 1 : i % 4 === 0 ? L.plain : 0), 4)); g.setIndex(I);
    const o = new THREE.Group(), a = new THREE.Mesh(m.geo(), wood), b = new THREE.Mesh(g, face); a.castShadow = a.receiveShadow = b.receiveShadow = true; o.add(a, b); o.position.set(s.x, hAt(s.x, s.z), s.z); o.updateMatrixWorld(true); for (const q of [o, a, b]) q.matrixAutoUpdate = false; return o;
  }
  const made = new Map();
  /* called now and then: at most one new post is built each time */
  function tick(x, z) { let one = false; for (const s of list) { const d = hyp(s.x - x, s.z - z), on = d < 62; let o = made.get(s); if (on && !o && !one) { one = true; if (!drawn) { drawn = 1; paint(); document.fonts?.load?.("500 40px 'Kiwi Maru'").then(paint, () => {}); } made.set(s, o = build(s)); } if (!o) continue; if (on && !o.parent) scene.add(o); else if (!on && o.parent) o.removeFromParent(); } }
  return { tick, list, made };
}

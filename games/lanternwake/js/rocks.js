/* Chiselled stone: big blocks with worn edges, dark at the foot and light along the upper rim, stacked into ledges, cliff faces and heaps. */
import * as THREE from 'three';
import { Pen, PAL, pair, mixp, tone } from './brush.js';
import { MB, C, L, rng, noise, clamp, tint, lerp } from './mb.js';

const v = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), balls = {};
const ball = d => balls[d] ??= (() => { const p = new THREE.IcosahedronGeometry(1, d).attributes.position, o = []; for (let i = 0; i < p.count; i++) o.push([p.getX(i), p.getY(i), p.getZ(i)]); return o; })();
/* one block: half sizes h, turned by ry. Its faces are planes that a ball is pressed flat against, so every corner stays round. */
export function chunk(m, x, y, z, h, ry, c, o = {}) {
  const R = m.R, S = R() * 90, pl = [], sq = o.sq ?? .60;
  for (const [nx, ny, nz, d] of [[1, 0, 0, sq], [-1, 0, 0, sq], [0, 1, 0, o.top ?? .54], [0, -1, 0, .7], [0, 0, 1, sq], [0, 0, -1, sq]]) pl.push([new THREE.Vector3(nx + (R() - .5) * .30, ny + (R() - .5) * (ny ? .05 : .30), nz + (R() - .5) * .30).normalize(), d + R() * .08]);
  for (let i = 0; i < 5; i++) pl.push([new THREE.Vector3(R() - .5, R() * .6 - .1, R() - .5).normalize(), .74 + R() * .12]);
  const P = ball(o.d ?? 2).map(p => { v.set(...p); for (let k = 0; k < 2; k++) for (const [n, d] of pl) { const e = v.dot(n) - d; if (e > 0) v.addScaledVector(n, -e * .96); } const f = 1.42 * (1 + (noise(v.x * 2.6 + v.y * 2.1 + S, v.z * 2.6 - v.y * 1.7) - .5) * .10); return new THREE.Vector3(v.x * f * h[0], v.y * f * h[1], v.z * f * h[2]); });
  const acc = new Map(), key = q => Math.round(q.x * 100) * 73856093 ^ Math.round(q.y * 100) * 19349663 ^ Math.round(q.z * 100) * 83492791, fn = [];
  for (let i = 0; i < P.length; i += 3) { a.subVectors(P[i + 1], P[i]); b.subVectors(P[i + 2], P[i]); const n = new THREE.Vector3().crossVectors(a, b); fn.push(n); for (let k = 0; k < 3; k++) { const q = key(P[i + k]); (acc.get(q) || acc.set(q, []).get(q)).push(n); } }
  m.push(x, y, z, ry, 1, o.rx || 0, o.rz || 0); const H = h[1]; const ids = new Map();
  for (let i = 0; i < P.length; i += 3) { const n0 = fn[i / 3], l0 = n0.length() || 1, ax = Math.abs(n0.x), ay = Math.abs(n0.y), az = Math.abs(n0.z), side = ay > ax && ay > az ? 0 : ax > az ? 1 : 2, id = []; if (l0 < 1e-7) continue;
    for (let k = 0; k < 3; k++) { const q = P[i + k], n = new THREE.Vector3(); for (const w of acc.get(key(q))) if (w.dot(n0) > .74 * l0 * w.length()) n.add(w); n.normalize(); const t = `${key(q)},${side},${Math.round(n.x * 9)},${Math.round(n.y * 9)},${Math.round(n.z * 9)}`; let w = ids.get(t); if (w === undefined) { const u = side === 0 ? [q.x, q.z] : side === 1 ? [q.z, q.y] : [q.x, q.y], f = clamp(q.y / H * .5 + .5), rim = Math.max(0, n.y) * (1 - Math.max(0, n.y)) * 1.4; w = m.vert(q.x, q.y, q.z, n.x, n.y, n.z, u[0] * 1.1 + S, u[1] * 1.1, tint(c, lerp(.62, 1.08, f) + rim * .5), L.rock, 0, 0, lerp(.42, 1, Math.min(1, f * 1.5))); ids.set(t, w); } id.push(w); }
    m.ix.push(...id); }
  m.pop();
}
const geo = (seed, f) => { const m = new MB(seed); f(m, m.R); return m.geo(); };
/* A stretch of cliff, about 3 m wide and 2.4 m high, its face towards +z: a few big worn shapes that lean into each other, grass and moss creeping over the brow. */
const pen = (seed, f) => { const p = new Pen(); p.fx = [0, 0, .7, .3]; f(p, rng(seed)); return p.geo(); };
/* rows of stones, the big ones low, each its own tint, set back as they rise; ledges between them where moss and grass sit */
const pile = (p, R, k, hue, rows, [W, D], cut) => { let y = 0; for (let j = 0; j < rows.length; j++) { const [n, h] = rows[j], w = W * 2 / n; for (let i = 0; i < n; i++) { const x = -W + (i + .5 + (j & 1 ? .32 : -.08)) * w + (R() - .5) * w * .35, s = .82 + R() * .4, t = R();
  p.rock(x, y + h * (.42 + R() * .25), -D * j / rows.length + (R() - .5) * .30, [w * .56 * s, h * .60 * (.9 + R() * .35), .50 + R() * .26], 60 + k * 17 + j * 7 + i, tone(t < .25 ? mixp(hue, PAL.earth, .16) : hue, .90 + R() * .20), j === rows.length - 1 ? 1 : .55 + R() * .35, .52, cut); } y += h * .78; } };
/* the same stones with fewer sides, for further off */
const layered = f => { const g = f(2); g.userData.mid = f(1); g.userData.far = f(0); return g; };
export const face = k => layered(d => pen(1500 + k, (p, R) => { const hue = mixp(PAL.stone, PAL.earth, .10 + R() * .14); p.rock(-.55, .50, -.42, [1.10, 1.10, .62], 96 + k, tone(hue, .96), .9, .6, d); p.rock(.75, .40, -.45, [1.10, 1.0, .62], 90 + k, tone(hue, .92), .9, .6, d);
  pile(p, R, k, hue, [[3, .92], [3, .72], [k > 1 ? 3 : 2, .56]], [1.52, .50], d); }));
/* one great stone seen from close by: what stands beside the Hollow and round the hills. It is as big as it looks, so nothing is a small stone blown up */
export const bluff = k => layered(d => pen(1540 + k, (p, R) => { const hue = mixp(PAL.stone, PAL.earth, .06 + R() * .14), q = k * 2.1 + .4, e = [1, 2, 5][d];
  /* it broke along its beds: three worn shelves set back one on the other, each with a flat top where moss or snow lies, a shoulder, and two pieces that rolled off */
  const bed = (n, lean) => R => [[lean, 1, (R() - .5) * .16, .50], [-lean, -1, 0, .60], ...Array.from({ length: n }, (_, i) => { const a = i / n * 6.283 + (R() - .5) * .7; return [Math.cos(a), -.16 + R() * .5, Math.sin(a), .72 + R() * .20]; }), ...Array.from({ length: 5 }, (_, i) => { const a = i * 1.257 + R(); return [Math.cos(a), .75 + R() * .5, Math.sin(a), .64 + R() * .13]; })];
  for (const [x, y, z, a, b, c, m, t, l] of [[0, -.24, 0, .62, .56, .56, .8, .94, .16], [.10 + k * .04, .02, -.07, .48, .52, .42, .85, 1.04, -.12], [-.10, .24, -.03 - k * .05, .34, .46, .31, 1, .98, .20]]) p.rock(x, y, z, [a * (.94 + R() * .14), b, c * (.94 + R() * .14)], 70 + k * 11 + (y * 50 | 0), tone(t > 1 ? mixp(hue, PAL.earth, .12) : hue, t), m, .5, e, bed(6 + k, l));
  p.rock(Math.cos(q) * .50, -.30, Math.sin(q) * .48, [.34, .34, .30], 80 + k * 23, tone(hue, 1.02), .8, .5, e, bed(6, .12)); for (const [a, r, s] of [[q + 1.2, .78, .15], [q + 3.9, .74, .19]]) p.rock(Math.cos(a) * r, -.36, Math.sin(a) * r, [s, s * .8, s * .9], 97 + k * 7 + (a * 10 | 0), tone(hue, .94), .5, .6, d, bed(5, .1)); }));
/* a heap at the foot: one big stone and its children */
export const heap = k => pen(1520 + k, (p, R) => { const J = q => (R() - .5) * q; p.rock(0, .30, 0, [.86, .66, .72], 31 + k, PAL.stone, .85, .58, 3); p.rock(.95, .10, .28, [.42, .36, .46], 41 + k, PAL.stone, .5, .56, 2); p.rock(-.78, .08, .52 + J(.2), [.34, .28, .32], 51 + k, PAL.stone, .4, .54, 2); });
/* a copper outcrop: one leaning mass that the wind has cut into bands, with what fell off lying round it */
const COPPER = [pair('#cf8053', '#6d3a4b'), pair('#e2a873', '#875063'), pair('#b86543', '#5c3047'), pair('#d9925f', '#7a4557')];
export const ledges = k => layered(d => pen(850 + k, (p, R) => { const J = q => (R() - .5) * q, lean = (k ? 1 : -1) * .15, H = 1.55 + k * .35; let y = -.12;
  p.rock(lean * .4, H * .36, 0, [.42, H * .46, .36], 700 + k, tone(COPPER[2], .8), .10, .50, d);
  /* wide shelf, narrow waist, wide shelf again: soft bands worn back, hard ones left standing out */
  const bands = k ? [[4, .40, .86, 0], [3, .30, .62, 2], [4, .36, .82, 1], [3, .28, .52, 0], [3, .34, .66, 3], [2, .30, .40, 1]] : [[4, .42, .90, 2], [4, .30, .66, 0], [3, .40, .84, 3], [3, .28, .54, 2], [2, .36, .56, 1]];
  bands.forEach(([m, h, r, c], i) => { const g = R() * 6.283, top = i === bands.length - 1; for (let q = 0; q < m; q++) { const a = g + q / m * 6.283 + J(.5), s = r * (.56 + R() * .20), t = .90 + R() * .20; p.rock(lean * (i + 1) * .5 + Math.cos(a) * r * .46, y + h * .5 + J(.07), Math.sin(a) * r * .40, [s, h * (.66 + R() * .16), s * (.74 + R() * .2)], 710 + k * 40 + i * 5 + q, tone(R() < .3 ? mixp(COPPER[c], COPPER[(c + 1) % 4], .5) : COPPER[c], t), top ? .7 : r > .75 ? .35 : .06, .46, d); } y += h * .88; });
  /* a slab that has slipped and leans on the rest */
  p.rock((k ? -1 : 1) * .82, .34, .34, [.30, .46, .22], 745 + k, tone(COPPER[1], .96), .3, .46, d);
  for (let i = 0; i < 6; i++) { const a = i * 1.15 + k + J(.6), l = .98 + R() * .5, s = .10 + R() * .17; p.rock(Math.cos(a) * l, s * .25, Math.sin(a) * l * .9, [s, s * .72, s * .9], 760 + k * 9 + i, COPPER[i % 4], .2, .48, Math.min(d, 1)); } }));

/* a rib of the mountain, about 5 m wide and 8 m high: great stones that climb and lean back with the slope, a broken top, smaller ones that have slid down at its sides */
export const rib = k => layered(d => pen(2900 + k, (p, R) => { const hue = mixp(PAL.stone, PAL.earth, .05 + R() * .12), lean = (k % 2 ? 1 : -1) * (.10 + R() * .08); let y = -.6; const rows = [[3, 2.1], [3, 2.0], [2, 2.1], [2, 1.7], [1, 1.9]];
  p.rock(lean * 2, 2.6, -2.5, [1.9, 3.4, 1.5], 900 + k, tone(hue, .84), .3, .62, d);
  rows.forEach(([n, h], j) => { const w = [1.75, 1.6, 1.75, 1.35, 1.5][j]; for (let i = 0; i < n; i++) { const x = (i - (n - 1) / 2) * w + lean * y + (R() - .5) * .7, g = .9 + R() * .35; p.rock(x, y + h * (.45 + R() * .3), -.25 - y * .42 + (R() - .5) * .8, [w * .62 * g, h * .72 * (.85 + R() * .5), (.95 + R() * .4) * (1 - j * .08)], 910 + k * 31 + j * 7 + i, tone(R() < .25 ? mixp(hue, PAL.earth, .15) : hue, .88 + R() * .22), .5 + R() * .4, .54, d); } y += h * .80; });
  for (let i = 0; i < 6; i++) { const q = i % 2 ? 1 : -1, s = .30 + R() * .45; p.rock(q * (2.4 + R() * .9), .1 + R() * .9 - s * .2, .3 - R() * .8, [s, s * .8, s * .9], 950 + k * 9 + i, tone(hue, .85 + R() * .2), .6, .54, Math.min(d, 1)); } }));

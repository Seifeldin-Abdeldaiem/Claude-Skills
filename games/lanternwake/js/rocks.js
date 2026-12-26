/* Chiselled stone: big blocks with worn edges, dark at the foot and light along the upper rim, stacked into ledges, cliff faces and heaps. */
import * as THREE from 'three';
import { Pen, PAL, mixp, tone } from './brush.js';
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
export const face = k => pen(1500 + k, (p, R) => { const J = q => (R() - .5) * q, w = k % 2 ? 1 : -1, hue = mixp(PAL.stone, PAL.earth, .12 + R() * .16);
  p.rock(-.62 * w + J(.2), .62 + J(.2), -.10, [1.30, 1.22 + J(.2), .92], 90 + k * 3, hue, .95, .62, 3); p.rock(1.02 * w + J(.2), .34 + J(.2), .16, [1.02, .98 + J(.2), .84], 91 + k * 3, tone(hue, 1.04), .9, .60, 3); if (k > 1) p.rock(.35 * w, 1.42, -.42, [1.05, .62, .72], 92 + k * 3, tone(hue, .97), 1, .62, 3); });
/* a heap at the foot: one big stone and its children */
export const heap = k => pen(1520 + k, (p, R) => { const J = q => (R() - .5) * q; p.rock(0, .30, 0, [.86, .66, .72], 31 + k, PAL.stone, .85, .58, 3); p.rock(.95, .10, .28, [.42, .36, .46], 41 + k, PAL.stone, .5, .56, 2); p.rock(-.78, .08, .52 + J(.2), [.34, .28, .32], 51 + k, PAL.stone, .4, .54, 2); });
/* copper-coloured ledges, each a slab of its own */
export const ledges = k => geo(850 + k, (m, R) => { let y = -.15, r = 1; const J = q => (R() - .5) * q; for (let i = 0; i < 4 + k; i++) { const h = .26 + R() * .14, c = tint(C([0xc4714a, 0xdda06a, 0xa8553a, 0xe6bd86][(i + k) % 4]), .9 + R() * .2), x = J(.34) + i * .07 * (k ? 1 : -1), z = J(.3); chunk(m, x, y + h, z, [.95 * r, h, .78 * r], J(1.2), c, { sq: .70 }); if (i < 2) chunk(m, x + (i ? -.8 : .85), y + h * .7, z + .45, [.40, h * .8, .38], R() * 3, tint(c, .9), { d: 1 }); y += h * 1.42; r *= .84; } });

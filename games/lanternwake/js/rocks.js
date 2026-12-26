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
/* rows of stones, the big ones low, each its own tint, set back as they rise; ledges between them where moss and grass sit */
const pile = (p, R, k, hue, rows, [W, D], cut) => { let y = 0; for (let j = 0; j < rows.length; j++) { const [n, h] = rows[j], w = W * 2 / n; for (let i = 0; i < n; i++) { const x = -W + (i + .5 + (j & 1 ? .32 : -.08)) * w + (R() - .5) * w * .35, s = .82 + R() * .4, t = R();
  p.rock(x, y + h * (.42 + R() * .25), -D * j / rows.length + (R() - .5) * .30, [w * .56 * s, h * .60 * (.9 + R() * .35), .50 + R() * .26], 60 + k * 17 + j * 7 + i, tone(t < .25 ? mixp(hue, PAL.earth, .16) : hue, .90 + R() * .20), j === rows.length - 1 ? 1 : .55 + R() * .35, .52, cut); } y += h * .78; } };
/* the same stones with fewer sides, for further off */
const layered = f => { const g = f(2); g.userData.mid = f(1); g.userData.far = f(0); return g; };
export const face = k => layered(d => pen(1500 + k, (p, R) => { const hue = mixp(PAL.stone, PAL.earth, .10 + R() * .14); p.rock(-.55, .50, -.42, [1.10, 1.10, .62], 96 + k, tone(hue, .96), .9, .6, d); p.rock(.75, .40, -.45, [1.10, 1.0, .62], 90 + k, tone(hue, .92), .9, .6, d);
  pile(p, R, k, hue, [[3, .92], [3, .72], [k > 1 ? 3 : 2, .56]], [1.52, .50], d); }));
/* one great stone seen from close by: what stands beside the Hollow and round the hills. It is as big as it looks, so nothing is a small stone blown up */
export const bluff = k => layered(d => pen(1540 + k, (p, R) => { const hue = mixp(PAL.stone, PAL.earth, .06 + R() * .14); p.rock(0, .05, 0, [.52, .50, .48], 70 + k, tone(hue, .92), .9, .6, d);
  for (let j = 0; j < 3; j++) { const n = [7, 6, 4][j], r = [.50, .40, .22][j], y = [-.18, .16, .42][j]; for (let i = 0; i < n; i++) { const a = i / n * 6.283 + j * .6 + R() * .5, s = [.24, .22, .19][j] * (.8 + R() * .5); p.rock(Math.cos(a) * r, y + (R() - .5) * .12, Math.sin(a) * r, [s, s * (.8 + R() * .5), s], 80 + k * 23 + j * 9 + i, tone(R() < .25 ? mixp(hue, PAL.earth, .16) : hue, .90 + R() * .20), j > 1 ? 1 : .4 + R() * .5, .54, d); } } }));
/* a heap at the foot: one big stone and its children */
export const heap = k => pen(1520 + k, (p, R) => { const J = q => (R() - .5) * q; p.rock(0, .30, 0, [.86, .66, .72], 31 + k, PAL.stone, .85, .58, 3); p.rock(.95, .10, .28, [.42, .36, .46], 41 + k, PAL.stone, .5, .56, 2); p.rock(-.78, .08, .52 + J(.2), [.34, .28, .32], 51 + k, PAL.stone, .4, .54, 2); });
/* copper-coloured ledges, each a slab of its own */
export const ledges = k => geo(850 + k, (m, R) => { let y = -.15, r = 1; const J = q => (R() - .5) * q; for (let i = 0; i < 4 + k; i++) { const h = .26 + R() * .14, c = tint(C([0xc4714a, 0xdda06a, 0xa8553a, 0xe6bd86][(i + k) % 4]), .9 + R() * .2), x = J(.34) + i * .07 * (k ? 1 : -1), z = J(.3); chunk(m, x, y + h, z, [.95 * r, h, .78 * r], J(1.2), c, { sq: .70 }); if (i < 2) chunk(m, x + (i ? -.8 : .85), y + h * .7, z + .45, [.40, h * .8, .38], R() * 3, tint(c, .9), { d: 1 }); y += h * 1.42; r *= .84; } });

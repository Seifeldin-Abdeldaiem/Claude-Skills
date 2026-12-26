/* Chiselled stone: big blocks with worn edges, dark at the foot and light along the upper rim, stacked into ledges, cliff faces and heaps. */
import * as THREE from 'three';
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
/* A stretch of cliff, about 3 m wide and 2.4 m high, its face towards +z: two courses of blocks, the upper one set back. */
export const face = k => geo(1500 + k, (m, R) => {
  const c = C(0x8f8c8a), J = q => (R() - .5) * q, jt = () => tint(c, .84 + R() * .34);
  const low = [[-1.05, .95], [.10, 1.15], [1.15, .85]], w = k % 2 ? 1 : -1;
  for (const [x, s] of low) chunk(m, x * w + J(.2), .18 + J(.2), .25 + J(.35), [.70 * s, .82 + J(.25), .72], J(.4), jt());
  for (const [x, s] of k < 2 ? [[-.62, 1.2], [.78, 1.0]] : [[.05, 1.55], [1.2, .7]]) chunk(m, x * w + J(.2), 1.42 + J(.18), -.32 + J(.2), [.74 * s, .62 + J(.14), .72], J(.3), jt());
  if (k > 1) chunk(m, -.95 * w, 1.25, .05, [.42, .34, .42], R() * 3, jt(), { d: 1 }); chunk(m, .75 * w + J(.8), -.35, .95, [.40, .36, .36], R() * 3, jt(), { d: 1 });
});
/* a heap at the foot: one big stone and its children */
export const heap = k => geo(1520 + k, (m, R) => { const c = C(0x8f8c8a), J = q => (R() - .5) * q, jt = () => tint(c, .84 + R() * .34); chunk(m, 0, .34, 0, [.92, .72, .74], J(1), jt()); chunk(m, .98, .08, .25, [.46, .42, .5], J(3), jt()); chunk(m, -.75, .05, .55, [.40, .34, .36], J(3), jt(), { d: 1 }); if (k) chunk(m, -.25, 1.02, -.12, [.55, .36, .52], J(3), jt()); chunk(m, .35, -.02, .85, [.26, .22, .24], J(3), jt(), { d: 1 }); });
/* copper-coloured ledges, each a slab of its own */
export const ledges = k => geo(850 + k, (m, R) => { let y = -.15, r = 1; const J = q => (R() - .5) * q; for (let i = 0; i < 4 + k; i++) { const h = .26 + R() * .14, c = tint(C([0xc4714a, 0xdda06a, 0xa8553a, 0xe6bd86][(i + k) % 4]), .9 + R() * .2), x = J(.34) + i * .07 * (k ? 1 : -1), z = J(.3); chunk(m, x, y + h, z, [.95 * r, h, .78 * r], J(1.2), c, { sq: .70 }); if (i < 2) chunk(m, x + (i ? -.8 : .85), y + h * .7, z + .45, [.40, h * .8, .38], R() * 3, tint(c, .9), { d: 1 }); y += h * 1.42; r *= .84; } });

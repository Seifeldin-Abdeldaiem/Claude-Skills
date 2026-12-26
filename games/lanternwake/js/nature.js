/* What grows and what lies about: old bent trees with low wide crowns, plumes, red lilies, small white stars, round mossy stones. */
import * as THREE from 'three';
import { Pen, PAL, pair, mixp, tone, nz, rng, clamp, lerp, ss, hypot, min, max, sin, cos, abs, pow, sqrt, PI } from './brush.js';
import { cellUV, CELL } from './tex.js';

export const LEAVES = {
  maple: [pair('#f59a4d', '#8d3f50'), pair('#fdc067', '#a9544d'), pair('#dc6640', '#6b2f4a')], gold: [pair('#f0c558', '#8f6a48'), pair('#fbdc83', '#a88152'), pair('#d79a45', '#76504a')],
  oak: [pair('#a9b45c', '#3f5f55'), pair('#cdc870', '#5a7758'), pair('#7f9a55', '#2f4c50')], sakura: [pair('#fbc5a8', '#a86a7c'), pair('#ffe0c2', '#c08a8c'), pair('#ee9f86', '#8a4f68')],
  bush: [pair('#9aac58', '#39584f'), pair('#bcc06a', '#527056'), pair('#75914f', '#2b484c')], redbush: [pair('#e5814a', '#7d3a4c'), pair('#f5a95c', '#9a4b4c'), pair('#c25a40', '#5e2a46')], azalea: [pair('#f2a088', '#97586c'), pair('#ffceb0', '#b4787c'), pair('#dd7d6c', '#7a4460')],
};
/* leaves in brushfuls round a few cushions; the light treats each cushion as one soft form */
function cushions(B, R, L, dens = 95, size = .34, wind = 1, scale = 1) {
  const p = [], n = [], u = [], c = [], a = [], ix = []; for (const [bx, by, bz, r, ry] of B) { const m = dens * r * r + 14 | 0, base = mixp(R() < .5 ? L[0] : L[1], L[2], R() * .5);
    for (let i = 0; i < m; i++) { const q = R() * 6.283, cy = R() * 2 - 1, k = sqrt(1 - cy * cy), f = .72 + R() * .34, d = [cos(q) * k, cy, sin(q) * k], P = [bx + d[0] * r * f, by + d[1] * ry * f, bz + d[2] * r * f], s = (size + R() * size * .65) * scale, N = new THREE.Vector3(d[0] * .85, d[1] + .10, d[2] * .85).normalize(), e = new THREE.Euler(R() * 6.3, R() * 6.3, R() * 6.3), X = new THREE.Vector3(1, 0, 0).applyEuler(e), Y = new THREE.Vector3(0, 1, 0).applyEuler(e), col = tone(mixp(base, cy > .1 ? L[1] : L[2], abs(cy) * .45 * R() + .05), .94 + R() * .12)[0], at = p.length / 3;
      for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { p.push(P[0] + (X.x * x + Y.x * y) * s, P[1] + (X.y * x + Y.y * y) * s, P[2] + (X.z * x + Y.z * y) * s); n.push(N.x, N.y, N.z); u.push(...cellUV(CELL.small, (x + 1) / 2, (y + 1) / 2)); c.push(...col); a.push(29, 0, (.25 + .3 * f * abs(d[0])) * wind, 1); } ix.push(at, at + 1, at + 2, at, at + 2, at + 3); } }
  const g = new THREE.BufferGeometry(), s = (k, d, w) => g.setAttribute(k, new THREE.Float32BufferAttribute(d, w)); s('position', p, 3); s('normal', n, 3); s('uv', u, 2); s('color', c, 3); s('aux', a, 4); g.setIndex(ix); g.computeBoundingSphere(); return g;
}
const bark = k => (u, v) => mixp(tone(k, .80 + .42 * nz(sin(u * 6.283) * 4 + 9, v * 5 + cos(u * 6.283) * 4)), PAL.moss, ss(.42, .05, v) * ss(.35, .75, nz(u * 6, v * 9)) * .8);
/* a tree that has leaned into the wind all its life. S: how big, sp: how wide, hi: how tall */
export function bentTree(seed, kind, { S = 1, sp = 1, hi = 1, n = 7, wood = PAL.bark } = {}) {
  const R = rng(seed * 7919 + 13), P = new Pen(), a0 = R() * 6.283, L = lerp(.7, 1.5, R()) * (R() < .5 ? -1 : 1), H = (2.7 + R() * .8) * hi, kx = cos(a0), kz = sin(a0), at = (x, y, z) => [(x * kx - z * kz) * S, y * S, (x * kz + z * kx) * S]; P.fx = [0, 0, 1, .6]; const w = bark(wood);
  const T = [[0, -.4, 0, .52], [.08, .4, .02, .33], [-.24 * L, H * .42, .06, .27], [-.02, H * .74, .1, .24], [.46 * L, H, .04, .20], [.95 * L, H * 1.26, -.08, .13], [1.2 * L, H * 1.5, -.18, .06]], tube = (q, nu, nv) => P.tube(q.map(([x, y, z, r]) => [...at(x, y, z), r * S]), w, { nu, nv, rough: .3, flute: .07, twist: 1.6 }); tube(T, 9, 15);
  for (let i = 0; i < 4; i++) { const a = i * 1.6 + R(), l = .9 + R() * .5; tube([[sin(a) * .14, .38, cos(a) * .14, .17], [sin(a) * .42, .10, cos(a) * .42, .12], [sin(a + .2) * l, -.10, cos(a + .2) * l, .05]], 5, 5); }
  const B = [[1.0 * L, H * 1.52, -.1, 1.25 * sp, .74]]; for (let i = 0; i < n; i++) { const a = i / n * 6.283 + R() * .5, d = (1.35 + R() * .95) * sp, y = H * (1.02 + R() * .42), x = .4 * L + cos(a) * d, z = sin(a) * d; B.push([x, y, z, (.92 + R() * .42) * sp, .52 + R() * .16]); if (i % 2 === 0) { const f = T[3 + (i >> 1) % 2]; tube([[f[0], f[1], f[2], .13], [lerp(f[0], x, .5), lerp(f[1], y, .3), lerp(f[2], z, .5), .085], [x, y - .1, z, .03]], 5, 6); } }
  return [P.geo(), cushions(B.map(q => { const [x, y, z] = at(q[0], q[1], q[2]); return [x, y, z, q[3] * S, q[4] * S]; }), R, LEAVES[kind], 42, .40, 1, 1)];
}
export const shrub = (seed, kind) => { const R = rng(seed * 311 + 5), B = [[0, .38, 0, .62, .44]]; for (let i = 0; i < 3; i++) { const a = i * 2.1 + R(), d = .42 + R() * .2; B.push([cos(a) * d, .26 + R() * .08, sin(a) * d, .42 + R() * .12, .32]); } const P = new Pen(); P.tube([[0, -.05, 0, .06], [.02, .3, 0, .04]], PAL.bark, { nu: 5, nv: 2 }); return [P.geo(), cushions(B, R, LEAVES[kind], 46, .24, .6)]; };

/* one blade as a flat strip that bends over */
const strip = (P, x, z, a, l, w, bend, c, sway = .5, n = 4) => P.sheet(1, n, (u, v) => [x + sin(a) * l * v * bend + (u - .5) * w * (1 - v * .9) * cos(a), l * (1.25 * v - .75 * bend * v * v), z + cos(a) * l * v * bend - (u - .5) * w * (1 - v * .9) * sin(a)], c, { nor: () => [0, 1, 0], fx: (u, v) => [v * v * sway, 0, 1, .2] });
export function plume(seed) {
  const P = new Pen(), R = rng(seed + 31); for (let k = 0; k < 3; k++) { const x = (R() - .5) * .7, z = (R() - .5) * .7, h = .85 + R() * .5, a = .9 + (R() - .5) * 1.2, b = .2 + R() * .22, T = [x + sin(a) * b, h, z + cos(a) * b]; P.tube([[x, 0, z, .009], [x + sin(a) * b * .25, h * .5, z + cos(a) * b * .25, .008], [...T, .005]], PAL.straw, { nu: 3, nv: 3, cap: false, fx: (u, v) => [v * v * .7, 0, 1, .3] });
    for (let i = 0; i < 14; i++) { const t = i / 14, A = a + (R() - .5) * 2.6, l = (.30 - .15 * t) * (.8 + R() * .5), x0 = T[0] + sin(a) * t * .16, y0 = T[1] - .05 + t * .22, z0 = T[2] + cos(a) * t * .16; P.sheet(1, 3, (u, v) => [x0 + sin(A) * l * v * .75 + (u - .5) * .030 * sin(v * 3 + .15) * cos(A), y0 + l * (.55 * v - .85 * v * v) + .05 * v, z0 + cos(A) * l * v * .75 - (u - .5) * .030 * sin(v * 3 + .15) * sin(A)], PAL.plume, { nor: () => [0, .5, .86], fx: (u, v) => [.7 + v * .35, 0, 1.5, .5] }); }
    for (let i = 0; i < 4; i++) strip(P, x, z, R() * 6.283, h * (.6 + R() * .3), .034, .55, R() < .5 ? PAL.straw : PAL.deep); } return P.geo(1);
}
export function lilies(seed, n = 6) {
  const P = new Pen(), R = rng(seed + 77); for (let k = 0; k < n; k++) { const q = R() * 6.283, d = sqrt(R()) * .62, x = cos(q) * d, z = sin(q) * d, h = .36 + R() * .20, a = R() * 6.283, tx = x + sin(a) * .05, tz = z + cos(a) * .05; P.tube([[x, 0, z, .008], [tx, h, tz, .006]], PAL.deep, { nu: 3, nv: 1, cap: false, fx: (u, v) => [v * .28, 0, .5, 0] });
    for (let i = 0; i < 7; i++) { const A = a + i * .898, l = .115 + R() * .03; P.sheet(1, 3, (u, v) => { const o = sin(v * 2.5) * l, w = (u - .5) * .034 * sin(min(1, v + .2) * 2.9); return [tx + sin(A) * o + cos(A) * w, h + .07 * sin(v * 3.6) + .035 * v, tz + cos(A) * o - sin(A) * w]; }, PAL.lily, { nor: () => [sin(A) * .3, .9, cos(A) * .3], fx: () => [.28, 0, 1, .2] }); P.sheet(1, 2, (u, v) => { const o = .16 * v, w = (u - .5) * .008; return [tx + sin(A + .4) * o + cos(A) * w, h + .03 + .13 * v * v, tz + cos(A + .4) * o - sin(A) * w]; }, PAL.lily, { nor: () => [0, 1, 0], fx: () => [.28, 0, 1, 0] }); } } return P.geo(1);
}
export function stars(seed, cols, n = 13, sp = .72) {
  const P = new Pen(), R = rng(seed + 9); for (let k = 0; k < n; k++) { const q = R() * 6.283, d = sqrt(R()) * sp, x = cos(q) * d, z = sin(q) * d, y = .24 + R() * .18, a = R() * 6.28, r = .052 + R() * .02, c = cols[R() * cols.length | 0]; if (k % 2) strip(P, x, z, a, y * 1.05, .012, .05, PAL.deep, .3, 1); for (let i = 0; i < 5; i++) { const A = a + i * 1.2566; P.sheet(1, 1, (u, v) => [x + sin(A) * r * v + cos(A) * (u - .5) * .062 * (v > .5 ? .5 : .35), y + v * .010, z + cos(A) * r * v - sin(A) * (u - .5) * .062 * (v > .5 ? .5 : .35)], c, { nor: () => [0, 1, 0], fx: () => [.25, 0, .7, .4] }); } } return P.geo(1);
}
/* broad leaves close to the ground */
export function dock(seed) { const P = new Pen(), R = rng(seed + 400); for (let i = 0; i < 9; i++) { const a = i * 2.4 + R() * .5, l = .34 + R() * .34, w = .13 + R() * .06, c = [PAL.deep, PAL.grass, LEAVES.oak[0]][R() * 3 | 0]; P.sheet(2, 3, (u, v) => [sin(a) * l * v * .8 + (u - .5) * w * sin(v * 2.7 + .25) * cos(a), l * (1.0 * v - .72 * v * v) + abs(u - .5) * .05, cos(a) * l * v * .8 - (u - .5) * w * sin(v * 2.7 + .25) * sin(a)], c, { nor: () => [sin(a) * .3, .9, cos(a) * .3], fx: (u, v) => [v * .25, 0, 1, .2] }); } return P.geo(1); }
export const sedge = seed => { const P = new Pen(), R = rng(seed + 900); for (let i = 0; i < 18; i++) strip(P, (R() - .5) * .3, (R() - .5) * .3, R() * 6.283, .5 + R() * .5, .030, .35 + R() * .35, [PAL.grass, PAL.straw, PAL.deep][R() * 3 | 0], .5, 3); return P.geo(1); };
export const boulder = (seed, moss = .7) => { const P = new Pen(); P.fx = [0, 0, .7, .3]; P.rock(0, .1, 0, [.60, .50, .56], seed, PAL.stone, moss, .60, 4); return P.geo(); };

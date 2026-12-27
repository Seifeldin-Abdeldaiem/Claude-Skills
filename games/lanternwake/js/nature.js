/* What grows and what lies about: old bent trees with low wide crowns, plumes, red lilies, small white stars, round mossy stones. */
import * as THREE from 'three';
import { Pen, PAL, pair, mixp, tone, nz, rng, clamp, lerp, ss, hypot, min, max, sin, cos, abs, pow, sqrt, PI } from './brush.js';
import { cellUV, CELL } from './tex.js';

export const LEAVES = {
  pine: [pair('#7d9a5e', '#2f5254'), pair('#aeb866', '#4b6c58'), pair('#5b8062', '#274650')],
  maple: [pair('#ee9150', '#8d3f50'), pair('#f8b86a', '#a9544d'), pair('#d8623f', '#6b2f4a')], /* the old maples by the houses, rose and plum as in the first picture */ crimson: [pair('#e08660', '#86405a'), pair('#f2ae74', '#a05258'), pair('#c96352', '#663050')], gold: [pair('#f0c558', '#8f6a48'), pair('#fbdc83', '#a88152'), pair('#d79a45', '#76504a')],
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
/* a hill pine: a bent stem and a few broad soft boughs that hang at the edge, never a cone of spikes */
export function pineTree(seed) {
  const R = rng(seed * 7717 + 3), P = new Pen(), H = 5.4 + R() * 1.8, b = (R() - .5) * 1.5, a0 = R() * 6.283, at = t => { const x = b * sin(t * 2.5) * .55 + b * t * t * .5; return [x * cos(a0), t * H, x * sin(a0)]; }, B = []; P.fx = [0, 0, 1, .5];
  P.tube([[...at(0), .36], [...at(.1), .21], [...at(.3), .16], [...at(.55), .115], [...at(.8), .07], [...at(1), .02]].map((q, i) => i ? q : [q[0], -.4, q[2], q[3]]), bark(PAL.bark), { nu: 8, nv: 12, rough: .3, flute: .06, twist: 1.2 });
  for (let i = 0; i < 4; i++) { const a = i * 1.6 + R(), l = .6 + R() * .35; P.tube([[sin(a) * .1, .3, cos(a) * .1, .12], [sin(a) * .3, .08, cos(a) * .3, .08], [sin(a) * l, -.1, cos(a) * l, .03]], bark(PAL.bark), { nu: 5, nv: 4 }); }
  for (let t = 0; t < 6; t++) { const f = t / 5, c = at(.27 + f * .68), r = lerp(1.62, .30, pow(f, .82)) * (.88 + R() * .24), n = t > 4 ? 0 : max(3, 6 - t), g0 = R() * 6.283; B.push([c[0], c[1] + .12, c[2], max(.34, r * .62), max(.22, .42 - f * .12)]);
    for (let i = 0; i < n; i++) { const g = g0 + i / n * 6.283 + (R() - .5) * .5, l = r * (.66 + R() * .36), x = c[0] + cos(g) * l, z = c[2] + sin(g) * l, y = c[1] - .10 - l * .20 + (R() - .5) * .16; B.push([x, y, z, (.42 + r * .24) * (.85 + R() * .3), .27 + R() * .07]); if (t < 3) P.tube([[c[0], c[1] + .04, c[2], .05], [lerp(c[0], x, .5), y + .12, lerp(c[2], z, .5), .035], [x, y, z, .015]], bark(PAL.bark), { nu: 5, nv: 4 }); } }
  const p = at(1); B.push([p[0], p[1] + .05, p[2], .20, .34]);
  return [P.geo(), cushions(B, R, LEAVES.pine, 40, .27, .7, 1)];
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
export function dock(seed) { const P = new Pen(), R = rng(seed + 400); /* slender tongues with a pale rib, darker towards the ground */ for (let i = 0; i < 13; i++) { const a = i * 2.4 + R() * .5, l = .32 + R() * .34, w = .075 + R() * .035, k = [PAL.deep, PAL.grass, LEAVES.oak[0]][R() * 3 | 0], c = (u, v) => tone(k, .66 + .42 * v + (abs(u - .5) < .1 ? .16 : 0)); P.sheet(2, 3, (u, v) => [sin(a) * l * v * .8 + (u - .5) * w * sin(v * 2.7 + .25) * cos(a), l * (1.0 * v - .72 * v * v) + abs(u - .5) * .05, cos(a) * l * v * .8 - (u - .5) * w * sin(v * 2.7 + .25) * sin(a)], c, { nor: () => [sin(a) * .3, .9, cos(a) * .3], fx: (u, v) => [v * .25, 0, 1, .2] }); } return P.geo(1); }
export const sedge = seed => { const P = new Pen(), R = rng(seed + 900); for (let i = 0; i < 18; i++) strip(P, (R() - .5) * .3, (R() - .5) * .3, R() * 6.283, .5 + R() * .5, .030, .35 + R() * .35, [PAL.grass, PAL.straw, PAL.deep][R() * 3 | 0], .5, 3); return P.geo(1); };
export const boulder = (seed, moss = .7) => { const P = new Pen(); P.fx = [0, 0, .7, .3]; P.rock(0, .1, 0, [.60, .50, .56], seed, PAL.stone, moss, .60, 4); return P.geo(); };
/* The old maple of the player's land, limb for limb the one of the first dusk picture: a fat leaning trunk, a crown like a cloud, one long bough with a swing on it and a paper lamp */
const paperLamp = (P, h, r, ry = r * 1.15) => { const k0 = P.fx; P.sheet(14, 10, (u, v) => { const a = -u * 6.283, k = pow(max(0, sin(v * PI)), .55), q = max(.32 * r, r * k) * (1 + .035 * sin(v * 14 * PI)); return [cos(a) * q, h + (v - .5) * 2 * ry, sin(a) * q]; }, (u, v) => { const t = abs(v - .42) * 1.7; return [[1, lerp(.86, .52, t), lerp(.52, .20, t)], [1, .7, .4]]; }, { fx: (u, v) => [0, 1.5 - abs(v - .45) * 1.1, 1, 0] }); for (const s of [-1, 1]) P.tube([[0, h + s * (ry * .93), 0, r * .42], [0, h + s * (ry * 1.08), 0, r * .40]], PAL.dark, { nu: 9, nv: 1 }); P.fx = k0; };
export function oldMaple(leaf = 'crimson') {
  const P = new Pen(), R = rng(404), w = bark(PAL.bark), limb = (L, o) => P.tube(L, w, { nu: 8, nv: L.length * 4, rough: .35, flute: .07, twist: 1.6, ...o }); P.fx = [0, 0, 1, .6];
  limb([[0, -.4, 0, .80], [.10, .45, .02, .52], [-.36, 1.5, .08, .43], [-.05, 2.7, .14, .40], [.70, 3.7, .06, .34], [1.55, 4.7, -.1, .25], [2.1, 5.8, -.25, .13]], { nu: 13, nv: 28 });
  for (const [a, l] of [[.3, 1.5], [1.5, 1.2], [2.6, 1.6], [3.9, 1.3], [5.1, 1.7]]) limb([[sin(a) * .22, .55, cos(a) * .22, .26], [sin(a) * .62, .16, cos(a) * .62, .20], [sin(a + .2) * l, -.02, cos(a + .2) * l, .11], [sin(a + .5) * l * 1.35, -.24, cos(a + .5) * l * 1.35, .05]], { nu: 7 });
  limb([[-.1, 2.6, .12, .26], [-1.1, 3.5, .3, .19], [-2.1, 4.1, .1, .13], [-3.0, 5.0, -.1, .06]]); limb([[.65, 3.65, .06, .24], [1.9, 3.95, .5, .18], [3.1, 4.0, .7, .13], [4.4, 4.3, .8, .08], [5.4, 4.9, .7, .03]], { nv: 24 }); limb([[1.0, 4.1, 0, .2], [.6, 5.4, .6, .12], [-.2, 6.4, .8, .05]]); limb([[-.3, 2.9, .1, .18], [-.7, 4.0, -1.0, .12], [-1.0, 5.0, -1.7, .05]]); limb([[1.5, 4.6, -.1, .16], [2.9, 5.3, -1.1, .10], [4.0, 5.9, -1.5, .04]]);
  /* the swing */
  P.at(4.05, 4.12, .75, .35); for (const s of [-.24, .24]) P.tube([[s, .06, 0, .013], [s * 1.02, -3.58, 0, .013]], PAL.thatch, { nu: 5, nv: 5, fx: (u, v) => [v * v * .30, 0, 1, .3] }); P.out(); P.fx = [.30, 0, 1, .4]; P.at(4.05, .52, .75, .35).block(.64, .055, .24, PAL.wood).out(); P.fx = [0, 0, 1, .4];
  P.at(2.45, 3.65, .7); P.tube([[0, .5, 0, .007], [0, -.14, 0, .007]], PAL.dark, { nu: 4, nv: 1 }); paperLamp(P, -.36, .19, .22); P.out();
  const B = [[-3.0, 5.1, 0, 1.25, .85], [-1.7, 5.9, .5, 1.45, .95], [-.2, 6.7, .4, 1.55, 1.0], [1.5, 7.1, -.2, 1.55, .95], [3.0, 6.5, -.9, 1.45, .9], [4.4, 6.0, -1.2, 1.15, .75], [5.5, 5.2, .6, 1.05, .62], [4.2, 5.1, 1.1, 1.05, .6], [2.6, 5.5, .8, 1.15, .7], [-1.2, 5.2, -1.6, 1.25, .8], [.8, 5.9, 1.3, 1.1, .7], [-3.9, 4.5, .5, .8, .5], [6.3, 4.7, .9, .6, .38], [-2.4, 4.3, 1.1, .75, .42]];
  return [P.geo(1), cushions(B, R, LEAVES[leaf], 74, .33, 1, 1)];
}
/* a crooked post, and one metre of slack rope to hang between two of them */
export function ropePost() { const P = new Pen(); P.fx = [0, 0, .6, .4]; P.tube([[0, -.2, 0, .055], [.05, .44, .03, .05], [.03, .88, -.03, .042]], (u, v) => mixp(PAL.wood, PAL.moss, ss(.35, 0, v) * .5), { nu: 7, nv: 6, rough: .5, end: PAL.earth }); return P.geo(); }
export function rope() { const P = new Pen(); P.fx = [0, 0, .6, .4]; for (const [y, s] of [[.78, .20], [.44, .24]]) P.tube([[0, y, 0, .016], [.5, y - s, 0, .015], [1, y, 0, .016]], PAL.thatch, { nu: 5, nv: 9, rough: .4 }); return P.geo(); }
/* moonbell: a few thin stems that bow, three small bells on each, a rosette of narrow leaves. The bells keep a little light of their own */
export function moonbell(seed) {
  const P = new Pen(), R = rng(seed + 12), stem = pair('#7fa05a', '#35585a'), bell = pair('#e2f3ff', '#8d93d0'), rim = pair('#bfe6ff', '#7a7cc4');
  for (let i = 0; i < 9; i++) strip(P, 0, 0, i * .72 + R() * .4, .30 + R() * .12, .030, .75, i % 2 ? PAL.deep : PAL.grass, .3, 3);
  for (let i = 0; i < 4; i++) { const a = i * 1.7 + R(), h = .46 + R() * .20, l = .20 + R() * .08, sx = sin(a), cz = cos(a), at = t => [sx * l * t * t, h * (1.35 * t - .35 * t * t * t), cz * l * t * t]; P.fx = [.25, 0, 1, .2]; P.tube([0, .35, .7, 1].map(t => [...at(t), .0075 - t * .003]), stem, { nu: 4, nv: 7, cap: false, fx: (u, v) => [v * v * .5, 0, 1, .2] });
    for (const [t, s] of [[.72, .9], [.87, 1], [1, .85]]) { const [x, y, z] = at(t), r = .034 * s, e = (t * 7 % 2 > 1 ? 1 : -1) * .022, bx = x + cz * e + sx * .012, bz = z - sx * e + cz * .012; P.sheet(10, 6, (u, v) => { const q = -u * 6.283, w = r * (v < .18 ? sqrt(v / .18) * .62 : .62 + .10 * sin((v - .18) * 3) + pow(max(0, (v - .72) / .28), 2) * .50 * (1 + .30 * cos(q * 5))); return [bx + cos(q) * w, y - .008 - v * .072 * s, bz + sin(q) * w]; }, (u, v) => mixp(bell, rim, v), { fx: (u, v) => [.5, .34, 1.3, .1] }); } }
  return P.geo(1);
}
/* two metres of old quay: boulders laid by hand, moss on their backs, a weed or two in the joints */
export function quay(seed = 0) { const g = quayOf(seed, 2); g.userData.mid = quayOf(seed, 1); g.userData.far = quayOf(seed, 0); return g; }
function quayOf(seed, det) {
  const P = new Pen(), R = rng(seed * 71 + 19); P.fx = [0, 0, .7, .3]; let x = -1.02; for (let i = 0; x < .98; i++) { const w = Math.min(.42 + R() * .30, 1.10 - x); P.rock(x + w / 2, .10 + R() * .05, (R() - .5) * .06, [w * .56, .27 + R() * .06, .27 + R() * .05], seed * 9 + i, PAL.stone, .75, .62, det); if (R() < .8 && det > 1) P.rock(x + w * .7, -.26, .10 + R() * .05, [.30 + R() * .1, .20, .24], seed * 9 + i + 50, PAL.stone, .15, .62, det - 1); x += w * .94; }
  for (let i = 0; i < [0, 0, 9][det]; i++) strip(P, -1 + R() * 2, (R() - .5) * .3, R() * 6.283, .30 + R() * .22, .022, .9, R() < .5 ? PAL.straw : PAL.deep, .35, 3); return P.geo(1);
}

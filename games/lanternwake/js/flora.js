/* Trees with real leaf-cluster cards and rounded crown normals, plus grass, ferns, reeds, rocks. */
import * as THREE from 'three';
import { MB, C, L, rng, noise, mixc, tint, lerp, clamp, smooth } from './mb.js';
import { CELL, cellUV } from './tex.js';
import { surf } from './gfx.js';
import { bentTree, shrub, plume, lilies, stars, dock, sedge, boulder } from './nature.js';
import { PAL, pair, Pen } from './brush.js';

/* one leaf card: centre p, facing n, roll, size; normal comes from the crown so lighting is soft and round */
function card(mb, p, n, up, roll, w, h, cell, nor, col, wind, ao = 1, lay = 0) {
  const N = new THREE.Vector3(...n).normalize(), U = new THREE.Vector3(...up); U.addScaledVector(N, -U.dot(N)).normalize(); if (U.lengthSq() < .1) U.set(1, 0, 0);
  U.applyAxisAngle(N, roll); const R = new THREE.Vector3().crossVectors(U, N);
  const id = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => { const [u, v] = cellUV(cell, a * .5 + .5, .5 - b * .5); return mb.vert(p[0] + R.x * a * w / 2 + U.x * b * h / 2, p[1] + R.y * a * w / 2 + U.y * b * h / 2, p[2] + R.z * a * w / 2 + U.z * b * h / 2, ...nor, u, v, col, lay, 0, wind, ao); });
  mb.ix.push(id[0], id[1], id[2], id[0], id[2], id[3]);
}
/* dark, blue and closed inside; the light colour outside; the very top a little yellow from the sun */
const shadeOf = (dark, light, g) => g < .62 ? mixc(dark, light, smooth(.05, .62, g)) : mixc(light, tint(light, 1.22), (g - .62) / .38);
function crown(mb, blobs, cell, dark, light, size, dens, R) {
  const top = Math.max(...blobs.map(b => b[1] + b[3])), bot = Math.min(...blobs.map(b => b[1] - b[3]));
  for (const [x, y, z, r] of blobs) {
    const n = Math.round(dens * r * r);
    for (let i = 0; i < n; i++) {
      const a = i * 2.39996 + R(), v = 1 - 2 * (i + .5) / n; if (v < -.75) continue;
      const s = Math.sqrt(1 - v * v), nx = Math.cos(a) * s, nz = Math.sin(a) * s, k = r * (.78 + R() * .3);
      const p = [x + nx * k, y + v * k * .82, z + nz * k];
      if (blobs.some(b => b[3] !== r && Math.hypot(p[0] - b[0], (p[1] - b[1]) / .82, p[2] - b[2]) < b[3] * .72)) continue;
      const hi = (p[1] - bot) / (top - bot), g = clamp(hi * .46 + (v * .5 + .5) * .46 + (R() - .5) * .26 - .02), sz = size * (.82 + R() * .42);
      card(mb, p, [nx + (R() - .5) * .8, v + .55 + (R() - .5) * .5, nz + (R() - .5) * .8], [0, 1, 0], R() * 6.28, sz, sz, cell, [nx * .85, v * .85 + .38, nz * .85], shadeOf(dark, light, g), .5 + g, lerp(.34, 1, smooth(0, .62, g)));
    }
  }
}
function trunk(mb, h, r, lean, R, col = 0x6b4a34, limbs = []) {
  const pts = []; for (let i = 0; i <= 7; i++) { const t = i / 7; pts.push([Math.sin(t * 2.6) * lean, t * h - .3, Math.cos(t * 2.1) * lean * .6 - lean * .6]); }
  mb.tube(pts, t => r * (1.45 - t * .95) * (t < .1 ? 1.45 : 1), C(col), L.bark, 9);
  for (let i = 0; i < 5; i++) { const a = i * 1.257 + R(); mb.tube([[Math.cos(a) * r * .6, .35, Math.sin(a) * r * .6], [Math.cos(a) * r * 1.7, .06, Math.sin(a) * r * 1.7], [Math.cos(a) * r * 3, -.2, Math.sin(a) * r * 3]], t => r * (.55 - .4 * t), C(col), L.bark, 6); }
  const e = pts[5]; for (const b of limbs) mb.tube([e, [lerp(e[0], b[0], .5), lerp(e[1], b[1], .35), lerp(e[2], b[2], .5)], [b[0], b[1], b[2]]], t => r * (.6 - .42 * t), C(col), L.bark, 6);
}
const S = {};
export function makeFlora(wood, stone) {
  const leafM = surf('leaf'), grassM = surf('grass'), cover = surf('leaf', { nocut: true });
  const out = {}, tree = (name, seed, f) => { const R = rng(seed), a = new MB(seed), b = new MB(seed); f(a, b, R); (out[name] ??= []).push([[(a.pen || a).geo(), wood], [b.geo(), leafM]]); };
  const twig = surf('leaf', { nocut: true }), put = (name, [a, b]) => (out[name] ??= []).push([[a, wood], [b, leafM]]);
  for (let s = 0; s < 3; s++) {
    put('oak', bentTree(11 + s, 'oak', { hi: 1.12, sp: 1.05 })); put('maple', bentTree(31 + s, 'maple', { sp: 1.1 })); put('gold', bentTree(51 + s, 'gold', { hi: 1.1 })); put('sakura', bentTree(71 + s, 'sakura', { hi: .94, sp: 1.12 }));
    /* firs: slim, tiers of boughs that hang a little, blue-green below and olive where the light lies */
    tree('pine', 91 + s, (a, b, R) => { const H = 5.6 + R() * 1.9, P = new Pen(), k = R() * .5 - .25; P.fx = [0, 0, 1, .5]; P.tube([[0, -.4, 0, .26], [k * .2, .5, 0, .16], [k * .6, H * .5, 0, .10], [k, H, 0, .02]], PAL.bark, { nu: 7, nv: 8, rough: .3 }); a.pen = P;
      for (let t = 0; t < 9; t++) { const f = t / 9, y = 1.15 + f * (H - 1.2), r = (1.62 * Math.pow(1 - f, .85) + .16) * (.9 + R() * .2), n = Math.round(12 - f * 6), cx = k * y / H; for (let i = 0; i < n; i++) { const g = i / n * 6.283 + t * 1.3 + R() * .35, nx = Math.cos(g), nz = Math.sin(g), l = r * (.85 + R() * .3), c = mixc([.36, .54, .43], [.66, .70, .42], clamp(f * .55 + R() * .5));
        card(b, [cx + nx * l * .52, y - .12 - l * .12, nz * l * .52], [nx * .62, 1, nz * .62], [-nx, .42, -nz], 0, .62 * (1 - f * .3), l * 1.0 + .25, CELL.pine, [nx * .72, .66, nz * .72], c, .25 + f * .4, 1, 29); } }
      for (const q of [0, 1.571]) card(b, [k, H + .05, 0], [Math.cos(q), .1, Math.sin(q)], [0, 1, 0], 0, .42, 1.0, CELL.pine, [0, 1, 0], [.60, .68, .44], .7, 1, 29); });
    tree('bamboo', 111 + s, (a, b, R) => { for (let i = 0; i < 5; i++) { const x = (R() - .5) * 1.5, z = (R() - .5) * 1.5, h = 6 + R() * 3, lx = (R() - .5) * 1.6, lz = (R() - .5) * 1.6, pts = []; for (let k = 0; k <= 8; k++) { const t = k / 8; pts.push([x + lx * t * t, t * h - .2, z + lz * t * t]); }
      a.tube(pts, t => .085 * (1.1 - t * .6), mixc(C(0x5c7a34), C(0x9aa84e), R()), L.plain, 7); for (let k = 1; k < 9; k++) { const p = pts[Math.min(8, k)]; a.cyl(p[0], p[1] - .02, p[2], .1 - k * .005, .1 - k * .005, .045, C(0xb8b070), L.plain, { seg: 7 }); }
      for (let k = 0; k < 13; k++) { const t = .42 + R() * .6, g = R() * 6.28, nx = Math.cos(g), nz = Math.sin(g); card(b, [x + lx * t * t + nx * .5, t * h, z + lz * t * t + nz * .5], [nx, .7, nz], [0, 1, 0], (R() - .5) * .8, 1.15, 1.15, CELL.bamboo, [nx * .6, .8, nz * .6], mixc(C(0x2c4a1c), C(0xa3bf52), clamp(t - .3 + R() * .3)), 1, lerp(.55, 1, t)); } } });
    put('bush', shrub(131 + s, 'bush')); put('redbush', shrub(141 + s, 'redbush')); put('azalea', shrub(151 + s, 'azalea'));
    /* undergrowth: silver plumes, broad leaves, sedge */
    (out.fern ??= []).push([[s === 0 ? plume(161) : s === 1 ? dock(161) : sedge(161), twig]]);
  }
  /* what hangs over the edge of a cliff: strands of leaves, long and short */
  for (let s = 0; s < 2; s++) tree('vine', 171 + s, (a, b, R) => { a.ball(0, 0, 0, .04, .04, .04, 0x3a2a1c, L.bark, { n: 3, seg: 4 }); for (let i = 0; i < 9; i++) { const x = (i - 4) * .26 + (R() - .5) * .16, l = .5 + R() * (i % 3 ? .7 : 1.5), n = Math.ceil(l / .24); for (let k = 0; k <= n; k++) { const f = k / n, y = .12 - f * l, z = .10 + Math.sin(f * 2.4) * .10 + (R() - .5) * .08; card(b, [x + (R() - .5) * .12, y, z], [(R() - .5) * .8, .35, 1], [0, 1, 0], R() * 6.28, lerp(.44, .26, f), lerp(.44, .26, f), CELL.ivy, [(R() - .5) * .5, .55, .75], mixc(C(0x1c5a2c), C([0x8fc844, 0xb8c848][s]), clamp(1 - f * .7 + (R() - .5) * .4)), .2 + f * .8, lerp(1, .7, f)); } } });
  /* grass tuft, blades with curved tips */
  const blade = (mb, x, z, a, h, w, bend, c0, c1) => { const dx = Math.cos(a), dz = Math.sin(a); let p = null; for (let k = 0; k <= 3; k++) { const f = k / 3, ww = w * (1 - f * f), y = h * f * (1 - f * .15), o = bend * f * f, cl = mixc(c0, c1, f); const id = [-1, 1].map(q => mb.vert(x + dx * o - dz * ww * q, y, z + dz * o + dx * ww * q, dx * .25, 1, dz * .25, 0, 0, cl, 0, 0, f * f * 1.1, lerp(.55, 1.08, f))); if (p) mb.ix.push(p[0], p[1], id[0], p[1], id[1], id[0]); p = id; } };
  const tuft1 = (seed, n, h, sp, c0, c1, w) => { const m = new MB(seed), R = rng(seed); for (let i = 0; i < n; i++) { const a = R() * 6.28, d = Math.sqrt(R()) * sp; blade(m, Math.cos(a) * d, Math.sin(a) * d, a + (R() - .5), h * (.55 + R() * .75), w * (.8 + R() * .5), .08 + R() * .26, c0, mixc(c1, tint(c1, 1.5), R() * .5)); } return m.geo(); };
  /* near: many fine blades. Further off fewer and wider ones with fewer bends: five triangles a blade, then three, then one */
  const tuft = (seed, n, h, sp, c0, c1, w = .022) => { const g = tuft1(seed, n, h, sp, c0, c1, w); g.userData.blades = [[[0, 1, 4, 1, 5, 4, 4, 5, 6], .84, 1.12], [[0, 1, 6], .34, 2.9]].map(([t, q, k]) => { const c = Math.max(4, Math.round(n * q)), f = tuft1(seed, c, h, sp, c0, c1, w * k), ix = []; for (let b = 0; b < c; b++) for (const i of t) ix.push(b * 8 + i); f.setIndex(ix); return f; }); return g; };
  out.grass = [[[tuft(1, 25, .36, .40, C(0x123a14), C(0x6fa02a), .0112), grassM]], [[tuft(2, 22, .56, .36, C(0x123a14), C(0x8fae34), .0108), grassM]]];
  out.reed = [[[tuft(3, 12, 1.5, .3, C(0x24351a), C(0x8f9c4c), .028), grassM]]];
  const rice = new MB(4), RR = rng(4); for (let i = 0; i < 26; i++) { const a = RR() * 6.28, d = Math.sqrt(RR()) * .42; blade(rice, Math.cos(a) * d, Math.sin(a) * d, a, .7 + RR() * .25, .026, .22, C(0x4a5a1c), C(0xe0bb4e)); }
  out.rice = [[[rice.geo(), grassM]]];
  /* red lilies stand in clumps; small stars, white and yellow, lie scattered between them */
  out.flower = [[[stars(7, [PAL.cream, PAL.cream, pair('#e9cdf0', '#8f78a8')]), cover]], [[stars(8, [pair('#ffd873', '#a87a5c'), PAL.cream, pair('#ffb58a', '#a8646c')]), cover]], [[lilies(3), cover]]];
  const lily = new MB(9), LR = rng(9); for (let i = 0; i < 6; i++) { const s = .5 + LR() * .5; card(lily, [(LR() - .5) * 2.6, .04 + i * .004, (LR() - .5) * 2.6], [0, 1, 0], [1, 0, 0], LR() * 6.28, s, s, CELL.lily, [0, 1, 0], mixc(C(0x2c5a34), C(0x5f8a3a), LR()), 0); }
  out.lily = [[[lily.geo(), cover]]];
  /* glowing herb: moon-bell */
  const hb = new MB(12), hw = new MB(12), HR = rng(12); for (let i = 0; i < 6; i++) { const a = i / 6 * 6.28 + HR(), d = .16 + HR() * .16, h = .4 + HR() * .3, x = Math.cos(a) * d, z = Math.sin(a) * d; blade(hb, x * .4, z * .4, a, .34, .06, .25, C(0x1d4030), C(0x4e9a5c)); hw.tube([[x * .3, 0, z * .3], [x * .7, h * .7, z * .7], [x, h, z], [x * 1.3, h - .05, z * 1.3]], .012, C(0x4e8a5c), L.plain, 4); hw.lathe(x * 1.3, h - .2, z * 1.3, [[.075, 0], [.06, .05], [.035, .12], [.0, .15]], 7, C(0x9dffe0), L.plain, { e: 2.6 }); }
  const herbM = stone; out.herb = [[[hw.geo(), herbM], [hb.geo(), grassM]]];
  /* chiselled rocks */
  const rockM = stone; out.rock = [];
  for (let s = 0; s < 5; s++) out.rock.push([[boulder(200 + s, s < 3 ? .8 : .3), rockM]]);
  out.mats = { leafM, wood, grassM, rockM, herbM, cover };
  return out;
}
export function rockGeo(seed, o = {}) {
  const R = rng(seed), g = new THREE.IcosahedronGeometry(1, o.detail || 4), p = g.attributes.position, pl = [];
  for (let i = 0; i < 15; i++) { const v = new THREE.Vector3(R() - .5, R() * .9 - .25, R() - .5).normalize(); pl.push([v, .62 + R() * .3]); }
  const v = new THREE.Vector3(), mb = new MB(seed), P = [];
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); for (const [n, d] of pl) { const e = v.dot(n) - d; if (e > 0) v.addScaledVector(n, -e * .94); } const k = 1 + (noise(v.x * 3 + v.y * 2.1 + seed, v.z * 3 - v.y * 1.7) - .5) * .13; P.push(v.clone().multiplyScalar(k)); }
  const acc = new Map(), key = q => `${Math.round(q.x * 200)},${Math.round(q.y * 200)},${Math.round(q.z * 200)}`, a = new THREE.Vector3(), b = new THREE.Vector3(), fn = [];
  for (let i = 0; i < P.length; i += 3) { a.subVectors(P[i + 1], P[i]); b.subVectors(P[i + 2], P[i]); const n = new THREE.Vector3().crossVectors(a, b).normalize(); fn.push(n); for (let k = 0; k < 3; k++) { const q = key(P[i + k]); if (!acc.has(q)) acc.set(q, []); acc.get(q).push(n); } }
  const col = C(o.col || 0x8d8f99);
  for (let i = 0; i < P.length; i += 3) { const n0 = fn[i / 3], ax = Math.abs(n0.x), ay = Math.abs(n0.y), az = Math.abs(n0.z), id = [];
    for (let k = 0; k < 3; k++) { const q = P[i + k], n = new THREE.Vector3(); for (const m of acc.get(key(q))) if (m.dot(n0) > .82) n.add(m); n.normalize(); const uv = ay > ax && ay > az ? [q.x, q.z] : ax > az ? [q.z, q.y] : [q.x, q.y]; id.push(mb.vert(q.x, q.y, q.z, n.x, n.y, n.z, uv[0] * 1.3 + seed, uv[1] * 1.3, col, L.rock, 0, 0, clamp(.45 + (q.y + .5) * .7, .4, 1))); } mb.ix.push(...id); }
  return mb.geo();
}

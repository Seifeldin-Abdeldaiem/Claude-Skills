/* Trees with real leaf-cluster cards and rounded crown normals, plus grass, ferns, reeds, rocks. */
import * as THREE from 'three';
import { MB, C, L, rng, noise, mixc, tint, lerp, clamp, smooth } from './mb.js';
import { CELL, cellUV } from './tex.js';
import { surf } from './gfx.js';

/* one leaf card: centre p, facing n, roll, size; normal comes from the crown so lighting is soft and round */
function card(mb, p, n, up, roll, w, h, cell, nor, col, wind, ao = 1) {
  const N = new THREE.Vector3(...n).normalize(), U = new THREE.Vector3(...up); U.addScaledVector(N, -U.dot(N)).normalize(); if (U.lengthSq() < .1) U.set(1, 0, 0);
  U.applyAxisAngle(N, roll); const R = new THREE.Vector3().crossVectors(U, N);
  const id = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => { const [u, v] = cellUV(cell, a * .5 + .5, .5 - b * .5); return mb.vert(p[0] + R.x * a * w / 2 + U.x * b * h / 2, p[1] + R.y * a * w / 2 + U.y * b * h / 2, p[2] + R.z * a * w / 2 + U.z * b * h / 2, ...nor, u, v, col, 0, 0, wind, ao); });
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
  const out = {}, tree = (name, seed, f) => { const R = rng(seed), a = new MB(seed), b = new MB(seed); f(a, b, R); (out[name] ??= []).push([[a.geo(), wood], [b.geo(), leafM]]); };
  const round = (name, seed, cell, dark, light, o = {}) => tree(name, seed, (a, b, R) => {
    const H = (o.h || 3.4) + R(), n = 5 + (R() * 3 | 0), bl = [[0, H + .7, 0, 1.55 * (o.w || 1)]];
    for (let i = 0; i < n; i++) { const t = i / n * 6.28 + R() * .6, d = (1.15 + R() * .6) * (o.w || 1); bl.push([Math.cos(t) * d, H - .5 + R() * 1.3, Math.sin(t) * d, (.95 + R() * .4) * (o.w || 1)]); }
    trunk(a, H, .24, .35 * (R() - .5) + (o.lean || 0), R, o.bark, bl.slice(1)); crown(b, bl, cell, C(dark), C(light), o.size || 1.0, o.dens || 34, R);
  });
  for (let s = 0; s < 3; s++) {
    round('oak', 11 + s, CELL.broad, 0x0d3a2c, 0x8db42c, { size: 1.42, dens: 25 });
    round('maple', 31 + s, CELL.small, 0x8a1a22, 0xff6e30, { size: 1.12, h: 2.9, dens: 32 });
    round('gold', 51 + s, CELL.broad, 0x14402a, 0xc2c630, { size: 1.24, h: 3.6, dens: 28 });
    round('sakura', 71 + s, CELL.blossom, 0x8a2f58, 0xffb2c0, { size: 1.0, h: 2.7, w: 1.12, bark: 0x4a3230 });
    tree('pine', 91 + s, (a, b, R) => {
      const H = 6.2 + R() * 1.6; trunk(a, H * .8, .22, .1, R, 0x5a4032);
      for (let t = 0; t < 8; t++) { const f = t / 8, y = 1.5 + f * (H - 1.3), r = 2.15 * (1 - f) + .25, n = Math.round(11 - f * 6); for (let i = 0; i < n; i++) { const g = i / n * 6.28 + t * 1.1 + R() * .3, w = 1.15 * (1 - f * .35), nx = Math.cos(g), nz = Math.sin(g), v = clamp(f * .7 + R() * .4);
        card(b, [nx * r * .62, y - .25, nz * r * .62], [nx * .75, 1, nz * .75], [-nx, .5, -nz], 0, w * 1.15, r * .9 + .65, CELL.pine, [nx * .7, .75, nz * .7], mixc(C(0x1a6a74), C(0x66c8a0), v), .3 + f * .5, lerp(.92, 1.22, v)); } }
      card(b, [0, H + .1, 0], [1, .2, 0], [0, 1, 0], 0, .7, 1.2, CELL.pine, [0, 1, 0], C(0x4f8f78), .8); card(b, [0, H + .1, 0], [0, .2, 1], [0, 1, 0], 0, .7, 1.2, CELL.pine, [0, 1, 0], C(0x4f8f78), .8);
    });
    tree('bamboo', 111 + s, (a, b, R) => { for (let i = 0; i < 5; i++) { const x = (R() - .5) * 1.5, z = (R() - .5) * 1.5, h = 6 + R() * 3, lx = (R() - .5) * 1.6, lz = (R() - .5) * 1.6, pts = []; for (let k = 0; k <= 8; k++) { const t = k / 8; pts.push([x + lx * t * t, t * h - .2, z + lz * t * t]); }
      a.tube(pts, t => .085 * (1.1 - t * .6), mixc(C(0x5c7a34), C(0x9aa84e), R()), L.plain, 7); for (let k = 1; k < 9; k++) { const p = pts[Math.min(8, k)]; a.cyl(p[0], p[1] - .02, p[2], .1 - k * .005, .1 - k * .005, .045, C(0xb8b070), L.plain, { seg: 7 }); }
      for (let k = 0; k < 13; k++) { const t = .42 + R() * .6, g = R() * 6.28, nx = Math.cos(g), nz = Math.sin(g); card(b, [x + lx * t * t + nx * .5, t * h, z + lz * t * t + nz * .5], [nx, .7, nz], [0, 1, 0], (R() - .5) * .8, 1.15, 1.15, CELL.bamboo, [nx * .6, .8, nz * .6], mixc(C(0x2c4a1c), C(0xa3bf52), clamp(t - .3 + R() * .3)), 1, lerp(.55, 1, t)); } } });
    const low = (name, seed, cell, dark, light, sz, extra) => tree(name, seed, (a, b, R) => { a.ball(0, .1, 0, .1, .1, .1, 0x3a2a1c, L.bark, { n: 3, seg: 5 }); crown(b, [[0, .42, 0, .62], [.45, .32, .2, .45], [-.3, .34, .35, .42]], cell, C(dark), C(light), sz, extra === undefined ? 40 : 30, R); if (extra > 0) for (let i = 0; i < 16; i++) { const g = i * 2.4, v = .25 + R() * .7, q = Math.sqrt(1 - v * v); card(b, [Math.cos(g) * q * .82, .42 + v * .56, Math.sin(g) * q * .78], [Math.cos(g) * q, v + .4, Math.sin(g) * q], [0, 1, 0], R() * 6, .17, .17, CELL.head, [Math.cos(g) * q, v + .3, Math.sin(g) * q], C(extra === 1 ? 0xfff6ea : 0xffc9dc), 1); } });
    low('bush', 131 + s, CELL.broad, 0x0f3a24, [0x7fb02c, 0xa0b830, 0x4f9a3c][s], .74, s); low('redbush', 141 + s, CELL.small, 0x3a0f14, 0xc2432f, .6); low('azalea', 151 + s, CELL.blossom, 0x8c2c44, 0xf59aa8, .6);
    /* undergrowth in three sorts: a fern, a plant with broad ribbed leaves, and a low one with flower spikes */
    tree('fern', 161 + s, (a, b, R) => { a.ball(0, .02, 0, .05, .05, .05, 0x3a2a1c, L.bark, { n: 3, seg: 5 });
      const fan = (n, len, wide, cell, arch, rise, c0, c1, c2, turn = 0, steps = 4) => { for (let i = 0; i < n; i++) { const g = i / n * 6.28 + R() * .45 + turn, l = len * (.82 + R() * .36), nx = Math.cos(g), nz = Math.sin(g), c = mixc(C(c1), C(c2), R()), tw = (R() - .5) * .5; let pr = null;
        for (let k = 0; k <= steps; k++) { const f = k / steps, y = .05 + Math.sin(f * arch) * rise * (.85 + tw * .3), d = f * l, sx = -nz * wide, sz = nx * wide, cl = mixc(C(c0), c, smooth(0, .8, f)), ids = [-1, 1].map(q => { const [u, v] = cellUV(cell, f, q * .5 + .5); return b.vert(nx * d + sx * q, y + q * wide * tw * f - .03, nz * d + sz * q, nx * .45 - nz * q * .25, .9, nz * .45 + nx * q * .25, u, v, cl, 0, 0, f * .7, lerp(.42, 1, f)); }); if (pr) b.ix.push(pr[0], pr[1], ids[0], pr[1], ids[1], ids[0]); pr = ids; } } };
      if (s === 0) { fan(9, 1.12, .25, CELL.fern, 2.2, .62, 0x0f4426, 0x3f9a2c, 0x9ccc3a); fan(5, .62, .18, CELL.fern, 1.7, .72, 0x145a2c, 0x7fc238, 0xb4d848, .4, 3); }
      else if (s === 1) { fan(8, .78, .20, CELL.single, 2.1, .42, 0x0e4a38, 0x2f9a5a, 0x5cb848, 0, 3); fan(5, .54, .16, CELL.single, 1.5, .62, 0x14583a, 0x74c050, 0xa8d850, .5, 3); }
      else { for (let i = 0; i < 9; i++) { const g = i * 2.4, d = Math.sqrt(i / 9) * .5; card(b, [Math.cos(g) * d, .16 + R() * .16 - d * .1, Math.sin(g) * d], [Math.cos(g) * .5, 1, Math.sin(g) * .5], [1, 0, 0], R() * 6, .56, .56, CELL.ivy, [Math.cos(g) * .4, .9, Math.sin(g) * .4], mixc(C(0x1c6a3a), C(0x8fc844), R()), .3, .9); }
        for (let i = 0; i < 5; i++) { const g = i * 1.257 + R(), d = .10 + R() * .26, h = .52 + R() * .34, x = Math.cos(g) * d, z = Math.sin(g) * d, q = C([0xf6f2ff, 0xb48cff, 0xff9cc8][(i + (R() * 1.4 | 0)) % 3]); card(b, [x, .18 + h / 2, z], [Math.cos(g * 3), .12, Math.sin(g * 3)], [0, 1, 0], (R() - .5) * .3, .30, h, CELL.spire, [Math.cos(g) * .4, .8, Math.sin(g) * .4], q, 1); } } });
  }
  /* what hangs over the edge of a cliff: strands of leaves, long and short */
  for (let s = 0; s < 2; s++) tree('vine', 171 + s, (a, b, R) => { a.ball(0, 0, 0, .04, .04, .04, 0x3a2a1c, L.bark, { n: 3, seg: 4 }); for (let i = 0; i < 9; i++) { const x = (i - 4) * .26 + (R() - .5) * .16, l = .5 + R() * (i % 3 ? .7 : 1.5), n = Math.ceil(l / .24); for (let k = 0; k <= n; k++) { const f = k / n, y = .12 - f * l, z = .10 + Math.sin(f * 2.4) * .10 + (R() - .5) * .08; card(b, [x + (R() - .5) * .12, y, z], [(R() - .5) * .8, .35, 1], [0, 1, 0], R() * 6.28, lerp(.44, .26, f), lerp(.44, .26, f), CELL.ivy, [(R() - .5) * .5, .55, .75], mixc(C(0x1c5a2c), C([0x8fc844, 0xb8c848][s]), clamp(1 - f * .7 + (R() - .5) * .4)), .2 + f * .8, lerp(1, .7, f)); } } });
  /* grass tuft, blades with curved tips */
  const blade = (mb, x, z, a, h, w, bend, c0, c1) => { const dx = Math.cos(a), dz = Math.sin(a); let p = null; for (let k = 0; k <= 3; k++) { const f = k / 3, ww = w * (1 - f * f), y = h * f * (1 - f * .15), o = bend * f * f, cl = mixc(c0, c1, f); const id = [-1, 1].map(q => mb.vert(x + dx * o - dz * ww * q, y, z + dz * o + dx * ww * q, dx * .25, 1, dz * .25, 0, 0, cl, 0, 0, f * f * 1.1, lerp(.55, 1.08, f))); if (p) mb.ix.push(p[0], p[1], id[0], p[1], id[1], id[0]); p = id; } };
  const tuft = (seed, n, h, sp, c0, c1, w = .022) => { const m = new MB(seed), R = rng(seed); for (let i = 0; i < n; i++) { const a = R() * 6.28, d = Math.sqrt(R()) * sp; blade(m, Math.cos(a) * d, Math.sin(a) * d, a + (R() - .5), h * (.6 + R() * .6), w * (.8 + R() * .5), .1 + R() * .22, c0, mixc(c1, tint(c1, 1.5), R() * .5)); } const g = m.geo();
    /* the same blades with fewer bends, for further off: three triangles each, then one */
    g.userData.blades = [[0, 1, 4, 1, 5, 4, 4, 5, 6], [0, 1, 6]].map(t => { const f = new THREE.BufferGeometry(); for (const k in g.attributes) f.setAttribute(k, g.attributes[k]); const ix = []; for (let b = 0; b < n; b++) for (const i of t) ix.push(b * 8 + i); f.setIndex(ix); f.boundingSphere = g.boundingSphere; return f; }); return g; };
  out.grass = [[[tuft(1, 15, .30, .36, C(0x123a14), C(0x6fa02a), .030), grassM]], [[tuft(2, 13, .48, .32, C(0x123a14), C(0x8fae34), .028), grassM]]];
  out.reed = [[[tuft(3, 12, 1.5, .3, C(0x24351a), C(0x8f9c4c), .028), grassM]]];
  const rice = new MB(4), RR = rng(4); for (let i = 0; i < 26; i++) { const a = RR() * 6.28, d = Math.sqrt(RR()) * .42; blade(rice, Math.cos(a) * d, Math.sin(a) * d, a, .7 + RR() * .25, .026, .22, C(0x4a5a1c), C(0xe0bb4e)); }
  out.rice = [[[rice.geo(), grassM]]];
  /* a drift of flowers: many heads on thin stalks over a low mat of leaves */
  const fl = (cols, seed, n, sp) => { const m = new MB(seed), R = rng(seed); for (let i = 0; i < 7; i++) { const g = i * 2.4, d = Math.sqrt((i + .3) / 7) * sp * .9; card(m, [Math.cos(g) * d, .07 + R() * .06, Math.sin(g) * d], [(R() - .5) * .5, 1, (R() - .5) * .5], [1, 0, 0], R() * 6, .50, .50, CELL.ivy, [0, 1, 0], mixc(C(0x1c6a30), C(0x7fb83a), R()), .15, .85); }
    for (let i = 0; i < n; i++) { const g = i * 2.4 + R() * .5, d = Math.sqrt((i + .5) / n) * sp * (.8 + R() * .3), h = .20 + R() * .24, z = .13 + R() * .085, x = Math.cos(g) * d, q = Math.sin(g) * d, c = tint(C(cols[(R() * cols.length) | 0]), .92 + R() * .16); card(m, [x, h, q], [(R() - .5) * .7, 1, (R() - .5) * .7 + .25], [0, 0, 1], R() * 6, z, z, CELL.head, [0, 1, .1], c, .7); if (i % 2) card(m, [x, h * .5, q], [Math.cos(g), 0, Math.sin(g)], [0, 1, 0], 0, .035, h, CELL.single, [0, 1, 0], C(0x3c7a2c), .35, .8); } return m.geo(); };
  out.flower = [[[fl([0xffffff, 0xfff4dc, 0xd9b8ff, 0xa98cff], 7, 17, .72), cover]], [[fl([0xffe45a, 0xffc23a, 0xff8a7a, 0xffffff], 8, 15, .66), cover]]];
  const lily = new MB(9), LR = rng(9); for (let i = 0; i < 6; i++) { const s = .5 + LR() * .5; card(lily, [(LR() - .5) * 2.6, .04 + i * .004, (LR() - .5) * 2.6], [0, 1, 0], [1, 0, 0], LR() * 6.28, s, s, CELL.lily, [0, 1, 0], mixc(C(0x2c5a34), C(0x5f8a3a), LR()), 0); }
  out.lily = [[[lily.geo(), cover]]];
  /* glowing herb: moon-bell */
  const hb = new MB(12), hw = new MB(12), HR = rng(12); for (let i = 0; i < 6; i++) { const a = i / 6 * 6.28 + HR(), d = .16 + HR() * .16, h = .4 + HR() * .3, x = Math.cos(a) * d, z = Math.sin(a) * d; blade(hb, x * .4, z * .4, a, .34, .06, .25, C(0x1d4030), C(0x4e9a5c)); hw.tube([[x * .3, 0, z * .3], [x * .7, h * .7, z * .7], [x, h, z], [x * 1.3, h - .05, z * 1.3]], .012, C(0x4e8a5c), L.plain, 4); hw.lathe(x * 1.3, h - .2, z * 1.3, [[.075, 0], [.06, .05], [.035, .12], [.0, .15]], 7, C(0x9dffe0), L.plain, { e: 2.6 }); }
  const herbM = stone; out.herb = [[[hw.geo(), herbM], [hb.geo(), grassM]]];
  /* chiselled rocks */
  const rockM = stone; out.rock = [];
  for (let s = 0; s < 5; s++) out.rock.push([[rockGeo(200 + s), rockM]]);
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

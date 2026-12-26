/* Signposts you can trust. The roads of ground.js and lands.js become one graph; wherever three ways meet, and at the city's gates, stands a post whose boards point along the road
   itself and name the nearest places you really reach that way. Each post is built when somebody first comes near, one mesh with one sheet of painted names for all of them. */
import { write, wide } from './letters.js';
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

/* ---- the painted boards ---- old planks, letters by hand, a small picture of the place in front */
const ROW = 98, COLS = 2, WIDE = 512, WOOD = ['#c9965f', '#bf8a5a', '#d0a069', '#b98a62'], INK = '#43241f', RED = '#b5362c', LEAF = '#5d7440', BLUE = '#3c5a86';
let sheet = null, names = [];
/* small pictures in a square of 100, middle at 0,0 */
const oval = (g, x, y, a, b, r, c) => { g.fillStyle = c; g.beginPath(); g.ellipse(x, y, a, b, r, 0, 7); g.fill(); }, line = (g, P, w, c) => { g.strokeStyle = c; g.lineWidth = w; g.lineCap = g.lineJoin = 'round'; g.beginPath(); P.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.stroke(); }, fill = (g, P, c) => { g.fillStyle = c; g.beginPath(); P.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.fill(); };
const PIC = {
  lamp: g => { line(g, [[-12, -40], [12, -40]], 8, INK); oval(g, 0, 0, 27, 32, 0, RED); for (const y of [-14, 0, 14]) line(g, [[-23, y], [23, y]], 3, '#e8b45c'); line(g, [[-11, 38], [11, 38]], 8, INK); line(g, [[0, 40], [0, 50]], 4, INK); },
  house: g => { fill(g, [[-44, -4], [0, -42], [44, -4], [36, -4], [0, -22], [-36, -4]], RED); line(g, [[-27, 0], [-27, 36], [27, 36], [27, 0]], 8, INK); fill(g, [[-8, 36], [-8, 10], [8, 10], [8, 36]], INK); },
  rice: g => { line(g, [[-14, 44], [-4, 8], [14, -26]], 6, LEAF); for (let i = 0; i < 5; i++) { oval(g, 1 + i * 5, 4 - i * 11, 12, 6, -.35, '#a8641e'); oval(g, -12 + i * 6, -4 - i * 10, 12, 6, -1.7, '#a8641e'); } line(g, [[-10, 26], [-32, 6]], 6, LEAF); },
  leaf: g => { const P = []; for (let i = 0; i < 22; i++) { const a = -1.571 + i / 22 * 6.283, f = Math.abs(Math.cos((a + 1.571) * 2.5)), r = 15 + 29 * f * f; P.push([Math.cos(a) * r, Math.sin(a) * r - 4]); } fill(g, P, RED); line(g, [[0, 0], [6, 46]], 6, INK); },
  wave: g => { for (const [y, k] of [[-18, 1], [6, 1], [30, 1]]) line(g, Array.from({ length: 17 }, (_, i) => [-42 + i * 5.2, y - Math.abs(Math.sin(i / 16 * 3 * 3.1416)) * 14 * k]), 8, BLUE); },
  gate: g => { line(g, [[-44, -32], [0, -27], [44, -32]], 11, RED); line(g, [[-34, -8], [34, -8]], 8, RED); line(g, [[-24, -28], [-28, 42]], 9, RED); line(g, [[24, -28], [28, 42]], 9, RED); },
  hill: g => { fill(g, [[-46, 34], [-12, -34], [6, -4], [18, -22], [46, 34]], BLUE); fill(g, [[-22, -14], [-12, -34], [0, -14], [-8, -8], [-14, -14]], '#f3e6cc'); },
  tree: g => { line(g, [[0, 44], [0, 6]], 10, INK); fill(g, [[0, -46], [28, -8], [14, -8], [34, 24], [-34, 24], [-14, -8], [-28, -8]], LEAF); },
  cave: g => { fill(g, Array.from({ length: 15 }, (_, i) => { const a = Math.PI + i / 14 * Math.PI; return [Math.cos(a) * 40, 36 + Math.sin(a) * 72]; }), INK); oval(g, -11, 4, 5, 8, 0, '#e8b45c'); oval(g, 11, 4, 5, 8, 0, '#e8b45c'); },
};
const PLACE = [[/city|lantern|lamp/i, 'lamp'], [/land|home|village|town/i, 'house'], [/rice|paddy|field|plain|reed|mill/i, 'rice'], [/maple|copper|leaf/i, 'leaf'], [/harbo|coast|lake|isle|sea|water|bay|spring|fall|mere/i, 'wave'], [/shrine|temple/i, 'gate'], [/snow|peak|mount|step|pass|cliff/i, 'hill'], [/hollow|cave|deep/i, 'cave'], [/./, 'tree']], picOf = n => /rice|reed/i.test(n) ? 'rice' : /copper|maple/i.test(n) ? 'leaf' : PLACE.find(p => p[0].test(n))[1];
function paint() {
  const c = sheet.image, g = c.getContext('2d'); names.forEach((n, i) => {
    let q = i * 131 + 17; const R = () => (q = q * 16807 % 2147483647) / 2147483647, x = i % COLS * WIDE, y = (i / COLS | 0) * ROW, H = ROW; g.save(); g.beginPath(); g.rect(x, y, WIDE, H); g.clip(); g.fillStyle = WOOD[i % 4]; g.fillRect(x, y, WIDE, H);
    /* grain that flows round a knot, lighter where hands and rain have been */
    const kx = x + 60 + R() * 380, ky = y + H * (.3 + R() * .4); for (let k = 0; k < 17; k++) { const y0 = y + 3 + k * H / 16 + R() * 3; g.globalAlpha = .10 + R() * .16; line(g, Array.from({ length: 33 }, (_, j) => { const u = x - 6 + j * 16.5, d = u - kx, e = y0 - ky; return [u, y0 + Math.sin(u * .013 + i * 2) * 3 + Math.sign(e || 1) * 13 * Math.exp(-d * d / 1500 - e * e / 700)]; }), 1.2 + R() * 2.6, k % 3 ? '#7d4a30' : '#f0cf98'); }
    g.globalAlpha = .55; oval(g, kx, ky, 7, 4.5, 0, '#7a4630'); g.globalAlpha = .32; line(g, [[x, y + 2], [x + WIDE, y + 2]], 7, '#f8dfae'); g.globalAlpha = .34; line(g, [[x, y + H - 2], [x + WIDE, y + H - 2]], 9, '#5c3028'); g.globalAlpha = 1;
    const h0 = 47; let h = h0; while (wide(n, h) > WIDE - 128 && h > 26) h--; const w = wide(n, h), px = 78, x0 = x + (WIDE - w - px) / 2, base = y + H / 2 + h * .46;
    for (const [dy, col, a] of [[2.6, '#f7deb0', .55], [0, INK, 1]]) { g.globalAlpha = a; write(g, n, x0 + px, base + dy, h, { col, seed: i + 3, w: .076 }); } g.globalAlpha = 1;
    g.save(); g.translate(x0 + 30, y + H / 2); g.rotate((R() - .5) * .12); g.scale(.66, .66); PIC[picOf(n)](g); g.restore();
    /* a little paint has gone */
    g.globalAlpha = .30; for (let k = 0; k < 26; k++) oval(g, x + R() * WIDE, y + R() * H, 1 + R() * 5, .6 + R() * 1.1, 0, WOOD[i % 4]); g.restore();
  }); sheet.needsUpdate = true;
}
export function initSigns(scene, list, hAt) {
  names = [...new Set(list.flatMap(s => s.arms.map(a => a[0])))]; const c = document.createElement('canvas'); c.width = WIDE * COLS; c.height = ROW * Math.ceil(names.length / COLS); sheet = new THREE.CanvasTexture(c); sheet.colorSpace = THREE.SRGBColorSpace; sheet.anisotropy = 8; let drawn = 0; const wood = surf('solid', { nocut: true }), face = surf('solid', { nocut: true, still: true }); face.map = sheet;
  const LEN = 2.05, TALL = .40;
  function build(s) {
    const m = new MB(860), n = s.arms.length, top = 2.55 + n * .10; m.cyl(0, -.3, 0, .11, .09, top + .55, 0x7a5238, L.wood, { seg: 9 }); m.lathe(0, top + .22, 0, [[.15, 0], [.17, .06], [.05, .24], [0, .27]], 9, 0xc9973f, L.plain); m.cyl(0, -.05, 0, .24, .19, .22, 0x8d877c, L.rock, { seg: 9 });
    const P = [], N = [], U = [], I = []; s.arms.forEach(([name, dx, dz], i) => { const a = Math.atan2(-dz, dx), y = top - .02 - i * .46, k = names.indexOf(name), u0 = (k % COLS) / COLS, u1 = u0 + 1 / COLS, v1 = 1 - (k / COLS | 0) * ROW / c.height, v0 = v1 - ROW / c.height; m.push(0, y, 0, a); m.box(LEN / 2 - .22, 0, 0, LEN, TALL, .07, C(0xa8764a), L.wood); m.box(LEN - .22, 0, 0, TALL * .707, TALL * .707, .069, C(0xa8764a), L.wood, { rz: .7854 }); m.pop();
      const ca = Math.cos(a), sa = Math.sin(a), at = (x, yy, z) => P.push(x * ca + z * sa, y + yy, -x * sa + z * ca), h = TALL / 2 - .02, x0 = -.16, x1 = LEN - .20; for (const f of [1, -1]) { const b = P.length / 3, z = f * .038; at(x0, -h, z); at(x1, -h, z); at(x1, h, z); at(x0, h, z); for (let q = 0; q < 4; q++) N.push(f * sa, 0, f * ca); const l = f > 0 ? u0 : u1, r = f > 0 ? u1 : u0; U.push(l, v0, r, v0, r, v1, l, v1); f > 0 ? I.push(b, b + 1, b + 2, b, b + 2, b + 3) : I.push(b, b + 2, b + 1, b, b + 3, b + 2); } });
    const g = new THREE.BufferGeometry(), v = P.length / 3; g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(v * 3).fill(1), 3)); g.setAttribute('aux', new THREE.Float32BufferAttribute(new Float32Array(v * 4).map((_, i) => i % 4 === 3 ? 1 : i % 4 === 0 ? L.plain : 0), 4)); g.setIndex(I);
    const o = new THREE.Group(), a = new THREE.Mesh(m.geo(), wood), b = new THREE.Mesh(g, face); a.castShadow = a.receiveShadow = b.receiveShadow = true; o.add(a, b); o.position.set(s.x, hAt(s.x, s.z), s.z); o.updateMatrixWorld(true); for (const q of [o, a, b]) q.matrixAutoUpdate = false; return o;
  }
  const made = new Map();
  /* called now and then: at most one new post is built each time */
  function tick(x, z) { let one = false; for (const s of list) { const d = hyp(s.x - x, s.z - z), on = d < 62; let o = made.get(s); if (on && !o && !one) { one = true; if (!drawn) { drawn = 1; paint(); } made.set(s, o = build(s)); } if (!o) continue; if (on && !o.parent) scene.add(o); else if (!on && o.parent) o.removeFromParent(); } }
  return { tick, list, made };
}

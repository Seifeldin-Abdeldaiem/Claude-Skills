/* The island: terrain, towns, forests, light field and everyone who lives there. */
import * as THREE from 'three';
import { MB, C, L, rng, noise, Batcher, clamp, smooth, lerp, tint } from './mb.js';
import { U, Q, surf, dataTex, toHalf } from './gfx.js';
import { makeFlora } from './flora.js';
import * as A from './build.js';
import { figure, farFigure, beast, ghost, Crowd, TOWN, DYES, emote } from './chars.js';
import { makeWater, beam } from './fx.js';
import { Stage } from './herd.js';
import { Mood } from './mood.js';
import { Life } from './life.js';
import { easeCells } from './step.js';
import { buildSpots, SPOTS, DOCKS2, flatten, clearOf, bare } from './spots.js';
import { HEARTH } from './eggs.js'; import { hearthGeo } from './critters.js';
import { SOLID, CART } from './places.js';
export { SPOTS };

export const N = 240, H = N / 2;
export const T = { water: 0, sand: 1, grass: 2, forest: 3, road: 4, paving: 5, soil: 6, wood: 7, paddy: 8 };

/* the player's own land, in whole metres */
export const LAND = { x: 50, z: -40, w: 22, d: 22 };
export const RENT = { x: 48.4, z: -26.6 };
export const PLACES = [
  { name: 'Your Land', x: 61, z: -29, r: 14 },
  { name: 'Lantern City', x: 0, z: 0, r: 47 },
  { name: 'Moonwater Harbor', x: 0, z: 90, r: 30 },
  { name: 'Whispering Forest', x: -74, z: -4, r: 36 },
  { name: 'Great Shrine Hill', x: 0, z: -84, r: 30 },
  { name: 'Rice Village', x: 76, z: 22, r: 32 },
  { name: 'The Hollow', x: 74, z: -70, r: 26 },
  { name: 'Maple Lake', x: -68, z: 66, r: 30 },
  { name: 'Bamboo Deep', x: -66, z: -70, r: 28 },
];
export const SHRINES = [
  { name: 'Forest Spring', x: -82, z: -14, cost: { wood: 8 }, color: 0x55ffc0 },
  { name: 'Great Shrine', x: 0, z: -94, cost: { wood: 10, herb: 5 }, color: 0xff7a5a },
  { name: 'Harvest Shrine', x: 90, z: 40, cost: { rice: 8, stone: 6 }, color: 0xffd54a },
  { name: 'Maple Shrine', x: -84, z: 74, cost: { fish: 5, ember: 4 }, color: 0xff6ab0 },
  { name: 'Tide Shrine', x: 36, z: 94, cost: { ember: 10, lantern: 3 }, color: 0x66c8ff },
];
export const CAVE = { x: 76, z: -76 };
export const WOOD = { x: -64.2, z: -28, ry: -Math.PI / 2 }; /* the gate of the Gloamwood, off the forest road */
export const SMITH = { x: 22.6, z: -3.5 };
export const BENCH = { x: 30.9, z: -3.5 };
export const INN = { x: -9, z: -2.6 };
export const STALLS = [{ x: 0, z: 10 }, { x: -7, z: 10 }, { x: 7, z: 10 }, { x: -7, z: 2 }, { x: 7, z: 2 }];
export const SPAWN = { x: 0, z: 18 };

const ROADS = [
  [[0, 0], [0, 60], [0, 87], [0, 100]],                                  // harbor avenue
  [[0, 0], [-24, 0], [-42, 0], [-56, -6], [-72, -4], [-82, -10]],        // west gate to the forest
  [[0, 0], [0, -40], [-2, -56], [0, -78], [0, -90]],                     // north gate to the shrine
  [[0, 0], [46, 0], [54, 10], [76, 22], [90, 36]],                       // east gate to the farms
  [[46, 0], [45.5, -20], [45, -42], [56, -54], [70, -66], [76, -73]],    // past your land to the Hollow
  [[45.3, -29], [50.5, -29]],
  [[54, 10], [55, -7], [79, -7]],                                        // hamlet lane
  [[76, 22], [82, -20], [80, -46], [72, -67]],
  [[-27, 87], [0, 87], [24, 88], [36, 91]],                              // quay
  [[0, 66], [-30, 58], [-52, 60], [-68, 60], [-84, 71]],
  [[-72, -4], [-70, -36], [-66, -66], [-40, -60], [-2, -56]],
  [[-60, -6], [-66, 30], [-68, 60]],
];
const riverX = z => -38 + 8 * Math.sin(z * .048);
const LAKE = { x: -64, z: 76, rx: 15, rz: 10 };
const PONDS = [{ x: -24.6, z: -10.6, rx: 4.6, rz: 4.2 }, { x: 27.5, z: 11, rx: 0, rz: 0 }, LAKE].filter(p => p.rx);
const DOCKS = [[-2, 90, 2, 116], [-20, 104, 20, 107], [-22, 96, -19, 116], [19, 96, 22, 116], ...DOCKS2];
/* The town sits in the river's bend. A canal closes the other three sides; roads cross it at the gates. */
const canalSd = (x, z) => { const qx = Math.abs(x + 10) - 42, qz = Math.abs(z - 2) - 28; return Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - 9; };
const inCanal = (x, z, w) => x > riverX(z) - 1 && Math.abs(canalSd(x, z)) < w;
const inTown = (x, z) => canalSd(x, z) < -2.3 && x > riverX(z) + 4;
/* streets by rank: avenue, main street, square, back lanes, then the waterside promenade */
const street = (x, z) => Math.abs(x) < 3 || Math.abs(z) < 2.7 || (Math.abs(x) < 13.4 && z > -3 && z < 21.4) || Math.abs(z + 19) < 1.7 || (Math.abs(z - 19.8) < 1.6) || (Math.abs(Math.abs(x) - 17) < 1.5 && (z < -2 || z > 21)) || (Math.abs(x + 31) < 1.4 && z > -18.6 && z < 0) || canalSd(x, z) > -5.6 || x < riverX(z) + 7;
const FLIGHTS = [-61, -68, -75, -82], RISE = 1.25, BASE = .9, DECK = 1.0;
const hillX = z => z > -56 ? lerp(0, -2, clamp((-30 - z) / 26)) : lerp(-2, 0, clamp((-56 - z) / 22));
export const MOON = new THREE.Vector3(-.72, .62, -.24);

export function buildWorld(gfx, extraLights) {
  const R = rng(7), scene = new THREE.Scene(); 
  const tile = new Uint8Array(N * N), solid = new Uint8Array(N * N);
  const idx = (x, z) => (Math.floor(z + H) * N + Math.floor(x + H)), inside = (x, z) => x >= -H && x < H && z >= -H && z < H, get = (x, z) => inside(x, z) ? tile[idx(x, z)] : 0;
  const segs = []; ROADS.forEach(r => { for (let i = 0; i < r.length - 1; i++) segs.push([r[i], r[i + 1]]); });
  const roadDist = (x, z) => { let best = 1e9; for (const [[ax, az], [bx, bz]] of segs) { const dx = bx - ax, dz = bz - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)); best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t)); } return best; };
  const coast = (x, z) => Math.pow(Math.pow(x / 112, 4) + Math.pow(z / 108, 4), .25) + (noise(x * .08, z * .08) - .5) * .11;
  const pond = (p, x, z) => Math.hypot((x - p.x) / p.rx, (z - p.z) / p.rz) + (noise(x * .35, z * .35) - .5) * .22;

  /* ---- tiles ---- */
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = i - H + .5, z = j - H + .5, d = coast(x, z);
    let t = d > 1 ? T.water : d > .94 ? T.sand : T.grass;
    if (t === T.grass && (Math.hypot(x + 74, z + 4) < 40 || Math.hypot(x + 66, z + 70) < 30)) t = T.forest;
    if (inCanal(x, z, 2.1) || Math.abs(x - riverX(z)) < 3.2 || PONDS.some(p => pond(p, x, z) < 1)) t = T.water;
    const rd = roadDist(x, z); if (rd < (t === T.water && inCanal(x, z, 2.5) ? 2.5 : 1.8)) t = t === T.water ? T.wood : T.road;
    if (t !== T.water && t !== T.wood && inTown(x, z)) t = street(x, z) ? T.paving : T.grass;
    if (t === T.grass && ((x > 56 && x < 77) || (x > 91 && x < 104) || (z > 27 && x > 56 && x < 104)) && z > -4 && z < 52 && rd > 3) { const fx = Math.floor((x - 56) / 9), fz = Math.floor((z + 6) / 9), gx = (x - 56) % 9, gz = (z + 6) % 9; if (gx > 1.5 && gz > 1.5) t = (fx + fz) % 2 ? T.soil : T.paddy; }
    if (DOCKS.some(([a, b, c, e]) => x > a && x < c && z > b && z < e)) t = T.wood;
    tile[j * N + i] = t;
  }
  /* ---- height field, 2 samples per metre ---- */
  const HN = N * 2 + 1, HG = new Float32Array(HN * HN);
  const landOff = (x, z) => smooth(0, 5, Math.max(Math.abs(x - LAND.x - LAND.w / 2) - LAND.w / 2 - 2, Math.abs(z - LAND.z - LAND.d / 2) - LAND.d / 2 - 2));
  const height = (x, z) => {
    const d = coast(x, z), rd = roadDist(x, z), rv = Math.abs(x - riverX(z)); let h = BASE + (noise(x * .13, z * .13) - .5) * .35 * smooth(2, 6, rd) * smooth(1, 7, canalSd(x, z)) * landOff(x, z) * flatten(x, z, smooth);
    const calm = smooth(3.2, 6, rd) * smooth(5, 11, canalSd(x, z)) * landOff(x, z) * smooth(6, 10, rv) * smooth(.93, .86, d) * flatten(x, z, smooth) * (x > 48 && x < 106 && z > -18 && z < 60 ? 0 : 1) * smooth(24, 34, Math.hypot(x, z - 88)) * SHRINES.reduce((a, s) => a * smooth(7, 11, Math.hypot(x - s.x, z - s.z)), 1) * smooth(1.2, 1.7, pond(LAKE, x, z)) * (z < -52 && Math.abs(x) < 46 ? 0 : 1) * smooth(8, 12, Math.hypot(x - CAVE.x, z - CAVE.z - 5));
    if (calm > 0) { const p = noise(x * .046 + 3, z * .046) * .75 + noise(x * .1, z * .1 + 5) * .25; h += calm * (2.2 * smooth(.52, .565, p) + 2.0 * smooth(.66, .70, p)); const k = smooth(26, 10, Math.hypot(x - CAVE.x, z - CAVE.z + 9)); h += calm * k * 4.4 * smooth(-66, -76, z); }
    if (z < -50 && Math.abs(x) < 50) { const s = z + x * x / 62, near = Math.abs(x - hillX(z)) < 2.6; let k = 0; for (const f of FLIGHTS) k += clamp((f - s) / (near ? 3.2 : .9)); h += k * RISE * smooth(.975, .9, d); }
    if (x > riverX(z) - 1) h = lerp(h, -1.15, smooth(2.55, 1.75, Math.abs(canalSd(x, z)))); h = lerp(h, -1.6, smooth(4.3, 2.0, rv)); for (const p of PONDS) h = lerp(h, -1.2, smooth(1.22, .72, pond(p, x, z))); if (d > .92) h = d < 1 ? lerp(Math.min(h, BASE), 0, (d - .92) / .08) : -Math.min(3, (d - 1) * 30);
    return h;
  };
  for (let j = 0; j < HN; j++) for (let i = 0; i < HN; i++) HG[j * HN + i] = height(i / 2 - H, j / 2 - H);
  const hAt = (x, z) => { const u = clamp((x + H) * 2, 0, HN - 1.001), v = clamp((z + H) * 2, 0, HN - 1.001), i = u | 0, j = v | 0, f = u - i, g = v - j, k = j * HN + i; return lerp(lerp(HG[k], HG[k + 1], f), lerp(HG[k + HN], HG[k + HN + 1], f), g); };
  const slope = (x, z) => Math.hypot(hAt(x + .5, z) - hAt(x - .5, z), hAt(x, z + .5) - hAt(x, z - .5));
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const t = tile[j * N + i], x = i - H + .5, z = j - H + .5; if (t !== T.water && t !== T.wood && t !== T.road && t !== T.paving && slope(x, z) > .85) solid[j * N + i] = 1; }

  /* ---- ground mesh in chunks ---- */
  const groundM = surf('ground'), CH = 80, statics = [];
  for (let cj = 0; cj < HN - 1; cj += CH) for (let ci = 0; ci < HN - 1; ci += CH) {
    const n = CH + 1, p = new Float32Array(n * n * 3), nn = new Float32Array(n * n * 3), ix = [];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = ci + i, b = cj + j, k = (j * n + i) * 3, g = (u, v) => HG[clamp(v, 0, HN - 1) * HN + clamp(u, 0, HN - 1)]; p.set([a / 2 - H, g(a, b), b / 2 - H], k); const nx = g(a - 1, b) - g(a + 1, b), nz = g(a, b - 1) - g(a, b + 1), l = Math.hypot(nx, 2 * .5, nz) || 1; nn.set([nx / l, 1 / l, nz / l], k); if (i < CH && j < CH) { const q = j * n + i; ix.push(q, q + n, q + 1, q + 1, q + n, q + n + 1); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nn, 3)); g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * n * 2), 2)); g.setIndex(ix);
    const m = new THREE.Mesh(g, groundM); m.receiveShadow = m.castShadow = true; scene.add(m); statics.push(m);
  }
  /* splat weights */
  const SN = N * 2, sa = new Uint8Array(SN * SN * 4), sb = new Uint8Array(SN * SN * 4), acc = new Float32Array(8);
  const chan = [6, 2, 0, 1, 3, 4, 5, 3, 5];
  for (let j = 0; j < SN; j++) for (let i = 0; i < SN; i++) {
    acc.fill(0); const x = (i + .5) / 2 - H, z = (j + .5) / 2 - H;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const wx = x + a * .55 + (noise(x * .9, z * .9) - .5) * 1.1, wz = z + b * .55 + (noise(x * .9 + 40, z * .9) - .5) * 1.1, t = get(wx, wz); acc[t === T.water ? 2 : chan[t]]++; if (t === T.water) acc[6] += .35; }
    for (let k = 0; k < 4; k++) { sa[(j * SN + i) * 4 + k] = acc[k] / 9.1 * 255; sb[(j * SN + i) * 4 + k] = Math.min(255, acc[4 + k] / 9.1 * 255); }
  }

  /* ---- scatter helpers ---- */
  const B = new Batcher(24), solidM = surf('solid'), noCut = surf('solid', { nocut: true }), F = makeFlora(solidM, noCut), farM = surf('solid', { far: true });
  /* how far off a thing is still drawn, by kind */
  const FAR = { flower: 52, fern: 50, herb: 60, rice: 74, lily: 60, reed: 60, barrel: 70, crate: 70, kerb: 90, lant: 96, bush: 88, azalea: 88, redbush: 88, fence: 100 }, DRY = new Set(['flower', 'fern', 'herb', 'rice', 'barrel', 'crate', 'fence', 'box', 'anvil', 'workbench', 'grave', 'bed', 'planter', 'sign', 'lily', 'hearth']), VARY = { oak: 1, maple: 1, gold: 1, sakura: 1, pine: 1, bamboo: 1, rock: 2 };
  const LOWS = new Set(['fern', 'flower', 'grass', 'reed', 'lily', 'rice', 'herb']);
  for (const [k, vars] of Object.entries(F)) if (Array.isArray(vars)) vars.forEach((m, i) => B.kind(k + i, m, { cast: !LOWS.has(k), shuffle: k === 'grass', layer: k === 'grass' ? 1 : 0, vary: VARY[k], tinted: k !== 'rock' }));
  const kind = (n, geo, m = solidM, o) => B.kind(n, [[geo, m]], o);
  const lights = [], light = (x, y, z, c, i, r, free) => lights.push({ x, y, z, c, i, r, free });
  const occ = new Float32Array(SN * SN);
  const shade = (x, z, w, d, v = 1) => { for (let a = Math.floor((x - w / 2 + H) * 2); a < (x + w / 2 + H) * 2; a++) for (let b = Math.floor((z - d / 2 + H) * 2); b < (z + d / 2 + H) * 2; b++) if (a >= 0 && b >= 0 && a < SN && b < SN) occ[b * SN + a] = Math.max(occ[b * SN + a], v); };
  /* what the player bumps into: the true outline of each thing, held in 4 m squares. The coarse grid above stays for planting and for finding routes. */
  const own = new Uint8Array(N * N); solid.forEach((v, i) => own[i] = v); const shapes = new Map(); let lastShape = null;
  const shape = (x, z, hw, hd, r = 0) => { const s = lastShape = { x, z, hw, hd, r, n: null }, ex = r || hw, ez = r || hd; for (let a = Math.floor((x - ex - 1) / 4); a <= Math.floor((x + ex + 1) / 4); a++) for (let b = Math.floor((z - ez - 1) / 4); b <= Math.floor((z + ez + 1) / 4); b++) { const k = a * 1000 + b; let l = shapes.get(k); if (!l) shapes.set(k, l = []); l.push(s); } };
  const block = (x, z, w, d, r = 0, sw = w, sd = d) => { shape(x, z, sw / 2, sd / 2, r); for (let a = Math.floor(x - w / 2); a < x + w / 2; a++) for (let b = Math.floor(z - d / 2); b < z + d / 2; b++) if (inside(a, b)) solid[idx(a + .5, b + .5)] = 1; };
  const free = (x, z, r) => { for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) { if (!inside(x + a, z + b)) return false; const i = idx(x + a, z + b), t = tile[i]; if (solid[i] || t === T.water || t === T.road || t === T.paving || t === T.wood) return false; } return true; };
  const pick = (n, k) => k + (R() * F[k].length | 0), jit = () => { const v = .8 + R() * .4, w = (R() - .5) * .22; return [v * (1 + w), v, v * (1 - w)]; };
  const plant = (k, x, z, s, ry = R() * 6.28) => B.add(pick(0, k), x, hAt(x, z), z, s, ry, k === 'rock' ? null : jit());
  const tree = (k, x, z, s) => { const h = plant(k, x, z, s); block(x, z, .9, .9, .26 * s + .04); shade(x, z, .8, .8, .5); return h; };
  const rockAt = (x, z, s, sy = 1, solidR = 1) => { const h = B.add(pick(0, 'rock'), x, hAt(x, z) + s * .12, z, [s, s * sy, s * (.8 + R() * .4)], R() * 6.28); if (solidR) { block(x, z, Math.min(2.4, s * 1.5), Math.min(2.4, s * 1.5), s * .62); shade(x, z, s * 1.4, s * 1.2, .9); } return h; };

  /* ---- kinds ---- */
  const HV = [[4.2, 3.4, 1], [4.8, 3.6, 2], [3.8, 3.2, 1], [5.0, 3.8, 2], [4.4, 3.4, 1], [4.0, 3.4, 2], [3.6, 3.2, 3], [5.4, 3.8, 1]].map(([w, d, f], i) => A.house(500 + i, w, d, f, { roof: A.ROOFS[i % 5] }));
  const TV = [0, 1].map(i => A.house(540 + i, 4.6 + i * .6, 3.6, 1, { thatch: true, roof: 0x9a8052, wall: 0xc9a67c, red: false }));
  const KV = [0, 1].map(i => A.house(580 + i, 5.6 + i * .8, 4, 1 + i, { roof: 0x4a5260, wall: 0xeee8da, win: .14, red: false }));
  const SP = { hall: A.house(565, 8, 5, 2, { roof: 0x7f4a40, wall: 0xe3cfae }), tea: A.house(560, 7, 5.4, 3, { roof: 0x2f7278, wall: 0xe3cfae }), smith: A.house(561, 6, 4, 1, { roof: 0x7f4a40, wall: 0x8d6348 }), work: A.house(562, 6, 4, 1, { roof: 0x3f7d80 }), pagoda: A.house(563, 5.6, 5.6, 5, { roof: 0x3f7d80, wall: 0xb5482f, pyr: true }), shrine: A.house(564, 9, 5, 2, { roof: 0x37685f, wall: 0xb5402c }) };
  HV.forEach((h, i) => kind('hv' + i, h.geo)); TV.forEach((h, i) => kind('tv' + i, h.geo)); KV.forEach((h, i) => kind('kv' + i, h.geo)); for (const k in SP) kind(k, SP[k].geo); kind('gate', A.gate()); kind('gateS', A.gate(5.4)); kind('well', A.well()); kind('planter', A.planter()); kind('kerb', A.kerb()); kind('bed', A.bed()); kind('box', A.letterBox());
  kind('toro', A.toro()); kind('andon', A.andon()); kind('lamp', A.lampPost(), solidM, { tinted: true }); kind('torii', A.torii()); kind('bench', A.bench()); [0xb5402c, 0x2f7278, 0xd9a441].forEach((c, i) => kind('para' + i, A.parasolSet(c)));
  for (let i = 0; i < 5; i++) kind('stall' + i, A.stall(i)); kind('sign', A.signBoard()); kind('anvil', A.anvil()); kind('workbench', A.workbench());
  { const m = new MB(8); A.barrel(m); kind('barrel', m.geo()); const c = new MB(9); A.crate(c, .62); c.push(.1, .62, 0, .4); A.crate(c, .46); c.pop(); kind('crate', c.geo()); const l = new MB(10); A.chochin(l, 0, 0, 0, .19, 0xffffff, 4.2, .08); kind('lant', l.geo(), noCut, { cast: false }); }
  { const m = new MB(11); for (let i = 0; i < 6; i++) m.box(0, RISE * (i + .5) / 6 - .5, -(i + .5) * 3.2 / 6, 4.2, RISE / 6 + 1, 3.2 / 6 + .05, tint(C(0x9a9aa0), .85 + m.R() * .3), L.rock); for (const s of [-1, 1]) { m.box(s * 2.25, .15, .1, .42, 1.5, .5, 0x85868e, L.rock); m.box(s * 2.25, RISE + .1, -3.2, .42, 1.5, .5, 0x85868e, L.rock); m.tube([[s * 2.25, .85, .1], [s * 2.25, RISE + .8, -3.2]], .06, C(0x3a261c), L.wood, 6); } kind('stairs', m.geo()); }
  { const m = new MB(13); for (const x of [-.95, 0, .95]) m.cyl(x, 0, 0, .05, .05, .95, 0x9a8a4c, L.plain, { seg: 6 }); for (const y of [.3, .55, .8]) m.lathe(-1.05, y, 0, [[.03, 0], [.03, 2.1]], 6, 0xb09a58, L.plain, { rz: -Math.PI / 2 }); kind('fence', m.geo()); }

  const LANT = [[1, .56, .20], [1, .34, .12], [1, .64, .28]];
  const lant = (x, y, z, k = 0, s = 1) => B.add('lant', x, y, z, s, 0, LANT[k]);
  const place = (name, spec, x, z, ry = 0) => { const y = hAt(x, z) - .02, c = Math.cos(ry), s = Math.sin(ry); B.add(name, x, y, z, 1, ry); spec.li.forEach(l => light(x + l.x * c + l.z * s, l.y, z - l.x * s + l.z * c, l.c, l.i, l.r)); const side = Math.abs(s) > .5, w = side ? spec.d : spec.w, d = side ? spec.w : spec.d; block(x, z, w - .8, d - 1, 0, w - .2, d - .4); shade(x, z, w - 1.7, d - 1.9); houses++; };
  let houses = 0;
  const fits = (x, z, w, d) => { for (let a = -w / 2 - .2; a <= w / 2 + .2; a += .6) for (let b = -d / 2 - .2; b <= d / 2 + .2; b += .6) { const t = get(x + a, z + b); if (t === T.water || t === T.road || t === T.wood || t === T.paving || solid[idx(x + a, z + b)] || slope(x + a, z + b) > .4) return false; } return true; };
  const toro = (x, z) => { B.add('toro', x, hAt(x, z), z, 1, R() * .3); light(x, 1.4, z, A.AMBER, 1.5, 6.5, true); block(x, z, .7, .7); };
  const andon = (x, z, y = hAt(x, z)) => { B.add('andon', x, y, z, 1, 0); light(x, 1.2, z, A.WARM, 1.5, 6.5, true); block(x, z, .5, .5); };
  const lamp = (x, z, y = hAt(x, z), ry = 0) => { B.add('lamp', x, y, z, 1, ry); light(x, 2.6, z, A.WARM, 2.6, 10, true); block(x, z, .5, .5, .2); };
  const geoAt = (geo, x, y, z, ry = 0, m = solidM) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.y = ry; o.castShadow = o.receiveShadow = true; scene.add(o); statics.push(o); return o; };
  const cords = new MB(21), poles = new MB(22);
  const string = (ax, az, bx, bz, y = 3.7, pole = true) => { const len = Math.hypot(bx - ax, bz - az), n = Math.max(3, Math.round(len / 2.3)), ya = hAt(ax, az) + y, yb = hAt(bx, bz) + y, pt = t => [lerp(ax, bx, t), lerp(ya, yb, t) - Math.sin(t * Math.PI) * len * .055, lerp(az, bz, t)]; cords.tube(Array.from({ length: 13 }, (_, i) => pt(i / 12)), .018, C(0x2a1c16), L.plain, 4); if (pole) for (const [x, z] of [[ax, az], [bx, bz]]) { { const g = hAt(x, z); poles.cyl(x, g, z, .085, .06, y + .15, 0x6b4630, L.wood, { seg: 7 }); poles.cyl(x, g - .05, z, .21, .15, .24, 0x8a8478, L.plain, { seg: 7 }); poles.cyl(x, g + 1.15, z, .1, .1, .3, 0xa83426, L.plain, { seg: 7 }); poles.cyl(x, g + y + .13, z, .10, .03, .13, 0xb98a3c, L.plain, { seg: 7 }); } block(x, z, .3, .3); } for (let i = 1; i < n; i++) { const p = pt(i / n); lant(p[0], p[1], p[2], i % 4 === 0 ? 1 : i % 4 === 2 ? 2 : 0, .8 + (i % 3) * .14); if (i % 2 === 1) light(p[0], y - .5, p[2], i % 4 === 0 ? A.RED : A.WARM, .9, 6.5, true); } };

  const free2 = (x, z) => { const t = get(x, z); return t !== T.water && t !== T.wood && !solid[idx(x, z)]; };
  /* Terraced row: houses stand shoulder to shoulder with their fronts on the street line, facing S, N, E or W. */
  const row = (face, a0, a1, front, pool) => {
    let a = a0, last = -1; const along = face === 'S' || face === 'N', out = face === 'S' || face === 'E' ? -1 : 1, ry = { S: 0, N: Math.PI, E: Math.PI / 2, W: -Math.PI / 2 }[face];
    while (a < a1 - 4) {
      let hit = null; for (let k = 0, o = R() * pool.length | 0; k < pool.length && !hit; k++) { const i = (o + k) % pool.length, [name, h] = pool[i], w = h.w + .3; if ((i === last && pool.length > 2) || a + w > a1 + .3) continue; const c = a + w / 2, f = front + out * h.d / 2, x = along ? c : f, z = along ? f : c; if (along ? fits(x, z, h.w - 1, h.d - 1.4) : fits(x, z, h.d - 1.4, h.w - 1)) { place(name, h, x, z, ry); hit = w; last = i; } }
      a += hit || .7;
    }
  };
  const hv = (...n) => n.map(i => ['hv' + i, HV[i]]), HOMES = hv(0, 2, 4, 5, 7, 1), LOW = hv(0, 2, 4, 7), SHOPS = hv(1, 3, 5, 6, 4), FARM = TV.map((h, i) => ['tv' + i, h]), KURA = KV.map((h, i) => ['kv' + i, h]);

  /* ---- the town ---- */
  const lineZ = -4.6; for (const [n, x] of [['smith', SMITH.x], ['work', BENCH.x], ['tea', INN.x], ['hall', 9]]) place(n, SP[n], x, (n === 'tea' || n === 'hall' ? -3.4 : lineZ) - SP[n].d / 2);
  B.add('anvil', SMITH.x, hAt(SMITH.x, SMITH.z), SMITH.z, 1); light(SMITH.x - 1.4, 1, SMITH.z, [1, .32, .08], 2.4, 7, true); B.add('workbench', BENCH.x, hAt(BENCH.x, BENCH.z), BENCH.z, 1); light(BENCH.x, 1.6, BENCH.z, A.WARM, 1.8, 7, true);
  /* temple quarter: path, pond garden and pagoda on the river side */
  place('pagoda', SP.pagoda, -31, -22.4); B.add('torii', -31, hAt(-31, -4), -4, .8); for (const z of [-7, -11, -15]) for (const s of [-1, 1]) toro(-31 + s * 2, z);
  kind('hearth', hearthGeo()); B.add('hearth', HEARTH.x, hAt(HEARTH.x, HEARTH.z), HEARTH.z, 1, 0); block(HEARTH.x, HEARTH.z, 2.2, 2.2); shade(HEARTH.x, HEARTH.z, 1.6, 1.6, .5); light(HEARTH.x, 1.9, HEARTH.z, [.30, .72, 1], 3.0, 9, true);
  const spots = buildSpots({ scene, B, kind, block, shade, light, hAt, geoAt, rockAt, plant, R, lant, DECK, mergedCords: cords });
  /* market square and the rows that frame it */
  row('E', 3.2, 18.2, -13.5, SHOPS); row('W', 3.2, 18.2, 13.5, SHOPS);
  /* main street */
  row('N', 20.4, 35.4, 2.9, LOW); row('N', -29, -20.2, 2.9, LOW);
  /* north lane, both sides */
  for (const [a, b] of [[-15.4, -3.1], [3.1, 15.4], [18.6, 35.4]]) { row('N', a, b, -17.2, LOW); row('S', a, b, -20.8, HOMES); }
  /* south lane and the canal front */
  row('S', 20.4, 35.4, 18.1, HOMES); row('S', -28, -20.2, 18.1, HOMES);
  for (const [a, b] of [[-25, -18.7], [-15.4, -3.1], [3.1, 15.4], [18.6, 35.2]]) { row('N', a, b, 21.6, LOW); row('S', a, b, 33.2, SHOPS); }
  /* gates at the bridge heads */
  for (const [x, z, ry] of [[0, -31.6, 0], [0, 35.6, 0], [37.6, 0, Math.PI / 2], [-32.2, 0, Math.PI / 2]]) { B.add('gate', x, hAt(x, z), z, 1, ry); const c = Math.cos(ry), q = Math.sin(ry); for (const k of [-3.5, 3.5]) block(x + k * c, z + k * q, .7, .7); light(x, 3, z, A.RED, 2.4, 9, true); }
  /* square: old cherry tree, notice board, lamps, tea corners, garlands from eave to eave */
  B.add('planter', 0, hAt(0, 3.4), 3.4, 1); B.add('sakura0', 0, hAt(0, 3.4) + .3, 3.4, 1.15, 1); block(0, 3.4, 3, 3); shade(0, 3.4, .9, .9, .6); for (const [x, z] of [[-2, 4.6], [2, 4.6], [0, 1.2]]) light(x, .8, z, A.AMBER, 1.3, 5.5, true);
  B.add('sign', -5, hAt(-5, 18.2), 18.2, 1); block(-5, 18.2, 3.2, .5); light(-5, 1.5, 19.1, A.AMBER, .9, 6, true); B.add('well', 5, hAt(5, 18), 18, 1); block(5, 18, 2, 2);
  STALLS.forEach(s => block(s.x, s.z - .9, 2.6, .8));
  for (const q of SOLID) block(...q);
  /* planted corners round the square: a tree in a ring of stones with azaleas at its feet */
  for (const [x, z, k] of [[-12.3, 21.2, 'gold'], [12.3, 21.2, 'maple'], [-12.6, -2.3, 'maple'], [12.6, -2.3, 'gold'], [-6.6, 20.9, 'sakura'], [6.6, 20.9, 'gold']]) { tree(k, x, z, .62 + R() * .12); for (let i = 0; i < 9; i++) { const a = i / 9 * 6.283; rockAt(x + Math.cos(a) * 1.15, z + Math.sin(a) * 1.15, .22 + R() * .1, .8, 0); if (i % 2) plant(R() < .6 ? 'azalea' : 'redbush', x + Math.cos(a) * .72, z + Math.sin(a) * .72, .42 + R() * .15); } }
  for (const s of [-1, 1]) { string(s * 12.6, -2.9, 0, 5.4, 5, false); string(s * 12.6, 9.5, 0, 5.4, 5, false); } string(-12.6, 16.4, 12.6, 16.4, 5.6, false);
  for (const [x, z] of [[-11.8, 0.6], [11.8, .6], [-11.8, 7], [11.8, 7], [-11.8, 13.4], [11.8, 13.4]]) lamp(x, z);
  [[-11, 3.8, 0, 1], [-11, 10.2, 2, 1], [11, 3.8, 4, -1], [11, 10.2, 1, -1], [-11, 16.4, 3, 1], [11, 16.4, 0, -1]].forEach(([x, z, k, f]) => { B.add('stall' + k, x, hAt(x, z), z, .92, f * Math.PI / 2); block(x - f * .8, z, .9, 2.6); light(x + f * .6, 2, z, A.WARM, 1.9, 7, true); });
  [[-4.3, 15.2, 0], [8, 14.6, 1], [-4.4, 6.6, 2], [4.4, 6.6, 0]].forEach(([x, z, k]) => { B.add('para' + k, x, hAt(x, z), z, 1, R() * 1.2 - .6); block(x, z + .5, 1.2, 1.2); light(x + .6, 1.7, z + .6, A.WARM, 1.1, 5, true); });
  /* street furniture at an even spacing, like a town would lay it */
  const along = (ax, az, bx, bz, gap, off, f) => { const len = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / len, dz = (bz - az) / len; for (let d = gap / 2, n = 0; d < len; d += gap, n++) for (const s of [-1, 1]) { const x = ax + dx * d - dz * off * s, z = az + dz * d + dx * off * s; if (free2(x, z) && get(x, z) === T.paving) f(x, z, n, s); } };
  for (const [a, b] of [[-29, -4], [22, 34]]) { along(0, a, 0, b, 7.2, 2.6, (x, z, n) => lamp(x, z)); for (let z = a + 6; z < b - 1; z += 14.4) string(-2.9, z, 2.9, z, 4.2); }
  for (const [a, b] of [[-29, -14], [15, 36]]) { along(a, 0, b, 0, 7.2, 2.3, (x, z, n, s) => { if (z < 0 && (Math.abs(x - SMITH.x) < 2.4 || Math.abs(x - BENCH.x) < 2.4)) return; lamp(x, z); }); for (let x = a + 6; x < b - 1; x += 14.4) string(x, -2.6, x, 2.6, 4.2); }
  along(-15, -19, 35, -19, 8, 1.3, (x, z, n, s) => (n % 2 === (s > 0 ? 1 : 0)) && andon(x, z)); along(-26, 19.8, 35, 19.8, 8, 1.2, (x, z, n, s) => Math.abs(x) > 14 && (n % 2 === (s > 0 ? 1 : 0)) && andon(x, z));
  /* canal banks: stone kerb, willows' place taken by cherries and gold, lamps and benches on the promenade */
  for (let x = -46; x < 48; x += .5) for (let z = -42; z < 46; z += .5) { const sd = canalSd(x, z); if (x < riverX(z) + 4.4 || Math.abs(Math.abs(sd) - 2.75) > .26) continue; const e = .4, gx = canalSd(x + e, z) - canalSd(x - e, z), gz = canalSd(x, z + e) - canalSd(x, z - e), l = Math.hypot(gx, gz) || 1, ry = Math.atan2(gx, gz), tan = x * gz / l - z * gx / l; if (Math.abs(((tan % 2) + 2) % 2) >= .5 || roadDist(x, z) < 3) continue; B.add('kerb', x, hAt(x + gx / l * (sd > 0 ? .6 : -.6), z + gz / l * (sd > 0 ? .6 : -.6)) - .08, z, 1, ry); const m = Math.round(tan / 2); if (sd > 0 ? m % 3 === 0 : m % 7 === 0) { const k = sd > 0 ? 1.5 : -.75, px = x + gx / l * k, pz = z + gz / l * k; if (sd > 0) { if (free(px, pz, 0) && roadDist(px, pz) > 4.5) tree(m % 2 ? 'sakura' : 'gold', px, pz, .7 + R() * .2); } else if (free2(px, pz)) (m % 14 === 0 ? (B.add('bench', px, hAt(px, pz), pz, 1, ry + Math.PI), block(px, pz, .6, .6)) : andon(px, pz)); } }
  /* back gardens */
  for (let i = 0; i < 2600; i++) { const x = -40 + R() * 80, z = -32 + R() * 70; if (!inTown(x, z) || get(x, z) !== T.grass || !free(x, z, 0)) continue; const r = R(); if (r < .25 && fits(x, z, 1.7, 1.7)) tree(x < -19 && z < 0 ? ['maple', 'sakura', 'pine'][R() * 3 | 0] : ['maple', 'gold', 'sakura', 'gold', 'maple', 'pine'][R() * 6 | 0], x, z, .55 + R() * .3); else plant(['bush', 'azalea', 'redbush', 'fern', 'flower'][R() * 5 | 0], x, z, .55 + R() * .5); }
  for (let i = 0; i < 500; i++) { const x = -34 + R() * 72, z = -28 + R() * 62; if (get(x, z) !== T.grass || !inTown(x, z) || solid[idx(x, z)]) continue; if (![[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => get(x + a, z + b) === T.paving)) continue; if (R() < .5) { B.add(R() < .6 ? 'barrel' : 'crate', x, hAt(x, z), z, .95, R() * 6); block(x, z, .6, .6); } }
  for (const p of PONDS.slice(0, 1)) for (let i = 0; i < 44; i++) { const a = i / 44 * 6.283, k = 1.12 + R() * .1, x = p.x + Math.cos(a) * p.rx * k, z = p.z + Math.sin(a) * p.rz * k; if (get(x, z) === T.paving || solid[idx(x, z)]) continue; R() < .55 ? rockAt(x, z, .3 + R() * .35, .8, 0) : plant(R() < .4 ? 'azalea' : R() < .5 ? 'fern' : 'reed', x, z, .7 + R() * .4); }

  /* ---- bridges and docks ---- */
  const decks = [];
  for (const [[ax, az], [bx, bz]] of segs) { const len = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / len, dz = (bz - az) / len; let a = null, canalB = false; for (let d = 0; d <= len; d += .25) { const x = ax + dx * d, z = az + dz * d, cn = inCanal(x, z, 2.95), wet = cn || Math.abs(x - riverX(z)) < 3.9; if (cn) canalB = true; void 0; if (wet && a === null) a = d; if ((!wet || d + .25 > len) && a !== null) { const l = d - a; if (l > 4) { const m = a + l / 2, b = A.bridge(l + 2.4, canalB ? 5.2 : 3.9, canalB ? .75 : 1.0), ry = Math.atan2(dx, dz), cx = ax + dx * m, cz = az + dz * m; geoAt(b.geo, cx, BASE, cz, ry); b.li.forEach(q => light(cx + q.x * Math.cos(ry) + q.z * Math.sin(ry), 2.6, cz - q.x * Math.sin(ry) + q.z * Math.cos(ry), q.c, q.i, q.r, true)); decks.push({ cx, cz, dx, dz, len: l + 2.4, Y: b.Y }); } a = null; canalB = false; } } }
  for (const [x0, z0, x1, z1] of DOCKS) geoAt(A.dock(x1 - x0, z1 - z0), (x0 + x1) / 2, DECK, (z0 + z1) / 2);
  /* the ends of a bridge reach out over the bank: stand on the planks there, not in them */
  const ramp = (x, z) => { let y = -.2; for (const b of decks) { const u = x - b.cx, v = z - b.cz; if (u * u + v * v > b.len * b.len * .25 + 4) continue; const t = (u * b.dx + v * b.dz) / b.len + .5; if (t > 0 && t < 1 && Math.abs(u * b.dz - v * b.dx) < 1.95) y = Math.max(y, BASE + b.Y(t)); } return y; };
  const groundY = (x, z) => { if (get(x, z) !== T.wood) return Math.max(hAt(x, z), ramp(x, z)); if (DOCKS.some(([a, b, c, e]) => x > a - .5 && x < c + .5 && z > b - .5 && z < e + .5)) return DECK; let y = DECK; for (const b of decks) { const t = ((x - b.cx) * b.dx + (z - b.cz) * b.dz) / b.len + .5, s = Math.abs((x - b.cx) * b.dz - (z - b.cz) * b.dx); if (t > -.05 && t < 1.05 && s < 3) y = BASE + b.Y(t); } return y; };
  for (const [x, z] of [[-1.7, 93.5], [1.7, 99.5], [-1.7, 110.5], [1.7, 115.5], [-21.6, 101], [-19.4, 115.5], [21.6, 101], [19.4, 115.5], [-14, 104.4], [-7, 106.6], [7, 104.4], [14, 106.6]]) andon(x, z, DECK);
  string(-19.6, 104.3, -2, 104.3, 3.2); string(2, 104.3, 19.6, 104.3, 3.2);

  /* ---- harbor ---- */
  /* warehouses line the quay, fishermen's houses line the avenue behind */
  row('S', -28, -2.6, 84.8, KURA); row('S', 2.6, 33, 84.8, KURA); row('E', 69, 78.8, -2.5, HOMES); row('W', 50, 78.8, 2.5, HOMES); row('E', 46, 58, -2.5, HOMES);
  [[-6, 90, 2], [6.5, 90.4, 4], [13, 89, 1], [-13, 90, 3]].forEach(([x, z, k]) => { if (get(x, z) === T.water) return; B.add('stall' + k, x, hAt(x, z), z, 1); block(x, z - .8, 2.6, .9); light(x, 2, z + .6, A.WARM, 2.2, 7.5, true); });
  string(-12, 86.5, -2.6, 86.5, 3.8); string(2.6, 86.5, 13, 86.5, 3.8);
  for (let i = 0; i < 26; i++) { const x = (R() - .5) * 40, z = 86 + R() * 9; if (get(x, z) === T.sand || get(x, z) === T.grass) if (!solid[idx(x, z)] && Math.abs(x) > 3) { B.add(R() < .5 ? 'barrel' : 'crate', x, hAt(x, z), z, 1, R() * 6); block(x, z, .6, .6); } }
  { const m = new MB(30); m.lathe(0, -.6, 0, [[2.5, 0], [2.4, .9], [2.0, 1.2], [1.45, 7.6], [1.9, 7.7], [1.9, 7.95], [0, 7.96]], 24, 0xe6dcc4, L.plaster, { cf: (q, c) => q > .3 && q < .52 ? C(0xa83a2c) : c }); m.cyl(0, 7.4, 0, .95, .95, 1.5, C(0xffd28a), L.plain, { e: 7, seg: 16 }); for (let i = 0; i < 8; i++) m.box(Math.cos(i * .785) * 1, 8.1, Math.sin(i * .785) * 1, .1, 1.5, .1, 0x3a261c); m.push(0, 8.85, 0); A.roof(m, 1.7, 1.7, 1.6, .7, 0xa83a2c, { pyr: true }); m.pop(); geoAt(m.geo(), 42, hAt(42, 86), 86); light(42, 5, 88.6, A.AMBER, 6, 18, true); block(42, 86, 4, 4); shade(42, 86, 4, 4); }

  /* ---- shrine hill ---- */
  for (const f of FLIGHTS) B.add('stairs', hillX(f - 1.6), hAt(hillX(f), f + .4), f, 1);
  for (const z of [-44, -50, -57, -64.6 - .8, -72.6, -79.8, -87]) { const x = hillX(z); B.add('torii', x, hAt(x, z), z, .92); for (const s of [-1, 1]) { block(x + s * 2.05, z, .6, .6); toro(x + s * 3.5, z + 1.6); } light(x, 2.6, z, A.RED, 1.3, 7, true); }
  place('shrine', SP.shrine, 0, -101.4);
  for (let i = 0; i < 420; i++) { const x = (R() - .5) * 74, z = -56 - R() * 46; if (free(x, z, 1) && clearOf(x, z) && Math.abs(x - hillX(z)) > 5.4 && Math.hypot(x, z + 94) > 7 && R() < .5) tree(R() < .72 ? 'sakura' : R() < .5 ? 'maple' : 'pine', x, z, .75 + R() * .4); }

  /* ---- rice village ---- */
  /* farmhouses on the hamlet lane and along the road, fields behind */
  row('S', 57, 78.5, -9.3, FARM); row('W', -5, 19, 82.6, FARM); B.add('well', 80.4, hAt(80.4, -10), -10, 1); block(80.4, -10, 2, 2); B.add('gateS', 54.9, hAt(54.9, -3), -3, .8); for (const k of [-2.2, 2.2]) block(54.9 + k, -3, .5, .5); light(54.9, 2.6, -3, A.RED, 1.8, 8, true);
  for (let x = 59; x < 79; x += 7) lamp(x, -5.2); for (const [x, z] of [[70, 21.4], [84, 27.4], [91, 34]]) if (free2(x, z)) lamp(x, z);

  /* ---- your land: fenced, with its own gate on the cave road ---- */
  { const { x, z, w, d } = LAND; for (let i = 1; i < w; i += 2) { for (const q of [z - .6, z + d + .6]) B.add('fence', x + i, hAt(x + i, q), q, 1, 0); } for (let i = 1; i < d; i += 2) { B.add('fence', x + w + .6, hAt(x + w + .6, z + i), z + i, 1, Math.PI / 2); if (Math.abs(z + i + 29) > 1.7) B.add('fence', x - .6, hAt(x - .6, z + i), z + i, 1, Math.PI / 2); }
    for (let i = -1; i <= w; i++) for (let j = -1; j <= d; j++) if ((i === -1 || j === -1 || i === w || j === d) && !(i === -1 && Math.abs(z + j + .5 + 29) < 1.6)) solid[idx(x + i + .5, z + j + .5)] = own[idx(x + i + .5, z + j + .5)] = 1;
    B.add('gateS', x - .7, hAt(x - 1, -29), -29, .8, Math.PI / 2); light(x - 1.4, 2.4, -29, A.WARM, 2, 8, true); B.add('box', RENT.x, hAt(RENT.x, RENT.z), RENT.z, 1); }

  /* ---- harvest ---- */
  const nodes = [], node = (type, x, z, handles, r = 1.6) => nodes.push({ type, x, z, handles, r, until: 0 }) && (type === 'wood' || type === 'stone') && lastShape && lastShape.x === x && lastShape.z === z && (lastShape.n = nodes.at(-1));
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const t = tile[j * N + i], x = i - H + .5, z = j - H + .5; if (t === T.soil && i % 2 === 0 && j % 2 === 0) { const hs = []; for (const a of [0, 1]) for (const b of [0, 1]) for (const e of [-.25, .25]) if (get(x + a, z + b) === T.soil) hs.push(plant('rice', x + a + e, z + b + (R() - .5) * .2, .95 + R() * .25)); node('rice', x + .5, z + .5, hs, 1.4); } if (t === T.paddy && R() < .8) { const h = B.add('rice0', x + (R() - .5) * .3, hAt(x, z), z, .55 + R() * .2, R() * 6, [.45, .85, .5]); void h; } }

  /* ---- the Hollow's mouth ---- */
  { const { x, z } = CAVE, y = hAt(x, z), m = new MB(50); m.box(0, 1.5, -1.5, 3.6, 3.4, 1.2, C(0x020203), L.plain); for (const s of [-1, 1]) { m.box(s * 1.75, 1.5, -.75, .4, 3.5, .4, 0x4a3022, L.wood, { rz: s * .06 }); m.cyl(s * 1.75, -.1, -.2, .3, .25, .5, 0x85868e, L.rock); } m.box(0, 3.25, -.75, 4.6, .45, .5, 0x4a3022); m.box(0, 3.65, -.8, 5.2, .28, .7, 0x3a261c); for (let i = 0; i < 5; i++) m.lathe(-1.4 + i * .7, 3.0, -.55, [[0, -.5 - (i % 2) * .2], [.05, -.3], [.07, 0]], 6, 0xd8d0b8, L.plain); A.chochin(m, -1.3, 3.0, -.3, .22, 0x9dffc0, 5); A.chochin(m, 1.3, 3.0, -.3, .22, 0x9dffc0, 5); geoAt(m.geo(), x, y, z);
    for (const [ox, oz, s, sy] of [[-4.4, -2.2, 3.0, 1.35], [4.5, -2.3, 3.1, 1.3], [0, -4.6, 4.6, 1.15], [-6.8, -.6, 1.8, 1], [7, -.4, 1.9, 1.1], [-3.2, -5.2, 3.4, 1.4], [3.6, -5.6, 3.6, 1.5]]) B.add('rock' + (R() * 5 | 0), x + ox, y + s * .5, z + oz, [s, s * sy, s], R() * 6); block(x, z - 3.4, 17, 4); shade(x, z - 3.6, 15, 4); light(x, 2, z + .8, [.25, 1, .5], 4, 11, true);
    for (let i = 0; i < 260; i++) { const a = R() * 6.283, d = 6 + R() * 20, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d * .9; if (!free(px, pz, 1) || (pz > z - 1 && Math.abs(px - x) < 5) || roadDist(px, pz) < 3.4) continue; const s = .5 + R() * (d > 13 ? 1.8 : .9), h = rockAt(px, pz, s, .8 + R() * .6); if (i % 7 === 0) node('stone', px, pz, [h], 1.4 + s); }
    const g = new MB(51); g.box(0, .5, 0, .62, 1.1, .2, 0x85868e, L.rock); g.ball(0, 1.05, 0, .31, .2, .1, 0x85868e, L.rock); g.box(0, .05, .1, .9, .2, .6, 0x6b6c74, L.rock); kind('grave', g.geo()); for (let i = 0; i < 60; i++) { const px = x - 13 + R() * 26, pz = z + 6 + R() * 11; if (free(px, pz, 0) && roadDist(px, pz) > 2.6) { B.add('grave', px, hAt(px, pz), pz, .8 + R() * .5, (R() - .5) * .5, null, 0, (R() - .5) * .25); block(px, pz, .7, .5); if (i % 6 === 0) light(px, .4, pz + .5, [.2, .9, .6], .9, 4, true); } } for (const k of [-3.4, 3.4]) toro(x + k, z + 2.4); }

  /* ---- shrines ---- */
  const orbG = new THREE.SphereGeometry(.5, 24, 16), shrines = SHRINES.map((s, n) => { const y = hAt(s.x, s.z), geo = A.shrineBase(s.color); geoAt(geo, s.x, y, s.z); B.add('torii', s.x, hAt(s.x, s.z + 4.4), s.z + 4.4, .72); for (const k of [-1.6, 1.6]) block(s.x + k, s.z + 4.4, .5, .5); for (const k of [-4.1, 4.1]) toro(s.x + k, s.z + .5); block(s.x, s.z, 4, 4); const orb = new THREE.Mesh(orbG, new THREE.MeshBasicMaterial({ color: 0x0a1216 })); orb.position.set(s.x, y + 2.5, s.z); const bm = beam(s.color); bm.position.set(s.x, y + 14, s.z); bm.visible = false; scene.add(orb, bm); light(s.x, .8, s.z, [new THREE.Color(s.color)].map(c => [c.r, c.g, c.b])[0], .8, 6, true); return { ...s, orb, beam: bm, n, y, lit: false }; });

  /* ---- roadside lights ---- */
  ROADS.forEach(r => { for (let i = 0; i < r.length - 1; i++) { const [ax, az] = r[i], [bx, bz] = r[i + 1], len = Math.hypot(bx - ax, bz - az); for (let d = 5, n = 0; d < len; d += 7.5, n++) { const s = n % 2 ? 2.7 : -2.7, x = ax + (bx - ax) * d / len - (bz - az) / len * s, z = az + (bz - az) * d / len + (bx - ax) / len * s; if (free(x, z, 0) && clearOf(x, z) && canalSd(x, z) > 3.5 && !(z < -42 && Math.abs(x) < 7)) (n % 3 ? toro(x, z) : lamp(x, z)); } } });

  /* ---- forests ---- */
  const onLand = (x, z, m = 1) => x > LAND.x - m && x < LAND.x + LAND.w + m && z > LAND.z - m && z < LAND.z + LAND.d + m;
  const wild = (x, z) => canalSd(x, z) > 5 && clearOf(x, z) && !onLand(x, z, 2) && Math.hypot(x - CAVE.x, z - CAVE.z) > 20 && !SHRINES.some(s => Math.hypot(x - s.x, z - s.z) < 7.5);
  for (let k = 0; k < 17000; k++) {
    const x = (R() - .5) * N * .96, z = (R() - .5) * N * .96; if (!free(x, z, 1) || !wild(x, z) || roadDist(x, z) < 3.5) continue; const t = get(x, z); if (t !== T.grass && t !== T.forest) continue;
    const bamboo = Math.hypot(x + 66, z + 70) < 30, forest = t === T.forest, maple = Math.hypot(x + 68, z - 66) < 34, patch = noise(x * .07 + 9, z * .07); if (!forest && !bamboo && !maple && (patch < .5 || R() < .5)) { if (R() < .16) plant(['bush', 'azalea', 'bush'][R() * 3 | 0], x, z, .8 + R() * .7); continue; } if (R() < .25) continue;
    const kd = bamboo ? (R() < .85 ? 'bamboo' : 'maple') : maple ? (R() < .68 ? 'maple' : R() < .7 ? 'gold' : 'pine') : forest ? (R() < .5 ? 'oak' : R() < .75 ? 'pine' : 'gold') : ['oak', 'pine', 'maple', 'gold', 'oak'][R() * 5 | 0];
    const h = tree(kd, x, z, .8 + R() * .5); if (k % 5 === 0) node('wood', x, z, [h], 2.0);
  }
  for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) { const x = i - H + .5, z = j - H + .5, sl = slope(x, z), t = tile[j * N + i]; if (sl > .8 && clearOf(x, z) && t !== T.road && t !== T.wood && t !== T.paving && hAt(x, z) > .6 && R() < .34) rockAt(x + R() - .5, z + R() - .5, .55 + R() * .75, .9 + R() * .5, 0); else if (t === T.water && hAt(x, z) > -.7 && R() < .10) rockAt(x, z, .35 + R() * .5, .9, 0); else if (t === T.sand && R() < .03) rockAt(x, z, .25 + R() * .6, .8, 0); else if ((t === T.grass || t === T.forest) && hAt(x, z) < .8 && Math.abs(x - riverX(z)) < 6 && R() < .5) plant('reed', x, z, .7 + R() * .5); }
  for (let k = 0; k < 2600; k++) { const x = (R() - .5) * N * .9, z = (R() - .5) * N * .9; if (!free(x, z, 0) || !wild(x, z)) continue; const fo = get(x, z) === T.forest; if (k % 2 && (fo || R() < .3)) node('herb', x, z, [B.add('herb0', x, hAt(x, z), z, 1 + R() * .4, R() * 6)], 1.5); }
  for (let i = 0; i < 90; i++) { const x = (R() - .5) * 190, z = (R() - .5) * 180; if (free(x, z, 1) && wild(x, z) && roadDist(x, z) > 3) node('stone', x, z, [rockAt(x, z, .8 + R() * .5, .9)], 2.2); }
  block(WOOD.x + .7, WOOD.z, 1.3, 4.2); block(CART.x, CART.z, 2.1, .9);

  /* ---- ground cover ---- */
  const landGrass = [], cellOf = (x, z) => Math.floor(z - LAND.z) * LAND.w + Math.floor(x - LAND.x);
  const dens = 5.2 * Q.grass; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const t = tile[j * N + i]; if (t !== T.grass && t !== T.forest && t !== T.sand) continue; const fo = t === T.forest, n = t === T.sand ? .12 : (fo ? .55 : 1) * dens * (.35 + noise(i * .16, j * .16) * 1.2); for (let k = R(); k < n; k++) { const x = i - H + R(), z = j - H + R(); if (slope(x, z) > .7 || hAt(x, z) < .3 || bare(x, z)) continue; const v = .7 + noise(x * .2, z * .2) * .7; const tall = R() < .6 ? 1 : 1.42, gs = .75 + R() * .7, gh = B.add('grass0', x, hAt(x, z) - .02, z, [gs, gs * tall, gs], R() * 6.28, [v * (.8 + R() * .35), v, v * .8]); if (onLand(x, z, 0)) (landGrass[cellOf(x, z)] ??= []).push(gh); }
    if (onLand(i - H + .5, j - H + .5, 0)) continue;
    if (R() < (fo ? .20 : .045)) { const x = i - H + R(), z = j - H + R(); if (!solid[idx(x, z)] && !bare(x, z) && slope(x, z) < .6) plant('fern', x, z, .6 + R() * .6); } if (R() < .07 && !fo) { const x = i - H + R(), z = j - H + R(); if (slope(x, z) < .5 && !bare(x, z)) plant('flower', x, z, .8 + R() * .7); } }

  /* ---- water life ---- */
  const water = makeWater(MOON); scene.add(water);
  const floats = [], FG = [0, 1].map(k => { const m = new THREE.InstancedMesh(A.floatLantern(k), noCut, 160); m.count = 0; m.frustumCulled = false; m.castShadow = false; scene.add(m); return m; });
  for (let i = 0; i < 90; i++) floats.push({ k: 0, river: true, z: -100 + R() * 200, off: (R() - .5) * 4, sp: .3 + R() * .5, ph: R() * 6 });
  const still = (x, z, k) => { if (get(x, z) !== T.water || hAt(x, z) > -.25) return; floats.push({ k, x, z, ph: R() * 6 }); light(x, .4, z, k ? [1, .35, .45] : A.WARM, k ? .8 : 1.1, 4.5, true); };
  for (const p of PONDS) { const big = p === LAKE; for (let i = 0; i < (big ? 46 : 22); i++) { const a = R() * 6.28, r = Math.sqrt(R()) * .9; still(p.x + Math.cos(a) * p.rx * r, p.z + Math.sin(a) * p.rz * r, R() < .5 ? 1 : 0); } for (let i = 0; i < (big ? 26 : 9); i++) { const a = R() * 6.28, r = Math.sqrt(R()) * .92, x = p.x + Math.cos(a) * p.rx * r, z = p.z + Math.sin(a) * p.rz * r; if (get(x, z) === T.water && hAt(x, z) < -.2) B.add('lily0', x, 0, z, .7 + R() * .5, R() * 6); } }
  for (let i = 0; i < 60; i++) still((R() - .5) * 80, 108 + R() * 11, 0);
  for (let i = 0; i < 700; i++) { const x = -44 + R() * 90, z = -38 + R() * 80; if (inCanal(x, z, 1.2) && x > riverX(z) + 3 && roadDist(x, z) > 3.4 && R() < .5) still(x, z, R() < .3 ? 1 : 0); }
  const boatG = A.boat(), boats = [[-34, 114, 10, 6, .09], [34, 116, 12, 7, -.07], [0, 124, 40, 6, .04], [-64, 76, 9, 5, .12], [118, 10, 6, 40, .03], [-116, -20, 5, 44, -.025]].map(([cx, cz, rx, rz, sp]) => ({ m: geoAt(boatG, cx, 0, cz, 0, noCut), cx, cz, rx, rz, sp, a: R() * 6 }));
  for (const [x, z, ry] of [[-4, 98, .1], [4, 101, -.1], [-17, 112, 0], [16.8, 110, .1]]) { geoAt(boatG, x, .0, z, ry, noCut); light(x, 1.4, z + 1, A.WARM, 1.6, 6, true); }

  geoAt(cords.geo(), 0, 0, 0, 0, noCut).castShadow = false; geoAt(poles.geo(), 0, 0, 0);

  /* ---- light field ---- */

  const h16 = new Float32Array(SN * SN); for (let j = 0; j < SN; j++) for (let i = 0; i < SN; i++) h16[j * SN + i] = hAt((i + .5) / 2 - H, (j + .5) / 2 - H);
  const occT = dataTex(Uint8Array.from(occ, v => v * 255), SN, SN, THREE.RedFormat, THREE.UnsignedByteType), hgtT = dataTex(toHalf(h16), SN, SN, THREE.RedFormat, THREE.HalfFloatType), sA = dataTex(sa, SN, SN, THREE.RGBAFormat, THREE.UnsignedByteType), sB = dataTex(sb, SN, SN, THREE.RGBAFormat, THREE.UnsignedByteType);
  let landLights = [];
  let rt = null; const relight = () => { rt?.dispose(); rt = gfx.bake([...lights, ...landLights, ...extraLights()], N, N * Q.lf, occT); enter(); };
  const amb = new THREE.Color(.040, .078, .092);
  const enter = () => { U.uLFA.value = rt.textures[0]; U.uLFB.value = rt.textures[1]; U.uOcc.value = occT; U.uHgt.value = hgtT; U.uSplA.value = sA; U.uSplB.value = sB; U.uSize.value = N; U.uCave.value = 0; U.uAmb.value.copy(amb); };

  /* ---- moon ---- */
  const hemi = new THREE.HemisphereLight(0x5fa6b4, 0x1c2a22, .62); scene.add(hemi); const moon = new THREE.DirectionalLight(0xa4c4dc, 1.75); moon.castShadow = true; moon.shadow.mapSize.setScalar(Q.shadow); Object.assign(moon.shadow.camera, { left: -36, right: 36, top: 36, bottom: -36, near: 1, far: 140 }); moon.shadow.bias = -.0006; moon.shadow.normalBias = .06; moon.shadow.radius = 3; scene.add(moon, moon.target);

  /* festival banners: along the harbor road, at the gates, by the shrine steps and in the village */
  for (const k of [0, 1, 2, 3]) kind('nobori' + k, A.nobori(k), surf('solid', { double: true })); [[-5.6, -29.6, 0], [5.6, -29.6, 0], [-5.6, 37.8, 1], [5.6, 37.8, 1], [40, -5.4, 2], [40, 5.4, 2], [-9.5, 83.5, 1], [9.5, 83.5, 3], [-19, 85, 1], [-4.6, -47, 0], [4.6, -47, 0], [-5, -91, 3], [5, -91, 3], [66, 9, 2], [72.5, 9, 0], [-58, 61, 3]].forEach(([x, z, k]) => { if (inside(x, z) && get(x, z) !== T.water && hAt(x, z) > .2) { B.add('nobori' + k, x, hAt(x, z), z, 1, R() * .5 - .25); block(x, z, .3, .3); } });
  /* metres to the nearest open water, for deciding what the mirror has to show */
  const dry = new Float32Array(N * N).fill(99); { for (let i = 0; i < N * N; i++) if (tile[i] === T.water || (tile[i] === T.wood && HG[(i / N | 0) * 2 * HN + (i % N) * 2] < -.1)) dry[i] = 0; const go = (i, j, a, b, w) => { const u = i + a, v = j + b; if (u >= 0 && v >= 0 && u < N && v < N) dry[j * N + i] = Math.min(dry[j * N + i], dry[v * N + u] + w); }; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { go(i, j, -1, 0, 1); go(i, j, 0, -1, 1); go(i, j, -1, -1, 1.41); go(i, j, 1, -1, 1.41); } for (let j = N - 1; j >= 0; j--) for (let i = N - 1; i >= 0; i--) { go(i, j, 1, 0, 1); go(i, j, 0, 1, 1); go(i, j, 1, 1, 1.41); go(i, j, -1, 1, 1.41); } }
  const shore = (x, z) => inside(x, z) ? dry[idx(x, z)] : 0; Crowd.wet = (x, z) => shore(x, z) < 7;
  /* ---- everything that stands still, in as few draw calls as possible ---- */
  B.build(scene, n => n === 'grass0'); const plain = new Map([[solidM, farM], [noCut, farM], [F.mats.leafM, F.mats.cover]]), detail = new Stage(scene, gfx, moon, MOON, plain, shore), things = [];
  for (const [k, list] of B.items) if (k.startsWith('grass0|')) detail.blades(list[0].meshes[0]); else for (const h of list) things.push(h);
  for (const k in B.kinds) { const s = k.replace(/\d+$/, ''), o = B.kinds[k].o ||= {}; o.far = FAR[s] || 142; o.mirror = !DRY.has(s); }
  detail.add(things, B.kinds); const mood = new Mood(gfx), life = new Life(scene, things, shore, (x, z) => get(x, z) === T.water && hAt(x, z) < -.45, H, { x: -52, y: BASE + .3, z: -54.5 }, [[-25.8, -11.4], [-23.2, -10.4], [-25, -8.9], [-24.4, -12.2]]); const moving = new Set([...boats.map(b => b.m), spots.bell, spots.log, spots.drum, spots.swing]); for (const o of statics) if (!moving.has(o)) detail.still(o);

  /* ---- fishing ---- */
  const under = (x, z) => ['water', 'sand', 'grass', 'grass', 'stone', 'stone', 'grass', 'wood', 'water'][get(x, z)] || 'grass';
  const walkable = (x, z) => inside(x, z) && !solid[idx(x, z)] && tile[idx(x, z)] !== T.water;
  /* ease a round body out of whatever it touches, so it slides along instead of stopping. Returns how deep it still is. */
  const hard = (x, z) => !inside(x, z) || own[idx(x, z)] || tile[idx(x, z)] === T.water;
  const slide = (p, r) => {
    let deep = 0; for (let it = 0; it < 4; it++) {
      deep = easeCells(p, r, hard, 1);
      const l = shapes.get(Math.floor(p.x / 4) * 1000 + Math.floor(p.z / 4)); if (l) for (const s of l) {
        if (s.n?.until || s.n?.gone) continue; let dx = p.x - s.x, dz = p.z - s.z;
        if (s.r) { const d = Math.hypot(dx, dz), o = s.r + r - d; if (o <= 0) continue; if (d < 1e-4) { dx = 1; dz = 0; } const k = o / (d || 1); p.x += dx * k; p.z += dz * k; deep = Math.max(deep, o); continue; }
        const qx = Math.max(-s.hw, Math.min(s.hw, dx)), qz = Math.max(-s.hd, Math.min(s.hd, dz)), ex = dx - qx, ez = dz - qz, d = Math.hypot(ex, ez); if (d >= r) continue;
        if (d > 1e-4) { const k = (r - d) / d; p.x += ex * k; p.z += ez * k; deep = Math.max(deep, r - d); } else { const ox = s.hw + r - Math.abs(dx), oz = s.hd + r - Math.abs(dz); if (ox < oz) p.x += ox * (dx < 0 ? -1 : 1); else p.z += oz * (dz < 0 ? -1 : 1); deep = Math.max(deep, Math.min(ox, oz)); }
      }
      if (deep < .004) break;
    }
    return deep;
  };
  const ringG = new THREE.RingGeometry(.5, .6, 28).rotateX(-Math.PI / 2);
  const fishing = [[-1.4, 111], [1.4, 113], [-19.6, 109], [19.6, 109], [-21.4, 113], [-52, 76], [-72, 63], [riverX(20) + 5, 20], [riverX(-28) - 5, -28], [riverX(38) + 5, 38], [-10, 106], [-20, -10], [30, 35.6]].map(([x, z]) => {
    let px = x, pz = z; for (let r = 0; r < 24 && !walkable(px, pz); r++) { px = x + Math.cos(r * 2.4) * r * .35; pz = z + Math.sin(r * 2.4) * r * .35; }
    let wx = px, wz = pz; for (let r = 1.5; r < 6 && wx === px && wz === pz; r += .5) for (let a = 0; a < 6.28; a += .52) if (get(px + Math.cos(a) * r, pz + Math.sin(a) * r) === T.water && hAt(px + Math.cos(a) * r, pz + Math.sin(a) * r) < -.3) { wx = px + Math.cos(a) * r; wz = pz + Math.sin(a) * r; break; }
    const ring = new THREE.Mesh(ringG, new THREE.MeshBasicMaterial({ color: 0x9ff0ff, transparent: true, opacity: .8, depthWrite: false })); ring.position.set(wx, .04, wz); ring.renderOrder = 2; ring.layers.set(1); scene.add(ring); return { x: px, z: pz, wx, wz, ring };
  });

  /* keep only what a player can walk to */
  const reach = new Uint8Array(N * N), qq = [idx(SPAWN.x, SPAWN.z)]; reach[qq[0]] = 1; for (let h = 0; h < qq.length; h++) for (const d of [1, -1, N, -N]) { const n = qq[h] + d; if (n >= 0 && n < N * N && !reach[n] && !solid[n] && tile[n] !== T.water) { reach[n] = 1; qq.push(n); } }
  const near = (x, z) => { for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (inside(x + a, z + b) && reach[idx(x + a, z + b)] && Math.abs(hAt(x + a, z + b) - hAt(x, z)) < 1.2) return true; return false; };
  for (let i = nodes.length - 1; i >= 0; i--) if (!near(nodes[i].x, nodes[i].z)) nodes.splice(i, 1);

  /* ---- crowds ---- */
  const looks = TOWN.map(figure);
  const crowds = looks.map(g => new Crowd(g, 40, scene)), distant = TOWN.map(o => new Crowd(farFigure(o), 60, scene)), npcs = [];
  const clear = (ax, az, bx, bz) => { const n = Math.ceil(Math.hypot(bx - ax, bz - az) * 2); for (let i = 0; i <= n; i++) if (!walkable(ax + (bx - ax) * i / n, az + (bz - az) * i / n)) return false; return true; };
  const PATH = new Set([T.road, T.paving, T.wood, T.sand]);
  for (const [hx, hz, hr, count] of [[0, 8, 17, 30], [0, -10, 26, 22], [0, 24, 28, 26], [28, 0, 14, 12], [-28, -4, 14, 12], [30, 24, 14, 8], [-28, 24, 14, 8], [0, -36, 16, 9], [0, 52, 16, 9], [0, 96, 24, 32], [68, -5, 16, 13], [80, 14, 14, 9], [-70, -4, 16, 9], [0, -74, 10, 9], [-64, 60, 12, 10]]) for (let i = 0; i < count; i++) for (let k = 0; k < 90; k++) { const x = hx + (R() - .5) * 2 * hr, z = hz + (R() - .5) * 2 * hr; if (walkable(x, z) && PATH.has(get(x, z)) && reach[idx(x, z)] && (k > 60 || !npcs.some(o => Math.hypot(o.x - x, o.z - z) < 2.6))) { npcs.push({ x, z, tx: x, tz: z, hx, hz, hr, sp: .9 + R() * 1.2, wait: R() * 3, ry: R() * 6, g: R() * looks.length | 0, ph: R() * 6, s: .92 + R() * .16, dye: DYES[R() * DYES.length | 0] }); break; } }

  /* ---- the player's buildings ---- */
  let landHerd = null; const lq = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), GROUND = [[0, 0], [0, 3], [1, 0], [0, 2], [1, 1]];
  const models = id => B.kinds[id].meshes, SPEC = { tv0: TV[0], tv1: TV[1], hv1: HV[1], hv3: HV[3], tea: SP.tea, kv0: KV[0] };
  function setLand(land, CAT, now) {
    const built = [], put = (m, x, y, z, ry, s) => { const h = { name: m, m: new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), lq.setFromAxisAngle(UP, ry), new THREE.Vector3(s, s, s)), color: null }; built.push(h); return h; }; if (landHerd) detail.drop(landHerd); landHerd = null; landLights = []; const grown = {}, covered = new Set(), { x: X, z: Z, w: LW, d: LD } = LAND;
    for (let i = nodes.length - 1; i >= 0; i--) if (nodes[i].land) { grown[nodes[i].x + ',' + nodes[i].z] = nodes[i].until; nodes.splice(i, 1); } for (let i = npcs.length - 1; i >= 0; i--) if (npcs[i].land) npcs.splice(i, 1);
    for (let i = 0; i < LW; i++) for (let j = 0; j < LD; j++) solid[idx(X + i + .5, Z + j + .5)] = own[idx(X + i + .5, Z + j + .5)] = 0; for (let i = 0; i < LW * 2; i++) for (let j = 0; j < LD * 2; j++) occ[((Z + H) * 2 + j) * SN + (X + H) * 2 + i] = 0;
    for (const [id, x, z, r] of land.items) {
      const c = CAT[id]; if (!c) continue; const [w, d] = r % 2 ? [c.d, c.w] : [c.w, c.d], cx = X + x + w / 2, cz = Z + z + d / 2, y = BASE, ry = r * Math.PI / 2; put(c.m, cx, y - .02, cz, ry, c.s || 1);
      const co = Math.cos(ry), si = Math.sin(ry); for (const l of [...(SPEC[c.m]?.li || []), ...(c.li || [])]) landLights.push({ x: cx + l.x * co + l.z * si, y: l.y, z: cz - l.x * si + l.z * co, c: l.c, i: l.i, r: l.r, free: !!c.li });
      const pad = c.pad ?? 0; if (c.solid !== false) for (let i = 0; i < w; i++) for (let j = 0; j < d; j++) if (!c.core || (i >= pad && j >= pad && i < w - pad && j < d - pad)) solid[idx(X + x + i + .5, Z + z + j + .5)] = own[idx(X + x + i + .5, Z + z + j + .5)] = 1;
      if (c.shade) shade(cx, cz, w * c.shade, d * c.shade, c.rent ? 1 : .5); if (c.w * c.d > 1 || c.solid !== false) for (let i = 0; i < w; i++) for (let j = 0; j < d; j++) covered.add((z + j) * LW + x + i);
      if (c.crop) { const cg = []; for (const [q, e] of c.crop === 'rice' ? [[-.5, -.5], [0, -.5], [.5, -.5], [-.5, 0], [0, 0], [.5, 0], [-.5, .5], [0, .5], [.5, .5]] : [[-.4, -.4], [.4, -.4], [0, 0], [-.4, .4], [.4, .4]]) cg.push(put(c.crop + '0', cx + q, y + .12, cz + e, q * 9 + e * 5, 1)); const until = grown[cx + ',' + cz] || 0; nodes.push({ type: c.crop, x: cx, z: cz, handles: cg, r: 2, until, land: true, n: 3 }); }
      for (let k = 0; k < (c.folk || 0); k++) npcs.push({ x: cx, z: cz + d / 2 * co + .8, tx: cx, tz: cz + d / 2 + .8, hx: X + LW / 2, hz: Z + LD / 2, hr: LW / 2, sp: .9, wait: k, ry: 0, g: (cx * 7 + cz * 3 + k * 5 | 0) % looks.length, ph: k, s: 1, land: true, free: true });
    }
    if (built.length) { landHerd = detail.add(built, B.kinds); for (const n of nodes) if (n.land && n.until) n.handles.forEach(h => Batcher.show(h, false)); }
    for (const n of npcs) if (n.land && !walkable(n.x, n.z)) for (let r = 1, a = 0; r < 14; a += 1.1, r += .15) { const x = n.hx + Math.cos(a) * r, z = n.hz + Math.sin(a) * r; if (walkable(x, z)) { n.x = n.tx = x; n.z = n.tz = z; break; } }
    for (let i = 0; i < LW; i++) for (let j = 0; j < LD; j++) { const k = j * LW + i, g = +(land.g[k] || 0); (landGrass[k] || []).forEach(h => Batcher.show(h, !g && !covered.has(k))); for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) { const q = (((Z + j + H) * 2 + b) * SN + (X + i + H) * 2 + a) * 4; for (let c = 0; c < 4; c++) sa[q + c] = sb[q + c] = 0; const [t, c] = GROUND[g]; (t ? sb : sa)[q + c] = 250; } }
    sA.needsUpdate = sB.needsUpdate = true; occT.image.data.set(Uint8Array.from(occ, v => v * 255)); occT.needsUpdate = true; void now; relight();
  }

  /* ---- frame ---- */
  const UMB = [0xb5402c, 0x2f7278, 0xd9a441, 0x6a4a8c, 0xe8dcc0].map(c => new THREE.Color(c)), D = new THREE.Object3D(), brolly = new Crowd((() => { const m = new MB(77); A.wagasa(m, 0, 1.75, 0, .78, 0xffffff); m.cyl(0, .7, 0, .02, .02, 1.3, 0x5a3a26); return m.geo(); })(), 200, scene); brolly.m.setColorAt(0, UMB[0]); let fwT = 8, waterNear = true, wt = 0;
  let cheer = 0; const CP = {};
  /* view: camera x, z and its forward direction. rain: 0..1, opens umbrellas */
  function update(dt, t, px, pz, fx, view, rain = 0) {
    cheer = Math.max(0, cheer - dt * .35); brolly.begin();
    for (const c of crowds) c.begin(); for (const c of distant) c.begin();
    for (const n of npcs) { const cx0 = n.x - view.x, cz0 = n.z - view.z, cd = Math.hypot(cx0, cz0), far = (view.hush && Math.hypot(n.x - px, n.z - pz) < 4.2) || cd > 58 || cd < 1.9 || (cd > 16 && cx0 * view.fx + cz0 * view.fz < 0); const dx = n.tx - n.x, dz = n.tz - n.z, d = Math.hypot(dx, dz); let mv = 0;
      if (n.hold > 0) { n.hold -= dt; let a = Math.atan2(px - n.x, pz - n.z) - n.ry; a = Math.atan2(Math.sin(a), Math.cos(a)); n.ry += a * Math.min(1, dt * 7); } else if (n.wait > 0) n.wait -= dt; else if (d < .2) { const x = n.x + (Math.random() - .5) * 16, z = n.z + (Math.random() - .5) * 16; if (Math.hypot(x - n.hx, z - n.hz) < n.hr * 1.4 && (n.free || PATH.has(get(x, z))) && !npcs.some(o => o !== n && (Math.hypot(o.tx - x, o.tz - z) < 2.4 || Math.hypot(o.x - x, o.z - z) < 2)) && clear(n.x, n.z, x, z)) { n.tx = x; n.tz = z; n.wait = Math.random() * 3.5; } else n.wait = .2; } else { const s = Math.min(d, n.sp * dt); n.x += dx / d * s; n.z += dz / d * s; let a = Math.atan2(dx, dz) - n.ry; a = Math.atan2(Math.sin(a), Math.cos(a)); n.ry += a * Math.min(1, dt * 8); mv = 1; n.ph += dt * n.sp * 5.2; }
      /* personal space: ease away from each other, and step aside for the player */
      if (cd < 32) { let sx = 0, sz = 0; for (const o of npcs) { if (o === n) continue; const ax = n.x - o.x, az = n.z - o.z, q = ax * ax + az * az; if (q < 2.2 && q > 1e-4) { const k = (1.48 - Math.sqrt(q)) * .9 / Math.sqrt(q); sx += ax * k; sz += az * k; } } const ax = n.x - px, az = n.z - pz, q = Math.hypot(ax, az); if (q < 1.15 && q > .01 && !(n.hold > 0)) { sx += ax / q * (1.15 - q) * 5; sz += az / q * (1.15 - q) * 5; } if (sx || sz) { const x = n.x + sx * dt, z = n.z + sz * dt; if (walkable(x, z)) { n.x = x; n.z = z; } } }
      if (!far) {
        const near = Math.hypot(n.x - px, n.z - pz), j = cheer > 0 && near < 16, um = rain > .15 && n.g * 7 % 10 < 6, y = groundY(n.x, n.z); let e = null; if (n.emT > 0) { n.emT -= dt; if (n.emT < n.emD) e = emote(n.em, n.emD - n.emT); } else if (j) e = emote('cheer', t + n.ph);
        /* glance at whoever walks past */
        let look = 0; if (near < 5.5) { look = Math.atan2(px - n.x, pz - n.z) - n.ry; look = Math.atan2(Math.sin(look), Math.cos(look)); look = Math.abs(look) < 1.7 ? clamp(look, -.85, .85) : 0; } n.look = lerp(n.look || 0, look, Math.min(1, dt * 5)); const o = CP; o.yaw = n.look + (e?.[5] || 0); o.pitch = (e?.[6] || 0) + (mv ? 0 : Math.sin(t * .7 + n.ph * 3) * .06); o.left = e?.[1] || 0; o.mouth = n.hold > 0 ? .5 + .5 * Math.sin(t * 14) : 0; o.dye = n.dye; const s = n.s * (TOWN[n.g].small ? .78 : 1);
        Crowd.who = n;
        (cd < 12 ? crowds : distant)[n.g].put(n.x, y + (e?.[3] || 0), n.z, n.ry + (e?.[4] || 0), s, n.ph, mv, um ? 1.25 : e ? e[0] : mv ? 0 : Math.sin(t * 1.3 + n.hx + n.ph) * .12, 0, e?.[2] || 0, o); if (um) { brolly.m.setColorAt(Math.min(brolly.n, 199), UMB[n.g % 5]); brolly.put(n.x + Math.cos(n.ry) * .16 + Math.sin(n.ry) * .39, y + .06, n.z - Math.sin(n.ry) * .16 + Math.cos(n.ry) * .39, n.ry, s, 0, 0, 0, 0, .1); } } }
    for (const c of crowds) c.end(); for (const c of distant) c.end(); brolly.end(); if (brolly.m.instanceColor) brolly.m.instanceColor.needsUpdate = true;
    FG[0].count = FG[1].count = 0; for (const f of floats) { let x = f.x, z = f.z; if (f.river) { f.z += f.sp * dt; if (f.z > 104) f.z = -104; x = riverX(f.z) + f.off * .6; z = f.z; } else { x += Math.sin(t * .2 + f.ph) * .3; z += Math.cos(t * .17 + f.ph) * .3; } if (Math.hypot(x - px, z - pz) > 62) continue; const m = FG[f.k]; if (m.count >= 160) continue; D.position.set(x, Math.sin(t * 1.6 + f.ph) * .025, z); D.rotation.set(Math.sin(t + f.ph) * .05, f.ph + t * .08, 0); D.scale.setScalar(1); D.updateMatrix(); m.setMatrixAt(m.count++, D.matrix); } FG.forEach(m => m.instanceMatrix.needsUpdate = true);
    let slot = 1; for (const b of boats) { b.a += b.sp * dt; const x = b.cx + Math.cos(b.a) * b.rx, z = b.cz + Math.sin(b.a) * b.rz; b.m.position.set(x, Math.sin(t * 1.4 + b.a * 9) * .05, z); b.m.rotation.set(0, Math.atan2(-Math.sin(b.a) * b.rx * Math.sign(b.sp), Math.cos(b.a) * b.rz * Math.sign(b.sp)), Math.sin(t * 1.1 + b.a) * .03); if (slot < 3 && Math.hypot(x - px, z - pz) < 34) { U.uDynP.value[slot].set(x, 1.6, z, 7); U.uDynC.value[slot].set(1.6, .8, .3, 0); slot++; } } for (; slot < 3; slot++) U.uDynP.value[slot].w = 0;
    for (const f of fishing) { const k = .7 + (t * .7 + f.x) % 1; f.ring.scale.setScalar(k); f.ring.material.opacity = (1.7 - k) * .8; }
    if ((fwT -= dt) < 0) { fwT = 6 + Math.random() * 8; const c = [0xffb050, 0xff6a8a, 0x8fe8ff, 0xc8ff70][Math.random() * 4 | 0]; if (rain < .1) { const a = Math.atan2(view.fx, view.fz) + (Math.random() - .5) * .9, r = 34 + Math.random() * 14; firework(fx, view.x + Math.sin(a) * r, view.z + Math.cos(a) * r, c); } }
    for (const s of shrines) { s.orb.position.y = s.y + 2.5 + Math.sin(t * 1.5 + s.n) * .12; }
    for (const n of nodes) if (n.until && t > n.until) { n.until = 0; n.handles.forEach(h => Batcher.show(h, true)); if (n.obj) n.obj.visible = true; }
    detail.frame(px + view.fx * 14, pz + view.fz * 14, Q.shadow);
    if ((wt -= dt) < 0) { wt = .3; waterNear = false; for (let a = -48; a <= 48 && !waterNear; a += 3) for (let b = -48; b <= 48; b += 3) if (get(px + a, pz + b) === T.water) { waterNear = true; break; } }
  }
  /* is any water inside the picture? if not, the mirror pass is skipped */
  const FR = new THREE.Frustum(), FM = new THREE.Matrix4(), FS = new THREE.Sphere(new THREE.Vector3(), 4.5); let seen = true, seenT = 0;
  const seesWater = (cam, now) => { if (now - seenT < .15 && now >= seenT) return seen; seenT = now; seen = false; if (!waterNear) return false; FR.setFromProjectionMatrix(FM.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); const cx = Math.round(cam.position.x / 3) * 3, cz = Math.round(cam.position.z / 3) * 3; for (let a = -75; a <= 75; a += 3) for (let b = -75; b <= 75; b += 3) { const x = cx + a, z = cz + b; if (get(x, z) === T.water || Math.abs(x) > H - 2 || Math.abs(z) > H - 2) { FS.center.set(x, 0, z); if (FR.intersectsSphere(FS)) return seen = true; } } return false; };
  const firework = (fx, x, z, c) => { const y = 13 + Math.random() * 6; fx.burst(x, y, z, c, 90, 9, 1.7, .6, 2.2); fx.burst(x, y, z, 0xfff0c0, 20, 3, .7, .5, 1); };

  /* walking routes for the named neighbours: roads first, then anywhere they fit */
  const snap = (x, z) => { for (let r = 0, a = 0; r < 9; a += 1.3, r += .12) { const u = x + Math.cos(a) * r, v = z + Math.sin(a) * r; if (walkable(u, v) && reach[idx(u, v)]) return [u, v]; } return null; };
  const PF = new Int32Array(N * N), PQ = new Int32Array(N * N);
  function path(ax, az, bx, bz) {
    const s = snap(ax, az), e = snap(bx, bz); if (!s || !e) return null; const a = idx(...s), b = idx(...e), from = PF.fill(-1), q = PQ;
    for (const strict of [true, false]) { from.fill(-1); let h = 0, n = 0; q[n++] = b; from[b] = b; while (h < n && from[a] < 0) { const c = q[h++]; for (const d of [1, -1, N, -N]) { const k = c + d; if (k < 0 || k >= N * N || from[k] >= 0 || !reach[k] || solid[k]) continue; if (strict && !PATH.has(tile[k])) { const x = k % N - H, z = (k / N | 0) - H; if (Math.hypot(x - ax, z - az) > 10 && Math.hypot(x - bx, z - bz) > 12) continue; } from[k] = c; q[n++] = k; } }
      if (from[a] >= 0) { const pts = []; let c = a; while (c !== b) { c = from[c]; pts.push([c % N - H + .5, (c / N | 0) - H + .5]); } const o = []; let p = s, i = 0; while (i < pts.length) { let j = Math.min(pts.length - 1, i + 14); while (j > i && !clear(p[0], p[1], pts[j][0], pts[j][1])) j--; o.push(pts[j]); p = pts[j]; i = j + 1; } if (o.length) o[o.length - 1] = e; return o; } }
    return null;
  }
  /* true where a building would block the camera */
  const wall = (x, z, y) => { if (!inside(x, z)) return false; const h = hAt(x, z), o = occ[Math.floor((z + H) * 2) * SN + Math.floor((x + H) * 2)]; return y < h - .6 || (o > .85 && y < h + (o > .95 ? 6.2 : 2)); };

  /* ---- map picture ---- */
  const map = document.createElement('canvas'); map.width = map.height = N * 2; const mg = map.getContext('2d'), img = mg.createImageData(N * 2, N * 2), MC = [[22, 62, 74], [186, 162, 116], [74, 108, 62], [42, 82, 50], [186, 148, 98], [152, 140, 134], [142, 100, 66], [150, 100, 64], [84, 118, 74]];
  for (let j = 0; j < N * 2; j++) for (let i = 0; i < N * 2; i++) { const x = (i + .5) / 2 - H, z = (j + .5) / 2 - H, t = get(x, z), k = 1 + clamp((hAt(x - .5, z - .5) - hAt(x + .5, z + .5)) * .35, -.35, .35) + (noise(x * .7, z * .7) - .5) * .12, o = occ[j * SN + i], c = t === T.water ? MC[0].map(v => v * (1.15 + clamp(hAt(x, z), -2, 0) * .3)) : o > .95 ? [150, 72, 56] : o > .4 ? [36, 66, 40] : MC[t]; img.data.set([c[0] * k, c[1] * k, c[2] * k, 255], (j * N * 2 + i) * 4); } mg.putImageData(img, 0, 0);

  const plotG = (() => { const m = new MB(95); for (const x of [-1.3, 1.3]) for (const z of [-1.5, .2]) m.cyl(x, 0, z, .05, .05, .75, 0x6a4630); m.tube([[-1.3, .62, .2], [-1.3, .55, -.6], [-1.3, .62, -1.5], [0, .5, -1.5], [1.3, .62, -1.5], [1.3, .55, -.6], [1.3, .62, .2]], .025, C(0xc9b07a), L.thatch, 5); m.cyl(0, 0, .25, .05, .05, 1.0, 0x6a4630); m.box(0, 1.05, .28, 1.1, .5, .06, 0x8a5a3c); m.box(0, 1.05, .32, .3, .3, .02, C(0xffd08a), L.plain, { e: 1.4 }); A.crate(m, .5); return m.geo(); })();
  const stallMeshes = STALLS.map((s, n) => { const y = hAt(s.x, s.z), a = geoAt(A.stall(n), s.x, y, s.z), b = geoAt(plotG, s.x, y, s.z); return { a, b }; });
  stallMeshes.forEach(s => { detail.still(s.a); detail.still(s.b); }); const setStalls = n => stallMeshes.forEach((s, i) => { detail.show(s.a, i < n); detail.show(s.b, i >= n); });

  return { mood, life, scene, houses, update, under, walkable, groundY, nodes, shrines, fishing, firework, map, npcs, water, relight, enter, setStalls, setLand, models, things: name => things.filter(h => h.name === name), base: BASE, moon, hemi, amb, spots, get, path, snap, wall, looks, hAt, inside, cheer: v => { cheer = Math.max(cheer, v); }, isWater: (x, z) => get(x, z) === T.water && hAt(x, z) < -.3, slide, hasWater: () => waterNear, seesWater, detail, fog: new THREE.Color(.010, .030, .040), range: [48, 130], lightCount: () => lights.length };
}
/* Spirits who queue at the player's stalls. */
export const GOODS = { rice: { price: 9 }, herb: { price: 10 }, fish: { price: 16 }, lantern: { price: 34 } };
export const spiritCrowds = scene => [beast('bunny', { seed: 31, robe: 0x7a4a9a, pat: 'star', hat: 'sack', eyes: 'happy', scarf: 0xe0b03c }), beast('fox', { seed: 32, robe: 0x2f7f8a, pat: 'wave', hold: 'lamp', hat: 'mask' }), ghost(), beast('cat', { seed: 33, robe: 0xc4503a, pat: 'blossom', hat: 'leaf', eyes: 'happy', patch: 0x4a4048 }), beast('tanuki', { seed: 34, robe: 0x3f62a0, pat: 'check', hat: 'straw', gourd: true }), beast('frog', { seed: 35, robe: 0xe0933a, pat: 'arrow', hat: 'flowers' })].map(g => new Crowd(g, 6, scene));

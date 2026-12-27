/* The Hollow: an organic cavern per floor, lit by torches, crystals and mushrooms.
   The Gloamwood is built here too: the same ground plan and the same dead, with trees for walls (wood.js). */
import * as THREE from 'three';
import { MB, C, L, rng, noise, Batcher, clamp, smooth, lerp, tint, mixc, hyp } from './mb.js';
import { U, Q, surf, dataTex, toHalf } from './gfx.js';
import { rockGeo } from './flora.js';
import { zombie, Crowd } from './chars.js';
import * as A from './build.js';
import { ODD } from './oddlings.js';
import { gang, ways } from './oddways.js';
import { TYPES, STATES, hits, crawler, wisp, puff, warden, elder, NEXT, PACKS, modOf, fanned } from './foes.js';
import { WOOD, HEART, woodKit, enjuFoe } from './wood.js';
import { RARE } from './rare.js';
import { teaGeo, fontGeo } from './curios.js';
import { lairId, LAIRS } from './lairdata.js';
import { beast } from './lairs.js';
import { hollow, woods } from './under.js';
import { copies } from './herd.js';
const LIGHTER = new Map(), lighter = (g, leaf) => LIGHTER.get(g) || (LIGHTER.set(g, copies(g, leaf)), LIGHTER.get(g));
/* one shaft of cool light from above, with real shadows. It goes from floor to floor with the player */
let SUN = null; const sunlight = () => { if (SUN) return SUN; const s = SUN = new THREE.DirectionalLight(0xa4c4dc, 1.75); s.castShadow = true; s.shadow.mapSize.setScalar(1536); Object.assign(s.shadow.camera, { left: -17, right: 17, top: 17, bottom: -17, near: 1, far: 60 }); s.shadow.bias = -.0006; s.shadow.normalBias = .045; return s; };

export const S = 44;
const CS = 2, W = S * CS, toW = i => (i - S / 2 + .5) * CS;
/* the ground plan of a lair, in cells from the middle: where you come in, three chambers, the hall. x is turned over for every other seed */
const LAIRMAP = [[0, 39, 2.6], [-8.5, 32.5, 4.0], [8, 27.5, 4.3], [-6.5, 21, 4.2], [1, 10, 6.9]];
const THEMES = [
  { name: 'Mossy Burrows', glow: 0x5affb0, floor: [.30, .95, 0, .30, 0, 0, .10], amb: [.035, .060, .050], fog: [.006, .018, .014] },
  { name: 'Bone Catacombs', glow: 0xffa040, floor: [0, 0, 0, .3, 1, 0, 0], amb: [.055, .044, .040], fog: [.016, .010, .007] },
  { name: 'Drowned Grotto', glow: 0x48c8ff, floor: [0, 0, .7, .2, 0, 0, .5], amb: [.032, .056, .078], fog: [.004, .014, .024] },
  { name: 'Ember Depths', glow: 0xff5a20, floor: [0, 0, 0, .2, 0, .8, .5], amb: [.066, .038, .030], fog: [.022, .008, .004] },
  { name: 'The Violet Dark', glow: 0xb060ff, floor: [0, 0, 0, .2, .4, 0, .9], amb: [.050, .036, .080], fog: [.012, .006, .024] },
];
let KIT = null, WM = null; const WOODM = () => WM ??= surf('solid'), SHAFT = softShaft(.55, .95, 5.4, 1.6), UPLIGHT = softShaft(1.1, .9, 5, 1.5);
/* a beam without a rim: thin cones inside one another, each a little brighter towards the ground */
function softShaft(r0, r1, h, g) { const N = 7, S1 = 20, Y = 6, p = [], c = [], ix = []; for (let n = 0; n < N; n++) { const k = .22 + .98 * n / (N - 1), b = p.length / 3; for (let j = 0; j <= Y; j++) for (let i = 0; i <= S1; i++) { const v = j / Y, a = i / S1 * 6.2832, r = (r1 + (r0 - r1) * v) * k * (1 + .05 * Math.sin(a * 3 + n)); p.push(Math.cos(a) * r, (v - .5) * h, Math.sin(a) * r); c.push(...Array(3).fill(Math.pow(1 - v, 1.5) * g * 1.25 / N * Math.min(1, .25 + v * 9))); } for (let j = 0; j < Y; j++) for (let i = 0; i < S1; i++) { const a = b + j * (S1 + 1) + i, q = a + S1 + 1; ix.push(a, q, a + 1, a + 1, q, q + 1); } } const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); o.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); o.setIndex(ix); return o; }
function kit() {
  if (KIT) return KIT;
  const g = (seed, f) => { const m = new MB(seed); f(m, m.R); return m.geo(); };
  KIT = {
    tea: teaGeo(), font: fontGeo(),
    rocks: [0, 1, 2, 3].map(i => rockGeo(400 + i)),
  };
  KIT.crowds = {}; for (const t of Object.keys(TYPES)) if (!TYPES[t].lair && !TYPES[t].odd) KIT.crowds[t] = new Crowd(({ crawler, wisp, puff, warden, enju: enjuFoe })[t]?.() || zombie(t), TYPES[t].boss ? 2 : 44);
  KIT.solid = surf('solid', { nocut: true }); /* a wall of rock thins out where it would stand between the lens and the hero */ KIT.wall = surf('solid'); KIT.ground = surf('ground');
  return KIT;
}

/* the oddlings are made when a floor first has them. Their light copy is drawn by hand too, so nothing has to be thinned while playing */
const oddCrowd = t => { const c = new Crowd(ODD[t](1), 40), far = c.dress(ODD[t](.5)); c.lod = [c.m.geometry, far, far]; c.light2 = true; return c; };

/* wild: null for a floor of the Hollow, 'wood' for the Gloamwood, 'heart' for the clearing in the middle of it. greens: the island's own pines, ferns and bushes */
export function buildLevel(depth, gfx, seed = 1000 + depth * 7919 + (Math.random() * 1e6 | 0), wild = null, greens = null, lair = null) {
  if (lair) wild = lair.wood ? 'wood' : null;
  const K = kit(), R = rng(seed), TI = lair ? lair.kit : Math.floor((depth - 1) / 2) % THEMES.length, theme = lair ? { name: lair.n, glow: lair.c, floor: lair.floor, amb: lair.amb, fog: lair.fog } : wild === 'heart' ? HEART : wild ? WOOD : THEMES[TI], boss = lair ? true : !wild && depth % 5 === 0, mod = wild || lair ? null : modOf(depth, seed), WK = wild ? woodKit() : null, H = wild ? woods(...(lair?.wood || [])) : hollow(TI);
  let g, region; const flip = seed & 1 ? 1 : -1, ROOMS = lair ? LAIRMAP.map(([x, y, r]) => [21.5 + x * flip, y, r]) : null, WAY = ROOMS, hall = (i, j) => lair && hyp(i - ROOMS[4][0], j - ROOMS[4][1]) < ROOMS[4][2] + 1.5;
  if (wild === 'heart') { /* a round clearing with one way in */
    g = Array.from({ length: S * S }, (_, k) => { const i = k % S, j = k / S | 0, a = Math.atan2(i - 21.5, j - 18), r = 7.6 + Math.sin(a * 3 + 1) * .7; return hyp(i - 21.5, j - 18) < r || (Math.abs(i - 21.5 - Math.sin(j * .5) * 1.1) < 1.7 && j > 18 && j < 38) ? 0 : 1; }); region = [...g.keys()].filter(k => !g[k]);
  } else if (lair) { /* three chambers on a winding way, and the great one at the end. Which side it winds to is the seed's choice */
    const near = (i, j) => { let d = 9; for (let n = 0; n < WAY.length - 1; n++) { const [ax, ay] = WAY[n], [bx, by] = WAY[n + 1], t = clamp(((i - ax) * (bx - ax) + (j - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2), 0, 1); d = Math.min(d, hyp(i - ax - (bx - ax) * t, j - ay - (by - ay) * t)); } return d; };
    g = Array.from({ length: S * S }, (_, k) => { const i = k % S, j = k / S | 0; if (i < 2 || j < 2 || i > S - 3 || j > S - 3) return 1; const e = (noise(i * .45 + seed % 97, j * .45) - .5) * 1.7; return ROOMS.some(([x, y, r]) => hyp(i - x, j - y) < r + e) || near(i, j) < 1.75 + e * .5 ? 0 : 1; }); region = [...g.keys()].filter(k => !g[k]);
  } else for (let attempt = 0; attempt < 30; attempt++) {
    g = Array.from({ length: S * S }, (_, k) => { const i = k % S, j = k / S | 0; return i < 2 || j < 2 || i > S - 3 || j > S - 3 || R() < .43 ? 1 : 0; });
    for (let it = 0; it < 4; it++) g = g.map((v, k) => { const i = k % S, j = k / S | 0; if (i < 2 || j < 2 || i > S - 3 || j > S - 3) return 1; let n = 0; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) n += g[(j + b) * S + i + a]; return n >= 5 ? 1 : 0; });
    const seen = new Int32Array(S * S).fill(-1); let best = [];
    for (let k = 0; k < S * S; k++) { if (g[k] || seen[k] >= 0) continue; const q = [k]; seen[k] = 0; for (let h = 0; h < q.length; h++) for (const d of [1, -1, S, -S]) { const n = q[h] + d; if (!g[n] && seen[n] < 0) { seen[n] = 0; q.push(n); } } if (q.length > best.length) best = q; }
    region = best; if (region.length > S * S * .34) break;
  }
  g.fill(1); region.forEach(k => g[k] = 0);
  const open = k => [1, -1, S, -S, S + 1, S - 1, 1 - S, -1 - S].filter(d => !g[k + d]).length;
  /* in the wood single old trees stand about in the open: ground to dodge round, and never a dead end */
  if (wild === 'wood') { for (const k of region) if (open(k) === 8 && R() < .085 && !(lair && (hall(k % S, k / S | 0) || k / S > 36))) g[k] = 1; region = region.filter(k => !g[k]); }
  const roomy = region.filter(k => open(k) === 8);
  const spotOf = (x, y) => { let b = region[0], bd = 1e9; for (const k of region) { const d = hyp(k % S - x, (k / S | 0) - y) - open(k) * .2; if (d < bd) { bd = d; b = k; } } return b; };
  const start = lair ? spotOf(ROOMS[0][0], ROOMS[0][1]) : wild === 'heart' ? 36 * S + 21 + Math.round(Math.sin(18) * 1.1) : roomy.length ? roomy[R() * roomy.length | 0] : region[0], dist = new Int32Array(S * S).fill(-1); dist[start] = 0; const q = [start];
  for (let h = 0; h < q.length; h++) for (const d of [1, -1, S, -S]) { const n = q[h] + d; if (!g[n] && dist[n] < 0) { dist[n] = dist[q[h]] + 1; q.push(n); } }
  let exit = q[q.length - 1]; for (let h = q.length - 1; h > q.length * .7; h--) if (open(q[h]) === 8) { exit = q[h]; break; } if (wild === 'heart') exit = 12 * S + 21; if (lair) exit = spotOf(ROOMS[4][0], ROOMS[4][1] - ROOMS[4][2] + 1.4);
  const at = k => ({ x: toW(k % S), z: toW(k / S | 0) }), cell = (x, z) => { const i = Math.floor(x / CS + S / 2), j = Math.floor(z / CS + S / 2); return i < 0 || j < 0 || i >= S || j >= S ? 1 : g[j * S + i]; };

  const scene = new THREE.Scene(), own = [], fog = new THREE.Color(...theme.fog); scene.background = fog;
  /* walls are one displaced surface, grown from the blurred cell mask */
  const mask = (x, z) => { const u = x / CS + S / 2 - .5, v = z / CS + S / 2 - .5, i = Math.floor(u), j = Math.floor(v), f = u - i, h = v - j, c = (a, b) => a < 0 || b < 0 || a >= S || b >= S ? 1 : g[b * S + a], s = t => t * t * (3 - 2 * t); return lerp(lerp(c(i, j), c(i + 1, j), s(f)), lerp(c(i, j + 1), c(i + 1, j + 1), s(f)), s(h)); };
  /* the further from open ground, the higher the rock closes in; and the way that feet have worn from stair to stair */
  const far0 = new Uint8Array(S * S).fill(9); { let ring = region.slice(); ring.forEach(k => far0[k] = 0); for (let d = 1; d < 5; d++) { const nx = []; for (const k of ring) for (const q of [1, -1, S, -S]) { const w = k + q; if (w >= 0 && w < S * S && far0[w] === 9) { far0[w] = d; nx.push(w); } } ring = nx; } }
  const over = (f, x, z) => { const u = x / CS + S / 2 - .5, v = z / CS + S / 2 - .5, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, c = (p, q) => p < 0 || q < 0 || p >= S || q >= S ? 0 : f[q * S + p]; return lerp(lerp(c(i, j), c(i + 1, j), a), lerp(c(i, j + 1), c(i + 1, j + 1), a), b); }, rise = (x, z) => Math.min(3, over(far0, x, z));
  const trod = new Float32Array(S * S); { let k = exit; while (k !== start && k !== undefined) { trod[k] = 1; const h = k; k = [1, -1, S, -S].map(d => h + d).find(q => dist[q] === dist[h] - 1); } trod[start] = 1; }
  const RES = 3, n = W * RES + 1, HG = new Float32Array(n * n), p = new Float32Array(n * n * 3), nn = new Float32Array(n * n * 3), ix = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = i / RES - W / 2, z = j / RES - W / 2, w = noise(x * .8, z * .8), m = mask(x + (w - .5) * .7, z + (noise(x * .8 + 30, z * .8) - .5) * .7); if (wild) { HG[j * n + i] = smooth(.40, .85, m) * (.45 + noise(x * .3, z * .3) * .75) + (noise(x * .9, z * .9) - .5) * .16 + smooth(.4, .6, m) * (noise(x * 2.1, z * 2.1) - .5) * .22; continue; } let h = smooth(.62, 1, m) * (2.2 + rise(x, z) * 1.7 + noise(x * .35, z * .35) * 1.4); h += smooth(.62, .8, m) * (noise(x * 1.9, z * 1.9) - .5) * .5; h += (noise(x * .7, z * .7) - .5) * .10; HG[j * n + i] = h; }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = (j * n + i) * 3, h = (a, b) => HG[clamp(b, 0, n - 1) * n + clamp(a, 0, n - 1)]; p.set([i / RES - W / 2, h(i, j), j / RES - W / 2], k); const nx = h(i - 1, j) - h(i + 1, j), nz = h(i, j - 1) - h(i, j + 1), y = 2 / RES, l = Math.hypot(nx, y, nz); nn.set([nx / l, y / l, nz / l], k); if (i < n - 1 && j < n - 1) { const a = j * n + i; ix.push(a, a + n, a + 1, a + 1, a + n, a + n + 1); } }
  const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.BufferAttribute(p, 3)); gg.setAttribute('normal', new THREE.BufferAttribute(nn, 3)); gg.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * n * 2), 2)); gg.setIndex(ix); own.push(gg);
  const gm = new THREE.Mesh(gg, K.ground); gm.receiveShadow = true; scene.add(gm); const sun = sunlight(); scene.add(sun, sun.target);
  const shine = (x, z) => { const q = 17 / 768 * 8; x = Math.round(x / q) * q; z = Math.round(z / q) * q; if (sun.target.position.x === x && sun.target.position.z === z && sun.parent === scene) return; sun.target.position.set(x, 0, z); sun.position.set(x + 15, 26, z + 12); sun.updateMatrixWorld(); sun.target.updateMatrixWorld(); };

  const B = new Batcher(wild ? 20 : 16), glow = C(theme.glow), lights = [], light = (x, y, z, c, i, r, free) => lights.push({ x, y, z, c, i, r, free });
  const one = (n, g) => B.kind(n, (Array.isArray(g) ? g : [g]).map(q => [q, n.startsWith('wall') && !wild ? K.wall : K.solid])), many = n => H[n]?.forEach((q, i) => one(n + i, q)); ['wall', 'low', 'spike', 'crystal', 'mush', 'litter', 'bones', 'grave'].forEach(many); ['lamp', 'prop', 'candle', 'log', 'jars', 'roots'].forEach(n => H[n] && one(n, H[n]));
  /* a wood in autumn has autumn's trees and bushes, under the same names */ const FALL = lair?.mood === 'embers' ? { pine0: 'maple0', pine1: 'gold0', bush0: 'redbush0' } : {}, grown = greens; if (greens) greens = k => grown(FALL[k] || k) || grown(k);
  const G = ['pine0', 'pine1', 'fern0', 'fern1', 'fern2', 'bush0'].filter(k => greens?.(k)); G.forEach(k => B.kind(k, greens(k))); const has = k => G.includes(k), two = k => k + (R() * 2 | 0), green = [1, .25, .7, 0, .15][TI] || 0;
  const far = (k, r) => dist[k] > r && k !== exit && !hall(k % S, k / S | 0);
  if (wild) plantWood(); else for (const k of region) {
    const { x, z } = at(k), W4 = [[1, 1, 0], [-1, -1, 0], [S, 0, 1], [-S, 0, -1]].filter(([d]) => g[k + d]);
    for (const [, ox, oz] of W4) { const s = .94 + R() * .22; B.add('wall' + (R() * 4 | 0), x + ox * 1.24, -.08, z + oz * 1.24, [s, .86 + R() * .42, s], Math.atan2(-ox, -oz) + (R() - .5) * .22); }
    if (W4.length) { const [, ox, oz] = W4[R() * W4.length | 0], r = R(), side = (R() - .5) * 1.1, wx = x + ox * .62 + oz * side, wz = z + oz * .62 + ox * side;
      if (r < .09) { B.add(two('crystal'), wx, .02, wz, .9 + R() * .7, R() * 6); light(wx - ox * .6, .8, wz - oz * .6, glow, 2.4, 7.5, true); }
      else if (r < .22) { B.add(two('mush'), wx, .02, wz, .8 + R() * .9, R() * 6); light(wx - ox * .5, .5, wz - oz * .5, glow, 1.2, 5, true); }
      else if (r < .31) { B.add('lamp', wx, 0, wz, 1, Math.atan2(-ox, -oz) - Math.PI / 2); light(wx - ox * .45, 1.7, wz - oz * .45, [1, .52, .20], 3.0, 8, true); }
      else if (r < .45) B.add(two('spike'), wx, 0, wz, .55 + R() * .55, R() * 6); else if (r < .50) B.add(two('bones'), x + ox * .35, .02, z + oz * .35, 1, R() * 6);
      if (R() < .6) B.add(two('litter'), x + ox * .5 + (R() - .5), 0, z + oz * .5 + (R() - .5), .8 + R() * .6, R() * 6);
      for (let i = 0; i < 2; i++) if (R() < green * .7 && has('fern2')) B.add(R() < .45 ? 'fern1' : 'fern2', x + ox * (.3 + R() * .4) + (R() - .5) * 1.2, 0, z + oz * (.3 + R() * .4) + (R() - .5) * 1.2, .5 + R() * .5, R() * 6); }
    else if (far(k, 3) && R() < .022) { B.add('prop', x, 0, z, 1, R() < .5 ? 0 : Math.PI / 2); light(x, 1.9, z, A.WARM, 2.7, 8, true); } else if (R() < .025) B.add(two('bones'), x + R() - .5, .01, z + R() - .5, 1, R() * 6); else if (!trod[k] && R() < .34) B.add(two('litter'), x + R() - .5, 0, z + R() - .5, .6 + R() * .6, R() * 6); if (!trod[k] && R() < green * .35 && has('fern2')) B.add(R() < .3 ? 'fern1' : 'fern2', x + R() * 2 - 1, 0, z + R() * 2 - 1, .4 + R() * .45, R() * 6);
  }
  /* old jars and roots along the foot of the walls, from a dice of their own so that the floors people share stay the same */
  if (!wild) { const D = rng(seed + 71), S0 = at(start); for (const k of region) { const { x, z } = at(k), r = D(), a = D(), w = [[1, 1, 0], [-1, -1, 0], [S, 0, 1], [-S, 0, -1]].find(([d]) => g[k + d]); if (!w || k === exit || trod[k] || r > .13 || hyp(x - S0.x, z - S0.z) < 3.6) continue; const ox = w[1], oz = w[2]; if (r < .08) B.add('roots', x + ox * .72, -.02, z + oz * .72, .8 + a * .5, Math.atan2(-ox, -oz)); else B.add('jars', x + ox * .45, .01, z + oz * .45, .8 + a * .3, a * 6.28); } }
  /* trees stand thick along the paths and thin out where nobody can see. Candles on stumps mark the way from the gate to the far end: somebody keeps lighting them */
  function plantWood() {
    H.bare.forEach((t, i) => B.kind('dead' + i, [[t, WOODM()]])); const crown = greens?.('pine0')?.[1]?.[1]; H.old.forEach(([t, l], i) => B.kind('old' + i, crown ? [[t, WOODM()], [l, crown]] : [[t, WOODM()]])); const cold = lair?.mood === 'embers' ? [1, .56, .30] : lair ? [.50, .85, .62] : [.30, .50, 1];
    const near = (k, r) => { const i = k % S, j = k / S | 0; for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) { const u = i + a, v = j + b; if (u >= 0 && v >= 0 && u < S && v < S && !g[v * S + u]) return true; } return false; }, way = new Set(); { let k = exit; while (k !== start) { way.add(k); k = [1, -1, S, -S].map(d => k + d).find(q => dist[q] === dist[k] - 1); } }
    let n = 0, steps = 0; for (const k of way) if (++steps % 6 === 3) { const d = [1, -1, S, -S].find(q => !way.has(k + q) && !g[k + q]), c = at(d ? k + d : k), x = c.x + (R() - .5) * .8, z = c.z + (R() - .5) * .8; if (hyp(x - at(exit).x, z - at(exit).z) < 3) continue; B.add('candle', x, .02, z, .8 + R() * .3, R() * 6); light(x, 1, z, [1, .50, .16], 1.9, 7.5, true); }
    for (let k = 0; k < S * S; k++) {
      const { x, z } = at(k), jx = x + (R() - .5) * .9, jz = z + (R() - .5) * .9, r = R(), y = smooth(.4, .85, mask(jx, jz)) * .7;
      if (g[k]) { const e = near(k, 1), f = !e && near(k, 2); if (!e && !f && !near(k, 5)) continue; if (e && [1, -1, S, -S].every(d => !g[k + d])) { B.add('dead' + (n++ % 5 === 2 ? 3 : R() * 3 | 0), x, -.05, z, .95 + R() * .4, R() * 6.28); if (has('fern0')) for (let i = 0; i < 2; i++) B.add(two('fern'), x + (R() - .5) * 2, 0, z + (R() - .5) * 2, .5 + R() * .4, R() * 6); continue; }
        if (e ? r < .34 : f ? r < .34 : r < .16) B.add('old' + (R() * 3 | 0), jx, y - .15, jz, .85 + R() * .45, R() * 6.28); else if (e ? r < .60 : f ? r < .46 : r < .20) B.add('dead' + (n++ % 9 === 4 ? 3 : R() * 3 | 0), jx, y - .15, jz, (e ? .78 : .95) + R() * .45, R() * 6.28); else if (has('pine0') && (e ? r < .74 : r < .80)) B.add('pine' + (R() * 2 | 0), jx, y - .1, jz, .62 + R() * .5, R() * 6);
        if (e) { if (R() < .55 && has('bush0')) B.add('bush0', x + (R() - .5) * 1.6, y * .8, z + (R() - .5) * 1.6, .8 + R() * .6, R() * 6); if (R() < .35) { const s = .3 + R() * .45; B.add(two('litter'), x + (R() - .5) * 1.7, y * .7, z + (R() - .5) * 1.7, 1 + s, R() * 6); } if (R() < .10) { B.add(two('mush'), jx, y * .8, jz, .9 + R() * .8, R() * 6); light(jx, .8, jz, lair?.mood === 'embers' ? [1, .45, .2] : [.22, .75, 1], 1.5, 6, true); } }
        continue; }
      if (!trod[k] && has('fern2')) for (let i = 0; i < 3; i++) if (R() < .5) B.add('fern' + (R() < .2 ? 0 : R() < .4 ? 1 : 2), x + R() * 2 - 1, 0, z + R() * 2 - 1, .5 + R() * .55, R() * 6); if (r < .14 && !trod[k]) B.add(two('litter'), jx, 0, jz, .7 + R() * .5, R() * 6); else if (r < .19 && far(k, 3)) B.add(two('bones'), jx, 0, jz, 1, R() * 6); else if (r < .215 && far(k, 4) && !way.has(k)) B.add(two('grave'), jx, 0, jz, .8 + R() * .3, (R() - .5) * 1.2); else if (r < .235 && far(k, 4) && !way.has(k)) B.add('log', jx, 0, jz, .8 + R() * .3, R() * 6); else if (r < .25) B.add(two('mush'), jx, .01, jz, .5 + R() * .5, R() * 6);
      if (open(k) === 8 && R() < .06) light(x, 4.2, z, cold, 3.4, 11, true);
    }
  }
  const mesh = (geo, x, z) => { const l = (Array.isArray(geo) ? geo : [geo]).map(q => { const m = new THREE.Mesh(q, K.solid); m.castShadow = m.receiveShadow = true; return m; }), m = l.length > 1 ? new THREE.Group().add(...l) : l[0]; m.position.set(x, 0, z); scene.add(m); return m; };
  const cells = region.filter(k => far(k, 4)), take = () => cells.splice(R() * cells.length | 0, 1)[0], crystals = [], forage = [];
  const EMBER = H.ember || hollow(0).ember; if (wild && !lair) growRare(); else for (let i = 0; i < (5 + Math.min(6, depth)) * (mod?.id === 'veins' ? 2.2 : 1) && cells.length; i++) { const c = at(take()), m = mesh(EMBER, c.x, c.z); m.rotation.y = R() * 6; light(c.x, .7, c.z, [1, .40, .10], 1.5, 5, true); crystals.push({ ...c, m, hp: 2 }); }
  /* the closer to the far end, the better the pickings: peppers from the start, truffles from a third of the way, honey only in the last third */
  function growRare() {
    const last = Math.max(...region.map(k => dist[k])), put = (k, n, lo, hi) => { for (let i = 0; i < n; i++) { const c = cells.filter(q => open(q) >= 7 && dist[q] >= last * lo && dist[q] <= last * hi && !forage.some(f => hyp(f.x - at(q).x, f.z - at(q).z) < 7)); if (!c.length) return; const q = c[R() * c.length | 0]; cells.splice(cells.indexOf(q), 1); const p = at(q), m = mesh(WK.herb[k], p.x, p.z), col = C(RARE[k].c); m.rotation.y = R() * 6; m.scale.setScalar(1.25); light(p.x, 1, p.z, col, 2.2, 6.5, true); const shaft = new THREE.Mesh(SHAFT, new THREE.MeshBasicMaterial({ color: RARE[k].c, vertexColors: true, transparent: true, opacity: .055, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); shaft.position.set(p.x, 2.6, p.z); shaft.layers.set(1); own.push(shaft.material); scene.add(shaft); forage.push({ ...p, k, m, shaft, got: false }); } };
    if (wild === 'heart') return; put('honey', 2, .68, 1); put('truffle', 3, .34, .9); put('pepper', 4, .12, .7);
  }
  let chest = null; if (cells.length && wild !== 'heart') { const c = at(take()); chest = { ...c, m: mesh(H.chest, c.x, c.z), open: false }; light(c.x, 1, c.z + .8, [1, .75, .3], 1.4, 4, true); }
  const up = at(start), down = at(exit); /* the way in faces the way on, so whoever arrives looks along the path with the gate behind them */
  { const w = [start]; for (let k = 0; k < 4; k++) { const n = [1, -1, S, -S].map(d => w[k] + d).find(q => trod[q] && !w.includes(q)); if (n === undefined) break; w.push(n); } const b = at(w[Math.min(wild ? 2 : 4, w.length - 1)]), h = at(w[Math.min(2, w.length - 1)]); up.ry = Math.atan2(h.x - up.x, h.z - up.z); up.to = b; up.look = wild ? up.ry : Math.atan2(b.x - up.x, b.z - up.z); }
  mesh(H.up, up.x, up.z).rotation.y = up.ry; mesh(H.down, down.x, down.z); shine(up.x, up.z); light(up.x, 2.2, up.z, A.WARM, 2.7, 8, true); light(down.x, 1, down.z, boss ? [1, .1, .08] : [.25, 1, .75], 3.2, 9, true);
  const stairGlow = new THREE.Mesh(UPLIGHT, new THREE.MeshBasicMaterial({ color: boss ? 0xff2020 : 0x40ffc0, vertexColors: true, transparent: true, opacity: .06, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); stairGlow.position.set(down.x, 2.4, down.z); stairGlow.layers.set(1); own.push(stairGlow.material); scene.add(stairGlow);
  /* only what was laid out here may be thrown away afterwards: the hero, the sparks and the dead travel on from floor to floor */
  const before = new Set(scene.children); B.build(scene); const made = scene.children.filter(o => !before.has(o) && o.isInstancedMesh);

  /* what is further off is drawn from lighter copies, and only what is near throws a shadow */
  const thin = made.map(m => { const s = m.boundingSphere; return { m, x: s.center.x, z: s.center.z, r: s.radius, l: lighter(m.geometry, !!m.material.map), at: 0 }; }); let thinT = 0;
  const lighten = (x, z) => { for (const e of thin) { const d = hyp(e.x - x, e.z - z) - e.r * .75, k = d < (wild ? 5 : 8) ? 0 : d < (wild ? 15 : 25) ? 1 : 2; if (k !== e.at) { e.at = k; e.m.geometry = e.l[k]; } e.m.castShadow = d < 11; } }; lighten(up.x, up.z);

  /* zombies */
  const roll = R, zombies = [], hpMul = wild === 'heart' ? 1 + (depth - 1) * .20 : 1 + (depth - 1) * .16, dmgMul = (1 + (depth - 1) * .09) * (mod?.id === 'glass' ? 1.5 : 1); for (const c of Object.values(K.crowds)) scene.add(c.m);
  const spawn = (type, c, old, pack = -1, R = roll) => { const t = old ? elder(type) : TYPES[type]; zombies.push({ type, t, pack, x: c.x, z: c.z, hp: t.hp * hpMul, max: t.hp * hpMul, dmg: t.dmg * dmgMul, state: 'idle', timer: 0, kx: 0, kz: 0, flash: 0, wx: 0, wz: 0, ph: R() * 6, ry: R() * 6, lean: 0, id: zombies.length, ak: 0, n: 0, far: 4, slowT: 0 }); };
  const spots = region.filter(k => dist[k] > (wild ? 6 : 8)), prize = forage.filter(f => f.k === 'honey'), count = wild === 'heart' || lair ? 0 : wild ? Math.min(30, 13 + depth * 2) : Math.min(34, 8 + depth * 2);
  /* the dead go about in packs of two or three, with quiet ground in between. The first one keeps an eye on the chest */
  const heart = [], free = k => !g[k], ring1 = [0, 1, -1, S, -S, S + 1, -S - 1, S - 1, 1 - S], may = PACKS.filter(q => q[0] <= depth), late = may.slice(-7);
  for (let n = 0, tries = 0; zombies.length < count && spots.length && tries < 160; tries++) {
    const post = prize[n], home = !!post || (!wild && !n && chest && depth > 1 && !boss), k = home ? 0 : spots.splice(R() * spots.length | 0, 1)[0], c = post ? { x: post.x, z: post.z } : home ? { x: chest.x, z: chest.z } : at(k); if (!home && heart.some(h => hyp(h.x - c.x, h.z - c.z) < 7.5 - tries * .03)) continue;
    const from = R() < .6 ? late : may, q = from[R() * from.length | 0][1], old = depth > 2 && (home || R() < .16), k0 = Math.floor(c.z / CS + S / 2) * S + Math.floor(c.x / CS + S / 2); heart.push(c); q.forEach((t, i) => { const o = ring1.map(d => k0 + d).filter(free), p = at(o[(i * 3 + (home ? 1 : 0)) % o.length] ?? k0); spawn(t, { x: p.x + (R() - .5) * .8, z: p.z + (R() - .5) * .8 }, old && i === 0, n); }); n++;
  }
  /* a lair: its own kind in each chamber, one more of them as the way goes on, and an elder before the last. The ruler waits in the hall with a few who only watch, until half time */
  const strew = (x, y, n, r, f) => { for (let i = 0; i < n; i++) { const a = i / n * 6.283 + R() * .8, p = at(spotOf(x + Math.cos(a) * r, y + Math.sin(a) * r)); f({ x: p.x + (R() - .5) * .8, z: p.z + (R() - .5) * .8 }, i); } };
  if (lair) { const [fk] = lair.foe, [bk] = lair.boss; for (const t of [fk, bk]) scene.add((K.crowds[t] ??= new Crowd(beast(t), TYPES[t].boss ? 1 : 30)).m); [1, 2, 3].forEach(n => { heart.push(at(spotOf(ROOMS[n][0], ROOMS[n][1]))); strew(ROOMS[n][0], ROOMS[n][1], 2 + n, 1.7, (p, i) => spawn(fk, p, n === 3 && i === 0, n)); });
    const [hx, hy, hr] = ROOMS[4], c = at(spotOf(hx, hy)); spawn(bk, c); const Z = zombies[zombies.length - 1]; Z.calm = true; Z.ry = Math.atan2(at(spotOf(ROOMS[3][0], ROOMS[3][1])).x - c.x, at(spotOf(ROOMS[3][0], ROOMS[3][1])).z - c.z); strew(hx, hy, 4, hr - 1.6, p => { spawn(fk, p); const z = zombies[zombies.length - 1]; z.calm = 'late'; z.ry = Math.atan2(c.x - z.x, c.z - z.z); }); }
  else if (boss) spawn('king', down);
  /* in the clearing somebody is pouring tea. Nobody moves until the talking is over */
  if (wild === 'heart') { const c = at(17 * S + 21); spawn('enju', c); for (const [i, j] of [[15, 15], [28, 15], [16, 22], [27, 22]]) spawn('walker', at(j * S + i), false, 1); for (const z of zombies) { z.calm = true; z.ry = z.type === 'enju' ? 0 : Math.atan2(c.x - z.x, c.z - z.z); } }

  /* the oddlings come last and throw dice of their own. Everything above stays where it was, so a friend whose game does not know them yet still meets a foe in the same place;
     those they bring along stand at the end of the roster, where an older game does not look */
  if (wild !== 'heart') { const D = rng(seed + 137), odd = (t, c, n, late) => { D(); const k0 = Math.floor(c.z / CS + S / 2) * S + Math.floor(c.x / CS + S / 2), o = ring1.map(d => k0 + d).filter(free), p = at(o[D() * o.length | 0] ?? k0); spawn(t, { x: p.x + (D() - .5) * .8, z: p.z + (D() - .5) * .8 }, false, n, D); }; for (let i = 0; i < 5; i++) D();
    if (lair) { if (lair.also) for (const n of [1, 2, 2, 3]) odd(lair.also, heart[n - 1], n); }
    else { let any = 0; const N = heart.length; for (let n = 0; n < N; n++) { const m = zombies.filter(z => z.pack === n); let q = gang(m.map(z => z.type), depth, wild, D); if (!q && !any && n === N - 1) while (!(q = gang(['walker'], depth, wild, D))); if (!q) continue; any++; m.forEach((z, i) => { const t = q[i % q.length]; if (t === z.type) return; z.type = t; z.t = z.t.elder ? elder(t) : TYPES[t]; z.hp = z.max = z.t.hp * hpMul; z.dmg = z.t.dmg * dmgMul; }); for (let i = m.length; i < q.length && zombies.length < 41; i++) odd(q[i], m[0], n); } }
    for (const z of zombies) if (z.t.odd && !K.crowds[z.type]) scene.add((K.crowds[z.type] = oddCrowd(z.type)).m); }

  const roster = zombies.slice(); // by id, so friends can agree on who is still up

  /* a spring on every third floor: one good drink */
  let font = null; if (lair) { const p = at(spotOf(ROOMS[3][0] + 2.4 * flip, ROOMS[3][1] + 1.4)); font = { ...p, m: mesh(K.font, p.x, p.z) }; light(p.x, 1.2, p.z + .4, [.3, .85, 1], 3, 8, true); for (const z of zombies) if (hyp(z.x - p.x, z.z - p.z) < 1.5) z.z += 2; } else if (depth % 3 === 0 && !boss && !wild) { const c = roomy.filter(k => dist[k] > 7 && k !== exit).map(at).filter(c => ![chest, ...crystals].some(o => o && hyp(o.x - c.x, o.z - c.z) < 3.4)); if (c.length) { font = c[R() * c.length | 0]; font.m = mesh(K.font, font.x, font.z); light(font.x, 1.2, font.z + .4, [.3, .85, 1], 3, 8, true); for (const z of zombies) if (hyp(z.x - font.x, z.z - font.z) < 1.5) z.z += 2; } }
  /* on every fourth floor somebody has laid the table (odd.js) */
  let tea = null; if (depth % 4 === 0 && !wild && !lair) { const c = roomy.filter(k => dist[k] > 9 && k !== exit).map(at).filter(c => !(chest && hyp(chest.x - c.x, chest.z - c.z) < 4) && !crystals.some(o => hyp(o.x - c.x, o.z - c.z) < 3)); if (c.length) { tea = c[R() * c.length | 0]; mesh(K.tea, tea.x, tea.z); light(tea.x - .6, 1.4, tea.z - .4, A.WARM, 3, 8, true); for (const z of zombies) if (hyp(z.x - tea.x, z.z - tea.z) < 6 && z.type !== 'king') { const f = spots.length ? at(spots.splice(R() * spots.length | 0, 1)[0]) : down; z.x = f.x; z.z = f.z; } } }

  /* light field and splats for this floor */
  const SN = W * 2, occ = new Uint8Array(SN * SN), hh = new Float32Array(SN * SN), sa = new Uint8Array(SN * SN * 4), sb = new Uint8Array(SN * SN * 4);
  for (let j = 0; j < SN; j++) for (let i = 0; i < SN; i++) { const x = (i + .5) / 2 - W / 2, z = (j + .5) / 2 - W / 2, m = mask(x, z), k = j * SN + i, rk = wild ? 0 : smooth(.3, .55, m), v = noise(x * .5, z * .5); occ[k] = smooth(.5, .72, m) * (wild ? 70 : 255); hh[k] = 0; const f = theme.floor.map((a, b) => a * (1 - rk) * (.6 + (b % 2 ? v : 1 - v) * .8)), tr = smooth(.30, .62, over(trod, x + (v - .5) * 1.6, z + (noise(x * .5 + 40, z * .5) - .5) * 1.6)) * (1 - rk); for (let c = 0; c < 8; c++) f[c] = lerp(f[c] || 0, c === 3 ? 1.25 : 0, tr * .92); f[6] += rk * 1.2; for (let c = 0; c < 4; c++) { sa[k * 4 + c] = Math.min(255, f[c] * 200); sb[k * 4 + c] = Math.min(255, (f[4 + c] || 0) * 200); } }
  const tx = [dataTex(occ, SN, SN, THREE.RedFormat, THREE.UnsignedByteType), dataTex(toHalf(hh), SN, SN, THREE.RedFormat, THREE.HalfFloatType), dataTex(sa, SN, SN, THREE.RGBAFormat, THREE.UnsignedByteType), dataTex(sb, SN, SN, THREE.RGBAFormat, THREE.UnsignedByteType)], rt = gfx.bake(lights, W, W * Q.lf * 1.5, tx[0]);
  const enter = () => { U.uLFA.value = rt.textures[0]; U.uLFB.value = rt.textures[1]; U.uOcc.value = tx[0]; U.uHgt.value = tx[1]; U.uSplA.value = tx[2]; U.uSplB.value = tx[3]; U.uSize.value = W; U.uCave.value = wild ? .59 : 1; U.uAmb.value.setRGB(...theme.amb); U.uDynP.value.forEach(v => v.w = 0); };
  scene.add(new THREE.HemisphereLight(theme.glow, 0x201814, .16));

  const walkable = (x, z) => !cell(x, z) && !(font && Math.abs(x - font.x) < .8 && Math.abs(z - font.z) < .8) && !(tea && Math.abs(x - tea.x) < .55 && z - tea.z > -1.1 && z - tea.z < .4);
  const map = document.createElement('canvas'); map.width = map.height = S * 4; const mg = map.getContext('2d'), im = mg.createImageData(S * 4, S * 4); for (let j = 0; j < S * 4; j++) for (let i = 0; i < S * 4; i++) { const m = mask((i + .5) / 2 - W / 2, (j + .5) / 2 - W / 2), v = m < .5 ? 118 - m * 60 : m < .64 ? wild ? 60 : 172 : 20; im.data.set(wild ? [v * .72, v * .98, v * .86, 255] : [v, v * .9, v * .8, 255], (j * S * 4 + i) * 4); } mg.putImageData(im, 0, 0);
  for (const [k, c] of [[start, '#ffd080'], [exit, '#50ffd0']]) { mg.fillStyle = c; mg.beginPath(); mg.arc((k % S + .5) * 4, ((k / S | 0) + .5) * 4, 5, 0, 7); mg.fill(); }

  function dispose() { own.forEach(o => o.dispose()); tx.forEach(t => t.dispose()); rt.dispose(); made.forEach(o => o.dispose()); sun.removeFromParent(); }
  const shots = [];
  /* pl: this player. others: friends on the floor. When a friend's game leads (L.slave), the dead are only moved to where that game says.
     Each game checks blows against its own player, using the shape painted on the ground. */
  function fire(z, pl, onHit, struck) { const a = z.t.atk[z.ak]; if (a.s === 'bolt') { /* never beyond somebody who stands right against it */ const g = Math.min(.7, hyp(pl.x - z.x, pl.z - z.z)); for (const q of fanned(z, a)) shots.push({ x: z.x + Math.sin(q) * g, z: z.z + Math.cos(q) * g, vx: Math.sin(q) * 8.5, vz: Math.cos(q) * 8.5, life: 2.2, dmg: z.dmg, c: z.t.shot }); } else if (hits(z, pl.x, pl.z)) onHit(z.dmg, z); struck?.(z); }
  const wake = mod?.id === 'sleep' ? 3.6 : 11, pace = mod?.id === 'swift' ? 1.22 : 1;
  function update(dt, t, pl, onHit, others = [], struck) {
    shine(pl.x, pl.z); if ((thinT -= dt) < 0) { thinT = .25; lighten(pl.x, pl.z); } let busy = 0; for (const z of zombies) if (z.state === 'windup' && !z.t.keep && !z.t.boss) busy++; const most = depth > 7 ? 3 : 2;
    const cr = K.crowds; for (const k in cr) cr[k].begin();
    for (let i = shots.length - 1; i >= 0; i--) { const s = shots[i]; s.x += s.vx * dt; s.z += s.vz * dt; if ((s.life -= dt) <= 0 || !walkable(s.x, s.z)) shots.splice(i, 1); else if (!s.mine && hyp(s.x - pl.x, s.z - pl.z) < .55) { shots.splice(i, 1); onHit(s.dmg); } }
    for (const z of zombies) {
      if (z.t.boss && z.t !== NEXT[z.type] && z.hp < z.max * .5) { z.t = NEXT[z.type]; L.rage?.(z); } if (z.calm && (z.hp < z.max || (L.slave && z.net && z.net[3] !== 'idle'))) { if (z.calm === 'late') { z.calm = false; z.state = 'chase'; } else L.rouse(); } if (z.calm && !L.slave) { z.state = 'idle'; show(z, dt, t, 0, cr); continue; }
      let T0 = pl, dx = pl.x - z.x, dz = pl.z - z.z, d = hyp(dx, dz) || .001; for (const o of others) { const l = hyp(o.x - z.x, o.z - z.z) || .001; if (l < d - .3) { d = l; T0 = o; } } dx = T0.x - z.x; dz = T0.z - z.z; let mx = 0, mz = 0; z.timer -= dt; z.slowT -= dt; const slow = z.slowT > 0 ? .45 : 1, T = z.t;
      if (L.slave) {
        if (z.net) { const [nx, nz, nr, st, ak] = z.net, ex = nx - z.x, ez = nz - z.z, k = hyp(ex, ez) > 6 ? 1 : 1 - Math.exp(-dt * 9), go = k === 1 ? 0 : Math.min(1.4, hyp(ex, ez) * k / Math.max(dt, .001)); z.x += ex * k; z.z += ez * k; if (st === 'windup' && z.state !== 'windup') { z.ak = ak; z.left = T.atk[ak].wind; } if (z.state === 'windup' && st === 'recover' && !z.stag) fire(z, pl, onHit, struck); z.state = st; z.left -= dt; z.ph += dt * go * (z.t.boss ? 2 : 3.4); let a = nr - z.ry; a = Math.atan2(Math.sin(a), Math.cos(a)); z.ry += a * Math.min(1, dt * 14); z.go = go; }
        show(z, dt, t, z.go || 0, cr); continue;
      }
      if (z.state === 'idle') { if (d < wake || z.hp < z.max) { z.state = 'chase'; z.timer = 0; if (z.pack >= 0) for (const o of zombies) if (o.pack === z.pack && o.state === 'idle') o.state = 'chase'; } else { if (z.timer < 0) { z.timer = 1 + Math.random() * 3; const a = Math.random() * 6.3, s = Math.random() < .5 ? .5 : 0; z.wx = Math.cos(a) * s; z.wz = Math.sin(a) * s; } mx = z.wx; mz = z.wz; } }
      else if (z.state === 'chase') {
        const king = !!z.t.boss; z.far -= dt; const far = king && z.far < 0 && d < 12, clear = !T.keep || sees(z, T0);
        /* only a few swing at once. The others walk around you and wait for a gap */
        const wait = !T.keep && !king && !z.t.elder && busy >= most;
        if (wait && d < T.reach + 1.1) { const s = z.id % 2 ? 1 : -1, r = clamp((d - T.reach - .5) * 1.4, -1, 1); mx = (dx / d * r + dz / d * s * .55) * T.speed * .7; mz = (dz / d * r - dx / d * s * .55) * T.speed * .7; }
        else if ((d < T.reach && clear) || far) { busy++; z.state = 'windup'; z.ak = king ? far ? 2 : z.n % 2 : 0; if (far) z.far = 7; z.n++; z.timer = z.left = T.atk[z.ak].wind; z.stag = false; z.ry = Math.atan2(dx, dz); }
        else { const back = T.keep && d < T.keep && clear ? -.6 : 1; mx = dx / d * T.speed * back; mz = dz / d * T.speed * back; }
      } else if (z.state === 'windup' && z.timer < 0) { z.left = 0; z.firm = false; fire(z, pl, onHit, struck); const lp = T.atk[z.ak].leap; if (lp && z.type !== 'puff') { z.kx = Math.sin(z.ry) * lp * 1.6; z.kz = Math.cos(z.ry) * lp * 1.6; } z.state = 'recover'; z.timer = T.rest; } else if (z.state === 'recover' && z.timer < 0) { z.state = 'chase'; z.stag = false; }
      if (z.state === 'windup') z.left = z.timer;
      mx *= pace; mz *= pace; const go = hyp(mx, mz) * slow; mx = mx * slow + z.kx; mz = mz * slow + z.kz; const kk = hyp(z.kx, z.kz); z.kx *= Math.pow(.002, dt); z.kz *= Math.pow(.002, dt);
      if (z.state !== 'windup') for (const o of zombies) { if (o === z) continue; const ox = z.x - o.x, oz = z.z - o.z, od = ox * ox + oz * oz; if (od < 1 && od > 0) { mx += ox / od * .7; mz += oz / od * .7; if (kk > 5 && z.thrown && !z.thrown.has(o.id)) { z.thrown.add(o.id); L.bump?.(z, o); } } }
      const okx = walkable(z.x + mx * dt + Math.sign(mx) * .35, z.z), okz = walkable(z.x, z.z + mz * dt + Math.sign(mz) * .35); if (okx) z.x += mx * dt; if (okz) z.z += mz * dt;
      if (kk < 3) z.thrown = null; else if (z.thrown && kk > 5 && (!okx || !okz)) { z.thrown = null; z.kx *= -.25; z.kz *= -.25; L.bump?.(z, null); }
      z.ph += dt * go * (z.t.boss ? 2 : 3.4); const want = z.state === 'idle' ? (go > .1 ? Math.atan2(z.wx, z.wz) : z.ry) : Math.atan2(dx, dz); let a = want - z.ry; a = Math.atan2(Math.sin(a), Math.cos(a)); if (z.state === 'idle' || z.state === 'chase' || (z.state === 'windup' && z.timer > T.atk[z.ak].wind * .6)) z.ry += a * Math.min(1, dt * 7); show(z, dt, t, go, cr);
    }
    for (const k in cr) cr[k].end();
  }
  const sees = (a, b) => { const d = hyp(b.x - a.x, b.z - a.z), n = Math.ceil(d); for (let i = 1; i < n; i++) if (!walkable(a.x + (b.x - a.x) * i / n, a.z + (b.z - a.z) * i / n)) return false; return true; };
  function show(z, dt, t, go, cr) {
      const T1 = z.t.atk[z.ak || 0], left = z.state === 'windup' ? Math.max(0, z.left ?? z.timer) : 9;
      /* thrown: off the ground for a moment, bent over by it, and a stagger afterwards */ const kk = hyp(z.kx || 0, z.kz || 0), up = kk > 3.5 ? Math.min(.55, (kk - 3.5) * .06) / Math.sqrt(z.t.scale) : 0, back = kk > 1 ? -Math.min(.62, kk * .06) * (z.kx * Math.sin(z.ry) + z.kz * Math.cos(z.ry) > 0 ? -1 : 1) : z.stag && z.state === 'recover' ? Math.sin(t * 11 + z.id) * .16 : null;
      z.lean = lerp(z.lean, back !== null ? back : z.state === 'windup' ? -.30 : z.state === 'recover' ? .34 : .04 + Math.sin(t * 2 + z.ph) * .03, Math.min(1, dt * 11)); z.flash -= dt; const lit = z.flash > 0 ? 1.1 : z.state === 'windup' ? left < .16 ? 1.0 : z.firm ? .42 : .16 : z.slowT > 0 ? .06 : 0;
      if (z.t.odd) { const o = ways(z, dt, t, go, z.state === 'windup' ? 1 - left / T1.wind : -1, kk, up, back); cr[z.type].put(z.x + o.x, o.y * z.t.scale, z.z + o.z, z.ry, z.t.scale * o.s, z.ph, o.stride * .85, 0, lit, o.lean, o); return; }
      Crowd.who = z;
      cr[z.type].put(z.x, z.type === 'wisp' || z.t.float ? .28 + Math.sin(t * 2.6 + z.id) * .12 : z.type === 'puff' && go > .1 ? Math.abs(Math.sin(z.ph * 1.6)) * .16 : up, z.z, z.ry, z.t.scale * (z.type === 'puff' && z.state === 'windup' ? 1.12 + (1 - left / T1.wind) * .34 + Math.sin(t * 34) * .03 : 1), z.ph, Math.min(1, go) * .85, 0, lit, z.type === 'crawler' ? z.lean * .5 : z.lean, { left: z.t.guard ? (z.state === 'recover' ? -.7 : .15) : z.state === 'windup' ? 1.1 : 0, dye: null });
  }
  const L = { slave: false, wild: lair ? null : wild, woody: wild, lair, id: lair ? lairId(LAIRS.indexOf(lair), depth) : wild === 'heart' ? 700 + depth : wild ? 500 + depth : depth, forage, way: wild ? at(exit) : null,
    /* n open spots between two depths of the walk in, well apart */ place(n, lo, hi) { const last = Math.max(...region.map(k => dist[k])), c = region.filter(k => open(k) >= 7 && dist[k] >= last * lo && dist[k] <= last * hi).map(at).filter(p => !forage.some(f => hyp(f.x - p.x, f.z - p.z) < 3)), r = []; for (let t = 0; t < 400 && r.length < n && c.length; t++) { const p = c[Math.random() * c.length | 0]; if (!r.some(o => hyp(o.x - p.x, o.z - p.z) < 14 - t * .03)) r.push(p); } return r; },
    /* the talking is over */ rouse() { for (const z of zombies) if (z.calm && z.calm !== 'late') { z.calm = false; z.state = 'chase'; z.timer = .4; } },
    /* it gets darker the further in you go */ gloom(x, z) { if (!wild) return; const d = clamp(hyp(x - up.x, z - up.z) / 34, 0, 1), k = wild === 'heart' ? 1 : lerp(1.75, .72, d); U.uAmb.value.setRGB(theme.amb[0] * k, theme.amb[1] * k, theme.amb[2] * k); },
    mod, font, packs: heart.length, seed, roster, scene, depth, boss: boss && !lair, theme, walkable, groundY: () => 0, zombies, shots, crystals, chest, tea, up, down, map, mapScale: 4 / CS, mapHalf: S * 2, update, dispose, stairGlow, enter, fog, range: [40, 86] }; return L;
}

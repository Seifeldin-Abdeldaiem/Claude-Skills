/* The Hollow: an organic cavern per floor, lit by torches, crystals and mushrooms. */
import * as THREE from 'three';
import { MB, C, L, rng, noise, Batcher, clamp, smooth, lerp, tint, mixc } from './mb.js';
import { U, Q, surf, dataTex, toHalf } from './gfx.js';
import { rockGeo } from './flora.js';
import { zombie, Crowd } from './chars.js';
import * as A from './build.js';
import { TYPES, STATES, hits, crawler, wisp, puff, warden, elder, KING2, PACKS, modOf } from './foes.js';
import { teaGeo, fontGeo } from './curios.js';

export const S = 44;
const CS = 2, W = S * CS, toW = i => (i - S / 2 + .5) * CS;
const THEMES = [
  { name: 'Mossy Burrows', glow: 0x5affb0, floor: [0, .1, 0, 1, 0, 0, .3], amb: [.035, .060, .050], fog: [.006, .018, .014] },
  { name: 'Bone Catacombs', glow: 0xffa040, floor: [0, 0, 0, .3, 1, 0, 0], amb: [.055, .044, .040], fog: [.016, .010, .007] },
  { name: 'Drowned Grotto', glow: 0x48c8ff, floor: [0, 0, .7, .2, 0, 0, .5], amb: [.032, .056, .078], fog: [.004, .014, .024] },
  { name: 'Ember Depths', glow: 0xff5a20, floor: [0, 0, 0, .2, 0, .8, .5], amb: [.066, .038, .030], fog: [.022, .008, .004] },
  { name: 'The Violet Dark', glow: 0xb060ff, floor: [0, 0, 0, .2, .4, 0, .9], amb: [.050, .036, .080], fog: [.012, .006, .024] },
];
let KIT = null;
function kit() {
  if (KIT) return KIT;
  const g = (seed, f) => { const m = new MB(seed); f(m, m.R); return m.geo(); };
  KIT = {
    crystal: g(1, (m, R) => { for (let i = 0; i < 7; i++) { const a = R() * 6.28, d = R() * .5, h = .5 + R() * 1.3, r = .1 + R() * .12; m.lathe(Math.cos(a) * d, -.1, Math.sin(a) * d, [[r * .8, 0], [r, h * .72], [0, h]], 6, tint(C(0xffffff), .5 + R() * .5), L.plain, { e: 1.5, rx: Math.sin(a) * d * .9, rz: -Math.cos(a) * d * .9 }); } }),
    mush: g(2, (m, R) => { for (let i = 0; i < 6; i++) { const a = R() * 6.28, d = R() * .55, h = .2 + R() * .55, r = .1 + R() * .17, x = Math.cos(a) * d, z = Math.sin(a) * d; m.tube([[x * .7, 0, z * .7], [x * .85, h * .6, z * .85], [x, h, z]], t => .045 - t * .015, C(0xd9cdb8), L.plain, 6); m.lathe(x, h - .04, z, [[r * .2, .0], [r, -.02], [r * .92, r * .35], [r * .5, r * .75], [0, r * .85]], 12, C(0xffffff), L.plain, { e: 1.1, cf: (q, c) => tint(c, .35 + (1 - q) * .8) }); } }),
    torch: g(3, m => { m.box(0, .8, 0, .14, 1.7, .14, 0x4a3022); m.lathe(0, 1.55, 0, [[.05, 0], [.17, .16], [.19, .24], [0, .2]], 8, 0x3a3a40, L.plain); m.lathe(0, 1.72, 0, [[.13, 0], [.16, .1], [.09, .28], [0, .5]], 8, C(0xff8a30), L.plain, { e: 7 }); }),
    mite: g(4, (m, R) => { for (let i = 0; i < 4; i++) { const a = R() * 6.28, d = i ? .35 + R() * .3 : 0, h = i ? .5 + R() * .6 : 1.7, r = i ? .2 : .42; m.lathe(Math.cos(a) * d, -.1, Math.sin(a) * d, [[r * 1.4, 0], [r, .15], [r * .75, h * .3], [r * .5, h * .55], [r * .28, h * .8], [0, h]], 9, 0x85868e, L.rock); } }),
    bones: g(5, (m, R) => { const c = C(0xd9cfb0); m.ball(0, .16, 0, .17, .16, .19, c, L.plain); m.ball(-.07, .17, .16, .045, .05, .04, 0x14100c, L.plain); m.ball(.07, .17, .16, .045, .05, .04, 0x14100c, L.plain); m.box(0, .05, .13, .14, .06, .1, c, L.plain); for (let i = 0; i < 5; i++) { const a = R() * 6, x = .4 * Math.cos(a * 2), z = .4 * Math.sin(a * 2); m.tube([[x, .05, z], [x + Math.cos(a) * .45, .06, z + Math.sin(a) * .45]], .035, c, L.plain, 6); m.ball(x, .05, z, .055, .05, .055, c, L.plain, { n: 4, seg: 6 }); } }),
    prop: g(6, m => { for (const x of [-1.5, 1.5]) m.box(x, 1.1, 0, .24, 2.3, .24, 0x4a3022); m.box(0, 2.25, 0, 3.5, .26, .3, 0x5a3a28); for (const s of [-1, 1]) m.box(s * 1.15, 1.85, 0, .9, .14, .16, 0x4a3022, L.wood, { rz: s * .8 }); A.chochin(m, 0, 2.12, 0, .2, 0xffc478, 5); }),
    ember: g(7, m => { [[0, 0, .24, 1.35, 0], [.3, .1, .16, .85, -.45], [-.28, .08, .15, .8, .5], [.05, .3, .14, .6, .1], [-.1, -.28, .13, .7, 0]].forEach(([x, z, r, h, t], i) => m.lathe(x, -.05, z, [[r * .8, 0], [r, h * .7], [0, h]], 6, i % 2 ? 0xffb050 : 0xff6a20, L.plain, { e: 2.6, rz: t })); m.ball(0, 0, 0, .55, .16, .5, 0x5a4a44, L.rock); }),
    chest: g(8, m => { m.box(0, .32, 0, 1.15, .62, .74, 0x7a4a2c); m.push(0, .63, 0, 0, 1, 0, Math.PI / 2); m.lathe(0, -.57, 0, [[.0, 0], [.37, 0], [.37, 1.14], [0, 1.14]], 16, 0x8a5632, L.wood); m.pop(); for (const x of [-.45, 0, .45]) { m.box(x, .34, .38, .1, .64, .04, 0xc9973f, L.plain); m.push(x, .63, 0, 0, 1, 0, Math.PI / 2); m.lathe(0, -.05, 0, [[.36, 0], [.395, 0], [.395, .1], [.36, .1]], 16, 0xc9973f, L.plain); m.pop(); } m.box(0, .62, .4, .22, .26, .07, 0xffd060, L.plain, { e: .5 }); }),
    up: g(9, m => { for (let i = 0; i < 7; i++) m.box(0, .14 + i * .26, -.8 - i * .36, 2.2 - i * .06, .3, .44, 0x85868e, L.rock); for (const s of [-1, 1]) { m.box(s * 1.35, 1.5, -.7, .3, 3.2, .3, 0x6a4630); A.chochin(m, s * 1.35, 2.7, -.45, .2, 0xffcf86, 5); } m.box(0, 3.05, -.7, 3.4, .3, .4, 0x9c3a2c); }),
    down: g(10, m => { m.box(0, .02, 0, 2.3, .05, 2.6, C(0x000000), L.plain); for (let i = 0; i < 5; i++) m.box(0, .08 - i * .01, 1.0 - i * .48, 2.1, .06, .36, tint(C(0x85868e), 1 - i * .19), L.rock); for (const s of [-1, 1]) { m.box(s * 1.32, .24, 0, .36, .55, 3.1, 0x85868e, L.rock); for (const z of [-1.4, 1.4]) { m.box(s * 1.32, .8, z, .4, .7, .4, 0x85868e, L.rock); m.ball(s * 1.32, 1.3, z, .16, .16, .16, C(0x60ffd0), L.plain, { e: 4 }); } } m.box(0, .24, -1.5, 3, .55, .36, 0x85868e, L.rock); }),
    tea: teaGeo(), font: fontGeo(),
    rocks: [0, 1, 2, 3].map(i => rockGeo(400 + i)),
  };
  KIT.crowds = {}; for (const t of Object.keys(TYPES)) KIT.crowds[t] = new Crowd(({ crawler, wisp, puff, warden })[t]?.() || zombie(t), t === 'king' ? 2 : 44);
  KIT.solid = surf('solid', { nocut: true }); KIT.ground = surf('ground');
  return KIT;
}

export function buildLevel(depth, gfx, seed = 1000 + depth * 7919 + (Math.random() * 1e6 | 0)) {
  const K = kit(), R = rng(seed), theme = THEMES[Math.floor((depth - 1) / 2) % THEMES.length], boss = depth % 5 === 0, mod = modOf(depth, seed);
  let g, region;
  for (let attempt = 0; attempt < 30; attempt++) {
    g = Array.from({ length: S * S }, (_, k) => { const i = k % S, j = k / S | 0; return i < 2 || j < 2 || i > S - 3 || j > S - 3 || R() < .43 ? 1 : 0; });
    for (let it = 0; it < 4; it++) g = g.map((v, k) => { const i = k % S, j = k / S | 0; if (i < 2 || j < 2 || i > S - 3 || j > S - 3) return 1; let n = 0; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) n += g[(j + b) * S + i + a]; return n >= 5 ? 1 : 0; });
    const seen = new Int32Array(S * S).fill(-1); let best = [];
    for (let k = 0; k < S * S; k++) { if (g[k] || seen[k] >= 0) continue; const q = [k]; seen[k] = 0; for (let h = 0; h < q.length; h++) for (const d of [1, -1, S, -S]) { const n = q[h] + d; if (!g[n] && seen[n] < 0) { seen[n] = 0; q.push(n); } } if (q.length > best.length) best = q; }
    region = best; if (region.length > S * S * .34) break;
  }
  g.fill(1); region.forEach(k => g[k] = 0);
  const open = k => [1, -1, S, -S, S + 1, S - 1, 1 - S, -1 - S].filter(d => !g[k + d]).length, roomy = region.filter(k => open(k) === 8);
  const start = roomy.length ? roomy[R() * roomy.length | 0] : region[0], dist = new Int32Array(S * S).fill(-1); dist[start] = 0; const q = [start];
  for (let h = 0; h < q.length; h++) for (const d of [1, -1, S, -S]) { const n = q[h] + d; if (!g[n] && dist[n] < 0) { dist[n] = dist[q[h]] + 1; q.push(n); } }
  let exit = q[q.length - 1]; for (let h = q.length - 1; h > q.length * .7; h--) if (open(q[h]) === 8) { exit = q[h]; break; }
  const at = k => ({ x: toW(k % S), z: toW(k / S | 0) }), cell = (x, z) => { const i = Math.floor(x / CS + S / 2), j = Math.floor(z / CS + S / 2); return i < 0 || j < 0 || i >= S || j >= S ? 1 : g[j * S + i]; };

  const scene = new THREE.Scene(), own = [], fog = new THREE.Color(...theme.fog); scene.background = fog;
  /* walls are one displaced surface, grown from the blurred cell mask */
  const mask = (x, z) => { const u = x / CS + S / 2 - .5, v = z / CS + S / 2 - .5, i = Math.floor(u), j = Math.floor(v), f = u - i, h = v - j, c = (a, b) => a < 0 || b < 0 || a >= S || b >= S ? 1 : g[b * S + a], s = t => t * t * (3 - 2 * t); return lerp(lerp(c(i, j), c(i + 1, j), s(f)), lerp(c(i, j + 1), c(i + 1, j + 1), s(f)), s(h)); };
  const RES = 3, n = W * RES + 1, HG = new Float32Array(n * n), p = new Float32Array(n * n * 3), nn = new Float32Array(n * n * 3), ix = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const x = i / RES - W / 2, z = j / RES - W / 2, w = noise(x * .8, z * .8), m = mask(x + (w - .5) * .7, z + (noise(x * .8 + 30, z * .8) - .5) * .7), south = mask(x, z - 2.2) < .4 ? .42 : 1; let h = smooth(.42, .78, m) * (2.6 + noise(x * .35, z * .35) * 1.6) * south; h += smooth(.42, .6, m) * (noise(x * 1.9, z * 1.9) - .5) * .8 * south; h += (noise(x * .7, z * .7) - .5) * .10; HG[j * n + i] = h; }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const k = (j * n + i) * 3, h = (a, b) => HG[clamp(b, 0, n - 1) * n + clamp(a, 0, n - 1)]; p.set([i / RES - W / 2, h(i, j), j / RES - W / 2], k); const nx = h(i - 1, j) - h(i + 1, j), nz = h(i, j - 1) - h(i, j + 1), y = 2 / RES, l = Math.hypot(nx, y, nz); nn.set([nx / l, y / l, nz / l], k); if (i < n - 1 && j < n - 1) { const a = j * n + i; ix.push(a, a + n, a + 1, a + 1, a + n, a + n + 1); } }
  const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.BufferAttribute(p, 3)); gg.setAttribute('normal', new THREE.BufferAttribute(nn, 3)); gg.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * n * 2), 2)); gg.setIndex(ix); own.push(gg);
  const gm = new THREE.Mesh(gg, K.ground); gm.castShadow = gm.receiveShadow = true; scene.add(gm);

  const B = new Batcher(22), glow = C(theme.glow), lights = [], light = (x, y, z, c, i, r, free) => lights.push({ x, y, z, c, i, r, free });
  for (const k of ['crystal', 'mush', 'torch', 'mite', 'bones', 'prop']) B.kind(k, [[K[k], K.solid]]); K.rocks.forEach((r, i) => B.kind('rock' + i, [[r, K.solid]]));
  const far = (k, r) => dist[k] > r && k !== exit;
  for (let k = 0; k < S * S; k++) {
    const { x, z } = at(k); if (g[k]) { let nr = 0; for (const d of [1, -1, S, -S]) if (g[k + d] === 0) nr = d; if (nr && R() < .55) { const s = .5 + R() * .8; B.add('rock' + (R() * 4 | 0), x + (nr === 1 ? .8 : nr === -1 ? -.8 : 0), .1, z + (nr === S ? .8 : nr === -S ? -.8 : 0), [s, s * (nr === -S ? .6 : 1.1), s], R() * 6); } continue; }
    const wall = [[1, .72, 0], [-1, -.72, 0], [S, 0, .72], [-S, 0, -.72]].filter(([d]) => g[k + d]);
    if (wall.length) { const [, ox, oz] = wall[R() * wall.length | 0], r = R(), wx = x + ox, wz = z + oz;
      if (r < .10) { B.add('crystal', wx, .05, wz, .8 + R() * .7, R() * 6, glow); light(wx - ox * .6, .7, wz - oz * .6, glow, 2.6, 8, true); }
      else if (r < .22) { B.add('mush', wx, .02, wz, .8 + R() * .8, R() * 6, mixc(glow, [1, 1, 1], .25)); light(wx - ox * .5, .4, wz - oz * .5, glow, 1.0, 4.5, true); }
      else if (r < .30) { B.add('torch', wx, 0, wz, 1, R()); light(wx - ox * .5, 1.8, wz - oz * .5, [1, .46, .14], 3.4, 9.5, true); }
      else if (r < .42) B.add('mite', wx, 0, wz, .6 + R() * .6, R() * 6); else if (r < .47) B.add('bones', wx, 0, wz, 1, R() * 6); }
    else if (far(k, 3) && R() < .018) { B.add('prop', x, 0, z, 1, 0); light(x, 1.9, z, A.WARM, 2.8, 9, true); } else if (R() < .03) B.add('bones', x + R() - .5, 0, z + R() - .5, 1, R() * 6); else if (R() < .06) { const s = .12 + R() * .18; B.add('rock' + (R() * 4 | 0), x + R() - .5, .02, z + R() - .5, s, R() * 6); }
  }
  const mesh = (geo, x, z) => { const m = new THREE.Mesh(geo, K.solid); m.position.set(x, 0, z); m.castShadow = m.receiveShadow = true; scene.add(m); return m; };
  const cells = region.filter(k => far(k, 4)), take = () => cells.splice(R() * cells.length | 0, 1)[0], crystals = [];
  for (let i = 0; i < (5 + Math.min(6, depth)) * (mod?.id === 'veins' ? 2.2 : 1) && cells.length; i++) { const c = at(take()), m = mesh(K.ember, c.x, c.z); m.rotation.y = R() * 6; light(c.x, .7, c.z, [1, .40, .10], 1.5, 5, true); crystals.push({ ...c, m, hp: 2 }); }
  let chest = null; if (cells.length) { const c = at(take()); chest = { ...c, m: mesh(K.chest, c.x, c.z), open: false }; light(c.x, 1, c.z + .8, [1, .75, .3], 1.4, 4, true); }
  const up = at(start), down = at(exit); mesh(K.up, up.x, up.z); mesh(K.down, down.x, down.z); light(up.x, 2.2, up.z, A.WARM, 3.4, 10, true); light(down.x, 1, down.z, boss ? [1, .1, .08] : [.25, 1, .75], 3.2, 9, true);
  const stairGlow = new THREE.Mesh(new THREE.CylinderGeometry(1.1, .9, 5, 24, 1, true), new THREE.MeshBasicMaterial({ color: boss ? 0xff2020 : 0x40ffc0, transparent: true, opacity: .06, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })); stairGlow.position.set(down.x, 2.4, down.z); stairGlow.layers.set(1); own.push(stairGlow.geometry, stairGlow.material); scene.add(stairGlow);
  B.build(scene);

  /* zombies */
  const zombies = [], hpMul = 1 + (depth - 1) * .16, dmgMul = (1 + (depth - 1) * .09) * (mod?.id === 'glass' ? 1.5 : 1); for (const c of Object.values(K.crowds)) scene.add(c.m);
  const spawn = (type, c, old, pack = -1) => { const t = old ? elder(type) : TYPES[type]; zombies.push({ type, t, pack, x: c.x, z: c.z, hp: t.hp * hpMul, max: t.hp * hpMul, dmg: t.dmg * dmgMul, state: 'idle', timer: 0, kx: 0, kz: 0, flash: 0, wx: 0, wz: 0, ph: R() * 6, ry: R() * 6, lean: 0, id: zombies.length, ak: 0, n: 0, far: 4, slowT: 0 }); };
  const spots = region.filter(k => dist[k] > 8), count = Math.min(34, 8 + depth * 2);
  /* the dead go about in packs of two or three, with quiet ground in between. The first one keeps an eye on the chest */
  const heart = [], free = k => !g[k], ring1 = [0, 1, -1, S, -S, S + 1, -S - 1, S - 1, 1 - S], may = PACKS.filter(q => q[0] <= depth), late = may.slice(-7);
  for (let n = 0, tries = 0; zombies.length < count && spots.length && tries < 160; tries++) {
    const home = !n && chest && depth > 1 && !boss, k = home ? 0 : spots.splice(R() * spots.length | 0, 1)[0], c = home ? { x: chest.x, z: chest.z } : at(k); if (!home && heart.some(h => Math.hypot(h.x - c.x, h.z - c.z) < 7.5 - tries * .03)) continue;
    const from = R() < .6 ? late : may, q = from[R() * from.length | 0][1], old = depth > 2 && (home || R() < .16), k0 = Math.floor(c.z / CS + S / 2) * S + Math.floor(c.x / CS + S / 2); heart.push(c); q.forEach((t, i) => { const o = ring1.map(d => k0 + d).filter(free), p = at(o[(i * 3 + (home ? 1 : 0)) % o.length] ?? k0); spawn(t, { x: p.x + (R() - .5) * .8, z: p.z + (R() - .5) * .8 }, old && i === 0, n); }); n++;
  }
  if (boss) spawn('king', down);

  const roster = zombies.slice(); // by id, so friends can agree on who is still up

  /* a spring on every third floor: one good drink */
  let font = null; if (depth % 3 === 0 && !boss) { const c = roomy.filter(k => dist[k] > 7 && k !== exit).map(at).filter(c => ![chest, ...crystals].some(o => o && Math.hypot(o.x - c.x, o.z - c.z) < 3.4)); if (c.length) { font = c[R() * c.length | 0]; font.m = mesh(K.font, font.x, font.z); light(font.x, 1.2, font.z + .4, [.3, .85, 1], 3, 8, true); for (const z of zombies) if (Math.hypot(z.x - font.x, z.z - font.z) < 1.5) z.z += 2; } }
  /* on every fourth floor somebody has laid the table (odd.js) */
  let tea = null; if (depth % 4 === 0) { const c = roomy.filter(k => dist[k] > 9 && k !== exit).map(at).filter(c => !(chest && Math.hypot(chest.x - c.x, chest.z - c.z) < 4) && !crystals.some(o => Math.hypot(o.x - c.x, o.z - c.z) < 3)); if (c.length) { tea = c[R() * c.length | 0]; mesh(K.tea, tea.x, tea.z); light(tea.x - .6, 1.4, tea.z - .4, A.WARM, 3, 8, true); for (const z of zombies) if (Math.hypot(z.x - tea.x, z.z - tea.z) < 6 && z.type !== 'king') { const f = spots.length ? at(spots.splice(R() * spots.length | 0, 1)[0]) : down; z.x = f.x; z.z = f.z; } } }

  /* light field and splats for this floor */
  const SN = W * 2, occ = new Uint8Array(SN * SN), hh = new Float32Array(SN * SN), sa = new Uint8Array(SN * SN * 4), sb = new Uint8Array(SN * SN * 4);
  for (let j = 0; j < SN; j++) for (let i = 0; i < SN; i++) { const x = (i + .5) / 2 - W / 2, z = (j + .5) / 2 - W / 2, m = mask(x, z), k = j * SN + i, rk = smooth(.3, .55, m), v = noise(x * .5, z * .5); occ[k] = smooth(.5, .72, m) * 255; hh[k] = 0; const f = theme.floor.map((a, b) => a * (1 - rk) * (.6 + (b % 2 ? v : 1 - v) * .8)); f[6] += rk * 1.2; for (let c = 0; c < 4; c++) { sa[k * 4 + c] = Math.min(255, f[c] * 200); sb[k * 4 + c] = Math.min(255, (f[4 + c] || 0) * 200); } }
  const tx = [dataTex(occ, SN, SN, THREE.RedFormat, THREE.UnsignedByteType), dataTex(toHalf(hh), SN, SN, THREE.RedFormat, THREE.HalfFloatType), dataTex(sa, SN, SN, THREE.RGBAFormat, THREE.UnsignedByteType), dataTex(sb, SN, SN, THREE.RGBAFormat, THREE.UnsignedByteType)], rt = gfx.bake(lights, W, W * Q.lf * 1.5, tx[0]);
  const enter = () => { U.uLFA.value = rt.textures[0]; U.uLFB.value = rt.textures[1]; U.uOcc.value = tx[0]; U.uHgt.value = tx[1]; U.uSplA.value = tx[2]; U.uSplB.value = tx[3]; U.uSize.value = W; U.uCave.value = 1; U.uAmb.value.setRGB(...theme.amb); U.uDynP.value.forEach(v => v.w = 0); };
  scene.add(new THREE.HemisphereLight(theme.glow, 0x201814, .16));

  const walkable = (x, z) => !cell(x, z) && !(font && Math.abs(x - font.x) < .8 && Math.abs(z - font.z) < .8) && !(tea && Math.abs(x - tea.x) < .55 && z - tea.z > -1.1 && z - tea.z < .4);
  const map = document.createElement('canvas'); map.width = map.height = S * 4; const mg = map.getContext('2d'), im = mg.createImageData(S * 4, S * 4); for (let j = 0; j < S * 4; j++) for (let i = 0; i < S * 4; i++) { const m = mask((i + .5) / 2 - W / 2, (j + .5) / 2 - W / 2), v = m < .5 ? 118 - m * 60 : m < .64 ? 172 : 20; im.data.set([v, v * .9, v * .8, 255], (j * S * 4 + i) * 4); } mg.putImageData(im, 0, 0);
  for (const [k, c] of [[start, '#ffd080'], [exit, '#50ffd0']]) { mg.fillStyle = c; mg.beginPath(); mg.arc((k % S + .5) * 4, ((k / S | 0) + .5) * 4, 5, 0, 7); mg.fill(); }

  function dispose() { own.forEach(o => o.dispose()); tx.forEach(t => t.dispose()); rt.dispose(); scene.traverse(o => { if (o.isInstancedMesh && !Object.values(K.crowds).some(c => c.m === o)) o.dispose(); }); }
  const shots = [];
  /* pl: this player. others: friends on the floor. When a friend's game leads (L.slave), the dead are only moved to where that game says.
     Each game checks blows against its own player, using the shape painted on the ground. */
  function fire(z, pl, onHit, struck) { const a = z.t.atk[z.ak]; if (a.s === 'bolt') { shots.push({ x: z.x + Math.sin(z.ry) * .7, z: z.z + Math.cos(z.ry) * .7, vx: Math.sin(z.ry) * 8.5, vz: Math.cos(z.ry) * 8.5, life: 2.2, dmg: z.dmg }); } else if (hits(z, pl.x, pl.z)) onHit(z.dmg, z); struck?.(z); }
  const wake = mod?.id === 'sleep' ? 3.6 : 11, pace = mod?.id === 'swift' ? 1.22 : 1;
  function update(dt, t, pl, onHit, others = [], struck) {
    let busy = 0; for (const z of zombies) if (z.state === 'windup' && !z.t.keep && z.type !== 'king') busy++; const most = depth > 7 ? 3 : 2;
    const cr = K.crowds; for (const k in cr) cr[k].begin();
    for (let i = shots.length - 1; i >= 0; i--) { const s = shots[i]; s.x += s.vx * dt; s.z += s.vz * dt; if ((s.life -= dt) <= 0 || !walkable(s.x, s.z)) shots.splice(i, 1); else if (!s.mine && Math.hypot(s.x - pl.x, s.z - pl.z) < .55) { shots.splice(i, 1); onHit(s.dmg); } }
    for (const z of zombies) {
      if (z.type === 'king' && z.t !== KING2 && z.hp < z.max * .5) { z.t = KING2; L.rage?.(z); }
      let T0 = pl, dx = pl.x - z.x, dz = pl.z - z.z, d = Math.hypot(dx, dz) || .001; for (const o of others) { const l = Math.hypot(o.x - z.x, o.z - z.z) || .001; if (l < d - .3) { d = l; T0 = o; } } dx = T0.x - z.x; dz = T0.z - z.z; let mx = 0, mz = 0; z.timer -= dt; z.slowT -= dt; const slow = z.slowT > 0 ? .45 : 1, T = z.t;
      if (L.slave) {
        if (z.net) { const [nx, nz, nr, st, ak] = z.net, ex = nx - z.x, ez = nz - z.z, k = Math.hypot(ex, ez) > 6 ? 1 : 1 - Math.exp(-dt * 9), go = k === 1 ? 0 : Math.min(1.4, Math.hypot(ex, ez) * k / Math.max(dt, .001)); z.x += ex * k; z.z += ez * k; if (st === 'windup' && z.state !== 'windup') { z.ak = ak; z.left = T.atk[ak].wind; } if (z.state === 'windup' && st === 'recover' && !z.stag) fire(z, pl, onHit, struck); z.state = st; z.left -= dt; z.ph += dt * go * (z.type === 'king' ? 2 : 3.4); let a = nr - z.ry; a = Math.atan2(Math.sin(a), Math.cos(a)); z.ry += a * Math.min(1, dt * 14); z.go = go; }
        show(z, dt, t, z.go || 0, cr); continue;
      }
      if (z.state === 'idle') { if (d < wake || z.hp < z.max) { z.state = 'chase'; z.timer = 0; if (z.pack >= 0) for (const o of zombies) if (o.pack === z.pack && o.state === 'idle') o.state = 'chase'; } else { if (z.timer < 0) { z.timer = 1 + Math.random() * 3; const a = Math.random() * 6.3, s = Math.random() < .5 ? .5 : 0; z.wx = Math.cos(a) * s; z.wz = Math.sin(a) * s; } mx = z.wx; mz = z.wz; } }
      else if (z.state === 'chase') {
        const king = z.type === 'king'; z.far -= dt; const far = king && z.far < 0 && d < 12, clear = !T.keep || sees(z, T0);
        /* only a few swing at once. The others walk around you and wait for a gap */
        const wait = !T.keep && !king && !z.t.elder && busy >= most;
        if (wait && d < T.reach + 1.1) { const s = z.id % 2 ? 1 : -1, r = clamp((d - T.reach - .5) * 1.4, -1, 1); mx = (dx / d * r + dz / d * s * .55) * T.speed * .7; mz = (dz / d * r - dx / d * s * .55) * T.speed * .7; }
        else if ((d < T.reach && clear) || far) { busy++; z.state = 'windup'; z.ak = king ? far ? 2 : z.n % 2 : 0; if (far) z.far = 7; z.n++; z.timer = z.left = T.atk[z.ak].wind; z.stag = false; z.ry = Math.atan2(dx, dz); }
        else { const back = T.keep && d < T.keep && clear ? -.6 : 1; mx = dx / d * T.speed * back; mz = dz / d * T.speed * back; }
      } else if (z.state === 'windup' && z.timer < 0) { z.left = 0; z.firm = false; fire(z, pl, onHit, struck); const lp = T.atk[z.ak].leap; if (lp && z.type !== 'puff') { z.kx = Math.sin(z.ry) * lp * 1.6; z.kz = Math.cos(z.ry) * lp * 1.6; } z.state = 'recover'; z.timer = T.rest; } else if (z.state === 'recover' && z.timer < 0) { z.state = 'chase'; z.stag = false; }
      if (z.state === 'windup') z.left = z.timer;
      mx *= pace; mz *= pace; const go = Math.hypot(mx, mz) * slow; mx = mx * slow + z.kx; mz = mz * slow + z.kz; const kk = Math.hypot(z.kx, z.kz); z.kx *= Math.pow(.002, dt); z.kz *= Math.pow(.002, dt);
      if (z.state !== 'windup') for (const o of zombies) { if (o === z) continue; const ox = z.x - o.x, oz = z.z - o.z, od = ox * ox + oz * oz; if (od < 1 && od > 0) { mx += ox / od * .7; mz += oz / od * .7; if (kk > 5 && z.thrown && !z.thrown.has(o.id)) { z.thrown.add(o.id); L.bump?.(z, o); } } }
      const okx = walkable(z.x + mx * dt + Math.sign(mx) * .35, z.z), okz = walkable(z.x, z.z + mz * dt + Math.sign(mz) * .35); if (okx) z.x += mx * dt; if (okz) z.z += mz * dt;
      if (kk < 3) z.thrown = null; else if (z.thrown && kk > 5 && (!okx || !okz)) { z.thrown = null; z.kx *= -.25; z.kz *= -.25; L.bump?.(z, null); }
      z.ph += dt * go * (z.type === 'king' ? 2 : 3.4); const want = z.state === 'idle' ? (go > .1 ? Math.atan2(z.wx, z.wz) : z.ry) : Math.atan2(dx, dz); let a = want - z.ry; a = Math.atan2(Math.sin(a), Math.cos(a)); if (z.state === 'idle' || z.state === 'chase' || (z.state === 'windup' && z.timer > T.atk[z.ak].wind * .6)) z.ry += a * Math.min(1, dt * 7); show(z, dt, t, go, cr);
    }
    for (const k in cr) cr[k].end();
  }
  const sees = (a, b) => { const d = Math.hypot(b.x - a.x, b.z - a.z), n = Math.ceil(d); for (let i = 1; i < n; i++) if (!walkable(a.x + (b.x - a.x) * i / n, a.z + (b.z - a.z) * i / n)) return false; return true; };
  function show(z, dt, t, go, cr) {
      const T1 = z.t.atk[z.ak || 0], left = z.state === 'windup' ? Math.max(0, z.left ?? z.timer) : 9;
      z.lean = lerp(z.lean, z.state === 'windup' ? -.30 : z.state === 'recover' ? .34 : .04 + Math.sin(t * 2 + z.ph) * .03, Math.min(1, dt * 11)); z.flash -= dt;
      cr[z.type].put(z.x, z.type === 'wisp' ? .28 + Math.sin(t * 2.6 + z.id) * .12 : z.type === 'puff' && go > .1 ? Math.abs(Math.sin(z.ph * 1.6)) * .16 : 0, z.z, z.ry, z.t.scale * (z.type === 'puff' && z.state === 'windup' ? 1.12 + (1 - left / T1.wind) * .34 + Math.sin(t * 34) * .03 : 1), z.ph, Math.min(1, go) * .85, 0, z.flash > 0 ? 1.1 : z.state === 'windup' ? left < .16 ? 1.0 : z.firm ? .42 : .16 : z.slowT > 0 ? .06 : 0, z.type === 'crawler' ? z.lean * .5 : z.lean, { left: z.type === 'warden' ? (z.state === 'recover' ? -.7 : .15) : z.state === 'windup' ? 1.1 : 0, dye: null });
  }
  const L = { slave: false, mod, font, packs: heart.length, seed, roster, scene, depth, boss, theme, walkable, groundY: () => 0, zombies, shots, crystals, chest, tea, up, down, map, mapScale: 4 / CS, mapHalf: S * 2, update, dispose, stairGlow, enter, fog, range: [40, 86] }; return L;
}

/* The city, opened up. Twelve houses less stand between the square and the canal than there once were, and gardens lie in their place:
   a pond with a red footbridge south of the square, a cherry walk on its east side, a raked garden, an orchard and lawns by the water.
   This runs after everything else has been set down, so that nothing on the rest of the island moves because of it. */
import { rng, smooth, lerp, noise } from './mb.js';
import { T, H, N, BASE } from './ground.js';
import { bend } from './soul.js';
import { HN, pond } from './lands.js';

/* they are found by where they stood in the row: since houses settle in by themselves, each is up to a step away from there */
const GONE = [[6.8, 24.4], [5.8, 30.7], [12, 30.4], [-6.8, 30.7], [16, 6], [16.2, 12], [6.8, -23.6], [28.9, -23.6], [-12.6, -23.3], [28.8, -14.7], [21.4, 30.7], [29.6, 15.4], [21.6, -23.6]];
export const gone = (x, z) => GONE.some(([a, b]) => Math.hypot(a - x, b - z) < 1);
/* what each garden takes: x0, z0, x1, z1 */
const PLOTS = [[3, 21.4, 15.4, 33], [-10, 27.6, -3.1, 33], [13.4, 2.9, 19.8, 18], [2.8, -27, 11, -20.8], [18.6, -27, 33, -20.8], [-16, -26.4, -9.4, -20.8], [25.4, -17.6, 32.4, -11.6], [18.4, 27.6, 24.4, 33], [26.4, 12.2, 33.6, 18]];
const POOL = { x: 10.5, z: 27.6, rx: 4.4, rz: 3.1 }, SPAN = 8.2, KEEP = /^(sign|well|hall|tea|smith|work|toro|lamp|andon|lant|nobori|hv|fence|kerb|para|stall)/;

export function openTown(K, bridge) {
  const { B, F, hAt, tile, idx, HG, sa, sb, SN, shape, shapes, solid, own, occ, shade, block, toro, andon, light, lights, get, geoAt, decks, nodes } = K, R = rng(8841), jit = () => { const v = .84 + R() * .36, w = (R() - .5) * .16; return [v * (1 + w), v, v * (1 - w)]; }, held = new Set(nodes.flatMap(n => n.handles));
  const put = (k, x, z, s = 1, c = jit(), ry = R() * 6.283, dy = 0) => B.add(F[k] ? k + (R() * F[k].length | 0) : k, x, hAt(x, z) + dy, z, s, ry, c);
  const tree = (k, x, z, s) => { put(k, x, z, s); block(x, z, .9, .9, .26 * s + .04); shade(x, z, .8, .8, .45); };
  /* sa: grass, forest, sand, earth; sb: paving, soil */
  const lay = (x, z, layer, v = 250) => { const q = ((z + H) * 2 | 0) * SN + ((x + H) * 2 | 0) | 0, i = q * 4; if (v >= 250) for (let k = 0; k < 4; k++) sa[i + k] = sb[i + k] = 0; (layer > 3 ? sb : sa)[i + layer % 4] = v; };
  const floor = (x0, z0, x1, z1, t, layer, f) => { for (let z = z0 + .25; z < z1; z += .5) for (let x = x0 + .25; x < x1; x += .5) if (!f || f(x, z)) { lay(x, z, layer); if (get(x, z) !== T.water && get(x, z) !== T.wood) tile[idx(x, z)] = t; } };
  const path = (pts, w, t = T.paving, layer = 4) => { for (let i = 0; i < pts.length - 1; i++) { const [ax, az] = pts[i], [bx, bz] = pts[i + 1], l = Math.hypot(bx - ax, bz - az); for (let d = 0; d <= l; d += .25) { const x = lerp(ax, bx, d / l), z = lerp(az, bz, d / l); floor(Math.floor((x - w) * 2) / 2, Math.floor((z - w) * 2) / 2, x + w, z + w, t, layer, (u, v) => Math.hypot(u - x, v - z) < w); } } };

  /* clear the plots: what stood there, what it cast, what it lit and what one bumped into */
  const inPlot = (x, z) => PLOTS.some(([a, b, c, d]) => x > a && x < c && z > b && z < d);
  for (const list of B.items.values()) for (let i = list.length - 1; i >= 0; i--) { const h = list[i], e = h.m.elements; if (inPlot(e[12], e[14]) && !held.has(h) && !KEEP.test(h.name)) list.splice(i, 1); }
  const off = new Set(); for (const l of shapes.values()) for (const s of l) if (inPlot(s.x, s.z)) off.add(s);
  const stay = [...B.items.values()].flat().filter(h => KEEP.test(h.name) && inPlot(h.m.elements[12], h.m.elements[14])).map(h => h.m.elements); for (const s of [...off]) if (stay.some(e => Math.hypot(e[12] - s.x, e[14] - s.z) < .3)) off.delete(s);
  for (const [k, l] of shapes) shapes.set(k, l.filter(s => !off.has(s)));
  for (const [x0, z0, x1, z1] of PLOTS) { for (let x = Math.floor(x0); x < x1; x++) for (let z = Math.floor(z0); z < z1; z++) { const i = idx(x + .5, z + .5); if (get(x + .5, z + .5) === T.paving) continue; solid[i] = own[i]; } for (let a = (x0 + H) * 2 | 0; a < (x1 + H) * 2; a++) for (let b = (z0 + H) * 2 | 0; b < (z1 + H) * 2; b++) occ[b * SN + a] = 0; }
  for (const l of shapes.values()) for (const s of l) if (inPlot(s.x, s.z) || PLOTS.some(([a, b, c, d]) => s.x > a - 4 && s.x < c + 4 && s.z > b - 4 && s.z < d + 4)) { const w = (s.r || s.hw) - .15, d = (s.r || s.hd) - .15; for (let a = Math.floor(s.x - w); a < s.x + w; a++) for (let b = Math.floor(s.z - d); b < s.z + d; b++) solid[idx(a + .5, b + .5)] = 1; }

  /* ---- the pond garden south of the square ---- */
  for (let j = (POOL.z - 5 + H) * 2 | 0; j < (POOL.z + 5 + H) * 2; j++) for (let i = (POOL.x - 7 + H) * 2 | 0; i < (POOL.x + 7 + H) * 2; i++) { const x = i / 2 - H, z = j / 2 - H, p = pond(POOL, x, z) + (noise(x * .7, z * .7) - .5) * .14; HG[j * HN + i] = lerp(HG[j * HN + i], -.95, smooth(1.22, .76, p)); }
  path([[9.5, 21], [10.1, 22.6], [10.5, 24.4]], .95); path([[10.5, 31], [10.8, 32.2], [11.5, 33.4]], .95);
  floor(3, 23, 16, 32, T.water, 2, (x, z) => hAt(x, z) < .12);
  { const g = bridge(SPAN, 2.3, .85); geoAt(g.geo, POOL.x, BASE, POOL.z, 0); decks.push({ cx: POOL.x, cz: POOL.z, dx: 0, dz: 1, len: SPAN, Y: g.Y, y: BASE, w: 3 }); for (const x of [9.5, 10.5, 11.5]) for (let z = 23.5; z < 32; z++) if (get(x, z) === T.water || Math.abs(z - POOL.z) < SPAN / 2 - .6) tile[idx(x, z)] = x === 10.5 ? T.wood : T.water; for (const s of [-1, 1]) for (let z = -SPAN / 2; z < SPAN / 2; z += .4) shape(POOL.x + s * 1.2, POOL.z + z, .16, .22); }
  for (let i = 0; i < 44; i++) { const a = bend(i / 44 * 6.283, 7), k = 1.05 + R() * .26, x = POOL.x + Math.cos(a) * POOL.rx * k, z = POOL.z + Math.sin(a) * POOL.rz * k, r = R(); if (Math.abs(x - POOL.x) < 1.7) continue; if (r < .42) B.add('heap' + (R() * 2 | 0), x, hAt(x, z) - .08, z, .26 + R() * .3, R() * 6, [1, 1.02, .98]); else put(['reed', 'azalea', 'fern', 'flower', 'azalea'][R() * 5 | 0], x, z, .6 + R() * .4); }
  for (const [a, b, s] of [[-2.9, .5, .8], [-2.0, -1.0, .6], [2.6, .9, .8], [3.2, -.5, .6]]) B.add('lily0', POOL.x + a, 0, POOL.z + b, s, R() * 6);
  tree('sakura', 14.9, 22.6, .62);
  toro(8.6, 23.2); toro(12.6, 32.3); light(POOL.x, 1, POOL.z, [1, .66, .36], 1.4, 8, true);
  for (const [x, z, r] of [[3.6, 27.4, Math.PI / 2], [13.6, 23.5, Math.PI]]) { B.add('bench', x, hAt(x, z), z, 1, r); block(x, z, .6, 1.2); }

  /* ---- the cherry walk east of the square ---- */
  path([[16.9, 2.4], [16.0, 5.2], [16.2, 7.6], [17.2, 10.2], [17.3, 12.4], [16.4, 15], [16.5, 18.2]], .85); path([[13, 5.0], [14.6, 5.6], [16.2, 6.6]], .7); path([[13, 14.6], [14.8, 15.1], [16.5, 14.8]], .7);
  for (const [x, z, s] of [[18.9, 3.9, .72], [14.5, 7.7, .66], [14.5, 13.0, .7], [19.2, 9.2, .5]]) tree('sakura', x, z, s);
  for (const [x, z, r] of [[18.2, 6.6, -1.75], [18.7, 13.2, -1.32]]) { B.add('bench', x, hAt(x, z), z, 1, r); block(x, z, .6, 1.2); } andon(15.3, 9.0); andon(15.4, 16.9);

  /* ---- the raked garden, and lawns by the canal ---- */
  floor(26, -17, 32, -12.2, T.sand, 2, (x, z) => ((x - 29) / 2.8) ** 2 + ((z + 14.6) / 2.2) ** 2 < 1 + (noise(x, z) - .5) * .2);
  for (const [x, z, s] of [[28, -15.3, .5], [29.9, -14.2, .72], [29.2, -13.6, .34], [27.5, -13.7, .3]]) { B.add('heap0', x, hAt(x, z) - .05, z, s, R() * 6, [.92, .98, 1]); block(x, z, s, s, s * .7); } tree('pine', 31.6, -16.4, .7); tree('maple', 26.2, -12.1, .6); toro(26.1, -16.6);
  tree('gold', 9.6, -25.4, .8); tree('sakura', 5.0, -24.6, .75); B.add('bench', 7.4, hAt(7.4, -24), -24, 1, 0); block(7.4, -24, 1.2, .5); tree('pine', 31.2, -25, .8); tree('maple', 26.6, -24.6, .75);
  for (let i = 0; i < 9; i++) { const x = -15 + R() * 5.2, z = -25.8 + R() * 3.6; put('bamboo', x, z, .7 + R() * .3); block(x, z, .5, .5, .16); }
  for (const [x, z] of [[19.8, 29], [22.8, 29.4], [21.2, 31.8]]) tree('sakura', x, z, .74); tree('maple', -8, 31.4, .75); andon(-4.4, 29.2);
  for (let i = 0; i < 3; i++) { const z = 13.7 + i * 1.5; floor(27.2, z - .5, 32.4, z + .5, T.grass, 5); for (let x = 27.6; x < 32.4; x += .62) put(['flower', 'flower', 'azalea', 'flower'][i % 2 ? 0 : R() * 4 | 0], x, z, .6 + R() * .3); }

  /* something soft on the bare stones of the square: two round flower beds, and a mat where somebody has set out tea */
  for (const [x, z, r] of [[2.5, 21.0, .85], [-3.2, 12.0, .8]]) { for (let i = 0; i < 10; i++) { const a = bend(i / 10 * 6.283, x), q = r * (.94 + R() * .16), s = .15 + R() * .12; B.add('rock0', x + Math.cos(a) * q, hAt(x, z) + .02, z + Math.sin(a) * q, [s, s * .8, s], a * 3); } floor(x - r, z - r, x + r, z + r, get(x, z), 5, (u, v) => Math.hypot(u - x, v - z) < r - .1); put('azalea', x, z, .62); for (let i = 0; i < 6; i++) put('flower', x + Math.cos(i * 1.05 + .4) * r * .62, z + Math.sin(i * 1.05 + .4) * r * .62, .62); block(x, z, 1, 1, r); }
  if (B.kinds.picnic) B.add('picnic', -2.7, hAt(-2.7, 21.4), 21.4, .82, .5);

  /* one shape of each bush and tree is enough among the houses, turned and tinted: many shapes side by side cost far more than many plants */
  const same = { bush1: 'bush0', bush2: 'bush0', azalea1: 'azalea0', azalea2: 'azalea0', redbush1: 'redbush0', redbush2: 'redbush0', fern1: 'fern0', fern2: 'fern0', maple1: 'maple0', maple2: 'maple0', gold1: 'gold0', gold2: 'gold0', sakura2: 'sakura1', pine1: 'pine0', pine2: 'pine0', rock2: 'rock0', rock3: 'rock1', rock4: 'rock0', hv2: 'hv0', bamboo1: 'bamboo0', bamboo2: 'bamboo0', heap1: 'heap0' };
  const simple = () => { for (const l of B.items.values()) for (const h of l) if (same[h.name] && Math.hypot(h.m.elements[12] + 2, h.m.elements[14] - 2) < 66) h.name = same[h.name]; };

  /* flowers in drifts, thickest along the edges, never on a path */
  for (const [x0, z0, x1, z1] of PLOTS) { const n = (x1 - x0) * (z1 - z0) * .34 | 0; for (let i = 0; i < n; i++) { const x = lerp(x0, x1, R()), z = lerp(z0, z1, R()), e = Math.min(x - x0, x1 - x, z - z0, z1 - z), t = tile[idx(x, z)]; if (t !== T.grass || solid[idx(x, z)] || hAt(x, z) < .6 || (e > 1.4 && noise(x * .5, z * .5) < .52)) continue; const r = R(); put(r < .62 ? 'flower' : r < .78 ? 'azalea' : r < .88 ? 'redbush' : 'fern', x, z, .55 + R() * .4); } }
  simple();
}

/* places people stop at to look: what had seeded itself right on the spot, or between it and the thing one came to see, is taken out by hand. x, z, how wide, what */
const WEEDS = [
  /* lamps, posts and stones that stood in the lens where people stop: by the rice, the swing, the cottage, the long beach, the steps */
  [68.8, 22.2, .4, /^toro/], [51.4, 16.9, .4, /^andon/], [54.4, 15.9, .4, /^fern/], [53.6, 18.5, .4, /^fern/], [51.1, 15.1, .4, /^fern/], [104.6, -146.2, .5, /^face0/],
  /* before the pagoda one sees the gate and the way up to it, not a hedge; on the square nothing green right by the lens */ [-29.6, -4.6, .9, /^(bush|redbush|azalea)/], [-32.2, -5.6, .4, /^bush/], [-33.7, -8.2, .4, /^bush/], [-28, -6.6, .4, /^bush/], [-27.9, -3.9, .4, /^barrel/], [13.2, 9.2, .8, /^(fern|bush|flower)/], [13.9, 11.8, .4, /^azalea/], [28.1, 93.7, .4, /^bush/], [111.3, -48.1, .4, /^lamp/], [104.1, -41.6, .4, /^lamp/], [69.6, 91.5, .4, /^ropepost/], [71.9, 91.1, .5, /^flower2/], [106.1, -159.6, .5, /^ledges/], [-31, -13, 8, /^redbush/],
  [-124.6, -108.2, 4, /^rope/], [13.5, 152.5, .3, /^ropepost/], [12.4, 152.1, 1.4, /^rope0/], [11.3, 151.7, .3, /^ropepost/], [10.1, 151.9, .6, /^fern0/], [10.1, 151.7, 1.4, /^rope0/], [71.6, 91.8, .3, /^ropepost/], [70.6, 91.6, 1.3, /^rope0/], [74.3, 92.3, .4, /^ropepost/], [109.6, -41, 2.6, /^toro/],
  [113.6, 130.6, .5, /^palm/], [115.4, 129.9, 1.4, /^(azalea|bush|toro)/], [116.2, 130.3, .8, /^azalea/], [112.8, 130.9, 1.6, /^(reed|bush|azalea)/], [206.4, 151.8, 1.0, /^bluff/], [193.1, 187.1, .5, /^palm/], [189.7, 174.9, 1.3, /^(reed|toro)/],
  /* lanterns and posts right before the thing one came to see: the lighthouse, the square, the pagoda, the Maple Shrine, the rice */ [31.9, 94.5, .3, /^toro/], [33.47, 94.28, .3, /^toro/], [11.8, 4.9, .3, /^lamp/], [4.4, 6.6, .3, /^para/], [-25.95, -2.38, .3, /^lamp/], [-80.83, 66.88, .3, /^toro/], [70.0, 21.4, .3, /^lamp/], [205.6, 93.2, .3, /^lamp/], [19.45, -17.61, .3, /^andon/],
  [-48.3, 184.7, .5, /^palm/], [-43.6, 178.4, 1.6, /^azalea/], [16.4, 149.8, .5, /^palm/], [81.8, 94.8, .3, /^toro/], [32.2, 92.5, .3, /^toro/], [-56.4, 62.4, .3, /^toro/], [-207.6, 83.5, .5, /^toro/],
  /* one thing to look at and air round it: two lanterns too many by the bath, one under the signpost of the giants, posts and rope behind whoever walks out of the bamboo, a lantern hung before the crown of the old cherry */
  [-44.76, -63.56, .3, /^toro/], [-55.4, -50.9, .3, /^andon/], [-138.17, -103.54, .3, /^toro/], [-61.37, -98.09, .3, /^rope/], [-60.57, -99.7, .3, /^rope/], [-63.52, -95.62, .3, /^rope0/], [8.4, 8.13, .3, /^lant/],
];
/* and a few things that stood in the way of a view are carried a few steps: from x z, to x z, how wide */
const CARRY = [[-56.9, -48.4, -54.6, -44.9, 2.1, 1.7, 0], [-30.5, -3.5, -27, -4.2, .5, .5, .16], [-61.5, -80.5, -62, -74.6, 1.4, 1.4, .8], /* the waystone in the snow stood right before the hut */ [-8.5, -200.5, -4.5, -203.5, 1.4, 1.4, .8], /* and the one above the Hollow right before its mouth: it goes down to the road */ [70.5, -55.5, 76.4, -60.4, 1.4, 1.4, .8]];
export function weed(K) {
  /* the one stone by the tide pools that could be split fills the lower corner of the picture there */ { const n = K.nodes, i = n.findIndex(q => q.handles.some(h => /^bluff/.test(h.name) && Math.hypot(h.m.elements[12] - 206.4, h.m.elements[14] - 151.8) < 1)); if (i >= 0) n.splice(i, 1); }
  const { B, hAt, shapes, solid, own, idx, lights, nodes, block, ways } = K, held = new Set(nodes.flatMap(n => n.handles)), drop = new Set(), at = [];
  for (const l of B.items.values()) for (const h of l) { const x = h.m.elements[12], z = h.m.elements[14]; if (!held.has(h) && WEEDS.some(([a, b, r, k]) => Math.hypot(a - x, b - z) < r && k.test(h.name))) { drop.add(h); at.push([x, z, /^(toro|andon|lamp)/.test(h.name)]); } }
  for (const [k, l] of B.items) if (l.some(h => drop.has(h))) B.items.set(k, l.filter(h => !drop.has(h)));
  for (const [x, z, lit] of at) { for (const [k, l] of shapes) if (l.some(s => Math.hypot(s.x - x, s.z - z) < .1)) shapes.set(k, l.filter(s => Math.hypot(s.x - x, s.z - z) >= .1)); const i = idx(x, z); solid[i] = own[i]; if (lit) for (let j = lights.length - 1; j >= 0; j--) if (Math.hypot(lights[j].x - x, lights[j].z - z) < .1) lights.splice(j, 1); }
  for (const [x, z, u, v, w, d, r] of CARRY) {
    for (const [k, l] of shapes) shapes.set(k, l.filter(s => Math.hypot(s.x - x, s.z - z) >= .1)); for (let a = Math.floor(x - w / 2); a < x + w / 2; a++) for (let b = Math.floor(z - d / 2); b < z + d / 2; b++) { const i = idx(a + .5, b + .5); solid[i] = own[i]; }
    for (const l of B.items.values()) for (let i = l.length - 1; i >= 0; i--) { const h = l[i], e = h.m.elements; if (h.name === 'way' && Math.hypot(e[12] - x, e[14] - z) < .1) { e[12] = u; e[13] += hAt(u, v) - hAt(x, z); e[14] = v; } else if (!held.has(h) && /^(bush|azalea|redbush|flower|fern|reed|rock)/.test(h.name) && Math.hypot(e[12] - u, e[14] - v) < w * .5 + .5) l.splice(i, 1); }
    for (const l of lights) if (Math.hypot(l.x - x, l.z - z) < .1) { l.x = u; l.z = v; } for (const q of ways) if (Math.hypot(q.x - x, q.z - z) < .1) { q.x = u; q.z = v; } block(u, v, w, d, r);
  }
  /* the last storehouse on the quay moves along its row: its gable hung over whoever came down the lane */
  { const h = [...B.items].flatMap(([k, l]) => /^kv/.test(k) ? l : []).find(h => Math.hypot(h.m.elements[12] + 23.9, h.m.elements[14] - 80.9) < .6); if (h) {
    const e = h.m.elements, x = e[12], z = e[14], u = x - 2.2; for (const [k, l] of shapes) shapes.set(k, l.filter(s => Math.hypot(s.x - x, s.z - z) >= .1)); for (let a = Math.floor(x - 2.8); a < x + 2.8; a++) for (let b = Math.floor(z - 1.5); b < z + 1.5; b++) { const i = idx(a + .5, b + .5); solid[i] = own[i]; }
    for (const l of lights) if (Math.abs(l.x - x) < 3.4 && Math.abs(l.z - z) < 3) l.x -= 2.2; e[12] = u; block(u, z, 5.6, 3, 0, 6.2, 3.6); } }
  /* the way over the sand to the lighthouse: flat stones to the door, a rope along the water side, a boat pulled up, shells in the lee of it */
  const put = (k, x, z, s, ry = 0, c = null, dy = 0) => B.add(k, x, hAt(x, z) + dy, z, s, ry, c);
  for (let i = 0; i < 13; i++) { const t = i / 12, x = 192.7 + .3 * t + .30 * Math.sin(i * 2.4), z = 176 + 13.4 * t, r = .62 + .16 * Math.sin(i * 5.1), c = .96 + .10 * Math.sin(i * 3.7); put('grit', x, z, [r, .20, r * .84], i * 1.9, [c, c * .98, c * .94], .06); }
  const L = [[194.6, 176.6], [195.2, 179.6], [195.5, 182.6], [195.6, 185.6], [195.4, 188.4]]; L.forEach(([a, b], j) => { put('ropepost0', a, b, 1, j * 2.1); block(a, b, .3, .3, .1); const w = L[j + 1]; if (!w) return; const l = Math.hypot(w[0] - a, w[1] - b), h = hAt(...w) - hAt(a, b); B.add('rope0', a, hAt(a, b), b, [Math.hypot(l, h), .95, 1], Math.atan2(b - w[1], w[0] - a), null, 0, Math.atan2(h, l) || .001); });
  put('skiff', 198.6, 183.4, .9, 2.5, null, .1); block(198.6, 183.4, 1.6, 2.6, .9); for (const [x, z, k] of [[196.6, 180.2, 1.5], [196.2, 183.8, 1.2], [194.2, 178.9, 1.3], [193.9, 184.4, 1.4], [189.6, 180.3, 1.2]]) put('shell', x, z, k, x * 7);
  /* something to come to in places that had nothing: a boat and nets at the landing below the old road, a warm corner in the snow, logs and a cart by the way */
  for (const [k, x, z, s, r, w] of THERE) { put(k, x, z, s, r, null, k === 'skiff' ? .06 : k === 'grit' ? -.02 : 0); if (w) block(x, z, w, w, .5); if (k === 'icelamp') lights.push({ x, y: hAt(x, z) + .5, z, c: [1, .66, .32], i: 1.5, r: 5 }); if (k === 'andon') lights.push({ x, y: hAt(x, z) + 1.2, z, c: [1, .62, .30], i: 1.9, r: 7 }); if (k === 'brazier') lights.push({ x, y: hAt(x, z) + 1, z, c: [1, .60, .28], i: 2.6, r: 8 }); }
}
const THERE = [
  /* turf and low bushes hang over the edge of the cutting by the copper smith */ ['redbush0', 103.4, -146.5, .8, 1], ['fern1', 102.4, -146.6, .8, 2], ['redbush1', 104.7, -146.3, .75, 4], ['fern1', 105.4, -146.2, .9, 3], ['redbush0', 105.8, -145.7, .65, 5], ['fern1', 104.1, -145.9, .7, 0],
  ['skiff', 80.6, 99.7, .95, 2.2, 1.8], ['drift', 77.6, 98.7, .9, .4], ['shell', 76.6, 97.0, 1.2, 1], ['shell', 78.3, 96.6, 1, 4],
  ['snowman', 8.9, -183.5, 1, .9, .8], ['icelamp', 9.7, -184.5, .5, 0], ['brazier', 9.8, -189.8, .8, 0, .7], ['log', 10.3, -190.5, .6, .5],
  ['snowbank', 8.9, -183.5, .95, 1], ['snowbank', 9.8, -189.8, .8, 3], ['snowbank', 10.4, -190.7, .9, 5], ['icelamp', -16.4, -198.2, .5, 0], ['logs', -17.4, -199.4, .9, .5, 1.6],
  /* below the lighthouse, by the reed bridge, in the orchard, on the island, and on the dune under the beacon */
  ['nets', 33.7, 84.8, 1, 2.4, 1.2], ['flower0', 35.0, 86.6, 1, 0], ['flower1', 37.6, 85.6, 1, 2],
  ['cart', -153.8, 108.3, 1, 2.2, 1.5], ['flower0', -152.6, 109.3, 1.1, 0], ['flower1', -153.4, 109.9, .9, 1], ['azalea1', -155.4, 107.6, .7, 2], ['flower1', -150.4, 114.8, 1.1, 0], ['flower0', -151.2, 115.6, 1, 2],
  ['flower0', -121.3, -109.3, 1.1, 0], ['flower1', -120.6, -108.7, 1, 2], ['flower0', -121.0, -108.2, .9, 4], ['fern2', -121.8, -109.2, .9, 1], ['fern2', -121.7, -108.0, 1, 3], ['fern2', -123.2, -109.2, .8, 5], ['azalea2', -120.6, -110.2, .8, 1], ['fern2', -123.2, -107.6, .8, 2],
  ['skiff', 121.4, 140.6, .95, 2.0, 1.8], ['nets', 118.6, 139.8, .9, 1.2, 1.1], ['reed0', 120.2, 141.6, .9, 1],
  /* a lamp by the gable of the house at the crossing */ ['andon', 20.2, -13.0, 1, 0, .5],
  ['oldgold0', 203.1, 98.4, 1, 1.2, 1.6], ['ladder', 202.2, 97.0, 1, 2.4], ['cart', 204.6, 94.6, 1, .7, 1.5], ['basket', 203.0, 94.4, 1, 1], ['basket', 201.6, 96.0, 1.1, 2],
  ['skiff', 17.6, 160.7, .9, .7, 1.8], ['drift', 15.4, 159.5, .8, 1.2],
  ['fern0', 188.9, 176.6, 1, 0], ['fern0', 188.2, 175.4, .85, 2], ['fern0', 189.5, 178.0, 1.1, 4], ['reed0', 188.4, 177.4, .8, 1], ['fern2', 189.4, 176.3, 1, 1], ['drift', 187.6, 178.6, .8, 2.3], ['fern2', 188.8, 174.9, .9, 3],
];

/* two street lamps side by side where two roads meet: one is enough. And the lane at the far end of the eastern village leads to something. */
export function tidy(K) {
  const { B, hAt, shapes, solid, own, idx, lights, nodes, toro, block } = K, held = new Set(nodes.flatMap(n => n.handles)), drop = new Set(), kept = [];
  const out = (x, z, r) => { for (const [k, l] of shapes) if (l.some(s => Math.hypot(s.x - x, s.z - z) < r)) shapes.set(k, l.filter(s => Math.hypot(s.x - x, s.z - z) >= r)); const i = idx(x, z); solid[i] = own[i]; };
  for (const l of B.items.values()) for (const h of l) { if (h.name !== 'lamp') continue; const x = h.m.elements[12], z = h.m.elements[14]; if (Math.abs(x) > 44 || Math.abs(z) > 120) { if (kept.some(([a, b]) => Math.hypot(a - x, b - z) < 4.6)) { drop.add(h); out(x, z, .15); for (let i = lights.length - 1; i >= 0; i--) if (Math.hypot(lights[i].x - x, lights[i].z - z) < .1) lights.splice(i, 1); } else kept.push([x, z]); } }
  const E = [214.4, 20.4]; for (const l of B.items.values()) for (const h of l) { const x = h.m.elements[12], z = h.m.elements[14], d = Math.hypot(x - E[0], z - E[1]); if (!held.has(h) && (d < 2.6 || (d < 8 && x + z > E[0] + E[1] - 2 && /^(sakura|maple|gold|oak|pine)/.test(h.name)))) { drop.add(h); out(x, z, .2); } }
  for (const [k, l] of B.items) if (l.some(h => drop.has(h))) B.items.set(k, l.filter(h => !drop.has(h)));
  const put = (k, x, z, s, ry) => B.add(k, x, hAt(x, z), z, s, ry); put('pergola', 213.0, 19.0, 1.15, Math.PI / 4); put('shrinelet', E[0] + .8, E[1] + .8, 1.25, -Math.PI * .75); block(E[0] + .8, E[1] + .8, 1.2, 1.2); toro(212.6, 21.4); toro(215.6, 18.4); put('bench', 210.9, 20.4, 1, Math.PI * .75); block(210.9, 20.4, .8, .8);
  for (let i = 0; i < 14; i++) { const a = bend(i / 14 * 6.283, 2), q = 2.1 + (i * .37 % 1) * 1.1; put(i % 3 ? 'flower' + (i % 2) : 'azalea0', E[0] + .6 + Math.cos(a) * q, E[1] + .6 + Math.sin(a) * q, .55 + (i * .61 % 1) * .4, a); }
}

/* A few single things stand somewhere else than their dice said, each moved by hand with all that belongs to it: what one bumps into, its light, its place in the harvest.
   what, from x z, to x z, how far round it lights and shapes go along, how much small green makes room where it arrives, how it is turned */
const MOVED = [
  [/^andon/, -48.6, -50.9, -47.5, -55.5, 1.2, .5], /* behind the bath, where it shines on the water, not before it */
  [/^lamp/, 84.0, 27.4, 83.2, 31.4, 1.2, .5], /* it stood in the middle of the road's own line of sight */
  [/^toro/, -79.9, 74.5, -80.2, 80.2, 1.2, .5], /* down by the pond, clear of the gate of the Maple Shrine */
  [/^tv/, 85.3, 15.5, 87.6, 22.2, 4.4, 3.6], /* the last farmhouse by the rice looks out over the big field */
  [/^oak/, -25.0, 93.3, -28.8, 100.8, .3, 1.0], /* by the landing: a tree beside the water, not over the lens */
  [/^lamp/, 106.0, -46.4, 104.3, -49.4, 1.2, .5], /* it hung before the roof of the cottage behind it */
  [/^lamp/, -126.4, -109.11, -130.6, -107.7, 1.2, .6], /* beside the house under the giants, not before it */
  [/^kv0/, 29.1, 81.2, 27.7, 81.2, 4.4, .6], /* the corner of its roof hung in to the picture of the lighthouse */
  [/^toro/, -54.6, -164.4, -49.7, -161.7, 1.2, .6], /* beside the pool, so that the white water falls free */
  [/^hv4/, 21.66, -13.99, 23.7, -13.4, 4.4, 1.6], /* a step back from the crossing: the whole house is seen */
  [/^pots/, 48.9, -32.4, 48.7, -24.5, .3, .8], /* jars by the letter box */
  [/^pine/, 6.5, -179.3, 1.0, -176.5, .3, 1.0], /* beside the long stairs in the snow: its boughs hung before the moon */
  [/^pine/, -63.5, -164.8, -70.5, -163.0, .3, 1.0], /* by the Long White Fall: one bough hung in to the corner of the picture */
];
export function move(K) {
  const { B, hAt, shapes, solid, own, idx, lights, nodes, occ } = K, held = new Set(nodes.flatMap(n => n.handles));
  for (const [what, x, z, u, v, r, clear, turn = 0] of MOVED) {
    const h = [...B.items].flatMap(([, l]) => l).find(h => what.test(h.name) && Math.hypot(h.m.elements[12] - x, h.m.elements[14] - z) < .5); if (!h) continue; const e = h.m.elements, dx = u - e[12], dz = v - e[14], dy = hAt(u, v) - hAt(e[12], e[14]), X = e[12], Z = e[14];
    for (const l of B.items.values()) for (let i = l.length - 1; i >= 0; i--) { const q = l[i], a = q.m.elements; if (q !== h && !held.has(q) && /^(bush|azalea|redbush|flower|fern|reed|rock|herb|pine|gold|maple|sakura)/.test(q.name) && Math.hypot(a[12] - u, a[14] - v) < clear + (/^(bush|azalea|redbush|pine|gold|maple|sakura)/.test(q.name) ? .6 : 0)) l.splice(i, 1); }
    for (let i = nodes.length - 1; i >= 0; i--) if (!nodes[i].handles.includes(h) && Math.hypot(nodes[i].x - u, nodes[i].z - v) < clear) { const gone = new Set(nodes[i].handles); for (const l of B.items.values()) for (let k = l.length - 1; k >= 0; k--) if (gone.has(l[k])) l.splice(k, 1); for (const [k, l] of shapes) shapes.set(k, l.filter(s => s.n !== nodes[i])); nodes.splice(i, 1); }
    e[12] += dx; e[13] += dy; e[14] += dz; if (turn) h.m.multiply(h.m.clone().makeRotationY(turn));
    const go = new Set(); for (const l of shapes.values()) for (const s of l) if (Math.hypot(s.x - X, s.z - Z) < .15) go.add(s); for (const [k, l] of shapes) if (l.some(s => go.has(s))) shapes.set(k, l.filter(s => !go.has(s)));
    /* a house keeps the lamplight out where it stands now, not where it stood */ if (r > 4) { const at = (a, b) => Math.floor((b + H) * 2) * (HN - 1) + Math.floor((a + H) * 2), kept = []; for (const s of go) for (let a = s.x - (s.r || s.hw) + .25; a < s.x + (s.r || s.hw); a += .5) for (let b = s.z - (s.r || s.hd) + .25; b < s.z + (s.r || s.hd); b += .5) if (occ[at(a, b)]) { kept.push([a, b, occ[at(a, b)]]); occ[at(a, b)] = 0; } for (const [a, b, q] of kept) occ[at(a + dx, b + dz)] = q; }
    for (const s of go) { const ex = s.r || s.hw, ez = s.r || s.hd, cells = f => { for (let a = Math.floor(s.x - ex + .1); a < s.x + ex - .1; a++) for (let b = Math.floor(s.z - ez + .1); b < s.z + ez - .1; b++) f(idx(a + .5, b + .5)); }; cells(i => { solid[i] = own[i]; }); s.x += dx; s.z += dz; cells(i => { solid[i] = 1; }); for (let a = Math.floor((s.x - ex - 1) / 4); a <= Math.floor((s.x + ex + 1) / 4); a++) for (let b = Math.floor((s.z - ez - 1) / 4); b <= Math.floor((s.z + ez + 1) / 4); b++) { const k = a * 1000 + b; shapes.has(k) ? shapes.get(k).push(s) : shapes.set(k, [s]); } }
    for (const l of lights) if (Math.hypot(l.x - X, l.z - Z) < r) { l.x += dx; l.z += dz; l.y += dy; } for (const n of nodes) if (n.handles.includes(h)) { n.x += dx; n.z += dz; }
  }
}

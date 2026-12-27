/* The player's own land as it is found: a worn path in from the gate, two or three old trees, flowers along the fence, a landing and a bench on the shore before it.
   To the west and the south nothing stands between it and the bay. Nothing here is in the way. A tree goes as soon as anything is built or paved near its foot, and comes back when the place is free again. */
import { rng, noise, smooth, lerp } from './mb.js';
import { T, H, N, LAND, MEADOW, BASE, DECK } from './ground.js';
import { HN, pond } from './lands.js';
import { rise } from './ground.js';
import { tread } from './soul.js';

const POND = { x: 87.4, z: -50.2, rx: 5.2, rz: 3.1 };
/* The land is laid out like the first dusk picture: whoever stands at LOOK and faces the setting sun has the old maple and its swing on the left, a path that bends, and the house at the end of it on the right */
export const LOOK = { x: LAND.x + 24, z: LAND.z + 20.5, yaw: 1.287 };
const RX = .28, RZ = -.96, seat = (a, b) => [LOOK.x + RX * a + RZ * (6.4 - b), LOOK.z + RZ * a - RX * (6.4 - b)];
const TRAIL = [[-.5, 11], [3, 13.8], [8, 16.1], [13, 17.0], [18, 17.6], [22.4, 19.6]].map(([x, z]) => [LAND.x + x, LAND.z + z]), HOMEWAY = [[.2, 13], [.3, 8], [-1.0, 3.2], [.3, -.6], [2.5, -2.7], [4.3, -4.05], [5.0, -5.2]].map(q => seat(...q));
/* where the eye goes from the old meadow behind the east gate, towards the setting sun: nothing tall is planted there, so that the hills stand free */
export const vista = (x, z) => { const a = x - 74, b = z + 19.5, f = a * RZ - b * RX, r = a * RX + b * RZ; return f > 20 && f < 95 && Math.abs(r - f * .10) < f * .50; };
/* metres from the middle of the worn path */
const off = (x, z) => { let d = 1e9; for (const L of [TRAIL, HOMEWAY]) for (let i = 0; i < L.length - 1; i++) { const [ax, az] = L[i], [bx, bz] = L[i + 1], ux = bx - ax, uz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * ux + (z - az) * uz) / (ux * ux + uz * uz))); d = Math.min(d, Math.hypot(x - ax - ux * t, z - az - uz * t)); } return d; };
/* 0 grass .. 1 bare earth */
export const trail = (x, z) => x < LAND.x - 1 || x > LAND.x + 36 || z < LAND.z + .5 || z > LAND.z + 29 ? 0 : smooth(1.25, .55, off(x, z) + (noise(x * .8, z * .8) - .5) * .9) * smooth(LAND.x + 34, LAND.x + 27, x);
/* the old trees: kind, x, z, size */
const GROVE = [['oak1', 44.6, 3.8, 1.4], ['sakura2', 48.4, 23.4, 1.25]].map(([k, x, z, s]) => [k, LAND.x + x, LAND.z + z, s]);

/* The meadow behind the east gate, where the land once lay: the old trees, flowers in drifts, stones, and the line people walk when they do not want to go round */
const TREES = [['oak1', 87.5, -36.6, 1.35], ['maple1', 52.4, -13.4, 1.1], ['gold2', 91.5, -31.5, 1.25], ['maple0', 97.6, -17.4, 1.2], ['oak0', 95.5, -26.0, 1.2], ['sakura2', 88.0, -13.4, 1.1], ['sakura0', 57.4, -38.2, 1.15], ['gold0', 100.6, -36.8, .95]];
export function meadow(K) {
  const { B, F, hAt, shape, shade, get, block, solid, idx, roadDist } = K, R = rng(5231), pick = l => l[R() * l.length | 0], put = (k, x, z, s, c = null) => B.add(F[k] ? k + (R() * F[k].length | 0) : k, x, hAt(x, z), z, s, R() * 6.283, c);
  tread(K, [[49.6, -29], [54, -27.4], [60, -24.6], [67, -24.0], [75, -21.6], [83, -18.2], [90, -16.8], [95, -12.6], [98, -8.4]], .42);
  for (const [k, x, z, s] of TREES) { B.add(k, x, hAt(x, z), z, s, R() * 6, [.92 + R() * .2, .92 + R() * .2, .9 + R() * .2]); block(x, z, .9, .9, .28 * s); shade(x, z, .9, .9, .5); for (let i = 0; i < 4; i++) { const a = R() * 6.283, d = .9 + R() * 1.3; put(pick(['fern', 'fern', 'azalea', 'flower']), x + Math.cos(a) * d, z + Math.sin(a) * d, .7 + R() * .4); } }
  for (const [x, z, s] of [[62.5, -34.8, .9], [63.7, -34.2, .5], [79.4, -31.2, .7], [71.2, -13.6, .8], [70.2, -13.2, .4], [101.6, -22.6, .7]]) { B.add('heap' + (s * 10 | 0) % 2, x, hAt(x, z) - .1 * s, z, s, R() * 6, [.96, 1, .98]); shape(x, z, 0, 0, .7 * s); for (let i = 0; i < 3; i++) put(pick(['fern', 'flower', 'bush']), x + (R() - .5) * 2.6, z + (R() - .5) * 2.6, .6 + R() * .4); }
  /* flowers keep company: each drift has its colour, and between them there is only grass */
  const HUE = [[1.25, .8, .9], [1.3, 1.15, .6], [.8, .85, 1.35], [1.25, 1.25, 1.25]];
  for (let z = MEADOW.z - 1; z < MEADOW.z + MEADOW.d + 1; z++) for (let x = MEADOW.x - 1; x < MEADOW.x + MEADOW.w + 1; x++) {
    const u = x + R(), v = z + R(), q = R(), n = noise(u * .12 + 20, v * .12), t = get(u, v); if (t !== T.grass && t !== T.forest || solid[idx(u, v)] || roadDist(u, v) < 2.3) continue;
    if (q < (n > .62 ? .52 : n > .54 ? .13 : .012)) { const c = HUE[Math.floor(noise(u * .05 + 60, v * .05 + 12) * 9.7) % 4], b = .86 + R() * .28; put('flower', u, v, .8 + R() * .6, c.map(w => w * b)); } else if (q > .988) put(pick(['fern', 'fern', 'bush', 'azalea']), u, v, .6 + R() * .5);
  }
}

export function homestead(K) {
  const { B, F, hAt, tile, idx, HG, sa, sb, SN, nodes, shape, shade, block, toro, lamp, andon, light, lights, get, solid } = K, R = rng(6107), jit = () => { const v = .82 + R() * .4; return [v * (.92 + R() * .16), v, v * (.92 + R() * .16)]; };
  /* the pond is dug after everything else has found its place: whatever stood there moves out */
  const held = new Set(nodes.flatMap(n => n.handles)); for (const list of B.items.values()) for (let i = list.length - 1; i >= 0; i--) { const e = list[i].m.elements; if (pond(POND, e[12], e[14]) < 1.12 && !held.has(list[i])) list.splice(i, 1); }
  for (let j = Math.floor((POND.z - 6 + H) * 2); j < (POND.z + 6 + H) * 2; j++) for (let i = Math.floor((POND.x - 8 + H) * 2); i < (POND.x + 8 + H) * 2; i++) { const x = i / 2 - H, z = j / 2 - H, p = pond(POND, x, z) + (noise(x * .7, z * .7) - .5) * .16; HG[j * HN + i] = lerp(HG[j * HN + i], -1.15, smooth(1.24, .74, p)); }
  for (let j = 0; j < 12; j++) for (let i = 0; i < 16; i++) { const x = Math.floor(POND.x - 8) + i + .5, z = Math.floor(POND.z - 6) + j + .5; if (hAt(x, z) < .12) { tile[idx(x, z)] = T.water; for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) { const q = (((z + H) * 2 - 1 + b | 0) * SN + ((x + H) * 2 - 1 + a | 0)) * 4; sa[q] = sa[q + 1] = sa[q + 3] = 0; sa[q + 2] = 250; } } }
  const put = (k, x, z, s, c = jit(), ry = R() * 6.283, dy = 0) => B.add(F[k] ? k + (R() * F[k].length | 0) : k, x, hAt(x, z) + dy, z, s, ry, c);
  for (let i = 0; i < 30; i++) { const a = i / 30 * 6.283 + R() * .15, k = 1.08 + R() * .16, x = POND.x + Math.cos(a) * POND.rx * k, z = POND.z + Math.sin(a) * POND.rz * k, front = Math.sin(a) > .55 && Math.abs(Math.cos(a)) < .5, r = R(); if (get(x, z) === T.road || solid[idx(x, z)]) continue; if (r < .34) B.add('heap' + (R() * 2 | 0), x, hAt(x, z) - .08, z, .34 + R() * .34, R() * 6, [.96, 1, .98]); else if (!front) put(['reed', 'reed', 'fern', 'azalea', 'flower'][R() * 5 | 0], x, z, .8 + R() * .4); }
  for (const [a, b] of [[-2.4, .4], [1.9, -.9], [.4, 1.1]]) B.add('lily0', POND.x + a, 0, POND.z + b, .75, R() * 6);
  /* a bench in the shade beside it, looking over the water */
  { const x = POND.x + 1.2, z = POND.z + 4.6; B.add('bench', x, hAt(x, z), z, 1, Math.PI); block(x, z, 1.2, .5); toro(x + 2.3, z + .1); light(POND.x, .8, POND.z, [1, .7, .4], .9, 7, true); }
  for (const [k, x, z, s] of [['sakura1', 81.0, -51.6, 1.35], ['oak2', 79.6, -46.6, 1.3], ['maple1', 92.6, -54.2, 1.2]]) if (!solid[idx(x, z)]) { B.add(k, x, hAt(x, z), z, s, R() * 6, jit()); block(x, z, .9, .9, .3 * s); shade(x, z, .9, .9, .5); }
  /* flowers and low bushes lean on the fence from outside */
  for (let x = LAND.x + 1; x < LAND.x + LAND.w; x += .8 + R() * 1.0) { const z = LAND.z - 1.4 - R() * 1.5, c = noise(x * .13, 7), q = c * .8 + R() * .2; if (c < .44 && R() > .06) continue; if (get(x, z) !== T.grass && get(x, z) !== T.forest) continue; put(q < .47 ? 'fern' : q < .60 ? 'flower' : q < .70 ? 'bush' : 'azalea', x, z, .6 + R() * .7); }
  for (let z = LAND.z + 2; z < LAND.z + LAND.d; z += 1.0 + R()) if (noise(z * .17, 3) > .54) put(R() < .75 ? 'flower' : 'azalea', LAND.x + LAND.w + 1.2 + R() * 1.4, z, .6 + R() * .5);
  /* some jars nobody moved, and what grew up round them, make the gate a gate */
  B.add('pots', LAND.x - 1.3, hAt(LAND.x - 1.3, LAND.z + 15.5), LAND.z + 15.5, .85, 1.5); /* by the letter box */ for (const [k, z, o, s] of [['azalea', 6.4, 1.2, .95], ['bush', 5.7, .9, .7], ['azalea', 16.5, 1.3, .6], ['fern', 17.3, 1.0, .8]]) put(k, LAND.x - o, LAND.z + z, s);
  /* the lane down the shore: a lamp where it leaves the coast road, one half way, and a light at the end of the landing. Beside the landing a bench looks over the bay to the harbour */
  for (const [x, z, r] of [[60.9, 95.2, -2.4], [59.9, 104.2, 1.4]]) lamp(x, z, hAt(x, z), r);
  andon(48.2, 124.5, DECK); { const x = 58.6, z = 121.2; B.add('bench', x, hAt(x, z), z, 1, -Math.PI / 2 + .12); shape(x, z, .3, .6, 0); shade(x, z, .6, 1.2, .4); for (const [k, a, b, s] of [['reed', -1.2, 1.9, .9], ['reed', -.6, 2.3, .7], ['fern', .8, -1.5, .8], ['azalea', 1.2, 1.7, .6], ['flower', 1.0, -.6, .9], ['flower', .9, .9, .8]]) put(k, x + a, z + b, s); }
  const grove = GROVE.map(([k, x, z, s]) => { shape(x, z, 0, 0, .28 * s); const n = { gone: false }; K.last().n = n; return { x, z, n, h: B.add(k, x, BASE + rise(x, z), z, s, R() * 6, jit()) }; });
  /* the picture itself */
  const prop = (k, a, b, s = 1, ry = 0, foot = .1, dy = 0, rz = 0) => { const [x, z] = seat(a, b), n = { gone: false }; if (foot) { shape(x, z, 0, 0, foot); K.last().n = n; } const o = { x, z, n, h: B.add(k, x, BASE + rise(x, z) + dy, z, s, ry, [1, 1, 1], 0, rz) }; grove.push(o); return o; }, YAW = LOOK.yaw;
  prop('oldmaple0', -5.4, -3.8, 1, YAW, .52); { const [x, z] = seat(-5.4 + 2.45, -3.1); light(x, 3.2 + rise(x, z), z, [1, .62, .26], 1.9, 6.5, true); lights.at(-1).n = grove.at(-1).n; }
  for (const [a, b, r] of [[-2.05, 1.35, 0], [3.35, -1.75, Math.PI]]) { const p = prop('lamp', a, b, .84, YAW + r, .12); const [x, z] = seat(a + (r ? -.55 : .55), b); light(x, 2.1 + rise(x, z), z, [1, .62, .26], 2.2, 7.5, true); lights.at(-1).n = p.n; }
  for (const L of [[[-2.2, 9.6], [-2.4, 7.0], [-3.1, 4.9], [-3.5, 2.6]], [[2.5, 1.0], [3.7, -.9], [5.3, -2.0], [7.6, -2.2], [9.7, -3.1]]]) L.forEach((q, i) => { prop('ropepost0', ...q, .92 + (i * .37 % .2), YAW + i, .09); const w = L[i + 1]; if (!w) return; const [x0, z0] = seat(...q), [x1, z1] = seat(...w), l = Math.hypot(x1 - x0, z1 - z0); prop('rope0', ...q, [l, .94, 1], Math.atan2(z0 - z1, x1 - x0), 0, 0, Math.atan2(rise(x1, z1) - rise(x0, z0), l)); });
  for (const [a, b, s] of [[-2.8, 1.0, .62], [2.3, -.4, .36], [-7.8, -5.6, .85], [10.6, -5.4, .7]]) prop('heap' + (s * 10 | 0) % 2, a, b, s, a * 2, .5 * s, -.10 * s);
  for (const [a, b, s] of [[-2.0, 4.6, 1], [-1.7, 5.3, .8], [1.6, 2.0, 1], [2.0, 1.2, .8], [-3.4, -1.6, 1.1], [-2.6, -2.5, .9], [-6.6, -.9, 1.1]]) prop('flower2', a, b, s, a * 3, 0);
  for (const [a, b, s] of [[-3.3, 7.2, 1.1], [-4.2, 6.4, 1], [3.7, 6.0, 1.05], [-9.8, 1.6, 1.1], [8.8, 5.0, 1.1], [7.9, 4.2, 1], [11.5, -2.0, 1]]) prop('fern0', a, b, s, YAW + a, 0);
  return { trail, grove };
}

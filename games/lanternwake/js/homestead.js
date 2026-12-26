/* The player's own land as it is found: a worn path in from the gate, some old trees, flowers along the fence, and a pond with a bench beyond the north side.
   Nothing here is in the way. A tree goes as soon as anything is built or paved near its foot, and comes back when the place is free again. */
import { rng, noise, smooth, lerp } from './mb.js';
import { T, H, N, LAND, BASE } from './ground.js';
import { HN, pond } from './lands.js';

const POND = { x: 87.4, z: -50.2, rx: 5.2, rz: 3.1 };
const TRAIL = [[49.5, -29], [53, -28.8], [57, -27.2], [61.5, -26.6], [66, -28.2], [71, -30.6], [76, -31], [80, -29]];
/* metres from the middle of the worn path */
const off = (x, z) => { let d = 1e9; for (let i = 0; i < TRAIL.length - 1; i++) { const [ax, az] = TRAIL[i], [bx, bz] = TRAIL[i + 1], ux = bx - ax, uz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * ux + (z - az) * uz) / (ux * ux + uz * uz))); d = Math.min(d, Math.hypot(x - ax - ux * t, z - az - uz * t)); } return d; };
/* 0 grass .. 1 bare earth */
export const trail = (x, z) => x < LAND.x - 1 || x > 82 || z < -34 || z > -23 ? 0 : smooth(1.25, .55, off(x, z) + (noise(x * .8, z * .8) - .5) * .9) * smooth(82, 74, x);
/* the old trees: kind, x, z, size */
const GROVE = [['oak1', 77.5, -35.2, 1.45], ['sakura0', 60.5, -34.6, 1.25], ['gold2', 91.5, -31.5, 1.25], ['maple0', 97.6, -17.4, 1.2], ['oak0', 69.5, -15.2, 1.2], ['sakura2', 84.4, -20.6, 1.1]];

export function homestead(K) {
  const { B, F, hAt, tile, idx, HG, sa, sb, SN, nodes, shape, shade, block, toro, light, get, solid } = K, R = rng(6107), jit = () => { const v = .82 + R() * .4; return [v * (.92 + R() * .16), v, v * (.92 + R() * .16)]; };
  /* the pond is dug after everything else has found its place: whatever stood there moves out */
  const held = new Set(nodes.flatMap(n => n.handles)); for (const list of B.items.values()) for (let i = list.length - 1; i >= 0; i--) { const e = list[i].m.elements; if (pond(POND, e[12], e[14]) < 1.12 && !held.has(list[i])) list.splice(i, 1); }
  for (let j = Math.floor((POND.z - 6 + H) * 2); j < (POND.z + 6 + H) * 2; j++) for (let i = Math.floor((POND.x - 8 + H) * 2); i < (POND.x + 8 + H) * 2; i++) { const x = i / 2 - H, z = j / 2 - H, p = pond(POND, x, z) + (noise(x * .7, z * .7) - .5) * .16; HG[j * HN + i] = lerp(HG[j * HN + i], -1.15, smooth(1.24, .74, p)); }
  for (let j = 0; j < 12; j++) for (let i = 0; i < 16; i++) { const x = Math.floor(POND.x - 8) + i + .5, z = Math.floor(POND.z - 6) + j + .5; if (hAt(x, z) < .12) { tile[idx(x, z)] = T.water; for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) { const q = (((z + H) * 2 - 1 + b | 0) * SN + ((x + H) * 2 - 1 + a | 0)) * 4; sa[q] = sa[q + 1] = sa[q + 3] = 0; sa[q + 2] = 250; } } }
  const put = (k, x, z, s, c = jit(), ry = R() * 6.283, dy = 0) => B.add(F[k] ? k + (R() * F[k].length | 0) : k, x, hAt(x, z) + dy, z, s, ry, c);
  for (let i = 0; i < 30; i++) { const a = i / 30 * 6.283 + R() * .15, k = 1.08 + R() * .16, x = POND.x + Math.cos(a) * POND.rx * k, z = POND.z + Math.sin(a) * POND.rz * k, front = Math.sin(a) > .55 && Math.abs(Math.cos(a)) < .5, r = R(); if (get(x, z) === T.road || solid[idx(x, z)]) continue; if (r < .34) B.add('heap' + (R() * 2 | 0), x, hAt(x, z) - .08, z, .34 + R() * .34, R() * 6, [.96, 1, .98]); else if (!front) put(['reed', 'reed', 'fern', 'azalea', 'flower'][R() * 5 | 0], x, z, .8 + R() * .4); }
  for (const [a, b] of [[-2.4, .4], [1.9, -.9], [.4, 1.1]]) B.add('lily0', POND.x + a, 0, POND.z + b, .75, R() * 6);
  /* a bench in the shade beside it, looking over the water to the land */
  { const x = POND.x + 1.2, z = POND.z + 4.6; B.add('bench', x, hAt(x, z), z, 1, Math.PI); block(x, z, 1.2, .5); toro(x + 2.3, z + .1); light(POND.x, .8, POND.z, [1, .7, .4], .9, 7, true); }
  for (const [k, x, z, s] of [['sakura1', 81.0, -51.6, 1.35], ['oak2', 79.6, -46.6, 1.3], ['maple1', 92.6, -54.2, 1.2]]) if (!solid[idx(x, z)]) { B.add(k, x, hAt(x, z), z, s, R() * 6, jit()); block(x, z, .9, .9, .3 * s); shade(x, z, .9, .9, .5); }
  /* flowers and low bushes lean on the fence from outside */
  for (let x = LAND.x + 1; x < LAND.x + LAND.w; x += 1.1 + R() * 1.5) { const z = LAND.z - 1.5 - R() * .7, q = R(); if (get(x, z) !== T.grass && get(x, z) !== T.forest) continue; put(q < .3 ? 'azalea' : q < .55 ? 'bush' : q < .9 ? 'flower' : 'fern', x, z, .75 + R() * .45); }
  for (let z = LAND.z + 2; z < LAND.z + LAND.d; z += 1.6 + R() * 2) put(R() < .5 ? 'flower' : 'azalea', LAND.x + LAND.w + 1.4, z, .7 + R() * .3);
  /* two big jars and low hedges make the gate a gate */
  for (const s of [-1, 1]) { B.add('pots', LAND.x - 1.0, hAt(LAND.x - 1, -29 + s * 3.5), -29 + s * 3.5, .85, s); put('azalea', LAND.x - 1.1, -29 + s * 4.8, .8); put('bush', LAND.x - 1.1, -29 + s * 6.0, .75); }
  const grove = GROVE.map(([k, x, z, s]) => { shape(x, z, 0, 0, .28 * s); const n = { gone: false }; K.last().n = n; return { x, z, n, h: B.add(k, x, BASE, z, s, R() * 6, jit()) }; });
  return { trail, grove };
}

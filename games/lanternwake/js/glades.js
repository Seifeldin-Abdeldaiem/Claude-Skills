/* The gardener's last walk through the far country: a way cut through here, a great stone set there. Everything in it is placed by hand; no dice. */
import { smooth } from './mb.js';

/* ways to look and walk along: from, to, half the width, 1: the grass may stand. What had seeded itself there goes, and the grass stays low */
const WAYS = [
  /* to the Hollow */ [69, -50, 75.6, -71, 2.7, 1], [70.5, -56, 70.5, -57, 3.6, 1], /* between the elders */ [-211, -62, -225, -78, 2.8], [-208, -60, -214, -66, 2.2], [-209.6, -66, -209, -66.5, 1],
  /* the way round Stillmere */ [-207.4, 84, -206, 69, 2.6], [-206, 69, -200, 60, 2.6], /* to the outflow bridge */ [-143, 60, -159, 61.5, 2.4], [-150, 63, -156, 65, 2.2], /* down to the lake */ [-128, 24.6, -153, 16.4, 3.4], /* the foot of the path to the house under the giants */ [-117, -108.6, -122, -109, 1.7, 1], /* to the shining pool */ [-94, -47, -101.5, -58, 2.7],
];
const SOWN = /^(sakura|maple|gold|oak|pine|bamboo|bush|azalea|redbush|flower|fern|reed|rock|bluff|heap|face|log|stump|shroom|herb|hay|wall|sleeper|pillar|crag|ledges)/, BIG = /^(sakura|maple|gold|oak|pine|bluff|heap|face|log|stump|sleeper|pillar|wall|crag|ledges)/;
const off = ([a, b, c, d], x, z) => { const u = c - a, v = d - b, t = Math.max(0, Math.min(1, ((x - a) * u + (z - b) * v) / (u * u + v * v || 1))); return Math.hypot(x - a - u * t, z - b - v * t); };
export const low = (x, z) => { for (const w of WAYS) if (!w[5] && off(w, x, z) < w[4] - .5 + .5 * Math.sin(x * 1.3 + z * .9)) return true; return false; };

/* kind, x, z, size, turn, how far it is sunk, how high for its size */
const STONES = [
  /* the elders' way ends at a lamp between two stones */ ['bluff1', -227.4, -77.2, 1.5, .4, 0, 1], ['bluff2', -223.2, -81.6, 1.2, 2, 0, .9],
  /* the Long White Fall comes down between buttresses, over stones, not down a wall */ ['rib0', -54.0, -181.6, 1.35, .15, -.6, 1.15], ['rib1', -36.6, -181.4, 1.4, -.2, -.6, 1.2], ['rib2', -47.95, -182.0, .50, .05, -.4, 1.7], ['rib0', -42.95, -182.0, .52, -.1, -.4, 1.5], ['rib1', -53.2, -184.6, 1.1, 0, -3, 1.2], ['rib2', -38.2, -184.6, 1.1, .1, -3, 1.2], ['rib2', -29.6, -181.8, 1.1, -.1, -.6, 1.0], ['rib0', -31.4, -184.8, 1.0, .1, -3, 1.2],
  ['bluff0', -47.9, -178.4, 1.7, .6, .75, .9], ['bluff1', -43.0, -178.6, 1.5, 2.2, .75, 1], ['bluff2', -51.4, -177.2, 1.9, 1.1, .6, .8], ['bluff0', -39.6, -177.6, 1.8, 3, .4, .9], ['bluff2', -45.0, -175.6, .9, .3, 1.0, .8],
];
const LAMPS = [[-224.6, -79.4], [-202.8, 60.8]];

export function glades({ B, chips, hAt, nodes, shapes, solid, own, idx, block, shade, toro, tile, T, get }) {
  const chip = new Set(chips.filter(c => c[1] % 7 % 3).map(c => c[0])), held = new Set(nodes.flatMap(n => n.handles)); /* a few stones before the Hollow, no field of chips */
  for (const list of B.items.values()) for (let i = list.length - 1; i >= 0; i--) { const h = list[i], e = h.m.elements, x = e[12], z = e[14], spare = chip.has(h) && !held.has(h); if (!spare && !SOWN.test(h.name)) continue; const big = BIG.test(h.name), r = big ? /^(bluff|heap|face|wall|sleeper|ledges|crag)/.test(h.name) ? Math.hypot(e[0], e[2]) * .6 : .9 : .2; if (!spare && !WAYS.some(w => off(w, x, z) < w[4] + r)) continue; list.splice(i, 1);
    for (let k = nodes.length - 1; k >= 0; k--) if (nodes[k].handles.includes(h)) nodes.splice(k, 1);
    if (big || spare) { for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const s = shapes.get((Math.floor(x / 4) + a) * 1000 + Math.floor(z / 4) + b); if (s) for (let q = s.length - 1; q >= 0; q--) if (Math.abs(s[q].x - x) < .1 && Math.abs(s[q].z - z) < .1) s.splice(q, 1); solid[idx(x + a, z + b)] = own[idx(x + a, z + b)]; } } }
  for (const [k, x, z, s, ry, dy, sy] of STONES) { B.add(k, x, hAt(x, z) + dy, z, [s, s * sy, s], ry, k.startsWith('rib') ? [.90, 1, 1.12] : null); if (s > .8 && z > -180 && dy < .3) { block(x, z, s, s, s * .6); shade(x, z, s * 1.2, s, .8); } }
  for (const [x, z] of LAMPS) if (get(x, z) !== T.water) toro(x, z);
}

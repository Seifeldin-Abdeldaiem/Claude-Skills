/* The gardener's last walk through the far country: a way cut through here, a great stone set there. Everything in it is placed by hand; no dice. */
import { smooth } from './mb.js';

/* ways to look and walk along: from, to, half the width, 1: the grass may stand, how far off a giant has to keep. What had seeded itself there goes, and the grass stays low */
const WAYS = [
  /* to the Hollow */ [69, -50, 75.6, -71, 2.7], [70.5, -56, 70.5, -57, 3.6], /* to the purple boat */ [84, -75, 88.2, -65.5, 2.2, 1], /* between the elders */ [-211, -62, -225, -78, 2.8, 0, 3], [-205, -56, -214, -66, 2.2, 0, 4.5], [-209.6, -66, -209, -66.5, 1],
  /* over the slabs of the court */ [-194, -34, -202.6, -34, 2.4],
  /* the way round Stillmere */ [-207.4, 84, -206, 69, 2.6], [-206, 69, -200, 60, 2.6], /* under the giants */ [-142, -87, -140.6, -99, 2.4], /* to the outflow bridge */ [-143, 60, -159, 61.5, 2.4], [-150, 63, -156, 65, 2.2], [-150, 65, -153, 73, 3.4], /* down to the lake */ [-128, 24.6, -153, 16.4, 3.4], /* the foot of the path to the house under the giants */ [-117, -108.6, -122, -109, 1.7, 1], /* to the shining pool */ [-94, -47, -101.5, -58, 2.7], /* off the road to the dark gate */ [-68.2, -25.2, -64.4, -28.8, 1.3], /* the brow where the small house stands */ [-129.8, -114.4, -125.4, -108.4, 1.2, 1, 3.4],
];
/* ground that stood between the eye and the water, taken down to a lawn: from, to, half the width, how high it may be at each end */
const DUG = [[-150, 65, -153, 73, 4.2, .95, .85], [-166, 66, -165, 77, 7.5, .9, .95], [-152, 63.4, -159, 63.4, 2.6, .92, .9], [-134, 22.6, -152, 16.6, 4.6, 1.0, .75]];
const SOWN = /^(rib|sakura|maple|gold|oak|pine|bamboo|bush|azalea|redbush|flower|fern|reed|rock|bluff|heap|face|log|stump|shroom|herb|hay|wall|sleeper|pillar|crag|ledges)/, BIG = /^(rib|sakura|maple|gold|oak|pine|bluff|heap|face|log|stump|sleeper|pillar|wall|crag|ledges)/;
const off = ([a, b, c, d], x, z) => { const u = c - a, v = d - b, t = Math.max(0, Math.min(1, ((x - a) * u + (z - b) * v) / (u * u + v * v || 1))); return Math.hypot(x - a - u * t, z - b - v * t); };
/* how high the grass stands: a soft lawn along a way that was cut, and it rises again over a few paces, so that no wall of blades begins at an edge */
export const trim = (x, z) => { let k = 1; for (const w of WAYS) if (!w[5] && x > Math.min(w[0], w[2]) - 8 && x < Math.max(w[0], w[2]) + 8 && z > Math.min(w[1], w[3]) - 8 && z < Math.max(w[1], w[3]) + 8) k = Math.min(k, .36 + .64 * smooth(w[4] - .8, w[4] + 3.6, off(w, x, z) + .5 * Math.sin(x * 1.3 + z * .9))); return k; };

/* kind, x, z, size, turn, how far it is sunk, how high for its size */
const DRY = [.80, .86, 1.06], WET = [.60, .68, .92], STONES = [
  /* the elders' way ends at a lamp between two stones */ ['bluff1', -227.4, -77.2, 1.5, .4, 0, 1], ['bluff2', -223.2, -81.6, 1.2, 2, 0, .9],
  /* the Long White Fall comes down between buttresses that stand on the ground and climb the wall; near the water the stone is dark and wet */ ['rib0', -54.6, -181.9, 1.55, .28, -.8, 1.55, DRY], ['rib1', -36.4, -182.0, 1.25, -.34, -.8, 1.35, DRY], ['rib2', -47.95, -182.3, .58, .05, -.6, 2.5, WET], ['rib0', -42.9, -182.4, .46, -.2, -.5, 1.8, WET], ['rib2', -29.2, -181.7, .85, .3, -.6, .9, DRY], ['rib1', -51.6, -181.6, .62, -.4, -.5, 1.0, WET],
  ['bluff0', -47.9, -178.4, 1.7, .6, .75, .9], ['bluff1', -43.0, -178.6, 1.2, 2.2, .75, 1], ['bluff2', -51.4, -177.2, 2.0, 1.1, .6, .8], ['bluff0', -39.4, -177.4, 1.4, 3, .4, .9], ['bluff2', -45.0, -175.6, .9, .3, 1.0, .8],
  /* one great stone bedded in the terrace beside the long stairs, a small one at its foot */ ['bluff1', 17.5, -167.0, 1.8, .5, -.6, .85], ['bluff2', 16.3, -168.5, .7, 1.4, .1, .8],
  /* trees climb the wall behind the elders */ ['pine0', -229.4, -83.2, 1.6, .3, -1.7, 1.1], ['pine1', -232.2, -79.4, 1.4, 1.4, -1.8, 1.2], ['oak0', -233.0, -75.4, 1.3, 2.2, -.8, 1], ['pine0', -226.6, -86.4, 1.5, 2.9, -2.0, 1.1], ['oak1', -230.4, -86.0, 1.4, .9, -1.8, 1], ['pine1', -235.0, -78.6, 1.7, 4, -2.2, 1.1], ['oak2', -222.6, -87.4, 1.3, 5, -.8, 1], ['bush0', -228.2, -80.8, 1.6, 0, -.2, 1], ['bush1', -230.8, -77.2, 1.7, 2, -.3, 1], ['bush2', -225.8, -83.6, 1.6, 4, -.2, 1], ['fern0', -227.0, -79.4, 1.5, 1, 0, 1], ['fern1', -224.6, -82.2, 1.5, 3, 0, 1],
  /* firs before the white wall behind the hut */ ['pine0', -29.6, -203.8, 1.25, .4, -.1, 1], ['pine1', -27.6, -206.6, .8, 2, -.1, 1], ['pine0', -31.6, -205.6, 1.4, 4, -.3, 1.05],
];
/* set down one by one: a kind, then x, z, size (and which way it looks) for each. Lilies and small stars in drifts along the edge of a way, stones to step on, and one thing with a light at the end of it */
const SET = {
  shrinelet: [/* where the road turns towards Stillmere */ [-205.4, 58.8, 1.5, -.18], /* at the end of the elders' way */ [-225.2, -80.0, 1.7, .70]],
  grit: [/* between the elders */ ...[[-213.3, -66.2], [-214.3, -67.5], [-215.5, -68.6], [-216.5, -70.1], [-217.9, -71.2], [-218.8, -72.7], [-220.2, -73.9], [-221.2, -75.4], [-222.6, -76.7], [-223.6, -78.1]].map(([x, z], i) => [x, z, .62 + i % 3 * .10, i * 1.3]),
    /* from the road down to the boat */ ...[[-133.6, 22.7], [-135.0, 22.0], [-136.3, 22.3], [-137.7, 21.5], [-139.0, 21.6], [-140.4, 20.8], [-141.9, 20.9], [-143.3, 20.0]].map(([x, z], i) => [x, z, .58 + i % 3 * .09, i * 1.7]),
    /* to the dark gate */ ...[[-68.0, -25.2], [-67.1, -25.8], [-66.4, -26.8], [-65.4, -27.4], [-64.6, -28.4]].map(([x, z], i) => [x, z, .54 + i % 3 * .08, i * 1.5]),
    /* over the brow to the Hollow */ ...[[71.8, -53.6], [71.7, -54.9], [71.8, -56.2], [71.6, -57.6], [71.7, -60.1], [72.4, -61.4], [72.6, -62.9], [73.3, -64.3], [73.7, -65.8], [74.4, -67.2]].map(([x, z], i) => [x, z, .60 + i % 3 * .08, i * 1.9])],
  flower2: [/* the west road */ [-206.9, 74.4, 1.2], [-206.3, 73.4, 1.35], [-206.7, 72.5, 1.1], [-205.7, 72.2, 1.2], [-206.2, 71.2, 1.35], [-205.6, 70.1, 1.15], [-206.0, 68.9, 1.2], [-205.3, 67.6, 1.1], [-207.0, 62.2, 1.2], [-203.8, 59.4, 1.1],
    /* round the elders' feet */ [-219.4, -66.9, 1.2], [-220.2, -67.8, 1.35], [-219.2, -68.2, 1.1], [-213.6, -73.4, 1.3], [-214.5, -74.2, 1.1], [-226.4, -78.6, 1.2], [-223.0, -80.6, 1.2],
    /* the way to the boat */ [-134.4, 20.4, 1.2], [-135.2, 19.8, 1.35], [-134.2, 19.4, 1.1], [-136.3, 19.6, 1.2], [-140.0, 23.4, 1.2], [-140.9, 22.9, 1.1],
    /* the brow */ [68.6, -57.2, 1.2], [69.2, -58.0, 1.35], [68.0, -57.9, 1.1], [73.6, -57.2, 1.2], [74.4, -57.8, 1.1], [71.9, -70.4, 1.2], [79.0, -72.4, 1.2],
    /* the road out of the bamboo */ [-65.3, -88.2, 1.2], [-65.0, -89.4, 1.35], [-64.6, -90.6, 1.1], [-61.0, -87.6, 1.2], [-60.6, -88.7, 1.1],
    /* the way to the rope bridge */ [-131.3, -137.4, 1.2], [-130.7, -138.3, 1.35], [-131.4, -139.3, 1.1], [-130.4, -136.6, 1.2], [-135.9, -138.2, 1.2], [-136.6, -137.5, 1.1],
    /* before the dark gate */ [-68.7, -28.0, 1.2], [-67.8, -29.0, 1.35], [-68.4, -29.9, 1.1], [-66.4, -28.6, 1.2],
    /* the forest road */ [-71.3, -40.6, 1.2], [-70.9, -41.7, 1.35], [-71.5, -42.6, 1.1], [-66.9, -40.4, 1.2], [-66.4, -41.5, 1.1],
    /* the bank below the small house */ [-127.0, -107.4, 1.2], [-127.8, -107.1, 1.3], [-128.5, -107.6, 1.1], [-119.6, -108.9, 1.2], [-118.8, -109.2, 1.1]],
  basket: [[201.0, 88.4, 1.1, 1]], flower1: [[199.4, 87.4, 1.2], [200.3, 88.9, 1.1], [198.6, 88.6, 1.2], [202.4, 87.8, 1.1], [200.0, 85.6, 1.1]],
  flower0: [[199.9, 88.1, 1.2], [198.0, 87.5, 1.1], [197.4, 89.0, 1.2], [201.6, 87.0, 1.2], [203.2, 89.4, 1.1], [-216.2, -65.0, 1.2], [-217.2, -65.9, 1.1], [-211.4, -69.4, 1.2], [-212.2, -70.4, 1.1], [-133.6, 25.4, 1.2], [-134.6, 25.9, 1.1], [-137.4, 24.2, 1.2], [-138.2, 19.2, 1.1], [-208.4, 63.0, 1.2], [70.0, -58.6, 1.1], [75.0, -58.6, 1.2]],
  fern0: [[-222.0, -69.6, 1.3], [-216.4, -76.4, 1.2], [-137.0, 25.6, 1.2], [-206.2, 66.2, 1]], fern1: [[-219.8, -65.8, 1.3], [-213.0, -75.4, 1.3], [-136.0, 24.8, 1.3], [-204.8, 65.2, 1.2], [-226.8, -76.0, 1.4]],
  rock1: [[-136.4, 26.2, .8, 1], [-141.4, 23.4, .6, 2], [-206.7, 60.2, .6, 1]], rock3: [[-135.3, 26.7, .5, 2], [-203.4, 60.0, .5, 2], [-227.0, -80.6, .7, 1]],
  shroom0: [[-134.9, 24.7, 1.2], [-135.9, 25.4, .9], [-214.0, -72.4, 1], [-222.6, -68.4, 1.1]], shroom1: [[-221.2, -70.8, 1.2], [-215.6, -75.6, 1.1], [-224.0, -76.2, .9]],
}, LIT = [[-142.2, 22.6, 2.2], [-65.9, -89.0, 1.2], [-221.4, -78.2, .3], [73.0, -70.4, 2.6]];
const LAMPS = [[-226.7, -78.3], [-202.8, 60.8], [17.9, -169.2]];

export function glades({ B, chips, hAt, nodes, shapes, solid, own, idx, block, shade, toro, tile, T, get, HG, HN, H, lights, lamp }) {
  const lie = (x, z) => { let y = 99; for (const w of DUG) { const d = off(w, x, z); if (d > w[4] + 5) continue; const u = w[2] - w[0], v = w[3] - w[1], t = Math.max(0, Math.min(1, ((x - w[0]) * u + (z - w[1]) * v) / (u * u + v * v))); y = Math.min(y, w[5] + (w[6] - w[5]) * t + 7 * smooth(w[4], w[4] + 5, d)); } return y; };
  for (const list of B.items.values()) for (const h of list) { const e = h.m.elements, y = lie(e[12], e[14]); if (y < 90) { const g = hAt(e[12], e[14]); if (g > y) e[13] += y - g; } }
  for (const w of DUG) for (let j = Math.floor((Math.min(w[1], w[3]) - 11 + H) * 2); j <= (Math.max(w[1], w[3]) + 11 + H) * 2; j++) for (let i = Math.floor((Math.min(w[0], w[2]) - 11 + H) * 2); i <= (Math.max(w[0], w[2]) + 11 + H) * 2; i++) { const x = i / 2 - H, z = j / 2 - H, t = get(x, z), q = j * HN + i; if (t !== T.wood && HG[q] > (t === T.water || t === T.road ? 1.15 : .55)) HG[q] = Math.min(HG[q], lie(x, z)); }
  /* no giant but the three stands in the elders' way; its crown goes with it */ const felled = []; for (const list of B.items.values()) for (let i = list.length - 1; i >= 0; i--) { const e = list[i].m.elements; if (/^giant/.test(list[i].name) && WAYS.some(w => w[6] && off(w, e[12], e[14]) < w[4] + w[6])) { felled.push([e[12], e[14]]); list.splice(i, 1); } }
  for (const [x, z] of felled) { for (const [k, l] of B.items) if (l.some(h => /^oak\dtop/.test(h.name) && Math.hypot(h.m.elements[12] - x, h.m.elements[14] - z) < 4.2)) B.items.set(k, l.filter(h => !/^oak\dtop/.test(h.name) || Math.hypot(h.m.elements[12] - x, h.m.elements[14] - z) >= 4.2)); for (const s of shapes.values()) for (let q = s.length - 1; q >= 0; q--) if (Math.abs(s[q].x - x) < .1 && Math.abs(s[q].z - z) < .1) s.splice(q, 1); for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) solid[idx(x + a, z + b)] = own[idx(x + a, z + b)]; }
  const chip = new Set(chips.filter(c => c[1] % 7 % 3).map(c => c[0])), held = new Set(nodes.flatMap(n => n.handles)); /* a few stones before the Hollow, no field of chips */
  for (const list of B.items.values()) for (let i = list.length - 1; i >= 0; i--) { const h = list[i], e = h.m.elements, x = e[12], z = e[14], spare = chip.has(h) && !held.has(h); if (!spare && !SOWN.test(h.name)) continue; const big = BIG.test(h.name), r = big ? /^(rib|bluff|heap|face|wall|sleeper|ledges|crag)/.test(h.name) ? Math.hypot(e[0], e[2]) * .6 : .9 : .2; if (!spare && !WAYS.some(w => off(w, x, z) < w[4] + r)) continue; list.splice(i, 1);
    for (let k = nodes.length - 1; k >= 0; k--) if (nodes[k].handles.includes(h)) nodes.splice(k, 1);
    if (big || spare) { for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const s = shapes.get((Math.floor(x / 4) + a) * 1000 + Math.floor(z / 4) + b); if (s) for (let q = s.length - 1; q >= 0; q--) if (Math.abs(s[q].x - x) < .1 && Math.abs(s[q].z - z) < .1) s.splice(q, 1); solid[idx(x + a, z + b)] = own[idx(x + a, z + b)]; } } }
  for (const [k, x, z, s, ry, dy, sy, c] of STONES) { B.add(k, x, hAt(x, z) + dy, z, [s, s * sy, s], ry, c || null); if (s > .8 && z > -180 && dy < .3) { block(x, z, s, s, s * .6); shade(x, z, s * 1.2, s, .8); } }
  /* a stone lantern stood right before the lens where the road to the Hollow leaves the fields: it goes further along, and its light with it */
  for (const l of B.items.values()) for (const h of l) { const e = h.m.elements; if (h.name !== 'toro' || Math.hypot(e[12] - 110, e[14] + 28.3) > .8) continue; const [x, z] = [108.4, -39.6], ox = e[12], oz = e[14]; for (const l of lights) if (Math.hypot(l.x - ox, l.z - oz) < .2) { l.x = x; l.z = z; } for (const l of shapes.values()) for (let q = l.length - 1; q >= 0; q--) if (Math.hypot(l[q].x - ox, l[q].z - oz) < .1) l.splice(q, 1); solid[idx(ox, oz)] = own[idx(ox, oz)]; e[12] = x; e[13] = hAt(x, z); e[14] = z; block(x, z, .7, .7); }
  for (const k in SET) for (const [x, z, s, ry = x * 7 % 6] of SET[k]) { const y = hAt(x, z), q = k === 'grit'; if (get(x, z) === T.water || q && get(x, z) === T.road) continue; const a = .4, gx = (hAt(x + a, z) - hAt(x - a, z)) / .8, gz = (hAt(x, z + a) - hAt(x, z - a)) / .8, c = Math.cos(ry), n = Math.sin(ry); /* a stepping stone lies in the slope */ q ? B.add(k, x, y - .12, z, [s, .34, s * .84], ry, null, -Math.atan(gx * n + gz * c) || .001, Math.atan(gx * c - gz * n)) : B.add(k, x, y - (/^rock/.test(k) ? .1 : 0), z, s, ry); if (k === 'shrinelet') { block(x, z, 1.1, 1.1); shade(x, z, 1, 1, .6); } }
  for (const [x, z, ry] of LIT) if (get(x, z) !== T.water && get(x, z) !== T.road) lamp(x, z, hAt(x, z), ry);
  for (const [x, z] of LAMPS) if (get(x, z) !== T.water) toro(x, z);
}

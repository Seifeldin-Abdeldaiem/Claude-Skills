/* Tiles and heights of the whole island, worked out once while the page loads. No drawing here. */
import { noise, clamp, smooth, lerp } from './mb.js';
import { N, H, HN, BASE, riverX, BRIDGES, survey, country, pond } from './lands.js';
import { flatten, DOCKS2 } from './spots.js';
export { N, H, BASE, riverX };

export const T = { water: 0, sand: 1, grass: 2, forest: 3, road: 4, paving: 5, soil: 6, wood: 7, paddy: 8 };
/* the player's own land, in whole metres */
export const LAND = { x: 66, z: 104, w: 52, d: 30 };
/* the meadow behind the east gate, where it lay once. What is sown on the rest of the island still leaves this place out; what grows here has its own dice (`meadow` in homestead.js) */
export const MEADOW = { x: 50, z: -40, w: 52, d: 30 };
export const SHRINES = [
  { name: 'Forest Spring', x: -82, z: -14, cost: { wood: 8 }, color: 0x55ffc0 },
  { name: 'Great Shrine', x: 0, z: -94, cost: { wood: 10, herb: 5 }, color: 0xff7a5a },
  { name: 'Harvest Shrine', x: 90, z: 40, cost: { rice: 8, stone: 6 }, color: 0xffd54a },
  { name: 'Maple Shrine', x: -84, z: 74, cost: { fish: 5, ember: 4 }, color: 0xff6ab0 },
  { name: 'Tide Shrine', x: 36, z: 94, cost: { ember: 10, lantern: 3 }, color: 0x66c8ff },
];
export const CAVE = { x: 76, z: -76 };
export const ROADS = [
  [[0, 0], [0, 60], [0, 87], [0, 100]],                                  // harbor avenue
  [[0, 0], [-24, 0], [-42, 0], [-56, -6], [-72, -4], [-82, -10]],        // west gate to the forest
  [[0, 0], [0, -40], [-2, -56], [0, -78], [0, -90]],                     // north gate to the shrine
  [[0, 0], [46, 0], [54, 10], [76, 22], [90, 36]],                       // east gate to the farms
  [[46, 0], [45.5, -20], [45, -42], [56, -54], [70, -66], [76, -73]],    // past the old meadow to the Hollow
  [[45.3, -29], [50.5, -29]],                                            // the way in to the meadow; from there on only feet have made it
  [[54, 10], [55, -7], [79, -7], [106, -7]],                             // hamlet lane, along the south side of the old meadow
  [[76, 22], [80, -7]],
  [[106, -7], [107, -42], [94, -55], [84, -62], [76, -67]],              // round the east side of the old meadow to the Hollow
  [[-27, 87], [0, 87], [24, 88], [36, 91]],                              // quay
  [[0, 66], [-30, 58], [-52, 60], [-68, 60], [-84, 71]],
  [[-72, -4], [-70, -36], [-66, -66], [-40, -60], [-2, -56]],
  [[-60, -6], [-66, 30], [-68, 60]],
];
export const LAKE = { x: -64, z: 76, rx: 15, rz: 10 };
export const PONDS = [{ x: -24.6, z: -10.6, rx: 4.6, rz: 4.2 }, LAKE];
export const DOCKS = [[-2, 90, 2, 116], [-20, 104, 20, 107], [-22, 96, -19, 116], [19, 96, 22, 116], ...DOCKS2, /* your own landing, west of your gate */ [47, 124, 59, 126]];
/* The town sits in the river's bend. A canal closes the other three sides; roads cross it at the gates. */
export const canalSd = (x, z) => { const qx = Math.abs(x + 10) - 42, qz = Math.abs(z - 2) - 28; return Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - 9; };
export const inCanal = (x, z, w) => x > riverX(z) - 1 && Math.abs(canalSd(x, z)) < w;
export const inTown = (x, z) => canalSd(x, z) < -2.3 && x > riverX(z) + 4;
/* streets by rank: avenue, main street, square, back lanes, then the waterside promenade */
const street = (x, z) => Math.abs(x) < 3 || Math.abs(z) < 2.7 || (Math.abs(x) < 13.4 && z > -3 && z < 21.4) || Math.abs(z + 19) < 1.7 || (Math.abs(z - 19.8) < 1.6) || (Math.abs(Math.abs(x) - 17) < 1.5 && (z < -2 || z > 21)) || (Math.abs(x + 31) < 1.4 && z > -18.6 && z < 0) || canalSd(x, z) > -5.6 || x < riverX(z) + 7;
export const FLIGHTS = [-61, -68, -75, -82], RISE = 1.25, DECK = 1.0;
export const hillX = z => z > -56 ? lerp(0, -2, clamp((-30 - z) / 26)) : lerp(-2, 0, clamp((-56 - z) / 22));
/* ploughed strips on the plain: x0, z0, x1, z1 */
export const FIELDS = [[140, 40, 160, 50], [206, -8, 226, 4], [180, 34, 192, 52], [146, -66, 160, -48]];
/* a plough follows the ground: the strips bend with it, and no field ends in a corner. -1 outside, or how far across its strip a place lies, 0 .. 5 (soil under 3.6) */
export const swing = (f, z) => 1.9 * Math.sin(z * .17 + f[0]) + 1.1 * (noise(z * .09, f[0]) - .5), furrow = (f, x, z) => { const [a, b, c, d] = f, u = Math.abs((x - (a + c) / 2) / (c - a) * 2), v = Math.abs((z - (b + d) / 2) / (d - b) * 2); return u * u * u + v * v * v > 1 + (noise(x * .3, z * .3) - .5) * .5 ? -1 : (x - swing(f, z) - a + 50) % 5; };
/* off the coast road, down the shore of the bay to your gate. It is no road of the island: nobody sets up lamps or flowers beside it but you (see homestead.js) */
export const LANE = [[58.6, 93], [58.7, 96.5], [61.2, 101], [62.4, 106], [61.0, 110.4], [62.6, 113.6], [LAND.x + .6, LAND.z + 11]];
/* round your land nothing tall seeds itself: the view over the bay stays free */
export const onLand = (x, z, m = 1) => x > LAND.x - m && x < LAND.x + LAND.w + m && z > LAND.z - m && z < LAND.z + LAND.d + m;
export const onMeadow = (x, z, m = 1) => x > MEADOW.x - m && x < MEADOW.x + MEADOW.w + m && z > MEADOW.z - m && z < MEADOW.z + MEADOW.d + m;
export const openShore = (x, z) => x > LAND.x - 18 && x < LAND.x + LAND.w + 4 && z > LAND.z - 6 && z < LAND.z + LAND.d + 16;

/* Your land is a meadow that swells and dips, with a low rise where the first house stands, so that the path climbs to a lit window */
export const KNOLL = [LAND.x + 16, LAND.z + 12];
export const rise = (x, z) => { const i = Math.min(x - LAND.x, LAND.x + LAND.w - x, z - LAND.z, LAND.z + LAND.d - z); if (i <= 0) return 0; const /* its top is as wide as the largest of the six houses, so none of them hangs over the edge */ d = Math.hypot(Math.max(LAND.x + 7 - x, 0, x - KNOLL[0]), Math.max(LAND.z + 6 - z, 0, z - LAND.z - 14)) + (noise(x * .3, z * .3) - .5) * 1.2, e = smooth(0, 4, i); return e * (1.35 * smooth(10, 2.4, d) + (noise(x * .11 + 4, z * .11) - .42) * .7 * smooth(3, 7, d)); };
/* the old meadow swells and dips by itself: a long back in the middle, a hollow before it, nothing at its edges */
const swell = (x, z) => { const i = Math.min(x - MEADOW.x + 2, MEADOW.x + MEADOW.w + 2 - x, z - MEADOW.z + 2, MEADOW.z + MEADOW.d + 2 - z); if (i <= 0) return 0; const u = (x - 73 - (z + 25) * .5) / 21, v = (z + 27 + (x - 73) * .12) / 10; return smooth(0, 9, i + (noise(x * .2, z * .2) - .5) * 4) * (1.9 * smooth(1.15, .1, Math.hypot(u, v)) + (noise(x * .1 + 4, z * .1) - .45) * 1.1); };
/* No road out here was drawn with a ruler. It wanders between its corners, and holds straight only where it meets a bridge, a gate or the town. */
const wander = r => { const o = [r[0]]; for (let i = 0; i < r.length - 1; i++) { const [ax, az] = r[i], [bx, bz] = r[i + 1], l = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(l / 2)); for (let k = 1; k <= n; k++) { const t = k / n, x = lerp(ax, bx, t), z = lerp(az, bz, t), a = 3.4 * smooth(0, 9, Math.min(t, 1 - t) * l) * smooth(6, 14, canalSd(x, z)) * smooth(8, 15, Math.abs(x - riverX(z))) * (z < -46 && Math.abs(x) < 9 ? 0 : 1), w = noise(x * .085 + 31, z * .085 + 7) - .5; o.push([x - (bz - az) / l * w * a, z + (bx - ax) / l * w * a]); } } return o; };

export function makeGround() {
  const S = survey([...ROADS.map(wander), wander(LANE)]), { roads, water, sea, coast, shore, span } = S, tile = new Uint8Array(N * N), solid = new Uint8Array(N * N), HG = new Float32Array(HN * HN), place = new Uint8Array(N * N), KINDS = ['old', 'isles', 'snow', 'vale', 'giants', 'copper', 'coast', 'plain', 'reeds', 'oldroot'], num = Object.fromEntries(KINDS.map((k, i) => [k, i]));
  const home = S.home, past = (r, x, z) => Math.max(Math.abs(x - r.x - r.w / 2) - r.w / 2, Math.abs(z - r.z - r.d / 2) - r.d / 2);
  /* ---- height field, 2 samples per metre ---- */
  const landOff = (x, z) => smooth(0, 5, past(MEADOW, x, z) - 2);
  /* your land lies level with the lanes, and the ground comes up or down to it over some paces */
  const yard = (x, z, h) => { const o = past(LAND, x, z); return o > 8 ? h : lerp(BASE + rise(x, z), h, smooth(1.2, 8, o + (noise(x * .3, z * .3) - .5) * 1.6)); };
  const old = (x, z, k, d) => {
    d = shore(x, z) || d;
    const rd = roads.d[k], rv = Math.abs(x - riverX(z)), cs = canalSd(x, z), lo = landOff(x, z), fl = flatten(x, z, smooth); let h = BASE + ((noise(x * .13, z * .13) - .5) * .4 + (noise(x * .055 + 8, z * .055) - .4) * 1.1) * smooth(1.5, 9, rd) * smooth(1, 7, cs) * lo * fl;
    h += swell(x, z);
    let calm = smooth(3.2, 6, rd) * smooth(5, 11, cs) * lo * smooth(6, 10, rv) * smooth(.93, .86, d) * fl * (x > 48 && x < 106 && z > -18 && z < 60 ? 0 : 1) * (z < -52 && Math.abs(x) < 46 ? 0 : 1);
    if (calm > 0) { calm *= smooth(24, 34, Math.hypot(x, z - 88)) * smooth(1.2, 1.7, pond(LAKE, x, z)) * smooth(8, 12, Math.hypot(x - CAVE.x, z - CAVE.z - 5)); for (const s of SHRINES) if (calm > 0) calm *= smooth(7, 11, Math.hypot(x - s.x, z - s.z)); }
    if (calm > 0) { const p = noise(x * .046 + 3, z * .046) * .75 + noise(x * .1, z * .1 + 5) * .25; h += calm * (2.2 * smooth(.47, .62, p) + 2.0 * smooth(.63, .75, p)); const k = smooth(26, 10, Math.hypot(x - CAVE.x, z - CAVE.z + 9)); h += calm * k * 4.4 * smooth(-66, -76, z); }
    if (z < -50 && Math.abs(x) < 50) { const s = z + x * x / 62, near = Math.abs(x - hillX(z)) < 2.6; let k = 0; for (const f of FLIGHTS) k += clamp((f - s) / (near ? 3.2 : .9)); h += k * RISE * smooth(-122, -106, z) * smooth(50, 43, Math.abs(x)); }
    if (x > riverX(z) - 1) h = lerp(h, -1.15, smooth(2.55, 1.75, Math.abs(cs))); h = lerp(h, -1.6, smooth(4.3, 2.0, rv)); for (const p of PONDS) h = lerp(h, -1.2, smooth(1.22, .72, pond(p, x, z)));
    return h;
  };
  for (let j = 0; j < HN; j++) for (let i = 0; i < HN; i++) { const x = i / 2 - H, z = j / 2 - H, k = j * HN + i, d = coast(x, z), w = home(x, z); HG[k] = yard(x, z, S.height(x, z, k, d, w, w > 0 ? old(x, z, k, d) : 0)); }
  const hAt = (x, z) => { let u = (x + H) * 2, v = (z + H) * 2; u = u < 0 ? 0 : u > HN - 1.001 ? HN - 1.001 : u; v = v < 0 ? 0 : v > HN - 1.001 ? HN - 1.001 : v; const i = u | 0, j = v | 0, f = u - i, g = v - j, k = j * HN + i, a = HG[k] + (HG[k + 1] - HG[k]) * f, b = HG[k + HN] + (HG[k + HN + 1] - HG[k + HN]) * f; return a + (b - a) * g; };
  /* a bridge ends where the ground is as high as its deck */
  for (const b of BRIDGES) { const y = BASE + (b.y || 0) - (b.s === 'pier' ? .60 : .16); for (const [p, q] of [[b.a, b.b], [b.b, b.a]]) { const l = Math.hypot(p[0] - q[0], p[1] - q[1]), dx = (p[0] - q[0]) / l, dz = (p[1] - q[1]) / l; for (let n = 0; n < 24 && hAt(...p) < y && !DOCKS.some(d => p[0] >= d[0] && p[0] <= d[2] && p[1] >= d[1] && p[1] <= d[3]); n++) { p[0] += dx * .5; p[1] += dz * .5; } } }
  /* ---- tiles ---- */
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = i - H + .5, z = j - H + .5, d = coast(x, z), k = (j * 2 + 1) * HN + i * 2 + 1, rd = roads.d[k], c = country(x, z), old = c === 'old'; place[j * N + i] = num[c];
    let t = d > 1 ? T.water : d > .94 ? T.sand : T.grass;
    if (old) {
      if (t === T.grass && (Math.hypot(x + 74, z + 4) < 40 || Math.hypot(x + 66, z + 70) < 30)) t = T.forest;
      if (inCanal(x, z, 2.1) || Math.abs(x - riverX(z)) < 3.2 || pond(PONDS[0], x, z) < 1 || pond(LAKE, x, z) < 1) t = T.water;
      if (rd < (t === T.water && inCanal(x, z, 2.5) ? 2.5 : 1.8)) t = t === T.water ? T.wood : T.road;
      if (t !== T.water && t !== T.wood && inTown(x, z)) t = street(x, z) ? T.paving : T.grass;
      /* the banks between the paddies curve like the ones people pile up with a hoe */ const wx = x + (noise(x * .05 + 70, z * .05) - .5) * 9, wz = z + (noise(x * .05, z * .05 + 44) - .5) * 9; if (t === T.grass && ((wx > 56 && x < 77) || (x > 91 && wx < 104) || (wz > 27 && wx > 56 && wx < 104)) && z > 4.4 && wz < 52 && rd > 3) { const fx = Math.floor((wx - 47) / 9), fz = Math.floor((wz + 15) / 9), gx = (wx - 47) % 9, gz = (wz + 15) % 9; if (gx > 1.5 && gz > 1.5) t = (fx + fz) % 2 ? T.soil : T.paddy; }
      if (rd < 4 && span(x, z)) t = T.wood;
    } else {
      const s = -sea(x, z), n = noise(x * .09 + 5, z * .09); if (t === T.grass) { if (c === 'giants' || c === 'oldroot') t = T.forest; else if (c === 'coast' && (s < 13 + n * 14 || n > .72)) t = T.sand; else if (c === 'isles' && s < 5.5 + n * 5) t = T.sand; else if (c === 'copper' && n > .47) t = T.sand; }
      for (const f of FIELDS) { const u = furrow(f, x, z); if (u >= 0 && u < 3.6) t = T.soil; }
      const wt = S.wet(x, z, k) || d > 1; if (wt) t = T.water; else if (rd < 1.8) t = T.road; if (d < 1.4 && Math.abs(x) < 72 && z > 60 && z < 118 && d > 1) t = T.water; if (rd < 4 && span(x, z)) t = T.wood; else if (Math.hypot(x - 172, z - 14) < 8.4) t = T.paving; else if (Math.abs(x + 14) < 7 && Math.abs(z + 206) < 6) t = T.paving;
    }
    for (const [a, b, e, f] of DOCKS) if (x > a && x < e && z > b && z < f) t = T.wood;
    tile[j * N + i] = t;
  }
  const slope = (x, z) => { const a = hAt(x + .5, z) - hAt(x - .5, z), b = hAt(x, z + .5) - hAt(x, z - .5); return Math.sqrt(a * a + b * b); };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const t = tile[j * N + i]; if (t !== T.water && t !== T.wood && t !== T.road && t !== T.paving) { const k = (j * 2 + 1) * HN + i * 2 + 1, a = HG[k + 1] - HG[k - 1], b = HG[k + HN] - HG[k - HN]; if (a * a + b * b > .7225) solid[j * N + i] = 1; } }
  /* the land itself is always clear */
  return { tile, solid, HG, hAt, slope, roads, sea, coast, home, span, landAt: (x, z) => KINDS[place[Math.min(N - 1, Math.max(0, Math.floor(z + H))) * N + Math.min(N - 1, Math.max(0, Math.floor(x + H)))]] };
}

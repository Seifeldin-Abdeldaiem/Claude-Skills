/* The lie of the land: 480 metres across. The old island keeps its place in the middle and only its harbour bay still opens to the sea.
   Round it lie the white mountains in the north, the Copper Steps in the north-east, the Windrow plain with the village of Tansy Mill in the east,
   the Saltglass coast in the south-east, a string of islands in the south, the Reedwater in the south-west and the Oldroot forest in the west.
   Everything that would be slow to ask for a million times (how far to a road, a river, the sea) is painted into arrays once. */
import { noise, clamp, smooth, lerp } from './mb.js';

export const N = 480, H = N / 2, BASE = .9, HN = N * 2 + 1;
export const riverX = z => -38 + 8 * Math.sin(z * .048);
/* the main river springs at the foot of the great fall */
export const RISE_Z = -172;

/* roads past the old island: x, z, metres above the plain */
export const NEW_ROADS = [
  /* over the river from the old streets */
  [[-24, 19.8], [-40, 19.8], [-52, 21], [-65, 24]],
  [[-37, -19], [-50, -19], [-60, -17], [-71, -20]],
  [[-27, 87], [-38, 89], [-52, 89], [-62, 90], [-78, 93], [-100, 104], [-126, 112], [-146, 112], [-176, 114], [-192, 118]],
  /* north: bamboo, the ford of the Fern Beck, the great fall, the stairs to the hut in the snow */
  [[-66, -66], [-63, -90], [-60, -112], [-58, -126], [-58, -142], [-58, -152], [-55, -163]],
  [[-58, -146], [-48, -147], [-32, -147], [-16, -152], [-4, -158, 3.2], [8, -164, 3.6], [18, -172, 8.2], [22, -181, 8.6], [12, -188, 13], [0, -193, 13.4], [-9, -198, 16.4], [-14, -206, 16.6], [-24, -206, 16.6]],
  /* along the foot of the mountains to the Copper Steps, and down to the Hollow */
  [[18, -172, 8.2], [34, -168, 8.2], [54, -158, 5], [78, -154, 5], [98, -150, 6.6], [118, -148, 7.6], [130, -147, 7.6], [154, -147, 7.6], [170, -146, 7.6], [182, -136, 7.4], [190, -122, 3.6], [182, -108, 3.4], [172, -96, 0], [168, -70], [166, -40], [170, -8], [172, 14]],
  [[80, -72], [94, -84], [104, -98], [108, -116, 1.8], [104, -134, 5.2], [98, -150, 6.6]],
  /* east: from the farms and the hamlet lane over the Copper Brook to Tansy Mill */
  [[90, 36], [106, 38], [122, 34], [142, 30], [156, 22], [172, 14], [196, 12], [212, 18]],
  [[106, -7], [118, -10], [140, -12], [156, -8], [170, -8]],
  /* up the meadow to the windmill on its knoll */
  [[170, -8], [184, -11], [196, -18, .7], [201, -21.5, 3.4], [206, -25, 5.8]],
  [[172, 14], [172, 44], [176, 70], [186, 98], [186, 128], [188, 150], [190, 168, 2], [193, 184, 5.6]],
  [[196, 12], [200, 34], [196, 58], [176, 70]],
  /* the coast road, back to the quay. It swings round your land by the bay on the north and the east */
  [[36, 91], [58, 92], [80, 95], [93, 96.5], [108, 97], [119.5, 102.5], [125.6, 113], [126, 126], [128, 140], [158, 140], [174, 142], [188, 150]],
  /* out over the islands */
  [[0, 116], [0, 138], [0, 150], [16, 156], [36, 164], [50, 168], [66, 166], [104, 152], [124, 140]],
  [[50, 168], [62, 180], [80, 200], [92, 207]], [[-48, 170], [-60, 182], [-80, 196], [-92, 201]],
  [[0, 150], [-14, 156], [-34, 166], [-48, 170], [-42, 184], [-26, 200], [-10, 208], [6, 206]],
  /* west: past the forest spring to Stillmere, the ruins and the giants */
  [[-82, -10], [-104, -14], [-126, -18], [-142, -26], [-160, -34], [-184, -40], [-206, -34], [-218, -12], [-219, 14], [-212, 40], [-194, 54], [-176, 58], [-150, 60], [-136, 44], [-130, 14], [-126, -18]],
  [[-197, -36], [-194, -18], [-189.5, .5], [-187, 4]],
  [[-142, -26], [-146, -56], [-142, -84], [-136, -106], [-134, -124, 4], [-134, -136, 6.6], [-134, -158, 6.6], [-133, -172, 6.8], [-138, -183, 7]],
  [[-60, -112], [-84, -112], [-110, -106], [-136, -106]],
  [[-150, 60], [-138, 86], [-126, 112]],
  [[-192, 118], [-206, 100], [-206, 70], [-194, 54]],
  [[-192, 118], [-194, 140], [-188, 158], [-174, 162], [-146, 160], [-128, 146], [-126, 112]],
];
/* the corner of the map that was sown anew when your land was laid out there (see `rng` in mb.js), and the road that was moved for it */
export const resown = (x, z) => x >= 44 && x < 131 && z >= 90 && z < 154, SHORE_ROAD = NEW_ROADS.findIndex(r => r[0][0] === 36), SHORE_END = NEW_ROADS[SHORE_ROAD].findIndex(p => p[0] === 128) * 4;
/* going row by row: which dice are thrown at x, z. A few paces past the corner the first ones are set right once more, for what stands at its edge may differ too */
export const dicing = (x, z, ...dice) => { const near = z >= 90 && z < 154 && x >= 44 && x < 135, q = near ? x < 131 ? 2 : 1 : 0; for (const d of dice) { if (q === d.zone) continue; if (q === 2) d.off(); else if (q === 1 || d.zone === 2) d.on(); else if (d.zone) d.sync(); d.zone = q; } };
/* every water a road meets has its own bridge. s: style, a, b: the banks, y: metres above the plain, w: half the walking width */
export const BRIDGES = [
  { n: 'Weir Lane Bridge', s: 'red', a: [-25.6, 19.8], b: [-37.4, 19.8], w: 1.7 },
  { n: 'Pagoda Bridge', s: 'stone', a: [-38.6, -19], b: [-49.8, -19], w: 1.8 },
  { n: 'Tidewater Bridge', s: 'plank', a: [-38.6, 89], b: [-51.6, 89], w: 1.7 },
  { n: 'Fern Beck Bridge', s: 'stone', a: [-58, -127.4], b: [-58, -139.6], w: 1.8 },
  { n: 'Meltwater Bridge', s: 'red', a: [-49.4, -147], b: [-36.4, -147], w: 1.8 },
  { n: 'The Long Sway', s: 'rope', a: [133.4, -147], b: [150.6, -147], y: 7.6, w: 1.1 },
  { n: 'Beck Gorge Ropes', s: 'rope', a: [-134, -138.8], b: [-134, -155.2], y: 6.6, w: 1.1 },
  { n: 'Ferry Farm Bridge', s: 'plank', a: [126.4, 33.1], b: [139.2, 30.6], w: 1.8 },
  { n: 'Hamlet Bridge', s: 'red', a: [120.8, -10.3], b: [132.4, -11.3], w: 1.8 },
  { n: 'Brook Mouth Bridge', s: 'plank', a: [141, 140], b: [154.6, 140], w: 1.8 },
  { n: 'Reed Bridge', s: 'stone', a: [-154.6, 112.4], b: [-167.6, 113.4], w: 1.8 },
  { n: 'Stillmere Outflow', s: 'red', a: [-160.4, 59.2], b: [-172.6, 58.3], w: 1.7 },
  { n: 'Heron Stones', s: 'stones', a: [-153.6, 160.6], b: [-167.4, 161.6], w: 1.2 },
  { n: 'First String', s: 'pier', a: [0, 115], b: [0, 137], y: .1, w: 1.7 },
  { n: 'East String', s: 'pier', a: [21, 158], b: [33, 162.8], y: .1, w: 1.5 },
  { n: 'Long String', s: 'pier', a: [70, 164.5], b: [113, 146.6], y: .1, w: 1.6 },
  { n: 'West String', s: 'pier', a: [-20, 159], b: [-29, 163.5], y: .1, w: 1.5 },
  { n: 'Gull String', s: 'pier', a: [-38.5, 187.5], b: [-26, 200], y: .1, w: 1.5 },
  { n: 'Wreck String', s: 'pier', a: [63.2, 181.3], b: [77, 196.7], y: .1, w: 1.4 },
  { n: 'Tern String', s: 'pier', a: [-63, 184.1], b: [-77, 193.9], y: .1, w: 1.4 },
  { n: 'Ruin Stones', s: 'stones', a: [-194, -18], b: [-189.5, .5], w: 1.2 },
];
/* brooks: x, z, half the width */
export const BROOKS = [
  [[148, -195, 2.6], [150, -180, 2.6], [141, -164, 3], [142, -147, 3], [151, -128, 3], [139, -106, 3], [140, -88, 3], [124, -68, 3], [134, -46, 3], [120, -28, 3.2], [127, -11, 3.2], [138, 8, 3.2], [133, 32, 3.4], [138, 46, 3.4], [120, 66, 3.4], [141, 90, 3.4], [136, 112, 3.6], [150, 128, 3.6], [148, 140, 4], [150, 172, 5]],
  [[-150, -188, 2.4], [-154, -170, 2.6], [-147, -152, 2.8], [-131, -146.5, 2.8], [-112, -150, 2.8], [-96, -134, 3], [-78, -141, 3], [-58, -133.5, 3], [-36, -133, 3]],
  [[-170, 34, 3], [-166.5, 58.6, 3], [-154, 74, 3.2], [-170, 94, 3.4], [-161, 113, 3.4], [-150, 134, 3.6], [-168, 148, 3.6], [-160.5, 161, 4], [-162, 214, 5]],
];
export const STILLMERE = { x: -178, z: 10, rx: 33, rz: 25 };
/* standing water: g glows, m its mist */
export const POOLS = [
  STILLMERE,
  { x: -45.6, z: -174, rx: 9, rz: 7.5 }, { x: 148, z: -197, rx: 6.5, rz: 5.5 }, { x: -150, z: -189, rx: 6, rz: 5.5 },
  { x: 208, z: 62, rx: 8, rz: 6 }, { x: -104, z: -62, rx: 7, rz: 5.5, g: 1 }, { x: -218, z: 128, rx: 10, rz: 7 }, { x: -206, z: 146, rx: 7, rz: 6 }, { x: -140, z: 134, rx: 8, rz: 6 },
  { x: 216, z: 156, rx: 4.2, rz: 3 }, { x: 206, z: 164, rx: 3.4, rz: 2.6 }, { x: 213, z: 168, rx: 3, rz: 2.4 }, { x: 170, z: 160, rx: 3.4, rz: 2.6 },
];
/* islands: x, z, rx, rz. The first is an island in the lake. */
export const ISLES = [[0, 151, 23, 16], [51, 169, 20, 16], [-47, 175, 20, 21], [-7, 210, 28, 15], [90, 207, 19, 14], [-90, 200, 17, 14]];
export const LAKE_ISLE = [-187, 6, 9.5, 8.5];
/* ground made level: x, z, radius, metres above the plain */
export const LEVEL = [
  [172, 14, 27, 0], [196, 12, 13, 0], [-14, -206, 13, 16.6], [-28, -198, 7, 16.6], [193, 190, 10, 6.2], [-204, -34, 13, 0], [176, 70, 9, 0], [-126, 112, 8, 0], [-192, 118, 15, 0], [186, 128, 11, 0], [98, -150, 6, 6.6], [25, -161, 11, 9.1],
  [206, -108, 9, 6.6], [112, 92, 9, 0], [156, -60, 11, 0], [204, 92, 14, 0], [-110, -34, 8, 0], [-220, -72, 13, 0], [-187, 6, 6, .25], [-52, -166, 9, -.1], [-88, 128, 9, 0], [156, 132, 7, 0],
];
/* round hills one can walk up: x, z, radius, height */
export const KNOLLS = [[150, 62, 22, 5.4], [212, -30, 24, 6.2], [146, -34, 17, 3.6], [206, 36, 18, 3.8], [116, 72, 20, 3.4], [-112, 72, 20, 3], [-228, 70, 18, 4]];

/* ---- the sea ---- */
const SHORE = [[-240, 220], [-214, 212], [-190, 204], [-158, 200], [-138, 190], [-122, 164], [-104, 132], [-88, 112], [-74, 102.5], [74, 102.5], [88, 112], [102, 130], [114, 152], [130, 164], [150, 168], [170, 178], [182, 200], [193, 210], [205, 200], [214, 188], [228, 184], [240, 188]];
const at = (l, x) => { let i = 0; while (i < l.length - 2 && x > l[i + 1][0]) i++; const a = l[i], b = l[i + 1]; return lerp(a[1], b[1], clamp((x - a[0]) / (b[0] - a[0]))); };
/* the headland in the harbour bay where your land lies, as somebody would draw it walking round it: a cove here, a spit there, and no side of it straight. x, z of its shore, from the quay round to the pier */
const HEAD = (p => { const o = []; for (let i = 0; i < p.length; i++) { const a = p[(i + p.length - 1) % p.length], b = p[i], c = p[(i + 1) % p.length], d = p[(i + 2) % p.length]; for (let s = 0; s < 6; s++) { const t = s / 6, f = k => .5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t * t * t); o.push([f(0), f(1)]); } } return o; })([[46, 90], [49.5, 99], [54.5, 103], [56.6, 108], [55.2, 113.5], [53.4, 118.5], [55.4, 124], [53.2, 129.5], [51.8, 134], [56, 139.4], [63, 141.6], [69.5, 140.2], [76, 142.8], [84, 144.4], [90.5, 141.4], [97, 141.8], [103, 144], [108.5, 145.4], [116, 146], [122, 138], [122, 96], [100, 90]]);
export const headland = (x, z) => { if (x < 46 || x > 122 || z < 90 || z > 147) return false; x += (noise(x * .24 + 9, z * .24) - .5) * 2.6; z += (noise(x * .24, z * .24 + 40) - .5) * 2.6; let c = false; for (let i = 0, j = HEAD.length - 1; i < HEAD.length; j = i++) { const [a, b] = HEAD[i], [d, e] = HEAD[j]; if ((b > z) !== (e > z) && x < (d - a) * (z - b) / (e - b) + a) c = !c; } return c; };
const oldCoast = (x, z) => Math.pow(Math.pow(x / 112, 4) + Math.pow(z / 108, 4), .25) + (noise(x * .08, z * .08) - .5) * .11;
export const isle = (x, z) => { let m = 9; for (const [a, b, c, d] of ISLES) { const q = Math.hypot((x - a) / c, (z - b) / d); if (q < m) m = q; } return m > 1.6 ? m : m + (noise(x * .13 + 7, z * .13) - .5) * .34; };
/* > 0 in the sea, < 0 on land, in metres */
function seaField(head = true) {
  const M = H + 1, w = M, f = new Float32Array(w * w), a = new Float32Array(w * w), b = new Float32Array(w * w);
  for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) { const x = i * 2 - H, z = j * 2 - H; let s = z > 60 && ((Math.abs(x) < 74 && oldCoast(x, z) > 1) || z > at(SHORE, x) + (noise(x * .05, z * .05) - .5) * 14); if (s && (z > 128 && isle(x, z) < 1 || head && headland(x, z))) s = false; a[j * w + i] = s ? 0 : 999; b[j * w + i] = s ? 999 : 0; }
  for (const d of [a, b]) { const go = (k, q, c) => { const v = d[q] + c; if (v < d[k]) d[k] = v; }; for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) { const k = j * w + i; if (i) go(k, k - 1, 2); if (j) { go(k, k - w, 2); if (i) go(k, k - w - 1, 2.83); if (i < w - 1) go(k, k - w + 1, 2.83); } } for (let j = w - 1; j >= 0; j--) for (let i = w - 1; i >= 0; i--) { const k = j * w + i; if (i < w - 1) go(k, k + 1, 2); if (j < w - 1) { go(k, k + w, 2); if (i < w - 1) go(k, k + w + 1, 2.83); if (i) go(k, k + w - 1, 2.83); } } }
  for (let k = 0; k < f.length; k++) f[k] = b[k] > 0 ? b[k] - 1 : 1 - a[k];
  return (x, z) => { const u = clamp((x + H) / 2, 0, w - 1.001), v = clamp((z + H) / 2, 0, w - 1.001), i = u | 0, j = v | 0, p = u - i, q = v - j, k = j * w + i; return (f[k] * (1 - p) + f[k + 1] * p) * (1 - q) + (f[k + w] * (1 - p) + f[k + w + 1] * p) * q; };
}
/* distance to the nearest of many lines, and what the line carries there (height, width), painted at half a metre */
const RAD = 14;
export class Lines {
  constructor() { this.d = new Float32Array(HN * HN).fill(99); this.v = new Float32Array(HN * HN); }
  add(line, dv = 0) {
    const D = this.d, V = this.v; for (let s = 0; s < line.length - 1; s++) { const [ax, az, av = dv] = line[s], [bx, bz, bv = dv] = line[s + 1], dx = bx - ax, dz = bz - az, q = dx * dx + dz * dz || 1;
      const i0 = Math.max(0, Math.ceil((Math.min(ax, bx) - RAD + H) * 2)), i1 = Math.min(HN - 1, Math.floor((Math.max(ax, bx) + RAD + H) * 2)), j0 = Math.max(0, Math.ceil((Math.min(az, bz) - RAD + H) * 2)), j1 = Math.min(HN - 1, Math.floor((Math.max(az, bz) + RAD + H) * 2));
      for (let j = j0; j <= j1; j++) { const z = j / 2 - H - az; for (let i = i0; i <= i1; i++) { const x = i / 2 - H - ax; let t = (x * dx + z * dz) / q; t = t < 0 ? 0 : t > 1 ? 1 : t; const ex = x - dx * t, ez = z - dz * t, e = Math.sqrt(ex * ex + ez * ez), k = j * HN + i; if (e < D[k]) { D[k] = e; V[k] = av + (bv - av) * t; } } } }
    return this;
  }
  at(x, z) { const u = clamp((x + H) * 2, 0, HN - 1.001), v = clamp((z + H) * 2, 0, HN - 1.001), i = u | 0, j = v | 0, p = u - i, q = v - j, k = j * HN + i, D = this.d; return (D[k] * (1 - p) + D[k + 1] * p) * (1 - q) + (D[k + HN] * (1 - p) + D[k + HN + 1] * p) * q; }
}

const step = (v, s, a = .74, b = .95) => { const k = Math.floor(v / s); return s * (k + smooth(a, b, v / s - k)) + (v - s * k) * .05; };
/* rain cuts gullies in red stone and leaves buttresses between them: 0 deep in a gully, 1 on the shoulder of rock */
const rib = (x, z) => smooth(.02, .34, Math.abs(noise(x * .095 + 17, z * .095 + 3) - .5) * 2);
/* 0 where a ledge can be walked up, 1 where it is a cliff */
const ramp = (x, z) => smooth(.36, .5, noise(x * .036, z * .036 + 70));
export const pond = (p, x, z) => { const a = (x - p.x) / p.rx, b = (z - p.z) / p.rz, q = Math.sqrt(a * a + b * b); return q > 1.6 ? q : q + (noise(x * .35, z * .35) - .5) * (p.rx > 20 ? .07 : .22); };
/* where water falls: x, half width, z. No stone stands in front of it. */
export const POURS = [[-45.6, 8, -186], [148, 4, -206], [-150, 4, -198]];
/* where the snow never melts, 0 .. 1: a ragged edge with tongues reaching down, further north where the red ledges begin. Painted into a small picture for the shaders. */
export const white = (x, z) => z > -128 ? 0 : smooth(-146, -165, z + (noise(x * .045, z * .045) - .5) * 26 + (noise(x * .16 + 9, z * .16) - .5) * 11 + smooth(74, 112, x) * 24 - smooth(30, 12, Math.hypot(x - 20, z + 163)) * 20);
/* the colour of the ground from country to country (1 = as painted), and the colour of its water: open sea, cold, marsh */
const EARTH = { old: [1, 1, 1], isles: [1.10, 1.03, .92], snow: [.86, .96, 1.10], vale: [.98, 1.05, .92], giants: [.74, .92, .84], copper: [1.02, .54, .36], coast: [1.08, 1.0, .92], plain: [.98, 1.05, .84], reeds: [.91, .99, .84], oldroot: [.80, .94, .82] };
export function paintCountry(sea) {
  const M = N / 2, a = new Uint8Array(M * M * 4), b = new Uint8Array(M * M * 4), s = new Float32Array(M * M * 3), o = [0, 0, 0];
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) { const x = i * 2 - H + 1, z = j * 2 - H + 1, e = EARTH[country(x + (noise(x * .11, z * .11) - .5) * 7, z + (noise(x * .11 + 30, z * .11) - .5) * 7)]; for (let c = 0; c < 3; c++) s[(j * M + i) * 3 + c] = e[c]; }
  for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) {
    const x = i * 2 - H + 1, z = j * 2 - H + 1, q = (j * M + i) * 4; o.fill(0); let n = 0; for (let v = -3; v <= 3; v++) for (let u = -3; u <= 3; u++) { const p = j + v, k = i + u; if (p < 0 || k < 0 || p >= M || k >= M || u * u + v * v > 10) continue; n++; for (let c = 0; c < 3; c++) o[c] += s[(p * M + k) * 3 + c]; }
    for (let c = 0; c < 3; c++) a[q + c] = Math.min(255, o[c] / n * 127.5); a[q + 3] = white(x, z) * 255;
    b[q] = smooth(-4, 9, sea(x, z)) * 255; b[q + 1] = Math.max(smooth(-116, -160, z), smooth(-70, -120, z) * .5) * 255; b[q + 2] = Math.max(smooth(84, 104, z) * smooth(-108, -128, x), smooth(24, 10, Math.hypot(x + 104, z + 62)) * .6) * smooth(4, -6, sea(x, z)) * 255; b[q + 3] = 255;
  }
  return { land: a, sea: b, size: M };
}

/* what kind of country this is */
export function country(x, z) {
  if (old4(x, z) < .7807) return 'old';
  /* green to the last step before the sand */ if (x > 44 && x < 122 && z > 94 && z < 150 && x + z * .2 < 145 + 6 * noise(x * .1, z * .1)) return 'plain';
  if (z > 128 && x > -110 && x < 100 && isle(x, z) < 1.4) return 'isles'; const w = (noise(x * .03 + 20, z * .03) - .5) * 24;
  if (z < -118 + w && x < 92 + w) return z < -158 + w * .5 + (noise(x * .11, z * .11 + 8) - .5) * 9 ? 'snow' : x < -92 + (noise(z * .045, 31) - .5) * 26 ? 'giants' : 'vale';
  if (x > 84 + w * .4 && z < -76 + w * .5) return z < -190 + w * .4 ? 'snow' : 'copper';
  const v = (noise(z * .045 + 7, 12) - .5) * 20; if (x > 60 + v) return z > 116 + w * .6 ? 'coast' : 'plain';
  if (x < -60 + v) return z > 82 + w ? 'reeds' : 'oldroot';
  return 'vale';
}

const KN = new Float64Array(KNOLLS.flat()), LV = new Float64Array(LEVEL.flat()), PL = POOLS.map(p => p), S4 = 1 / 112 ** 4, Z4 = 1 / 108 ** 4;
/* 0 in the middle of the old island, 1 at what used to be its shore, to the fourth power */
const old4 = (x, z) => { const a = x * x, b = z * z; return a * a * S4 + b * b * Z4; };
/* bends instead of corners. Where a bridge stands the line stays straight. */
function bend(l, n = 5, keep = null) {
  const o = []; for (let i = 0; i < l.length - 1; i++) { const a = l[i - 1] || l[i], b = l[i], c = l[i + 1], d = l[i + 2] || c, w = (p, k) => p[k] ?? 0; if (keep?.((b[0] + c[0]) / 2, (b[1] + c[1]) / 2)) { o.push(b); continue; } for (let s = 0; s < n; s++) { const t = s / n, t2 = t * t, t3 = t2 * t, f = k => .5 * (2 * w(b, k) + (w(c, k) - w(a, k)) * t + (2 * w(a, k) - 5 * w(b, k) + 4 * w(c, k) - w(d, k)) * t2 + (3 * w(b, k) - w(a, k) - 3 * w(c, k) + w(d, k)) * t3); o.push([f(0), f(1), lerp(w(b, 2), w(c, 2), t)]); } } o.push(l[l.length - 1]); return o;
}
/* where bridges stand, tiles are wood */
const span = (x, z, more = 0) => { for (let i = 0; i < BRIDGES.length; i++) { const B = BRIDGES[i], ax = B.a[0], az = B.a[1], dx = B.b[0] - ax, dz = B.b[1] - az; if (Math.abs(x - ax - dx / 2) > Math.abs(dx) / 2 + 4 + more || Math.abs(z - az - dz / 2) > Math.abs(dz) / 2 + 4 + more) continue; const l = Math.hypot(dx, dz), t = ((x - ax) * dx + (z - az) * dz) / l, s = Math.abs((x - ax) * dz - (z - az) * dx) / l; if (t > -more && t < l + more && s < B.w + .75 + more) return B; } return null; };
/* Feet made these roads, not a plan: every bend drifts a little to one side or the other. Two roads that meet drift together, and what is built stays where it was built. */
const PINS = [...LEVEL.map(([x, z, r]) => [x, z, r - 2]), ...BRIDGES.flatMap(({ a, b }) => { const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 3); return Array.from({ length: n + 3 }, (_, i) => [a[0] + (b[0] - a[0]) * (i - 1) / n, a[1] + (b[1] - a[1]) * (i - 1) / n, 3]); }), [111, -2.6, 5], [-134.6, 104, 5], [180.4, 131.6, 5], [-32.6, -155, 5], [-121.2, 116, 4], [187, 84.4, 5], [-24, -206, 4], [212, 18, 6], [27.6, -167.3, 5], [93.4, -146.7, 5]];
const drift = r => r.map(([x, z, ...y]) => { let a = smooth(.62, .86, old4(x, z)) * 8.5; for (const [u, v, q] of PINS) a *= smooth(q, q + 6, Math.hypot(x - u, z - v)); return [x + (noise(x * .062 + 13, z * .062 + 3) + .34 * noise(x * .17 + 5, z * .17) - .67) * a, z + (noise(x * .062 + 57, z * .062 + 41) + .34 * noise(x * .17, z * .17 + 9) - .67) * a, ...y]; });
export const PATHS = NEW_ROADS.map(r => drift(bend(r, 4, (x, z) => span(x, z, 1)))), RIVERS = BROOKS.map(r => bend(r, 6));
/* behind the quay the coast road still lies where it lay when it ran straight on over the beach: the bank above it was cut for that line */
PATHS[SHORE_ROAD].splice(0, 8, ...drift(bend([[36, 91], [58, 92], [80, 95], [98, 108]], 4)).slice(0, 8));

/* the whole surface. old: how the old island was shaped, as a function of place and what the arrays already know. */
export function survey(oldRoads) {
  const sea = seaField(), before = seaField(false), roads = new Lines(), water = new Lines(); for (const r of oldRoads) roads.add(r); for (const r of PATHS) roads.add(r); for (const b of RIVERS) water.add(b, 3);
  /* 1 on the old island, 0 out in the new country */
  const home = (x, z) => { const q = old4(x, z); return q < .6561 ? 1 : q > 1.1699 ? 0 : 1 - smooth(.90, 1.04, Math.sqrt(Math.sqrt(q))); };
  /* the old coast function, but only the harbour bay still has a coast */
  const coastOf = (sea, x, z, w0) => { const n = 1 + sea(x, z) / 110; if (z < 66 || z > 126 || x > 78 || x < -78) return n; const w = w0 * smooth(66, 78, z) * smooth(126, 116, z); return w > 0 ? lerp(n, oldCoast(x, z), w) : n; };
  const coast = (x, z) => coastOf(sea, x, z, x > 0 ? smooth(55, 45, x) : smooth(-78, -68, x));
  /* the hills behind the bay were shaped when the sea still came up to the foot of them, and so they stay */
  const shore = (x, z) => x > 40 && x < 130 && z > 60 && z < 100 ? coastOf(before, x, z, smooth(78, 68, x)) : 0;
  function relief(x, z, k) {
    const n1 = noise(x * .018 + 50, z * .018), n2 = noise(x * .06, z * .06 + 30); let e = (n2 - .5) * .5;
    /* white mountains */
    if (z < -112) { let u = clamp((-120 - z) / 112), m = u * 31 * (.62 + .76 * n1) + (n2 - .5) * 3 * smooth(0, .12, u); const rx = Math.abs(x - riverX(z)); let v = smooth(9, 44, rx); v = Math.max(v, smooth(-181, -187, z)); if (x > 92) v *= 1 - smooth(92, 116, x) * smooth(-196, -176, z); m = Math.max(0, m) * v; if (z < -181 && rx < 60) m = Math.max(m, 15.4 * smooth(-181, -186, z) * smooth(60, 30, rx)); /* the white cliffs too are cut by couloirs, more so the higher they stand */ if (m > 3) m += smooth(3, 9, m) * (3.0 * (rib(x + 60, z) - .66) + (noise(x * .2 + 11, z * .2) - .5) * 1.4) * (z < -181 && rx < 60 ? smooth(8.5, 13, Math.abs(x + 45.6)) * smooth(-190, -186, z) : 1); const s = ramp(x, z); e += step(m, 4.1, .74 * s, 1 - .05 * s); }
    /* the Copper Steps: broad ledges, three metres apart */
    if (x > 78 && z < -62) { const a = smooth(80, 112, x) * smooth(-64, -96, z) * smooth(-214, -186, z), c = Math.max(0, 1.5 + 13 * noise(x * .02 + 9, z * .02 + 4) * (.6 + .6 * n2)); const s = ramp(x + 90, z); e += step(Math.max(0, c + (c > 2 ? 1 : c / 2) * (1.9 * (rib(x, z) - .62) + (noise(x * .21, z * .21 + 40) - .5) * 1.1)) * a, 3.05, .8 * s, 1 - .05 * s); }
    /* the Oldroot: hollows and mossy banks */
    if (x < -84 && z > -170 && z < 100) { const a = smooth(-86, -108, x) * smooth(-170, -140, z) * smooth(100, 78, z), p = noise(x * .032 + 3, z * .032) * .74 + n2 * .26; if (p > .4) { const s = .045 + .10 * (1 - ramp(x - 60, z)); e += a * (2.7 * smooth(.545 - s, .565 + s * .5, p) + 2.5 * smooth(.665 - s * .5, .685 + s, p)); } }
    /* the plain rolls, the coast has dunes, the Reedwater is flat */
    if (x > 100 && z > -90) { const a = smooth(100, 122, x) * smooth(-90, -70, z); e += a * (z > 112 ? .7 * noise(x * .11, z * .11) : 2.3 * noise(x * .024 + 4, z * .024) - .4); }
    if (x > 172 && z > 158) e += 6.2 * smooth(24, 15, Math.hypot((x - 193) * 1.1, z - 190) + (n2 - .5) * 6);
    for (let i = 0; i < KN.length; i += 4) { const a = x - KN[i], b = z - KN[i + 1], r = KN[i + 2], q = a * a + b * b; if (q < r * r) e += KN[i + 3] * smooth(r, r * .2, Math.sqrt(q)); }
    /* nobody walks off the edge: a wall of hills on three sides */
    const rim = Math.min(x + H, H - x, z + H) + (n1 - .5) * 16; if (rim < 24) {
      let m = smooth(24, 3, rim) * (7.5 + 17 * noise(x * .031 + 7, z * .031 + 3)) * smooth(4, 26, -sea(x, z));
      /* the red wall is no cake: it is cut by gullies, and before the stone piles it stands low, so that the sky comes down to them */
      const cop = smooth(90, 112, x) * smooth(-66, -84, z) * smooth(-206, -190, z); if (cop > 0) m = Math.max(0, lerp(m, m * (x > 200 ? lerp(.34, 1, smooth(9, 27, Math.abs(z + 105))) : 1) * (.66 + .42 * rib(x, z)) + (noise(x * .19, z * .19 + 40) - .5) * 2.6 * smooth(0, 3, m), cop));
      e += step(m, 3.6, .6, .95);
    }
    for (let i = 0; i < LV.length; i += 4) { const a = x - LV[i], b = z - LV[i + 1], r = LV[i + 2], q = a * a + b * b; if (q < (r + 5) * (r + 5)) e = lerp(LV[i + 3], e, smooth(r - 1, r + 5, Math.sqrt(q))); }
    const rd = roads.d[k]; /* through the high snow the way lies in an open trough, not in a slot: the walls stand back and lean away */ const hi = smooth(-140, -156, z), r0 = 2.5 + 1.3 * hi, r1 = Math.min(13.6, 7.5 + (3.5 + 5 * n1) * hi); if (rd < r1) e = lerp(roads.v[k], e, smooth(r0, r1, rd)); return e;
  }
  /* k: index into the half-metre arrays; o: height by the old rules, or null */
  function height(x, z, k, d, w, o) {
    let h = w >= 1 ? o : BASE + relief(x, z, k); if (w > 0 && w < 1) h = lerp(h, o, w);
    if (w < 1) { const cd = 1 - (1 - d) * 1; if (cd > .92) h = lerp(h, Math.min(h, BASE), smooth(.90, .955, cd) * (x > 178 && z > 172 ? 0 : 1)); }
    const wd = water.d[k]; if (wd < 9) { const hw = water.v[k]; h = lerp(h, -1.5, smooth(hw + 1.3, hw - 1, wd)); }
    if (z < -100 && z > RISE_Z - 4) { const rv = Math.abs(x - riverX(z)); h = lerp(h, -1.6, smooth(4.3, 2, rv)); }
    if (w < 1) for (let i = 0; i < PL.length; i++) { const p = PL[i]; if (Math.abs(x - p.x) < p.rx * 1.5 && Math.abs(z - p.z) < p.rz * 1.5) { let q = pond(p, x, z); if (p === STILLMERE) q = Math.max(q, 1.9 - Math.hypot((x - LAKE_ISLE[0]) / LAKE_ISLE[2], (z - LAKE_ISLE[1]) / LAKE_ISLE[3])); h = lerp(h, -1.25, smooth(1.2, .74, q)); } }
    if (d > .92) { const cliff = x > 180 && z > 176 && h > 3; h = d < 1 ? (cliff ? lerp(h, 0, smooth(.965, 1, d)) : lerp(Math.min(h, BASE), 0, (d - .92) / .08)) : -Math.min(3, (d - 1) * 30); }
    return h;
  }
  const wet = (x, z, k) => { if (water.d[k] < water.v[k]) return true; if (z < -100 && z > RISE_Z && Math.abs(x - riverX(z)) < 3.2) return true; for (const p of POOLS) if (Math.abs(x - p.x) < p.rx * 1.3 && Math.abs(z - p.z) < p.rz * 1.3) { if (p === STILLMERE && Math.hypot((x - LAKE_ISLE[0]) / LAKE_ISLE[2], (z - LAKE_ISLE[1]) / LAKE_ISLE[3]) < .92) continue; if (pond(p, x, z) < 1) return true; } return false; };
  return { roads, water, sea, coast, shore, home, height, wet, span };
}

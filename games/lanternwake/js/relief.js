/* After everything stands in its place some of the ground is moved once more, by eye: walls that stood right beside a road or filled a whole picture step back, and the sky comes in.
   What stands on moved ground goes up or down with it. Done at the very end, so that nothing else is scattered differently. */
import { smooth, clamp, lerp, noise } from './mb.js';
import { HN, H, N, BASE } from './lands.js';

const step = (v, s, a = .62, b = .95) => { const k = Math.floor(v / s); return s * (k + smooth(a, b, v / s - k)) + (v - s * k) * .05; };
/* passes to open: x, z, radius, where the wall begins and where it is whole again (metres from the middle of the road), how much of its height is left */
const PASS = [[106, -114, 34, 3.2, 12.5, .72], [189, -119, 26, 3.4, 15, .62]];
/* walls behind a house or a view: x, z, radius along x and z, how much is left of what stands above the last number (metres over the plain) */
const LOW = [[92, -238, 46, 70, .24, 6.6, 2], [35, -206, 36, 44, .26, 12, 3], [-18, -228, 36, 22, .30, 17.2, 3], [-2, -252, 96, 46, .16, 15, 10], [1, -179, 14, 11, .42, 12.4, 1.5], /* the dune beside the lighthouse filled a third of the view with its own shade */ [183, 177, 13, 15, .22, 3.7, .5], /* the red slab at the way in to the Copper Steps filled the edge of the picture */ [116.5, -106, 16, 15, .5, 1.5, 0]];
/* broken peaks: high where two folds of noise meet, cut once more finely */
const peak = (x, z) => { const a = 1 - Math.abs(noise(x * .05 + 21, z * .042 + 5) * 2 - 1), b = 1 - Math.abs(noise(x * .15 + 3, z * .12 + 40) * 2 - 1); return a * a * a * .75 + b * a * .35; };
export function reshape({ HG, roads }, K) {
  const was = new Map();
  const box = (x0, z0, x1, z1, f, wet) => { for (let j = Math.max(0, Math.floor((z0 + H) * 2)); j < Math.min(HN, (z1 + H) * 2); j++) for (let i = Math.max(0, Math.floor((x0 + H) * 2)); i < Math.min(HN, (x1 + H) * 2); i++) { const k = j * HN + i, x = i / 2 - H, z = j / 2 - H, h = HG[k]; if (h < .3 && !wet) continue; const n = f(x, z, h, k); if (Math.abs(n - h) > .01) { if (!was.has(k)) was.set(k, h); HG[k] = n; } } };
  for (const [cx, cz, r, a, b, m] of PASS) box(cx - r, cz - r, cx + r, cz + r, (x, z, h, k) => {
    const w = smooth(r, r * .62, Math.hypot(x - cx, z - cz)), rd = roads.d[k]; if (w <= 0) return h; const y = BASE + (rd < 14 ? roads.v[k] : roads.v[k] || 0), e = h - y; if (e < .6) return h;
    const q = e * lerp(.12, m, smooth(a, b, rd + (noise(x * .11 + 3, z * .11) - .5) * 5)); return lerp(h, y + Math.max(Math.min(e, .6), step(q, 2.6)), w); });
  for (const [cx, cz, rx, rz, m, y0, p] of LOW) box(cx - rx, cz - rz, cx + rx, cz + rz, (x, z, h, k) => { const w = smooth(3, 9, roads.d[k]) * smooth(1, .66, Math.sqrt(Math.hypot(((x - cx) / rx) ** 2, ((z - cz) / rz) ** 2))); if (w <= 0) return h; const e = h - BASE - y0; return e < .5 ? h : lerp(h, BASE + y0 + step(e * m + p * peak(x, z) * smooth(.5, 7, e), 3.05, .3, 1), w); });
  /* a ledge that broke off right at the feet of whoever comes up the steps is drifted over in to a slope */
  /* 2: the hollow way by the copper smith, whose sides stood up like the edge of a plank. 3: the terrace beside the long stairs, a bare white wall */
  { const c = HG.slice(); for (const [cx, cz, r, d0, d1, s = 2] of [[11.5, -180, 7, 1.4, 3], [103.4, -142.6, 9.6, -2, -1], [16.5, -166.6, 5.6, 1.4, 3], /* 4: the red slab at the way in to the Copper Steps, two sheer steps like masonry, keeps one, low and worn round */ [115, -106.5, 14, 2.4, 5, 1]]) box(cx - r, cz - r, cx + r, cz + r, (x, z, h, k) => { const w = smooth(r, r * .5, Math.hypot(x - cx, z - cz)) * smooth(d0, d1, roads.d[k]); if (w <= 0) return h; let m = 0; for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) m += c[k + j * s * HN + i * s]; return lerp(h, m / 49, w); }); }
  /* whole hills that stood there as if cut with a spade are worn round: the mean of a patch about ten metres wide. x, z, half widths, then how far from a road that begins and is whole, and how far apart the points of the patch lie, in half metres */
  const worn = [/* the red rock over the Copper Steps */ [194, -91, 33, 20, 2.6, 7, 3], /* the wall behind the hut */ [-30, -223, 17, 18, 2.4, 7, 3], /* the white hills beyond the rope bridge */ [-118, -189, 32, 36, 2.4, 8, 3]];
  for (const [cx, cz, rx, rz, d0, d1, s] of worn) { const c = HG.slice(); box(cx - rx, cz - rz, cx + rx, cz + rz, (x, z, h, k) => { const w = smooth(1, .7, Math.hypot((x - cx) / rx, (z - cz) / rz)) * smooth(d0, d1, roads.d[k]); if (w <= 0) return h; let m = 0; for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) m += c[k + j * s * HN + i * s]; return lerp(h, m / 49, w); }); }
  /* snow has blown up against the foot of the wall behind the terrace, so that floor and wall run in to each other */
  for (const [cx, cz, rx, rz, up] of [[25, -176.4, 7, 4.4, 1.15], [32.5, -173.4, 7, 4, .8], [21.8, -171.2, 3.8, 2.2, .5]]) box(cx - rx, cz - rz, cx + rx, cz + rz, (x, z, h, k) => h + up * smooth(1, 0, Math.hypot((x - cx) / rx, (z - cz) / rz)) * (.75 + .5 * noise(x * .3, z * .3)) * smooth(1.2, 3.4, roads.d[k]));
  /* the long string of islands: the first beach bulges out in to the shallow, it does not run dead straight */
  for (const [cx, cz, rx, rz, up] of [[47, 151.6, 11, 6, .62], [56, 153, 7, 5, .4], [42, 186.5, 7, 5, .75], [32.5, 178, 5, 4, -.6]]) box(cx - rx, cz - rz, cx + rx, cz + rz, (x, z, h) => Math.min(Math.max(h, .75), h + up * smooth(1, .1, Math.hypot((x - cx) / rx, (z - cz) / rz)) * (.7 + .6 * noise(x * .3, z * .3))), 1);
  if (!K) return was;
  /* the worn hill over the Copper Steps: turf climbs it from the foot in long tongues that lean with the slope, and thins out to bare earth on the crown. Grass and sand used to meet there along one straight line */
  { const { sa, sb, SN } = K, [cx, cz, rx, rz] = [194, -91, 34, 21]; for (let j = (cz - rz + H) * 2; j < (cz + rz + H) * 2; j++) for (let i = (cx - rx + H) * 2; i < (cx + rx + H) * 2; i++) {
    const x = i / 2 - H + .25, z = j / 2 - H + .25, q = (j * SN + i) * 4, s = sa[q] + sa[q + 1] + sa[q + 2]; if (s < 200 || sb[q] + sb[q + 1] + sb[q + 2] > 20) continue; const m = Math.hypot((x - cx) / rx, (z - cz) / rz), k = smooth(1, .8, m) * smooth(2, 4.5, roads.d[Math.round((z + H) * 2) * HN + Math.round((x + H) * 2)]); if (k <= 0) continue;
    const n = noise((x + z * .5) * .075 + 11, z * .10 + 3) * .62 + noise(x * .24 + 5, z * .19) * .28 + noise(x * .8, z * .8) * .10, g = smooth(.45, .57, n + (m - .62) * .42); sa[q] = lerp(sa[q], s * g, k); sa[q + 1] = lerp(sa[q + 1], 0, k); sa[q + 2] = lerp(sa[q + 2], s * (1 - g), k); } }
  const { B, statics, hAt, tile, solid, own, T } = K, before = HG.slice(); for (const [k, h] of was) before[k] = h;
  const old = (x, z) => { const u = clamp((x + H) * 2, 0, HN - 1.001), v = clamp((z + H) * 2, 0, HN - 1.001), i = u | 0, j = v | 0, f = u - i, g = v - j, k = j * HN + i; return lerp(lerp(before[k], before[k + 1], f), lerp(before[k + HN], before[k + HN + 1], f), g); }, by = (x, z) => hAt(x, z) - old(x, z);
  /* the stones that were set against those walls go with the walls */
  for (const [n, l] of B.items) if (/^(face|heap)/.test(l[0]?.name ?? n)) for (let i = l.length; i--;) { const e = l[i].m.elements; if (worn.some(q => Math.hypot((e[12] - q[0]) / q[2], (e[14] - q[1]) / q[3]) < .95) && Math.abs(by(e[12], e[14])) > .3) l.splice(i, 1); }
  for (const l of B.items.values()) for (const h of l) { const e = h.m.elements, d = by(e[12], e[14]); if (d) e[13] += d; }
  for (const o of statics) { const d = by(o.position.x, o.position.z); if (d) { o.position.y += d; o.updateMatrix(); } }
  /* where it is too steep to walk is asked anew */
  const steep = (a, k) => { const p = a[k + 1] - a[k - 1], q = a[k + HN] - a[k - HN]; return p * p + q * q > .7225; }, seen = new Set();
  for (const k0 of was.keys()) { const i = Math.min(N - 2, Math.max(1, (k0 % HN) >> 1)), j = Math.min(N - 2, Math.max(1, (k0 / HN | 0) >> 1)), c = j * N + i; if (seen.has(c)) continue; seen.add(c); const t = tile[c], k = (j * 2 + 1) * HN + i * 2 + 1; if (t === T.water || t === T.wood || t === T.road || t === T.paving) continue; const a = steep(before, k), b = steep(HG, k); if (a && !b) solid[c] = own[c]; else if (b && !a) solid[c] = 1; }
  return was;
}

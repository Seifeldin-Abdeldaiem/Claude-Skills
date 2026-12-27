/* What makes a place feel lived in. Three things: open calm ground between the full corners, smoke over the roofs where supper is on,
   and a dozen quiet things that happen only to somebody who stops walking for a while. Nothing here says a word about itself. */
import * as THREE from 'three';
import { MB, L, C, rng, noise, smooth, clamp, hyp } from './mb.js';
import { resown, SHORE_ROAD, PATHS } from './lands.js';
import { HELD } from './held.js';
import { U, surf } from './gfx.js';
import { TONE, EYE } from './paint.js';
import { HUE, PAL, skin, pole, tone, turn, slab, stone, jar } from './houses.js';
import { flock, BIRD, BIRDX } from './life.js';

const { sin, cos, PI } = Math, WIND = [.856, .518];
/* Going round in a circle by eye: angles crowd together on one side and leave a gap on another, but never pass each other */
export const bend = (a, seed = 0) => a + .42 * sin(a + seed * 1.7) + .15 * sin(2 * a + seed * 2.9);
/* Where the land is left alone: 1 in the middle of an open stretch, 0 in a full corner. Patches some twenty metres wide that lie along the wind */
export const calm = (x, z) => { const u = x * WIND[0] + z * WIND[1], v = z * WIND[0] - x * WIND[1]; return smooth(.47, .60, noise(u * .030 + 31, v * .052 + 17) * .78 + noise(u * .11 + 5, v * .11 + 60) * .22); };

/* ---- washing ---- one line between two sticks that were never the same length, and what this house wears */
function wash(k) {
  const m = new MB(71 + k), R = rng(400 + k), w = 1.5 + k * .35, y0 = 1.75, y1 = 1.52, at = t => [-w + 2 * w * t, y0 + (y1 - y0) * t - .22 * sin(t * PI), .10 * sin(t * PI)];
  pole(m, [[-w - .1, -.2, 0, .04], [-w + .03, y0 + .12, 0, .03]], HUE.wood, 5); pole(m, [[w + .16, -.2, .1, .04], [w - .02, y1 + .14, 0, .028]], HUE.wood, 5); pole(m, Array.from({ length: 9 }, (_, i) => [...at(i / 8), .008]), HUE.warm, 4);
  const cloth = [HUE.indigo, PAL.cream, HUE.madder, PAL.cream, HUE.ochre]; let t = .07; for (let i = 0; t < .86; i++) { const d = .10 + R() * .15, h = .45 + R() * .55, c = cloth[(i * 2 + k) % 5]; if (i !== 2) skin(m, 4, 5, (u, v) => { const p = at(t + d * u); return [p[0], p[1] - (1 - v) * h, p[2] + .02 + .04 * sin(u * 6 + i)]; }, (u, v) => tone(c, .90 + .14 * u), { k: (u, v) => (1 - v) * .62 + .003 }); t += d + .015 + R() * R() * .10; }
  return m.geo();
}
/* posts and rope along the points P; lazy: the last post has given up */
function paling(K, Z, P, side, lazy, red) {
  const { B, F, hAt, free, roadDist, shape } = K; /* K.landAt: what country this is */
  P.forEach(([a, b], j) => { const s = .86 + Z() * .26, end = j === P.length - 1 && lazy; end ? B.add('ropepost0', a, hAt(a, b) - .06, b, s, Z() * 6, null, .30, .12) : B.add('ropepost0', a, hAt(a, b), b, s, Z() * 6); shape(a, b, 0, 0, .09); const w = P[j + 1]; if (!w || j === P.length - 2 && lazy) return; const l = hyp(w[0] - a, w[1] - b), y0 = hAt(a, b), y1 = hAt(...w); B.add('rope0', a, y0, b, [hyp(l, y1 - y0), .95, 1], Math.atan2(b - w[1], w[0] - a), null, 0, Math.atan2(y1 - y0, l) || .001); });
  /* red lilies come up along it, thick in the middle and thin at the ends; ferns or reeds between them */
    for (let q = 0; q < 26; q++) { const f = (Z() + Z() + Z()) / 3 * (P.length - 1), j = Math.min(P.length - 2, f | 0), e = f - j, w = .5 + Z() * Z() * 2.2, l = hyp(P[j + 1][0] - P[j][0], P[j + 1][1] - P[j][1]) || 1, a = P[j][0] + (P[j + 1][0] - P[j][0]) * e + (P[j + 1][1] - P[j][1]) / l * side * w, b = P[j][1] + (P[j + 1][1] - P[j][1]) * e - (P[j + 1][0] - P[j][0]) / l * side * w; if (!free(a, b, 0) || roadDist(a, b) < 1.9) continue; const s = .75 + Z() * .55; if (q > 19) { const k = K.landAt(a, b) === 'reeds' ? 'reed' : 'fern'; B.add(k + (Z() * F[k].length | 0), a, hAt(a, b), b, s, Z() * 6.283); } /* cattails want wet feet */ else if (red) { const r = Z() * 6.283; if (q % 2) B.add('flower2', a, hAt(a, b), b, s, r); } }
}
/* ---- one look over everything that has been planted ----
   Scatter gives a little of every colour everywhere, all of one size. A place has stands: mostly one kind, one old tree that shades the rest, a few of its
   children, and then open grass. Whatever somebody can cut, sit under or remembers by name stays where it is. */
const AWAY = [[/^nobori/, 169, 21, 5], [/^(oak|maple|gold|sakura|pine)/, 168, 28.5, 5.5], [/^(crag|redbush|heap|rock|cairn)/, 107.5, -140.5, 2.6], [/^bush/, -209.2, 125.1, 1], [/^bloom/, 194.5, 84.5, 5], [/^(oak|fruit)/, 199.7, 87.2, 1.4], [/^(oak|fruit)/, 203.8, 88, 1.4], [/^(rib|face|crag)/, 110.5, -187, 7], [/^(bush|azalea|redbush)/, 173.2, 51, 2.6], [/^flower2/, 144.2, 63.4, 3.6], [/^logs/, -151.1, 108.1, 1], [/^azalea/, -213.5, 121.9, 1], [/^(oak|fruit)/, 195.2, 91.0, 2.2], [/^(oak|fruit)/, 193.9, 87.6, 2.4], [/^crate/, 195.5, 88.3, 1.6], [/^(bush|redbush|azalea)/, -147.5, 58.4, 2.2]];
const KIND = /^(oak|maple|gold|sakura|pine)(\d)$/, CELL = 27;
export function compose(K) {
  const { B, F, hAt, get, T, solid, own, idx, shapes, nodes, inTown, landAt, far, land, roads, free, roadDist, shape } = K, held = new Set(nodes.flatMap(n => n.handles)), Z = rng(5501, HELD.stands), stands = new Map();
  const cellAt = (i, j) => [(i + .15 + .7 * noise(i * 7.3 + 2, j * 3.1)) * CELL, (j + .15 + .7 * noise(i * 2.9, j * 8.7 + 6)) * CELL];
  const standOf = (x, z) => { const i = Math.floor(x / CELL), j = Math.floor(z / CELL); let b = null, bd = 1e9; for (let a = -1; a <= 1; a++) for (let c = -1; c <= 1; c++) { const [u, v] = cellAt(i + a, j + c), d = (u - x) ** 2 + (v - z) ** 2 + 160 * noise(x * .13 + a, z * .13 + c); if (d < bd) { bd = d; b = (i + a) + ',' + (j + c); } } return b; };
  for (const list of B.items.values()) for (const h of list) { const k = KIND.exec(h.name); if (!k) continue; const e = h.m.elements, x = e[12], z = e[14]; if (far(x, z) || land(x, z)) continue; const t = { h, k: k[1], x, z, s: hyp(hyp(e[4], e[6]), e[5]), q: noise(x * 5.3, z * 5.3), keep: held.has(h) }, id = standOf(x, z); (stands.get(id) || stands.set(id, []).get(id)).push(t); }
  const gone = new Set(), cells = (x, z, f) => { const a = Math.floor(x / 4), b = Math.floor(z / 4); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const l = shapes.get((a + i) * 1000 + b + j); if (l) f(l); } };
  const grow = (t, k) => { const e = t.h.m.elements; for (let i = 0; i < 11; i++) e[i] *= k; t.s *= k; const done = new Set(); cells(t.x, t.z, l => { for (const s of l) if (s.r && !done.has(s) && Math.abs(s.x - t.x) < .02 && Math.abs(s.z - t.z) < .02) { done.add(s); s.r *= k; } }); };
  const fell = (t, hard) => { if (t.h.fix && !hard) return; gone.add(t.h); cells(t.x, t.z, l => { for (let i = l.length - 1; i >= 0; i--) if (l[i].r && Math.abs(l[i].x - t.x) < .02 && Math.abs(l[i].z - t.z) < .02) l.splice(i, 1); }); let other = false; cells(t.x, t.z, l => { for (const s of l) if (hyp(s.x - t.x, s.z - t.z) < 1.2 + Math.max(s.hw, s.hd, s.r)) other = true; }); if (!other) for (const a of [-.45, .45]) for (const b of [-.45, .45]) if (!own[idx(t.x + a, t.z + b)]) solid[idx(t.x + a, t.z + b)] = 0; };
  let nth = 0; for (const [id, l] of stands) {
    if (resown(...cellAt(...id.split(',').map(Number)))) Z.off(); else { Z.on(true); if (HELD.gaps[nth]) Z.to(HELD.gaps[nth]); nth++; }
    const votes = {}; for (const t of l) votes[t.k] = (votes[t.k] || 0) + 1 + .3 * t.q; const main = Object.keys(votes).sort((a, b) => votes[b] - votes[a])[0], town = inTown(l[0].x, l[0].z), g = landAt(l[0].x, l[0].z), wood = g === 'oldroot' || g === 'giants' || get(l[0].x, l[0].z) === T.forest;
    l.sort((a, b) => b.s * (.8 + b.q * .5) - a.s * (.8 + a.q * .5)); let n = 0; const most = town ? 99 : wood ? 20 : g === 'snow' ? 13 : 7, C = [];
    l.forEach((t, i) => {
      /* its colour: the one of the stand, but now and then a seed came from elsewhere */
      if (t.k !== main && t.q < .86) { t.k = main; const n = main + (Z() * F[main].length | 0); if (!t.h.fix) t.h.name = n; }
      if (town) return; const lone = calm(t.x, t.z); if (!t.keep && i && (n >= most || lone > .5 && Z() < .8)) return fell(t);
      /* close company for the old one; the rest have to share what light is left */
      const big = i === 0 && (l.length > 2 || Z() < .5) || n === 11, rank = Z(); let to = big ? 1.75 + Z() * .45 : rank < .28 ? 1.05 + Z() * .25 : .56 + Z() * .30; if (g === 'coast' || g === 'isles') to = Math.min(to, 1.5); if (g === 'snow' || t.k === 'pine') to *= 1.12; if (big && roadDist(t.x, t.z) < 4.4) to = 1.35; if (t.keep) to = clamp(to, .8, 1.4); if (!t.h.fix) grow(t, to / t.s); n++;
    });
  }
  Z.on(true);
  /* the sea leaves its wood on open sand, not in a trunk; and nobody scares crows off a cliff */
  { const trunks = []; for (const l of B.items.values()) for (const h of l) if (/^(oak|maple|gold|sakura|pine|palm)\d+$/.test(h.name) && !gone.has(h)) trunks.push(h.m.elements);
    const cliff = (x, z) => { const y = hAt(x, z); for (let a = 0; a < 6.2; a += .4) for (const r of [3, 6, 9]) if (Math.abs(hAt(x + cos(a) * r, z + sin(a) * r) - y) > r * .6) return true; return false; };
    for (const l of B.items.values()) for (const h of l) { const e = h.m.elements; if (h.name === 'drift' && trunks.some(q => hyp(q[12] - e[12], q[14] - e[14]) < 2.5) || h.name === 'scare' && cliff(e[12], e[14])) fell({ h, x: e[12], z: e[14] }); } }
  /* red lilies are an accent: they keep to a few clumps, small pale stars take the rest. None under the fruit trees */
  for (const l of B.items.values()) for (const h of l) if (h.name === 'flower2') { const e = h.m.elements, x = e[12], z = e[14]; if (noise(x * .16 + 40, z * .16 + 7) > .66 && hyp(x - 205, z - 93) > 24) h.color = null; else h.name = 'flower' + (noise(x * 4.1, z * 4.1) > .5 ? 1 : 0); }
  for (const [x, z, a, b] of B.moved || []) { fell({ h: {}, x, z }); shape(a, b, 0, 0, .16); }
  /* under the fruit trees the small ones stand in drifts, with bare grass between */
  for (const l of B.items.values()) for (const h of l) if (/^flower/.test(h.name)) { const e = h.m.elements, x = e[12], z = e[14]; if (hyp(x - 205, z - 93) < 22 && noise(x * .24 + 3, z * .24 + 11) < .56) fell({ h, x, z }); }
  /* by hand: what stood in the way of a view goes */
  for (const [re, x, z, r] of AWAY) for (const l of B.items.values()) for (const h of l) { const e = h.m.elements; if (re.test(h.name) && hyp(e[12] - x, e[14] - z) < r && !held.has(h)) fell({ h, x: e[12], z: e[14] }, 1); }
  for (const [k, l] of B.items) if (l.some(h => gone.has(h))) B.items.set(k, l.filter(h => !gone.has(h)));
  /* the shepherd's fire: clear of the rice, a tent behind it, seats round it, and tea put down in the grass */
  { const at = (r, f) => [160 + .707 * (r - f), -56 - .707 * (r + f)], O = at(3.4, 5.6), RICE = new Set();
    for (const [k, l] of B.items) if (l.some(h => /^rice/.test(h.name) && hyp(h.m.elements[12] - O[0], h.m.elements[14] - O[1]) < 6.4)) B.items.set(k, l.filter(h => { const e = h.m.elements, cut = /^rice/.test(h.name) && hyp(e[12] - O[0], e[14] - O[1]) < 5.6 + noise(e[12], e[14]) * .8; if (cut) RICE.add(h); return !cut; })); for (let i = nodes.length - 1; i >= 0; i--) if (nodes[i].handles.some(h => RICE.has(h))) { const n = nodes[i]; n.handles = n.handles.filter(h => !RICE.has(h)); if (!n.handles.length) nodes.splice(i, 1); }
    const LOG = [[.7, 5.7, .3], [4.9, 5.2, -.5], [2.7, 7.3, 1.5]]; let g = 0; for (const l of B.items.values()) for (const h of l) { const e = h.m.elements; if (hyp(e[12] - 156, e[14] + 60) > 3.4 || !/^(brazier|log)/.test(h.name)) continue; const [a, b] = h.name === 'log' ? at(...LOG[g++ % 3]) : at(2.7, 5.3); cells(e[12], e[14], q => { for (let i = q.length - 1; i >= 0; i--) if (Math.abs(q[i].x - e[12]) < .3 && Math.abs(q[i].z - e[14]) < .3) q.splice(i, 1); }); shape(a, b, 0, 0, .5); for (const i of [-.45, .45]) for (const j of [-.45, .45]) solid[idx(e[12] + i, e[14] + j)] = 0; e[12] = a; e[14] = b; e[13] = hAt(a, b); }
    for (const [n, r, f, s, t] of [['felt', 5.6, 8.6, 1.15, .55], ['teaset', 4.3, 3.9, 1, 1.1], ['hay', -4.4, 9.4, 1.05, .4], ['rock1', 5.4, 1.2, .55, 1], ['rock3', 6.1, .7, .3, 2], ['fern0', 5.8, 1.9, 1.1, 1], ['fern0', 7.0, 2.6, .9, 2], ['flower0', 3.4, -.6, 1.2, 1], ['flower1', 4.6, -.1, 1.1, 2], ['flower0', 5.0, .6, 1, 3], ['flower1', 2.3, -1.5, 1, 4], ['flower0', -2.0, -1.0, 1.1, 5], ['flower2', 6.2, 1.6, 1, 0]]) { const [a, b] = at(r, f); B.add(n, a, hAt(a, b), b, s, t); if (/felt|hay/.test(n)) shape(a, b, 0, 0, 1); } }
  /* one warm tree at the heron pool */
  { const [a, b] = [-213.2, 122.6]; B.add('maple1', a, hAt(a, b) - .05, b, .92, 1.1); shape(a, b, 0, 0, .35); solid[idx(a, b)] = 1; }
  /* what grows at their feet keeps to the colour of the stand: pink under the cherries, red under the maples, green under the rest */
  const UNDER = { sakura: 'azalea', maple: 'redbush', gold: 'bush', oak: 'bush', pine: 'bush' }, mains = new Map([...stands].map(([id, l]) => [id, l.find(t => !gone.has(t.h))?.k])); let bushes = 0;
  for (const list of B.items.values()) for (const h of list) { const k = /^(bush|azalea|redbush)\d/.exec(h.name); if (!k || held.has(h)) continue; const e = h.m.elements, x = e[12], z = e[14]; if (land(x, z) || far(x, z) || inTown(x, z)) continue; const to = UNDER[mains.get(standOf(x, z))]; if (!to || to === k[1] || noise(x * 3.1, z * 3.7) > .80) continue; h.name = to + (Z() * F[to].length | 0); bushes++; }
  /* ---- fences of rope, where a road bends or somebody once feared for a child ---- posts as they were found, ropes that sag, and an end that nobody finished */
  let runs = 0; const last = []; for (const r of roads) { Z.sync(); if (r === PATHS[SHORE_ROAD]) Z.off(); for (let i = 2; i < r.length - 3; i++) {
    const [x, z] = r[i], [px, pz] = r[i - 2], [nx, nz] = r[i + 2], ax = x - px, az = z - pz, bx = nx - x, bz = nz - z, la = hyp(ax, az) || 1, lb = hyp(bx, bz) || 1, turn = (ax * bz - az * bx) / la / lb; if (Math.abs(turn) < .16 || hyp(x, z) < 46 || land(x, z) || get(x, z) !== T.road || last.some(q => (q[0] - x) ** 2 + (q[1] - z) ** 2 < 900)) continue;
    const side = (turn > 0 ? 1 : -1) * (Z() < .7 ? 1 : -1), P = []; let d = 0, k = i, n = 4 + (Z() * 3 | 0), off = 2.3 + Z() * .5; while (P.length < n && k < r.length - 1) { const [u, v] = r[k], [u1, v1] = r[k + 1], l = hyp(u1 - u, v1 - v) || 1; if (d < l) { const f = d / l, o = side * (off + .5 * sin(P.length * 1.3 + x)), a = u + (u1 - u) * f + (v1 - v) / l * o, b = v + (v1 - v) * f - (u1 - u) / l * o; if (!free(a, b, 0) || roadDist(a, b) < 1.85 || hAt(a, b) < .5) break; P.push([a, b]); d += 1.5 + Z() * 1.2; } else { d -= l; k++; } }
    if (P.length < 3) continue; last.push([x, z]); runs++; paling(K, Z, P, side, Z() < .5, !/snow|copper|coast/.test(landAt(x, z)));
  } }
  return { felled: gone.size, bushes, stands: stands.size, runs };
}

/* ---- somebody's evening ----
   A cottage by itself, a little way off the road, its door towards whoever comes. Each has an old tree, a worn way in, one or two lamps and what the people
   of the house left lying when they went in to supper. [x, z] of the house, [x, z] of the road it is seen from, house, tree, which side the tree is on, what lies about */
export const HOMES = [
  [86.1, 86.5, 82.6, 98.5, 1, 'oldgold', -1, ['shoes', 'rod', 'skiff']], /* the net mender, back from the quay with two pairs of sandals to put side by side */
  [-53.4, 46.2, -51, 59, 0, 'oldmaple', 1, ['shoes', 'teaset']], /* an old couple: two cups, one chair pulled closer */
  [38, -54.5, 45, -42, 2, 'oldoak', -1, ['basket', 'ladder']], /* the picker, ladder still against the tree */
  [114, -54, 107, -42, 0, 'oldsakura', 1, ['ladder', 'basket', 'hay']], /* first fruit of the year, and the ladder left where it stood */
  [113, 87.6, 111.4, 97, 1, 'oldgold', 1, ['rod', 'basket']], /* gone in the moment the light went on */
  [-92.6, 86.7, -89.1, 98.7, 2, 'oldmaple', 1, ['shoes', 'rod']], /* the reed cutter and a very small helper */
  [-140.2, 145.5, -133.2, 156, 1, 'oldsakura', -1, ['teaset', 'skiff']], /* a visitor is expected: the second cup is still upside down */
  [-7.1, 145.5, -14.1, 156, 1, null, 1, ['shoes', 'rod', 'skiff']], /* the only house on the first island; the boat is in, so everybody is home */
  [-80.5, -121.5, -78, -108.6, 2, 'oldmaple', -1, ['ladder', 'teaset']], /* lamplight is all the sun this valley gets after four */
  [-52.5, 8.6, -51, 19.2, 0, 'oldoak', -1, ['basket', 'teaset']], /* the charcoal burner sits outside until the first lantern shows between the trees */
  [119.2, -157.5, 126.2, -147, 2, 'oldmaple', 1, ['ladder', 'hay']], /* down in the red canyon, where the evening arrives first */
  [-125.8, -116, -122.3, -104, 0, null, 1, ['basket', 'shoes']], /* someone small lives under very large trees and is not afraid */
];
function prop(k) {
  const m = new MB(900 + k.length * 7 + k.charCodeAt(0)), R = m.R;
  if (k === 'shoes') for (const [x, z, r, s, c] of [[-.16, 0, .1, 1, HUE.indigo], [.05, .03, -.05, 1, HUE.indigo], [.36, .10, .5, .62, HUE.madder], [.47, -.02, -.3, .62, HUE.madder]]) { m.push(x, .02, z, r, s); skin(m, 5, 6, (u, v) => { const a = (u * 2 - 1), w = .055 + .02 * sin(v * 5.5 + .4); return [a * w, .03 + .008 * sin(v * 9), (v - .5) * -.27]; }, (u, v) => tone(PAL.thatch, .9 + .2 * ((v * 9 | 0) % 2))); pole(m, [[-.05, .04, -.02, .008], [0, .075, .05, .009], [.05, .04, -.02, .008]], c, 4); m.pop(); }
  else if (k === 'teaset') { slab(m, 0, .30, 0, .92, .06, .52, HUE.honey, { ry: .05 }); for (const x of [-.36, .36]) slab(m, x, .14, 0, .07, .28, .42, HUE.wood); jar(m, -.18, .33, .04, .12, .17, HUE.iron); pole(m, [[-.28, .46, .04, .010], [-.18, .60, .04, .011], [-.08, .46, .04, .010]], HUE.dark, 4); for (const [x, z] of [[.12, .10], [.30, -.08]]) turn(m, x, .33, z, [[.025, 0], [.05, .02], [.056, .08], [.045, .075], [0, .02]], 8, PAL.cream); for (const [x, z, r] of [[-.75, .30, .4], [.72, .22, -.9]]) turn(m, x, 0, z, [[.17, 0], [.20, .10], [.19, .24], [.0, .27]], 9, (t, a) => t > .8 ? HUE.madder : tone(PAL.straw, .9 + .1 * sin(a * 9)), { ry: r }); }
  else if (k === 'basket') { for (const [x, z, r, h, f] of [[0, 0, .27, .30, 1], [.52, .18, .21, .22, 0]]) { turn(m, x, 0, z, [[r * .74, 0], [r * .95, h * .5], [r, h], [r * 1.06, h * 1.02], [r * .92, h * 1.0], [r * .86, h * .8], [0, h * .78]], 12, (t, a) => tone(PAL.straw, .82 + .22 * ((t * 9 + a * 2.5 | 0) % 2))); if (f) for (let i = 0; i < 9; i++) { const a = i * 2.4, q = i ? r * .55 : 0; stone(m, x + cos(a) * q, h * (i > 5 ? 1.18 : 1.0), z + sin(a) * q, [.085, .08, .085], i, 0, tone(HUE.madder, .9 + R() * .25)); } } stone(m, .30, .05, .42, [.08, .075, .08], 2, 0, HUE.madder); }
  else if (k === 'ladder') { for (const s of [-1, 1]) pole(m, [[s * .24, -.1, .62, .036], [s * .19, 1.5, .28, .032], [s * .12, 3.1, 0, .028]], HUE.wood, 6, { rough: .2 }); for (let i = 0; i < 7; i++) { const t = (i + .7) / 7.4, w = .27 - t * .13; pole(m, [[-w, t * 3.1, .60 - t * .58, .020], [w, t * 3.1 + (i % 3 - 1) * .02, .60 - t * .58, .020]], HUE.honey, 5); } }
  /* a sheet of felt over a pole, pegged down, open to the fire */
  else if (k === 'felt') { for (const z of [-1.25, 1.25]) for (const s of [-1, 1]) pole(m, [[s * .95, -.1, z, .035], [-s * .16, 2.05, z, .026]], HUE.wood, 5); pole(m, [[.02, 1.80, -1.5, .032], [0, 1.74, 0, .030], [.02, 1.82, 1.5, .032]], HUE.wood, 5); skin(m, 8, 12, (u, v) => { const q = Math.abs(v * 2 - 1), z = (u - .5) * 2.36; return [(v * 2 - 1) * (1.28 + .05 * sin(u * 9)), 1.86 - 1.80 * q - .10 * sin(q * PI) - .06 * sin(u * PI) * (1 - q), z * (1 + .08 * q)]; }, (u, v) => { const q = Math.abs(v * 2 - 1); return q > .70 && q < .86 ? tone(HUE.madder, 1) : tone(PAL.cream, .84 + .16 * (1 - q)); }); skin(m, 6, 5, (u, v) => [(u * 2 - 1) * 1.20 * (1 - v), .04 + 1.76 * v, -1.08 - .10 * sin(v * PI) * sin(u * PI)], (u, v) => tone(HUE.ochre, .74 + .22 * v)); skin(m, 3, 3, (u, v) => [(u - .5) * 1.5, .05 + .02 * sin(u * 7), (v - .5) * 1.9 + .3], (u, v) => tone(HUE.indigo, .9 + .2 * v)); }
  else if (k === 'rod') { pole(m, [[0, 0, .3, .022], [.10, 1.5, .1, .016], [.42, 2.9, -.05, .007]], PAL.straw, 5); pole(m, [[.42, 2.9, -.05, .003], [.40, 1.6, .2, .003], [.10, .5, .3, .003]], PAL.cream, 3); turn(m, .42, 0, .34, [[.13, 0], [.17, .12], [.15, .26], [.11, .32], [.12, .34], [.0, .30]], 10, (t, a) => tone(PAL.straw, .85 + .2 * ((t * 8 + a * 2 | 0) % 2))); }
  return m.geo();
}
/* the door of an evening: warm paper, straw, a little smoke */
const COTS = [
  [4.0, 3.0, { thatch: true, strand: .045, front: ['DR'], wall: HUE.plaster, cloth: HUE.indigo, lean: .10, ex: { chimney: [1.2, -.9], persimmon: [.35, 1.6, 5], pots: 1 } }],
  [4.6, 3.2, { roof: HUE.slate, tw: .46, front: ['RD'], wall: HUE.white, low: HUE.board, lowH: .8, cloth: HUE.madder, lean: .08, ex: { chimney: [-1.4, -.9], barrel: 1, broom: -1 } }],
  [4.2, 3.4, { thatch: true, strand: .06, turn: 1, front: ['DK'], sides: ['R', 'R'], back: ['W'], wall: HUE.rose, low: HUE.honey, cloth: HUE.pine, lean: -.10, ex: { chimney: [1.0, -1.0], wood: 1, jar: -1 } }],
];
const WORN = new Set(), wk = (x, z) => Math.floor((x + 300) * 2) * 2000 + Math.floor((z + 300) * 2);
export const worn = (x, z) => WORN.has(wk(x, z));
/* where feet have worn a line L in to the grass, about w0 metres to either side */
export function tread({ sa, sb, SN, H, get, T }, L, w0) {
  for (let i = 0; i < L.length - 1; i++) for (let t = 0; t < 1; t += .06) { const a = L[i][0] + (L[i + 1][0] - L[i][0]) * t, b = L[i][1] + (L[i + 1][1] - L[i][1]) * t; for (let u = -1.5; u <= 1.5; u += .25) for (let v = -1.5; v <= 1.5; v += .25) { const X = a + u, Y = b + v, d = hyp(u, v) + (noise(X * 1.3, Y * 1.3) - .5) * .7, e = smooth(w0 + .45, w0 - .15, d); if (e < .05 || get(X, Y) !== T.grass) continue; const q = (Math.floor((Y + H) * 2) * SN + Math.floor((X + H) * 2)) * 4, n = 250 * e; if (sa[q + 3] >= n) continue; const g = sa[q] >= sa[q + 1] ? 0 : 1; sa[q] = sa[q + 1] = sa[q + 2] = 0; sb[q] = sb[q + 1] = sb[q + 2] = sb[q + 3] = 0; sa[q + g] = 250 - n; sa[q + 3] = n; if (e > .45) WORN.add(wk(X, Y)); } }
}
export function hearths(K) {
  const { B, F, kind, house, place, light, lamp, hAt, idx, nodes, solid, own, shapes, shape, sa, sb, SN, H, roadDist, free, get, T, slope } = K, Z = rng(7703, HELD.hearths), held = new Set(nodes.flatMap(n => n.handles)), specs = COTS.map(([w, d, o], i) => { const h = house(720 + i, w, d, 1, o); kind('cot' + i, h.geo); return h; }), wood = surf('solid', { double: true }); for (const k of ['shoes', 'teaset', 'basket', 'ladder', 'rod', 'felt']) kind(k, prop(k), wood); let made = 0, moved = 0;
  for (const [x_, z_, px, pz, k, tree, side_, with_] of HOMES) { Z.sync(); if (x_ === 113) Z.off();
    const far = x_ === -125.8 ? 1 : 0, net = x_ === 86.1 ? 1 : 0, side = net ? 1 : side_ /* the net mender lives a few steps further along the beach than the list says, the old tree behind the house: from both ends of the bay one sees all of it */, x = x_ - far * 5.2 - (x_ === 114 ? 2.4 : 0) + net * 5.7, z = z_ + far * 2.4 + net * 3.6; /* the small house under the giants stands on the brow, so that its window is seen from both roads. Moved here, not in the list: what grows is laid out by the list */
    const l = hyp(px - x, pz - z), fx = (px - x) / l, fz = (pz - z) / l, rx = fz, rz = -fx, ry = Math.atan2(fx, fz) - side * .22, at = (r, f) => [x + rx * r + fx * f, z + rz * r + fz * f], T0 = at(side * 6.4, 3.4);
    for (let i = nodes.length - 1; i >= 0; i--) { const n = nodes[i]; if (hyp(n.x - x, n.z - z) < 4.6 || hyp(n.x - T0[0], n.z - T0[1]) < 1.6) { n.handles.forEach(h => held.delete(h)); nodes.splice(i, 1); moved++; } }
    /* whatever had seeded itself where the house, the way in and the view of it are, makes room */
    const inside = (a, b, r = 0) => { const u = (a - x) * rx + (b - z) * rz, f = (a - x) * fx + (b - z) * fz; return hyp(u, f) < 5.2 + r || f > 0 && f < l + 7 && Math.abs(u) < 2.4 + r /* and so does what stood in front of whoever looks from the road */ || tree && hyp(a - T0[0], b - T0[1]) < 3.4 + r || net && hyp(a - 81, b - 85) < 8.2; }, SOWN = /^(oak|maple|gold|sakura|pine|palm|bush|azalea|redbush|flower|fern|reed|rock|heap|log|stump|shroom|herb|drift|shell|trough|barrel|crate|hives|cart|picnic|crag|bluff)\d*$/, TALL = /^((oak|maple|gold|sakura|pine|palm)\d|trough|barrel|crate|hives|cart|picnic|crag|bluff)/;
    for (const [key, list] of B.items) if (list.some(h => inside(h.m.elements[12], h.m.elements[14], TALL.test(h.name) ? 1.6 : 0))) B.items.set(key, list.filter(h => { const e = h.m.elements, big = TALL.test(h.name); if (held.has(h) || !SOWN.test(h.name) || !inside(e[12], e[14], big ? 1.6 : 0)) return true; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const s = shapes.get((Math.floor(e[12] / 4) + i) * 1000 + Math.floor(e[14] / 4) + j); if (s) for (let q = s.length - 1; q >= 0; q--) if (Math.abs(s[q].x - e[12]) < .02 && Math.abs(s[q].z - e[14]) < .02) s.splice(q, 1); } if (!own[idx(e[12], e[14])] && big) for (const a of [-.45, .45]) for (const b of [-.45, .45]) solid[idx(e[12] + a, e[14] + b)] = 0; return false; }));
    place('cot' + k, specs[k], x, z, ry, .01); made++;
    /* the way in: feet do not walk straight, and grass grows back at the edges */
    const door = at(0, specs[k].d / 2 + .1), way = t => { const f = specs[k].d / 2 + (l + .6 - specs[k].d / 2) * t, r = side * (1.5 * sin(t * PI) + .5 * sin(t * 2 * PI)); return at(r, f); };
    for (let t = 0; t <= 1; t += .02) { const [a, b] = way(t), w = .62 + .22 * sin(t * 9 + x); for (let u = -1.5; u <= 1.5; u += .25) for (let v = -1.5; v <= 1.5; v += .25) { const steep = smooth(.25, .6, slope(a + u, b + v)), d = hyp(u, v) + (noise((a + u) * 1.3, (b + v) * 1.3) - .5) * .5 + steep * (.16 + (noise((a + u) * 2.6 + 5, (b + v) * 2.6) - .42) * .7), e = smooth(w + .5, w - .1, d) * (1 - steep * .22); /* up a bank the way is narrower and ragged, with stones to step on */ if (e < .05 || get(a + u, b + v) === T.road) continue; const q = (Math.floor((b + v + H) * 2) * SN + Math.floor((a + u + H) * 2)) * 4, n = 250 * e; if (sa[q + 3] >= n) continue; const g = sa[q] >= sa[q + 1] ? 0 : 1; sa[q] = sa[q + 1] = sa[q + 2] = 0; sb[q] = sb[q + 1] = sb[q + 2] = sb[q + 3] = 0; sa[q + g] = 250 - n; sa[q + 3] = n; if (e > .45) WORN.add(wk(a + u, b + v)); } }
    for (let i = 0; i < 9; i++) { const t = .06 + i * .085 + Z() * .04, [a, b] = way(t), s = .20 + Z() * .16; if (get(a, b) === T.road) break; const X = a + (Z() - .5) * .5, Y = b + (Z() - .5) * .5, r = Z() * 6.28, gx = (hAt(X + .4, Y) - hAt(X - .4, Y)) / .8, gz = (hAt(X, Y + .4) - hAt(X, Y - .4)) / .8, c = cos(r), n = sin(r); /* each lies in the slope, never on edge */ B.add('grit', X, hAt(X, Y) - s * .30, Y, [s * 1.5, s * .72, s], r, null, -Math.atan(gx * n + gz * c) || .001, Math.atan(gx * c - gz * n)); }
    { let lx = 1e9, lz = 0; for (let t = .02; t < 1; t += .01) { const [a, b] = way(t); if (slope(a, b) < .22 || get(a, b) === T.road || hyp(a - lx, b - lz) < .66) continue; lx = a; lz = b; const q = noise(a * 5, b * 5), g = noise(a * 3 + 40, b * 3), o = .26 * sin(t * 17 + x) + (q - .5) * .3, X = a + rx * o, Y = b + rz * o, r = ry + (q - .5) * 1.6, gx = (hAt(X + .4, Y) - hAt(X - .4, Y)) / .8, gz = (hAt(X, Y + .4) - hAt(X, Y - .4)) / .8, c = cos(r), n = sin(r), k = .74 + g * .16; /* bedded: half in the slope, sunk to the brim, the colour of the stones in the road; grass leans over the edge */ B.add('grit', X, hAt(X, Y) - .085, Y, [.46 + q * .26, .26, .38 + g * .16], r, [k, k * .95, k * .88], -Math.atan(gx * n + gz * c) * .72 || .001, Math.atan(gx * c - gz * n) * .72); for (const s of q > .5 ? [1, -1] : [1]) { const j = s * (g > .5 ? 1 : -1) * (.62 + q * .2); B.add(g > .5 ? 'fern2' : 'grass1', X + rx * j - fx * .1, hAt(X + rx * j, Y + rz * j) - .03, Y + rz * j - fz * .1, .62 + g * .3, q * 9); } }
      /* turf hangs in over both edges of a way up a bank */ for (let t = .03; t < 1; t += .016) { const [a, b] = way(t); if (slope(a, b) < .20) continue; for (const s of [-1, 1]) { const q = noise(a * 9 + s * 7, b * 9), g = noise(a * 6 - s * 11 + 60, b * 6), j = s * (.66 + q * .75), X = a + rx * j, Y = b + rz * j; if (get(X, Y) !== T.road) B.add(g > .40 && g < .62 ? 'fern2' : 'grass' + (g > .5 ? 0 : 1), X, hAt(X, Y) - .04, Y, .55 + g * .55, q * 19); } } }
    if (tree) { B.add(tree + '0', T0[0], hAt(...T0) - .06, T0[1], .88 + Z() * .22, ry + side * 1.2 + (side < 0 ? PI : 0) + (Z() - .5) * .7, [1, 1, 1]); shape(T0[0], T0[1], 0, 0, .5); solid[idx(...T0)] = 1; }
    { const [a, b] = way(.36), o = -side * 1.35; const X = a + rx * o, Y = b + rz * o; lamp(X, Y, hAt(X, Y), Math.atan2(-rz * o, rx * -o) + (Z() - .5) * .4); }
    { const P = []; for (let i = 0; i < 5; i++) { const t = .55 + i * .13, [a, b] = way(Math.min(1, t)), o = -side * (1.7 + i * .34 + Z() * .3), q = [a + rx * o, b + rz * o]; if (!free(q[0], q[1], 0) || roadDist(...q) < 1.9) break; P.push(q); } if (P.length > 2) paling(K, Z, P, -side, true, !/snow|copper|coast/.test(K.landAt(x, z))); }
    /* what they left outside */
    const w = specs[k].w / 2, front = specs[k].d / 2; with_.forEach(n => { const [r, f, t, s] = n === 'shoes' ? [side * .35, front - .55, 0, 1] : n === 'teaset' ? [-side * (w * .9), front + 1.2, .5, 1] : n === 'basket' ? [-side * (w * .62), front + .5, Z() * 6, 1] : n === 'rod' ? [-side * (w - .55), front - .35, 0, 1] : n === 'ladder' ? tree ? [side * 6.4 + (fx * .2), 4.25, 0, 1] : [side * (w - .3), front - .2, 0, 1] : n === 'skiff' ? [-side * (w + 1.9), .6, 1.2, .8] : [side * (w + 1.4), -.4, 1, 1], [a, b] = at(r, f); B.add(n, a, hAt(a, b) + (n === 'shoes' ? .28 : 0), b, s, ry + t); if (/skiff|hay/.test(n)) { shape(a, b, 0, 0, .9); solid[idx(a, b)] = 1; } else if (/tea|basket/.test(n)) shape(a, b, 0, 0, .35); });
  }
  /* a trodden way to the heron pool, and one on from the heron stones to a red gate with a small shrine behind it */
  for (const [L, w0] of [[[[-197.5, 113.6], [-201.5, 117.6], [-205.2, 120.6], [-207.6, 123.8], [-209.4, 126.6]], .62], [[[-167.5, 161.7], [-171.5, 161.9], [-175.5, 162.4]], .8]]) tread(K, L, w0);
  B.add('torii', -171.6, hAt(-171.6, 161.9), 161.9, .8, PI / 2); for (const s of [-1, 1]) shape(-171.6, 161.9 + s * 1.7, 0, 0, .3); B.add('shrinelet', -176.6, hAt(-176.6, 162.5), 162.5, 1.5, PI / 2 + .1); shape(-176.6, 162.5, 0, 0, .8); lamp(-173.2, 164.4, hAt(-173.2, 164.4), 2.9);
  /* two open meadows where one's eye had nothing to rest on: a cloth laid out below the windmill, a lamp and hay on the green above the village */
  for (const [n, x, z, s, r] of [/* a hedge at the foot of the bank behind the orchard */ ['gold1', 224.2, 88.2, 1.1, 1], ['sakura0', 224.6, 99.5, 1.15, 2], ['gold0', 224.4, 108.5, 1.0, 4], ['oak1', 224.9, 103.8, 1.05, 3], ['oak2', 225.2, 93.8, 1.0, 5], ...[84.5, 87.6, 90.4, 93.2, 96.4, 102.4, 105.6].map((z, i) => [['azalea1', 'bush0', 'azalea0', 'bush2', 'azalea2', 'bush1', 'azalea1'][i], 226 - i % 2 * .7, z, 1.9 - i % 3 * .2, i]), ['picnic', 210.2, -20.9, 1.1, .5], ['hay', 214.2, -23.4, 1, .9], ['hay', 177.6, 43.6, 1, .6], ['hay', 178.9, 44.6, .8, 1.9], ['flower0', 208.6, -18.9, 1.1, 0], ['flower1', 209.4, -18.4, 1, 1], ['flower0', 212.2, -21.4, 1.1, 2], ['flower0', 176.2, 46.6, 1.1, 1], ['flower1', 175.3, 47.2, 1, 3], /* and a stand of trees on the bare back of the hill west of the heron stones */ ['maple1', -236.6, 184, 1.7, 1], ['pine0', -236.2, 191, 1.6, 2], ['pine2', -237.4, 195.5, 1.2, 3]]) { if (get(x, z) === T.road) continue; B.add(n, x, hAt(x, z), z, s, r); if (/hay/.test(n)) shape(x, z, 0, 0, 1); }
  lamp(176.0, 44.9, hAt(176.0, 44.9), 2.6); lamp(148.2, 73.2, hAt(148.2, 73.2), 3.9); /* the second one by the painter's seat */
  return { made, moved };
}
/* round the houses outside the city: things put down by people who will be back */
export function dwell(K) {
  const { B, kind, hAt, free, slope, roadDist, block, shut } = K, Z = rng(8117); for (let k = 0; k < 3; k++) kind('wash' + k, wash(k), surf('solid', { double: true })); let n = 0;
  for (const [key, list] of B.items) { if (!/^(tv|mv|hv|cot)\d\|/.test(key)) continue; for (const h of list.slice()) { const e = h.m.elements, x = e[12], z = e[14]; if (hyp(x, z) < 44 || Z() > .5) continue; const ry = Math.atan2(e[8], e[10]);
    for (let q = 0; q < 14; q++) { const a = ry + 1.9 + Z() * 2.5, r = 4.6 + Z() * 2.6, u = x + sin(a) * r, v = z + cos(a) * r; if (!free(u, v, 2) || shut(u, v) || roadDist(u, v) < 2.6 || slope(u, v) > .25) continue; const t = Math.atan2(WIND[0], WIND[1]) + (Z() - .5) * .9, c = cos(t), s = sin(t); B.add('wash' + n % 3, u, hAt(u, v), v, 1, t); for (const g of [-1.6, 1.6]) block(u + c * g, v - s * g, .3, .3, .1); n++; break; } } }
}

/* ---- the small meshes ---- */
function boat() { const m = new MB(5), P = [[-.42, .20, 0], [-.20, 0, .13], [.20, 0, .13], [.42, .20, 0]], f = (u, v, s) => { const t = u * 2 - 1, y = v * .19; return [t * (.27 + .16 * v), .01 + y + .05 * t * t * v, s * (.055 + .10 * v) * (1 - t * t)]; }; for (const s of [1, -1]) skin(m, 8, 3, (u, v) => f(u, v, s), PAL.cream, { flip: s < 0 }); skin(m, 6, 2, (u, v) => { const t = u * 2 - 1; return [t * .27 * (1 - v), .05 + v * .30, .012 * sin(u * 9)]; }, (u, v) => tone(PAL.cream, .9 + .1 * v)); m.ball(.02, .12, .05, .035, .05, .035, 0xffd9a0, L.plain, { n: 5, seg: 8, e: 3.2 }); return m.geo(); }
function kite() { const m = new MB(6); skin(m, 6, 8, (u, v) => { const t = u * 2 - 1, w = v > .62 ? (1 - v) / .38 : v / .62; return [t * .62 * w, v * 1.6 - 1, .16 * t * t * w]; }, (u, v) => Math.abs(u - .5) < .06 || Math.abs(v - .62) < .03 ? HUE.wood : (u > .5) === (v > .62) ? HUE.madder : PAL.cream); skin(m, 1, 22, (u, v) => [(u - .5) * .07 + .20 * sin(v * 9), -1 - (1 - v) * 3.4, .25 * (1 - v) * sin(v * 7)], HUE.madder, { k: (u, v) => (1 - v) * .5 + .002 }); pole(m, [[0, -.2, .02, .008], [.3, -2.2, .7, .006], [.9, -4.6, .9, .005]], HUE.warm, 4); return m.geo(); }

const TINT = { p_cl0: TONE.p_cl0, p_cl1: TONE.p_cl1, p_low1: TONE.p_low1, p_low0: TONE.p_low0, p_sun: TONE.p_sun, p_key: TONE.p_key }, TV = `uniform vec3 p_cl0,p_cl1,p_low1,p_low0,p_sun,p_key; ${EYE}`;
const PUFF = 14, OWN = 2, OPEN = new Set(['plain', 'reeds', 'copper', 'coast', 'old', 'isles', 'vale', 'oldroot']);
/* what may happen, how long it takes, and when: hour h of the game's day (0 is eight in the morning, 5.7 dusk, 8 midnight), g: what is around */
const DAY = h => h > 11.7 || h < 4.6, DUSK = h => h > 4.4 && h < 6.7, NIGHT = h => h > 6.7 && h < 11, DAWN = h => h > 10.9 || h < .7;
const TIMES = [
  ['geese', 26, (h, g) => (DUSK(h) || DAWN(h)) && !g.white], ['starlings', 34, (h, g) => h > 4.0 && h < 6.5 && /plain|reeds|vale|copper/.test(g.land)], ['light', 60, (h, g) => h > 6.2 && h < 10.6],
  ['seeds', 16, (h, g) => h > 1 && h < 5.6 && g.grass && !g.white], ['flies', 24, (h, g) => h > 6.3 && h < 10.4 && g.grass && !g.white], ['dust', 22, (h, g) => g.white && (NIGHT(h) || DUSK(h) || DAWN(h))],
  ['boat', 40, (h, g) => !!g.wet && !g.white], ['kite', 34, (h, g) => h > .4 && h < 5.2 && OPEN.has(g.land)], ['breath', 17, (h, g) => !NIGHT(h) && g.grass],
  ['heron', 24, (h, g) => !!g.wet && (DAWN(h) || DUSK(h) || DAY(h))], ['petals', 15, (h, g) => !!g.tree], ['stars', 9, (h, g) => h > 7 && h < 10.7],
];

export class Soul {
  /* things: all that stands on the island. kinds: what they are made of */
  constructor(scene, things, kinds, wet) {
    this.wet = wet; this.t = 0; this.still = 0; this.rest = 40; this.on = null; this.night = -1; this.seen = new Set(); this.px = this.pz = 0; this.own = 0; const add = m => { scene.add(m); return m; }, R = rng(1717);
    /* chimneys: x, y, z and whose. The first two are kept for the house of whoever's land this is */
    const top = Array.from({ length: OWN }, () => [0, -99, 0, 1]); for (const t of things) { const s = kinds[t.name]?.meshes?.[0]?.[0]?.userData?.smoke; if (!s) continue; const e = t.m.elements; top.push([e[0] * s[0] + e[4] * s[1] + e[8] * s[2] + e[12], e[1] * s[0] + e[5] * s[1] + e[9] * s[2] + e[13], e[2] * s[0] + e[6] * s[1] + e[10] * s[2] + e[14], /^cot/.test(t.name) ? .1 : noise(e[12] * .73, e[14] * .73)]); }
    this.top = top; const smoke = this.smoke = add(flock(top.length * PUFF, i => [top[i / PUFF | 0], [(i % PUFF + R() * .5) / PUFF, R(), R(), R()]], `uniform float uCook; varying vec2 r2; varying float k; varying float sunny; uniform vec3 p_sun; void main(){ q=vec2(b.y,b.z)*7.; r2=position.xz; float f=fract(uTime*(.050+.012*a.w)+b.x),w=.45+.55*min(uWind,2.6); vec3 p=a.xyz+vec3(.856,0.,.518)*(.35*f+2.3*f*f)*w+vec3(.16*sin(uTime*.45+f*5.+a.w*30.),f*(4.9-.8*w),.13*cos(uTime*.37+f*4.+b.y*6.)); float s=(.30+f*1.75)*(.8+.4*b.z); vec4 e=viewMatrix*vec4(p,1.); float far=length(e.xyz); k=smoothstep(0.,.07,f)*pow(1.-f,1.5)*smoothstep(150.,105.,far)*smoothstep(2.5,6.,far)*smoothstep(a.w-.03,a.w+.03,uCook)*uAmt*step(-50.,a.y); e.xy+=position.xz*s*2.*step(.004,k); vec3 r=normalize(p-cameraPosition); sunny=pow(max(dot(normalize(r.xz),normalize(p_sun.xz)),0.),1.6); v=vec4(glow(p.xz)*smoothstep(4.,0.,p.y-ground(p.xz)-2.),f); gl_Position=projectionMatrix*e; }`,
      `varying vec2 r2; varying float k; varying float sunny; ${TV} void main(){ float n=vt(q*1.3+r2*3.1-vec2(0.,uTime*.10))*.62+vt(q*3.+r2*7.3+vec2(uTime*.07,0.))*.38,d=length(r2)*2.; float s=smoothstep(.96,.28,d+(n-.5)*.85)*k*.70; if(s<.004) discard; vec3 c=mix(mix(p_cl0,p_low0,.35)*1.26,mix(p_cl1,p_low1,.18)*1.18,clamp(.18+.62*sunny+(n-.5)*1.1-r2.x*.35,0.,1.)); c+=v.rgb*.10; gl_FragColor=vec4(p_lin(min(c,vec3(.97)))*s,s); }`, { ...TINT, uCook: { value: 1 } }, { order: 4 }));
    this.A = smoke.geometry.attributes.a;
    /* wings: a line of geese, a cloud of starlings, one heron */
    this.birds = add(flock(150, i => { const r = (i + 1) >> 1, s = i > 12 ? 1 : i % 2 ? 1 : -1, n = i > 12 ? i - 6 : r; return [[s * n * 1.5 + (R() - .5) * .5, R() * .5, -n * 1.35 + (R() - .5) * .6, i], [R(), R(), R(), R()]]; }, `uniform vec4 uAt; uniform vec3 uDir; uniform float uMode,uN,uBig,uFade; void main(){ q=position.xz; vec3 d=vec3(uDir.x,0.,uDir.y),s=vec3(d.z,0.,-d.x),p; float x=abs(position.x),beat,am,sz=uBig*step(a.w,uN-.5); vec3 h=d;
        if(uMode<.5){ p=uAt.xyz+s*(a.x+.3*sin(uTime*.7+b.x*9.))+d*(a.z+.35*sin(uTime*.5+b.y*8.))+vec3(0.,a.y+.25*sin(uTime*.8+b.z*7.),0.); beat=3.4; am=.55; }
        else if(uMode<1.5){ float t=uTime*.42; vec3 o=normalize(b.xyz-.5+.001)*pow(b.w,.45); float w1=sin(t+o.x*2.4),w2=cos(t*1.31+o.z*2.1); p=uAt.xyz+s*(o.x*(9.+4.*sin(t*.8))+w2*6.)+vec3(0.,o.y*(3.2+1.2*sin(t*1.1))+w1*2.6+o.x*2.6*sin(t*.7),0.)+d*(o.z*8.+w1*5.); h=normalize(d+s*(cos(t*1.31+o.z*2.1)*1.6)+vec3(0.,.3*cos(t+o.x*2.4),0.)); beat=15.; am=.75; }
        else { p=uAt.xyz; beat=2.5; am=.62; }
        vec3 sd=normalize(vec3(h.z,0.,-h.x)); float ph=uTime*beat*(.92+.16*b.z)+b.w*9.,rest=smoothstep(-.75,.1,sin(uTime*.55+b.w*20.)); float lift=x*(.10+am*rest*sin(ph))+max(0.,x-.35)*.7*rest*sin(ph-1.1); vec3 w=p+(sd*position.x*(1.-.2*rest*abs(sin(ph))*x)+vec3(0.,lift,0.)+h*position.z*(uMode<.5?1.35:1.))*sz; v=vec4(glow(p.xz),lift); gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`,
      `uniform float uMode,uFade; ${TV} void main(){ vec3 c=uMode>1.5?mix(vec3(.94,.92,.88)*p_key,vec3(.30,.30,.36),smoothstep(.66,.74,abs(q.x))):mix(p_cl0*.52,p_cl0*.80,smoothstep(.1,.8,abs(q.x))); gl_FragColor=vec4(p_lin(min(mix(p_low1,c,uFade),vec3(.97))),1.); }`, { ...TINT, uAt: { value: new THREE.Vector4(0, -90, 0, 0) }, uDir: { value: new THREE.Vector3(1, 0, 0) }, uMode: { value: 0 }, uN: { value: 17 }, uBig: { value: .5 }, uFade: { value: 1 } }, { pos: BIRD, ix: BIRDX, solid: true, order: 2.6 })); this.birds.visible = false;
    /* fine things in the air. 0 seeds, 1 frost, 2 petals, 3 fireflies, 4 one paper lamp */
    this.air = add(flock(130, i => [[R(), R(), R(), i], [R(), R(), R(), R()]], `uniform vec4 uAt; uniform float uMode,uT; varying float m; varying vec3 c; ${TV} void main(){ q=position.xz*2.; vec3 wd=vec3(.856,0.,.518),p; float s=0.,k=1.,n=uT; m=uMode;
        if(uMode<.5){ float r=2.+8.*sqrt(a.x),an=a.y*6.283,t0=1.5+3.*b.x+r*.12,t=max(0.,n-t0); p=uAt.xyz+vec3(cos(an)*r,0.,sin(an)*r); p.y=max(ground(p.xz),0.)+.35+.25*b.y+t*(.16+.22*b.z)+.18*sin(t*1.3+b.w*9.)*min(t,1.); p+=wd*(t*t*.05+t*(.35+.3*b.y))+vec3(.25*sin(t*.9+b.w*20.),0.,.3*cos(t*.8+b.x*20.))*min(t,1.); s=.052+.03*b.z; k=smoothstep(0.,.8,n-t0*.5)*smoothstep(13.+3.*b.w,9.+3.*b.w,n); c=mix(vec3(1.,.98,.92),p_cl1,.35); }
        else if(uMode<1.5){ vec3 B=vec3(15.,5.5,15.); p=mod(a.xyz*B+vec3(.22,-.10,.13)*uTime*(.6+b.x)+vec3(.3*sin(uTime*.4+b.y*9.),0.,.3*cos(uTime*.3+b.z*9.))-uAt.xyz,B)-B*.5+uAt.xyz+vec3(0.,1.9,0.); float g=pow(max(0.,sin(uTime*(1.4+2.*b.x)+b.w*40.)),9.); s=.03+.085*g; k=(.10+.90*g)*smoothstep(0.,4.,n)*smoothstep(22.,17.,n); c=mix(vec3(1.),mix(vec3(1.,.86,.62),vec3(.72,.88,1.),b.y),.55); }
        else if(uMode<2.5){ float an=a.y*6.283,r=2.6*sqrt(a.x),t0=1.+5.*b.x*b.x,t=max(0.,n-t0),H=uAt.w; p=uAt.xyz+vec3(cos(an)*r,H*(.62+.38*a.z),sin(an)*r)+wd*(t*(.35+.35*b.y))+vec3(.35*sin(t*1.6+b.w*20.),0.,.35*cos(t*1.3+b.z*20.)); float g=max(ground(p.xz),0.)+.04; p.y=max(g,p.y-t*(.42+.22*b.z)); s=.062+.03*b.y; s*=mix(.45+.55*abs(sin(t*2.6+b.x*9.)),1.,step(p.y,g+.001)); k=smoothstep(0.,.4,t)*smoothstep(14.5,12.5,n); c=mix(vec3(.98,.78,.80),vec3(1.,.90,.86),b.y); if(uAt.w<4.) c=mix(vec3(.93,.50,.24),vec3(.95,.70,.32),b.y); }
        else if(uMode<3.5){ float u=smoothstep(0.,9.,n)*smoothstep(23.,17.,n),i=a.w/60.; float an=a.y*6.283+uTime*(.18+.5*u),r=mix(5.+3.*a.x,.9+1.9*i,u); p=uAt.xyz+vec3(cos(an)*r,.3+mix(1.2*a.z,.2+2.5*i,u)+.12*sin(uTime*1.1+b.x*20.),sin(an)*r); k=step(a.w,59.5)*(.35+.65*pow(.5+.5*sin(uTime*1.5-i*7.*u+b.y*6.*(1.-u)),2.))*smoothstep(0.,3.,n)*smoothstep(24.,20.,n); s=.17; c=vec3(.72,1.,.36); }
        else { p=uAt.xyz+wd*n*.38+vec3(.7*sin(n*.21),n*.34,.6*cos(n*.17)); s=.95*step(a.w,.5); k=smoothstep(0.,3.,n)*smoothstep(60.,48.,n)*(.90+.10*sin(uTime*3.1)*sin(uTime*1.7)); c=vec3(1.,.66,.30); }
        vec4 e=viewMatrix*vec4(p,1.); if(uMode<3.5) k*=smoothstep(.9,2.4,-e.z); e.xy+=position.xz*2.*s*step(.004,k); v=vec4(c,k); c=v.rgb; gl_Position=projectionMatrix*e; }`,
      `varying float m; varying vec3 c; ${TV} void main(){ float d=length(q),k=v.w; if(d>1.||k<.004) discard;
        if(m<.5){ float an=atan(q.y,q.x),ray=smoothstep(.40,.0,abs(fract(an*1.9)-.5)); float s=max(smoothstep(.2,.1,length(q+vec2(0.,.75))),ray*smoothstep(1.,.75,d)*step(-.35,q.y))*k*.9; gl_FragColor=vec4(p_lin(min(c,vec3(.96)))*s,s); }
        else if(m<1.5){ float s=exp(-d*d*9.)*k+.6*k*smoothstep(.10,.0,min(abs(q.x),abs(q.y)))*(1.-d); gl_FragColor=vec4(c*s*1.3,s*.25); }
        else if(m<2.5){ float s=smoothstep(1.,.86,length(q*vec2(1.,1.75))+.18*q.x)*k; gl_FragColor=vec4(p_lin(c*mix(vec3(.55,.5,.62),vec3(1.),clamp(p_key.g,0.,1.)))*s,s); }
        else if(m<3.5){ float s=(exp(-d*d*14.)*1.1+exp(-d*d*120.)*3.)*(1.-d)*k; gl_FragColor=vec4(c*s,0.); }
        else { vec2 w=q*vec2(1.15,.9); float body=smoothstep(.36,.31,max(abs(w.x)*(1.+.25*w.y),abs(w.y)-.06)); vec3 l=mix(vec3(1.,.42,.14),vec3(1.,.86,.50),smoothstep(.5,-.3,w.y)*smoothstep(.40,.0,abs(w.x))); gl_FragColor=vec4((l*body*1.7+vec3(1.,.5,.2)*exp(-d*d*7.)*(1.-d)*.30)*k,body*k); } }`, { ...TINT, uAt: { value: new THREE.Vector4(0, -90, 0, 0) }, uMode: { value: 0 }, uT: { value: 0 } }, { order: 5 })); this.air.visible = false;
    const mat = surf('solid', { double: true }), put = g => { const o = add(new THREE.Mesh(g, mat)); o.visible = false; o.castShadow = false; return o; }; this.boat = put(boat()); this.kite = put(kite());
    this.trees = things.filter(t => /^(sakura|maple|gold)\d/.test(t.name) && t.m.elements[5] > .7).map(t => [t.m.elements[12], t.m.elements[13], t.m.elements[14], /^sakura/.test(t.name) ? 4.6 : 3.8]);
  }
  /* somebody built, moved or grew a house on the land: its chimney is there now */
  hearths(l) { for (let i = 0; i < OWN; i++) { const s = l[i]; for (let k = 0; k < PUFF; k++) s ? this.A.setXYZW(i * PUFF + k, s[0], s[1], s[2], .02) : this.A.setXYZW(i * PUFF + k, 0, -99, 0, 1); } this.A.needsUpdate = true; }
  play(name, g, cam) {
    const T = TIMES.find(t => t[0] === name); if (!T) return false; const { x, z, y } = g, e = cam.matrixWorld.elements; let fx = -e[8], fz = -e[10]; const el = clamp(Math.asin(clamp(-e[9], -1, 1)) + .285, .08, .40), l = hyp(fx, fz) || 1; fx /= l; fz /= l; const sx = -fz, sz = fx, side = noise(x * 3.1 + this.night, z * 3.7) < .5 ? 1 : -1, bu = this.birds.u, au = this.air.u, up = d => cam.position.y + Math.tan(el) * d;
    const fly = (mode, n, big, d, h) => { this.birds.visible = true; bu.uMode.value = mode; bu.uN.value = n; bu.uBig.value = big; bu.uAt.value.set(x + fx * d - sx * side * d * .8, h, z + fz * d - sz * side * d * .8, 0); bu.uDir.value.set(sx * side * .97 + fx * .2, sz * side * .97 + fz * .2, 0); const k = hyp(bu.uDir.value.x, bu.uDir.value.y); bu.uDir.value.x /= k; bu.uDir.value.y /= k; }, air = (m, X, Y, Z, w = 0) => { this.air.visible = true; au.uMode.value = m; au.uT.value = 0; au.uAt.value.set(X, Y, Z, w); };
    if (name === 'geese') fly(0, 17, .80, 66, up(66)); else if (name === 'starlings') { fly(1, 150, .42, 66, up(60)); bu.uAt.value.x += sx * side * 34; bu.uAt.value.z += sz * side * 34; } else if (name === 'heron') { fly(2, 1, 1.0, 15, y + 2.6); }
    else if (name === 'seeds') air(0, x + fx * 6, 0, z + fz * 6); else if (name === 'dust') air(1, x, y, z); else if (name === 'petals') { if (!g.tree) return false; air(2, ...g.tree); } else if (name === 'flies') air(3, x, y, z); else if (name === 'light') air(4, x + fx * 74 + sx * side * 16, y + 3, z + fz * 74 + sz * side * 16);
    else if (name === 'boat') { if (!g.wet) return false; const b = this.boat; b.visible = true; b.position.set(g.wet[0], .02, g.wet[1]); b.userData.d = side; } else if (name === 'kite') { const k = this.kite; k.visible = true; k.position.set(x + fx * 26 - sx * side * 17, up(26), z + fz * 26 - sz * side * 17); k.userData.d = [sx * side, sz * side]; }
    this.on = { n: name, t: 0, d: T[1], stars: 3 }; return true;
  }
  stop() { this.on = null; this.birds.visible = this.air.visible = this.boat.visible = this.kite.visible = false; }
  /* what is around somebody standing here */
  around(x, z, y, land, white, grass) {
    let tree = null, bd = 90; for (const t of this.trees) { const d = (t[0] - x) ** 2 + (t[2] - z) ** 2; if (d < bd && d > 3) { bd = d; tree = t; } }
    let wet = null; for (let r = 4; r < 13 && !wet; r += 2) for (let i = 0; i < 12; i++) { const a = i * .5236 + r, u = x + cos(a) * r, v = z + sin(a) * r; if (this.wet(u, v) && this.wet(u + 1.2, v) && this.wet(u - 1.2, v) && this.wet(u, v + 1.2) && this.wet(u, v - 1.2)) { wet = [u, v]; break; } }
    return { x, z, y, land, white, grass, tree, wet };
  }
  /* awake: outdoors, nothing open, nobody talking. look(x, z): what kind of place this is */
  update(dt, x, y, z, sky, cam, awake, look) {
    const h = sky.hour, night = Math.floor(sky.S?.time / 960) || 0, dry = 1 - clamp(sky.p.rain * 1.4), su = this.smoke.u; if (night !== this.night) { this.night = night; this.seen.clear(); }
    /* fires are lit for breakfast and for supper; in between only here and there */
    su.uCook.value = .34 + .52 * smooth(3.9, 5.2, h) * (1 - smooth(8.2, 9.6, h)) + .40 * Math.max(smooth(11.0, 11.6, h), 1 - smooth(.6, 1.6, h)); su.uAmt.value = .55 + .45 * dry;
    const on = this.on; if (hyp(x - this.px, z - this.pz) > .03 || !awake) { this.still = 0; } else this.still += dt; this.px = x; this.pz = z;
    if (on) {
      on.t += dt; const t = on.t, au = this.air.u; au.uT.value = t; if (on.n === 'geese' || on.n === 'heron' || on.n === 'starlings') { const v = on.n === 'geese' ? 5.6 : on.n === 'heron' ? 2.6 : 1.1, a = this.birds.u.uAt.value, d = this.birds.u.uDir.value; a.x += d.x * v * dt; a.z += d.y * v * dt; if (on.n === 'heron') a.y += (.55 + .25 * sin(t * .7)) * dt * smooth(3, 9, t); this.birds.u.uFade.value = smooth(0, 3, t) * (1 - smooth(on.d - 4, on.d, t)); }
      else if (on.n === 'boat') { const b = this.boat, k = .24 * dt, u = b.position.x + WIND[0] * k, v = b.position.z + WIND[1] * k; if (this.wet(u + WIND[0] * .5, v + WIND[1] * .5)) { b.position.x = u; b.position.z = v; } b.position.y = .035 + .02 * sin(t * 1.6); b.rotation.set(.07 * sin(t * 1.3), .5 + .35 * sin(t * .23) + b.userData.d, .06 * sin(t * 1.7 + 1)); const s = 1.25 * smooth(0, 1.5, t) * (1 - smooth(on.d - 2, on.d, t)); b.scale.setScalar(Math.max(.001, s)); }
      else if (on.n === 'kite') { const k = this.kite, [a, b] = k.userData.d; k.position.x += (a * 1.05 + .35 * sin(t * .6)) * dt; k.position.z += (b * 1.05 + .3 * cos(t * .5)) * dt; k.position.y += (.10 + .55 * sin(t * .85) * cos(t * .31)) * dt; k.rotation.set(.35 + .22 * sin(t * 1.1), Math.atan2(cam.position.x - k.position.x, cam.position.z - k.position.z) + .4 * sin(t * .5), .35 * sin(t * .9) + .2); k.scale.setScalar(Math.max(.001, 1.5 * smooth(0, 2.5, t) * (1 - smooth(on.d - 3, on.d, t)))); }
      else if (on.n === 'breath') U.uWind.value *= 1 - .96 * smooth(.5, 3, t) * (1 - smooth(9.5, 11, t)) - 1.5 * smooth(10, 11.6, t) * (1 - smooth(13, 17, t));
      else if (on.n === 'stars' && on.stars && t > (3 - on.stars) * 2.1 + .4) { on.stars--; sky.shoot(); }
      if (t > on.d || !awake && t > .5) { this.stop(); this.rest = 70 + 50 * noise(x, night); } return;
    }
    if ((this.rest -= dt) > 0 || this.still < 11 || sky.p.rain > .12 || sky.kind === 'storm') return; const g = look(x, z), l = this.around(x, z, y, g.land, g.white, g.grass), can = TIMES.filter(t => !this.seen.has(t[0]) && t[2](h, l)); if (!can.length) { this.rest = 25; return; }
    /* the same for everybody who stands still in this spot at this hour */
    const c = can[Math.min(can.length - 1, noise(Math.round(x / 9) * 1.7 + night * 3.1, Math.round(z / 9) * 2.3 + this.seen.size) * can.length * .999 | 0)]; this.seen.add(c[0]); if (!this.play(c[0], l, cam)) this.rest = 20;
  }
}

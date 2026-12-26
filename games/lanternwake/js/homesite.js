/* What stands in front of the house while the next one is being built: the board with the plan, the heap that grows piece by piece, and the scaffolding
   that rises with it. All of it is one mesh. Also the ink drawing of the finished house, made from the real model. */
import { MB, L, C, tint } from './mb.js';
import { STAGES } from './homes.js';

const POLE = 0xb89a58, ROPE = 0xd8c08a, WOOD = 0x6b4630, RAIL = 0x9a6a40, STONE = 0x8f887c, DARK = 0x3a261c, BRASS = 0xd9a441;
/* how many pieces of each kind lie there: ten of everything when it is all in */
export const pieces = q => ['wood', 'stone', 'coins', 'ember'].map(k => !q.need[k] || !q.got[k] ? 0 : Math.max(1, Math.floor(q.got[k] / q.need[k] * 10)));
/* middle of the heap and of the board, seen from the front step of the next house: x to the side, z towards you */
export const spotOf = (st, side) => { const w = STAGES[st].foot[0] / 2; return { x: side * (w + 1.9), z: -.7, bx: side * (w + 1.0), bz: 1.35 }; };

/* h: how much higher or lower the ground is at a spot than at the doorstep */
export function siteGeo(q, side, h = () => 0) {
  const m = new MB(701), [w, d] = STAGES[q.st].foot, s = spotOf(q.st, side), [nw, ns, nc, ne] = pieces(q), k = q.k, R = m.R;
  /* the board: two posts, a little roof, a sheet of paper with the plan on it */
  m.push(s.bx, h(s.bx, s.bz), s.bz, -side * .28);
  /* knocked in by hand: the whole thing leans a little, and the near post went deeper */ m.cyl(-.42, -.05, 0, .052, .044, 1.62, WOOD, L.wood, { seg: 8, rz: .035 }); m.cyl(.42, -.05, .02, .046, .040, 1.70, WOOD, L.wood, { seg: 8, rz: -.05, rx: .03 }); m.box(0, 1.08, 0, .92, .72, .05, RAIL); m.box(0, 1.08, .032, .76, .56, .012, C(0xf3e6c8), L.cloth);
  m.box(0, .98, .042, .40, .02, .006, 0x33405a, L.plain); for (const x of [-.18, .18]) m.box(x, 1.06, .042, .02, .18, .006, 0x33405a, L.plain); for (const a of [-1, 1]) m.box(a * .13, 1.21, .042, .32, .02, .006, 0x33405a, L.plain, { rz: a * -.52 }); m.box(.0, 1.02, .042, .08, .09, .006, 0xb23b28, L.plain);
  for (const a of [-1, 1]) m.box(a * .03, 1.60, a * .13, 1.18, .05, .34, 0x7a3a2c, L.wood, { rx: a * .5, rz: .045 }); m.pop();
  /* pegs and a string where the walls will stand */
  if (k < 1) { const c = [[-w / 2, -d + .4], [w / 2, -d + .4], [w / 2, .25], [-w / 2, .25]]; c.forEach(([x, z], i) => { const g = h(x, z); m.cyl(x, g, z, .035, .03, .55, POLE, L.wood, { seg: 6 }); m.box(x, g + .50, z, .09, .10, .09, 0xb23b28, L.cloth); const [a, b] = c[(i + 1) % 4], n = h(a, b); if (i !== 2) m.tube([[x, g + .45, z], [(x + a) / 2, Math.max((g + n) / 2 + .36, h((x + a) / 2, (z + b) / 2) + .2), (z + b) / 2], [a, n + .45, b]], .010, ROPE, L.plain, 4); }); }
  /* the heap stands on a low floor of planks, clear of the grass: logs with their cut ends to you, a wall of stones, a box with the purse, a crate of ember */
  /* on a slope the planks rest on the high side, and posts and a stone hold up the low one */
  const at4 = [[-1.05, -.95], [1.05, -.95], [1.05, 1.15], [-1.05, 1.15]].map(([x, z]) => [x, z, h(s.x + x, s.z + z)]), top = Math.max(...at4.map(q => q[2])) - .10; m.push(s.x, top, s.z);
  if (nw || ns || nc || ne) { for (const [x, z, y] of at4) if (top - y > .02) { const l = top - y + .12; m.cyl(x, y - top - .10, z, .085, .075, l + .08, tint(C(0x8a6242), .8 + R() * .3), L.bark, { seg: 8, rz: (R() - .5) * .10, rx: (R() - .5) * .08 }); m.box(x + .05, y - top + .02, z, .34, .16, .30, STONE, L.rock, { ry: R() * 3 }); } for (const x of [-1.0, 0, 1.0]) m.box(x, .10, .1, .14, .20, 2.5, DARK); for (let i = 0; i < 9; i++) m.box((R() - .5) * .34, .225, -1.06 + i * .29, 2.3 + R() * .5, .05, .26, tint(C(RAIL), .8 + R() * .4), L.wood, { ry: (R() - .5) * .07, rz: (R() - .5) * .02 }); m.push(0, .25, 0); }
  for (let i = 0, r = 0, c = 0; i < nw; i++) { const n = 4 - r; m.push(-side * .48 + (c - (n - 1) / 2) * .30, .15 + r * .25, -.12 + (R() - .5) * .36, (R() - .5) * .11, .90 + R() * .14, 1.5708); m.cyl(0, -.80, 0, .148, .138, 1.6, tint(C(0x8a6242), .85 + R() * .3), L.bark, { seg: 11 }); for (const e of [-.805, .80]) { m.cyl(0, e, 0, .128, .128, .006, 0xe6c08a, L.plain, { seg: 11 }); m.cyl(0, e * 1.006, 0, .062, .062, .004, 0xc9965a, L.plain, { seg: 9 }); } m.pop(); if (++c >= n) { c = 0; r++; } }
  /* stones tipped out of a barrow: big ones first, the small ones on top or rolled away */ for (let i = 0; i < ns; i++) { const [x, y, z, q] = [[-.62, .14, .98, 1.25], [-.16, .13, 1.12, 1.1], [.30, .11, .94, .95], [-.40, .10, 1.36, .85], [.66, .09, 1.16, .75], [-.38, .35, 1.02, .9], [.08, .31, 1.02, .8], [-.84, .08, 1.40, .6], [-.16, .52, 1.06, .65], [.12, .07, 1.44, .55]][i]; m.box(x, y, z, .38 * q, .26 * q, .32 * q, tint(C(0xa9a296), .8 + R() * .4), L.rock, { ry: R() * 3, rz: (R() - .5) * .34, rx: (R() - .5) * .26 }); }
  if (nc) { m.push(side * .72, 0, .22, -side * .35); m.box(0, .16, 0, .56, .32, .38, WOOD); for (const x of [-.18, .18]) m.box(x, .16, 0, .05, .34, .40, BRASS, L.plain); m.box(0, .48, -.21, .56, .34, .06, WOOD, L.wood, { rx: -.35 }); for (let i = 0; i < nc * 2; i++) m.lathe((R() - .5) * .40, .325 + i * .007, (R() - .5) * .24, [[0, 0], [.062, 0], [.062, .016], [0, .016]], 10, BRASS, L.plain, { rx: (R() - .5) * .5, e: .25 }); m.pop(); }
  if (ne) { m.push(side * .75, 0, -.62, side * .3); m.box(0, .18, 0, .52, .36, .44, RAIL); for (let i = 0; i < ne; i++) m.lathe((R() - .5) * .34, .32, (R() - .5) * .26, [[.0, 0], [.06, .05], [.045, .14], [0, .24]], 5, 0xff8a3a, L.plain, { e: 2.6, rx: (R() - .5) * .6, rz: (R() - .5) * .6 }); m.pop(); }
  if (nw || ns || nc || ne) m.pop(); m.pop();
  /* scaffolding: poles first, then one storey after the other, and boards to stand on */
  if (k > .02) {
    const H = Math.min(2.2 + q.st * .75, 5.4) * (.35 + .65 * Math.min(1, k * 1.05)), x0 = -w / 2 - .28, x1 = w / 2 + .28, z0 = -d + .1, z1 = .34, nx = Math.max(2, Math.round(w / 2.4)), nz = Math.max(2, Math.round(d / 2.6)), P = [];
    for (let i = 0; i <= nx; i++) { const x = x0 + (x1 - x0) * i / nx; P.push([x, z0]); if (Math.abs(x) > 1.1) P.push([x, z1], [x, z1 + .34]); } for (let i = 1; i < nz; i++) { const z = z0 + (z1 - z0) * i / nz; P.push([x0, z], [x1, z]); }
    P.forEach(([x, z], i) => { if (i / P.length > k * 1.6) return; const g = Math.min(0, h(x, z)) - .06; m.cyl(x, g, z, .048, .036, H * (.94 + R() * .14) - g, tint(C(POLE), .85 + R() * .3), L.wood, { seg: 7, rz: (R() - .5) * .07, rx: (R() - .5) * .05 }); });
    for (let y = 1.75, f = 0; y < H - .1; y += 1.75, f++) { const on = (k - .25 - f * .22) * 4; if (on <= 0) break;
      m.cyl(x0 - .2, y, z0, .034, .034, x1 - x0 + .4, POLE, L.wood, { seg: 6, rz: -1.5708 }); m.cyl(x0 - .2, y, z1, .034, .034, x1 - x0 + .4, POLE, L.wood, { seg: 6, rz: -1.5708 }); for (const x of [x0, x1]) m.cyl(x, y, z0 - .2, .034, .034, z1 - z0 + .4, POLE, L.wood, { seg: 6, rx: 1.5708 });
      const N = nx * 2, n = Math.min(N, Math.ceil(on * N)); for (let i = 0; i < n; i++) { const a = x0 + (x1 - x0) * i / N, l = (x1 - x0) / N; for (const z of [z1 - .02, z1 + .20]) m.box(a + l / 2 + (R() - .5) * .12, y + .06, z, l + .06 + R() * .16, .045, .20, tint(C(RAIL), .9 + R() * .35), L.wood, { rz: (R() - .5) * .04, ry: (R() - .5) * .07 }); }
      for (const [x, z] of [[x0, z1], [x1, z1], [x0, z0], [x1, z0]]) m.ball(x, y, z, .085, .06, .085, ROPE, L.thatch, { n: 4, seg: 7 }); }
    if (k > .45) { const x = side * -(w / 2 - .35); m.push(x, h(x, 1.45), 1.45, side * .14, 1, -.30); for (const a of [-.2, .2]) m.cyl(a, 0, 0, .035, .03, Math.min(H, 3.4), RAIL, L.wood, { seg: 7 }); for (let y = .3; y < Math.min(H, 3.4) - .1; y += .33) m.box(0, y, 0, .42, .04, .05, RAIL); m.pop(); }
  }
  return m.geo();
}
/* where they lie, measured from the first: to the side, and towards you */
export const CUSHION = [[0, .10], [1.08, -.22], [2.08, .26]];
/* three cushions beside the steps, one for each dog */
export function bedsGeo(h = () => 0) {
  const m = new MB(702); [[0xb5483a, .40], [0x2f5d7a, .37], [0x4a6a4a, .48]].forEach(([c, r], i) => { m.push(CUSHION[i][0], h(CUSHION[i][0], CUSHION[i][1]), CUSHION[i][1], [.4, 1.3, 2.2][i], [1.05, .92, 1.12][i]); m.lathe(0, 0, 0, [[0, .05], [r * .82, .05], [r * .9, .10], [r, .17], [r * 1.10, .15], [r * 1.14, .06], [r * 1.05, 0]], 22, C(c), L.knit); m.lathe(0, .055, 0, [[r * .84, 0], [r * .5, .035], [0, .04]], 20, C([0xe8d3a0, 0xe9dcc0, 0xd8c48c][i]), L.fur); m.pop(); });
  return m.geo();
}
export const flyGeo = () => { const m = new MB(703); m.box(0, 0, 0, .34, .17, .17, C(0xffffff), L.plain); return m.geo(); };

/* an ink drawing on the page's own paper: outlines where the picture changes, a light wash for the shadows */
export function sketch(src) {
  const n = src.width, q = document.createElement('canvas'); q.width = q.height = n; const g = q.getContext('2d', { willReadFrequently: true }); g.drawImage(src, 0, 0); const im = g.getImageData(0, 0, n, n), p = im.data, lum = new Float32Array(n * n), al = new Float32Array(n * n);
  for (let i = 0; i < n * n; i++) { al[i] = p[i * 4 + 3] / 255; lum[i] = (p[i * 4] * .3 + p[i * 4 + 1] * .59 + p[i * 4 + 2] * .11) / 255 * al[i] + (1 - al[i]) * 1.15; }
  /* a little blur first, so grain in the wood does not turn into scribble */
  const b = new Float32Array(n * n); for (let y = 1; y < n - 1; y++) for (let x = 1; x < n - 1; x++) { const i = y * n + x; b[i] = (lum[i] * 4 + (lum[i - 1] + lum[i + 1] + lum[i - n] + lum[i + n]) * 2 + lum[i - n - 1] + lum[i - n + 1] + lum[i + n - 1] + lum[i + n + 1]) / 16; }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const i = y * n + x; if (x < 2 || y < 2 || x > n - 3 || y > n - 3) { p[i * 4 + 3] = 0; continue; }
    const gx = b[i + 1] - b[i - 1] + (b[i + 1 - n] - b[i - 1 - n] + b[i + 1 + n] - b[i - 1 + n]) * .5, gy = b[i + n] - b[i - n] + (b[i + n - 1] - b[i - n - 1] + b[i + n + 1] - b[i - n + 1]) * .5, e = Math.max(0, Math.min(1, (Math.hypot(gx, gy) - .075) * 5)), hatch = (x + y * 1.7) % 7 < 1.3 && al[i] > .5 && b[i] < .34 ? .30 : 0, wash = al[i] > .5 ? Math.max(0, .62 - b[i]) * .42 : 0;
    p[i * 4] = 58; p[i * 4 + 1] = 40; p[i * 4 + 2] = 34; p[i * 4 + 3] = 255 * Math.min(.95, Math.max(e * .92, wash + hatch)); }
  g.putImageData(im, 0, 0); return q;
}

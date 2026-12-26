/* Bridges, each kind built its own way: a red arch, flat planks with rails, a stone arch, ropes over a gorge, stepping stones, and long piers from isle to isle.
   A model lies along z with its middle at 0. Y(t) is the height of the deck from one bank (0) to the other (1). */
import { MB, C, L, tint, clamp, smooth } from './mb.js';
import * as A from './build.js';

const PALE = 0xe9dfc8, DARK = 0x3a261c, STONE = 0x9a978f, ROPE = 0xc9b07a;
const deckOf = (m, len, w, Y, col, wob = .12) => { const n = Math.round(len / .3); for (let i = 0; i < n; i++) { const t = (i + .5) / n, z = (t - .5) * len, a = Math.atan((Y(t + .02) - Y(t - .02)) / (.04 * len)); m.box((m.R() - .5) * .1, Y(t) - .05, z, w * 2 + m.R() * wob, .1, len / n * .9, tint(C(col), .78 + m.R() * .42), L.wood, { rx: -a, ry: (m.R() - .5) * .03 }); } };
const post = (m, li, x, y, z, lit, h = 1.55) => { m.box(x, y + h / 2, z, .16, h, .16, PALE, L.wood); m.box(x, y + h + .03, z, .24, .07, .24, 0xc9bda0, L.wood); if (lit) { m.box(x, y + h + .24, z, .24, .32, .24, C(0xffd08a), L.plain, { e: 3.4 }); m.box(x, y + h + .43, z, .36, .06, .36, DARK); li.push({ x, y: y + 1.4, z, c: A.WARM, i: 1.9, r: 8, free: true }); } };

export function makeBridge(style, len, w, down = [0, 0]) {
  if (style === 'red') { const b = A.bridge(len, w * 2 + .5, Math.min(1.25, len * .085)); return b; }
  const m = new MB(len * 13 + w * 7 | 0), li = [];
  if (style === 'stone') {
    const rise = Math.min(1.15, len * .08), Y = t => Math.sin(clamp(t) * Math.PI) * rise, n = Math.round(len / .42), half = len * .33;
    for (let i = 0; i < n; i++) { const t = (i + .5) / n, z = (t - .5) * len, y = Y(t), a = Math.atan((Y(t + .02) - Y(t - .02)) / (.04 * len)), u = clamp(Math.abs(z) / half), low = Math.abs(z) < half ? -1.3 + (y + .85) * Math.sqrt(1 - u * u) : -2.2, c = tint(C(STONE), .82 + m.R() * .3);
      m.box(0, y - .20, z, w * 2 + .1, .20, len / n + .03, tint(C(0x7d776c), .85 + m.R() * .2), L.rock, { rx: -a });
      for (let k = 0; k < 3; k++) m.box((k - 1) * w * .68 + (m.R() - .5) * .06, y - .1, z, w * .66, .22, len / n * .93, tint(C(0xa39c90), .78 + m.R() * .36), L.cobble, { rx: -a });
      for (const s of [-1, 1]) { m.box(s * (w + .16), (y + low) / 2 - .1, z, .36, y - low + .1, len / n + .02, c, L.rock); m.box(s * (w + .16), y + .32, z, .34, .74, len / n * .96, tint(c, 1.06), L.rock, { rx: -a }); m.box(s * (w + .16), y + .74, z, .48, .14, len / n * 1.0, tint(C(0xb4afa3), .9 + m.R() * .2), L.rock, { rx: -a }); if (Math.abs(z) < half) m.box(s * (w + .20), low + .12, z, .42, .30, len / n * .92, tint(C(0xb4afa3), .8 + m.R() * .3), L.rock, { rx: Math.sign(z) * u * .8 }); } }
    for (const s of [-1, 1]) for (const e of [-1, 1]) { const z = e * (len / 2 - .2); m.box(s * (w + .2), .5, z, .6, 1.5, .6, STONE, L.rock); m.box(s * (w + .2), 1.3, z, .76, .14, .76, 0xb4afa3, L.rock); m.box(s * (w + .2), 1.55, z, .3, .36, .3, C(0xffd08a), L.plain, { e: 3.2 }); m.lathe(s * (w + .2), 1.72, z, [[.36, 0], [.2, .14], [.05, .3], [0, .32]], 8, 0x85868e, L.rock); li.push({ x: s * (w + .2), y: 1.5, z, c: A.AMBER, i: 1.7, r: 7.5, free: true }); }
    return { geo: m.geo(), li, Y };
  }
  if (style === 'rope') {
    const sag = Math.min(1.1, len * .05), Y = t => -Math.sin(clamp(t) * Math.PI) * sag, n = Math.round(len / .42), at = (s, h, k = 0) => Array.from({ length: 17 }, (_, i) => { const t = i / 16; return [s * (w + .12 + k), Y(t) + h - Math.sin(t * Math.PI) * .06, (t - .5) * len]; });
    for (let i = 0; i < n; i++) { const t = (i + .5) / n, z = (t - .5) * len; if (m.R() < .05) continue; m.box((m.R() - .5) * .14, Y(t) - .04, z, w * 2 + (m.R() - .5) * .2, .08, len / n * .74, tint(C(0x94714e), .7 + m.R() * .5), L.wood, { ry: (m.R() - .5) * .10, rz: (m.R() - .5) * .07 }); }
    for (const s of [-1, 1]) { m.tube(at(s, 1.0), .05, C(ROPE), L.thatch, 6); m.tube(at(s, .5), .032, C(ROPE), L.thatch, 5); m.tube(at(s, -.08, -.06), .055, C(ROPE), L.thatch, 6); for (let i = 1; i < len / .8; i++) { const t = i / (len / .8); m.cyl(s * (w + .12), Y(t) - .08, (t - .5) * len, .018, .018, 1.06, ROPE, L.thatch, { seg: 4 }); if (i % 3 === 0) m.box(s * (w + .16), Y(t) + .78, (t - .5) * len, .02, .34, .22, C([0xc8452f, 0xe8c25a, 0x4f8f8a, 0xf0e6d0][i / 3 % 4 | 0]), L.cloth); }
      for (const e of [-1, 1]) { const z = e * (len / 2 + .1); m.cyl(s * (w + .2), -1.0, z, .17, .13, 2.9, 0x6b4630, L.bark, { seg: 8 }); m.cyl(s * (w + .2), .85, z, .2, .2, .2, ROPE, L.thatch, { seg: 8 }); m.cyl(s * (w + .2), 1.86, z, .18, .05, .16, 0xc8452f, L.plain, { seg: 8 }); m.tube([[s * (w + .2), 1.55, z], [s * (w + .5), .02, z + e * 1.5]], .035, C(ROPE), L.thatch, 4); } }
    for (const e of [-1, 1]) { const z = e * (len / 2 + .1); m.box(0, 1.72, z, w * 2 + .7, .12, .14, 0x6b4630); A.chochin(m, 0, 1.6, z, .2, 0xffc070, 4, .06); li.push({ x: 0, y: 1.4, z, c: A.WARM, i: 1.8, r: 8, free: true }); }
    return { geo: m.geo(), li, Y };
  }
  if (style === 'stones') {
    const Y = t => -.48 * smooth(0, .08, t) * smooth(1, .92, t), n = Math.round(len / 1.12);
    for (let i = 0; i < n; i++) { const t = (i + .5) / n, z = (t - .5) * len, x = Math.sin(i * 1.9) * .26, r = .62 + m.R() * .16, y = Y(t); m.lathe(x, y - 1.5, z, [[r * 1.15, 0], [r * 1.1, 1.0], [r, 1.36], [r * .82, 1.49], [0, 1.52]], 11, tint(C(0x9a9890), .8 + m.R() * .35), L.rock, { ry: m.R() * 6 }); if (m.R() < .7) { const a = m.R() * 6.28, q = r + .5; m.ball(x + Math.cos(a) * q, y - .5, z + Math.sin(a) * .4, .34, .3, .3, 0x85868e, L.rock, { n: 5, seg: 7 }); } }
    return { geo: m.geo(), li, Y };
  }
  /* planks on posts: 'plank' over a river, 'pier' out at sea with pale lantern posts */
  const pier = style === 'pier', Y = t => pier ? -.40 * (down[0] * smooth(2.4 / len, 0, t) + down[1] * smooth(1 - 2.4 / len, 1, t)) : Math.sin(clamp(t) * Math.PI) * .22, k = Math.max(3, Math.round(len / 2.4)); deckOf(m, len, w, Y, pier ? 0xa88560 : 0x9a7048);
  for (const s of [-1, 1]) { m.box(s * (w - .25), -.2, 1.35 * (down[0] - down[1]), .18, .2, len - 2.7 * (down[0] + down[1]), DARK); const line = h => Array.from({ length: 9 }, (_, i) => [s * (w + .06), Y(i / 8) + h, (i / 8 - .5) * len]); m.tube(line(.92), .055, C(PALE), L.wood, 6); m.tube(line(.5), .038, C(PALE), L.wood, 5);
    for (let i = 0; i <= k; i++) { const t = i / k, z = (t - .5) * len, lit = pier ? i % 4 === (s > 0 ? 0 : 2) : i === 0 || i === k; post(m, li, s * (w + .06), Y(t) - .05, z, lit, lit ? 1.55 : 1.05); m.cyl(s * (w - .1), -3.6, z, .15, .13, 3.5 + Y(t), DARK, L.bark, { seg: 8 }); if (pier && i % 4 === (s > 0 ? 2 : 0)) m.lathe(s * (w + .06), .55, z, [[.12, 0], [.15, .05], [.12, .1]], 8, ROPE, L.thatch); } }
  return { geo: m.geo(), li, Y };
}

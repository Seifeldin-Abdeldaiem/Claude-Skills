/* What grows tall and thin, drawn with the brush: reeds with cattails, rice bending under its own weight, bamboo with waxy joints, leaves that hang over a cliff. */
import { Pen, PAL, HUE, pair, mixp, tone, nz, rng, lerp, min, max, sin, cos, sqrt, abs, pow } from './craft.js';
const REED = pair('#a9b25c', '#46605a'), REED2 = pair('#c9b465', '#6d6158'), CAT = pair('#96583a', '#5a3346'), STRAW = pair('#e6bc62', '#a07050'), RICE = pair('#b9bd62', '#5f6c54'), CANE = pair('#a9c063', '#4c7060'), CANE2 = pair('#cdc26c', '#6f7a5e'), WAX = pair('#eee3b4', '#9aa08c');
/* one blade: a strip that rises, bends over and ends in a point */
const blade = (P, x, z, a, h, w, bend, col, n = 4, droop = .15) => P.sheet(1, n, (u, v) => { const o = bend * v * v, s = (u - .5) * w * (1 - pow(v, 2.2) * .96) * (.7 + v); return [x + cos(a) * o - sin(a) * s, h * v * (1 - droop * v * v), z + sin(a) * o + cos(a) * s]; }, (u, v) => tone(col, .80 + .34 * v), { nor: () => [cos(a) * .35, .92, sin(a) * .35], fx: (u, v) => [v * v * .9, 0, 1.5, .3] });
export function reeds(seed = 3) {
  const P = new Pen(), R = rng(seed + 60); for (let i = 0; i < 11; i++) { const a = R() * 6.283, d = sqrt(R()) * .28; blade(P, cos(a) * d, sin(a) * d, a + (R() - .5) * 1.4, .85 + R() * .75, .030 + R() * .012, .15 + R() * .5, i % 4 ? REED : REED2, 3, .2); }
  for (let i = 0; i < 2; i++) { const a = i * 2.6 + R(), h = 1.15 + R() * .4, x = cos(a) * .12, z = sin(a) * .12, l = .06 + R() * .1, at = t => [x + cos(a) * l * t * t, h * t, z + sin(a) * l * t * t]; P.fx = [.3, 0, 1, .3]; P.tube([0, .5, 1].map(t => [...at(t), .008]), REED, { nu: 3, nv: 2, cap: false, fx: (u, v) => [v * v * .7, 0, 1, .3] }); P.fx = [.6, 0, 1, .5]; P.tube([[...at(.80), .012], [...at(.83), .026], [...at(.95), .025], [...at(.98), .010], [...at(1.06), .003]], CAT, { nu: 5, nv: 5, cap: false }); }
  return P.geo(1);
}
export function ricePlant(seed = 4) {
  const P = new Pen(), R = rng(seed + 60); for (let i = 0; i < 9; i++) { const a = R() * 6.283, d = sqrt(R()) * .34; blade(P, cos(a) * d, sin(a) * d, a, .50 + R() * .25, .046, .20 + R() * .15, i % 3 ? RICE : STRAW, 3, .1); }
  /* the ears: heavy with grain, they bow */
  for (let i = 0; i < 6; i++) { const a = i + R() * .8, d = sqrt(R()) * .30, x = cos(a) * d, z = sin(a) * d, h = .66 + R() * .18, at = t => [x + cos(a) * .27 * t * t, h * (1.55 * t - .72 * t * t * t), z + sin(a) * .27 * t * t]; P.tube([0, .4, .75, .86, .95, 1.05].map((t, k) => [...at(t), [.006, .006, .010, .030, .025, .003][k]]), (u, v) => v < .55 ? RICE : tone(STRAW, .9 + .25 * ((v * 40 | 0) % 2)), { nu: 3, nv: 6, cap: false, fx: (u, v) => [v * v * .8, 0, 1.3, .5] }); }
  return P.geo(1);
}
/* the canes of a clump; line(t) gives the leaves their place */
export function canes(R) {
  const P = new Pen(), L = []; for (let i = 0; i < 5; i++) { const x = (R() - .5) * 1.5, z = (R() - .5) * 1.5, h = 6 + R() * 3, lx = (R() - .5) * 1.8, lz = (R() - .5) * 1.8, c = mixp(CANE, CANE2, R()), n = 9 + (R() * 3 | 0), at = t => [x + lx * t * t, t * h * (1 - .05 * t * t) - .2, z + lz * t * t], r = t => .088 * (1.08 - t * .72); L.push({ at, h });
    P.fx = [0, 0, 1, .3]; P.tube(Array.from({ length: 9 }, (_, k) => [...at(k / 8), r(k / 8)]), (u, v) => { const q = (v * n) % 1; return tone(q > .90 || q < .05 ? WAX : c, .86 + .22 * v + .08 * sin(u * 9 + i)); }, { nu: 7, nv: n * 3, cap: false });
    for (let k = 1; k < n; k++) { const t = k / n, p = at(t), q = r(t) * 1.16; P.tube([[p[0], p[1] - .022, p[2], q * .9], [p[0], p[1], p[2], q], [p[0], p[1] + .020, p[2], q * .88]], tone(WAX, .92 + R() * .12), { nu: 7, nv: 2, cap: false }); }
    if (R() < .7) { const a = R() * 6.283; P.tube([[...at(.38), .02], [at(.42)[0] + cos(a) * .4, at(.42)[1] + .28, at(.42)[2] + sin(a) * .4, .008]], c, { nu: 5, nv: 3 }); } }
  for (let i = 0; i < 2; i++) { const a = R() * 6.283, d = .5 + R() * .4, x = cos(a) * d, z = sin(a) * d; P.tube([[x, -.1, z, .085], [x, .22, z, .07], [x + .02, .52 + R() * .3, z, .004]], (u, v) => tone(pair('#c08a55', '#6b4650'), .85 + .3 * abs(sin(v * 14 + u * 9))), { nu: 7, nv: 6 }); }
  return [P, L];
}

/* What hangs on the walls of a home: herbs drying on a pole, a small shelf of bowls, a dyed cloth, and pegs with the hat and scarf you came home in.
   Painted like the rest of the furniture (fittings.js). The wall is at z = -.25, the room towards +z. */
import { HUE, pair, tone, board, pole, turn, hang, leaf, stem, sin, cos, abs, hypot } from './craft.js';

const LEAF = pair('#9ab062', '#4a6456'), SAGE = pair('#b7c49a', '#6d8078'), DRY = pair('#d9a45c', '#8f5f50'), CHILI = pair('#d9523c', '#7c2f42'), GARLIC = pair('#fbeedb', '#b79a9c'), LAV = pair('#b49ad0', '#665a92');
const jar = (P, x, y, z, r, h, c, lid) => { turn(P, x, y, z, [[r * .7, 0], [r, h * .3], [r * .96, h * .75], [r * .62, h]], c); turn(P, x, y + h, z, [[r * .78, 0], [r * .74, h * .10], [.004, h * .15]], lid); }, bowl = (P, x, y, z, r, c) => turn(P, x, y, z, [[r * .42, 0], [r * .46, r * .12], [r, r * .62], [r * .92, r * .60], [r * .35, r * .22], [.004, r * .2]], c);
export const WALLFIT = {
  herbs: (P, R) => {
    for (const x of [-.62, .60]) board(P, x, 2.42, -.17, .05, .07, .17, HUE.dark, R); pole(P, [-.76, 2.44, -.09], [.75, 2.41, -.09], .017, HUE.oak, { bow: .012 });
    const tie = (x, y) => P.tube([[x, 2.43, -.075, .005], [x + .004, (2.43 + y) / 2, -.07, .005], [x, y, -.075, .006]], HUE.straw, { nu: 4, nv: 3 });
    /* green, violet and grey bunches, their heads hanging down */
    for (const [x, c, l, n, e] of [[-.58, LEAF, .30, 15, 0], [-.31, LAV, .34, 13, 1], [.30, SAGE, .27, 15, 0], [.62, DRY, .36, 12, 1]]) { const y = 2.31 - R() * .06; tie(x, y); for (let i = 0; i < n; i++) { const a = R() * 6.283, q = -1.18 - R() * .3, k = l * (.72 + R() * .4), p = [x + cos(a) * .02, y, -.075 + sin(a) * .02]; if (e) { const t = [p[0] + cos(a) * cos(q) * k, y + sin(q) * k, p[2] + sin(a) * cos(q) * k * .6]; stem(P, [p, t], .004, tone(LEAF, .8), 0); turn(P, t[0], t[1] - .05, t[2], [[.004, 0], [.017, .03], [.012, .08], [.003, .10]], tone(c, .86 + R() * .3)); } else leaf(P, p, a, q, k, .085, tone(c, .82 + R() * .34), .1); } P.tube([[x, y + .02, -.075, .020], [x, y - .03, -.075, .026]], HUE.straw, { nu: 7, nv: 2 }); }
    /* a plait of garlic with peppers between */
    tie(0, 2.3); for (let i = 0; i < 9; i++) { const y = 2.27 - i * .055, s = i % 2 ? 1 : -1; if (i % 3 === 2) for (const k of [-1, 1]) leaf(P, [k * .02, y, -.05], k > 0 ? .5 : 2.6, -.75, .13, .05, tone(CHILI, .9 + R() * .25), 0); turn(P, s * .038, y - .035, -.06, [[.006, 0], [.036, .02], [.034, .045], [.010, .075], [.006, .10]], tone(GARLIC, .92 + R() * .12)); }
  },
  wshelf: (P, R) => {
    for (const [y, w] of [[1.42, 1.42], [1.88, 1.16]]) { board(P, 0, y, -.11, w, .04, .27, HUE.oak, R, { rz: y > 1.5 ? .008 : -.005 }); for (const s of [-1, 1]) board(P, s * (w / 2 - .16), y - .09, -.17, .04, .15, .14, HUE.dark, R); }
    const C = [HUE.teal, HUE.cream, HUE.indigo, HUE.rose, HUE.clay]; for (let i = 0; i < 3; i++) bowl(P, -.52 + R() * .01, 1.445 + i * .045, -.10, .105 - i * .006, tone(C[i], .96)); bowl(P, -.27, 1.445, -.07, .085, HUE.rose);
    jar(P, .02, 1.44, -.12, .085, .20, HUE.clay, HUE.cream); jar(P, .22, 1.44, -.10, .066, .15, HUE.cream, HUE.lac); /* a sprig in a cup */
    turn(P, .50, 1.44, -.10, [[.05, 0], [.075, .05], [.066, .12], [.058, .12]], HUE.indigo); for (let i = 0; i < 9; i++) leaf(P, [.50, 1.55, -.10], i * 2.4, .5 + R() * .8, .16 + R() * .08, .06, tone(HUE.leaf, .84 + R() * .34), .3);
    jar(P, -.38, 1.90, -.12, .06, .14, HUE.teal, HUE.oak); jar(P, -.22, 1.90, -.10, .05, .11, HUE.ochre, HUE.oak); for (let i = 0; i < 5; i++) board(P, .02 + i * .052, 1.90 + .10 + (i % 2) * .012, -.13, .044, .20 + (i % 3) * .03, .15, [HUE.lac, HUE.indigo, HUE.cream, HUE.pine, HUE.ochre][i], R, { rz: i === 4 ? -.16 : (R() - .5) * .03, j: .003 }); turn(P, .43, 1.90, -.10, [[.045, 0], [.06, .05], [.03, .10], [.034, .13], [.004, .14]], HUE.lac);
  },
  cloth: (P, R) => {
    for (const s of [-1, 1]) board(P, s * .40, 2.40, -.17, .05, .07, .17, HUE.dark, R); pole(P, [-.52, 2.42, -.10], [.52, 2.42, -.10], .018, HUE.oak);
    /* the moon over three waves, dyed by hand */
    const at = (u, v) => { const x = (u - .5) * .86, y = (.5 - v) * 1.18, m = hypot(x - .10, y - .20), e = abs(u - .5) > .465 || v < .03 || v > .955; if (e) return HUE.lac; if (m < .175) return m > .150 ? HUE.brass : HUE.cream; for (let k = 0; k < 3; k++) { const w = y + .20 + k * .115 - .035 * sin(x * (10 - k) + k * 1.7); if (abs(w) < .016) return HUE.cream; } return tone(HUE.indigo, (y < -.2 - .04 * sin(x * 10) ? .74 : .98) + .07 * sin(u * 23 + v * 7)); };
    hang(P, [-.43, 2.41, -.075], [.43, 2.41, -.075], 1.18, at, { nu: 44, nv: 54 });
  },
  pegs: (P, R) => {
    board(P, 0, 1.86, -.20, .98, .11, .045, HUE.oak, R, { rz: -.012 }); for (const x of [-.36, -.12, .12, .36]) P.tube([[x, 1.85, -.19, .016], [x, 1.865, -.12, .015], [x, 1.90, -.10, .017]], HUE.dark, { nu: 7, nv: 4 });
    /* the straw hat, hung by its cord */
    P.at(-.24, 1.70, -.125, 0, 1.36, .12); turn(P, 0, 0, 0, [[.25, 0], [.245, .012], [.15, .055], [.055, .115], [.004, .13]], (u, v) => tone(HUE.straw, .84 + .22 * abs(sin(v * 26 + sin(u * 40) * .4))), { nu: 26, nv: 14 }); P.out();
    /* a scarf thrown over two pegs, one end longer */
    hang(P, [.05, 1.875, -.085], [.24, 1.885, -.085], .62, (u, v) => v > .90 ? HUE.cream : v > .80 && v < .85 ? HUE.brass : tone(HUE.lac, .92 + .12 * sin(u * 14)), { nu: 9, nv: 14 }); hang(P, [.16, 1.88, -.070], [.31, 1.87, -.070], .40, (u, v) => v > .86 ? HUE.cream : tone(HUE.lac, 1.02 + .10 * sin(u * 11)), { nu: 8, nv: 10, seed: 4 });
    /* and the small bag that goes everywhere */
    P.tube([[.36, 1.89, -.10, .007], [.31, 1.62, -.11, .007], [.35, 1.44, -.10, .007]], HUE.dark, { nu: 5, nv: 6 }); P.tube([[.36, 1.89, -.10, .007], [.43, 1.62, -.11, .007], [.41, 1.44, -.10, .007]], HUE.dark, { nu: 5, nv: 6 }); board(P, .38, 1.36, -.12, .21, .19, .09, HUE.pine, R, { j: .012, bev: .035 }); board(P, .38, 1.42, -.070, .215, .09, .02, tone(HUE.pine, .8), R, { bev: .008 });
  },
};
export const WALLWARE = {
  herbs: { n: 'Drying herbs', t: 'Decor', w: 1.5, d: .5, cost: 20, cosy: 4, sol: false, wall: 1 },
  wshelf: { n: 'Little wall shelf', t: 'Decor', w: 1.5, d: .5, cost: 35, cosy: 5, sol: false, wall: 1 },
  cloth: { n: 'Dyed cloth', t: 'Decor', w: 1, d: .5, cost: 30, cosy: 4, sol: false, wall: 1 },
  pegs: { n: 'Pegs by the door', t: 'Decor', w: 1, d: .5, cost: 15, cosy: 3, sol: false, wall: 1 },
};

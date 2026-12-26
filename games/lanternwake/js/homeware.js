/* What only your own house has: the mat, the chest from the neighbours, the breakfast hearth, the pantry, the guest's bed and the ladder to the lamp.
   Same shape of entry as the furniture in decor.js. They come with the house, so they are in no shop and nobody can sell them. */
import { L, C, tint, mixc } from './mb.js';
import { ell, blob } from './sculpt.js';

const DARK = 0x3a261c, OAK = 0x7d4f30, HONEY = 0x9a6a40, BRASS = 0xc9973f, CLAY = 0xb98a62, PAPER = 0xffc46c, FIRE = [1, .42, .12], WARM = [1, .52, .19];
const pad = (x0, y0, z0, w, h, d, r) => (x, y, z) => { const q = [Math.abs(x - x0) - w / 2 + r, Math.abs(y - y0) - h / 2 + r, Math.abs(z - z0) - d / 2 + r]; return Math.hypot(Math.max(q[0], 0), Math.max(q[1], 0), Math.max(q[2], 0)) - r; };
/* bedding is woven flat: without this the threads would run out from the middle like the rays of a star */
export const flat = (m, n) => { for (let i = n; i * 3 < m.p.length; i++) if (Math.abs(m.n[i * 3 + 1]) > .4) { m.t[i * 2] = m.p[i * 3]; m.t[i * 2 + 1] = m.p[i * 3 + 2]; } };
/* w: half the width of the bedding. One long pillow would look like a hotel; two say who sleeps here */
function bed(m, sheet, quilt, stripe, pillows, l, w = .63) {
  const n0 = m.p.length / 3;
  blob(m, pad(0, .09, 0, w * 2, .20, 2.10, .06), { lo: [-w - .07, -.02, -1.1], hi: [w + .07, .24, 1.1], res: .05, c: sheet, l: L.cloth });
  blob(m, (x, y, z) => pad(0, .21 + Math.sin(x * 5 + z * 3) * .014, .28, w * 2 + .10, .24, 1.56, .08)(x, y, z), { lo: [-w - .12, .02, -.6], hi: [w + .12, .42, 1.15], res: .045, c: (x, y, z) => z < -.34 ? C(sheet) : mixc(C(quilt), C(stripe), Math.sin(z * 11) > .72 ? 1 : 0), l });
  pillows.forEach((c, i) => { const x = pillows.length > 1 ? (i ? 1 : -1) * w * .5 : 0; blob(m, ell(x, .24, -.76, .34, .10, .19), { lo: [x - .38, .1, -1], hi: [x + .38, .38, -.5], res: .04, c, l: L.cloth }); }); flat(m, n0);
}
export const HOMEWARE = {
  /* makes a room out of a corner of a hall. This one is in the shop as well */
  part: { n: 'Paper wall', t: 'Decor', w: 2, d: .5, cost: 60, cosy: 3, sol: [0, 0, 2, .18], f: m => {
    for (const x of [-.95, 0, .95]) m.box(x, 1.12, 0, .09, 2.24, .11, OAK); m.box(0, 2.26, 0, 2.0, .10, .16, DARK); m.box(0, .05, 0, 2.0, .10, .13, DARK); m.box(0, .66, 0, 1.96, .06, .10, OAK); m.box(0, .36, 0, 1.92, .54, .05, tint(C(HONEY), .9)); for (const s of [-1, 1]) for (let i = 0; i < 9; i++) m.box(-.84 + i * .21, .36, s * .03, .02, .54, .012, tint(C(OAK), .75));
    m.box(0, 1.44, 0, 1.90, 1.50, .02, C(0xf6e3bd), L.plain, { e: .34 }); for (const s of [-1, 1]) { for (let i = 1; i < 8; i++) if (i !== 4) m.box(-.95 + i * .2375, 1.44, s * .022, .020, 1.50, .02, OAK); for (const y of [1.0, 1.35, 1.70, 2.0]) m.box(0, y, s * .022, 1.90, .020, .02, OAK); } } },
  mat: { n: 'Wide sleeping mat', t: 'Home', w: 2, d: 2.5, cost: 0, cosy: 3, act: 'mat', sol: [0, 0, 1.6, 1.8], f: m => {
    m.box(0, .035, 0, 1.80, .07, 2.04, C(0xc9b474), L.knit); for (const s of [-1, 1]) m.box(s * .87, .04, 0, .07, .085, 2.04, C(0x3f6a5a), L.star);
    const n0 = m.p.length / 3; blob(m, (x, y, z) => pad(0, .13 + Math.sin(x * 6 + z * 2) * .012, .34, 1.70, .12, 1.34, .05)(x, y, z), { lo: [-.94, .02, -.45], hi: [.94, .28, 1.12], res: .045, c: (x, y, z) => mixc(C(0x9c4a34), C(0xd9a45c), Math.sin(z * 14) > .6 ? 1 : 0), l: L.cloth }); flat(m, n0);
    for (const s of [-1, 1]) { m.push(s * .44, .17, -.76, 0, 1, 0, 1.5708); m.cyl(0, -.32, 0, .10, .10, .64, C(s < 0 ? 0xe6d6b0 : 0xd98a72), L.cloth, { seg: 14 }); m.pop(); } } },
  dbed: { n: 'Double bed', t: 'Home', w: 2, d: 2.5, cost: 0, cosy: 9, act: 'dbed', sol: [0, 0, 1.75, 2.05], f: m => {
    bed(m, 0xf6efdd, 0x2f5d9a, 0xf0d58e, [0xe88a94, 0x8ab4c8], L.cloth, .88); m.box(0, .40, -1.14, 1.96, .80, .07, DARK); m.box(0, .82, -1.14, 2.04, .06, .11, OAK); for (const s of [-1, 1]) { m.cyl(s * .98, 0, -1.14, .05, .045, .92, OAK, L.wood, { seg: 10 }); m.ball(s * .98, .95, -1.14, .06, .06, .06, BRASS, L.plain, { n: 6, seg: 10 }); } for (let i = 0; i < 5; i++) m.box(-.72 + i * .36, .44, -1.10, .05, .62, .03, HONEY); } },
  keep: { n: 'Keepsake chest', t: 'Home', w: 1, d: .5, cost: 0, cosy: 4, act: 'keep', f: m => {
    m.box(0, .24, 0, .92, .44, .42, OAK); m.lathe(-.46, .46, 0, [[0, 0], [.21, 0], [.21, .92], [0, .92]], 18, 0x8a5636, L.wood, { rz: -1.5708, sx: .62 });
    for (const x of [-.34, 0, .34]) { m.box(x, .24, .212, .07, .45, .02, BRASS, L.plain); m.lathe(x - .03, .46, 0, [[.214, 0], [.222, .01], [.222, .05], [.214, .06]], 18, BRASS, L.plain, { rz: -1.5708, sx: .62 }); }
    m.box(0, .42, .225, .15, .16, .03, 0x2f2a28, L.plain); m.ball(0, .40, .245, .024, .024, .014, BRASS, L.plain, { n: 5, seg: 8 }); m.box(0, .02, 0, .98, .05, .47, DARK); } },
  stove: { n: 'Breakfast hearth', t: 'Home', w: 1.5, d: 1, cost: 0, cosy: 8, act: 'stove', fire: 1, li: [[0, .5, .5, FIRE, 2.6, 5]], f: m => {
    blob(m, pad(0, .33, -.04, 1.36, .66, .80, .10), { lo: [-.75, -.02, -.52], hi: [.75, .74, .46], res: .05, c: (x, y) => tint(C(CLAY), .78 + y * .34), l: L.plaster });
    for (const x of [-.36, .34]) { m.lathe(x, .27, .345, [[0, 0], [.17, 0], [.19, .02], [.21, .05]], 18, 0x2a1c16, L.plain, { rx: 1.5708 }); for (let i = 0; i < 4; i++) m.lathe(x + (i - 1.5) * .055, .17, .36, [[.032, 0], [.045, .04], [0, .15 + (i % 2) * .05]], 7, C(i % 2 ? 0xffb050 : 0xff6a20), L.plain, { e: 4 }); }
    m.lathe(-.36, .66, -.04, [[.20, 0], [.25, .02], [.25, .20], [.23, .21], [0, .21]], 22, 0x34302f, L.plain); m.lathe(-.36, .87, -.04, [[.26, 0], [.26, .03], [.05, .05], [.05, .09], [0, .10]], 22, 0x8a5a38, L.wood);
    m.lathe(.34, .64, -.04, [[.13, 0], [.24, .08], [.27, .15], [.25, .155], [.21, .09], [0, .08]], 22, 0x4a4648, L.plain); blob(m, (x, y, z) => { const a = Math.atan2(z + .04, x - .34), q = .135 + .018 * Math.sin(a * 3) + .012 * Math.sin(a * 5 + 1); return Math.hypot(Math.max(Math.hypot(x - .34, z + .04) - q, 0), (y - .728) * 1.6) - .016; }, { lo: [.12, .69, -.26], hi: [.56, .77, .18], res: .022, c: 0xfbf2dc, l: L.plain }); m.ball(.32, .738, -.02, .055, .032, .055, 0xf0a030, L.plain, { n: 8, seg: 14 });
    for (let i = 0; i < 3; i++) m.cyl(-.58 + i * .13, .02, .43, .045, .04, .32, 0x6b4a34, L.bark, { rz: .12 * i, rx: -.2, seg: 7 }); } },
  pantry: { n: 'Pantry shelf', t: 'Home', w: 1.5, d: .5, cost: 0, cosy: 7, act: 'pantry', f: m => {
    for (const s of [-1, 1]) m.box(s * .71, .98, 0, .06, 1.96, .40, 0x6e3f28); for (const y of [.10, .62, 1.12, 1.58, 1.96]) m.box(0, y, 0, 1.42, .05, .40, OAK); m.box(0, 1, -.19, 1.42, 1.9, .03, 0x4a2c1e);
    for (const x of [-.38, .32]) { m.lathe(x, .125, 0, [[0, 0], [.17, 0], [.21, .12], [.19, .26], [.10, .34], [.12, .39], [0, .37]], 18, 0xe0cfa4, L.knit); m.lathe(x, .43, 0, [[.105, 0], [.12, .02], [.105, .04]], 14, 0x9c3a2c, L.cloth); }
    for (let i = 0; i < 5; i++) { m.lathe(-.52 + i * .26, .645, .02, [[0, 0], [.08, 0], [.10, .05], [.10, .20], [.07, .25], [0, .25]], 16, [0x4a7a6a, 0xc9803a, 0x8a3f34, 0xd8c48c, 0x3f6a8a][i], L.plain); m.lathe(-.52 + i * .26, .89, .02, [[.075, 0], [.08, .03], [0, .05]], 14, 0xe8dcc0, L.cloth); }
    for (let i = 0; i < 3; i++) { m.lathe(-.42 + i * .42, 1.145, 0, [[0, 0], [.14, 0], [.18, .10], [.165, .105], [0, .06]], 16, 0xa8794a, L.knit); for (let k = 0; k < 7; k++) m.ball(-.42 + i * .42 + Math.cos(k * 2.4) * .08, 1.25 + (k % 2) * .03, Math.sin(k * 2.4) * .08, .055, .05, .055, [0xe8963a, 0x7a9a4a, 0xd9583a][i], L.plain, { n: 5, seg: 8 }); }
    for (let i = 0; i < 4; i++) m.tube([[-.5 + i * .33, 1.58, .17], [-.5 + i * .33, 1.46, .18], [-.49 + i * .33, 1.34, .17]], t => .022 + Math.sin(t * 3) * .03, [0xc9402f, 0x8a9a4a][i % 2], L.plain, 7); m.box(-.3, 1.71, 0, .46, .20, .28, 0xb98a50, L.knit); m.lathe(.34, 1.605, 0, [[0, 0], [.10, 0], [.14, .10], [.10, .24], [.05, .28], [0, .28]], 16, 0x38526a, L.plain); } },
  guest: { n: 'Guest bed', t: 'Home', w: 1.5, d: 2.5, cost: 0, cosy: 8, act: 'guest', sol: [0, 0, 1.2, 2], f: m => bed(m, 0xf6efdd, 0x4f8a72, 0xe9d49a, [0xe0a24a], L.cloth) },
  ladder: { n: 'Ladder to the lamp', t: 'Home', w: 1, d: 1, cost: 0, cosy: 6, act: 'ladder', sol: [0, -.15, .8, .5], li: [[0, 2.5, -.2, WARM, 1.7, 5]], f: m => {
    m.push(0, 0, 0, 0, 1, -.16); for (const s of [-1, 1]) m.cyl(s * .30, 0, .22, .045, .04, 3.2, HONEY, L.wood, { seg: 9 }); for (let i = 0; i < 9; i++) m.box(0, .30 + i * .33, .22, .60, .055, .09, OAK); m.pop();
    m.box(0, 3.22, -.22, .98, .06, .90, DARK); m.box(0, 3.20, -.22, .78, .05, .70, C(PAPER), L.plain, { e: 2.6 }); m.tube([[.42, 3.2, .1], [.44, 2.2, .12], [.42, 1.35, .10]], .012, 0xd8c08a, L.thatch, 6); m.ball(.42, 1.30, .10, .04, .06, .04, 0xc9402f, L.cloth, { n: 6, seg: 8 }); } },
};

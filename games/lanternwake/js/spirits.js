/* Those who are not quite people any more: spirits, the restless dead, and the armour at the gate. Same bones as everybody else (rig.js, body.js). */
import { MB, C, L, tint, mixc, noise, clamp, hyp } from './mb.js';
import { repaint } from './repaint.js';
import { ell, cone, line, un, cut, mirror, blob, front } from './sculpt.js';
import { dress, fine, done, gaze, lips, GRIP, HATS, pipe } from './body.js';
import { figure } from './cast.js';

const AB = [-1, 1];
const tatter = (y, z, x, d, f, n) => y + Math.abs(Math.sin(Math.atan2(x, z) * n + f)) * d + Math.sin(Math.atan2(x, z) * 3 + f) * d * .4;

/* a lantern spirit: a long gown of light with nobody's feet under it. lady: Aoi, with her hair down */
export function ghost(o = {}) {
  const m = new MB(5), R = fine({ res: .038 }), pale = C(0xd6f0ff), deep = [.09, .28, .50], e = .40;
  const f0 = un(.05, ell(0, 1.02, -.006, .112, .13, .082), cone(-.085, 1.095, -.012, .085, 1.095, -.012, .044), ell(0, .90, 0, .088, .10, .074)), gown = (x, y, z) => { const t = Math.max(0, .95 - y), a = Math.atan2(x, z), r = .090 + t * .15 - Math.max(0, .36 - y) * .22; return (hyp(x, z + .02 + t * .06) - r + (Math.sin(a * 5 + y * 3) * .6 + Math.sin(a * 9) * .3) * .020 * clamp(t * 2)) * .8; };
  const f = (x, y, z) => Math.max(un(.05, f0, (x, y, z) => Math.max(gown(x, y, z), y - .95))(x, y, z), tatter(.13, z + .05, x, .10, 1, 4) - y);
  m.fk = 20; blob(m, f, { lo: [-.27, .08, -.32], hi: [.27, 1.16, .24], res: R.body, c: (x, y) => mixc(deep, pale, clamp((y - .12) * 1.25)), l: o.pat ? L.wave : L.plain, ur: 2, vr: 2, e });
  for (const s of AB) { const k = s < 0 ? 23 : 24; blob(m, (x, y, z) => Math.max(un(.03, cone(s * .13, 1.09, -.01, s * .20, .88, -.014, .046, .050), cone(s * .20, .88, -.014, s * .222, .70, .01, .052, .078), ell(s * .222, .72, -.05, .040, .10, .065))(x, y, z), .655 + Math.sin(Math.atan2(x - s * .22, z) * 3) * .02 - y), { lo: [s * .19 - .13, .58, -.16], hi: [s * .19 + .13, 1.16, .12], res: R.limb, c: (x, y) => mixc(C(0x5a9ade), pale, clamp((y - .62) * 3)), l: o.pat ? L.wave : L.plain, ur: 2, e, k }); blob(m, un(.01, ell(s * .229, .625, .03, .017, .032, .024), ...[0, 1, 2].map(i => cone(s * .230, .61, .016 + i * .015, s * .225, .560, .024 + i * .016, .009, .005))), { lo: [s * .23 - .05, .54, -.02], hi: [s * .23 + .05, .67, .09], res: R.hand, c: pale, l: L.plain, e, k: s < 0 ? 37 : 38 }); }
  m.fk = 36; blob(m, cone(0, 1.09, -.012, 0, 1.27, -.012, .044, .040), { lo: [-.08, 1.09, -.08], hi: [.08, 1.28, .06], res: R.limb, c: pale, l: L.plain, e: e * .7 });
  m.fk = 25; const head = un(.04, ell(0, 1.410, -.018, .1165, .119, .132), ell(0, 1.350, .030, .098, .096, .094), ell(0, 1.262, .066, .032, .024, .030), ...AB.map(s => cone(s * .070, 1.318, 0, s * .032, 1.268, .056, .030, .025))), face = un(.010, head, cone(0, 1.372, .1120, 0, 1.328, .1370, .007, .0105)); blob(m, face, { lo: [-.14, 1.21, -.17], hi: [.14, 1.545, .165], res: R.head * 1.1, c: (x, y) => tint(pale, .92 + clamp((y - 1.25)) * .3), l: L.plain, e });
  const q = { skin: 0xd6f0ff, brow: 0x6f9ac8, iris: 0x3a78b8, lid: 0xbfe4ff, blush: 0xffa8c8, eyes: o.lady ? 'sleepy' : 'dot', lash: o.lady }; gaze(m, face, q, R); lips(m, face, 1.2835, { ...q, lipC: 0x4a7ab0 }, R);
  if (o.lady) {
    const hc = (x, y, z) => tint(mixc([.20, .42, .74], [.50, .72, 1], clamp((y - .7) * 1.1)), 1 + Math.sin(Math.atan2(x, z + .02) * 26 + y * 14) * .10), cap = cut(ell(0, 1.413, -.022, .1335, .1335, .149), (x, y, z) => -ell(0, 1.318, .150, .100, .116, .118)(x, y, z), .02), rib = (x, y, z) => Math.sin(Math.atan2(x, z + .02) * 28 + y * 13) * .0018;
    const h = un(.012, cap, ...AB.flatMap(s => [line([[s * .01, 1.54, .02], [s * .055, 1.475, .098], [s * .095, 1.40, .100], [s * .108, 1.31, .072]], .024, .006, .012)])); blob(m, (x, y, z) => h(x, y, z) + rib(x, y, z), { lo: [-.16, 1.24, -.2], hi: [.16, 1.57, .16], res: R.hair, c: hc, l: L.fur, ur: 4, vr: 2, e: .28 });
    const fall = un(.014, ...[-.10, -.055, 0, .055, .10].map((x, i) => line([[x * .9, 1.44, -.12], [x * 1.15, 1.22, -.165], [x * 1.35, .96, -.175], [x * 1.2 + .01, .70 + Math.abs(x) * .9, -.19]], .042, .007, .012)), ...AB.map(s => line([[s * .112, 1.40, .03], [s * .132, 1.24, .03], [s * .122, 1.02, .075]], .024, .005, .012))); m.fk = 33; blob(m, (x, y, z) => fall(x, y, z) + rib(x, y, z), { lo: [-.19, .66, -.25], hi: [.19, 1.50, .12], res: R.hair * 1.15, c: hc, l: L.fur, ur: 4, vr: 2, e: .28 }); m.fk = 25;
    for (let j = 0; j < 5; j++) m.ball(-.108 + Math.cos(j * 1.257) * .021, 1.452 + Math.sin(j * 1.257) * .021, .074, .017, .017, .008, 0xffb0c8, L.plain, { n: 4, seg: 7, e: .3 }); m.ball(-.11, 1.452, .083, .009, .009, .007, 0xffe08a, L.plain, { n: 3, seg: 6, e: .5 });
    m.push(...GRIP); m.fk = 31; pipe(m, [[0, -.02, -.03], [0, .02, .06], [0, .04, .12]], .006, C(0x7ab0d8), L.plain, 5, { e: .4 }); m.fk = 32; pipe(m, [[0, .04, .12], [0, -.02, .12]], .003, C(0x7ab0d8), L.plain, 4); m.lathe(0, -.14, .12, [[.026, 0], [.046, .02], [.058, .06], [.046, .10], [.026, .12]], 14, C(0x9fe8ff), L.plain, { e: 4 }); m.pop();
  } else { m.push(0, 1.462, 0); HATS.leaf(m, q, R); m.pop(); }
  m.fk = 0; const g = repaint(done(m, { gait: 'float' }), { keep: true }); g.userData.hold = o.lady ? 'lamp' : null; g.userData.piv = o.lady ? [GRIP[0], GRIP[1] + .04, GRIP[2] + .12] : null; return g;
}

/* ---- the restless dead ---- they were villagers once: the same body as everybody (cast.js), in what is left of the clothes */
export function zombie(type) {
  const T = { walker: { skin: 0xa3bd86, robe: 0x5a6c8c, pants: 0x4a4650, hair: 0x2f2b26, seed: 3, hat: 'straw', hatC: 0xb09a72, gait: 'dead' }, runner: { skin: 0xc0c07c, robe: 0x94423a, pants: 0x5a3a3a, hair: 0x4a3428, seed: 5, gait: 'rush' }, brute: { skin: 0x86aabb, robe: 0x5e5070, pants: 0x443e52, hair: 0x2c2e38, seed: 7, fat: 1.36, wide: 1.36, arm: 1.55, headK: .96, gait: 'hulk' }, king: { skin: 0xab98d8, robe: 0x7a2444, pants: 0x3a2438, hair: 0xd8d0e8, seed: 9, fat: 1.16, wide: 1.24, arm: 1.2, long: true, cape: 0x8a1c3c, sash: 0xd9a441, trim: 0xd9a441, gait: 'king' } }[type];
  return figure({ kind: 'person', dead: type, torn: true, sleeve: type === 'king' ? 'wide' : 'roll', sash: 0x7a6850, trim: 0x7a7466, bag: 0, res: type === 'king' ? .034 : .046, ...T, shoe: T.skin });
}

/* old armour that still thinks there is a gate to guard. The door is its shield: hit it from behind, or hit it hard */
export function warden() {
  const m = new MB(44), R = fine({ res: .076 }), iron = C(0x59646f), red = C(0x9c3a2c), gold = C(0xd9a441), dark = C(0x20222a), rust = (c, x, y) => mixc(c, C(0x7a4a30), clamp(noise(x * 18, y * 18) * 1.4 - .75));
  dress(m, { kind: 'person', robe: 0x3a2c30, pat: 'plain', trim: 0x9c3a2c, inner: 0x20222a, skin: 0x20222a, pants: 0x4a2a28, gaiter: 0x59646f, shoe: 0x3a3a42, sash: 0x9c3a2c, sashPat: 'check', cord: 0xd9a441, sleeve: 'fit', fat: 1.22, wide: 1.22, arm: 1.2, seed: 4, noBow: true, hem: .56 }, R);
  m.fk = 20; const plate = un(.04, ell(0, 1.02, .0, .160, .13, .125), cone(-.13, 1.085, -.012, .13, 1.085, -.012, .055)); blob(m, (x, y, z) => Math.max(plate(x, y, z) - .008 + Math.sin(y * 150) * .0025, .935 - y, y - 1.135), { lo: [-.22, .92, -.17], hi: [.22, 1.15, .17], res: .026, c: (x, y) => rust(tint(iron, .75 + Math.abs(Math.sin(y * 75)) * .5), x, y), l: L.plain });
  for (let r = 0; r < 2; r++) for (let i = 0; i < 8; i++) { const a = i / 8 * 6.283 + .2, rr = .150 + r * .022; m.fk = 34; m.push(Math.sin(a) * rr, .815 - r * .085, Math.cos(a) * rr * .86, a, 1, -.16); m.box(0, 0, 0, .112, .095, .016, tint(red, i % 2 ? 1 : .8), L.plain); m.box(0, -.040, .009, .112, .012, .010, gold, L.plain); m.pop(); }
  for (const s of AB) { m.fk = s < 0 ? 23 : 24; for (let i = 0; i < 4; i++) { m.push(s * (.225 + i * .012), 1.105 - i * .040, -.008, 0, 1, 0, -s * (.55 + i * .16)); m.box(0, 0, 0, .118 - i * .006, .040, .150 - i * .008, tint(red, 1 - i * .12), L.plain); m.box(0, -.017, .072, .110, .008, .008, gold, L.plain); m.pop(); } m.lathe(s * .222, .70, .010, [[.052, 0], [.048, .08], [.054, .12], [.050, .125]], 10, iron, L.plain, { rz: -s * .12 }); m.fk = s < 0 ? 21 : 22; m.lathe(s * .086, .13, -.006, [[.054, 0], [.058, .10], [.068, .20], [.062, .215]], 12, iron, L.plain, { cf: (q, c) => tint(c, .8 + .3 * q) }); }
  /* helmet with two horns and nobody inside */
  m.fk = 25; m.ball(0, 1.375, .0, .112, .135, .115, dark, L.plain, { n: 7, seg: 14 }); m.lathe(0, 1.19, -.008, [[.052, 0], [.060, .05], [.050, .10]], 12, dark, L.cloth); for (const s of AB) m.ball(s * .043, 1.382, .104, .022, .0115, .012, 0xff9a3c, L.plain, { e: 5.5, n: 5, seg: 8, rz: -s * .3 });
  m.lathe(0, 1.420, -.010, [[.142, 0], [.150, .016], [.136, .070], [.086, .126], [0, .146]], 26, iron, L.plain, { cf: (q, c, a) => tint(c, .8 + .35 * Math.abs(Math.sin(a * 6))) }); for (let i = 0; i < 3; i++) m.lathe(0, 1.412 - i * .036, -.010, [[.140 + i * .014, .012], [.172 + i * .017, -.024], [.168 + i * .017, -.030], [.136 + i * .014, .004]], 26, i % 2 ? iron : red, L.plain, { cf: (q, c, a) => tint(c, Math.sin(a) > .45 ? .0001 : 1) });
  blob(m, (x, y, z) => Math.max(Math.abs(hyp(x, z * .92) - .104) - .008, Math.abs(y - 1.292) - .048 + Math.abs(x) * .18, .02 - z), { lo: [-.13, 1.22, 0], hi: [.13, 1.36, .15], res: .021, c: (x, y, z) => y > 1.30 && Math.abs(x) < .05 ? dark : tint(red, .85), l: L.plain });
  for (const s of AB) pipe(m, [[s * .035, 1.490, .118], [s * .100, 1.560, .128], [s * .128, 1.665, .095]], t => .016 - t * .0135, gold, L.plain, 8); m.lathe(0, 1.487, .128, [[0, .012], [.026, .009], [.032, 0]], 12, gold, L.plain, { rx: 1.57 }); pipe(m, [[-.10, 1.28, .05], [-.05, 1.225, .10], [.05, 1.225, .10], [.10, 1.28, .05]], .006, C(0xd9402c), L.cloth, 5);
  /* the shield, a small round gate (hung from the left arm), and a short spear */
  m.push(...SHIELD, 0, .58); m.fk = 32; m.lathe(0, 0, 0, [[.545, -.03], [.545, .02], [.50, .035], [0, .035]], 30, 0x7a4a2c, L.plain, { rx: 1.57 }); m.lathe(0, 0, .03, [[.56, -.04], [.565, .01], [.54, .035], [.47, .035], [.46, 0]], 30, gold, L.plain, { rx: 1.57 }); m.lathe(0, 0, -.03, [[0, .001], [.55, 0]], 24, 0x4a2c1c, L.plain, { rx: -1.57 }); for (const x of [-.18, .18]) m.box(x, 0, .042, .055, .90, .02, dark, L.plain); m.lathe(0, 0, .045, [[.14, 0], [.09, .05], [0, .07]], 16, gold, L.plain, { rx: 1.57 }); m.ball(0, 0, .115, .045, .045, .025, 0xffa84a, L.plain, { e: 3.4, n: 5, seg: 10 }); m.pop();
  m.push(...GRIP); m.fk = 31; pipe(m, [[0, -.62, 0], [0, .1, 0], [0, .62, 0]], .0135, 0x5a3a28, L.wood, 6); m.lathe(0, .60, 0, [[.020, -.02], [.034, .05], [.022, .14], [0, .24]], 8, 0xc9d2dc, L.plain, { sz: .45 }); m.lathe(0, .54, 0, [[.030, -.05], [.018, .01], [.014, .05]], 9, red, L.fur); m.pop();
  m.fk = 0; const g = repaint(done(m, { gait: 'guard' }), { stroke: .3 }); g.userData.hold = 'pike'; g.userData.piv = SHIELD; return g;
}
const SHIELD = [-.226, .62, .16];
void front;

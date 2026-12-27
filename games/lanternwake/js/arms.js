/* The weapons: what each one is, how it is modelled, and how it gets into somebody's hand. How it moves is in moves.js, what it does to the dead in brawl.js,
   where it is found and chosen in armory.js. The lantern staff is the first and is always yours. */
import * as THREE from 'three';
import { MB, C, L, tint } from './mb.js';
import { GRIP, HOLD, PIVOT, pipe, fine } from './body.js';
import { rightHand, pivot } from './cast.js';
import { heroGeo } from './look.js';
import { detail } from './sculpt.js';
import { I } from './icons.js';
import { teach, HOLDS } from './moves.js';

/* r: reach. cos: how far round it goes (1 straight ahead, -1 all the way). line: half the width of a thrust. m: how hard each step hits. d: how long each swing takes, hit: when it lands,
   cool: when the next may start. push: how hard it throws. close: how near a lunge takes you, leap: from how far. good: one line on what it is for */
export const ARMS = {
  staff: { n: 'Lantern staff', d: 'Your own. It does everything well, and the third swing goes all the way round.', good: 'Good for anything', at: 'Yours from the first day', c: 0xffa53c, stat: [3, 3, 3] },
  twins: { n: 'Kitchen Twins', d: 'Two cleavers that never cut a radish the same way twice. Very quick, very close.', good: 'Best against one foe. Shields stop it', at: 'The smithy makes them', c: 0xffe2cc, stat: [4, 5, 1],
    r: 1.95, cos: .2, m: [.70, .70, .60], cuts: 3, d: [.24, .24, .44], hit: [.07, .07, .11], cool: [.22, .22, .42], push: [2.5, 2.5, 6], close: 1.05, leap: 5.0 },
  harpoon: { n: 'Patient Harpoon', d: 'It has waited a long time for something big. Goes through everything in a line, then hauls it back.', good: 'Best at arm\'s length, in a corridor', at: 'Beside the Patient Boat, on the far south shore', c: 0x8fe0ff, stat: [3, 3, 5],
    r: 4.1, line: .62, m: [1.12, 1.12, 1.85], d: [.34, .34, .56], hit: [.10, .10, .18], cool: [.40, .40, .68], push: [5, 5, -8], close: 2.7, leap: 5.6 },
  hammer: { n: 'Temple Bell Hammer', d: 'A cracked bell on a long handle. Slow, and nobody stays standing when it rings.', good: 'Best against shields and brutes', at: 'The smithy, once you have seen floor 4', c: 0xffd27a, stat: [5, 1, 3],
    r: 2.55, cos: -.1, m: [2.05, 2.05, 3.15], d: [.60, .60, .84], hit: [.25, .25, .36], cool: [.68, .68, 1.02], push: [9, 9, 13], heavy: 1, close: 1.6, leap: 4.6 },
  fan: { n: 'Storm Fan', d: 'Paper, bamboo and a bad temper. The gust throws the dead into walls and into each other.', good: 'Best when there are too many', at: 'A gift from the town for three stamps', c: 0xbdf0e0, stat: [2, 4, 4],
    r: 4.0, cos: .55, m: [.86, .86, 1.3], d: [.34, .34, .60], hit: [.10, .10, .23], cool: [.36, .36, .72], push: [14, 14, 14], close: 0, leap: 0 },
  bow: { n: 'Firefly Bow', d: 'The arrows light themselves. Three at once when you take your time.', good: 'Best from far away', at: 'In a chest in the Gloamwood', c: 0xffb040, stat: [2, 3, 5],
    r: 11.5, shot: 1, m: [.82, .82, .60], d: [.42, .42, .58], hit: [.16, .16, .25], cool: [.46, .46, .74], push: [4, 4, 6], close: 0, leap: 0 },
  flail: { n: 'Stray Lantern', d: 'It broke its chain and followed somebody home. Drags the dead together, then goes round twice.', good: 'Best for gathering a crowd', at: 'In a chest on floor 3 of the Hollow, or deeper', c: 0xffa050, stat: [3, 2, 4],
    r: 3.35, cos: -.35, m: [1.05, 1.05, .98], cuts: 2, d: [.42, .42, .80], hit: [.13, .13, .20], cool: [.46, .46, .84], push: [-4.6, -4.6, 9], close: 2.1, leap: 5.0 },
  scythe: { n: 'Tide Scythe', d: 'It cuts like water going out, and a little of what it takes comes back to you.', good: 'Best for staying alive in a crowd', at: 'On the farm cart at Tansy Mill', c: 0x7ff0e0, stat: [3, 2, 4],
    r: 3.05, cos: -.15, m: [1.03, 1.03, 1.35], d: [.44, .44, .66], hit: [.14, .14, .22], cool: [.50, .50, .82], push: [5, 5, 9], close: 1.8, leap: 5.0 },
  chime: { n: 'Frost Bell', d: 'One clear note, and the air goes cold. The third ring stops them where they stand.', good: 'Best for slowing everything down', at: 'The first Hollow King carries it', c: 0xbfe8ff, stat: [2, 3, 3],
    r: 2.85, cos: -1, m: [.72, .72, 1.2], d: [.38, .38, .66], hit: [.11, .11, .22], cool: [.43, .43, .80], push: [2, 2, 4], close: 1.5, leap: 4.4 },
};
export const IDS = Object.keys(ARMS); teach(IDS);
export const armN = id => Math.max(0, IDS.indexOf(id)), armAt = n => IDS[n] || 'staff';
/* whatever an old world, or a strange one, holds: the staff is always there and what is in the hand is something you own */
export function mendArms(S) { const o = Array.isArray(S.arms) ? S.arms : []; S.arms = IDS.filter(k => k === 'staff' || o.includes(k)); if (!S.arms.includes(S.arm)) S.arm = 'staff'; }

/* ---- shapes ---- the grip is the origin, they point along +y and their edge looks along +z */
const STEEL = 0x9aa7b6, EDGE = 0xeaf2fc, BRASS = 0xd9a444, RED = 0xb5402c, DARK = 0x3a261c, at = (m, k, f) => { const o = m.fk; m.fk = m.flat ? 0 : k; f(); m.fk = o; };
/* a blade from slices: each [back y, back z, edge y, edge z]. Thick at the back, a ridge, and a bright bevel down to the edge */
function blade(m, cuts, t, c, edge = EDGE, e = .10, glow = .5) {
  const tri = (A, B, D, col, em, side) => { const u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], v = [D[0] - A[0], D[1] - A[1], D[2] - A[2]], n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...n); if (l < 1e-9) return; const f = n[0] * side < 0; const s = f ? -1 / l : 1 / l, id = [A, B, D].map(p => m.vert(...p, n[0] * s, n[1] * s, n[2] * s, p[1] * 3, p[2] * 3, col, L.plain, em)); f ? m.ix.push(id[0], id[2], id[1]) : m.ix.push(id[0], id[1], id[2]); };
  const quad = (A, B, D, E, ...r) => { tri(A, B, D, ...r); tri(A, D, E, ...r); }, S = cuts.map(([y, z, Y, Z]) => { const k = .62; return { b: s => [s * t, y, z], r: s => [s * t * 1.15, y + (Y - y) * k, z + (Z - z) * k], e: [0, Y, Z] }; }), face = C(c), lip = C(edge);
  for (let i = 0; i < S.length - 1; i++) for (const s of [-1, 1]) { const a = S[i], b = S[i + 1]; quad(a.b(s), b.b(s), b.r(s), a.r(s), face, e, s); quad(a.r(s), b.r(s), b.e, a.e, lip, glow, s); quad(a.b(s), b.b(s), [0, b.b(s)[1], b.b(s)[2]], [0, a.b(s)[1], a.b(s)[2]], tint(face, .7), e, s); }
  for (const a of [S[0], S[S.length - 1]]) for (const s of [-1, 1]) { tri(a.b(s), a.r(s), [0, a.b(s)[1], a.b(s)[2]], face, e, s); tri(a.r(s), a.e, [0, a.b(s)[1], a.b(s)[2]], lip, glow, s); }
}
const wrap = (m, y0, y1, r, c, n = 5, lo) => { if (lo) return m.lathe(0, y0, 0, [[r, 0], [r, y1 - y0]], 6, c, L.cloth); for (let i = 0; i < n; i++) { const h = (y1 - y0) / n; m.lathe(0, y0 + i * h, 0, [[r * .9, 0], [r * 1.08, h * .5], [r * .9, h]], 8, c, L.cloth); } };
const arcs = (n, f) => Array.from({ length: n + 1 }, (_, i) => f(i / n));
const ring = (m, x, y, z, r, t, c, seg, e = 0, rx = 0, ry = 0) => { m.push(x, y, z, ry, 1, rx); pipe(m, arcs(seg, k => [Math.cos(k * 6.283) * r, Math.sin(k * 6.283) * r, 0]), t, C(c), L.plain, 5, { e }); m.pop(); };
const tassel = (m, x, y, z, c, s = 1) => { m.ball(x, y, z, .014 * s, .014 * s, .014 * s, BRASS, L.plain, { n: 3, seg: 6 }); m.lathe(x, y - .085 * s, z, [[.017 * s, 0], [.009 * s, .06 * s], [.005 * s, .075 * s]], 7, c, L.cloth); };
const cleaver = (m, lo) => { m.lathe(0, -.075, 0, [[.012, 0], [.019, .008], [.015, .05], [.017, .125], [.012, .135]], lo ? 5 : 9, 0x6a3a26, L.wood); m.lathe(0, .055, 0, [[.020, 0], [.023, .008], [.020, .018]], lo ? 5 : 9, BRASS, L.plain); if (!lo) wrap(m, -.05, .03, .0185, RED, 4); blade(m, [[.068, -.030, .068, .060], [.105, -.036, .090, .138], [.345, -.030, .350, .160], [.372, -.016, .368, .150]], .0085, STEEL); if (!lo) for (const s of [-1, 1]) m.ball(s * .009, .33, .0, .004, .017, .017, 0x2c3440, L.plain, { n: 3, seg: 8 }); };
const SHAPE = {
  twins: (m, lo) => {
    cleaver(m, lo);
    /* the second one sits in the other fist, square to the forearm. When it is shown by itself it leans across the first */
    if (m.flat) { m.push(.02, .10, .06, .3, 1, 1.0); cleaver(m, lo); m.pop(); return; }
    m.push(-2 * GRIP[0], 0, 0, 0, 1, Math.PI / 2, 0); at(m, 37, () => { m.lathe(0, -.075, 0, [[.012, 0], [.019, .008], [.017, .125], [.012, .135]], lo ? 5 : 9, 0x6a3a26, L.wood); m.lathe(0, .055, 0, [[.020, 0], [.023, .008], [.020, .018]], lo ? 5 : 9, BRASS, L.plain); blade(m, [[.068, -.024, .068, .056], [.105, -.028, .090, .130], [.335, -.024, .340, .150], [.360, -.012, .358, .140]], .0085, STEEL); }); m.pop();
  },
  harpoon: (m, lo) => {
    pipe(m, [[0, -.74, 0], [.004, -.1, 0], [-.003, .45, 0], [0, .86, 0]], .0165, C(0x7a5a40), L.wood, lo ? 5 : 8); m.lathe(0, -.78, 0, [[.010, 0], [.022, .02], [.018, .06]], 7, BRASS, L.plain); m.lathe(0, .82, 0, [[.021, 0], [.026, .03], [.018, .14]], lo ? 6 : 10, 0x6f7a86, L.plain);
    for (const s of [-1, 1]) { m.push(0, .93, 0, s > 0 ? 0 : Math.PI); blade(m, [[0, .004, -.055, .100], [.030, .004, -.020, .088], [.090, .004, .075, .050]], .008, STEEL); m.pop(); m.push(0, .93, 0, s > 0 ? 0 : Math.PI); blade(m, [[.09, 0, .085, .050], [.24, 0, .235, .046], [.42, 0, .425, .004]], .013, STEEL); m.pop(); }
    wrap(m, .60, .80, .024, 0xe8d9b0, 7, lo); wrap(m, -.06, .06, .021, 0x2f6f8a, 5, lo); if (!lo) { ring(m, .035, .56, .01, .055, .009, 0xe8d9b0, 12, 0, 0, 1.2); ring(m, .04, .53, -.005, .050, .009, 0xd9c89a, 12, 0, .2, .8); }
    at(m, 32, () => { pipe(m, [[0, .74, .03], [0, .63, .055]], .004, C(0xe8d9b0), L.cloth, 4); m.ball(0, .565, .06, .056, .056, .056, 0x4fc0d8, L.plain, { n: lo ? 4 : 7, seg: lo ? 7 : 12, e: 1.1 }); if (!lo) { ring(m, 0, .565, .06, .058, .0055, 0xe8d9b0, 12); ring(m, 0, .565, .06, .058, .0055, 0xe8d9b0, 12, 0, 0, 1.57); } });
  },
  hammer: (m, lo) => {
    pipe(m, [[0, -.52, 0], [.003, 0, 0], [0, .66, 0]], t => .021 - t * .002, C(0x5a3626), L.wood, lo ? 5 : 8); m.lathe(0, -.56, 0, [[.012, 0], [.028, .02], [.022, .06]], 8, BRASS, L.plain); wrap(m, -.32, -.10, .026, RED, 6, lo); wrap(m, .30, .46, .025, 0xe8d9b0, 5, lo);
    /* the bell lies on its side and its mouth is the face of the hammer */
    m.push(0, .66, -.17, 0, 1, Math.PI / 2); const sg = lo ? 10 : 22, bz = 0x9a7a3c, pat = 0x5f8f7a; m.lathe(0, 0, 0, [[0, -.030], [.030, -.028], [.045, -.010], [.092, .004], [.128, .040], [.140, .11], [.146, .24], [.170, .31], [.186, .355], [.180, .372], [.150, .372]], sg, bz, L.plain, { e: .06, cf: (q, c) => q > .80 ? C(0xe8c060) : q > .42 && q < .50 ? C(0xd9a850) : tint(C(q > .5 ? pat : bz), .92 + .16 * Math.sin(q * 40)) }); m.lathe(0, .10, 0, [[0, .262], [.150, .272]], sg, 0x3a2a1a, L.plain); m.lathe(0, .22, 0, [[0, .10], [.052, .10], [.060, .15], [0, .19]], lo ? 7 : 12, 0xffd890, L.plain, { e: .5 });
    if (!lo) for (let i = 0; i < 8; i++) { const a = i * .785; for (const y of [.075, .20]) m.ball(Math.cos(a) * .141, y, Math.sin(a) * .141, .014, .014, .014, 0xe8c060, L.plain, { n: 3, seg: 6 }); } m.pop();
    m.lathe(0, .52, 0, [[.030, 0], [.040, .02], [.034, .05]], 9, BRASS, L.plain); if (!lo) { ring(m, 0, .66, .0, .158, .013, RED, 18); tassel(m, .165, .60, 0, RED, 1.5); tassel(m, -.165, .60, 0, RED, 1.5); }
  },
  fan: (m, lo) => {
    const n = lo ? 9 : 15, R1 = .56, A = 1.28, seg = [.15, .29, .40, .50, .56], cols = [0xf6ead0, 0x2f8f96, 0xf6ead0, 0xe0533c, BRASS]; m.lathe(0, -.10, 0, [[.012, 0], [.020, .012], [.017, .09], [.024, .115], [.018, .14]], lo ? 5 : 9, 0x4a2c20, L.wood); m.ball(0, .0, 0, .026, .026, .030, BRASS, L.plain, { n: 4, seg: 8 });
    for (const f of [1, -1]) for (let i = 0; i < n * 2; i++) { const a = -A + i / (n * 2) * A * 2, b = -A + (i + 1) / (n * 2) * A * 2, za = i % 2 ? .012 : -.012, zb = -za; let r0 = .13; seg.forEach((r1, k) => { const wave = q => k === 1 || k === 0 ? Math.sin(q * 9) * .022 : 0, P = (q, r, z, w) => [Math.sin(q) * (r + w), Math.cos(q) * (r + w), z * r * 1.6 + f * .0025], w0 = k === 1 || k === 2 ? 1 : 0, w1 = k < 2 ? 1 : 0, pt = [P(a, r0, za, w0 && Math.sin(a * 9) * .022), P(b, r0, zb, w0 && Math.sin(b * 9) * .022), P(b, r1, zb, w1 && wave(b)), P(a, r1, za, w1 && wave(a))]; const nx = (i % 2 ? .35 : -.35) * f, id = pt.map(p => m.vert(...p, nx, 0, f * .94, p[0] * 3, p[1] * 3, C(cols[k]), L.plain, .16)); f > 0 ? m.ix.push(id[0], id[2], id[1], id[0], id[3], id[2]) : m.ix.push(id[0], id[1], id[2], id[0], id[2], id[3]); r0 = r1; }); }
    for (let i = 0; i <= (lo ? 4 : 8); i++) { const a = -A + i / (lo ? 4 : 8) * A * 2, end = i === 0 || i === (lo ? 4 : 8); pipe(m, [[0, 0, .006], [Math.sin(a) * (end ? R1 + .02 : .20), Math.cos(a) * (end ? R1 + .02 : .20), .008]], end ? .011 : .006, C(end ? 0x7a2f22 : 0xd9b070), L.wood, 5); }
    at(m, 32, () => { pipe(m, [[0, -.10, 0], [0, -.17, 0]], .003, C(RED), L.cloth, 4); tassel(m, 0, -.18, 0, RED, 1.4); });
  },
  bow: (m, lo) => {
    const P = arcs(lo ? 14 : 26, t => { const y = (t - .5) * 2, q = Math.abs(y); return [0, y * .66, .055 - q * q * .30 + Math.max(0, q - .80) ** 2 * 3.4]; }); pipe(m, P, t => .0205 - Math.abs(t - .5) * .024, C(0x9a3226), L.plain, lo ? 5 : 8, { cf: t => C(Math.abs(t - .5) > .44 ? BRASS : Math.abs(t - .5) < .09 ? DARK : Math.abs(Math.abs(t - .5) - .26) < .022 ? 0xf0c860 : 0xa83a28) });
    wrap(m, -.07, .07, .024, 0x3f2a4a, 5, lo); const [, ty, tz] = P[P.length - 1]; for (const s of [-1, 1]) { m.ball(0, s * (ty + .012), tz + .01, .030, .034, .030, 0xffd060, L.plain, { n: lo ? 3 : 5, seg: lo ? 6 : 9, e: 3.2 }); if (!lo) { ring(m, 0, s * (ty - .03), tz, .019, .006, BRASS, 8, 0, 1.57); tassel(m, 0, s * .40 - .02, .03, 0xe8b040); } }
    /* the string: its middle belongs to the hand that draws */
    const back = BACK; for (const s of [-1, 1]) { const n0 = m.a.length / 4; pipe(m, [[0, s * (ty - .02), tz - .015], [0, 0, back]], .0038, C(0xfff4d8), L.plain, 4, { e: .6 }); if (!m.flat) for (let i = n0 + 5; i < n0 + 10; i++) m.a[i * 4 + 2] = 32; }
    at(m, 32, () => { m.lathe(0, 0, back, [[.0065, 0], [.0065, .60]], 5, 0xe8d0a0, L.wood, { rx: Math.PI / 2 }); m.ball(0, 0, back + .63, .020, .020, .045, 0xffb040, L.plain, { n: 4, seg: 7, e: 4 }); for (const a of [0, 1.571]) { m.push(0, 0, back + .06, 0, 1, 0, a); m.box(0, 0, 0, .062, .004, .085, 0xfff0d0, L.cloth); m.box(0, 0, .03, .058, .005, .016, 0xe0533c, L.cloth); m.pop(); } });
  },
  flail: (m, lo) => {
    pipe(m, [[0, -.30, 0], [.003, 0, 0], [0, .34, 0]], .0185, C(0x4a2f22), L.wood, lo ? 5 : 8); m.lathe(0, -.335, 0, [[.010, 0], [.026, .018], [.021, .05]], 8, 0x59606c, L.plain); wrap(m, -.16, .06, .0225, 0x6a4a80, 6, lo); m.lathe(0, .32, 0, [[.022, 0], [.029, .02], [.024, .05], [0, .062]], 8, 0x59606c, L.plain); ring(m, 0, .385, 0, .022, .0065, 0x59606c, lo ? 6 : 10);
    at(m, 32, () => {
      for (let i = 0; i < 6; i++) { m.push(0, .355 - i * .047, 0, i % 2 ? 1.571 : 0, [.62, 1, 1]); ring(m, 0, 0, 0, .029, .0072, 0x737b88, lo ? 6 : 10); m.pop(); }
      const y = -.10, sg = lo ? 8 : 12; m.lathe(0, y + .13, 0, [[.105, 0], [.110, .012], [.060, .050], [.020, .062], [.018, .085]], sg, 0x4a505c, L.plain); m.lathe(0, y - .115, 0, [[.0, -.045], [.030, -.030], [.095, 0], [.105, .012], [.098, .024]], sg, 0x4a505c, L.plain); m.lathe(0, y - .092, 0, [[.082, 0], [.098, .06], [.102, .11], [.098, .16], [.082, .222]], sg, 0xffb350, L.plain, { e: 4.2 });
      for (let i = 0; i < 6; i++) { const a = i * 1.047, x = Math.cos(a), z = Math.sin(a); pipe(m, [[x * .096, y + .135, z * .096], [x * .120, y + .02, z * .120], [x * .096, y - .10, z * .096]], .0085, C(0x3c424e), L.plain, 4); if (!lo) m.lathe(x * .116, y + .02, z * .116, [[.013, 0], [0, .055]], 5, STEEL, L.plain, { rz: -Math.PI / 2, ry: -a }); }
    });
  },
  scythe: (m, lo) => {
    pipe(m, [[0, -.78, .02], [0, -.35, -.02], [0, .10, 0], [0, .55, .02], [0, .86, -.015]], t => .019 - t * .003, C(0x6a7a78), L.wood, lo ? 5 : 8); m.lathe(0, -.82, .02, [[.010, 0], [.024, .02], [.019, .055]], 8, BRASS, L.plain); wrap(m, -.10, .10, .0225, 0x2f7f8a, 6, lo); wrap(m, -.46, -.32, .0225, 0x2f7f8a, 5, lo);
    /* a wave about to break */
    const n = lo ? 9 : 18; blade(m, arcs(n, t => { const a = -.42 + t * 2.02, w = .150 * Math.pow(Math.sin(Math.min(1, t * .93 + .07) * Math.PI), .62) * (1 - t * .55) + .004, r = .52, cy = .84 - .50, cz = .20; const y = cy + Math.cos(a) * r * 1.02, z = cz + Math.sin(a) * r * 1.18; return [y, z, y - Math.cos(a) * w, z - Math.sin(a) * w]; }), .012, 0x4aa6ae, 0xd8fff6, .16, .95);
    if (!lo) { for (let i = 0; i < 3; i++) ring(m, 0, .905 - i * .012, -.07 - i * .050, .036 - i * .006, .010, 0xe8fff8, 9, .5, 0, 1.571); for (let i = 0; i < 5; i++) { const a = (i - 2) * .5; m.push(0, .82, .0, 0, 1, -a); m.lathe(0, .0, 0, [[.012, 0], [.020, .055], [0, .085]], 6, 0xf4e2c8, L.plain, { sz: .7 }); m.pop(); } } m.lathe(0, .77, 0, [[.024, 0], [.032, .03], [.026, .07]], 9, BRASS, L.plain);
    at(m, 32, () => { pipe(m, [[0, .74, -.03], [0, .66, -.03]], .0032, C(0x2f7f8a), L.cloth, 4); tassel(m, 0, .65, -.03, 0x2f9fa8, 1.7); });
  },
  chime: (m, lo) => {
    pipe(m, [[0, -.22, 0], [.004, .0, 0], [0, .22, 0]], .0155, C(0xe8e4ee), L.wood, lo ? 5 : 8); m.lathe(0, -.255, 0, [[0, 0], [.018, .018], [.012, .045]], 7, 0x9fc8f0, L.plain, { e: .6 }); wrap(m, -.10, .06, .0195, 0x4a5f9a, 5, lo); m.lathe(0, .20, 0, [[.018, 0], [.026, .018], [.018, .04]], 8, 0xc8d4e8, L.plain);
    /* a crooked hoop, like a new moon, with the bell hung in its mouth */
    pipe(m, arcs(lo ? 10 : 20, t => { const a = -1.35 - t * 4.5; return [0, .425 + Math.sin(a) * .200, Math.cos(a) * .200]; }), t => .0185 - Math.abs(t - .45) * .022, C(0xdce6f6), L.plain, lo ? 5 : 7, { e: .22 }); for (let i = 0; i < (lo ? 3 : 7); i++) { const a = -2.0 - i * .52; m.push(0, .425 + Math.sin(a) * .205, Math.cos(a) * .205, 0, 1, Math.PI / 2 - a); m.lathe(0, 0, 0, [[.016, 0], [.009, .05 + (i % 2) * .035], [0, .085 + (i % 2) * .05]], 5, 0xbfe6ff, L.plain, { e: .9 }); m.pop(); }
    at(m, 32, () => { pipe(m, [[0, .625, 0], [0, .555, 0]], .004, C(0xf0f4ff), L.plain, 4); m.lathe(0, .375, 0, [[.112, 0], [.104, .012], [.078, .055], [.066, .115], [.052, .155], [.022, .178], [0, .182]], lo ? 8 : 16, 0x8fd0ff, L.plain, { e: 1.35, cf: q => C(q < .12 ? 0xffffff : q > .5 && q < .58 ? 0xf0faff : 0x86c8f8) }); m.lathe(0, .376, 0, [[0, .05], [.100, .004]], lo ? 8 : 16, 0x3f7fc0, L.plain, { e: .5 }); m.ball(0, .355, 0, .028, .032, .028, 0xf4fbff, L.plain, { n: 4, seg: 8, e: 2 }); });
  },
};
/* where the string rests, and where chains and tassels hang from */
const BACK = -.150;
const HANG = { staff: PIVOT.staff, twins: [0, .1, 0], harpoon: [0, .74, .03], hammer: [0, .6, 0], fan: [0, -.10, 0], bow: [0, 0, BACK], flail: [0, .385, 0], scythe: [0, .74, -.03], chime: [0, .625, 0] };
const kept = {};
/* flat: standing by itself in the world and not in a hand */
export function armGeo(id, lo = false, flat = false) { return kept[id + lo + flat] ??= (() => { const m = new MB(600 + armN(id)); m.flat = flat; if (!flat) { m.push(...GRIP); m.fk = 31; } if (id === 'staff') HOLD.staff(m, fine({ res: .03, far: lo })); else SHAPE[id](m, lo); if (!flat) m.pop(); else for (let i = 2; i < m.a.length; i += 4) m.a[i] = 0; const g = m.geo(); return flat ? g : rightHand(g); })(); }

/* ---- a body and a weapon as one model ---- the body is kept, so another weapon is only a matter of joining lists */
/* tools for work: no weapons, but carried in the same hand */
const haft = (m, lo) => { pipe(m, [[0, -.44, .01], [0, -.30, -.012], [0, .05, .004], [0, .34, -.004], [0, .52, 0]], t => .0215 - t * .004, C(0x8a5c38), L.wood, lo ? 5 : 8); m.lathe(0, -.475, .012, [[.014, 0], [.028, .018], [.021, .05]], 8, 0x6a4028, L.wood); wrap(m, -.12, .07, .0245, 0xb23a34, 6, lo); };
export const ROD = [1.34, .125];
export const WORK = {
  axe: (m, lo) => { haft(m, lo); /* a broad bearded head with a bright edge */ blade(m, arcs(lo ? 5 : 10, t => { const a = (t - .5) * 1.25; return [.445 + Math.sin(a) * .155 - .02, .215 + Math.cos(a) * .035, .445 + (t - .5) * .085, .02]; }), .021, 0x6f7d92, 0xf2f6fa, .3, .3); m.box(0, .405, -.022, .05, .08, .085, 0x566278, L.plain); m.lathe(0, .50, 0, [[.020, 0], [.024, .012], [.010, .03]], 7, 0xd9a850, L.plain); },
  /* cork, a long bamboo that gives towards the tip, rings for the line and a small reel */
  rod: (m, lo) => { pipe(m, [[0, -.36, -.01], [0, 0, 0], [0, .50, .012], [0, 1.00, .055], [0, ...ROD]], t => .0150 - t * .0115, C(0xb98a4a), L.wood, lo ? 5 : 8); wrap(m, -.30, -.08, .0200, 0x8a4a2c, 6, lo); wrap(m, .10, .22, .0165, 0xb23a34, 4, lo); m.lathe(0, -.385, -.01, [[0, 0], [.021, .010], [.016, .035]], 8, BRASS, L.plain); if (!lo) for (const [y, z, r] of [[.46, .022, .016], [.80, .050, .013], [1.10, .082, .010]]) ring(m, 0, y, z + .008, r, .0028, BRASS, 8, .1, 1.571); m.push(0, .05, .045, 0, 1, 0, Math.PI / 2); m.lathe(0, -.028, 0, [[0, 0], [.040, .003], [.040, .010], [.024, .014], [.024, .042], [.040, .046], [.040, .053], [0, .056]], lo ? 8 : 14, 0x59606c, L.plain); m.pop(); },
  pick: (m, lo) => { haft(m, lo); for (const s of [-1, 1]) pipe(m, [[0, .455, 0], [0, .47, s * .13], [0, .425, s * .27], [0, .35, s * .36]], t => .030 - t * .025, C(0x74839a), L.plain, lo ? 5 : 8); m.box(0, .415, -.032, .062, .08, .064, 0x566278, L.plain); },
};
for (const k in WORK) { SHAPE[k] = WORK[k]; HANG[k] = [0, .4, 0]; }
const val = (a, i, j) => a.getComponent(i, j);
export function join(a, b) {
  const g = new THREE.BufferGeometry(), n = a.attributes.position.count, k = b.attributes.position.count;
  for (const q in a.attributes) { const A = a.attributes[q], B = b.attributes[q], s = A.itemSize, o = new A.array.constructor((n + k) * s); if (A.isInterleavedBufferAttribute || !B) continue; o.set(A.array.subarray(0, n * s)); if (B.array.constructor === A.array.constructor && B.normalized === A.normalized) o.set(B.array, n * s); const t = new THREE.BufferAttribute(o, s, A.normalized); if (B.array.constructor !== A.array.constructor || B.normalized !== A.normalized) for (let i = 0; i < k; i++) for (let j = 0; j < s; j++) t.setComponent(n + i, j, val(B, i, j)); g.setAttribute(q, t); }
  const x = a.index.array, y = b.index.array, ix = new (n + k > 65535 ? Uint32Array : Uint16Array)(x.length + y.length); ix.set(x); for (let i = 0; i < y.length; i++) ix[x.length + i] = y[i] + n; g.setIndex(new THREE.BufferAttribute(ix, 1)); g.boundingSphere = a.boundingSphere; return g;
}
const bodies = new Map();
function bodyOf(look, res) { const key = JSON.stringify(look) + res + detail.k; let b = bodies.get(key); if (b) bodies.delete(key); else b = { g: heroGeo(look, res, 'fist'), lods: null }; bodies.set(key, b); if (bodies.size > 4) bodies.delete(bodies.keys().next().value); return b; }
/* somebody as they look, with a weapon in hand */
export function armed(look, id = 'staff', res = .026) {
  const b = bodyOf(look, res), g = join(b.g, armGeo(id)), p = HANG[id];
  g.userData = { ...b.g.userData, mid: undefined, hold: WORK[id] ? 'staff' : id, piv: pivot(p), copies: small => { b.lods ??= (() => { const a = b.g.userData.mid(); return [a, small(a, .046)]; })(); return b.lods.map(q => join(q, armGeo(id, true))); } }; return g;
}
void HOLDS;

/* ---- pictures ---- */
const K = '#2a1712', pic = b => `<svg viewBox="0 0 32 32" aria-hidden="true"><g stroke="${K}" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round">${b}</g></svg>`;
Object.assign(I, {
  twins: pic('<path d="m5 28-2-3 7-6 2 3z" fill="#9a5434"/><path d="M9 19 20 4l7 5-13 14z" fill="#dfe6ee"/><path d="m14 23 13-14 1 2-12 14z" fill="#fff"/><circle cx="21" cy="8.500" r="1.200" fill="#2a1712" stroke="none"/><path d="m27 29 2-3-7-5-2 3z" fill="#9a5434"/><path d="M22 20 12 9 6 14l11 10z" fill="#c3cdd8"/><path d="m17 24-11-10-1 3 10 9z" fill="#fff"/>'),
  harpoon: pic('<path d="m4 29-1.500-1.500L20 9l3 3z" fill="#8a6446"/><path d="M29 2 26 13l-3-1-1 3-4-1 1-4 3-1-1-3z" fill="#dfe6ee"/><path d="M29 2 21 11" fill="none"/><path d="m14 14 4 4M12 16l4 4" stroke="#e8d9b0" stroke-width="2.200"/><circle cx="21" cy="24" r="4" fill="#5ac8e0"/><path d="M17 24h8M17 18l3 3" fill="none"/>'),
  hammer: pic('<path d="m5 30-2-2L17 13l3 3z" fill="#8a5434"/><path d="M12 8c2-5 6-6 9-5l7 8c1 4-1 7-5 9l-2 2L10 10z" fill="#6f9a84"/><path d="M8 11 20 24l3-2L11 8z" fill="#f0c860"/><path d="m16 5 9 10" stroke="#d9a850" fill="none" stroke-width="2"/>'),
  fan: pic('<path d="M16 28 2 13C8 2 24 2 30 13z" fill="#f6ead0"/><path d="M2 13C8 2 24 2 30 13l-3 3C22 8 10 8 5 16z" fill="#e0533c"/><path d="M8 19c4-5 12-5 16 0l-2.500 3c-3-3-8-3-11 0z" fill="#2f8f96" stroke="none"/><path d="M16 28 7 7.500M16 28l0-23M16 28l9-20.500" fill="none" stroke-width="1"/><path d="M16 26v5" stroke="#7a2f22" stroke-width="3"/>'),
  bow: pic('<path d="M9 2c14 3 14 25 0 28l0-3c9-4 9-18 0-22z" fill="#b8402c"/><path d="M9 3 5 16l4 13" fill="none" stroke="#fff4d8"/><path d="M4 16h20" stroke="#e8d0a0" stroke-width="2.400"/><path d="M4 16h20" stroke-width=".8"/><path d="m31 16-8-3.500v7z" fill="#ffb040"/><circle cx="9" cy="3" r="2" fill="#ffd860"/><circle cx="9" cy="29" r="2" fill="#ffd860"/>'),
  flail: pic('<path d="m4 30-2-2L13 16l3 3z" fill="#7a4e36"/><path d="M15 16c1-5 0-9 3-11s6 0 5 4" fill="none" stroke-width="3.400"/><path d="M15 16c1-5 0-9 3-11s6 0 5 4" fill="none" stroke="#a8b0bc" stroke-width="1.600" stroke-dasharray="2.200 2"/><path d="M18 13h9l3 5-2 8h-11l-2-8z" fill="#ffb350"/><path d="M17 13h11l-2-3h-7zM17 26h11l-3 3h-5z" fill="#59606c"/><path d="M22.500 13v13" fill="none"/>'),
  scythe: pic('<path d="m9 31-2-1L20 6l3 1.500z" fill="#7a8c88"/><path d="M23 7C16 1 6 2 1 12c6-4 13-4 20 0z" fill="#4aa6ae"/><path d="M1 12c6-4 13-4 20 0l.800-1.800C15 6 7 6.500 1 12z" fill="#e4fff8" stroke-width="1"/><path d="M22 6q5-4 7 0t-4 4" fill="none" stroke="#e8fff8" stroke-width="2"/>'),
  chime: pic('<path d="m6 30-2-2 8-9 2 2z" fill="#e8e4ee"/><path d="M12 20C5 11 12 2 21 3c6 1 9 6 8 11" fill="none" stroke-width="4.400"/><path d="M12 20C5 11 12 2 21 3c6 1 9 6 8 11" fill="none" stroke="#dce6f6" stroke-width="2"/><path d="M20 7c4 0 4 9 7 13H13c3-4 3-13 7-13z" fill="#8fd0ff"/><circle cx="20" cy="22" r="2.200" fill="#f4fbff"/><path d="M18 10q-1 4-2 6" stroke="#fff" fill="none"/>'),
});

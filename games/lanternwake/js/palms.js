/* Your own two hands, seen from the inside. One hand is carved once, flat and open, and every frame that asks for it the fingers are bent at their joints:
   three to a finger, two and a turn to the thumb. A grip is a list of angles. What is held says where the hand must be, and the arm follows from the shoulder.
   The left hand is the right one turned over, but it never does quite the same. Nothing here is made anew from frame to frame. */
import * as THREE from 'three';
import { PAL, pair, mixp, tone, nz, clamp, lerp, ss, min, max, sin, cos, abs, sqrt, PI, carve, smin, cap, ell } from './brush.js';
import { Ink, lay, dyed } from './cast.js';
import { FUR } from './body.js';
import { MB, L, C } from './mb.js';
import { ladle, sticks } from './kitchenware.js';

/* ---- the open hand ---- right, knuckles up, fingers away from you (-z), thumb to the left. Knuckle, how far it leans out, three lengths, thickness */
const DIG = [[-.0290, .0030, -.084, -.15, .041, .026, .022, .0098], [-.0098, .0062, -.089, -.045, .045, .029, .023, .0101], [.0100, .0044, -.086, .065, .042, .027, .022, .0096], [.0278, -.0010, -.078, .19, .033, .021, .019, .0084], [-.0200, -.0090, -.018, 0, .044, .032, .027, .0140]];
const norm = v => { const l = Math.hypot(...v); return v.map(x => x / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const DIR = DIG.map((d, i) => i < 4 ? norm([sin(d[3]), -.03, -cos(d[3])]) : norm([-.66, -.14, -.74])), AXIS = DIR.map((d, i) => norm(cross(d, i < 4 ? [0, -1, 0] : [.80, -.58, -.12])));
const J = DIG.map((d, i) => { const a = [[d[0], d[1], d[2]]]; for (let k = 0; k < 3; k++) a.push(a[k].map((v, n) => v + DIR[i][n] * d[4 + k])); return a; });
const chain = (i, x, y, z) => { const r = DIG[i][7], a = J[i], t = i > 3; return min(cap(x, y, z, a[0], a[1], r * (t ? 1.06 : 1.02), r * (t ? .88 : .96)), cap(x, y, z, a[1], a[2], r * (t ? .88 : .96), r * (t ? .84 : .88)), cap(x, y, z, a[2], a[3].map((v, n) => v - DIR[i][n] * r * .7), r * (t ? .86 : .88), r * (t ? .68 : .74))); };
const palmOf = (x, y, z) => { let d = 9; for (let i = 0; i < 4; i++) d = smin(d, cap(x, y, z, [DIG[i][0] * .52, -.002, -.014], [DIG[i][0], DIG[i][1] - .004, DIG[i][2] + .004], .0150, .0122), .014); d = smin(d, ell(x + .021, y + .011, z + .040, .017, .0135, .029), .012); d = smin(d, ell(x - .021, y + .010, z + .034, .013, .0125, .030), .012); return smin(d, cap(x, y * 1.22, z, [0, -.001, -.010], [0, -.001, .080], .0245, .0225), .016); };
const whole = (x, y, z) => { let f = 9; for (let i = 0; i < 4; i++) f = min(f, chain(i, x, y, z)); return smin(smin(palmOf(x, y, z), f, .007), chain(4, x, y, z), .010); };

/* how far each joint is bent: index, middle, ring, little (three joints and how far apart), then the thumb (root, turned under, two joints).
   g: where in the hand the thing lies; a: which way in the hand it runs, or which way the hand looks; s: what else must line up */
const X = [-1, 0, 0], UP = [0, 1, 0], FW = [0, 0, -1], BACK = [0, 0, 1];
export const GRIP = {
  rest: { f: [.42, .52, .30, .0, .55, .62, .36, .0, .66, .72, .42, -.02, .74, .74, .44, -.08], t: [.10, .30, .22, .20], g: [0, 0, 0], a: FW, s: UP },
  lax: { f: [.30, .40, .22, .0, .46, .56, .30, .0, .62, .66, .38, -.02, .66, .60, .40, -.05], t: [.02, .22, .18, .30], g: [0, 0, 0], a: FW, s: UP },
  rod: { f: [1.02, 1.42, .80, -.10, 1.12, 1.46, .84, .0, 1.16, 1.46, .84, .02, 1.18, 1.40, .80, .10], t: [.46, .86, .52, .46], g: [.002, -.0275, -.0850], a: X, s: BACK },
  thick: { f: [.72, 1.02, .56, -.06, .78, 1.06, .60, .0, .84, 1.08, .60, .03, .92, 1.08, .60, .10], t: [.22, .92, .30, .34], g: [.0, -.0420, -.0860], a: X, s: BACK },
  sticks: { f: [.62, .66, .28, -.02, .74, .72, .36, .0, 1.00, 1.05, .55, .04, 1.12, 1.20, .60, .10], t: [.34, .74, .36, .26], g: [-.0220, -.0400, -.1150], a: norm([-.10, .62, .78]), s: BACK },
  pinch: { f: [.86, .60, .30, .0, .92, .66, .34, .02, .84, .72, .40, .04, .70, .70, .40, .06], t: [.42, .86, .28, .22], g: [-.0170, -.0560, -.1080], a: FW, s: UP },
  tray: { f: [.08, .12, .08, -.02, .09, .14, .10, .0, .12, .16, .10, .02, .18, .18, .10, .04], t: [.26, 1.02, .16, .10], g: [-.012, -.0300, -.082], a: UP, s: FW },
  cup: { f: [.48, .46, .26, .02, .54, .50, .28, .0, .58, .52, .30, .0, .62, .52, .30, -.02], t: [.10, .74, .16, .16], g: [-.006, -.0720, -.0820], a: UP, s: FW },
  flat: { f: [.08, .16, .10, .02, .10, .18, .12, .0, .14, .20, .14, .0, .20, .24, .16, .02], t: [-.06, .16, .10, .12], g: [0, -.018, -.095], a: UP, s: FW },
};
for (const k in GRIP) GRIP[k].k = k;

/* ---- made once for each look ---- */
const R3 = 13; /* what is kept of every point: place, normal, finger, three weights */
function carved(l) {
  const beast = l.kind !== 'person', F = FUR[l.kind], P = new Ink(1), sk = beast ? dyed(l.fur || (l.kind === 'tanuki' || l.kind === 'fox' ? F[2] : F[0])) : dyed(l.skin ?? 0xf4c9a2), hot = beast ? tone(sk, .86) : mixp(sk, pair('#f08a68', '#b05a48'), .45), nail = beast ? tone(sk, .55) : mixp(sk, pair('#ffe6d6', '#d99a86'), .62); P.fx = [0, 0, 1.1, .1];
  /* shaded skin near a lamp is red, not plum */ const warm = p => beast ? p : [[p[0][0], p[0][1] * .82, p[0][2] * .80], [p[0][0] * .77, p[0][1] * .56, p[0][2] * .50]];
  carve(P, whole, [-.108, -.052, -.206], [.066, .034, .084], .0040, (x, y, z) => { let c = sk; for (let i = 0; i < 5; i++) { const a = J[i], D = DIR[i], t = (x - a[0][0]) * D[0] + (y - a[0][1]) * D[1] + (z - a[0][2]) * D[2], len = DIG[i][4] + DIG[i][5] + DIG[i][6]; if (chain(i, x, y, z) > .003 || t < -.006) continue; const up = i < 4 ? y - (a[0][1] + D[1] * t) : ((x - a[0][0] - D[0] * t) * -.42 + (y - a[0][1] - D[1] * t) * .90 + (z - a[0][2] - D[2] * t) * .1), sd = i < 4 ? hypot2(x - a[0][0] - D[0] * t, z - a[0][2] - D[2] * t) : abs((x - a[0][0] - D[0] * t) * .74 + (z - a[0][2] - D[2] * t) * -.66), r = DIG[i][7]; c = mixp(c, hot, .55 * ss(len - .030, len, t) + (up > 0 ? .42 * max(...[0, DIG[i][4], DIG[i][4] + DIG[i][5]].map(q => ss(.009, .001, abs(t - q)))) : 0)); if (up > r * .42 && t > len - .0185 && t < len - .0045 && sd < r * .60) c = nail; } return warm(c); });
  const m = new MB(44); lay(m, P, 0); const n = m.p.length / 3, rig = new Float32Array(n * R3);
  for (let i = 0; i < n; i++) { const x = m.p[i * 3], y = m.p[i * 3 + 1], z = m.p[i * 3 + 2]; let b = -1, bd = 9; for (let k = 0; k < 5; k++) { const d = chain(k, x, y, z) - (k > 3 ? .0015 : 0); if (d < bd) { bd = d; b = k; } } const D = DIR[b], a = J[b][0], t = (x - a[0]) * D[0] + (y - a[1]) * D[1] + (z - a[2]) * D[2], q = DIG[b], th = b > 3, near = ss(th ? .016 : .011, .0015, bd), o = i * R3; rig.set([x, y, z, m.n[i * 3], m.n[i * 3 + 1], m.n[i * 3 + 2], b, near * ss(th ? -.010 : -.013, th ? .020 : .011, t), ss(q[4] - .010, q[4] + .010, t), ss(q[4] + q[5] - .009, q[4] + q[5] + .009, t)], o); }
  /* the wrap round the wrist, as the traveller wears it */ const W = new Ink(1), wr = beast ? sk : PAL.cloth; W.fx = [0, 0, 1, .1]; W.tube([[0, -.001, .020, .0262], [0, -.001, .036, .0288], [0, -.002, .062, .0290]], (u, v) => tone(wr, .92 + .16 * sin(v * 26 + sin(u * 6.28) * 1.2)), { nu: 18, nv: 10, cap: false }); lay(m, W, 0, { two: 1 });
  const all = m.p.length / 3, out = new Float32Array(all * R3); out.set(rig); for (let i = n; i < all; i++) out.set([m.p[i * 3], m.p[i * 3 + 1], m.p[i * 3 + 2], m.n[i * 3], m.n[i * 3 + 1], m.n[i * 3 + 2], 0, 0, 0, 0], i * R3); return { m, rig: out, n: all };
}
const hypot2 = (a, b) => sqrt(a * a + b * b);
/* the sleeve: white, open and wide at the hand with the dark of the lining inside, gold round the edge, folds that gather in the crook of the elbow,
   and the edge of the cloak where the upper arm goes under it. Laid out straight along z; the arm bends it */
const HS = 1.13, WR = .058, FORE = .25, LONG = .66;
function sleeve(l, side) {
  const m = new MB(45), P = new Ink(1), white = l.coat || (l.kind === 'person' && (l.sleeve || 'wide') === 'wide' ? 0xf3e6cd : l.robe), c = dyed(white), tr = dyed(l.trim || 0xf0c050), sd = side * 1.7, cape = l.cape ? dyed(l.cape) : null, end = cape ? .47 : LONG, T = 6.28318, el = WR + FORE;
  const R = (a, z) => { const near = ss(.13, .0, abs(z - el)); return lerp(.0690, .0525, ss(.036, .115, z)) + .016 * ss(.13, el + .05, z) + .014 * ss(el, LONG, z) + .0046 * sin(a * 3 + z * 17 + sd) * ss(.05, .12, z) + (.0022 + .0058 * near) * sin(z * 92 + 1.7 * sin(a + sd)) * ss(.09, .16, z) * (.65 + .35 * sin(a * 2 + sd)); };
  const at = (a, z, d = 0) => { const q = R(a, z) + d; return [cos(a) * q, sin(a) * q * .95 - .010 * ss(.12, .04, z), z + .010 * sin(a + sd) * ss(.11, .04, z) - .012 * min(0, sin(a)) * ss(.11, .04, z)]; };
  P.fx = [0, 0, 1, .15]; P.sheet(28, 30, (u, v) => at(u * T, .040 + v * (end - .040)), (u, v) => { const a = u * T, z = .040 + v * (end - .040), f = sin(z * 92 + 1.7 * sin(a + sd) - .8); return tone(c, 1 - (.05 + .13 * ss(.13, .02, abs(z - el))) * ss(.1, .9, -f) * ss(.09, .16, z)); }, { flip: true });
  P.sheet(28, 2, (u, v) => at(u * T, .035 + v * .013, .0016), tr, { flip: true });
  /* the lining, dark, narrowing to the wrist */ const dark = pair('#5a4152', '#33263c'); P.fx = [0, 0, .5, 0]; P.sheet(28, 4, (u, v) => { const a = u * T, o = at(a, .037), k = v * v * .4 + v * .6; return [lerp(o[0] * .965, cos(a) * .034, k), lerp(o[1] * .965, sin(a) * .034, k), lerp(o[2], .125, k)]; }, dark);
  /* folds drawn with the brush: thick in the middle, gone at the ends */ P.fx = [0, 0, 1, .1]; const ln = mixp(c, pair('#c99a80', '#8a6a72'), .62); for (const [z0, a0, len, sl, w] of [[.128, 1.2, 1.1, .022, .0034], [el - .062, 1.9, 1.5, .030, .0044], [el - .026, .6, 1.2, -.026, .0040], [el - .006, 2.5, 1.4, .020, .0046], [el - .04, 4.4, 1.2, .02, .004]]) P.sheet(12, 2, (u, v) => { const a = a0 + sd * .2 + (u - .5) * len; return at(a, z0 + sl * (u - .5) + .012 * sin(u * PI) + (v - .5) * w * sin(u * PI) * 1.6, .0016); }, ln, { flip: true });
  if (cape) { const hem = (a, v) => { const z0 = el + .080 + .020 * sin(a * 2 + sd) + .012 * sin(a * 3 - sd); return z0 + v * (LONG - z0); }, C1 = (a, z, d) => { const q = .087 + .024 * ss(el, LONG, z) + .008 * sin(a * 4 + sd) + d; return [cos(a) * q, sin(a) * q, z]; }, ed = dyed(l.capeTrim || l.trim || 0xf0c050); P.sheet(28, 10, (u, v) => C1(u * T, hem(u * T, v), 0), (u, v) => tone(cape, 1 - .22 * ss(.1, .8, -sin(u * T * 4 + sd - .7))), { flip: true }); P.sheet(28, 2, (u, v) => C1(u * T, hem(u * T, 0) + v * .011, .0018), ed, { flip: true }); }
  lay(m, P, 0, { two: 1 }); return m;
}
/* tools that are taken up for one moment of the work. The working end at the origin, the handle up the x-y slope, as with the ladle */
const made = {}, tool = (k, f) => made[k] ??= (() => { const m = new MB(97); f(m); return m.geo(); })();
export const TOOL = {
  ladle: { geo: ladle, h: [.203, .218, 0], u: norm([.12, .165, 0]), grip: 'rod' },
  sticks: { geo: sticks, h: [.205, .258, 0], u: norm([.14, .195, 0]), grip: 'sticks' },
  turner: { geo: () => tool('turner', m => { m.push(.018, .004, 0, 0, 1, 0, .12); m.box(0, 0, 0, .085, .0035, .082, C(0x9aa2aa), L.plain, { k: 20 }); m.pop(); m.tube([[.055, .012, 0], [.085, .045, 0], [.13, .115, 0]], .0048, 0x8a929a, L.plain, 7, { k: 20 }); m.tube([[.125, .108, 0], [.18, .195, 0], [.235, .28, 0]], t => .0105 + sin(t * 3.1) * .002, 0x7a4a2c, L.wood, 9); }), h: [.190, .211, 0], u: norm([.055, .085, 0]), grip: 'rod' },
  whisk: { geo: () => tool('whisk', m => { for (let i = 0; i < 7; i++) { const a = i / 7 * PI, x = cos(a), z = sin(a); m.push(0, 0, 0, 0, 1, 0, -.62); m.tube([[x * .006, .115, z * .006], [x * .030, .055, z * .030], [x * .016, .006, z * .016], [0, 0, 0], [-x * .016, .006, -z * .016], [-x * .030, .055, -z * .030], [-x * .006, .115, -z * .006]], .0014, 0xe0c080, L.wood, 5); m.pop(); } m.push(0, 0, 0, 0, 1, 0, -.62); m.tube([[0, .108, 0], [0, .17, 0], [0, .26, 0]], t => .0125 - t * .002, 0xb98a55, L.wood, 9); m.lathe(0, .108, 0, [[.0135, 0], [.0145, .006], [.0135, .012]], 12, 0xb5402c, L.cloth); m.pop(); }), h: [sin(.62) * .190, cos(.62) * .190, 0], u: [sin(.62), cos(.62), 0], grip: 'rod' },
  knife: { geo: () => tool('knife', m => { const n = 14, top = [], c = C(0xdfe6ec), d = C(0x9aa6b2); for (const s of [-1, 1]) { top.length = 0; for (let i = 0; i <= n; i++) { const t = i / n, x = .19 * (1 - t) - .03, w = .046 * sqrt(max(0, 1 - Math.pow(t, 3.2))); top.push([m.vert(x, .046, s * .0016, 0, 0, s, 0, 0, d, L.plain, 0, 20), m.vert(x, .046 - w * .6, s * .0016, 0, 0, s, 0, 0, d, L.plain, 0, 20), m.vert(x, .046 - w, 0, 0, -.6, s * .8, 0, 0, c, L.plain, 0, 20)]); } for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) { const a = top[i][j], b = top[i + 1][j], e = top[i][j + 1], f = top[i + 1][j + 1]; s > 0 ? m.ix.push(a, b, e, b, f, e) : m.ix.push(a, e, b, b, e, f); } } m.tube([[.155, .036, 0], [.20, .036, 0], [.285, .032, 0]], t => .0115 + sin(t * 3.1) * .0025, 0x6a2f20, L.wood, 10); m.lathe(.158, .036, 0, [[.0128, -.006], [.0128, .010]], 12, 0xd9a03c, L.plain, { k: 20, rz: -1.5708 }); }), h: [.222, .035, 0], u: [-1, .02, 0], grip: 'rod' },
  pin: { geo: () => tool('pin', m => { m.tube([[-.13, .024, 0], [0, .024, 0], [.13, .024, 0]], .024, 0xc8965a, L.wood, 14); for (const s of [-1, 1]) m.tube([[s * .125, .024, 0], [s * .16, .024, 0], [s * .215, .024, 0]], t => .0105 + sin(t * 3.1) * .003, 0x8a5a34, L.wood, 9); }), h: [.170, .024, 0], u: [-1, 0, 0], grip: 'rod', two: 1 },
};

/* ---- bending ---- */
const A9 = new Float32Array(6);
function turn(o, ax, c, w) { /* the point and its normal, w radians about an axis through c */ const S = sin(w), K = cos(w), k = 1 - K, x = ax[0], y = ax[1], z = ax[2]; for (let e = 0; e < 2; e++) { const q = e * 3, ox = e ? 0 : c[0], oy = e ? 0 : c[1], oz = e ? 0 : c[2], a = o[q] - ox, b = o[q + 1] - oy, d = o[q + 2] - oz, h = (a * x + b * y + d * z) * k; o[q] = a * K + (y * d - z * b) * S + x * h + ox; o[q + 1] = b * K + (z * a - x * d) * S + y * h + oy; o[q + 2] = d * K + (x * b - y * a) * S + z * h + oz; } }
const YA = [0, 1, 0], ZA = [0, 0, 1];
function bend(H) {
  const { rig, n, pos, nor, now, side } = H, o = A9; for (let i = 0; i < n; i++) { const r = i * R3, b = rig[r + 6], w1 = rig[r + 7], j = i * 3; for (let k = 0; k < 6; k++) o[k] = rig[r + k];
    if (w1 > .001) { const q = J[b], ax = AXIS[b]; if (b < 4) { const f = b * 4; if (rig[r + 9] > 0) turn(o, ax, q[2], now[f + 2] * rig[r + 9]); if (rig[r + 8] > 0) turn(o, ax, q[1], now[f + 1] * rig[r + 8]); turn(o, ax, q[0], now[f] * w1); /* a closed hand brings its fingers together */ turn(o, YA, q[0], (now[f + 3] + DIG[b][3] * .85 * clamp(now[f] * .9)) * w1); }
      else { if (rig[r + 9] > 0) turn(o, ax, q[2], now[19] * rig[r + 9]); if (rig[r + 8] > 0) turn(o, ax, q[1], now[18] * rig[r + 8]); turn(o, ax, q[0], now[16] * w1); turn(o, ZA, q[0], now[17] * w1); } }
    pos[j] = o[0] * side * HS; pos[j + 1] = o[1] * HS; pos[j + 2] = o[2] * HS; nor[j] = o[3] * side; nor[j + 1] = o[4]; nor[j + 2] = o[5]; }
  H.g.attributes.position.needsUpdate = H.g.attributes.normal.needsUpdate = true;
}
const mirrored = m => { for (let i = 0; i < m.ix.length; i += 3) { const a = m.ix[i]; m.ix[i] = m.ix[i + 1]; m.ix[i + 1] = a; } };

const V = () => new THREE.Vector3(), M = () => new THREE.Matrix4(), Q = () => new THREE.Quaternion();
const v0 = V(), v1 = V(), v2 = V(), v3 = V(), e1 = V(), e2 = V(), e3 = V(), m0 = M(), m1 = M(), q0 = Q(), q1 = Q(), NIL = Q();
/* from the room to the eye */
export const INV = M(), CW = M();
/* the height of whatever lies under an arm at x z, so that a sleeve lies on the bench and not in it. The room sets it */
export const FLOOR = { at: null, z: -4.24 };
const RN = 34, RG = new Float32Array(RN * 12), dh = V(), df = V(), du = V(), K1 = V(), SH = V(), EL = V(), po = V(), uA = V(), uB = V(), uC = V();
class Hand {
  constructor(side, mesh) { this.side = side; this.root = new THREE.Group(); this.skin = mesh(new THREE.BufferGeometry(), 0, 0, 0, false); this.arm = mesh(new THREE.BufferGeometry(), 0, 0, 0, false); this.skin.frustumCulled = this.arm.frustumCulled = false; this.root.add(this.skin, this.arm); this.p = V(); this.q = Q(); this.gp = V(); this.gq = Q(); this.dp = V(); this.dq = Q(); this.key = ''; this.now = new Float32Array(20); this.want = GRIP.rest; this.was = 99; this.world = V(); this.u = V(); this.s = V(); this.hasS = false; this.job = null; this.tone = 1; }
  dress(l) {
    const c = carved(l), m = c.m; if (this.side < 0) mirrored(m); this.g?.dispose(); this.g = m.geo(); this.g.attributes.position.setUsage(THREE.DynamicDrawUsage); this.g.attributes.normal.setUsage(THREE.DynamicDrawUsage); this.skin.geometry = this.g; this.rig = c.rig; this.n = c.n; this.pos = this.g.attributes.position.array; this.nor = this.g.attributes.normal.array; this.now.fill(9);
    this.arm.geometry.dispose(); const a = this.arm.geometry = sleeve(l, this.side).geo(); a.attributes.position.setUsage(THREE.DynamicDrawUsage); a.attributes.normal.setUsage(THREE.DynamicDrawUsage); this.ap = a.attributes.position.array.slice(); this.an = a.attributes.normal.array.slice(); this.arm.position.set(0, 0, 0); this.arm.quaternion.identity();
  }
  /* go and hold: a grip, the place, which way the thing runs; all in the room's measure. key: when it changes the hand travels, else it is stuck to what it holds */
  take(key, grip, x, y, z, ux, uy, uz, sx, sy, sz) { this.job = key; this.want = GRIP[grip]; this.world.set(x, y, z); this.u.set(ux, uy, uz).normalize(); this.hasS = sx !== undefined; if (this.hasS) this.s.set(sx, sy, sz).normalize(); this.local = false; }
  /* the same, but in the eye's measure */
  near(key, grip, x, y, z, ux, uy, uz, sx, sy, sz) { this.take(key, grip, x, y, z, ux, uy, uz, sx, sy, sz); this.local = true; }
  settle(dt, quick) {
    const w = this.want, sd = this.side, P = this.gp.copy(this.world); if (!this.local) { P.applyMatrix4(INV); this.u.transformDirection(INV); if (this.hasS) this.s.transformDirection(INV); }
    /* two directions of the hand laid upon two of the world */
    e1.set(w.a[0] * sd, w.a[1], w.a[2]); e2.set(w.s[0] * sd, w.s[1], w.s[2]); e2.addScaledVector(e1, -e1.dot(e2)).normalize(); e3.crossVectors(e1, e2); m0.makeBasis(e1, e2, e3).transpose();
    v1.copy(this.u); if (!this.local && w.a === FW) { /* no wrist bends further than it can: fingers follow the arm part of the way */ v2.copy(P); v2.x -= sd * .35; v2.y += .46; v1.addScaledVector(v2.normalize(), .85).normalize(); } if (this.hasS) v2.copy(this.s); else v2.set(sd * .35, -.46, .05).sub(P); v2.addScaledVector(v1, -v1.dot(v2)); if (v2.lengthSq() < 1e-5) v2.set(0, 1, 0).addScaledVector(v1, -v1.y); v2.normalize(); v3.crossVectors(v1, v2); m1.makeBasis(v1, v2, v3).multiply(m0); this.gq.setFromRotationMatrix(m1); P.sub(v1.set(w.g[0] * sd * HS, w.g[1] * HS, w.g[2] * HS).applyQuaternion(this.gq));
    if (this.key !== this.job) { this.key = this.job; if (this.was < 9) { this.dp.copy(this.p).sub(P); this.dq.copy(this.q).multiply(q0.copy(this.gq).invert()); } }
    const k = Math.exp(-dt * (quick || 11)); this.dp.multiplyScalar(k); this.dq.slerp(NIL, 1 - k); this.p.copy(P).add(this.dp); this.q.copy(this.dq).multiply(this.gq);
    /* fingers follow a little later than the arm */ let mv = 0; const f = 1 - Math.exp(-dt * 13), a = this.now, fresh = a[0] > 8; for (let i = 0; i < 20; i++) { const t = (i < 16 ? w.f[i] : w.t[i - 16]) + (i < 16 && i % 4 < 2 ? this.ease || 0 : 0), d = fresh ? t - a[i] : (t - a[i]) * f; a[i] += d; mv = max(mv, abs(a[i] - (this.last ??= new Float32Array(20))[i])); } if (mv > .004 || fresh) { this.last.set(a); bend(this); } this.was = 0;
    this.skin.position.copy(this.p); this.skin.quaternion.copy(this.q);
    /* the arm: a wrist, a forearm of one length, an elbow that hangs down and out, and a shoulder that leans in when the reach is long but stays out of sight below */
    const D = -this.p.z, wide = this.wide || 1; dh.set(0, 0, 1).applyQuaternion(this.q); K1.copy(this.p).addScaledVector(dh, WR); SH.set(sd * (.33 + .07 * wide), -.53, -clamp(D - .34, -.05, .56 / this.tan)); if (FLOOR.at) { /* the body stands before the bench, not in it */ const e = CW.elements, z = e[2] * SH.x + e[6] * SH.y + e[10] * SH.z + e[14]; if (z < FLOOR.z && e[10] > .3) SH.z += min(.6, (FLOOR.z - z) / e[10]); }
    df.copy(SH).sub(K1); let d = df.length(); df.multiplyScalar(1 / d); const U0 = LONG - WR - FORE; if (d < FORE + U0 - .01) { const x = (d * d + FORE * FORE - U0 * U0) / (2 * d), h = sqrt(max(0, FORE * FORE - x * x)); po.set(sd * .62, -.74, .22).addScaledVector(dh, 1.3); po.addScaledVector(df, -po.dot(df)).normalize(); EL.copy(K1).addScaledVector(df, x).addScaledVector(po, h); } else { po.set(sd * .5, -.8, .2).addScaledVector(dh, .8); EL.copy(K1).addScaledVector(df, FORE).addScaledVector(po.addScaledVector(df, -po.dot(df)).normalize(), .035); }
    df.copy(EL).sub(K1).normalize(); du.copy(SH).sub(EL); const st = du.length() / U0; du.multiplyScalar(1 / (st * U0)); uA.set(0, 1, 0).applyQuaternion(this.q); uB.copy(uA).applyQuaternion(q0.setFromUnitVectors(dh, df)); uC.copy(uB).applyQuaternion(q0.setFromUnitVectors(df, du));
    const c1 = .036, c2 = .088; for (let i = 0; i < RN; i++) { const l = i / (RN - 1) * LONG, a = l - WR, b = l - WR - FORE; let k; if (a < -c1) { v0.copy(this.p).addScaledVector(dh, l); v1.copy(dh); v2.copy(uA); } else if (a < c1) { k = (a + c1) / (2 * c1); v0.copy(K1).addScaledVector(dh, -c1 * (1 - k) * (1 - k)).addScaledVector(df, c1 * k * k); v1.copy(dh).lerp(df, k); v2.copy(uA).lerp(uB, k); } else if (b < -c2) { v0.copy(K1).addScaledVector(df, a); v1.copy(df); v2.copy(uB); } else if (b < c2) { k = (b + c2) / (2 * c2); v0.copy(EL).addScaledVector(df, -c2 * (1 - k) * (1 - k)).addScaledVector(du, c2 * k * k * st); v1.copy(df).lerp(du, k); v2.copy(uB).lerp(uC, k); } else { v0.copy(EL).addScaledVector(du, b * st); v1.copy(du); v2.copy(uC); }
      if (FLOOR.at && l > WR * .6) { const e = CW.elements, y = e[1] * v0.x + e[5] * v0.y + e[9] * v0.z + e[13], up = FLOOR.at(e[0] * v0.x + e[4] * v0.y + e[8] * v0.z + e[12], e[2] * v0.x + e[6] * v0.y + e[10] * v0.z + e[14]) + .062 + .05 * (l / LONG) - y; if (up > 0) { const k = min(up, .12) * ss(WR, WR * 3, l); v0.x += e[1] * k; v0.y += e[5] * k; v0.z += e[9] * k; } }
      v1.normalize(); v2.addScaledVector(v1, -v2.dot(v1)).normalize(); v3.crossVectors(v2, v1); const o = i * 12; RG[o] = v0.x; RG[o + 1] = v0.y; RG[o + 2] = v0.z; RG[o + 3] = v3.x; RG[o + 4] = v3.y; RG[o + 5] = v3.z; RG[o + 6] = v2.x; RG[o + 7] = v2.y; RG[o + 8] = v2.z; RG[o + 9] = v1.x; RG[o + 10] = v1.y; RG[o + 11] = v1.z; }
    const { ap, an } = this, o = this.arm.geometry.attributes.position.array, on = this.arm.geometry.attributes.normal.array, n = ap.length;
    for (let i = 0; i < n; i += 3) { const z = clamp(ap[i + 2] / LONG, 0, .9999) * (RN - 1), q = z | 0, f = z - q, e = 1 - f, A = q * 12, B = A + 12, x = ap[i], y = ap[i + 1], a = an[i], c = an[i + 1], g = an[i + 2]; for (let j = 0; j < 3; j++) { const X = RG[A + 3 + j] * e + RG[B + 3 + j] * f, Y = RG[A + 6 + j] * e + RG[B + 6 + j] * f; o[i + j] = RG[A + j] * e + RG[B + j] * f + X * x + Y * y; on[i + j] = X * a + Y * c + (RG[A + 9 + j] * e + RG[B + 9 + j] * f) * g; } }
    this.arm.geometry.attributes.position.needsUpdate = this.arm.geometry.attributes.normal.needsUpdate = true;
  }
}

export class Palms {
  constructor(mesh) { this.group = new THREE.Group(); this.R = new Hand(1, mesh); this.L = new Hand(-1, mesh); this.both = [this.R, this.L]; this.group.add(this.R.root, this.L.root); this.tool = mesh(new THREE.BufferGeometry(), 0, 0, 0, false); this.tool.visible = false; this.tool.frustumCulled = false; this.group.add(this.tool); this.kind = null; this.next = null; this.down = 0; this.tip = V(); this.turn = 0; this.lean = 0; this.low = 0; this.near = 0; this.far = 0; this.busyAt = false; this.act = { t: 9, d: 0, k: '', x: 0, y: 0, z: 0 }; }
  dress(l) { this.R.dress(l); this.L.dress(l); }
  /* a movement that is over in a moment: k is its name, d how long, x y z where */
  gesture(k, d, x = 0, y = 0, z = 0) { const a = this.act; a.k = k; a.d = d; a.t = 0; a.x = x; a.y = y; a.z = z; }
  get busy() { return this.act.t < this.act.d; }
  begin(camera) { INV.copy(camera.matrixWorld).invert(); CW.copy(camera.matrixWorld); this.asp = camera.aspect; this.R.job = this.L.job = null; this.want = null; this.busyAt = false; this.R.tan = this.L.tan = Math.tan(camera.fov * PI / 360); this.wide = this.R.wide = this.L.wide = clamp(camera.aspect / 1.6, .42, 1.25) * Math.tan(camera.fov * PI / 360) / .5774; /* clear of the bar of ingredients, however wide the window is */ const h = Math.tan(camera.fov * PI / 360) * camera.aspect; this.free = innerWidth > 900 ? min(.44, 285 / (innerWidth / 2) * h * .60 + .115) : 0; }
  /* work with a tool: its working end at x y z, turned by ry, leaning by rz more. The right hand has the handle; a rolling pin has two */
  wield(k, x, y, z, ry = 0, rz = 0) { this.want = k; this.tip.set(x, y, z); this.turn = ry; this.lean = rz; }
  /* t: seconds, bob and go: the walk */
  end(dt, t, bob, go) {
    const { R, L } = this, a = this.act; a.t += dt;
    /* a tool is fetched from, and put back, out of sight */
    if (this.want !== this.kind) { this.down += dt; if (this.down > .15) { this.kind = this.want; this.down = 0; const T = TOOL[this.kind]; this.tool.visible = !!T; if (T) this.tool.geometry = T.geo(); R.key = L.key = '?'; R.p.set(.30 * this.wide, -.46, -.34); if (T?.two) L.p.set(-.30 * this.wide, -.46, -.34); } } else this.down = 0;
    const T = TOOL[this.kind]; if (T && !this.down) { q0.setFromEuler(EU.set(0, this.turn, this.lean, 'YXZ')); v0.set(...T.h).applyQuaternion(q0).add(this.tip); v1.set(...T.u).applyQuaternion(q0); R.take('t' + this.kind, T.grip, v0.x, v0.y, v0.z, v1.x, v1.y, v1.z); if (T.two) { v0.set(-T.h[0], T.h[1], T.h[2]).applyQuaternion(q0).add(this.tip); L.take('t' + this.kind, T.grip, v0.x, v0.y, v0.z, -v1.x, -v1.y, -v1.z); } }
    else if (this.down) R.near('down', T ? T.grip : 'rest', .30 * this.wide, -.50, -.34, -.3, .1, -.9, .2, 1, .2);
    /* nothing to do: they hang low, backs up, a little turned in, and swing against each other with the steps */
    const w = this.wide, b = sin(t * 1.25), c = sin(t * 1.25 - .9), sw = sin(bob * .5) * go, up = abs(cos(bob * .5)) * go;
    if (!R.job) { R.ease = b * .030; R.near('rest', 'rest', max(w * .305, this.free) + sw * .010, -.236 - this.low + b * .0026 + up * .010 - go * .012, -.470 - sw * .040, -.40 - sw * .05, .02 + sw * .10, -.90, .42, .90, .12); } else R.ease = 0;
    if (!L.job) { L.ease = c * .035; L.near('rest', 'lax', -max(w * .325, this.free) + sw * .012, -.252 - this.low + c * .0030 + (go - up) * .010 - go * .010, -.445 + sw * .046, .30 - sw * .06, -.10 - sw * .12, -.94, -.62, .76, .16); } else L.ease = 0;
    R.settle(dt, this.down ? 20 : 0); L.settle(dt);
    /* you bend over what you work on */ if (this.busyAt) { const H = R.job !== 'rest' && !R.local ? R : L.job !== 'rest' && !L.local ? L : null; if (H) this.far = clamp(v0.copy(H.world).applyMatrix4(INV).length() + this.near - .66, 0, .36); for (const h of this.both) if (h.job !== 'rest' && !h.local) { /* never so near that the hand leaves the picture */ v0.copy(h.world).applyMatrix4(INV); this.far = min(this.far, max(0, -v0.z + this.near - max(abs(v0.y) / (h.tan * .60), abs(v0.x) / (h.tan * .8 * this.asp)))); } } this.near += ((this.busyAt ? this.far : 0) - this.near) * (1 - Math.exp(-dt * 5));
    if (T) { /* the tool goes where the hand goes */ const g = GRIP[T.grip]; q0.setFromEuler(EU.set(0, this.turn, this.lean, 'YXZ')); q1.setFromRotationMatrix(m0.extractRotation(INV)).multiply(q0); if (!this.down) this.rel = (this.rel ||= Q()).copy(R.gq).invert().multiply(q1); this.tool.quaternion.copy(R.q).multiply(this.rel ||= Q()); this.tool.position.set(g.g[0] * HS, g.g[1] * HS, g.g[2] * HS).applyQuaternion(R.q).add(R.p).sub(v0.set(...T.h).applyQuaternion(this.tool.quaternion)); }
  }
}
const EU = new THREE.Euler();

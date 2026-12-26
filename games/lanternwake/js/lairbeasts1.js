/* Who lives in the lairs of the first six lands, drawn with the brush: a small one that comes in numbers, and the old one at the end.
   In a crowd the first number of P.fx says which part a thing belongs to: 1 and 2 legs, 3 and 4 arms, 5 head, 8 tail. Arms turn at height .86, the head at 1.02, legs at .34:
   whatever hides a joint has to hide it there. */
import { Pen, PAL, HUE, pair, mixp, tone, nz, rng, clamp, lerp, ss, hypot, min, max, sin, cos, abs, pow, sqrt, PI, lampion, carve, ell, cap, smin, smax } from './craft.js';

const TAU = 6.28318, AB = [-1, 1], INK = pair('#33253c', '#1f1829'), MOSS = pair('#93a34a', '#3f5c4c'), BONE = pair('#fcefd4', '#a8909c');
const start = k => { const P = new Pen(); P.bare = false; /* no timber here: the painter's grain would be taken for a joint */ P.fx = [0, 0, 1, .3]; return [P, rng(k), (k, g = 0, t = 1) => { P.fx = [k, g, t, g ? 0 : .3]; }]; };
const unit = n => { const l = hypot(...n) || 1; return n.map(v => v / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const grad = (f, [x, y, z], h = .004) => unit([f(x + h, y, z) - f(x - h, y, z), f(x, y + h, z) - f(x, y - h, z), f(x, y, z + h) - f(x, y, z - h)]);
/* the nearest place on a carved body, and a little off it */
const onto = (f, p, off = 0) => { let q = p; for (let i = 0; i < 5; i++) { const d = f(...q) - off, n = grad(f, q); q = q.map((v, k) => v - n[k] * d * .95); } return q; };
/* from the front straight back until the skin is met */
const face = (f, x, y, z = .9) => { for (let i = 0; i < 60; i++) { const d = f(x, y, z); if (d < .001) break; z -= max(.0015, d * .8); } return z; };
/* everything drawn in fn belongs to part k, whatever the tools think */
const part = (P, k, fn) => { const a = P.f.length; fn(); for (let i = a; i < P.f.length; i += 4) P.f[i] = k; };
/* turn every new triangle to the side its normals look to */
const fair = (P, i0) => { const p = P.p, n = P.n, I = P.i; for (let i = i0; i < I.length; i += 3) { const [a, b, c] = [I[i] * 3, I[i + 1] * 3, I[i + 2] * 3], g = cross([p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]], [p[c] - p[a], p[c + 1] - p[a + 1], p[c + 2] - p[a + 2]]); if (g[0] * (n[a] + n[b] + n[c]) + g[1] * (n[a + 1] + n[b + 1] + n[c + 1]) + g[2] * (n[a + 2] + n[b + 2] + n[c + 2]) < 0) { const t = I[i + 1]; I[i + 1] = I[i + 2]; I[i + 2] = t; } } };
/* paint laid on a carved body: fn gives a place near it */
const lay = (P, f, nu, nv, fn, col, off = .005, o = {}) => { const i0 = P.i.length; P.sheet(nu, nv, (u, v) => onto(f, fn(u, v), typeof off === 'function' ? off(u, v) : off), col, { ...o, nor: q => grad(f, q) }); fair(P, i0); };
/* the same seen from the front: a shape in x and y pressed on to the face */
const press = (P, f, nu, nv, fn, col, off = .004) => { const i0 = P.i.length; P.sheet(nu, nv, (u, v) => { const [x, y] = fn(u, v); return [x, y, face(f, x, y) + off]; }, col, { nor: q => grad(f, q) }); fair(P, i0); };
/* a round or almond spot for press: centre, half sizes, lean, and how flat the upper lid is */
const spot = (x, y, a, b, lean = 0, lid = 1) => (u, v) => { const t = u * TAU, X = cos(t) * a * v, Y = sin(t) * b * v * (sin(t) > 0 ? lid : 1), c = cos(lean), s = sin(lean); return [x + X * c - Y * s, y + X * s + Y * c]; };
/* a cord, root or vein that follows the skin */
const vein = (P, f, pts, r, col, off = .3, o = {}) => P.tube(pts.map((p, i) => [...onto(f, p, r * off), Array.isArray(r) ? r[i] : r * (i === 0 || i === pts.length - 1 ? (o.end0 ?? .35) : 1)]), col, { nu: o.nu || 5, nv: o.nv || pts.length * 3, cap: false });
/* a hanging lock: fur, moss, straw. thin at the tip, never quite straight */
const lock = (P, p, d, r, col, o = {}) => { const b = o.bend || [0, 0, 0], m = o.mid ?? .55; P.tube([[...p, r * .55], [p[0] + d[0] * .35 + b[0], p[1] + d[1] * .35 + b[1], p[2] + d[2] * .35 + b[2], r], [p[0] + d[0] * .72 + b[0] * .8, p[1] + d[1] * .72 + b[1] * .8, p[2] + d[2] * .72 + b[2] * .8, r * m], [p[0] + d[0], p[1] + d[1], p[2] + d[2], .002]], typeof col === 'function' ? col : (u, v) => tone(col, .80 + .30 * v + (o.dip || 0) * v), { nu: o.nu || 5, nv: o.nv || 5, cap: false }); };
/* two sides of a thin thing, since the crowd is drawn from one side only */
const both = (P, nu, nv, fn, col, o = {}) => { P.sheet(nu, nv, fn, col, o); P.sheet(nu, nv, fn, col, { ...o, flip: !o.flip }); };
/* a maple leaf: p its stalk end, d which way it points, n which way it looks */
const MAPLE = [[-2.75, .16], [-2.0, .62], [-1.55, .30], [-.92, .95], [-.44, .38], [0, 1.12], [.44, .38], [.92, .95], [1.55, .30], [2.0, .62], [2.75, .16]];
const maple = (P, p, d, n, s, col, o = {}) => { d = unit(d); const e = unit(cross(n, d)); n = unit(cross(d, e)); const at = (X, Y, h) => [0, 1, 2].map(k => p[k] + d[k] * X * s + e[k] * Y * s + n[k] * h * s), hot = o.hot, tip = o.tip || tone(col, 1.14), fl = o.curl ?? -.16; for (const q of AB) { const N = n.map(v => v * q), f = (g => [P.fx[0], g ?? P.fx[1], P.fx[2], .2]), c = P.vert(at(.42, 0, .05), N, tone(col, .86), 0, f(o.glow0)), r = MAPLE.map(([a, l]) => P.vert(at(.42 + cos(a) * l * .62, sin(a) * l * .62, fl * l * l), N, l > .5 ? tip : tone(col, .94), 0, f(l > .5 ? hot : o.glow0))); for (let i = 0; i < 10; i++) q > 0 ? P.i.push(c, r[i], r[i + 1]) : P.i.push(c, r[i + 1], r[i]); } };

/* ---- 1. the Whispering Forest ---- */
const BARK = pair('#b0785a', '#5f4350'), BARKD = pair('#8a5a48', '#4a3344'), GREEN = pair('#c8ffb0', '#7fe08a');
/* a knot of twigs that has put on an acorn cap */
export function snagling() {
  const [P, R, on] = start(101), cup = pair('#cf9a5c', '#7c5152'), hollow = pair('#2c2234', '#1c1628');
  const f = (x, y, z) => { const a = Math.atan2(x, z + .02); let d = smin(cap(x, y, z, [.02, .30, -.05], [-.01, .50, .00], .125, .135), ell(x, y - .615, z - .035, .185, .165, .175), .08); return d + .010 * sin(a * 3 + y * 17); };
  carve(P, f, [-.26, .13, -.26], [.26, .82, .28], .036, (x, y, z) => { const a = Math.atan2(x, z + .02), b = mixp(BARKD, BARK, .5 + .5 * sin(a * 3 + y * 17)); return mixp(b, hollow, ss(.45, .51, y + max(0, z) * .28 - max(0, -z) * .5)); });
  /* the twigs that hold it together, wound round and round, each with a broken end that sticks out */
  for (let i = 0; i < 7; i++) { const a0 = i * .9 + R() * .4, y0 = .20 + i * .038, tw = (i % 2 ? 1 : -1) * (1.6 + R() * .8), Q = []; for (let k = 0; k < 5; k++) { const a = a0 + tw * k / 4, y = y0 + k * .035 + sin(k * 2 + i) * .012, r = .17; Q.push([...onto(f, [sin(a) * r, y, cos(a) * r], .012), .021 + .004 * sin(i * 3)]); } const a = a0 + tw * 1.12, e = Q[4]; Q.push([e[0] + sin(a) * .07, e[1] + .045, e[2] + cos(a) * .07 - .02, .009]); P.tube(Q, (u, v) => tone(i % 3 ? BARK : cup, .80 + .22 * nz(u * 5 + i, v * 9) + .14 * v), { nu: 5, nv: 11 }); }
  /* the cap, laid with scales, a little too big and not on straight */
  const seat = fn => part(P, 5, () => { P.at(.012, .705, .020, 0, -.02, -.12); fn(); P.out(); }), dome = (t, a, h = 0) => { const r = (.350 + h) * pow(max(0, sin(t * 1.5708)), .80) * (1 + .03 * sin(a * 3 + 1)); return [cos(a) * r, (.325 + h) * pow(max(0, cos(t * 1.5708)), .72) + .012 * sin(a * 2), sin(a) * r]; };
  seat(() => {
    on(5); P.sheet(22, 9, (u, v) => dome(v, -u * TAU), (u, v) => tone(cup, .70), { flip: true, pole: [0, 1, 0] });
    for (let k = 0; k < 6; k++) { const n = [6, 10, 13, 15, 16, 16][k], t0 = .10 + k * .150, dt = .215; for (let i = 0; i < n; i++) { const a = (i + k % 2 * .5) / n * TAU + (R() - .5) * .05, w = TAU / n * .60, m = ss(.52, .70, nz(cos(a) * 1.6 + 4, sin(a) * 1.6 + 4 + k * .2)), c = tone(mixp(cup, MOSS, m * .85), .86 + R() * .26); P.sheet(2, 2, (u, v) => { const s = (u - .5) * 2 * w * (v < .6 ? 1 : 1 - (v - .5) * 1.15); return dome(min(1.02, t0 + v * dt * (1 - .20 * abs(u - .5) * 2 * v)), a - s, .010 + .026 * v); }, (u, v) => tone(c, .78 + .34 * v), { flip: true }); } }
    /* a thick rolled edge, and night underneath */
    P.tube(Array.from({ length: 13 }, (_, i) => { const a = -i / 12 * TAU, q = dome(1, a); return [q[0] * .985, q[1] - .006, q[2] * .985, .027]; }), (u, v) => tone(cup, .92 + .12 * sin(v * 60)), { nu: 6, nv: 26, cap: false }); P.sheet(20, 3, (u, v) => { const a = u * TAU, q = dome(1, a), k = 1 - v * .5; return [q[0] * k, q[1] + v * .10, q[2] * k]; }, (u, v) => mixp(tone(cup, .62), hollow, v * 1.6 > 1 ? 1 : v * 1.6), { flip: true, nor: () => [0, -1, 0] });
    P.tube([[0, .285, 0, .040], [.015, .36, -.01, .026], [.055, .415, -.03, .024], [.105, .405, -.05, .030]], (u, v) => tone(BARK, .8 + .3 * v), { nu: 7, nv: 8 });
    /* one oak leaf still on */ const N = [.15, .5, .85]; for (const q of AB) P.sheet(4, 7, (u, v) => { const w = .052 * pow(sin(min(1, .08 + v * .92) * PI), .7) * (1 + .38 * sin(v * 17)), s = (u - .5) * 2 * w; return [.06 - v * .20, .375 + .11 * sin(v * 2.4) + abs(s) * .5, -.03 + s + v * .05]; }, (u, v) => tone(MOSS, .92 + .24 * v - .18 * (abs(u - .5) < .1 ? 1 : 0)), { flip: q > 0, nor: () => N.map(v => v * q) });
  });
  /* two lights in the dark of it, one a little bigger, both up to something */
  part(P, 5, () => { on(5, 1.25); press(P, f, 14, 3, spot(-.080, .585, .060, .066, -.34, .60), GREEN, .012); press(P, f, 14, 3, spot(.082, .592, .050, .057, .38, .52), GREEN, .012); on(5); press(P, f, 8, 2, spot(-.066, .574, .015, .032), hollow, .017); press(P, f, 8, 2, spot(.068, .578, .013, .027), hollow, .017); });
  for (const s of AB) {
    /* arms from under the cap, too long, with three thorny fingers */
    on(s < 0 ? 3 : 4); const k = s < 0 ? 1 : .94, bk = i => (u, v) => tone(mixp(BARKD, BARK, .35 + .6 * v), .86 + .24 * nz(u * 4 + i, v * 8)); P.tube([[s * .06, .83, .01, .040], [s * .17, .70, .02, .036], [s * .30, .555 * k, .00, .028], [s * .345, .47 * k, .03, .037], [s * .325, .335 * k, .12, .025], [s * .33, .255 * k, .165, .036]], bk(1), { nu: 6, nv: 16, rough: .3 });
    P.tube([[s * .335, .485 * k, .02, .020], [s * .40, .53 * k, -.05, .015], [s * .415, .60 * k, -.07, .003]], bk(2), { nu: 5, nv: 5 }); for (let i = 0; i < 3; i++) { const o = (i - 1) * .055; P.tube([[s * .33, .265 * k, .165, .022], [s * (.335 + o * .9), .19 * k, .205 + abs(i - 1) * -.01, .017], [s * (.325 + o * 1.25), .115 * k, .215, .015], [s * (.30 + o * 1.05), .045 + abs(i - 1) * .015, .26, .002]], bk(3 + i), { nu: 5, nv: 7 }); } P.tube([[s * .32, .27 * k, .165, .018], [s * .275, .215 * k, .215, .014], [s * .27, .165 * k, .25, .002]], bk(7), { nu: 5, nv: 5 });
    /* root feet that let go of the ground only when they must */
    on(s < 0 ? 1 : 2); P.tube([[s * .06, .40, -.03, .062], [s * .105, .27, -.02, .048], [s * .125, .15, .00, .040], [s * .13, .055, .01, .052]], bk(4), { nu: 7, nv: 9, rough: .24 }); [[-.95, .15], [-.15, .20], [.75, .17], [2.5, .12]].forEach(([a, l], i) => { const X = s * .13, sa = sin(a * s), ca = cos(a); P.tube([[X, .070, .01, .040], [X + sa * l * .45, .048, .01 + ca * l * .45, .030], [X + sa * l * .8, .020, .01 + ca * l * .8, .021], [X + sa * l * 1.12, .004, .01 + ca * l * 1.12, .003]], bk(5 + i), { nu: 6, nv: 6 }); });
  }
  return P.geo(1);
}
/* Grandfather Antler: the oldest stag, gone to bark and moss, who carries the lights of everyone that lost their way */
export function antler() {
  const [P, R, on] = start(102), stoneL = pair('#c9c4d2', '#6c6884'), edge = pair('#f4f0ff', '#a6a4c4'), GL = [[.90, 1, .66], [.46, .84, .46]];
  const f = (x, y, z) => { const X = abs(x); let d = smin(ell(x, y - .735, z - .02, .160, .205, .205), ell(x, y - .745, z + .24, .140, .150, .27), .07); d = smin(d, ell(x, y - .755, z + .47, .142, .160, .155), .06); d = smin(d, cap(X, y, z, [.085, .74, -.47], [.115, .53, -.42], .105, .062), .04); d = smin(d, cap(X, y, z, [.09, .80, .02], [.118, .60, .045], .095, .058), .04); return smin(d, cap(X, y, z, [0, .84, .06], [0, .98, .14], .125, .10), .07); };
  const moss = (x, y, z) => ss(.80, .90, y + (nz(x * 9 + 3, z * 8 + 5) - .5) * .20 + (abs(z + .24) < .3 ? .03 : 0) - max(0, z) * .35);
  carve(P, f, [-.27, .42, -.68], [.27, 1.12, .32], .034, (x, y, z) => { const g = sin(z * 26 + sin(y * 9) * 2.2 + x * 6), b = mixp(BARKD, BARK, .45 + .45 * g); return mixp(tone(b, .84 + (y - .5) * .5), MOSS, moss(x, y, z)); });
  /* the grain stands out like ribs, from the shoulder to the haunch */
  for (const s of AB) for (let i = 0; i < 6; i++) { const y = .62 + i * .050, h = .02 + R() * .03; vein(P, f, [[s * .20, y + .03, .13 - i * .012], [s * .22, y + h, .00], [s * .20, y - .010, -.18], [s * .20, y + .012 * sin(i * 2), -.34], [s * .22, y + h, -.50 + i * .01]], .013 + R() * .006, (u, v) => tone(mixp(BARK, MOSS, ss(3.4, 4.4, i)), .86 + .26 * sin(v * 3)), .1); }
  /* a coat of moss that hangs in tongues, and small shelves of fungus on one flank */
  for (const s of AB) for (let i = 0; i < 9; i++) { const z = .06 - i * .072, y = .835 + (i % 3) * .010; const q = onto(f, [s * .22, y, z], .004); lock(P, [q[0] * .92, q[1] + .02, q[2]], [s * .045, -.13 - (i * 7 % 4) * .028, -.012], .034, tone(MOSS, .90 + (i % 2) * .16), { bend: [s * .024, 0, 0] }); }
  for (const [z, y, r] of [[-.36, .735, .058], [-.29, .665, .044], [-.40, .635, .036]]) { const q = onto(f, [-.2, y, z], -.01); P.at(q[0], q[1], q[2], 0, 0, .16); P.sheet(10, 3, (u, v) => { const a = PI * .5 + u * PI, w = r * (v < .7 ? v / .7 : 1); return [cos(a) * w * 1.2, v < .7 ? .014 * (1 - v * v) : -.016 * (v - .7) / .3, sin(a) * w]; }, (u, v) => v > .6 ? BONE : tone(pair('#e0a468', '#8a5a58'), .8 + .4 * v), { flip: true }); P.sheet(10, 1, (u, v) => { const a = PI * .5 + u * PI; return [cos(a) * r * 1.2 * v, -.016, sin(a) * r * v]; }, tone(BONE, .8), { nor: () => [0, -1, 0] }); P.out(); }
  on(8); for (let i = 0; i < 7; i++) lock(P, [(i - 3) * .014, .83, -.60], [(i - 3) * .030, -.18 - (i % 3) * .04, -.10], .028, i % 2 ? MOSS : BARK, { bend: [0, .03, -.05] });
  /* hind legs, thin below the hock */
  for (const s of AB) { on(s < 0 ? 1 : 2); P.tube([[s * .110, .62, -.44, .070], [s * .122, .47, -.385, .052], [s * .125, .335, -.485, .037], [s * .125, .30, -.50, .030], [s * .124, .165, -.455, .022], [s * .125, .075, -.435, .031]], (u, v) => tone(mixp(BARK, BARKD, v), .84 + .26 * nz(u * 4 + 2, v * 8)), { nu: 8, nv: 18, rough: .14 }); P.sheet(12, 4, (u, v) => { const a = -u * TAU, r = lerp(.050, .028, v) * (abs(cos(a + PI / 2)) < .16 && sin(a) > 0 ? .8 : 1); return [s * .125 + cos(a) * r * .85, v * .085, -.415 + sin(a) * r * 1.25 - v * .02]; }, (u, v) => tone(stoneL, .55 + .3 * v)); }
  /* the front feet are axes, and he knows how to use them */
  for (const s of AB) {
    on(s < 0 ? 3 : 4); P.tube([[s * .100, .80, .03, .070], [s * .122, .62, .045, .056], [s * .130, .455, .070, .036], [s * .131, .415, .082, .041], [s * .130, .37, .072, .030], [s * .132, .23, .045, .024], [s * .134, .135, .050, .033]], (u, v) => tone(mixp(BARK, BARKD, v * .8), .86 + .26 * nz(u * 4 + 7, v * 9)), { nu: 8, nv: 20, rough: .14 }); for (let i = 0; i < 4; i++) lock(P, [s * .131 + (i - 1.5) * .016, .185, .035 - abs(i - 1.5) * .01], [(i - 1.5) * .022, -.10, -.045], .017, MOSS, { nv: 4, nu: 4 });
    P.at(s * .134, 0, .055, s * .42, 0, 0); P.sheet(20, 7, (u, v) => { const a = -u * TAU, k = 1 - v, L = lerp(.040, .150, pow(k, 1.7)), T = lerp(.036, .006, pow(k, 1.4)), c = cos(a), w = sin(a); return [c * T, .004 + v * .165 + .055 * w * w * pow(k, 3), .015 + .045 * k * k + w * L]; }, (u, v) => v < .20 ? edge : v < .30 ? tone(stoneL, 1.02) : tone(stoneL, .60 + .30 * v)); P.tube(Array.from({ length: 9 }, (_, i) => { const a = i / 8 * TAU; return [cos(a) * .040, .150 + .006 * sin(a * 2), .018 + sin(a) * .046, .012]; }), HUE.red, { nu: 5, nv: 16, cap: false }); P.out();
  }
  /* the neck and its ruff of moss */
  part(P, 5, () => {
    on(5); P.tube([[0, .84, .05, .115], [0, .98, .115, .108], [0, 1.09, .165, .090], [0, 1.18, .20, .070]], (u, v) => tone(mixp(BARKD, MOSS, .5 + .4 * sin(u * 25)), .74 + .2 * v), { nu: 12, nv: 8, cap: false });
    for (let k = 0; k < 4; k++) for (let i = 0; i < 9; i++) { const a = (i + k % 2 * .5) / 9 * TAU + (R() - .5) * .2, y = 1.10 - k * .070, r = .085 + k * .014, l = .15 + R() * .07 + (cos(a) > .3 ? .05 : 0); lock(P, [sin(a) * r, y, .175 - k * .032 + cos(a) * r], [sin(a) * .075, -l, cos(a) * .075 - .01], .036, tone(mixp(MOSS, pair('#c3c468', '#5f7450'), k === 0 ? .6 : R() * .4), .86 + R() * .2), { bend: [sin(a) * .035, .01, cos(a) * .035], nv: 4 }); }
    /* the mask: the skull of his own grandfather, some say */
    const sk = (x, y, z) => { const X = abs(x); let d = smin(ell(x, y - 1.215, z - .235, .098, .092, .115), cap(x, y, z, [0, 1.185, .30], [0, 1.045, .515], .070, .040), .05); d = smin(d, cap(X, y, z, [.085, 1.165, .22], [.045, 1.105, .40], .030, .018), .03); d = smin(d, cap(X, y, z, [.050, 1.255, .295], [.100, 1.235, .270], .018, .016), .02); d = smax(d, -ell(X - .080, y - 1.200, z - .315, .036, .034, .055), .012); return smax(d, -ell(X - .021, y - 1.055, z - .555, .013, .024, .045), .008); };
    const sock = (x, y, z) => min(ell(abs(x) - .080, y - 1.200, z - .315, .040, .038, .056), ell(abs(x) - .021, y - 1.055, z - .555, .016, .027, .047));
    carve(P, sk, [-.15, .98, .08], [.15, 1.34, .60], .021, (x, y, z) => sock(x, y, z) < .001 ? INK : tone(mixp(BONE, pair('#d9b58c', '#8a6a78'), ss(.10, 0, y - 1.03) * .4), .92 + .10 * nz(x * 20, y * 20 + z * 9)));
    for (const s of AB) { on(5, 1.5); P.rock(s * .074, 1.198, .322, [.017, .019, .013], 3, GREEN, 0, .97, 2); on(5); lay(P, sk, 8, 2, (u, v) => { const t = u; return [s * (.018 + .030 * sin(t * 2.6) + (v - .5) * .020 * sin(t * PI)), 1.300 - t * .20, .33 + t * .12]; }, pair('#6f9a4c', '#3c5a4a'), .003); /* ears of bark */ for (const q of AB) P.sheet(4, 4, (u, v) => { const w = .040 * pow(sin(min(1, .14 + v * .86) * PI), .7), t = (u - .5) * 2 * w; return [s * (.085 + v * .155), 1.225 + t + v * .015, .185 - v * .05 + abs(t) * .55]; }, (u, v) => q > 0 ? tone(BARKD, .8) : tone(BARK, .9 + .2 * v), { flip: q * s < 0, nor: () => [s * .2, .2, q * .95] }); }
    lay(P, sk, 7, 1, (u, v) => [.006 + .016 * sin(u * 11) + (v - .5) * .007 * (1 - u), 1.292 - u * .11, .30 + u * .06], INK, .003);
    for (let i = 0; i < 9; i++) { const t = i / 8; lock(P, [sin(i * 2.4) * .032, 1.055 - t * .015, .50 - t * .19], [sin(i * 2.4) * .025, -.16 - (i % 3) * .035, -.02], .024, tone(MOSS, .92 + .18 * (i % 2)), { nv: 4 }); }
    /* antlers like an old tree in winter */
    const horn = (pts, nu = 7) => P.tube(pts, (u, v) => tone(mixp(BARK, pair('#e6c79a', '#927078'), ss(.35, 1, v)), .84 + .24 * nz(u * 4, v * 7 + pts[0][0] * 9)), { nu, nv: pts.length * 3, rough: .2 }), T = [];
    for (const s of AB) { const w = s < 0 ? 1.06 : 1; horn([[s * .045, 1.275, .215, .036], [s * .12, 1.36, .155, .035], [s * .27 * w, 1.40, .085, .033], [s * .43 * w, 1.43, .075, .029], [s * .55 * w, 1.53, .10, .022], [s * .57 * w, 1.68 + (s < 0 ? .03 : 0), .14, .004]], 8); horn([[s * .10, 1.345, .165, .026], [s * .125, 1.42, .26, .020], [s * .11, 1.52, .335, .004]], 6); horn([[s * .25 * w, 1.40, .09, .028], [s * .235 * w, 1.52, .075, .022], [s * .27 * w, 1.63, .11, .016], s < 0 ? [s * .26 * w, 1.75, .13, .003] : [s * .275, 1.655, .115, .015]]); horn([[s * .41 * w, 1.43, .075, .026], [s * .57 * w, 1.425, .02, .020], [s * .72 * w, 1.50, -.005, .004]], 6); horn([[s * .16, 1.375, .135, .018], [s * .17, 1.46, .05, .013], [s * .15, 1.53, .00, .003]], 5); T.push([s * .30 * w, 1.375, .085], [s * .64 * w, 1.445, .008]); /* rags of moss on the beams */ for (let i = 0; i < 4; i++) lock(P, [s * (.17 + i * .10), 1.385 + i * .018, .12 - i * .018], [s * .01, -.07 - (i % 2) * .05, 0], .017, MOSS, { nu: 4, nv: 4 }); }
    /* and the lights */ T.push([-.13, 1.455, .295]); T.forEach(([x, y, z], i) => lampion(P, x, y, z, [.054, .046, .050, .058, .034][i], GL, { cord: [.10, .13, .07, .09, .05][i], nu: 9, nv: 6, glow: 1.25 }));
  });
  return P.geo(1);
}

export const BEASTS1 = { snagling, antler };

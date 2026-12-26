/* The cast. Everybody on the island is cut from one pattern: the traveller of the dusk picture. Slim body, soft tall boots, white sleeves, a cloak that hangs
   open at the front, hair as one calm shape, a small quiet face. The numbers are the picture's own; what differs between people is height, width, length of
   robe, layers, hair, hats and colours. Everything is drawn with the brush (brush.js): each surface has a colour for light and one for shade.
   Sculpted in the resting pose of rig.js (SLIM), with the thing they carry in the right hand, which is the -x side. */
import { Pen, PAL, pair, mixp, tone, nz, hex, clamp, lerp, ss, hypot, min, max, sin, cos, abs, pow, sqrt, PI, carve, smin, smax, cap, ell } from './brush.js';
import { MB, C, L, mixc } from './mb.js';
import { detail } from './sculpt.js';
import { boot } from './uggs.js';
import { FUR, PATS, SHAPE, GRIP, HOLD, HATS, EXTRA, PIVOT, beastHead, worn, fine } from './body.js';
import { NARROW } from './rig.js';

/* the picture's traveller is a little taller than these bones */
export const K = .935;
const AB = [-1, 1], TAU = PI * 2;

/* ---- colours ---- */
/* what the wardrobe calls a colour, and the pair the picture has for it */
const OWN = { 0x5a6c96: PAL.cloak, 0xc2453a: PAL.scarf, 0xf3e6cd: tone(PAL.cream, .93), 0xf0c050: PAL.trim, 0xf4c9a2: PAL.skin, 0x4a2a1c: PAL.hair, 0x9a6a3c: PAL.boot, 0x6a4a63: PAL.cloth };
/* any other colour finds its own shade: darker, and turned towards plum, the lighter ones less so */
export function dyed(c, warm = .06) { if (typeof c === 'number' && OWN[c]) return OWN[c]; const q = (Array.isArray(c) ? c : hex(c)).map((v, i) => lerp(v, [.93, .80, .62][i], warm)), y = q[0] * .3 + q[1] * .5 + q[2] * .2, k = lerp(.42, .62, y); return [q, [q[0] * k * 1.06 + .015, q[1] * k * .88 + .01, q[2] * k * 1.04 + .055]]; }
/* colours of the older pieces are kept as light; this is how the eye sees them */
const seen = q => q <= .0031308 ? max(0, q) * 12.92 : 1.055 * pow(min(1, q), 1 / 2.4) - .055;

/* ---- from the brush into the figure ---- */
class Ink extends Pen {
  constructor(k = 1) { super(); this.k = k; this.pt = []; this.fx = [0, 0, 1, 0]; }
  vert(q, n, c, uv, f) { const i = super.vert(q, n, c, uv, f); if (c.pat) this.pt[i] = c.pat; return i; }
  /* fewer, larger strokes for those seen from further off */
  sheet(nu, nv, fn, col, o) { const k = this.k; return super.sheet(max(o?.nu0 || 3, Math.round(nu / k)), max(1, Math.round(nv / k)), fn, col, o); }
  tube(P, col, o = {}) { const k = this.k; return super.tube(P, col, { ...o, nu: max(4, Math.round((o.nu || 9) / k)), nv: max(P.length > 2 ? P.length : 1, Math.round((o.nv || P.length * 4) / k)) }); }
}
/* part: a number of rig.js, or a function of the place. two: with an inside */
function lay(m, P, part, o = {}) {
  const n = P.p.length / 3, b = m.p.length / 3, was = m.fk; m.fk = 0; const one = (i, s, d) => { const j = i * 3, x = P.p[j], y = P.p[j + 1], z = P.p[j + 2], nx = P.n[j] * s, ny = P.n[j + 1] * s, nz_ = P.n[j + 2] * s, k = typeof part === 'function' ? part(x, y, z) : part, t = P.pt[i], g = P.f[i * 4 + 1];
    if (t) return m.vert(x + nx * d, y + ny * d, z + nz_ * d, nx, ny, nz_, P.u[i * 2] * t.u, P.u[i * 2 + 1] * t.v, t.c, t.l, 0, k, 1); m.vert(x + nx * d, y + ny * d, z + nz_ * d, nx, ny, nz_, P.s[j], P.s[j + 2], [P.l[j], P.l[j + 1], P.l[j + 2]], o.dry ? 30 : 31, g > 0 ? g * 2.1 : 0, k, P.s[j + 1]); };
  for (let i = 0; i < n; i++) one(i, 1, 0); for (const i of P.i) m.ix.push(b + i); if (o.two) { for (let i = 0; i < n; i++) one(i, -1, .004); for (let i = 0; i < P.i.length; i += 3) m.ix.push(b + n + P.i[i], b + n + P.i[i + 2], b + n + P.i[i + 1]); } m.fk = was; return m;
}
/* pieces made the older way (sculpt.js) get the same two colours, except woven patterns, lights and whatever blinks */
function repaint(m, from) { for (let i = from; i < m.p.length / 3; i++) { const a = i * 4, l = m.a[a], k = m.a[a + 2]; if (l >= 14 && l < 20 || l > 29 || m.a[a + 1] > .9 || k === 26 || k === 30) continue; const ao = lerp(.72, 1, m.a[a + 3]), q = [0, 1, 2].map(j => seen(m.c[i * 3 + j]) * ao), p = dyed(q, .05); for (let j = 0; j < 3; j++) m.c[i * 3 + j] = p[0][j]; m.t[i * 2] = p[1][0]; m.t[i * 2 + 1] = p[1][2]; m.a[a] = 31; m.a[a + 1] = 0; m.a[a + 3] = p[1][1]; } }
/* cloth: plain in two colours, or woven with a pattern. u, v: how often it repeats along the piece */
function cloth(c, pat, u = 3.4, v = 1.5) { const p = tone(dyed(c), 1); if (pat && pat !== 'plain' && PATS[pat]) p.pat = { l: PATS[pat], c: C(c), u, v }; return p; }

/* ---- the trunk ---- how wide a body is at each height, in the picture's own measure */
function trunk(o) {
  const w = o.fat || 1, sh = o.wide || 1, fl = (o.flare || 1) * (o.long ? .62 : 1), hem = o.long ? .205 : o.hem ? lerp(.60, .70, clamp((o.hem - .50) / .08)) : .66, belly = max(0, w - 1);
  const rad = y => { const v = (y - .66) / .58, t = max(0, .66 - y); return (.118 + .034 * ss(.40, .85, v) * sh - .03 * ss(.85, 1, v) + (.075 * pow(1 - ss(0, .46, max(0, v)), 1.2) + t * (o.long ? .17 : .20)) * fl) * lerp(1, w, ss(1.26, 1.10, y)); }, bump = y => belly * .10 * Math.exp(-(((y - .90) / .13) ** 2));
  const at = (a, y, d = 0) => { const k = rad(y) + d; return [cos(a) * k, y, sin(a) * k * .88 + max(0, sin(a)) * bump(y)]; };
  return { w, hem, rad, bump, at, fold: (a, y) => 1 + .07 * sin(a * 7 + (o.seed || 0)) * ss(.92, .66, y) + (o.long ? .035 * sin(a * 4 + 1 + (o.seed || 0)) * ss(.8, .3, y) : 0), low: o.long ? .19 : hem * K,
    /* the same body as a distance, for things that are wrapped round it */
    f: (x, y, z) => { const q = y / K, r = rad(clamp(q, hem, 1.24)) * K, b = r * .88, s = z > 0 ? b + bump(q) * K : b; return max((sqrt((x / r) ** 2 + (z / s) ** 2) - 1) * min(r, s), y - 1.165); } };
}
function robe(m, o, q, T) {
  const P = new Ink(q), hem = T.hem, tall = 1.24 - hem, c = cloth(o.robe, o.pat, 3.4, tall * 2.6), tr = dyed(o.trim || 0xf0c050), band = dyed(o.cape || o.band || o.sash || 0x33466e), hero = o.hero, k = q; P.at(0, 0, 0, 0, 0, 0, K); P.fx = [0, 0, 1, .5];
  /* narrower where a cloak lies on it */
  const tuck = (a, y) => o.cape || o.shawl ? 1 - .24 * ss(1.08, 1.24, y) * ss(.5, -.2, sin(a)) : 1;
  const e = [.029, .075].map(t => t * 1.05), last = hero ? [e[0], e[1]] : [.022, .022];
  P.sheet(k > 1.5 ? 30 : 42, o.long ? 18 : 12, (u, v) => { const a = -u * TAU, y = lerp(hem, 1.24, v), s = T.at(a, y), f = T.fold(a, y) * tuck(a, y); return [s[0] * f, y, s[2] * f]; }, (u, v) => { const d = v * tall; return d < last[0] ? tr : d < last[1] ? band : c; });
  /* over the shoulders to the neck */
  P.sheet(26, 4, (u, v) => { const a = -u * TAU, r = lerp(T.rad(1.24), .050, sin(v * PI / 2)) * tuck(a, 1.24); return [cos(a) * r, 1.24 + (.036 - (o.cape ? .024 * max(0, .3 - sin(a)) : 0)) * sin(v * PI / 2) - .004 * (1 - v), sin(a) * r * .9]; }, c);
  /* the two fronts, crossing left over right */
  const on = (x, y, d) => { const s = T.rad(y); return sqrt(max(0, 1 - (x / s) ** 2)) * s * .88 + T.bump(y) + d; }, lap = hero ? band : tr;
  if (!o.scarf || !hero) { const s0 = o.kind && o.kind !== 'person' ? dyed(o.ruff || o.skin || 0xf4c9a2) : dyed(o.skin || 0xf4c9a2); P.sheet(6, 6, (u, v) => { const y = lerp(1.262, 1.10, v), x = (u - .5) * 2 * lerp(.056, .004, v); return [x, y, y > 1.24 ? lerp(on(x, 1.24, .010), .068, (y - 1.24) / .022)   : on(x, y, .010)]; }, s0, { flip: true }); }
  for (const s of [1, -1]) P.sheet(3, 12, (u, v) => { const y = lerp(hero ? 1.235 : 1.262, .955, v), y1 = min(y, 1.24), x = s * lerp(.062, s > 0 ? -.055 : .035, v) + (u - .5) * (hero ? .040 : .032); return [x, y, y > 1.24 ? lerp(on(x, 1.24, .014), .070, (y - 1.24) / .022) : on(x, y1, s > 0 ? .016 : .011)]; }, s > 0 ? lap : tone(lap, 1.08), { flip: true });
  if (!hero) P.sheet(2, 8, (u, v) => { const y = lerp(.90, hem + .02, v), x = -.030 + v * .012 + (u - .5) * .022, a = Math.atan2(sqrt(max(0, 1 - (x / T.rad(y)) ** 2)), x / T.rad(y)); return [x, y, on(x, y, .006) * T.fold(a, y)]; }, tr, { flip: true });
  lay(m, P, 20);
  if (o.sash !== null) { const S = new Ink(q), sc = dyed(o.sash ?? 0xe5bb6a), a0 = max(T.rad(.918), .118); S.at(0, 0, 0, 0, 0, 0, K); S.fx = [0, 0, 1, .5]; S.sheet(28, 4, (u, v) => { const a = -u * TAU, r = a0 + .025 - abs(v - .5) * .012, y = lerp(.878, .950, v); return [cos(a) * r, y + .004 * sin(a * 2), sin(a) * r * .895 + max(0, sin(a)) * T.bump(y)]; }, sc); const z = on(0, .90, .024);
    S.at(.03, .90, z).sheet(2, 5, (u, v) => [(u - .5) * .034 + v * .02, -v * .15, .012 + v * .035], sc).out(); S.at(.05, .90, z - .004).sheet(2, 5, (u, v) => [(u - .5) * .030 + v * .045, -v * .11, .014 + v * .03], sc).out(); if (o.cord && q < 1.5) S.sheet(28, 1, (u, v) => { const a = -u * TAU, r = a0 + .027; return [cos(a) * r, .910 + v * .012, sin(a) * r * .895 + max(0, sin(a)) * T.bump(.91)]; }, dyed(o.cord)); lay(m, S, 20, { two: q < 1.5 }); }
}
/* narrow trousers into soft tall boots, or paws, or low shoes */
function legs(m, o, q, T) {
  const beast = o.kind !== 'person', paw = beast && o.bare !== false, cl = dyed(o.pants ?? 0x5c4258), H = NARROW[3][1], kn = NARROW[4][1], X = abs(NARROW[3][0]) + (T.w - 1) * .05;
  for (const s of AB) { const x = X * s, up = s < 0 ? 21 : 22, ft = s < 0 ? 39 : 40, foot = (a, y) => y < .20 ? ft : up;
    if (!o.long) { const P = new Ink(q); P.fx = [0, 0, 1, .2]; P.tube([[x * .80, H + .02, -.004, .045 * T.w], [x, lerp(kn, H, .62), .002, .058 * T.w], [x, lerp(kn, H, .4), .005, .058 * lerp(1, T.w, .5)], [x, kn, 0, .0535], [x, kn - .08, -.006, .0525], ...(o.uggs ? [[x, .24, -.004, .049], [x, .12, .002, .046]] : paw ? [[x, kn - .16, -.010, .044]] : [])], cl, { nu: 12, nv: 14 }); lay(m, P, up); }
    if (o.uggs) { const n = m.p.length / 3; m.push(x, 0, .010, s * .06, .54); boot(m, s, up); m.pop(); for (let i = n; i < m.p.length / 3; i++) if (m.p[i * 3 + 1] < .16) m.a[i * 4 + 2] = ft; repaint(m, n); continue; }
    const B = new Ink(q), step = .0125 * (q < 1.3 ? 1 : q), hide = dyed(o.shoe ?? 0x8f5a42), bt = o.shoe && !o.hero ? hide : PAL.boot, sole = PAL.dark, fur = dyed(o.foot ?? o.skin ?? 0xf4c9a2), low = !o.hero && !paw && (o.seed | 0) % 3 === 1, top = paw ? -.21 : low || o.long ? -.24 : -.09; B.at(x, kn, 0, 0, 0, 0, kn / .434); B.fx = [0, 0, 1, .4];
    if (low) B.tube([[0, -.05, -.006, .058], [0, -.25, -.010, .046]], dyed(o.gaiter ?? 0xd8c7a6), { nu: 12, nv: 5, rough: .14 }); if (!paw) { const y = top + .035; B.tube([[0, y, -.005, lerp(.054, .068, ss(-.24, -.09, top))], [0, y - .020, -.005, lerp(.056, .070, ss(-.24, -.09, top))], [0, y - .045, -.005, lerp(.050, .064, ss(-.24, -.09, top))]], o.hero ? PAL.trim : tone(bt, 1.22), { nu: 12, nv: 4 }); }
    carve(B, (a, b, c) => { let d = cap(a, b, c, [0, top, -.006], [0, -.33, -.012], lerp(.045, .061, ss(-.24, -.09, top)), .041); d = smin(d, ell(a, b + .395, c - .045, paw ? .056 : .050, .042, paw ? .108 : .118), .05); if (paw && q < 1.5) for (const t of [-1, 0, 1]) d = smin(d, ell(a - t * .028, b + .408, c - .140, .020, .024, .026), .010); return smax(d, -(b + .434), .008); }, [-.09, -.46, -.12], [.09, top + .04, .20], step, (a, b) => paw ? tone(fur, .86 + clamp((b + .43) * 1.2) * .16) : b < -.418 ? sole : bt); lay(m, B, foot); }
}
/* sleeves that end in a wide soft cuff on the working hand, plainer on the other; hands with a thumb */
function arms(m, o, q, T) {
  const c = cloth(o.coat || (o.hero ? 0xf3e6cd : o.robe), o.coat ? o.coatPat : o.pat, 1.0, 1.4), tr = o.coat ? dyed(o.coatTrim || 0x3c2a30) : dyed(o.trim || 0xf0c050), kind = o.sleeve || 'wide', th = (o.arm || 1) * lerp(1, T.w, .35), gx = (T.w - 1) * .10 + ((o.wide || 1) - 1) * .11, sk = dyed(o.hand ?? o.skin ?? 0xf4c9a2), fur = dyed(o.arms ?? o.skin ?? 0xf4c9a2), big = o.kind !== 'person' ? 1.12 : 1;
  const [S, E, W] = [9, 10, 11].map(i => NARROW[i]);
  for (const s of AB) { const X = v => s * (v + gx), up = s < 0 ? 23 : 24, hd = s < 0 ? 37 : 38, work = s < 0, P = new Ink(q); P.fx = [0, 0, 1, .1]; const a = abs(S[0]), b = abs(E[0]), d = abs(W[0]), R = kind !== 'wide' && !o.hero ? [.028, .0495, .0510, .0475, .0440] : work ? [.028, .0525, .058, .0625, .0755] : o.hero ? [.028, .0505, .0530, .0505, .0485] : [.028, .0515, .0550, .0570, .0610];
    if (kind === 'roll') { P.tube([[X(a - .028), S[1] + .014, -.010, .028 * th], [X(a + .010), S[1] - .012, -.008, .0535 * th], [X(b - .004), E[1] + .03, -.012, .056 * th], [X(b + .004), E[1] - .045, -.008, .060 * th]], c, { nu: 12, nv: 9, end: tone(c, .7) }); P.tube([[X(b + .002), E[1] - .020, -.010, .061 * th], [X(b + .005), E[1] - .048, -.008, .0615 * th]], tone(c, 1.12), { nu: 12, nv: 2, cap: false }); P.tube([[X(b), E[1], -.012, .036 * th], [X(b + .012), E[1] - .10, .002, .036 * th], [X(d), W[1] - .01, .020, .026 * th]], o.wraps ? dyed(o.wraps) : fur, { nu: 10, nv: 8 }); }
    else { const z = W[1] + (work ? .030 : .012); P.tube([[X(a - .028), S[1] + .014, -.010, R[0] * th], [X(a + .010), S[1] - .014, -.008, R[1] * th], [X(b), E[1] + .010, -.014, R[2] * th], [X(lerp(b, d, .5)), lerp(E[1], z, .52), -.002, R[3] * th], [X(d), z, .014, R[4] * th]], c, { nu: 14, nv: 14, end: tone(c, .93) });
      if (work || !o.hero) { P.tube([[X(d - .002), z + .022, .012, R[4] * th * .995], [X(d), z - .001, .0142, (R[4] + .0018) * th]], tr, { nu: 14, nv: 2, cap: false }); if (R[4] > .06) P.tube([[X(d - .002), z + .02, .012, .037 * th], [X(d), z - .035, .018, .030 * th]], o.hero ? PAL.cloth : fur, { nu: 10, nv: 2 }); }
      else P.tube([[X(d), z + .035, .012, .030 * th], [X(d + .001), W[1] - .030, .018, .024 * th]], fur, { nu: 9, nv: 2 }); }
    lay(m, P, up);
    /* the hand: a soft mitten of fingers and a thumb, closed round something or hanging */
    const F = new Ink(q), hold = work && o.hold, cx = X(d + .003) - (hold ? s * gx : 0), hy = W[1] - (hold ? .050 : .044), k = big * lerp(1, th, .5); F.fx = [0, 0, 1, .1]; if (hold && gx > .01) F.tube([[X(d - .002), W[1] + .02, .012, .026], [cx, hy + .02, .026, .024]], fur, { nu: 8, nv: 3 });
    carve(F, (x, y, z) => { const p = (x - cx) * -s; if (hold) { let f = ell(x - cx, y - hy, z - .034, .0315 * k, .036 * k, .036 * k); f = smin(f, cap(p, y - hy, z, [.018, .016, .058], [-.006, .024, .072], .0125 * k, .011 * k), .008); if (q < 1.5) for (let i = 0; i < 3; i++) f = smax(f, .0035 - hypot(y - hy + .017 - i * .015, z - .070), .004); return f; }
      let f = ell(x - cx, y - hy, z - .024, .0215 * k, .036 * k, .0295 * k); f = smin(f, cap(p, y - hy, z, [.004, -.014, .024], [.012, -.052, .034], .020 * k, .0135 * k), .012); f = smin(f, cap(p, y - hy, z, [.006, .012, .044], [.016, -.024, .056], .0105 * k, .0085 * k), .008); if (q < 1.5) for (let i = 0; i < 3; i++) f = smax(f, .0028 - hypot(z - .018 - i * .011, max(0, y - hy + .026)), .004); return f; }, [cx - .055, hy - .085, -.02], [cx + .055, hy + .055, .10], .0092 * (q < 1.3 ? 1 : q), (x, y) => tone(sk, .94 + clamp((y - hy + .05) * 1.2) * .08)); lay(m, F, hd); }
}
/* one long sweep of cloth round the shoulders, open at the front, cut lower at the back. rig.js knows its shape, and moves it the way the picture does */
export const HEM = [.60, -.13, .16, .05];
function cloak(m, o, q, T, k = {}) {
  const c = cloth(k.c ?? o.cape, k.pat, 4.4, 2.4), tr = dyed(k.trim ?? o.capeTrim ?? o.trim ?? 0xf0c050), w = (k.short ? 1.13 : 1) + (T.w - 1) * .62 + ((o.wide || 1) - 1) * .6 + (o.coat ? .06 : 0), short = k.short || 0, P = new Ink(q); P.at(0, 0, 0, 0, 0, 0, K); P.fx = [0, 0, 1.2, .8];
  P.sheet(56, short ? 9 : 18, (u, v) => { const sr = ss(.02, .30, short ? v * .55 : v), o1 = lerp(.45, k.shut ? .35 : 1.30, sr), o2 = lerp(.40, k.shut ? .30 : .34, sr), a = PI / 2 + o1 + u * (TAU - o1 - o2), f = sin(a), c_ = cos(a), low = HEM[0] + HEM[1] * max(0, -f) + HEM[2] * max(0, f) + HEM[3] * c_, hem = short ? lerp(1.0, .93, max(0, -f)) + .03 * c_ + .012 * sin(a * 9) : low, y = lerp(1.292, hem, pow(v, .94)), V = short ? pow(clamp((1.292 - y) / (1.292 - low)), 1.064) : v, sh = 1 - pow(1 - clamp(V / .26), 2.2), fl = pow(V, 1.5), w9 = sin(a * 8 + 1.3 + .5 * sin(a * 3)), fold = (abs(w9) * -1 + .5) * .050 * ss(.18, 1, V) + sin(a * 3 + .4) * .014 * V, rx = (lerp(.080, .226, sh) + fl * .085 + fold) * lerp(1, w, sh), rz = (lerp(.078, .128, sh) + fl * .150 + fold) * lerp(1, w, sh); return [c_ * rx, y - .035 * sh * (1 - sh), f * rz + max(0, f) * T.bump(max(.8, y))]; },
    (u, v) => o.torn ? c : v > .955 || u < .012 || u > .988 ? tr : c); lay(m, P, 41, { two: 1 });
  if (!k.shut && !o.scarf) { const B = new Ink(q); B.at(.030, 1.215, .118, 0, 0, 0, 1).block(.026, .026, .012, PAL.trim, .002, .006).out(); lay(m, B, 41); }
}
function layers(m, o, q, T) {
  if (o.coat) { const c = cloth(o.coat, o.coatPat, 3, 2), tr = dyed(o.coatTrim || 0x3c2a30), P = new Ink(q), low = (o.coatLow ?? (o.long ? .42 : .50)) / K, y1 = 1.262; P.at(0, 0, 0, 0, 0, 0, K); P.fx = [0, 0, 1.1, .6]; P.sheet(44, 12, (u, v) => { const y = lerp(y1, low, v), op = lerp(.42, .24, ss(0, .2, v)) + .10 * ss(.5, 1, v), a = PI / 2 + op + u * (TAU - 2 * op), y0 = min(y, 1.24), r = lerp(T.rad(max(y0, T.hem)), .150, ss(1.0, .9, y) * ss(.80, .9, y) * .6) + .034 + .014 * pow(abs(u - .5) * 2, 8) + ss(1.0, low, y) * .032 + .012 * sin(a * 9 + 1) * ss(.3, 1, v), k = y > 1.24 ? lerp(1, .72, (y - 1.24) / .022) : 1; return [cos(a) * r * k, y + .008 * sin(a * 3) * v, (sin(a) * r * .89 + max(0, sin(a)) * T.bump(y)) * k]; }, (u, v) => v > .955 || u < .030 || u > .970 ? tr : c); lay(m, P, 20, { two: 1 }); }
  if (o.apron) { const c = dyed(o.apron), P = new Ink(q), blots = [0xd9583a, 0x3f7dae, 0xe8b13c].map(h => dyed(h)); P.at(0, 0, 0, 0, 0, 0, K); P.fx = [0, 0, 1, .5]; const low = max(T.hem + .05, .56); P.sheet(16, 16, (u, v) => { const y = lerp(1.13, low, v), half = lerp(.44, 1.02, ss(1.02, .93, y)), a = PI / 2 + (u - .5) * 2 * half, r = max(T.rad(y), (T.rad(.918) + .027) * ss(.97, .945, y) * ss(.80, .87, y)) + .012; return [cos(a) * r * T.fold(a, y), y, (sin(a) * r * .89 + T.bump(y)) * T.fold(a, y)]; }, (u, v) => { if (o.blots) { const n = nz(u * 9 + 3, v * 11); if (n > .74) return blots[Math.floor(nz(u * 3, v * 3) * 2.99)]; } return u < .06 || u > .94 || v > .96 ? tone(c, .84) : c; }, { flip: true });
    for (const s of AB) P.tube([[s * .052, 1.12, T.rad(1.12) * .82, .008], [s * .062, 1.225, .070, .008], [s * .050, 1.262, -.035, .008]], tone(c, .84), { nu: 5, nv: 8 }); P.sheet(5, 3, (u, v) => { const y = lerp(.80, .72, v), a = PI / 2 + (u - .5) * .62, r = T.rad(y) + .020; return [cos(a) * r, y, sin(a) * r * .89 + T.bump(y)]; }, tone(c, .88), { flip: true }); lay(m, P, 20, { two: q < 1.5 }); }
  if (o.scarf) scarf(m, o, q);
  if (o.shawl) cloak(m, o, q, T, { c: o.shawl, trim: o.shawlTrim ?? o.trim ?? 0xf3e6cd, pat: o.shawlPat, short: 1, shut: 1 });
  if (o.cape) cloak(m, o, q, T);
  if (o.bag) { const c = dyed(o.bag), P = new Ink(q), x = .225 + (T.w - 1) * .12; P.at(0, 0, 0, 0, 0, 0, K); P.fx = [0, 0, 1, .3]; P.at(x, .80, -.03, .25, 0, .10).block(.075, .16, .20, c, .006, .02).at(.02, .02, 0).block(.05, .10, .206, mixp(c, PAL.earth, .6), .004, .012).out().out(); lay(m, P, 34); const S = new Ink(q); S.at(0, 0, 0, 0, 0, 0, K); S.fx = [0, 0, 1, .3]; const g = 1 + (T.w - 1) * .8; S.tube([[.21 * g, .88, -.03, .012], [.13 * g, 1.10, .125 * g, .012], [-.09, 1.255, .055, .012], [-.02, 1.20, -.13 * g, .012], [.17 * g, .98, -.13 * g, .012], [.215 * g, .88, -.05, .012]], c, { nu: 6, nv: 24 }); lay(m, S, 20); }
  /* the small things people wear, as they always were */
  if (o.beads || o.plates || o.gourd || o.fishes || o.pack) { const n = m.p.length / 3, R = fine({ far: q > 2, mid: q > 1.5 && q <= 2, res: .03 }), Bx = .22 * T.w; worn(m, { beads: o.beads, plates: o.plates, gourd: o.gourd, fishes: o.fishes, pack: o.pack, coat: o.coat, seed: o.seed }, R, { f: T.f, w: T.w, hem: T.low, coated: 1 }, { lo: [-Bx, T.low, -Bx], hi: [Bx, 1.16, Bx], res: .03 }, null); repaint(m, n); }
}
/* a wrap, and two tails that follow by themselves: small ropes, worked out in rig.js */
export const TAIL = { n: 6, at: [.03 * K, 1.235 * K, -.108 * K], gap: .05 * K, w: .062 * K, len: [.50 * K, .41 * K] };
function scarf(m, o, q) {
  const c = dyed(o.scarf), end = o.scarf === 0xf3e6cd ? PAL.scarf : PAL.cream, P = new Ink(q), Q = []; P.at(0, 0, 0, 0, 0, 0, K); P.fx = [0, 0, 1.2, .2]; for (let i = 0; i <= 12; i++) { const a = i / 12 * TAU; Q.push([cos(a) * .080, 1.268 + .014 * sin(a * 2 + 1) - .012 * sin(a), sin(a) * .076 + .004, .040 + .006 * sin(a * 3)]); } P.tube(Q, c, { nu: 10, nv: 36, cap: false, rough: .15 }); P.tube([[.02, 1.262, -.082, .034], [.028, 1.235, -.098, .026]], c, { nu: 8, nv: 3 }); lay(m, P, 36);
  for (const k of [0, 1]) { const S = new Ink(q); S.fx = [0, 0, 1.4, .3]; S.sheet(2, 11, (u, v) => [TAIL.at[0] + (k - .5) * TAIL.gap + (u - .5) * TAIL.w * (.72 + .5 * v), TAIL.at[1] - v * TAIL.len[k], TAIL.at[2] - .01 - v * .05 + (abs(u - .5) < .3 ? .004 : 0)], (u, v) => v > .95 ? end : c); lay(m, S, 42 + k, { two: 1 }); }
}

/* ---- the head ---- measured from the middle of the skull */
export function skull(o) { const kid = o.age === 'kid' || o.small ? 1 : 0, old = o.age === 'old' ? 1 : 0, j = o.jaw ?? (o.build === 'broad' || o.build === 'proud' ? 1.08 : 1), nose = o.nose || (kid ? .85 : old ? 1.25 : 1);
  const f = (x, y, z) => { let d = ell(x, y, z, .099, .120, .106); d = smin(d, ell(x, y + .064 - kid * .010, z - .022, .060 * j + kid * .006, .070 - kid * .008, .076), .045); d = smin(d, ell(x, y + .020, z - .113, .0105 * nose, .015 * nose, .019 * nose), .012); for (const s of AB) { d = smin(d, ell(x - s * .100, y + .008, z + .008, .014, .028, .020), .010); if (old) d = smin(d, ell(x - s * .052, y + .044, z - .066, .026, .018, .024), .02); } return d; }; return f; }
export const reach = (f, x, y) => { let z = .16; for (let i = 0; i < 40; i++) { const d = f(x, y, z); if (d < .0006) break; z -= d * .8; } return z; };
/* eyes as in the picture: two dark ovals with one light in each, laid on the skin. They blink (part 26), so they are kept as plain dark and not as a pair. P0: where the head sits */
export function eyes(m, f, o, q) {
  const X = o.ex ?? .040, Y = o.ey ?? .001, r = o.er ?? 1, st = o.eyes || 'dot', on = (x, y) => reach(f, x, y), INK = C(0x150c14), P = new Ink(q), far = q > 2; P.fx = [0, 0, 1, 0]; const up = () => [0, 0, 1];
  const disc = (x0, y0, a, b, d, c, n, cut, e = 0) => { const i0 = m.p.length / 3; m.fu = Y; const N = max(5, Math.round(n / q)); m.vert(x0, y0, on(x0, y0) + d + .0008, 0, 0, 1, 0, 0, c, L.plain, e, 26); for (let i = 0; i <= N; i++) { const t = i / N * TAU, x = x0 + cos(t) * a, y = min(cut ?? 9, y0 + sin(t) * b); m.vert(x, y, on(x, y) + d, 0, 0, 1, 0, 0, c, L.plain, e, 26); if (i) m.ix.push(i0, i0 + i, i0 + i + 1); } m.fu = undefined; };
  for (const s of AB) { const x = s * X;
    if (st === 'happy') P.sheet(10, 1, (u, v) => { const t = (u - .5) * 2, a = x + t * .0185 * r, b = Y + .010 * r - t * t * .014 * r + (v - .5) * .0075 * (1.1 - abs(t) * .6); return [a, b, on(a, b) + .0026]; }, PAL.ink, { nor: up });
    else { const cut = st === 'sleepy' ? Y + .0045 * r : undefined; if (o.ring) disc(x, Y, .0178 * r, .0225 * r, .0014, mixc(C(o.ring), C(0xfff0cf), .35), 14, cut, .08); disc(x, Y, .0120 * r, .0205 * r, .0022, INK, 14, cut); if (o.iris && o.iris !== 0x7a4a2a && !far) disc(x, Y - .0085 * r, .0082 * r, .0085 * r, .0030, C(o.iris), 10, cut); if (!far) { disc(x - .003, Y + .0085 * r - (cut ? .006 : 0), .0036 * r, .0045 * r, .0038, C(0xffffff), 8, cut, .5); } else disc(x - .003, Y + .008, .0045, .0055, .0040, C(0xffffff), 5, cut, .5);
      if (cut) P.sheet(8, 1, (u, v) => { const t = (u - .5) * 2, a = x + t * .0165 * r, b = cut + .001 - t * t * .003 + (v - .5) * .0050; return [a, b, on(a, b) + .0036]; }, PAL.ink, { nor: up }); if (o.lash && !far) P.sheet(4, 1, (u, v) => { const a = x + s * (.0105 + u * .0095) * r, b = Y + (.011 + u * .008) * r + (v - .5) * .0042 * (1 - u * .8); return [a, b, on(a, b) + .0034]; }, PAL.ink, { nor: up, flip: s < 0 }); }
    if (o.brow !== null) { const t = o.browT ?? 0, bc = dyed(o.brow ?? o.hair ?? 0x4a2a1c), th = (o.browR ?? .0105) / .0105 * .0065, y0 = Y + (o.browY ?? .039); P.sheet(6, 1, (u, v) => { const x1 = s * (.024 + u * .032) * (X / .040), y = y0 + .008 * sin(u * 2.6) - t * (u - .5) * .05 + (v - .5) * th * sin(u * 2.6 + .3); return [x1, y, on(x1, y) + .003]; }, bc, { nor: up, flip: s < 0 }); } }
  lay(m, P, 25, { dry: 1 });
}
function lips(m, f, o, q, y0 = -.058, w = 1, c = pair('#a84a50', '#6d2f45')) {
  const on = (x, y) => reach(f, x, y), P = new Ink(q), M = o.mouth || 'smile', curve = { smile: u => -.005 * sin(u * PI), flat: () => 0, smirk: u => .006 * (u - .4) * abs(u), grim: u => .004 * sin(u * PI), cat: u => -.0045 * abs(sin(u * TAU)), wide: u => -.012 * sin(u * PI) }[M] || (u => -.005 * sin(u * PI)); P.sheet(M === 'cat' ? 14 : 8, 1, (u, v) => { const x = (u - .5) * .026 * w, y = y0 + curve(u) + (v - .5) * .0045 * (q > 2 ? 1.6 : 1); return [x, y, on(x, y) + .002]; }, o.lipC ? dyed(o.lipC) : c, { nor: () => [0, 0, 1] }); lay(m, P, 25, { dry: 1 });
  /* opens when they talk */
  m.fk = 30; m.fu = y0 - .003; m.ball(0, y0 - .003, on(0, y0 - .003) - .0020, .0100 * w, .0022, .0046, 0x5a1a20, L.plain, { n: 4, seg: 8 }); m.fu = undefined; m.fk = 0;
}
const FRINGE = {
  side: [[[.030, .085, .082], [-.050, .040, .100], .018], [[.030, .085, .082], [-.086, .018, .072], .017], [[.034, .085, .080], [.058, .038, .092], .016], [[.034, .085, .075], [.088, .010, .068], .015]],
  soft: [[[-.010, .092, .080], [-.066, .024, .086], .019], [[-.006, .092, .082], [-.032, .034, .106], .019], [[.006, .092, .082], [.006, .036, .110], .018], [[.012, .092, .082], [.040, .032, .102], .019], [[.016, .092, .080], [.074, .020, .080], .018]],
  spiky: [[[-.020, .098, .074], [-.078, .014, .084], .019], [[-.010, .098, .078], [-.044, .018, .106], .017], [[.0, .098, .078], [-.008, .026, .114], .016], [[.012, .098, .078], [.030, .014, .110], .017], [[.020, .098, .074], [.072, .010, .090], .019]],
  back: [],
};
function hair(m, o, q, at) {
  const S = o.style || 'bob', hc = dyed(o.hair ?? 0x2a1b18), fr = o.fringe || 'soft', under = /straw|cone|sack|cap|leaf|witch|hood/.test(o.hat || ''), H = at(new Ink(q)), back = fr === 'back' || S === 'topknot'; H.fx = [0, 0, 1.3, .6]; const col = (x, y, z) => tone(hc, .92 + .22 * nz(x * 60 + 9, y * 8));
  const nape = { pony: [[0, -.05, -.095], [.02, -.13, -.120], .046, .036], short: [[0, -.03, -.075], [0, -.095, -.082], .072, .046], messy: [[0, -.03, -.075], [0, -.100, -.086], .076, .050], bun: [[0, -.02, -.085], [0, -.070, -.080], .066, .040], twin: [[0, -.02, -.080], [0, -.072, -.080], .068, .042], topknot: [[0, -.02, -.080], [0, -.080, -.080], .064, .040], braids: [[0, -.03, -.075], [0, -.085, -.080], .072, .046] }[S], bob = S === 'bob' || S === 'long', thin = S === 'thin';
  const tufts = S === 'messy' && !under ? [[-.02, .10, .01, -.040, .160, .030], [.04, .10, -.01, .072, .152, .012], [0, .11, -.04, .010, .168, -.050], [-.06, .08, -.03, -.108, .120, -.036], [.07, .07, -.03, .122, .104, -.050], [-.05, .06, -.08, -.082, .092, -.142], [.04, .07, -.09, .062, .106, -.152], [0, .02, -.11, .012, .030, -.166], [-.09, .0, -.03, -.134, -.008, -.050], [.09, .01, -.03, .134, .004, -.056], [-.05, -.05, -.09, -.076, -.086, -.142], [.05, -.05, -.09, .078, -.080, -.146]] : S === 'short' && !under ? [[-.02, .10, -.01, -.034, .150, .010], [.03, .10, -.03, .050, .146, -.020], [0, .08, -.08, .004, .118, -.128]] : [];
  carve(H, (x, y, z) => {
    if (thin) { let d = ell(x, y - .004, z + .018, .114, .096, .120); d = smax(d, y - .034 - max(0, -z) * .15, .014); return smax(d, z - .012, .014); }
    let d = ell(x, y - .018, z + .014, .114, .122, .118); const w = .030 + .012 * sin(x * 60), side = z - lerp(-.030, .046, ss(-.012, .050, y)) + ss(-.02, -.07, y) * .02, cut = smin(side, -(y - (back ? .066 + .012 * cos(x * 50) : .052 + w * abs(x) * 3)), .012); d = smax(d, cut, .010); if (nape) d = smax(d, -(y + (S === 'pony' ? .11 : .075)) - .012 * sin(x * 70 + 1), .02);
    if (bob) { const lowY = -.092 + .008 * sin(x * 55 + z * 30); let b = ell(x, y + .020, z + .020, .124, .140, .112); b = smax(b, lowY - y, .012); b = smax(b, z - .034 + max(0, -y) * .10, .014); d = smin(d, b, .02); }
    if (!back) for (const s of AB) d = smin(d, cap(x, y, z, [s * .100, .03, .055], [s * .104, bob ? -.115 : S === 'bun' || S === 'twin' ? -.070 : -.085, .058], .017, .006), .018);
    for (const [a, b, r] of FRINGE[back ? 'back' : fr] || FRINGE.soft) d = smin(d, cap(x, y, z, a, b, r, .004), .008);
    if (nape) d = smin(d, cap(x, y, z, nape[0], nape[1], nape[2], nape[3]), .03); for (const t of tufts) d = smin(d, cap(x, y, z, [t[0], t[1], t[2]], [lerp(t[0], t[3], .80), lerp(t[1], t[4], .80) - .010, lerp(t[2], t[5], .80) - .014], .044, .006), .024);
    if (!under) { if (S === 'bun') d = smin(d, ell(x, y - .118, z + .078, .050, .046, .048), .008); if (S === 'twin') d = smin(d, ell(abs(x) - .084, y - .104, z + .034, .040, .040, .040), .007); if (S === 'topknot') { d = smin(d, cap(x, y, z, [0, .12, -.040], [0, .172, -.052], .022, .024), .010); d = smin(d, cap(x, y, z, [0, .170, -.052], [.014, .214, -.094], .022, .005), .008); d = smin(d, cap(x, y, z, [0, .170, -.052], [-.028, .200, -.080], .016, .004), .006); } }
    return d; }, [-.16, bob ? -.16 : -.18, -.19], [.16, S === 'topknot' && !under ? .24 : S === 'messy' || S === 'bun' ? .19 : .15, .13], .0105 * (q < 1.3 ? 1 : q), col); lay(m, H, 25);
  const T = at(new Ink(q)), bow = dyed(o.bow || 0xc2453a), tie = (x, y, z, r) => T.tube([[x, y + .010, z, r], [x + .002, y - .010, z - .004, r + .001]], bow, { nu: 9, nv: 2 }); T.fx = [0, 0, 1.3, .6];
  /* a braid: three strands seen as one rope that swells and narrows */
  const braid = (P, n) => { const L = [], N = P.length - 1; for (let i = 0; i <= n * 2; i++) { const u = i / (n * 2) * N, k = min(N - 1, Math.floor(u)), t = u - k, a = P[k], b = P[k + 1]; L.push([lerp(a[0], b[0], t) + (i % 4 < 2 ? .003 : -.003), lerp(a[1], b[1], t), lerp(a[2], b[2], t), lerp(a[3], b[3], t) * (i % 2 ? 1.10 : .86)]); } T.tube(L, (u, v) => tone(hc, .90 + .26 * nz(u * 7, v * n * 5)), { nu: 9, nv: n * 5 }); };
  if (S === 'pony') { T.tube([[.02, -.13, -.120, .032], [.035, -.20, -.150, .040], [.03, -.30, -.158, .036], [.045, -.40, -.150, .010]], (u, v) => tone(hc, .90 + .22 * nz(u * 7, v * 9)), { nu: 9, nv: 14, rough: .25 }); T.tube([[.018, -.128, -.118, .036], [.022, -.148, -.127, .037]], bow, { nu: 9, nv: 2 }); }
  if (S === 'braids') for (const s of AB) { braid([[s * .098, -.045, .002, .022], [s * .116, -.12, .026, .027], [s * .118, -.22, .062, .025], [s * .108, -.31, .086, .018]], 6); T.tube([[s * .108, -.303, .085, .017], [s * .108, -.318, .087, .017]], bow, { nu: 8, nv: 1 }); T.tube([[s * .108, -.31, .086, .014], [s * .107, -.34, .090, .018], [s * .105, -.37, .092, .003]], hc, { nu: 7, nv: 5 }); }
  if (S === 'long') { const bk = o.cape || o.coat ? .045 : 0; for (const [x, y, r] of [[-.088, -.40, .036], [-.046, -.47, .044], [.004, -.50, .046], [.052, -.46, .044], [.090, -.41, .036]]) T.tube([[x * .92, .0, -.088 + abs(x) * .3, r * .8], [x, -.12, -.105 - bk * .5 + abs(x) * .3, r], [x * 1.12, -.28, -.128 - bk + abs(x) * .25, r * .95], [x * 1.0 + .006, y, -.138 - bk * 1.3, .004]], (u, v) => tone(hc, .92 + .24 * nz(u * 9 + x * 40, v * 3)), { nu: 9, nv: 12, rough: .12 }); }
  if (!under && S === 'bun') { T.tube([[-.075, .150, -.075, .0055], [.085, .100, -.082, .0045]], PAL.scarf, { nu: 5, nv: 2 }); tie(0, .086, -.072, .036); } if (!under && S === 'topknot') tie(0, .138, -.044, .027); if (!under && S === 'twin') for (const s of AB) T.tube([[s * .066, .076, -.030, .030], [s * .072, .086, -.031, .030]], bow, { nu: 9, nv: 1 });
  if (T.p.length) lay(m, T, 44);
}
/* wide, woven, and a little tired, with a red band */
const HATTED = {
  cone(P, o) { P.at(.004, .062, -.012, 0, -.10, .07); const h = o.hatC ? dyed(o.hatC) : PAL.hat, cone = (u, v, k) => { const a = -u * TAU, r = .335 * v * (1 + .025 * sin(a * 3 + .8) + .012 * sin(a * 7)), y = .152 * pow(1 - v, 1.18) + .010 * sin(a * 2 + 1) * v * v - .018 * pow(v, 6); return [cos(a) * r, y - k, sin(a) * r]; };
    P.sheet(48, 22, (u, v) => cone(u, v, 0), (u, v) => tone(mixp(h, PAL.thatch, (Math.floor(v * 11) % 2 ? .42 : .08) + .25 * nz(u * 46, v * 6)), v > .955 ? .78 : 1), { flip: true }); P.sheet(40, 8, (u, v) => cone(u, v * .985, .016), tone(h, .72)); P.sheet(48, 1, (u, v) => cone(u, 1, v * .017), PAL.thatch2, { flip: true }); P.sheet(30, 2, (u, v) => { const q = cone(u, .335 + .10 * v, 0); return [q[0] * 1.012, q[1] + .004, q[2] * 1.012]; }, o.band ? dyed(o.band) : PAL.scarf, { flip: true }); P.tube([[0, .150, 0, .014], [0, .172, 0, .010]], o.band ? dyed(o.band) : PAL.scarf, { nu: 7, nv: 2 }); P.out(); },
  /* a round crown and a brim that dips */
  straw(P, o) { const q = P.q || 1; P.at(0, .070, -.012, 0, -.08, -.05); const h = o.hatC ? dyed(o.hatC) : PAL.hat, form = (u, v, k) => { const a = -u * TAU, t = v < .45 ? v / .45 : (v - .45) / .55, r = v < .45 ? .112 * sin(t * PI / 2) : lerp(.114, .262, t) * (1 + .03 * sin(a * 3 + .5)), y = v < .45 ? .090 * pow(cos(t * PI / 2), .55) : -.004 - .030 * t * t + .016 * sin(a * 2 + .7) * t; return [cos(a) * r, y - k, sin(a) * r]; };
    P.sheet(40, 22, (u, v) => form(u, v, 0), (u, v) => tone(mixp(h, PAL.thatch, (Math.floor(v * 13) % 2 ? .42 : .08) + .25 * nz(u * 46, v * 6)), v > .965 ? .8 : 1), { flip: true }); P.sheet(36, 5, (u, v) => form(u, .45 + v * .545, .012), tone(h, .70)); P.sheet(40, 1, (u, v) => form(u, 1, v * .014), PAL.thatch2, { flip: true }); const w = .004 * max(0, q - 1.4); P.sheet(q > 1.4 ? 40 : 30, 1, (u, v) => { const a = -u * TAU, r = lerp(.1165, .110, v) + w; return [cos(a) * r, .000 + v * .030, sin(a) * r]; }, o.band ? dyed(o.band) : PAL.scarf); P.out(); },
};
/* the lantern staff: one crooked stick and a paper lamp on a string. The grip is the middle of it */
export const paper = (P, h, r, ry = r * 1.15) => { P.sheet(18, 14, (u, v) => { const a = -u * TAU, k = pow(max(0, sin(v * PI)), .55), rr = max(.32 * r, r * k) * (1 + .035 * sin(v * 14 * PI)); return [cos(a) * rr, h + (v - .5) * 2 * ry, sin(a) * rr]; }, (u, v) => { const t = abs(v - .42) * 1.7; return [[1, lerp(.86, .52, t), lerp(.52, .20, t)], [1, .7, .4]]; }, { fx: (u, v) => [0, 1.55 - abs(v - .45) * 1.1, 0, 0] }); for (const s of AB) P.tube([[0, h + s * (ry * .93), 0, r * .42], [0, h + s * (ry * 1.08), 0, r * .40]], PAL.dark, { nu: 10, nv: 1 }); };
PIVOT.staff = [-.020 * K, .81 * K, .238 * K];
HOLD.staff = (m, R) => { const q = R.lo ? 2.2 : R.mid ? 1.6 : 1, P = new Ink(q); /* the shaft bends a little; it is the bend that lies in the fist */ P.at(-.016 * K, 0, 0, 0, 0, 0, K); P.fx = [0, 0, 1, .7]; P.tube([[.01, -1.035, 0, .017], [-.012, -.55, .006, .016], [.012, 0, 0, .017], [-.006, .42, .006, .015], [.0, .72, .0, .015], [.015, .86, .07, .014], [.0, .90, .17, .012], [-.01, .85, .25, .010], [-.004, .81, .235, .008]], PAL.wood, { nu: 8, nv: 44, rough: .35 }); P.tube([[0, .60, 0, .021], [0, .66, 0, .021]], PAL.scarf, { nu: 8, nv: 2 }); lay(m, P, 31);
  const Q = new Ink(q); Q.at(...PIVOT.staff, 0, 0, 0, K); Q.tube([[0, 0, 0, .004], [0, -.075, 0, .004]], PAL.dark, { nu: 4, nv: 1 }); paper(Q, -.175, .085, .098); Q.tube([[0, -.275, 0, .005], [0, -.345, 0, .012], [0, -.375, 0, .002]], PAL.scarf, { nu: 6, nv: 4 }); lay(m, Q, 32); };
/* what is carried was modelled for the other hand: turn it over, and in towards the slimmer body */
export const SHIFT = GRIP[0] - NARROW[15][0];
function over(m, from, ix) { for (let i = from; i < m.p.length / 3; i++) { m.p[i * 3] = SHIFT - m.p[i * 3]; m.n[i * 3] *= -1; } for (let i = ix; i < m.ix.length; i += 3) { const t = m.ix[i]; m.ix[i] = m.ix[i + 1]; m.ix[i + 1] = t; } }
/* the same for a finished model of something held. What the other hand holds goes to the other hand */
export function rightHand(g) { const h = g.clone(), P = h.attributes.position.array, N = h.attributes.normal.array, A = h.attributes.aux.array, X = h.index.array; for (let i = 0, k = 0; i < P.length; i += 3, k += 4) { const b = A[k + 2], off = b === 23 || b === 37; P[i] = (off ? -SHIFT : SHIFT) - P[i]; N[i] *= -1; if (b === 23 || b === 37) A[k + 2]++; else if (b === 24 || b === 38) A[k + 2]--; } for (let i = 0; i < X.length; i += 3) { const t = X[i]; X[i] = X[i + 1]; X[i + 1] = t; } return h; }

const KNEES = [0x5c4258, 0x64483e, 0x46505a, 0x6a5844, 0x4e5a46, 0x5a4060];
/* beasts keep the heads they always had, a little smaller on these slimmer necks */
const HEAD = { frog: .92, bear: .94, tanuki: .93, fox: .92, cat: .93, bunny: .93, mouse: .95 };
export function figure(o = {}) {
  o = { ...SHAPE[o.seed], ...o }; const kind = o.kind || 'person', beast = kind !== 'person', sd = o.seed || 1, n = { ...o, kind, seed: sd }, m = new MB(sd), q = o.far ? 2.7 : o.mid ? 1.75 : clamp((o.res || .036) / .030, .9, 1.35) * max(1, detail.k * .9), F = o.fur ? [o.fur, o.fur2 ?? FUR[kind]?.[1], o.fur3 ?? FUR[kind]?.[2]] : FUR[kind];
  n.robe ??= 0x35608c; n.pants ??= KNEES[sd % KNEES.length]; n.sleeve ??= o.apron || o.pack ? 'roll' : o.long || /blossom|star/.test(o.pat || '') ? 'wide' : ['wide', 'fit', 'wide'][sd % 3]; if (n.trim === undefined) n.trim = [0xf0c050, 0xf3e6cd, 0x8a2f34, 0x33466e, 0xe8875a, 0x5a3a5c][sd % 6];
  if (beast) { n.fat ??= kind === 'tanuki' || kind === 'bear' ? 1.26 : kind === 'frog' ? 1.16 : 1.0; n.skin = F[0]; n.ruff = F[1]; n.hand = kind === 'tanuki' || kind === 'fox' ? F[2] : F[0]; n.arms = F[0]; n.foot = n.hand; n.bare ??= true; } else n.skin ??= 0xf4c9a2;
  const T = trunk(n), R = fine(o); robe(m, n, q, T); legs(m, n, q, T); arms(m, n, q, T); layers(m, n, q, T);
  if (beast) { const from = m.p.length / 3, hk = HEAD[kind] * (o.age === 'kid' || o.small ? 1.10 : 1) * (o.headK || 1), low = { frog: o.hat === 'leaf' || o.hat === 'sack' ? .012 : .076, tanuki: .006, cat: .004 }[kind] || 0; m.push(0, 1.192 - 1.262 * hk + (kind === 'frog' ? -.010 : 0), .004, 0, hk); const f = beastHead(m, { ...n, ink: (m, f, e) => { const c = hex(n.eyeOn ?? (kind === 'tanuki' ? F[2] : F[0])); eyes(m, f, { ...e, er: (e.er || 1) * 1.12, ring: (c[0] * .3 + c[1] * .5 + c[2] * .2 < .52 || kind === 'frog') && e.iris, iris: null, brow: o.brow ?? null }, q); } }, R, F); m.fk = 25; if (o.hat && HATTED[o.hat]) { const P = new Ink(q); P.at(0, 1.402 + low + (kind === 'frog' ? .0 : .010), -.012, 0, 0, 0, 1.10); HATTED[o.hat](P, n); lay(m, P, 25); } else if (o.hat && HATS[o.hat]) { m.push(0, 1.468 + low, 0, 0, kind === 'frog' ? 1.10 : 1); HATS[o.hat](m, n, R); m.pop(); } for (const e of [].concat(o.face || [])) EXTRA[e]?.(m, f, { ...n, ey: 1.390, ex: .053 }, R); m.pop(); repaint(m, from); }
  else { const hk = (o.age === 'kid' || o.small ? 1.17 : o.age === 'old' ? 1.02 : 1) * (o.headK || 1), cy = 1.195 + (1.40 * K - 1.195) * hk, k = K * hk, at = P => P.at(0, cy, .005 * K, 0, 0, 0, k), f = skull(n), sk = dyed(n.skin), P = at(new Ink(q)), hot = mixp(sk, pair('#f58f78', '#b0586c'), .85); P.fx = [0, 0, 1, .15];
    const nk = (x, y, z) => cap(x, y, z, [0, -.08, -.02], [0, -.20 / hk, -.02], .042, .046), neckOf = (x, y, z) => { const a = x / k, b = (y - cy) / k, c = (z - .005 * K) / k; return nk(a, b, c) < f(a, b, c) - .004 ? 36 : 25; };
    carve(P, (x, y, z) => smin(f(x, y, z), nk(x, y, z), .025), [-.13, -.21, -.13], [.13, .14, .15], .0085 * (q < 1.3 ? 1 : q), (x, y, z) => mixp(sk, hot, ss(.030, .010, hypot(abs(x) - .056, (y + .036) * 1.4)) * (z > .04 ? o.blush === 0 ? .25 : .75 : 0))); lay(m, P, neckOf);
    if (o.style !== 'none') hair(m, n, q, at);
    /* the face is drawn in the head's own measure and set in place */
    m.push(0, cy, .005 * K, 0, k); eyes(m, f, n, q); lips(m, f, n, q);
    if (o.freckles && q < 2) { const D = new Ink(q); for (const s of AB) for (let i = 0; i < 4; i++) { const x = s * (.034 + i * .011), y = -.030 - (i % 2) * .009; D.sheet(5, 1, (u, v) => { const a = -u * TAU; return [x + cos(a) * .0026 * v, y + sin(a) * .0026 * v, reach(f, x, y) + .002]; }, pair('#c77a52', '#8a4a4a'), { nor: () => [0, 0, 1], nu0: 5 }); } lay(m, D, 25, { dry: 1 }); }
    if (/beard/.test([].concat(o.face || []).join())) { const B = new Ink(q), bc = dyed(o.beardC || 0xe8e4dc); B.fx = [0, 0, 1.2, .5]; carve(B, (x, y, z) => { const a = abs(x); let d = ell(x, y + .098, z - .066, .052, .034, .036); d = smin(d, cap(a, y, z, [.076, -.030, .030], [.050, -.090, .058], .014, .022), .02); d = smin(d, cap(x, y, z, [0, -.105, .085], [.008, -.235, .100], .036, .005), .02); d = smin(d, cap(a, y, z, [.004, -.046, .118], [.044, -.062, .092], .0105, .004), .006); return d + sin(x * 190 + y * 30) * .0014; }, [-.11, -.26, -.01], [.11, .0, .15], .0095 * (q < 1.3 ? 1 : q), (x, y) => tone(bc, .88 + clamp((y + .25) * .7) * .14)); lay(m, B, 25); }
    if (o.hat && HATTED[o.hat]) { const H = new Ink(q); HATTED[o.hat](H, n); lay(m, H, 25); }
    m.pop();
    /* other hats and small things were made for a bigger head, so they are set down on this one */
    const old = m.p.length / 3, g = .108 / .1335 * hk, gy = cy + .016 * k - 1.411 * g, F2 = (x, y, z) => f(x * g / k, (y * g + gy - cy) / k, (z * g - .002) / k) * k / g; m.push(0, gy, 0, 0, g); m.fk = 25; if (o.hat && HATS[o.hat] && !HATTED[o.hat]) { m.push(0, 1.462, 0); HATS[o.hat](m, n, R); m.pop(); } for (const e of [].concat(o.face || [])) if (e !== 'beard') EXTRA[e]?.(m, F2, { ...n, ey: (cy + .001 * k - gy) / g, ex: .040 * k / g }, R); m.pop(); repaint(m, old); }
  m.fk = 0; if (o.hold && HOLD[o.hold]) { const from = m.p.length / 3, ix = m.ix.length; m.push(...GRIP); m.fk = 31; HOLD[o.hold](m, R); m.fk = 0; m.pop(); repaint(m, from); over(m, from, ix); }
  /* eyes shut and mouths open about their own middle, wherever the head has been put */
  for (const part of [26, 30]) { let lo = 9, hi = -9; for (let i = 0; i < m.p.length / 3; i++) if (m.a[i * 4 + 2] === part) { lo = min(lo, m.p[i * 3 + 1]); hi = max(hi, m.p[i * 3 + 1]); } for (let i = 0; i < m.p.length / 3; i++) if (m.a[i * 4 + 2] === part) m.t[i * 2] = (lo + hi) / 2; }
  const g = m.geo(), p = PIVOT[o.hold]; g.userData = { rig: o.gait || (o.age === 'old' ? 'old' : o.age === 'kid' || o.small ? 'kid' : o.build || 'plain'), hold: HOLD[o.hold] ? o.hold : null, piv: p ? pivot(p) : null, right: o.cape ? 2 : 1, tails: o.scarf ? 1 : 0 };
  if (!o.far && !o.mid) g.userData.mid = () => { const k = detail.k; detail.k = 1; const r = figure({ ...o, mid: true }); detail.k = k; return r; }; return g;
}
/* where something dangles from, before it is turned over */
export const pivot = p => [GRIP[0] - SHIFT + p[0], GRIP[1] + p[1], GRIP[2] + p[2]];
export const farFigure = o => { const k = detail.k; detail.k = 1; const g = figure({ ...o, far: true }); detail.k = k; return g; };

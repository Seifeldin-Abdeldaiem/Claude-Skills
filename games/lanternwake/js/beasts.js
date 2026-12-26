/* Wild animals carved in the hand of the dusk scene. Parts as in chars.js: 1 and 2 are the two pairs of legs. */
import { Pen, PAL, pair, tone, mixp, nz, ss, carve, ell, cap, smin, smax } from './brush.js';

const COAT = { deer: pair('#d08c56', '#6e4038'), doe: pair('#dba06a', '#7a4c44') }, CREAM = pair('#ffeacb', '#a08088'), HOOF = pair('#5a4038', '#2c2030'), HORN = pair('#e6c9a0', '#8a6a62'), PINK = pair('#f0b49a', '#96606a');
/* drawn at 1/1.75 of its size: long thin legs, a deep chest, a neck that rises, a small head */
export function deer(o = {}) {
  const P = new Pen(), c = COAT[o.kind || 'deer'], on = (k, thin = 1) => { P.fx = [k, 0, thin, .3]; }, ab = Math.abs; on(0);
  const spots = Array.from({ length: 26 }, (_, i) => { const a = (i * .618 % 1) * 2 - 1, z = -.30 + (i / 26) * .46; return [a * 1.15, z]; });
  carve(P, (x, y, z) => { let d = smin(ell(x, y - .575, z - .14, .100, .135, .150), ell(x, y - .590, z + .05, .098, .112, .250), .08); d = smin(d, ell(x, y - .600, z + .235, .098, .118, .118), .07); d = smin(d, cap(x, y, z, [0, .640, .215], [0, .880, .325], .080, .046), .07);
    for (const s of [-1, 1]) { d = smin(d, cap(x, y, z, [s * .062, .560, -.235], [s * .070, .400, -.215], .072, .040), .04); d = smin(d, cap(x, y, z, [s * .058, .560, .165], [s * .060, .400, .170], .056, .030), .04); } return d; }, [-.17, .35, -.40], [.17, .98, .42], .021,
  (x, y, z) => { const belly = y < .505 && z < .28 || z > .24 && y < .80 && z - .215 > (y - .60) * .46 + .035; if (belly) return CREAM; if (z < -.325 && ab(x) < .06) return CREAM; if (y > .60 && z < .18) { const a = Math.atan2(x, y - .56); for (const [b, q] of spots) if ((a - b) ** 2 * .012 + (z - q) ** 2 < .00034) return CREAM; } return y > .69 && z < .15 ? tone(c, .86) : c; });
  /* head */
  carve(P, (x, y, z) => { let d = ell(x, y - .925, z - .365, .054, .056, .072); d = smin(d, cap(x, y, z, [0, .912, .405], [0, .884, .492], .036, .0235), .025); return smin(d, cap(x, y, z, [0, .880, .325], [0, .915, .355], .046, .048), .02); }, [-.08, .83, .27], [.08, 1.0, .54], .0125, (x, y, z) => z > .502 ? PAL.ink : y < .884 && z > .36 ? CREAM : c);
  for (const s of [-1, 1]) { carve(P, (x, y, z) => ell(x - s * .047, y - .932, z - .398, .0125, .0165, .0150), [s * .047 - .02, .91, .375], [s * .047 + .02, .955, .42], .0065, PAL.ink);
    carve(P, (x, y, z) => { const u = (x - s * .052) * s, w = y - .962, a = u * .88 + w * .47, b = -u * .47 + w * .88; return ell(a - .062, b, z - .335 + a * .25, .070, .027, .0115); }, [s > 0 ? .02 : -.19, .92, .28], [s > 0 ? .19 : -.02, 1.07, .37], .0105, (x, y, z) => z > .338 - ab(x) * .22 ? PINK : c); }
  /* legs: thigh, hock, cannon, hoof */
  for (const s of [-1, 1]) for (const f of [1, -1]) { on(s * f > 0 ? 1 : 2); const x0 = s * (f > 0 ? .060 : .068), L = f > 0 ? [[x0, .46, .168, .043], [x0, .30, .172, .026], [x0, .265, .176, .0235], [x0, .06, .170, .0150], [x0, .035, .176, .0185]] : [[x0, .47, -.222, .056], [x0, .335, -.205, .034], [x0, .265, -.262, .0215], [x0, .07, -.238, .0155], [x0, .035, -.232, .0185]];
    P.tube(L, (u, v) => v > .74 ? tone(c, .80) : c, { nu: 8, nv: 12 }); P.tube([[x0, .040, L[4][2] + .002, .0195], [x0, .002, L[4][2] + .012, .0265]], HOOF, { nu: 8, nv: 2 }); }
  on(0, 1.4); carve(P, (x, y, z) => ell(x, y - .625 - (z + .365) * .5, z + .365, .034, .060, .040), [-.06, .54, -.43], [.06, .71, -.30], .017, CREAM);
  if (o.horn) { on(0); for (const s of [-1, 1]) { P.tube([[s * .026, .970, .345, .0135], [s * .070, 1.055, .300, .0115], [s * .135, 1.150, .300, .0095], [s * .150, 1.255, .345, .0050]], HORN, { nu: 6, nv: 12 }); P.tube([[s * .062, 1.040, .306, .0100], [s * .070, 1.095, .375, .0045]], HORN, { nu: 5, nv: 5 }); P.tube([[s * .128, 1.140, .300, .0085], [s * .205, 1.200, .335, .0040]], HORN, { nu: 5, nv: 5 }); } }
  return P.geo(1);
}
/* the lamp of a shrine while it sleeps: a pale globe held in thin bronze */
export function sleepingLamp(r = .5) {
  const P = new Pen(), milk = pair('#c9d8cf', '#6b7396'), rib = pair('#c08a55', '#5d3c4a'), TAU = 6.28318; P.fx = [0, 0, 1.2, .4];
  P.sheet(60, 24, (u, v) => { const a = -u * TAU, b = v * 3.14159; return [Math.cos(a) * Math.sin(b) * r * 1.02, Math.cos(b) * r * 1.02, Math.sin(a) * Math.sin(b) * r * 1.02]; }, (u, v) => { const k = u * 6 - Math.floor(u * 6) - .5, e = Math.sin(v * 3.14159), leaf = e - Math.abs(k) * 2.15, w = nz(Math.cos(u * TAU) * 3 + 9, Math.sin(u * TAU) * 3 + v * 7); return tone(mixp(milk, pair('#8fa3b4', '#4f5580'), .55 * ss(.30, .02, leaf) + .30 * ss(.55, .8, w)), 1.08 - v * .28); }, { flip: true });
  P.fx = [0, 0, .6, .3]; for (let i = 0; i < 6; i++) { const L = [], a = i / 6 * TAU; for (let k = 0; k <= 8; k++) { const b = k / 8 * 3.14159; L.push([Math.cos(a) * Math.sin(b) * r * 1.04, Math.cos(b) * r * 1.04, Math.sin(a) * Math.sin(b) * r * 1.04, .016]); } P.tube(L, rib, { nu: 5, nv: 18 }); }
  for (const s of [-1, 1]) P.tube([[0, s * r * .97, 0, .13], [0, s * (r + .05), 0, .09], [0, s * (r + .12), 0, .02]], rib, { nu: 10, nv: 5 }); return P.geo();
}

/* What lives in the Hollow: how each foe fights, and the shape its attack covers. Two of them are sculpted here. */
import { MB, C, L, tint, mixc, clamp, noise } from './mb.js';
import { blob, ell, un, cone } from './sculpt.js';

/* shape: cone (r, arc = half angle), disc (r), line (r = length, w = half width), rain (r each), bolt. wind: seconds of warning */
export const TYPES = {
  walker: { n: 'Shambler', hp: 26, speed: 2.2, dmg: 9, scale: 1, xp: 6, reach: 1.7, rest: .8, atk: [{ s: 'cone', r: 2.3, arc: .75, wind: .65 }] },
  runner: { n: 'Grave Runner', hp: 18, speed: 4.1, dmg: 8, scale: .85, xp: 7, reach: 3.2, rest: 1, atk: [{ s: 'line', r: 4.4, w: .6, wind: .55, leap: 13 }] },
  crawler: { n: 'Glowback', hp: 14, speed: 3.5, dmg: 6, scale: .8, xp: 6, reach: 1.5, rest: .6, atk: [{ s: 'cone', r: 1.9, arc: .95, wind: .42 }] },
  wisp: { n: 'Cinder Wisp', hp: 20, speed: 2.4, dmg: 10, scale: .95, xp: 9, reach: 8, keep: 5, rest: 1.7, atk: [{ s: 'bolt', r: 9, w: .22, wind: .75 }] },
  brute: { n: 'Stone Brute', hp: 80, speed: 1.6, dmg: 20, scale: 1.45, xp: 22, reach: 2.4, rest: 1.1, atk: [{ s: 'disc', r: 3.3, wind: 1.05 }] },
  king: { n: 'The Hollow King', hp: 420, speed: 2.5, dmg: 24, scale: 2.2, xp: 160, reach: 3.6, rest: .95, atk: [{ s: 'cone', r: 5.2, arc: .95, wind: .85 }, { s: 'disc', r: 5.6, wind: 1.25 }, { s: 'rain', r: 1.75, wind: 1.15 }] },
};
export const STATES = ['idle', 'chase', 'windup', 'recover'];
/* where the King's falling stones land: worked out from where he stands, so friends see the same circles */
export const rain = z => { const x = z.net ? z.net[0] : Math.round(z.x * 10) / 10, y = z.net ? z.net[1] : Math.round(z.z * 10) / 10; let s = Math.abs(Math.round(x * 10) * 73856093 ^ Math.round(y * 10) * 19349663) % 100003; const r = () => (s = s * 16807 % 2147483647) / 2147483647; r(); return Array.from({ length: 9 }, (_, i) => { const a = i * .698 + r() * .5, d = 1.5 + r() * 6; return [z.x + Math.sin(a) * d, z.z + Math.cos(a) * d]; }); };
export function hits(z, x, z1, pad = .3) {
  const a = z.t.atk[z.ak || 0], dx = x - z.x, dz = z1 - z.z, d = Math.hypot(dx, dz), f = dx * Math.sin(z.ry) + dz * Math.cos(z.ry), s = Math.abs(dx * Math.cos(z.ry) - dz * Math.sin(z.ry));
  if (a.s === 'disc') return d < a.r + pad; if (a.s === 'cone') return d < a.r + pad && (d < .7 || Math.acos(clamp(f / d, -1, 1)) < a.arc + .12); if (a.s === 'line') return f > -.3 && f < a.r + pad && s < a.w + pad; if (a.s === 'rain') return rain(z).some(q => Math.hypot(q[0] - x, q[1] - z1) < a.r + pad * .5); return false;
}
export function crawler() {
  const m = new MB(41), sh = C(0x3a4254), leg = C(0x2a2c3a), R = m.R, body = un(.12, ell(0, .50, -.16, .34, .27, .36), ell(0, .46, .24, .22, .19, .20));
  blob(m, (x, y, z) => body(x, y, z) + (noise(x * 14, y * 14 + z * 9) - .5) * .02, { lo: [-.42, .16, -.60], hi: [.42, .84, .52], res: .032, c: (x, y, z) => mixc(tint(leg, .8), sh, clamp((y - .3) * 3)), l: L.rock });
  for (let i = 0; i < 7; i++) { const a = R() * 6.28, d = .06 + R() * .22, h = .24 + R() * .26; m.lathe(Math.cos(a) * d, .66, -.18 + Math.sin(a) * d, [[.05, 0], [.07, h * .65], [0, h]], 6, tint(C(0x6affd0), .7 + R() * .5), L.plain, { e: 2.4, rx: Math.sin(a) * d * 2, rz: -Math.cos(a) * d * 2 }); }
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) { const z = .26 - i * .19, k = (i + (s > 0 ? 1 : 0)) % 2 ? 1 : 2, sp = (i - 1.5) * -.16; m.tube([[s * .22, .46, z], [s * .50, .72, z + sp * .7], [s * .72, .34, z + sp * 1.4], [s * .82, .02, z + sp * 1.8]], t => .052 - t * .034, leg, L.plain, 7, { k }); }
  m.fk = 5; for (const s of [-1, 1]) { m.ball(s * .09, .52, .41, .055, .055, .035, 0x9affdc, L.plain, { e: 5 }); m.ball(s * .17, .57, .34, .032, .032, .025, 0x9affdc, L.plain, { e: 5 }); m.lathe(s * .07, .38, .42, [[.035, 0], [.02, -.09], [0, -.15]], 6, 0xd9cfb0, L.plain, { rx: .4 }); } m.fk = 0; return m.geo();
}
export function wisp() {
  const m = new MB(42), hot = C(0xffa03c), red = C(0xc2301a), f0 = un(.10, ell(0, 1.12, 0, .27, .26, .25), ell(0, .84, -.02, .19, .24, .17), cone(0, .62, -.06, .02, .18, -.16, .13, .015), cone(-.10, 1.3, -.02, -.20, 1.62, -.10, .10, .012), cone(.08, 1.32, -.04, .16, 1.72, -.12, .11, .012), cone(0, 1.34, -.05, -.01, 1.86, -.14, .12, .012));
  blob(m, (x, y, z) => { const e = Math.min(ell(-.10, 1.12, .24, .068, .085, .10)(x, y, z), ell(.10, 1.12, .24, .068, .085, .10)(x, y, z), ell(0, .96, .22, .075, .035, .10)(x, y, z)); return Math.max(f0(x, y, z) + (noise(x * 10, y * 6) - .5) * .02, -e); }, { lo: [-.36, .14, -.34], hi: [.36, 1.92, .34], res: .03, c: (x, y) => mixc(red, hot, clamp(1 - Math.abs(y - 1.0) * 1.7)), l: L.plain, e: 1.15 });
  for (const s of [-1, 1]) { m.ball(s * .10, 1.12, .15, .05, .06, .03, 0xfff3c0, L.plain, { e: 6 }); m.ball(s * .34, .80, .16, .06, .06, .06, hot, L.plain, { e: 1.6, k: s < 0 ? 3 : 4 }); }
  return m.geo();
}

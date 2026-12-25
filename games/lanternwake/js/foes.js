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
  puff: { n: 'Puffcap', hp: 15, speed: 1.9, dmg: 15, scale: .95, xp: 7, reach: 1.9, rest: 1, atk: [{ s: 'disc', r: 2.7, wind: 1.25 }] },
  warden: { n: 'Gate Warden', hp: 44, speed: 1.9, dmg: 15, scale: 1.1, xp: 15, reach: 2.6, rest: 1.25, guard: 1.15, atk: [{ s: 'line', r: 3.7, w: .7, wind: .80, leap: 8 }] },
  king: { n: 'The Hollow King', hp: 420, speed: 2.5, dmg: 24, scale: 2.2, xp: 160, reach: 3.6, rest: .95, boss: true, atk: [{ s: 'cone', r: 5.2, arc: .95, wind: .85 }, { s: 'disc', r: 5.6, wind: 1.25 }, { s: 'rain', r: 1.75, wind: 1.15 }] },
  enju: { n: 'Enju, the tea seller', hp: 300, speed: 3.3, dmg: 17, scale: 1.2, xp: 150, reach: 2.9, rest: .85, boss: true, atk: [{ s: 'cone', r: 3.6, arc: .85, wind: .62 }, { s: 'disc', r: 3.4, wind: .95 }, { s: 'line', r: 7.4, w: .8, wind: .80, leap: 17 }] },
};
/* past half his strength the King stops being polite: he charges, and gives you less time to breathe */
export const KING2 = { ...TYPES.king, n: 'The Hollow King, awake', speed: 3.0, rest: .62, atk: [{ s: 'line', r: 8.2, w: 1.3, wind: .85, leap: 15 }, { s: 'disc', r: 6.2, wind: 1.05 }, { s: 'rain', r: 1.9, wind: .95 }] };
export const ENJU2 = { ...TYPES.enju, n: 'Enju, no longer smiling', speed: 4.0, rest: .55, atk: [{ s: 'cone', r: 4.0, arc: 1.0, wind: .52 }, { s: 'rain', r: 1.6, wind: 1.05 }, { s: 'line', r: 8.6, w: .9, wind: .66, leap: 19 }] };
/* what a boss turns into at half strength */
export const NEXT = { king: KING2, enju: ENJU2 };
/* an elder leads a pack: bigger, tougher, worth it */
const OLD = {}; export const elder = k => OLD[k] ??= { ...TYPES[k], n: 'Elder ' + TYPES[k].n, elder: true, scale: TYPES[k].scale * 1.24, hp: TYPES[k].hp * 2.3, dmg: TYPES[k].dmg * 1.2, xp: TYPES[k].xp * 3 };
/* who walks together, and from which floor on */
export const PACKS = [[1, ['walker', 'walker']], [1, ['crawler', 'crawler']], [1, ['walker', 'crawler']], [2, ['runner', 'walker']], [2, ['wisp', 'walker', 'walker']], [2, ['crawler', 'crawler', 'crawler']], [3, ['brute', 'crawler']], [3, ['puff', 'walker', 'walker']], [3, ['runner', 'runner']], [4, ['warden', 'wisp']], [4, ['warden', 'walker', 'crawler']], [5, ['puff', 'puff', 'runner']], [6, ['brute', 'wisp']], [6, ['warden', 'warden']], [7, ['warden', 'puff', 'runner']], [8, ['brute', 'warden', 'wisp']]];
/* from the third floor on, most floors have a mood of their own. Read from the seed, so friends share it */
export const MODS = {
  swift: { n: 'Restless floor', d: 'The dead are quicker here, and carry half as many coins again.', c: 0xffa04a },
  veins: { n: 'Rich veins', d: 'Ember crystals everywhere.', c: 0xff8a3a },
  glass: { n: 'Thin skins', d: 'Every blow hits half as hard again. Yours, and theirs.', c: 0xffd0d8 },
  clear: { n: 'Clear air', d: 'Your abilities come back twice as fast.', c: 0x9fe8ff },
  spore: { n: 'Spore season', d: 'The dead burst a moment after they fall. Let them do it among friends.', c: 0xa8f06a },
  sleep: { n: 'Sleeping floor', d: 'They sleep deeply. Walk past, or strike first and strike true.', c: 0xb8a8ff },
};
export const modOf = (depth, seed) => { if (depth < 3 || depth % 5 === 0) return null; const k = Object.keys(MODS), i = Math.abs(Math.imul(seed ^ depth * 7919, 2654435761) >>> 8) % (k.length + 1); return i < k.length ? { id: k[i], ...MODS[k[i]] } : null; };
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
/* a mushroom that has had enough of being kicked */
export function puff() {
  const m = new MB(43), cap = C(0x8a5ac8), pale = C(0xe9dcc6), stem = un(.10, ell(0, .40, 0, .24, .30, .22), ell(0, .16, 0, .27, .15, .25)); blob(m, stem, { lo: [-.34, .0, -.32], hi: [.34, .78, .32], res: .034, c: (x, y) => tint(pale, .62 + y * .6), l: L.plain });
  const top = (x, y, z) => { const r = Math.hypot(x, z); return Math.max(ell(0, .78, 0, .56, .42, .56)(x, y, z), .66 + r * r * .12 - y + Math.sin(Math.atan2(x, z) * 9) * .014) + (noise(x * 7, z * 7) - .5) * .04; }; m.fk = 5; blob(m, top, { lo: [-.64, .56, -.64], hi: [.64, 1.28, .64], res: .038, c: (x, y, z) => mixc(tint(cap, .55), cap, clamp((y - .66) * 3)), l: L.plain });
  for (let i = 0; i < 13; i++) { const a = i * 2.4, r = .08 + i / 13 * .44, y = .78 + .42 * Math.sqrt(Math.max(0, 1 - (r / .56) ** 2)); m.ball(Math.cos(a) * r, y + .008, Math.sin(a) * r, .045 + m.R() * .03, .042, .045 + m.R() * .03, 0xc8ff7a, L.plain, { n: 5, seg: 10, e: 1.3 }); } m.lathe(0, .64, 0, [[.24, .02], [.48, .05]], 24, tint(pale, .75), L.plain);
  for (const s of [-1, 1]) { m.ball(s * .085, .50, .205, .034, .046, .02, 0x1a1420, L.plain, { n: 5, seg: 9 }); m.ball(s * .078, .515, .222, .011, .012, .008, 0xffffff, L.plain, { n: 3, seg: 6, e: 1 }); m.tube([[s * .045, .575, .215], [s * .13, .550, .195]], .010, 0x5a4a58, L.plain, 4); m.ball(s * .15, .425, .175, .036, .022, .012, 0xe08a9a, L.plain, { n: 4, seg: 7 }); } m.tube([[-.03, .405, .222], [0, .418, .228], [.03, .405, .222]], .007, 0x3a2a38, L.plain, 5); m.fk = 0;
  for (const s of [-1, 1]) m.ball(s * .13, .06, .07, .10, .07, .14, tint(pale, .6), L.plain, { n: 5, seg: 10, k: s < 0 ? 1 : 2 }); return m.geo();
}
/* old armour that still thinks there is a gate to guard. The door is its shield: hit it from behind, or hit it hard */
export function warden() {
  const m = new MB(44), iron = C(0x55606e), red = C(0x9c3a2c), gold = C(0xd9a441), dark = C(0x20222a);
  for (const s of [-1, 1]) { const k = s < 0 ? 1 : 2; blob(m, un(.04, cone(s * .15, .50, 0, s * .16, .16, 0, .10, .085), ell(s * .16, .07, .05, .10, .07, .15)), { lo: [s * .16 - .16, -.01, -.14], hi: [s * .16 + .16, .60, .24], res: .036, c: (x, y) => tint(y > .2 ? red : iron, .6 + y * .5), l: L.plain, k }); m.lathe(s * .16, .26, 0, [[.11, 0], [.125, .03], [.11, .06]], 12, gold, L.plain, { k }); }
  const body = un(.06, ell(0, .80, 0, .31, .30, .24), ell(0, .62, 0, .30, .16, .24)); blob(m, body, { lo: [-.36, .44, -.30], hi: [.36, 1.12, .30], res: .036, c: (x, y) => tint(iron, .7 + Math.abs(Math.sin(y * 34)) * .5), l: L.plain }); for (let i = 0; i < 7; i++) { const a = i / 7 * 6.283 + .22; m.push(Math.sin(a) * .27, .42, Math.cos(a) * .22, a, 1, -.16); m.box(0, 0, 0, .19, .24, .035, tint(red, i % 2 ? 1 : .8), L.plain); m.box(0, -.10, .02, .19, .025, .02, gold, L.plain); m.pop(); } m.lathe(0, .60, 0, [[.31, 0], [.33, .035], [.31, .07]], 20, gold, L.cloth, { sz: .8 });
  for (const s of [-1, 1]) { m.push(s * .36, .98, 0, 0, 1, 0, -s * .5); for (let i = 0; i < 3; i++) m.box(0, -i * .085, 0, .24 - i * .02, .075, .30 - i * .03, tint(red, 1 - i * .15), L.plain); m.pop(); }
  /* left arm: the shield, a small round gate */
  blob(m, cone(-.33, .92, .02, -.24, .74, .30, .075, .065), { lo: [-.46, .60, -.10], hi: [-.12, 1.04, .40], res: .036, c: iron, l: L.plain, k: 3 }); m.push(-.17, .69, .42, -.12, .84); m.lathe(0, 0, 0, [[.545, -.03], [.545, .02], [.50, .035], [0, .035]], 32, 0x7a4a2c, L.plain, { rx: 1.57, k: 3 }); m.lathe(0, 0, .03, [[.56, -.04], [.565, .01], [.54, .035], [.47, .035], [.46, 0]], 32, gold, L.plain, { rx: 1.57, k: 3 }); for (const x of [-.18, .18]) m.box(x, 0, .042, .055, .90, .02, dark, L.plain, { k: 3 }); m.lathe(0, 0, .045, [[.14, 0], [.09, .05], [0, .07]], 16, gold, L.plain, { rx: 1.57, k: 3 }); m.ball(0, 0, .115, .045, .045, .025, 0xffa84a, L.plain, { e: 3.4, k: 3, n: 5, seg: 10 }); m.pop();
  /* right arm: a short spear */
  blob(m, cone(.33, .92, 0, .42, .66, .16, .075, .065), { lo: [.22, .54, -.12], hi: [.54, 1.04, .28], res: .036, c: iron, l: L.plain, k: 4 }); m.tube([[.43, .56, -.42], [.43, .68, .20], [.43, .80, .78]], .024, 0x5a3a28, L.wood, 6, { k: 4 }); m.lathe(.43, .82, .80, [[.055, -.03], [.075, .05], [0, .30]], 6, 0xc9d2dc, L.plain, { rx: 1.38, k: 4 }); m.ball(.43, .79, .74, .045, .045, .045, red, L.plain, { k: 4, n: 5, seg: 8 });
  /* helmet with two horns and nobody inside */
  m.fk = 5; m.ball(0, 1.24, .0, .20, .20, .19, dark, L.plain); for (const s of [-1, 1]) m.ball(s * .075, 1.25, .175, .036, .022, .02, 0xff9a3c, L.plain, { e: 5.5, n: 5, seg: 8 }); m.lathe(0, 1.27, -.01, [[.27, .0], [.285, .03], [.255, .14], [.15, .245], [0, .28]], 24, iron, L.plain, { cf: (q, c, a) => tint(c, .8 + .35 * Math.abs(Math.sin(a * 6))) }); m.lathe(0, 1.27, -.01, [[.27, .0], [.35, -.07], [.41, -.15], [.40, -.165], [.26, -.03]], 24, red, L.plain, { cf: (q, c, a) => tint(c, Math.sin(a) > .55 ? .0001 : 1) });
  for (const s of [-1, 1]) m.tube([[s * .07, 1.43, .21], [s * .19, 1.55, .22], [s * .23, 1.74, .16]], t => .030 - t * .025, gold, L.plain, 8); m.lathe(0, 1.42, .24, [[0, .02], [.05, .015], [.06, 0]], 12, gold, L.plain, { rx: 1.57 }); m.tube([[-.17, 1.13, .10], [0, 1.06, .185], [.17, 1.13, .10]], .045, tint(red, .7), L.plain, 8); m.fk = 0; return m.geo();
}
export function wisp() {
  const m = new MB(42), hot = C(0xffa03c), red = C(0xc2301a), f0 = un(.10, ell(0, 1.12, 0, .27, .26, .25), ell(0, .84, -.02, .19, .24, .17), cone(0, .62, -.06, .02, .18, -.16, .13, .015), cone(-.10, 1.3, -.02, -.20, 1.62, -.10, .10, .012), cone(.08, 1.32, -.04, .16, 1.72, -.12, .11, .012), cone(0, 1.34, -.05, -.01, 1.86, -.14, .12, .012));
  blob(m, (x, y, z) => { const e = Math.min(ell(-.10, 1.12, .24, .068, .085, .10)(x, y, z), ell(.10, 1.12, .24, .068, .085, .10)(x, y, z), ell(0, .96, .22, .075, .035, .10)(x, y, z)); return Math.max(f0(x, y, z) + (noise(x * 10, y * 6) - .5) * .02, -e); }, { lo: [-.36, .14, -.34], hi: [.36, 1.92, .34], res: .03, c: (x, y) => mixc(red, hot, clamp(1 - Math.abs(y - 1.0) * 1.7)), l: L.plain, e: 1.15 });
  for (const s of [-1, 1]) { m.ball(s * .10, 1.12, .15, .05, .06, .03, 0xfff3c0, L.plain, { e: 6 }); m.ball(s * .34, .80, .16, .06, .06, .06, hot, L.plain, { e: 1.6, k: s < 0 ? 3 : 4 }); }
  return m.geo();
}

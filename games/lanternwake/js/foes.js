/* What lives in the Hollow: how each foe fights, and the shape its attack covers. Three of them are sculpted here; the rest, who were people once, in spirits.js. */
import { clamp, hyp } from './mb.js';
import { FOES, SECOND } from './lairdata.js';
import { ODDS } from './oddways.js';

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
  ...ODDS, ...FOES,
};
/* past half his strength the King stops being polite: he charges, and gives you less time to breathe */
export const KING2 = { ...TYPES.king, n: 'The Hollow King, awake', speed: 3.0, rest: .62, atk: [{ s: 'line', r: 8.2, w: 1.3, wind: .85, leap: 15 }, { s: 'disc', r: 6.2, wind: 1.05 }, { s: 'rain', r: 1.9, wind: .95 }] };
export const ENJU2 = { ...TYPES.enju, n: 'Enju, no longer smiling', speed: 4.0, rest: .55, atk: [{ s: 'cone', r: 4.0, arc: 1.0, wind: .52 }, { s: 'rain', r: 1.6, wind: 1.05 }, { s: 'line', r: 8.6, w: .9, wind: .66, leap: 19 }] };
/* what a boss turns into at half strength */
export const NEXT = { king: KING2, enju: ENJU2, ...SECOND };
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
export const rain = z => { const x = z.net ? z.net[0] : Math.round(z.x * 10) / 10, y = z.net ? z.net[1] : Math.round(z.z * 10) / 10; let s = Math.abs(Math.round(x * 10) * 73856093 ^ Math.round(y * 10) * 19349663) % 100003; const r = () => (s = s * 16807 % 2147483647) / 2147483647; r(); return Array.from({ length: z.t.atk[z.ak || 0].n || 9 }, (_, i) => { const a = i * .698 + r() * .5, d = 1.5 + r() * 6; return [z.x + Math.sin(a) * d, z.z + Math.cos(a) * d]; }); };
/* a line may be several, spread evenly round the way it faces */
export const fanned = (z, a) => Array.from({ length: a.n || 1 }, (_, i) => z.ry + (i - ((a.n || 1) - 1) / 2) * (a.gap || 0));
export function hits(z, x, z1, pad = .3) {
  const a = z.t.atk[z.ak || 0], dx = x - z.x, dz = z1 - z.z, d = hyp(dx, dz), f = dx * Math.sin(z.ry) + dz * Math.cos(z.ry), s = Math.abs(dx * Math.cos(z.ry) - dz * Math.sin(z.ry));
  if (a.s === 'disc') return d < a.r + pad; if (a.s === 'cone') return d < a.r + pad && (d < .7 || Math.acos(clamp(f / d, -1, 1)) < a.arc + .12); if (a.s === 'line' && a.n) return fanned(z, a).some(q => { const g = dx * Math.sin(q) + dz * Math.cos(q); return g > -.3 && g < a.r + pad && Math.abs(dx * Math.cos(q) - dz * Math.sin(q)) < a.w + pad; }); if (a.s === 'line') return f > -.3 && f < a.r + pad && s < a.w + pad; if (a.s === 'rain') return rain(z).some(q => hyp(q[0] - x, q[1] - z1) < a.r + pad * .5); return false;
}
export { crawler, puff, wisp } from './foewares.js';
export { warden } from './spirits.js';

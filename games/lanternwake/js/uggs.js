/* Black Uggs: one soft sheepskin boot, drawn once and used at two sizes, on your feet and taller than you. */
import { C, L, tint, mixc, clamp, noise } from './mb.js';
import { blob, ell, un, cone } from './sculpt.js';

const HIDE = C(0x2b272d), LIFT = C(0x4b444e), WOOL = C(0xf6ead2), SOLE = C(0xcdb68e), THREAD = C(0x8d8078);
/* stands on y = 0, toe towards +z, about .30 high. fine: how small the details may be. s: which foot */
export function boot(m, s, k, fine = 1) {
  const foot = un(.075, ell(0, .095, .058, .098, .072, .135), ell(0, .085, -.052, .088, .068, .078), cone(0, .10, -.022, 0, .262, -.026, .088, .094)), res = .026 / fine;
  /* soft leather that has slumped a little round the ankle */
  const f = (x, y, z) => foot(x, y, z) + Math.sin(y * 46 + Math.sin(Math.atan2(x, z) * 2) * 1.6) * .0042 * clamp((y - .11) * 14) + Math.max(0, .036 - y) * .5;
  blob(m, f, { lo: [-.13, .02, -.17], hi: [.13, .29, .23], res, c: (x, y, z) => mixc(HIDE, LIFT, clamp(.16 + (y - .05) * 1.5 + (noise(x * 34 + 3, y * 34 + z * 30) - .5) * .5)), l: L.fur, k, ur: 7, vr: 4 });
  /* thick sole with a groove round it */
  const sole = (x, y, z) => { const w = .104 - Math.max(0, -z) * .06, a = Math.hypot(x / w, (z - .024) / .166) - 1; return Math.max(a * .10, Math.abs(y - .022) - .022) - .004 + (Math.abs(y - .026) < .005 ? .004 : 0); };
  blob(m, sole, { lo: [-.13, -.006, -.17], hi: [.13, .055, .22], res: res * .82, c: (x, y) => tint(SOLE, y < .008 ? .5 : .92), l: L.plain, k });
  /* the wool: a fat fluffy ring, and more of it inside */
  const cuff = (x, y, z) => { const a = Math.atan2(x, z + .026), r = Math.hypot(x, z + .026); return Math.hypot(r - .088, (y - .272) * .86) - .031 - (noise(a * 9 + 40, y * 60) - .5) * .020 - Math.sin(a * 13 + y * 50) * .003; };
  blob(m, cuff, { lo: [-.15, .22, -.18], hi: [.15, .325, .13], res: res * .9, c: (x, y, z) => tint(WOOL, .80 + clamp((y - .235) * 4) * .3), l: L.fur, k, ur: 9, vr: 5 }); m.lathe(0, .285, -.026, [[0, -.012], [.07, 0]], 14, tint(WOOL, .6), L.fur, { k });
  /* seams: over the toe, up the front, up the heel, with stitches across */
  const on = (y, z0) => { let z = z0, st = z0 > 0 ? -.004 : .004; for (let i = 0; i < 60 && foot(0, y, z) > .001; i++) z += st; return z; }, front = [.232, .205, .175, .15].map(y => [0, y, on(y, .24) + .002]), back = [.232, .19, .15, .11, .075].map(y => [0, y, on(y, -.2) - .002]), n = fine > 1 ? 9 : 5;
  for (const p of [front, back]) m.tube(p, .0042, THREAD, L.plain, n, { k });
  const vamp = Array.from({ length: 9 }, (_, i) => { const a = (i / 8 - .5) * 2.1, x = Math.sin(a) * .078, z = .022 + Math.cos(a) * .072; let y = .20; for (let j = 0; j < 50 && foot(x, y, z) > .001; j++) y -= .004; return [x, y + .002, z]; }); m.tube(vamp, .0046, THREAD, L.plain, n, { k });
  if (fine > 1) for (const p of [front, back]) for (let i = 0; i < p.length - 1; i++) for (const t of [.25, .75]) { const y = p[i][1] + (p[i + 1][1] - p[i][1]) * t, z = p[i][2] + (p[i + 1][2] - p[i][2]) * t; m.box(0, y, z, .022, .0036, .005, THREAD, L.plain, { k }); }
}

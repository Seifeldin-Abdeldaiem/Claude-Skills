/* What grows only where nobody sensible goes. One on a finished dish and the guest pays that many times the price. */
export const RARE = {
  pepper: { n: 'ghost pepper', mul: 3, c: 0xbff4ff, d: 'Grows near the edge of the Gloamwood. Hot, then cold, then hot again.', pick: 'Pick the ghost pepper' },
  truffle: { n: 'moon truffle', mul: 4, c: 0xb9b0ff, d: 'Under the dead trees, where the moon gets through.', pick: 'Dig up the moon truffle' },
  honey: { n: 'black honey', mul: 6, c: 0xffa53a, d: 'Deep in the Gloamwood. There is always something standing next to it.', pick: 'Take the black honey' },
};
export const RK = Object.keys(RARE);
export const nameOf = k => RARE[k]?.n || k;

/* ---- in the kitchen: three jars on the serving counter, and the pinch that lands on the plate ---- */
import { MB, C, L } from './mb.js';
const once = {}, keep = (k, f) => once[k] ??= f();
export const JARX = [-4.02, -3.66, -3.3];
export const jarGeo = i => keep('j' + i, () => { const m = new MB(760 + i), c = C(RARE[RK[i]].c); m.lathe(0, 0, 0, [[0, 0], [.075, 0], [.092, .03], [.092, .13], [.066, .165], [.066, .18], [0, .18]], 22, [c[0] * .35 + .05, c[1] * .35 + .05, c[2] * .35 + .05], L.plain, { k: 14 }); m.lathe(0, .025, 0, [[.094, 0], [.095, .085], [.094, .088]], 22, c, L.plain, { e: .9 }); m.lathe(0, .178, 0, [[.074, 0], [.078, .02], [.05, .034], [0, .036]], 18, 0x8a5a34, L.wood); m.ball(0, .222, 0, .018, .018, .018, 0x5a3a24, L.wood, { n: 5, seg: 8 }); m.box(0, .07, .093, .07, .05, .006, 0xf3e4c0, L.plain); return m.geo(); });
export const pinchGeo = k => keep('p' + k, () => { const m = new MB(770), c = C(RARE[k].c), R = m.R;
  if (k === 'pepper') for (let i = 0; i < 3; i++) { const a = -.6 + i * .6, x = Math.sin(a) * .098, z = Math.cos(a) * .098; m.tube([[x - .018, .030, z], [x, .038, z + .004], [x + .022, .030, z + .002], [x + .036, .022, z - .006]], t => .011 * (1 - t * .8), c, L.plain, 7, { e: 1.2 }); m.ball(x - .02, .032, z, .009, .008, .009, 0x4c8a4a, L.plain, { n: 4, seg: 7 }); }
  else if (k === 'truffle') for (let i = 0; i < 7; i++) { const a = -1 + i * .34, r = .088 + R() * .022, x = Math.sin(a) * r, z = Math.cos(a) * r; m.push(x, .024 + (i % 3) * .004, z, .5 - R(), 1, .2, R() * 3); m.ball(0, 0, 0, .019, .0022, .015, i % 2 ? 0x6a5c8c : 0x54496e, L.plain, { n: 4, seg: 9 }); m.ball(.004, .003, .002, .005, .0016, .005, 0xe4ecff, L.plain, { n: 3, seg: 6, e: 2 }); m.pop(); }
  else { m.tube(Array.from({ length: 24 }, (_, i) => { const t = i / 23, a = -1.15 + t * 2.3; return [Math.sin(a) * (.092 + Math.sin(t * 22) * .012), .024, Math.cos(a) * (.092 + Math.sin(t * 22) * .012)]; }), .0052, c, L.plain, 7, { e: .8, k: 20 }); m.box(.03, .034, .098, .032, .022, .028, 0xc97a1c, L.plain, { e: .5 }); }
  return m.geo(); });

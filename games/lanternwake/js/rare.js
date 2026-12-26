/* What grows only where nobody sensible goes. One on a finished dish and the guest pays that many times the price. */
export const RARE = {
  pepper: { n: 'ghost pepper', mul: 3, c: 0xbff4ff, d: 'Grows near the edge of the Gloamwood. Hot, then cold, then hot again.', pick: 'Pick the ghost pepper' },
  truffle: { n: 'moon truffle', mul: 4, c: 0xb9b0ff, d: 'Under the dead trees, where the moon gets through.', pick: 'Dig up the moon truffle' },
  honey: { n: 'black honey', mul: 6, c: 0xffa53a, d: 'Deep in the Gloamwood. There is always something standing next to it.', pick: 'Take the black honey' },
};
export const RK = Object.keys(RARE);
export const nameOf = k => RARE[k]?.n || k;

/* ---- in the kitchen: three jars on the serving counter, and the pinch that lands on the plate ---- */
import { spiceJar, pinchOf } from './deepwares.js';
const once = {}, keep = (k, f) => once[k] ??= f();
export const JARX = [-4.02, -3.66, -3.3];
export const jarGeo = i => keep('j' + i, () => spiceJar(RK[i])), pinchGeo = k => keep('p' + k, () => pinchOf(k));

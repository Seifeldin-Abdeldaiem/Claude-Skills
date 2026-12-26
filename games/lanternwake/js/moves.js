/* How each weapon is swung and carried. A move is a handful of moments (wind-up, contact, follow-through), written as numbers and joined by smooth curves,
   so the weapon passes through the moment of contact at full speed. rig.js asks for the pose; nothing in here knows about damage. */
import { MOVES, SPIN, CARRY } from './rig.js';

/* yaw, hip: turn of chest and hips (towards the weapon hand is positive). pit, rol: chest forward, sideways. low: knees. r*: weapon hand, l*: other hand, before the chest.
   az, el: where the weapon points (0 ahead, positive to the weapon side; 0 level, 1.57 up). roll: which way its edge looks, 0 down and ahead, 1.57 to the weapon side.
   fa, fb: feet. hop: off the ground. hd: head. la, le, lk: where a chain flies, and how firmly; for the bow how far it is drawn and how the arrow lies. off, gk: other hand on the shaft */
const F = ['yaw', 'hip', 'pit', 'rol', 'low', 'rx', 'ry', 'rz', 'lx', 'ly', 'lz', 'lw', 'az', 'el', 'roll', 'fa', 'fb', 'hop', 'hd', 'la', 'le', 'lk', 'pz', 'off', 'gk'], N = F.length;
const BASE = { yaw: 0, hip: 0, pit: .10, rol: 0, low: .06, rx: .2, ry: .95, rz: .28, lx: -.26, ly: .92, lz: .06, lw: .85, az: .3, el: .8, roll: 0, fa: .20, fb: -.20, hop: 0, hd: 0, la: 0, le: 0, lk: 0, pz: 0, off: 0, gk: 0 };
const out = new Float64Array(N);
function move(...keys) {
  let was = BASE; const K = keys.map(k => was = { ...was, ...k }), T = K.map(k => k.t), V = K.map(k => F.map(f => k[f])), n = T.length;
  const M = V.map((v, i) => v.map((x, j) => { if (!i || i === n - 1) return 0; const a = (x - V[i - 1][j]) / (T[i] - T[i - 1]), b = (V[i + 1][j] - x) / (T[i + 1] - T[i]); return a * b <= 0 ? 0 : 2 * a * b / (a + b) * 1.15; }));
  return e => {
    if (e <= T[0] || e >= T[n - 1]) { const v = V[e <= T[0] ? 0 : n - 1]; for (let j = 0; j < N; j++) out[j] = v[j]; return out; }
    let i = 0; while (e > T[i + 1]) i++; const h = T[i + 1] - T[i], t = (e - T[i]) / h, q = t * t, c = q * t, a = 2 * c - 3 * q + 1, b = c - 2 * q + t, d = -2 * c + 3 * q, g = c - q, v = V[i], w = V[i + 1], p = M[i], r = M[i + 1];
    for (let j = 0; j < N; j++) out[j] = a * v[j] + b * h * p[j] + d * w[j] + g * h * r[j]; return out;
  };
}
const L = -1.57, R = 1.57, st = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/* a whole number of turns between two moments */
const turn = (a, b, n = 1) => e => st(a, b, e) * 6.2832 * n;

export const PLAY = {
  twins: [
    [move({ t: 0, yaw: .55, hip: .2, rx: .30, ry: 1.26, rz: .12, az: .9, el: 1.0, roll: -.7, lx: -.18, ly: 1.02, lz: .30 }, { t: .22, yaw: .5 }, { t: .42, yaw: -.15, rx: .06, ry: 1.02, rz: .44, az: -.25, el: .10, roll: -1.0, pit: .2, lx: -.28, ly: .92, lz: .10 }, { t: .72, yaw: -.62, hip: -.2, rx: -.18, ry: .84, rz: .34, az: -1.5, el: -.35, lx: -.32, ly: .92, lz: -.10 }, { t: 1 })],
    [move({ t: 0, yaw: -.55, hip: -.2, lx: -.32, ly: 1.30, lz: .08, lw: 1, rx: .20, ry: 1.0, rz: .30, az: .5, el: 1.0, roll: -.6, fa: -.2, fb: .22 }, { t: .22, yaw: -.5 }, { t: .42, yaw: .15, lx: -.04, ly: 1.00, lz: .45, pit: .2, rx: .30, ry: .94, rz: .08 }, { t: .72, yaw: .62, hip: .2, lx: .20, ly: .84, lz: .33, rx: .33, ry: .92, rz: -.10, az: 1.3, el: .4 }, { t: 1 })],
    [move({ t: 0, pit: -.10, low: .02, rx: .36, ry: 1.36, rz: .06, az: 1.1, el: 1.1, roll: -.8, lx: -.36, ly: 1.36, lz: .06, lw: 1, hop: .06, fa: .26, fb: -.26 }, { t: .16, hop: .10 }, { t: .32, pit: .34, low: .14, hop: 0, rx: -.10, ry: .92, rz: .42, az: -.9, el: -.1, lx: .10, ly: .98, lz: .40, pz: .06 }, { t: .46, rx: -.16, ry: .90, rz: .32, az: -1.3, lx: .16, ly: .96, lz: .32 }, { t: .66, pit: .16, low: .12, rx: .40, ry: 1.02, rz: .20, az: 1.2, el: .15, roll: 1.2, lx: -.40, ly: 1.02, lz: .20 }, { t: .8, rx: .42, rz: .06, az: 1.7, lx: -.42, lz: .06 }, { t: 1 })],
  ],
  harpoon: [
    [move({ t: 0, yaw: .60, hip: .25, rx: .27, ry: .94, rz: -.10, az: .06, el: .04, roll: R, off: .40, gk: 1, fa: .10, fb: -.24, low: .09, pz: -.05 }, { t: .14, rz: -.16 }, { t: .32, yaw: -.35, hip: -.15, rx: .14, ry: 1.05, rz: .43, az: 0, el: 0, fa: .36, fb: -.36, low: .15, pit: .26, pz: .10 }, { t: .5 }, { t: 1, yaw: .1, hip: 0, rx: .20, ry: .96, rz: .22, low: .08, pz: .02, fa: .24, fb: -.26 })],
    [move({ t: 0, yaw: .65, hip: .25, rx: .28, ry: 1.30, rz: -.08, az: .08, el: -.02, roll: R, off: .40, gk: 1, fa: .12, fb: -.24, low: .05, pit: -.05 }, { t: .14, rz: -.14 }, { t: .32, yaw: -.35, hip: -.15, rx: .14, ry: 1.18, rz: .43, az: 0, el: -.16, fa: .36, fb: -.36, low: .13, pit: .28, pz: .09 }, { t: .5 }, { t: 1, yaw: .1, hip: 0, rx: .20, ry: 1.0, rz: .22, el: 0, low: .08, pz: .02 })],
    [move({ t: 0, yaw: .75, hip: .3, rx: .28, ry: .98, rz: -.16, az: .1, el: .06, roll: R, off: .38, gk: 1, fa: .05, fb: -.28, low: .16, pz: -.10 }, { t: .18, yaw: .82, rz: -.22, low: .20 }, { t: .34, yaw: -.50, hip: -.25, rx: .12, ry: 1.06, rz: .46, az: 0, el: 0, fa: .44, fb: -.44, low: .23, pit: .36, pz: .17 }, { t: .50 }, { t: .72, yaw: .70, hip: .3, rx: .28, ry: 1.0, rz: -.12, el: .12, low: .14, pit: -.06, pz: -.04, fa: .24, fb: -.30 }, { t: 1 })],
  ],
  hammer: [
    [move({ t: 0, yaw: .45, hip: .15, rx: .24, ry: 1.10, rz: .10, az: 1.3, el: 1.0, roll: -1.1, off: -.24, gk: 1, fa: .16, fb: -.22 }, { t: .26, yaw: .95, hip: .35, rx: .26, ry: 1.28, rz: -.02, az: 2.2, el: .75, pit: -.06, low: .08 }, { t: .42, yaw: .05, hip: 0, rx: .10, ry: 1.0, rz: .42, az: .05, el: -.02, pit: .28, low: .15, fa: .32, fb: -.30, pz: .06 }, { t: .62, yaw: -.75, hip: -.3, rx: -.10, ry: .84, rz: .34, az: -1.35, el: -.32 }, { t: .8, az: -1.5 }, { t: 1, yaw: -.5, low: .08 })],
    [move({ t: 0, yaw: -.75, hip: -.3, rx: -.10, ry: .86, rz: .34, az: -1.5, el: -.25, roll: 1.25, off: -.24, gk: 1, fa: .30, fb: -.24 }, { t: .26, yaw: -1.0, hip: -.4, rx: -.10, ry: 1.05, rz: .30, az: -2.2, el: .25, low: .12 }, { t: .42, yaw: 0, hip: 0, rx: .10, ry: 1.02, rz: .43, az: .05, el: 0, pit: .22, low: .15, pz: .06 }, { t: .62, yaw: .8, hip: .3, rx: .34, ry: 1.10, rz: .20, az: 1.5, el: .35 }, { t: .8, az: 1.7, el: .5 }, { t: 1, yaw: .6, low: .07 })],
    [move({ t: 0, yaw: .3, rx: .16, ry: 1.10, rz: .22, az: .6, el: 1.2, roll: 0, off: -.26, gk: 1, low: .15, fa: .14, fb: -.18 }, { t: .28, yaw: .05, rx: .10, ry: 1.52, rz: -.04, az: 0, el: 2.35, pit: -.26, low: -.02, hop: .24, hd: -.12 }, { t: .43, rx: .06, ry: .80, rz: .45, el: -.38, pit: .66, low: .24, hop: 0, fa: .34, fb: -.34, pz: .02, hd: .1 }, { t: .72 }, { t: 1, ry: .9, pit: .30, low: .10, el: .1 })],
  ],
  fan: [
    [move({ t: 0, yaw: .60, hip: .2, rx: .36, ry: 1.10, rz: .10, az: 1.5, el: .55, roll: L, lx: -.20, ly: .98, lz: .26 }, { t: .16, yaw: .72, az: 1.8, rz: .02 }, { t: .36, yaw: -.05, rx: .12, ry: 1.10, rz: .43, az: 0, el: .28, pit: .16, lx: -.30, ly: .92, lz: .02 }, { t: .66, yaw: -.62, hip: -.2, rx: -.20, ry: 1.14, rz: .32, az: -1.35, el: .55, lx: -.36, ly: 1.0, lz: -.12 }, { t: 1 })],
    [move({ t: 0, yaw: -.55, hip: -.2, rx: -.20, ry: 1.05, rz: .32, az: -1.4, el: .5, roll: R, fa: -.18, fb: .2 }, { t: .16, yaw: -.66, az: -1.7 }, { t: .36, yaw: .1, rx: .16, ry: 1.12, rz: .43, az: .1, el: .28, pit: .16 }, { t: .66, yaw: .66, hip: .2, rx: .40, ry: 1.28, rz: .10, az: 1.5, el: .70, lx: -.30, ly: 1.12, lz: .16 }, { t: 1 })],
    [move({ t: 0, low: .13, rx: .30, ry: .84, rz: .20, az: 1.2, el: .1, roll: 0, lx: -.34, ly: 1.0, lz: .0, lw: 1 }, { t: .24, low: 0, hop: .10, rx: .24, ry: 1.52, rz: .06, az: .3, el: 1.9, pit: -.16, lx: -.36, ly: 1.24, lz: .02 }, { t: .42, low: .16, hop: 0, rx: .08, ry: 1.02, rz: .46, az: 0, el: .32, pit: .36, fa: .34, fb: -.34, lx: -.40, ly: 1.08, lz: -.12, pz: .06 }, { t: .72, el: .12 }, { t: 1, low: .08, pit: .16 }), turn(0, .36)],
  ],
  bow: [
    [move({ t: 0, yaw: -.70, hip: -.35, rx: .33, ry: 1.10, rz: .28, az: 0, el: 1.55, roll: 0, la: .10, le: .15, gk: 1, lw: 0, pit: 0, fa: -.18, fb: .24 }, { t: .30, yaw: -.85, la: .36, le: 0, rx: .36, ry: 1.14, rz: .27 }, { t: .38, la: .37 }, { t: .44, la: -.02, le: 1.3, gk: 0, lx: -.30, ly: 1.12, lz: .02, lw: 1 }, { t: .60, la: 0, le: 1.57, lx: -.40, ly: 1.02, lz: -.14 }, { t: 1, yaw: -.5, ry: 1.02, lx: -.30, ly: .96, lz: .04 })],
    [move({ t: 0, yaw: -.70, hip: -.35, rx: .34, ry: 1.12, rz: .28, az: .4, el: 1.22, roll: -.35, la: .10, le: .15, gk: 1, lw: 0, pit: .06, fa: -.18, fb: .26, low: .09 }, { t: .30, yaw: -.85, la: .36, le: 0 }, { t: .38, la: .37 }, { t: .44, la: -.02, le: 1.3, gk: 0, lx: -.30, ly: 1.16, lz: .02, lw: 1 }, { t: .60, la: 0, le: 1.57, lx: -.40, ly: 1.10, lz: -.12 }, { t: 1, yaw: -.5, ry: 1.02, lx: -.30, ly: .96, lz: .04 })],
    [move({ t: 0, yaw: -.65, hip: -.35, rx: .33, ry: 1.0, rz: .30, az: 1.5, el: .75, roll: -1.35, la: .08, le: .15, gk: 1, lw: 0, pit: .06, fa: -.18, fb: .26, low: .10 }, { t: .34, yaw: -.90, la: .40, le: 0, rx: .37, ry: 1.06, rz: .27, low: .24, fa: -.26, fb: .34, pit: .12 }, { t: .41, la: .41 }, { t: .47, la: -.03, le: 1.3, gk: 0, lx: -.32, ly: 1.20, lz: 0, lw: 1 }, { t: .64, la: 0, le: 1.57, lx: -.42, ly: 1.20, lz: -.14 }, { t: 1, yaw: -.5, low: .08, el: 1.3, az: .5, roll: -.3 })],
  ],
  flail: [
    [move({ t: 0, yaw: .60, hip: .2, rx: .34, ry: 1.28, rz: .04, az: 1.3, el: .9, la: 2.5, le: .15, lk: 1 }, { t: .14, yaw: .72, rz: 0 }, { t: .34, yaw: -.05, rx: .12, ry: 1.16, rz: .42, az: -.3, el: .35, la: .35, le: -.05, pit: .18, low: .10, lx: -.32, lz: -.04 }, { t: .62, yaw: -.70, hip: -.25, rx: -.18, ry: 1.02, rz: .34, az: -1.6, el: .15, la: -2.0, le: -.1, lx: -.36, lz: -.14 }, { t: 1, la: -2.6, le: -.5, lk: .4 })],
    [move({ t: 0, yaw: -.65, hip: -.2, rx: -.18, ry: 1.05, rz: .33, az: -1.5, el: .4, la: -2.7, le: .1, lk: 1, fa: -.18, fb: .22 }, { t: .14, yaw: -.75 }, { t: .34, yaw: .05, rx: .14, ry: 1.12, rz: .43, az: .4, el: .3, la: -.35, le: -.05, pit: .18, low: .10 }, { t: .62, yaw: .70, hip: .25, rx: .39, ry: 1.16, rz: .10, az: 1.7, el: .4, la: 2.0, le: 0, lx: -.32, lz: .12 }, { t: 1, la: 2.7, le: -.4, lk: .4 })],
    [move({ t: 0, rx: .26, ry: 1.30, rz: .14, az: 1.0, el: 1.0, la: 1.2, le: 0, lk: 1, low: .10, lx: -.38, ly: 1.04, lz: .02, lw: 1, fa: .18, fb: -.18 }, { t: .22, rx: .20, ry: 1.50, rz: .12, az: .2, el: 1.35, la: -1.4, le: .05, low: .04 }, { t: .58, la: -7.6, le: .02, low: .08, ry: 1.46 }, { t: .78, rx: .10, ry: 1.0, rz: .44, az: -.2, el: .3, la: -12.4, le: -.12, low: .16, pit: .30, fa: .32, fb: -.30 }, { t: 1, la: -12.7, le: -.6, low: .08, lk: .5 })],
  ],
  scythe: [
    [move({ t: 0, yaw: .75, hip: .3, rx: .34, ry: 1.02, rz: .10, az: 1.9, el: .15, roll: L, off: -.32, gk: 1, low: .09, fa: .16, fb: -.24 }, { t: .15, yaw: .95, az: 2.2, rz: .04 }, { t: .32, yaw: .05, hip: 0, rx: .14, ry: .98, rz: .42, az: .2, el: -.06, pit: .22, low: .13, fa: .30, fb: -.30 }, { t: .60, yaw: -.85, hip: -.35, rx: -.10, ry: 1.0, rz: .36, az: -1.75, el: .08 }, { t: .78, az: -1.95 }, { t: 1, yaw: -.7 })],
    [move({ t: 0, yaw: -.85, hip: -.35, rx: -.10, ry: 1.02, rz: .36, az: -1.9, el: .2, roll: R, off: -.32, gk: 1, low: .09, fa: .26, fb: -.22 }, { t: .15, yaw: -1.0, az: -2.2 }, { t: .32, yaw: -.05, hip: 0, rx: .12, ry: .98, rz: .43, az: -.15, el: -.06, pit: .22, low: .13 }, { t: .60, yaw: .85, hip: .3, rx: .36, ry: 1.06, rz: .12, az: 1.8, el: .22 }, { t: .78, az: 2.05, el: .3 }, { t: 1, yaw: .7 })],
    [move({ t: 0, yaw: .80, hip: .3, rx: .34, ry: .96, rz: .10, az: 1.7, el: .1, roll: L, off: -.32, gk: 1, low: .18, fa: .22, fb: -.26 }, { t: .16, yaw: .9, az: 1.9 }, { t: .34, yaw: .30, rx: .22, ry: .94, rz: .36, az: .8, el: -.05, low: .16, pit: .20 }, { t: .60, yaw: -.4, rx: .06, ry: 1.18, rz: .42, az: -.5, el: .45, low: .06, pit: .05, fa: .30, fb: -.30 }, { t: .8, yaw: -.8, ry: 1.36, rz: .30, rx: -.02, az: -1.0, el: 1.0 }, { t: 1 }), turn(.06, .62)],
  ],
  chime: [
    [move({ t: 0, yaw: .25, rx: .26, ry: 1.42, rz: .08, az: .4, el: 1.7, lx: -.24, ly: 1.0, lz: .22 }, { t: .28, yaw: -.12, rx: .10, ry: 1.12, rz: .45, az: 0, el: .55, pit: .16, lx: -.30, ly: .94, lz: 0 }, { t: .46, ry: 1.18, el: .85 }, { t: .62, ry: 1.13, el: .65 }, { t: 1 })],
    [move({ t: 0, yaw: -.4, hip: -.1, rx: -.12, ry: 1.24, rz: .36, az: -1.0, el: 1.2, fa: -.16, fb: .18 }, { t: .28, yaw: .3, hip: .1, rx: .30, ry: 1.16, rz: .32, az: .7, el: .65, pit: .10, lx: -.32, lz: -.04 }, { t: .46, az: .5, el: .9 }, { t: .62, az: .7, el: .75 }, { t: 1 })],
    [move({ t: 0, low: .16, pit: .26, rx: .16, ry: .84, rz: .32, az: 0, el: 1.2, lx: -.18, ly: .84, lz: .30, lw: 1 }, { t: .30, low: -.02, hop: .08, pit: -.14, rx: .16, ry: 1.60, rz: .10, el: 1.57, lx: -.40, ly: 1.20, lz: .06, hd: -.2 }, { t: .42, low: 0, hop: 0, el: 1.35 }, { t: .56, el: 1.75 }, { t: .70, el: 1.45 }, { t: 1, rx: .2, ry: 1.2, rz: .28, el: 1.1, pit: .05, hd: 0, lx: -.30, ly: .95 })],
  ],
};

/* which way things are held when nothing is happening. See CARRY in rig.js */
const pole = CARRY.staff, small = CARRY.fan;
export const HOLDS = {
  twins: { ...small, h: [.235, .84, .215], r: [.24, .90, .06], d: [.10, .72, .62], e: [.10, .45, -.85], k: .95, kr: .7, up: 1, two: [-.235, .84, .215] },
  harpoon: { ...pole, h: [.240, .86, .16], d: [.04, 1, .0], e: [.05, .55, .85] },
  hammer: { ...pole, h: [.205, 1.02, .165], r: [.215, 1.02, .15], d: [.30, .62, -.80], e: [.30, .66, -.74], kr: .95 },
  fan: { ...small, h: [.215, .90, .235], r: [.25, .92, .05], d: [.25, 1, .22], e: [.30, .5, -.8], up: 1, k: .95, kr: .7 },
  bow: { ...pole, h: [.255, .80, .14], r: [.26, .82, .06], d: [.10, 1, .12], e: [.08, .75, .65], stiff: 1 },
  flail: { ...pole, h: [.230, .92, .235], r: [.24, .95, .18], d: [.34, .70, .62], e: [.34, .75, .50], kr: .9 },
  scythe: { ...pole, h: [.240, .85, .165], d: [.05, 1, -.06], e: [.05, .86, .50] },
  chime: { ...small, h: [.200, .92, .245], r: [.21, .95, .20], d: [.12, 1, .22], e: [.12, 1, .35], up: 1, k: .95, kr: .8 },
};
/* a swing is known by one number: eight to a weapon. 0 to 3 stay what they always were */
export const code = (arm, k) => arm * 8 + k;
export function teach(ids) { ids.forEach((id, n) => { if (HOLDS[id]) CARRY[id] = HOLDS[id]; PLAY[id]?.forEach(([f, s], k) => { MOVES[code(n, k)] = f; if (s) SPIN[code(n, k)] = s; }); }); }

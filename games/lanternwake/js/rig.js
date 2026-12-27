/* How people move. Every figure has the same seventeen bones. Each frame a pose is worked out here from what the body is really doing (how fast, which way,
   speeding up, turning, stopping) with what the hands are busy with laid over it, and written to one small picture that the crowd shader reads.
   Feet are placed first and the knees follow, so a planted foot stays where it is while the body passes over it. */
import * as THREE from 'three';

export const PEL = 0, CHE = 1, HEA = 2, THA = 3, SHA = 4, FOA = 5, THB = 6, SHB = 7, FOB = 8, UPA = 9, FRA = 10, HAA = 11, UPB = 12, FRB = 13, HAB = 14, ITEM = 15, LAMP = 16;
/* resting joints: A is the -x side, B the +x side, which carries things */
export const REST = [[0, .80, 0], [0, .90, 0], [0, 1.195, -.008], [-.082, .775, 0], [-.082, .425, 0], [-.082, .092, 0], [.082, .775, 0], [.082, .425, 0], [.082, .092, 0],
  [-.150, 1.105, -.008], [-.200, .880, -.014], [-.226, .672, .018], [.150, 1.105, -.008], [.200, .880, -.014], [.226, .672, .018], [.232, .610, .040], [.232, 1.10, .20]];
/* the same for the slim bodies of cast.js: shoulders and hips closer in, everything else as it was */
let OUT = .16; const SHORT = .05; /* and a shorter forearm */
export const NARROW = REST.map(([x, y, z], b) => [Math.sign(x) * (Math.abs(x) - (b > 2 && b < 9 ? .012 : [9, 12].includes(b) ? .024 : [10, 13].includes(b) ? .034 : b > 8 ? .042 : 0)), b === 11 || b === 14 ? y + SHORT : y, z]);
/* those bodies carry things on the -x side, their right. They are worked out like all the others, as in a mirror, and turned over when it is written down */
const SWAP = [0, 1, 2, 6, 7, 8, 3, 4, 5, 12, 13, 14, 9, 10, 11, 15, 16];
const NB = 17, TW = 48, ROWS = 640, WIDE = Float64Array.from(REST.flat()), SLIM = Float64Array.from(NARROW.flat()); let R0 = WIDE; const Q = new Float64Array(NB * 4), P = new Float64Array(NB * 3);
let size = 64, data = new Float32Array(TW * 4 * size), top = 1, stamp = 0; const owner = [null], used = new Float64Array(ROWS);
export const poses = new THREE.DataTexture(data, TW, size, THREE.RGBAFormat, THREE.FloatType); poses.needsUpdate = true;
for (let b = 0; b < NB; b++) data[b * 8 + 3] = 1;
/* the picture starts small and grows with the crowd, since it is sent whole every frame */
function grow() { const d = new Float32Array(TW * 4 * (size *= 2)); d.set(data); data = d; poses.dispose(); poses.image = { data, width: TW, height: size }; poses.needsUpdate = true; }
/* a row for each body on show; rows nobody has used for a while are handed on */
export function row(who) { if (top > 8) for (let i = 1; i < top; i++) if (stamp - used[i] > 3000) { owner[i] = who; used[i] = stamp; return i; } if (top < ROWS) { if (top >= size) grow(); owner[top] = who; used[top] = stamp; return top++; } for (let i = 1; i < ROWS; i++) if (stamp - used[i] > 400) { owner[i] = who; return i; } return 0; }
export const owns = (r, who) => owner[r] === who;
/* still on show, though not posed anew this time */
export const kept = r => { used[r] = ++stamp; };

const S = Math.sin, K = Math.cos, clamp = (x, a, b) => x < a ? a : x > b ? b : x, sst = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, mix = (a, b, t) => a + (b - a) * t;
/* ---- small quaternion kit, all in place ---- */
function eul(b, par, yaw, pitch, roll) { const a = S(yaw / 2), c = K(yaw / 2), d = S(pitch / 2), e = K(pitch / 2), f = S(roll / 2), g = K(roll / 2); let x = c * d * g + a * e * f, y = a * e * g - c * d * f, z = c * e * f - a * d * g, w = c * e * g + a * d * f; if (par >= 0) mul(b, par, x, y, z, w); else set(b, x, y, z, w); }
function set(b, x, y, z, w) { const i = b * 4; Q[i] = x; Q[i + 1] = y; Q[i + 2] = z; Q[i + 3] = w; }
function mul(b, par, x, y, z, w) { const i = par * 4, X = Q[i], Y = Q[i + 1], Z = Q[i + 2], W = Q[i + 3]; set(b, W * x + X * w + Y * z - Z * y, W * y - X * z + Y * w + Z * x, W * z + X * y - Y * x + Z * w, W * w - X * x - Y * y - Z * z); }
/* results handed from one step to the next. In one typed array, because plain variables shared like this leave rubbish behind on every write */
const T9 = new Float64Array(9);
function rot(b, x, y, z) { const i = b * 4, a = Q[i], c = Q[i + 1], d = Q[i + 2], w = Q[i + 3], tx = 2 * (c * z - d * y), ty = 2 * (d * x - a * z), tz = 2 * (a * y - c * x); T9[0] = x + w * tx + c * tz - d * ty; T9[1] = y + w * ty + d * tx - a * tz; T9[2] = z + w * tz + a * ty - c * tx; }
/* where a joint ends up when it hangs on its parent */
function hang(b, par) { const i = b * 3, j = par * 3; rot(par, R0[i] - R0[j], R0[i + 1] - R0[j + 1], R0[i + 2] - R0[j + 2]); P[i] = P[j] + T9[0]; P[i + 1] = P[j + 1] + T9[1]; P[i + 2] = P[j + 2] + T9[2]; }
/* a point given in resting coordinates, carried along by a bone */
function on(b, x, y, z) { const j = b * 3; rot(b, x - R0[j], y - R0[j + 1], z - R0[j + 2]); T9[0] += P[j]; T9[1] += P[j + 1]; T9[2] += P[j + 2]; }
const t4 = new Float64Array(4);
const AX = new Float64Array(9); /* three axes, for basis() to turn into a quaternion in t4 */
function basis() { const xx = AX[0], xy = AX[1], xz = AX[2], yx = AX[3], yy = AX[4], yz = AX[5], zx = AX[6], zy = AX[7], zz = AX[8], tr = xx + yy + zz; let s; if (tr > 0) { s = .5 / Math.sqrt(tr + 1); t4[3] = .25 / s; t4[0] = (yz - zy) * s; t4[1] = (zx - xz) * s; t4[2] = (xy - yx) * s; } else if (xx > yy && xx > zz) { s = 2 * Math.sqrt(1 + xx - yy - zz); t4[3] = (yz - zy) / s; t4[0] = .25 * s; t4[1] = (yx + xy) / s; t4[2] = (zx + xz) / s; } else if (yy > zz) { s = 2 * Math.sqrt(1 + yy - xx - zz); t4[3] = (zx - xz) / s; t4[0] = (yx + xy) / s; t4[1] = .25 * s; t4[2] = (zy + yz) / s; } else { s = 2 * Math.sqrt(1 + zz - xx - yy); t4[3] = (xy - yx) / s; t4[0] = (zx + xz) / s; t4[1] = (zy + yz) / s; t4[2] = .25 * s; } }
/* the resting arm slants outward a little: undo that before a solved direction is applied */
/* turns a bone from the way it was drawn to straight down. The dead keep the crooked arms they were posed with (k = -1) */
const mend = (REST, k) => { const FIX = {}; for (const [b, c] of [[UPA, FRA], [FRA, HAA], [UPB, FRB], [FRB, HAB]]) { const d = [0, 1, 2].map(i => REST[c][i] - REST[b][i]), l = Math.hypot(...d), q = [d[2] / l * k, 0, -d[0] / l * k, 1 - d[1] / l], n = Math.hypot(...q); FIX[b] = q.map(v => v / n); FIX[b].l = l; } return FIX; }, FIXW = mend(REST, -1), FIXN = mend(NARROW, 1); let FIX = FIXW, LA = FIXW[UPA].l, LB = FIXW[FRA].l;
const TH = .35, SH = .333, TOL = .0001;
const quat = new Float64Array(8);
/* two bones from joint b to a target, bending towards the pole (both left in AIM). g: 1 for a knee, -1 for an elbow. Leaves both turns in quat[0..7] */
const AIM = new Float64Array(6); /* target, then pole */
function reach(b, la, lb, g) {
  const j = b * 3, px = AIM[3], py = AIM[4], pz = AIM[5]; let dx = AIM[0] - P[j], dy = AIM[1] - P[j + 1], dz = AIM[2] - P[j + 2], D = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-6; dx /= D; dy /= D; dz /= D; D = clamp(D, Math.abs(la - lb) + .03, (la + lb) * .9985);
  let q = px * dx + py * dy + pz * dz, kx = px - dx * q, ky = py - dy * q, kz = pz - dz * q; const kl = Math.sqrt(kx * kx + ky * ky + kz * kz) || 1; kx /= kl; ky /= kl; kz /= kl;
  let c = clamp((la * la + D * D - lb * lb) / (2 * la * D), -1, 1), s = Math.sqrt(1 - c * c);
  for (let n = 0; n < 2; n++) { const ux = dx * c + kx * s, uy = dy * c + ky * s, uz = dz * c + kz * s, zx = g * (kx * c - dx * s), zy = g * (ky * c - dy * s), zz = g * (kz * c - dz * s), yx = -ux, yy = -uy, yz = -uz; AX[0] = yy * zz - yz * zy; AX[1] = yz * zx - yx * zz; AX[2] = yx * zy - yy * zx; AX[3] = yx; AX[4] = yy; AX[5] = yz; AX[6] = zx; AX[7] = zy; AX[8] = zz; basis(); quat[n * 4] = t4[0]; quat[n * 4 + 1] = t4[1]; quat[n * 4 + 2] = t4[2]; quat[n * 4 + 3] = t4[3]; const la2 = la * s, lc = la * c; s = -la2 / lb; c = (D - lc) / lb; }
}
function fixed(n, f) { const X = quat[n], Y = quat[n + 1], Z = quat[n + 2], W = quat[n + 3], x = f[0], y = f[1], z = f[2], w = f[3]; t4[0] = W * x + X * w + Y * z - Z * y; t4[1] = W * y - X * z + Y * w + Z * x; t4[2] = W * z + X * y - Y * x + Z * w; t4[3] = W * w - X * x - Y * y - Z * z; }
/* ease bone b from its present turn towards t4 */
function towards(b, k) { const i = b * 4, f = Q[i] * t4[0] + Q[i + 1] * t4[1] + Q[i + 2] * t4[2] + Q[i + 3] * t4[3] < 0 ? -k : k, r = 1 - k; const x = Q[i] * r + t4[0] * f, y = Q[i + 1] * r + t4[1] * f, z = Q[i + 2] * r + t4[2] * f, w = Q[i + 3] * r + t4[3] * f, l = Math.sqrt(x * x + y * y + z * z + w * w) || 1; set(b, x / l, y / l, z / l, w / l); }

/* ---- what the hands do ---- all in resting coordinates, carried along by the chest */
/* an old-style arm angle (0 hanging, 1.2 held out, 2.6 overhead) as a path for the hand; x is mirrored for the A side */
const PATH = [[-1.2, .30, .84, -.30], [-.5, .27, .72, -.16], [0, .235, .655, .02], [.35, .215, .74, .20], [.7, .18, .87, .30], [1.0, .155, .90, .345], [1.25, .145, .895, .365], [1.45, .15, 1.06, .36], [1.75, .20, 1.24, .30], [2.1, .38, 1.40, .17], [2.65, .37, 1.475, .06], [3.4, .24, 1.55, -.02]];
function path(a) { let i = 0; while (i < PATH.length - 2 && a > PATH[i + 1][0]) i++; const p = PATH[i], q = PATH[i + 1], t = clamp((a - p[0]) / (q[0] - p[0]), 0, 1); T9[3] = mix(p[1], q[1], t); T9[4] = mix(p[2], q[2], t); T9[5] = mix(p[3], q[3], t); }
/* how each thing is carried: h hand at rest, r hand at a run, d and e which way it points (at rest, at a run), k how firmly the arm is given to it, two: the other hand helps, up: stays upright */
const pole = { h: [.208, .996, .270], r: [.208, .996, .270], d: [.08, 1, 0], e: [.08, 1, 0], k: .97, kr: .96, up: 1 }, small = { h: [.205, .80, .195], r: [.21, .90, .20], d: [.05, 1, .20], e: [.05, 1, .35], k: .9, kr: .55, up: .6 };
export const CARRY = {
  staff: pole, bellstaff: pole, spear: { ...pole, d: [.03, 1, .0] }, parasol: { ...pole, h: [.185, .90, .17], r: [.19, .92, .17], d: [-.05, 1, -.12], e: [-.05, 1, .05], kr: .95 }, balloon: { ...pole, h: [.21, .88, .16], r: [.22, .94, .14], d: [0, 1, 0], e: [0, 1, -.25], kr: .7 },
  broom: { ...pole, h: [.14, .92, .20], d: [.16, 1, -.10], two: [-.02, .74, .235], kr: .6 }, lamp: { ...pole, h: [.236, .715, .115], r: [.24, .84, .16], d: [0, 1, 0], e: [0, 1, .1] },
  tray: { h: [.17, .875, .225], r: [.17, .90, .225], d: [0, 1, 0], e: [0, 1, 0], k: 1, kr: 1, up: 1, two: [-.115, .860, .245] }, abacus: { h: [.12, .90, .235], r: [.20, .88, .20], d: [0, .9, -.45], e: [0, 1, 0], k: 1, kr: .7, up: 1, two: [-.10, .905, .245] },
  flute: { h: [.175, 1.165, .165], r: [.20, .88, .20], d: [0, 1, .02], e: [0, 1, .3], k: 1, kr: .7, up: 1, two: [.055, 1.160, .200], face: 1 }, rod: { ...pole, h: [.17, .90, .20], r: [.2, .92, .16], d: [.0, .82, .60], e: [.05, .8, -.62], two: [.03, .80, .24], kr: .9 },
  hammer: { h: [.235, .76, .13], r: [.24, .84, .14], d: [0, .35, 1], e: [0, .5, 1], k: .8, kr: .5, up: 0 }, brush: { ...small, d: [-.2, 1, .55] }, knife: { h: [.215, .84, .19], r: [.24, .86, .02], d: [0, .75, .75], e: [.1, .3, -1], k: .95, kr: .95, up: 1 }, scope: { h: [.185, .83, .20], r: [.21, .88, .18], d: [0, 1, 0], e: [0, 1, 0], k: .9, kr: .6, up: .3 },
  pike: { h: [.235, .76, .06], r: [.24, .80, .02], d: [0, .50, .95], e: [0, .55, .95], k: 1, kr: 1, up: 1 },
  pinwheel: small, apple: small, skewer: small, fan: { ...small, h: [.15, .96, .22], d: [-.10, 1, .12] }, fishbag: { ...small, h: [.20, .84, .20], d: [0, 1, 0], up: 1 },
};
/* how a body holds itself. stoop: bent back, bounce, sway of the hips, arm: size of the arm swing, pace: length of step */
const PLAIN = { stoop: 0, bounce: 1, sway: 1, arm: 1, pace: 1, foul: 0 };
export const GAIT = { plain: PLAIN, old: { ...PLAIN, stoop: .20, bounce: .55, sway: .8, arm: .55, pace: .78 }, kid: { ...PLAIN, bounce: 1.7, arm: 1.35, pace: .95 }, proud: { ...PLAIN, stoop: -.05, sway: .6, arm: .8, pace: 1.08 }, soft: { ...PLAIN, sway: 1.7, arm: .85, pace: .94 }, broad: { ...PLAIN, sway: 1.5, bounce: .8, arm: 1.1, pace: .94, wide: .025 },
  dead: { ...PLAIN, stoop: .34, bounce: .7, sway: 2.4, arm: .25, pace: .8, foul: 1 }, rush: { ...PLAIN, stoop: .46, bounce: 1.3, sway: 1.6, arm: .5, foul: 1 }, hulk: { ...PLAIN, stoop: .30, bounce: 1, sway: 2, arm: .9, pace: 1.0, foul: .8, wide: .04 }, king: { ...PLAIN, stoop: .10, bounce: .6, sway: 1.1, arm: .5, foul: .55, wide: .03 }, float: { ...PLAIN, float: 1 }, guard: { ...PLAIN, shield: 1, stoop: .10, sway: 1.1, arm: .5, pace: .85, wide: .03 } };

/* swings and turns of weapons other than the staff, by number: moves.js fills these in */
export const MOVES = {}, SPIN = {};

let seeds = 0;
export const body = () => ({ t: -1, x: 0, y: 0, z: 0, ry: 0, v: 0, lx: 0, lz: 1, m: 0, ph: 0, ac: 0, sp: 0, sv: 0, rp: 0, rv: 0, tu: 0, tx: 0, tz: 0, wx: 0, wz: 0, px: 0, pz: 0, qx: 0, qz: 0, la: 0, ra: 0, le: 0, land: 0, k: 0, ga: 0, gb: 0, act: null, live: false, hit: 0, e: 0, n: 0, sit: 0, slope: 0, seed: (++seeds * .61803) % 1 * 100, foot: 0, lift: 0 });
/* foot path. ph: 0 at landing. d: share of the time it is down. Results: T9[6] along the way, T9[7] height of the ankle, T9[8] pitch (toes down is positive) */
const H0 = .092;
function step(ph, d, A, run, lift, reachF) {
  const ahead = A * (1 - .34 * run), behind = -A * (1 + .34 * run);
  const down = u => { const c = ahead + (behind - ahead) * u, e = sst(.52 - run * .12, 1, u), th = e * mix(.72, .95, run) - (1 - sst(0, .16, u)) * mix(.34, .10, run) * reachF; T9[8] = th; if (th >= 0) { T9[7] = H0 * K(th) + .098 * S(th); T9[6] = c + .098 - .098 * K(th) + H0 * S(th); } else { T9[7] = H0 * K(th) - .05 * S(th); T9[6] = c - .05 + H0 * S(th) + .05 * K(th); } };
  if (ph < d) return down(ph / d);
  const w = (ph - d) / (1 - d); down(1); const y1 = T9[7], z1 = T9[6], p1 = T9[8]; down(0); const e = w * w * (3 - 2 * w), hump = S(Math.PI * Math.pow(w, mix(.80, .72, run)));
  T9[6] = mix(z1, T9[6], e); T9[7] = mix(y1, T9[7], e) + lift * hump; T9[8] = mix(p1, T9[8], sst(.35, 1, w)) + mix(.12, .55, run) * S(Math.PI * Math.min(1, w * 1.5)) * (1 - w);
}
const REACTS = { swing: 1, pick: 1, chop: 1, fish: 1, dash: 1, reel: 1, skid: 1, jump: 1, carry: 1, swim: 1 };
/* o: { yaw, pitch, left, mouth, act, e, n, sit, slope, ga, gb } */
/* piv: where the lantern hangs, if the thing in the hand has one */
export function pose(r, st, piv, x, y, z, ry, s, now, phase, stride, right, lean, flash, o, hold, G, turned = 0, tails = 0) {
  R0 = turned ? SLIM : WIDE; FIX = turned ? FIXN : FIXW; LA = FIX[UPA].l; LB = FIX[FRA].l; const wx = x, wry = ry; if (turned) { x = -x; ry = -ry; } let dt = now - st.t; if (st.t < 0 || dt < 0 || dt > .25) dt = 0; const cold = st.t < 0; st.t = now; used[r] = ++stamp;
  const legs = s / 1.1 * G.pace * (turned ? .86 : 1), C0 = hold ? CARRY[hold] : null; OUT = turned > 1 ? .62 : .16;
  /* ---- what is this body really doing? ---- */
  let mx = x - st.x, mz = z - st.z, d = Math.sqrt(mx * mx + mz * mz); let dr = ry - st.ry; dr = Math.atan2(S(dr), K(dr)); st.x = x; st.z = z; st.ry = ry;
  if (cold || d > 1.6) { d = mx = mz = 0; dr = 0; if (cold) { st.y = y; st.v = stride > .5 ? 1.2 : 0; } st.y = y; }
  if (dt > 0) {
    let vm = d / dt; if (vm < .06 && stride > .35) { vm = 1.35 * stride * legs; st.lx += (0 - st.lx) * .2; st.lz += (1 - st.lz) * .2; d = vm * dt; } else if (vm > .12) { const c = K(ry), q = S(ry), a = (mx * c - mz * q) / d, b = (mx * q + mz * c) / d, f = 1 - Math.exp(-dt * 16); st.lx += (a - st.lx) * f; st.lz += (b - st.lz) * f; }
    vm = Math.min(vm, 9); const was = st.v, k = 1 - Math.exp(-dt * 18); st.v += (vm - st.v) * k; const acc = clamp((st.v - was) / dt, -34, 34) * st.lz; st.ac += (acc - st.ac) * (1 - Math.exp(-dt * 24)); /* the chest hangs behind the hips on a spring: it leans into a start, comes on past a stop, and settles */ st.sv += ((clamp(st.ac * .0125, -.30, .30) - st.sp) * 230 - st.sv * 13) * dt; st.sp = clamp(st.sp + st.sv * dt, -.42, .42); st.rv += ((clamp(st.tu * .035, -.24, .24) - st.rp) * 210 - st.rv * 11) * dt; st.rp = clamp(st.rp + st.rv * dt, -.4, .4); st.tu += (clamp(dr / dt, -9, 9) - st.tu) * (1 - Math.exp(-dt * 9));
    const f = st.v / Math.sqrt(legs), L = 1.10 * Math.pow(Math.max(.25, f), .575) * legs; st.ph = (st.ph + d / L + (Math.abs(st.tu) > .8 && st.v < .5 ? Math.abs(st.tu) * dt * .22 : 0)) % 1;
    const go = G.float ? 0 : Math.max(sst(.10, .75, st.v), st.v < .6 ? sst(.7, 2.6, Math.abs(st.tu)) * .7 : 0); st.m += (go - st.m) * (1 - Math.exp(-dt * (go > st.m ? 18 : 10)));
    /* cloth and hair trail behind, overshoot, and settle */
    const gx = -st.lx * st.v / 6 - st.tu * .045, gz = -st.lz * st.v / 6; st.wx += ((gx - st.tx) * 95 - st.wx * 9.5) * dt; st.wz += ((gz - st.tz) * 95 - st.wz * 9.5) * dt; st.tx = clamp(st.tx + st.wx * dt, -1.5, 1.5); st.tz = clamp(st.tz + st.wz * dt, -1.6, 1.2);
    st.qx += (-st.px * 46 - st.qx * 3.4 - st.ac * .22 + S(now * 2.1 + st.seed) * .5 * (.2 + st.m)) * dt; st.qz += (-st.pz * 46 - st.qz * 3.4 + st.tu * st.v * .16 + S(now * 1.7 + st.seed) * .35) * dt; st.px = clamp(st.px + st.qx * dt, -.9, .9); st.pz = clamp(st.pz + st.qz * dt, -.9, .9);
    const a = o?.act || null; if (a) { st.act = a; st.live = true; st.e = o.e || 0; st.n = o.n || 0; st.k += (1 - st.k) * (1 - Math.exp(-dt * (a === 'fish' ? 14 : 42))); } else if (st.act) { if (st.live) { st.live = false; if (st.act === 'dash') st.land = 1; else if (st.act === 'jump') st.land = st.n; } st.e = Math.min(1, st.e + dt); st.k *= Math.exp(-dt * (st.act === 'dash' ? 16 : 10)); if (st.k < .02) { st.act = null; st.k = 0; } }
    st.land = Math.max(0, st.land - dt * 4.2); st.sit += ((o?.sit ? 1 : 0) - st.sit) * (1 - Math.exp(-dt * 12)); st.slope += ((o?.slope || 0) - st.slope) * (1 - Math.exp(-dt * 8)); st.la += ((o?.left || 0) - st.la) * (1 - Math.exp(-dt * 24)); st.ra += (right - st.ra) * (1 - Math.exp(-dt * 24)); st.le += (lean - st.le) * (1 - Math.exp(-dt * 20));
  } else if (cold) { st.la = o?.left || 0; st.ra = right; st.le = lean; st.sit = o?.sit ? 1 : 0; st.m = stride > .3 ? 1 : 0; if (o?.act) { st.act = o.act; st.k = 1; st.e = o.e || 0; st.n = o.n || 0; } }
  if (cold && stride > .3 && !dt) st.ph = phase / 6.2832 % 1; if (o?.ph !== undefined) { st.ph = o.ph; st.v = o.v || 0; st.m = o.v ? 1 : 0; st.lx = 0; st.lz = 1; }
  /* ---- gait ---- */
  const v = st.v, f = v / Math.sqrt(legs), run = sst(2.7, 4.9, f), m = st.m, seat = st.sit, sd = st.seed, L = 1.10 * Math.pow(Math.max(.25, f), .575) * legs, D = mix(mix(.63, .50, sst(1.6, 3.2, f)), .34, run), A = L * D * .5 / s, ph = st.ph, w2 = 6.2832, foul = G.foul;
  const act = st.act, ak = st.k, e = st.e, up = st.slope, dash = act === 'dash' ? ak : 0, big = act === 'swing' && st.n > 1;
  const ps = K(w2 * ph), pl = K(w2 * (ph - .045)), bob = K(2 * w2 * (ph - D / 2));
  /* standing about: weight from one leg to the other, breath, a look round */
  const still = (1 - m) * (1 - seat) * (1 - ak), sw = clamp(S(now * .31 + sd) * 2.6 + S(now * .13 + sd * 2) * .7, -1, 1) * still, br = S(now * 1.75 + sd * 3), drift = S(now * .73 + sd * 2) * .5 + S(now * .41 + sd) * .5;
  let py = (-.012 + bob * .014 * G.bounce * (1 - run)) * m + (-.052 - bob * .034 * G.bounce) * run * m - .010 * (1 - m) - st.land * .21 * S(Math.min(1, st.land) * 3.14) - dash * .10 - up * up * .03, pxx = (-K(w2 * (ph - D / 2)) * mix(.017, .006, run) * G.sway) * m + sw * .044, pz = .012 * run * m;
  const tw = turned > 1 && C0?.d === pole.d ? .4 : 1; let pYaw = ps * mix(.09, .15, run) * m * tw * G.sway ** .3, pRoll = -K(w2 * (ph - D / 2)) * .040 * m * (1 - run * .6) * G.sway + sw * .085, pPit = mix(.03, .10, run) * m + G.stoop * .25;
  let sPit = mix(.02, .075, run) * m + G.stoop * .75 + st.sp * (1 - seat) + st.land * .16 * S(Math.min(1, st.land) * 3.14) + br * .010 + up * .35 * m, sYaw = -ps * mix(.17, .34, run) * m * tw * mix(1, G.arm, .5) - pYaw * .4 + st.rp * mix(.55, 1, m), sRoll = -pRoll * 1.25 - sw * .03 - clamp(st.tu * v * .014, -.26, .26);
  pRoll -= clamp(st.tu * v * .009, -.17, .17); let hPit = 0, hYaw = (o?.yaw || 0) * (turned ? -1 : 1), hRoll = drift * .03 * still; const hl = -(o?.pitch || 0); let le = st.le;
  /* leaning from the hips, not from the heels: a bow folds the body */
  const fold = Math.max(0, le - .18); pPit += Math.min(le, .18) * .5 + fold * .75; sPit += Math.min(le, .18) * .5 + fold * .45; pz -= fold * .13; py -= fold * .05;
  if (flash > .3 && !foul) { sPit -= .22; hPit += .15; }
  /* ---- feet ---- */
  const lift = mix(.045 + .02 * G.bounce, .235, run) * sst(0, .5, m), narrow = mix(.066, .046, run) + (G.wide || 0), rf = 1 - .55 * sst(0, 1, Math.max(0, -st.lz));
  let ax, ay, az, ap, aw, bx, by, bz, bp, bw; const cx = st.lx, cz = st.lz, limp = foul * .35;
  step(ph, D, A, run, lift, rf); ax = -narrow + T9[6] * cx; ay = T9[7]; az = T9[6] * cz; ap = T9[8]; aw = -.10 - st.tu * .03; step((ph + .5) % 1, D, A * (1 - limp * .5), run, lift * (1 - limp), rf); bx = narrow + T9[6] * cx; by = T9[7]; bz = T9[6] * cz; bp = T9[8] + limp * .3; bw = .10 - st.tu * .03;
  { const j = 1 - m, q = m * j, w = (G.wide || 0) - (turned ? .013 : 0); const X = -.094 - w + Math.max(0, sw) * -.012, Y = .098 + w + Math.min(0, sw) * -.012; const da = Math.abs(az - .028) + Math.abs(ax - X), db = Math.abs(bz + .020) + Math.abs(bx - Y); ax = mix(X, ax, m); az = mix(.028 + Math.max(0, sw) * .02, az, m); ay = mix(H0, ay, m) + q * Math.min(.5, da) * .5; ap = mix(0, ap, m); aw = mix(-.24, aw, m); bx = mix(Y, bx, m); bz = mix(-.020 + Math.max(0, -sw) * .03, bz, m); by = mix(H0, by, m) + q * Math.min(.5, db) * .5; bp = mix(0, bp, m); bw = mix(.30, bw, m); }
  /* ground that is not flat: each foot finds its own height, and the hips come down to the lower one */
  if (o?.ground) { const c = K(ry), q = S(ry), w = 1 - Math.exp(-dt * 26); let tn = turned ? -1 : 1, a = o.ground((x + (c * ax + q * az) * s) * tn, z + (c * az - q * ax) * s) - y, b = o.ground((x + (c * bx + q * bz) * s) * tn, z + (c * bz - q * bx) * s) - y; a = clamp(a, -.34, .34); b = clamp(b, -.34, .34); st.ga += (a - st.ga) * w; st.gb += (b - st.gb) * w; const ga = st.ga / s, gb = st.gb / s; ay += ga; by += gb; py += Math.min(0, Math.min(ga, gb)) * .8 + Math.max(0, Math.min(ga, gb)) * .6; }
  /* ---- things done with the whole body ---- */
  let W = null, ik = 0, ikx = 0, iky = 0, ikz = 0, il = 0, ilx = 0, ily = 0, ilz = 0, dx = 0, dy = 1, dz = 0, dk = 0;
  if (ak > .002 && REACTS[act]) {
    const plant = ak * (1 - m); let fa = 0, fb = 0, low = 0;
    if (act === 'swing' && MOVES[st.n]) {
      const w = W = MOVES[st.n](e), c = K(w[13]); sYaw = mix(sYaw, w[0], ak); pYaw = mix(pYaw, w[1], ak); sPit = mix(sPit, w[2], ak); sRoll = mix(sRoll, w[3], ak); hYaw -= sYaw * .75 * ak; hPit += w[18] * ak; low = w[4]; fa = w[15]; fb = w[16]; pz += w[22] * ak; const up = w[17] * ak; py += up; ay += up; by += up;
      ik = ak; ikx = w[5]; iky = w[6]; ikz = w[7]; il = ak * w[11]; ilx = w[8]; ily = w[9]; ilz = w[10]; dx = S(w[12]) * c; dy = S(w[13]); dz = K(w[12]) * c; dk = ak;
    } else if (act === 'swing') {
      const wind = sst(0, .16, e), go = 1 - Math.pow(1 - clamp((e - .10) / .75, 0, 1), 2.6), n = st.n, sgn = n === 1 ? -1 : 1, th = big ? .55 - go * .5 : sgn * mix(mix(.9, 1.75, wind), -1.35, go), R = big ? .40 : .37;
      sYaw = mix(sYaw, th * (big ? .5 : .52), ak); pYaw = mix(pYaw, th * .22, ak); sPit = mix(sPit, big ? .24 : .16 + go * .10, ak); hYaw -= sYaw * .75 * ak; fa = big ? .20 : .24; fb = -.24; low = big ? .10 : .07;
      ik = ak; ikx = S(th * .75) * R; iky = 1.02 - go * .10 + (big ? -.04 : 0); ikz = K(th * .75) * R * .92; dx = S(th * 1.05); dy = mix(.42, .02, go); dz = K(th * 1.05); dk = ak; if (big) { il = ak; ilx = ikx * .5 - .03; ily = iky - .05; ilz = ikz * .75; } else { il = ak * .8; ilx = -.27 - go * .02; ily = .96; ilz = -.10 + go * .16; }
    } else if (act === 'chop') {
      const a = sst(0, .34, e), h = sst(.34, .56, e), k = a * (1 - h); sPit = mix(sPit, -.20 * k + .62 * h * (1 - .4 * sst(.7, 1, e)), ak); sYaw = mix(sYaw, .28 * k - .10 * h, ak); low = .03 + .12 * h; fa = .17; fb = -.17; hPit -= .15 * h;
      ik = ak; ikx = mix(.17, .06, h); iky = mix(mix(.95, 1.42, a), .90, h); ikz = mix(mix(.25, .06, a), .42, h); il = ak; ilx = mix(.05, -.04, h); ily = iky - mix(.02, .10, a) + .10 * h; ilz = ikz - .02; dx = 0; dy = mix(mix(.8, .55, a), .10, h); dz = mix(mix(.4, -.85, a), 1, h); dk = ak;
    } else if (act === 'pick') {
      const a = S(Math.PI * Math.pow(clamp(e, 0, 1), .8)); pPit = mix(pPit, .50 * a, ak); sPit = mix(sPit, .62 * a, ak); low = .27 * a; pz -= .13 * a * ak; fa = .20; fb = -.16; hPit -= .25 * a; sYaw = mix(sYaw, .22 * a, ak); il = ak; ilx = mix(-.20, -.07, a); ily = mix(.70, .66, a); ilz = mix(.12, .42, a);
    } else if (act === 'fish') {
      const c = 1 - sst(0, .55, e), back = S(Math.PI * clamp(e / .5, 0, 1)) * (e < .5 ? 1 : 0); sPit = mix(sPit, .05 - back * .16, ak); sYaw = mix(sYaw, .16 + back * .2, ak); fa = .13; fb = -.13; low = .035; void c; const nod = st.n ? S(now * 21) * .05 : 0;
      ik = ak; ikx = .13; iky = .92 + back * .34; ikz = .27 - back * .20; il = ak; ilx = .03; ily = .80 + back * .34; ilz = .25 - back * .16; dx = -.05; dy = mix(.62, 1, back) + nod; dz = mix(.80, -.35, back); dk = ak;
    } else if (act === 'reel') { sPit = mix(sPit, -.28, ak); fa = .20; fb = -.16; low = .10; ik = ak; ikx = .12; iky = 1.16; ikz = .24; il = ak; ilx = .02; ily = 1.0; ilz = .26; dy = .95; dz = .05; dk = ak; }
    else if (act === 'dash') { const g = ak; pPit = mix(pPit, .30, g); sPit = mix(sPit, .34, g); sYaw = mix(sYaw, -.30, g); hPit -= .42 * g; ax = mix(ax, -.06, g); ay = mix(ay, .30, g); az = mix(az, .30, g); ap = mix(ap, .15, g); bx = mix(bx, .06, g); by = mix(by, .22, g); bz = mix(bz, -.50, g); bp = mix(bp, 1.0, g); ik = g; ikx = .28; iky = .86; ikz = -.20; il = g * .9; ilx = -.17; ily = .98; ilz = .30; dx = .10; dy = .42; dz = -.90; dk = g; }
    else if (act === 'skid') { const g = ak; sPit = mix(sPit, sPit - cz * .30, g); sRoll += cx * .24 * g; py -= .10 * g; ax = mix(ax, -.10 + cx * .28, g); ay = mix(ay, H0 + .01, g); az = mix(az, cz * .32 + .03, g); ap = mix(ap, -cz * .16, g); bx = mix(bx, .11 + cx * .10, g); by = mix(by, H0, g); bz = mix(bz, -.12 + cz * .02, g); bp = mix(bp, .20, g); il = g * .85; ilx = -.36; ily = 1.0; ilz = .10; hPit += .10 * g * cz; }
    else if (act === 'jump') { /* e: 0 leaving the ground, .5 at the top, 1 about to land */
      const g = ak, r = 1 - sst(.05, .5, e), d = sst(.5, 1, e), t = 1 - r - d; sPit = mix(sPit, .16 * r + .10 * t + .05 * d + .10 * run, g); pPit = mix(pPit, .06, g); hPit -= .10 * t * g; sYaw = mix(sYaw, -.12 * r - .2 * t, g); py += .02 * r * g;
      ax = mix(ax, -.075, g); ay = mix(ay, .30 * r + .34 * t + .12 * d, g); az = mix(az, .17 * r + .20 * t + .13 * d, g); ap = mix(ap, .25 * r + .10 * t - .12 * d, g); aw = mix(aw, -.06, g); bx = mix(bx, .08, g); by = mix(by, .13 * r + .27 * t + .11 * d, g); bz = mix(bz, -.24 * r - .20 * t - .02 * d, g); bp = mix(bp, 1.05 * r + .95 * t + .10 * d, g); bw = mix(bw, .08, g);
      ik = g * .9; ikx = .25 + .10 * d; iky = .90 + .10 * t + .20 * d; ikz = -.12 * r + .02 * t + .10 * d; il = g * .9; ilx = -.24 - .13 * d; ily = 1.05 * r + 1.0 * t + 1.14 * d; ilz = .24 * r + .15 * t + .06 * d; dx = .12; dy = .62; dz = -.62; dk = g * .8;
    } else if (act === 'carry') { /* both arms round something held against the chest. e: 1 drawn back to throw, below 0 let go of, n: size */
      const w = .10 + st.n * .10, f = Math.max(0, -e); sPit = mix(sPit, sPit - .10 - .26 * Math.max(0, e) + .44 * f, ak); pPit = mix(pPit, pPit + .14 * f, ak); py -= .015 * ak; ik = ak; ikx = w; iky = .87 + .22 * e + .42 * f; ikz = .27 - .07 * e + .20 * f; il = ak; ilx = -w; ily = .84 + .22 * e + .42 * f; ilz = .28 - .07 * e + .20 * f; dx = .5; dy = .85; dz = -.1; dk = ak * .9; fa = .05 + .15 * f + .06 * Math.max(0, e); fb = -.05 - .12 * f - .06 * Math.max(0, e);
    } else if (act === 'swim') { /* afloat, breast stroke. e: where in the stroke */
      const u = S(e * 6.283), k = .5 - .5 * K(e * 6.283); sPit = mix(sPit, .34 + .10 * m, ak); pPit = mix(pPit, .30 + .20 * m, ak); hPit -= .52 * ak; ax = mix(ax, -.07 - .08 * k, ak); az = mix(az, -.16 - .16 * u, ak); ay = mix(ay, .14 + .10 * k, ak); ap = mix(ap, .9, ak); bx = mix(bx, .07 + .08 * k, ak); bz = mix(bz, -.16 + .16 * u, ak); by = mix(by, .14 + .10 * (1 - k), ak); bp = mix(bp, .9, ak);
      const o2 = sst(.15, .8, k); ik = ak; ikx = .08 + .34 * o2; iky = 1.10 - .06 * o2; ikz = .42 - .30 * o2; il = ak; ilx = -ikx; ily = iky; ilz = ikz; dx = .3; dy = .4; dz = -.9; dk = ak;
    }
    py -= low * ak; if (plant > 0 && act !== 'jump' && act !== 'swim') { az = mix(az, fa, plant); bz = mix(bz, fb, plant); bw = mix(bw, .5, plant); aw = mix(aw, -.05, plant); }
  }
  if (seat > .01) { const g = seat; py = mix(py, -.695 + br * .003, g); pz = mix(pz, -.03, g); pxx *= 1 - g; pPit = mix(pPit, -.06, g); const kick = o?.kick ? S(now * 2.2 + sd) * .05 : 0; ax = mix(ax, -.085, g); bx = mix(bx, .088, g); const fl = clamp((o?.floor ?? .5) / s - H0 - .01, .02, .215), far = .37 + (.215 - fl) * .85; ay = mix(ay, -fl + kick, g); by = mix(by, -fl - kick, g); az = mix(az, far + kick, g); bz = mix(bz, far - .025 - kick, g); ap *= 1 - g; bp *= 1 - g;
    /* on a cushion on the floor: kneeling, sat back on the heels */
    if (o?.floor > 0 && o.floor < .2) { py = mix(py, -.615 + br * .003, g); ax = mix(ax, -.072, g); bx = mix(bx, .072, g); ay = mix(ay, .058, g); by = mix(by, .058, g); az = mix(az, -.02, g); bz = mix(bz, -.02, g); ap = mix(ap, 2.6, g); bp = mix(bp, 2.6, g); aw = mix(aw, 0, g); bw = mix(bw, 0, g); } }
  if (foul) { const lurch = S(now * 1.3 + sd) * foul; sRoll += lurch * .10; hRoll += S(now * .9 + sd * 2) * .22 * foul; sPit += S(now * 1.9 + sd) * .04 * foul; hPit -= G.stoop * .8; }
  /* ---- bones ---- */
  eul(PEL, -1, pYaw, pPit, pRoll); P[0] = R0[0] + pxx; P[1] = R0[1] + py; P[2] = R0[2] + pz; hang(CHE, PEL); eul(CHE, PEL, sYaw, sPit, sRoll); hang(HEA, CHE);
  /* the head keeps itself level and looks where the turn is going */
  const lead = clamp(st.tu * .085, -.42, .42) * m; eul(HEA, CHE, clamp(hYaw - (sYaw + pYaw) * .85 * (1 - ak * .5) + lead + drift * .10 * still, -1.35, 1.35), clamp(hl + hPit - (sPit + pPit) * mix(.80, .35, clamp(fold * 2, 0, 1)) - (G.stoop > .1 ? G.stoop * .1 : 0), -1, 1), hRoll - (sRoll + pRoll) * .7);
  hang(THA, PEL); hang(THB, PEL);
  leg(THA, ax, ay, az, ap, aw); leg(THB, bx, by, bz, bp, bw);
  /* arms: first the swing of a walk, then whatever they are really for */
  hang(UPA, CHE); hang(UPB, CHE); const sa = mix(.40, .82, run) * G.arm * m, el = mix(.20, 1.32, run) * m + .20 * (1 - m), ea = mix(.20, .42, run) * G.arm * m;
  /* under a cloak the free arm simply hangs, and swings from the shoulder */
  if (turned > 1) arm(UPA, -1, -pl * .32 * m + .09 * m + .02 + .02 * drift * still, .030 * (1 - m) + br * .008, .10, .22 + .10 * m); else arm(UPA, -1, -pl * sa - .02 + mix(0, -.06, run) * m + .03 * drift * still, mix(.055, .13, run) * m + .02 + br * .012, mix(.10, .42, run) * m + .1, el - K(w2 * (ph - .10)) * ea);
  arm(UPB, 1, pl * sa - .02 + mix(0, -.06, run) * m - .03 * drift * still, mix(.055, .13, run) * m + .02 + br * .012, mix(.10, .42, run) * m + .1, el + K(w2 * (ph - .10)) * ea);
  /* the free arm of somebody who just stands: on the hip, low in front, behind the back, or simply hanging; each has a habit, and not all the time */
  if (still > .05 && !foul && !G.shield && !C0?.two && st.la < .3) { const way = turned > 1 ? 0 : sd * 1.7 % 4 | 0, q = still * sst(-.35, .15, S(now * .19 + sd * 3)) * (1 - sst(.06, .3, Math.abs(st.la))); if (way === 1) hand(UPA, .172, .868, .035, q * .96, -1); else if (way === 2) hand(UPA, .035, .775, .165, q * .94, -1); else if (way === 3) hand(UPA, .045, .835, -.175, q * .92, -1); }
  let la = st.la, ra = st.ra; if (C0?.up === 1 && !C0.two && ra > 1.7 && la < 1) { la = ra; ra = .1; } let wa = sst(.12, .5, Math.abs(la)), wb = sst(.16, .55, Math.abs(ra)), wave = 0;
  if (foul) { const u = clamp(la / 1.1, -.2, 1), q = 1 - m * .15; const y = turned ? .15 * (1 - u) : 0; hand(UPA, .17 + u * .06, mix(.93, 1.40, u) + y + S(now * 1.7 + sd) * .03, mix(.35, .16, u) + y * .3, q, -1); hand(UPB, .15 + u * .06, mix(.86, 1.36, u) + y * .7 + S(now * 1.4 + sd * 2) * .04, mix(.31, .16, u) + y * .3, q, 1); wa = wb = 0; }
  if (G.shield) { const c = clamp(-la, 0, .7) / .7; hand(UPA, mix(.05, .34, c), mix(.90, .74, c), mix(.30, .10, c), 1, -1); wa = 0; }
  if (C0 && !foul) {
    const h = C0.h, q = C0.r, g = run * m, k = mix(C0.k, C0.kr, g) * (1 - wb * (C0.up === 1 ? .25 : 1)), sy = C0 === pole || C0.d === pole.d ? pl * .034 * m : pl * .02 * m; hand(UPB, mix(h[0], q[0], g), mix(h[1], q[1], g) + Math.max(0, pl) * .02 * m + br * .003, mix(h[2], q[2], g) + sy, k * (1 - ik), 1);
    if (C0.two && la < 1.9 && !(C0.face && wb < .5 && ra > -.5 && ra < .6 && m > .3)) hand(UPA, -C0.two[0], C0.two[1] + br * .003, C0.two[2], (1 - g * .8) * (1 - il), -1); if (C0.two) wa *= C0.face ? 0 : .3;
    if (C0.up === 1 && (hold === 'tray' || C0.face || hold === 'abacus')) wb = 0;
  }
  if (wb > .01) { path(ra); if (ra > 1.95) { wave = sst(1.95, 2.3, ra) * S(now * 9.5 + sd); T9[3] += wave * .10; T9[4] -= Math.abs(wave) * .03; } hand(UPB, T9[3], T9[4], T9[5], wb * (1 - ik), 1); }
  if (wa > .01) { path(la); if (la > 1.95) { wave = sst(1.95, 2.3, la) * S(now * 9.5 + sd + 1); T9[3] += wave * .09; T9[4] -= Math.abs(wave) * .03; } hand(UPA, T9[3], T9[4], T9[5], wa * (1 - il), -1); }
  if (seat > .01 && !C0?.two) { if (wa < .3) hand(UPA, .115, .78, .22, seat * (1 - wa), -1); if (wb < .3 && !C0) hand(UPB, .115, .78, .22, seat * (1 - wb), 1); }
  if (ik > .01) hand(UPB, ikx, iky, ikz, ik, 1); if (il > .01) hand(UPA, -ilx, ily, ilz, il, -1);
  /* ---- the thing in the hand, and whatever dangles from it ---- */
  on(HAB, R0[ITEM * 3], R0[ITEM * 3 + 1] + (turned ? SHORT : 0), R0[ITEM * 3 + 2]); P[ITEM * 3] = T9[0]; P[ITEM * 3 + 1] = T9[1]; P[ITEM * 3 + 2] = T9[2];
  if (C0) { const g = run * m, k = C0.up; let X = mix(C0.d[0], C0.e[0], g) + S(now * 1.1 + sd) * .012, Y = mix(C0.d[1], C0.e[1], g), Z = mix(C0.d[2], C0.e[2], g) + pl * (C0.d === pole.d ? .02 : .07) * m * (k ? 1 : 0); if (seat > .01 && C0.d === pole.d) { X += .10 * seat; Z -= .1 * seat; } if (dk > .001) { X = mix(X, dx, dk); Y = mix(Y, dy, dk); Z = mix(Z, dz, dk); }
    if (wb > .02 && k < 1) { rot(HAB, 0, -.55, .85); X = mix(X, T9[0], wb * (1 - k)); Y = mix(Y, T9[1], wb * (1 - k)); Z = mix(Z, T9[2], wb * (1 - k)); }
    if (W && dk > .5) { const a = W[12], b = W[13], c = K(W[14]), q = S(W[14]); point(ITEM, X, Y, Z, c * S(a) * S(b) + q * K(a), c * K(a) * S(b) - q * S(a), -c * K(b)); } else point(ITEM, X, Y, Z, Math.abs(dk) > .5 ? 0 : S(sYaw * .5), 1); } else { const i = HAB * 4; set(ITEM, Q[i], Q[i + 1], Q[i + 2], Q[i + 3]); }
  if (piv) { R0[LAMP * 3] = piv[0]; R0[LAMP * 3 + 1] = piv[1]; R0[LAMP * 3 + 2] = piv[2]; } on(ITEM, R0[LAMP * 3], R0[LAMP * 3 + 1], R0[LAMP * 3 + 2]); P[LAMP * 3] = T9[0]; P[LAMP * 3 + 1] = T9[1]; P[LAMP * 3 + 2] = T9[2]; eul(LAMP, -1, 0, st.px, st.pz);
  /* a bowstring is drawn and an arrow laid on it; a chain flies out; the other hand takes hold of the shaft */
  if (C0?.stiff) { const a = W ? mix(1.57, W[20], ak) : 1.57; rot(ITEM, 0, 0, W ? -W[19] * ak : 0); P[LAMP * 3] += T9[0]; P[LAMP * 3 + 1] += T9[1]; P[LAMP * 3 + 2] += T9[2]; mul(LAMP, ITEM, S(a / 2), 0, 0, K(a / 2)); }
  else if (W && W[21] > .01) { const k = W[21] * ak, c = K(W[20]); point(LAMP, -S(W[19]) * c * k, 1 - k - S(W[20]) * k, -K(W[19]) * c * k, 0, 1, 0); }
  if (W && W[24] > .02) { const i = (C0?.stiff ? LAMP : ITEM) * 3, j = UPA * 3; rot(ITEM, 0, W[23], 0); let X = P[i] + T9[0], Y = P[i + 1] + T9[1], Z = P[i + 2] + T9[2], a = X - P[j], b = Y - P[j + 1], c = Z - P[j + 2], l = 1 - .055 / (Math.sqrt(a * a + b * b + c * c) || 1); grab(UPA, P[j] + a * l, P[j + 1] + b * l, P[j + 2] + c * l, W[24] * ak, -1); }
  if (G.shield) { on(HAA, R0[HAA * 3], R0[HAA * 3 + 1] - .06, R0[HAA * 3 + 2] + .06); P[LAMP * 3] = T9[0]; P[LAMP * 3 + 1] = T9[1]; P[LAMP * 3 + 2] = T9[2]; const c = clamp(-la, 0, .7); mul(LAMP, CHE, S(-c * .5), S(-.10 - c), 0, K(c)); const i = LAMP * 4, l = Math.hypot(Q[i], Q[i + 1], Q[i + 2], Q[i + 3]); for (let j = 0; j < 4; j++) Q[i + j] /= l; }
  /* ---- write it down ---- */
  const O = r * TW * 4, sn = turned ? -1 : 1; for (let b = 0; b < NB; b++) { const i = b * 4, j = b * 3, k = O + (turned ? SWAP[b] : b) * 8; rot(b, R0[j], R0[j + 1], R0[j + 2]); data[k] = Q[i]; data[k + 1] = Q[i + 1] * sn; data[k + 2] = Q[i + 2] * sn; data[k + 3] = Q[i + 3]; data[k + 4] = (P[j] - T9[0]) * sn; data[k + 5] = P[j + 1] - T9[1]; data[k + 6] = P[j + 2] - T9[2]; }
  const E = O + NB * 8; data[E] = st.tx * sn; data[E + 1] = st.tz; data[E + 2] = m * mix(.35, 1, run); data[E + 3] = sd; data[E + 4] = o?.mouth || 0; data[E + 5] = br; data[E + 6] = seat; data[E + 7] = -ps * m * .035 * sn;
  if (tails) ropes(st, O + (NB * 2 + 2) * 4, wx, y, z, wry, s, now, dt);
  /* a foot has just come down: whoever asked gets told (dust, splashes, sounds) */
  const side = ph < .5 ? 0 : 1; st.hit = 0; if (side !== st.foot) { st.foot = side; st.hit = m > .5 && act !== 'dash' ? side + 1 : 0; } poses.needsUpdate = true;
}
/* where a point of the thing in somebody's hand is in the world. p is in the geometry's own measure */
export function heldAt(r, p, x, y, z, ry, s, out) { const d = data, o = r * TW * 4 + ITEM * 8, X = d[o], Y = d[o + 1], Z = d[o + 2], W = d[o + 3], ux = 2 * (Y * p[2] - Z * p[1]), uy = 2 * (Z * p[0] - X * p[2]), uz = 2 * (X * p[1] - Y * p[0]), a = p[0] + W * ux + Y * uz - Z * uy + d[o + 4], b = p[1] + W * uy + Z * ux - X * uz + d[o + 5], c = p[2] + W * uz + X * uy - Y * ux + d[o + 6], q = S(ry), k = K(ry); return out.set(x + (k * a + q * c) * s, y + b * s, z + (k * c - q * a) * s); }
/* the two tails of a scarf: ropes of six knots each, that hang, blow and are dragged along. Kept in the world, handed over in the body's own measure */
const KN = 6, HANG = [.030 * .935, 1.235 * .935, -.108 * .935], GAP = .05 * .935, LONG = [.50 * .935, .41 * .935];
function ropes(st, at, x, y, z, ry, s, now, dt) {
  const R = st.rope ??= new Float64Array(KN * 12), k1 = 8, c = K(ry), q = S(ry), wind = .30;
  const a0 = st.anchor ??= new Float64Array(9); { const d = data, o = at - (NB * 2 + 2) * 4 + k1, X = d[o], Y = d[o + 1], Z = d[o + 2], W = d[o + 3]; for (let t = 0; t < 3; t++) { const px = t === 1 ? 1 : t ? 0 : HANG[0], py = t ? 0 : HANG[1], pz = t === 2 ? 1 : t ? 0 : HANG[2], ux = 2 * (Y * pz - Z * py), uy = 2 * (Z * px - X * pz), uz = 2 * (X * py - Y * px), f = t ? 0 : 1; a0[t * 3] = px + W * ux + Y * uz - Z * uy + f * d[o + 4]; a0[t * 3 + 1] = py + W * uy + Z * ux - X * uz + f * d[o + 5]; a0[t * 3 + 2] = pz + W * uz + X * uy - Y * ux + f * d[o + 6]; } }
  /* the way out of the back, along the ground */
  const bl = Math.hypot(a0[6], a0[8]) || 1, bx = -(c * a0[6] + q * a0[8]) / bl, bz = -(c * a0[8] - q * a0[6]) / bl, first = !(st.roped > 0) || now - st.roped > .5 || now < st.roped, n = first ? 24 : dt > .034 ? 2 : 1, h = first ? .016 : Math.min(.034, dt / n); st.roped = now;
  for (let k = 0; k < 2; k++) { const w = (k - .5) * GAP, L = LONG[k] / (KN - 1) * s, o = k * KN * 6; const la = a0[0] + a0[3] * w, ld = a0[2] + a0[5] * w, ax = x + (c * la + q * ld) * s, ay = y + (a0[1] + a0[4] * w) * s, az = z + (c * ld - q * la) * s;
    if (first || Math.abs(R[o] - ax) + Math.abs(R[o + 2] - az) > .9) for (let j = 0; j < KN; j++) { const i = o + j * 6; R[i] = R[i + 3] = ax + bx * j * .02; R[i + 1] = R[i + 4] = ay - j * L; R[i + 2] = R[i + 5] = az + bz * j * .02; }
    if (h > 0) for (let e = 0; e < n; e++) {
      for (let j = 1; j < KN; j++) { const i = o + j * 6, hold = Math.pow(.93, h * 60), vx = (R[i] - R[i + 3]) * hold, vy = (R[i + 1] - R[i + 4]) * hold, vz = (R[i + 2] - R[i + 5]) * hold, g = .9 + wind * 3.2; R[i + 3] = R[i]; R[i + 4] = R[i + 1]; R[i + 5] = R[i + 2]; R[i] += vx + (.9 * g + S(now * 3.1 + j * 1.4 + k * 2 + st.seed) * .8 * g) * h * h; R[i + 2] += vz + (.55 * g + K(now * 2.3 + j * 1.8 + st.seed) * .7 * g) * h * h; R[i + 1] += vy - (6.2 + Math.min(6, st.v) * 1.6) * h * h; }
      for (let it = 0; it < 4; it++) { R[o] = ax; R[o + 1] = ay; R[o + 2] = az;
        for (let j = 1; j < KN; j++) { const i = o + j * 6, p = i - 6, X = R[i] - R[p], Y = R[i + 1] - R[p + 1], Z = R[i + 2] - R[p + 2], l = Math.sqrt(X * X + Y * Y + Z * Z) || 1, f = j === 1 ? L / l - 1 : (L / l - 1) * .5; R[i] += X * f; R[i + 1] += Y * f; R[i + 2] += Z * f; if (j > 1) { R[p] -= X * f; R[p + 1] -= Y * f; R[p + 2] -= Z * f; } }
        for (let j = 1; j < KN; j++) { const i = o + j * 6, d = (R[i] - ax) * bx + (R[i + 2] - az) * bz, need = (.030 + j * (.034 + .09 * Math.max(0, -a0[7]))) * s; if (d < need) { R[i] += bx * (need - d); R[i + 2] += bz * (need - d); } if (R[i + 1] < y + .03) R[i + 1] = y + .03; } } }
    /* cloth does not stretch: whoever was moved a long way in one step (a slow frame, a jump to a new place) brings the whole tail along */
    R[o] = ax; R[o + 1] = ay; R[o + 2] = az;
    for (let j = 1; j < KN; j++) { const i = o + j * 6, p = i - 6, X = R[i] - R[p], Y = R[i + 1] - R[p + 1], Z = R[i + 2] - R[p + 2], l = Math.sqrt(X * X + Y * Y + Z * Z), m = L * 1.15; if (l > m) { const f = m / l; R[i] = R[p] + X * f; R[i + 1] = R[p + 1] + Y * f; R[i + 2] = R[p + 2] + Z * f; } }
    for (let j = 0; j < KN; j++) { const i = o + j * 6, e = at + (k * KN + j) * 4, X = (R[i] - x) / s, Z = (R[i + 2] - z) / s; data[e] = c * X - q * Z; data[e + 1] = (R[i + 1] - y) / s; data[e + 2] = q * X + c * Z; } }
}
function leg(b, x, y, z, pitch, yaw) {
  /* knees point where the toes do */
  AIM[0] = x; AIM[1] = y; AIM[2] = z; AIM[3] = S(yaw * .8); AIM[4] = 0; AIM[5] = K(yaw * .8); reach(b, TH, SH, 1); set(b, quat[0], quat[1], quat[2], quat[3]); set(b + 1, quat[4], quat[5], quat[6], quat[7]); hang(b + 1, b); hang(b + 2, b + 1); eul(b + 2, -1, yaw, pitch, 0);
}
function arm(b, side, pitch, out, twist, elbow) {
  /* swing from the shoulder, then the elbow */
  const p = b === UPA ? UPA : UPB, a = S(-pitch / 2), c = K(-pitch / 2), d = S(side * out / 2), e = K(side * out / 2), f = S(-side * twist / 2), g = K(-side * twist / 2);
  let x = a * e, y = -a * d, z = c * d, w = c * e; const X = x * g - z * f, Y = y * g + w * f, Z = z * g + x * f, W = w * g - y * f; mul(p, CHE, X, Y, Z, W); hang(b + 1, b); const h = Math.max(.02, elbow); mul(b + 1, b, S(-h / 2), 0, 0, K(-h / 2)); hang(b + 2, b + 1); mul(b + 2, b + 1, S(-.05), 0, 0, K(-.05));
}
/* bring a hand to a place in front of the chest: x outward, y up, z forward */
function hand(b, x, y, z, k, side) {
  if (k <= .003) return; on(CHE, x * side, y, z); grab(b, T9[0], T9[1], T9[2], k, side);
}
/* the same for a place that is already known */
function grab(b, tx, ty, tz, k, side) {
  AIM[0] = tx; AIM[1] = ty; AIM[2] = tz; rot(CHE, side * (R0 === SLIM ? OUT : .55), R0 === SLIM ? -.88 : -.62, R0 === SLIM ? -.35 + OUT * .5 : -.70); AIM[3] = T9[0]; AIM[4] = T9[1]; AIM[5] = T9[2]; reach(b, LA, LB, -1); const n = b === UPA ? UPA : UPB;
  fixed(0, FIX[n]); towards(b, k); fixed(4, FIX[n + 1]); towards(b + 1, k); hang(b + 1, b); hang(b + 2, b + 1); const i = (b + 1) * 4; set(b + 2, Q[i], Q[i + 1], Q[i + 2], Q[i + 3]);
}
/* aim bone b so that its own up points along (x, y, z), keeping its front as far forward as it will go */
function point(b, x, y, z, fx, fz0, fy) { const l = Math.sqrt(x * x + y * y + z * z) || 1; x /= l; y /= l; z /= l; let a = fx, c = fy ?? -z * .4, e = fz0; const q = a * x + c * y + e * z; a -= x * q; c -= y * q; e -= z * q; const n = Math.sqrt(a * a + c * c + e * e) || 1; a /= n; c /= n; e /= n; AX[0] = y * e - z * c; AX[1] = z * a - x * e; AX[2] = x * c - y * a; AX[3] = x; AX[4] = y; AX[5] = z; AX[6] = a; AX[7] = c; AX[8] = e; basis(); set(b, t4[0], t4[1], t4[2], t4[3]); }

/* ---- the shader's half ----
   Parts: 20 clothes · 21,22 legs · 23,24 arms · 25 head · 26 eyes · 27 ears · 28 tail · 29 loose cloth · 30 mouth · 31 in the hand · 32 hanging from it
   33 loose hair · 34 on the hips · 36 neck · 37,38 hands · 39,40 feet
   41 cloak · 42,43 scarf tails · 44 braid */
export const RIG_FN = /* glsl */`uniform highp sampler2D uPose; vec3 rigP;
  vec4 rT(int i){ return texelFetch(uPose,ivec2(i,int(aPose.x+.5)),0); }
  vec3 rQ(vec4 q,vec3 v){ return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v); }
  void rB(int b,vec3 p,vec3 n,out vec3 a,out vec3 c){ vec4 q=rT(b*2); a=rQ(q,p)+rT(b*2+1).xyz; c=rQ(q,n); }
  void rM(int a,int b,float w,inout vec3 p,inout vec3 n){ vec3 x,y; if(w<.004||w>.996){ rB(w<.5?a:b,p,n,x,y); p=x; n=y; return; } vec3 u,v; rB(a,p,n,x,y); rB(b,p,n,u,v); p=mix(x,u,w); n=mix(y,v,w); }
  vec3 rig(float part,vec3 p,vec3 n){ vec4 E=rT(34),F=rT(35); int k=int(part); float y=p.y;
    if(k==20){ p.xz*=1.+.010*F.y*smoothstep(.86,.98,y);
      if(y>.80) rM(0,1,smoothstep(.82,1.0,y),p,n);
      else { vec3 q,qn,a,an,b,bn; rB(0,p,n,q,qn); rB(3,p,n,a,an); rB(6,p,n,b,bn); float lo=(1.-smoothstep(.30,.50,y))*.72; if(lo>.01){ vec3 c,cn; rB(4,p,n,c,cn); a=mix(a,c,lo); an=mix(an,cn,lo); rB(7,p,n,c,cn); b=mix(b,c,lo); bn=mix(bn,cn,lo); }
        float w=(1.-smoothstep(.66,.83,y))*.96,sd=smoothstep(-.10,.10,p.x),fr=clamp(p.z*11.,-1.,1.); vec3 l=mix(a,b,sd); l.z=mix(l.z,fr>0.?max(a.z,b.z):min(a.z,b.z),abs(fr)*.80); l.x=mix(l.x,q.x,.65); n=mix(qn,mix(an,bn,sd),w); float d=max(0.,.78-y);
        p=mix(q,l,w); p.xz+=E.xy*d*vec2(.30,.34)*(1.-F.z); p.x+=sin(uTime*2.3+p.y*7.+E.w)*d*.022*(.4+E.z*1.6); p.z+=sin(uTime*7.+p.x*9.+E.w)*d*d*.10*E.z; } }
    else if(k==21||k==22) rM(k==21?3:6,k==21?4:7,(1.-smoothstep(.370,.485,y)),p,n);
    else if(k==39||k==40) rM(k==39?4:7,k==39?5:8,(1.-smoothstep(.105,.175,y)),p,n);
    else if(k==23||k==24) rM(k==23?9:12,k==23?10:13,(1.-smoothstep(.830,.935,y)),p,n);
    else if(k==37||k==38) rM(k==37?10:13,k==37?11:14,(1.-smoothstep(.650,.690,y)),p,n);
    else if(k==36) rM(1,2,smoothstep(1.13,1.25,y),p,n);
    else if(k==31) rM(15,15,0.,p,n); else if(k==32) rM(16,16,0.,p,n);
    else if(k==28){ rM(0,0,0.,p,n); float d=clamp(-position.z-.10,0.,.7); p.x+=sin(uTime*2.4+E.w-d*4.)*d*.26+E.x*d*.4; p.y+=sin(uTime*1.7+E.w)*d*.06+E.z*d*.22; }
    else if(k==34){ rM(0,0,0.,p,n); p.y+=abs(E.z)*sin(uTime*13.+E.w)*.006; }
    else if(k==29){ float w=(1.-smoothstep(.62,1.06,y))*.85; rM(1,0,w,p,n); float d=max(0.,1.10-y); p.xz+=E.xy*d*vec2(.40,.62); p.y+=length(E.xy)*d*d*.30; p.x+=sin(uTime*2.1+y*6.+E.w)*d*.030*(1.+E.z*2.); p.z-=abs(sin(uTime*(2.+E.z*5.)+p.x*7.+y*5.+E.w))*d*d*.10*(.25+E.z); }
    else if(k==41){ /* the cloak: the picture's own cloth, moved the way it moves there */
      vec3 r=p/.935; float w=(1.-smoothstep(.62,1.06,y))*.85,v0=clamp((1.292-r.y)/.69,0.,1.),h=mix(.57,.88,v0); vec2 q=normalize(vec2(r.x*h,r.z)+1e-5); float hem=.62-.13*max(0.,-q.y)+.16*max(0.,q.y)+.05*q.x,v=clamp((1.292-r.y)/(1.292-hem),0.,1.),v2=v*v,a=atan(q.y,q.x),b=max(0.,-q.y),bk=(E.y>0.?-min(E.y,.10):1.12*(1.-exp(E.y*1.9)))*(1.-F.z)+.05,sw=(F.w+E.x*.30)*(1.-F.z),t=uTime+E.w; bk+=.06*sin(t*6.+a*6.)*min(1.,abs(E.y)*2.);
      p.x+=.935*(sw*v2+.012*v*sin(t*1.7+a*2.)); p.y+=.935*bk*v2*.22*b; p.z+=.935*(-bk*v2*(.30+.22*b)-.016*b*smoothstep(.10,.45,v)+.012*v*cos(t*1.4+a*3.)); /* the light stays with the folds as they hang: that is what draws the ridges when it streams */ rM(1,0,w,p,n);
      /* sitting down, it spreads out behind */
      float un=max(0.,.030+.02*sin(a*5.)-p.y)*F.z; p.y+=un*.96; p.xz*=1.+un*vec2(.34,.62); }
    else if(k==42||k==43){ /* scarf tails: along the ropes of rig.js */
      float side=float(k-42),len=.935*mix(.50,.41,side),u=clamp((1.154725-y)/len,0.,1.)*5.,fl=min(floor(u),4.),f=u-fl; int j=36+(k-42)*6+int(fl),lo=36+(k-42)*6; vec3 p0=rT(max(j-1,lo)).xyz,p1=rT(j).xyz,p2=rT(j+1).xyz,p3=rT(min(j+2,lo+5)).xyz,m1=(p2-p0)*.5,m2=(p3-p1)*.5; if(fl<.5) m1=p2-p1; if(fl>3.5) m2=p2-p1;
      vec3 c=p1+f*(m1+f*(3.*(p2-p1)-2.*m1-m2+f*(2.*(p1-p2)+m1+m2))),tn=normalize(mix(m1,m2,f)+1e-5),sd=rQ(rT(2),vec3(1.,0.,0.)); float tw=.35*sin(uTime*1.9+u*.9+side*2.+E.w); sd=normalize(sd-tn*dot(sd,tn)); vec3 up=cross(tn,sd); sd=sd*cos(tw)+up*sin(tw); up=cross(tn,sd); float dx=p.x-(.02805+(side-.5)*.04675); p=c+sd*dx; n=up*(n.z<0.?-1.:1.); p+=n*.003; }
    else { if(k==26){ float bl=smoothstep(.965,1.,sin(uTime*.83+E.w*1.7))+smoothstep(.982,1.,sin(uTime*1.31+E.w)); p.y=mix(p.y,uv.x,min(bl,1.)*.90); }
      if(k==30) p.y=uv.x+(p.y-uv.x)*(1.+F.x*4.6);
      if(k==27){ float tw=smoothstep(.93,.97,sin(uTime*.7+E.w*3.)); p.x+=tw*sin(uTime*26.)*.05*max(0.,p.y-1.44)*2.; p.z+=E.y*max(0.,p.y-1.48)*.35; }
      rM(2,2,0.,p,n); if(k==33){ float d=max(0.,1.36-y); d*=d*1.6+.35; p.xz+=E.xy*d*vec2(.55,.50); p.y+=length(E.xy)*d*.14; p.x+=sin(uTime*2.2+y*8.+E.w)*d*.045; }
      /* a braid is heavier: it swings, and does not fly */
      if(k==44){ float d=max(0.,1.21-y); p.x+=E.x*d*.55+F.w*d*3.+sin(uTime*1.6+E.w)*d*.03; p.z+=min(.0,E.y)*d*.42; p.y+=length(E.xy)*d*d*.35; } }
    rigP=p; return n; }`;

/* ---- the same on the processor, for portraits and pictures: the model caught in a pose ---- */
const cat = (g, i) => g.attributes.position.array.subarray(i * 3, i * 3 + 3);
export function caught(geo, r) {
  const O = r * TW * 4, n = geo.attributes.position.count, out = new Float32Array(n * 3), nor = new Float32Array(n * 3), X = geo.attributes.aux.array, N = geo.attributes.normal.array; const a = [0, 0, 0], b = [0, 0, 0];
  const go = (bn, p, t, o) => { const k = O + bn * 8, qx = data[k], qy = data[k + 1], qz = data[k + 2], w = data[k + 3], ux = 2 * (qy * p[2] - qz * p[1]), uy = 2 * (qz * p[0] - qx * p[2]), uz = 2 * (qx * p[1] - qy * p[0]); o[0] = p[0] + w * ux + qy * uz - qz * uy + t * data[k + 4]; o[1] = p[1] + w * uy + qz * ux - qx * uz + t * data[k + 5]; o[2] = p[2] + w * uz + qx * uy - qy * ux + t * data[k + 6]; };
  const pair = (y, k) => k === 20 ? y > .8 ? [0, 1, sst(.82, 1, y)] : null : k === 21 ? [3, 4, sst(-.485, -.37, -y)] : k === 22 ? [6, 7, sst(-.485, -.37, -y)] : k === 39 ? [4, 5, sst(-.175, -.105, -y)] : k === 40 ? [7, 8, sst(-.175, -.105, -y)] : k === 23 ? [9, 10, sst(-.935, -.83, -y)] : k === 24 ? [12, 13, sst(-.935, -.83, -y)] : k === 37 ? [10, 11, sst(-.69, -.65, -y)] : k === 38 ? [13, 14, sst(-.69, -.65, -y)] : k === 36 ? [1, 2, sst(1.13, 1.25, y)] : k === 31 ? [15, 15, 0] : k === 32 ? [16, 16, 0] : k === 28 || k === 34 ? [0, 0, 0] : k === 29 || k === 41 ? [1, 0, (1 - sst(.62, 1.06, y)) * .85] : k === 42 || k === 43 ? [1, 1, 0] : [2, 2, 0];
  for (let i = 0; i < n; i++) { const p = cat(geo, i), q = [N[i * 3], N[i * 3 + 1], N[i * 3 + 2]], k = Math.floor(X[i * 4 + 2] + .5); if (k === 42 || k === 43) p[2] -= Math.min(.13, (1.155 - p[1]) * .62); /* in a portrait the tails lie on the cloak */ let w = pair(p[1], k); for (const [v, t, to] of [[p, 1, out], [q, 0, nor]]) { if (w) { go(w[0], v, t, a); if (w[2] > 0) { go(w[1], v, t, b); for (let j = 0; j < 3; j++) a[j] = mix(a[j], b[j], w[2]); } } else { const s0 = sst(-.10, .10, p[0]), y = p[1], u = sst(-.83, -.66, -y) * .96, r0 = [0, 0, 0]; go(0, v, t, r0); go(3, v, t, a); go(6, v, t, b); for (let j = 0; j < 3; j++) a[j] = mix(r0[j], mix(a[j], b[j], s0), u); } to[i * 3] = a[0]; to[i * 3 + 1] = a[1]; to[i * 3 + 2] = a[2]; } }
  const aux = X.slice(); for (let i = 2; i < aux.length; i += 4) aux[i] = 0; const g = new THREE.BufferGeometry(); for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]); g.setAttribute('aux', new THREE.BufferAttribute(aux, 4)); g.setAttribute('position', new THREE.BufferAttribute(out, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setIndex(geo.index); return g;
}
/* standing easy, for the wardrobe and for portraits. Kept with the model it was made from */
const still = new WeakMap(), sitter = {}; let sat = 0;
export function portrait(geo) { let g = still.get(geo); if (!g) { sat ||= row(sitter); if (!owns(sat, sitter)) sat = row(sitter); const b = body(); b.seed = 2.2; pose(sat, b, geo.userData.piv, 0, 0, 0, 0, 1.1, 1.2, 0, 0, 0, 0, 0, null, geo.userData.hold, GAIT[geo.userData.rig] || GAIT.plain, geo.userData.right); still.set(geo, g = caught(geo, sat)); geo.addEventListener('dispose', () => g.dispose()); } return g; }

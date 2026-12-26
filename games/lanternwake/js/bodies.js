/* Things that have weight: pumpkins, balls, buckets, crates, barrels, fallen fruit, snowballs. Walk into them and they are pushed, run into them and they fly;
   they roll downhill, stop at walls, float and turn in the river, and can be picked up and thrown. All of it is one small solver in fixed steps, with
   every number kept in arrays made once. What lies still sleeps and costs nothing. After a while, when nobody looks, everything goes back to its place. */
import * as THREE from 'three';
import { MB, C, L, hyp, rng, Batcher } from './mb.js';
import { barrel, crate } from './build.js';
import { riverX } from './lands.js';

const MAX = 220, NEAR = 80, AWAKE = 60, H = 1 / 60, G = 15, ROUNDS = 6, CON = 420, TAU = 6.2832;
const BALL = 0, BOX = 1, CAN = 2;
/* s: shape, d: half sizes (a can: radius, half height), m: kilograms, b: bounce, f: grip, w: how much of it stays under water, r: how soon a roll dies, up: can be carried */
export const KIT = {
  ball: { s: BALL, d: [.17], m: .5, b: .66, f: .7, w: .22, r: .75, up: 1, n: 'the ball' }, pumpkin: { s: BALL, d: [.235], m: 4, b: .16, f: .8, w: .72, r: 2.2, up: 1, n: 'the pumpkin' }, apple: { s: BALL, d: [.075], m: .25, b: .34, f: .6, w: .75, r: 1.1, up: 0 },
  bucket: { s: CAN, d: [.17, .16], m: 1.5, b: .3, f: .5, w: .35, r: .7, up: 1, n: 'the bucket' }, barrel: { s: CAN, d: [.33, .37], m: 24, b: .12, f: .6, w: .45, r: .5, up: 0 }, box: { s: BOX, d: [.23, .19, .23], m: 5, b: .12, f: .65, w: .5, r: .6, up: 1, n: 'the box' }, crate: { s: BOX, d: [.31, .255, .31], m: 13, b: .08, f: .7, w: .5, r: .6, up: 0 }, snowball: { s: BALL, d: [.11], m: .4, b: 0, f: 1, w: .6, r: 3, up: 1, n: 'the snowball' },
};
export const NAMES = Object.keys(KIT);
const mixed = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];

export function models(low) {
  const o = {}, seg = low ? 10 : 18, mk = (seed, f, dy = 0) => { const m = new MB(seed); f(m); const g = m.geo(); if (dy) g.translate(0, dy, 0); return g; };
  o.ball = mk(3, m => { /* a sewn silk ball */ const c = [C(0xd8483c), C(0xf4e6c8), C(0x2f8a86), C(0xf0b83c)]; m.grid(low ? 16 : 24, low ? 8 : 12, (u, v) => { const a = u * TAU, b = (v - .5) * Math.PI; return [Math.cos(b) * Math.sin(a) * .17, Math.sin(b) * .17, Math.cos(b) * Math.cos(a) * .17, u * 2, v]; }, (u, v) => { const w = Math.abs(((u * 8) % 1) - .5) * 2, k = Math.abs(v - .5) * 2; return k > .86 ? c[1] : Math.abs(k - .30) < .07 ? c[3] : w < .16 ? c[1] : (u * 8 | 0) % 2 ? c[0] : c[2]; }, L.plain); });
  o.pumpkin = mk(4, m => { const a = C(0xe8792c), b = C(0xb84e1c); m.grid(low ? 20 : 32, low ? 7 : 10, (u, v) => { const t = u * TAU, p = (v - .5) * Math.PI, r = .1 + .9 * Math.cos(p), rib = 1 - .085 * (1 - Math.abs(Math.sin(t * 4))); return [r * Math.sin(t) * .262 * rib, Math.sin(p) * .205 * (1 - .22 * Math.pow(1 - Math.cos(p), 3)), r * Math.cos(t) * .262 * rib, u * 3, v]; }, (u, v) => { const k = 1 - Math.abs(Math.sin(u * TAU * 4)); return mixed(a, b, Math.min(1, k * k * .9 + (v < .2 ? .3 : 0))); }, L.plain); m.push(0, .15, 0, .4, 1, .2, .1); m.lathe(0, 0, 0, [[.05, 0], [.026, .03], [.022, .08], [.03, .10], [0, .10]], 7, C(0x6f7f3a), L.wood); m.pop(); });
  o.apple = mk(5, m => { m.ball(0, 0, 0, .075, .07, .075, C(0xd8382c), L.plain, { n: low ? 5 : 8, seg: low ? 7 : 11 }); m.lathe(0, .055, 0, [[.007, 0], [.006, .05]], 4, C(0x6a4a30), L.wood); });
  o.bucket = mk(6, m => { const w = C(0xb98a54), e = C(0x9a6c3e); m.lathe(0, 0, 0, [[0, 0], [.135, 0], [.17, .32], [.148, .32], [.118, .05], [0, .05]], seg, (t, a) => ((a / TAU * 12 | 0) % 2 ? w : e), L.wood); for (const y of [.07, .24]) m.lathe(0, y, 0, [[.139 + y * .11, 0], [.150 + y * .11, .005], [.151 + y * .11, .03], [.141 + y * .11, .035]], seg, C(0x4a4038), L.plain); m.tube(Array.from({ length: 9 }, (_, i) => { const a = i / 8 * Math.PI; return [Math.cos(a) * .162, .31 + Math.sin(a) * .13, 0]; }), .010, C(0x6a4a30), L.wood, 4); }, -.16);
  o.barrel = mk(8, m => barrel(m), -.37); o.crate = mk(9, m => crate(m, .62), -.255); o.box = mk(9, m => crate(m, .46), -.19);
  o.snowball = mk(7, m => m.ball(0, 0, 0, .11, .108, .11, C(0xf2f7ff), L.plain, { n: 6, seg: 9 })); return o;
}

/* what a thing sounds like, where that is not its own name */
const VOICE = { apple: 'fruit', box: 'crate' };
export function makeBodies({ scene, mat, W, player: P, sfx, litter, decals, D, dust, on = {} }) {
  const F = n => new Float32Array(MAX * n), kind = new Uint8Array(MAX), state = new Uint8Array(MAX) /* 0 empty, 1 there */, awake = new Uint8Array(MAX), quiet = F(1), px = F(1), py = F(1), pz = F(1), vx = F(1), vy = F(1), vz = F(1), ox = F(1), oy = F(1), oz = F(1), qx = F(1), qy = F(1), qz = F(1), qw = F(1), im = F(1), ii = F(1), rad = F(1), hx = F(1), hy = F(1), hz = F(1), hq = F(4), away = F(1), life = F(1), wet = F(1), ring = F(1), kick = F(1), gy = F(1), nx = F(1), ny = F(1), nz = F(1), hot = F(1), gh = F(1), gx = F(1), gz = F(1), fx = F(1), fz = F(1);
  const from = new Array(MAX).fill(null), spec = NAMES.map(k => KIT[k]), near = new Int16Array(NEAR); let nearN = 0, top = 0, acc = 0, look = 0, held = -1, awakeN = 0, dirty = true, clock = 0, sc = 0;
  /* contacts */
  const A = new Int16Array(CON), B = new Int16Array(CON), K = n => new Float32Array(CON * n), cn = K(3), ra = K(3), rb = K(3), pen = K(1), jn = K(1), jt = K(3), bnc = K(1), grip = K(1), mass = K(1); let cc = 0;
  const q = { x: 0, z: 0 }, M = new THREE.Matrix4(), V = new THREE.Vector3(), Q = new THREE.Quaternion(), S1 = new THREE.Vector3(1, 1, 1), R = rng(77);
  const geo = models(false), mesh = NAMES.map(k => { const m = new THREE.InstancedMesh(geo[k], mat, NEAR); m.count = 0; m.visible = false; m.frustumCulled = false; m.matrixAutoUpdate = false; m.castShadow = m.receiveShadow = true; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(m); return m; });
  const bed = (x, z) => { const y = W.groundY(x, z); return y === -.2 ? W.hAt(x, z) : y; };
  const floorAt = (x, z, y) => Math.max(bed(x, z), W.topAt ? W.topAt(x, z, y) : -99);

  function make(k, x, y, z, ry = 0, ttl = 0) {
    let i = 0; while (i < MAX && state[i]) i++; if (i >= MAX) { /* the oldest passing thing makes room */ i = -1; let b = 1e9; for (let j = 0; j < MAX; j++) if (life[j] > 0 && life[j] < b && j !== held) { b = life[j]; i = j; } if (i < 0) return -1; }
    const s = KIT[k], d = s.d; kind[i] = NAMES.indexOf(k); state[i] = 1; awake[i] = 0; quiet[i] = 0; px[i] = hx[i] = x; pz[i] = hz[i] = z; py[i] = hy[i] = y; vx[i] = vy[i] = vz[i] = ox[i] = oy[i] = oz[i] = 0; qx[i] = qz[i] = 0; qy[i] = Math.sin(ry / 2); qw[i] = Math.cos(ry / 2); hq.set([qx[i], qy[i], qz[i], qw[i]], i * 4); im[i] = 1 / s.m;
    rad[i] = s.s === BALL ? d[0] : s.s === CAN ? (d[0] + d[1]) / 2 + .02 : (d[0] + d[1] + d[2]) / 3 + .035; ii[i] = 1 / (s.m * (s.s === BALL ? .42 : s.s === CAN ? .46 : .62) * rad[i] * rad[i]); away[i] = 0; life[i] = ttl; gx[i] = fx[i] = 1e9; wet[i] = 0; ring[i] = 0; kick[i] = 0; hot[i] = 0; from[i] = null; top = Math.max(top, i + 1); look = 0; dirty = true; return i;
  }
  /* stands on the ground at x, z */
  const place = (k, x, z, ry = R() * TAU, up = 0) => make(k, x, bed(x, z) + (KIT[k].s === BALL ? KIT[k].d[0] : KIT[k].d[1]) + up, z, ry);
  const drop = i => { if (from[i]) rest(i); state[i] = 0; awake[i] = 0; if (held === i) held = -1; dirty = true; look = 0; };
  const wake = i => { if (!awake[i]) { if (awakeN >= AWAKE) return false; awake[i] = 1; awakeN++; } quiet[i] = 0; return true; };

  /* barrels and crates that were built into the place: they stand still until somebody runs into them */
  const still = []; for (const k of ['barrel', 'crate']) for (const h of W.things(k)) { const e = h.m.elements, x = e[12], z = e[14]; let s = null; const l = W.shapes.get(Math.floor(x / 4) * 1000 + Math.floor(z / 4)); if (l) for (const o of l) if (Math.abs(o.x - x) < .35 && Math.abs(o.z - z) < .35) { s = o; break; } if (s) still.push({ h, s, k, x, z, y: e[13], ry: Math.atan2(-e[2], e[0]), n: s.n, off: 0, a: -1, b: -1 }); }
  function loosen(t) { if (t.off) return; t.off = 1; Batcher.show(t.h, false); t.s.n = LOOSE; t.a = make(t.k, t.x, t.y + KIT[t.k].d[1], t.z, t.ry); if (t.a >= 0) { from[t.a] = t; wake(t.a); } if (t.k === 'crate') { t.b = make('box', t.x + .1 * Math.cos(t.ry), t.y + .51 + .19, t.z - .1 * Math.sin(t.ry), t.ry + .4); if (t.b >= 0) { from[t.b] = t; wake(t.b); } } }
  function rest(i) { const t = from[i]; from[i] = null; if (t.a === i) t.a = -1; if (t.b === i) t.b = -1; if (t.a < 0 && t.b < 0) { t.off = 0; t.s.n = t.n; Batcher.show(t.h, true); } }
  const LOOSE = { gone: true };

  function add(a, b, n0, n1, n2, ax, ay, az, bx, by, bz, p, e, f) {
    if (cc >= CON) return; const c = cc++, j = c * 3; A[c] = a; B[c] = b; cn[j] = n0; cn[j + 1] = n1; cn[j + 2] = n2; ra[j] = ax; ra[j + 1] = ay; ra[j + 2] = az; rb[j] = bx; rb[j + 1] = by; rb[j + 2] = bz; pen[c] = p; jn[c] = 0; jt[j] = jt[j + 1] = jt[j + 2] = 0; grip[c] = f;
    let k = im[a] + arm(ra, j, n0, n1, n2) * ii[a]; if (b >= 0) k += im[b] + arm(rb, j, n0, n1, n2) * ii[b]; mass[c] = 1 / k;
    let vn = (vx[a] + oy[a] * az - oz[a] * ay) * n0 + (vy[a] + oz[a] * ax - ox[a] * az) * n1 + (vz[a] + ox[a] * ay - oy[a] * ax) * n2; if (b >= 0) vn -= (vx[b] + oy[b] * bz - oz[b] * by) * n0 + (vy[b] + oz[b] * bx - ox[b] * bz) * n1 + (vz[b] + ox[b] * by - oy[b] * bx) * n2; bnc[c] = vn < -1.1 ? -vn * e : 0;
    if (vn < -1.6 && a !== held) knock(a, -vn);
  }
  const arm = (r, j, a, b, c) => { const x = r[j + 1] * c - r[j + 2] * b, y = r[j + 2] * a - r[j] * c, z = r[j] * b - r[j + 1] * a; return x * x + y * y + z * z; };
  function knock(i, v) { if (clock < hot[i]) return; hot[i] = clock + .09; const d = hyp(px[i] - P.x, pz[i] - P.z); if (NAMES[kind[i]] === 'snowball' && v > 2.2) { kick[i] = -1; return; } if (d < 18) sfx.bump?.(VOICE[NAMES[kind[i]]] || NAMES[kind[i]], Math.min(1, v / 8) * (1 - d / 20)); if (v > 3 && spec[kind[i]].m > 3) dust?.(px[i], py[i] - rad[i], pz[i], Math.min(1, v / 9)); }

  const T = new Float32Array(3); /* a corner turned into the world */
  function turn(i, x, y, z) { const a = qx[i], b = qy[i], c = qz[i], w = qw[i], tx = 2 * (b * z - c * y), ty = 2 * (c * x - a * z), tz = 2 * (a * y - b * x); T[0] = x + w * tx + b * tz - c * ty; T[1] = y + w * ty + c * tx - a * tz; T[2] = z + w * tz + a * ty - b * tx; }
  const touch = (i, s) => { const g = gy[i] + (-(T[0]) * nx[i] - T[2] * nz[i]) / ny[i], d = (g - (py[i] + T[1])) * ny[i]; if (d > -.012) add(i, -1, nx[i], ny[i], nz[i], T[0], T[1], T[2], 0, 0, 0, d, s.b, s.f); };

  function ground(i, s) {
    const x = px[i], z = pz[i], r = rad[i], e = .16, y = py[i] - r * .6, m2 = (x - gx[i]) * (x - gx[i]) + (z - gz[i]) * (z - gz[i]);
    /* the ground is asked again only once the thing has moved on; in between it is a slope */
    if (m2 < .0036) gy[i] = gh[i] - ((x - gx[i]) * nx[i] + (z - gz[i]) * nz[i]) / ny[i]; else { gx[i] = x; gz[i] = z; const g = gh[i] = gy[i] = floorAt(x, z, y), a = floorAt(x + e, z, y) - g, b = floorAt(x, z + e, y) - g; if (Math.abs(a) > .28 || Math.abs(b) > .28) { nx[i] = nz[i] = 0; ny[i] = 1; } else { const u = -a / e, v = -b / e, l = 1 / Math.sqrt(u * u + v * v + 1); nx[i] = u * l; ny[i] = l; nz[i] = v * l; } } const g = gy[i];
    if (py[i] - g > r * 2.2 + .1) return; const d = s.d, N0 = nx[i], N1 = ny[i], N2 = nz[i];
    if (s.s === BALL) { T[0] = -N0 * r; T[1] = -N1 * r; T[2] = -N2 * r; touch(i, s); }
    else if (s.s === BOX) for (let k = 0; k < 8; k++) { turn(i, k & 1 ? d[0] : -d[0], k & 2 ? d[1] : -d[1], k & 4 ? d[2] : -d[2]); touch(i, s); }
    else { turn(i, 0, 1, 0); const ax = T[0], ay = T[1], az = T[2], c = ax * N0 + ay * N1 + az * N2; if (Math.abs(c) > .985) { const m = c > 0 ? -1 : 1; for (let k = 0; k < 4; k++) { turn(i, k === 0 ? d[0] : k === 1 ? -d[0] : 0, m * d[1], k === 2 ? d[0] : k === 3 ? -d[0] : 0); touch(i, s); } } else { const u = ax * c - N0, v = ay * c - N1, w = az * c - N2, l = d[0] / Math.sqrt(u * u + v * v + w * w); for (let m = -1; m < 2; m += 2) { T[0] = ax * m * d[1] + u * l; T[1] = ay * m * d[1] + v * l; T[2] = az * m * d[1] + w * l; touch(i, s); } } }
  }
  function walls(i, s) { /* nothing near a moment ago, and not moved since */ if ((px[i] - fx[i]) * (px[i] - fx[i]) + (pz[i] - fz[i]) * (pz[i] - fz[i]) < .0009) return; const r = s.s === BALL ? rad[i] : rad[i] * 1.04, x = px[i], z = pz[i]; q.x = x; q.z = z; W.slide(q, r, py[i] - rad[i] * .5); const dx = q.x - x, dz = q.z - z, d = hyp(dx, dz); if (d > 1e-4) { if (d > .5) { px[i] += dx; pz[i] += dz; return; } add(i, -1, dx / d, 0, dz / d, -dx / d * r, 0, -dz / d * r, 0, 0, 0, d, Math.max(.2, s.b), .25); fx[i] = 1e9; } else { fx[i] = x; fz[i] = z; } }
  /* something asleep is only woken by something with a bit of speed; what settles against it finds it as firm as a wall */
  const rouse = (i, j) => awake[j] ? j : vx[i] * vx[i] + vy[i] * vy[i] + vz[i] * vz[i] < .16 ? -1 : wake(j) ? j : -2;
  function pair(i, j) {
    let dx = px[i] - px[j], dy = py[i] - py[j], dz = pz[i] - pz[j]; const R0 = rad[i] + rad[j], d2 = dx * dx + dy * dy + dz * dz; if (d2 > R0 * R0 * 1.5) return; const si = spec[kind[i]], sj = spec[kind[j]];
    if (si.s === BOX && sj.s !== BOX) return pair(j, i);
    if (sj.s === BOX) { /* into the box's own directions and back */ const r = si.s === BOX ? rad[i] * .92 : rad[i]; qx[j] = -qx[j]; qy[j] = -qy[j]; qz[j] = -qz[j]; turn(j, dx, dy, dz); qx[j] = -qx[j]; qy[j] = -qy[j]; qz[j] = -qz[j]; const a = T[0], b = T[1], c = T[2], e = sj.d; let u = Math.max(-e[0], Math.min(e[0], a)), v = Math.max(-e[1], Math.min(e[1], b)), w = Math.max(-e[2], Math.min(e[2], c)); const inside = u === a && v === b && w === c; if (inside) { const p = e[0] - Math.abs(a), o = e[1] - Math.abs(b), t = e[2] - Math.abs(c); if (p < o && p < t) u = Math.sign(a) * e[0]; else if (o < t) v = Math.sign(b) * e[1]; else w = Math.sign(c) * e[2]; }
      turn(j, u, v, w); const bx = T[0], by = T[1], bz = T[2]; dx -= bx; dy -= by; dz -= bz; let l = Math.sqrt(dx * dx + dy * dy + dz * dz); const depth = inside ? r + l : r - l; if (depth < -.005 || l < 1e-6) return; if (inside) l = -l; const a0 = dx / l, a1 = dy / l, a2 = dz / l; const J = rouse(i, j); if (J === -2) return; add(i, J, a0, a1, a2, -a0 * r, -a1 * r, -a2 * r, bx, by, bz, depth, Math.min(si.b, sj.b), Math.min(si.f, sj.f)); return; }
    const l = Math.sqrt(d2) || 1e-4, d = R0 - l; if (d < -.004) return; const J = rouse(i, j); if (J === -2) return; dx /= l; dy /= l; dz /= l; add(i, J, dx, dy, dz, -dx * rad[i], -dy * rad[i], -dz * rad[i], dx * rad[j], dy * rad[j], dz * rad[j], d, Math.min(si.b, sj.b), Math.min(si.f, sj.f));
  }
  /* the walker. Light things get out of the way or fly off the foot, heavy ones lean back */
  function walker(i, s) {
    const dx = px[i] - P.x, dz = pz[i] - P.z, r = rad[i] + .27, d2 = dx * dx + dz * dz; if (d2 > r * r || py[i] - rad[i] > P.y + 1.5 || py[i] + rad[i] < P.y + .04) return; const d = Math.sqrt(d2) || 1e-3, a = dx / d, b = dz / d, vn = (P.vx || 0) * a + (P.vz || 0) * b, speed = hyp(P.vx || 0, P.vz || 0); if (!awake[i] && (speed < .1 || !wake(i))) return; if (speed > .1) quiet[i] = 0;
    const share = Math.min(.92, s.m / (s.m + 13)), p = r - d; px[i] += a * p * (1 - share); pz[i] += b * p * (1 - share); if (P.dash <= 0 && s.m > 2) { q.x = P.x; q.z = P.z; P.x -= a * p * share; P.z -= b * p * share; }
    const rel = vn - (vx[i] * a + vz[i] * b); if (rel > 0) { const kicked = speed > 4.4 && s.m < 6 && clock > kick[i], v = kicked ? Math.min(11, speed * (s.m < 1 ? 1.55 : 1.15) + (P.dash > 0 ? 3 : 0)) : Math.max(0, vn) * (1 - share * .62), add1 = Math.max(0, v - (vx[i] * a + vz[i] * b)); vx[i] += a * add1; vz[i] += b * add1; if (kicked) { kick[i] = clock + .35; vy[i] = Math.max(vy[i], s.m < 1 ? 3.6 : 1.7); const w = v / rad[i] * .5; ox[i] += b * w; oz[i] -= a * w; sfx.kick?.(VOICE[NAMES[kind[i]]] || NAMES[kind[i]], .9); on.kicked?.(i, NAMES[kind[i]]); } }
  }
  function water(i, s, h) {
    const r = rad[i], under = Math.max(0, Math.min(1, (.0 - (py[i] - r)) / (2 * r))); if (under <= 0 || W.hAt(px[i], pz[i]) > -.05) { wet[i] = 0; return false; }
    if (!wet[i]) { wet[i] = 1; const v = -vy[i]; if (v > .8 && hyp(px[i] - P.x, pz[i] - P.z) < 30) { on.splash?.(px[i], pz[i], Math.min(1, v / 7) * Math.min(1, r * 3.4)); } }
    vy[i] += G * under / s.w * h; const e = Math.exp(-h * (1.1 + 2.6 * under)), x = px[i], z = pz[i]; let cx = Math.sin(clock * .4 + i) * .10, cz = Math.cos(clock * .33 + i * 2) * .08; const d = Math.abs(x - riverX(z)); if (d < 5 && Math.abs(z) < 118) { const v = .6 * Math.max(0, Math.min(1, (5 - d) / 2.5)); cx += (riverX(z + 1) - riverX(z - 1)) * .5 * v; cz += v; }
    vx[i] = cx + (vx[i] - cx) * e; vz[i] = cz + (vz[i] - cz) * e; vy[i] *= Math.exp(-h * 3.4 * under); ox[i] *= e; oy[i] *= e; oz[i] *= e; ox[i] += Math.sin(clock * 1.9 + i) * .22 * h * 4; oz[i] += Math.cos(clock * 1.6 + i * 3) * .22 * h * 4;
    if ((ring[i] -= h) < 0) { ring[i] = 1.5 + (i % 5) * .2; if (hyp(x - P.x, z - P.z) < 26) decals.play(D.ring, x, .05, z, r * 3.2, 0xd8f4ff, 1.3, 0, 0, .34, .9); } return true;
  }
  function step(h) {
    cc = 0; clock += h; for (let a = 0; a < nearN; a++) { const i = near[a]; if (!awake[i] || i === held) continue; const s = spec[kind[i]]; vy[i] -= G * h; water(i, s, h); }
    for (let a = 0; a < nearN; a++) { const i = near[a]; if (!state[i] || i === held) continue; const s = spec[kind[i]]; walker(i, s); if (!awake[i]) continue; ground(i, s); walls(i, s); const X = px[i], Y = py[i], Z = pz[i], E = rad[i] + .02; for (let b = 0; b < nearN; b++) { const j = near[b]; if (j === i || (awake[j] && j > i)) continue; const u = X - px[j], v = Z - pz[j], w = Y - py[j], e = (E + rad[j]) * 1.23; if (u * u + v * v + w * w > e * e || j === held || !state[j]) continue; pair(i, j); } }
    for (let k = 0; k < ROUNDS; k++) for (let c = 0; c < cc; c++) solve(c, h);
    for (let a = 0; a < nearN; a++) { const i = near[a]; if (!awake[i] || i === held) continue; const s = spec[kind[i]]; let v = vx[i] * vx[i] + vy[i] * vy[i] + vz[i] * vz[i]; if (v > 400) { const m = 20 / Math.sqrt(v); vx[i] *= m; vy[i] *= m; vz[i] *= m; }
      px[i] += vx[i] * h; py[i] += vy[i] * h; pz[i] += vz[i] * h; const wx = ox[i] * h * .5, wy = oy[i] * h * .5, wz = oz[i] * h * .5, x = qx[i], y = qy[i], z = qz[i], w = qw[i]; let a0 = x + wx * w + wy * z - wz * y, a1 = y + wy * w + wz * x - wx * z, a2 = z + wz * w + wx * y - wy * x, a3 = w - wx * x - wy * y - wz * z; const l = 1 / Math.sqrt(a0 * a0 + a1 * a1 + a2 * a2 + a3 * a3); qx[i] = a0 * l; qy[i] = a1 * l; qz[i] = a2 * l; qw[i] = a3 * l;
      const low = py[i] - gy[i] < rad[i] * 1.9, e = Math.exp(-h * (low ? s.r : .05)); ox[i] *= e; oy[i] *= low ? Math.exp(-h * 2.5) : 1; oz[i] *= e; if (low && v < .09) { const f = Math.exp(-h * 5); vx[i] *= f; vz[i] *= f; ox[i] *= f; oy[i] *= f; oz[i] *= f; } if (low && s.s === BALL) { const f = Math.exp(-h * s.r * .55); vx[i] *= f; vz[i] *= f; }
      if (py[i] < gy[i] - 1.2) { py[i] = gy[i] + rad[i]; vy[i] = 0; } /* never through the floor */ if (!W.inside(px[i], pz[i])) { vx[i] = -Math.sign(px[i]) * 2; vz[i] = -Math.sign(pz[i]) * 2; }
      if (kick[i] < 0) { on.burst?.(px[i], py[i], pz[i], vx[i], vz[i]); drop(i); continue; }
      v = vx[i] * vx[i] + vy[i] * vy[i] + vz[i] * vz[i] + (ox[i] * ox[i] + oy[i] * oy[i] + oz[i] * oz[i]) * rad[i] * rad[i]; if (v < .05) { if ((quiet[i] += h) > .35) { awake[i] = 0; awakeN--; vx[i] = vy[i] = vz[i] = ox[i] = oy[i] = oz[i] = 0; } } else quiet[i] = 0; }
  }
  function solve(c, h) {
    const a = A[c], b = B[c], j = c * 3, n0 = cn[j], n1 = cn[j + 1], n2 = cn[j + 2], ax = ra[j], ay = ra[j + 1], az = ra[j + 2], bx = rb[j], by = rb[j + 1], bz = rb[j + 2];
    let ux = vx[a] + oy[a] * az - oz[a] * ay, uy = vy[a] + oz[a] * ax - ox[a] * az, uz = vz[a] + ox[a] * ay - oy[a] * ax; if (b >= 0) { ux -= vx[b] + oy[b] * bz - oz[b] * by; uy -= vy[b] + oz[b] * bx - ox[b] * bz; uz -= vz[b] + ox[b] * by - oy[b] * bx; }
    const vn = ux * n0 + uy * n1 + uz * n2, bias = pen[c] > .006 ? Math.min(2.2, (pen[c] - .006) * .16 / h) : pen[c] < 0 ? pen[c] / h : 0, was = jn[c]; jn[c] = Math.max(0, was + (Math.max(bias, bnc[c]) - vn) * mass[c]); push(c, a, b, n0, n1, n2, jn[c] - was);
    /* grip along the surface */
    ux -= vn * n0; uy -= vn * n1; uz -= vn * n2; const lim = jn[c] * grip[c]; if (lim <= 0) return; const l = Math.sqrt(ux * ux + uy * uy + uz * uz); if (l < 1e-5) return; const t0 = ux / l, t1 = uy / l, t2 = uz / l; let k = im[a] + arm(ra, j, t0, t1, t2) * ii[a]; if (b >= 0) k += im[b] + arm(rb, j, t0, t1, t2) * ii[b];
    let x = jt[j] - t0 * l / k, y = jt[j + 1] - t1 * l / k, z = jt[j + 2] - t2 * l / k; const m = Math.sqrt(x * x + y * y + z * z); if (m > lim) { x *= lim / m; y *= lim / m; z *= lim / m; } push(c, a, b, x - jt[j], y - jt[j + 1], z - jt[j + 2], 1); jt[j] = x; jt[j + 1] = y; jt[j + 2] = z;
  }
  function push(c, a, b, x, y, z, k) {
    x *= k; y *= k; z *= k; const j = c * 3; vx[a] += x * im[a]; vy[a] += y * im[a]; vz[a] += z * im[a]; ox[a] += (ra[j + 1] * z - ra[j + 2] * y) * ii[a]; oy[a] += (ra[j + 2] * x - ra[j] * z) * ii[a]; oz[a] += (ra[j] * y - ra[j + 1] * x) * ii[a];
    if (b >= 0) { vx[b] -= x * im[b]; vy[b] -= y * im[b]; vz[b] -= z * im[b]; ox[b] -= (rb[j + 1] * z - rb[j + 2] * y) * ii[b]; oy[b] -= (rb[j + 2] * x - rb[j] * z) * ii[b]; oz[b] -= (rb[j] * y - rb[j + 1] * x) * ii[b]; }
  }
  /* who is about, and who may go home */
  function survey(dt) {
    nearN = 0; for (let i = 0; i < top; i++) { if (!state[i]) continue; const dx = px[i] - P.x, dz = pz[i] - P.z, d2 = dx * dx + dz * dz; if (life[i] > 0 && i !== held && (life[i] -= dt) <= 0 && (life[i] = .001) && d2 > 120) { drop(i); continue; }
      const gone = hyp(px[i] - hx[i], pz[i] - hz[i]) > .8 || Math.abs(py[i] - hy[i]) > .3 || from[i]; if (gone && i !== held && !life[i]) { if (d2 > 1100 && hyp(hx[i] - P.x, hz[i] - P.z) > 33) { if ((away[i] += dt) > 25) { if (awake[i]) { awake[i] = 0; awakeN--; } away[i] = 0; if (from[i]) { drop(i); continue; } px[i] = hx[i]; py[i] = hy[i]; pz[i] = hz[i]; gx[i] = fx[i] = 1e9; qx[i] = hq[i * 4]; qy[i] = hq[i * 4 + 1]; qz[i] = hq[i * 4 + 2]; qw[i] = hq[i * 4 + 3]; vx[i] = vy[i] = vz[i] = ox[i] = oy[i] = oz[i] = 0; } } else away[i] = 0; }
      if (d2 < 2600 && nearN < NEAR) near[nearN++] = i; else if (awake[i]) { awake[i] = 0; awakeN--; vx[i] = vy[i] = vz[i] = 0; } }
    dirty = true;
  }
  function draw() { for (const m of mesh) m.count = 0; for (let a = 0; a < nearN; a++) { const i = near[a]; if (!state[i]) continue; const m = mesh[kind[i]]; M.compose(V.set(px[i], py[i], pz[i]), Q.set(qx[i], qy[i], qz[i], qw[i]), S1); M.toArray(m.instanceMatrix.array, m.count++ * 16); } for (const m of mesh) { m.visible = m.count > 0; if (m.count) m.instanceMatrix.needsUpdate = true; } dirty = false; }

  return {
    make, place, drop, wake, KIT, still, get awake() { return awakeN; }, get near() { return nearN; }, get held() { return held; }, get heldName() { return held < 0 ? '' : NAMES[kind[held]]; }, get heldSize() { return held < 0 ? 0 : rad[held]; }, meshes: mesh,
    at: i => ({ x: px[i], y: py[i], z: pz[i], vx: vx[i], vy: vy[i], vz: vz[i], awake: awake[i], k: NAMES[kind[i]], on: state[i] }), get count() { let n = 0; for (let i = 0; i < top; i++) n += state[i]; return n; },
    tick(dt) {
      if ((look -= dt) < 0) { survey(.4 - look); look = .4; } /* something that has always stood there */
      for (const t of still) if (!t.off) { const dx = t.x - P.x, dz = t.z - P.z, d2 = dx * dx + dz * dz; if (d2 < .72 && P.y < t.y + .5) { const v = (P.vx || 0) * dx + (P.vz || 0) * dz; if (P.dash > 0 || v > .55) { if ((t.lean = (t.lean || 0) + dt) > (P.dash > 0 ? 0 : .12)) { t.lean = 0; loosen(t); look = 0; survey(0); } } else t.lean = 0; } }
      acc = Math.min(acc + dt, .1); let n = 0; while (acc >= H - 1e-6 && n++ < 4) { acc -= H; if (nearN) step(H); } if (awakeN || dirty || held >= 0) draw();
    },
    press(f) { if (awakeN) for (let a = 0; a < nearN; a++) { const i = near[a]; if (awake[i] && i !== held && py[i] - gy[i] < rad[i] + .5) f(px[i], pz[i], rad[i], vx[i], vz[i], .8); } },
    /* a blow: everything within reach on that side flies. Says how many it caught */
    strike(x, z, a, reach, half, power) {
      let n = 0; const s0 = Math.sin(a), c0 = Math.cos(a); for (const t of still) if (!t.off && hyp(t.x - x, t.z - z) < reach + .2 && (t.x - x) * s0 + (t.z - z) * c0 > .2) { loosen(t); survey(0); }
      for (let b = 0; b < nearN; b++) { const i = near[b]; if (i === held || !state[i]) continue; const dx = px[i] - x, dz = pz[i] - z, d = hyp(dx, dz) || 1e-3; if (d > reach + rad[i] || Math.abs(py[i] - P.y) > 1.9 || (dx * s0 + dz * c0) / d < Math.cos(half) || !wake(i)) continue; const s = spec[kind[i]], v = power / Math.pow(s.m, .45), ux = dx / d * .45 + s0 * .55, uz = dz / d * .45 + c0 * .55; vx[i] += ux * v; vz[i] += uz * v; vy[i] += v * .38; ox[i] += uz * v / rad[i] * .5; oz[i] -= ux * v / rad[i] * .5; oy[i] += (R() - .5) * 6; if (NAMES[kind[i]] === 'snowball') kick[i] = -1; n++; } return n;
    },
    /* the nearest thing in front that two arms can lift */
    reach() { let b = -1, bd = 1.25; for (let a = 0; a < nearN; a++) { const i = near[a]; if (!state[i] || i === held || !spec[kind[i]].up) continue; const dx = px[i] - P.x, dz = pz[i] - P.z, d = hyp(dx, dz), f = d > .3 ? (dx * Math.sin(P.ry) + dz * Math.cos(P.ry)) / d : 1; if (d - f * .3 < bd && f > .1 && Math.abs(py[i] - P.y) < 1.1) { bd = d - f * .3; b = i; } } return b; }, name: i => spec[kind[i]].n,
    lift(i) { if (awake[i]) { awake[i] = 0; awakeN--; } held = i; vx[i] = vy[i] = vz[i] = ox[i] = oy[i] = oz[i] = 0; },
    carry(x, y, z, ry, k = 1) { if (held < 0) return; const i = held; px[i] += (x - px[i]) * k; py[i] += (y - py[i]) * k; pz[i] += (z - pz[i]) * k; const s = Math.sin(ry / 2), c = Math.cos(ry / 2); qx[i] += (0 - qx[i]) * k; qz[i] += (0 - qz[i]) * k; const g = qy[i] * s + qw[i] * c < 0 ? -1 : 1; qy[i] += (s * g - qy[i]) * k; qw[i] += (c * g - qw[i]) * k; const l = 1 / (Math.sqrt(qx[i] ** 2 + qy[i] ** 2 + qz[i] ** 2 + qw[i] ** 2) || 1); qx[i] *= l; qy[i] *= l; qz[i] *= l; qw[i] *= l; },
    letGo(x, y, z, spin = 0) { const i = held; if (i < 0) return -1; held = -1; wake(i); vx[i] = x; vy[i] = y; vz[i] = z; const l = hyp(x, z) || 1; ox[i] = z / l * spin; oz[i] = -x / l * spin; kick[i] = clock + .25; look = 0; return i; },
    launch(k, x, y, z, a, b, c, ttl = 40) { const i = make(k, x, y, z, 0, ttl); if (i < 0) return -1; survey(0); wake(i); vx[i] = a; vy[i] = b; vz[i] = c; kick[i] = clock + .2; return i; }, G,
    /* the top of something that lies still, so that one can stand on it */
    topAt(x, z, y) { let t = -99; for (let a = 0; a < nearN; a++) { const i = near[a], s = spec[kind[i]]; if (awake[i] || !state[i] || s.m < 5 || s.s === BALL) continue; const d = hyp(px[i] - x, pz[i] - z); if (d < rad[i] + .06) { const h = py[i] + (s.s === BOX ? s.d[1] : Math.max(s.d[1] * Math.abs(1 - 2 * (qx[i] ** 2 + qz[i] ** 2)), s.d[0] * .9)); if (y > h - .2 && h > t) t = h; } } return t; },
    clear() { for (let i = 0; i < top; i++) if (state[i] && (life[i] > 0 || from[i])) drop(i); held = -1; },
  };
}

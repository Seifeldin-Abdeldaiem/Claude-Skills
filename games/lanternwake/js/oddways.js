/* How the oddlings fight, who goes about with whom, and how each of them gets from one place to the next. Their bodies are in oddlings.js.
   odd: which way it moves. top: how high its head is. shot: the colour of what it spits. The shapes of the attacks are explained in foes.js. */
export const ODDS = {
  brolly: { n: 'Brollyhop', hp: 16, speed: 2.9, dmg: 8, scale: .92, xp: 6, reach: 1.5, rest: .8, odd: 'hop', top: 1.0, atk: [{ s: 'disc', r: 1.9, wind: .85 }] },
  clodkin: { n: 'Clodkin', hp: 13, speed: 3.2, dmg: 6, scale: .92, xp: 5, reach: 1.4, rest: .9, odd: 'dig', top: .72, c: 0x8a6048, atk: [{ s: 'cone', r: 2.0, arc: 1.25, wind: .52 }] },
  briarball: { n: 'Briarball', hp: 16, speed: 3.7, dmg: 8, scale: .95, xp: 7, reach: 4.2, rest: 1.5, odd: 'roll', top: .68, atk: [{ s: 'line', r: 5.6, w: .45, wind: .80, leap: 17 }] },
  simmerling: { n: 'Simmerling', hp: 24, speed: 2.0, dmg: 9, scale: .95, xp: 8, reach: 2.8, rest: 1.1, odd: 'trot', top: .72, c: 0xffe8d0, atk: [{ s: 'cone', r: 3.7, arc: .34, wind: .85 }] },
  sourwick: { n: 'Sourwick', hp: 13, speed: 2.2, dmg: 6, scale: .92, xp: 8, reach: 7, keep: 4.2, rest: 1.9, odd: 'drift', top: 1.3, shot: 0xb8f03c, atk: [{ s: 'bolt', r: 8, w: .22, wind: .90, n: 3, gap: .42 }] },
  wardmoth: { n: 'Wardmoth', hp: 12, speed: 2.9, dmg: 7, scale: .95, xp: 8, reach: 2.6, rest: 1.4, odd: 'flutter', top: 1.35, c: 0xffd0d8, atk: [{ s: 'line', r: 3.4, w: .28, wind: .95, n: 5, gap: 1.2566 }] },
  grumbell: { n: 'Grumbell', hp: 36, speed: 1.5, dmg: 13, scale: .98, xp: 12, reach: 2.2, rest: 1.35, odd: 'waddle', top: .86, c: 0xffd070, atk: [{ s: 'disc', r: 3.0, wind: 1.25 }] },
};
/* who goes about together, and from which depth on: below ground, and among the trees */
const HOLLOW = [[1, ['brolly', 'brolly', 'brolly']], [1, ['clodkin', 'clodkin', 'clodkin']], [1, ['brolly', 'clodkin', 'clodkin']], [2, ['simmerling', 'brolly', 'brolly']], [2, ['sourwick', 'clodkin', 'clodkin']], [2, ['briarball', 'briarball']], [3, ['grumbell', 'brolly', 'brolly']], [3, ['simmerling', 'simmerling', 'sourwick']], [3, ['wardmoth', 'wardmoth', 'wardmoth']], [4, ['briarball', 'briarball', 'sourwick', 'sourwick']], [5, ['grumbell', 'wardmoth', 'wardmoth']], [6, ['simmerling', 'clodkin', 'clodkin', 'clodkin', 'clodkin']], [7, ['grumbell', 'grumbell', 'briarball']]];
const WOODS = [[1, ['clodkin', 'clodkin', 'clodkin', 'clodkin']], [1, ['briarball', 'briarball', 'briarball']], [1, ['wardmoth', 'wardmoth', 'wardmoth']], [2, ['sourwick', 'clodkin', 'clodkin']], [3, ['briarball', 'wardmoth', 'wardmoth']], [4, ['grumbell', 'wardmoth', 'wardmoth']], [5, ['brolly', 'brolly', 'sourwick', 'sourwick']], [6, ['grumbell', 'briarball', 'briarball']]];
/* one of the old packs, swapped for one of these. from: how the pack stands now. The big ones stay, and get small company */
const BIG = { warden: 1, brute: 1, king: 1 }, PARTY = ['clodkin', 'sourwick', 'wardmoth', 'brolly'];
export function gang(from, depth, wood, D) {
  if (from.some(t => BIG[t])) { if (D() > .5) return null; const p = PARTY[D() * PARTY.length | 0], r = from.map(t => BIG[t] ? t : p); if (from.length < 3) r.push(p); return r; }
  if (D() > .5) return null; const may = (wood ? WOODS : HOLLOW).filter(q => q[0] <= depth), late = may.slice(-6), l = D() < .6 ? late : may; return l[D() * l.length | 0][1];
}

/* ---- how each of them moves ---- it is worked out from what all games on a floor share (where it stands, what it is doing, how long the warning has left), so friends see the same.
   One object for every answer, filled anew each time. k: how far the warning has come, 0 to 1 */
const O = { x: 0, y: 0, z: 0, lean: 0, roll: 0, s: 1, stride: 0, left: 0, v: 0, dye: null }, sin = Math.sin, cos = Math.cos, abs = Math.abs, TAU = 6.28318, mix = (a, b, t) => a + (b - a) * (t < 0 ? 0 : t > 1 ? 1 : t);
const MOVE = {
  /* up, down, up, down. The warning is one great leap, and it comes down on time */
  hop(z, dt, t, go, k) {
    const h = sin(z.ph * .5), up = abs(h); if (k >= 0) { const e = (k - .30) / .70; if (e < 0) { O.s = 1 - k * .22; O.lean = .10 + k * .5; } else { O.y = .78 * sin(Math.pow(e, .8) * 3.1416); O.lean = -.22 + e * .3; O.roll = sin(t * 26) * .05; } return; }
    O.y = up * .30 * go; O.lean = (h * cos(z.ph * .5) > 0 ? -.14 : .16) * go; O.roll = sin(z.ph * .5) * .10 * go + sin(t * 1.9 + z.id) * .05; if (z.state === 'recover') O.s = 1 - .10 * Math.max(0, sin(Math.min(1, (z.rest || 0) * 4) * 3.1416));
  },
  /* only the leaf shows, and two eyes, until it is close enough */
  dig(z, dt, t, go, k) {
    const want = k < 0 && z.state !== 'recover' && go > .25 ? 1 : 0; z.dug = (z.dug || 0) + (want - (z.dug || 0)) * Math.min(1, dt * (want ? 5 : 15)); O.y = -.25 * z.dug + (k >= 0 ? .16 * abs(sin(Math.min(1, k * 2.2) * 3.1416)) : 0); O.roll = sin(z.ph * .9) * .16 * z.dug + sin(t * 2.3 + z.id) * .04;
    if (k >= 0) { O.lean = mix(-.34, -.44, k) + (k > .85 ? .2 : 0); O.s = 1.03; O.roll = sin(t * 30) * .04 * k; } O.stride = go * (1 - z.dug);
  },
  /* a ball goes as far as it turns. For the warning it stops with its face up, and trembles */
  roll(z, dt, t, go, k, kk) {
    let r = z.turn || 0; const still = k >= 0 || (go < .3 && kk < 2); if (still) { const to = Math.round(r / TAU) * TAU; r += (to - r) * Math.min(1, dt * 12); if (abs(to - r) < .01) r = 0; } else r += dt * Math.max(O.v, kk) / .30; z.turn = r;
    const c = .31 * z.t.scale; O.lean = r; O.y = c * (1 - cos(r)) + (still ? 0 : abs(sin(r * .5)) * .05); O.z = -c * sin(r); if (k >= 0) { O.lean = r - .24 - k * .22; O.z = -.10 * k + sin(t * 44) * .014 * k; O.s = 1 + .07 * k; } else if (still) { O.roll = sin(t * 2.1 + z.id) * .05; O.stride = go; }
  },
  /* small quick steps, and a lid that never quite sits. The warning lifts it */
  trot(z, dt, t, go, k) {
    O.roll = sin(z.ph) * .10 * go; O.y = abs(sin(z.ph)) * .035 * go; O.stride = go * .5; O.left = abs(sin(z.ph * 2)) * .05 * go + .02; if (k >= 0) { O.left = .10 + .40 * k + sin(t * 46) * .035; O.lean = -.16 * k; O.s = 1 + .06 * k; O.roll = sin(t * 38) * .025 * k; } else if (z.state === 'recover') { O.left = .16; O.lean = .10; }
  },
  /* it hangs in the air and goes where the draught goes; before it spits it takes a breath */
  drift(z, dt, t, go, k) { O.y = .26 + sin(t * 2.2 + z.id) * .09; O.roll = sin(t * 1.5 + z.id * 2) * .15; O.x = sin(t * 1.1 + z.id) * .10; O.lean = .06 + go * .12; if (k >= 0) { O.lean = -.34 * k; O.s = 1 + .18 * k; O.roll = sin(t * 40) * .04 * k; } else if (z.state === 'recover') { O.lean = .22; O.s = .97; } },
  /* never in a straight line. The wings open wide before the five slips fly */
  flutter(z, dt, t, go, k) { const w = k >= 0 ? 1 - Math.min(1, k * 4) : 1; O.x = sin(t * 2.3 + z.id * 2) * .26 * w; O.y = .24 + (sin(t * 3.1 + z.id) * .13 + sin(t * 7.3 + z.id) * .05) * w + (k > 0 ? .20 * Math.min(1, k * 3) : 0); O.roll = cos(t * 2.3 + z.id * 2) * -.24 * w; O.lean = .16 * go; if (k >= 0) { O.lean = -.50 * Math.min(1, k * 2.5) + (k > .9 ? .35 : 0); O.s = 1 + .14 * k; } },
  /* from one foot to the other, and before it rings it swings */
  waddle(z, dt, t, go, k) { O.roll = sin(z.ph * .9) * .17 * go; O.y = abs(sin(z.ph * .9)) * .03 * go; O.stride = go * .45; if (k >= 0) { O.roll = sin(k * k * 24) * (.10 + .24 * k); O.lean = -.10 * k; O.y = .04 * k; } else if (z.state === 'recover') O.roll = sin(t * 16) * .10 * Math.max(0, 1 - (z.rest || 0) * 1.2); },
};
/* z: one of them. go: how fast it walks, 0 to 1. k: the warning, -1 if there is none. up, back: thrown through the air (cave.js) */
export function ways(z, dt, t, go, k, kk, up, back) {
  O.x = O.y = O.z = O.lean = O.roll = O.stride = O.left = 0; O.s = 1; O.v = go; z.rest = z.state === 'recover' ? (z.rest || 0) + dt : 0; MOVE[z.t.odd](z, dt, t, Math.min(1, go), k, kk);
  O.y += up; if (back !== null && z.t.odd !== 'roll') O.lean += back; const s = sin(z.ry), c = cos(z.ry), x = O.x, f = O.z; O.x = c * x + s * f; O.z = c * f - s * x; return O;
}

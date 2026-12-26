/* Work with the hands: chopping and mining as a short row of blows. Each blow is drawn back, lands, is held for an instant and swings through; the tree
   shudders away from it, chips fly back out of the cut and leaves come down. A press in time with the swing bites deeper. After the last blow the tree falls. */
import * as THREE from 'three';
import { U } from './gfx.js';
import { hyp } from './mb.js';
import { CHIP } from './litter.js';

const NEED = 3, LAST = .42, HIT = .50, OPEN = .60, FALL = .82;
const LEAVES = { oak: [0x6f9a48, 0x8fb458], pine: [0x3f6a48, 0x55805a], maple: [0xc8482c, 0xe0762e], gold: [0xe0a83a, 0xf0c860], bamboo: [0x8fb050, 0xb0c868], sakura: [0xf0a8bc, 0xffd0dc], cherry: [0xf0a8bc, 0xffd0dc], giant: [0x5a8048, 0x7a9a58] };
export const leavesOf = name => { for (const k in LEAVES) if (name.startsWith(k)) return LEAVES[k]; return LEAVES.oak; };
export const calm = () => matchMedia('(prefers-reduced-motion:reduce)').matches;

/* a push to the camera that swings back: never more than a hand's breadth, and none for whoever has asked their machine for less motion */
export function makeNudge() {
  const n = { x: 0, y: 0, z: 0 }; let vx = 0, vy = 0, vz = 0; const quiet = matchMedia('(prefers-reduced-motion:reduce)');
  return { get x() { return n.x; }, get y() { return n.y; }, get z() { return n.z; }, get quiet() { return quiet.matches; }, push(x, y, z) { if (quiet.matches) return; vx += x; vy += y; vz += z; },
    update(dt) { for (dt = Math.min(dt, .05); dt > 1e-5; dt -= .01) { const h = Math.min(dt, .01); vx += (-n.x * 420 - vx * 26) * h; vy += (-n.y * 420 - vy * 26) * h; vz += (-n.z * 420 - vz * 26) * h; n.x += vx * h; n.y += vy * h; n.z += vz * h; } } };
}

export function makeLabor({ player: P, W, litter, decals, D, sparks, sfx, nudge, hide, fruit }) {
  let job = null, again = false, tap = false, stop = 0, struck = false, dx = 0, dz = 1, shake = 0, shakeT = 9, tree = null; const K = U.uKick.value, box = new THREE.Vector3();
  const topOf = n => { const h = n.handles[0], g = h && W().models?.(h.name)?.[0][0]; if (!g) return 2; if (!g.boundingBox) g.computeBoundingBox(); g.boundingBox.getSize(box); return box.y * h.m.elements[5]; };
  const wide = n => { const h = n.handles[0]; const g = h && W().models?.(h.name)?.at(-1)[0]; if (!g) return 1; if (!g.boundingBox) g.computeBoundingBox(); g.boundingBox.getSize(box); return Math.min(2.6, Math.max(box.x, box.z) * .4 * h.m.elements[5]); };
  function swing(first) { again = false; struck = false; P.doK = 'chop'; P.doD = LAST; P.doT = LAST * (first ? .90 : .97); if (!first) sfx.swing?.(1); }
  function start(n) { const l = hyp(n.x - P.x, n.z - P.z) || 1; dx = (n.x - P.x) / l; dz = (n.z - P.z) / l; if (l > .25) P.ry = Math.atan2(dx, dz); }
  function blow() {
    const n = job.n, wood = n.type === 'wood', clean = job.clean; job.clean = false; struck = true; job.left -= clean ? 2 : 1; const end = job.left <= 0, y = W().groundY(n.x, n.z), k = end ? 1.5 : clean ? 1.2 : 1, l = Math.max(.2, hyp(n.x - P.x, n.z - P.z) - .22), cx = P.x + dx * l, cz = P.z + dz * l, cy = y + (wood ? .85 : .55); job.at = 0;
    stop = end ? .070 : clean ? .058 : .045; nudge.push(dx * .5 * k, -.55 * k, dz * .5 * k); wood ? sfx.chop() : sfx.mine(); if (clean) sfx.clink?.(.7);
    /* it gives way from the side it was hit */
    K.set(n.x, n.z, 0, 0); shake = (wood ? .034 : .012) * k; shakeT = 0;
    /* out of the cut, back past the one who struck, to both sides */
    const sx = -dz, sz = dx; for (const s of [-1, 1]) litter.spray(CHIP, wood ? 4 * k : 3 * k, cx, cy, cz, -dx * .55 + sx * s * .7, .75, -dz * .55 + sz * s * .7, .45, 2.9 * k, wood ? .115 : .085, wood ? 0xe8bd80 : 0xaab2be, wood ? 0xc08a50 : 0x7c8694);
    decals.play(D.star, cx, cy, cz, clean ? .62 : .42, wood ? 0xffe2a8 : 0xfff0d0, .11, clock % 3, 0, .8); if (!wood) sparks.burst(cx, cy, cz, 0xffd080, 10, 3.4, .35, .07, 8);
    if (wood) { const h = topOf(n), c = leavesOf(n.handles[0]?.name || ''); litter.shed(end ? 6 : clean ? 13 : 8, n.x, y + h * .68, n.z, wide(n), c[0], c[1]); fruit?.(n, y + h * .55, wide(n), end ? 3 : 1); }
    if (end) { job.done(); if (wood) fell(n, y); else crack(n, y); job = null; }
  }
  function crack(n, y) { hide(n); K.set(0, 0, 0, 0); shakeT = 9; litter.spray(CHIP, 22, n.x, y + .4, n.z, 0, 1, 0, 1.1, 3.4, .15, 0x9aa2ae, 0x6c7482); for (let i = 0; i < 5; i++) decals.play(D.puff, n.x + Math.sin(i * 1.26) * .4, y + .25, n.z + Math.cos(i * 1.26) * .4, .5, 0xb8b4ac, .6, i, i * 3, .5, 1.3); sfx.slam(); nudge.push(0, -.5, 0); }
  function fell(n, y) { finish(); tree = { n, y, t: 0, h: topOf(n), r: wide(n), dx, dz }; sfx.timber?.(); }
  function finish() { if (!tree) return; hide(tree.n); tree = null; K.set(0, 0, 0, 0); }
  function crash() {
    const { n, y, h, r } = tree, c = leavesOf(n.handles[0]?.name || ''), X = n.x + tree.dx * h * .62, Z = n.z + tree.dz * h * .62, g = W().groundY(X, Z), near = hyp(P.x - n.x, P.z - n.z); litter.shed(46, X, g + .9, Z, r * 1.2, c[0], c[1]); litter.spray(CHIP, 8, n.x, y + .3, n.z, 0, 1, 0, .8, 2.6, .12, 0xe8bd80, 0xc08a50);
    for (let i = 0; i < 8; i++) { const a = i * .785, q = .5 + (i % 3) * .4; decals.play(D.puff, X + Math.sin(a) * q, g + .2, Z + Math.cos(a) * q, .55, 0xb0b088, .75, a, i * 3, .42, 1.4); } if (near < 16) { sfx.slam(); nudge.push(tree.dx * .4, -1.3, tree.dz * .4); } finish();
  }
  /* every tree there is, by squares of eight metres, so that a blow can find the one in front */
  const woods = new Map(), key = (x, z) => Math.floor(x / 8) * 1000 + Math.floor(z / 8); for (const h of W().things()) if (/^(oak|pine|maple|gold|sakura|cherry|bamboo|palm)/.test(h.name)) { const e = h.m.elements, k = key(e[12], e[14]); if (!woods.has(k)) woods.set(k, []); woods.get(k).push({ x: e[12], z: e[14], handles: [h], type: 'wood' }); }
  let clock = 0, lastT = 0;
  return {
    /* a knock against a trunk in front, from a weapon or a shoulder: it shivers and lets a few leaves go */
    rattle(a, reach, k) {
      if (job || tree || clock - lastT < .25) return false; const s = Math.sin(a), c = Math.cos(a); let b = null, bd = reach; for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) { const l = woods.get(key(P.x + i * 8, P.z + j * 8)); if (l) for (const t of l) { const x = t.x - P.x, z = t.z - P.z, d = hyp(x, z); if (d < bd && (x * s + z * c) / d > .55) { bd = d; b = t; } } } if (!b) return false; const n = W().nodes.find(q => q.x === b.x && q.z === b.z); if (n?.until) return false;
      lastT = clock; dx = s; dz = c; K.set(b.x, b.z, 0, 0); shake = .022 * k; shakeT = 0; const y = W().groundY(b.x, b.z), h = topOf(b), q = leavesOf(b.handles[0].name); litter.shed(4 + 5 * k | 0, b.x, y + h * .68, b.z, wide(b), q[0], q[1]); if (Math.random() < .3 * k) fruit?.(b, y + h * .55, wide(b), 1); sfx.bump?.('log', .7 * k); nudge.push(s * .3 * k, -.25 * k, c * .3 * k); return true;
    },
    get on() { return !!job; }, get stopped() { return stop > 0; }, get falling() { return !!tree; },
    /* a press by hand, not one that comes of holding the key */
    tap() { tap = true; },
    use(n, done) {
      const byHand = tap; tap = false; if (job && job.n === n) { if (byHand && struck && 1 - P.doT / P.doD > OPEN) job.clean = true; if (P.doT > 0) again = true; else swing(false); return; }
      if (n.left === undefined || clock - (n.leftAt || 0) > 8) n.left = NEED; job = { n, done, left: n.left, clean: false, at: 0 }; start(n); swing(true);
    },
    /* somebody else felled it */
    topple(n, x, z) { const l = hyp(n.x - x, n.z - z) || 1; dx = (n.x - x) / l; dz = (n.z - z) / l; fell(n, W().groundY(n.x, n.z)); },
    drop() { job = null; stop = 0; finish(); K.set(0, 0, 0, 0); shakeT = 9; },
    tick(dt) {
      clock += dt; tap = false;
      if (job) { const n = job.n; if (n.until || hyp(n.x - P.x, n.z - P.z) > n.r + .7) { n.left = job.left; n.leftAt = clock; job = null; } else { n.left = job.left; n.leftAt = clock; if (stop > 0) { stop -= dt; P.doT += dt; } else { const e = 1 - P.doT / P.doD; if (!struck && e >= HIT) blow(); else if (struck && (P.doT <= dt * 1.5 || (again && e > .80))) { if (again) { start(n); swing(false); } else if ((job.at += dt) > .5) job = null; } } } }
      else if (stop > 0) { stop -= dt; P.doT += dt; }
      if (tree) { tree.t += dt; const k = tree.t / FALL; if (k >= 1) crash(); else { const a = 1.42 * k ** 2.3 + .05 * Math.sin(Math.min(1, k * 3) * 3.14); K.set(tree.n.x, tree.n.z, tree.dx * a, tree.dz * a); if ((tree.l = (tree.l || 0) - dt) < 0 && k > .3) { tree.l = .05; const c = leavesOf(tree.n.handles[0]?.name || ''), h = tree.h * .7; litter.shed(2, tree.n.x + tree.dx * h * Math.sin(a), tree.y + h * Math.cos(a) + .3, tree.n.z + tree.dz * h * Math.sin(a), tree.r * .8, c[0], c[1]); } } }
      else if (shakeT < 1.1) { if (!(stop > 0)) shakeT += dt; const a = shake * Math.exp(-shakeT * 5.5) * Math.cos(shakeT * 31); if (shakeT >= 1.1) K.set(0, 0, 0, 0); else { K.z = dx * a; K.w = dz * a; } }
    },
  };
}

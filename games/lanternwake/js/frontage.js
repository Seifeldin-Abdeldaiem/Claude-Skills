/* What the street sees of the eatery: a paper star under the eave for every star, standing lanterns, a menu board,
   then a bench with people waiting and the big sign, and last the gold lantern. One mesh, one more for whoever is in the queue. */
import * as THREE from 'three';
import { surf } from './gfx.js';
import { MB, L, C, tint, hyp } from './mb.js';
import { chochin } from './build.js';
import { Crowd } from './chars.js';
import { star } from './kitchenware.js';

const P = L.plain, W = { k: 20 }, BRASS = 0xd9a03c, X = 9, Z = -3.4;
function geo(n) {
  const m = new MB(97);
  for (let i = 0; i < n; i++) star(m, X - 3.45 + i * .62, 2.42 + (i % 2) * .08, Z + 1.02, .20, 1.45, i === 4);
  if (n > 1) for (const x of [X - .28, X + 1.72]) { m.box(x, .05, Z + .85, .36, .10, .36, 0x3a2418); for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) m.box(x + a * .14, .55, Z + .85 + b * .14, .035, .95, .035, 0x4a2c1c); m.box(x, .56, Z + .85, .26, .82, .26, 0xffc46e, P, { e: 1.15 }); for (const y of [.30, .56, .82]) for (const s of [-1, 1]) { m.box(x, y, Z + .85 + s * .134, .27, .018, .012, 0x4a2c1c); m.box(x + s * .134, y, Z + .85, .012, .018, .27, 0x4a2c1c); } m.box(x, 1.05, Z + .85, .42, .05, .42, 0x3a2418); }
  if (n > 2) { /* tonight's board, chalk on dark wood */ m.push(X + 2.75, 0, Z + 1.25, -.25, 1, -.14); for (const s of [-1, 1]) m.box(s * .33, .58, 0, .05, 1.16, .05, 0x7a4a2c); m.box(0, .68, 0, .62, .82, .03, 0x2c3a38); m.box(0, 1.12, 0, .74, .06, .07, 0x8a5430); m.box(0, .26, 0, .70, .05, .05, 0x7a4a2c); const ch = C(0xf4ecd8); m.box(0, 1.00, .018, .30, .022, .004, ch, P); for (let i = 0; i < 4; i++) { const y = .86 - i * .13, c = [0xf0b050, 0x8ed07a, 0xf08a6a, 0xf4d67a][i]; m.lathe(-.21, y, .016, [[.034, 0], [.030, .006], [0, .008]], 12, c, P, { rx: 1.5708 }); m.box(-.02 - (i % 2) * .02, y, .018, .24 - (i % 2) * .05, .016, .004, ch, P); m.box(.22, y, .018, .05, .016, .004, C(0xf0c040), P); } m.pop(); }
  if (n > 3) { /* the bench and the big sign on the eave */ m.box(X - 2.25, .44, Z + 1.0, 2.5, .07, .42, 0x9a6238); for (const s of [-1, 1]) for (const d of [-.14, .14]) m.box(X - 2.25 + s * 1.05, .21, Z + 1.0 + d, .08, .42, .07, 0x6a4028); m.box(X - 2.25, .20, Z + 1.0, 2.0, .05, .05, 0x6a4028); m.box(X - 2.25, .482, Z + 1.0, 2.4, .02, .36, C(0xb8362a), L.cloth);
    m.push(X, 3.72, Z + 1.42, 0, 1, .12); m.box(0, 0, 0, 2.9, .66, .10, 0x3a2016); for (const s of [-1, 1]) { m.box(0, s * .36, .02, 3.1, .08, .15, 0x7a3a22); m.box(s * 1.50, 0, .02, .09, .80, .15, 0x7a3a22); star(m, s * .72, 0, .085, .19, true, true); star(m, s * 1.16, 0, .085, .12, true, true); } m.lathe(0, -.23, .07, [[.05, 0], [.17, .09], [.17, .30], [.05, .40]], 20, 0xffcf60, P, { sz: .35, e: 1.0 }); for (const y of [-.12, -.02, .08]) m.box(0, y, .128, .31, .014, .008, C(0x7a3a18), P); m.box(0, .20, .075, .18, .045, .07, C(0x7a3a18), P); m.box(0, -.25, .075, .18, .045, .07, C(0x7a3a18), P); m.pop(); }
  if (n > 4) { chochin(m, X + 1.32, 2.95, Z + 1.25, .32, 0xf0a526, 1.35, .10); m.lathe(X + 1.32, 2.84, Z + 1.25, [[.17, 0], [.20, .02], [.15, .08], [.04, .10]], 18, BRASS, P, W); for (let i = 0; i < 6; i++) m.tube([[X + 1.32 + Math.cos(i * 1.047) * .12, 2.14, Z + 1.25 + Math.sin(i * 1.047) * .12], [X + 1.32 + Math.cos(i * 1.047) * .13, 1.96, Z + 1.25 + Math.sin(i * 1.047) * .13]], .009, 0xd8361f, L.cloth, 5); }
  return m.geo();
}
/* who waits: which of the town's faces, where, turned which way, sitting or not */
const QUEUE = [[4, X - 3.05, Z + 1.02, 0, 1], [13, X - 2.2, Z + 1.02, 0, 1], [17, X - 1.35, Z + 1.02, .2, 1], [6, X - .75, Z + 1.75, 1.3, 0]];
const COAT = [[.28, .5, .3], [.5, .34, .64], [.2, .42, .6], [.85, .55, .16]];
export function initFrontage({ world, sky, player, stars }) {
  let mesh = null, was = 0, crowd = null, t = 0;
  function update(dt, on) {
    const n = stars(), near = on && hyp(player.x - X, player.z - Z) < 60; if (n !== was) { was = n; mesh?.removeFromParent(); mesh?.geometry.dispose(); mesh = null; if (n) { mesh = new THREE.Mesh(geo(n), surf('solid')); mesh.position.y = world.groundY(X, Z + 1.2); mesh.castShadow = mesh.receiveShadow = true; world.scene.add(mesh); } }
    if (mesh) mesh.visible = near; const q = near && n > 3 && sky.late > 3 && hyp(player.x - X, player.z - Z) < 42;
    if (q && !crowd) crowd = QUEUE.map(([k]) => new Crowd(world.looks[k % world.looks.length], 1, world.scene)); if (!crowd) return; t += dt;
    crowd.forEach((c, i) => { c.m.visible = q; if (!q) return; const [, x, z, ry, sit] = QUEUE[i]; c.begin(); c.put(x, world.groundY(x, z) + (sit ? -.17 : 0), z, ry, .96, i * 2 + (sit ? 0 : t * .3), 0, sit ? .5 : .1, 0, 0, { yaw: Math.sin(t * .35 + i * 2) * .5, left: sit ? .45 : .1, pitch: .04, dye: COAT[i] }); c.end(); });
  }
  return { update, get mesh() { return mesh; } };
}

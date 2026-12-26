/* What lies about to play with, and the hands that lift, aim and throw it. bodies.js does the physics. */
import * as THREE from 'three';
import { SPOTS } from './spots.js';
import { hyp } from './mb.js';
import { CLOD, DROP } from './litter.js';
import { makeBodies, NAMES } from './bodies.js';

export function initToys({ W, player: P, mat, sfx, litter, decals, D, dust, act, feel, weight }) {
  const world = W; let aim = 0, aiming = false, gone = 0, told = 0, lift = 0;
  const burst = (x, y, z, vx, vz) => { litter.spray(CLOD, 16, x, y, z, -vx * .05, .7, -vz * .05, .9, 2.4, .085, 0xf4f8ff, 0xdfeaf8); decals.play(D.puff, x, y, z, .34, 0xf0f6ff, .4, x, 0, .6, 1.4); if (hyp(x - P.x, z - P.z) < 24) sfx.bump('snowball', .9); };
  const splash = (x, z, k) => { decals.play(D.ring, x, .05, z, .4 + k * 1.1, 0xd8f4ff, .7 + k * .4, 0, 0, .8, .5); litter.spray(DROP, 6 + k * 14 | 0, x, .06, z, 0, 1, 0, .55, 2 + k * 2.6, .07, 0xbfe4f4); if (hyp(x - P.x, z - P.z) < 20) sfx.splash(); };
  const B = makeBodies({ scene: W.scene, mat, W, player: P, sfx, litter, decals, D, dust, on: { burst, splash } });
  /* a free bit of ground near a place */
  const spot = (x, z) => { for (let r = 0; r < 5; r += .5) for (let a = 0; a < 6.2; a += .7) { const u = x + Math.cos(a + r) * r, v = z + Math.sin(a + r) * r; if (world.open(u, v) && world.hAt(u, v) > .1 && Math.abs(world.hAt(u + .4, v) - world.hAt(u - .4, v)) < .22 && Math.abs(world.hAt(u, v + .4) - world.hAt(u, v - .4)) < .22) return [u, v]; } return null; };
  const put = (k, x, z) => { const p = spot(x, z); if (p) B.place(k, p[0], p[1]); };
  const LAID = [['bucket', 7.2, 19.2], ['ball', 3.2, 24], ['box', -7.5, 17.2], ['pumpkin', -6.4, 21], ['pumpkin', -5.6, 21.6], ['ball', -14, 30], ['bucket', 66, -.6], ['pumpkin', 56, 2], ['pumpkin', 56.6, 3.1], ['pumpkin', 57.3, 2.2], ['pumpkin', 74, -5.2], ['pumpkin', 75, -4.6], ['bucket', 84, 3], ['box', 5.4, 87], ['box', -5.2, 88], ['bucket', 8.4, 89], ['box', 12, 87.6], ['ball', -8.6, 85], ['bucket', -12, 88], ['ball', 20, 12], ['box', -22, 8]];
  for (const l of LAID) put(...l); for (const s of SPOTS) { if (s.id === 'orchard') for (let i = 0; i < 9; i++) put('apple', s.x + Math.cos(i * 2.4) * (2 + i % 3 * 1.6), s.z + Math.sin(i * 2.4) * (2 + i % 3 * 1.6)); if (s.id === 'swing') put('ball', s.x + 2.4, s.z + 1.6); if (s.id === 'mill') { put('pumpkin', s.x + 3, s.z + 3); put('pumpkin', s.x + 3.8, s.z + 2.6); put('bucket', s.x - 3, s.z + 2.6); } if (s.id === 'camp' || s.id === 'hut') { put('bucket', s.x + 2.8, s.z - 1.6); put('box', s.x - 2.6, s.z - 1.8); } if (s.id === 'wreck') { put('box', s.x + 3, s.z - 2); put('ball', s.x - 3, s.z + 2); } }
  /* the arc it will take, as a row of little lights */
  const dots = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(.045, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.25, .75), transparent: true, opacity: .9 }), 16), M = new THREE.Matrix4(); dots.frustumCulled = false; dots.visible = false; dots.layers.set(1); dots.renderOrder = 5; W.scene.add(dots);
  const v = { x: 0, y: 0, z: 0 }; const speed = k => { const h = B.heldName, heavy = h === 'pumpkin' || h === 'box' ? .78 : 1, f = (5 + 8 * k) * heavy; v.x = Math.sin(P.ry) * f + (P.vx || 0) * .35; v.z = Math.cos(P.ry) * f + (P.vz || 0) * .35; v.y = (3.4 + 2.2 * k) * (heavy + 1) / 2; return v; };
  const hx = () => P.x + Math.sin(P.face) * (.34 + B.heldSize * .55), hz = () => P.z + Math.cos(P.face) * (.34 + B.heldSize * .55), hy = () => P.y + .92 + aim * .22;
  const T = {
    B, get held() { return B.held >= 0; }, get aiming() { return aiming; }, get power() { return aim; }, get size() { return Math.min(1.2, B.heldSize / .24); },
    /* what E would do here, or nothing */
    prompt() {
      if (B.held >= 0) return [told < 3 ? 'Put down (hold click to throw)' : 'Put down', () => T.down()];
      const i = B.reach(); if (i >= 0) return ['Pick up ' + B.name(i), () => { B.lift(i); lift = 0; aim = 0; sfx.grab(); }];
      if (feel.calm && !weight.air && world.snowy(P.x, P.z) > .55 && !world.onRoad(P.x, P.z)) return ['Make a snowball', () => { const i2 = B.launch('snowball', P.x + Math.sin(P.ry) * .4, P.y + .3, P.z + Math.cos(P.ry) * .4, 0, 0, 0, 60); if (i2 >= 0) { B.lift(i2); lift = 0; sfx.grab(); sfx.step('snow', 1.2); } }];
      return null;
    },
    down() { if (B.held < 0) return; sfx.put(); const s = Math.sin(P.ry), c = Math.cos(P.ry); aiming = false; aim = 0; B.letGo(s * .8 + (P.vx || 0) * .6, .4, c * .8 + (P.vz || 0) * .6); },
    /* the mouse button goes down: draw back. It comes up: throw */
    draw() { if (B.held < 0) return false; aiming = true; aim = 0; return true; },
    loose(k) { if (B.held < 0 || (!aiming && k === undefined)) return false; const p = k ?? Math.max(.12, aim), q = speed(p), kind = NAMES.indexOf(B.heldName); P.face = P.ry; B.carry(hx(), hy() + .25, hz(), P.face); B.letGo(q.x, q.y, q.z, 7); act('to', kind, Math.round(P.x * 10), Math.round(P.z * 10), Math.round(P.ry * 100), Math.round(p * 100)); aiming = false; aim = 0; gone = .30; told++; sfx.toss(.6 + p * .4); return true; },
    /* a friend threw something */
    friend(k, x, z, a, w) { x /= 10; z /= 10; a /= 100; w = Math.max(0, Math.min(1, w / 100)); const n = NAMES[k]; if (!n || !(hyp(x - P.x, z - P.z) < 45)) return; const f = 5 + 8 * w; B.launch(n, x + Math.sin(a) * .6, world.groundY(x, z) + 1.15, z + Math.cos(a) * .6, Math.sin(a) * f, 3.4 + 2.2 * w, Math.cos(a) * f, 25); },
    /* the swing of a weapon or a tool */
    strike(big) { const n = B.strike(P.x, P.z, P.ry, 1.55, .95, big ? 11 : 7.5); if (n) sfx.hit ? sfx.hit(big ? 1 : .6, false, '', 'bone') : sfx.chop(); return n; },
    /* 0 to 1 while the arm follows through */
    get after() { return gone > 0 ? 1 - gone / .30 : 0; },
    tick(dt, feet) {
      if (gone > 0) gone -= dt; if (aiming) { aim = Math.min(1, aim + dt / .62); }
      if (B.held >= 0) { if (!feet) T.down(); else { lift = Math.min(1, lift + dt * 5); B.carry(hx() - Math.sin(P.face) * aim * .18, hy(), hz() - Math.cos(P.face) * aim * .18, P.face, lift < 1 ? 1 - Math.exp(-dt * 16) : 1); } }
      B.tick(dt); dots.visible = aiming && B.held >= 0; if (dots.visible) { const q = speed(Math.max(.12, aim)), x = hx(), y = hy() + .25, z = hz(); let n = 0; for (let i = 1; i <= 16; i++) { const t = i * .062, a = x + q.x * t, b = y + q.y * t - B.G * t * t / 2, c = z + q.z * t; if (b < world.groundY(a, c) + .05) break; const s = 1.25 - i * .045; M.makeScale(s, s, s); M.setPosition(a, b, c); M.toArray(dots.instanceMatrix.array, n++ * 16); } dots.count = n; dots.instanceMatrix.needsUpdate = true; }
    },
    leave() { if (B.held >= 0) T.down(); aiming = false; dots.visible = false; },
  };
  return T;
}

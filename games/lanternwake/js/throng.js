/* The people who walk about the towns: where they go, how they keep out of each other's way, and which copy of each one is drawn.
   Three copies by distance (close, middle, small), and for shadows a handful of plain bodies that everybody shares, since a shadow on the
   ground does not show whose it is. Nobody looks at everybody: whoever is awake is sorted into squares of two metres first. */
import * as THREE from 'three';
import { Crowd, emote, TOWN } from './chars.js';
import { clamp, hyp } from './mb.js';

const G = 64, CS = 2, NEAR = 12, MID = 22, CAST = 25, TRIES = 3;
const turn = a => a > Math.PI || a < -Math.PI ? Math.atan2(Math.sin(a), Math.cos(a)) : a;
export class Throng {
  /* near, mid, small: one crowd per look. shades: the shared bodies, shadeOf[look] says which. path(x, z): may they walk there */
  constructor(o) {
    Object.assign(this, o); this.cheer = 0; this.see = new THREE.Frustum(); this.pm = new THREE.Matrix4(); this.sb = new THREE.Sphere(new THREE.Vector3(), 3.4); this.head = new Int16Array(G * G); this.next = new Int16Array(1024); this.on = new Int16Array(1024); this.num = [this.near, this.mid, this.small].map(l => new Int16Array(l.length)); this.all = [...this.near, ...this.mid, ...this.small, ...this.shades, this.brolly]; this.tries = 0;
    this.pose = { yaw: .1, pitch: .1, left: .1, mouth: .1, dye: null };
  }
  /* is there room to stand at this spot, with nobody there or on the way there? */
  room(n, x, z) { for (const o of this.npcs) { if (o === n) continue; let a = o.tx - x, b = o.tz - z; if (a * a + b * b < 5.76) return false; a = o.x - x; b = o.z - z; if (a * a + b * b < 4) return false; } return true; }
  stroll(n) {
    if (this.tries >= TRIES) return; this.tries++; const x = n.x + (Math.random() - .5) * 16, z = n.z + (Math.random() - .5) * 16;
    if (hyp(x - n.hx, z - n.hz) < n.hr * 1.4 && (n.free || this.path(x, z)) && this.room(n, x, z) && this.clear(n.x, n.z, x, z)) { n.tx = x; n.tz = z; n.wait = Math.random() * 3.5; } else n.wait = .2 + Math.random() * .2;
  }
  apart(n, px, pz, dt) {
    let sx = 0, sz = 0; const { npcs, head, next } = this, i0 = Math.floor(n.x / CS), j0 = Math.floor(n.z / CS);
    for (let i = i0 - 1; i <= i0 + 1; i++) for (let j = j0 - 1; j <= j0 + 1; j++) for (let k = head[(j & G - 1) * G + (i & G - 1)]; k >= 0; k = next[k]) { const o = npcs[k]; if (o === n) continue; const ax = n.x - o.x, az = n.z - o.z, q = ax * ax + az * az; if (q < 2.2 && q > 1e-4) { const e = Math.sqrt(q), f = (1.48 - e) * .9 / e; sx += ax * f; sz += az * f; } }
    const ax = n.x - px, az = n.z - pz, q = hyp(ax, az); if (q < 1.15 && q > .01 && !(n.hold > 0)) { sx += ax / q * (1.15 - q) * 5; sz += az / q * (1.15 - q) * 5; }
    if (sx || sz) { const x = n.x + sx * dt, z = n.z + sz * dt; if (this.walkable(x, z)) { n.x = x; n.z = z; } }
  }
  /* view: camera x, z and its forward direction. rain: 0..1, opens umbrellas */
  update(dt, t, px, pz, cam, view, rain) {
    if (this.npcs.length > this.next.length) { this.next = new Int16Array(this.npcs.length * 2); this.on = new Int16Array(this.npcs.length * 2); } const { npcs, head, next, on, sb, see, num } = this; this.cheer = Math.max(0, this.cheer - dt * .35); this.tries = 0; for (const c of this.all) c.begin(); see.setFromProjectionMatrix(this.pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); head.fill(-1); for (const a of num) a.fill(0);
    let m = 0; const vx = view.x, vz = view.z;
    for (let i = 0; i < npcs.length; i++) {
      const n = npcs[i], a = n.x - vx, b = n.z - vz, q = a * a + b * b; n.cd = q; if (n.tier === undefined) { n.tier = 0; n.look = 0; n.go = 0; n.em ??= null; n.emT ??= 0; n.emD ??= 0; n.hold ??= 0; }
      if (q < 1444) { const k = (Math.floor(n.z / CS) & G - 1) * G + (Math.floor(n.x / CS) & G - 1); next[i] = head[k]; head[k] = i; }
      if (q > 5184 && !(n.hold > 0)) continue; /* asleep until someone comes */ on[m++] = i;
    }
    let seen = 0;
    for (let e = 0; e < m; e++) {
      const n = npcs[on[e]], dx = n.tx - n.x, dz = n.tz - n.z, d = hyp(dx, dz); n.go = 0;
      if (n.hold > 0) { n.hold -= dt; n.ry += turn(Math.atan2(px - n.x, pz - n.z) - n.ry) * Math.min(1, dt * 7); } else if (n.wait > 0) n.wait -= dt; else if (d < .2) this.stroll(n);
      else { const s = Math.min(d, n.sp * dt); n.x += dx / d * s; n.z += dz / d * s; n.ry += turn(Math.atan2(dx, dz) - n.ry) * Math.min(1, dt * 8); n.go = 1; n.ph += dt * n.sp * 5.2; }
      if (n.cd < 1024) this.apart(n, px, pz, dt);
      const pd = hyp(n.x - px, n.z - pz); if ((view.hush && pd < 4.2) || n.cd > 3364 || n.cd < 3.6) continue; sb.center.set(n.x, this.hAt(n.x, n.z) + 1, n.z); if (!see.intersectsSphere(sb)) continue;
      const cd = Math.sqrt(n.cd), k = cd < NEAR + (n.tier === 0 ? .6 : -.6) ? 0 : cd < MID + (n.tier < 2 ? .8 : -.8) ? 1 : 2; n.tier = k; num[k][n.g]++; n.pd = pd; on[seen++] = on[e];
    }
    const p = this.pose, umb = rain > .15, bob = Math.min(1, dt * 5);
    for (let i = 0; i < seen; i++) {
      const n = npcs[on[i]], g = n.g, pd = n.pd, um = umb && g * 7 % 10 < 6, y = this.groundY(n.x, n.z); let e = null; if (n.emT > 0) { n.emT -= dt; if (n.emT < n.emD) e = emote(n.em, n.emD - n.emT); } else if (this.cheer > 0 && pd < 16) e = emote('cheer', t + n.ph);
      /* glance at whoever walks past */
      let look = 0; if (pd < 5.5) { look = turn(Math.atan2(px - n.x, pz - n.z) - n.ry); look = look < 1.7 && look > -1.7 ? clamp(look, -.85, .85) : 0; } n.look += (look - n.look) * bob;
      p.yaw = n.look + (e ? e[5] : 0); p.pitch = (e ? e[6] : 0) + (n.go ? 0 : Math.sin(t * .7 + n.ph * 3) * .06); p.left = e ? e[1] : 0; p.mouth = n.hold > 0 ? .5 + .5 * Math.sin(t * 14) : 0; p.dye = n.dye; const s = n.s * (TOWN[g].small ? .78 : 1); Crowd.who = n;
      /* a call for one single body is dearer than the finer copy it saves */
      const k = n.tier === 2 && num[2][g] < 2 && num[1][g] ? 1 : n.tier, c = (k === 0 ? this.near : k === 1 ? this.mid : this.small)[g];
      c.put(n.x, y + (e ? e[3] : 0), n.z, n.ry + (e ? e[4] : 0), s, n.ph, n.go, um ? 1.25 : e ? e[0] : n.go ? 0 : Math.sin(t * 1.3 + n.hx + n.ph) * .12, 0, e ? e[2] : 0, p); if (pd < CAST) this.shades[this.shadeOf[g]].echo(c);
      if (um) { const b = this.brolly; b.m.setColorAt(Math.min(b.n, 199), this.hues[g % 5]); b.put(n.x + Math.cos(n.ry) * .16 + Math.sin(n.ry) * .39, y + .06, n.z - Math.sin(n.ry) * .16 + Math.cos(n.ry) * .39, n.ry, s, 0, 0, 0, 0, .1); b.m.instanceColor.needsUpdate = true; }
    }
    for (const c of this.all) c.end();
  }
}

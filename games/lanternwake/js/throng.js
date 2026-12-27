/* The people who walk about the towns: where they go, how they keep out of each other's way, and which copy of each one is drawn.
   Three copies by distance (close, middle, small), and for shadows a handful of plain bodies that everybody shares, since a shadow on the
   ground does not show whose it is. Nobody looks at everybody: whoever is awake is sorted into squares of two metres first. */
import * as THREE from 'three';
import { Crowd, emote, TOWN } from './chars.js';
import { clamp, hyp, rng } from './mb.js';

const G = 64, CS = 2, NEAR = 12, MID = 22, CAST = 25, TRIES = 3;
/* where people live: x, z, how far around, how many. Twos and threes who stand and talk, and a few on their own, rather than a crowd */
export const FOLK = [[0, 8, 17, 15], [0, -10, 26, 12], [0, 24, 28, 13], [28, 0, 14, 7], [-28, -4, 14, 7], [30, 24, 14, 5], [-28, 24, 14, 5], [0, -36, 16, 5], [0, 52, 16, 5], [0, 96, 24, 18], [68, -5, 16, 9], [80, 14, 14, 6], [-70, -4, 16, 6], [0, -74, 10, 5], [-64, 60, 12, 6]];
/* does somebody stand on the line from the lens to the hero's back? */
const between = (n, px, pz, v) => { const ax = px - v.x, az = pz - v.z, l = ax * ax + az * az || 1, k = ((n.x - v.x) * ax + (n.z - v.z) * az) / l; return k > 0 && k < .96 && Math.abs((n.x - v.x) * az - (n.z - v.z) * ax) < .5 * Math.sqrt(l); };
export function gather(npcs, places, ok, looks, dyes) {
  const R = rng(4177), side = 1.62;
  for (const [hx, hz, hr, count] of places) for (let left = count; left > 0;) {
    const q = R(), size = Math.min(left, q < .4 ? 1 : q < .78 ? 2 : 3); let lead = null; left -= size;
    for (let k = 0; k < 120 && !lead; k++) {
      const x = hx + (R() - .5) * 2 * hr, z = hz + (R() - .5) * 2 * hr, a = R() * 6.283, gap = k > 90 ? 2.6 : k > 45 ? 4 : 6; if (!ok(x, z) || npcs.some(o => hyp(o.x - x, o.z - z) < gap)) continue; let g0 = R() * looks | 0, good = true; const l = [];
      for (let i = 0; i < size; i++) { const ox = i ? Math.sin(a + i * 1.047) * side : 0, oz = i ? Math.cos(a + i * 1.047) * side : 0; if (!ok(x + ox, z + oz)) { good = false; break; } l.push({ x: x + ox, z: z + oz, tx: x + ox, tz: z + oz, hx, hz, hr, sp: .9 + R() * 1.2, wait: size > 1 ? 4 + R() * 22 : R() * 3, ry: R() * 6, g: g0, ph: R() * 6, s: .92 + R() * .16, dye: dyes[R() * dyes.length | 0], ox, oz, lead: null, mate: null, band: null, lost: 0, size, at: i }); g0 = (g0 + 1 + (R() * (looks - 1) | 0)) % looks; }
      if (!good) continue; lead = l[0]; for (const n of l) { if (n !== lead) { n.lead = lead; n.mate = lead; n.sp = lead.sp * 1.08; } npcs.push(n); } if (size > 1) { lead.mate = l[1]; lead.band = l; }
    }
  }
}
const turn = a => a > Math.PI || a < -Math.PI ? Math.atan2(Math.sin(a), Math.cos(a)) : a;
const roll = (npcs, x, z, up) => { let m = 0; for (let i = 0; i < npcs.length; i++) { const n = npcs[i], a = n.x - x, b = n.z - z; if (a * a + b * b < 6400 || n.hold > 0) up[m++] = i; } return m; };
export class Throng {
  /* near, mid, small: one crowd per look. shades: the shared bodies, shadeOf[look] says which. path(x, z): may they walk there */
  constructor(o) {
    Object.assign(this, o); this.cheer = 0; this.see = new THREE.Frustum(); this.pm = new THREE.Matrix4(); this.sb = new THREE.Sphere(new THREE.Vector3(), 3.4); this.head = new Int16Array(G * G); this.next = new Int16Array(1024); this.on = new Int16Array(1024); this.num = [this.near, this.mid, this.small].map(l => new Int16Array(l.length)); this.all = [...this.near, ...this.mid, ...this.small, ...this.shades, this.brolly]; this.tries = 0;
    this.pose = { yaw: .1, pitch: .1, left: .1, mouth: .1, dye: null };
  }
  /* is there room to stand at this spot, with nobody there or on the way there? */
  room(n, x, z) { for (const o of this.npcs) { if (o === n || o.lead === n) continue; let a = o.tx - x, b = o.tz - z; if (a * a + b * b < 5.76) return false; a = o.x - x; b = o.z - z; if (a * a + b * b < 4) return false; } return true; }
  stroll(n) {
    /* whoever is in company goes where the first of them goes */
    const l = n.lead; if (l) { const x = l.tx + n.ox, z = l.tz + n.oz; if (Math.abs(n.tx - x) + Math.abs(n.tz - z) < .05 || this.tries >= TRIES) return; this.tries++; if (this.clear(n.x, n.z, x, z)) { n.tx = x; n.tz = z; n.lost = 0; } else { n.tx = n.x; n.tz = n.z; n.wait = 1; /* cut off for good: on their own from here */ if (++n.lost > 5) { l.band.splice(l.band.indexOf(n), 1); l.mate = l.band[1] || null; if (l.band.length < 2) l.band = null; n.lead = n.mate = null; } } return; }
    if (this.tries >= TRIES) return; this.tries++; const x = n.x + (Math.random() - .5) * 16, z = n.z + (Math.random() - .5) * 16;
    if (hyp(x - n.hx, z - n.hz) < n.hr * 1.4 && (n.free || this.path(x, z)) && this.room(n, x, z) && this.clear(n.x, n.z, x, z) && this.follow(n, x, z)) { n.tx = x; n.tz = z; n.wait = n.mate ? 9 + Math.random() * 18 : Math.random() * 3.5; } else n.wait = .2 + Math.random() * .2;
  }
  /* can everyone in this company come along? */
  follow(n, x, z) { const l = n.band; if (l) for (let i = 1; i < l.length; i++) { const m = l[i]; if (hyp(m.x - n.x, m.z - n.z) > 5 || !this.clear(m.x, m.z, x + m.ox, z + m.oz)) return false; } return true; }
  apart(n, px, pz, dt) {
    let sx = 0, sz = 0; const { npcs, head, next } = this, i0 = Math.floor(n.x / CS), j0 = Math.floor(n.z / CS);
    for (let i = i0 - 1; i <= i0 + 1; i++) for (let j = j0 - 1; j <= j0 + 1; j++) for (let k = head[(j & G - 1) * G + (i & G - 1)]; k >= 0; k = next[k]) { const o = npcs[k]; if (o === n) continue; const ax = n.x - o.x, az = n.z - o.z, q = ax * ax + az * az; if (q < 2.2 && q > 1e-4) { const e = Math.sqrt(q), f = (1.48 - e) * .9 / e; sx += ax * f; sz += az * f; } }
    const ax = n.x - px, az = n.z - pz, q = hyp(ax, az); if (q < 1.15 && q > .01 && !(n.hold > 0)) { sx += ax / q * (1.15 - q) * 5; sz += az / q * (1.15 - q) * 5; }
    if (sx || sz) { const x = n.x + sx * dt, z = n.z + sz * dt; if (this.walkable(x, z)) { n.x = x; n.z = z; } }
  }
  /* view: camera x, z and its forward direction. rain: 0..1, opens umbrellas */
  update(dt, t, px, pz, cam, view, rain) {
    if (this.npcs.length > this.next.length) { this.next = new Int16Array(this.npcs.length * 2); this.on = new Int16Array(this.npcs.length * 2); } const { npcs, head, next, on, sb, see, num } = this; this.cheer = Math.max(0, this.cheer - dt * .35); this.tries = 0; for (const c of this.all) c.begin(); see.setFromProjectionMatrix(this.pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); head.fill(-1); for (const a of num) a.fill(0);
    /* who is close enough to be awake: looked up a few times a second, not every step */
    const vx = view.x, vz = view.z; if ((this.nap = (this.nap || 0) - 1) < 0 || npcs.length !== this.had || npcs[npcs.length - 1] !== this.last || hyp(vx - this.vx, vz - this.vz) > 4) { this.nap = 20; this.had = npcs.length; this.last = npcs[npcs.length - 1]; this.vx = vx; this.vz = vz; this.count = roll(npcs, vx, vz, this.up ??= new Int16Array(2048)); }
    let m = 0;
    for (let u = 0; u < this.count; u++) {
      const i = this.up[u], n = npcs[i], a = n.x - vx, b = n.z - vz, q = a * a + b * b; n.cd = q; if (n.tier === undefined) { n.tier = 0; n.look = 0; n.go = 0; n.em ??= null; n.emT ??= 0; n.emD ??= 0; n.hold ??= 0; }
      if (q < 1444) { const k = (Math.floor(n.z / CS) & G - 1) * G + (Math.floor(n.x / CS) & G - 1); next[i] = head[k]; head[k] = i; }
      if (q > 5184 && !(n.hold > 0)) continue; /* asleep until someone comes */ on[m++] = i;
    }
    let seen = 0;
    for (let e = 0; e < m; e++) {
      const n = npcs[on[e]], dx = n.tx - n.x, dz = n.tz - n.z, d = hyp(dx, dz); n.go = 0;
      if (n.hold > 0) { n.hold -= dt; n.ry += turn(Math.atan2(px - n.x, pz - n.z) - n.ry) * Math.min(1, dt * 7); } else if (d < .2) { if (n.wait > 0) n.wait -= dt; else this.stroll(n); const c = n.mate; if (c) { const q = hyp(c.x - n.x, c.z - n.z); if (q < 3.4 && q > .1) n.ry += turn(Math.atan2(c.x - n.x, c.z - n.z) - n.ry) * Math.min(1, dt * 3); } }
      else { const s = Math.min(d, n.sp * .88 * dt); n.x += dx / d * s; n.z += dz / d * s; n.ry += turn(Math.atan2(dx, dz) - n.ry) * Math.min(1, dt * 8); n.go = 1; n.ph += dt * n.sp * 4.6; }
      if (n.cd < 1024) this.apart(n, px, pz, dt);
      const pd = hyp(n.x - px, n.z - pz); if ((view.hush && pd < 4.2) || n.cd > 3364 || n.cd < (n.hold > 0 ? 3.6 : 12) || (!(n.hold > 0) && pd > .3 && between(n, px, pz, view))) continue; /* nobody strolls right past the lens, unless one is talking to them */ sb.center.set(n.x, this.hAt(n.x, n.z) + 1, n.z); if (!see.intersectsSphere(sb)) continue;
      const cd = Math.sqrt(n.cd), k = cd < NEAR + (n.tier === 0 ? .6 : -.6) ? 0 : cd < MID + (n.tier < 2 ? .8 : -.8) ? 1 : 2; n.tier = k; num[k][n.g]++; n.pd = pd; on[seen++] = on[e];
    }
    const p = this.pose, umb = rain > .15, bob = Math.min(1, dt * 5);
    for (let i = 0; i < seen; i++) {
      const n = npcs[on[i]], g = n.g, pd = n.pd, um = umb && g * 7 % 10 < 6, y = this.groundY(n.x, n.z); let e = null; if (n.emT > 0) { n.emT -= dt; if (n.emT < n.emD) e = emote(n.em, n.emD - n.emT); } else if (this.cheer > 0 && pd < 16) e = emote('cheer', t + n.ph);
      /* glance at whoever walks past */
      let look = 0; if (pd < 5.5) { look = turn(Math.atan2(px - n.x, pz - n.z) - n.ry); look = look < 1.7 && look > -1.7 ? clamp(look, -.85, .85) : 0; } n.look += (look - n.look) * bob;
      p.yaw = n.look + (e ? e[5] : 0); p.pitch = (e ? e[6] : 0) + (n.go ? 0 : Math.sin(t * .7 + n.ph * 3) * .06); p.left = e ? e[1] : 0; p.mouth = n.hold > 0 ? .5 + .5 * Math.sin(t * 14) : 0; let arm = e ? e[0] : n.go ? 0 : Math.sin(t * 1.3 + n.hx + n.ph) * .12;
      /* in company they take turns: one tells it, with their hands, and the others nod */
      if (!e && !n.go && n.mate && n.mate.go === 0 && !(n.hold > 0)) { const s = t * .29 + n.hx + (n.lead || n).ph, f = s % 1, k = Math.min(1, f * 5, (1 - f) * 5); if (Math.floor(s) % n.size === n.at) { arm += (.52 + Math.sin(t * 3.1 + n.ph) * .30) * k; p.left = (.34 + Math.sin(t * 2.3 + n.ph) * .26) * k; p.mouth = (.4 + .4 * Math.sin(t * 13 + n.ph)) * k; p.yaw += Math.sin(t * 1.7 + n.ph) * .16 * k; } else p.pitch -= Math.max(0, Math.sin(t * 5.2 + n.ph)) * Math.max(0, Math.sin(t * .9 + n.ph)) * .14; }
      p.dye = n.dye; const s = n.s * (TOWN[g].small ? .78 : 1); Crowd.who = n;
      /* a call for one single body is dearer than the finer copy it saves */
      const k = n.tier === 2 && num[2][g] < 2 && num[1][g] ? 1 : n.tier, c = (k === 0 ? this.near : k === 1 ? this.mid : this.small)[g];
      c.put(n.x, y + (e ? e[3] : 0), n.z, n.ry + (e ? e[4] : 0), s, n.ph, n.go, um ? 1.25 : arm, 0, e ? e[2] : 0, p); if (pd < CAST) this.shades[this.shadeOf[g]].echo(c);
      if (um) { const b = this.brolly; b.m.setColorAt(Math.min(b.n, 199), this.hues[g % 5]); b.put(n.x + Math.cos(n.ry) * .16 + Math.sin(n.ry) * .39, y + .06, n.z - Math.sin(n.ry) * .16 + Math.cos(n.ry) * .39, n.ry, s, 0, 0, 0, 0, .1); b.m.instanceColor.needsUpdate = true; }
    }
    for (const c of this.all) c.end();
  }
}

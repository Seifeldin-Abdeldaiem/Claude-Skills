/* Grass for an island far too big to hold all of it at once. Patches of 24 metres are sown around the player a little every frame
   and reused when they fall behind. The same patch always grows the same grass. */
import * as THREE from 'three';
import { rng, noise } from './mb.js';
import { detailK } from './speed.js';

const CH = 24, TILES = CH * CH, REACH = 84, FADE = 52, CAP = 4700, STEP = 260;
const ORDER = (() => { const R = rng(4711), a = Uint16Array.from({ length: TILES }, (_, i) => i); for (let i = TILES - 1; i > 0; i--) { const j = R() * (i + 1) | 0, t = a[i]; a[i] = a[j]; a[j] = t; } return a; })();

export class Meadow {
  /* thick(x, z): tufts on this square metre. hue(x, z, out): its colour. hAt: ground height */
  constructor(scene, [geo, mat], thick, hue, hAt, bare) {
    Object.assign(this, { scene, thick, hue, hAt, bare }); this.levels = [geo, ...(geo.userData.blades || [])]; this.mat = mat; this.live = new Map(); this.free = []; this.queue = []; this.x = this.z = 1e9; this.tone = [1, 1, 1];
  }
  patch() {
    const p = this.free.pop(); if (p) return p; const m = new THREE.InstancedMesh(this.levels[0], this.mat, 1); m.instanceMatrix = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 16), 16); m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 3), 3); m.count = 0; m.visible = false; m.castShadow = false; m.receiveShadow = true; m.layers.set(1); m.renderOrder = 1; m.matrixAutoUpdate = false; m.boundingSphere = new THREE.Sphere(); this.scene.add(m);
    return { m, n: 0, many: new Float32Array(TILES) };
  }
  sow(i, j) {
    const p = this.patch(), R = rng(i * 7919 + j * 104729 + 17), x0 = i * CH, z0 = j * CH; p.i = i; p.j = j; p.R = R; p.n = 0; p.pass = 0; p.at = 0; p.done = false; p.cx = x0 + CH / 2; p.cz = z0 + CH / 2; let lo = 1e9, hi = -1e9;
    p.top = 0; for (let k = 0; k < TILES; k++) { const n = p.many[k] = this.thick(x0 + k % CH + .5, z0 + (k / CH | 0) + .5) - R(); if (n > p.top) p.top = n; }
    for (let a = 0; a <= 4; a++) for (let b = 0; b <= 4; b++) { const h = this.hAt(x0 + a * 6, z0 + b * 6); if (h < lo) lo = h; if (h > hi) hi = h; } p.m.boundingSphere.center.set(p.cx, (lo + hi) / 2 + .4, p.cz); p.m.boundingSphere.radius = Math.hypot(18.5, (hi - lo) / 2 + 2); p.m.visible = false; p.m.count = 0; return p;
  }
  /* sow up to `most` tufts of a patch; true when it is full */
  grow(p, most) {
    const M = p.m.instanceMatrix.array, C = p.m.instanceColor.array, R = p.R, x0 = p.i * CH, z0 = p.j * CH, T = this.tone;
    while (p.pass < p.top) {
      while (p.at < TILES) { const k = ORDER[p.at++]; if (p.many[k] <= p.pass) continue; const x = x0 + k % CH + R(), z = z0 + (k / CH | 0) + R(), tall = R() < .6 ? 1 : 1.42, s = .75 + R() * .7, r = R() * 6.28, q = R(), y = this.hAt(x, z); if (y < .3 || this.bare(x, z) || p.n >= CAP) continue; if (Math.abs(this.hAt(x + .4, z) - y) + Math.abs(this.hAt(x, z + .4) - y) > .34) continue;
        const o = p.n * 16, c = Math.cos(r) * s, e = Math.sin(r) * s; M[o] = c; M[o + 1] = 0; M[o + 2] = -e; M[o + 3] = 0; M[o + 4] = 0; M[o + 5] = s * tall; M[o + 6] = 0; M[o + 7] = 0; M[o + 8] = e; M[o + 9] = 0; M[o + 10] = c; M[o + 11] = 0; M[o + 12] = x; M[o + 13] = y - .02; M[o + 14] = z; M[o + 15] = 1;
        const v = .7 + noise(x * .2, z * .2) * .7, u = p.n * 3; T[0] = T[1] = T[2] = 1; this.hue(x, z, T); C[u] = v * (.8 + q * .35) * T[0]; C[u + 1] = v * T[1]; C[u + 2] = v * .8 * T[2]; p.n++; if (--most <= 0) return false; }
      p.at = 0; p.pass++;
    }
    p.done = true; const { instanceMatrix: a, instanceColor: b } = p.m; a.clearUpdateRanges(); b.clearUpdateRanges(); a.addUpdateRange(0, Math.max(16, p.n * 16)); b.addUpdateRange(0, Math.max(3, p.n * 3)); a.needsUpdate = b.needsUpdate = true; return true;
  }
  update(x, z, all = false) {
    const jump = Math.hypot(x - this.x, z - this.z);
    if (all || jump > 5) {
      all ||= jump > 30; this.x = x; this.z = z; const w = REACH + 10, i0 = Math.floor((x - w) / CH), i1 = Math.floor((x + w) / CH), j0 = Math.floor((z - w) / CH), j1 = Math.floor((z + w) / CH);
      for (const [k, p] of this.live) if (Math.hypot(p.cx - x, p.cz - z) > REACH + 26) { this.live.delete(k); p.m.visible = false; this.free.push(p); const q = this.queue.indexOf(p); if (q >= 0) this.queue.splice(q, 1); }
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const k = i * 1000 + j; if (this.live.has(k) || Math.hypot((i + .5) * CH - x, (j + .5) * CH - z) > REACH + 14) continue; const p = this.sow(i, j); this.live.set(k, p); this.queue.push(p); }
      for (const p of this.queue) p.d = Math.hypot(p.cx - x, p.cz - z); this.queue.sort((a, b) => b.d - a.d);
    }
    while (this.queue.length) { const p = this.queue[this.queue.length - 1]; if (this.grow(p, all && p.d < 60 ? 1e9 : STEP)) this.queue.pop(); else break; if (!all || !this.queue.length || this.queue[this.queue.length - 1].d >= 60) break; }
  }
  /* far patches have simpler blades and fewer of them */
  look(at) {
    const k = detailK.v; for (const p of this.live.values()) { if (!p.done) continue; const far = Math.hypot(p.cx - at.x, p.cz - at.z), d = Math.max(0, far - 14), g = this.levels[d < 8 * k ? 0 : d < 22 * k ? 1 : 2] || this.levels[0], m = p.m; if (m.geometry !== g) m.geometry = g; const f = detailK.grass * Math.max(.24, Math.min(1, 1.06 - d / 36)) * Math.min(1, Math.max(0, (REACH - far) / (REACH - FADE))); m.count = Math.ceil(p.n * f); m.visible = m.count > 0; }
  }
  /* the ground under some squares has changed */
  redo(x0, z0, x1, z1) { for (const [k, p] of [...this.live]) if (p.cx + CH / 2 > x0 && p.cx - CH / 2 < x1 && p.cz + CH / 2 > z0 && p.cz - CH / 2 < z1) { const i = this.queue.indexOf(p); if (i >= 0) this.queue.splice(i, 1); this.free.push(p); const q = this.sow(p.i, p.j); this.live.set(k, q); this.grow(q, 1e9); } }
}

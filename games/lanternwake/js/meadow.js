/* Grass for an island far too big to hold all of it at once. Patches of 16 metres are sown around the player a little every frame
   and reused when they fall behind. The same patch always grows the same grass. Among the paved streets of the city, where grass is only an edge,
   it is thinner and simpler; that comes and goes over a patch or two, so that no line shows. */
import * as THREE from 'three';
import { rng, noise, hyp } from './mb.js';
import { detailK } from './speed.js';
import { inTown } from './ground.js';

const CH = 16, TILES = CH * CH, REACH = 72, FADE = 40, CAP = 2700, FINE = 5.5, OWN = 4, LAWN = 2600, STEP = 110, ROWS = 48, AHEAD = 24;
const ORDER = (() => { const R = rng(4711), a = Uint16Array.from({ length: TILES }, (_, i) => i); for (let i = TILES - 1; i > 0; i--) { const j = R() * (i + 1) | 0, t = a[i]; a[i] = a[j]; a[j] = t; } return a; })();

/* which way the wind has combed it here; the painted tufts of the ground (paint.js) ask the same waves */
export const comb = (x, z) => .54 + .95 * Math.sin(x * .061 + 1.7 * Math.sin(z * .043 + 1)) + .50 * Math.sin(z * .083 + x * .037 + 2);

export class Meadow {
  /* thick(x, z): tufts on this square metre. hue(x, z, out): its colour. hAt: ground height */
  constructor(scene, [geo, mat], thick, hue, hAt, bare, steep = () => .34, trim = () => 1) {
    Object.assign(this, { scene, thick, hue, hAt, bare, steep, trim }); /* fine blades near by, plain ones further off. Every tuft changes over at a place of its own (gfx.js). The squares hold the plain ones; the fine ones, only a few paces around the lens and only where it looks, are gathered in a list of their own */ const role = (g, k) => { const o = new THREE.BufferGeometry(); for (const n in g.attributes) o.setAttribute(n, g.attributes[n]); o.setIndex(g.index); o.setAttribute('aLod', new THREE.InstancedBufferAttribute(new Float32Array([k, 0, 0, 0]), 4, false, 1e6)); o.boundingSphere = g.boundingSphere; return o; }, bl = geo.userData.blades || [geo, geo]; this.levels = [role(bl[0], 1), role(bl[1], 2)]; this.mat = mat; this.live = new Map(); this.list = []; this.free = []; this.queue = []; this.x = this.z = 1e9; this.tone = [1, 1, 1];
    const l = this.lawn = new THREE.InstancedMesh(this.levels[0], mat, 1); l.instanceMatrix = new THREE.InstancedBufferAttribute(new Float32Array(LAWN * 16), 16).setUsage(THREE.DynamicDrawUsage); l.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(LAWN * 3), 3).setUsage(THREE.DynamicDrawUsage); l.count = 0; l.visible = false; l.castShadow = false; l.receiveShadow = true; l.layers.set(1); l.renderOrder = 1; l.frustumCulled = l.matrixAutoUpdate = false; scene.add(l); this.dir = new THREE.Vector3();
  }
  patch() {
    const p = this.free.pop(); if (p) return p; const m = new THREE.InstancedMesh(this.levels[1], this.mat, 1); m.instanceMatrix = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 16), 16); m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(CAP * 3), 3); m.count = 0; m.visible = false; m.castShadow = false; m.receiveShadow = true; m.layers.set(1); m.renderOrder = 1.01; m.matrixAutoUpdate = false; m.boundingSphere = new THREE.Sphere(); this.scene.add(m);
    return { m, n: 0, many: new Float32Array(TILES) };
  }
  sow(i, j) {
    const p = this.patch(), R = rng(i * 7919 + j * 104729 + 17), x0 = i * CH, z0 = j * CH; p.i = i; p.j = j; p.R = R; p.n = 0; p.pass = 0; p.at = 0; p.done = false; p.cx = x0 + CH / 2; p.cz = z0 + CH / 2; let lo = 1e9, hi = -1e9;
    p.top = 0; p.row = 0; let c = 0; for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) if (inTown(p.cx + a * CH * .37, p.cz + b * CH * .37)) c++; p.city = Math.min(1, c / 20);
    for (let a = 0; a <= 4; a++) for (let b = 0; b <= 4; b++) { const h = this.hAt(x0 + a * CH / 4, z0 + b * CH / 4); if (h < lo) lo = h; if (h > hi) hi = h; } p.m.boundingSphere.center.set(p.cx, (lo + hi) / 2 + .4, p.cz); p.m.boundingSphere.radius = hyp(CH * .75, (hi - lo) / 2 + 1.4); p.m.visible = false; p.m.count = 0; return p;
  }
  /* sow up to `most` tufts of a patch; true when it is full */
  grow(p, most) {
    const M = p.m.instanceMatrix.array, C = p.m.instanceColor.array, R = p.R, x0 = p.i * CH, z0 = p.j * CH, T = this.tone;
    /* first how thick it grows on each square metre, a few at a time */
    if (p.row < TILES) { const end = most > 1e6 ? TILES : Math.min(TILES, p.row + ROWS); for (let k = p.row; k < end; k++) { const u = x0 + k % CH + .5, v = z0 + (k / CH | 0) + .5; let t = this.thick(u, v); /* a bank has more ground than the map shows: as much grass to the metre as one walks it */ if (t > .3) { const h = this.hAt(u - .4, v - .4), g = hyp(this.hAt(u + .4, v - .4) - h, this.hAt(u - .4, v + .4) - h) / .8; if (g > .35) t *= Math.min(2.1, hyp(1, g * 1.25)); } const n = p.many[k] = t - R(); if (n > p.top) p.top = n; } p.row = end; if (end < TILES || most < 1e6) return false; }
    while (p.pass < p.top) {
      while (p.at < TILES) { const k = ORDER[p.at++]; if (p.many[k] <= p.pass) continue; const x = x0 + k % CH + R(), z = z0 + (k / CH | 0) + R(), far = R(), s = .72 + R() * .55, k0 = noise(x * .13 + 60, z * .13); let tall = .50 + 1.05 * k0 * k0 * 1.6 + (far > .93 ? .55 : far * .22); /* grown in drifts, short here and high there, and all of it combed by the same wind */ const bend = (.10 + .42 * noise(x * .07, z * .07 + 20)) * s * tall, r = R() * 6.28, q = R(), y = this.hAt(x, z); if (y < .3 || this.bare(x, z) || p.n >= CAP) continue; const gx = this.hAt(x + .4, z) - y, gz = this.hAt(x, z + .4) - y, rise = Math.abs(gx) + Math.abs(gz); /* banks are green too, up to where only stone would hold */ if (rise > .34 && rise > this.steep(x, z)) continue;
        /* cut short, and thinner there */ const cut = this.trim(x, z); if (cut < .6 && q > .85) continue; tall *= .24 + .76 * cut; { /* and it stands in soft low tufts, with shorter grass between them */ const kc = Math.min(1, Math.max(0, (noise(x * .46 + 7, z * .46 + 31) - .42) / .24)); tall *= .66 + .80 * kc * kc * (3 - 2 * kc); }
        const out = rise > .12 ? s * tall * .10 / Math.max(.4, hyp(gx, gz) * 1.6) : 0; /* and it leans a little out from the bank */ const o = p.n * 16, c = Math.cos(r) * s, e = Math.sin(r) * s; /* a tuft is a pace wide: on a slope it is laid along it, or half of it would be buried */ const sx = Math.max(-1.5, Math.min(1.5, gx * 2.4)), sz = Math.max(-1.5, Math.min(1.5, gz * 2.4)); M[o] = c; M[o + 1] = sx * c - sz * e; M[o + 2] = -e; M[o + 3] = 0; /* the wind turns over a few dozen paces: drifts lean their own way, not all like combed hair */ const wa = comb(x, z), wb = Math.min(bend * 1.25, .5); M[o + 4] = Math.cos(wa) * wb - gx * out; M[o + 5] = s * tall; M[o + 6] = Math.sin(wa) * wb - gz * out; M[o + 7] = 0; M[o + 8] = e; M[o + 9] = sx * e + sz * c; M[o + 10] = c; M[o + 11] = 0; M[o + 12] = x; M[o + 13] = y - .02 - Math.min(.12, rise * .08); M[o + 14] = z; M[o + 15] = 1;
        const v = .7 + noise(x * .2, z * .2) * .7, u = p.n * 3; T[0] = T[1] = T[2] = 1; this.hue(x, z, T); C[u] = v * (.8 + q * .35) * T[0]; C[u + 1] = v * T[1]; /* the blue says how dry it is here (paint.js reads it back): beside a path the grass is straw, further in it is green */ const dry = Math.min(1, Math.max(0, (.98 - cut) / .42)); C[u + 2] = v * .8 * T[2] * (1 + 4 * dry); p.n++; if (--most <= 0) return false; }
      p.at = 0; p.pass++;
    }
    /* which place in the row a tuft has: the last ones come up last */ for (let i = 0; i < p.n; i++) { M[i * 16 + 3] = (i + 1) / (p.n + 1); M[i * 16 + 7] = .4 * p.city; }
    p.done = true; const { instanceMatrix: a, instanceColor: b } = p.m; a.clearUpdateRanges(); b.clearUpdateRanges(); a.addUpdateRange(0, Math.max(16, p.n * 16)); b.addUpdateRange(0, Math.max(3, p.n * 3)); a.needsUpdate = b.needsUpdate = true; return true;
  }
  update(x, z, all = false) {
    const jump = hyp(x - this.x, z - this.z);
    if (all || jump > 5) {
      all ||= jump > 30; this.x = x; this.z = z; const w = REACH + AHEAD, i0 = Math.floor((x - w) / CH), i1 = Math.floor((x + w) / CH), j0 = Math.floor((z - w) / CH), j1 = Math.floor((z + w) / CH);
      for (const [k, p] of this.live) if (hyp(p.cx - x, p.cz - z) > REACH + AHEAD + 14) { this.live.delete(k); p.m.visible = false; this.free.push(p); const q = this.queue.indexOf(p); if (q >= 0) this.queue.splice(q, 1); }
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const k = i * 1000 + j; if (this.live.has(k) || hyp((i + .5) * CH - x, (j + .5) * CH - z) > REACH + AHEAD) continue; const p = this.sow(i, j); this.live.set(k, p); this.queue.push(p); }
      for (const p of this.queue) p.d = hyp(p.cx - x, p.cz - z); this.queue.sort((a, b) => b.d - a.d); this.list = [...this.live.values()];
    }
    while (this.queue.length) { const p = this.queue[this.queue.length - 1]; if (this.grow(p, all && p.d < 60 ? 1e9 : p.d < REACH ? STEP * 2 : STEP)) this.queue.pop(); else break; if (!all || !this.queue.length || this.queue[this.queue.length - 1].d >= 60) break; }
  }
  /* far patches have simpler blades and fewer of them */
  look(at) {
    for (let i = 0; i < this.list.length; i++) { const p = this.list[i]; if (!p.done) continue; const ax = Math.abs(p.cx - at.x), az = Math.abs(p.cz - at.z), /* from the lens to the nearest and to the farthest corner of the square */ d = hyp(Math.max(0, ax - CH / 2), Math.max(0, az - CH / 2)), e = hyp(ax + CH / 2, az + CH / 2);
      /* the shader works the same out for each tuft (gfx.js): this is how many of them can be up at all */ const f = detailK.grass * (1 - .4 * p.city) * Math.max(.28, Math.min(1, 1.12 - d / 34)) * Math.min(1, Math.max(0, (REACH - d) / (REACH - FADE))), n = f > 0 ? Math.min(p.n, Math.ceil((p.n + 1) * (f + .07))) : 0, far = n > 0 && e > FINE - .8; p.m.count = far ? n : 0; p.m.visible = far; }
  }
  /* the fine ones: whatever stands within reach of the change, in front of the lens */
  turn(cam) {
    const at = cam.position, D = cam.getWorldDirection(this.dir), dl = hyp(D.x, D.z) || 1, fx = D.x / dl, fz = D.z / dl, R = FINE + OWN + 1.6, wide = Math.cos(Math.min(1.5, Math.atan(Math.tan(cam.fov * Math.PI / 360) * Math.max(1, cam.aspect)) + .30)), steep = Math.abs(D.y) > .8, l = this.lawn, M = l.instanceMatrix.array, C = l.instanceColor.array; let n = 0;
    for (let i = 0; i < this.list.length && n < LAWN; i++) {
      const p = this.list[i]; if (!p.done || Math.abs(p.cx - at.x) > R + CH / 2 || Math.abs(p.cz - at.z) > R + CH / 2) continue; const A = p.m.instanceMatrix.array, B = p.m.instanceColor.array, most = detailK.grass * (1 - .4 * p.city) + .07, end = Math.min(p.n, Math.ceil((p.n + 1) * most));
      for (let k = 0; k < end && n < LAWN; k++) { const o = k * 16, dx = A[o + 12] - at.x, dz = A[o + 14] - at.z, q = dx * dx + dz * dz; if (q > R * R) continue; if (q > 6 && !steep && dx * fx + dz * fz < wide * Math.sqrt(q)) continue; const t = n * 16; for (let j = 0; j < 16; j++) M[t + j] = A[o + j]; C[n * 3] = B[k * 3]; C[n * 3 + 1] = B[k * 3 + 1]; C[n * 3 + 2] = B[k * 3 + 2]; n++; }
    }
    l.count = n; l.visible = n > 0; if (n) for (const [a, w] of [[l.instanceMatrix, 16], [l.instanceColor, 3]]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * w); a.needsUpdate = true; }
  }
  /* the ground under some squares has changed */
  redo(x0, z0, x1, z1) { for (const [k, p] of [...this.live]) if (p.cx + CH / 2 > x0 && p.cx - CH / 2 < x1 && p.cz + CH / 2 > z0 && p.cz - CH / 2 < z1) { const i = this.queue.indexOf(p); if (i >= 0) this.queue.splice(i, 1); this.free.push(p); const q = this.sow(p.i, p.j); this.live.set(k, q); this.grow(q, 1e9); } this.list = [...this.live.values()]; }
}

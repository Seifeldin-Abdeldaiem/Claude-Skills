/* The ground as a sheet of 40 metre squares. Near squares have two points to the metre, far ones one point for two metres;
   each square wears a skirt so that no gap shows where two kinds meet. */
import * as THREE from 'three';
import { H, HN } from './lands.js';
import { detailK } from './speed.js';
import { hyp } from './mb.js';

const CH = 80, W = CH + 1, SKIRT = 1.4;
/* the same corners joined up coarsely or finely, shared by every square */
function joints(st) {
  const ix = [], e = W * W; for (let j = 0; j < CH; j += st) for (let i = 0; i < CH; i += st) { const q = j * W + i, d = st * W; ix.push(q, q + d, q + st, q + st, q + d, q + d + st); }
  /* skirt corners: north 0.., south, west, east */
  for (let i = 0; i < CH; i += st) { const n = i, s = CH * W + i, w = i * W, a = i * W + CH, N = e + i, S = e + W + i, Q = e + 2 * W + i, E = e + 3 * W + i; ix.push(n, n + st, N, n + st, N + st, N, s, S, s + st, s + st, S, S + st, w, Q, w + st * W, w + st * W, Q, Q + st, a, a + st * W, E, a + st * W, E + st, E); }
  return new THREE.BufferAttribute(new Uint16Array(ix), 1);
}
/* on a slope each little square is folded along its flatter diagonal, so that the lip of a cliff is a line and not a saw */
function folded(base, st, p) {
  const ix = base.array.slice(); let n = 0, o = 0; for (let j = 0; j < CH; j += st) for (let i = 0; i < CH; i += st, o += 6) { const q = j * W + i, d = st * W, a = p[q * 3 + 1], b = p[(q + st) * 3 + 1], c = p[(q + d) * 3 + 1], e = p[(q + d + st) * 3 + 1]; if (Math.abs(a - e) < Math.abs(b - c) - .04) { ix[o + 2] = q + d + st; ix[o + 3] = q; ix[o + 4] = q + d + st; ix[o + 5] = q + st; n++; } }
  return n > 12 ? new THREE.BufferAttribute(ix, 1) : base;
}
export class Turf {
  constructor(scene, shade, HG, mat) {
    this.scene = scene; const lv = [1, 2, 4].map(joints), nv = W * W + 4 * W, uv = new THREE.BufferAttribute(new Float32Array(nv * 2), 2); this.list = [];
    for (let cj = 0; cj < HN - 1; cj += CH) for (let ci = 0; ci < HN - 1; ci += CH) {
      const p = new Float32Array(nv * 3), nn = new Int16Array(nv * 4); let lo = 1e9, hi = -1e9;
      const put = (k, a, b, drop) => { const h = HG[b * HN + a], x0 = a ? a - 1 : a, x1 = a < HN - 1 ? a + 1 : a, z0 = b ? b - 1 : b, z1 = b < HN - 1 ? b + 1 : b, x2 = a > 1 ? a - 2 : 0, x3 = a < HN - 2 ? a + 2 : HN - 1, z2 = b > 1 ? b - 2 : 0, z3 = b < HN - 2 ? b + 2 : HN - 1, nx = .4 * (HG[b * HN + x0] - HG[b * HN + x1]) + .3 * (HG[b * HN + x2] - HG[b * HN + x3]), nz = .4 * (HG[z0 * HN + a] - HG[z1 * HN + a]) + .3 * (HG[z2 * HN + a] - HG[z3 * HN + a]), l = 32767 / Math.sqrt(nx * nx + 1 + nz * nz); p[k * 3] = a / 2 - H; p[k * 3 + 1] = h - drop; p[k * 3 + 2] = b / 2 - H; nn[k * 4] = nx * l; nn[k * 4 + 1] = l; nn[k * 4 + 2] = nz * l; if (h < lo) lo = h; if (h > hi) hi = h; };
      for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) put(j * W + i, ci + i, cj + j, 0); for (let i = 0; i < W; i++) { const e = W * W; put(e + i, ci + i, cj, SKIRT); put(e + W + i, ci + i, cj + CH, SKIRT); put(e + 2 * W + i, ci, cj + i, SKIRT); put(e + 3 * W + i, ci + CH, cj + i, SKIRT); }
      const P = new THREE.BufferAttribute(p, 3), Q = new THREE.BufferAttribute(nn, 4, true), c = new THREE.Vector3((ci + CH / 2) / 2 - H, (lo + hi) / 2, (cj + CH / 2) / 2 - H), r = Math.hypot(20, 20, (hi - lo) / 2 + SKIRT), geo = lv.map((ix, l) => { if (l < 2 && hi - lo > 1.2) ix = folded(ix, l + 1, p); const g = new THREE.BufferGeometry(); g.setAttribute('position', P); g.setAttribute('normal', Q); g.setAttribute('uv', uv); g.setIndex(ix); g.boundingSphere = new THREE.Sphere(c, r); return g; });
      const still = m => { m.matrixAutoUpdate = false; m.matrixWorldAutoUpdate = false; return m; }, m = still(new THREE.Mesh(geo[0], mat)), s = still(new THREE.Mesh(geo[hi - lo < .35 ? 2 : hi - lo < 1.6 ? 1 : 0], mat)); /* level ground hardly throws a shadow */ m.receiveShadow = true; m.castShadow = false; s.castShadow = true; if (hyp(c.x, c.z - 18) < 40) scene.add(m); shade.add(s); this.list.push({ m, geo, c, g: geo[0], deep: hi < -1.2 });
    }
  }
  look(at) { const k = detailK.v; for (const q of this.list) { const d = Math.max(0, Math.max(Math.abs(q.c.x - at.x), Math.abs(q.c.z - at.z)) - 20), g = q.geo[d < 16 * k ? 0 : d < 46 * k ? 1 : 2]; q.on = d < 145; if (q.on !== !!q.m.parent) q.on ? this.scene.add(q.m) : q.m.removeFromParent(); if (q.g !== g) { q.g = g; q.m.geometry = g; } } }
  /* the water mirrors a simpler sheet */
  mirrorOn() { for (const q of this.list) if (q.on !== false) q.m.geometry = q.geo[2]; }
  mirrorOff() { for (const q of this.list) if (q.on !== false) q.m.geometry = q.g; }
}

/* The ground as a sheet of 40 metre squares. Near squares have two points to the metre, far ones one point for two metres;
   each square wears a skirt so that no gap shows where two kinds meet. */
import * as THREE from 'three';
import { H, HN } from './lands.js';
import { detailK } from './speed.js';
import { hyp, smooth } from './mb.js';

const CH = 80, W = CH + 1, SKIRT = 1.4, EYE = new THREE.Frustum(), BALL = new THREE.Sphere(), MAT = new THREE.Matrix4();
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
/* a wall takes the light as a painter lays it on, in broad planes: which way it faces is asked over five metres, not from one point to the next, so its shade ends in a long line and not in teeth. The hills along the rim, only ever seen from far off, are asked over twice as much: their gullies drew a zigzag across every view */
function broad(HG, a, b, nx, nz) {
  const at = (i, j) => HG[Math.min(HN - 1, Math.max(0, b + j)) * HN + Math.min(HN - 1, Math.max(0, a + i))]; const far = smooth(64, 44, Math.min(a, b, HN - 1 - a, HN - 1 - b)), g = 1 + 1.4 * far; let u = 0, v = 0; for (let i = -2; i <= 2; i++) for (const e of [3, 5]) { const s = Math.round(i * 2 * g), d = Math.round(e * g), w = (5 - Math.abs(i) * 1.5) / d / 32; /* over 32: all the weights together, for both reaches */ u += w * (at(-d, s) - at(d, s)); v += w * (at(s, -d) - at(s, d)); }
  const m = Math.hypot(nx, nz), M = Math.hypot(u, v); if (M < .2) return [nx, nz]; const k = smooth(.5 - .2 * far, 1 - .4 * far, m) * smooth(.2, .6, M), q = Math.exp(Math.log(m) * .45 + Math.log(M) * .55) / M; return [nx + (u * q - nx) * k, nz + (v * q - nz) * k];
}
export class Turf {
  constructor(scene, shade, HG, mat) {
    this.scene = scene; const lv = [1, 2, 4].map(joints), nv = W * W + 4 * W, uv = new THREE.BufferAttribute(new Float32Array(nv * 2), 2); this.list = [];
    for (let cj = 0; cj < HN - 1; cj += CH) for (let ci = 0; ci < HN - 1; ci += CH) {
      const p = new Float32Array(nv * 3), nn = new Int16Array(nv * 4); let lo = 1e9, hi = -1e9;
      const put = (k, a, b, drop) => { const h = HG[b * HN + a], x0 = a ? a - 1 : a, x1 = a < HN - 1 ? a + 1 : a, z0 = b ? b - 1 : b, z1 = b < HN - 1 ? b + 1 : b, x2 = a > 1 ? a - 2 : 0, x3 = a < HN - 2 ? a + 2 : HN - 1, z2 = b > 1 ? b - 2 : 0, z3 = b < HN - 2 ? b + 2 : HN - 1, nx0 = .4 * (HG[b * HN + x0] - HG[b * HN + x1]) + .3 * (HG[b * HN + x2] - HG[b * HN + x3]), nz0 = .4 * (HG[z0 * HN + a] - HG[z1 * HN + a]) + .3 * (HG[z2 * HN + a] - HG[z3 * HN + a]), [nx, nz] = nx0 * nx0 + nz0 * nz0 > .09 ? broad(HG, a, b, nx0, nz0) : [nx0, nz0], l = 32767 / Math.sqrt(nx * nx + 1 + nz * nz); p[k * 3] = a / 2 - H; p[k * 3 + 1] = h - drop; p[k * 3 + 2] = b / 2 - H; nn[k * 4] = nx * l; nn[k * 4 + 1] = l; nn[k * 4 + 2] = nz * l; if (h < lo) lo = h; if (h > hi) hi = h; };
      for (let j = 0; j < W; j++) for (let i = 0; i < W; i++) put(j * W + i, ci + i, cj + j, 0); for (let i = 0; i < W; i++) { const e = W * W; put(e + i, ci + i, cj, SKIRT); put(e + W + i, ci + i, cj + CH, SKIRT); put(e + 2 * W + i, ci, cj + i, SKIRT); put(e + 3 * W + i, ci + CH, cj + i, SKIRT); }
      const P = new THREE.BufferAttribute(p, 3), Q = new THREE.BufferAttribute(nn, 4, true), c = new THREE.Vector3((ci + CH / 2) / 2 - H, (lo + hi) / 2, (cj + CH / 2) / 2 - H), r = Math.hypot(20, 20, (hi - lo) / 2 + SKIRT), geo = lv.map((ix, l) => { if (l < 2 && hi - lo > 1.2) ix = folded(ix, l + 1, p); const g = new THREE.BufferGeometry(); g.setAttribute('position', P); g.setAttribute('normal', Q); g.setAttribute('uv', uv); g.setIndex(ix); g.boundingSphere = new THREE.Sphere(c, r); return g; });
      const still = m => { m.matrixAutoUpdate = false; m.matrixWorldAutoUpdate = false; return m; }, m = still(new THREE.Mesh(geo[0], mat)), s = still(new THREE.Mesh(geo[hi - lo < .35 ? 2 : hi - lo < 1.6 ? 1 : 0], mat)); /* level ground hardly throws a shadow */ m.receiveShadow = true; m.castShadow = false; s.castShadow = true; if (hyp(c.x, c.z - 18) < 40) scene.add(m); shade.add(s); this.list.push({ m, geo, c, r, g: geo[0], deep: hi < -1.2 });
    }
    this.sheets(mat);
  }
  /* everything further off is one sheet: only its list of corners changes with what is in view */
  sheets(mat) {
    const L = this.list, ix = L[0].geo[2].index.array, on = [...new Set(ix)].sort((a, b) => a - b), at = new Map(on.map((v, i) => [v, i])), m = on.length, p = new Float32Array(L.length * m * 3), n = new Int16Array(L.length * m * 4);
    this.ix = Uint16Array.from(ix, v => at.get(v)); L.forEach((q, k) => { const P = q.geo[2].attributes.position.array, Q = q.geo[2].attributes.normal.array; q.k = k; on.forEach((v, i) => { const o = k * m + i; for (let j = 0; j < 3; j++) p[o * 3 + j] = P[v * 3 + j]; for (let j = 0; j < 4; j++) n[o * 4 + j] = Q[v * 4 + j]; }); });
    const A = new THREE.BufferAttribute(p, 3), B = new THREE.BufferAttribute(n, 4, true), C = new THREE.BufferAttribute(new Float32Array(L.length * m * 2), 2), most = Math.min(L.length, 81); this.m = m;
    const sheet = () => { const g = new THREE.BufferGeometry(); g.setAttribute('position', A); g.setAttribute('normal', B); g.setAttribute('uv', C); const I = new THREE.BufferAttribute(new Uint32Array(most * ix.length), 1); I.setUsage(THREE.DynamicDrawUsage); g.setIndex(I); g.setDrawRange(0, 0); const o = new THREE.Mesh(g, mat); o.frustumCulled = false; o.matrixAutoUpdate = o.matrixWorldAutoUpdate = false; o.receiveShadow = true; o.visible = false; o.renderOrder = 1.9; o.userData.has = new Int16Array(most).fill(-1); o.userData.n = 0; this.scene.add(o); return o; };
    this.far = sheet(); this.glass = sheet();
  }
  lay(o, cam, all) {
    const { has } = o.userData, E = this.ix, I = o.geometry.index; EYE.setFromProjectionMatrix(MAT.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); let n = 0, from = -1;
    for (let k = 0; k < this.list.length && n < has.length; k++) { const q = this.list[k]; if (!q.on || !(all || q.g === q.geo[2])) continue; BALL.center.copy(q.c); BALL.radius = q.r + 4; if (!EYE.intersectsSphere(BALL)) continue; if (has[n] !== k) { has[n] = k; if (from < 0) from = n; const a = n * E.length, b = k * this.m; for (let i = 0; i < E.length; i++) I.array[a + i] = E[i] + b; } n++; }
    if (from >= 0) { I.addUpdateRange(from * E.length, (n - from) * E.length); I.needsUpdate = true; } if (n !== o.userData.n) { o.userData.n = n; o.geometry.setDrawRange(0, n * E.length); }
    return n > 0;
  }
  look(at) { const k = detailK.v; for (const q of this.list) { const d = Math.max(0, Math.max(Math.abs(q.c.x - at.x), Math.abs(q.c.z - at.z)) - 20), g = q.geo[d < 16 * k ? 0 : d < 46 * k ? 1 : 2]; q.on = d < 145; q.g = g; const own = q.on && g !== q.geo[2]; /* the ground is the dearest thing to paint, and houses, trees and grass hide most of it: it comes after them, the near before the far */ q.m.renderOrder = 1.6 + d * .001; if (own !== !!q.m.parent) own ? this.scene.add(q.m) : q.m.removeFromParent(); if (own && q.m.geometry !== g) q.m.geometry = g; } }
  turn(cam) { cam.updateMatrixWorld(); this.far.visible = this.lay(this.far, cam, false); }
  /* the water mirrors a simpler sheet */
  mirrorOn(cam) { this.was = this.far.visible; this.far.visible = false; for (const q of this.list) q.m.visible = false; this.glass.visible = this.lay(this.glass, cam, true); }
  mirrorOff() { this.glass.visible = false; this.far.visible = this.was; for (const q of this.list) q.m.visible = true; }
}

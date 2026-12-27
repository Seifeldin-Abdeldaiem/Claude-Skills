/* Everything that stands still on the island, drawn with as few calls as possible.
   Each kind of thing (a tree, a house, a kerb stone) has a few lanes: close and see-through, close, middle, far, mirrored, and shadow.
   When the camera has moved a little, one quick sweep decides which thing goes into which lane. Nothing is drawn that cannot be seen,
   and each single tree has its own level of detail. Shadows of things that stand still are kept in a picture of their own and only
   drawn again when the player has walked on; people and animals are added on top. */
import * as THREE from 'three';
import { lods, link, melt, melts, CROWDS, detailK } from './speed.js';
import { U } from './gfx.js';
import { hyp } from './mb.js';
import { ahead } from './ahead.js';
import { aim, hidden, cover, uncover } from './cover.js';
import { eaves, uneaves } from './eaves.js';

const CELL = 16, NONE = 1e9;
/* metres to the first and to the second lighter copy, through a lens of 1 */
const NEAR = 20, MID = 44;
/* leaves for far off: every other card, drawn larger */
const thin = new WeakMap();
function fewer(geo, every, grow) {
  let g = thin.get(geo)?.[every]; if (g) return g; const P = geo.attributes.position, n = P.count / 4; if (n < 40 || geo.index.count !== n * 6) return geo;
  const m = Math.ceil(n / every); g = new THREE.BufferGeometry();
  for (const [k, a] of Object.entries(geo.attributes)) { const w = a.itemSize, to = new Float32Array(m * 4 * w); for (let q = 0; q < m; q++) to.set(a.array.subarray(q * every * 4 * w, (q * every * 4 + 4) * w), q * 4 * w); g.setAttribute(k, new THREE.BufferAttribute(to, w)); }
  const p = g.attributes.position.array; for (let q = 0; q < m; q++) for (let c = 0; c < 3; c++) { let s = 0; for (let v = 0; v < 4; v++) s += p[(q * 4 + v) * 3 + c]; s /= 4; for (let v = 0; v < 4; v++) p[(q * 4 + v) * 3 + c] = s + (p[(q * 4 + v) * 3 + c] - s) * grow; }
  const ix = new Uint16Array(m * 6); for (let q = 0; q < m; q++) ix.set([q * 4, q * 4 + 1, q * 4 + 2, q * 4, q * 4 + 2, q * 4 + 3], q * 6); g.setIndex(new THREE.BufferAttribute(ix, 1)); g.boundingSphere = geo.boundingSphere; const l = thin.get(geo) || {}; l[every] = g; thin.set(geo, l);
  /* the cards that stay grow, the others shrink away into their own middle */ const to = new Float32Array(P.count * 3), from = new Uint32Array(P.count); for (let q = 0; q < n; q++) for (let v = 0; v < 4; v++) { const i = q * 4 + v, stay = q % every === 0; from[i] = stay ? q / every * 4 + v : 0; for (let c = 0; c < 3; c++) { let s = 0; for (let u = 0; u < 4; u++) s += P.array[(q * 4 + u) * 3 + c]; to[i * 3 + c] = stay ? p[(q / every * 4 + v) * 3 + c] : s / 4; } } link(geo, g, to, null); return g;
}
export const copies = (geo, leaf) => leaf && (geo.index.count < 600 || fewer(geo, 2, 1.36) !== geo) ? (l => [...l, fewer(l[1], 2, 1.30)])([geo, fewer(geo, 2, 1.36)]) : lods(geo);
/* parts that wear the same coat are sewn together, so that they are drawn in one go */
const sewn = new WeakMap();
function sew(a, b) {
  let g = sewn.get(a)?.get(b); if (g) return g; const n = a.attributes.position.count, A = a.index.array, B = b.index.array; g = new THREE.BufferGeometry();
  for (const k in a.attributes) { const p = a.attributes[k], q = b.attributes[k], to = new p.array.constructor(p.array.length + q.array.length); to.set(p.array); to.set(q.array, p.array.length); g.setAttribute(k, new THREE.BufferAttribute(to, p.itemSize, p.normalized)); }
  const ix = new (n + b.attributes.position.count > 65535 ? Uint32Array : Uint16Array)(A.length + B.length); ix.set(A); for (let i = 0; i < B.length; i++) ix[A.length + i] = B[i] + n; g.setIndex(new THREE.BufferAttribute(ix, 1)); g.boundingSphere = a.boundingSphere;
  if (!sewn.has(a)) sewn.set(a, new Map()); sewn.get(a).set(b, g); return g;
}
const alike = (a, b) => { const p = a.attributes, q = b.attributes, k = Object.keys(p); return !!a.index && !!b.index && k.length === Object.keys(q).length && k.every(n => q[n] && !p[n].isInterleavedBufferAttribute && !q[n].isInterleavedBufferAttribute && p[n].itemSize === q[n].itemSize && p[n].normalized === q[n].normalized && p[n].array.constructor === q[n].array.constructor && p[n].array.length === p[n].count * p[n].itemSize && q[n].array.length === q[n].count * q[n].itemSize); };
const one = parts => { const o = []; for (const [g, m] of parts) { const e = o.find(q => q[1] === m && alike(q[0], g)); if (e) e[0] = sew(e[0], g); else o.push([g, m]); } return o; };
/* from afar nobody sees the few twigs inside a bush */
const crown = parts => parts.some(q => q[1].alphaTest > 0) ? parts.filter(q => q[1].alphaTest > 0 || q[0].index.count > 108) : parts;
/* [where it melts, how big it is, how far it is seen]: one for the whole lane */
const said = (g, T, R, far) => { g.setAttribute('aLod', new THREE.InstancedBufferAttribute(new Float32Array([T, R, far, 0]), 4, false, 1e6)); return g; };
const shell = geo => { const g = new THREE.BufferGeometry(); for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]); g.setIndex(geo.index); g.boundingSphere = geo.boundingSphere; return g; };

/* no lane ever holds more than can stand within sight */
const MOST = 2600;
/* one list of things that share a model, a level of detail and a material */
class Lane {
  constructor(parent, parts, cap, o) {
    cap = Math.min(cap, MOST);
    this.ids = new Int32Array(cap).fill(-1); this.n = 0; this.was = 0; this.from = NONE; this.on = false;
    this.im = new THREE.InstancedBufferAttribute(new Float32Array(cap * 16), 16); this.im.setUsage(THREE.DynamicDrawUsage);
    this.ic = o.color ? new THREE.InstancedBufferAttribute(new Float32Array(cap * 3).fill(1), 3) : null; this.ic?.setUsage(THREE.DynamicDrawUsage);
    this.meshes = parts.map(([geo, mat]) => { const m = new THREE.InstancedMesh(o.lod ? said(shell(geo), ...o.lod) : shell(geo), mat, 1); m.instanceMatrix = this.im; m.instanceColor = this.ic; m.count = 0; m.visible = false; m.frustumCulled = false; m.matrixAutoUpdate = false; m.castShadow = !!o.cast; m.receiveShadow = !o.cast; m.layers.set(o.layer || 0); m.renderOrder = (o.order || 0) + (mat.alphaTest > 0 ? .5 : 0); parent.add(m); return m; });
  }
  push(i) { const n = this.n; if (n >= this.ids.length) return; this.n++; if (this.ids[n] !== i) { if (n < this.from) this.from = n; this.ids[n] = i; } }
  end(M, C) {
    const n = this.n; if (this.from < n) { const a = this.from, im = this.im.array; for (let k = a; k < n; k++) { const s = this.ids[k] * 16, t = k * 16; for (let j = 0; j < 16; j++) im[t + j] = M[s + j]; } this.im.addUpdateRange(a * 16, (n - a) * 16); this.im.needsUpdate = true;
      if (this.ic) { const ic = this.ic.array; for (let k = a; k < n; k++) { const s = this.ids[k] * 3, t = k * 3; ic[t] = C[s]; ic[t + 1] = C[s + 1]; ic[t + 2] = C[s + 2]; } this.ic.addUpdateRange(a * 3, (n - a) * 3); this.ic.needsUpdate = true; } }
    this.from = NONE; if (n !== this.was) { this.was = n; for (const m of this.meshes) { m.count = n; m.visible = n > 0; } }
  }
}

const F = new Float64Array(24), PM = new THREE.Matrix4();
/* the six sides of what a camera sees. For the mirror the last one means nothing. */
function planes(cam) { const e = PM.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).elements; let k = 0; for (const [r, s] of [[0, 1], [0, -1], [1, 1], [1, -1], [2, 1], [2, -1]]) { const a = e[3] + s * e[r], b = e[7] + s * e[4 + r], c = e[11] + s * e[8 + r], d = e[15] + s * e[12 + r], l = Math.hypot(a, b, c) || 1; F[k++] = a / l; F[k++] = b / l; F[k++] = c / l; F[k++] = d / l; } }

export class Herd {
  /* list: handles { name, m, color }, kinds: name -> { meshes: [[geo, mat]...], o: { cast, far, vary, mirror } } */
  constructor(scene, shade, list, kinds, swap, wetAt) {
    const n = this.count = list.length, v = new THREE.Vector3(); this.scene = scene; this.lanes = []; this.kinds = []; const at = new Map(), names = [...new Set(list.map(h => h.name))].sort(), num = new Map(), tally = {}, stem = s => s.replace(/\d+$/, '');
    for (const h of list) { tally[h.name] = (tally[h.name] || 0) + 1; }
    const total = {}; for (const k of names) if (kinds[k].o.vary) total[stem(k)] = (total[stem(k)] || 0) + tally[k];
    const lane = (key, parent, parts, cap, o) => { let l = at.get(key); if (!l) { l = new Lane(parent, parts, cap, o); for (const m of l.meshes) m.name = key; l.set = o.set; at.set(key, l); this.lanes.push(l); } return l; };
    for (const k of names) {
      const { meshes, o } = kinds[k], vary = !!o.vary, st = vary ? stem(k) : k, first = vary ? kinds[st + '0'] ? st + '0' : k : k, cap = tally[k], all = vary ? total[st] : cap, leafy = m => m.alphaTest > 0, L = meshes.map(([g, m]) => copies(g, leafy(m))), Z = kinds[first].meshes.map(([g, m]) => copies(g, leafy(m))), color = o.tinted || list.some(h => h.name === k && h.color), far = m => swap.get(m) || m;
      const tri = q => L.reduce((s, l) => s + l[q].index.count / 3, 0), T = [tri(0), tri(1), tri(2)], few = Math.min(cap, cap > 300 ? 60 : cap > 100 ? 40 : 20), least = cap < 4 ? 1500 : 5000 /* of a thing that stands only once or twice just one copy is ever drawn, so that a light one costs no extra call */, same1 = L.every(l => l[1] === l[0]) || (!vary && (T[0] - T[1]) * few < least), same2 = !vary && (L.every(l => l[2] === l[1]) && !(same1 && cap < 4) || ((same1 && cap < 4 ? T[0] : T[1]) - T[2]) * few < least), heavy = T[0] > 14000, main = scene;
      const sph = new THREE.Sphere(); meshes.forEach(([g], i) => { g.boundingSphere || g.computeBoundingSphere(); i ? sph.union(g.boundingSphere) : sph.copy(g.boundingSphere); }); const farAt = o.far || Math.min(142, 56 + sph.radius * 95), q1 = heavy ? .74 : /^(flower|herb|heap)/.test(k) ? .62 : 1, q2 = heavy ? .84 : 1;
      /* houses are built anew for each distance and cannot melt: they change so far off that it is a dot or two */ const soft1 = L.every(l => melts(l[0], l[1])), soft2 = L.every(l => melts(l[1], l[2])), T1 = NEAR * q1 * (soft1 ? 1 : 2.6), T2 = Math.max(T1 + 8, MID * q2 * (soft2 ? 1 : 1.9)), last = L.every(l => !l[3] || melts(l[2], l[3])), T3 = Math.max(T2 + 8, last ? 85 : 110);
      const few3 = L.reduce((s, l) => s + (l[3] || l[2]).index.count / 3, 0), same3 = (T[2] - few3) * few < least, rank = [0, same1 ? 0 : 1, same2 ? same1 ? 0 : 1 : 2]; rank[3] = same3 ? rank[2] : 3; const at4 = [T1, T2, T3];
      /* one lane for every level that is worth it; each melts into the one that takes over from it */
      const tier = (v, mat, key) => { let w = v; while (w < 3 && rank[w + 1] === rank[v]) w++; const lod = [w < 3 ? at4[w] : 0, sph.radius, farAt]; return lane(key, main, one(meshes.map(([, m], i) => [melt(L[i][v] || L[i][2], w < 3 ? L[i][w + 1] || L[i][2] : L[i][v] || L[i][2]), mat(m)])), cap, { color, layer: 1, order: v - 5, set: 0, lod }); };
      const near = meshes.some(([, m]) => swap.has(m)) ? tier(0, m => m, k + '|cut') : null, tiers = [0, 1, 2, 3].map(v => rank[v] === v ? tier(v, far, k + '|' + v) : null), [a, b, c, far3] = rank.map(v => tiers[v]);
      const mirror = o.mirror === false ? null : lane(st + '|m', main, crown(one(Z.map((l, i) => [l[3] || l[2], far(meshes[i][1])]))), all, { color, layer: 2, order: -3, set: 1 }), cast = o.cast === false ? null : lane(st + '|s', shade, Z.map((l, i) => [l[3] || l[2], meshes[i][1]]), all, { cast: true, set: 2 });
      num.set(k, this.kinds.length); this.kinds.push({ name: k, near: near || a, a, b, c, e: far3, mirror, cast, far: farAt, sph, T1, T2, T3 });
    }
    /* sort everything into squares of ground */
    const box = h => { const e = h.m.elements; return Math.floor(e[12] / CELL) * 1000 + Math.floor(e[14] / CELL); }; list.forEach(h => h.sq = box(h)); const L = list.slice().sort((a, b) => a.sq - b.sq || num.get(a.name) - num.get(b.name));
    const M = this.M = new Float32Array(n * 16), C = this.C = new Float32Array(n * 3).fill(1); this.x = new Float32Array(n); this.y = new Float32Array(n); this.z = new Float32Array(n); this.r = new Float32Array(n); this.k = new Uint16Array(n); this.off = new Uint8Array(n); this.lod = new Uint8Array(n); this.wet = new Float32Array(n); this.g = new Float32Array(n); this.top = new Float32Array(n); this.cells = []; let cell = null;
    L.forEach((h, i) => { h.herd = this; h.i = i; M.set(h.m.elements, i * 16); if (h.color) C.set(h.color, i * 3); const k = this.k[i] = num.get(h.name), s = this.kinds[k].sph; v.copy(s.center).applyMatrix4(h.m); this.x[i] = v.x; this.y[i] = v.y; this.z[i] = v.z; const r = this.r[i] = s.radius * h.m.getMaxScaleOnAxis(); this.g[i] = s.radius * Math.hypot(h.m.elements[4], h.m.elements[5], h.m.elements[6]); this.wet[i] = wetAt(v.x, v.z); this.top[i] = Math.max(.5, v.y + r);
      if (!cell || cell.sq !== h.sq) this.cells.push(cell = { sq: h.sq, x: (Math.floor(h.m.elements[12] / CELL) + .5) * CELL, z: (Math.floor(h.m.elements[14] / CELL) + .5) * CELL, y0: 1e9, y1: -1e9, a: i, b: i, grow: 0, y: 0, r: 0 }); cell.b = i + 1; cell.y0 = Math.min(cell.y0, v.y - r); cell.y1 = Math.max(cell.y1, v.y + r); cell.grow = Math.max(cell.grow, Math.abs(v.x - cell.x) + r - CELL / 2, Math.abs(v.z - cell.z) + r - CELL / 2); });
    for (const c of this.cells) { const e = CELL / 2 + Math.max(0, c.grow); c.y = (c.y0 + c.y1) / 2; c.r = Math.hypot(e, e, (c.y1 - c.y0) / 2); c.d = 0; }
    this.covers = new Map(); this.eaves = new Map(); L.forEach((h, i) => { const { cores: c, roofs } = kinds[h.name].meshes[0][0].userData; if (roofs) this.eaves.set(i, roofs.flatMap(q => eaves(q, h.m))); if (c) { this.covers.set(i, c.map(q => cover(q, h.m, scene)).filter(Boolean)); this.eaves.set(i, eaves(c, h.m)); } });
    this.byD = this.cells; this.hub = 1e9; this.sets = [0, 1, 2].map(s => this.lanes.filter(l => l.set === s));
  }
  show(i, on) { const v = on ? 0 : 1; if (this.off[i] === v) return; this.off[i] = v; for (const c of this.covers.get(i) || []) c.on = !!on; for (const c of this.eaves.get(i) || []) c.on = !!on; this.dirty = this.castDirty = true; }
  /* recolour one thing, for instance a street lamp that has gone out. Its kind must be `tinted`. */
  tint(i, r, g, b) { this.C[i * 3] = r; this.C[i * 3 + 1] = g; this.C[i * 3 + 2] = b; for (const l of this.lanes) if (l.ic) l.ids.fill(-1); this.dirty = this.castDirty = true; }
  open(s) { for (const l of this.sets[s]) l.n = 0; }
  close(s) { for (const l of this.sets[s]) l.end(this.M, this.C); }
  /* what the camera sees, near things first so that they hide the rest */
  look(cam, hero) {
    planes(cam); const p = cam.position, cx = p.x, cy = p.y, cz = p.z, { x, y, z, r, k, off, lod, kinds } = this, { M, g: big } = this, Y = detailK.v * detailK.lens, FAR = detailK.far, hx = hero.x - cx, hy = hero.y - cy, hz = hero.z - cz, hq = hx * hx + hy * hy + hz * hz || 1; this.open(0); this.seen = 0;
    /* only squares within reach are looked at; the list changes when the camera enters another square */
    const hub = Math.floor(cx / CELL) * 1000 + Math.floor(cz / CELL); if (hub !== this.hub) { this.hub = hub; this.byD = this.cells.filter(c => (c.x - cx) * (c.x - cx) + (c.z - cz) * (c.z - cz) < 32400); }
    for (const c of this.byD) c.d = Math.round((hyp(c.x - cx, c.z - cz)) / 9); this.byD.sort((a, b) => a.d - b.d || a.a - b.a);
    for (const c of this.byD) { if (c.d * 9 > 165) break; const ddx = c.x - cx, ddy = c.y - cy, ddz = c.z - cz, dc = Math.sqrt(ddx * ddx + ddy * ddy + ddz * ddz), pc = .8 + dc * .05 + c.r; let whole = true, out = false; for (let q = 0; q < 20; q += 4) { const s = F[q] * c.x + F[q + 1] * c.y + F[q + 2] * c.z + F[q + 3]; if (s < -pc) { out = true; break; } if (s < pc) whole = false; } if (out || (dc > 20 && hidden(c.x, c.y, c.z, c.r))) continue;
      for (let i = c.a; i < c.b; i++) { if (off[i]) continue; const K = kinds[k[i]], dx = x[i] - cx, dy = y[i] - cy, dz = z[i] - cz, d0 = Math.sqrt(dx * dx + dy * dy + dz * dz), R = r[i]; if (d0 - R > K.far * FAR) continue;
        if (!whole) { const pad = -(R + .8 + d0 * .05); if (F[0] * x[i] + F[1] * y[i] + F[2] * z[i] + F[3] < pad || F[4] * x[i] + F[5] * y[i] + F[6] * z[i] + F[7] < pad || F[8] * x[i] + F[9] * y[i] + F[10] * z[i] + F[11] < pad || F[12] * x[i] + F[13] * y[i] + F[14] * z[i] + F[15] < pad) continue; }
        if (d0 > 12 && hidden(x[i], y[i], z[i], R)) continue;
        this.seen++; /* the same measure as in the shader: from the lens to the foot, less the size */ const o = i * 16, ex = M[o + 12] - cx, ey = M[o + 13] - cy, ez = M[o + 14] - cz, t1 = K.T1 * Y, t2 = K.T2 * Y, d = Math.sqrt(ex * ex + ey * ey + ez * ez) - big[i]; let g = lod[i]; if (g === 0) { if (d > t1 + 1.2) g = d > t2 ? 2 : 1; } else if (g === 1) { if (d < t1 - 1.2) g = 0; else if (d > t2 + 1.2) g = 2; } else if (d < t2 - 1.2) g = d < t1 ? 0 : 1; lod[i] = g;
        if (d < 30 && K.near !== K.a) { const t = Math.max(0, Math.min(1, (dx * hx + dy * hy + dz * hz) / hq)); const ax = dx - hx * t, ay = dy - hy * t, az = dz - hz * t, e = R + 3; if (ax * ax + ay * ay + az * az < e * e) { K.near.push(i); continue; } }
        (g === 0 ? K.a : g === 1 ? K.b : d < K.T3 * Y ? K.c : K.e).push(i); } }
    this.close(0);
  }
  /* what shows up in the water: only things whose mirror image can fall on some */
  mirror(cam, real) {
    planes(cam); const cx = real.x, cz = real.z, h = Math.max(.5, real.y), { x, y, z, r, k, off, kinds, wet, top } = this; this.open(1);
    for (const c of this.byD) { const dc = hyp(c.x - cx, c.z - cz); if (dc > 100) continue; const pc = 1 + dc * .05 + c.r; let out = false; for (let q = 0; q < 16; q += 4) if (F[q] * c.x + F[q + 1] * c.y + F[q + 2] * c.z + F[q + 3] < -pc) { out = true; break; } if (out) continue;
      for (let i = c.a; i < c.b; i++) { const K = kinds[k[i]]; if (!K.mirror || off[i]) continue; const d = hyp(x[i] - cx, z[i] - cz); if (d > 88 || wet[i] > d * top[i] / (h + top[i]) + 2.5) continue; const pad = -(r[i] + 1 + d * .05); if (F[0] * x[i] + F[1] * y[i] + F[2] * z[i] + F[3] < pad || F[4] * x[i] + F[5] * y[i] + F[6] * z[i] + F[7] < pad || F[8] * x[i] + F[9] * y[i] + F[10] * z[i] + F[11] < pad || F[12] * x[i] + F[13] * y[i] + F[14] * z[i] + F[15] < pad) continue; K.mirror.push(i); } }
    this.close(1);
  }
  /* what can throw a shadow into the square around the player */
  cast(X, Y, at, half) {
    const { x, y, z, r, k, off, kinds } = this; this.open(2); const a0 = at.dot(X), b0 = at.dot(Y);
    for (const c of this.cells) { if (Math.abs(c.x * X.x + c.y * X.y + c.z * X.z - a0) > half + c.r || Math.abs(c.x * Y.x + c.y * Y.y + c.z * Y.z - b0) > half + c.r) continue; for (let i = c.a; i < c.b; i++) { const K = kinds[k[i]]; if (!K.cast || off[i]) continue; const e = half + r[i]; if (Math.abs(x[i] * X.x + y[i] * X.y + z[i] * X.z - a0) > e || Math.abs(x[i] * Y.x + y[i] * Y.y + z[i] * Y.z - b0) > e) continue; K.cast.push(i); } }
    this.close(2); this.castDirty = false;
  }
  dispose() { for (const l of this.covers.values()) uncover(l); for (const l of this.eaves.values()) uneaves(l); for (const l of this.lanes) for (const m of l.meshes) { m.removeFromParent(); m.geometry.dispose(); m.dispose(); } }
}

/* single models that are far off lie together in one mesh, already set down in the world; only its list of corners changes */
class Afar {
  constructor(scene, mat) {
    this.cap = 130000; this.n = 0; this.has = []; this.count = 0; const g = this.g = new THREE.BufferGeometry(); for (const [k, w] of [['position', 3], ['normal', 3], ['uv', 2], ['color', 3], ['aux', 4]]) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(this.cap * w), w));
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(260000), 1)); g.index.setUsage(THREE.DynamicDrawUsage); g.setDrawRange(0, 0); const o = this.m = new THREE.Mesh(g, mat); o.frustumCulled = false; o.matrixAutoUpdate = false; o.receiveShadow = true; o.visible = false; scene.add(o);
  }
  /* both the far copy and the one for the horizon */
  add(e) { const l = e.l0; e.ix = this.lay(e, l[2]); e.ix3 = e.ix && l[3] && l[3] !== l[2] ? this.lay(e, l[3]) : e.ix; }
  lay(e, g) {
    const A = g.attributes, n = A.position.count, at = this.n, E = e.o.matrixWorld, N = new THREE.Matrix3().getNormalMatrix(E), v = new THREE.Vector3(); if (!e.o.isMesh || e.o.isInstancedMesh || !e.o.receiveShadow || e.o.renderOrder || !g.index || !A.aux || !A.color || !A.uv || E.determinant() < 0 || at + n > this.cap) return null;
    for (const k in this.g.attributes) { const to = this.g.attributes[k], from = A[k], w = to.itemSize; for (let i = 0; i < n; i++) { if (w === 3 && k !== 'color') { v.fromBufferAttribute(from, i); k === 'normal' ? v.applyMatrix3(N).normalize() : v.applyMatrix4(E); to.setXYZ(at + i, v.x, v.y, v.z); } else for (let c = 0; c < w; c++) to.setComponent(at + i, c, from.getComponent(i, c)); } to.addUpdateRange(at * w, n * w); to.needsUpdate = true; }
    this.n += n; return Uint32Array.from(g.index.array, i => i + at);
  }
  begin() { this.c = this.k = 0; this.from = -1; }
  /* true: it is drawn here */
  take(ix) { const n = ix.length, I = this.g.index.array; if (this.c + n > I.length) return false; if (this.from < 0 && this.has[this.k] !== ix) this.from = this.c; if (this.from >= 0) { this.has[this.k] = ix; I.set(ix, this.c); } this.k++; this.c += n; return true; }
  end() { if (this.from >= 0 && this.c > this.from) { this.g.index.addUpdateRange(this.from, this.c - this.from); this.g.index.needsUpdate = true; } if (this.count !== this.c) { this.count = this.c; this.g.setDrawRange(0, this.c); this.m.visible = this.c > 0; } this.has.length = this.k; }
}

const light = g => g.attributes.aux && g.index && g.index.count > 780;
const PAD = 5, HALF = 36, SLEEP = 215, D3 = new THREE.Vector3();
export class Stage {
  constructor(scene, gfx, moon, dir, swap, wetAt) {
    this.scene = scene; this.gfx = gfx; this.cam = gfx.cam; this.moon = moon; this.swap = swap; this.wetAt = wetAt; this.herds = []; this.parts = []; this.asleep = []; this.near = { x: 0, z: 18 }; this.lx = this.lz = 0; this.grass = []; this.one = []; this.t = 0; this.spun = new THREE.Vector3(); this.at = new THREE.Vector3(1e6, 0, 0); this.fov = 0; this.mAt = new THREE.Vector3(1e6, 0, 0); this.mSpun = new THREE.Vector3();
    /* still things throw their shadows from here */
    this.shade = new THREE.Group(); this.stale = true; this.n = dir.clone().normalize(); this.X = new THREE.Vector3(0, 1, 0).cross(this.n).normalize(); this.Y = new THREE.Vector3().crossVectors(this.n, this.X); this.half = HALF; this.a = this.b = 1e9; this.spot = new THREE.Vector3(); /* the place, and the way of the light, that the picture in use or in the making belongs to */ this.fill = new THREE.Vector3(1e6, 0, 0); this.way = this.n.clone(); this.hurry = true;
  }
  add(list, kinds) { const h = new Herd(this.scene, this.shade, list, kinds, this.swap, this.wetAt); this.herds.push(h); this.stale = this.dirty = true; return h; }
  drop(h) { h.dispose(); this.herds.splice(this.herds.indexOf(h), 1); this.stale = this.dirty = true; }
  /* single models that never move: a lighter copy when far off, and a stand-in that throws the shadow */
  still(o) {
    o.updateMatrixWorld(true); o.matrixAutoUpdate = false; if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere(); const c = o.geometry.boundingSphere.center.clone().applyMatrix4(o.matrixWorld);
    /* what stands far from where the game begins sleeps outside the scene until somebody comes near */
    if (hyp(c.x - this.near.x, c.z - this.near.z) - o.geometry.boundingSphere.radius > SLEEP) { this.asleep.push({ o, c, par: o.parent, on: o.visible }); o.removeFromParent(); /* its light copies are worked out behind the title, not on the step that wakes it */ if (light(o.geometry)) ahead(() => lods(o.geometry), c.x, c.z); return o; } return this.wake(o);
  }
  rouse(at, all) { const L = this.asleep; for (let i = L.length - 1; i >= 0; i--) { const q = L[i]; if (hyp(q.c.x - at.x, q.c.z - at.z) - q.o.geometry.boundingSphere.radius > SLEEP) continue; L[i] = L[L.length - 1]; L.pop(); q.par?.add(q.o); q.o.visible = q.on; this.wake(q.o); this.stale = true; if (!all) return; } }
  wake(o) {
    o.updateMatrixWorld(true); o.matrixAutoUpdate = false; const cast = o.castShadow; o.castShadow = false; const g = o.geometry; if (!g.boundingSphere) g.computeBoundingSphere(); const l0 = light(g) ? lods(g) : [g, g, g, g], r0 = Math.min(g.boundingSphere.radius, 17), l3 = l0[3] || l0[2], far0 = g.boundingSphere.radius < 2 ? 100 : 190, near0 = o.matrixAutoUpdate || !g.attributes.position || g.isInstancedBufferGeometry ? null : 1, T1 = NEAR * (melts(l0[0], l0[1]) ? 1 : 2.6), T2 = Math.max(T1 + 8, MID * (melts(l0[1], l0[2]) ? 1 : 1.9)),
      /* what stands alone melts the same way */ l = near0 && g.index ? [[l0[0], l0[1], T1], [l0[1], l0[2], T2], [l0[2], l0[2], 0], [l3, l3, 0]].map(([p, q, T]) => said(shell(melt(p, q)), p === q ? 0 : T, r0, far0)) : l0, c = g.boundingSphere.center.clone().applyMatrix4(o.matrixWorld), foot = new THREE.Vector3().setFromMatrixPosition(o.matrixWorld), e = { o, l, l0, c, foot, T1, T2, r0, far0, par: o.parent, on: o.visible, r: g.boundingSphere.radius, mat: o.material, plain: this.swap.get(o.material), s: null };
    if (cast) { const s = e.s = new THREE.Mesh(l3, o.material); s.matrixAutoUpdate = false; s.matrix.copy(o.matrixWorld); s.matrixWorld.copy(o.matrixWorld); s.castShadow = true; s.userData.at = c; s.userData.r = g.boundingSphere.radius * o.matrixWorld.getMaxScaleOnAxis(); this.shade.add(s); } if (e.plain) { this.afar ??= new Afar(this.scene, e.plain); if (this.afar.m.material === e.plain) this.afar.add(e); } this.one.push(e); return o;
  }
  /* grass stays in patches; far patches have simpler blades and fewer of them */
  blades(o) { const g = o.geometry; this.grass.push({ o, c: o.boundingSphere.center, n: o.count, l: [g, ...g.userData.blades] }); o.matrixAutoUpdate = false; o.renderOrder = 1; }
  show(o, on) { const e = this.one.find(q => q.o === o) || this.asleep.find(q => q.o === o); if ((e ? e.on : o.visible) === on) return; o.visible = on; if (e) e.on = on; if (e?.s) e.s.visible = on; this.stale = this.dirty = true; }
  update(at, hero, dt, all) {
    const cam = this.cam; cam.getWorldDirection(D3); U.uLodK.value = detailK.v * detailK.lens; U.uFarK.value = detailK.far; U.uTuft.value = detailK.grass; for (const h of this.herds) if (h.dirty) { h.dirty = false; this.dirty = true; } if (this.herds.some(h => h.castDirty)) this.stale = true; this.t -= dt;
    if (!all && !this.dirty && !(this.due && this.t <= 0) && this.fov === cam.projectionMatrix.elements[5] && this.at.distanceToSquared(at) < .36 && this.spun.dot(D3) > .9993) return; this.dirty = false; this.fov = cam.projectionMatrix.elements[5]; this.at.copy(at); this.spun.copy(D3); aim(at.x, at.y, at.z, hero.x, hero.y, hero.z, this.scene); for (const h of this.herds) h.look(cam, hero); for (const p of this.parts) p.turn?.(cam); if (this.t > 0 && !all) { this.due = true; return; } this.due = false; this.t = .15; const k = detailK.v * detailK.lens, jump = hyp(at.x - this.lx, at.z - this.lz) > 30; this.lx = at.x; this.lz = at.z; this.rouse(at, all || jump);
    for (const p of this.parts) { p.look(at); p.turn?.(cam); }
    this.afar?.begin(); for (const e of this.one) { const d = Math.hypot(e.foot.x - at.x, e.foot.y - at.y, e.foot.z - at.z) - e.r0, v = e.on && d - e.r < e.far0 * detailK.far && !(d > 12 && hidden(e.c.x, e.c.y, e.c.z, e.r)); if (e.o.visible !== v) e.o.visible = v; if (!v !== !e.o.parent) v ? e.par.add(e.o) : e.o.removeFromParent(); if (!v) continue; const g = d < e.T1 * k ? e.l[0] : d < e.T2 * k ? e.l[1] : d < 95 ? e.l[2] : e.l[3] || e.l[2]; if (e.o.geometry !== g) e.o.geometry = g; e.now = g; if (e.plain) { const m = d < 26 && this.between(e.c, at, hero) < e.r + 4 ? e.mat : e.plain; if (e.o.material !== m) e.o.material = m; if (e.ix && m === e.plain && d >= e.T2 * k && this.afar.take(d < 95 ? e.ix : e.ix3 || e.ix)) e.o.visible = false; } } this.afar?.end();
    for (const e of this.grass) { if (!e.o.visible) continue; const d = Math.max(0, hyp(e.c.x - at.x, e.c.z - at.z) - 14), g = e.l[d < 8 * k ? 0 : d < 22 * k ? 1 : 2]; if (e.o.geometry !== g) e.o.geometry = g; e.o.count = Math.ceil(e.n * detailK.grass * Math.max(.34, Math.min(1, 1.16 - d / 42))); }
  }
  between(c, a, h) { const dx = h.x - a.x, dy = h.y - a.y, dz = h.z - a.z, q = dx * dx + dy * dy + dz * dz || 1, x = c.x - a.x, y = c.y - a.y, z = c.z - a.z, t = Math.max(0, Math.min(1, (x * dx + y * dy + z * dz) / q)); return Math.hypot(x - dx * t, y - dy * t, z - dz * t); }
  /* the mirror gets its own lists, the lightest models, and only people who stand near water */
  mirrorOn(cam) {
    const p = this.cam.position; cam.getWorldDirection(D3); if (this.mAt.distanceToSquared(p) > .3 || this.mSpun.dot(D3) < .9993) { this.mAt.copy(p); this.mSpun.copy(D3); for (const h of this.herds) h.mirror(cam, p); } for (const q of this.parts) q.mirrorOn?.(cam);
    for (const e of this.one) if (e.o.visible) { e.o.geometry = e.l[3] || e.l[2]; if (e.plain) { e.m = e.o.material; e.o.material = e.plain; } } for (const c of CROWDS) if (c.m.visible && c.m.parent) { if (c.wet) c.light(); else { c.dry = true; c.m.visible = false; } }
  }
  mirrorOff() { for (const q of this.parts) q.mirrorOff?.(); for (const e of this.one) if (e.o.visible) { e.o.geometry = e.now || e.l[0]; if (e.plain) e.o.material = e.m; } for (const c of CROWDS) { if (c.dry) { c.dry = false; c.m.visible = true; } c.back(); } }
  /* for the moon and the sun: nobody far off, and the townsfolk through the plain bodies they share */
  light() { for (const c of CROWDS) { if (c.shade) c.m.visible = c.n > 0; else if (c.m.visible && c.m.parent) { if (c.lit || c.near > 1296) { c.dim = true; c.m.visible = false; } else c.light(); } } }
  back() { for (const c of CROWDS) { if (c.shade) c.m.visible = false; else if (c.dim) { c.dim = false; c.m.visible = true; } c.back(); } }
  /* keep the shadow square around the player, moving in whole steps so that edges never crawl. The light itself follows once the picture for the new place is ready (gfx.js, slim) */
  frame(x, z, size) {
    const tx = HALF * 2 / size, st = Math.round(PAD / tx) * tx, n = this.n, a = Math.round((x * this.X.x + z * this.X.z) / st) * st, b = Math.round((x * this.Y.x + z * this.Y.z) / st) * st; if (a === this.a && b === this.b) return; this.a = a; this.b = b; this.stale = true;
    this.spot.copy(this.X).multiplyScalar(a).addScaledVector(this.Y, b); this.spot.addScaledVector(n, -this.spot.y / n.y); /* a leap, hours slept away, or the very first time: no waiting */ if (this.behind() > 32 || this.way.dot(n) < .995) { this.hurry = true; this.fill.copy(this.spot); this.way.copy(n); this.aim(); }
  }
  behind() { D3.subVectors(this.spot, this.fill); return hyp(D3.dot(this.X), D3.dot(this.Y)); }
  /* point the light at the place the next picture is for; what comes back undoes it */
  aim() { const m = this.moon, was = m.target.position.clone(), from = m.position.clone(), set = (p, q) => { m.target.position.copy(p); m.position.copy(q); m.updateMatrixWorld(); m.target.updateMatrixWorld(); }; /* the lower the light, the further a surface must be from its own shadow */ m.shadow.normalBias = .045 + .016 / Math.max(.09, this.n.y); set(this.fill, D3.copy(this.fill).addScaledVector(this.way, 70)); return () => set(was, from); }
  /* choose what throws a shadow around the new place, and lay it out in slices of about the same number of triangles: many when there is time, few when the view has run ahead */
  refill() {
    this.stale = this.hurry = false; const far = this.behind(); this.fill.copy(this.spot); this.way.copy(this.n); for (const h of this.herds) h.cast(this.X, this.Y, this.spot, HALF);
    const L = [], tri = o => o.geometry.index ? o.geometry.index.count * (o.isInstancedMesh ? o.count : 1) : 0; const { X, Y, spot } = this, a0 = spot.dot(X), b0 = spot.dot(Y); for (const o of this.shade.children) { if (!o.visible) continue; const { at, r } = o.userData; if (at && (Math.abs(at.dot(X) - a0) > HALF + r + .5 || Math.abs(at.dot(Y) - b0) > HALF + r + .5)) continue; L.push([o, tri(o)]); }
    L.sort((p, q) => q[1] - p[1]); const n = far < 8 ? 8 : far < 13 ? 5 : 3, out = Array.from({ length: n }, () => ({ l: [], t: 0 })); for (const [o, t] of L) { let b = out[0]; for (const s of out) if (s.t < b.t) b = s; b.l.push(o); b.t += t; } const parts = out.filter(s => s.l.length).map(s => s.l.sort((p, q) => q.isInstancedMesh - p.isInstancedMesh)); return parts.length ? parts : [[]];
  }
}

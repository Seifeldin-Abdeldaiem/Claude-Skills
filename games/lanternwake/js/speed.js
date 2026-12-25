/* Keeping it smooth: lighter copies of every model for distance, shadows and reflections, and a picture quality that follows the machine. */
import * as THREE from 'three';

/* Merge vertices that fall in the same small cell. Positions are shared per cell so nothing cracks; normals, colours and part numbers keep their own copy. */
export function lite(geo, cell, keep = .82) {
  const P = geo.attributes.position, N = geo.attributes.normal, X = geo.attributes.aux, I = geo.index; if (!I || !X || P.count < 200) return geo;
  const n = P.count, p = P.array, q = N.array, x = X.array, cap = 1 << Math.ceil(Math.log2(n * 2)), mask = cap - 1, k = 1 / cell;
  const tabA = new Int32Array(cap).fill(-1), tabB = new Int32Array(cap).fill(-1), spot = new Int32Array(n), vert = new Int32Array(n), sum = new Float32Array(n * 4), kx = new Int32Array(n * 3), kb = new Int32Array(n * 2), first = new Int32Array(n);
  let sn = 0, vn = 0;
  for (let i = 0; i < n; i++) {
    const a = Math.floor(p[i * 3] * k), b = Math.floor(p[i * 3 + 1] * k), c = Math.floor(p[i * 3 + 2] * k), part = Math.round(x[i * 4 + 2] * 10);
    let h = (Math.imul(a, 73856093) ^ Math.imul(b, 19349663) ^ Math.imul(c, 83492791)) & mask, s;
    while ((s = tabA[h]) >= 0 && (kx[s * 3] !== a || kx[s * 3 + 1] !== b || kx[s * 3 + 2] !== c)) h = (h + 1) & mask;
    if (s < 0) { s = tabA[h] = sn++; kx[s * 3] = a; kx[s * 3 + 1] = b; kx[s * 3 + 2] = c; }
    sum[s * 4] += p[i * 3]; sum[s * 4 + 1] += p[i * 3 + 1]; sum[s * 4 + 2] += p[i * 3 + 2]; sum[s * 4 + 3]++; spot[i] = s;
    const m = (Math.round(q[i * 3] * 1.4) + 1) + (Math.round(q[i * 3 + 1] * 1.4) + 1) * 3 + (Math.round(q[i * 3 + 2] * 1.4) + 1) * 9 + Math.round(x[i * 4]) * 27 + (x[i * 4 + 1] > .01 ? 1 << 12 : 0) + (part << 13);
    h = (Math.imul(s, 2654435761 | 0) ^ Math.imul(m, 40503)) & mask; let v;
    while ((v = tabB[h]) >= 0 && (kb[v * 2] !== s || kb[v * 2 + 1] !== m)) h = (h + 1) & mask;
    if (v < 0) { v = tabB[h] = vn++; kb[v * 2] = s; kb[v * 2 + 1] = m; first[v] = i; } vert[i] = v;
  }
  const src = I.array, out = new Uint32Array(src.length); let o = 0;
  for (let i = 0; i < src.length; i += 3) { const a = src[i], b = src[i + 1], c = src[i + 2]; if (spot[a] === spot[b] || spot[b] === spot[c] || spot[a] === spot[c]) continue; out[o++] = vert[a]; out[o++] = vert[b]; out[o++] = vert[c]; }
  if (o > src.length * keep) return geo;
  const g = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(geo.attributes)) { if (a.isInstancedBufferAttribute) { g.setAttribute(name, a); continue; } const w = a.itemSize, to = new Float32Array(vn * w); for (let v = 0; v < vn; v++) { const i = first[v] * w; for (let j = 0; j < w; j++) to[v * w + j] = a.array[i + j]; } g.setAttribute(name, new THREE.BufferAttribute(to, w)); }
  const to = g.attributes.position.array; for (let v = 0; v < vn; v++) { const s = kb[v * 2] * 4, m = sum[s + 3]; to[v * 3] = sum[s] / m; to[v * 3 + 1] = sum[s + 1] / m; to[v * 3 + 2] = sum[s + 2] / m; }
  g.setIndex(new THREE.BufferAttribute(vn < 65536 ? Uint16Array.from(out.subarray(0, o)) : out.slice(0, o), 1)); geo.computeBoundingSphere(); g.boundingSphere = geo.boundingSphere; return g;
}

/* [near, middle, far, shadow] */
const cache = new WeakMap();
export function lods(geo, small = false) { let l = cache.get(geo); if (!l) { const a = lite(geo, small ? .035 : .075), b = lite(a, small ? .075 : .2); l = [geo, a, b]; cache.set(geo, l); } return l; }

/* every crowd, so that shadows can use their light copies */
export const CROWDS = new Set();
export const detailK = { v: 1, grass: 1 };
/* Swaps in the lighter copies, and the plain material on anything that cannot stand between the camera and the hero:
   a shader that never discards lets the graphics chip skip whatever is hidden. */
export class Lod {
  constructor(scene, cut, plain) {
    this.list = []; this.cuts = []; this.grass = []; this.t = 0; this.cut = cut; this.plain = plain; const v = new THREE.Vector3(); scene.updateMatrixWorld();
    scene.traverse(o => {
      if (!o.isMesh || !o.geometry.attributes.aux || o.userData.crowd || !o.geometry.index) return; const n = o.geometry.index.count / 3; if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere(); const b = o.isInstancedMesh ? o.boundingSphere : o.geometry.boundingSphere; if (!b) return;
      const c = v.copy(b.center).applyMatrix4(o.matrixWorld).clone(), r = b.radius; if (o.isInstancedMesh) { o.matrixAutoUpdate = false; } if (o.geometry.userData.blades) { this.grass.push({ o, c, n: o.count, l: [o.geometry, ...o.geometry.userData.blades] }); return; } if (o.material === cut) this.cuts.push({ o, c, r });
      if (n < 260) return; const l = lods(o.geometry); if (l[2] !== l[0]) {
        /* distance to the closest single house or tree, not to the edge of the whole group */
        const pts = [], one = o.geometry.boundingSphere, m = new THREE.Matrix4(); if (o.isInstancedMesh && o.count <= 48) for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); const s = m.getMaxScaleOnAxis(); if (s > .01) { const p = new THREE.Vector3().copy(one.center).applyMatrix4(m); pts.push(p.x, p.y, p.z, Math.min(9, one.radius * s)); } } if (!pts.length) pts.push(c.x, c.y, c.z, Math.min(r, 17)); this.list.push({ o, l, pts, now: l[0] }); }
    });
  }
  update(cam, hero, dt, all) {
    if ((this.t -= dt) > 0 && !all) return; this.t = .2; const k = detailK.v;
    for (const e of this.list) { let d = 1e9; for (let i = 0, q = e.pts; i < q.length; i += 4) { const a = Math.hypot(q[i] - cam.x, q[i + 1] - cam.y, q[i + 2] - cam.z) - q[i + 3]; if (a < d) d = a; } const g = d < 22 * k ? e.l[0] : d < 44 * k ? e.l[1] : e.l[2]; if (g !== e.now) e.o.geometry = e.now = g; }
    /* grass thins out little by little, so nothing is seen to vanish */
    for (const e of this.grass) { if (!e.o.visible) continue; const d = Math.max(0, Math.hypot(e.c.x - cam.x, e.c.z - cam.z) - 14); e.o.geometry = e.l[d < 11 * k ? 0 : d < 26 * k ? 1 : 2]; e.o.count = Math.ceil(e.n * detailK.grass * Math.max(.4, Math.min(1, 1.2 - d / 45))); }
    const dx = hero.x - cam.x, dy = hero.y - cam.y, dz = hero.z - cam.z, q = dx * dx + dy * dy + dz * dz || 1;
    for (const e of this.cuts) { const x = e.c.x - cam.x, y = e.c.y - cam.y, z = e.c.z - cam.z, t = Math.max(0, Math.min(1, (x * dx + y * dy + z * dz) / q)); e.o.material = Math.hypot(x - dx * t, y - dy * t, z - dz * t) < e.r + 6 ? this.cut : this.plain; }
  }
  light() { for (const e of this.list) e.o.geometry = e.l[2]; for (const c of CROWDS) if (c.m.visible && c.m.parent) c.light(); }
  back() { for (const e of this.list) e.o.geometry = e.now; for (const c of CROWDS) c.back(); }
}

/* underground only the crowds need light copies */
export const caveLod = { light() { for (const c of CROWDS) if (c.m.visible && c.m.parent && c.n) c.light(); }, back() { for (const c of CROWDS) c.back(); } };

/* ---- picture quality ---- megapixels, blur samples, shadow and reflection pacing. Steps down until the frame rate holds, and remembers where it settled. */
export const LEVELS = [
  { n: 'High', mp: 3.4, dof: 1, near: 1.25, grass: 1, every: 2, refl: .5 }, { n: 'Good', mp: 2.3, dof: .75, near: 1, grass: .92, every: 2, refl: .42 }, { n: 'Balanced', mp: 1.6, dof: .55, near: .85, grass: .75, every: 2, refl: .34 },
  { n: 'Fast', mp: 1.05, dof: .4, near: .7, grass: .55, every: 3, refl: .25 }, { n: 'Fastest', mp: .68, dof: .25, near: .55, grass: .38, every: 3, refl: .2 }];
const KEY = 'lanternwake-speed';
export function pacer(apply, first = 1) {
  let pick = 'auto', lv = first, sum = 0, n = 0, slow = 0, wait = 2.5, last = 0, before = 0, held = false, dud = 0, from = first;
  try { const s = JSON.parse(localStorage.getItem(KEY)); if (s) { pick = s.pick === 'auto' || LEVELS[s.pick] ? s.pick : 'auto'; if (LEVELS[s.lv]) lv = s.lv; } } catch { /* storage blocked */ }
  const keep = () => { try { localStorage.setItem(KEY, JSON.stringify({ pick, lv })); } catch { /* storage blocked */ } }, now = () => pick === 'auto' ? lv : pick;
  return {
    get level() { return LEVELS[now()]; }, get pick() { return pick; }, get fps() { return this.f || 0; },
    set(p) { pick = p; held = false; wait = 1.5; sum = n = 0; keep(); apply(LEVELS[now()]); },
    /* fast screens (120 Hz and up) are paced to every other refresh, which is steadier than a mix of short and long frames */
    skip(t) { if (t - last < 10.4) return true; last = t; return false; },
    tick(raw) {
      if (raw > .4 || document.hidden) { sum = n = slow = 0; wait = 1; return; } if ((wait -= raw) > 0) return; sum += raw; n++; if (sum < 2) return;
      const f = n / sum; this.f = f; sum = n = 0; if (pick !== 'auto' || held) return;
      /* a screen may round slow frames up, so one step can seem to buy nothing. Two in a row mean the picture is not what is slow: go back and stay there. */
      if (before && f < before * 1.06) { if (++dud >= 2 || lv >= LEVELS.length - 1) { lv = from; before = 0; held = true; keep(); apply(LEVELS[lv]); return; } lv++; wait = 1.2; keep(); apply(LEVELS[lv]); return; }
      before = dud = 0; if (f < 53) { if (++slow >= 2 && lv < LEVELS.length - 1) { slow = 0; before = f; from = lv; lv++; wait = 1.2; keep(); apply(LEVELS[lv]); } } else slow = 0;
    },
  };
}
/* even out small wobbles in frame time so that movement and camera glide at one speed */
export function steady() { let a = 1 / 60; return raw => { raw = Math.min(.05, raw); if (Math.abs(raw - a) > a * .6) a += (raw - a) * .5; else a += (raw - a) * .12; return a; }; }

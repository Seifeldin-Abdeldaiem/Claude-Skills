/* Keeping it smooth: lighter copies of every model for distance, shadows and reflections, and a picture quality that follows the machine. */
import * as THREE from 'three';

/* Merge vertices that fall in the same small cell. Positions are shared per cell so nothing cracks; normals, colours and part numbers keep their own copy. */
export function lite(geo, cell, keep = .82) {
  const P = geo.attributes.position, N = geo.attributes.normal, X = geo.attributes.aux, I = geo.index; if (!I || !X || P.count < 200) return geo;
  const n = P.count, p = P.array, q = N.array, x = X.array, cap = 1 << Math.ceil(Math.log2(n * 2)), mask = cap - 1, k = 1 / cell, kg = 1 / Math.min(cell, cell < .1 ? .036 : .075);
  const tabA = new Int32Array(cap).fill(-1), tabB = new Int32Array(cap).fill(-1), spot = new Int32Array(n), vert = new Int32Array(n), sum = new Float32Array(n * 4), kx = new Int32Array(n * 3), kb = new Int32Array(n * 2), first = new Int32Array(n);
  let sn = 0, vn = 0;
  for (let i = 0; i < n; i++) {
    const gl = x[i * 4 + 1] > .3 /* whatever glows is looked at: a lantern stays round, so its cells are small and its own */, e = gl ? kg : k, a = Math.floor(p[i * 3] * e) + (gl ? 9000 : 0), b = Math.floor(p[i * 3 + 1] * e), c = Math.floor(p[i * 3 + 2] * e), part = Math.round(x[i * 4 + 2] * 10);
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

/* [near, middle, far, shadow]. The middle and the far copy are never more than about two dots off on the screen where they are used, so nobody sees them change;
   what only throws a shadow or shows in the water may be far rougher */
const cache = new WeakMap();
export function lods(geo, small = false) { let l = cache.get(geo); if (!l) { const a = geo.userData.mid || lite(geo, small ? .035 : .05, .9), b = geo.userData.far || lite(a, small ? .075 : .13, .9), c = small || geo.userData.far ? b : lite(b, b.index.count > 4500 ? .42 : .2); l = [geo, a, b, c]; cache.set(geo, l); } return l; }

/* every crowd, so that shadows can use their light copies */
export const CROWDS = new Set();
/* lens: how much smaller things look through this lens than through the one the distances were measured with */
export const detailK = { v: 1, grass: 1, lens: 1, far: 1 };
/* underground only the crowds need light copies */
export const caveLod = { light() { for (const c of CROWDS) if (c.m.visible && c.m.parent && c.n) c.light(); }, back() { for (const c of CROWDS) c.back(); } };

/* ---- picture quality ---- megapixels, blur samples, shadow and reflection pacing. Steps down until the frame rate holds, and remembers where it settled. */
export const LEVELS = [
  { n: 'High', mp: 3.4, dof: 1, near: 1.2, grass: 1, every: 2, refl: .5 }, { n: 'Good', mp: 2.3, dof: .75, near: 1, grass: .92, every: 2, refl: .42 }, { n: 'Balanced', mp: 1.6, dof: .55, near: .95, grass: .75, every: 2, refl: .34 },
  { n: 'Fast', mp: 1.05, dof: .4, near: .88, grass: .55, every: 3, refl: .25 }, { n: 'Fastest', mp: .68, dof: .25, near: .8, grass: .38, every: 3, refl: .2 }];
const KEY = 'lanternwake-speed';
export function pacer(apply, first = 1) {
  let pick = 'auto', lv = first, sum = 0, n = 0, slow = 0, wait = 2.5, last = 0, before = 0, held = false, dud = 0, from = first, full = false, top = 0, calm = 0, trying = false, rest = false, seen = 0, worst = 0, W = 0, shown = 0;
  try { const s = JSON.parse(localStorage.getItem(KEY)); if (s) { pick = s.pick === 'auto' || LEVELS[s.pick] ? s.pick : 'auto'; if (LEVELS[s.lv]) lv = s.lv; full = s.full === true; if (LEVELS[s.top]) top = s.top; } } catch { /* storage blocked */ }
  const keep = () => { try { localStorage.setItem(KEY, JSON.stringify({ pick, lv, full, top })); } catch { /* storage blocked */ } }, now = () => pick === 'auto' ? lv : pick;
  return {
    get level() { return LEVELS[now()]; }, get pick() { return pick; }, get fps() { return seen; }, get slowest() { return shown; }, get full() { return full; }, set full(v) { full = v; held = false; wait = 1.5; sum = n = 0; keep(); },
    /* a menu is open and nothing moves behind it: half the pictures will do, and the machine stays cool */ set rest(v) { if (rest !== v) { rest = v; wait = 1; sum = n = 0; } },
    set(p) { pick = p; held = false; top = 0; calm = 0; trying = false; wait = 1.5; sum = n = 0; keep(); apply(LEVELS[now()]); },
    /* fast screens (120 Hz and up) are paced to every other refresh, which is steadier than a mix of short and long frames, unless the player asks for all of them */
    skip(t) { if (t - last < (rest ? 28 : full ? 5 : 10.4)) return true; last = t; return false; },
    tick(raw) {
      if (raw > .4 || document.hidden) { sum = n = slow = 0; wait = 1; return; } if (raw > worst) worst = raw; W += raw; if (W > 1) { shown = Math.round(worst * 1000); worst = W = 0; } if ((wait -= raw) > 0 || rest) return; sum += raw; n++; if (sum < 2) return;
      const f = seen = n / sum; sum = n = 0; if (pick !== 'auto') return;
      /* room to spare for a while: try the sharper picture once. If it does not hold, come back and remember that it did not */
      if (trying) { trying = false; if (f < 57) { top = lv + 1; lv++; wait = 1.2; keep(); apply(LEVELS[lv]); } else keep(); return; }
      if (f > 58.5 && lv > top && !before) { if (++calm >= 8) { calm = 0; held = false; lv--; trying = true; wait = 2; apply(LEVELS[lv]); return; } } else calm = 0; if (held) return;
      /* a screen may round slow frames up, so one step can seem to buy nothing. Two in a row mean the picture is not what is slow: go back and stay there. */
      if (before && f < before * 1.06) { if (++dud >= 2 || lv >= LEVELS.length - 1) { lv = from; before = 0; held = true; keep(); apply(LEVELS[lv]); return; } lv++; wait = 1.2; keep(); apply(LEVELS[lv]); return; }
      before = dud = 0; if (f < 53) { if (++slow >= 2 && lv < LEVELS.length - 1) { slow = 0; before = f; from = lv; lv++; wait = 1.2; keep(); apply(LEVELS[lv]); } } else slow = 0;
    },
  };
}
/* even out small wobbles in frame time so that movement and camera glide at one speed */
export function steady() { let a = 1 / 60; return raw => { raw = Math.min(.05, raw); if (Math.abs(raw - a) > a * .6) a += (raw - a) * .5; else a += (raw - a) * .12; return a; }; }

/* The order things are drawn in: by material as always, and within one material the instanced, the dyed and the plain ones each together.
   Each change between those three kinds makes the renderer look its program up anew, which used to happen fifteen times a frame. */
const sort3 = o => (o.isInstancedMesh ? 1 : 0) + (o.instanceColor ? 2 : 0);
export const inOrder = (a, b) => a.groupOrder - b.groupOrder || a.renderOrder - b.renderOrder || a.material.id - b.material.id || sort3(a.object) - sort3(b.object) || a.z - b.z || a.id - b.id;

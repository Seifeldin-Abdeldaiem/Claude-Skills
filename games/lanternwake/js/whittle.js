/* A lighter copy of a model that keeps its outline: edges are folded away one by one, always the one whose going changes the shape least
   (Garland and Heckbert's quadric errors). Corners only ever move onto other corners, so colours, normals and part numbers stay true. */
import * as THREE from 'three';

/* goals: how many triangles, from most to fewest; one copy for each. fine: part number -> how much its shape matters (1 by default) */
export function whittle(geo, goals, fine = {}) {
  const P = geo.attributes.position.array, N = geo.attributes.normal.array, K = geo.attributes.color?.array, X = geo.attributes.aux?.array, src = geo.index.array, nv = P.length / 3, nt = src.length / 3;
  /* corners in the same place are one point */
  const pt = new Int32Array(nv), tab = new Map(); let np = 0; for (let i = 0; i < nv; i++) { const k = Math.round(P[i * 3] * 8192) + Math.round(P[i * 3 + 1] * 8192) * 131072 + Math.round(P[i * 3 + 2] * 8192) * 17179869184; let q = tab.get(k); if (q === undefined) tab.set(k, q = np++); pt[i] = q; }
  const at = new Float64Array(np * 3), kind = new Int16Array(np), Q = new Float64Array(np * 10), T = Int32Array.from(src), dead = new Uint8Array(nt), gone = new Uint8Array(np), ver = new Int32Array(np), ring = Array.from({ length: np }, () => []);
  for (let i = 0; i < nv; i++) { const q = pt[i]; at[q * 3] = P[i * 3]; at[q * 3 + 1] = P[i * 3 + 1]; at[q * 3 + 2] = P[i * 3 + 2]; kind[q] = X ? Math.round(X[i * 4 + 2]) : 0; }
  const plane = (q, a, b, c, d, w) => { const i = q * 10; Q[i] += a * a * w; Q[i + 1] += a * b * w; Q[i + 2] += a * c * w; Q[i + 3] += a * d * w; Q[i + 4] += b * b * w; Q[i + 5] += b * c * w; Q[i + 6] += b * d * w; Q[i + 7] += c * c * w; Q[i + 8] += c * d * w; Q[i + 9] += d * d * w; };
  const sides = new Map(); let left = 0;
  for (let t = 0; t < nt; t++) {
    const a = pt[T[t * 3]], b = pt[T[t * 3 + 1]], c = pt[T[t * 3 + 2]]; if (a === b || b === c || a === c) { dead[t] = 1; continue; } left++; ring[a].push(t); ring[b].push(t); ring[c].push(t);
    const ux = at[b * 3] - at[a * 3], uy = at[b * 3 + 1] - at[a * 3 + 1], uz = at[b * 3 + 2] - at[a * 3 + 2], vx = at[c * 3] - at[a * 3], vy = at[c * 3 + 1] - at[a * 3 + 1], vz = at[c * 3 + 2] - at[a * 3 + 2]; let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; const l = Math.sqrt(x * x + y * y + z * z); if (l < 1e-12) continue; x /= l; y /= l; z /= l;
    const d = -(x * at[a * 3] + y * at[a * 3 + 1] + z * at[a * 3 + 2]), w = l * (fine[kind[a]] || 1); plane(a, x, y, z, d, w); plane(b, x, y, z, d, w); plane(c, x, y, z, d, w);
    /* an open edge, or one between two parts, holds its line */
    for (const [e, f] of [[a, b], [b, c], [c, a]]) { const k = e < f ? e * np + f : f * np + e, s = sides.get(k); if (s === undefined) sides.set(k, kind[e] === kind[f] ? [e, f, x, y, z, w] : null); else sides.set(k, null); }
  }
  for (const s of sides.values()) if (s) { const [e, f, x, y, z, w] = s, ux = at[f * 3] - at[e * 3], uy = at[f * 3 + 1] - at[e * 3 + 1], uz = at[f * 3 + 2] - at[e * 3 + 2]; let a = uy * z - uz * y, b = uz * x - ux * z, c = ux * y - uy * x; const l = Math.sqrt(a * a + b * b + c * c) || 1; a /= l; b /= l; c /= l; const d = -(a * at[e * 3] + b * at[e * 3 + 1] + c * at[e * 3 + 2]); plane(e, a, b, c, d, w * 2); plane(f, a, b, c, d, w * 2); }
  const wedge = new Int32Array(np).fill(-1); for (let i = 0; i < nv; i++) if (wedge[pt[i]] < 0) wedge[pt[i]] = i;
  const cost = (u, v) => { const i = u * 10, j = v * 10, x = at[v * 3], y = at[v * 3 + 1], z = at[v * 3 + 2], q = k => Q[i + k] + Q[j + k]; let e = q(0) * x * x + 2 * q(1) * x * y + 2 * q(2) * x * z + 2 * q(3) * x + q(4) * y * y + 2 * q(5) * y * z + 2 * q(6) * y + q(7) * z * z + 2 * q(8) * z + q(9);
    const dx = at[u * 3] - x, dy = at[u * 3 + 1] - y, dz = at[u * 3 + 2] - z, len = dx * dx + dy * dy + dz * dz, a = wedge[u] * 3, b = wedge[v] * 3; let c = 0; if (K) c = (K[a] - K[b]) ** 2 + (K[a + 1] - K[b + 1]) ** 2 + (K[a + 2] - K[b + 2]) ** 2; e = Math.max(0, e) + len * len * (.02 + c * .8) * (fine[kind[u]] || 1); if (kind[u] !== kind[v]) e = e * 6 + len * .0004; return e; };
  /* smallest first */
  let hn = 0, cap = 4096, hc = new Float64Array(cap), hu = new Int32Array(cap), hv = new Int32Array(cap), hs = new Int32Array(cap);
  const put = (u, v) => { const c = cost(u, v), s = ver[u] + ver[v]; if (hn === cap) { cap *= 2; const g = (A, o) => { const n = new A(cap); n.set(o); return n; }; hc = g(Float64Array, hc); hu = g(Int32Array, hu); hv = g(Int32Array, hv); hs = g(Int32Array, hs); } let i = hn++; while (i) { const p = (i - 1) >> 1; if (hc[p] <= c) break; hc[i] = hc[p]; hu[i] = hu[p]; hv[i] = hv[p]; hs[i] = hs[p]; i = p; } hc[i] = c; hu[i] = u; hv[i] = v; hs[i] = s; };
  const pop = () => { const n = --hn, c = hc[n], u = hu[n], v = hv[n], s = hs[n]; let i = 0; for (;;) { let k = i * 2 + 1; if (k >= n) break; if (k + 1 < n && hc[k + 1] < hc[k]) k++; if (hc[k] >= c) break; hc[i] = hc[k]; hu[i] = hu[k]; hv[i] = hv[k]; hs[i] = hs[k]; i = k; } hc[i] = c; hu[i] = u; hv[i] = v; hs[i] = s; };
  for (const k of sides.keys()) { const a = Math.floor(k / np), b = k % np; put(a, b); put(b, a); }
  const out = [], take = () => {
    const num = new Int32Array(nv).fill(-1), ix = new Uint32Array(left * 3); let n = 0, o = 0; const from = []; for (let t = 0; t < nt; t++) if (!dead[t]) for (let j = 0; j < 3; j++) { const v = T[t * 3 + j]; if (num[v] < 0) { num[v] = n++; from.push(v); } ix[o++] = num[v]; }
    const g = new THREE.BufferGeometry(); for (const [name, a] of Object.entries(geo.attributes)) { if (a.isInstancedBufferAttribute || a.isInterleavedBufferAttribute) continue; const w = a.itemSize, to = new a.array.constructor(n * w); for (let i = 0; i < n; i++) for (let j = 0; j < w; j++) to[i * w + j] = a.array[from[i] * w + j]; g.setAttribute(name, new THREE.BufferAttribute(to, w, a.normalized)); }
    g.setIndex(new THREE.BufferAttribute(n < 65536 ? Uint16Array.from(ix) : ix, 1)); if (!geo.boundingSphere) geo.computeBoundingSphere(); g.boundingSphere = geo.boundingSphere; g.userData = { ...geo.userData }; return g;
  };
  let u, v; const F = new Float64Array(3);
  const flips = (t, x, y, z) => { const i = t * 3, a = pt[T[i]], b = pt[T[i + 1]], c = pt[T[i + 2]]; if (a === v || b === v || c === v) return false; const r = u === a ? [b, c] : u === b ? [c, a] : [a, b], e = r[0] * 3, f = r[1] * 3, gx = at[f] - at[e], gy = at[f + 1] - at[e + 1], gz = at[f + 2] - at[e + 2]; const n = k => { const px = F[0] = (k ? x : at[u * 3]) - at[e], py = (k ? y : at[u * 3 + 1]) - at[e + 1], pz = (k ? z : at[u * 3 + 2]) - at[e + 2]; return [gy * pz - gz * py, gz * px - gx * pz, gx * py - gy * px]; }, p = n(0), q = n(1); return p[0] * q[0] + p[1] * q[1] + p[2] * q[2] < .2 * Math.sqrt((p[0] ** 2 + p[1] ** 2 + p[2] ** 2) * (q[0] ** 2 + q[1] ** 2 + q[2] ** 2)); };
  for (const goal of goals) {
    while (left > goal && hn > 0) {
      u = hu[0]; v = hv[0]; const s = hs[0]; pop(); if (gone[u] || gone[v] || s !== ver[u] + ver[v]) continue; const x = at[v * 3], y = at[v * 3 + 1], z = at[v * 3 + 2]; let bad = false; for (const t of ring[u]) if (!dead[t] && flips(t, x, y, z)) { bad = true; break; } if (bad) continue;
      gone[u] = 1; const had = ring[v].filter(t => !dead[t]); const near = new Set();
      for (const t of ring[u]) { if (dead[t]) continue; const i = t * 3; let c = -1; for (let j = 0; j < 3; j++) { const p = pt[T[i + j]]; if (p === v) { dead[t] = 1; left--; } if (p === u) c = j; } if (dead[t]) continue;
        /* the corner takes on the look of the corner it lands on: the same part, facing the same way, the nearest colour */
        const old = T[i + c]; let best = -1, bs = 1e9; for (const h of had) for (let j = 0; j < 3; j++) { const w = T[h * 3 + j]; if (pt[w] !== v) continue; let q = 1 - (N[w * 3] * N[old * 3] + N[w * 3 + 1] * N[old * 3 + 1] + N[w * 3 + 2] * N[old * 3 + 2]); if (X) q += (Math.round(X[w * 4 + 2]) !== Math.round(X[old * 4 + 2]) ? 20 : 0) + (Math.round(X[w * 4]) !== Math.round(X[old * 4]) ? 4 : 0); if (K) q += 2 * (Math.abs(K[w * 3] - K[old * 3]) + Math.abs(K[w * 3 + 1] - K[old * 3 + 1]) + Math.abs(K[w * 3 + 2] - K[old * 3 + 2])); if (q < bs) { bs = q; best = w; } }
        if (best >= 0) T[i + c] = best; had.push(t); }
      for (let k = 0; k < 10; k++) Q[v * 10 + k] += Q[u * 10 + k]; ver[v]++; ring[v] = had.filter(t => !dead[t]); ring[u] = [];
      for (const t of ring[v]) for (let j = 0; j < 3; j++) { const p = pt[T[t * 3 + j]]; if (p !== v) near.add(p); } for (const p of near) { put(p, v); put(v, p); }
    }
    out.push(take());
  }
  return out;
}

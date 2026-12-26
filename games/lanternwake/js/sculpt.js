/* Soft sculpting: shapes are blended distance fields, meshed with surface nets, so forms melt together like clay. */
import { C, L, mixc, tint, clamp, smooth } from './mb.js';

export const ell = (x, y, z, a, b, c) => { const a2 = a * a, b2 = b * b, c2 = c * c; return (X, Y, Z) => { const p = X - x, q = Y - y, r = Z - z, k1 = Math.sqrt(p * p / (a2 * a2) + q * q / (b2 * b2) + r * r / (c2 * c2)), k0 = Math.sqrt(p * p / a2 + q * q / b2 + r * r / c2); return k1 < 1e-5 ? -Math.min(a, b, c) : k0 * (k0 - 1) / k1; }; };
export const cone = (ax, ay, az, bx, by, bz, ra, rb = ra) => { const dx = bx - ax, dy = by - ay, dz = bz - az, dd = dx * dx + dy * dy + dz * dz || 1e-6; return (X, Y, Z) => { const p = X - ax, q = Y - ay, r = Z - az, h = (p * dx + q * dy + r * dz) / dd, t = h < 0 ? 0 : h > 1 ? 1 : h; const u = p - dx * t, v = q - dy * t, w = r - dz * t; return Math.sqrt(u * u + v * v + w * w) - ra - (rb - ra) * t; }; };
export const line = (pts, ra, rb = ra, k = .02) => un(k, ...pts.slice(1).map((p, i) => { const n = pts.length - 1, R = t => ra + (rb - ra) * t; return cone(...pts[i], ...p, R(i / n), R((i + 1) / n)); }));
const smin = (a, b, k) => { const d = a - b, h = k - (d < 0 ? -d : d), m = d < 0 ? a : b; return h > 0 ? m - h * h * .25 / k : m; };
export const smax = (a, b, k) => -smin(-a, -b, k);
export const un = (k, ...f) => f.length === 1 ? f[0] : (x, y, z) => { let d = f[0](x, y, z); for (let i = 1; i < f.length; i++) d = smin(d, f[i](x, y, z), k); return d; };
export const cut = (f, g, k = .02) => (x, y, z) => smax(f(x, y, z), g(x, y, z), k);
/* cloth of thickness t over body f, kept where region g is negative */
export const wrap = (f, t, g, k = .012) => (x, y, z) => smax(f(x, y, z) - t, g(x, y, z), k);
export const mirror = f => (x, y, z) => f(Math.abs(x), y, z);

/* m: mesh builder. o: { lo, hi, res, c: colour or (x,y,z)=>colour, l: layer, k: animation part, e: glow, ur: pattern repeats, ax: [x, z] the line it is wound round, occ: how far to look for shade, inside: hide faces buried in this field } */
/* detail.k: 1 for close-ups, larger for figures far away */
export const detail = { k: 1 }; const E = Uint8Array.of(0, 1, 2, 3, 4, 5, 6, 7, 0, 2, 1, 3, 4, 6, 5, 7, 0, 4, 1, 5, 2, 6, 3, 7);
export function blob(m, f, o) {
  const h = (o.res || .03) * (o.thin ? Math.min(detail.k, 1.25) : detail.k), [x0, y0, z0] = o.lo, nx = Math.ceil((o.hi[0] - x0) / h) + 2, ny = Math.ceil((o.hi[1] - y0) / h) + 2, nz = Math.ceil((o.hi[2] - z0) / h) + 2, sx = nx * ny, V = new Float32Array(nx * ny * nz).fill(1), B = 4, R = h * B * .87 * 1.5;
  /* only near the surface is every corner worked out: first blocks of four are asked how far off they are, then blocks of two */
  const live = [], R2 = R / 2; for (let K = 0; K < nz; K += B) for (let J = 0; J < ny; J += B) for (let I = 0; I < nx; I += B) {
    const d0 = f(x0 + (I + 1.5) * h, y0 + (J + 1.5) * h, z0 + (K + 1.5) * h), far = d0 > R || d0 < -R, k1 = Math.min(K + B, nz), j1 = Math.min(J + B, ny), i1 = Math.min(I + B, nx);
    if (far) { if (d0 < 0) for (let k = K; k < k1; k++) for (let j = J; j < j1; j++) for (let i = I; i < i1; i++) V[k * sx + j * nx + i] = d0; continue; } live.push(I, J, K);
    for (let c = K; c < k1; c += 2) for (let b = J; b < j1; b += 2) for (let a = I; a < i1; a += 2) { const d = f(x0 + (a + .5) * h, y0 + (b + .5) * h, z0 + (c + .5) * h), all = d > R2 || d < -R2, k2 = Math.min(c + 2, k1), j2 = Math.min(b + 2, j1), i2 = Math.min(a + 2, i1); for (let k = c; k < k2; k++) for (let j = b; j < j2; j++) for (let i = a; i < i2; i++) V[k * sx + j * nx + i] = all ? d : f(x0 + i * h, y0 + j * h, z0 + k * h); }
  }
  const id = new Int32Array(nx * ny * nz).fill(-1), col = typeof o.c === 'function' ? o.c : null, base = col ? null : Array.isArray(o.c) ? o.c : C(o.c), ls = o.l ?? L.plain, ur = o.ur || 1, [ax, az] = o.ax || [0, 0], far = o.occ || .09;
  const v = new Float32Array(8), e = h * .35;
  /* the surface runs through a cell only where a block was near it, or in the cell just before one */
  const N2 = nx * ny, near = new Uint8Array(N2 * nz); for (let q = 0; q < live.length; q += 3) { const I = live[q], J = live[q + 1], K = live[q + 2], k1 = Math.min(K + B, nz - 1), j1 = Math.min(J + B, ny - 1), i1 = Math.min(I + B, nx - 1); for (let k = Math.max(0, K - 1); k < k1; k++) for (let j = Math.max(0, J - 1); j < j1; j++) for (let i = Math.max(0, I - 1); i < i1; i++) near[k * sx + j * nx + i] = 1; }
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const q = k * sx + j * nx + i; if (!near[q]) continue; let s = 0; for (let a = 0; a < 8; a++) { v[a] = V[q + (a & 1) + (a >> 1 & 1) * nx + (a >> 2) * sx]; if (v[a] < 0) s++; } if (!s || s === 8) continue;
    let px = 0, py = 0, pz = 0, n = 0; for (let w = 0; w < 24; w += 2) { const a = E[w], b = E[w + 1]; if (v[a] < 0 === v[b] < 0) continue; const t = v[a] / (v[a] - v[b]); px += (a & 1) + ((b & 1) - (a & 1)) * t; py += (a >> 1 & 1) + ((b >> 1 & 1) - (a >> 1 & 1)) * t; pz += (a >> 2) + ((b >> 2) - (a >> 2)) * t; n++; }
    let x = x0 + (i + px / n) * h, y = y0 + (j + py / n) * h, z = z0 + (k + pz / n) * h, d = f(x, y, z); const t0 = f(x + e, y - e, z - e), t1 = f(x - e, y - e, z + e), t2 = f(x - e, y + e, z - e), t3 = f(x + e, y + e, z + e); let gx = t0 - t1 - t2 + t3, gy = t2 + t3 - t0 - t1, gz = t1 + t3 - t0 - t2; const l = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1; gx /= l; gy /= l; gz /= l;
    d = clamp(d, -h * .5, h * .5); x -= gx * d; y -= gy * d; z -= gz * d;
    const oc = f(x + gx * far, y + gy * far, z + gz * far) / far, ao = .5 + .5 * clamp(oc * 1.1), c = col ? col(x, y, z, gx, gy, gz) : base;
    id[q] = m.vert(x, y, z, gx, gy, gz, Math.abs(Math.atan2(x - ax, z - az)) / Math.PI * ur, y * (o.vr || 1.1), c, ls, o.e || 0, o.k || 0, ao * (o.shade ? clamp(.45 + (y - o.shade[0]) / o.shade[1]) : 1));
  }
  const buried = o.inside, P = m.p, quad = (a, b, c, d, flip) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (buried) { let n = 0; for (const t of [a, b, c, d]) if (buried(P[t * 3], P[t * 3 + 1], P[t * 3 + 2]) < -.012) n++; if (n === 4) return; } flip ? m.ix.push(a, c, b, a, d, c) : m.ix.push(a, b, c, a, c, d); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const q = k * sx + j * nx + i, s = V[q] < 0;
    if (s !== V[q + 1] < 0) quad(id[q - nx - sx], id[q - sx], id[q], id[q - nx], !s); if (s !== V[q + nx] < 0) quad(id[q - 1 - sx], id[q - 1], id[q], id[q - sx], !s); if (s !== V[q + sx] < 0) quad(id[q - 1 - nx], id[q - nx], id[q], id[q - 1], !s);
  }
  return m;
}
/* where the surface sits, looking in from the front */
export const front = (f, x, y, z = .7) => { for (let i = 0; i < 40; i++) { const d = f(x, y, z); if (d < .002) break; z -= Math.max(.002, d * .7); } return z; };
export { smooth, mixc, tint };

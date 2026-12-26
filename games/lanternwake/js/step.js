/* Walking: a round body that slides along walls, trunks and corners, in small steps so that nothing is skipped at speed. */
import { hyp } from './mb.js';
const EDGE = [[1, 0], [-1, 0], [0, 1], [0, -1]];
/* push out of solid squares of side cs. hard(x, z) says whether the square holding that point is solid. */
export function easeCells(p, r, hard, cs) {
  let deep = 0; const cx = Math.floor(p.x / cs), cz = Math.floor(p.z / cs), n = Math.ceil(r / cs);
  if (hard(p.x, p.z)) { /* centre inside: leave by the nearest open side */
    const fx = p.x / cs - cx, fz = p.z / cs - cz; let best = 9, bx = 0, bz = 0; for (const [a, b] of EDGE) { const d = a > 0 ? 1 - fx : a < 0 ? fx : b > 0 ? 1 - fz : fz; if (d < best && !hard((cx + a + .5) * cs, (cz + b + .5) * cs)) { best = d; bx = a; bz = b; } }
    if (best > 8) return 9; p.x += bx * (best * cs + r); p.z += bz * (best * cs + r); return best * cs + r;
  }
  for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) {
    if (!i && !j) continue; const x0 = (cx + i) * cs, z0 = (cz + j) * cs; if (!hard(x0 + cs / 2, z0 + cs / 2)) continue;
    const qx = Math.max(x0, Math.min(x0 + cs, p.x)), qz = Math.max(z0, Math.min(z0 + cs, p.z)), dx = p.x - qx, dz = p.z - qz, d = hyp(dx, dz); if (d >= r || d < 1e-5) continue;
    const k = (r - d) / d; p.x += dx * k; p.z += dz * k; deep = Math.max(deep, r - d);
  }
  return deep;
}
const at = { x: 0, z: 0 };
/* move p by (dx, dz). ease(p, r) resolves contacts and returns the depth that is left */
export function walk(p, dx, dz, r, ease) {
  const n = Math.max(1, Math.ceil(hyp(dx, dz) / .16)); let was = null;
  for (let i = 0; i < n; i++) { const ox = p.x, oz = p.z; at.x = ox + dx / n; at.z = oz + dz / n; const left = ease(at, r); if (left > .06) { was ??= (() => { const q = { x: ox, z: oz }; return ease(q, r); })(); if (was <= .06) return; } p.x = at.x; p.z = at.z; }
}
/* walking square into something small: go round it, on whichever side is quicker, as long as the way beyond is open */
let side = 0, bend = 0, was = 0, lx = 0, lz = 0, dead = 9; const try1 = { x: 0, z: 0 }, try2 = { x: 0, z: 0 }, FAR = [1.1, 1.7, 2.4], TURNS = [.6, -.6, 1.05, -1.05, 1.45, -1.45];
export function stride(p, dx, dz, r, ease) {
  const x = p.x, z = p.z, want = hyp(dx, dz), way = Math.atan2(dx, dz); if (Math.cos(way - was) < .95) { bend = lx = lz = 0; } was = way; if (dead < 9 && Math.cos(way - dead) < .97) dead = 9;
  round(p, dx, dz, r, ease, want); const mx = p.x - x, mz = p.z - z;
  /* there and back again in the same corner: stand still there rather than shake, until the stick points elsewhere */
  if (want > .004 && mx * lx + mz * lz < -.2 * want * want) { p.x = x; p.z = z; dead = way; bend = lx = lz = 0; return; } lx = mx; lz = mz;
}
function round(p, dx, dz, r, ease, want) {
  const x = p.x, z = p.z;
  /* already going round something: come back to the line little by little, not from side to side */
  if (Math.abs(bend) > .08 && want > .004) { bend *= .94; const c = Math.cos(bend), s = Math.sin(bend); try1.x = x; try1.z = z; walk(try1, dx * c - dz * s, dx * s + dz * c, r, ease); if (hyp(try1.x - x, try1.z - z) > want * .86) { p.x = try1.x; p.z = try1.z; return; } }
  walk(p, dx, dz, r, ease); if (want < .004 || dead < 9) return; const kept = ((p.x - x) * dx + (p.z - z) * dz) / (want * want); if (kept > .55) { side *= .95; bend = 0; return; }
  const ux = dx / want, uz = dz / want; let open = false; for (const far of FAR) { const q = try2; q.x = x + ux * far; q.z = z + uz * far; if (ease(q, r) < .02) { open = true; break; } } if (!open) return;
  let best = kept + .05, bx = p.x, bz = p.z, bs = side, ba = 0; for (const a of TURNS) { const c = Math.cos(a), s = Math.sin(a), q = try2; q.x = x; q.z = z; walk(q, dx * c - dz * s, dx * s + dz * c, r, ease); const go = hyp(q.x - x, q.z - z) / want; if (go < .6) continue; const k = ((q.x - x) * dx + (q.z - z) * dz) / (want * want) + (Math.sign(a) === Math.sign(side) ? .6 : 0); if (k > best) { best = k; bx = q.x; bz = q.z; bs = Math.sign(a); ba = a; } }
  p.x = bx; p.z = bz; side = bs; bend = ba;
}

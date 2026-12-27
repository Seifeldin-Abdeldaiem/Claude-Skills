/* What stands behind a house is not drawn. Every house has a solid core, one box for the ground floor and one for the floors above; seen from the camera each of them
   throws a wedge of "nobody sees this" behind it. Each picture takes the few that hide most and leaves out whatever lies in such a wedge as a whole.
   The cores are drawn in by as much as the camera may move before the lists are made anew, so that nothing is ever missing at a corner. */
const IN = .66, MOST = 10, REACH = 62;
/* centre, half sizes, the way it is turned */
const boxes = []; let near = [], whose = null, hub = 1e9, W = new Float64Array(MOST * 7 * 4), many = 0; const sides = new Uint8Array(MOST), pick = [];
export const covers = { on: true, n: () => many };
/* core: [half width, half depth, foot, top] in the house's own measure, m: where it stands */
export function cover(core, m, scene = null) {
  const e = m.elements, s = Math.hypot(e[0], e[1], e[2]), c = e[0] / s, k = e[2] / s; if (Math.abs(e[1]) > .02 * s) return null; /* only what stands upright */
  const a = core[0] * s - IN, b = core[1] * s - IN, y0 = e[13] + core[2] * s - 2, y1 = e[13] + core[3] * s - IN * .75; if (a < .5 || b < .5) return null;
  const o = { x: e[12], z: e[14], a, b, y0, y1, c, s: k, scene, on: true, v: 0 }; boxes.push(o); hub = 1e9; return o;
}
export function uncover(l) { for (const o of l) { const i = boxes.indexOf(o); if (i >= 0) boxes.splice(i, 1); } hub = 1e9; }
const plane = (i, ax, ay, az, d) => { const l = Math.hypot(ax, ay, az) || 1; W[i] = ax / l; W[i + 1] = ay / l; W[i + 2] = az / l; W[i + 3] = d / l; };
/* cx..: the camera, h..: the one it looks after. A house between the two is cut open and hides nothing */
export function aim(cx, cy, cz, hx, hy, hz, scene = null) {
  many = 0; if (!covers.on) return; const u = Math.floor(cx / 8) * 4096 + Math.floor(cz / 8); if (u !== hub || scene !== whose) { hub = u; whose = scene; near = boxes.filter(o => o.scene === scene && Math.hypot(o.x - cx, o.z - cz) < REACH + 12); }
  pick.length = 0; const vx = hx - cx, vy = hy - cy, vz = hz - cz, vq = vx * vx + vy * vy + vz * vz || 1;
  for (const o of near) {
    if (!o.on || cy > o.y1 + 14) continue; const dx = o.x - cx, dz = o.z - cz, d = Math.hypot(dx, dz), R = Math.max(o.a, o.b) + IN + 1.6; if (d > REACH) continue; if (dx * vx + dz * vz < -R * Math.hypot(vx, vz)) continue;
    { const my = (o.y0 + o.y1) / 2 + 1, t = Math.max(0, Math.min(1, (dx * vx + (my - cy) * vy + dz * vz) / vq)); if (Math.hypot(dx - vx * t, dz - vz * t) < R + 2.4 && d < 32) continue; }
    o.v = (o.a + o.b) * Math.max(.2, o.y1 - Math.min(cy, o.y1) + 2.2) / (d * d); let i = pick.length; if (i >= MOST && pick[i - 1].v >= o.v) continue; if (i >= MOST) i = MOST - 1; while (i > 0 && pick[i - 1].v < o.v) { pick[i] = pick[i - 1]; i--; } pick[i] = o;
  }
  for (const o of pick) {
    /* the camera in the measure of the box */ const dx = cx - o.x, dz = cz - o.z, X = dx * o.c + dz * o.s, Z = -dx * o.s + dz * o.c, { a, b } = o; let n = 0; const at = many * 28; if (Math.abs(X) <= a + .3 && Math.abs(Z) <= b + .3) continue;
    const put = (nx, nz, px, pz) => { /* an upright plane: inside is positive */ const wx = nx * o.c - nz * o.s, wz = nx * o.s + nz * o.c, qx = o.x + px * o.c - pz * o.s, qz = o.z + px * o.s + pz * o.c; plane(at + n++ * 4, wx, 0, wz, -(wx * qx + wz * qz)); };
    /* the sides that face the camera: whatever hides must lie beyond them */ if (X > a) put(-1, 0, a, 0); else if (X < -a) put(1, 0, -a, 0); if (Z > b) put(0, -1, 0, b); else if (Z < -b) put(0, 1, 0, -b);
    /* the two corners at the rim, as seen from here */ let l = null, r = null, la = 1e9, ra = -1e9; const mid = Math.atan2(-Z, -X); for (const [px, pz] of [[a, b], [a, -b], [-a, b], [-a, -b]]) { let q = Math.atan2(pz - Z, px - X) - mid; q = Math.atan2(Math.sin(q), Math.cos(q)); if (q < la) { la = q; l = [px, pz]; } if (q > ra) { ra = q; r = [px, pz]; } }
    { const ex = l[0] - X, ez = l[1] - Z; put(-ez, ex, X, Z); } { const ex = r[0] - X, ez = r[1] - Z; put(ez, -ex, X, Z); }
    /* the upper edges: one plane over each side that faces the camera; seen from above, the box also hides ground behind its far rim */
    if (cy < o.y1) { /* from below the top: everything up to the rays over the front rims */ for (const [f, px, pz, nx, nz] of [[X > a, a, 0, -1, 0], [X < -a, -a, 0, 1, 0], [Z > b, 0, b, 0, -1], [Z < -b, 0, -b, 0, 1]]) if (f) { const dist = Math.abs(nx ? X - px : Z - pz), up = o.y1 - cy, wx = nx * o.c - nz * o.s, wz = nx * o.s + nz * o.c; /* y - cy <= up/dist * (depth along n) */ const k = up / dist; plane(at + n++ * 4, wx * k, -1, wz * k, cy - k * (wx * cx + wz * cz)); } }
    else { /* from above it: below the rays over the rims farthest off */ for (const [f, px, pz, nx, nz] of [[X > a, -a, 0, -1, 0], [X < -a, a, 0, 1, 0], [Z > b, 0, -b, 0, -1], [Z < -b, 0, b, 0, 1]]) if (f) { const dist = Math.abs(nx ? X - px : Z - pz), k = (o.y1 - cy) / dist, wx = nx * o.c - nz * o.s, wz = nx * o.s + nz * o.c; plane(at + n++ * 4, wx * k, -1, wz * k, cy - k * (wx * cx + wz * cz)); } plane(at + n++ * 4, 0, -1, 0, o.y1); }
    sides[many++] = n;
  }
}
/* is this ball hidden as a whole? */
export function hidden(x, y, z, r) {
  for (let i = 0; i < many; i++) { const at = i * 28, e = at + sides[i] * 4; let q = at; for (; q < e; q += 4) if (W[q] * x + W[q + 1] * y + W[q + 2] * z + W[q + 3] < r) break; if (q === e) return true; } return false;
}

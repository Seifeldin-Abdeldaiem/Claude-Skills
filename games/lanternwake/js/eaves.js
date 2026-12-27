/* What the camera knows about roofs. Every house is a few simple shapes: a floor with its walls, a skirt of eaves round it, and a gable on top.
   The lens may look in under an eave or past a corner, but it may not stand behind a whole roof: over() says whether a point is inside one. */
const EAVE = .92, CELL = 8, grid = new Map(), key = (a, b) => a * 4096 + b, none = [];
/* cores: the floors of one house, as build.js gives them, m: where it stands */
export function eaves(cores, m) {
  const e = m.elements, s = Math.hypot(e[0], e[1], e[2]); if (Math.abs(e[1]) > .02 * s) return []; const c = e[0] / s, k = e[2] / s, n = cores.length;
  return cores.map((q, i) => {
    const a = q[0] * s, b = q[1] * s, u0 = (q[4] || 0) * s, v0 = (q[5] || 0) * s, o = { x: e[12] + u0 * c - v0 * k, z: e[14] + u0 * k + v0 * c, a, b, c, s: k, turn: q[6] || 0, T: e[13] + q[3] * s, last: i === n - 1, on: true, cells: [] }; o.rise = o.last ? Math.min(5, (o.turn ? a : b) + 1.05) : .8;
    const r = Math.hypot(a, b) + EAVE; for (let u = Math.floor((o.x - r) / CELL); u <= Math.floor((o.x + r) / CELL); u++) for (let v = Math.floor((o.z - r) / CELL); v <= Math.floor((o.z + r) / CELL); v++) { const g = key(u, v); let l = grid.get(g); if (!l) grid.set(g, l = []); l.push(o); o.cells.push(l); }
    return o;
  });
}
export function uneaves(l) { for (const o of l) for (const c of o.cells) { const i = c.indexOf(o); if (i >= 0) c.splice(i, 1); } }
export function over(x, z, y) {
  for (const o of grid.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) || none) {
    if (!o.on || y > o.T + o.rise) continue; const dx = x - o.x, dz = z - o.z, X = Math.abs(dx * o.c + dz * o.s), Z = Math.abs(-dx * o.s + dz * o.c); if (X > o.a + EAVE || Z > o.b + EAVE) continue; const g = o.turn ? X / (o.a + EAVE) : Z / (o.b + EAVE);
    if (X < o.a && Z < o.b) { if (y < o.T + (o.last ? o.rise * (1 - g) : .1)) return true; }
    else if (y > o.T - .55 && y < o.T + (o.last ? o.rise * (1 - g) + .1 : .7)) return true;
  }
  return false;
}

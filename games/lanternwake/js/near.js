/* The few things around the player, out of a long list. Asking every tree on the island every step how far away it is costs more than walking does;
   so a short list is kept, and made anew only after a few paces (or when the long list changes, or now and then for things that move by themselves). */
export function closeBy(list, reach, me, every = 90) {
  const out = []; let x = 1e9, z = 1e9, n = -1, age = 0, last;
  return (at = me) => {
    const a = at.x - x, b = at.z - z; if (list.length === n && list[n - 1] === last && a * a + b * b < 9 && ++age < every) return out;
    x = at.x; z = at.z; n = list.length; last = list[n - 1]; age = 0; out.length = 0; const r = (reach + 3) * (reach + 3); for (let i = 0; i < n; i++) { const o = list[i], c = o.x - x, d = o.z - z; if (c * c + d * d < r) out.push(o); } return out;
  };
}
/* the nearest of them within its own reach, or r */
export function nearest(list, x, z, r, ok) { let b = null, bd = 1e9; for (let i = 0; i < list.length; i++) { const o = list[i], c = o.x - x, d = o.z - z, q = c * c + d * d, m = r || o.r; if (q < bd && q < m * m && (!ok || ok(o))) { bd = q; b = o; } } return b; }

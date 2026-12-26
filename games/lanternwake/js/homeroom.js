/* The room of your own house: putting what comes with a stage into a room that may already be full of furniture. */
import { FURN, size } from './decor.js';
import { STAGES, OWN, BRINGS, furnish } from './homes.js';

const layer = id => FURN[id].wall ? 'w' : FURN[id].hang ? 'h' : FURN[id].flat ? 'f' : 's';
const lap = (a, b) => a[0] < b[0] + b[2] - .01 && b[0] < a[0] + a[2] - .01 && a[1] < b[1] + b[3] - .01 && b[1] < a[1] + a[3] - .01;
/* nobody sets a lamp or a pot down square to the wall: loose things stand a little turned, always the same way in the same place */
export const askew = (it, F) => { if (F.wall || F.hang) return 0; const k = F.t === 'Green' ? .34 : F.t === 'Lights' ? .22 : F.flat ? .10 : it[0] === 'duo' ? .07 : 0, h = Math.sin(it[1] * 12.9 + it[2] * 78.2) * 43758.5; return k * ((h - Math.floor(h)) * 2 - 1); };
/* ---- on the walls: never across a window, and not behind a cupboard ---- */
const TALL = ['pantry', 'shelf', 'dresser', 'screen', 'part', 'ladder', 'bamboo', 'maple'], along = i => { const [w, d] = size(i[0], i[3]); return i[3] % 2 ? [i[2], d] : [i[1], w]; };
/* windows stand where roomwares.js puts them: every bay of the back wall but the middle one, every other bay at the sides */
function pane(r, a, l, W, D) { const Q = r ? D : W, n = Math.max(2, Math.round(Q / 2.3)), ww = Math.min(1.5, Q / n - .4) / 2 + .10; for (let i = 0; i < n; i++) { if (r === 0 ? i === n >> 1 : r === 1 ? i % 2 : i % 2 === 0) continue; let c = (i + .5) * Q / n; if (r === 1) c = Q - c; if (a < c + ww && a + l > c - ww) return true; } return false; }
/* a post of the wall runs through it */
const post = (r, a, l, W, D) => { const Q = r ? D : W, n = Math.max(2, Math.round(Q / 2.3)); for (let i = 1; i < n; i++) if (i * Q / n > a + .1 && i * Q / n < a + l - .1) return true; return false; };
export function hang(items, [id, x0, z0, r0], W, D) {
  const F = FURN[id], solid = items.filter(i => FURN[i[0]] && (FURN[i[0]].wall || TALL.includes(i[0]))).map(i => [i[1], i[2], ...size(i[0], i[3])]); let best = null, bd = 1e9;
  for (const r of [0, 1, 3]) { const Q = r ? D : W; for (let a = r ? 0 : .5; a + F.w <= Q - .5; a += .5) { const x = r === 0 ? a : r === 1 ? 0 : W - F.d, z = r ? a : 0, e = Math.hypot(x - x0, z - z0) + (r === r0 ? 0 : 4) + (post(r, a, F.w, W, D) ? 3 : 0); if (e >= bd || pane(r, a, F.w, W, D) || solid.some(q => lap([x, z, ...size(id, r)], q))) continue; bd = e; best = [id, x, z, r]; } }
  return best;
}
const behind = (i, items) => { const b = [i[1], i[2], ...size(i[0], i[3])]; return items.some(q => q !== i && TALL.includes(q[0]) && lap(b, [q[1], q[2], ...size(q[0], q[3])])); };
/* one stage of building: the walls move out and take along what hangs there, the new things come in, and what is now across a window or behind a cupboard
   finds a new place. What you hung like that yourself stays */
function step(data, st) {
  const items = data.items, [W, D] = STAGES[st].room, [w0, d0] = st ? STAGES[st - 1].room : [W, D], bad = (i, w, d) => { const [a, l] = along(i); return pane(i[3], a, l, w, d) || behind(i, items); };
  const on = (i, w, d) => post(i[3], ...along(i), w, d), kept = items.filter(i => FURN[i[0]]?.wall && !bad(i, w0, d0)), clear = kept.filter(i => !on(i, w0, d0)); for (const i of items) if (FURN[i[0]]?.wall && i[3] === 3) i[1] = W - FURN[i[0]].d;
  const again = () => { for (const i of kept) if (bad(i, W, D) || (clear.includes(i) && on(i, W, D))) { const q = hang(items.filter(o => o !== i), i, W, D); if (q) { i[1] = q[1]; i[2] = q[2]; i[3] = q[3]; } } }; again(); const n = furnish(data, st - 1, st, put); again(); return n;
}
/* the free place nearest to where the piece would like to stand, out of the way of the door */
export function put(items, [id, x0, z0, r], W, D) {
  if (FURN[id].wall) return hang(items, [id, x0, z0, r], W, D);
  const [w, d] = size(id, r), L = layer(id), rest = items.filter(i => FURN[i[0]] && layer(i[0]) === L).map(i => [i[1], i[2], ...size(i[0], i[3])]); if (L === 's') rest.push([W / 2 - .75, D - 1.5, 1.5, 1.5]);
  let best = null, bd = 1e9; for (let z = 0; z + d <= D; z += .5) for (let x = 0; x + w <= W; x += .5) { const e = Math.hypot(x - x0, z - z0); if (e < bd && !rest.some(q => lap([x, z, w, d], q))) { bd = e; best = [id, x, z, r]; } } return best;
}
/* a room always has what its stage brings, whatever became of the save it was in */
export function outfit(data, stage, from = null) {
  if (!data) return 0; const has = id => data.items.some(i => i[0] === id || (id === 'mat' && i[0] === 'dbed')); let n = 0; if (from !== null || !data.items.length) for (let k = (from ?? -1) + 1; k <= stage; k++) n += step(data, k);
  const [W, D] = STAGES[stage].room; OWN.forEach((id, k) => { if ([0, 0, 1, 3, 4, 5][k] > stage || has(id)) return; const q = put(data.items, [id === 'mat' && stage ? 'dbed' : id, .5, .5, 0], W, D); if (q) { data.items.push(q); n++; } }); return n;
}
/* a room from before there was anything on the walls gets, once, what its stages would have hung there, and a rug if the floor is bare */
export function late(data, stage) {
  if (!data) return 0; const [W, D] = STAGES[stage].room, has = id => data.items.some(i => i[0] === id), bare = !data.items.some(i => FURN[i[0]]?.flat && i[0] !== 'mat'); let n = 0;
  for (let s = 0; s <= stage; s++) for (const p of BRINGS[s]) { if (!(FURN[p[0]].wall || (bare && s < 3 && FURN[p[0]].flat && p[0] !== 'mat')) || has(p[0])) continue; const q = put(data.items, p[3] === 3 ? [p[0], W - FURN[p[0]].d, p[2], 3] : p, W, D); if (q) { data.items.push(q); n++; } }
  return n;
}

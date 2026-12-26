/* The room of your own house: putting what comes with a stage into a room that may already be full of furniture. */
import { FURN, size } from './decor.js';
import { STAGES, OWN, furnish } from './homes.js';

const layer = id => FURN[id].wall ? 'w' : FURN[id].hang ? 'h' : FURN[id].flat ? 'f' : 's';
const lap = (a, b) => a[0] < b[0] + b[2] - .01 && b[0] < a[0] + a[2] - .01 && a[1] < b[1] + b[3] - .01 && b[1] < a[1] + a[3] - .01;
/* nobody sets a lamp or a pot down square to the wall: loose things stand a little turned, always the same way in the same place */
export const askew = (it, F) => { if (F.wall || F.hang) return 0; const k = F.t === 'Green' ? .34 : F.t === 'Lights' ? .22 : F.flat ? .10 : it[0] === 'duo' ? .07 : 0, h = Math.sin(it[1] * 12.9 + it[2] * 78.2) * 43758.5; return k * ((h - Math.floor(h)) * 2 - 1); };
/* the free place nearest to where the piece would like to stand, out of the way of the door */
export function put(items, [id, x0, z0, r], W, D) {
  const [w, d] = size(id, r), L = layer(id), rest = items.filter(i => FURN[i[0]] && layer(i[0]) === L).map(i => [i[1], i[2], ...size(i[0], i[3])]); if (L === 's') rest.push([W / 2 - .75, D - 1.5, 1.5, 1.5]);
  let best = null, bd = 1e9; for (let z = 0; z + d <= D; z += .5) for (let x = 0; x + w <= W; x += .5) { const e = Math.hypot(x - x0, z - z0); if (e < bd && !rest.some(q => lap([x, z, w, d], q))) { bd = e; best = [id, x, z, r]; } } return best;
}
/* a room always has what its stage brings, whatever became of the save it was in */
export function outfit(data, stage, from = null) {
  if (!data) return 0; const has = id => data.items.some(i => i[0] === id || (id === 'mat' && i[0] === 'dbed')); let n = 0; if (from !== null) n = furnish(data, from, stage, put); else if (!data.items.length) n = furnish(data, -1, stage, put);
  const [W, D] = STAGES[stage].room; OWN.forEach((id, k) => { if ([0, 0, 1, 3, 4, 5][k] > stage || has(id)) return; const q = put(data.items, [id === 'mat' && stage ? 'dbed' : id, .5, .5, 0], W, D); if (q) { data.items.push(q); n++; } }); return n;
}

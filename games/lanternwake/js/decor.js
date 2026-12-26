/* Furniture, wallpapers and floors for the rooms you can walk into. Models face +z; sizes are in metres. */
import { MB, L, C, tint } from './mb.js';
import { HOMEWARE } from './homeware.js';
import { FIT, wayOf } from './fittings.js';
import { WALLFIT, WALLWARE } from './homewalls.js';
Object.assign(FIT, WALLFIT);

const WARM = [1, .52, .19], AM = [1, .64, .30], RED = [1, .34, .14];

/* t tab, w/d footprint, cost, cosy points, li lights, seats [x,z,facing], sol solid part [x,z,w,d] (false: walk over it), wall: hangs on a wall */
export const FURN = {
  duo: { n: 'Table for two', t: 'Seating', w: 1.5, d: 2.5, cost: 0, cosy: 2, seats: [[0, .82, Math.PI], [0, -.82, 0]], sol: [0, 0, 1.1, .9] },
  indigo: { n: 'Indigo table', t: 'Seating', w: 1.5, d: 2.5, cost: 45, cosy: 3, seats: [[0, .82, Math.PI], [0, -.82, 0]], sol: [0, 0, 1.1, .9], li: [[-.34, .6, 0, AM, .9, 3]] },
  long: { n: 'Long table', t: 'Seating', w: 2.5, d: 2.5, cost: 90, cosy: 4, seats: [[-.6, .82, Math.PI], [.6, .82, Math.PI], [-.6, -.82, 0], [.6, -.82, 0]], sol: [0, 0, 2.3, .9] },
  kotatsu: { n: 'Kotatsu', t: 'Seating', w: 2.5, d: 2.5, cost: 160, cosy: 9, seats: [[0, .95, Math.PI], [0, -.95, 0], [.95, 0, -Math.PI / 2], [-.95, 0, Math.PI / 2]], sol: [0, 0, 1.4, 1.4], li: [[0, 1.2, 0, AM, .8, 3.2]] },
  rug: { n: 'Round rug', t: 'Comfort', w: 2.5, d: 2.5, cost: 25, cosy: 3, sol: false, flat: 1 },
  runner: { n: 'Woven runner', t: 'Comfort', w: 1.5, d: 3.5, cost: 30, cosy: 3, sol: false, flat: 1 },
  futon: { n: 'Futon', t: 'Comfort', w: 1.5, d: 2.5, cost: 60, cosy: 7, sol: [0, 0, 1.2, 2] },
  cat: { n: 'Sleeping cat', t: 'Comfort', w: 1, d: 1, cost: 80, cosy: 10, sol: false },
  lampF: { n: 'Paper floor lamp', t: 'Lights', w: .5, d: .5, cost: 20, cosy: 4, sol: [0, 0, .3, .3], li: [[0, .9, 0, WARM, 2.2, 6]] },
  andonI: { n: 'Shoji lamp', t: 'Lights', w: .5, d: .5, cost: 15, cosy: 3, sol: [0, 0, .3, .3], li: [[0, .45, 0, WARM, 1.6, 4.6]] },
  pend: { n: 'Hanging lanterns', t: 'Lights', w: 1.5, d: .5, cost: 35, cosy: 5, sol: false, hang: 1, li: [[-.45, 1.9, 0, WARM, 1.8, 5.5], [.45, 1.7, 0, RED, 1.5, 5]] },
  irori: { n: 'Sunken hearth', t: 'Lights', w: 2, d: 2, cost: 140, cosy: 12, sol: [0, 0, 1.4, 1.4], fire: 1, li: [[0, .6, 0, [1, .42, .12], 3.4, 6.5]] },
  candles: { n: 'Candle tray', t: 'Lights', w: .5, d: .5, cost: 10, cosy: 2, sol: false, li: [[0, .3, 0, AM, .9, 3]] },
  bonsai: { n: 'Bonsai', t: 'Green', w: .5, d: .5, cost: 35, cosy: 5 },
  fern: { n: 'Potted fern', t: 'Green', w: .5, d: .5, cost: 15, cosy: 3 },
  bamboo: { n: 'Indoor bamboo', t: 'Green', w: .5, d: .5, cost: 25, cosy: 4 },
  maple: { n: 'Potted maple', t: 'Green', w: 1, d: 1, cost: 55, cosy: 6, sol: [0, 0, .5, .5] },
  ikebana: { n: 'Flower vase', t: 'Green', w: .5, d: .5, cost: 20, cosy: 4 },
  tansu: { n: 'Tansu chest', t: 'Decor', w: 1, d: .5, cost: 50, cosy: 4 },
  shelf: { n: 'Bookshelf', t: 'Decor', w: 1.5, d: .5, cost: 65, cosy: 6 },
  dresser: { n: 'Crockery shelf', t: 'Decor', w: 1.5, d: .5, cost: 70, cosy: 6 },
  screen: { n: 'Folding screen', t: 'Decor', w: 2, d: .5, cost: 90, cosy: 8 },
  scroll: { n: 'Wall scroll', t: 'Decor', w: .5, d: .5, cost: 25, cosy: 4, sol: false, wall: 1 },
  kite: { n: 'Carp banner', t: 'Decor', w: 1.5, d: .5, cost: 30, cosy: 4, sol: false, wall: 1 },
  neko: { n: 'Lucky cat', t: 'Decor', w: .5, d: .5, cost: 60, cosy: 7 },
  sake: { n: 'Sake barrels', t: 'Decor', w: 1.5, d: 1, cost: 40, cosy: 4 },
  koto: { n: 'Koto', t: 'Decor', w: 2, d: .5, cost: 75, cosy: 7, act: 'koto' },
  fishb: { n: 'Goldfish bowl', t: 'Decor', w: .5, d: .5, cost: 35, cosy: 5 },
  desk: { n: 'Writing desk', t: 'Decor', w: 1.5, d: 1.5, cost: 45, cosy: 5, sol: [0, -.2, 1.2, .7], li: [[.42, .7, -.3, AM, .9, 3]] },
  drums: { n: 'Taiko drum', t: 'Decor', w: 1, d: 1, cost: 85, cosy: 5, act: 'drum' },
  casks: { n: 'Pickle barrel', t: 'Decor', w: 1, d: 1, cost: 12, cosy: 2, sol: [0, 0, .7, .7] },
  ...HOMEWARE,
  ...WALLWARE,
};
export const TABS = ['Seating', 'Lights', 'Green', 'Comfort', 'Decor', 'Walls', 'Floor'];
export const WALLS = [
  { n: 'Warm plaster', c: 0xd9bc8c, l: L.plaster, w: 0x6a4630, cost: 0, cosy: 2 }, { n: 'Indigo waves', c: 0x2c4670, l: L.wave, w: 0x4a3022, cost: 60, cosy: 6 }, { n: 'Blossom', c: 0xb86a72, l: L.blossom, w: 0x5a3626, cost: 60, cosy: 6 },
  { n: 'Moss star', c: 0x4a6a4a, l: L.star, w: 0x5a3a28, cost: 60, cosy: 6 }, { n: 'Red lacquer', c: 0x8a2f28, l: L.arrow, w: 0x2c1c18, cost: 90, cosy: 8 }, { n: 'Cedar boards', c: 0x8a5a3a, l: L.wood, w: 0x4a3022, cost: 40, cosy: 5 }, { n: 'Night sky', c: 0x232a4a, l: L.star, w: 0x2c2430, cost: 120, cosy: 9 },
];
export const FLOORS = [
  { n: 'Pine boards', k: 'plank', c: 0x8a5a38, cost: 0, cosy: 2 }, { n: 'Tatami', k: 'tatami', c: 0xb0a45e, cost: 50, cosy: 6 }, { n: 'Dark cedar', k: 'plank', c: 0x4a2c20, cost: 50, cosy: 5 }, { n: 'Honey oak', k: 'plank', c: 0xb07a42, cost: 60, cosy: 6 }, { n: 'Slate', k: 'stone', c: 0x7a7a80, cost: 40, cosy: 3 }, { n: 'Terracotta', k: 'stone', c: 0xa8603c, cost: 70, cosy: 5 },
];
export const size = (id, r) => r % 2 ? [FURN[id].d, FURN[id].w] : [FURN[id].w, FURN[id].d];
const cache = {};
export function model(id) { return cache[id] ??= (() => { const k = 500 + Object.keys(FURN).indexOf(id); if (FIT[id]) return wayOf(id, k); const m = new MB(k); FURN[id].f(m); return m.geo(); })(); }
/* repeats of one piece count for less, so a mix of things feels cosier than twenty lamps */
export function cosiness(r) { const n = {}; let s = WALLS[r.wall].cosy + FLOORS[r.floor].cosy; for (const [id] of r.items) { n[id] = (n[id] || 0) + 1; s += (FURN[id]?.cosy || 0) * Math.pow(.62, n[id] - 1); } return Math.round(s); }
export const cosyStars = s => Math.min(5, Math.floor(s / 14));

/* the shell: floor, walls with shoji windows, beams and ceiling. Front and ceiling are separate so the decorating view can hide them */
export { shellOf as shell } from './roomwares.js';

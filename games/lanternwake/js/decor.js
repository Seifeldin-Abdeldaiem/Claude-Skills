/* Furniture, wallpapers and floors for the rooms you can walk into. Models face +z; sizes are in metres. */
import { MB, L, C, tint, mixc } from './mb.js';
import { HOMEWARE } from './homeware.js';
import { FIT, wayOf } from './fittings.js';

const DARK = 0x3a261c, WOOD = 0x6a4630, RAIL = 0x7c5238, HONEY = 0x9a6a40, PAPER = 0xffc46c, BRASS = 0xc9973f;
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
export function shell(o) {
  const { w, d, h = 3.3, door = 0 } = o, WL = WALLS[o.wall], FL = FLOORS[o.floor], fl = new MB(1), back = new MB(2), front = new MB(3), top = new MB(4), R = fl.R, wd = C(WL.w);
  if (FL.k === 'plank') { const pw = .24; for (let x = -w / 2 + pw / 2; x < w / 2; x += pw) for (let z = -d / 2 - R() * 1.6; z < d / 2;) { const l = 1.8 + R() * 1.6, a = Math.max(z, -d / 2), b = Math.min(z + l, d / 2); if (b > a) fl.box(x, -.05, (a + b) / 2, pw - .008, .1, b - a - .008, FL.c); z += l; } }
  else if (FL.k === 'tatami') { for (let i = 0, x = -w / 2; x < w / 2 - .01; x += 2, i++) for (let j = 0, z = -d / 2; z < d / 2 - .01; z += 1, j++) { const o2 = i % 2 ? 0 : 0, tw = Math.min(2, w / 2 - x), td = Math.min(1, d / 2 - z); void o2; fl.box(x + tw / 2, -.05, z + td / 2, tw - .01, .1, td - .01, tint(C(FL.c), .86 + ((i + j) % 2) * .14 + R() * .08), L.knit); for (const s of [-1, 1]) fl.box(x + tw / 2, .001, z + td / 2 + s * (td / 2 - .035), tw - .01, .01, .06, 0x2f4a3a, L.star); } }
  else for (let z = -d / 2, j = 0; z < d / 2 - .01; z += .8, j++) for (let x = -w / 2 - (j % 2) * .5; x < w / 2 - .01; x += 1) { const a = Math.max(x, -w / 2), b = Math.min(x + 1, w / 2), td = Math.min(.8, d / 2 - z); if (b - a > .05) fl.box((a + b) / 2, -.05, z + td / 2, b - a - .02, .1, td - .02, tint(C(FL.c), .75 + R() * .4), L.rock); }
  const wall = (m, W, win) => {                       // local: x along the wall, +z into the room
    m.box(0, h / 2, -.06, W, h, .1, C(WL.c), WL.l, { ao: .8 }); m.box(0, .45, .01, W, .9, .06, tint(wd, 1.1)); for (let x = -W / 2 + .16; x < W / 2; x += .32) m.box(x, .45, .045, .025, .86, .02, tint(wd, .6));
    m.box(0, .92, .04, W, .09, .12, wd); m.box(0, .06, .04, W, .12, .1, tint(wd, .7)); m.box(0, h - .12, .05, W, .22, .16, wd); const n = Math.max(2, Math.round(W / 2.3)); for (let i = 0; i <= n; i++) m.box(-W / 2 + i * W / n, h / 2, .05, .16, h, .18, wd);
    for (let i = 0; i < n; i++) if (win(i, n)) { const x = -W / 2 + (i + .5) * W / n, ww = Math.min(1.5, W / n - .4); m.box(x, 1.72, .0, ww + .14, 1.24, .08, wd); m.grid(2, 2, (u, v) => [x + (u - .5) * ww, 1.72 + (v - .5) * 1.1, .05, u, v, .75 + .3 * v], C(0x3c74a6), L.plain, { e: .62 }); for (let k = 0; k <= 4; k++) m.box(x + (k / 4 - .5) * ww, 1.72, .065, .026, 1.1, .03, tint(wd, .8)); for (let k = 0; k <= 4; k++) m.box(x, 1.72 + (k / 4 - .5) * 1.1, .065, ww, .026, .03, tint(wd, .8)); }
  };
  back.push(0, 0, -d / 2); wall(back, w, o.windows || ((i, n) => i !== n >> 1)); back.pop(); back.push(-w / 2, 0, 0, Math.PI / 2); wall(back, d, i => i % 2 === 0); back.pop(); back.push(w / 2, 0, 0, -Math.PI / 2); wall(back, d, i => i % 2 === 1); back.pop();
  /* entrance: split curtain over a lit doorway */
  const dw = 1.7, side = (w - dw) / 2; for (const s of [-1, 1]) { front.push(s * (dw / 2 + side / 2) + 0, 0, d / 2, Math.PI); wall(front, side, () => true); front.pop(); } front.push(door, 0, d / 2, Math.PI); front.box(0, h - .45, .02, dw + .2, .9, .16, C(WL.c), WL.l); front.box(0, h - .92, .05, dw + .2, .12, .2, wd); front.grid(2, 2, (u, v) => [(u - .5) * dw, v * (h - .9), -.35, u, v, .4 + v * .4], C(0x2f5f94), L.plain, { e: .5 }); for (let k = 0; k < 4; k++) front.grid(5, 7, (u, v) => [(k - 1.5 + (u - .5) * .94) * dw / 4, h - 1.0 - v * .85, .09 + Math.sin(u * 6 + k) * .02 + v * .03, u * .5 + k * .5, v, 1 - v * .12], C(o.noren || 0x9c2f28), L.wave, { flip: true }); front.box(0, .03, .25, dw, .06, .5, tint(wd, .8)); front.pop();
  for (let x = -w / 2 + .3; x < w / 2; x += .6) top.box(x, h + .05, 0, .58, .06, d, tint(wd, .55)); for (let z = -d / 2 + 1; z < d / 2; z += 1.8) top.box(0, h - .06, z, w, .24, .22, tint(wd, .9)); top.box(0, h - .28, 0, .26, .26, d, tint(wd, .8));
  return { fl: fl.geo(), back: back.geo(), front: front.geo(), top: top.geo() };
}

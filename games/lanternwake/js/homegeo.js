/* PLACEHOLDER. The outside of your house in its six stages; the real models take the place of this file.
   homeGeo(stage 0..5) returns one geometry: standing on y = 0, middle of the footprint at 0,0, door in the middle of the +z side.
   Footprints in metres: 4x4, 6x6, 8x7, 10x8, 10x9, 12x10.
   Two things may be told along, both optional: geo.userData.li, lights like the ones a house in build.js has, and geo.userData.lamp = [x, y, z], where the tower lamp burns. */
import { MB, L, C, tint } from './mb.js';
import { house, chochin, barrel, crate } from './build.js';

const WOOD = 0x6b4630, RAIL = 0x8a5c3a, STONE = 0x8c8479, PAPER = 0xffc777, HAY = 0xb59a58;
function lean() {
  const m = new MB(601); m.box(0, .06, -.2, 3.5, .16, 3.2, STONE, L.rock); for (let x = -1.6; x < 1.65; x += .24) m.box(x, .17, -.2, .22, .07, 3.0, RAIL);
  for (const x of [-1.55, 1.55]) { m.cyl(x, .1, 1.15, .085, .075, 2.35, WOOD, L.wood, { seg: 9 }); m.cyl(x, .1, -1.6, .085, .075, 1.55, WOOD, L.wood, { seg: 9 }); }
  m.box(0, .95, -1.62, 3.1, 1.6, .1, tint(C(RAIL), .8)); for (const s of [-1, 1]) { m.box(s * 1.58, .95, -.75, .1, 1.6, 1.7, tint(C(RAIL), .85)); m.box(s * 1.58, .55, .6, .1, .8, 1.0, tint(C(RAIL), .8)); }
  m.box(0, 2.42, 1.2, 3.7, .13, .13, WOOD); m.box(0, 1.62, -1.65, 3.7, .13, .13, WOOD);
  for (let i = 0; i < 9; i++) { const t = i / 8; m.box(0, 1.72 + t * .92, -2.0 + t * 3.75, 4.1 - (i % 2) * .08, .16, .62, tint(C(HAY), .82 + (i % 3) * .1), L.thatch, { rx: -.24 }); }
  m.box(.0, .27, -.75, 1.0, .1, 1.7, C(0xd8c48c), L.knit); m.box(0, .36, -1.35, .7, .14, .3, C(0xb5402c), L.blossom); chochin(m, 1.15, 2.4, 1.3, .2, PAPER, 3.8, .12); m.push(-1.75, 0, 1.5); barrel(m); m.pop(); m.push(1.75, 0, .4, .4); crate(m, .5); m.pop(); m.box(0, .08, 1.55, 1.3, .16, .5, STONE, L.rock);
  const g = m.geo(); g.userData.li = [{ x: 0, y: 1.5, z: 1.5, c: [1, .52, .19], i: 2.2, r: 7 }]; return g;
}
export function homeGeo(stage) {
  if (stage < 1) return lean(); const s = Math.min(5, stage | 0), [w, d, n, o] = [null, [4.4, 4.2, 1, { roof: 0x6a4a3a, thatch: true }], [6.4, 5.2, 1, {}], [8.4, 6.2, 1, {}], [8.4, 7.2, 2, {}], [10.4, 8.2, 2, {}]][s];
  const q = house(610 + s, w, d, n, o); if (s === 5) { const m = new MB(619), T = q.h + 1.4; m.box(0, T - .4, -1.4, 2.4, 2.4, 2.4, WOOD); m.box(0, T + 1.5, -1.4, 1.7, 1.5, 1.7, C(PAPER), L.plain, { e: 3 }); for (const a of [-1, 1]) for (const b of [-1, 1]) m.box(a * .9, T + 1.5, -1.4 + b * .9, .14, 1.7, .14, WOOD); m.box(0, T + 2.4, -1.4, 2.9, .2, 2.9, WOOD); m.box(0, T + 2.65, -1.4, 1.7, .35, 1.7, WOOD); const g = join(q.geo, m.geo()); g.userData.li = q.li; g.userData.lamp = [0, T + 1.5, -1.4]; return g; }
  q.geo.userData.li = q.li; return q.geo;
}
function join(a, b) { const g = a.clone(), n = a.attributes.position.count; for (const k in a.attributes) { const p = a.attributes[k], q = b.attributes[k], A = new p.array.constructor(p.array.length + q.array.length); A.set(p.array); A.set(q.array, p.array.length); g.setAttribute(k, new p.constructor(A, p.itemSize, p.normalized)); } const i = [...a.index.array, ...Array.from(b.index.array, v => v + n)]; g.setIndex(i); g.computeBoundingSphere(); g.computeBoundingBox(); return g; }

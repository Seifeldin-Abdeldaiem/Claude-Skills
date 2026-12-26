/* The outside of your own house in its six stages. homeGeo(stage 0..5) returns one geometry: standing on y = 0, middle of the footprint at 0,0, door in the middle of the +z side.
   Footprints in metres: 4x4, 6x6, 8x7, 10x8, 10x9, 12x10. geo.userData.li: lights like the ones a house in build.js has. geo.userData.lamp = [x, y, z]: where the tower lamp burns. */
import { house } from './build.js';
import { HUE, PAL } from './houses.js';
const PLAN = [null,
  [4.2, 3.1, 1, { thatch: true, front: ['DR'], wall: PAL.plaster, strand: .05, fine: 2, ex: { chimney: [1.25, -.95], persimmon: [.3, 1.75, 6], wood: -1, pots: 1, jar: -1, broom: -1 }, cloth: HUE.indigo }],
];
export function homeGeo(stage) { const [w, d, n, o] = PLAN[1], q = house(611, w, d, n, o); q.geo.userData.li = q.li; return q.geo; }

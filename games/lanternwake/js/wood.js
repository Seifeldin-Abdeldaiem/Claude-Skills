/* The Gloamwood: how it looks. cave.js builds the ground, the paths and the dead; this file dresses them as a wood instead of a cave,
   and holds the models that belong to it: dead trees, the three rare ingredients, what the travellers left behind, the gate, the tea cart. */
import { figure } from './chars.js';
import * as W from './deepwares.js';
import { PAPER, MINT } from './craft.js';

export const WOOD = { name: 'The Gloamwood', glow: 0x6fa8ff, floor: [.30, 1, 0, .55, 0, 0, .05], amb: [.031, .047, .076], fog: [.007, .014, .027] };
export const HEART = { name: 'The heart of the Gloamwood', glow: 0x8f6bff, floor: [.12, 1, 0, .75, 0, 0, .05], amb: [.040, .040, .076], fog: [.016, .012, .034] };
let KIT = null;
export function woodKit() {
  return KIT ??= { trees: [0, 1, 2, 3].map(i => W.deadTree(700 + i, i === 3)), grave: W.graveGeo(), candle: W.candleGeo(), log: W.logGeo(),
    herb: Object.fromEntries(Object.entries(W.herbGeo).map(([k, f]) => [k, f()])), clue: W.clueGeo.map(f => f()), up: W.wayIn(PAPER), down: W.wayIn(MINT) };
}
export { gateGeo, cartGeo, cupGeo } from './deepwares.js';

/* ---- the two of them ---- */
export const nettleGeo = (o = {}) => figure({ seed: 91, kind: 'person', robe: 0x4a3a6a, pat: 'star', sash: 0xc9a23a, coat: 0x2f2a3e, coatTrim: 0x6f8a4a, cape: 0x3a2752, hair: 0xb9b4c4, brow: 0xb9b4c4, style: 'long', fringe: 'spiky', skin: 0xdfc0a2, iris: 0x6fbf4a, eyes: 'dot', hat: 'witch', hatC: 0x3a2752, beads: true, hold: 'staff', res: .028, ...o });
export const enjuGeo = (o = {}) => figure({ seed: 92, kind: 'person', robe: 0x6f9a7c, pat: 'arrow', sash: 0xf0e4c4, trim: 0xf5efe0, coat: 0xe9e0c8, coatTrim: 0x4f8a6a, hair: 0x2a2024, brow: 0x2a2024, style: 'topknot', fringe: 'back', skin: 0xf0cba6, eyes: 'happy', hold: 'tray', res: .028, ...o });
/* the same coat, with the smile put away */
export const enjuFoe = () => enjuGeo({ seed: 93, robe: 0x2c3a34, sash: 0x8a2a2a, coat: 0x1e2422, coatTrim: 0x8a2a2a, eyes: 'dot', iris: 0xff5a3a, hold: 'knife', blush: 0, browT: .32, browR: .014, res: .032 });

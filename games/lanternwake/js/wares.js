/* What the things in the bag are for, in one place: names, uses, what they sell for and how much they mend. */
import { RARE, RK } from './rare.js';

export const WARES = {
  wood: { n: 'Wood', d: 'Stalls, homes, lanterns and better tools.', get: 'Chop any tree with the axe', nori: 2 },
  stone: { n: 'Stone', d: 'Homes, paths and a better pickaxe.', get: 'Mine grey rocks by the hills and the shore', nori: 3 },
  herb: { n: 'Herbs', d: 'Soup, lanterns and quicker boots. Eat some when you are hurt.', get: 'They glow in the forest and the meadows', spirit: 10, nori: 6, heal: 14 },
  rice: { n: 'Rice', d: 'Almost every dish starts with it. Eat some when you are hurt.', get: 'The paddies past the east gate', spirit: 9, nori: 5, heal: 10 },
  fish: { n: 'Fish', d: 'Grilled, or in a bowl. Eat one when you are hurt.', get: 'Cast a line at the blue ripples', spirit: 16, nori: 9, heal: 20 },
  ember: { n: 'Ember', d: 'A stronger staff and a brighter flame.', get: 'Crystals in the walls of the Hollow', nori: 11 },
  flour: { n: 'Flour', d: 'Dumplings, noodles, buns and cakes begin here.', get: 'The High Windmill gives a cook some every day. The Green Cart and Auntie Pim sell it too' },
  eggs: { n: 'Eggs', d: 'For the rolled omelette, two at a time.', get: 'Dot sells them at The Basket, or order them from the pantry in your kitchen' },
  persimmon: { n: 'Persimmon', d: 'Sweet, and best a little soft. For mochi, and for one old soup.', get: 'The Old Row Orchard, a few every day, or the Honesty Box' },
  lantern: { n: 'Paper lantern', d: 'Spirits pay more for these than for anything else.', get: 'Make them at the workshop on the main street', spirit: 34 },
  ...Object.fromEntries(RK.map(k => [k, { n: RARE[k].n[0].toUpperCase() + RARE[k].n.slice(1), d: `A pinch on a finished dish makes it sell for ${RARE[k].mul} times as much.`, get: RARE[k].d }])),
};
export const sells = k => { const w = WARES[k], o = []; if (w.spirit) o.push(`${w.spirit} coins to a spirit at your stalls`); if (w.nori) o.push(`${w.nori} coins to Nori at the harbour`); return o.join(', ') || 'Nobody buys it raw'; };
/* the tools: always with you, always the right one in your hand when you press E */
export const TOOLS = [['staff', 'Lantern staff', 'Swing it with Space, 1 again or X for another'], ['axe', 'Axe', 'For trees'], ['pick', 'Pickaxe', 'For rocks and crystals'], ['rod', 'Fishing rod', 'For the blue ripples']];
export const TOOL_OF = { wood: 'axe', stone: 'pick', fish: 'rod' };
/* five things on the bar. Whatever an old world holds, it comes out as five known names */
export const mendBar = a => { const all = Object.keys(WARES), o = (Array.isArray(a) ? a : []).filter((k, i, l) => all.includes(k) && l.indexOf(k) === i).slice(0, 5); for (const k of ['herb', 'rice', 'fish', 'wood', 'stone', 'lantern', 'ember']) if (o.length < 5 && !o.includes(k)) o.push(k); return o; };

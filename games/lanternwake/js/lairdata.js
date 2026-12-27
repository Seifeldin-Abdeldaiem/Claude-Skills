/* The lairs: one in every wild part of the island. Who lives there, who rules it, where the door stands, and what you carry home. Only words and numbers here;
   lairs.js is the door and the reward, cave.js digs the ground, lairbeasts1.js and lairbeasts2.js are the creatures. */
const cone = (r, arc, wind, o) => ({ s: 'cone', r, arc, wind, ...o }), disc = (r, wind, o) => ({ s: 'disc', r, wind, ...o }), line = (r, w, wind, o) => ({ s: 'line', r, w, wind, ...o }), rain = (r, wind, o) => ({ s: 'rain', r, wind, ...o }), bolt = (r, wind, o) => ({ s: 'bolt', r, w: .22, wind, ...o });
/* foe: what the place is full of. also: the small company it keeps (oddways.js). boss: atk is [close, close, from afar]; then: what changes at half strength, when the watching ones join in.
   gift: kept for good. way: the waystone the door looks towards. kit: which stone of the Hollow, wood: trees for walls */
export const LAIRS = [
  { id: 'forest', at: 'Whispering Forest', n: 'The Acorn Deep', door: [-93.5, 0], way: [-75, -8], c: 0x8fe08a, kit: 0, wood: ['oak', 'gloam'], mood: 'moss', floor: [.35, 1, 0, .55, 0, 0, .05], amb: [.046, .064, .062], fog: [.010, .024, .022],
    foe: ['snagling', { n: 'Snagling', hp: 20, speed: 3.0, dmg: 8, scale: .9, xp: 8, reach: 2.6, rest: .9, atk: [line(3.6, .6, .60, { leap: 10 })] }],
    boss: ['antler', { n: 'Grandfather Antler', hp: 380, speed: 2.7, dmg: 20, scale: 2.1, reach: 3.4, rest: .95, atk: [cone(4.8, .9, .85), disc(4.6, 1.15), line(9.5, 1.2, 1.0, { leap: 19 })] }], then: { speed: 3.2, rest: .65, atk: [line(6.5, .7, .85, { n: 3, gap: .62 }), disc(5.2, 1.0), line(10.5, 1.4, .85, { leap: 22 })] }, cry: 'He lowers his head',
    gift: { n: 'Antler Crown', d: 'You have 20 more health.' } },
  { id: 'maple', at: 'Maple Lake', n: 'The Red Den', door: [-91, 56.5], way: [-55, 57], c: 0xff8a3a, kit: 3, wood: ['maple', 'gold'], mood: 'embers', floor: [.10, .75, 0, .75, 0, .10, .10], amb: [.092, .056, .050], fog: [.034, .014, .012],
    foe: ['leaffox', { n: 'Leaf Fox', hp: 18, speed: 4.2, dmg: 8, scale: .9, xp: 9, reach: 3.2, rest: 1, atk: [line(4.4, .55, .55, { leap: 13 })] }],
    boss: ['redtail', { n: 'The Red Matriarch', hp: 360, speed: 3.4, dmg: 18, scale: 2.0, reach: 3.3, rest: .8, atk: [cone(4.6, 1.1, .70), line(7.5, .9, .75, { leap: 17 }), rain(1.6, 1.05)] }], then: { speed: 4.0, rest: .5, atk: [cone(5.0, 1.3, .60), line(7.5, .7, .75, { n: 5, gap: .5 }), rain(1.7, .95, { n: 12 })] }, cry: 'Her tails catch fire',
    gift: { n: 'Ember Tail', d: 'Your dash is ready a fifth sooner.' } },
  { id: 'bamboo', also: 'brolly', at: 'Bamboo Deep', n: 'The Drum Hollow', door: [-50.5, -61.5], way: [-62, -78], c: 0xc8f07a, kit: 0, floor: [.20, .80, 0, .45, 0, 0, .20], amb: [.056, .070, .046], fog: [.014, .024, .010],
    foe: ['cane', { n: 'Split Cane', hp: 24, speed: 2.4, dmg: 10, scale: 1, xp: 9, reach: 3.2, rest: 1, atk: [line(4.0, .45, .70)] }],
    boss: ['drummer', { n: 'Old Pondrum', hp: 460, speed: 2.1, dmg: 20, scale: 2.1, reach: 3.6, rest: 1.05, atk: [disc(4.6, 1.0), cone(4.6, .8, .80), rain(1.9, 1.15)] }], then: { speed: 2.4, rest: .6, atk: [disc(6.2, 1.15), disc(4.2, .65), rain(2.0, 1.0, { n: 12 })] }, cry: 'The drum finds its rhythm',
    gift: { n: 'Belly Drum', d: 'Your third swing hits a fifth harder.' } },
  { id: 'vale', at: 'Meltwater Vale', n: 'The Well Under the Ice', door: [34, -119], way: [-28, -151], c: 0x7fe0ff, kit: 2, floor: [0, .20, .60, .25, 0, 0, .45], amb: [.044, .070, .092], fog: [.008, .020, .032],
    foe: ['drip', { n: 'Drip', hp: 22, speed: 2.8, dmg: 9, scale: .9, xp: 8, reach: 1.9, rest: .8, atk: [cone(2.5, .85, .60)] }],
    boss: ['mudshell', { n: 'Mother Meltwater', hp: 520, speed: 1.9, dmg: 20, scale: 2.2, reach: 3.6, rest: 1.05, atk: [cone(5.2, .8, .85), disc(4.8, 1.15), line(10, .7, 1.0, { n: 3, gap: .42 })] }], then: { speed: 2.3, rest: .7, atk: [cone(5.6, 1.1, .80), disc(5.6, 1.1), line(11, .7, .95, { n: 5, gap: .42 })] }, cry: 'The water rises',
    gift: { n: 'River Dish', d: 'Fish bite in two thirds of the time.' } },
  { id: 'snow', also: 'grumbell', at: 'Snowbell Heights', n: 'The Avalanche Hall', door: [19.5, -205.5], way: [-9, -201], c: 0xbfe8ff, kit: 2, floor: [0, 0, .10, .10, .55, 0, .55], amb: [.074, .092, .116], fog: [.026, .038, .054],
    foe: ['snowling', { n: 'Snowling', hp: 20, speed: 2.5, dmg: 9, scale: .9, xp: 10, reach: 8, keep: 5, rest: 1.6, atk: [bolt(9, .75)] }],
    boss: ['avalanche', { n: 'Old Avalanche', hp: 540, speed: 2.2, dmg: 24, scale: 2.4, reach: 3.8, rest: 1.05, atk: [disc(5.0, 1.1), cone(5.4, .9, .90), rain(2.0, 1.15)] }], then: { speed: 2.7, rest: .7, atk: [disc(6.0, 1.1), line(9, 1.4, .95, { leap: 18 }), rain(2.1, 1.0, { n: 13 })] }, cry: 'The whole mountain moves',
    gift: { n: 'White Fur', d: 'Every blow you take hurts an eighth less.' } },
  { id: 'copper', also: 'simmerling', at: 'Copper Steps', n: 'The Kiln', door: [177, -139.5], way: [162, -150], c: 0xffa050, kit: 3, floor: [0, 0, .20, .35, .10, .45, .45], amb: [.084, .056, .042], fog: [.030, .014, .008],
    foe: ['clayman', { n: 'Clay Guard', hp: 40, speed: 1.9, dmg: 13, scale: 1.05, xp: 14, reach: 2.4, rest: 1.2, guard: 1.15, atk: [line(3.4, .7, .80, { leap: 7 })] }],
    boss: ['colossus', { n: 'The Copper Colossus', hp: 600, speed: 1.7, dmg: 26, scale: 2.5, reach: 3.8, rest: 1.15, atk: [disc(5.2, 1.2), cone(5.6, .8, .95), line(9, .9, 1.05, { n: 4, gap: 1.571 })] }], then: { speed: 2.0, rest: .8, atk: [disc(6.4, 1.2), cone(5.8, 1.1, .85), line(10, .9, 1.0, { n: 8, gap: .785 })] }, cry: 'The cracks begin to glow',
    gift: { n: 'Copper Heart', d: 'One more ember from every crystal you break.' } },
  { id: 'plain', also: 'sourwick', at: 'Windrow Plain', n: 'The Threshing Floor', door: [219.5, 77], way: [163, 10], c: 0xffd860, kit: 1, floor: [.10, .10, .25, .75, .10, 0, .10], amb: [.080, .068, .044], fog: [.026, .020, .010],
    foe: ['strawman', { n: 'Strawman', hp: 26, speed: 2.4, dmg: 10, scale: 1, xp: 8, reach: 2.0, rest: .8, atk: [cone(2.7, .9, .62)] }],
    boss: ['longcrow', { n: 'The Long Scarecrow', hp: 420, speed: 2.8, dmg: 21, scale: 2.3, reach: 4.0, rest: .85, atk: [cone(6.0, .75, .80), cone(5.0, 1.5, 1.0), rain(1.6, 1.05, { n: 11 })] }], then: { speed: 3.3, rest: .55, atk: [cone(6.4, .85, .68), disc(5.8, 1.0), rain(1.7, .95, { n: 14 })] }, cry: 'The crows take off',
    gift: { n: 'Crow Feather', d: 'Guests and spirits pay you a tenth more.' } },
  { id: 'coast', at: 'Saltglass Coast', n: 'The Wreck Below', door: [133, 158.5], way: [162, 136], c: 0x8ff0d8, kit: 2, floor: [0, 0, 1, .25, 0, 0, .20], amb: [.052, .078, .080], fog: [.010, .026, .028],
    foe: ['glasscrab', { n: 'Glass Crab', hp: 28, speed: 2.9, dmg: 9, scale: .9, xp: 10, reach: 1.8, rest: .7, atk: [cone(2.3, 1.0, .50)] }],
    boss: ['brine', { n: 'Captain Brine', hp: 480, speed: 2.3, dmg: 23, scale: 2.1, reach: 4.0, rest: 1, atk: [cone(6.0, .7, .90), line(9, .8, .95), rain(1.8, 1.15)] }], then: { speed: 2.7, rest: .65, atk: [disc(5.8, 1.0), line(9.5, .8, .85, { n: 3, gap: .5 }), rain(1.9, 1.0, { n: 12 })] }, cry: 'All hands on deck',
    gift: { n: 'Captain\'s Purse', d: 'Foes drop a quarter more coins.' } },
  { id: 'isles', at: 'Pearl String Isles', n: 'The Moon Pool', door: [-15, 210], way: [5, 146], c: 0xe8b8ff, kit: 4, floor: [0, 0, .75, .15, 0, 0, .45], amb: [.066, .056, .096], fog: [.018, .014, .036],
    foe: ['jelly', { n: 'Lantern Jelly', hp: 18, speed: 2.1, dmg: 9, scale: .95, xp: 10, reach: 7, keep: 4.5, rest: 1.6, float: 1, atk: [bolt(8, .80)] }],
    boss: ['moonangler', { n: 'The Drowned Moon', hp: 440, speed: 2.5, dmg: 21, scale: 2.1, reach: 3.6, rest: .95, float: 1, atk: [cone(5.0, 1.0, .80), disc(5.0, 1.1), bolt(11, .95, { n: 5, gap: .32 })] }], then: { speed: 3.0, rest: .6, atk: [line(9, 1.3, .85, { leap: 18 }), disc(5.8, 1.0), bolt(11, .85, { n: 9, gap: .30 })] }, cry: 'The moon goes out',
    gift: { n: 'Moon Pearl', d: 'Your abilities come back an eighth faster.' } },
  { id: 'reeds', also: 'clodkin', at: 'Reedwater Marsh', n: 'The Croaking Dark', door: [-170, 173.5], way: [-186, 112], c: 0xb8f060, kit: 0, floor: [.15, .60, .30, .30, 0, 0, .20], amb: [.056, .070, .042], fog: [.014, .024, .010],
    foe: ['toad', { n: 'Reed Toad', hp: 30, speed: 2.0, dmg: 11, scale: 1, xp: 10, reach: 2.4, rest: 1, atk: [disc(2.5, .95)] }],
    boss: ['croak', { n: 'Grandmother Croak', hp: 540, speed: 1.9, dmg: 22, scale: 2.4, reach: 3.7, rest: 1.05, atk: [disc(5.2, 1.1), line(8.5, .6, .80), bolt(11, 1.0, { n: 5, gap: .35 })] }], then: { speed: 2.2, rest: .65, atk: [disc(6.4, 1.1), line(9, .6, .70, { n: 3, gap: .45 }), rain(1.8, 1.0, { n: 13 })] }, cry: 'She takes a very deep breath',
    gift: { n: 'Spawn Beads', d: 'Every foe you bring down gives back 4 health.' } },
  { id: 'mere', also: 'wardmoth', at: 'Stillmere', n: 'The Other Side of the Water', door: [-165, -15], way: [-144, 56], c: 0xa8c8ff, kit: 4, floor: [0, 0, .30, .20, .55, 0, .35], amb: [.062, .072, .108], fog: [.018, .024, .044],
    foe: ['heron', { n: 'Mirror Heron', hp: 20, speed: 3.2, dmg: 11, scale: 1.05, xp: 10, reach: 3.2, rest: 1, atk: [line(4.2, .4, .55)] }],
    boss: ['mirrorcrane', { n: 'The Mirror Crane', hp: 400, speed: 3.2, dmg: 21, scale: 2.2, reach: 3.8, rest: .8, atk: [line(7.5, .7, .70), cone(5.2, 1.2, .85), bolt(12, .95, { n: 7, gap: .30 })] }], then: { speed: 3.7, rest: .5, atk: [line(9, .6, .75, { n: 6, gap: 1.047 }), cone(5.6, 1.4, .75), bolt(12, .85, { n: 11, gap: .28 })] }, cry: 'Every mirror opens its eyes',
    gift: { n: 'Mirror Feather', d: 'Lucky hits come almost twice as often.' } },
  { id: 'oldroot', also: 'briarball', at: 'Oldroot Forest', n: 'The Root Cathedral', door: [-185.5, -53.5], way: [-139, -31], c: 0xa0e070, kit: 0, wood: ['moss', 'oak'], mood: 'moss', floor: [.30, 1, 0, .50, 0, 0, .10], amb: [.050, .068, .050], fog: [.012, .026, .014],
    foe: ['mossback', { n: 'Mossback', hp: 34, speed: 2.6, dmg: 12, scale: 1, xp: 12, reach: 3.0, rest: 1.2, atk: [line(5.0, .7, .75, { leap: 14 })] }],
    boss: ['oldroot', { n: 'The Oldroot Boar', hp: 620, speed: 2.4, dmg: 26, scale: 2.5, reach: 3.8, rest: 1.1, atk: [cone(5.2, .9, .85), disc(5.0, 1.1), line(11, 1.6, 1.05, { leap: 22 })] }], then: { speed: 2.9, rest: .7, atk: [cone(5.6, 1.1, .75), disc(6.0, 1.05), line(12, 1.8, .90, { leap: 25 })] }, cry: 'The forest on his back wakes up',
    gift: { n: 'Root Tusk', d: 'You run a twelfth faster.' } },
];
/* a level's number: 800 and up are the lairs, fourteen steps of strength each */
export const LAIR0 = 800, STEPS = 14, lairOf = id => id >= LAIR0 ? LAIRS[Math.floor((id - LAIR0) / STEPS)] || null : null, lairDepth = id => (id - LAIR0) % STEPS + 1, lairId = (i, d) => LAIR0 + i * STEPS + Math.max(1, Math.min(STEPS, d)) - 1;
export const FOES = {}, SECOND = {};
for (const l of LAIRS) { const [fk, f] = l.foe, [bk, b] = l.boss; FOES[fk] = { ...f, lair: 1 }; FOES[bk] = { xp: 170, boss: true, lair: 1, c: l.c, ...b }; SECOND[bk] = { ...FOES[bk], cry: l.cry, ...l.then }; [l.dx, l.dz] = l.door; l.ry = Math.atan2(l.way[0] - l.dx, l.way[1] - l.dz); }
/* what an old world, or a strange one, holds */
export const mendLairs = S => { const w = S.lairs && typeof S.lairs === 'object' ? S.lairs.won : null; S.lairs = { won: Object.fromEntries(LAIRS.filter(l => +w?.[l.id] > 0).map(l => [l.id, Math.min(9999, +w[l.id] | 0)])) }; };
export const spoil = (S, id) => S.lairs?.won?.[id] > 0;

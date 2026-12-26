/* The cooking journey: fifteen dishes, how each is learned, what practice gives, five tools, five stars, and the one next step.
   Only facts and sums live here, so it also runs without a screen (a small script plays twenty evenings with it).
   Everything belongs to the eatery (E), so whoever shares a kitchen shares the journey. */

/* at: b board, m mortar, p pot, g griddle, f grill, k kettle, s steamer, o oven. uses: from the pantry. bag: from the cook's own bag.
   by: who teaches it and at how many hearts, or where the page lies. New dishes go at the end: friends are sent their place in this list. */
export const DISHES = {
  onigiri: { n: 'Onigiri', price: 8, uses: { rice: 1 }, d: 'Shape it three times', tier: 1, at: 'b', ic: 'rice', s: 'The first thing anybody learns, and the last thing anybody forgets.' },
  tea: { n: 'Green tea', price: 6, uses: { herb: 1 }, d: 'Pour when it whistles', tier: 1, at: 'k', ic: 'tea', s: 'Hot water with good intentions.' },
  soup: { n: 'Mushroom soup', price: 12, uses: { herb: 2, rice: 1 }, d: 'One pot fills four bowls', tier: 2, at: 'p', ic: 'soup', by: 'tome', h: 0, s: 'Tome has kept a pot of it warm for years, in case somebody comes home.' },
  fish: { n: 'Grilled fish', price: 15, uses: { fish: 1 }, d: 'Turn it once, then lift it', tier: 2, at: 'f', ic: 'grilled', by: 'kaji', h: 1, s: 'Kaji says the fish tells you when. Kaji says that about most things.' },
  cake: { n: 'Hotcakes', price: 18, uses: { rice: 2 }, d: 'Pour, flip, stack and drizzle', tier: 1, at: 'g', ic: 'cake', s: 'Three high, because two looks like you gave up.' },
  dumplings: { n: 'Dumplings', price: 17, uses: { flour: 1, herb: 1 }, d: 'Five folds in one breath', tier: 2, at: 'b', ic: 'dumpling', by: 'sumi', h: 1, gift: { flour: 5 }, s: 'Sumi folds them the way she folds lanterns. Nothing gets out.' },
  tamago: { n: 'Rolled omelette', price: 16, uses: { eggs: 2 }, d: 'Roll each layer as it sets', tier: 2, at: 'g', ic: 'tamago', by: 'mika', h: 1, tool: 'griddle', gift: { eggs: 8 }, s: 'Yellow, and rolled up like a letter. Mika\'s hens are very proud.' },
  noodles: { n: 'Lantern noodles', price: 24, uses: { flour: 2, herb: 1 }, d: 'Pull, let go, and lift in time', tier: 3, at: 'p', ic: 'noodle', by: '@mill', tool: 'pot', gift: { flour: 8 }, s: 'The miller wrote it down the year the wind stopped. There was nothing else to do.' },
  skewers: { n: 'Smithy skewers', price: 21, uses: { fish: 1, herb: 1 }, d: 'Keep turning them', tier: 3, at: 'f', ic: 'skewer', by: 'haru', h: 1, s: 'Haru grills his supper over the forge. The hammer keeps time.' },
  buns: { n: 'Steamed bean buns', price: 21, uses: { flour: 1, rice: 1 }, d: 'Watch the steam, not the clock', tier: 3, at: 's', ic: 'bun', by: '@spring', tool: 'steamer', gift: { flour: 6 }, s: 'Somebody used to sell these at the hot spring, to people with wet hair.' },
  mochi: { n: 'Persimmon mochi', price: 25, uses: { rice: 2, persimmon: 1 }, d: 'Turn it while the hammer is up', tier: 3, at: 'm', ic: 'mochi', by: '@orchard', gift: { persimmon: 6 }, s: 'One person swings and one person turns. It is mostly about trust.' },
  hotpot: { n: 'Shepherd\'s hot pot', price: 30, uses: { fish: 2, herb: 2, rice: 1 }, d: 'What takes longest goes in first', tier: 4, at: 'p', ic: 'hotpot', by: '@camp', tool: 'pot', s: 'There was a note by the fire. It said: help yourself. This is the other side of the note.' },
  broth: { n: 'Ghost pepper broth', price: 36, uses: { fish: 1, herb: 1 }, bag: { pepper: 1 }, d: 'Stir before it boils over', tier: 4, at: 'p', ic: 'broth', by: '@gloam', tool: 'pot', s: 'Hot, then cold, then hot again. The third time you hear your name.' },
  honeycake: { n: 'Black honey cake', price: 40, uses: { flour: 2, eggs: 1 }, bag: { honey: 1 }, d: 'Out when it is golden, then the honey', tier: 4, at: 'o', ic: 'honeycake', by: 'aoi', h: 1, tool: 'oven', s: 'Aoi remembers the taste exactly. Not the baker, not the year. The taste.' },
  lampsoup: { n: 'The lamplighter\'s soup', price: 48, uses: { rice: 1, fish: 1, herb: 1, persimmon: 1 }, bag: { ember: 1 }, d: 'Something from everybody on the street', tier: 5, at: 'p', ic: 'lampsoup', by: '!tale', tool: 'pot', gift: { persimmon: 4 }, s: 'It was left on the stove one evening, and somebody kept it warm.' },
};
export const DK = Object.keys(DISHES), TIER = ['', 'Home cooking', 'The neighbours\' tables', 'The long way round', 'The far side of the lamps', 'Back for soup'];
/* what the pantry holds. The first three are older than the rest: friends are sent them in this order */
export const STOCK = ['rice', 'herb', 'fish', 'flour', 'eggs', 'persimmon'], COST = { rice: 6, herb: 7, fish: 10, flour: 6, eggs: 7, persimmon: 10 };
export const WORD = { rice: 'rice', herb: 'herbs', fish: 'fish', flour: 'flour', eggs: 'eggs', persimmon: 'persimmons', ember: 'ember', pepper: 'ghost pepper', honey: 'black honey' };
export const word = (k, n = 2) => n === 1 ? WORD[k].replace(/(herb|egg|persimmon)s$/, '$1') : WORD[k];
export const SPOT = { mill: 'the High Windmill', spring: 'the Bamboo Hot Spring', orchard: 'the Old Row Orchard', camp: 'the Shepherd\'s Fire', gloam: 'the Gloamwood' };

/* ---- practice ---- */
export const MEDAL = [4, 14, 32], RANK = ['', 'Bronze', 'Silver', 'Gold'];
export const GIVES = ['', 'The green part of the bar is wider', 'Every cook fills a second plate', 'Your own garnish, and guests pay a fifth more'];
export const GOOD = .72; /* a cook this good counts */
export const medal = (E, id) => { const n = E.made?.[id] || 0; return n >= MEDAL[2] ? 3 : n >= MEDAL[1] ? 2 : n >= MEDAL[0] ? 1 : 0; };

/* ---- tools: one at a time, in this order. The smith forges them all ---- */
export const TOOLS = [
  { id: 'knife', n: 'A good knife', cost: { coins: 60, stone: 3 }, d: 'Everything on the board is easier to get right.', say: 'It has a small lamp on the handle. That is me signing it.', at: 'b' },
  { id: 'griddle', n: 'The iron griddle', cost: { coins: 130, stone: 5, ember: 1 }, d: 'Heats evenly, so nothing burns in a hurry. You need it for the rolled omelette.', say: 'Do not wash it with soap. I will know.', at: 'g' },
  { id: 'pot', n: 'The big copper pot', cost: { coins: 220, stone: 6, ember: 2 }, d: 'Two more bowls from every pot. Noodles and stews need the room.', say: 'You could bathe a cat in it. Do not bathe the cat in it.', at: 'p' },
  { id: 'steamer', n: 'The bamboo steamer', cost: { coins: 260, wood: 8 }, d: 'Three baskets high, for steamed buns.', say: 'Bamboo is not my trade. I asked Sumi. She only laughed twice.', at: 's' },
  { id: 'oven', n: 'The stone oven', cost: { coins: 420, stone: 14, ember: 4 }, d: 'Real bread heat. The black honey cake wants nothing less.', say: 'I will carry it over myself. In pieces. Slowly.', at: 'o' },
];
export const TOOL = Object.fromEntries(TOOLS.map(t => [t.id, t]));
export const owns = (E, t) => !t || !!E.tools?.includes(t);

/* ---- stars: each is given on one evening, by one guest ---- */
export const STARS = [
  { who: 'Tome', from: 'tome', fed: 8, dishes: 3, dish: 'tea', wish: 'Tome is coming to supper. She has poured tea for the whole street for thirty years, and nobody has ever poured one for her.', short: 'pour Tome a cup of tea', bubble: 'tea',
    hello: ['So this is where they all go.', 'I have poured tea for thirty years.', 'I would like somebody to pour one for me.'], yes: ['...', 'Hm. That is a cup of tea.', 'I will hang it up myself. Hold my cup.'], no: ['It was kind of you. I will come again.'], gives: 'A star lantern over the counter, and one more dish on the board' },
  { who: 'Captain Oda', from: 0, fed: 30, dishes: 5, dish: 'fish', quick: 34, wish: 'The captain of the night ferry has one free half hour before the tide. It has been years since anybody cooked the captain a fish on dry land.', short: 'grill the captain a fish before the tide turns', bubble: 'fish',
    hello: ['Evening. The ferry leaves with the tide.', 'I have time for one fish. Grilled.', 'Quick as you like, cook.'], yes: ['By every light on this coast.', 'I have eaten that fish in forty harbours. It was never that fish.', 'The tide can wait for a star.'], no: ['There goes the tide. Another night, cook.'], gives: 'Paper lanterns down both sides of the hall, and guests who stay longer' },
  { who: 'Madam Plume', from: 1, fed: 70, dishes: 7, dish: 'tamago', wish: 'Madam Plume writes about restaurants for the capital. She never says what she wants. She only describes it.', short: 'work out what Madam Plume is describing', bubble: '?', riddle: 'Something yellow, rolled up like a letter',
    hello: ['Do not mind me. Everybody minds me.', 'My mother made me a thing for the train.', 'It was yellow. It was rolled up, like a letter. I never learned what it was called.'], yes: ['Oh.', 'It is the same. It is exactly the same.', 'I shall write one word tomorrow. The word is: go.'], no: ['No, that was not it. But I liked the chair.'], gives: 'Three stools at the counter, and room for one more dish' },
  { who: 'Old Goro', from: 2, fed: 130, dishes: 10, courses: 1, wish: 'Old Goro taught half the cooks in the capital and has not smiled at a plate since. He wants three courses: something small, something warm, something sweet.', short: 'cook Old Goro three courses', bubble: 'small',
    hello: ['Three courses.', 'Something small. Something warm. Something sweet.', 'You choose. That is the test.'], yes: ['I came here to find something wrong.', 'I have been sitting here a while now, looking.', 'Do not tell anybody I smiled.'], no: ['Not yet. That is not the same as no.'], gives: 'A bench and a queue outside, and the big board over the door' },
  { who: 'The whole street', from: 'all', fed: 200, dishes: 12, dish: 'lampsoup', many: 5, wish: 'No critics tonight. The whole street is coming, and they all want the same thing.', short: 'fill five bowls of the lamplighter\'s soup', bubble: 'lampsoup',
    hello: ['We heard you had the soup on.', 'The real one. The one from the tea house.', 'We brought our own spoons.'], yes: ['Listen to that.', 'Nobody is talking. That is how you know.', 'This last one is from all of us.'], no: ['There will be another evening. There is always soup.'], gives: 'The gold lantern, and an evening nobody will forget' },
];
/* Goro's three courses: what each dish counts as */
export const COURSE = { small: ['onigiri', 'tea', 'dumplings', 'tamago', 'skewers'], warm: ['soup', 'fish', 'noodles', 'hotpot', 'broth', 'lampsoup'], sweet: ['cake', 'buns', 'mochi', 'honeycake'] };

/* ---- the board: what is cooked tonight ---- */
export const cap = E => 3 + [0, 1, 2, 3, 3, 4][E.stars || 0];
export const can = (E, id) => E.menu.includes(id) && owns(E, DISHES[id].tool);
/* an old kitchen without a board offers what it can cook, best paid first */
export const board = E => { const b = (Array.isArray(E.board) ? E.board : []).filter(id => can(E, id)).slice(0, cap(E)); return b.length ? b : E.menu.filter(id => can(E, id)).slice(0, cap(E)); };
export function put(E, id) { const b = board(E); if (b.includes(id)) return true; if (!can(E, id)) return false; if (b.length >= cap(E)) { /* the one you know best and earns least makes room */ const w = b.filter(k => k !== want(E)).sort((a, c) => DISHES[a].price - DISHES[c].price)[0]; b.splice(b.indexOf(w), 1); } b.push(id); E.board = b; return true; }
export const drop = (E, id) => { const b = board(E); if (b.length < 2 || !b.includes(id)) return false; E.board = b.filter(k => k !== id); return true; };
/* learn a dish: on the menu for good, on tonight's board if it can be cooked */
export function learn(E, id) { if (!DISHES[id] || E.menu.includes(id)) return false; E.menu.push(id); for (const [k, n] of Object.entries(DISHES[id].gift || {})) E.stock[k] = (E.stock[k] || 0) + n; put(E, id); return true; }
export function forge(E, t) { if (!TOOL[t] || owns(E, t)) return false; E.tools.push(t); for (const id of E.menu) if (DISHES[id].tool === t) put(E, id); return true; }

/* ---- sums ---- */
/* how much wider the good part of the bar is */
export const wide = (E, id) => 1 + (medal(E, id) > 0 ? .4 : 0) + (E.tools?.some(t => TOOL[t]?.at === DISHES[id].at && 'bg'.includes(TOOL[t].at)) ? .35 : 0);
export const span = (E, id, a, b, lo = 0) => { const m = (a + b) / 2, h = (b - a) / 2 * wide(E, id); return [Math.max(lo, m - h), m + h]; };
export const price = (E, id) => Math.round(DISHES[id].price * (medal(E, id) === 3 ? 1.2 : 1));
export const bowls = E => owns(E, 'pot') ? 6 : 4;
/* write down one finished dish. Returns the medal it just earned, or 0 */
export function cooked(E, id, q) { if (!DISHES[id] || !(q >= GOOD)) return 0; const was = medal(E, id); E.made[id] = Math.min(9999, (E.made[id] || 0) + 1); const now = medal(E, id); return now > was ? now : 0; }

/* the star that can be won tonight, or null */
export function due(E) { const s = STARS[E.stars]; return s && !lacks(E, s) ? s : null; }
const want = E => STARS[E.stars]?.dish;
/* what still stands between the kitchen and the next star */
export function lacks(E, s = STARS[E.stars]) {
  if (!s) return null; if (s.dish && !E.menu.includes(s.dish)) return ['dish', s.dish]; if (s.dish && !can(E, s.dish)) return ['tool', DISHES[s.dish].tool];
  if (E.menu.length < s.dishes) return ['dishes', s.dishes - E.menu.length]; if (E.fed < s.fed) return ['fed', s.fed - E.fed];
  if (s.courses && Object.values(COURSE).some(l => !l.some(id => can(E, id)))) return ['dishes', 1]; return null;
}

/* ---- the path: the order things are offered in. The first one not done is the next step ---- */
export const PATH = [['open'], ['learn', 'soup'], ['star', 0], ['tool', 'knife'], ['learn', 'fish'], ['learn', 'dumplings'], ['star', 1], ['tool', 'griddle'], ['learn', 'tamago'], ['star', 2], ['learn', 'skewers'], ['tool', 'pot'], ['learn', 'noodles'], ['tool', 'steamer'], ['learn', 'buns'], ['learn', 'mochi'], ['star', 3], ['learn', 'hotpot'], ['learn', 'broth'], ['tool', 'oven'], ['learn', 'honeycake'], ['learn', 'lampsoup'], ['star', 4], ['gold']];
const done = (E, [k, v]) => k === 'open' ? E.nights > 0 : k === 'learn' ? E.menu.includes(v) : k === 'tool' ? owns(E, v) : k === 'star' ? E.stars > v : DK.every(id => medal(E, id) === 3);
/* may this dish be taught or found yet? Everything before it on the path except the stars and tools beyond it */
export const open = (E, id) => { const i = PATH.findIndex(p => p[1] === id), s = PATH.slice(0, i).filter(p => p[0] === 'star').length; return i >= 0 && !E.menu.includes(id) && E.nights > 0 && E.stars >= s - 1; };
/* { k, id, t, d }: one line and one sentence. name(id): a neighbour's name. hearts(id): how fond they are. rich: coins in the purse. tale: the long story has come to the soup */
export function next(E, { name = x => x, hearts = () => 5, coins = 0, tale = false } = {}) {
  const N = (k, id, t, d) => ({ k, id, t, d }), tell = p => { const [k, v] = p;
    if (k === 'open') return N(k, null, 'Open the doors', 'Cook at the bench, carry it over, and see who comes.');
    if (k === 'learn') { const D = DISHES[v], h = hearts(D.by); if (D.by === '!tale') return tale ? N(k, v, `Ask ${name('tome')} about the soup`, 'It is time somebody else knew how to make it.') : N('tale', v, 'Follow the lamplighter', 'The last recipe is at the end of the long story. It was left on the stove.');
      if (D.by[0] === '@') return D.by === '@gloam' ? N(k, v, 'A page in the Gloamwood', 'Somebody dropped a recipe where the ghost peppers grow.') : N(k, v, `A page at ${SPOT[D.by.slice(1)]}`, `Travellers speak of a recipe there: ${D.n.toLowerCase()}.`);
      return h >= D.h ? N(k, v, `Ask ${name(D.by)} for a recipe`, `${D.n}. ${name(D.by)} will show you how.`) : N(k, v, `Get to know ${name(D.by)}`, `${name(D.by)} teaches ${D.n.toLowerCase()} at ${D.h} heart${D.h > 1 ? 's' : ''}. Talk, or bring a gift.`); }
    if (k === 'tool') { const T = TOOL[v], c = T.cost.coins; return N(k, v, coins >= c ? `Forge ${T.n.replace(/^(A|The)/, a => a.toLowerCase())}` : `Save up for ${T.n.replace(/^(A|The)/, a => a.toLowerCase())}`, coins >= c ? 'The smith has drawn it already.' : `The smith asks ${c} coins. You have ${coins}.`); }
    if (k === 'star') { if (E.stars < v) return null; const s = STARS[v], l = lacks(E, s); if (!l) return N(k, v, v === 4 ? 'Tonight: the whole street' : `Tonight: ${s.who}`, `Open the doors and ${s.short}.`);
      if (l[0] === 'fed') return N('feed', v, `Feed ${l[1]} more guest${l[1] > 1 ? 's' : ''}`, `Then ${s.who === 'The whole street' ? 'the whole street comes to supper' : `${s.who} will come to supper`}.`); if (l[0] === 'dishes') return N('feed', v, `Learn ${l[1]} more dish${l[1] > 1 ? 'es' : ''}`, 'The next guest expects a longer board.'); return null; }
    const m = DK.filter(id => can(E, id) && medal(E, id) < 3).sort((a, b) => (E.made[b] || 0) - (E.made[a] || 0))[0]; return m ? N('gold', m, `Gold for ${DISHES[m].n.toLowerCase()}`, `Cook it well ${MEDAL[2] - (E.made[m] || 0)} more times. Then it carries your garnish.`) : null; };
  for (const p of PATH) { if (done(E, p)) continue; const r = tell(p); if (r) return r; }
  return N('all', null, 'Every dish, in gold', 'There is nothing left to learn. There is always somebody left to feed.');
}

/* ---- saves ---- */
const num = (x, a, b, d = a) => typeof x === 'number' && isFinite(x) ? Math.max(a, Math.min(b, x)) : d, list = x => Array.isArray(x) ? x : [];
export const freshCook = () => ({ stock: { rice: 12, herb: 8, fish: 0, flour: 0, eggs: 0, persimmon: 0 }, stars: 0, tools: [], made: {}, fed: 0, board: [] });
/* an older or damaged kitchen: keep what it had, give what is missing. Stars shown before are kept, except a fifth, which is new */
export function mendCook(E) {
  E.name = typeof E.name === 'string' && E.name.trim() ? E.name.slice(0, 28) : 'The Lantern Kitchen';
  E.menu = [...new Set(list(E.menu))].filter(id => typeof id === 'string' && Object.hasOwn(DISHES, id)); for (const id of ['cake', 'onigiri', 'tea']) if (!E.menu.includes(id)) E.menu.push(id);
  if (!E.stock || typeof E.stock !== 'object' || Array.isArray(E.stock)) E.stock = {}; for (const k of STOCK) E.stock[k] = Math.round(num(E.stock[k], 0, 1e6)); E.rep = num(E.rep, 0, 100); E.nights = Math.round(num(E.nights, 0, 1e7)); E.best = num(E.best, 0, 1e7); E.price = Math.round(num(E.price, 0, 2, 1));
  const old = E.stars === undefined || E.stars === null; E.stars = Math.round(num(E.stars, 0, 5, E.nights ? Math.min(4, 1 + Math.floor(E.rep / 20)) : 0)); E.tools = [...new Set(list(E.tools))].filter(t => typeof t === 'string' && Object.hasOwn(TOOL, t));
  const made = E.made && typeof E.made === 'object' && !Array.isArray(E.made) ? E.made : {}; E.made = {}; for (const id of DK) { const n = Math.round(num(made[id], 0, 9999)) || (old && E.menu.includes(id) ? Math.min(MEDAL[1], Math.round(E.nights * 1.5)) : 0); if (n) E.made[id] = n; }
  E.fed = Math.round(num(E.fed, 0, 1e7, E.nights * 8)); E.board = [...new Set(list(E.board))].filter(id => E.menu.includes(id)).slice(0, 7); if (!E.board.length) E.board = board(E); return E;
}

/* ---- for the shops: what a cook may want to buy, and where it is sold (food: the id in shopdata.js, at the same price). price in coins for one.
   kind 'food' goes into the bag (S.inv[item]) and from there into the pantry. kind 'tool' is forged by the smith, in this order, and costs materials too (TOOL[item].cost);
   the smithy in the city already sells the tools, so a shop only needs to show them, or call forge(E, item) itself. tier: the tier of the dish that first needs it ---- */
export const SOLD = [
  { item: 'flour', where: 'seeds', price: 6, tier: 2, kind: 'food' }, { item: 'eggs', where: 'pets', price: 7, tier: 2, kind: 'food' }, { item: 'persimmon', where: 'box', price: 10, tier: 3, kind: 'food' },
  /* ghost pepper, moon truffle and black honey are not here on purpose: they multiply what a guest pays. They grow in the Gloamwood; a shop has one now and then, dearer */
  ...TOOLS.map((t, i) => ({ item: t.id, where: 'smith', price: t.cost.coins, tier: [2, 2, 3, 3, 4][i], kind: 'tool' })),
];

/* ---- a small steady door for the rest of the game (a house may ask for a dish) ----
   cookery.level() 0..5 stars. cookery.knows('soup') true or false. cookery.mastery('soup') 0..3: none, bronze, silver, gold.
   cookery.made('soup') times cooked well. cookery.owns('oven') a tool stands in the kitchen. */
let now = () => null; export const wire = f => { now = f; };
export const cookery = { level: () => now()?.stars || 0, knows: id => !!now()?.menu.includes(id), mastery: id => now() ? medal(now(), id) : 0, made: id => now()?.made?.[id] || 0, owns: t => !!now()?.tools?.includes(t), n: id => DISHES[id]?.n || '', ids: () => DK.slice() };

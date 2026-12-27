/* Your own house on your land: what the six stages are, where they stand, what the next one needs and what each one gives.
   Only facts and sums here, nothing is drawn, so the pacing can be played through without a browser. The game's side is homelife.js.
   The house is a piece of the land like any other, so friends who share the land see the same house; it always uses the same room key. */

export const HOME_KEY = 999999;
const LW = 52, LD = 30;
/* foot: metres outside, room: metres inside, need: what the pile takes, opens: what one feels the morning after */
export const STAGES = [
  { id: 'home0', n: 'Small cottage', a: 'a small cottage', foot: [4, 4], room: [5, 5], need: null, icon: 'home', opens: ['A wide mat and a chest', 'Sleep here, and look in the chest each morning.'] },
  { id: 'home1', n: 'Cottage with a side room', a: 'a cottage with a side room', foot: [6, 6], room: [6, 6], need: { wood: 12, stone: 5, coins: 35 }, icon: 'soup', opens: ['A hearth for breakfast', 'Cook in the morning, and it helps you all day.'] },
  { id: 'home2', n: 'Porch house', a: 'a house with a porch', foot: [8, 7], room: [8, 7], need: { wood: 54, stone: 28, coins: 290 }, icon: 'pals', opens: ['A porch for company', 'A neighbour comes by in the evening, and the dogs sleep by your steps.'] },
  { id: 'home3', n: 'Long house', a: 'a long house', foot: [10, 8], room: [10, 8], need: { wood: 96, stone: 64, coins: 820 }, icon: 'rice', opens: ['A pantry and a good garden', 'It feeds your kitchen every morning, and your beds give more.'] },
  { id: 'home4', n: 'Two-storey house', a: 'a two-storey house', foot: [10, 9], room: [11, 9], need: { wood: 165, stone: 115, coins: 1950 }, icon: 'heart', opens: ['A guest room', 'A friend can stay the night, in a bed of their own.'] },
  { id: 'home5', n: 'Lantern house', a: 'a lantern house', foot: [12, 10], room: [12, 10], need: { wood: 225, stone: 160, coins: 3200, ember: 32 }, icon: 'lantern', opens: ['A lamp in the tower', 'You can see it from anywhere on the island. It is for coming home by.'] },
];
export const LAST = STAGES.length - 1;
export const stageOf = id => typeof id === 'string' && /^home[0-5]$/.test(id) ? +id[4] : -1;
/* what land.js lists: never for sale, never let, never taken down */
export const HOME_CAT = Object.fromEntries(STAGES.map((s, i) => [s.id, { n: s.n, t: 'Home', m: s.id, w: s.foot[0], d: s.foot[1], core: 1, pad: 1, shade: .72, tall: i ? 1 : .9, home: i + 1, cost: {} }]));
export const HOME_ROOMS = Object.fromEntries(STAGES.map(s => [s.id, s.room]));

/* ---- where it stands. The middle of the front edge, with the door, stays where it is while the house grows behind it ---- */
const DOOR = [14, 10], FACE = 1; /* it looks east, down the path to where the old maple stands */
export const rectAt = (st, x, z, r = 0) => { const [w, d] = STAGES[st].foot; return r === 0 ? [x - w / 2, z - d, w, d] : r === 2 ? [x - w / 2, z, w, d] : r === 1 ? [x - d, z - w / 2, d, w] : [x, z - w / 2, d, w]; };
export const doorOf = it => { const [w, d] = STAGES[stageOf(it[0])].foot, r = it[3] | 0; return r === 0 ? [it[1] + w / 2, it[2] + d] : r === 2 ? [it[1] + w / 2, it[2]] : r === 1 ? [it[1] + d, it[2] + w / 2] : [it[1], it[2] + w / 2]; };
const hits = (a, b) => a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3];
const boxOf = (it, CAT) => { const c = CAT[it[0]]; return it[3] % 2 ? [it[1], it[2], c.d, c.w] : [it[1], it[2], c.w, c.d]; };
/* two steps in front of the door stay free */
const step = (x, z, r) => r === 0 ? [x - 1, z, 2, 2] : r === 2 ? [x - 1, z - 2, 2, 2] : r === 1 ? [x, z - 1, 2, 2] : [x - 2, z - 1, 2, 2];
const inside = q => q[0] >= 0 && q[1] >= 0 && q[0] + q[2] <= LW && q[1] + q[3] <= LD && !(q[0] < 2 && q[1] < 13 && q[1] + q[3] > 9);
const known = (land, CAT) => land.items.filter(i => Array.isArray(i) && Object.hasOwn(CAT, i[0]) && CAT[i[0]].m);
const freeAt = (list, CAT, st, x, z, r) => { const q = rectAt(st, x, z, r), s = step(x, z, r); return inside(q) && s[0] >= 0 && s[1] >= 0 && s[0] + s[2] <= LW && s[1] + s[3] <= LD && !list.some(i => { const b = boxOf(i, CAT); return hits(q, b) || hits(s, b); }); };
/* the nearest free front step to a wish. The same land always gives the same answer, so two owners never put up two houses */
function nearest(list, CAT, st, x0, z0, r, far = 1e9) { let best = null, bd = far; for (let z = 0; z <= LD; z++) for (let x = 0; x <= LW; x++) { const d = Math.hypot(x - x0, z - z0) + x * 1e-4 + z * 1e-6; if (d < bd && freeAt(list, CAT, st, x, z, r)) { bd = d; best = [x, z, bd]; } } return best; }

export const homeOf = land => land?.items?.find(i => stageOf(i[0]) >= 0) || null;
export const stage = land => { const h = homeOf(land); return h ? stageOf(h[0]) : -1; };
const itemAt = (st, x, z, r) => { const q = rectAt(st, x, z, r); return [STAGES[st].id, q[0], q[1], r, HOME_KEY]; };
export const freshHouse = () => itemAt(0, ...DOOR, FACE);
/* Every land gets its house, also one from before there were houses: near the gate if there is room to grow, else wherever it fits, never on top of anything */
export function settle(land, CAT) {
  const all = land.items.filter(i => Array.isArray(i) && stageOf(i[0]) >= 0).sort((a, b) => stageOf(b[0]) - stageOf(a[0]));
  if (all.length) { const h = all[0]; h[4] = HOME_KEY; if (![0, 1, 2, 3].includes(h[3])) h[3] = 0; if (all.length > 1) land.items = land.items.filter(i => i === h || !Array.isArray(i) || stageOf(i[0]) < 0); return h; }
  const list = known(land, CAT); let best = null, bs = 1e9; for (let s = LAST; s >= 0; s--) { const p = nearest(list, CAT, s, ...DOOR, FACE); if (p && p[2] + (LAST - s) * 7 < bs) { bs = p[2] + (LAST - s) * 7; best = p; } }
  if (!best) return null; const h = itemAt(0, best[0], best[1], FACE); land.items.push(h); return h;
}
/* Can it grow, and what has to give way? Buildings and trees people paid for never vanish: small things step aside, or the house moves over a little */
const small = (i, CAT) => { const c = CAT[i[0]]; return !c.rent && !c.folk && !c.home && c.w * c.d <= 9; };
export function room(land, CAT, st = stage(land) + 1) {
  const h = homeOf(land); if (!h || st > LAST) return null; const r = h[3] | 0, [x, z] = doorOf(h), rest = known(land, CAT).filter(i => i !== h);
  if (freeAt(rest, CAT, st, x, z, r)) return { x, z, r, aside: [] };
  const big = rest.filter(i => !small(i, CAT)); let best = null, bs = 1e9;
  for (let b = 0; b <= LD; b++) for (let a = 0; a <= LW; a++) { const d = Math.hypot(a - x, b - z); if (d > 14 || d >= bs || !freeAt(big, CAT, st, a, b, r)) continue; const q = rectAt(st, a, b, r), s = step(a, b, r), n = rest.filter(i => { const c = boxOf(i, CAT); return hits(q, c) || hits(s, c); }), v = d * 1.5 + n.length * .6; if (v < bs) { bs = v; best = { x: a, z: b, r, aside: n }; } }
  if (!best) { const p = nearest(rest, CAT, st, x, z, r); return p ? { x: p[0], z: p[1], r, aside: [], far: true } : null; }
  return best;
}
/* put the next stage up. Everything keeps its place except what stood right where the walls go */
export function grow(land, CAT) {
  const st = stage(land) + 1, p = room(land, CAT, st), h = homeOf(land); if (!p) return null; const at = land.items.indexOf(h), [ox, oz] = doorOf(h), now = itemAt(st, p.x, p.z, p.r); land.items[at] = now; let moved = 0;
  for (const it of p.aside) { const c = CAT[it[0]], [w, d] = it[3] % 2 ? [c.d, c.w] : [c.w, c.d], others = land.items.filter(i => i !== it && !p.aside.includes(i)), s = step(p.x, p.z, p.r); let bd = 1e9, bx = -1, bz = -1; for (let z = 0; z + d <= LD; z++) for (let x = 0; x + w <= LW; x++) { const e = Math.hypot(x - it[1], z - it[2]), q = [x, z, w, d]; if (e < bd && inside(q) && !hits(q, s) && !known({ items: others }, CAT).some(i => hits(q, boxOf(i, CAT)))) { bd = e; bx = x; bz = z; } } if (bx < 0) continue; it[1] = bx; it[2] = bz; moved++; p.aside = p.aside.filter(i => i !== it); }
  land.site = null; return { st, moved, shifted: Math.hypot(p.x - ox, p.z - oz) > .5 };
}

/* ---- the heap of materials in front. Every owner's share is kept apart, so what two friends carry in at once adds up ---- */
export const PARTS = ['wood', 'stone', 'coins', 'ember'];
const whole = (v, m) => Number.isFinite(v) && v > 0 ? Math.min(m, Math.floor(v)) : 0;
export function mendSite(land) {
  const s = land.site; if (!s || typeof s !== 'object' || s.st !== stage(land) + 1 || !s.by || typeof s.by !== 'object' || Array.isArray(s.by)) { land.site = null; return; }
  const by = {}; for (const k of Object.keys(s.by).slice(0, 16)) if (/^[2-9a-z]{4,12}$/.test(k) && Array.isArray(s.by[k])) by[k] = [0, 1, 2, 3, 4].map(i => whole(s.by[k][i], 9999)); land.site = Object.keys(by).length ? { st: s.st, by } : null;
}
/* once, for worlds from before the house cost more: a heap that was complete at the price of that day stays complete */
const ONCE = [null, [9, 4, 25, 0], [30, 16, 160, 0], [46, 30, 380, 0], [72, 50, 840, 0], [84, 60, 1200, 12]];
export function honour(land) {
  const q = site(land), was = q && ONCE[q.st], by = q && land.site?.by; if (!by || !was.every((n, i) => (q.got[PARTS[i]] || 0) >= n)) return;
  const mine = Object.values(by)[0]; PARTS.forEach((p, i) => { if (q.need[p]) mine[i] += q.need[p] - q.got[p]; });
}
/* { st, need, got, k: 0..1 how full, full, ok: the special thing is done, ready } of the next stage, or null when the house is finished */
export function site(land) {
  const st = stage(land) + 1; if (st < 1 || st > LAST) return null; const need = STAGES[st].need, got = {}, by = land.site?.st === st ? Object.values(land.site.by) : []; let k = 0, n = 0, full = true;
  PARTS.forEach((p, i) => { if (!need[p]) return; got[p] = Math.min(need[p], by.reduce((a, b) => a + (b[i] || 0), 0)); k += got[p] / need[p]; n++; if (got[p] < need[p]) full = false; });
  const ok = by.some(b => b[4]); return { st, need, got, k: k / n, full, ok, ready: full && ok };
}
/* carry in what the bag and the purse hold; returns what was taken */
export function bring(land, pid, S, special) {
  const q = site(land); if (!q) return null; const s = land.site ??= { st: q.st, by: {} }, mine = s.by[pid] ??= [0, 0, 0, 0, 0], took = {}; let any = false;
  PARTS.forEach((p, i) => { const want = (q.need[p] || 0) - (q.got[p] || 0), have = p === 'coins' ? S.coins : S.inv[p] || 0, n = Math.min(want, have); if (n <= 0) return; p === 'coins' ? S.coins -= n : S.inv[p] -= n; mine[i] += n; took[p] = n; any = true; });
  if (special && !q.ok) { mine[4] = 1; any = true; } if (!any && !Object.values(s.by).some(b => b.some(Boolean))) land.site = null; return any ? took : null;
}

/* ---- the one special thing each stage asks for. What comes from the kitchen is read through this small table and nowhere else ---- */
const eatOf = (S, eat) => eat || S.eat || {};
export const COOK = {
  nights: (S, eat) => eatOf(S, eat).nights || 0,
  /* restaurant stars, 1 to 5. A real count of stars wins over the old sum from the reputation */
  stars: (S, eat) => { const e = eatOf(S, eat), n = e.stars ?? S.stars; return Number.isFinite(n) ? n : 1 + Math.min(4, Math.floor((e.rep || 0) / 20)); },
};
const met = S => Object.values(S.folk || {}).filter(r => r?.met).length, close = (S, n) => Object.values(S.folk || {}).filter(r => (r?.p || 0) >= n * 10).length;
export const SPECIAL = [
  null,
  { t: 'Meet three neighbours', i: 'pals', go: 'folk', n: 3, has: S => met(S), d: 'They will want to help. Say hello to people with a name.' },
  { t: 'Two evenings in your kitchen', i: 'soup', go: 'hall', n: 2, has: (S, e) => COOK.nights(S, e), d: 'Open the doors of the long hall and cook for your guests.' },
  { t: 'A restaurant with two stars', i: 'star', go: 'hall', n: 2, has: (S, e) => COOK.stars(S, e), d: 'Happy guests earn stars. Give them what they ask for, while it is hot.' },
  { t: 'Two close friends', i: 'heart', go: 'folk', n: 2, has: S => close(S, 4), d: 'Four hearts each. Talk every day, and bring what they like.' },
  { t: 'All five shrines lit', i: 'torii', go: 'shrine', n: 5, has: S => (Array.isArray(S.lit) ? S.lit : []).filter(Boolean).length, d: 'The last house shows its light to all of them.' },
];
export const special = (st, S, eat) => { const s = SPECIAL[st]; if (!s) return null; const v = Math.min(s.n, s.has(S, eat)); return { ...s, v, ok: v >= s.n }; };

/* ---- breakfast: one dish a morning, and it carries you until the next ---- */
export const FOODS = {
  porridge: { n: 'Rice porridge', i: 'rice', cost: { rice: 2 }, d: '25 more health until tomorrow' },
  broth: { n: 'Herb broth', i: 'herb', cost: { herb: 2 }, d: 'You walk a tenth faster until tomorrow' },
  fish: { n: 'Grilled fish', i: 'grilled', cost: { fish: 1 }, d: 'One more from everything you gather until tomorrow' },
};
/* what is in the chest each morning, by day; the notes are from whoever left it */
export const GIFTS = [
  ['haru', { wood: 6 }, 'Off-cuts. Straight ones. You will want them.'], ['mika', { rice: 3, herb: 2 }, 'We had too much. We always have too much.'], ['sumi', { lantern: 1 }, 'One of these is a little crooked. Hang it anyway.'], ['toku', { stone: 5 }, 'Found on my round. Heavy. You carry it now.'],
  ['tome', { herb: 3, coins: 10 }, 'For tea. Real tea, not what you drink.'], ['kaji', { fish: 2 }, 'Fresh. Do not ask how fresh. Eat it today.'], ['nori', { coins: 20 }, 'A loan. No, a gift. No. Ask me tomorrow.'], ['yuzu', { stone: 3, wood: 3 }, 'I found these ALL by myself.'], ['ibo', { rice: 2, coins: 12 }, 'An empty chest is also a gift. This one is not empty.'],
];
export const gift = night => GIFTS[(Math.max(1, night | 0) - 1) % GIFTS.length];
/* the pantry of the long house sends this to the kitchen every morning, the harvest of a bed on the land is this many */
export const PANTRY = { rice: 4, herb: 3, fish: 2 };
export const crop = land => stage(land) >= 3 ? 5 : 3;

/* ---- what one player remembers about it ---- */
export const freshHome = () => ({ ate: 0, dish: '', chest: 0, sent: 0, tea: 0, room: 0, dark: false, told: 0, full: 0, seen: -1, hung: 0 });
export function mendHome(S) {
  const h = S.home = Object.assign(freshHome(), S.home && typeof S.home === 'object' && !Array.isArray(S.home) ? S.home : {}), num = k => { h[k] = Number.isFinite(h[k]) && h[k] >= -1 ? Math.floor(h[k]) : freshHome()[k]; };
  ['ate', 'chest', 'sent', 'tea', 'room', 'told', 'full', 'seen', 'hung'].forEach(num); if (!Object.hasOwn(FOODS, h.dish)) h.dish = ''; h.dark = !!h.dark; return h;
}
export const boon = (S, night, dish) => !!S.home && S.home.ate === night && S.home.dish === dish;

/* ---- the room ---- */
/* pieces every stage brings, with the corner they like best. They may be moved, never sold */
export const BRINGS = [
  [['mat', 0, 0, 0], ['keep', 2.5, 0, 0], ['lampF', 4, 0, 0], ['duo', 3, 1.5, 0], ['rug', 2.5, 2.5, 0], ['herbs', 3, 0, 0], ['cloth', 0, .5, 1], ['pegs', 4.5, 1, 3]],
  [['stove', 4, 0, 0], ['fern', 0, 5, 0], ['wshelf', 5.5, 4.5, 3]],
  [['runner', 5.5, 3, 0], ['ikebana', 0, 4, 0], ['tansu', 0, 3, 1], ['scroll', 4.5, 0, 0]],
  [['pantry', 6.5, 0, 0], ['lampF', 9.5, 0, 0], ['long', 6.5, 2, 0], ['bonsai', 0, 6.5, 0], ['kite', 0, 4, 1]],
  /* paper walls make a room of its own in the corner, with a way in beside the wall */
  [['part', 7.5, 5, 0], ['part', 7, 5, 1], ['part', 7, 7, 1], ['guest', 9, 6, 0], ['andonI', 8, 6, 0], ['shelf', 8, 0, 0], ['bamboo', 10.5, 0, 0], ['kotatsu', 2, 5, 0], ['scroll', 10.5, 5.5, 3]],
  [['ladder', 11, 0, 0], ['irori', 1, 7.5, 0], ['rug', .75, 7.25, 0], ['pend', 1.25, 8.25, 0], ['cat', 3.25, 8, 0], ['koto', 0, 5.5, 1], ['maple', 11, 3, 0]],
];
export const OWN = ['mat', 'keep', 'stove', 'pantry', 'guest', 'ladder'];
/* add what a stage brings to a room that may already be full of things. put(room, piece, w, d) finds the nearest free place, or null */
export function furnish(data, from, to, put) {
  let n = 0; for (let s = from + 1; s <= to; s++) { const [w, d] = STAGES[s].room; if (s === 1) for (const i of data.items) if (i[0] === 'mat') i[0] = 'dbed'; for (const p of BRINGS[s]) { if (OWN.includes(p[0]) && data.items.some(i => i[0] === p[0])) continue; const q = put(data.items, p, w, d); if (q) { data.items.push(q); n++; } } }
  return n;
}

/* Everything there is to do, as one list. One of them is followed: its words stand under the small map and its marker shows the way.
   The player picks which in the Journal; left alone, the newest story comes first. */
import { ic, I } from './icons.js';
import { WISHES } from './night.js';
import { HEARTH } from './eggs.js';
import { HALL } from './inside.js';
import { SPOTS } from './spots.js';
import { hyp } from './mb.js';
import { SPOT } from './folk.js';

const spot = id => { const s = SPOTS.find(q => q.id === id); return s ? [s.x, s.z] : null; };
export function initQuests(G) {
  const { S, W, player, world, people } = G, near = (l, ok = () => true) => { let b = null, bd = 1e9; for (const o of l) { if (!ok(o)) continue; const d = hyp(o.x - player.x, o.z - player.z); if (d < bd) { bd = d; b = o; } } return b && [b.x, b.z]; };
  const node = (...t) => near(world.nodes, n => !n.until && t.includes(n.type)), folk = ok => { const p = near(G.people.V, v => !v.hidden && ok(v)); return p && [...p, 3.2]; }, stall = () => { const s = G.spirits.find(s => s.state === 'wait' && S.inv[s.good]); return s ? [s.x, s.z, 3.4] : null; };
  const gate = () => [W.LAND.x - 1.5, W.LAND.z + 11];
  /* the way to each step of the first story, by its name */
  const MAIN = {
    'Open for business': ['coin', () => stall() || (() => { const w = G.spirits.find(s => s.state === 'wait' && ['herb', 'rice'].includes(s.good)); return node(...(w ? [w.good] : ['herb', 'rice'])); })()],
    'Something in the leaves': ['egg', () => { const e = G.eggs.wild.find(w => !w.cave && w.k.id === 'moss'); return e && [e.x, e.z]; }], 'Keep it warm': ['egg', () => [HEARTH.x, HEARTH.z]], 'A kitchen of your own': ['soup', () => [HALL.x, HALL.z, 3.4]],
    'Meet the neighbours': ['pals', () => folk(v => !S.folk[v.id]?.met)], 'A place of your own': ['home', () => G.homely.goal() || gate()], 'Into the dark': ['cave', () => [W.CAVE.x, W.CAVE.z, 3.6]], 'See everything': ['star', () => null], 'Keeper of the island': ['star', () => null],
  };
  const SEEK = { sell: stall, talk: () => folk(v => !(S.wish[G.night.n]?.who || []).includes(v.id)), bell: () => spot('bell'), drum: () => spot('drum'), chimes: () => spot('chimes'), cat: () => near(G.people.beasts, b => b.k.startsWith('cat') && !(b.pet > 0)), cook: () => [HALL.x, HALL.z, 3.4], herb: () => node('herb'), rice: () => node('rice'), wood: () => node('wood'), stone: () => node('stone'), fish: () => near(world.fishing), sit: () => near(SPOTS, s => s.seat), build: gate, fest: () => G.fest.dot() };
  let all = [], now = null;
  const row = (id, kind, q, i, goal) => ({ id, kind, t: q[0], d: q[1], i, goal });
  /* main: the island's own next step. first: the introduction, while it lasts. here: what a closed-in place says about itself */
  function pick({ main, first, here, story, nettle, kitchen, morning, urgent }) {
    all = []; if (morning) all.push(row('morning', 'This morning', morning, 'sound', () => { const g = G.mourn.goal(); return g && [g[0], g[1], 3.2]; })); if (first) all.push(row('first', 'First steps', first, 'lantern', G.first.goal));
    const m = MAIN[main[0]] || (/^Relight/.test(main[0]) ? ['torii', () => { const s = W.SHRINES[S.lit.indexOf(false)]; return s && [s.x, s.z, 4]; }] : ['lantern', () => { const g = G.tale.goal(); return g && [g[0], g[1]]; }]);
    if (story) all.push(row('story', 'The long story', story, 'lantern', () => { const g = G.tale.goal(); return g && [g[0], g[1]]; })); if (nettle) all.push(row('nettle', 'Nettle', nettle, 'witch', () => { const g = G.witch.dots()[0]; return g && [g[0], g[1]]; }));
    { const e = G.shops?.task(); if (e) all.push(row('shop', 'For a friend', e.q, 'bag', () => e.at)); }
    all.push(row('main', 'The island', main, m[0], m[1])); { const e = G.lairs?.task(); if (e) all.push(row('lair', 'Lairs', e.q, 'lair', () => e.at)); } if (kitchen) all.push(row(...kitchen)); const p = G.person?.(); if (p) all.push(row('who', 'Somebody', [`Find ${p.f.n}`, p.hidden ? 'Not about at this hour.' : `${p.f.job}. ${'Follow the marker.'}`], 'pals', () => p.hidden ? null : [p.x, p.z, 3.2]));
    const hq = main[0] !== 'A place of your own' && G.homely?.quest(); if (hq) all.push(row('home', 'Your house', hq, 'home', G.homely.goal));
    { const a = G.armory?.way(); if (a && (S.intro ?? 9) > 8 && (S.deepest > 0 || S.track === 'arm:' + a.id || S.time > 960)) all.push(row('arm:' + a.id, 'A weapon', a.q, a.id, () => { const p = a.at(); return p === 'wood' ? [W.WOOD.x, W.WOOD.z, 3.6] : p === 'cave' ? [W.CAVE.x, W.CAVE.z, 3.6] : p === 'smithy' ? [...SPOT.smithy, 3.2] : p; })); }
    const r = G.night?.list?.length ? G.night.rec : null; if (r) G.night.list.forEach((w, i) => { const q = WISHES[w.id]; if (r.g[i] < w.n) all.push(row('w:' + w.id, 'Today', [q.t(w.n), (w.id === 'fest' ? G.fest.where() : q.w) + (w.n > 1 ? ` (${r.g[i]}/${w.n})` : '')], q.i, SEEK[w.id] || (() => [W.CAVE.x, W.CAVE.z, 3.6]))); });
    const want = S.track && all.find(q => q.id === S.track); if (S.track && !want && !here) S.track = null; now = urgent ? all[0] : want || all[0];
    if (here && !urgent) { here = story || nettle || first || here; now = { t: here[0], d: here[1], i: 'star' }; return here; } return [now.t, now.d];
  }
  const goal = () => { const g = now?.goal?.(); return g && Number.isFinite(g[0]) ? g : null; };
  /* the page in the journal */
  const card = q => `<div class="aim ${q === now ? 'on' : ''}"><div class="i">${ic(q.i)}</div><div class="m"><small class="k">${q.kind}</small>${q.t}<small>${q.d}</small></div>${q === now ? `<span class="here">${ic('done')} Following</span>` : `<button class="btn alt" data-f="${q.id}">Follow</button>`}</div>`;
  /* the face of whoever is waiting there, otherwise a small picture */
  const icon = () => { const g = goal(), v = g && G.people.V.find(v => !v.hidden && S.folk[v.id]?.met && hyp(v.x - g[0], v.z - g[1]) < 1.6); if (now) now.pic = !!v; return v ? `<img alt="" src="${G.face(v.id)}">` : I[now?.i || 'star']; };
  const page = () => all.map(card).join('') + '<p class="dim">The one you follow stands under the small map, and its marker shows the way.</p>';
  return { stall, pick, goal, page, dots: () => { const g = goal(); return g ? [[g[0], g[1], '#ffcf6e']] : []; }, follow(id) { S.track = id || null; }, get now() { return now; }, get all() { return all; }, icon };
}

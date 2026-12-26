/* The recipe book and everything around the kitchen: who teaches what, the pages that lie in far places, the smith's next tool, tonight's board,
   and the one next step. The sums are in cookery.js, the cooking itself in inside.js and stove.js. */
import * as THREE from 'three';
import { surf } from './gfx.js';
import { MB, L, C, tint, hyp } from './mb.js';
import { ic } from './icons.js';
import { dish, cakes, CAKE_Y } from './food.js';
import { finished } from './syrup.js';
import { garnishGeo } from './plates.js';
import { DISHES, DK, TIER, SPOT, STOCK, WORD, word, MEDAL, RANK, GIVES, TOOLS, TOOL, STARS, medal, open, learn, forge, owns, can, cap, board, price, next, mendCook, wire } from './cookery.js';
import { SPOTS } from './spots.js';
import { HALL } from './inside.js';
import { initFrontage } from './frontage.js';

/* what they say when they teach: a question, how it is done, and what they call out as you leave */
const TEACH = {
  soup: ['How do you make your soup?', 'Two handfuls of herbs, one of rice. Then you leave it alone. That is the hard part, dear.', 'One pot fills four bowls. Somebody always comes for the fourth.'],
  fish: ['Would you teach me to grill a fish?', 'Skin down. Wait until it lets go of the iron by itself. Turn it once. Only once.', 'If you turn it twice, I will hear about it.'],
  dumplings: ['How do you fold those?', 'Like a lantern: five folds, one breath. If you stop to think, it leaks.', 'Take some flour home. You will ruin the first two. Everybody does.'],
  tamago: ['Your omelette. How is it so neat?', 'Pour it thin. When it stops shivering, roll it up. Then again. Then again.', 'Here, the hens have been busy. They want them used properly.'],
  skewers: ['What is that on the forge?', 'Supper. Turn it every time the hammer comes down. Stop turning and it is charcoal.', 'You have the hands for it. Do not tell the axe.'],
  honeycake: ['Is there a taste you remember?', 'A cake. Dark honey, poured while it was still warm. I can tell you exactly how. I cannot tell you when.', 'If you make it, I would like to stand near it. Only near it.'],
  lampsoup: ['Would you show me the lamplighter\'s soup?', 'Rice from Mika, fish from Kaji, greens from the road. And one ember, so it stays warm for whoever is late.', 'I have kept it warm long enough. It is your turn, dear.'],
};
/* where each page lies: beside the place, not in it */
const LIE = { mill: [208.2, -23.6], spring: [-49.4, -49.6], orchard: [201.6, 94.2], camp: [154.2, -62.4] };
const FOUND = { mill: 'Pinned under a flat stone, floury at the edges.', spring: 'A bit damp. Somebody drew a small bun with a smile on it.', orchard: 'Tucked between two roots, wrapped in a persimmon leaf.', camp: 'It says: help yourself. On the back, it says how.', gloam: 'The ink glows. It was not written for anybody living, but they will not mind.' };

/* somebody left it out for a cook: a stump, the page under a pebble, a small lantern so it is not missed at night */
let sheet = null; const standGeo = () => sheet ??= (() => {
  const m = new MB(77), paper = C(0xfff2d2), T = .74;
  m.lathe(0, -.12, 0, [[.50, 0], [.44, .10], [.37, .26], [.34, .60], [.35, T + .10], [.335, T + .12]], 22, 0x6a4a32, L.bark); m.lathe(0, T, 0, [[.335, 0], [.0, .004]], 22, 0xd2a266, L.plain); for (const r of [.10, .19, .27]) m.lathe(0, T + .002, 0, [[r, 0], [r + .010, .004], [r + .020, 0]].reverse(), 22, 0xa87642, L.plain);
  m.push(-.05, T + .012, .03, -.2, 1, .1); for (const o of [0, -.006]) m.grid(11, 2, (u, t) => [(u - .5) * .50, .02 + Math.sin(u * 5.4) * .028 + o, (.5 - t) * .40, u, t, .92 + .1 * Math.sin(u * 17)], paper, L.plain, { e: .16 }); for (let i = 0; i < 5; i++) m.box(.02 - (i % 2) * .02, .052, -.12 + i * .046, .28 - (i % 3) * .06, .003, .010, C(0x5a3426), L.plain); m.lathe(.15, .034, .12, [[.032, 0], [.030, .012], [0, .015]], 12, 0xc8402c, L.plain, { k: 20 }); m.lathe(-.19, .02, -.02, [[.055, 0], [.066, .022], [.048, .05], [0, .058]], 10, 0x8f8a80, L.rock); m.pop();
  m.box(.23, T + .02, -.17, .12, .03, .12, 0x3a2418); m.box(.23, T + .115, -.17, .088, .16, .088, 0xffd08a, L.plain, { e: 2.2 }); for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) m.box(.23 + a * .05, T + .115, -.17 + b * .05, .012, .17, .012, 0x3a2418); m.box(.23, T + .21, -.17, .13, .025, .13, 0x3a2418); m.tube([[.19, T + .22, -.17], [.23, T + .29, -.17], [.27, T + .22, -.17]], .006, 0x3a2418, L.plain, 5);
  m.tube(Array.from({ length: 25 }, (_, i) => [Math.cos(i * .2618) * .352, T - .16 + Math.sin(i * .5) * .012, Math.sin(i * .2618) * .352]), .020, 0xb8362a, L.cloth, 6); for (const s of [-1, 1]) m.tube([[s * .02, T - .16, .36], [s * .06, T - .26, .385], [s * .05, T - .38, .39]], .016, 0xb8362a, L.cloth, 5);
  return m.geo();
})();

export function initCookbook(G) {
  const { S, W, world, gfx, people, sparks, sfx, audio, toast, banner, save, hud, give, has, pay, costText, openPanel, closePanel, ITEMS, COIN } = G, $ = id => document.getElementById(id);
  const E = () => G.net?.share.eatery() || S.eat, solid = surf('solid', { nocut: true }), pic = {}; wire(E); if (!S.larder || typeof S.larder !== 'object' || Array.isArray(S.larder)) S.larder = {};
  /* somebody who has moved on leaves the recipe with Tome */
  const stand = id => id === 'aoi' && S.flags.released && G.sky.night > S.flags.released + 1 ? 'tome' : id;
  const say = () => ({ name: id => people.by[stand(id)]?.f.n || id, hearts: id => stand(id) === id ? people.hearts(id) : 5, coins: S.coins, tale: !!S.tale?.done });
  /* a picture of the real plate, taken once */
  const stack = () => [...cakes.map((f, i) => [f().clone().translate((i - 1) * .003, CAKE_Y(i), (i % 2) * .004), solid]), ...finished().children.map(m => [m.geometry, m.material])];
  const face = (id, gold) => pic[id + !!gold] ??= gfx.thumb([[dish(id, 1), solid], ...(id === 'cake' ? stack() : []), ...(gold ? [[garnishGeo(id), solid]] : [])], 224).toDataURL();
  const stamp = k => k ? `<span class="medal m${k}">${RANK[k]}</span>` : '';

  /* ---- the next step ---- */
  const goalOf = n => { if (G.level) return null; const D = DISHES[n.id]; if (n.k === 'learn' && D.by[0] !== '@') { const v = people.by[D.by === '!tale' ? 'tome' : stand(D.by)]; return v && !v.hidden ? [v.x, v.z, 3.2] : null; } if (n.k === 'learn') { const k = D.by.slice(1); if (k === 'gloam') return G.gate(); return LIE[k]; } if (n.k === 'tool') return [W.SMITH.x, W.SMITH.z, 2.6]; if (n.k === 'tale') return G.tale.goal(); return n.k === 'all' ? null : [HALL.x, HALL.z, 3.4]; };
  const icon = n => ({ open: 'lantern', learn: DISHES[n.id]?.ic, tale: 'lantern', tool: n.id, star: 'star', feed: 'star', gold: DISHES[n.id]?.ic, all: 'star' })[n.k] || 'star';
  const step = () => { const n = next(E(), say()); return { ...n, i: icon(n), goal: () => goalOf(n) }; };

  /* ---- learning ---- */
  function gain(id, how) { const e = E(); if (!learn(e, id)) return; if (e !== S.eat && !S.eat.menu.includes(id)) S.eat.menu.push(id); mendCook(S.eat); sfx.shrine(); audio.chime?.(); save(); hud(); G.changed(); page(id, how); }
  const bold = s => `<b class="new">${s}</b>`, ext0 = people.ext, news0 = people.extNews;
  const lesson = v => DK.find(id => { const D = DISHES[id]; return TEACH[id] && (D.by === '!tale' ? v.id === 'tome' && S.tale?.done : stand(D.by) === v.id && (stand(D.by) !== D.by || people.hearts(v.id) >= D.h)) && open(E(), id); });
  people.ext = v => { const o = ext0?.(v) || [], id = lesson(v); if (id) { const [q, a, b] = TEACH[id]; o.push([bold(q), () => { people.react(v, 'talk'); people.scene(v, a, [['Watch closely', () => { people.react(v, 'cheer'); people.scene(v, b, [['Thank you', () => { people.stop(); gain(id, `${v.f.n} taught you this.`); }]]); }]]); }]); } return o.length ? o : null; };
  people.extNews = v => !!news0?.(v) || !!lesson(v);

  /* ---- pages in far places ---- */
  const front = initFrontage({ world, sky: G.sky, player: G.player, stars: () => E().stars || 0 });
  let lying = null, floor = null, wild = null, air = 0;
  const here = () => { const e = E(); return DK.find(id => DISHES[id].by?.[0] === '@' && DISHES[id].by !== '@gloam' && LIE[DISHES[id].by.slice(1)] && open(e, id) && hyp(LIE[DISHES[id].by.slice(1)][0] - G.player.x, LIE[DISHES[id].by.slice(1)][1] - G.player.z) < 46); };
  const paper = (scene, x, y, z) => { const m = new THREE.Mesh(standGeo(), solid); m.position.set(x, y, z); m.rotation.y = .35; m.castShadow = m.receiveShadow = true; scene.add(m); return m; };
  function drop(o) { o?.m.removeFromParent(); return null; }
  function update(dt) {
    const Lv = G.level; if (Lv !== floor) { floor = Lv; wild = drop(wild); if (Lv?.wild === 'wood' && open(E(), 'broth')) { const p = Lv.forage?.find(f => f.k === 'pepper' && !f.got) || Lv.forage?.[0]; if (p) wild = { id: 'broth', x: p.x + 1.3, z: p.z + .8, m: paper(Lv.scene, p.x + 1.3, 0, p.z + .8) }; } }
    front.update(dt, G.mode === 'surface'); if ((air -= dt) > 0) return; air = .5; if (Lv || G.mode !== 'surface') { if (wild) glint(wild, 0); return; }
    const id = here(); if (id !== lying?.id) { lying = drop(lying); if (id) { const [x, z] = LIE[DISHES[id].by.slice(1)]; lying = { id, x, z, m: paper(world.scene, x, world.groundY(x, z), z) }; } } if (lying) glint(lying, lying.m.position.y);
  }
  const glint = (o, y) => { if (hyp(o.x - G.player.x, o.z - G.player.z) < 30) sparks.burst(o.x, y + 1.0, o.z, 0xffd070, 3, .5, 1.6, .06, -.5); };
  function prompt() { const o = G.level ? wild : lying; if (!o || hyp(o.x - G.player.x, o.z - G.player.z) > 2.3) return null; return ['Pick up the page', () => { const w = DISHES[o.id].by.slice(1); drop(o); if (o === wild) wild = null; else lying = null; G.player.em = 'bow'; G.player.emT = G.player.emD = 1.1; gain(o.id, FOUND[w]); }]; }
  /* the mill and the orchard give a cook a little something, once a day */
  function visit(id) { const g = id === 'mill' ? ['flour', 5] : id === 'orchard' ? ['persimmon', 4] : null, e = E(); if (!g || S.larder[id] === G.sky.night || !e.menu.some(k => DISHES[k].uses[g[0]])) return; S.larder[id] = G.sky.night; give(g[0], g[1]); }

  /* ---- the smith ---- */
  const wants = () => TOOLS.find(t => !owns(E(), t.id));
  const smith = () => { const e = E(), t = e.nights ? wants() : null; return t ? `<h3>For your kitchen</h3><div class="row"><div class="i">${ic(t.id)}</div><div class="m">${t.n}<small>${t.d}</small><span class="cost">${costText(t.cost)}</span></div><button data-forge="${t.id}" ${has(t.cost) ? '' : 'disabled'}>Forge</button></div>` : ''; };
  function smithWire(box) { const b = box.querySelector('[data-forge]'); if (b) b.onclick = () => { const t = TOOL[b.dataset.forge]; if (!has(t.cost)) return; pay(t.cost); forge(E(), t.id); sfx.chop(); setTimeout(() => sfx.shrine(), 260); save(); hud(); G.changed(); const nu = E().menu.filter(id => DISHES[id].tool === t.id); openPanel(t.n, `<div class="recipe"><div class="big1">${ic(t.id)}</div><div class="rm"><p class="tale1">“${t.say}”</p><p>${t.d}</p>${nu.length ? `<p><b>${nu.map(id => DISHES[id].n).join(' and ')}</b> ${nu.length > 1 ? 'are' : 'is'} on your board now.</p>` : ''}<p class="dim">It is waiting in your kitchen.</p></div></div><button class="big" id="rok">Good</button>`, () => { $('rok').onclick = closePanel; }); }; }

  /* ---- pages of the book ---- */
  const where = id => { const D = DISHES[id]; return !D.by ? 'You have always known it' : D.by === '!tale' ? 'At the end of the long story' : D.by[0] === '@' ? `A page at ${SPOT[D.by.slice(1)]}` : `${people.by[stand(D.by)]?.f.n} knows this one`; };
  function leaf(id, how) {
    const e = E(), D = DISHES[id], k = medal(e, id), n = e.made[id] || 0, goal = MEDAL[k], on = board(e).includes(id), ready = can(e, id);
    return { D, on, ready, html: `<div class="recipe"><img alt="${D.n}" src="${face(id, k === 3)}"><div class="rm">${how ? `<p class="dim">${how}</p>` : ''}<p class="tale1">${D.s}</p><p><b>${D.d}.</b> <span class="nb">Guests pay ${price(e, id)} ${COIN}</span></p><p class="needs">${Object.entries(D.uses).map(([q, c]) => `<span class="nb">${ITEMS[q]} ${c} ${word(q, c)}</span>`).join('')}${Object.entries(D.bag || {}).map(([q, c]) => `<span class="nb">${ITEMS[q]} ${c} ${word(q, c)}, from your bag</span>`).join('')}</p>${ready ? '' : `<p class="lack">You need ${TOOL[D.tool].n.replace(/^(A|The)/, a => a.toLowerCase())} first. The smith makes it.</p>`}</div></div>${how ? D.gift ? `<p style="text-align:center">In your pantry now: ${Object.entries(D.gift).map(([q, c]) => `${ITEMS[q]} ${c} ${word(q, c)}`).join(', ')}</p>` : '' : `<div class="prac"><div class="bar"><i style="width:${goal ? Math.round(n / goal * 100) : 100}%"></i></div><p>${stamp(k)} ${goal ? `${goal - n} more good ones for <b>${RANK[k + 1].toLowerCase()}</b>: ${GIVES[k + 1].toLowerCase()}.` : 'There is nothing left to teach you about this one.'}</p></div>`}` };
  }
  const flip = (l, id) => !l.ready || G.shift() ? '' : `<button class="big alt" id="ron">${l.on ? 'Take it off tonight\'s board' : 'Put it on tonight\'s board'}</button>`;
  function page(id, how) {
    const l = leaf(id, how), D = l.D; openPanel(how ? `You learned ${/s$/.test(D.n) ? '' : 'a new dish: '}${D.n.toLowerCase()}` : D.n, `${l.html}<button class="big" id="rok">${how ? 'I will try it tonight' : 'Back to the book'}</button>${how ? '' : flip(l, id)}`, () => {
      $('rok').onclick = how ? closePanel : () => book(); if ($('ron')) $('ron').onclick = () => { if (toggle(E(), id)) page(id); }; });
  }
  let open1 = null; const narrow = () => innerWidth < 860;
  function book(id = open1) {
    const e = E(); if (!e.menu.includes(id)) id = e.menu[e.menu.length - 1]; open1 = id; const l = leaf(id); openPanel('Recipe book', `<div class="spread"><div><p class="dim">${e.menu.length} of ${DK.length} dishes. Cook one well often and it gets easier.</p>${[1, 2, 3, 4, 5].map(t => { const l = DK.filter(id => DISHES[id].tier === t); return `<h3>${TIER[t]}</h3><div class="cards2">${l.map(id => { const k = e.menu.includes(id), m = medal(e, id), o = k || open(e, id); return `<button class="rc ${k ? '' : 'un'}${k && id === open1 ? ' sel' : ''}" ${k ? `data-r="${id}"` : 'disabled'}>${k ? `<img alt="" src="${face(id, m === 3)}">` : `<span class="q">${ic(DISHES[id].ic)}</span>`}<b>${k || o ? DISHES[id].n : 'Not yet'}</b><small>${k ? stamp(m) || `Good ones: ${e.made[id] || 0}` : o ? where(id) : 'Win more stars first'}</small></button>`; }).join('')}</div>`; }).join('')}</div><div class="leaf"><h3>${l.D.n}</h3>${l.html}${flip(l, id)}</div></div>`, () => {
      const box = $('panelBox'); box.classList.add('wide'); const again = q => { const y = box.scrollTop; book(q); box.scrollTop = y; };
      box.querySelectorAll('[data-r]').forEach(b => b.onclick = () => { sfx.tick(); if (narrow()) page(b.dataset.r); else { again(b.dataset.r); box.querySelector('.rc.sel')?.focus(); } }); if ($('ron')) $('ron').onclick = () => { if (toggle(E(), id)) again(id); }; });
  }
  /* put a dish on the board or take it off */
  function toggle(e, id) { const b = board(e); if (b.includes(id)) { if (b.length < 2) { toast('Something has to be on the board'); return false; } e.board = b.filter(k => k !== id); } else { if (b.length >= cap(e)) { toast(`The board holds ${cap(e)} dishes. Take one off first`); return false; } e.board = [...b, id]; } sfx.tick(); G.changed(); save(); return true; }
  const boardHtml = (e, mul = 1) => { const b = board(e), l = [...b, ...e.menu.filter(id => !b.includes(id) && can(e, id))], busy = !!G.shift(); return `<p class="dim">${busy ? 'The board is set until closing time.' : `${b.length} of ${cap(e)}. Only these are cooked and asked for tonight.`}</p><div class="chips">${l.map(id => `<button data-bd="${id}" aria-pressed="${b.includes(id)}" ${busy ? 'disabled' : ''}>${ic(DISHES[id].ic)}<span>${DISHES[id].n}<small>${Math.round(price(e, id) * mul)} ${COIN}</small></span></button>`).join('')}</div>`; };
  const boardWire = (box, e, again) => box.querySelectorAll('[data-bd]').forEach(b => b.onclick = () => { if (toggle(e, b.dataset.bd)) again(); });
  return { next: step, quest: () => { if (!E().nights && !S.eat.nights) return null; const n = step(); return ['cook', 'The kitchen', [n.t, n.d], n.i, n.goal]; }, update, prompt, visit, smith, smithWire, page, book, boardHtml, boardWire, medal: stamp, gives: k => GIVES[k] + '.', gain, face, get lying() { return lying; }, get wild() { return wild; } };
}

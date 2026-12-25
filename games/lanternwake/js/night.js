/* Tonight: every night the town would love two or three small things. The list follows from the number of the night,
   so friends on one island see the same one. A finished list earns a stamp, and stamps add up to lasting kindnesses. */
import { rng } from './mb.js';
import { ic } from './icons.js';
import { festOf } from './fest.js';

/* on: what the game reports. n: how many, by how far into the game the night is. w: where, in a few words */
export const WISHES = {
  sell: { t: n => `Serve ${n} spirits`, n: [3, 4, 5], i: 'coin', w: 'at the stalls in the square' },
  talk: { t: n => `Talk to ${n} neighbours`, n: [2, 3, 3], i: 'pals', w: 'the ones with a name above their head' },
  bell: { t: () => 'Ring the evening bell', n: [1], i: 'sound', w: 'in the temple garden, north-west of the square' },
  drum: { t: n => `Beat the square drum ${n} times`, n: [8, 12, 16], i: 'sound', w: 'south-east corner of the square' },
  chimes: { t: () => 'Play the glass chimes', n: [1], i: 'sound', w: 'in the meadow between the city and the sea' },
  dance: { t: () => 'Dance where people can see you', n: [1], i: 'wave', w: 'a gesture, with someone near' },
  cat: { t: n => `Stroke ${n === 1 ? 'a cat' : n + ' cats'}`, n: [1, 2, 2], i: 'heart', w: 'the square has a few' },
  cook: { t: n => `Send out ${n} dishes`, n: [3, 5, 8], i: 'soup', w: 'from your kitchen, north side of the square' },
  herb: { t: n => `Pick herbs ${n} times`, n: [3, 4, 5], i: 'herb', w: 'they glow in the forest and the meadows' },
  rice: { t: n => `Harvest rice ${n} times`, n: [3, 4, 5], i: 'rice', w: 'in the paddies past the east gate' },
  wood: { t: n => `Chop ${n} trees`, n: [3, 4, 5], i: 'wood', w: 'west of the city' },
  stone: { t: n => `Mine ${n} rocks`, n: [3, 4, 5], i: 'stone', w: 'grey rocks by the hills and the shore' },
  fish: { t: n => `Catch ${n} fish`, n: [2, 3, 4], i: 'fish', w: 'at the blue ripples' },
  kill: { t: n => `Put ${n} of the dead back to rest`, n: [6, 12, 20], i: 'staff', w: 'in the Hollow, north-east' },
  stairs: { t: n => `Go down ${n} ${n > 1 ? 'floors' : 'floor'} in one trip`, n: [1, 2, 3], i: 'lantern', w: 'find the green stairs in the Hollow' },
  ember: { t: n => `Break ${n} ember crystals`, n: [2, 4, 6], i: 'ember', w: 'they burn in the Hollow' },
  sit: { t: () => 'Rest a while somewhere quiet', n: [1], i: 'tea', w: 'a bench, the swing, the hot spring, the fire' },
  dig: { t: () => 'Open a chest or dig one up', n: [1], i: 'chest', w: 'the Hollow has one on every floor' },
  build: { t: n => `Add ${n} ${n > 1 ? 'things' : 'thing'} to your land`, n: [1, 2, 3], i: 'home', w: 'past the east gate, press B there' },
  fest: { t: () => 'Take part in the festival', n: [1], i: 'star', w: '' },
};
const SETS = [['talk', 'sell', 'cat', 'bell', 'dance', 'drum', 'cook', 'chimes'], ['herb', 'fish', 'wood', 'rice', 'stone'], ['kill', 'sit', 'stairs', 'build', 'ember', 'dig']];
/* walks through each set in a shuffled order, so nothing comes twice in a row */
const deal = (set, k, salt) => { const R = rng(salt * 977 + k * 131 + 7), a = set.slice(); for (let i = a.length - 1; i > 0; i--) { const j = R() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
const from = (set, n, salt) => { const k = Math.floor(n / set.length), a = deal(set, k, salt), b = deal(set, k - 1, salt); if (a[0] === b[b.length - 1]) { a[0] = a[2]; a[2] = b[b.length - 1]; } return a[n % set.length]; };
export function wishesFor(n) {
  const big = n < 4 ? 0 : n < 10 ? 1 : 2, ids = n <= 1 ? ['sell', 'talk', 'herb'] : [festOf(n) ? 'fest' : from(SETS[0], n, 1), from(SETS[1], n, 2), from(SETS[2], n, 3)];
  return ids.map(id => { const w = WISHES[id]; return { id, n: w.n[Math.min(big, w.n.length - 1)] }; });
}
/* what the town does for you once you have done enough for it */
export const GIFTS = [
  { at: 2, id: 'heart', i: 'heart', n: 'A bowl always waiting', d: '+10 max health' },
  { at: 5, id: 'price', i: 'coin', n: 'A good name', d: 'Spirits pay a tenth more' },
  { at: 9, id: 'feet', i: 'dash', n: 'Someone taught you the alleys', d: 'Your dash comes back sooner' },
  { at: 14, id: 'heart2', i: 'heart', n: 'A second bowl', d: '+15 max health' },
  { at: 20, id: 'sure', i: 'staff', n: 'They carved you a charm', d: 'More sure hits' },
];
export const gifted = (S, id) => (S.stamps || 0) >= (GIFTS.find(g => g.id === id)?.at ?? 1e9);
export const giftHp = S => (gifted(S, 'heart') ? 10 : 0) + (gifted(S, 'heart2') ? 15 : 0);

const CSS = `#quest.open #qd{max-height:240px}.tn{margin-top:7px;padding-top:6px;border-top:1px solid rgba(255,228,186,.22);display:grid;gap:3px;justify-items:end}.tn b{font:800 12.5px/1.3 Nunito,sans-serif;color:#ffe2ab}.tn span{display:inline-flex;gap:6px;align-items:center}.tn .ok{opacity:.62;text-decoration:line-through;text-decoration-color:#ffc862}.tn em{font-style:normal;color:#ffc862;font-variant-numeric:tabular-nums}
#stampc{position:fixed;left:50%;top:26%;z-index:5;transform:translate(-50%,10px);opacity:0;transition:opacity .35s,transform .35s;pointer-events:none;width:min(300px,78vw);padding:18px 22px 20px;border-radius:10px;background:#f6e8c8;color:#3a2012;box-shadow:0 16px 44px rgba(0,0,0,.5);text-align:center}#stampc.on{opacity:1;transform:translate(-50%,0)}#stampc h5{font:700 25px/1.1 'Cormorant Garamond',serif;margin-bottom:9px}#stampc p{font:700 14px/1.55 Nunito,sans-serif;color:#6d4b30}#stampc i.sl{position:absolute;right:14px;bottom:12px;width:64px;height:64px;border-radius:50%;border:4px solid #c23a2c;color:#c23a2c;display:grid;place-items:center;transform:rotate(-14deg) scale(1);opacity:0}#stampc i.sl svg{width:34px;height:34px}#stampc.hit i.sl{opacity:.92;animation:thunk .26s cubic-bezier(.3,1.6,.5,1)}#stampc .l{text-align:left;padding-right:70px}@keyframes thunk{from{transform:rotate(-30deg) scale(2.6);opacity:0}}
.stc{display:flex;flex-wrap:wrap;gap:7px;margin:10px 0 4px}.stc i{width:30px;height:30px;border-radius:50%;border:2px dashed rgba(255,228,186,.25);display:grid;place-items:center}.stc i.on{border:2px solid #d9503a;color:#ff8a72;background:rgba(217,80,58,.16)}.stc svg{width:17px;height:17px}`;
export const css = t => { const e = document.createElement('style'); e.textContent = t; document.head.append(e); };
const FLAME = '<svg viewBox="0 0 32 32"><path d="M16 3c1 6 8 9 8 17a8 8 0 0 1-16 0c0-4 3-6 4-9 2 2 3 3 3 5 2-4 2-8 1-13z" fill="currentColor"/></svg>';

export function initNight(G) {
  const { S, toast, banner, sfx, save, hud, give, sparks, world, audio, player, people, sky, COIN } = G; css(CSS);
  S.wish = S.wish && typeof S.wish === 'object' ? S.wish : {}; S.stamps = Math.max(0, S.stamps | 0);
  const card = document.createElement('div'); card.id = 'stampc'; document.body.append(card);
  let n = 0, list = [], news = false, tick = 0, wasCur = null, wasEm = null, wasRest = null, land = -1, cats = new Set(), html = '', trip = 0, queue = [];
  const rec = () => S.wish[n] ||= { g: list.map(() => 0), d: 0, who: [] };
  function turn(to) {
    n = to; list = wishesFor(n); const r = rec(); if (!Array.isArray(r.g) || r.g.length !== list.length) S.wish[n] = { g: list.map(() => 0), d: 0, who: [] };
    for (const k of Object.keys(S.wish).map(Number).sort((a, b) => b - a).slice(5)) if (k !== n) delete S.wish[k];
    cats = new Set(); land = -1; news = true; html = ''; G.fest?.()?.dusk(n);
  }
  /* something happened that a wish might be about */
  function did(k, m = 1) {
    if (k === 'stairs') { trip += m; } if (!list.length) return; const r = rec(); if (r.d) return;
    list.forEach((w, i) => {
      if (w.id !== k || r.g[i] >= w.n) return; r.g[i] = k === 'stairs' ? Math.max(r.g[i], Math.min(w.n, trip)) : Math.min(w.n, r.g[i] + m); html = '';
      if (r.g[i] >= w.n) { queue.push([.5, () => { sfx.tile(2 + i); toast(`<b style="color:#ffc862">✓</b> ${WISHES[k].t(w.n)}`); news = true; hud(); }]); if (list.every((q, j) => r.g[j] >= q.n)) { r.d = 1; queue.push([1.5, finish]); } save(); }
    });
  }
  /* the list is done: a card with a seal on it, coins, and now and then something that stays */
  function finish() {
    S.stamps++; const c = 40 + Math.min(160, S.stamps * 10), g = GIFTS.find(q => q.at === S.stamps); S.coins += c; const extra = S.stamps % 3 === 0 ? ['ember', 2] : S.stamps % 3 === 1 ? ['lantern', 1] : ['fish', 2]; S.inv[extra[0]] += extra[1];
    card.innerHTML = `<h5>The town thanks you</h5><p class="l">${list.map(w => WISHES[w.id].t(w.n)).join('<br>')}</p><p class="l" style="margin-top:8px;color:#3a2012">${c} ${COIN} &nbsp; ${extra[1]} ${ic(extra[0])}</p>${g ? `<p class="l" style="margin-top:6px;color:#a8321f"><b>${g.n}</b><br>${g.d}</p>` : ''}<i class="sl">${FLAME}</i>`; card.className = 'on'; audio.chime();
    queue.push([.75, () => { card.classList.add('hit'); sfx.slam(); sfx.coin(); if (G.mode() === 'surface') { for (let i = 0; i < 5; i++) setTimeout(() => G.mode() === 'surface' && world.firework(sparks, player.x + (Math.random() - .5) * 26, player.z - 15 - Math.random() * 9, [0xffb050, 0xff6a8a, 0x8fe8ff, 0xffe28a][i % 4]), i * 300); world.cheer(1); } hud(); save(); }], [g ? 6 : 4.4, () => card.className = '']); if (G.maxHp) S.hp = G.maxHp();
  }
  function update(dt, paused) {
    for (let i = queue.length - 1; i >= 0; i--) if ((queue[i][0] -= dt) <= 0) { const [, f] = queue.splice(i, 1)[0]; f(); }
    if ((tick -= dt) > 0) return; tick = .2; const now = G.night(); if (now !== n) { const first = !n; turn(now); if (!first && !paused && G.mode() === 'surface') banner(`Night ${n}`); hud(); }
    if (G.mode() !== 'cave') trip = 0;
    /* things the rest of the game does not need to report: noticed by looking */
    const cur = people.cur; if (cur !== wasCur) { if (cur) { const r = rec(); if (!r.who.includes(cur.id)) { r.who.push(cur.id); did('talk'); } } wasCur = cur; }
    const em = player.emT > 0 ? player.em : null; if (em !== wasEm) { wasEm = em; if (em === 'dance' && G.mode() === 'surface' && [...people.V, ...world.npcs].some(q => !q.hidden && Math.hypot(q.x - player.x, q.z - player.z) < 9)) did('dance'); }
    const rest = G.rest(); if (rest && rest !== wasRest && rest.t > 3) { wasRest = rest; did('sit'); }
    if (list.some(w => w.id === 'cat')) people.beasts.forEach((b, i) => { if (b.pet > 0 && b.k.startsWith('cat') && !cats.has(i)) { cats.add(i); did('cat'); } });
    if (list.some(w => w.id === 'build')) { const l = G.land(); if (land >= 0 && l > land) did('build', l - land); land = l; }
  }
  const where = w => w.id === 'fest' ? G.fest?.()?.where() || '' : WISHES[w.id].w;
  /* under the objective, when that is open */
  const lines = () => { if (!list.length || (S.served < 1 && n < 2 && !rec().g.some(Boolean))) return ''; const r = rec(); return html ||= `<div class="tn"><b>${r.d ? 'Tonight is done' : 'The town would love, tonight'}</b>${list.map((w, i) => { const ok = r.g[i] >= w.n; return `<span class="${ok ? 'ok' : ''}">${WISHES[w.id].t(w.n)}${ok || w.n < 2 ? '' : ` <em>${r.g[i]}/${w.n}</em>`}</span>`; }).join('')}</div>`; };
  /* the journal page */
  const page = () => { const r = rec(), next = GIFTS.find(g => g.at > S.stamps), upto = Math.max(10, next?.at ?? S.stamps), f = G.fest?.()?.word(n) || ''; return `${list.map((w, i) => { const ok = r.g[i] >= w.n; return `<div class="row ${ok ? 'dim' : ''}"><div class="i">${ic(WISHES[w.id].i)}</div><div class="m">${WISHES[w.id].t(w.n)}<small>${ok ? 'Done' : where(w)}</small></div><b>${ok ? '✓' : w.n > 1 ? `${r.g[i]}/${w.n}` : ''}</b></div>`; }).join('')}<p>${r.d ? 'All done. The rest of the night is yours.' : 'Nothing here has to be done. Finish all three before morning and the town gives you a stamp.'}</p>${f ? `<p>${f}</p>` : ''}<h3>Stamps</h3><div class="stc">${Array.from({ length: Math.min(30, upto) }, (_, i) => `<i class="${i < S.stamps ? 'on' : ''}">${i < S.stamps ? FLAME : ''}</i>`).join('')}</div>${GIFTS.map(g => { const ok = S.stamps >= g.at; return ok || g === next ? `<div class="row ${ok ? '' : 'dim'}"><div class="i">${ic(g.i)}</div><div class="m">${ok ? g.n : 'Something at ' + g.at + ' stamps'}<small>${ok ? g.d : `${g.at - S.stamps} to go`}</small></div></div>` : ''; }).join('')}`; };
  /* the journal: what was always in it, then tonight, and a page that is not there until you find something odd */
  let tab = null; function journal(open) {
    const odd = G.odd?.(), extra = [['tonight', 'Tonight'], ...(odd?.count() ? [['odd', `Oddities ${odd.count()}/${odd.total}`]] : [])]; if (tab && !extra.some(e => e[0] === tab)) tab = 'tonight';
    people.journal((html, wire) => {
      const i = html.indexOf('</div>') + 6; let tabs = html.slice(0, i), body = html.slice(i); if (tab) { tabs = tabs.replace(/aria-selected="true"/g, 'aria-selected="false"'); body = tab === 'odd' ? odd.page() : page(); }
      tabs = tabs.replace(/<\/div>\s*$/, `${extra.map(([k, n]) => `<button data-n="${k}" role="tab" aria-selected="${tab === k}">${n}</button>`).join('')}</div>`);
      open(tabs + body, el => { wire(el); el.querySelectorAll('[data-j]').forEach(b => { const f = b.onclick; b.onclick = () => { tab = null; f(); }; }); el.querySelectorAll('[data-n]').forEach(b => b.onclick = () => { tab = b.dataset.n; journal(open); }); });
    });
  }
  return { did, update, lines, page, journal, get n() { return n; }, get list() { return list; }, get rec() { return rec(); }, news() { const v = news; news = false; return v; }, finish };
}
export const freshPlay = () => ({ wish: {}, stamps: 0, fest: {}, odd: {}, uggs: 0 });

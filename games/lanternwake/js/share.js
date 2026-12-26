/* Places two or more players own together: a piece of land, one house, or the eatery.
   Every player keeps a full copy. A place is a flat list of small facts, each stamped with a counter; the newer stamp wins,
   so edits made apart fall into place the next time the owners meet. Amounts (pantry, nights) are added up per person instead. */
import { CAT, freshLand, fitKey } from './land.js';
import { LAND } from './world.js';
import { FURN, WALLS, FLOORS } from './decor.js';
import { DISHES, STOCK, TOOLS, mendCook } from './cookery.js';
import { ic } from './icons.js';
import { HOME_KEY, mendSite, settle, stageOf } from './homes.js';

const N = LAND.w * LAND.d, DK = Object.keys(DISHES), SUMS = [...STOCK, 'nights', 'fed', ...DK.map(id => 'd_' + id)], KEEP = /^[wc]\|/, J = JSON.stringify, has = Object.hasOwn;
const isN = (v, a, b) => typeof v === 'number' && isFinite(v) && v >= a && v <= b, r2 = v => Math.round(v * 100) / 100, safe = (s, n) => String(s ?? '').replace(/[<>&"'`\u0000-\u001f\u200b-\u200f\u202a-\u202e]/g, '').trim().slice(0, n);
export const id8 = (n = 8) => Array.from({ length: n }, () => '23456789abcdefghjkmnpqrstuvwxyz'[Math.random() * 31 | 0]).join('');
const hash = s => { let a = 2166136261, b = 5381; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 16777619); b = Math.imul(b, 33) ^ c; } return (a >>> 0).toString(36) + (b >>> 0).toString(36); };

/* ---- facts of a room, a piece of land, an eatery ---- */
function roomFacts(o, r, p) { for (const [k, x, z, t] of r.items) { let q = `${p}f${k}@${r2(x)},${r2(z)}`, n = 1; while (q in o) q = q.replace(/(#\d+)?$/, `#${n++}`); o[q] = t; } o[p + 'wall'] = r.wall || 0; o[p + 'floor'] = r.floor || 0; for (const k in r.own || {}) if (r.own[k]) o[p + 'o' + k] = 1; }
export function facts(kind, d) {
  const o = {}; if (kind === 'home') roomFacts(o, d.room, 'r:');
  else if (kind === 'land') { for (const [k, x, z, r, key] of d.land.items) { o[`i${x},${z}`] = [k, r, key || 0]; if (key && d.rooms[key]) roomFacts(o, d.rooms[key], `r${key}:`); } for (let i = 0; i < N; i++) if (d.land.g[i] > 0) o[`g${i % LAND.w},${Math.floor(i / LAND.w)}`] = +d.land.g[i]; const s = d.land.site; if (s) for (const p in s.by) o['hs' + p] = [s.st, ...s.by[p]]; }
  else { o.name = d.name; o.price = d.price; o.rep = Math.round(d.rep * 10) / 10; o.best = Math.round(d.best); o.help = d.helper ? 1 : 0; for (const m of d.menu) { o['m' + m] = 1; o[`c|k_${m}|0`] = 1; } if (d.tools) { o['c|star|0'] = d.stars || 0; for (const t of d.tools) o[`c|t_${t}|0`] = 1; o['c|brd|0'] = (d.board || []).reduce((a, id) => a + 2 ** DK.indexOf(id), 0); } roomFacts(o, d.room, 'r:'); } return o;
}
/* stars, tools, known dishes and the board travel as plain numbers under c|..|0, which older copies of the game carry along without touching */
const cookFrom = (M, d) => { const v = k => M[`c|${k}|0`]?.[1], old = v('star') === undefined; d.stars = old ? null : v('star'); d.tools = TOOLS.map(t => t.id).filter(t => v('t_' + t)); const b = v('brd') || 0; d.board = DK.filter((id, i) => Math.floor(b / 2 ** i) % 2); mendCook(d); /* practice from before is only counted by whoever owned the place first */ if (old) { d.made = {}; d.fed = 0; } return d; };
const sumOf = (M, n) => { let s = 0; for (const k in M) if (k.startsWith(`c|${n}|`)) s += M[k][1] || 0; return s; }, amount = (d, n) => n === 'nights' ? d.nights : n === 'fed' ? d.fed || 0 : n.startsWith('d_') ? d.made?.[n.slice(2)] || 0 : d.stock[n] || 0;
const order = M => Object.entries(M).filter(e => e[1][1] !== null).sort((a, b) => a[1][0] - b[1][0] || (a[0] < b[0] ? -1 : 1));
function roomFrom(list, p, r) {
  const items = [], own = {}; let wall = 0, floor = 0; for (const [k0, [, v]] of list) { if (!k0.startsWith(p)) continue; const k = k0.slice(p.length), m = /^f(\w+)@([\d.]+),([\d.]+)/.exec(k); if (m) { if (has(FURN, m[1]) && isN(+m[2], 0, 14) && isN(+m[3], 0, 14) && isN(v, 0, 3) && items.length < 260) items.push([m[1], +m[2], +m[3], v | 0]); } else if (k === 'wall' && isN(v, 0, WALLS.length - 1)) wall = v | 0; else if (k === 'floor' && isN(v, 0, FLOORS.length - 1)) floor = v | 0; else if (/^o(Walls|Floor)\d+$/.test(k)) own[k.slice(1)] = 1; }
  r.items = items; r.wall = wall; r.floor = floor; r.own = own; return r;
}
/* write the facts back into the live object, keeping its identity */
export function build(kind, M, d) {
  const L = order(M); if (kind === 'land') L.sort((a, b) => stageOf(b[1][1]?.[0]) - stageOf(a[1][1]?.[0])); /* the house first: nothing may stand on it, and there is only one */ if (kind === 'home') { roomFrom(L, 'r:', d.room); return; }
  if (kind === 'land') {
    const used = new Uint8Array(N), items = [], g = Array(N).fill('0'), keys = new Set(); for (const [k, [, v]] of L) { const m = /^i(\d+),(\d+)$/.exec(k); if (m) { if (!Array.isArray(v) || !has(CAT, v[0]) || !CAT[v[0]].m || !isN(v[1], 0, 3)) continue; const c = CAT[v[0]], r = v[1] | 0, [w, h] = r % 2 ? [c.d, c.w] : [c.w, c.d], x = +m[1], z = +m[2]; if (x + w > LAND.w || z + h > LAND.d) continue; let ok = true; for (let a = x; a < x + w; a++) for (let b = z; b < z + h; b++) if (used[b * LAND.w + a]) ok = false; if (!ok) continue; for (let a = x; a < x + w; a++) for (let b = z; b < z + h; b++) used[b * LAND.w + a] = 1; const key = isN(v[2], 1, 1e9) ? v[2] | 0 : 0; items.push(key ? [v[0], x, z, r, key] : [v[0], x, z, r]); if (key) keys.add(key); } else if (k[0] === 'g' && isN(v, 0, 4)) { const q = /^g(\d{1,3}),(\d{1,3})$/.exec(k); if (q && +q[1] < LAND.w && +q[2] < LAND.d) g[+q[2] * LAND.w + +q[1]] = String(v | 0); } }
    d.land.items = items; d.land.g = g.join(''); { const by = {}; let st = 0; for (const [k, [, v]] of L) if (k.startsWith('hs') && Array.isArray(v)) { if (v[0] > st) st = v[0]; } for (const [k, [, v]] of L) if (k.startsWith('hs') && Array.isArray(v) && v[0] === st) by[k.slice(2)] = v.slice(1); d.land.site = st ? { st, by } : null; settle(d.land, CAT); mendSite(d.land); } for (const key of keys) if (L.some(e => e[0].startsWith(`r${key}:`))) d.rooms[key] = roomFrom(L, `r${key}:`, d.rooms[key] || {}); return;
  }
  const v = k => M[k]?.[1]; d.name = String(v('name') ?? '').replace(/[<>&"\u0000-\u001f\u200b-\u200f\u202a-\u202e]/g, '').trim().slice(0, 28) || 'The Lantern Kitchen'; d.price = isN(v('price'), 0, 2) ? v('price') | 0 : 1; d.rep = isN(v('rep'), 0, 100) ? v('rep') : 0; d.best = isN(v('best'), 0, 1e7) ? v('best') : 0; d.helper = !!v('help'); d.menu = DK.filter(k => v('m' + k) || v(`c|k_${k}|0`)); d.stock ||= {}; d.made = {}; for (const n of SUMS) { const s = Math.max(0, Math.round(sumOf(M, n))); n === 'nights' ? d.nights = s : n === 'fed' ? d.fed = s : n.startsWith('d_') ? s && (d.made[n.slice(2)] = s) : d.stock[n] = s; } cookFrom(M, d); d.room = roomFrom(L, 'r:', d.room || {});
}
/* what changed here since the last look: stamps it and returns the changed keys */
export function diff(s, d, me) {
  const F = facts(s.kind, d), M = s.M, out = [], put = (k, v) => { M[k] = [++s.clk, v]; out.push(k); };
  for (const k in F) if (!M[k] || J(M[k][1]) !== J(F[k])) put(k, F[k]); for (const k in M) if (M[k][1] !== null && !KEEP.test(k) && !(k in F)) put(k, null);
  if (s.kind === 'eat') for (const n of SUMS) { const raw = sumOf(M, n), v = Math.round(amount(d, n)); if (v !== Math.max(0, Math.round(raw))) { const k = `c|${n}|${me}`; put(k, (M[k]?.[1] || 0) + v - raw); } } return out;
}
/* take in someone else's facts; true if any was newer */
export function merge(s, list) {
  let hit = false, room = 7000 - Object.keys(s.M).length; for (const e of list) { if (!Array.isArray(e)) continue; let [k, t, v = null] = e; if (s.kind === 'land' && typeof k === 'string') k = fitKey(k); if (typeof k !== 'string' || k.length > 48 || !/^[wcirgfmnphob]/.test(k) || !Number.isInteger(t) || t < 1 || t > 9e8) continue; const j = J(v); if (j.length > 90 || (KEEP.test(k) && k[0] === 'c' && !isN(v, -1e7, 1e7))) continue; const m = has(s.M, k) ? s.M[k] : null; if (!m && room-- < 1) continue; if (m && (m[0] > t || (m[0] === t && J(m[1]) >= j))) continue; s.M[k] = [t, v]; s.clk = Math.max(s.clk, t); hit = true; } return hit;
}
export const digest = s => hash(Object.keys(s.M).filter(k => s.M[k][1] !== null).sort().map(k => k + '=' + J(s.M[k][1])).join(';'));
export const packed = s => { const by = {}; for (const k in s.M) (by[s.M[k][0]] ||= []).push(k, s.M[k][1]); return Object.entries(by).map(([t, l]) => [+t, l]); };
export const unpacked = v => { const o = []; for (const g of Array.isArray(v) ? v.slice(0, 8000) : []) if (Array.isArray(g) && Array.isArray(g[1])) for (let i = 0; i + 1 < g[1].length && o.length < 8000; i += 2) o.push([g[1][i], g[0], g[1][i + 1]]); return o; };

/* ---- the game's side: who owns what with whom, invitations, keeping copies level ---- */
export function initShare(G, net) {
  const { S, toast, banner, save, hud, openPanel, closePanel, audio } = G, $ = id => document.getElementById(id); S.pid ||= id8(); if (!Array.isArray(S.shares)) S.shares = []; for (const s of S.shares) if (s?.kind === 'eat' && !s.mine && s.doc && !s.doc.tools) { s.doc.menu ||= []; cookFrom(s.M || {}, s.doc); }
  const byId = id => S.shares.find(s => s.id === id), copy = (id, kind) => { const s = id && byId(id); return s && !s.mine && s.got && s.kind === kind ? s : null; }, mineOf = (kind, key) => S.shares.find(s => s.mine && s.kind === kind && (kind !== 'home' || String(s.key) === String(key)));
  const docOf = s => s.mine ? s.kind === 'land' ? S : s.kind === 'eat' ? S.eat : S.rooms[s.key] ? { room: S.rooms[s.key] } : null : s.doc, pal = p => !!p.pid && p.pid !== S.pid;
  const others = s => Object.keys(s.M).filter(k => k.startsWith('w|') && k !== 'w|' + S.pid && s.M[k][1]).map(k => [k.slice(2), safe(s.M[k][1], 16) || 'A friend']), names = s => others(s).map(o => o[1]).join(' and ') || 'nobody else now', isIn = (s, p) => !!(p.pid && s.M['w|' + p.pid]?.[1]);
  /* the land on show and the eatery that is yours to run, whichever copy that is */
  const home = () => copy(S.landAt, 'land')?.doc || S, landId = () => (copy(S.landAt, 'land') || mineOf('land'))?.id || net.tag, eatShare = () => copy(S.eatAt, 'eat') || mineOf('eat'), eatery = () => copy(S.eatAt, 'eat')?.doc || S.eat, eatId = () => eatShare()?.id || net.tag, landShare = () => copy(S.landAt, 'land') || mineOf('land');
  function room(kind, key, id) { if (kind === 'eat') return { id: eatId(), key: 'eat', E: eatery() }; const s = id && byId(id); if (s?.kind === 'home') { const d = docOf(s); return d ? { id, key: 'home', data: d.room } : null; } const h = home(), one = h === S && mineOf('home', key); return { id: one ? one.id : landId(), key: one ? 'home' : String(key), data: h.rooms[key] ??= G.freshRoom(key) }; }
  const freshM = s => { s.M['w|' + S.pid] = [++s.clk, S.name]; };

  /* invitations */
  const asked = new Map(), inv = new Map();
  const label = s => s.kind === 'land' ? s.mine ? 'Your land' : `${s.from}'s land` : s.kind === 'eat' ? safe(docOf(s)?.name, 28) || 'The eatery' : s.mine ? `Your ${CAT[s.hk]?.n.toLowerCase()}` : `${s.from}'s ${CAT[s.hk]?.n.toLowerCase()}`;
  function invite(p, kind, it) { const old = mineOf(kind, it?.[4]), id = old?.id || 'S' + id8(5); asked.set(p.tag + id, { kind, key: it?.[4] || 0, hk: it?.[0] || '' }); net.act('i', p.tag, id, kind, it?.[0] || '', kind === 'eat' ? S.eat.name : '', it?.[4] || 0); toast(`You ask ${p.name}`); }
  function offer(p) {
    const has = (kind, key) => { const s = mineOf(kind, key); return s && isIn(s, p); }, row = (k, t, d, done, i = '') => `<div class="row"><div class="m">${t}<small>${d}</small></div>${done ? '<span class="dim">Shared</span>' : `<button data-sh="${k}" data-i="${i}">Share</button>`}</div>`, hs = S.land.items.map((it, i) => [it, i]).filter(([it]) => G.inner.kindOf(it[0]) && it[4] !== HOME_KEY);
    openPanel(`Share with ${p.name}`, `<p>You will both own what you share. Either of you can change it, also while the other is away.</p>${row('eat', safe(S.eat.name, 28), 'Run it together: one kitchen, menu and pantry, and the takings split between whoever is working.', has('eat'))}${row('land', 'Your land and every home on it', 'Both of you build, plant, decorate and collect rent.', has('land'))}${hs.map(([it, i]) => row('home', `Only your ${CAT[it[0]].n.toLowerCase()}`, 'Both of you furnish it.', it[4] && (has('home', it[4]) || has('land')), i)).join('')}`,
      () => $('panelBox').querySelectorAll('[data-sh]').forEach(b => b.onclick = () => { closePanel(); if (!net.live().includes(p)) return toast(`${p.name} has gone`); const it = b.dataset.sh === 'home' ? S.land.items[+b.dataset.i] : null; if (it) { it[4] ??= G.newKey(); G.inner.roomData(it[4]); } invite(p, b.dataset.sh, it); }));
  }
  const what = v => v.kind === 'land' ? 'their land and every home on it' : v.kind === 'eat' ? `their eatery, ${v.name || 'the kitchen'},` : `their ${CAT[v.hk]?.n.toLowerCase()}`;
  function answer(id) { const v = inv.get(id); if (!v) return; openPanel('An offer to share', `<p><b>${v.p.name}</b> wants to share ${what(v)} with you.</p><p class="dim">You will both own it and can both change it. ${v.kind === 'home' ? 'Your own homes stay yours.' : v.kind === 'land' ? 'Your own land stays yours, and you can switch between them from the friends panel.' : 'Your own kitchen stays yours too.'}</p><button class="big" id="shy">Share it</button><button class="big alt" id="shn">No, thank you</button>`, () => { $('shy').onclick = () => { closePanel(); accept(id); }; $('shn').onclick = () => { inv.delete(id); net.act('no', v.p.tag); closePanel(); }; }); }
  function accept(id) { const v = inv.get(id); inv.delete(id); if (!v || !net.live().includes(v.p)) return toast('They have gone. Ask them again next time.'); if (!byId(id)) { const s = { id, kind: v.kind, hk: v.hk, key: v.key, by: v.p.pid, from: v.p.name, mine: false, got: false, clk: 0, M: {}, doc: v.kind === 'land' ? { land: freshLand(), rooms: {} } : v.kind === 'eat' ? { stock: {}, menu: [], nights: 0, room: { items: [] } } : { room: { items: [] } } }; s.M['w|' + v.p.pid] = [1, v.p.name]; freshM(s); S.shares.push(s); } net.act('y', v.p.tag, id); toast('Fetching the keys'); save(); }
  function did(p, a) {
    const k = a[1], id = String(a[3] ?? '').slice(0, 6);
    if (k === 'i' && a[2] === net.tag && /^S[2-9a-z]{5}$/.test(id) && pal(p) && ['land', 'eat', 'home'].includes(a[4]) && (a[4] !== 'home' || G.inner.kindOf(String(a[5])))) { if (inv.size > 5) return; if (byId(id)) { if (!byId(id).mine) net.act('y', p.tag, id); return; } inv.set(id, { p, kind: a[4], hk: String(a[5] || ''), name: safe(a[6], 28), key: Number.isInteger(a[7]) ? a[7] : 0 }); audio.chime(); if (G.idle()) answer(id); else toast(`${p.name} wants to share something with you. Open the friends panel to answer.`); return; }
    if (k === 'no' && a[2] === net.tag) return toast(`${p.name} would rather not just now`);
    if (k === 'y' && a[2] === net.tag) { const q = asked.get(p.tag + id); if (!q || !pal(p)) return; asked.delete(p.tag + id); let s = byId(id); if (!s) { s = { id, kind: q.kind, hk: q.hk, key: q.key, mine: true, got: true, clk: 0, M: {} }; freshM(s); S.shares.push(s); } s.M['w|' + p.pid] = [++s.clk, p.name]; s.dirty = true; banner(s.kind === 'eat' ? `You and ${p.name} run ${label(s)} together` : `${label(s)} is shared with ${p.name}`); audio.chime(); G.moved(); save(); return; }
    if (k === 'w') { const s = byId(String(a[2])); if (!s || !isIn(s, p) || !s.got) return; const box = s.id in inbox ? inbox[s.id] : inbox[s.id] = []; if (box.length < 4000) box.push(...(Array.isArray(a[3]) ? a[3].slice(0, 80) : [])); return; }
    if (k === 'z') { const s = byId(String(a[2])); if (!s || !isIn(s, p)) return; s.M['w|' + p.pid] = [++s.clk, null]; toast(`${p.name} no longer shares ${label(s)}. Your copy stays.`); if (s.mine && !others(s).length) { S.shares.splice(S.shares.indexOf(s), 1); G.moved(); } save(); }
  }
  function stop(s) { openPanel('Stop sharing?', `<p>${s.mine ? `${label(s)} stays yours. ${names(s)} will keep a copy as it is now.` : `You will lose your copy of ${label(s)}. ${names(s)} will keep theirs.`}</p><button class="big" id="shx">Stop sharing</button>`, () => $('shx').onclick = () => { net.act('z', s.id); const was = s.id === G.inner.at; S.shares.splice(S.shares.indexOf(s), 1); if (S.landAt === s.id) S.landAt = null; if (S.eatAt === s.id) S.eatAt = null; closePanel(); if (was && G.mode === 'inside') G.inner.leave(); G.moved(); save(); toast('Done'); }); }

  /* keeping level */
  const inbox = {}, off = {}; let next = 0; const want = new Set();
  function apply(s) { const d = docOf(s); if (!d) return; if (!s.got) { s.got = true; build(s.kind, s.M, d); if (s.kind === 'land') S.landAt = s.id; if (s.kind === 'eat') S.eatAt = s.id; banner(s.kind === 'eat' ? `${label(s)} is yours too` : `You share ${label(s)}`); audio.chime(); G.moved(); } else { build(s.kind, s.M, d); G.changed(s); } s.dirty = true; save(); hud(); }
  function level(now) {
    if (now < next) return; next = now + .3;
    for (const s of S.shares) {
      if (G.busy(s)) continue; const d = docOf(s), box = inbox[s.id]; let fresh = false;
      if (d && s.got) { const ch = diff(s, d, S.pid); if (s.M['w|' + S.pid]?.[1] !== S.name) { s.M['w|' + S.pid] = [++s.clk, S.name]; ch.push('w|' + S.pid); } if (ch.length) { s.dirty = true; const l = ch.map(k => [k, ...s.M[k]]); if (net.on && J(l).length < 460) net.act('w', s.id, l); } }
      if (box) { delete inbox[s.id]; fresh = merge(s, box); }
      for (const p of net.live()) { if (!isIn(s, p) || !p.h) continue; const key = 's' + s.id, theirs = p.h[s.id], q = p.tag + s.id, b = p.blobs[key]; if (b?.v && b.n !== b.seen) { b.seen = b.n; if (merge(s, b.v.v)) fresh = true; if (want.delete(q)) net.unask(p.tag, key); }
        if (!theirs || theirs === '-' || theirs === (s.dig ??= digest(s))) { delete off[q]; if (want.delete(q)) net.unask(p.tag, key); } else if (!want.has(q)) { off[q] ??= now; if (now - off[q] > (s.got ? 1.4 : 0)) { delete off[q]; want.add(q); net.ask(p.tag, key); } } }
      if (fresh && (s.got || Object.keys(s.M).length > 2)) apply(s); if (s.dirty) { s.dirty = false; s.dig = digest(s); }
    }
  }
  const shown = () => S.shares.length ? Object.fromEntries(S.shares.filter(s => s.got || !s.mine).slice(0, 8).map(s => [s.id, s.got ? s.dig ??= digest(s) : '-'])) : null;

  /* the list in the friends panel */
  const list = () => { const v = [...inv].map(([id, q]) => `<div class="row"><div class="m">${q.p.name} offers to share<small>${what(q)}</small></div><button data-inv="${id}">Answer</button></div>`).join(''), h = S.shares.filter(s => s.got).map(s => `<div class="row"><div class="i">${ic(s.kind === 'eat' ? 'soup' : s.kind === 'land' ? 'map' : 'lantern')}</div><div class="m">${label(s)}<small>With ${names(s)}</small></div><button data-to="${s.id}">Go there</button><button data-st="${s.id}">Stop</button></div>`).join(''); return v + (h ? `<h3>Shared places</h3>${h}` : '') + (S.landAt ? '<button class="big" data-own="1">Show my own land</button>' : ''); };
  function wire(el) { el.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const { inv: i, to, st, own } = b.dataset; if (i) answer(i); else if (st) byId(st) && stop(byId(st)); else if (own) { S.landAt = null; closePanel(); G.moved(); save(); toast('Your own land is back'); } else if (to) { closePanel(); go(to); } }); }
  function go(id, key) { const s = byId(id); if (!s?.got) return false; if (s.kind === 'eat') { S.eatAt = s.mine ? null : id; G.inner.enter('eat', 'eat', eatery().name); } else if (s.kind === 'home') { if (!docOf(s)) toast('That house is gone'); else G.inner.enter(s.hk, s.mine ? s.key : 'home', label(s), null, id); } else { S.landAt = s.mine ? null : id; G.moved(); const it = key && home().land.items.find(i => String(i[4]) === String(key)); if (it && G.inner.kindOf(it[0])) G.inner.enter(it[0], it[4], CAT[it[0]].n); else G.toLand(label(s)); } save(); return true; }
  const near = () => { const s = landShare(); return s ? 1 + others(s).length : 1; };
  return { byId, doorOf: (p, key) => S.shares.find(s => s.kind === 'home' && !s.mine && s.got && s.by === p.pid && String(s.key) === String(key)), did, level, shown, offer, list, wire, go, home, landId, eatery, eatId, eatShare, landShare, room, names, others, isIn, label, split: near, docOf, mineOf, answer, accept, inv, blob: key => { const s = byId(key.slice(1)); return s?.got ? { v: packed(s) } : null; }, mayRead: (p, key) => { const s = byId(key.slice(1)); return !!s && isIn(s, p); } };
}

/* Thirteen keepers with a counter each: what they have today, what they say, and what you carry from one to another.
   Models and places are in shopfronts.js, words and prices in shopdata.js, small things and their pictures in goods.js. */
import * as THREE from 'three';
import { figure, Crowd } from './chars.js';
import { surf, U } from './gfx.js';
import { hyp, clamp } from './mb.js';
import { I, ic } from './icons.js';
import { NIGHT } from './sky.js';
import { SPOTS } from './spots.js';
import { ODD } from './odd.js';
import { heartsHtml } from './people.js';
import { shopGeo, spotOf, ITEM, trifle } from './shopfronts.js';
import { markSvg } from './marks.js';
import { PAPERS, DYES, WARM, pic } from './goods.js';
import { SHOPS, GOODS, NAMES, SKILLS, ERRANDS, FREE, PARCEL } from './shopdata.js';

export const IDS = Object.keys(SHOPS); for (const id of IDS) I['sh_' + id] = markSvg(id);
/* how to find them, in the words of somebody who has been there */
const WHERE = { seeds: 'a green cart by the crossroads outside the east gate', fish: 'a striped boat tied to the long pier', tea: 'a leaning house at the edge of Maple Lake', spring: 'a red kiosk where the bamboo steams', snow: 'a sledge that got stuck at the snow line, over the pass', whet: 'a slate roof on the mountain road, and a goat', curio: 'a purple boat, upside down, outside the Hollow', pets: 'a basket the size of a house, west of the city', lamp: 'a paper carp that glows by the Reedwater road', box: 'a stand with no keeper, by the old orchard in the east', tailor: 'coloured cloth over the roofs, east of the square', books: 'a roof like an open book, by the canal in the city', pickle: 'a very large barrel, just north of the square' };
/* ---- what is kept in a world ---- */
export const freshShop = () => ({ k: {}, own: {}, t: {}, n: {}, got: {}, sold: {}, day: 0, er: {}, no: {}, tip: [], odd: {}, paper: '', box: 0 });
const small = k => `<i class="ic">${pic(k)}</i>`, obj = o => o && typeof o === 'object' && !Array.isArray(o), num = (v, a, b, d = 0) => Number.isFinite(+v) ? clamp(+v, a, b) : d, clean = (o, ok, f) => obj(o) ? Object.fromEntries(Object.entries(o).filter(([k]) => ok(k)).map(([k, v]) => [k, f(v)])) : {};
export const real = k => { const [a, b] = k.split(':'); return a === 'paper' ? Object.hasOwn(PAPERS, b || '') : a === 'dye' ? Object.hasOwn(DYES, b || '') : a === 'skill' ? Object.hasOwn(SKILLS, b || '') : Object.hasOwn(GOODS, k); };
export function mendShops(S) {
  const o = obj(S.shop) ? S.shop : {}, top = (Number.isFinite(S.time) ? S.time : 0) + NIGHT, shop = id => IDS.includes(id), count = v => Math.round(num(v, 0, 99));
  S.shop = {
    k: clean(o.k, shop, v => ({ m: count(v?.m), v: Math.round(num(v?.v, 0, 1e6)), d: Math.round(num(v?.d, 0, 1e6)), p: num(v?.p, 0, 50), s: v?.s ? 1 : 0 })), own: clean(o.own, k => real(k), () => 1), t: clean(o.t, () => true, v => num(v, 0, top)), n: clean(o.n, () => true, count),
    got: clean(o.got, () => true, count), sold: clean(o.sold, () => true, count), day: Math.round(num(o.day, 0, 1e6)), er: clean(o.er, k => Object.hasOwn(ERRANDS, k), v => Math.round(num(v, 0, 3))), no: clean(o.no, k => Object.hasOwn(ERRANDS, k), v => num(v, 0, 1e6)),
    tip: Array.isArray(o.tip) ? o.tip.filter(t => typeof t === 'string' && (shop(t) || SPOTS.some(s => 'spot:' + s.id === t))).slice(0, 60) : [], odd: clean(o.odd, k => Object.hasOwn(ODD, k), () => 1), paper: typeof o.paper === 'string' && Object.hasOwn(PAPERS, o.paper) ? o.paper : '', box: num(o.box, -200, 200),
  };
  if (S.shop.paper && !S.shop.own['paper:' + S.shop.paper]) S.shop.paper = '';
}
/* is it still working? has it been bought? the colour of the staff light */
export const on = (S, k) => (S.shop?.t[k] || 0) > S.time, owns = (S, k) => !!S.shop?.own[k], glow = S => PAPERS[S.shop?.paper]?.[1] || WARM;

/* ---- the same day looks the same to everybody: every number here comes from the day alone ---- */
const roll = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); h ^= h >>> 15; h = Math.imul(h, 2246822507); h ^= h >>> 13; h = Math.imul(h, 3266489909); return ((h ^ h >>> 16) >>> 0) / 4294967296; };
const order = (l, seed) => l.map((v, i) => [roll(seed + i), v]).sort((a, b) => a[0] - b[0]).map(q => q[1]);
export function stock(id, day, kind, has = () => true) {
  const D = SHOPS[id], wx = D.wx?.[kind], ware = k => !Object.hasOwn(NAMES, k) || has(k), l = D.sell.filter(q => q[3]), rest = order(D.sell.filter(q => !q[3]), id + day); l.push(...rest.slice(0, 1 + (roll(id + '+' + day) > .5)));
  if (D.skill) for (const k of order(Object.keys(SKILLS), 'sk' + day).slice(0, D.skill)) l.push(['skill:' + k, 80, 1]); if (D.dye) for (const k of order(Object.keys(DYES).filter(k => k !== 'night'), 'dy' + day).slice(0, D.dye)) l.push(['dye:' + k, 45, 1]);
  return l.filter(q => ware(q[0])).map(([k, p, n]) => { const f = wx?.[1] === k ? wx[2] : 1, w = Object.hasOwn(NAMES, k) ? .88 + roll(k + id + day) * .26 : 1; return { k, p: Math.max(1, Math.round(p * w * (f || 1))), n: f ? n : 0 }; });
}
/* what they take, and the one thing they want badly today */
export function wants(id, day, has = () => true) {
  const l = SHOPS[id].buy.filter(q => has(q[0])), star = l.length && roll('w' + id + day) > .4 ? l[Math.floor(roll('W' + id + day) * l.length)][0] : null; return l.map(([k, p]) => ({ k, p: Math.round(p * (k === star ? 1.5 : 1)), n: 8, star: k === star }));
}
export const pitchOf = (day, n) => { const at = d => Math.floor(roll('wagon' + d) * n); let a = at(day); if (day > 1 && a === at(day - 1)) a = (a + 1 + Math.floor(roll('on' + day) * (n - 1))) % n; return a; };
export const openAt = (id, h) => h >= SHOPS[id].h[0] && h < SHOPS[id].h[1];
export const cut = (S, id) => { const r = S.shop.k[id]; return Object.entries(ERRANDS).some(([k, e]) => S.shop.er[k] === 3 && (e.from === id || e.to === id)) ? .85 : (r?.p || 0) >= 10 ? .9 : 1; };
const clockOf = h => `${String((8 + h * 2) % 24 | 0).padStart(2, '0')}:00`;

export function initShops(G) {
  const { S, gfx, world, player, people, audio, sfx, sparks, sky, toast, banner, save, hud, COIN, ITEMS } = G, W = world.shops, Z = () => S.shop, $ = id => document.getElementById(id), box = $('panelBox'), has = k => k in S.inv, dawn = () => (Math.floor(S.time / NIGHT) + 1) * NIGHT, day = () => G.net?.night ?? sky.night;
  const rec = id => Z().k[id] ??= { m: 0, v: 0, d: 0, p: 0, s: 0 }, name = k => { const [a, b] = k.split(':'); return a === 'paper' ? PAPERS[b][0] : a === 'dye' ? `${DYES[b][0]} dye` : a === 'skill' ? SKILLS[b][0] : GOODS[k]?.n || NAMES[k]; };
  const about = k => { const [a, b] = k.split(':'); return a === 'paper' ? 'Slides into your staff lantern and changes the colour of its light. Yours for good.' : a === 'dye' ? 'A new colour in your wardrobe, for robe, sash, coat, scarf and cape.' : a === 'skill' ? 'Ten good lessons in one evening.' : GOODS[k]?.d || { wood: 'Cut, dry, and somebody else did it.', stone: 'Heavy. That is rather the point.', herb: 'They still glow a little.', rice: 'For the kitchen, the stall, or a fox.', fish: 'Fresh from this morning.', ember: 'Warm in the hand.', lantern: 'Spirits pay well for these.', flour: 'For your kitchen.', eggs: 'For your kitchen. Not the hatching kind.', persimmon: 'For your kitchen.', pepper: 'A pinch triples the price of a dish.', truffle: 'A shaving makes a dish worth four.', honey: 'One spoon makes a dish worth six.' }[k]; };
  const own1 = k => GOODS[k]?.own || k.includes(':'), left = (id, q) => own1(q.k) && Z().own[q.k] ? 0 : Math.max(0, q.n - (Z().got[id + ':' + q.k] || 0));
  const fresh = () => { const d = day(); if (Z().day !== d) { Z().day = d; Z().got = {}; Z().sold = {}; } };

  /* ---- the keepers. Each is made when you first come near, one at a time ---- */
  const K = IDS.map(id => { const s = ITEM[id] || null, f = SHOPS[id]; return { id: 'shop_' + id, sid: id, s, geo: null, c: null, f: { n: f.who, job: f.job, look: [f.fig?.small ? 'bunny' : f.fig?.kind || 'person'], plain: true }, x: 0, y: 0, z: 0, ry: 0, face: 0, base: 0, s1: f.fig?.small ? 1.02 : 1.16, ph: 0, go: 0, on: false, em: null, emT: 0, emD: 0, hold: false, o: {}, cx: 0, cz: 0, r: 1.75, sit: false }; }), by = Object.fromEntries(K.map(k => [k.sid, k]));
  const site = id => id === 'wagon' ? { ...W.pitches[now], id } : W.sites[id];
  function stand(M, s) { const k = s.k || [1.75, 0, 1.25], [x, z] = spotOf(s, k[0], k[2]), front = { fish: [.35, 3.05], tea: [.75, 2.15], spring: [-.55, 2.0], snow: [.2, 2.1], whet: [.25, 2.2], curio: [.1, 1.95], pets: [1.5, 1.75], lamp: [.1, 1.9], box: [.4, 1.7], tailor: [.2, 1.95], books: [.75, 2.05], pickle: [0, 1.8], seeds: [.2, 2.1], wagon: [.45, 2.15] }[M.sid]; M.x = x; M.z = z; M.y = s.y + k[1]; M.base = M.ry = s.ry; [M.cx, M.cz] = spotOf(s, ...front); }
  for (const M of K) if (M.sid !== 'wagon') { stand(M, W.sites[M.sid]); M.face = M.base; if (M.sid === 'fish') M.r = 1.35; }
  function make(M) { const f = SHOPS[M.sid].fig; if (!f || M.geo) return; M.geo = figure({ seed: 500 + IDS.indexOf(M.sid) * 17, skin: 0xf2c6a0, res: .028, ...f }); M.c = new Crowd(M.geo, 1, world.scene); }
  const dist = (x, z) => hyp(x - player.x, z - player.z), hour = () => sky.hour;
  /* Wade, on the evenings after the nets */
  const visit = () => Z().er.cup === 3 && hour() >= 6 && hour() < 7.5, bench = spotOf(W.sites.tea, -1.62, 2.18), home = [by.fish.x, by.fish.y, by.fish.z];

  /* ---- the night wagon ---- */
  let now = 0, wag = null, held = false, lastDay = -1; const M0 = by.wagon, HARD = [[-1.6, 0, .95], [-.4, 0, 1.0], [.7, 0, .95], [2.4, 0, .95], [3.6, 0, .75]];
  function wagon(cam) {
    const want = openAt('wagon', hour()), i = pitchOf(day(), W.pitches.length), p = W.pitches[i]; if (!wag?.visible) now = i;
    if (want && !wag?.visible && dist(p.x, p.z) < 150 && (dist(p.x, p.z) > 26 || lastDay !== day())) { if (!wag) { wag = new THREE.Mesh(shopGeo('wagon'), W.coat); wag.castShadow = wag.receiveShadow = true; world.scene.add(wag); } wag.position.set(p.x, p.y, p.z); wag.rotation.y = p.ry; wag.visible = true; now = i; stand(M0, { ...p, id: 'wagon' }); M0.face = M0.base; }
    else if (wag?.visible && ((!want && dist(wag.position.x, wag.position.z) > 40) || (want && now !== i && dist(wag.position.x, wag.position.z) > 40) || dist(wag.position.x, wag.position.z) > 170)) wag.visible = false;
    lastDay = day(); M0.on = !!wag?.visible && want; const L = U.uDynP.value[5]; if (wag?.visible && G.mode === 'surface' && L.w === 0 && dist(wag.position.x, wag.position.z) < 45) { const s = { x: wag.position.x, z: wag.position.z, ry: wag.rotation.y }, [x, z] = spotOf(s, -.3, 1.5); L.set(x, wag.position.y + 1.7, z, 9); U.uDynC.value[5].set(1.7, .92, .42, 0); }
  }
  function bump() { if (!wag?.visible || G.mode !== 'surface' || dist(wag.position.x, wag.position.z) > 8) return; const c = Math.cos(wag.rotation.y), q = Math.sin(wag.rotation.y); for (const [a, b, r] of HARD) { const x = wag.position.x + a * c + b * q, z = wag.position.z - a * q + b * c, dx = player.x - x, dz = player.z - z, d = hyp(dx, dz) || 1, o = r + .3 - d; if (o > 0) { player.x += dx / d * o; player.z += dz / d * o; } } }

  /* ---- small things that show up at a shop once a story is over ---- */
  const extra = {}; function keepsakes() { for (const [k, id] of [['wheel', 'whet'], ['book', 'books'], ['cup', 'tea']]) { const s = W.sites[id], m = extra[k], near = dist(s.x, s.z) < 60; if (Z().er[k] === 3 && near && !m) { const o = extra[k] = new THREE.Mesh(trifle(k), W.coat); o.position.set(s.x, s.y, s.z); o.rotation.y = s.ry; o.castShadow = false; world.scene.add(o); } else if (m) m.visible = near && Z().er[k] === 3; } }

  /* behind the title there is time: one keeper every few pictures, so that nobody has to be made while you walk past */
  let idle = 0; const ready = (n = 4) => { if (++idle % n) return; const M = K.find(M => !M.geo && SHOPS[M.sid].fig); if (M) make(M); };
  let slow = 0, wait = 0; function update(dt, t, free) {
    if (G.mode !== 'surface') { for (const M of K) if (M.c?.m.visible) { M.c.begin(); M.c.end(); } return; }
    if (on(S, 'bath') && S.hp < G.maxHp()) S.hp = Math.min(G.maxHp(), S.hp + dt * 1.1); if (dt) bump(); /* and so is every moment of standing still: a pause of a few hundredths shows only on the move */ if (hyp(player.vx || 0, player.vz || 0) < .2) ready(9);
    if ((slow -= dt) < 0) {
      slow = .4; wagon(); keepsakes(); const v = visit(); for (const M of K) { if (M.sid === 'fish') { if (v !== M.sit) { M.sit = v; if (v) { [M.x, M.z] = bench; M.y = W.sites.tea.y + .47; M.base = M.face = W.sites.tea.ry; } else { [M.x, M.y, M.z] = home; M.base = M.face = W.sites.fish.ry; } } M.on = v || openAt('fish', hour()); } else if (M.sid !== 'wagon') M.on = !!SHOPS[M.sid].fig && openAt(M.sid, hour()); }
      if (free) for (const M of K) { const s = M.sid === 'wagon' ? (wag?.visible ? wag.position : null) : W.sites[M.sid]; if (!s) continue; const d = dist(s.x, s.z), r = Z().k[M.sid]; if (d < 11 && !r?.s) { rec(M.sid).s = 1; Z().tip = Z().tip.filter(q => q !== M.sid); banner(SHOPS[M.sid].n); audio.chime(); save(); } }
      if ((wait -= .4) < 0) { const M = K.find(M => !M.geo && SHOPS[M.sid].fig && M.on && dist(M.x, M.z) < 46); if (M) { make(M); wait = .5; } }
    }
    for (const M of K) {
      if (!M.c) continue; const c = M.c, dx = player.x - M.x, dz = player.z - M.z, d = hyp(dx, dz); c.begin();
      if (M.on && hyp(M.x - G.camera.position.x, M.z - G.camera.position.z) < 62) {
        const talk = people.cur === M && people.talking, o = M.o, look = people.cur === M || d < 6.5; let w = look ? Math.atan2(dx, dz) - M.base : 0; w = clamp(Math.atan2(Math.sin(w), Math.cos(w)), -1.15, 1.15); let e = M.base + (M.sit ? 0 : w * .75) - M.face; e = Math.atan2(Math.sin(e), Math.cos(e)); M.face += e * Math.min(1, dt * 5);
        if (M.emT > 0) M.emT -= dt; const j = M.emT > 0 ? Math.sin((M.emD - M.emT) * 9) : 0; o.yaw = clamp(w - (M.face - M.base), -.6, .6) * (look ? 1 : 0) + (look ? 0 : Math.sin(t * .5 + M.base) * .25) + (talk ? Math.sin(t * 1.7) * .08 : 0); o.pitch = talk ? Math.sin(t * 3.1) * .05 : look ? 0 : .12 + Math.sin(t * .7 + M.base) * .06; o.left = talk ? .3 + Math.sin(t * 2.1) * .22 : M.emT > 0 ? 1.1 + j * .3 : look ? .06 : .24 + Math.sin(t * 1.3 + M.base * 3) * .14; o.mouth = talk ? .5 + .5 * Math.sin(t * 15) * Math.sin(t * 6.3) : 0; o.sit = M.sit; o.floor = M.sit ? .46 : undefined; o.ground = null;
        c.put(M.x, M.y + (M.emT > 0 ? Math.abs(j) * .05 : 0), M.z, M.face, M.s1, 0, 0, M.emT > 0 ? 1.1 - j * .3 : look ? .12 : .2 + Math.sin(t * 1.1 + M.base) * .08, 0, .03, o);
      } c.end();
    }
  }
  const cheer = (M, s = 1.4) => { M.emT = M.emD = s; };

  /* ---- E at the counter ---- */
  function prompt() {
    let b = null, bd = 9; for (const M of K) { if (M.sid === 'wagon' && !wag?.visible) continue; const d = dist(M.cx, M.cz); if (d < M.r && d < bd) { b = M; bd = d; } } if (!b) return null; const D = SHOPS[b.sid];
    if (D.box) return ['See what is on the stand', () => call(b)]; if (openAt(b.sid, hour())) return [`${ic('sh_' + b.sid)}Talk to ${D.who}`, () => call(b)]; return [`Closed until ${clockOf(D.h[0])}`, () => toast(D.off || `Opens at ${clockOf(D.h[0])}`)];
  }
  let line = '', sel = null, tab = 'buy', cur = null;
  function call(M) {
    make(M); const id = M.sid, D = SHOPS[id], r = rec(id), d = day(), was = r.d, first = !r.m; fresh(); r.s = r.m = 1; if (r.d !== d) { r.d = d; r.v++; r.p = Math.min(50, r.p + 1); } audio.chirp(D.v || 1); player.ry = Math.atan2(M.x - player.x, M.z - player.z); sel = null; tab = 'buy';
    const go = (t) => { line = t; show(id); }; save(); if (D.box) return go(note(first)); if (first) return people.scene(M, D.first, [['What do you have?', () => { people.stop(); go(D.hi[0]); }], ['Another time', () => people.stop()]]);
    if (errand(M)) return; go(greet(id, was, d));
  }
  /* they remember: how long it has been, the weather, and which way the wagon went */
  function greet(id, was, d) {
    const D = SHOPS[id], r = rec(id), o = []; if (was && d - was > 5) return D.long; const f = FREE[id]; if (f && Z().er[f[0]] === 3 && !Z().got['free:' + f[1]]) return { tea: 'Yours is poured already. First one is on the house, for whoever carries things.', whet: 'Hm. Give me the axe. ...No. No coin. Not from you.', books: 'I kept something back for you. No charge. You know why.', snow: 'I kept the first ones for you! Put that purse AWAY!' }[id]; if (visit() && id === 'tea') return 'Shh. He is on the bench. He is about to say "mm".';
    const wx = D.wx?.[sky.kind]; if (wx && was !== d) return wx[0]; if (r.p >= 10 && cut(S, id) === .9 && !Z().n['r' + id]) { Z().n['r' + id] = 1; return 'You are here so often that I have stopped counting. Regulars pay a tenth less.'; }
    if (['rain', 'storm'].includes(sky.kind)) o.push(D.wet, D.wet); if (sky.kind === 'snow') o.push(D.cold, D.cold); if (id !== 'wagon' && hour() < 10 && (id === 'books' || roll('hint' + id + d) < .3)) o.push(...Array(2).fill('The Night Wagon? ' + W.pitches[pitchOf(d, W.pitches.length)].hint)); const l = D.hi; o.push(l[(d + r.v) % l.length], l[(d * 3 + r.v + 1) % l.length]); return o[Math.random() * o.length | 0];
  }
  function note(first) { const B = Z(), D = SHOPS.box; if (B.box >= 12) { B.box = 0; G.give('herb', 3); G.give('honey', 1); audio.chime(); return 'A new note, in careful letters: "Somebody has been paying too much. This jar is for them. Do not argue. It is my box."'; } if (B.box <= -20) return 'The crow has written your name on the post. It cannot spell, but it is clearly your name.'; return first ? D.first : B.n.boxT && B.box > 0 ? 'Under the coin slot somebody has scratched a very small smile.' : D.hi[(day() + rec('box').v) % D.hi.length]; }

  /* ---- carrying something from one to another ---- */
  function errand(M) {
    const id = M.sid, E = Z().er, bye = () => people.stop();
    for (const [k, e] of Object.entries(ERRANDS)) {
      const at = E[k] || 0; if (at === 1 && e.to === id) { people.scene(M, e.give[0], [[e.give[1], () => { cheer(M); audio.chirp(SHOPS[id].v); people.scene(M, e.give[2], [[e.give[3], () => { E[k] = 2; bye(); toast(`${e.pic2 ? small(e.pic2) : ic('heart')} ${e.t2}`); audio.chime(); G.follow('shop'); save(); }]]); }]]); return true; }
      if (at === 2 && e.from === id) { people.scene(M, e.end[0], [[e.end[1], () => people.scene(M, e.end[2], [[e.end[3], () => { E[k] = 3; bye(); for (const s of [e.from, e.to]) rec(s).p = Math.min(50, rec(s).p + 12); cheer(M, 2); sfx.shrine(); for (let i = 0; i < 4; i++) setTimeout(() => sparks.burst(M.x, M.y + 1.7, M.z, i % 2 ? 0xffd890 : 0xff9ab8, 26, 2.2, 1.6, .24, -.5), i * 240); banner(`${SHOPS[e.from].who} and ${SHOPS[e.to].who}`); toast(e.won); slow = 0; save(); }]])]]); return true; }
    }
    if (Object.values(E).some(v => v === 1 || v === 2)) return false;
    for (const [k, e] of Object.entries(ERRANDS)) if (!E[k] && e.from === id && (rec(id).v > 1 || rec(id).p >= 3) && Z().no[k] !== day()) { people.scene(M, e.ask[0], [[`<b class="new">${e.ask[1]}</b>`, () => { E[k] = 1; cheer(M); bye(); toast(`${small(e.pic)} ${e.t}`); audio.chime(); G.follow('shop'); save(); }], [e.ask[2], () => { Z().no[k] = day(); bye(); save(); }]]); return true; }
    return false;
  }
  const carried = () => { for (const [k, e] of Object.entries(ERRANDS)) { const a = Z().er[k]; if (a === 1 || a === 2) return [a === 1 ? e.t : e.t2, a === 1 ? e.d : e.d2, a === 1 ? e.to : e.from]; } return null; };
  const task = () => { const c = carried(); return c && { q: [c[0], c[1]], at: [by[c[2]].cx, by[c[2]].cz] }; };

  /* ---- what each thing does when you take it ---- */
  const mend = k => { S.hp = Math.min(G.maxHp(), S.hp + G.maxHp() * k); }, till = k => { Z().t[k] = dawn(); }, love = n => { const p = S.eggs?.pals?.[S.eggs.out]; if (p) { p.love = (p.love || 0) + n; return p.name || 'Your companion'; } return null; };
  const USE = {
    clover: () => { G.luck(300); }, plum: () => { mend(1); G.luck(300); }, cloud: () => till('cloud'), bath: () => { mend(1); till('bath'); }, chestnut: () => till('learn'), cake: () => { mend(1); till('learn'); }, soup: () => mend(1), jam: () => mend(.6), fruit: () => mend(.3), fire: () => till('fire'), edge: () => { Z().n.edge = 30; }, bait: () => { Z().n.bait = 10; },
    egg: () => { mend(1); const n = love(3); return n ? `${n} licks the yolk off your fingers.` : null; }, crumbs: () => { const n = love(6); return n ? `${n} has eaten the bag as well.` : false; }, straw: () => { const f = S.eggs?.fire, l = f ? f.at - S.time : 0; if (l < 2) return false; f.at -= l / 2; return 'You will find it tucked in when you get back.'; },
    rumour: () => rumour(), parcel: () => { const [[k, n], t] = PARCEL[Math.floor(roll('parcel' + cur + day()) * PARCEL.length)]; k === 'coins' ? S.coins += n : S.inv[k] += n; toast(`${k === 'coins' ? COIN : ITEMS[k]} +${n}`); return t; },
  }, NO = { crumbs: 'You have nobody with you to eat them yet. Hatch an egg first.', straw: 'There is no egg on the blue fire. It would only be a warm basket.', rumour: 'You have been everywhere I have heard of. Now you should be selling to me.' };
  function rumour() {
    const s = order(IDS.filter(id => WHERE[id] && !Z().k[id]?.s && !Z().tip.includes(id)), 'r' + day())[0]; if (s) { Z().tip.push(s); return `They say there is ${WHERE[s]}. ${SHOPS[s].who === 'Nobody' ? 'Nobody keeps it. That is the odd part' : `Ask for ${SHOPS[s].who}`}. I have marked it on your map.`; }
    const p = order(SPOTS.filter(p => !S.seen.includes(p.id) && !Z().tip.includes('spot:' + p.id)), 'p' + day())[0]; if (p) { Z().tip.push('spot:' + p.id); return `${p.n}. ${p.d} I have marked it on your map.`; }
    const o = order(Object.keys(ODD).filter(k => !S.odd?.[k]), 'o' + day())[0]; return o ? `Only this, and I do not know what it means: "${ODD[o][2]}"` : false;
  }
  const price = (id, q) => { const f = FREE[id]; return f && f[1] === q.k && Z().er[f[0]] === 3 && !Z().got['free:' + q.k] ? 0 : Math.max(1, Math.round(q.p * cut(S, id))); };
  function take(id, q, pays) {
    if (left(id, q) <= 0 || S.coins < pays) return false; const [a, b] = q.k.split(':'); let say = null;
    if (Object.hasOwn(NAMES, q.k)) S.inv[q.k]++; else if (a === 'paper') { Z().own[q.k] = 1; Z().paper = b; } else if (a === 'dye') Z().own[q.k] = 1; else if (a === 'skill') { Z().own[q.k] = 1; G.trades.did(b, 10); say = SKILLS[b][1]; } else if (GOODS[q.k].own) Z().own[q.k] = 1; else { cur = id; say = USE[q.k](); if (say === false) { line = NO[q.k]; return null; } }
    S.coins -= pays; const f = FREE[id]; if (!pays && f?.[1] === q.k && Z().er[f[0]] === 3) Z().got['free:' + q.k] = 1; else Z().got[id + ':' + q.k] = (Z().got[id + ':' + q.k] || 0) + 1;
    const r = rec(id), c = 'c' + id; if ((Z().got[c] || 0) < 2) { Z().got[c] = (Z().got[c] || 0) + 1; r.p = Math.min(50, r.p + 1); } const T = SHOPS[id].thanks; line = say || (Object.hasOwn(NAMES, q.k) && (Z().got[id + ':' + q.k] > 1) ? line : T[Math.random() * T.length | 0]); if (by[id].c) cheer(by[id], 1); sfx.coin(); if (say || !Object.hasOwn(NAMES, q.k)) audio.chime(); hud(); save(); return true;
  }
  function sellOne(id, q) { if (q.odd) { if (Z().odd[q.k]) return; Z().odd[q.k] = 1; S.coins += q.p; line = 'I only buy the story. You may keep the thing. Tell it slowly.'; } else { const g = id + ':' + q.k; if (!S.inv[q.k] || (Z().sold[g] || 0) >= q.n) return; S.inv[q.k]--; Z().sold[g] = (Z().sold[g] || 0) + 1; S.coins += q.p; if (q.star) line = 'That is exactly what I needed today.'; } const r = rec(id), c = 'c' + id; if ((Z().got[c] || 0) < 2) { Z().got[c] = (Z().got[c] || 0) + 1; r.p = Math.min(50, r.p + 1); } sfx.coin(); hud(); save(); }

  /* ---- the page ---- */
  const faces = {}, face = id => faces[id] ??= gfx.thumb([[by[id].geo, surf('solid', { nocut: true })]], 260, true).toDataURL();
  function show(id) {
    const D = SHOPS[id], r = rec(id), M = by[id], day1 = day(), S1 = stock(id, day1, sky.kind, has), B1 = [...wants(id, day1, has), ...(D.odd ? Object.keys(S.odd || {}).filter(k => ODD[k]).map(k => ({ k, p: 30, n: 1, odd: 1 })) : [])], sells = tab === 'sell', L = sells ? B1 : S1; if (!L[sel ?? 0]) sel = 0; else sel ??= 0;
    const q = L[sel], free = S.coins, card = (q, i) => { const mine = !sells && own1(q.k) && Z().own[q.k], n = sells ? q.odd ? +!Z().odd[q.k] : Math.min(S.inv[q.k], q.n - (Z().sold[id + ':' + q.k] || 0)) : left(id, q), p = sells ? q.p : price(id, q), off = mine || n <= 0; return `<button class="sc${i === sel ? ' sel' : ''}${off ? ' off' : ''}" data-i="${i}" aria-pressed="${i === sel}"><i>${q.odd ? ic('star') : pic(q.k)}</i><b>${q.odd ? ODD[q.k][0] : name(q.k)}</b><span class="${!sells && !off && p > S.coins ? 'poor' : ''}">${mine ? 'Yours' : off && !sells ? 'Gone today' : p ? `${COIN} ${p}` : 'For you'}</span>${q.star ? '<em class="hot">wanted</em>' : !off && n > 1 ? `<em>${n}</em>` : ''}</button>`; };
    let foot = ''; if (q) {
      const mine = !sells && own1(q.k) && Z().own[q.k], n = sells ? 0 : left(id, q), p = sells ? q.p : price(id, q); let act;
      if (sells) { const g = q.odd ? +!Z().odd[q.k] : S.inv[q.k], full = !q.odd && (Z().sold[id + ':' + q.k] || 0) >= q.n; act = `<button class="btn go" data-a="sell" ${g && !full ? '' : 'disabled'}>${full ? 'Enough for today' : !g ? q.odd ? 'Already told' : 'You have none' : `Sell for ${COIN} ${p}`}</button>`; }
      else if (mine) act = q.k.startsWith('paper:') ? `<button class="btn go" data-a="use">${Z().paper === q.k.slice(6) ? 'Back to plain paper' : 'Put it in the staff'}</button>` : '<span class="sh-mine">Yours for good</span>';
      else if (D.box) act = n ? `<button class="btn go" data-a="buy" ${S.coins >= p ? '' : 'disabled'}>Pay ${COIN} ${p}</button><button class="btn alt" data-a="more" ${S.coins >= Math.ceil(p * 1.5) ? '' : 'disabled'}>Pay ${COIN} ${Math.ceil(p * 1.5)}</button><button class="btn alt" data-a="owe" ${Z().box > -20 ? '' : 'disabled'}>Pay later</button>` : '<span class="dim">Gone for today</span>';
      else act = `<button class="btn go" data-a="buy" ${n && S.coins >= p ? '' : 'disabled'}>${!n ? 'Gone for today' : !p ? 'Take it, it is for you' : S.coins >= p ? `Buy for ${COIN} ${p}` : `${COIN} ${p - S.coins} short`}</button>`;
      foot = `<div class="sh-d"><i>${q.odd ? ic('star') : pic(q.k)}</i><div><b>${q.odd ? ODD[q.k][0] : name(q.k)}</b><p>${q.odd ? 'Pocket pays for the story of how you found it.' : sells ? `You have ${S.inv[q.k]}. ${D.who} takes ${Math.max(0, q.n - (Z().sold[id + ':' + q.k] || 0))} more today.` : about(q.k) + (Object.hasOwn(NAMES, q.k) ? ` You have ${S.inv[q.k]}.` : '')}</p></div><div class="sh-act">${act}</div></div>`;
    }
    const c = cut(S, id), html = `<div class="shp" style="--c:${D.c}"><div class="sh-aw"></div><div class="sh-l"><div class="sh-face">${M.geo ? `<img alt="" src="${face(id)}">` : `<i>${markSvg(id)}</i>`}</div><div class="sh-who"><b>${D.who === 'Nobody' ? 'No keeper' : D.who}</b><small>${D.job}</small>${D.box ? '' : heartsHtml(Math.min(5, r.p / 10 | 0))}${c < 1 ? `<small class="reg">${c < .9 ? 'A friend pays 15% less' : 'Regulars pay 10% less'}</small>` : ''}</div><p class="sh-say">${line}</p></div>
      <div class="sh-r"><div class="tabs" role="tablist"><button role="tab" data-t="buy" aria-selected="${!sells}">${D.box ? 'On the stand' : 'On the counter'}</button>${B1.length ? `<button role="tab" data-t="sell" aria-selected="${sells}">Sell to ${D.who}</button>` : ''}<span class="sp1"></span><span class="purse">${S.coins} ${COIN}</span></div><div class="sh-g${L.length < 5 ? ' few' : ''}">${L.map(card).join('')}</div>${foot}</div></div>`;
    G.openPanel(D.n, html, () => wire(id, L));
  }
  function wire(id, L) {
    const root = box.firstElementChild, again = () => { show(id); }; box.classList.add('wide'); $('frame').classList.add('wide'); const pickI = (i, key) => { sel = i; if (key) sfx.tick(); again(); };
    root.querySelectorAll('[data-i]').forEach(b => { b.onclick = () => pickI(+b.dataset.i); }); root.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { tab = b.dataset.t; sel = 0; again(); });
    function act(a) { const q = L[sel]; if (!q) return; if (tab === 'sell') sellOne(id, q); else if (a === 'use') { const k = q.k.slice(6); Z().paper = Z().paper === k ? '' : k; sfx.wick?.(); save(); } else if (own1(q.k) && Z().own[q.k]) return; else { const p = price(id, q), pays = a === 'more' ? Math.ceil(p * 1.5) : a === 'owe' ? 0 : p; if (a === 'owe' && Z().box <= -20) return; if (take(id, q, pays) && SHOPS[id].box) { Z().box = clamp(Z().box + pays - p, -200, 200); Z().n.boxT = 1; } } again(); }
    root.querySelectorAll('[data-a]').forEach(b => b.onclick = () => act(b.dataset.a)); (root.querySelector('.sc.sel') || root.querySelector('button')).focus({ preventScroll: true, focusVisible: false });
    /* arrows choose, numbers jump, E or Enter takes, Q goes to the other side of the counter */
    root.onkeydown = e => { const k = e.key, n = Math.max(1, Math.round(root.querySelector('.sh-g').clientWidth / (root.querySelector('.sc').offsetWidth + 10))), st = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: n, ArrowUp: -n }[k]; if (st) { const i = sel + st; if (i >= 0 && i < L.length) pickI(i, 1); } else if (/^[1-9]$/.test(k) && L[k - 1]) pickI(k - 1, 1); else if (k === 'e' || k === 'E' || k === 'Enter' && document.activeElement?.classList.contains('sc')) { if (e.repeat && !Object.hasOwn(NAMES, L[sel]?.k)) return; const b = root.querySelector('[data-a]:not(:disabled)'); b?.click(); } else if (k === 'q' || k === 'Q') { const b = root.querySelector('[data-t][aria-selected=false]'); b?.click(); } else return; e.preventDefault(); e.stopPropagation(); };
  }

  /* ---- on the map and on the signposts, once you know of them ---- */
  const known = () => IDS.filter(id => id !== 'wagon' && Z().k[id]?.s), marks = () => { const o = known().map(id => ({ x: W.sites[id].x, z: W.sites[id].z, k: 'sh_' + id, c: '#f6e7c6' })); for (const t of Z().tip) { const s = t.startsWith('spot:') ? SPOTS.find(p => 'spot:' + p.id === t) : W.sites[t]; if (s && !(t.startsWith('spot:') && S.seen.includes(s.id))) o.push({ x: s.x, z: s.z, k: t.startsWith('spot:') ? 'star' : 'sh_' + t, c: '#bfa98a', dim: 1, tip: 1 }); } if (wag?.visible && Z().k.wagon?.s) o.push({ x: wag.position.x, z: wag.position.z, k: 'sh_wagon', c: '#f6e7c6' }); return o; };
  const names = () => known().map(id => ({ name: SHOPS[id].n, x: W.sites[id].x, z: W.sites[id].z, r: 0 })), arms = s => known().map(id => [SHOPS[id].n, W.sites[id].x - s.x, W.sites[id].z - s.z]).sort((a, b) => hyp(a[1], a[2]) - hyp(b[1], b[2])).slice(0, 3).filter(a => hyp(a[1], a[2]) < 95);

  /* ---- what the bought things do out in the world ---- */
  const did0 = G.trades.did; G.trades.did = (k, n = 1, sub) => did0(k, on(S, 'learn') ? n * 2 : n, sub);
  const spend = k => { if (!(Z().n[k] > 0)) return 0; if (--Z().n[k] === 0) toast({ edge: 'Your edge is blunt again', bait: 'The bait tin is empty' }[k]); return 1; };
  return { ready,
    update, prompt, marks, names, arms, task, K, by, wagon: () => wag, call: id => call(by[id]), show, take, sell: sellOne, make: id => make(by[id]),
    /* one more for a tree, rock, herb or rice */
    more: k => k === 'herb' || k === 'rice' ? +owns(S, 'gloves') : spend('edge'), bait: () => spend('bait'), pace: () => (on(S, 'cloud') ? 1.1 : 1) * (owns(S, 'wool') && ['rain', 'storm', 'snow'].includes(sky.kind) ? 1.08 : 1),
    flask() { if (!owns(S, 'flask') || on(S, 'sip')) return false; Z().t.sip = dawn(); S.hp = Math.round(G.maxHp() * .4); player.inv = 1.6; toast('Chiyo\'s flask. Still warm'); audio.chime(); sparks.burst(player.x, player.y + 1.2, player.z, 0xc9a2ff, 60, 4, 1.2, .26, 0); hud(); save(); return true; },
  };
}

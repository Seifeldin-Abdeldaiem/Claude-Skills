/* Playing together. Everyone who has the game open is in one lobby and shares only their own small state object;
   each player's save stays on their own machine. Nothing a friend sends is trusted: it is checked and clipped here. */
import * as THREE from 'three';
import { Crowd, emote, EMOTES, swingTurn, busy } from './chars.js';
import { heroGeo, packLook, openLook } from './look.js';
import { armed, armAt, IDS } from './arms.js';
import { levelName } from './gloam.js';
import { lairOf, LAIR0, STEPS } from './lairdata.js';
import { nameOf } from './rare.js';
import { CAT, fitGround } from './land.js';
import { LAND, PLACES } from './world.js';
import { FURN, WALLS, FLOORS } from './decor.js';
import { ic } from './icons.js';
import { NIGHT, WEATHER } from './sky.js';
import { KINDS } from './critters.js';
import { initShare, unpacked } from './share.js';
import { hyp } from './mb.js';
import { STOCK, board, medal } from './cookery.js';

const HUES = ['#ffb050', '#7fd6ff', '#ff8fb4', '#a6e86a', '#c9a2ff', '#ffe066', '#6ff0c8', '#ff8a5c'], EM = Object.keys(EMOTES), KIND = Object.keys(WEATHER), STALE = 4;
const num = (v, a, b, d = 0) => typeof v === 'number' && isFinite(v) ? Math.max(a, Math.min(b, v)) : d, clean = (s, n) => String(s ?? '').replace(/[<>&"'`\u0000-\u001f\u200b-\u200f\u202a-\u202e]/g, '').trim().slice(0, n);
const hash = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return (h >>> 0).toString(36); };
const list = v => Array.isArray(v) ? v : [];
const packG = g => g.replace(/(\d)\1{2,}/g, (m, c) => `${c}x${m.length.toString(36)}.`), openG = s => { const n = LAND.w * LAND.d, g = String(s ?? '').slice(0, 2000).replace(/(\d)x([0-9a-z]{1,3})\./g, (m, c, k) => c.repeat(Math.min(n, parseInt(k, 36)))); return fitGround(g); };
const roomOf = d => ({ items: list(d?.items).slice(0, 260).filter(i => Array.isArray(i) && Object.hasOwn(FURN, i[0])).map(i => [i[0], num(i[1], 0, 14), num(i[2], 0, 14), num(i[3], 0, 3) | 0]), wall: num(d?.wall, 0, WALLS.length - 1) | 0, floor: num(d?.floor, 0, FLOORS.length - 1) | 0 });
const landOf = d => ({ items: list(d?.items).slice(0, 900).filter(i => Array.isArray(i) && Object.hasOwn(CAT, i[0]) && CAT[i[0]].m).map(i => { const r = num(i[3], 0, 3) | 0, c = CAT[i[0]], w = r % 2 ? c.d : c.w, h = r % 2 ? c.w : c.d; return [i[0], num(i[1], 0, LAND.w - w) | 0, num(i[2], 0, LAND.d - h) | 0, r, ...(i[4] ? [num(i[4], 1, 1e6) | 0] : [])]; }), g: openG(d?.g), rent: 0 });
export const freshName = () => ['Pip', 'Fern', 'Moss', 'Juniper', 'Sorrel', 'Wren', 'Clover', 'Bramble', 'Tansy', 'Rook'][Math.random() * 10 | 0];

export function initNet(G) {
  const { S, world, sky, camera, sfx, audio, sparks, toast, banner, openPanel, closePanel, save, hud, ITEMS } = G, $ = id => document.getElementById(id);
  const tag = Array.from({ length: 5 }, () => '23456789abcdefghjkmnpqrstuvwxyz'[Math.random() * 31 | 0]).join(''), pals = new Map(), sent = {}; let room = null, why = 'looking', now = 0, linked = true;
  let joined = Date.now(), seed = Math.random() * 1e6 | 0, tVer = 0, seq = 0, acts = [], stamp = 0, tM = 0, tB = 0, tT = 0, tZ = 0, tK = 0, tD = 0, tW = 0, beat = 0, part = 0, real = 0, seedT = 0, floorKey = '', met = false, last = null;
  S.name = clean(S.name, 16) || freshName();
  const put = (k, v) => { const j = JSON.stringify(v ?? null); if (sent[k] === j || !room) return; sent[k] = j; try { room.presence({ [k]: v ?? null })?.catch?.(() => { delete sent[k]; }); } catch { delete sent[k]; } };
  const live = () => S.solo ? [] : [...pals.values()].filter(p => now - p.at < STALE), first = (a, b) => a.j - b.j || (a.tag < b.tag ? -1 : 1);

  /* ---- where everyone is: indoors a place has an id, its owner's tag or the id its owners share ---- */
  const place = () => { const m = G.mode; return m === 'cave' ? ['c', G.level.id, G.level.seed, stamp] : m === 'inside' ? ['i', G.inner.at || tag, G.inner.placeKey, stamp, G.inner.own ? 0 : 1] : ['o']; }, landNow = () => view ? pals.get(view)?.l[0] || view : share.landId();
  const onLand = (x, z) => x > LAND.x - .5 && x < LAND.x + LAND.w + .5 && z > LAND.z - .5 && z < LAND.z + LAND.d + .5;
  const near = (p, w = place()) => p.w[0] === w[0] && (w[0] === 'o' ? p.g === landNow() || !onLand(p.tx, p.tz) : p.w[1] === w[1] && p.w[2] === w[2]);
  const mates = () => { const w = place(); return live().filter(p => near(p, w)); };
  const where = p => p.w[0] === 'c' ? levelName(p.w[1]) : p.w[0] === 'i' ? share.byId(p.w[1]) ? `In ${share.byId(p.w[1]).kind === 'eat' ? share.label(share.byId(p.w[1])) : 'the home you share'}` : p.w[2] === 'eat' ? (p.w[1] === p.tag ? 'In their kitchen' : p.w[1] === tag ? 'In your kitchen' : `In ${pals.get(p.w[1])?.name || 'someone'}'s kitchen`) : p.w[1] === tag ? 'In your home' : 'Indoors' : onLand(p.tx, p.tz) ? (share.byId(p.g) ? 'On the land you share' : p.g === tag ? 'On your land' : p.g === p.l[0] ? 'On their land' : 'Visiting land') : PLACES.find(q => hyp(q.x - p.tx, q.z - p.tz) < q.r)?.name || 'Out in the countryside';

  /* ---- hearing from friends ---- */
  function hear(q) {
    const d = q.presence; if (!d || typeof d !== 'object' || typeof d.i !== 'string' || !/^[2-9a-z]{5}$/.test(d.i) || d.i === tag) return null; let p = pals.get(d.i); if (p && p.id !== q.peer) return null;
    const isNew = !p; if (!p) { p = { id: q.peer, tag: d.i, at: now, b: null, x: 0, z: 0, y: 0, ry: 0, go: 0, step: 0, swing: 0, em: null, emT: 0, emD: 1, seq: null, w: ['o'], held: 0, geo: {}, hue: HUES[parseInt(hash(d.i), 36) % HUES.length], tx: 0, tz: 0, ty: 0, try: 0, flag: 0, z0: null, e: null, blobs: {} }; pals.set(d.i, p); }
    if (d.b !== p.b) { p.b = d.b; p.at = now; } p.name = clean(d.n, 16) || 'Traveller'; p.j = num(d.j, 0, 1e14, 1e14); p.g = typeof d.g === 'string' ? d.g.slice(0, 6) : p.tag; p.pid = typeof d.p === 'string' && /^[2-9a-z]{8}$/.test(d.p) ? d.p : null; p.l = list(d.l).slice(0, 2).map(x => String(x).slice(0, 6)); p.l[0] ||= p.tag; p.l[1] ||= p.tag; p.h = d.h && typeof d.h === 'object' ? d.h : null; { const f = list(d.f), id = String(f[0] || ''); p.pet = KINDS.some(k => k.id === id) ? [id, clean(f[1], 14)] : null; } p.q = Array.isArray(d.q) ? d.q.slice(0, 12) : null; p.v = Array.isArray(d.v) ? d.v.slice(0, 60) : null; p.town = [num(list(d.y)[0], 1, 5, 1) | 0, num(list(d.y)[1], 0, 31) | 0]; p.s = num(d.s, 0, 1e6) | 0; p.t = list(d.t); p.u = list(d.u).slice(0, 2); p.z0 = Array.isArray(d.z) ? d.z.slice(0, 260) : null; p.e = d.e && typeof d.e === 'object' ? d.e : null;
    p.dog = num(d.a, 0, 3) | 0; { const r = d.r; p.rest = Array.isArray(r) ? { side: num(r[0], 0, 3) | 0, x: num(r[1], -900, 900) / 100, z: num(r[2], -900, 900) / 100, y: num(r[3], 0, 100) / 100, a: num(r[4], 0, 700) / 100, g: r[5] === 1 } : null; }
    const o = list(d.o); p.o = [clean(o[0], 28) || 'The Lantern Kitchen', !!o[1], num(o[2], 0, 100), num(o[3], 0, 9999), num(o[4], 0, 9999), num(o[5], 0, 9999)];
    const w = list(d.w); p.w = w[0] === 'c' ? ['c', num(w[1], 1, 999, 1) | 0, num(w[2], 0, 4e9) | 0, num(w[3], 0, 1e9)] : w[0] === 'i' ? ['i', String(w[1]).slice(0, 6), String(w[2]).slice(0, 12), num(w[3], 0, 1e9), w[4] ? 1 : 0] : ['o'];
    const m = list(d.m); p.tx = num(m[0], -24000, 24000) / 100; p.tz = num(m[1], -24000, 24000) / 100; p.ty = num(m[2], -1000, 4000) / 100; p.try = num(m[3], -700, 700) / 100; p.flag = num(m[4], 0, 255) | 0; p.held = num(m[5], 0, 5) | 0; { const a = p.flag >> 4; if ((p.arm || 0) !== (a < IDS.length ? a : 0)) { p.arm = a < IDS.length ? a : 0; p.rearm = true; } } p.talk = num(m[6], 0, 60) | 0; if (isNew) { p.x = p.tx; p.z = p.tz; p.y = p.ty; p.ry = p.try; }
    const lk = JSON.stringify(d.k); if (lk !== p.lk) { p.lk = lk; p.look = openLook(d.k); p.dirty = true; }
    blob(p, list(d.d)); const xs = list(d.x).filter(a => Array.isArray(a) && Number.isInteger(a[0])).slice(-10); if (p.seq === null) p.seq = xs.length ? xs[xs.length - 1][0] : 0; else for (const a of xs) if (a[0] > p.seq) { p.seq = a[0]; if (!S.solo) did(p, a); } return p;
  }
  function onPeers(ps) {
    const seen = new Set(); let come = []; for (const q of ps) { if (q.kind && q.kind !== 'viewer') continue; const was = pals.has(q.presence?.i); let p = null; try { p = hear(q); } catch { /* a garbled friend is left out */ } if (p) { seen.add(p.tag); if (!was) come.push(p); } }
    for (const p of pals.values()) if (!seen.has(p.tag)) { drop(p); pals.delete(p.tag); if (!S.solo) toast(`${p.name} went home`); }
    if (come.length && !S.solo) { if (!met) { met = true; joined = Math.max(joined, ...come.map(p => p.j < 1e14 ? p.j + 1 : 0)); put('j', joined); } toast(come.length > 2 ? `${come.length} friends are here. Press Join` : `${come.map(p => p.name).join(' and ')} ${come.length > 1 ? 'are' : 'is'} here. Press Join`); audio.chime(); }
    badge();
  }
  function drop(p) { G.pets.gone(p.tag); p.el?.remove(); p.say?.remove(); p.crowd?.m.removeFromParent(); p.crowd?.m.geometry.dispose(); p.dish?.removeFromParent(); p.el = p.say = p.crowd = p.dish = null; for (const g of Object.values(p.geo)) g.dispose(); p.geo = {}; p.dirty = true; if (view === p.tag) seeLand(null); }
  /* one-off things: kept in a short numbered list so none are lost when updates are merged on the way */
  const act = (...a) => { if (!room || S.solo) return; acts.push([++seq, ...a]); while (acts.length > 8 || JSON.stringify(acts).length > 700) acts.shift(); put('x', acts); };
  function did(p, a) {
    const k = a[1], here = near(p);
    if (k === 's') { if (here) G.fx(p, num(a[2], 0, 20) | 0, num(a[3], -9e3, 9e3), num(a[4], -9e3, 9e3)); } else if (k === 'to') { if (here) G.toss?.(num(a[2], 0, 20) | 0, num(a[3], -9e3, 9e3), num(a[4], -9e3, 9e3), num(a[5], -9e3, 9e3), num(a[6], 0, 100)); } else if (k === 'e') { p.em = EM[num(a[2], 0, EM.length - 1) | 0]; p.emT = p.emD = p.em === 'dance' ? 4 : 1.9; }
    else if (k === 'c') { const t = clean(a[2], 120); if (t) { speak(p, t); line(p.name, t, p.hue); sfx.get(); } }
    else if (k === 'h' && G.level && here && host()) for (const h of list(a[2]).slice(0, 12)) { const z = G.level.zombies.find(q => q.id === h[0]); if (z) G.land(z, num(h[1], 0, 3000), num(h[2], -14, 14), num(h[3], -14, 14), !!(h[4] & 1), p, h[4] >> 1 & 3); }
    else if (['i', 'y', 'no', 'w', 'z'].includes(k)) share.did(p, a); else if (k === 'n' && a[2] === tag && here && p.w[4]) G.inner.openShift(); else if (['f', 'b', 'r', 'q'].includes(k)) { if (G.mode !== 'cave') G.town(k, a[2], p); } else if (k === 'u' && a[2] === tag) G.inner.spend(num(a[3], 0, 30) | 0); else if (k === 'p' && a[2] === tag) { const it = STOCK[num(a[3], 0, 9) | 0], n = num(a[4], 0, 200) | 0; if (it && n) { share.eatery().stock[it] += n; toast(`${p.name} put ${n} ${ITEMS[it]} in your pantry`); save(); hud(); } }
    else if (k === 'v' && a[2] === tag) G.inner.served(p.tag, num(a[3], 0, 1e6) | 0, num(a[4], 0, 30) | 0, num(a[5], 0, 100) / 100, num(a[6], 0, 9) | 0);
    else if (k === 'g' && a[2] === tag) { const it = Object.keys(ITEMS)[num(a[3], 0, 30) | 0], n = num(a[4], 1, 20, 1) | 0; toast(`${p.name} gives you ${n} ${ITEMS[it]} ${nameOf(it)}`); G.give(it, n); audio.chime(); if (here) sparks.burst(p.x, p.y + 1.6, p.z, 0xff8ab0, 20, 1.6, 1, .16, -.6); }
    else if (k === 'm') G.fest(p, num(a[2], 0, 9) | 0, num(a[3], 0, 99) | 0, num(a[4], 0, 3) | 0);
    else if (k === 'd') { if (here && G.mode === 'surface') G.ring(String(a[2]).slice(0, 8)); } else if (k === 'mo') G.mourn?.()?.heard(num(a[2], 0, 3) | 0); else if (k === 'dn') G.bed()?.dawn(num(a[2], 1, 1e6, 1) | 0, num(a[3], 0, KIND.length - 1) | 0); else if (k === 't') toast(`${p.name} slept and time moved on`); else if (k === 'l' && here && G.mode === 'surface') toast(`${p.name} went ${a[2] > 1 ? `into ${lairOf(LAIR0 + (a[2] - 2) * STEPS)?.n || 'a lair'}` : a[2] ? 'into the Gloamwood' : 'down into the Hollow'}`);
  }

  /* ---- sending larger things (land, rooms) a piece at a time, only while a friend is asking ---- */
  let want = []; const wait = [];
  const blobOf = (key, p) => { if (key[0] === 's') return share.mayRead(p, key) ? share.blob(key) : null; const H = share.home(); if (key === 'land') return { items: H.land.items, g: packG(H.land.g) }; if (key === 'eat') { const E = share.eatery(); return { at: share.eatId(), pk: 'eat', menu: E.menu, price: E.price, stars: E.stars, tools: E.tools, board: board(E), gold: E.menu.filter(id => medal(E, id) === 3), room: { items: E.room.items, wall: E.room.wall, floor: E.room.floor } }; } const it = H.land.items.find(i => i[4] && String(i[4]) === key), r = it && share.room(it[0], it[4]); return r ? { at: r.id, pk: r.key, kind: it[0], items: r.data.items, wall: r.data.wall, floor: r.data.floor } : null; };
  function blob(p, d) { const [key, h, i, n, s] = d; if (typeof key !== 'string' || typeof s !== 'string' || !want.some(w => w[0] === p.tag && w[1] === key)) return; const c = num(n, 1, 160, 1) | 0; let b = p.blobs[key]; if (b?.done === h) return; if (!b || b.h !== h) b = p.blobs[key] = { ...b, h, parts: Array(c).fill(null) }; if (i >= 0 && i < b.parts.length) b.parts[i | 0] = s; if (b.parts.some(x => x === null)) return; if (hash(b.parts.join('')) !== h) { delete p.blobs[key]; return; } let v; try { v = JSON.parse(b.parts.join('')); } catch { return; } b.done = h; b.v = key[0] === 's' ? { v: unpacked(v?.v) } : key === 'land' ? landOf(v) : key === 'eat' ? { at: String(v.at).slice(0, 6), pk: 'eat', ...Object.fromEntries(['menu', 'tools', 'board', 'gold'].map(k => [k, list(v[k]).filter(x => typeof x === 'string').slice(0, 30)])), stars: num(v.stars, 0, 5) | 0, price: num(v.price, 0, 2, 1) | 0, room: roomOf(v.room) } : { at: String(v.at).slice(0, 6), pk: String(v.pk).slice(0, 12), kind: String(v.kind), ...roomOf(v) }; b.n = (b.n || 0) + 1; asks(); }
  const asks = () => put('u', want.length ? want.map(([t, k]) => [t, k, pals.get(t)?.blobs[k]?.done || 0]) : null);
  const ask = (t, k) => { if (!want.some(w => w[0] === t && w[1] === k)) want.push([t, k]); asks(); }, unask = (t, k) => { want = want.filter(w => !(w[0] === t && w[1] === k)); asks(); };
  function fetch(t, k) { ask(t, k); return new Promise(ok => wait.push({ t, k, ok, end: now + 14 })); }
  function serveBlobs() {
    const jobs = []; for (const p of live()) for (const u of p.u) { if (!Array.isArray(u) || u[0] !== tag) continue; const key = String(u[1]).slice(0, 12); if (jobs.some(j => j.key === key)) continue; const v = blobOf(key, p); if (!v) continue; const s = JSON.stringify(v), h = hash(s); if (u[2] === h) continue; for (let i = 0, n = Math.ceil(s.length / 800); i < n; i++) jobs.push({ key, d: [key, h, i, n, s.slice(i * 800, i * 800 + 800)] }); }
    put('d', jobs.length ? jobs[part++ % jobs.length].d : null);
  }

  /* ---- whose land is on show ---- */
  let view = null, viewN = 0;
  function seeLand(t) { if (view === t) return; if (view) unask(view, 'land'); view = t; if (t) { ask(t, 'land'); const b = pals.get(t).blobs.land; viewN = b.n; G.showLand(b.v); } else G.showLand(null); put('g', landNow()); }

  /* ---- shared night: the longest-standing player keeps the clock, whoever slept last moves it ---- */
  const lead = () => { let b = { tag, j: joined, v: tVer, me: true }; for (const p of live()) { const c = { tag: p.tag, j: p.j, v: num(p.t[0], 0, 1e6), p }; if (c.v > b.v || (c.v === b.v && first(c, b) < 0)) b = c; } return b; };
  function follow() { const L = lead(); if (L.me || !L.p || L.p.t.length < 3) { if (live().length) synced = true; if (sky.left > 900) sky.left = 90; return; } const slept = L.v > tVer && synced; synced = true; tVer = L.v; const ph = num(L.p.t[1], 0, NIGHT - 1), base = Math.floor(S.time / NIGHT) * NIGHT; let to = base + ph; if (to < S.time - (slept ? 40 : NIGHT / 2)) to += NIGHT; /* sunrise, and my clock is a few seconds ahead: wait for theirs, do not live through the whole day again */ if (!slept && S.time - base < 40 && ph > NIGHT - 40) to = S.time; if (Math.abs(to - S.time) > 5) { const far = Math.abs(to - S.time) > 40; S.time = to; if (far) G.jumped(); } const kd = KIND[num(L.p.t[2], 0, KIND.length - 1) | 0]; if (kd !== sky.kind) { sky.set(kd, 9999); sky.changed = true; } sky.left = Math.max(sky.left, 9999); }
  let synced = false; /* a clock with a higher number that arrives once we share one: somebody slept, so time goes on, never back */
  const next = () => Math.max(tVer, ...live().map(p => num(p.t[0], 0, 1e6))) + 1;
  const slept = () => { tVer = Math.max(tVer, ...live().map(p => num(p.t[0], 0, 1e6))) + 1; tT = 0; act('t'); };

  /* ---- the town: the longest-standing player out of doors walks the neighbours and the market for everyone ---- */
  const mayor = () => { if (G.mode !== 'surface') return null; let b = null; for (const p of live()) if (p.w[0] === 'o' && first(p, { j: joined, tag }) < 0 && (!b || first(p, b) < 0)) b = p; return b; };
  /* who runs the kitchen floor we are on: the first of its owners to come in */
  const chief = () => { let b = null; for (const p of mates()) if (p.w[4] && (G.inner.own || p.w[3] < stamp || (p.w[3] === stamp && p.tag < tag)) && (!b || p.w[3] < b.w[3] || (p.w[3] === b.w[3] && p.tag < b.tag))) b = p; return b?.tag || null; }, partners = () => G.inner.own ? 0 : mates().filter(p => p.w[4]).length;

  /* ---- the Hollow: same floor for everyone, one player's game moves the dead ---- */
  const floorOf = d => live().filter(p => p.w[0] === 'c' && p.w[1] === d), senior = () => { const a = live().sort(first)[0]; return a && first(a, { j: joined, tag }) < 0 ? a.s : seed; };
  const seedFor = d => { const f = floorOf(d).sort((a, b) => a.w[3] - b.w[3])[0]; return f ? f.w[2] : (senior() * 131 + d * 7919 + 1000) % 2147483647; };
  const host = () => !G.level || !mates().some(p => p.w[3] < stamp || (p.w[3] === stamp && p.tag < tag));
  const arrived = () => { const w = place(), o = live().filter(p => p.w[0] === w[0] && p.w[1] === w[1] && p.w[2] === w[2]); stamp = o.length ? Math.max(...o.map(p => p.w[3])) + 1 : 1; last = null; put('w', place()); };
  function hollow() {
    const L = G.level, h = host(); L.slave = !h; if (h) { if (now > tZ) { tZ = now + .1; const r = []; if (mates().length) for (const z of L.zombies) r.push(z.id, Math.round(z.x * 10), Math.round(z.z * 10), Math.round(z.ry * 10) % 63, Math.ceil(z.hp / z.max * 100), z.state === 'recover' && z.stag ? 4 : z.state === 'windup' && z.ak ? 4 + z.ak : ['idle', 'chase', 'windup', 'recover'].indexOf(z.state)); put('z', r.length ? r : mates().length ? [-1] : null); } last = 'host'; return; }
    put('z', null); const p = mates().filter(q => q.z0).sort((a, b) => a.w[3] - b.w[3] || (a.tag < b.tag ? -1 : 1))[0]; if (!p || p.z0 === last) return; const fresh = last === null; last = p.z0; const r = p.z0, ids = new Set();
    for (let i = 0; i + 5 < r.length; i += 6) { const z = Number.isInteger(r[i]) ? L.roster[r[i]] : null; if (!z) continue; ids.add(z.id); if (!L.zombies.includes(z)) L.zombies.push(z); z.hp = Math.max(1, num(r[i + 4], 0, 100, 100) / 100 * z.max); z.net = [num(r[i + 1], -900, 900) / 10, num(r[i + 2], -900, 900) / 10, num(r[i + 3], -63, 63) / 10, ['idle', 'chase', 'windup', 'recover', 'recover', 'windup', 'windup'][r[i + 5]] || 'idle', r[i + 5] > 4 && z.t.atk[r[i + 5] - 4] ? r[i + 5] - 4 : 0]; z.stag = r[i + 5] === 4; if (fresh) { z.x = z.net[0]; z.z = z.net[1]; } }
    for (let i = L.zombies.length - 1; i >= 0; i--) if (!ids.has(L.zombies[i].id)) { if (fresh) L.zombies.splice(i, 1); else G.kill(L.zombies[i], i); }
  }

  /* ---- drawing friends ---- */
  const hold = new THREE.Vector3(), box = $('pals'), cam = new THREE.Vector3();
  function speak(p, t) { p.say?.remove(); const e = p.say = document.createElement('div'); e.className = 'say'; e.textContent = t; box.append(e); p.sayT = 3 + t.length * .06; }
  let mine = null; function mySay(t) { mine?.el.remove(); const el = document.createElement('div'); el.className = 'say'; el.textContent = t; box.append(el); mine = { el, t: 3 + t.length * .06 }; }
  const pin = (el, x, y, z) => { hold.set(x, y, z).project(camera); const on = hold.z < 1 && Math.abs(hold.x) < 1.05 && Math.abs(hold.y) < 1.05; el.style.display = on ? '' : 'none'; if (on) el.style.transform = `translate(${((hold.x * .5 + .5) * innerWidth).toFixed(1)}px,${((.5 - hold.y * .5) * innerHeight).toFixed(1)}px) translate(-50%,-100%)`; return on; };
  function label(p, x, y, z, dt) { if (!p.el) { p.el = document.createElement('div'); p.el.className = 'tag pal'; box.append(p.el); } if (p.shown !== p.name) { p.shown = p.name; p.el.textContent = p.name; p.el.style.setProperty('--c', p.hue); } pin(p.el, x, y, z); if (p.say) { if ((p.sayT -= dt) < 0) { p.say.remove(); p.say = null; } else pin(p.say, x, y + .3, z); } }
  function pose(dt, clock) {
    const w = place(), ins = w[0] === 'i', scene = ins ? G.inner.scene : G.level ? G.level.scene : world.scene; let made = false, slot = G.level ? 1 : 3; const slots = slot + 3;
    for (const p of pals.values()) {
      const on = !S.solo && now - p.at < STALE && near(p, w); if (!on || ins) G.pets.friend(p, dt, clock, scene, false); if (!on) { if (p.crowd) p.crowd.m.visible = false; if (p.dish) p.dish.visible = false; if (p.el) p.el.style.display = 'none'; if (p.say) p.say.style.display = 'none'; p.off = true; continue; }
      if (p.dirty && (!p.worn || now > (p.madeAt || 0) + 1.5)) { p.madeAt = now; for (const g of Object.values(p.geo)) g.dispose(); p.geo = {}; p.worn = null; p.dirty = false; } if (p.rearm && !ins && now > (p.armAt || 0) + .6) { p.rearm = false; p.armAt = now; p.geo.out?.dispose(); delete p.geo.out; } const kind = ins ? p.rest ? 'bed' : 'bare' : 'out'; if (!p.geo[kind]) { if (made) continue; made = true; p.geo[kind] = ins ? heroGeo(p.rest ? { ...p.look, hat: null, bag: 0, cape: 0, pack: 0 } : p.look, .03, true) : armed(p.look, armAt(p.arm), .03); } if (!p.crowd) p.crowd = new Crowd(p.geo[kind], 1); else if (p.worn !== p.geo[kind]) p.crowd.swap(p.geo[kind]); p.worn = p.geo[kind]; if (p.crowd.m.parent !== scene) scene.add(p.crowd.m);
      const dx = p.tx - p.x, dz = p.tz - p.z, far = p.off || hyp(dx, dz) > 7, k = far ? 1 : 1 - Math.exp(-dt * 11); p.off = false; p.x += dx * k; p.z += dz * k; p.y += (p.ty - p.y) * k; const mv = far ? 0 : hyp(dx, dz) * k; p.step += mv * 2.1; p.go += (Math.min(1, mv / Math.max(dt, .001) / 4) - p.go) * Math.min(1, dt * 9); let a = p.try - p.ry; a = Math.atan2(Math.sin(a), Math.cos(a)); p.ry += a * (far ? 1 : Math.min(1, dt * 12)); p.swing = Math.max(0, p.swing - dt);
      let em = null; if (p.emT > 0) { p.emT -= dt; if (p.go > .5) p.emT = 0; else em = emote(p.em, p.emD - p.emT); } const sw = p.swing > 0 ? p.swing / (p.swingD || .25) : 0, dash = p.flag & 1, sit = p.flag & 2, fish = p.flag & 4, up = p.held ? 1.2 : 0, base = up || 0;
      Crowd.act = busy(p.swing, p.swingD, p.swingK, dash, fish ? 1 : 0);
      if (ins && p.rest && p.rest.side < 3) { const r = p.rest; p.x = p.tx; p.z = p.tz; p.go = 0; p.crowd.begin(); p.crowd.put(r.x, r.y + .07, r.z, r.a, 1, 0, 0, 0, 0, -1.5708, null); p.crowd.end(); if (p.dish) p.dish.visible = false; label(p, r.x - Math.sin(r.a) * 1.3, r.y + .62, r.z - Math.cos(r.a) * 1.3, dt); continue; }
      p.crowd.begin(); p.crowd.put(p.x, p.y + (em?.[3] || 0), p.z, p.ry + (em?.[4] || 0) + (sw > 0 ? swingTurn(p.swingK || 0, 1 - sw) : 0), ins ? 1 : 1.12, p.step, p.go, em ? em[0] : base, p.flag & 8 ? .8 : 0, em?.[2] || 0, { sit: !!sit, yaw: (em?.[5] || 0), pitch: em?.[6] || 0, mouth: em && p.em !== 'bow' ? .6 : p.sayT > 0 ? Math.abs(Math.sin(clock * 11)) * .5 : 0, left: em ? em[1] : up || 0 }); p.crowd.end();
      if (ins && p.held) { if (p.dishN !== p.held || !p.dish) { p.dish?.removeFromParent(); p.dish = G.inner.plate(p.held - 1); p.dishN = p.held; } if (p.dish.parent !== scene) scene.add(p.dish); p.dish.visible = true; p.dish.position.set(p.x + Math.sin(p.ry) * .42, .92, p.z + Math.cos(p.ry) * .42); } else if (p.dish) p.dish.visible = false;
      if (!ins) G.pets.friend(p, dt, clock, scene, true); if (!ins && slot < slots) G.lamp(slot++, p);
      label(p, p.x, ins ? 1.72 : p.y + 2.3, p.z, dt);
    }
    if (!ins) for (; slot < slots; slot++) G.lamp(slot, null);
    if (mine) { if ((mine.t -= dt) < 0) { mine.el.remove(); mine = null; } else if (ins) mine.el.style.display = 'none'; else pin(mine.el, G.player.x, G.player.y + 2.4, G.player.z); }
  }

  /* ---- each frame ---- */
  function tick(dt, clock) {
    const r = performance.now() / 1000, gap = r - real; real = r; now += Math.min(gap, 1); share.level(now);
    joiner();
    if (told === 1 && !G.paused() && now > 5) { told = 2; if (!S.solo) toast('You are playing alone. Press Join friend to see how to play together'); }
    if (!room) { pose(dt, clock); return; }
    if (S.solo) { pose(dt, clock); return; }
    const some = live().length > 0; if (gap > STALE && gap < 1e5 && some) { joined = Math.max(joined, ...live().map(p => p.j < 1e14 ? p.j : 0)) + 1; put('j', joined); if (G.level) arrived(); }
    for (let i = wait.length - 1; i >= 0; i--) { const q = wait[i], b = pals.get(q.t)?.blobs[q.k]; if (b?.v || now > q.end || !pals.has(q.t)) { wait.splice(i, 1); if (!b?.v) unask(q.t, q.k); q.ok(b?.v || null); } }
    if (now > tB) { tB = now + 1; put('b', beat = (beat + 1) % 1000); const E = share.eatery(); put('p', S.pid); put('l', [share.landId(), share.eatId()]); put('h', share.shown()); put('y', G.townState()); put('i', tag); put('n', S.name); put('j', joined); put('k', packLook(S.look)); put('f', G.pets.card()); put('s', seed); put('g', landNow()); put('o', [E.name, G.mode === 'inside' && !G.inner.own && !!G.inner.shift, Math.round(E.rep), ...STOCK.map(k => E.stock[k])]); follow(); if (G.mode !== 'cave' && !live().some(p => p.w[0] === 'c') && now > seedT) { seedT = now + 90; seed = Math.random() * 1e6 | 0; } if ($('panel').classList.contains('on') && $('who')) roster(); }
    put('a', G.dog || 0);
    if (now > tT) { tT = now + 2.5; put('t', [tVer, Math.round(S.time % NIGHT), KIND.indexOf(sky.kind), sky.night]); }
    if (now > tM) { tM = now + (some ? .075 : 1); const m = G.motion(); put('w', place()); put('m', [Math.round(m.x * 100), Math.round(m.z * 100), Math.round(m.y * 100), Math.round(Math.atan2(Math.sin(m.ry), Math.cos(m.ry)) * 100), m.flag, m.held, m.talk]); }
    if (now > tW) { tW = now + .35; const lead = some && G.mode === 'surface' && !mayor(); put('q', lead ? G.market() : null); put('v', lead ? G.folk() : null); if (some && G.mode === 'surface') put('h', share.shown()); }
    if (now > tD) { tD = now + .2; serveBlobs(); if (view) { const b = pals.get(view)?.blobs.land; if (b && b.n !== viewN) { viewN = b.n; G.showLand(b.v); } } }
    if (G.mode === 'cave') hollow(); else put('z', null);
    if (G.mode === 'inside') { const ms = mates(); if (now > tK) { tK = now + .14; put('e', ms.length || G.inner.shift ? G.inner.pack() : null); G.inner.feed(ms); } } else put('e', null);
    pose(dt, clock);
  }

  /* ---- talking and the list of who is here ---- */
  const log = $('log'), form = $('chat'), field = form.querySelector('input'); let chatAt = 0;
  function line(n, t, c) { const d = document.createElement('div'), b = document.createElement('b'); b.textContent = n + ' '; b.style.color = c; d.append(b, t); log.append(d); while (log.children.length > 6) log.firstChild.remove(); setTimeout(() => d.classList.add('old'), 9000); }
  function chat(on = true) { if (on && !live().length) return toast(room ? 'Nobody else is here yet' : 'You are playing on your own'); form.classList.toggle('on', on); document.body.classList.toggle('chatting', on); if (on) { G.still(); field.value = ''; field.focus(); } else field.blur(); }
  form.onsubmit = e => { e.preventDefault(); const t = clean(field.value, 120); if (t && now - chatAt > .4) { chatAt = now; act('c', t); mySay(t); line(S.name, t, '#fff2d6'); } chat(false); }; field.onkeydown = e => { e.stopPropagation(); if (e.key === 'Escape') chat(false); }; field.onblur = () => setTimeout(() => { if (document.activeElement !== field) chat(false); }, 120);
  const badge = () => { const n = live().length; $('bMenu').dataset.n = n ? n + 1 : ''; $('say').classList.toggle('on', n > 0); }; $('say').innerHTML = ic('say'); $('say').onclick = () => chat();
  function roster() {
    badge(); const el = $('who'); if (!el) return; const ps = live().sort(first), html = ps.map(p => `<div class="row"><div class="i"><b class="pd" style="background:${p.hue}"></b></div><div class="m">${p.name}<small>${where(p)}</small></div><button data-go="${p.tag}">Join</button>${share.byId(p.l[0]) ? '' : `<button data-land="${p.tag}">${view === p.tag ? 'Leave land' : 'See land'}</button>`}<button data-share="${p.tag}">Share</button></div>`).join('') || help();
    const own = $('ours'), oh = share.list(); if (own && own.dataset.h !== oh) { own.dataset.h = oh; own.innerHTML = oh; }
    if (el.dataset.h !== html) { el.dataset.h = html; el.innerHTML = html; }
  }
  /* what to do when nobody is here: one plain answer for each reason */
  const LINK = 'https://claude.ai/artifact/HA35PYMrQNuwqVz4jy4kEw', steps = (h, l) => `<p><b>${h}</b></p><ol class="steps">${l.map(t => `<li>${t}</li>`).join('')}</ol>`;
  const more = () => `<div class="two"><button class="btn" data-copy>Copy the game link</button><button class="btn alt" data-again>Check again</button></div><p class="dim" id="linkline"></p>`;
  const help = () => S.solo ? '<p><b>You are set to play alone.</b> Press Play together below.</p>' : room ? linked ? steps('You are connected. Your friend is not here yet.', ['They need an invite. The owner adds their email in Claude\'s Share button, above the game.', 'They open the invite email, press View invitation, then Accept and open.', 'They stay signed in to that same Claude account. The browser is the surest place to play.']) + '<p class="dim">When they arrive, their name appears here and on the Join button.</p>' + more() : '<p><b>The connection dropped.</b> It will come back by itself.</p>' + more()
    : why === 'looking' ? '<p><b>Connecting.</b> This can take a minute.</p>' : steps(host1 ? 'Claude has not connected you.' : 'You are playing alone. Claude does not see you as an invited friend.', host1 ? ['Open the game in Chrome or Safari, signed in to the Claude account that made it.', 'Press Check again.'] : ['Ask the owner to add your email in Claude\'s Share button, above the game.', 'Open the invite email, press View invitation, then Accept and open.', 'Use that same Claude account, in Chrome or Safari, then press Check again.']) + more();
  /* to a friend's side, wherever they are. A home only its owners may enter is reached at the gate */
  function join(p) { if (p.w[0] === 'i' && p.w[2] !== 'eat' && !share.byId(p.w[1]) && p.w[1] !== tag) { if (view === p.tag) { G.hop(LAND.x - 1.5, LAND.z + 11, `${p.name}'s land`); return; } return land(p); } return go(p); }
  /* the button under the clock: a friend's name when one is here, otherwise why not */
  const jb = $('join'), jt = jb.querySelector('b'), js = jb.querySelector('small'); let joinT = 0, jsig = '';
  const away = () => { const m = mates(); return live().filter(p => !m.includes(p) || hyp(p.tx - G.player.x, p.tz - G.player.z) > 14).sort(first); };
  function joiner(force) {
    if (!force && now < joinT) return; joinT = now + .3; const all = live(), far = away(), some = all.length > 0, on = some ? far.length > 0 : G.mode === 'surface';
    const a = far.length === 1 ? `Join ${far[0].name}` : far.length ? 'Join a friend' : 'Join friend', b = far.length === 1 ? where(far[0]) : far.length ? `${far.length} friends are here` : S.solo ? 'Set to play alone' : room ? linked ? 'Connected, nobody here yet' : 'Reconnecting' : why === 'looking' ? 'Connecting' : 'You are playing alone';
    const sig = [a, b, on, some].join('|'); if (sig === jsig) return; jsig = sig; jt.textContent = a; js.textContent = b; jb.classList.toggle('on', on); jb.classList.toggle('live', some);
  }
  function joinNow() { if (jb.classList.contains('on') === false) return; const far = away(); if (far.length === 1) { jb.blur(); return void join(far[0]); } if (S.solo) { S.solo = false; for (const p of pals.values()) p.seq = null; save(); } joiner(true); panel(); }
  jb.querySelector('i').innerHTML = ic('pals'); jb.onclick = joinNow;
  function panel() {
    openPanel('Together', `<label class="nm">Your name <input id="myname" maxlength="16" autocomplete="off" value="${S.name}"></label><div id="who"></div><div id="ours"></div>${view ? '<button class="big" id="homeland">Show my own land again</button>' : ''}<p class="dim">Friends share one island: the same night, market, neighbours, shrines and Hollow. Choose Share next to a friend to own an eatery, your land or a house together. Your coins, bag and friendships stay yours.<span class="desk"> Press Enter to talk.</span></p><button class="big alt" id="solo">${S.solo ? 'Play together' : 'Play on my own'}</button>`, () => {
      roster(); share.wire($('ours')); $('myname').onchange = $('myname').oninput = e => { S.name = clean(e.target.value, 16) || S.name; save(); }; $('solo').onclick = () => { S.solo = !S.solo; if (S.solo) { seeLand(null); G.inner.feed([]); if (G.level) G.level.slave = false; for (const k of Object.keys(sent)) put(k, null); } else for (const p of pals.values()) p.seq = null; save(); badge(); panel(); }; if ($('homeland')) $('homeland').onclick = () => { seeLand(null); closePanel(); toast('Your own land is back'); };
      $('who').onclick = e => { const b = e.target.closest('button'), p = pals.get(b?.dataset.go || b?.dataset.land || b?.dataset.share); if (b && 'copy' in b.dataset) { const say = t => { b.textContent = t; }, shown = () => { say('Copy it from below'); $('linkline').textContent = LINK; }; try { navigator.clipboard.writeText(LINK).then(() => say('Copied. Send it to them'), shown); } catch { shown(); } return; } if (b && 'again' in b.dataset) { b.textContent = 'Checking'; Promise.race([Promise.resolve(save(true)), new Promise(r => setTimeout(r, 3000))]).finally(() => location.reload()); return; } if (!p) return; if (b.dataset.share) return share.offer(p); closePanel(); b.dataset.go ? join(p) : land(p); };
    });
  }
  async function land(p) { if (view === p.tag) { seeLand(null); return toast('Your own land is back'); } toast(`Asking ${p.name} for the way`); const v = await fetch(p.tag, 'land'); if (!v || !pals.has(p.tag)) return toast(`${p.name} did not answer`); seeLand(p.tag); G.hop(LAND.x - 1.5, LAND.z + 11, `${p.name}'s land`); }
  async function go(p) {
    if (p.w[0] === 'c') return G.goDown(p.w[1]); if (p.w[0] === 'i') { const id = p.w[1], key = p.w[2]; if (share.byId(id)) return share.go(id, key); const o = pals.get(id) || live().find(q => q.w[1] === id && q.w[4]) || live().find(q => q.l.includes(id)) || p; if (key === 'home') return toast('Only its owners have the key to that house'); return visit(id === tag ? tag : o.tag, key); }
    if (onLand(p.tx, p.tz) && p.g !== landNow()) { const s = share.byId(p.g); if (s || p.g === tag) { seeLand(null); S.landAt = !s || s.mine ? null : s.id; G.moved(); } else { const o = live().find(q => q.l[0] === p.g); if (!o || !await fetch(o.tag, 'land')) return toast('The way there is hidden for now'); seeLand(o.tag); } } G.hop(p.tx, p.tz, null, true);
  }
  async function visit(t, key) { if (t === tag) return G.enterOwn(key); const p = pals.get(t); if (!p) return toast('Nobody is home'); toast('You knock'); const v = await fetch(t, key); if (!v || !pals.has(t)) return toast('Nobody answers the door'); G.inner.enter(key === 'eat' ? 'eat' : v.kind, key, key === 'eat' ? p.o[0] : `${p.name}'s ${CAT[v.kind]?.n.toLowerCase() || 'home'}`, { tag: t, d: v }); }
  /* the hall door leads to every kitchen you may enter: the ones you run with friends, your own, and friends' */
  function hall() {
    const L = S.shares.filter(s => s.kind === 'eat' && s.got).map(s => ({ s: s.id, n: share.label(s), t: `run with ${share.names(s)}${live().some(p => p.w[1] === s.id) ? ', someone is inside' : ''}` })); if (!share.mineOf('eat')) L.push({ s: '', n: clean(S.eat.name, 28), t: 'yours' });
    for (const p of live()) if (!share.byId(p.l[1]) && !L.some(o => o.at === p.l[1])) L.push({ p: p.tag, at: p.l[1], n: p.o[0], t: `${p.name}${p.o[1] ? ', open now' : p.w[0] === 'i' && p.w[1] === p.l[1] ? ', inside' : ''}` });
    const pick = o => { if (o.p) return visit(o.p, 'eat'); if (o.s) return share.go(o.s); S.eatAt = null; G.inner.enter('eat'); }; if (L.length < 2) return pick(L[0]);
    openPanel('Whose kitchen?', L.map((o, i) => `<button class="big" data-k="${i}">${o.n}<small> ${o.t}</small></button>`).join(''), () => $('panelBox').querySelectorAll('[data-k]').forEach(b => b.onclick = () => { closePanel(); pick(L[+b.dataset.k]); }));
  }
  function gift(p) { const its = Object.entries(S.inv).filter(([, n]) => n > 0); openPanel(`A gift for ${p.name}`, its.length ? its.map(([k, n]) => `<div class="row"><div class="i">${ITEMS[k]}</div><div class="m">${nameOf(k)}<small>You have ${n}</small></div><button data-g="${k}" data-c="1">Give 1</button><button data-g="${k}" data-c="5" ${n >= 5 ? '' : 'disabled'}>Give 5</button></div>`).join('') : '<p>Your bag is empty.</p>', () => $('panelBox').querySelectorAll('[data-g]').forEach(b => b.onclick = () => { const k = b.dataset.g, n = +b.dataset.c; if (S.inv[k] < n || !pals.has(p.tag)) return; S.inv[k] -= n; act('g', p.tag, Object.keys(ITEMS).indexOf(k), n); toast(`You give ${p.name} ${n} ${ITEMS[k]}`); sfx.get(); save(); hud(); gift(p); })); }
  const prompt = (x, z) => { if (G.mode !== 'surface') return null; const p = mates().find(q => hyp(q.x - x, q.z - z) < 1.9 && q.go < .3); return p ? [`Give ${p.name} something`, () => gift(p)] : null; };

  const share = initShare(G, { tag, act, live, ask, unask, get on() { return !!room && !S.solo; } });

  /* ---- connecting ---- */
  let told = 0, host1 = false; window.claude?.use?.('user')?.then?.(u => u?.isOwner?.()).then?.(v => { host1 = v === true; }).catch?.(() => {}); const alone = () => { if (!told) told = 1; };
  async function connect() {
    const C = window.claude; if (!C?.use) { why = 'none'; return; } let r = null; try { r = await C.use('room'); } catch { /* not offered here */ } if (!r) { why = 'none'; alone(); return; }
    room = r; why = 'on'; r.onPeers(v => onPeers(list(v?.peers)), () => { room = null; why = 'none'; alone(); for (const p of pals.values()) drop(p); pals.clear(); G.inner.feed([]); if (G.level) G.level.slave = false; badge(); }); r.onConnection?.(v => { const was = linked; linked = typeof v === 'boolean' ? v : v?.connected !== false; if (linked && !was) for (const k of Object.keys(sent)) delete sent[k]; }); try { onPeers(list(r.peers())); } catch { /* the first list arrives by itself */ }
  }
  connect().then(() => { if ($('who')) roster(); });
  /* the number of the night everyone is in: the one who keeps the clock decides */
  const nightNow = () => { const L = S.solo ? null : lead(); return L?.p && L.p.t.length > 3 ? num(L.p.t[3], 1, 1e6, 1) | 0 : sky.night; };
  return { get night() { return nightNow(); }, share, landNow, mayor, chief, partners, tag, act, tick, live, mates, joinNow, join, seedFor, arrived, host, slept, next, newer: v => v > tVer, dawned: v => { tVer = Math.max(tVer, v); tT = 0; synced = true; }, rest: v => put('r', v), before: p => first(p, { j: joined, tag }) < 0, chat, panel, hall, visit, prompt, seeLand, pals, get view() { return view; }, get viewed() { return view ? pals.get(view) : null; }, get on() { return !!room && !S.solo; }, name: t => pals.get(t)?.name || 'A friend', palIn: t => live().some(p => p.tag === t), unask, info: t => pals.get(t)?.o, fetch, where, ic };
}

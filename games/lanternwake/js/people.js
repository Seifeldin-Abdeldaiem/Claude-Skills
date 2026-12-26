/* Named neighbours at run time: schedules, walking, conversations with choices, gifts, favours and the journal. Also the animals. */
import { deer } from './beasts.js';
import * as THREE from 'three';
import { MB, C, L, tint, mixc, clamp, rng, hyp } from './mb.js';
import { closeBy, nearest } from './near.js';
import { ell, cone, line as strand, un, mirror, blob } from './sculpt.js';
import { figure, farFigure, ghost, Crowd, emote, EMOTES } from './chars.js';
import { surf } from './gfx.js';
import { FOLK, SPOT, TIES, CHAT, MOOD, CROWD } from './folk.js';
import { SPOTS } from './spots.js';
import { ic } from './icons.js';
import { nameOf, RARE } from './rare.js';
import { placeAt, upYet, fit, light } from './day.js';

const $ = id => document.getElementById(id), pickOf = a => a[Math.random() * a.length | 0], IDS = Object.keys(FOLK), PT = 10;
export const freshFolk = () => ({ folk: {}, ties: Object.fromEntries(TIES.map(([a, b, v]) => [a + '|' + b, v])), flags: {}, seen: [] });
const HEART = '<svg viewBox="0 0 20 18"><path d="M10 17C3 11.500 1 8.500 1 5.600 1 3 3 1 5.500 1 7.400 1 9 2 10 3.800 11 2 12.600 1 14.500 1 17 1 19 3 19 5.600 19 8.500 17 11.500 10 17Z"/></svg>';
export const heartsHtml = h => `<span class="hearts" aria-label="${h} of 5 hearts">${[0, 1, 2, 3, 4].map(i => `<i class="${i < h ? 'on' : ''}">${HEART}</i>`).join('')}</span>`;

export function initPeople({ S, world, gfx, sky, camera, ITEMS, COIN, give, has, pay, toast, banner, save, hud, sparks, sfx, chirp, services, homes }) {
  S.flags ||= {}; S.folk ||= {}; S.seen ||= []; S.ties = Object.assign(freshFolk().ties, S.ties);
  const rec = id => S.folk[id] ||= { p: 0, met: false, tale: 0, said: 0, gift: 0, need: 0, needAt: 0 }, hearts = id => Math.min(5, Math.floor((S.folk[id]?.p || 0) / PT)), key = (a, b) => `${a}|${b}` in S.ties ? `${a}|${b}` : `${b}|${a}`;
  const mood = (a, b) => { const v = S.ties[key(a, b)] ?? 0; return v < 0 ? 0 : v < 3 ? 1 : 2; }, tie = (a, b, d) => { const k = key(a, b); S.ties[k] = clamp((S.ties[k] ?? 0) + d, -5, 5); };
  let api = null, tow = null, held = {}; /* where a friend's game has the neighbours, and whom friends are talking to */
  const V = IDS.map((id, i) => { const f = FOLK[id], [kind, o] = f.look, geo = kind === 'ghost' ? ghost(o) : figure({ kind, seed: 60 + i, res: .026, ...o }); return { id, f, geo, c: new Crowd(geo, 1, world.scene), far: kind === 'ghost' ? null : new Crowd(farFigure({ kind, seed: 60 + i, ...o }), 1, world.scene), x: 0, z: 0, y: 1, ry: 0, face: 0, ph: i, go: 0, route: null, at: undefined, hidden: false, s: f.size || 1.04, chatT: 4 + i }; });
  const by = Object.fromEntries(V.map(v => [v.id, v])), want = (v, pl) => { const h = sky.late; let p = placeAt(v.id, sky.hour); const go = S.flags['go_' + v.id]; if (go && h > 3 && h < 8) p = go; if (v.id === 'aoi' && S.flags.released && sky.night > S.flags.released + 1) p = null; if (v.id === 'toku' && S.flags.reunited && h > 3 && h < 6) p = 'grave'; if (v.id === 'ren' && S.flags.together && h > 6 && h < 9) p = 'pond'; if (p && hearts(v.id) >= 4 && homes() && h > 14 && h < 16 && p !== 'grave') p = 'land'; p = upYet(v, p, pl, p === null && !!api?.extNews?.(v)); return api?.call ? api.call(v, p) : p; };
  const spread = v => { const i = IDS.indexOf(v.id); return [Math.cos(i * 2.1) * (1.5 + i % 3 * .7), Math.sin(i * 2.1) * (1.5 + i % 3 * .7)]; };
  function put(v, k) { v.at = k; v.route = null; v.hidden = !k; if (!k) return; const [ox, oz] = spread(v), p = world.snap(SPOT[k][0] + ox, SPOT[k][1] + oz) || world.snap(...SPOT[k]); if (p) { [v.x, v.z] = p; v.y = world.groundY(v.x, v.z); v.ry = Math.sin(v.x * 3 + v.z) * .8; } }
  const reset = () => V.forEach(v => put(v, want(v))); reset();

  /* ---- speech bubbles over heads ---- */
  const spoken = (o, t) => { for (let i = 0; i < says.length; i++) if (says[i].o === o && says[i].t > t) return true; return false; };
  const says = []; function say(o, text, secs = 3.2) { for (let i = says.length - 1; i >= 0; i--) if (says[i].o === o) { says[i].el.remove(); says.splice(i, 1); } const el = document.createElement('div'); el.className = 'say'; el.textContent = fit(text, sky); $('bubs').append(el); says.push({ o, el, t: secs }); }
  /* words over a head: kept on the screen, and never over the map, the bar at the bottom or the name of a place */
  let WW = innerWidth, HH = innerHeight; addEventListener('resize', () => { WW = innerWidth; HH = innerHeight; for (const v of V) v.tag.pn = null; }); let zl = 1e9, zb = 0; const zone = (l, b) => { zl = l; zb = b; };
  const pv = new THREE.Vector3(), pin = (el, x, y, z, on) => {
    /* the width is asked for once per text, and nothing is written that is already so: both make the browser lay out the page again */
    const st = el.pn ??= { on: true, w: 0, n: -1, a: 0, b: 0 }; let vis = on, a = 0, b = 0; if (on) { pv.set(x, y, z).project(camera); a = (pv.x * .5 + .5) * WW; b = (.5 - pv.y * .5) * HH; vis = pv.z < 1 && Math.abs(pv.x) < 1.05 && b > 34 && b < HH - 74 && !(a < 190 && b < 96); }
    if (vis) { const n = el.textContent.length; if (st.n !== n || !st.w) { if (!st.on) { st.on = true; el.style.display = ''; } st.w = el.offsetWidth; st.n = n; } const w = st.w / 2 + 8; a = Math.max(w, Math.min(WW - w, a)); if (a + w > zl && b - 34 < zb) vis = false; }
    if (vis !== st.on) { st.on = vis; el.style.display = vis ? '' : 'none'; } if (!vis || (Math.abs(a - st.a) < .1 && Math.abs(b - st.b) < .1)) return; st.a = a; st.b = b; el.style.transform = `translate(${a.toFixed(1)}px,${b.toFixed(1)}px) translate(-50%,-100%)`; };
  V.forEach(v => { v.tag = document.createElement('div'); v.tag.className = 'tag'; $('bubs').append(v.tag); });
  const scripts = []; // ongoing neighbour-to-neighbour chats
  const taleOf = v => { const r = rec(v.id), t = v.f.tales[r.tale]; return t && hearts(v.id) >= [0, 2, 4][r.tale] && r.met && r.taleN !== sky.night && (!t.need || t.need.split('|').some(f => S.flags[f])) ? t : null; };

  /* what each neighbour does with their hands: right arm, left arm, lean, head pitch, hop */
  const every = (v, dt, s) => (v.wk = (v.wk ?? Math.random() * s) - dt) < 0 && (v.wk = s, true), spot = (v, fwd, up, side = 0) => [v.x + Math.sin(v.face) * fwd + Math.cos(v.face) * side, v.y + up, v.z + Math.cos(v.face) * fwd - Math.sin(v.face) * side];
  const WORK = {
    haru: (t, v, dt, d) => { const k = t * 4.4 % 6.283, up = Math.max(0, Math.sin(k)); if (Math.sin(k) < 0 && v.was >= 0) { const p = spot(v, .8, .85, -.2); sparks.burst(...p, 0xffb040, 9, 3, .45, .13, 7); if (d < 14) sfx.clink?.(1 - d / 14); } v.was = Math.sin(k); return [.35 + up * 1.35, .3, .06, -.12]; },
    sumi: t => [.95 + Math.sin(t * 3) * .16, .8, .04, -.1 + Math.sin(t * .5) * .08], tome: t => [.25, .25, 0, Math.sin(t * .9) * .05], kaji: (t, v, dt) => [.42 + Math.max(0, Math.sin(t * .6) - .93) * 8, .35, 0, -.05],
    yuzu: t => { const h = Math.max(0, Math.sin(t * 5)) * (Math.sin(t * .7) > .2 ? 1 : 0); return [.9 + h * .7, h * 1.4, 0, .05, h * .16]; }, ren: (t, v, dt, d) => { if (every(v, dt, .9) && d < 18) { const p = spot(v, .5, 1.5, .4); sparks.burst(...p, [0xffd080, 0xff9ac0, 0x9fe8ff][Math.random() * 3 | 0], 2, .7, 2, .2, -.6); } return [1.45 + Math.sin(t * 2) * .04, 1.4, 0, -.06 + Math.sin(t * 2.1) * .05]; },
    ibo: t => [.1, .1, 0, Math.max(-.22, Math.sin(t * .5) * -.3)], mika: t => [0, .2 + Math.max(0, Math.sin(t * .8)) * .5, 0, 0], toku: t => [.05, 0, 0, 0], nori: t => [.55 + Math.sin(t * 9) * .06, .75 + Math.sin(t * 9 + 1) * .10, 0, -.12], shio: t => { const k = clamp(Math.sin(t * .35) * 4); return [k * 1.6, k * .9, 0, k * .12]; }, aoi: t => [.2 + Math.sin(t) * .1, 0, 0, -.05],
  };
  const react = (v, k, secs = 1.9) => { v.em = k; v.emT = v.emD = secs; };

  /* ---- conversation ---- */
  let cur = null, line = '', shown = 0, opts = [], sel = 0, done = null, chT = 0;
  const box = $('talk'), portraits = {};
  function speak(text, options, after) { line = fit(text, sky); shown = 0; opts = options; sel = 0; done = after || null; const v = cur, h = v.f.plain ? 0 : hearts(v.id); portraits[v.id] ??= gfx.thumb([[v.geo, surf('solid', { nocut: true })]], 176, true).toDataURL(); box.innerHTML = `<img alt="" src="${portraits[v.id]}"><div class="tx"><div class="who"><b>${v.f.n}</b><small>${v.f.job}</small>${v.f.plain ? '' : heartsHtml(h)}</div><p id="tl1" aria-live="polite"></p><div class="opts" id="topts"></div></div>`; box.classList.add('on'); }
  function reveal() { if (shown < line.length) { shown = line.length; $('tl1').textContent = line; } showOpts(); }
  function showOpts() { const el = $('topts'); if (!el || el.children.length) return; if (done) { const d = done; done = null; d(); } el.innerHTML = opts.map((o, i) => `<button data-i="${i}" class="${i === sel ? 'sel' : ''}"><kbd>${i + 1}</kbd>${o[0]}</button>`).join(''); el.classList.toggle('two', opts.length > 4); }
  box.addEventListener('click', e => { const b = e.target.closest('[data-i]'); b ? choose(+b.dataset.i) : reveal(); });
  function choose(i) { if (shown < line.length || !$('topts').children.length) return reveal(); const o = opts[i]; if (o) o[1](); }
  function add(id, n) { const r = rec(id), a = hearts(id); r.p = clamp(r.p + n, 0, 50); const b = hearts(id); if (n > 0) { const v = by[id]; if (n > 4) react(v, n > 7 ? 'cheer' : 'clap'); sparks.burst(v.x, v.y + 1.9, v.z, 0xff7a9a, 8 + n * 2, 1.6, 1, .2, -1); } if (b > a) { sfx.shrine(); toast(`${FOLK[id].n}: ${heartsHtml(b)}`); } save(); }
  function start(v) { cur = v; const r = rec(v.id); v.hold = true; react(v, 'wave', 1.5); if (!r.met) { r.met = true; add(v.id, 3); speak(`${v.f.say[0][0]} I am ${v.f.n}.`, menu()); } else { const h = hearts(v.id), lv = h >= 4 ? 2 : h >= 2 ? 1 : 0, weather = Math.random() < .4 && sky.kind !== 'clear'; speak(fit(weather ? pickOf(MOOD[sky.kind]) : pickOf(v.f.say[lv]), sky), menu()); } hud(); }
  function stop() { if (!cur) return; cur.hold = false; cur = null; box.classList.remove('on'); save(); hud(); }
  /* a conversation led by the story: the same box, the same keys */
  function scene(v, text, options) { cur = v; v.hold = true; speak(text, options); hud(); }
  const back = t => speak(t, menu()), bye = ['Goodbye', stop];
  function menu() {
    const v = cur, f = v.f, r = rec(v.id), o = [], t = taleOf(v);
    { const e = api.ext?.(v); if (e) o.push(...e); }
    if (t) o.push([`<b class="new">${t.q}</b>`, () => tale(v, t)]);
    if (f.serve) o.push([f.serve[1], () => { const k = f.serve[0]; stop(); services[k](); }]);
    if (r.said !== sky.night) o.push([sky.dark ? 'How is your night?' : 'How is your day?', () => { r.said = sky.night; add(v.id, 3); const lv = hearts(v.id) >= 4 ? 2 : hearts(v.id) >= 2 ? 1 : 0; back(fit(pickOf([v.f.say[lv][1], ...MOOD[sky.kind]]), sky)); }]);
    if (r.need < 1 || (r.need === 1 && r.needAt)) { const [it, n, ask] = f.need; if (r.needAt) { if (S.inv[it] >= n) o.push([`Hand over ${n} ${ITEMS[it]}`, () => { S.inv[it] -= n; r.need = 1; r.needAt = 0; const c = 30 + n * 6; S.coins += c; toast(`${COIN} +${c}`); add(v.id, 9); sfx.coin(); hud(); back(f.need[3]); }]); } else o.push(['Do you need anything?', () => { r.needAt = sky.night; save(); hud(); back(ask); }]); }
    if (r.gift !== sky.night && Object.values(S.inv).some(Boolean)) o.push(['I brought you something', () => gift(v)]);
    if (Object.keys(f.talk).length) o.push(['What do you think of…', () => about(v)]);
    o.push(bye); return o;
  }
  function tale(v, t) { speak(t.t, t.o.filter(o => !o[4] || S.flags[o[4]]).map(o => [o[0], () => { const r = rec(v.id), e = o[3] || {}; r.tale++; r.taleN = sky.night; add(v.id, o[2]); if (e.rel) { const was = mood(e.rel[0], e.rel[1]); tie(...e.rel); if (mood(e.rel[0], e.rel[1]) !== was) toast(`${FOLK[e.rel[0]].n} and ${FOLK[e.rel[1]].n} ${e.rel[2] > 0 ? 'grew closer' : 'drifted apart'}`); } if (e.flag) S.flags[e.flag] = sky.night; if (e.go) S.flags['go_' + v.id] = e.go; if (e.coins) { S.coins += e.coins; toast(`${COIN} +${e.coins}`); } if (e.inv) give(...e.inv); const pk = PERK[e.flag]; if (pk) setTimeout(() => toast(pk), 700); save(); hud(); back(o[1]); }])); }
  function gift(v) { const its = Object.entries(S.inv).filter(([, n]) => n > 0); speak('For me?', [...its.map(([k]) => [`${ITEMS[k]} ${nameOf(k)}`, () => { S.inv[k]--; rec(v.id).gift = sky.night; const lv = v.f.love === k || RARE[k] ? 2 : v.f.like.includes(k) ? 1 : 0; (rec(v.id).knows ||= {})[k] = lv; add(v.id, [2, 5, 9][lv]); hud(); back(pickOf([['Oh. That is... thoughtful. Thank you.', 'I will find a use for it.'], ['I like this. You noticed!', 'That is kind of you. Really.'], ['How did you know? This is my favourite!', 'You remembered. Nobody remembers.']][lv])); }]), ['Never mind', () => back('Another time, then.')]]); }
  function about(v) { speak('About whom?', [...Object.keys(v.f.talk).map(o => [FOLK[o].n, () => { const l = v.f.talk[o], m = mood(v.id, o), soured = m === 0 && l.length > 2 && (S.flags.split || S.flags.apart || S.flags.released); back(l.length === 1 ? l[0] : S.flags.released && v.id + o in { tokuaoi: 1, aoitoku: 1 } ? l[2] : m === 2 ? l[1] : soured ? l[2] : l[0]); }]), ['Never mind', () => back('Best not to gossip. Mostly.')]]); }
  const PERK = { peace: 'Haru has honest iron again: upgrades cost a fifth less', together: 'Sumi and Ren sing at work: lanterns need one less wood', mended: 'Kaji shares the family trick: fish bite sooner', trained: 'Toku trained you: your swings hit harder', reunited: 'Aoi walks with you: more light in the Hollow', released: 'Aoi rests: more light in the Hollow', star: 'Yuzu and Shio watch the sky for you: more shooting stars' };

  /* ---- animals ---- */
  const quad = o => { const m = new MB(o.seed || 1), f = C(o.c), w = C(o.w || 0xf4ead8), cat = o.tail === 'long', q = o.fat || 1, hy = o.neck || .60, hz = o.hz || .36, foot = C(o.foot || o.w || 0xf4ead8), body = un(.10, ell(0, .42, -.06, .165 * q, .17, .25), ell(0, .43, .14, .155 * q, .165, .19)), nk = cone(0, .47, .20, 0, hy - .02, hz - .03, .115, .095), hr = cat ? .165 : o.ear === 'long' ? .135 : .125, head = un(.06, ell(0, hy, hz, hr, hr * .88, hr * .92), ell(0, hy - .045, hz + hr * .72, hr * .52, hr * .40, hr * .55));
    const bellied = (x, y, z) => { let c = mixc(f, w, clamp((.36 - y) * 9)); if (o.stripes) c = mixc(c, tint(f, .55), clamp((Math.sin(z * 34 + Math.abs(x) * 9) - .35) * 3) * clamp((y - .38) * 9)); if (o.spots) for (let i = 0; i < 12; i++) { const a = i * 2.4, z0 = (i / 12 - .5) * .56; if (hyp(x - Math.cos(a) * .13, z - z0) < .034 && y > .44) c = w; } return c; };
    blob(m, un(.07, body, nk), { lo: [-.26 * q, .2, -.36], hi: [.26 * q, hy + .12, hz + .16], res: .03, c: bellied, l: L.fur, vr: 2 });
    for (const x of [-1, 1]) for (const z of [-1, 1]) blob(m, un(.04, cone(x * .095 * q, .36, z * .19 - .02, x * .10 * q, .06, z * .20, z < 0 ? .078 : .062, .036), ell(x * .10 * q, .038, z * .20 + .02, .046, .036, .062)), { lo: [x * .10 * q - .10, 0, z * .2 - .13], hi: [x * .10 * q + .10, .46, z * .2 + .12], res: .028, c: (a, y) => mixc(f, foot, clamp((.12 - y) * 18)), l: L.fur, k: x * z > 0 ? 1 : 2 });
    blob(m, head, { lo: [-.2, hy - .18, hz - .19], hi: [.2, hy + .18, hz + .24], res: .024, c: (x, y, z) => mixc(o.stripes && y > hy + .04 && Math.sin(x * 60) > .5 ? tint(f, .6) : f, w, clamp((z - hz - hr * .42 + (hy - .01 - y) * 1.3) * 14)), l: L.fur, vr: 2 });
    const zz = (x, y) => { let z = hz + .35; while (z > hz && head(x, y, z) > .002) z -= .004; return z; }; m.ball(0, hy - .025, zz(0, hy - .025), .021, .015, .014, cat ? 0xe88a8a : 0x2a1618, L.plain, { n: 4, seg: 7 }); for (const s of [-1, 1]) { const ex = s * hr * .52, ey = hy + .022; m.ball(ex, ey, zz(ex, ey), .022, .029, .012, 0x1a1010, L.plain, { n: 5, seg: 8 }); m.ball(ex + .007, ey + .011, zz(ex, ey) + .010, .007, .008, .004, 0xffffff, L.plain, { n: 3, seg: 6, e: 1 }); }
    const er = o.ear === 'long' ? mirror(strand([[.05, hy + .08, hz - .02], [.075, hy + .22, hz - .05], [.085, hy + .34, hz - .10]], .034, .024, .02)) : cat ? mirror(cone(.10, hy + .10, hz - .01, .13, hy + .21, hz - .02, .052, .008)) : mirror(ell(.15, hy + .10, hz - .03, .075, .035, .022)); blob(m, er, { lo: [-.25, hy + .04, hz - .17], hi: [.25, hy + .40, hz + .08], res: .022, c: (x, y, z, a, b, n) => n > .5 ? mixc(f, C(0xffb0a4), .7) : f, l: L.plain });
    if (o.horn) for (const s of [-1, 1]) { m.tube([[s * .05, hy + .1, hz - .02], [s * .13, hy + .26, hz - .06], [s * .1, hy + .42, hz], [s * .18, hy + .52, hz + .02]], t => .02 - t * .012, 0xc9b08a, L.wood, 6); m.tube([[s * .12, hy + .28, hz - .05], [s * .2, hy + .34, hz + .06]], t => .013 - t * .006, 0xc9b08a, L.wood, 5); }
    if (cat) blob(m, strand([[0, .46, -.26], [0, .52, -.42], [.04, .70, -.50], [.02, .86, -.45]], .036, .03, .02), { lo: [-.07, .4, -.57], hi: [.12, .92, -.22], res: .026, c: (x, y) => o.stripes && Math.sin(y * 46) > .3 ? tint(f, .6) : f, l: L.fur, k: 8 }); else m.ball(0, .50, -.33, .06, .062, .06, w, L.fur); return m.geo(); };
  const duck = () => { const m = new MB(5), w = C(0xf3ecdc); m.ball(0, .1, 0, .15, .11, .23, w, L.cloth, { n: 8, seg: 12 }); m.ball(0, .17, -.2, .07, .06, .09, w, L.cloth); m.tube([[0, .14, .14], [0, .26, .18], [0, .33, .18]], .05, w, L.cloth, 8); m.ball(0, .36, .19, .075, .07, .08, w, L.cloth, { n: 7, seg: 10 }); m.ball(0, .345, .28, .035, .014, .05, 0xe89a2c, L.plain, { n: 4, seg: 7 }); for (const s of [-1, 1]) { m.ball(s * .05, .38, .235, .012, .014, .01, 0x111111, L.plain, { n: 3, seg: 5 }); m.ball(s * .13, .12, -.03, .04, .075, .15, tint(w, .86), L.cloth, { n: 5, seg: 8 }); } return m.geo(); };
  const KIND = { cat: [quad({ seed: 1, c: 0xe39a4c, tail: 'long', stripes: true }), 6, 1.15, 1.1], cat2: [quad({ seed: 2, c: 0x4a4650, w: 0xe8e4e0, tail: 'long' }), 6, 1.15, 1.1], rabbit: [quad({ seed: 3, c: 0xd9c4a4, ear: 'long', neck: .56, hz: .3 }), 10, .85, 3.2], deer: [deer({ horn: true }), 6, 1.75, 4.2], doe: [deer({ kind: 'doe' }), 8, 1.6, 4.2], duck: [duck(), 12, 1.2, .5] };
  const herds = Object.fromEntries(Object.entries(KIND).map(([k, v]) => [k, new Crowd(v[0], v[1], world.scene)])), beasts = [], R = rng(91);
  for (const [k, x, z, r, n] of [['cat', 3, 8, 12, 2], ['cat2', -8, 0, 10, 2], ['cat', 0, 90, 10, 2], ['cat2', 68, -6, 8, 1], ['cat', -30, -14, 6, 1], ['cat2', 20, 1, 8, 1], ['rabbit', 50, 14, 10, 3], ['rabbit', 14, 50, 9, 3], ['rabbit', -54, -58, 10, 3], ['deer', -74, 12, 14, 2], ['doe', -72, 8, 14, 3], ['deer', -20, -56, 12, 1], ['doe', -18, -58, 12, 2], ['deer', -62, 58, 12, 1], ['doe', -58, 60, 12, 2], ['duck', -24.6, -10.6, 3.6, 3], ['duck', 12, 37, 6, 3], ['duck', -64, 78, 8, 5]]) for (let i = 0; i < n; i++) for (let t = 0; t < 60; t++) { const a = x + (R() - .5) * 2 * r, b = z + (R() - .5) * 2 * r; if (k === 'duck' ? world.isWater(a, b) : world.walkable(a, b)) { beasts.push({ k, x: a, z: b, hx: x, hz: z, hr: r, ry: R() * 6, tx: a, tz: b, wait: R() * 4, ph: R() * 6, n: beasts.length }); break; } }
  const okAt = (b, x, z) => b.k === 'duck' ? world.isWater(x, z) : world.walkable(x, z);

  /* bubbles and the line being spoken: also needed underground, where the neighbours are not */
  function voices(dt, pl, live) {
    for (let i = says.length - 1; i >= 0; i--) { const s = says[i]; if ((s.t -= dt) < 0) { s.el.remove(); says.splice(i, 1); continue; } pin(s.el, s.o.x, (s.o.y ?? world.groundY(s.o.x, s.o.z)) + 2.15 * (s.o.s || 1), s.o.z, live && !cur && hyp(s.o.x - pl.x, s.o.z - pl.z) < 22); }
    if (cur) { if (shown < line.length) { shown = Math.min(line.length, shown + dt * 46); $('tl1').textContent = line.slice(0, shown | 0); if ((chT -= dt) < 0) { chT = .04; chirp({ tanuki: .7, frog: .6, cat: 1.25, bunny: 1.7, fox: 1.1, ghost: 1.5, person: .95 }[cur.f.look[0]], cur.id, line, shown | 0); } } else showOpts(); }
  }
  function update(dt, t, pl, view, live) {
    /* neighbours */
    for (let vi = 0; vi < V.length; vi++) { const v = V[vi];
      const k = want(v, pl), hp = held[vi], fx = tow?.[vi * 2], fz = tow?.[vi * 2 + 1], led = Number.isInteger(fx) && Number.isInteger(fz) && fx < 9000 && k; if (led && !v.hold) { const gx = clamp(fx / 5, -100, 100), gz = clamp(fz / 5, -110, 110), d = hyp(gx - v.x, gz - v.z); v.at = k; v.led = true; v.route = d > .3 ? [[gx, gz]] : null; if (v.hidden || d > 22) { v.x = gx; v.z = gz; v.y = world.groundY(gx, gz); v.hidden = false; v.route = null; } } else if (v.led && !led) { v.led = false; v.at = undefined; } if (!led && k !== v.at && !v.hold) { const far = hyp(v.x - pl.x, v.z - pl.z) > 70; if (!k || v.hidden || (far && hyp(SPOT[k][0] - pl.x, SPOT[k][1] - pl.z) > 60)) { if (far || !k || v.hidden) { if (v.id === 'aoi' && !far) sparks.burst(v.x, v.y + 1, v.z, 0x9ff0ff, 30, 2, 1.2, .25, -1); put(v, k); } } else { const [ox, oz] = spread(v); v.route = world.path(v.x, v.z, SPOT[k][0] + ox, SPOT[k][1] + oz); v.at = k; if (!v.route) put(v, k); } }
      let mv = 0; if (v.hold) { v.ry = Math.atan2(pl.x - v.x, pl.z - v.z); } else if (hp) v.ry = Math.atan2(hp.x - v.x, hp.z - v.z); else if (v.route?.length) { const [gx, gz] = v.route[0], dx = gx - v.x, dz = gz - v.z, d = hyp(dx, dz), s = Math.min(d, (v.f.quick || 1) * (v.led && d > 1.5 ? 3.2 : 2.1) * dt); if (d < .15) v.route.shift(); else { v.x += dx / d * s; v.z += dz / d * s; v.ry = Math.atan2(dx, dz); mv = 1; v.ph += s * 2.6; } } else { v.route = null; const near = hyp(pl.x - v.x, pl.z - v.z); if (near < 5) v.ry = Math.atan2(pl.x - v.x, pl.z - v.z); }
      v.y += (world.groundY(v.x, v.z) - v.y) * Math.min(1, dt * 12); let a = v.ry - v.face; a = Math.atan2(Math.sin(a), Math.cos(a)); v.face += a * Math.min(1, dt * 7); v.go += (mv - v.go) * Math.min(1, dt * 9);
      const g = v.id === 'aoi', cd = hyp(v.x - view.x, v.z - view.z), vis = !v.hidden && cd < 90 && !view.hide?.(v); const talking = cur === v && shown < line.length, pd = hyp(pl.x - v.x, pl.z - v.z), o = v.o ||= {}, w = !mv && !v.hold && pd < 26 ? WORK[v.id]?.(t + v.ph, v, dt, pd) : null; let e = null; if (v.emT > 0) { v.emT -= dt; e = emote(v.em, v.emD - v.emT); }
      /* keep out of the shot while someone else is talking */
      let shy = false; if (cur && cur !== v) { const ax = view.x, az = view.z, bx = cur.x - ax, bz = cur.z - az, q = clamp(((v.x - ax) * bx + (v.z - az) * bz) / (bx * bx + bz * bz || 1), 0, 1.1); shy = hyp(ax + bx * q - v.x, az + bz * q - v.z) < 1.5; }
      let lk = 0; if (pd < 6 && !g) { lk = Math.atan2(pl.x - v.x, pl.z - v.z) - v.face; lk = Math.atan2(Math.sin(lk), Math.cos(lk)); lk = Math.abs(lk) < 1.8 ? clamp(lk, -.8, .8) : 0; } v.look = (v.look || 0) + (lk - (v.look || 0)) * Math.min(1, dt * 5);
      o.yaw = v.look + (e?.[5] || 0) + (talking ? Math.sin(t * 2.3) * .10 : 0); o.pitch = (e?.[6] || 0) + (talking ? Math.sin(t * 4.1) * .07 : Math.sin(t * .8 + v.ph) * .04) + (w?.[3] || 0); o.left = e ? e[1] : talking ? .35 + Math.sin(t * 2.7) * .3 : w?.[1] || 0; o.mouth = talking || spoken(v, .9) ? .5 + .5 * Math.sin(t * 17) * Math.sin(t * 7.3) : 0;
      Crowd.who = v;
      const arm = e ? e[0] : talking ? .45 + Math.sin(t * 3.4) * .35 : w ? w[0] : mv ? 0 : Math.sin(t * 1.4 + v.ph) * .08, near = !v.far || cd < 15; v.c.begin(); v.far?.begin(); if (vis && !shy) (near ? v.c : v.far).put(v.x, v.y + (g ? .16 + Math.sin(t * 2) * .08 : 0) + (e?.[3] || 0) + (w?.[4] || 0), v.z, v.face + (e?.[4] || 0), v.s, v.ph, v.go, arm, 0, (e?.[2] || 0) + (w?.[2] || 0), o); v.c.end(); v.far?.end();
      const d = hyp(v.x - pl.x, v.z - pl.z), r = S.folk[v.id]; if (d < 14 && (v.tk === undefined || (v.tkT = (v.tkT || 0) - dt) < 0 || !!r?.met !== v.tkM)) { v.tkT = .15; v.tkM = !!r?.met; const news = r?.met ? !!taleOf(v) || !!api.extNews?.(v) : true, kk = (r?.met ? 1 : 0) + (news ? 2 : 0); if (v.tk !== kk) { v.tk = kk; v.tag.innerHTML = `${news ? '<i>!</i>' : ''}${r?.met ? v.f.n : v.f.job}`; v.tag.pn && (v.tag.pn.w = 0); } } pin(v.tag, v.x, v.y + 1.75 * v.s + .25, v.z, live && vis && !cur && d < 13 && !spoken(v, -9));
      if (live && !cur && d < 15 && vis && (v.chatT -= dt) < 0) { v.chatT = 16 + Math.random() * 18; const o = V.find(o => o !== v && !o.hidden && !o.route && !v.route && hyp(o.x - v.x, o.z - v.z) < 7 && (CHAT[`${v.id}|${o.id}`] || CHAT[`${o.id}|${v.id}`]) && !scripts.some(s => s.p.includes(o) || s.p.includes(v))); if (o) { const f = CHAT[`${v.id}|${o.id}`], p = f ? [v, o] : [o, v], set = f || CHAT[`${o.id}|${v.id}`], l = set[mood(v.id, o.id)]?.length ? set[mood(v.id, o.id)] : set[1]; scripts.push({ p, l, i: 0, t: 0 }); } else if (!v.route && Math.random() < .5) say(v, pickOf(MOOD[sky.kind])); }
    }
    for (let i = scripts.length - 1; i >= 0; i--) { const s = scripts[i]; if ((s.t -= dt) > 0) continue; if (s.i >= s.l.length || cur) { scripts.splice(i, 1); continue; } const [a, b] = s.p, w = s.p[s.i % 2]; a.ry = Math.atan2(b.x - a.x, b.z - a.z); b.ry = a.ry + Math.PI; say(w, s.l[s.i++], 2.8); s.t = 2.5; }
    voices(dt, pl, live);
    /* animals */
    for (const k in herds) herds[k].begin();
    for (const b of beasts) { const KB = KIND[b.k], s = KB[2], sp = KB[3], dx0 = b.x - pl.x, dz0 = b.z - pl.z, pd = hyp(dx0, dz0), shy = b.k === 'rabbit' || b.k === 'deer' || b.k === 'doe'; if (hyp(b.x - view.x, b.z - view.z) > 60) continue; let mv = 0, v = sp;
      if (shy && pd < 5 && pl.go > .3 && !b.flee) { b.flee = 1.4; for (let i = 0; i < 14; i++) { const a = Math.atan2(dx0, dz0) + (Math.random() - .5) * 2, r = 5 + Math.random() * 5, x = b.x + Math.sin(a) * r, z = b.z + Math.cos(a) * r; if (okAt(b, x, z)) { b.tx = x; b.tz = z; break; } } b.wait = 0; } if (b.flee) b.flee = Math.max(0, b.flee - dt); if (!b.flee) v = b.k === 'duck' ? .5 : 1;
      const dx = b.tx - b.x, dz = b.tz - b.z, d = hyp(dx, dz); if (b.pet > 0) { b.pet -= dt; b.ry = Math.atan2(-dx0, -dz0); } else if (b.wait > 0) b.wait -= dt; else if (d < .15) { b.wait = 1 + Math.random() * 6; const x = b.hx + (Math.random() - .5) * 2 * b.hr, z = b.hz + (Math.random() - .5) * 2 * b.hr; if (hyp(x - b.x, z - b.z) < 7 && okAt(b, x, z) && okAt(b, (x + b.x) / 2, (z + b.z) / 2)) { b.tx = x; b.tz = z; } } else { const st = Math.min(d, v * dt), x = b.x + dx / d * st, z = b.z + dz / d * st; if (okAt(b, x, z)) { b.x = x; b.z = z; mv = 1; } else { b.tx = b.x; b.tz = b.z; } let a = Math.atan2(dx, dz) - b.ry; a = Math.atan2(Math.sin(a), Math.cos(a)); b.ry += a * Math.min(1, dt * 8); b.ph += st * (b.k === 'rabbit' ? 5 : 5.5); }
      const y = b.k === 'duck' ? .0 + Math.sin(t * 1.8 + b.n) * .015 : world.groundY(b.x, b.z) + (b.k === 'rabbit' && mv ? Math.abs(Math.sin(b.ph)) * .22 : 0); herds[b.k].put(b.x, y, b.z, b.ry, s, b.ph, b.k === 'duck' ? 0 : mv, 0, 0, b.pet > 0 ? -.12 : !mv && shy ? Math.max(0, Math.sin(t * .4 + b.n)) * .14 : 0); }
    for (const k in herds) herds[k].end();
  }
  const crowdBy = closeBy(world.npcs, 5, null, 20), shown0 = v => !v.hidden;
  /* what E would do here: a neighbour */
  function prompt(pl) {
    const best = nearest(V, pl.x, pl.z, 2.5, shown0); return best && [S.folk[best.id]?.met ? `Talk to ${best.f.n}` : 'Talk', () => start(best)];
  }
  /* cats go where they like, so they come after everything else that could be done here */
  function cat(pl) {
    let b = null; for (const q of beasts) if ((q.k === 'cat' || q.k === 'cat2') && hyp(q.x - pl.x, q.z - pl.z) < 1.5) { b = q; break; } if (b && !(b.pet > 0)) return ['Pet the cat', () => { b.pet = 2.5; b.wait = 3; sparks.burst(b.x, world.groundY(b.x, b.z) + .9, b.z, 0xff8aa8, 14, 1.4, 1, .2, -1); sfx.get(); say({ x: b.x, z: b.z, s: .5 }, pickOf(['Mrrp.', 'Prrrrr.', '...', 'Mau.']), 2); }];
    return null;
  }
  function passer(pl) { if (S.intro === 2) return null; /* the introduction asks for a neighbour */ const n = nearest(crowdBy(pl), pl.x, pl.z, 1.5); return n && ['Say hello', () => { n.hold = 3.4; say(n, pickOf(Math.random() < .35 ? MOOD[sky.kind] : light(CROWD, sky)), 3.6); chirp(1); }]; }

  /* the player waves, dances, bows: whoever is near answers */
  function greet(pl, k) { let n = 0; for (const v of V) if (!v.hidden && hyp(v.x - pl.x, v.z - pl.z) < 7) { react(v, k, 2.4); v.ry = Math.atan2(pl.x - v.x, pl.z - v.z); const r = rec(v.id); if (r.met && r.wave !== sky.night) { r.wave = sky.night; add(v.id, 1); } n++; } for (const q of world.npcs) if (hyp(q.x - pl.x, q.z - pl.z) < 6) { q.em = k; q.emD = 1.8 + Math.random() * .6; q.emT = q.emD; q.hold = q.emD; if (n++ % 4 === 0) say(q, pickOf(REPLY[k] || REPLY.wave), 2.4); } api.onGreet?.(k); return n; }
  const REPLY = { wave: ['Evening!', 'Hello, hello.', 'Lovely night.'], bow: ['Oh! Good evening.', 'So polite.'], dance: ['Ha! Like this?', 'Show me that step.', 'My knees!'], cheer: ['Hooray!', 'What are we cheering?', 'Wooo!'], clap: ['Bravo!', 'Encore!'], laugh: ['Hahaha!', 'What? What is it?'] };

  /* ---- the people page, and the places page of the journal ---- */
  const face = id => portraits[id] ??= gfx.thumb([[by[id].geo, surf('solid', { nocut: true })]], 176, true).toDataURL();
  const page = found => {
    const met = IDS.filter(i => S.folk[i]?.met), rest = IDS.filter(i => !S.folk[i]?.met && FOLK[i]);
    const card = id => { const f = FOLK[id], r = S.folk[id], know = Object.entries(r.knows || {}).filter(([, l]) => l).map(([k, l]) => `${l === 2 ? 'loves' : 'likes'} ${ITEMS[k]}`).join(' '), ties = TIES.filter(([a, b]) => (a === id || b === id) && S.folk[a]?.met && S.folk[b]?.met).map(([a, b, , t]) => { const o = a === id ? b : a, x = t[mood(a, b)]; return x && `<span class="tie m${mood(a, b)}">${FOLK[o].n}: ${x}</span>`; }).filter(Boolean).join(''); return `<div class="row"><img class="face" alt="" src="${face(id)}"><div class="m">${f.n} ${heartsHtml(hearts(id))}<small>${f.job}${know ? `, ${know}` : ''}</small>${r.needAt ? `<small class="need">Waiting for ${f.need[1]} ${ITEMS[f.need[0]]}</small>` : ''}${ties}</div><button class="${found === id ? 'alt' : ''}" data-find="${id}">${found === id ? 'Showing' : 'Find'}</button></div>`; };
    return `${met.length ? met.map(card).join('') : '<p class="empty">Nobody yet. Walk up to somebody with a name above their head and say hello.</p>'}${rest.length ? `<h3>Not met yet</h3><div class="unmet">${rest.map(i => `<div class="row"><div class="face unk">?</div><div class="m">${FOLK[i].job}</div></div>`).join('')}</div>` : ''}`;
  };
  const places = () => { const row = s => { const k = S.seen.includes(s.id); return `<div class="row ${k ? '' : 'dim'}"><div class="m">${k ? s.n : 'Undiscovered'}<small>${k ? s.d : hint(s)}</small></div></div>`; }, [a, b] = [true, false].map(k => SPOTS.filter(s => S.seen.includes(s.id) === k)); return `${a.map(row).join('')}${b.length ? `<h3>Still to find</h3><div class="unmet">${b.map(row).join('')}</div>` : ''}`; };
  const hint = s => { const ns = s.z < -30 ? 'north' : s.z > 30 ? 'south' : '', ew = s.x < -20 ? 'west' : s.x > 20 ? 'east' : ''; return `Somewhere ${ns || ew ? 'to the ' + [ns, ew].filter(Boolean).join('-') : 'in the city'}`; };
  api = { scene, back, voices, get talking() { return !!cur && shown < line.length; }, ext: null, extNews: null, call: null, story: null, pin, busy: o => says.some(s => s.o === o), scripts, onGreet: null, V, by, follow(t, h) { tow = t; held = h; }, where: () => V.flatMap(v => v.hidden ? [9999, 0] : [Math.round(v.x * 5), Math.round(v.z * 5)]), react, greet, update, prompt, cat, passer, start, stop, choose, reveal, zone, page, places, face, reset, say, hearts, mood, tie, rec, beasts, get cur() { return cur; }, get opts() { return opts; }, move(d) { const el = $('topts'); if (!el?.children.length) return reveal(); sel = (sel + d + opts.length) % opts.length; [...el.children].forEach((b, i) => b.classList.toggle('sel', i === sel)); }, enter() { choose(sel); }, met: () => IDS.filter(i => S.folk[i]?.met).length };
  return api;
}

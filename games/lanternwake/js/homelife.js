/* Living in your own house: waking there, building the next stage with whoever comes to help, breakfast, the chest, the porch, the pantry, the guest and the lamp.
   What a stage is and what it needs is in homes.js; this file only makes it happen in the world. */
import * as THREE from 'three';
import { ic } from './icons.js';
import { hyp } from './mb.js';
import { surf } from './gfx.js';
import { SPOT, FOLK } from './folk.js';
import { WARES } from './wares.js';
import { CUSHION, siteGeo, bedsGeo, flyGeo, pieces, spotOf, sketch } from './homesite.js';
import { outfit, late } from './homeroom.js';
import { HOME_KEY, STAGES, LAST, FOODS, PANTRY, PARTS, homeOf, stage as stageOn, doorOf, rectAt, room, grow, site, bring, special, boon, gift } from './homes.js';

const $ = id => document.getElementById(id), HUE = { wood: 0x9a6a40, stone: 0xa8a298, coins: 0xffc84a, ember: 0xff7a30 };
/* what a neighbour says on your porch */
const PORCH = {
  haru: 'Your door hangs straight. I checked. Twice.', sumi: 'I can see the whole town from your gate. It looks so small, and so bright!', tome: 'You sit, dear. For once somebody else pours.', kaji: 'Water on three sides, and none of it under my feet. Strange. I could get used to it.', yuzu: 'Can this be my castle on odd days?', ren: 'Listen. Your roof hums a little when the wind turns. It is a good note.',
  ibo: 'A porch is a room that has not made up its mind. I like it very much.', mika: 'You have good soil. You could hide a whole pumpkin here.', toku: 'Quiet. Clear view of the road. I approve.', nori: 'I came to sell you something. I have forgotten what. More tea?', shio: 'You can see the lighthouse from your gate. I can see your gate from the lighthouse. I waved.', aoi: 'You left the light on. Was it for me?',
};
const SLEPT = ['I slept like a stone. A happy one.', 'Is it morning? Already? One more blanket.', 'You snore. Or it was the house.', 'I dreamt I lived here. Then I woke up here.'];

export function initHome(G) {
  const { S, W, world, gfx, player, people, sky, build, toast, banner, save, hud, sparks, sfx, openPanel, closePanel, ITEMS, COIN, give, costText, dogs } = G, { LAND } = W, H = S.home;
  const land = () => build.land, mine = () => !G.net.view, share = () => G.net.share, it = () => homeOf(land()), lv = () => stageOn(land()), eat = () => share().eatery(), night = () => sky.night;
  const fed = dish => H.dish === dish && H.ate === night();

  /* ---- where things are ---- */
  const at = { x: 0, z: 0, a: 0, fx: 0, fz: 1, sx: 1, sz: 0, on: false }, pos = { x: 0, z: 0 }; let side = 1;
  const out = (o, s, t = pos) => { t.x = at.x + at.fx * o + at.sx * s; t.z = at.z + at.fz * o + at.sz * s; return t; };
  function locate() {
    const h = it(); at.on = !!h; if (!h) return; const [x, z] = doorOf(h); at.x = LAND.x + x; at.z = LAND.z + z; at.a = (h[3] | 0) * Math.PI / 2; at.fx = Math.sin(at.a); at.fz = Math.cos(at.a); at.sx = Math.cos(at.a); at.sz = -Math.sin(at.a);
    const n = lv() + 1; if (n > LAST) return; const bad = s => { const q = spotOf(n, s), p = out(q.z, q.x), i = p.x - LAND.x, j = p.z - LAND.z; let c = i < 1.5 || j < 1 || i > LAND.w - 1.5 || j > LAND.d - 1 ? 9 : 0; for (const o of land().items) { const e = build.CAT[o[0]]; if (!e || e.home) continue; const [w, d] = o[3] % 2 ? [e.d, e.w] : [e.w, e.d]; if (i > o[1] - 1 && i < o[1] + w + 1 && j > o[2] - 1.5 && j < o[2] + d + 1.5) c++; } return c; }; side = bad(1) <= bad(-1) ? 1 : -1;
  }
  const step = (o = 1.3) => { locate(); if (!at.on) return null; const p = out(o, 0), q = world.snap(p.x, p.z) || [p.x, p.z]; return { x: q[0], z: q[1] }; };
  /* put the player on the front step, looking out or looking at the house */
  function stand(o, facing) { const p = step(o); if (!p) return; player.x = p.x; player.z = p.z; player.y = world.groundY(p.x, p.z); player.ry = player.face = facing ? at.a + Math.PI : at.a; player.go = 0; }

  /* ---- the building site and the dog beds: one mesh each, and only when you are near ---- */
  const mat = surf('solid', { nocut: true }), pile = new THREE.Mesh(new THREE.BufferGeometry(), mat), beds = new THREE.Mesh(new THREE.BufferGeometry(), mat); for (const m of [pile, beds]) { m.castShadow = m.receiveShadow = true; m.visible = false; world.scene.add(m); }
  let drawn = '', shown = null, plan = null;
  const put = (m, x, z, a) => { m.position.set(x, world.hAt(x, z), z); m.rotation.y = a; m.updateMatrixWorld(); };
  /* the ground at a spot x to the side and z in front of (ox, oz), measured from there */
  const lie = (ox, oz) => (x, z) => world.hAt(ox + at.sx * x + at.fx * z, oz + at.sz * x + at.fz * z) - world.hAt(ox, oz);
  function drawSite() {
    locate(); plan = mine() && at.on ? site(land()) : null; const q = plan && shown ? { ...plan, got: shown.got, k: shown.k } : plan, key = q ? `${q.st}|${pieces(q)}|${Math.round(q.k * 24)}|${side}|${at.x},${at.z},${at.a}` : ''; const st = at.on && mine() ? lv() : -1, bk = st >= 2 ? `${at.x},${at.z},${at.a}` : '';
    if (bk !== beds.key) { beds.key = bk; if (bk) { const p = out(.75, -STAGES[st].foot[0] / 2 + .8); beds.geometry.dispose(); beds.geometry = bedsGeo(lie(p.x, p.z)); put(beds, p.x, p.z, at.a); dogs.home?.(CUSHION.map(([x, z]) => [p.x + at.sx * x + at.fx * z, p.z + at.sz * x + at.fz * z]), at.a); } else dogs.home?.(null); }
    if (key !== drawn) { drawn = key; pile.geometry.dispose(); pile.geometry = q ? siteGeo(q, side, lie(at.x, at.z)) : new THREE.BufferGeometry(); if (q) put(pile, at.x, at.z, at.a); }
    if (at.on) { const n = Math.min(LAST, Math.max(1, st + 1)), b = spotOf(n, side), p = out(2.6, b.bx * .55); (SPOT.site ??= [0, 0])[0] = p.x; SPOT.site[1] = p.z; const c = out(1.5, side * 1.9); (SPOT.porch ??= [0, 0])[0] = c.x; SPOT.porch[1] = c.z; }
    const by = G.mode === 'surface' && hyp(player.x - at.x, player.z - at.z) < 62; pile.visible = by && !!drawn; beds.visible = by && !!bk;
  }
  const board = () => { if (!plan) return null; const b = spotOf(plan.st, side), p = out(b.bz + .7, b.bx); return [p.x, p.z]; };

  /* ---- carrying it in: every piece flies on its own and lands on the heap ---- */
  const fly = new THREE.InstancedMesh(flyGeo(), mat, 18), FM = new THREE.Matrix4(), FQ = new THREE.Quaternion(), FE = new THREE.Euler(), FV = new THREE.Vector3(), F1 = new THREE.Vector3(1, 1, 1), FC = new THREE.Color(); fly.frustumCulled = false; fly.visible = false; fly.setColorAt(0, FC); world.scene.add(fly); let air = [], after = null;
  function carry(took, was) {
    const list = Object.entries(took), n = 18 / Math.max(1, list.length) | 0; air = []; let t = 0; shown = { got: { ...was.got }, k: was.k };
    for (const [k, v] of list) { const c = Math.min(n, v); for (let i = 0; i < c; i++) { air.push({ k, v: v / c, t: -t, done: false, r: Math.random() * 6 }); t += .085; } } fly.count = air.length; air.forEach((a, i) => fly.setColorAt(i, FC.set(HUE[a.k]))); fly.instanceColor.needsUpdate = true; fly.visible = true;
  }
  function flying(dt) {
    if (!air.length || !plan) return; const p = spotOf(plan.st, side), g = out(p.z, p.x), gx = g.x, gz = g.z; let left = 0; const T = .55;
    air.forEach((a, i) => { a.t += dt; const u = Math.max(0, Math.min(1, a.t / T)); if (a.t >= T && !a.done) { a.done = true; shown.got[a.k] = Math.min(plan.need[a.k], (shown.got[a.k] || 0) + a.v); const ks = Object.keys(plan.need); shown.k = ks.reduce((s, k) => s + (shown.got[k] || 0) / plan.need[k], 0) / ks.length; a.k === 'coins' ? sfx.coin() : a.k === 'wood' ? sfx.chop() : a.k === 'stone' ? sfx.mine() : sfx.clink?.(1); sparks.burst(gx, world.hAt(gx, gz) + .8, gz, HUE[a.k], 5, 1.4, .4, .14, 4); }
      if (!a.done) left++; const vis = a.t > 0 && !a.done ? 1 : 0; FQ.setFromEuler(FE.set(a.r + u * 5, a.r, u * 3)); FM.compose(FV.set(player.x + (gx - player.x) * u, player.y + 1.1 + Math.sin(u * 3.14) * 1.9 - u * .4, player.z + (gz - player.z) * u), FQ, F1.setScalar(vis || .0001)); fly.setMatrixAt(i, FM); }); fly.instanceMatrix.needsUpdate = true;
    drawSite(); if (!left) { air = []; fly.visible = false; shown = null; drawSite(); after?.(); after = null; }
  }

  /* ---- who helps ---- */
  let crew = [], crewK = '', cheerT = 0, knock = 0;
  const met = () => people.V.filter(v => S.folk[v.id]?.met && v.id !== 'aoi').sort((a, b) => (S.folk[b.id].p || 0) - (S.folk[a.id].p || 0));
  function gather() { const on = mine() && at.on && (plan?.ready || cheerT > 0), k = on ? 'y' + night() : ''; if (k === crewK) return; crewK = k; crew = on ? met().slice(0, 4).map(v => v.id) : []; }
  const helping = () => !!plan?.ready && crew.length > 0;
  /* the neighbour who comes by tonight */
  const caller = () => { if (lv() < 2 || !mine() || plan?.ready || sky.hour < 5.4 || sky.hour > 8.2) return null; const m = met(); return m.length ? m[night() % Math.min(m.length, 6)].id : null; };
  let porch = null; const call0 = people.call, ext0 = people.ext, news0 = people.extNews;
  people.call = (v, p) => { const q = call0 ? call0(v, p) : p; if (q !== p || !SPOT.site) return q; if (crew.includes(v.id)) return 'site'; return porch === v.id && !news0?.(v) ? 'porch' : p; };
  function bond(id, n) { const r = people.rec(id), a = people.hearts(id); r.p = Math.min(50, (r.p || 0) + n); const b = people.hearts(id); if (b > a) toast(`${FOLK[id].n} is a closer friend now`); }
  people.ext = v => {
    const o = ext0?.(v) || [];
    if (porch === v.id && v.at === 'porch' && H.tea !== night()) o.push(['Pour some tea', () => { H.tea = night(); bond(v.id, 6); people.react(v, 'clap'); sfx.get(); save(); people.back(PORCH[v.id]); }]);
    if (crew.includes(v.id) && plan?.ready) o.push(['Thank you for helping', () => people.back(['Sleep. We will be quiet. Mostly quiet.', 'Go to bed. You carried it, we put it up. That is how it works.', 'Off with you. It is a surprise from here on.'][v.id.length % 3])]);
    if (v.id === 'shio' && lv() === LAST && !H.dark) o.push(['Did you count my lamp?', () => people.back('I saw it. There are two hundred and six, and there is yours. I do not count yours. Yours is for coming home by.')]);
    return o;
  };

  /* ---- the page ---- */
  const art = {}; const drawing = st => art[st] ??= sketch(gfx.thumb(world.models(STAGES[st].id), 340)).toDataURL();
  const missing = q => PARTS.filter(k => q.need[k] && q.got[k] < q.need[k]), bag = k => k === 'coins' ? S.coins : S.inv[k] || 0, icon = k => k === 'coins' ? COIN : ITEMS[k], name = k => k === 'coins' ? 'Coins' : WARES[k].n;
  const EARN = 'Sell at your stall, or cook for guests';
  function page(far) {
    locate(); const L = land(), q = site(L), st = lv(); if (!at.on) return openPanel('Your house', '<p>There is no room for a house on your land yet. Move something, so that four by four squares are free.</p>');
    if (!q) return openPanel('Your house', `<div class="hplan"><img alt="Drawing of your house" src="${drawing(st)}"><div><h3>${STAGES[st].n}</h3><p>It is finished. Everybody on the island knows which light is yours.</p></div></div>${dots(st)}`);
    const s = special(q.st, S, eat()), n = STAGES[q.st], ok = q.ok || s.ok, can = missing(q).some(k => bag(k) > 0), way = room(L, build.CAT, q.st), ready = q.full && ok;
    const row = k => { const v = Math.min(q.got[k], q.need[k]), done = v >= q.need[k], b = bag(k); return `<div class="need ${done ? 'ok' : ''}">${icon(k)}<div><b>${name(k)}</b><span>${v} of ${q.need[k]}</span><div class="xpbar"><i style="width:${v / q.need[k] * 100}%"></i></div><small>${done ? 'All there' : b ? `You carry ${b}` : k === 'coins' ? EARN : WARES[k].get}</small></div></div>`; };
    const act = ready ? ['sleep', 'Sleep until morning'] : far ? ['way', 'Show me the way'] : can ? ['bring', 'Bring what you carry'] : ['way', 'Show me what is missing'];
    openPanel('Your house', `<div class="hplan"><img alt="Drawing of ${n.a}" src="${drawing(q.st)}"><div><small class="k">Next</small><h3>${n.n}</h3><p><b>${n.opens[0]}.</b> ${n.opens[1]}</p></div></div>${dots(st)}
      <div class="needs">${PARTS.filter(k => q.need[k]).map(row).join('')}<div class="need ${ok ? 'ok' : ''}">${ic(s.i)}<div><b>${s.t}</b><span>${ok ? s.n : s.v} of ${s.n}</span><div class="xpbar"><i style="width:${(ok ? 1 : s.v / s.n) * 100}%"></i></div><small>${ok ? 'Done' : s.d}</small></div></div></div>
      ${ready && way ? '<p>Everything is here, and your neighbours are on their way. Sleep, and wake to a new house.</p>' : ''}${way ? '' : `<p>It needs ${n.foot[0]} by ${n.foot[1]} free squares. Move something out of the way first.</p>`}<button class="big" id="hgo" data-k="${way || !ready ? act[0] : 'build'}">${way || !ready ? act[1] : 'Build on your land'}</button>`, () => $('hgo').onclick = () => {
        const k = $('hgo').dataset.k; closePanel(); if (k === 'bring') carryIn(); else if (k === 'sleep') G.sleep(); else if (k === 'build') build.toggle(true); else { G.follow('home'); toast('The marker shows the way'); }
      });
  }
  const dots = st => `<p class="hdots"><span class="pips" role="img" aria-label="Stage ${st + 1} of ${STAGES.length}">${STAGES.map((_, i) => `<i class="${i <= st ? 'on' : ''}"></i>`).join('')}</span> Your ${STAGES[st].n.toLowerCase()} is the ${['first', 'second', 'third', 'fourth', 'fifth', 'last'][st]} of six</p>`;
  function carryIn() {
    const was = site(land()), took = bring(land(), S.pid, S, special(was.st, S, eat()).ok); if (!took) return; player.ry = Math.atan2(pile.position.x + at.sx * spotOf(was.st, side).x - player.x, pile.position.z + at.sz * spotOf(was.st, side).x - player.z); plan = site(land()); hud(); save();
    if (!Object.keys(took).length) return drawSite(); carry(took, was); after = () => { const q = site(land()); plan = q; if (q?.ready) allIn(); else if (q?.full) toast(`Everything is here. One thing is missing: ${special(q.st, S, eat()).t.toLowerCase()}`); hud(); };
  }
  function allIn() { gather(); banner('Everything is here'); toast(crew.length ? 'Your neighbours are coming to help. Sleep, and wake to a new house' : 'Sleep, and wake to a new house'); sfx.shrine(); for (let i = 0; i < 3; i++) sparks.burst(at.x, world.hAt(at.x, at.z) + 2 + i, at.z, 0xffd070, 24, 3, 1, .22, 1); }

  /* ---- night and morning ---- */
  let news = null, show = null; /* news: the page about a new house, shown once you have looked at it. show: the view while you look */
  /* close to the door first, then back and up until all of it is in the picture, with everybody who helped in front */
  const C = { yaw: 0, pitch: 0, d: 0, x: 0, y: 0, z: 0 }, ease = u => u * u * (3 - 2 * u);
  function cam() { const u = ease(Math.min(1, show.t / 4.4)), [w, d] = STAGES[show.st].foot, big = Math.max(w, d) + show.st * .55, tall = innerWidth < innerHeight ? 1.45 : 1; C.yaw = at.a + side * (.10 + .42 * u); C.pitch = .14 + .17 * u; C.d = (6.4 + (big * 1.5 + 6.6 - 6.4) * u) * tall; const p = out(.9 + (.5 - d * .12) * u, side * .6 * u); C.x = p.x; C.z = p.z; C.y = world.hAt(at.x, at.z) + 1.35 + (.35 + show.st * .36) * u; return C; }
  function reveal(st) { show = { t: 0, st }; document.body.classList.add('scenic'); stand(3.6, true); const p = out(4.4, side * 1.5); player.x = p.x; player.z = p.z; player.ry = player.face = Math.atan2(at.x - p.x, at.z - p.z); people.reset();
    crew.forEach((id, i) => { const v = people.by[id], q = out(3.5 + (i % 2) * .8, [-1.6, 3.2, -3.4, 4.7][i] * side), s = world.snap(q.x, q.z); if (!s) return; v.x = s[0]; v.z = s[1]; v.ry = Math.atan2(at.x - v.x, at.z - v.z) + (i % 2 ? .5 : -.5); });
    G.snap(); sfx.shrine(); }
  function shown_(dt) { const a = show.t; show.t += dt; const pass = s => a < s && show.t >= s; if (pass(.9)) for (const id of crew) people.react(people.by[id], ['cheer', 'clap', 'dance'][id.length % 3], 3.2); if (pass(1.2) || pass(2) || pass(2.9)) { for (const s of [-1, 1]) { const p = out(.6, s * STAGES[show.st].foot[0] * .5); sparks.burst(p.x, world.hAt(p.x, p.z) + 2.5, p.z, [0xffd070, 0xff8a50, 0xff9ab8][Math.random() * 3 | 0], 26, 3.4, 1.4, .2, 2); } sfx.clink?.(.5); } if (show.t > 6.4) { show = null; document.body.classList.remove('scenic'); const g = news?.g; news = null; if (g) tell(g); } }
  function raise() {
    const g = grow(land(), build.CAT); if (!g) return false; outfit(share().room('home' + g.st, HOME_KEY).data, g.st, g.st - 1); H.seen = g.st; shown = null; air = []; fly.visible = false; G.refresh(); if (g.st >= 3 && H.sent < night()) H.sent = night(); news = { t: 3.2, g }; cheerT = 90; crewK = ''; locate(); drawSite(); gather(); return true;
  }
  function tell(g) { const n = STAGES[g.st]; openPanel(g.st === LAST ? 'It is finished' : 'Good morning', `<div class="hplan"><img alt="" src="${drawing(g.st)}"><div><h3>${n.n}</h3><p><b>${n.opens[0]}.</b> ${n.opens[1]}</p></div></div>${dots(g.st)}${g.moved ? '<p class="dim">Your neighbours set a few of your things aside to make room.</p>' : g.shifted ? '<p class="dim">It stands a few steps over, where there was room.</p>' : ''}<button class="big" id="hin">Go inside</button>`, () => $('hin').onclick = () => { closePanel(); goIn(); }); }
  function goIn(then) { const h = it(); if (!h) return false; h[4] = HOME_KEY; G.inner.enter(h[0], HOME_KEY, 'Your house', null, null, then); return true; }
  /* beside the bed, with the window in front of you */
  function bedside() {
    const R = G.inner.room, P = G.inner.P, b = R.data.items.find(i => i[0] === 'mat' || i[0] === 'dbed'); if (!b) return; const r = b[3] % 2, w = r ? 2.5 : 2, d = r ? 2 : 2.5, cx = b[1] + w / 2 - R.w / 2, cz = b[2] + d / 2 - R.d / 2;
    for (const [x, z] of [[cx + w / 2 + .35, cz + .3], [cx, cz + d / 2 + .4], [cx - w / 2 - .35, cz], [cx, cz - d / 2 - .4]]) if (G.inner.free(x, z)) { P.x = x; P.z = z; P.yaw = Math.atan2(x * .4 - 0, z - R.d / 2) + .0; P.pitch = .04; return; }
  }
  /* sleeping until morning, anywhere on the island: you wake in your own bed. turn: moves the clock. False when there is no bed of your own to go to */
  function sleep(turn) {
    if (G.inner.room.on && G.inner.own) return false; if (G.net.view) G.net.seeLand(null); if (!it()) return false; const q = site(land());
    if (q?.ready && room(land(), build.CAT, q.st)) { G.swap(() => { G.leaveAll(); turn(); H.full = 0; raise(); reveal(q.st); banner(`Your ${STAGES[q.st].n.toLowerCase()}`); }); return true; }
    return goIn(() => { turn(); stand(1.3); G.warp(); bedside(); dawn(); });
  }
  /* everybody was in bed: true if a new house stands there this morning */
  function grown() { const q = mine() && it() && site(land()); if (!q?.ready || !room(land(), build.CAT, q.st) || (G.inner.room.on && G.inner.own)) return false; G.leaveAll(); H.full = 0; raise(); reveal(q.st); banner(`Your ${STAGES[q.st].n.toLowerCase()}`); return true; }
  const faint = () => { if (G.net.view) G.net.seeLand(null); return !!it() && goIn(() => { stand(1.3); G.warp(); bedside(); }); };
  /* once a day: the pantry sends its share to the kitchen */
  function dawn() { if (lv() < 3 || H.sent >= night()) return; H.sent = night(); const e = eat(); for (const k in PANTRY) e.stock[k] = (e.stock[k] || 0) + PANTRY[k]; toast(`Your pantry sent ${Object.entries(PANTRY).map(([k, v]) => `${v} ${ITEMS[k]}`).join(' ')} to your kitchen`); save(); }

  /* ---- things in the room ---- */
  const LABEL = { mat: 'Go to bed', dbed: 'Go to bed', keep: () => H.chest === night() ? 'Look into your chest' : 'Open the parcel in your chest', stove: () => H.ate === night() ? 'Warm your hands' : 'Cook breakfast', pantry: 'Look at the pantry', guest: 'Go to bed', ladder: () => H.dark ? 'Light the lamp in the tower' : 'Put the lamp out' };
  const label = (id, own) => { const l = LABEL[id]; return typeof l === 'function' ? l(own) : l; };
  const who = id => S.folk[id]?.met ? FOLK[id].n : `The ${FOLK[id].job.toLowerCase()}, whom you have not met`;
  function breakfast() {
    if (H.ate === night()) return toast(`${FOODS[H.dish]?.n || 'Breakfast'} this morning. ${FOODS[H.dish]?.d || ''}`);
    openPanel('Breakfast', `<p>One good dish in the morning helps you all day.</p>${Object.entries(FOODS).map(([k, f]) => { const ok = Object.entries(f.cost).every(([i, n]) => S.inv[i] >= n); return `<div class="row"><div class="i">${ic(f.i)}</div><div class="m">${f.n}<small>${f.d}</small><span class="cost">${costText(f.cost)}</span></div><button data-dish="${k}" ${ok ? '' : 'disabled'}>Cook</button></div>`; }).join('')}`, () => $('panelBox').querySelectorAll('[data-dish]').forEach(b => b.onclick = () => {
      const f = FOODS[b.dataset.dish]; closePanel(); for (const [i, n] of Object.entries(f.cost)) S.inv[i] -= n; H.ate = night(); H.dish = b.dataset.dish; S.hp = G.maxHp(); sfx.sizzle?.(1); setTimeout(() => sfx.get(), 700); toast(`${ic(f.i)} ${f.d}`); hud(); save(); }));
  }
  function parcel() {
    if (H.chest === night()) return toast('Nothing new until tomorrow morning'); H.chest = night(); const [id, g, note] = gift(night()); for (const [k, n] of Object.entries(g)) k === 'coins' ? (S.coins += n) : (S.inv[k] += n); sfx.get(); hud(); save();
    openPanel('A parcel', `<div class="row"><img class="face" alt="" src="${people.face(id)}"><div class="m">${who(id)}<small>“${note}”</small></div></div><p class="cost">${Object.entries(g).map(([k, n]) => `<span class="nb">${k === 'coins' ? COIN : ITEMS[k]} +${n}</span>`).join('  ')}</p><button class="big" id="hok">Thank you</button>`, () => $('hok').onclick = closePanel);
  }
  function use(id, own) {
    if (id === 'mat' || id === 'dbed' || id === 'guest') return G.rest(); if (own) return toast('Better not touch it without asking');
    if (id === 'stove') return H.ate === night() ? (S.hp = Math.min(G.maxHp(), S.hp + 20), hud(), toast('Warm all the way through')) : breakfast(); if (id === 'keep') return parcel();
    if (id === 'pantry') return toast(`Every morning it sends ${Object.entries(PANTRY).map(([k, v]) => `${v} ${ITEMS[k]}`).join(' ')} to your kitchen`);
    if (id === 'ladder') { H.dark = !H.dark; sfx[H.dark ? 'snuff' : 'wick']?.(); toast(H.dark ? 'The tower is dark. The house feels smaller' : 'It burns. They can see you from the harbour'); save(); hud(); }
  }
  /* a friend who stayed the night sits at your table in the morning */
  function entered(own) {
    if (own || lv() < 4 || sky.hour > 2.4 || !G.inner.seats.length) return; const m = met().filter(v => people.hearts(v.id) >= 3); if (!m.length) return; const v = m[night() % m.length], s = G.inner.seats[0]; G.inner.guests.push({ geo: v.geo, x: s.x, z: s.z, ry: s.ry, s, st: 'home', t: 0, ph: 1, mv: 0, sz: .96, dye: null, says: () => { if (H.room !== night()) { H.room = night(); bond(v.id, 4); save(); } return SLEPT[night() % SLEPT.length]; } }); s.who = G.inner.guests.at(-1);
  }
  /* what to do in here, in one line */
  const status = () => { const d = night(); return H.chest !== d ? 'Somebody left a parcel in your chest.' : lv() >= 1 && H.ate !== d && sky.hour < 6 ? 'Cook breakfast at the hearth. It helps you all day.' : ''; };

  /* ---- the lamp in the tower: one soft light that is drawn over any distance ---- */
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { k: { value: 0 }, t: { value: 0 } }, vertexShader: 'varying vec2 u; void main(){ u=position.xy; vec4 p=modelViewMatrix*vec4(0.,0.,0.,1.); float d=length(p.xyz); p.xyz*=min(1.,205./d); d=min(d,205.); p.xyz-=normalize(p.xyz)*1.4; p.xy+=position.xy*max(3.4,d*.075); gl_Position=projectionMatrix*p; }', fragmentShader: 'varying vec2 u; uniform float k,t; void main(){ float r=length(u); if(r>1.) discard; float a=pow(1.-r,3.2)*.55+exp(-r*r*140.)*2.2+pow(max(0.,1.-abs(u.y)*22.),2.)*pow(1.-abs(u.x),3.)*.34+pow(max(0.,1.-abs(u.x)*26.),2.)*pow(1.-abs(u.y),3.)*.22; gl_FragColor=vec4(vec3(1.,.62,.26)*a*k*(.95+.05*sin(t*2.3)),1.); }' })); glow.frustumCulled = false; glow.visible = false; glow.renderOrder = 5; world.scene.add(glow);
  function lamp(t) { const on = at.on && mine() && lv() === LAST && !H.dark ? Math.max(0, 1 - sky.day * 1.6) : 0; glow.visible = on > .02; if (!glow.visible) return; const l = world.models('home5')[0][0].userData.lamp || [0, 8.5, -1.4], [w, d] = STAGES[LAST].foot, h = it(), cx = LAND.x + h[1] + (h[3] % 2 ? d : w) / 2, cz = LAND.z + h[2] + (h[3] % 2 ? w : d) / 2; glow.position.set(cx + at.sx * l[0] + at.fx * l[2], world.hAt(cx, cz) + l[1], cz + at.sz * l[0] + at.fz * l[2]); glow.material.uniforms.k.value = on; glow.material.uniforms.t.value = t; }

  /* ---- every moment ---- */
  let slow = 0, was = -9, clock = 0;
  function tick(dt, live) {
    clock += dt; if (air.length) flying(dt); if (cheerT > 0) cheerT -= dt; if (show) return shown_(dt); if (news && live && G.mode === 'surface' && !G.busy() && (news.t -= dt) < 0) { const g = news.g; news = null; tell(g); }
    if (helping() && G.mode === 'surface' && (knock -= dt) < 0) { knock = .32 + Math.random() * .5; const d = hyp(player.x - at.x, player.z - at.z); if (d < 34) { const p = spotOf(plan.st, side), q = out(-Math.random() * 1.2, p.x * (Math.random() * 1.7 - .85)); if (crew.some(id => people.by[id].at === 'site' && !people.by[id].route)) { sparks.burst(q.x, world.hAt(q.x, q.z) + .8 + Math.random() * 2, q.z, 0xffc070, 4, 1.6, .4, .12, 5); if (d < 22) sfx.clink?.(.9 - d / 26); } } }
    if ((slow -= dt) > 0) return; slow = .35; if (!air.length) drawSite(); porch = caller(); lamp(clock); const n = lv();
    if (n !== was) { if (was >= 0 && n > was && n > H.seen && mine() && H.seen >= 0) { news = { t: 1.5, g: { st: n, moved: 0 } }; outfit(share().room('home' + n, HOME_KEY).data, n, was); } was = n; if (n > H.seen || H.seen < 0) { H.seen = n; } }
    if (plan && !plan.ok && special(plan.st, S, eat()).ok && plan.full) { bring(land(), S.pid, { coins: 0, inv: {} }, true); plan = site(land()); if (plan?.ready) allIn(); save(); }
    gather(); if (live && G.mode === 'surface') dawn();
    /* nobody has to go to bed for it: a night spent on the road is a night too */
    if (plan?.ready) { if (!H.full) H.full = night(); else if (night() > H.full && live && !G.busy() && room(land(), build.CAT, plan.st)) { H.full = 0; const near = G.mode === 'inside' ? G.inner.room.key === String(HOME_KEY) && !G.inner.own : G.mode === 'surface' && hyp(player.x - at.x, player.z - at.z) < 60; const st = plan.st; if (near) G.swap(() => { G.leaveAll(); raise(); reveal(st); banner(`Your ${STAGES[st].n.toLowerCase()}`); }); else { raise(); news = null; toast(`${ic('home')} Your ${STAGES[st].n.toLowerCase()} is finished. Go and see it`); } } } else H.full = 0;
  }
  function prompt() {
    if (!mine() || !plan) return null; if (air.length) return ['Carrying it in', () => {}]; const b = board(); if (!b || hyp(player.x - b[0], player.z - b[1]) > 1.9) return null; const q = plan, can = missing(q).some(k => bag(k) > 0);
    return [q.ready ? 'Sleep, and wake to your new house' : can ? `Build your ${STAGES[q.st].n.toLowerCase()}` : `Look at the plan of your ${STAGES[q.st].n.toLowerCase()}`, () => q.ready ? G.sleep() : page(false)];
  }
  /* what the key could be about: the door and the board */
  const pips = near => { if (!at.on || G.mode !== 'surface') return; const p = out(.1, 0); near(p.x, p.z, 1.7); if (plan) { const b = board(); near(b[0], b[1], 1.6); } };
  /* one next step, in words, and where it is */
  function quest() {
    if (!at.on || !mine()) return at.on ? null : ['Room for a house', 'Your land is full. Move something, so that four by four squares are free.']; const q = plan; if (!q) return null; const n = STAGES[q.st].n, s = special(q.st, S, eat()), miss = missing(q); if (q.ready) return ['Sleep on it', `Everything for your ${n.toLowerCase()} is here. Sleep, and wake to a new house.`];
    const want = miss.filter(k => bag(k) < q.need[k] - q.got[k]); if (miss.length) return [n, want.length ? `Bring ${costText(Object.fromEntries(miss.map(k => [k, q.need[k] - q.got[k]])))} to the board by your door.` : 'You carry everything it needs. Take it to the board by your door.']; return [n, `${s.t} (${s.v}/${s.n}). ${s.d}`];
  }
  const near = (l, ok) => { let b = null, bd = 1e9; for (const o of l) { if (!ok(o)) continue; const d = hyp(o.x - player.x, o.z - player.z); if (d < bd) { bd = d; b = o; } } return b && [b.x, b.z]; };
  function goal() {
    const q = plan; if (!at.on) return [LAND.x - 1.5, LAND.z + 11]; if (!q) return null; if (q.ready) return board(); const miss = missing(q), want = miss.find(k => bag(k) < q.need[k] - q.got[k]);
    if (miss.length) { if (!want || miss.some(k => bag(k) >= q.need[k] - q.got[k]) && hyp(player.x - at.x, player.z - at.z) < 30) return board(); if (want === 'coins') return G.sell?.() || [W.STALLS[0].x, W.STALLS[0].z + 1.4, 3.4]; if (want === 'ember') return [W.CAVE.x, W.CAVE.z, 3.6]; return near(world.nodes, n => !n.until && n.type === want); }
    const s = special(q.st, S, eat()); return s.go === 'hall' ? [G.HALL.x, G.HALL.z, 3.4] : s.go === 'shrine' ? (() => { const h = W.SHRINES[S.lit.indexOf(false)]; return h && [h.x, h.z, 4]; })() : near(people.V, v => !v.hidden && (q.st === 1 ? !S.folk[v.id]?.met : people.hearts(v.id) < 4 && S.folk[v.id]?.met));
  }
  locate(); if (at.on) { const r = share().room('home' + lv(), HOME_KEY).data; outfit(r, lv()); if (!H.hung && mine()) { late(r, lv()); H.hung = 1; } } was = lv(); if (H.seen < 0) H.seen = was; drawSite();
  /* a world from before there were houses is told once */
  const hello = () => { if (H.told) return; H.told = 1; if (!G.fresh && at.on) setTimeout(() => { if (!G.busy()) toast(`${ic('home')} There is a small house of your own on your land now. You wake there from today`); }, 5200); save(); };
  const start = () => { if (G.fresh && S.intro < 3) return 'This is your land'; hello(); return S.landAt || !at.on || hyp(player.x - at.x, player.z - at.z) > 30 ? 'Lantern City' : 'Home'; };
  return { start, tick, prompt, pips, quest, goal, page, sleep, dawn, grown, faint, use, label, entered, status, fed, stand, raise, carryIn, goIn, bedside, step, at, get plan() { return plan; }, get stage() { return lv(); }, get crew() { return crew; }, get porch() { return porch; }, get flying() { return air.length > 0; }, get news() { return news; }, get show() { return show; }, cam, glow, pile, beds };
}

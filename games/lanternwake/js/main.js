/* Game rules, input, HUD and the frame loop. */
import './keys.js';
import { over } from './eaves.js';
import * as THREE from 'three';
import { easeCells } from './step.js';
import { initRamble } from './ramble.js';
import { makeBody, measureTops } from './weight.js';
import { makeLitter, LEAF, DROP, CLOD } from './litter.js';
import { initToys } from './toys.js';
import { makeBend } from './bend.js';
import { makeLabor, makeNudge } from './labor.js';
import { guide } from './guide.js';
import { initAngling } from './angling.js';
import { caveLod, pacer, steady, detailK, LEVELS, inOrder } from './speed.js';
import { Gfx, U, Q, surf } from './gfx.js';
import * as W from './world.js';
import { LOOK } from './homestead.js';
import { buildLevel } from './cave.js';
import { Crowd, emote, EMOTES, swingTurn, busy } from './chars.js';
import { Batcher, hyp } from './mb.js';
import { freshLook, mendLook, wardrobe, heroGeo } from './look.js';
import { armed, armN, mendArms, ROD } from './arms.js'; import { heldAt } from './rig.js'; import { SHIFT } from './cast.js'; import { GRIP } from './body.js';
import { initArmory } from './armory.js';
import { Motes, Sparks } from './fx.js';
import { ic, I } from './icons.js';
import { initBuild, freshLand, homes } from './land.js';
import { initPeople, freshFolk } from './people.js';
import { Sky, WEATHER, NIGHT, morning } from './sky.js';
import { restRows, SUN } from './day.js';
import { SPOTS } from './spots.js';
import { closeBy, nearest } from './near.js';
import * as audio from './audio.js';
import { initEarshot, mendVol } from './earshot.js';
import { freshHome, mendHome, boon, honour } from './homes.js';
import { onMeadow } from './ground.js';
import { resown } from './lands.js';
import { initHome } from './homelife.js';
import { initBed } from './bed.js';
import { initInside, freshEat, HALL, freshRoom } from './inside.js';
import { initNet } from './net.js';
import { Decals, D } from './decals.js';
import { initFight } from './fight.js';
import { initEggs, freshEggs, mendEggs, KINDS } from './eggs.js';
import { initDogs } from './dogs.js';
import { initTale, darkness } from './tale.js';
import { initEerie } from './eerie.js';
import { initEvening } from './evening.js';
import { initVault } from './vault.js';
import { initTrades } from './trades.js';
import { initNight, freshPlay, giftHp, gifted } from './night.js';
import { initFest } from './fest.js';
import { initOdd } from './odd.js';
import { initTrip } from './trip.js';
import { open as openSave, keeper } from './save.js';
import { RUN } from './feel.js';
import { initMap } from './map.js';
import { initTravel, mendTravel } from './travel.js';
import { FAR_AIR } from './farmood.js';
import { mendLand } from './land.js';
import { initShops, freshShop, mendShops, owns, glow } from './shops.js';
import { initGloam, kindOf, depthOf } from './gloam.js';
import { initLairs } from './lairs.js';
import { LAIRS, lairOf, mendLairs, spoil } from './lairdata.js';
import { initWitch, mendWitch } from './witch.js'; import { initMourning } from './mourning.js';
import { RK, nameOf } from './rare.js';
import './type.js';
import { TOOL_OF } from './wares.js';
import { initHud } from './hud.js';
import { initBook, TABS } from './book.js';
import { initPages } from './pages.js';
import { initQuests } from './quests.js';
import { mendCook } from './cookery.js';
import { initCookbook } from './cookbook.js';
import { initFirst } from './first.js'; import { initApron } from './apron.js';
import { initTitle } from './title.js';
import { initPad } from './pad.js';
import { work, rush } from './ahead.js';
const { startAudio, setMuted, setCave, sfx } = audio;

const $ = id => document.getElementById(id);
const ITEMS = Object.fromEntries(['wood', 'stone', 'herb', 'rice', 'fish', 'ember', 'lantern', ...RK, 'flour', 'eggs', 'persimmon'].map(k => [k, ic(k)]));
const COIN = ic('coin');
const UP = {
  axe: { e: ic('axe'), n: 'Axe', d: 'More wood per chop', mat: 'wood' },
  pick: { e: ic('pick'), n: 'Pickaxe', d: 'More stone and ember', mat: 'stone' },
  rod: { e: ic('rod'), n: 'Fishing rod', d: 'Faster bites, longer window', mat: 'wood' },
  staff: { e: ic('staff'), n: 'Weapons', d: 'All of them hit harder and reach further', mat: 'ember' },
  light: { e: ic('lantern'), n: 'Lantern flame', d: 'See further in the Hollow', mat: 'ember' },
  boots: { e: ic('boots'), n: 'Boots', d: 'Walk faster', mat: 'herb' },
  heart: { e: ic('heart'), n: 'Spirit heart', d: '+25 max health', mat: 'rice' },
};
const fresh = () => ({ coins: 0, inv: Object.fromEntries(Object.keys(ITEMS).map(k => [k, 0])), up: Object.fromEntries(Object.keys(UP).map(k => [k, 0])), lit: [false, false, false, false, false], stalls: 1, deepest: 0, checkpoint: 1, served: 0, kills: 0, hp: 100, time: 452, /* everybody arrives at dusk */ land: freshLand(), look: freshLook(), eat: freshEat(), rooms: {}, roomN: 0, home: freshHome(), eggs: freshEggs(), trade: {}, shop: freshShop(), ...freshPlay(), ...freshFolk() });

const data = await openSave();
const S = Object.assign(fresh(), data || {}); S.begun = data ? data.begun ?? 1 : 0; /* 0 until the first step in to this world: a look may be kept before that */
mendLand(S); mendTravel(S, !!data && Array.isArray(data.seen));
/* once, for worlds in which the land still lay beside the town: whoever stood there, or where the bay has a shore now, wakes at home */
if (data && !S.bay) { honour(S.land); const [x, z] = Array.isArray(S.where) ? S.where : [0, 0]; if (onMeadow(+x, +z, 2) || resown(+x, +z) && z > 94) S.where = null; } S.bay = 1;
S.inv = Object.assign(fresh().inv, S.inv); S.up = Object.assign(fresh().up, S.up); S.look = mendLook(Object.assign(freshLook(), S.look)); S.eat = mendCook(Object.assign(freshEat(), { stars: null, tools: null, made: null, fed: null, board: null }, S.eat)); if (!S.eat.room || !Array.isArray(S.eat.room.items)) S.eat.room = freshEat().room; S.vol = mendVol(S.vol); audio.setVolume(S.vol); mendEggs(S); mendWitch(S); mendArms(S); mendShops(S); mendLairs(S); S.trade = Object.assign({}, S.trade); S.spook ??= true; S.cam = Object.assign({ speed: 1, follow: false, flip: false, dist: 10.5 }, S.cam);
S.from = +S.at || 0; /* when the loaded copy was made */
mendHome(S);
const keep = keeper(S, {
  before: s => { if (mode === 'surface' && !travelling && started) s.where = [+player.x.toFixed(1), +player.z.toFixed(1)]; },
  found: (w, yes, no) => { const ask = () => { openPanel('A newer world was found', `<p>${w.name || 'Your world'}, day ${w.night}, ${w.coins} coins, level ${w.lv}. It was saved with your account.</p><button class="big" id="wyes">Play that one</button> <button id="wno">Stay in this one</button>`, () => { $('wyes').onclick = yes; $('wno').onclick = () => { no(); closePanel(); }; }); }; if (started) ask(); else pending = ask; },
});
let started = false, pending = null; const save = now => keep.save(now);
const maxHp = () => 100 + S.up.heart * 25 + ((S.lv || 1) - 1) * 5 + giftHp(S) + (spoil(S, 'forest') ? 20 : 0) + (boon(S, dayNo(), 'porridge') ? 25 : 0), dayNo = () => Math.floor(S.time / NIGHT) + 1;
S.hp = Math.min(maxHp(), S.hp || maxHp());

/* ---------- renderer ---------- */
const coarse = matchMedia('(pointer:coarse)').matches;
document.body.classList.toggle('touch', coarse);
const gfx = new Gfx($('c')), camera = gfx.cam; gfx.r.setOpaqueSort(inOrder);
let pr = 1; const pace = pacer(l => { gfx.level(l); detailK.v = l.near; detailK.grass = l.grass; resize(); gfx.fresh = true; }, coarse ? 2 : 1), even = steady(); gfx.level(pace.level); detailK.v = pace.level.near; detailK.grass = pace.level.grass; gfx.slim();
/* the town as it stands: yours, plus what friends who are here have lit and built */
let townNow = { stalls: S.stalls, lit: S.lit };
const litNow = () => [...W.SHRINES.flatMap((s, n) => { if (!townNow.lit[n]) return []; const c = new THREE.Color(s.color); return [{ x: s.x, y: 2.6, z: s.z, c: [c.r, c.g, c.b], i: 9, r: 17, free: true }]; }),
  ...W.STALLS.slice(0, townNow.stalls).flatMap(s => [{ x: s.x, y: 2.2, z: s.z + .7, c: [1, .5, .17], i: 3.2, r: 8.5, free: true }])];
const world = W.buildWorld(gfx, () => [...litNow(), ...darkness]);
const motes = new Motes(), sparks = new Sparks();
world.scene.add(motes.m, sparks.m);
const sky = new Sky(world, S, audio);
let inner = null;
function resize() {
  const w = innerWidth, h = innerHeight;
  pr = Q.scale * Math.min(devicePixelRatio, coarse ? 1.1 : 1.6, Math.sqrt(pace.level.mp * 1e6 / (w * h))); camera.fov = w < h ? 60 : 44; detailK.lens = Math.min(1, .2586 / Math.tan(camera.fov * Math.PI / 360)); detailK.far = .55 + .45 * detailK.lens; gfx.resize(w, h, pr, coarse ? pr : Math.min(devicePixelRatio, Math.sqrt(4.6e6 / (w * h))));  inner?.resize();
  motes.u.uPx.value = sparks.u.uPx.value = gfx.H / 2 / Math.tan(camera.fov * Math.PI / 360);
}
addEventListener('resize', resize); resize();

/* ---------- player ---------- */
const player = { x: W.SPAWN.x, z: W.SPAWN.z, y: 1, ry: Math.PI, face: Math.PI, swing: 0, cool: 0, dash: 0, dashCool: 0, inv: 0, step: 0, go: 0 };
const hero = new Crowd(armed(S.look, S.arm), 1), HP = {};
const decals = new Decals(), slash = decals.m;
world.scene.add(hero.m, slash); hero.full = 26;

/* ---------- market ---------- */
const spirits = [], spiritLooks = W.spiritCrowds(world.scene);
world.setStalls(S.stalls);
let spiritT = 2, spiritN = 0, spiritId = Math.random() * 1e6 | 0; const GOODN = Object.keys(W.GOODS), gone = new Set();
function updateMarket(dt) {
  const lead = net.mayor(); if (lead) followMarket(lead.q); else if ((spiritT -= dt) < 0) {
    spiritT = 5 + Math.random() * 5;
    const free = [...Array(townNow.stalls).keys()].filter(i => !spirits.some(s => s.stall === i && s.state !== 'leave'));
    if (free.length) {
      const stall = free[Math.random() * free.length | 0];
      const pool = first.wants(S.deepest || S.inv.lantern ? ['rice', 'herb', 'fish', 'lantern'] : ['rice', 'herb', 'fish']);
      spirits.push({ id: ++spiritId, stall, good: pool[Math.random() * pool.length | 0], look: spiritN++ % spiritLooks.length, x: W.STALLS[stall].x, z: 23, ry: Math.PI, ph: 0, go: 0, state: 'come', patience: 90 });
    }
  }
  for (let i = spirits.length - 1; i >= 0; i--) {
    const s = spirits[i], goal = s.state === 'leave' ? 24 : W.STALLS[s.stall].z + .8, dz = goal - s.z;
    s.go = 0;
    if (Math.abs(dz) > .1) { s.z += Math.sign(dz) * Math.min(Math.abs(dz), 2.4 * dt); s.ry = dz > 0 ? 0 : Math.PI; s.go = 1; s.ph += dt * 11; }
    else if (s.state === 'come') { s.state = 'wait'; s.bub = document.createElement('div'); s.bub.className = 'bub'; s.bub.innerHTML = I[s.good]; $('bubs').append(s.bub); }
    else if (s.state === 'leave') { spirits.splice(i, 1); continue; }
    if (s.state === 'wait' && !lead && (s.patience -= dt) < 0) dismiss(s);
  }
}
/* the same customers for everyone: one player's game sends them, the rest walk them */
const market = () => spirits.map(s => [s.id, s.stall, GOODN.indexOf(s.good), s.look, ['come', 'wait', 'leave'].indexOf(s.state)]);
function followMarket(rows) {
  if (!rows) return; const ids = new Set();
  for (const r of rows) { if (!Array.isArray(r) || !r.every(Number.isInteger)) continue; const [id, stall, g, look, st] = r; if (!W.STALLS[stall] || !GOODN[g] || !spiritLooks[look]) continue; ids.add(id); const s = spirits.find(q => q.id === id); if (s) { if (st === 2 && s.state !== 'leave') dismiss(s); } else if (st < 2 && !gone.has(id)) { gone.add(id); if (gone.size > 60) gone.delete(gone.values().next().value); spirits.push({ id, stall, good: GOODN[g], look, x: W.STALLS[stall].x, z: st ? W.STALLS[stall].z + .8 : 23, ry: Math.PI, ph: 0, go: 0, state: 'come', patience: 60 }); } }
  for (const s of spirits) if (!ids.has(s.id) && s.state !== 'leave') dismiss(s);
}
const pv = new THREE.Vector3();
function drawSpirits() {
  spiritLooks.forEach(c => c.begin());
  for (const s of spirits) {
    if (fest?.hides(s)) { if (s.bub) s.bub.style.display = 'none'; continue; }
    const y = world.groundY(s.x, s.z) + (s.look === 2 ? .15 + Math.sin(clock * 2.4) * .1 : 0);
    spiritLooks[s.look].put(s.x, y, s.z, s.ry, 1.12, s.ph, s.go, s.go ? 0 : Math.sin(clock * 2 + s.stall) * .2);
    if (s.bub) { pv.set(s.x, y + 2.35, s.z).project(camera); s.bub.style.transform = `translate(${(pv.x * .5 + .5) * innerWidth}px,${(.5 - pv.y * .5) * innerHeight}px) translate(-50%,-100%)`; s.bub.style.display = mode === 'surface' && !people.cur && !rest && pv.z < 1 && hyp(s.x - player.x, s.z - player.z) < 30 && Math.abs(pv.x) < 1.1 && Math.abs(pv.y) < 1.1 ? '' : 'none'; }
  }
  fest?.cast(spiritLooks, clock);
  spiritLooks.forEach(c => c.end());
}
function dismiss(s) { s.state = 'leave'; s.bub?.remove(); s.bub = null; }

/* ---------- UI ---------- */
/* what lies over the world is in hud.js, the book in book.js and pages.js, the list of things to do in quests.js, the first minutes in first.js */
function toast(msg) { ui.toast(msg); }
function banner(msg) { ui.banner(msg); }
function give(item, n) { S.inv[item] += n; toast(`${ITEMS[item]} +${n} ${nameOf(item)}`); sfx.get(); hud(); save(); }
const has = cost => Object.entries(cost).every(([k, v]) => (k === 'coins' ? S.coins : S.inv[k]) >= v);
const pay = cost => { for (const [k, v] of Object.entries(cost)) k === 'coins' ? S.coins -= v : S.inv[k] -= v; };
const costText = cost => Object.entries(cost).map(([k, v]) => `<span class="nb${(k === 'coins' ? S.coins : S.inv[k]) < v ? ' lack' : ''}">${v} ${k === 'coins' ? COIN : ITEMS[k]}</span>`).join('  ');

let questHtml = '', questT = 0;
function hud() {
  if ($('coins').textContent !== String(S.coins)) $('coins').textContent = S.coins; ui.bar();
  const hpw = Math.max(0, S.hp / maxHp() * 100) + '%'; if ($('hpfill').style.width !== hpw) $('hpfill').style.width = $('hpghost').style.width = hpw;
  document.body.classList.toggle('hurt', S.hp < maxHp() - .5);
  const lit = S.lit.filter(Boolean).length;
  let q, here = null;
  if (level?.lair) here = lairs.quest(); else if (level?.wild) here = gloam.quest();
  else if (mode === 'cave') here = [`Floor ${level.depth}: ${level.theme.name}`, level.boss && level.zombies.some(z => z.type === 'king') ? 'Defeat the Hollow King to open the way down.' : (level.mod ? level.mod.d : 'Find the green stairs to go deeper.') + trip.line()];
  else if (mode === 'inside') here = inner.status();
  if (S.served < 3 && !net.share.eatery().nights) q = ['Open for business', `Serve spirits at your stall in the city square (${S.served}/3). The bubble shows what each one would like.`];
  else if (!Object.keys(S.eggs.got).length) q = ['Something in the leaves', 'There is a nest in the woods west of the city. The marker shows the way.'];
  else if (S.eggs.bag.length && !S.eggs.fire && !Object.keys(S.eggs.pals).length) q = ['Keep it warm', 'Bring the egg to the blue hearth in the city square.'];
  else if (!net.share.eatery().nights) q = ['A kitchen of your own', `The long hall on the north side of the square is yours to run. Go inside, cook, and open the doors.`];
  else if (people.met() < 3) q = ['Meet the neighbours', `Say hello to three people with a name above their head (${people.met()}/3).`];
  else if (tale.quest()) q = tale.quest();
  else if (homely.stage < 1 && homely.quest()) q = ['A place of your own', homely.quest()[1]];
  else if (lit < 5) { const i = S.lit.indexOf(false), s = W.SHRINES[i]; q = [`Relight the shrines ${lit}/5`, `${s.name}: bring ${costText(s.cost)}`]; }
  else if (S.deepest < 10) q = ['Into the dark', `The island glows again. Reach floor 10 of the Hollow (best: ${S.deepest}).`];
  else if (S.seen.length < SPOTS.length) q = ['See everything', `Find the quiet places of the land (${S.seen.length}/${SPOTS.length}). Hints are in your journal.`];
  else q = ['Keeper of the island', `Deepest floor ${S.deepest}. Spirits served ${S.served}.`];
  q = quests.pick({ main: q, first: first.quest(), here, kitchen: cookbook.quest(), story: tale.now(), nettle: mode !== 'inside' && (!level || level.wild) && !(level && [1, 2, 4, 5, 6].includes(S.witch.at)) && witch.quest(), morning: mode !== 'cave' && mourn.quest(), urgent: mode !== 'cave' && mourn.urgent }); night?.news(); $('quest').classList.toggle('first', !!first.quest());
  if (q[0] + q[1] !== questHtml) { if (q[0] !== $('qt').textContent) { questT = performance.now() + (coarse && innerWidth < innerHeight ? 6000 : 14000); $('qi').innerHTML = quests.icon(); $('qi').classList.toggle('pic', !!quests.now?.pic); } questHtml = q[0] + q[1]; $('qt').textContent = q[0]; $('qd').innerHTML = q[1]; } $('quest').classList.toggle('open', (first.on && !(coarse && innerWidth < innerHeight)) || (mode === 'inside' && !coarse) || performance.now() < questT);
  if ($('dayn').textContent !== `Day ${sky.night}`) $('dayn').textContent = `Day ${sky.night}`;
  const m = 480 + (S.time % NIGHT) * 1.5, hh = Math.floor(m / 60) % 24; const ck = `${String(hh).padStart(2, '0')}:${String(Math.floor(m % 60 / 10) * 10).padStart(2, '0')}`; if ($('clock').textContent !== ck) $('clock').textContent = ck; if ($('day').dataset.k !== sky.kind + sky.dark) { $('day').dataset.k = sky.kind + sky.dark; $('day').innerHTML = sky.kind === 'clear' && !sky.dark ? `<i class="ic">${SUN}</i>` : ic('w_' + sky.kind); $('day').title = WEATHER[sky.kind].n; }
}

let paused = true, eggs = null;
let night = null, fest = null, odd = null;
const weight = makeBody({ player, W: () => mode === 'cave' ? level : world, sfx, on: { snow: () => mode === 'surface' && sky.p.snow > .45, jump: s => took(s), land: (k, s) => landed(k, s), splash: k => splashed(k) } }), feel = weight.feel;
const trip = initTrip({ S, sfx, sparks, COIN: ic('coin'), toast: t => toast(t), say: (...a) => fight.say(...a), hud: () => hud(), save: () => save(), maxHp: () => maxHp(), get level() { return level; }, get player() { return player; }, decals: (...a) => decals.play(...a) });
const trades = initTrades({ S, toast, banner, sfx, save });
trades.on = (k, sub) => night?.did(sub || k);
function openPanel(title, html, wire) { book.open(title, html, wire); }
function closePanel() { book.close(); }
const ui = initHud({ S, ITEMS, camera, world, player, sfx, W, SPOTS, spirits, maxHp, toastless: false, goal: () => quests.goal(), say: (...a) => fight.say(...a), hud: () => hud(), save: () => save(), get mode() { return mode; }, get level() { return level; }, get inner() { return inner; }, rearm: () => armory.next(1), get paused() { return paused; }, get people() { return people; }, get homely() { return homely; }, get eggs() { return eggs; }, get apron() { return apron; }, get dogs() { return dogs; }, get view() { return view; }, get scene() { return rest || build.on || eggs.show || fest.on; } });
const pages = initPages({ S, get arms() { return armory; }, keep, sfx, COIN, maxHp, open: openPanel, close: closePanel, hud: () => hud(), begin: () => $('start').click(), act: k => act(k), folk: () => people.page(S.track === 'who' && S.who), find: id => { S.who = id; quests.follow('who'); hud(); }, gestures: () => mode === 'surface' ? `<div class="gest">${EM.map((k, i) => `<button class="btn alt" data-e="${k}">${EMOTES[k]}</button>`).join('')}</div><p class="dim">Wave, and whoever is near will answer.${coarse ? '' : ' V does it without the book.'}</p>` : '', get started() { return started; } });
const book = initBook({ sfx, get started() { return started; }, free: () => started && !paused && !people.cur && !build.on && !travelling && !inner.decor?.on, still: () => { paused = true; stick.x = stick.y = 0; keys.clear(); document.exitPointerLock?.(); }, closed: () => { paused = !started; eggs?.closed(); hud(); save(); }, drawMap: () => drawMap($('bigC'), true), pages: { bag: pages.bag, journal: () => journal(), people: pages.people, trades: () => openPanel('Skills', trades.html()), eggs: () => eggs.book(), pals: () => net.panel(), save: pages.worlds, set: () => settings(), look: () => dressUp(), help: () => helpPanel() } });
const menu = () => book.menu();
function settings() {
  const row = (n, c) => `<div class="row"><div class="m">${n}</div>${c}</div>`, sw = (id, on) => `<button id="${id}" class="sw2" aria-pressed="${on}">${on ? 'On' : 'Off'}</button>`, bar = (id, a, b, st, v, n) => `<input type="range" id="${id}" min="${a}" max="${b}" step="${st}" value="${v}" aria-label="${n}">`;
  openPanel('Settings', `<h3>Picture</h3>${row(`Quality<small id="s_fps"></small>`, `<select id="s_q" aria-label="Picture quality"><option value="auto">Automatic</option>${LEVELS.map((l, i) => `<option value="${i}">${l.n}</option>`).join('')}</select>`)}${coarse ? '' : row('Full speed on fast screens<small>Up to 120 pictures a second. Uses more battery</small>', sw('s_full', pace.full))}${row('Show speed<small>Pictures a second, in the corner</small>', sw('s_meter', !!S.meter))}
<h3>Camera</h3>${row('Look speed', bar('s_speed', .3, 2.5, .1, S.cam.speed, 'Look speed'))}${row('Distance', bar('s_dist', 6, 24, .5, dist, 'Camera distance'))}${row('Turn with me as I walk', sw('s_follow', S.cam.follow))}${row('Flip up and down', sw('s_flip', S.cam.flip))}
<h3>Story</h3>${row('Spooky moments<small>Strange things that happen late at night</small>', sw('s_spook', S.spook))}
<h3>Help</h3>${row('Marker to the next thing<small>Shows the way in the world and at the edge of the screen</small>', sw('s_mark', S.mark !== false))}${started ? row('How to play', '<button class="alt" id="s_help">Read</button>') + row('Wardrobe<small>How you look</small>', '<button class="alt" id="s_look">Open</button>') : ''}${started && mode === 'surface' ? row('The first steps, once more', '<button class="alt" id="s_first">Start</button>') : ''}
<h3>Sound</h3>${row('Sound', sw('s_mute', !mute))}${row('Music', bar('s_music', 0, 1, .05, S.vol.music, 'Music volume'))}${row('Places<small>Wind, water, birds, people, rain</small>', bar('s_air', 0, 1, .05, S.vol.air, 'Places volume'))}${row('Effects', bar('s_fx', 0, 1, .05, S.vol.fx, 'Effects volume'))}`, () => {
    const flip = (id, fn) => $(id).onclick = () => { const on = fn(); $(id).textContent = on ? 'On' : 'Off'; $(id).setAttribute('aria-pressed', on); save(); };
    $('s_q').value = String(pace.pick); $('s_q').onchange = e => { pace.set(e.target.value === 'auto' ? 'auto' : +e.target.value); label(); }; const label = () => $('s_fps').textContent = pace.pick === 'auto' ? ` now ${pace.level.n.toLowerCase()}` : ''; label();
    $('s_speed').oninput = e => { S.cam.speed = +e.target.value; }; $('s_dist').oninput = e => { S.cam.dist = dist = +e.target.value; }; flip('s_follow', () => S.cam.follow = !S.cam.follow); flip('s_flip', () => S.cam.flip = !S.cam.flip);
    if ($('s_full')) flip('s_full', () => pace.full = !pace.full); flip('s_meter', () => { S.meter = !S.meter; meter(0); return S.meter; }); flip('s_spook', () => S.spook = !S.spook); flip('s_mark', () => S.mark = S.mark === false); if ($('s_help')) { $('s_help').onclick = helpPanel; $('s_look').onclick = dressUp; } if ($('s_first')) $('s_first').onclick = () => { first.again(); closePanel(); };
    flip('s_mute', () => { mute = !mute; setMuted(mute); return !mute; }); for (const k of ['music', 'air', 'fx']) $('s_' + k).oninput = e => { S.vol[k] = +e.target.value; audio.setVolume(S.vol); if (k === 'fx') sfx.tick(); };
  });
}

function smithPanel() {
  const rows = Object.entries(UP).map(([k, u]) => {
    const lv = S.up[k], cost = { coins: Math.round([40, 110, 260, 520][lv] * (S.flags.peace ? .8 : 1)), [u.mat]: [4, 9, 16, 26][lv] };
    return `<div class="row"><div class="i">${u.e}</div><div class="m">${u.n} <span class="pips" aria-label="level ${lv} of 4">${[0, 1, 2, 3].map(i => `<i class="${i < lv ? 'on' : ''}"></i>`).join('')}</span><small>${u.d}</small>${lv < 4 ? `<span class="cost">${costText(cost)}</span>` : ''}</div>${lv < 4 ? `<button data-k="${k}" ${has(cost) ? '' : 'disabled'}>Upgrade</button>` : '<b>Finished</b>'}</div>`;
  }).join('');
  openPanel('The smithy', `<p class="purse">You have ${S.coins} ${COIN}</p>${armory.smith()}${cookbook.smith()}${rows}`, () => {
    cookbook.smithWire($('panelBox'));
    armory.smithWire($('panelBox'), smithPanel);
    $('panelBox').querySelectorAll('[data-k]').forEach(b => b.onclick = () => {
      const k = b.dataset.k, lv = S.up[k], cost = { coins: Math.round([40, 110, 260, 520][lv] * (S.flags.peace ? .8 : 1)), [UP[k].mat]: [4, 9, 16, 26][lv] };
      if (!has(cost)) return;
      pay(cost); S.up[k]++; if (k === 'heart') S.hp = maxHp(); sfx.coin(); save(); smithPanel();
    });
  });
}
function benchPanel() {
  const cost = { wood: S.flags.together ? 2 : 3, herb: 1 };
  openPanel('Lantern workshop', `<div class="row"><div class="i">${ITEMS.lantern}</div><div class="m">Paper lantern <small>You have ${S.inv.lantern}. Spirits pay 34 ${COIN} for one</small><span class="cost">${costText(cost)}</span></div><button id="craft" ${has(cost) ? '' : 'disabled'}>Craft</button></div>`, () => {
    $('craft').onclick = () => { pay(cost); give('lantern', 1); benchPanel(); };
  });
}
function cavePanel() {
  const floors = [1]; for (let f = 6; f <= S.checkpoint; f += 5) floors.push(f);
  openPanel('The Hollow', `<p>Cold air rises from below. The dead walk down there, and ember crystals burn in the walls. Deeper floors hit harder and pay better.</p><p>Deepest reached: ${S.deepest || 'none yet'}</p>${floors.map(f => `<button class="big" data-f="${f}">Descend to floor ${f}</button>`).join('')}`, () => {
    $('panelBox').querySelectorAll('[data-f]').forEach(b => b.onclick = () => { closePanel(); goDown(+b.dataset.f); });
  });
}
const helpPanel = () => openPanel('How to play', guide(coarse));

/* ---------- neighbours ---------- */
function shopPanel() {
  const rows = [['wood', 5, 2], ['stone', 6, 3], ['herb', 14, 6], ['rice', 12, 5], ['fish', 20, 9], ['ember', 26, 11]];
  openPanel('Nori\'s crates', `<p class="purse">You have ${S.coins} ${COIN}</p>${rows.map(([k, b, v]) => `<div class="row"><div class="i">${ITEMS[k]}</div><div class="m">${k} <small>You have ${S.inv[k]}</small></div><button data-b="${k}" ${S.coins >= b ? '' : 'disabled'}>Buy ${b}</button><button class="alt" data-s="${k}" ${S.inv[k] ? '' : 'disabled'}>Sell ${v}</button></div>`).join('')}`, () => $('panelBox').querySelectorAll('[data-b],[data-s]').forEach(el => el.onclick = () => { const k = el.dataset.b || el.dataset.s, r = rows.find(q => q[0] === k); if (el.dataset.b) { if (S.coins < r[1]) return; S.coins -= r[1]; S.inv[k]++; } else { if (!S.inv[k]) return; S.inv[k]--; S.coins += r[2]; } sfx.coin(); save(); hud(); const at = $('panelBox').scrollTop; shopPanel(); $('panelBox').scrollTop = at; }));
}
function restPanel() { if (net.live().length) return restTogether(); openPanel(mode === 'inside' ? 'Sleep a while' : 'Nine rooms', '<p>Resting heals you. Time moves on, and so do the neighbours.</p>' + restRows(sky), () => $('panelBox').querySelectorAll('[data-h]').forEach(b => b.onclick = () => { closePanel(); restFor(+b.dataset.h); })); }
function restFor(h) { const turn = () => { S.time = h ? S.time + h * NIGHT / 12 : (Math.floor(S.time / NIGHT) + 1) * NIGHT; S.hp = maxHp(); people.reset(); net.slept(); if (h !== 1) { const k = morning(); sky.set(k, k === 'rain' || k === 'storm' ? 45 : 140, true); } banner(h ? 'Rested' : `Day ${sky.night}`); sfx.get(); hud(); save(); }; if (!h && bed.go()) return; if (h || !homely.sleep(turn)) fadeSwap(turn); }
/* with friends about, the clock belongs to everybody: a rest heals you, and only the whole island going to bed brings the morning */
function restTogether() { openPanel('Go to bed', '<p>Morning comes when everybody on the island is in bed.</p><button class="big" id="tobed">Go to bed</button><button class="big alt" id="nap">Rest your eyes for a moment</button>', () => { $('tobed').onclick = () => { closePanel(); restFor(0); }; $('nap').onclick = () => { closePanel(); S.hp = maxHp(); sfx.get(); toast('That did you good'); hud(); save(); }; }); }
const people = initPeople({ S, world, gfx, sky, camera, ITEMS, COIN, give, has, pay, toast, banner, save, hud, sparks, sfx, chirp: audio.chirp, homes: () => homes(S.land), services: { smith: () => smithPanel(), bench: () => benchPanel(), rest: restPanel, shop: shopPanel } });
const journal = () => night.journal((html, wire) => openPanel('Journal', html, () => wire($('panelBox'))), () => [quests.page(), el => el.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { quests.follow(b.dataset.f); sfx.tick(); hud(); questT = performance.now() + 9000; journal(); })]);

/* ---------- things to do at the quiet places ---------- */
let rest = null, drumN = 0, drumT = 0; const buff = { luck: 0 }, fxT = { steam: 0, fire: 0, note: 0 };
/* how high the thing you sit on really is, above the ground. The swing moves, so it says for itself */
const SEATS = { tree: .44, falls: .44, spring: -.16, pavilion: .44, lookout: .44, fire: .43 }, seatAt = r => SEATS[r.s.id] ?? r.h + .30;
function sit(s, msg) { const [x, z, h, ry] = s.seat; rest = { s, bx: player.x, bz: player.z, x, z, h, t: 0 }; player.ry = player.face = ry; keys.clear(); stick.x = stick.y = 0; document.body.classList.add('scenic'); view.yaw0 = view.yaw; view.pitch0 = view.pitch; toast(msg); }
function stand() { if (!rest) return; player.x = rest.bx; player.z = rest.bz; view.yaw = view.yaw0; view.pitch = view.pitch0; rest = null; document.body.classList.remove('scenic'); hud(); save(); }
function ringSpot(id) { const s = SPOTS.find(q => q.id === id), y = s && world.groundY(s.x, s.z); if (id === 'bell') { audio.bell(); bellT = 2.4; for (let i = 0; i < 3; i++) setTimeout(() => sparks.burst(s.x, y + 2.6, s.z, 0xffd890, 60, 6 + i * 3, 1.6, .3, 0), i * 260); } if (id === 'drum') { audio.drum(0); drumK = 1; world.cheer(1); sparks.burst(s.x, y + 1.6, s.z, 0xff9a50, 10, 3, .5, .22, 2); } if (id === 'chimes') [0, 2, 4, 1, 3, 5, 6].forEach((k, i) => setTimeout(() => audio.note(k), i * 210)); }
function useSpot(s) {
  night.did(s.id); cookbook.visit(s.id);
  if (['bell', 'drum', 'chimes'].includes(s.id)) net.act('d', s.id);
  if (s.far) return travel.spot(s);
  if (s.seat) { sit(s, { tree: 'You tie a paper wish to a low branch', spring: 'The warmth gets into your bones', falls: 'The water says the same thing for ever, kindly', pavilion: 'The lake holds the sky very carefully', lookout: 'White mountains, and a whole valley before them', fire: 'Someone left a dry log for you', swing: 'Lean back' }[s.id]); if (s.id === 'tree' && buff.luck < clock) { buff.luck = clock + 180; toast('Spirit\'s luck: extra from every harvest for three minutes'); audio.chime(); } if (s.id === 'fire' && S.inv.fish) { S.inv.fish--; S.hp = maxHp(); toast(`You roast a ${ITEMS.fish} and feel whole again`); hud(); } return; }
  if (s.id === 'bell') tale.ring();
  if (s.id === 'bell') { audio.bell(); shake = .12; bellT = 2.4; for (let i = 0; i < 3; i++) setTimeout(() => sparks.burst(s.x, player.y + 2.6, s.z, 0xffd890, 60, 6 + i * 3, 1.6, .3, 0), i * 260); if (S.bellN !== sky.night) { S.bellN = sky.night; for (const v of people.V) if (S.folk[v.id]?.met) S.folk[v.id].p = Math.min(50, S.folk[v.id].p + 1); toast('Your neighbours stop and listen'); save(); } }
  if (s.id === 'drum') { drumN = clock - drumT < 1.1 ? drumN + 1 : 1; drumT = clock; audio.drum(drumN % 4 === 0 ? 1 : 0); drumK = 1; shake = Math.max(shake, .06); world.cheer(Math.min(3, drumN * .3)); sparks.burst(s.x, player.y + 1.6, s.z, 0xff9a50, 10, 3, .5, .22, 2); if (drumN === 12) { banner('The square is dancing'); S.coins += 15; toast(`${COIN} +15 tossed at your feet`); hud(); } }
  if (s.id === 'chimes') { const h = [0, 2, 4, 1, 3, 5, 6]; h.forEach((k, i) => setTimeout(() => { audio.note(k); const a = k / 7 * 5.2 - 1; sparks.burst(s.x + Math.cos(a) * 2, player.y + 2, s.z + Math.sin(a) * 2, [0x8fe0ff, 0xffb0d0, 0xb8ffb0][k % 3], 16, 1.6, 1.2, .24, -.6); }, i * 210)); if (S.chimeN !== sky.night) { S.chimeN = sky.night; give('herb', 2); } }
  if (s.id === 'fox') { if (!S.inv.rice) return toast(`The fox would like some ${ITEMS.rice}`); S.inv.rice--; buff.luck = clock + 240; audio.chime(); sparks.burst(s.x, player.y + 1.4, s.z, 0xffa050, 40, 3, 1.2, .26, 0); toast('Fox\'s luck: extra from every harvest for four minutes'); hud(); save(); }
}
let bellT = 0, drumK = 0;
function spotLife(dt) {
  const o = world.spots; bellT = Math.max(0, bellT - dt * .5); drumK = Math.max(0, drumK - dt * 5); o.bell.rotation.z = Math.sin(clock * 3.2) * .05 * bellT; o.log.position.x = -23 + 1.95 - Math.sin(Math.min(1, (2.4 - bellT) * 2) * 3.14) * .5 * (bellT > 1 ? 1 : 0); o.drum.scale.setScalar(1 + drumK * .07);
  const sw = rest?.s.id === 'swing' ? Math.min(.55, .15 + rest.t * .1) : .05 * sky.p.wind; o.swing.rotation.x = Math.sin(clock * 1.55) * sw; if (rest?.s.id === 'swing') { const a = o.swing.rotation.x; rest.z = 18.2 - 3.95 * Math.sin(a); rest.h = .28 + 3.95 * (1 - Math.cos(a)); }
  const nearS = (x, z, r) => hyp(player.x - x, player.z - z) < r;
  if ((fxT.steam -= dt) < 0) { fxT.steam = .07; if (nearS(-52, -54.5, 34)) sparks.burst(-52 + (Math.random() - .5) * 5, world.base + .4, -54.5 + (Math.random() - .5) * 5, 0x2a3236, 1, .3, 2.6, 1.5, -.35); if (nearS(-24, -66, 40)) sparks.burst(o.foam[0] + (Math.random() - .5) * 3, o.foam[1], o.foam[2] + Math.random(), 0x34505c, 2, .9, 1.1, .7, .4); if (nearS(-29, 97, 40)) sparks.burst(o.fire[0] + (Math.random() - .5) * .4, o.fire[1], o.fire[2] + (Math.random() - .5) * .4, Math.random() < .5 ? 0xff7a20 : 0xffb040, 2, .6, .8, .5, -2.4); }
  if (rest) { rest.t += dt; S.hp = Math.min(maxHp(), S.hp + dt * (rest.s.id === 'spring' ? 14 : 4)); if (sky.star > .9 && !rest.wish) { rest.wish = true; toast('A falling star. You make a wish'); audio.chime(); buff.luck = clock + 180; } }
}

const build = initBuild({ S, world, gfx, camera, canvas: $('c'), has, pay, costText, toast, save, hud, sparks, at: () => player });
/* gathered things are gone for everyone for a while */
const nodeKey = n => n.type[0] + n.x.toFixed(1) + ',' + n.z.toFixed(1);
const unseen = n => { if (n.obj) n.obj.visible = false; n.handles.forEach(h => Batcher.show(h, false)); };
function pluck(n, kept) { n.until = clock + (n.land ? 75 : n.type === 'wood' ? 60 : 40); if (kept) return; unseen(n); sparks.burst(n.x, world.groundY(n.x, n.z) + .8, n.z, { wood: 0xd8a050, stone: 0xc0c8d8, herb: 0x70ffc0, rice: 0xffd860 }[n.type], 22, 3, .7, .2, 7); }
function townNews(k, v, p) {
  if (k === 'r') { const n = world.nodes.find(q => !q.until && nodeKey(q) === v); if (n && (!n.land || p.g === net.landNow())) { const by = n.type === 'wood' && near(n, 30); pluck(n, by); if (by) labor.topple(n, p.x ?? player.x, p.z ?? player.z); if (near(n, 14)) sfx.chop(); } }
  else if (k === 'q') { const s = spirits.find(q => q.id === v); if (s && s.state !== 'leave') dismiss(s); }
  else if (k === 'b') { if (S.stalls < 5) S.stalls++; toast(`${p.name} built a stall, and your own market grows too`); seeTown(); save(); }
  else if (k === 'f') { const sh = world.shrines.find(q => q.n === v); if (!sh) return; S.lit[sh.n] = true; banner(`${p.name} lit ${sh.name}`); toast('It will shine in your town too'); sfx.shrine(); seeTown(); save(); }
}
function seeTown() { const ps = net.live(), t = { stalls: Math.max(S.stalls, ...ps.map(p => p.town[0])), lit: S.lit.map((l, i) => l || ps.some(p => p.town[1] >> i & 1)) }; if (t.stalls === townNow.stalls && t.lit.every((l, i) => l === townNow.lit[i])) { townNow = t; return; } townNow = t; world.setStalls(t.stalls); world.shrines.forEach(s => lightShrine(s, t.lit[s.n])); world.relight(); }

/* ---------- cave travel ---------- */
let mode = 'surface', level = null, travelling = false;
function fadeSwap(fn) {
  if (travelling) return; if (book.on) closePanel(); travelling = true; paused = true; $('fade').style.opacity = 1;
  setTimeout(() => { try { fn(); } finally { $('fade').style.opacity = 0; paused = !started || book.on; travelling = false; } }, 380);
}
inner = initInside({ trades, S, world, gfx, camera, canvas: $('c'), sparks, ITEMS, COIN, has, pay, toast, banner, save, hud, openPanel, closePanel, sfx, audio, sky, people, cook: { book: () => cookbook.book(), next: () => cookbook.next(), gives: k => cookbook.gives(k), medal: k => cookbook.medal(k), boardHtml: (...a) => cookbook.boardHtml(...a), boardWire: (...a) => cookbook.boardWire(...a) }, net: () => net, rest: () => restPanel(), home: () => homely, swap: (fn, out) => fadeSwap(() => { if (!out) { stand(); people.stop(); if (level) { toTown(); player.x = HALL.x; player.z = HALL.z + 1.4; } } fn(); if (out) { backOutside(); player.go = 0; snapCamera(); } else { mode = 'inside'; keys.clear(); angle.stop(); net.arrived(); } hud(); }) });
function backOutside() { mode = 'surface'; resize(); world.enter(); world.scene.add(hero.m, slash, motes.m, sparks.m); U.uCut.value = 1; }
/* leave whatever closed-in place the player is in, without a fade of its own */
function toTown() { if (mode === 'inside') inner.quit(); if (level) { level.dispose(); level = null; setCave(false); fight.leave(); vault.leave(); eggs.leaveCave(); } backOutside(); }
/* a home on your land and the spot in front of its door */
function homeDoor() { const host = net.viewed; for (const it of host ? host.blobs.land.v.items : build.land.items) { const kind = inner.kindOf(it[0]); if (!kind) continue; const c = build.CAT[it[0]], [w, d] = it[3] % 2 ? [c.d, c.w] : [c.w, c.d], a = it[3] * Math.PI / 2, x = W.LAND.x + it[1] + w / 2 + Math.sin(a) * (c.d / 2 + .2), z = W.LAND.z + it[2] + d / 2 + Math.cos(a) * (c.d / 2 + .2); if (hyp(player.x - x, player.z - z) < 2) return [`Go inside ${host ? host.name + '\'s' : S.landAt ? 'the' : 'your'} ${c.home ? 'house' : c.n.toLowerCase()}`, () => { if (host) { const mine = it[4] && net.share.doorOf(host, it[4]); if (mine) net.share.go(mine.id); else if (it[4]) net.visit(host.tag, String(it[4])); else toast('Nobody has moved in yet'); return; } it[4] ??= newKey(); inner.enter(kind, it[4], c.home ? 'Your house' : c.n); }]; } return null; }
const newKey = () => 1000 + Math.random() * 998000 | 0;
/* coming down the stairs, the lens takes the side with the most room behind the hero, as near as it can to where they look */
function openView(x, z, yaw) { let best = yaw, room = -1; for (const o of [0, .35, -.35, .7, -.7, 1.1, -1.1, 1.6, -1.6, 2.3, -2.3, 3.14]) { const a = yaw + o, sx = Math.sin(a), cz = Math.cos(a); let r = 9; for (const q of [-.9, 0, .9]) for (let t = .3; t < r; t += .3) if (!level.walkable(x + sx * t + cz * q * Math.min(1, t), z + cz * t - sx * q * Math.min(1, t))) { r = t; break; } if (r >= 6.4) return a; if (r > room + .6) { room = r; best = a; } } return best; }
function goDown(id) {
  const lair = lairOf(id), wild = kindOf(id), depth = depthOf(id);
  if (mode === 'cave' && !travelling && !wild && !lair) night.did('stairs');
  fadeSwap(() => {
    trip.down(mode !== 'cave');
    if (mode === 'inside') toTown(); else if (mode === 'surface') net.act('l', lair ? 2 + LAIRS.indexOf(lair) : wild ? 1 : 0); level?.dispose(); fight.leave(); vault.leave(); stand(); people.stop(); level = buildLevel(depth, gfx, net.on ? net.seedFor(id) : undefined, wild, k => { try { return world.models(k); } catch { return null; } }, lair); mode = 'cave'; net.arrived(); level.enter();
    vault.enter(level); level.scene.add(hero.m, slash, motes.m, sparks.m); motes.goal.set(level.theme.glow).multiplyScalar(.7);
    player.x = level.up.to.x; player.z = level.up.to.z; player.y = 0; player.ry = player.face = level.up.look; view.yaw = level.up.look + Math.PI; view.pitch = .045; if (!level.woody) view.yaw = openView(player.x, player.z, view.yaw); player.inv = 1.5; eggs.floor(level);
    if (!wild && !lair) S.deepest = Math.max(S.deepest, depth); setCave(true); sfx.stairs();
    banner(wild || lair ? level.theme.name : level.boss ? 'The Hollow King' : `Floor ${depth}${level.mod ? ': ' + level.mod.n : ''}`); snapCamera(); hud(); save();
  });
}
function goSurface(x, z) {
  if (mode === 'cave') { trip.home(); gloam.home(); }
  fadeSwap(() => {
    stand(); people.stop(); toTown();
    player.x = x; player.z = z; player.y = world.groundY(x, z); eggs.warp(); setCave(false); snapCamera(); hud(); save();
  });
}
function die() {
  trip.lose(); gloam.lose(); const lost = Math.floor(S.coins * .2);
  S.coins -= lost; S.hp = maxHp(); save();
  const deep = mode === 'cave' ? () => { trip.home(); gloam.home(); } : () => {}; toast(`The dark kept ${lost} ${COIN}`); if (homely.faint()) { deep(); return banner('You wake in your own bed'); }
  banner('You wake at the inn'); goSurface(W.INN.x, W.INN.z + 2);
}

/* ---------- friends ---------- */
const hop = (x, z, name, by) => fadeSwap(() => { if (mode === 'cave') { trip.home(); gloam.home(); } stand(); people.stop(); toTown(); let a = x, b = z; for (let r = by ? 1.3 : 0, t = 0; r < 12 && !canStand(a = x + Math.sin(t) * r, b = z + Math.cos(t) * r); t += .9, r += .12); player.x = a; player.z = b; player.y = world.groundY(a, b); player.ry = player.face = Math.atan2(x - a, z - b) || 0; eggs.warp(); snapCamera(); if (name) banner(name); hud(); });
const net = initNet({ paused: () => paused, S, world, sky, camera, sfx, audio, sparks, toast, banner, openPanel, closePanel, save, hud, give, ITEMS, player, kill: (z, i) => kill(z, i), land: (...a) => fight.land(...a), fx: (...a) => fight.friend(...a), toss: (...a) => toys.friend(...a), goDown, ring: ringSpot,
  bed: () => bed, mourn: () => mourn, get mode() { return mode; }, get level() { return level; }, inner, showLand: l => build.show(l), freshRoom, newKey, town: townNews, townState: () => [S.stalls, S.lit.reduce((a, l, i) => a | (l ? 1 << i : 0), 0)], market, folk: () => people.where(),
  busy: () => build.busy || inner.busy, idle: () => !paused && !$('panel').classList.contains('on') && !build.on && !people.cur && !rest && !angle.on && (mode === 'surface' || (mode === 'inside' && !inner.shift && !inner.decor.on && inner.lean < .3)),
  moved: () => { build.use(net.share.home(), net.share.split()); hud(); }, changed: s => { if (s.kind === 'land' && s === net.share.landShare()) build.use(net.share.home(), net.share.split()); if (mode === 'inside' && inner.at === s.id) inner.redo(); },
  fest: (...a) => fest?.heard(...a),
  get dog() { return dogs.card(); },
  get pets() { return eggs; }, toLand: n => { if (net.view) net.seeLand(null); const { LAND } = W; hop(LAND.x - 1.5, LAND.z + 11, n); }, jumped: () => people.reset(), still: () => { keys.clear(); stick.x = stick.y = 0; document.exitPointerLock?.(); },
  enterOwn: key => key === 'eat' ? inner.enter('eat') : (() => { const it = build.land.items.find(i => String(i[4]) === key); if (it) inner.enter(it[0], it[4], build.CAT[it[0]].n); })(),
  hop,
  lamp: (i, p) => { const q = U.uDynP.value[i]; if (!p) { q.w = 0; return; } q.set(p.x, p.y + 1.9, p.z, level ? 11 : 7.5); level ? U.uDynC.value[i].set(2.7, 1.62, .73, 0) : U.uDynC.value[i].set(.95, .52, .19, 0); },
  motion: () => mode === 'inside' ? { x: inner.P.x, z: inner.P.z, y: 0, ry: inner.P.yaw + Math.PI, flag: armN(S.arm) << 4, held: inner.heldN, talk: 0 } : { x: player.x, z: player.z, y: player.y, ry: player.face, flag: (player.dash > 0 ? 1 : 0) | (rest ? 2 : 0) | (angle.on ? 4 : 0) | (hurtK > .05 ? 8 : 0) | armN(S.arm) << 4, held: 0, talk: people.cur ? people.V.indexOf(people.cur) + 1 : 0 } });
if (S.landAt) build.use(net.share.home(), net.share.split());
let bed = null, homely = { sleep: () => false, faint: () => false, fed: () => false, prompt: () => null, quest: () => null, tick() {}, show: null };

/* ---------- actions ---------- */
/* something done with the whole body for a moment: chop, pick, reel (see rig.js). It starts partway into the wind-up, so it answers at once */
const nudge = makeNudge(), litter = makeLitter(world.scene, (x, z) => world.groundY(x, z)), labor = makeLabor({ player, W: () => world, litter, decals, D, sparks, sfx, nudge, hide: n => { if (n.until) unseen(n); }, /* the round green ones carry fruit */ fruit: (n, y, r, k) => { if (/^oak/.test(n.handles[0]?.name)) for (let i = 0; i < k; i++) if (litter.R() < .55) { const a = litter.R() * 6.283, d = r * (.4 + litter.R() * .5); toys.B.launch('apple', n.x + Math.cos(a) * d, y, n.z + Math.sin(a) * d, Math.cos(a) * .6, 0, Math.sin(a) * .6, 70); } } });
const toys = initToys({ W: world, player, mat: surf('solid', { still: true }), sfx, litter, decals, D, dust: (x, y, z, k) => decals.play(D.puff, x, y + .06, z, .16 + k * .16, 0xc8b490, .42, x, z, .36, 1.6), act: (...a) => net.act(...a), feel, weight });
/* the ground cover and the cloths feel whoever goes by: you, whatever rolls, neighbours and dogs */
const bend = makeBend(player); let passT = 0;
function brush(dt) {
  if (feel.v > .4 || player.dash > 0) bend.press(player.x, player.z, .30, player.vx || 0, player.vz || 0, weight.air ? .4 : 1); toys.B.press(bend.press);
  if ((passT -= dt) < 0) { passT = .05; for (const v of people.V) if (!v.hidden && Math.abs(v.x - player.x) + Math.abs(v.z - player.z) < 18) bend.press(v.x, v.z, .26, 0, 0, .8); for (const v of world.npcs) if (Math.abs(v.x - player.x) + Math.abs(v.z - player.z) < 18) bend.press(v.x, v.z, .26, 0, 0, .8); for (const d of dogs.D) if (Math.abs(d.x - player.x) + Math.abs(d.z - player.z) < 18) bend.press(d.x, d.z, .18, 0, 0, .8); }
  bend.tick(dt);
}
const doing = (k, d) => { player.doK = k; player.doD = d; player.doT = d * .86; };
function deed(dt) { player.doT = Math.max(0, (player.doT || 0) - dt); if (player.swing <= 0 && player.dash <= 0 && !angle.on) { if (player.doT > 0) return Object.assign(DEED, { act: player.doK, e: 1 - player.doT / player.doD, n: 0 }); if (ramble.on || (weight.air && weight.flown > .02)) { const v = weight.vy; DEED.act = 'jump'; DEED.e = ramble.on ? ramble.k : v > 0 ? .5 - v / 13.5 : Math.min(1, .5 - v / 15); DEED.n = Math.max(.25, Math.min(1.2, (-v - 1) / 8)); return DEED; } if (toys.after > 0 && !ramble.on) { const k = toys.after; DEED.act = 'carry'; DEED.e = k < .2 ? 1 - k * 10 : -(1 - (k - .2) / .8); DEED.n = .8; return DEED; } if (toys.held && !ramble.on) { DEED.act = 'carry'; DEED.e = toys.power; DEED.n = toys.size; return DEED; } if (weight.swimming) { DEED.act = 'swim'; DEED.n = 0; DEED.e = (DEED.e + dt * (.42 + feel.v * .16)) % 1; return DEED; } if (feel.skid || weight.slip > 1.4) return Object.assign(DEED, { act: 'skid', e: 0, n: 0 }); } const a = busy(player.swing, player.swingD, player.swingK, player.dash > 0, angle.on ? Math.min(1, .001 + (angle.on.t += dt) / .6) : 0); if (a && (angle.on?.bite > 0 || angle.fight)) a.n = 1; return a; }
const DEED = { act: '', e: 0, n: 0 };
/* a foot meets the ground: its sound, and whatever it kicks up */
function footfall(side) {
  if (weight.air || weight.swimming || ramble.on) return;
  const on = underfoot(), k = Math.min(1, feel.v / 6), s = (side * 2 - 3) * .1, x = player.x + Math.cos(player.face) * s, z = player.z - Math.sin(player.face) * s, y = player.y;
  if (on === 'water') sfx.wade(.45 + k * .55); else sfx.step(S.look.uggs ? 'grass' : on, (.45 + k * .6) * (S.look.uggs ? .5 : 1));
  if (on === 'water') { decals.play(D.ring, x, Math.max(y, 0) + .04, z, .30 + k * .16, 0xa8e0f0, .55, 0, 0, .6, 1.4); wetFeet = 14; litter.spray(DROP, 3 + k * 8 | 0, x, y + .06, z, Math.sin(feel.way) * .5 * k, .9, Math.cos(feel.way) * .5 * k, .5, 1.1 + k * 1.9, .055, 0xbfe4f4); return; }
  if (mode !== 'surface') { if (k > .62) decals.play(D.puff, x, y + .10, z, .16, 0x9a8a78, .38, side, side * 3, .38, 1.5); return; }
  const w = player.face, sx = Math.sin(w), cz = Math.cos(w);
  if (on === 'snow' || on === 'sand') { const f = world.hAt(x + sx * .15, z + cz * .15) - world.hAt(x - sx * .15, z - cz * .15); litter.print(x, world.groundY(x, z) + .022, z, w + (side * 2 - 3) * .10, .35, on === 'snow' ? 0x4a62a0 : 0x7a5634, on === 'snow' ? .85 : .66, on === 'snow' ? 26 : 16, 0, f / .3); if (k > .5) litter.spray(CLOD, 1 + k * 3 | 0, x, y + .05, z, -sx * .5, .7, -cz * .5, .35, 1.7 * k, on === 'snow' ? .055 : .032, on === 'snow' ? 0xf0f6ff : 0xd8c090); }
  else if (on === 'grass') { if (k > .5) sfx.rustle(k); if (k > .6 && litter.R() < .75) { const leaf = LEAFY[world.landAt(x, z)] || LEAFY.old; litter.spray(LEAF, 1 + litter.R() * 2.2 | 0, x, y + .08, z, sx * .35, 1.1, cz * .35, .5, 1.9 * k, .10, leaf[0], leaf[1]); } }
  else if (on === 'wood') plankV -= .30 + k * .35;
  else if (U.uWet.value > .35) { litter.spray(DROP, 2 + k * 4 | 0, x, y + .04, z, sx * .4 * k, .8, cz * .4 * k, .5, .8 + k * 1.3, .045, 0xbfd4e4); decals.play(D.ring, x, y + .03, z, .16 + k * .10, 0xa8c4d8, .4, 0, 0, .35, 1.2); sfx.step('water', .18 + k * .2); }
  else if (wetFeet > 0) { wetFeet--; litter.print(x, world.groundY(x, z) + .02, z, w, .29, 0x1c222c, .05 * Math.min(8, wetFeet), 7); }
  if (k > .62 && on !== 'wood' && on !== 'snow') breath(1, x, y, z, .02, .2, -sx * .5, -cz * .5, .17, on, on === 'grass' ? .16 : .34, .5);
}
/* what lies on the ground of each country and flies up when you run through it */
const LEAFY = { old: [0x9ab858, 0xe0a848], snow: [0xc8d4c0, 0x8fa088], copper: [0xd8703a, 0xe8a040], vale: [0xf0b0c4, 0xa8c468], giants: [0x7a9a50, 0xb0a050], plain: [0xd8c060, 0xa8b850], reeds: [0xb0b060, 0x88a058], oldroot: [0x6f9a58, 0x9a7a48], coast: [0xc0c878, 0x9ab068] }; let wetFeet = 0, plank = 0, plankV = 0; /* boards give a little under a step */
function boards(dt) { for (let t = Math.min(dt, .05); t > 1e-5; t -= .01) { const h = Math.min(t, .01); plankV += (-plank * 520 - plankV * 15) * h; plank += plankV * h; } }
let scuff = 0, wakeT = 0, skidding = false;
/* swimming: a ring round the shoulders with every stroke, wider and closer together at speed, and a few drops off the hands */
function wake(dt) { if (!weight.swimming || (wakeT -= dt * (.55 + feel.v * .42)) > 0) return; wakeT = .5; const k = Math.min(1, feel.v / 3), s = Math.sin(feel.way), c = Math.cos(feel.way); decals.play(D.ring, player.x - s * .1, .05, player.z - c * .1, .34 + k * .10, 0xe4f8ff, .9 + k * .3, 0, 0, .34 + k * .34, 2.2); if (k > .3) { litter.spray(DROP, 3, player.x + s * .55, .06, player.z + c * .55, s * .5, .9, c * .5, .5, 1.1 + k, .05, 0xd4eef8); sfx.swim(.3 + k * .4); } }
function dust(dt) { wake(dt); if (feel.skid !== skidding) { skidding = feel.skid; if (skidding) sfx.slide(mode === 'surface' ? weight.soil.name : 'cave', .8); } if (feel.skid && (scuff -= dt) < 0) { scuff = .035; breath(2, player.x + Math.sin(feel.way) * .25, player.y, player.z + Math.cos(feel.way) * .25, .08, .5, Math.sin(feel.way) * 1.6, Math.cos(feel.way) * 1.6, .30, weight.soil.name, .55, .6); if (mode === 'surface') litter.spray(CLOD, 2, player.x + Math.sin(feel.way) * .2, player.y + .04, player.z + Math.cos(feel.way) * .2, Math.sin(feel.way) * 1.6, 1, Math.cos(feel.way) * 1.6, .5, 1.5, .035, weight.soil.name === 'snow' ? 0xf0f6ff : 0x8a6a48); } if (player.dash > 0) player.dashed = true; else if (player.dashed) { player.dashed = false; sfx.slide(mode === 'surface' ? weight.soil.name : 'cave', .5); breath(4, player.x, player.y, player.z, .20, .8, Math.sin(player.ry) * .8, Math.cos(player.ry) * .8, .24, weight.soil.name, .42, .55); } }
/* leaving the ground, coming down, going in */
/* coming down on leaves or snow throws some of it up */
const DUST = { snow: 0xf4f8ff, grass: 0xc4c294, sand: 0xf0d8a4, wood: 0xd8c4a0, stone: 0xe6cc9c, cave: 0x9a8a78 };
/* dust: lit by the sun and the lamps out here, plain shapes down below where everything has to stay readable */
function breath(n, x, y, z, r, push, dx, dz, size, on, strong, life) { if (!DUST[on]) return; if (mode === 'surface') litter.puff(n, x, y, z, r, push, dx, dz, size, DUST[on], strong, life); else for (let i = 0; i < n; i++) { const a = i / n * 6.283 + .4; decals.play(D.puff, x + Math.sin(a) * r, y + .08, z + Math.cos(a) * r, size, DUST.cave, life * .8, a, i * 3, strong, 1.6); } }
function took(on) { sfx.jump(on === 'shallow' || on === 'deep' ? 'water' : on, .8); breath(3, player.x - Math.sin(feel.way) * .15, player.y, player.z - Math.cos(feel.way) * .15, .14, .7, 0, 0, .20, on, .42, .5); }
function landed(k, on) { player.lens = player.y; view.y -= .20 * k; sfx.land(on === 'shallow' ? 'water' : on, .25 + k * .6); if (k > .9) shake = Math.max(shake, .05); breath(4 + k * 5 | 0, player.x, player.y, player.z, .20, 1.1 + k * 1.3, 0, 0, .20 + k * .12, on, .40 + k * .18, .6); nudge.push(0, -.35 * k, 0); if (mode === 'surface') { if (on === 'grass') { const l = LEAFY[world.landAt(player.x, player.z)] || LEAFY.old; litter.spray(LEAF, 3 + k * 7 | 0, player.x, player.y + .06, player.z, 0, .9, 0, 1, 1.5 + k, .10, l[0], l[1]); } else if (on === 'snow') litter.spray(CLOD, 6 + k * 10 | 0, player.x, player.y + .05, player.z, 0, .8, 0, .9, 1.6 + k, .06, 0xf0f6ff); bend.press(player.x, player.z, .7, 0, 0, 1); bend.knock(player.x, player.z, 1.4, 0, 0); } }
function splashed(k) { k > .4 ? sfx.plunge(.5 + k * .5) : sfx.splash(); wetFeet = 16; litter.spray(DROP, 10 + k * 26 | 0, player.x, .06, player.z, 0, 1.1, 0, .62, 2.2 + k * 2.8, .075, 0xbfe4f4); const y = .05; decals.play(D.ring, player.x, y, player.z, .7 + k * 1.3, 0xd8f4ff, .7 + k * .4, 0, 0, .8, .5); decals.play(D.ring, player.x, y, player.z, .4 + k * .8, 0xffffff, .5 + k * .3, 0, 0, .7, .6); }
const freeFeet = () => started && !paused && !people.cur && !rest && !build.on && !angle.on && !eggs.show && !fest.on && mode !== 'inside' && !travelling;
function hopUp() { if (freeFeet()) weight.press(); }
const TIP = [SHIFT - GRIP[0], GRIP[1] + ROD[0], GRIP[2] + ROD[1]]; /* the end of the rod, as the hand holds it */
const angle = initAngling({ found: ([t, n]) => { S.coins += n; toast(n ? `${t}. ${COIN} +${n}` : t); if (n) sfx.coin(); hud(); }, tip: v => heldAt(hero.b0?.row || 0, TIP, player.x, player.y, player.z, player.face, 1.12, v), S, player, sfx, sparks, camera, toast, ic, get scene() { return world.scene; }, touch: coarse, dark: () => sky.dark ?? U.uDay.value < .3, wet: () => !!sky.wetNow, face: (x, z) => feel.face(x, z), doing: (k, t) => doing(k, t), still: () => { keys.clear(); stick.x = stick.y = 0; orb = null; }, got: n => { give('fish', n + (Math.random() < S.up.rod * .2 ? 1 : 0) + trades.extra('fish') + shops.bait()); trades.did('fish', n > 2 ? 4 : 2); } });
const near = (p, r) => hyp(player.x - p.x, player.z - p.z) < r;
function openChest() {
  level.chest.open = true; level.chest.m.scale.y = .6; sparks.burst(level.chest.x, 1, level.chest.z, 0xffc040, 40, 4, .9, .3);
  const c = Math.round((20 + level.depth * 12) * (1 + trades.lv('hunt') * .1) * (perk('coral') ? 1.5 : 1)); trades.did('hunt', 2); S.coins += c; toast(`${COIN} +${c} coins`); sfx.coin(); give('ember', 1 + (level.depth / 3 | 0)); if (!level.lair) armory.chest(level);
}
const nodesBy = closeBy(world.nodes, 5, player), spotsBy = closeBy(SPOTS, 12, player), waiting = s => s.state === 'wait', grown = n => !n.until;
/* with the rod in hand one may fish wherever one stands: in the nearest water ahead, or for luck in the grass. The blue ripples are still where they bite soonest */
function castHere() {
  const wide = [0, .35, -.35, .7, -.7, 1.1, -1.1, 1.6, -1.6, 2.2, -2.2, 3.1]; let at = null; for (const o of wide) { for (let r = 2.4; r < 9.5 && !at; r += .5) { const x = player.x + Math.sin(player.ry + o) * r, z = player.z + Math.cos(player.ry + o) * r; if (world.isWater(x, z) && world.groundY(x, z) < .3) at = { wx: x + Math.sin(player.ry + o) * .5, wz: z + Math.cos(player.ry + o) * .5 }; } if (at) break; }
  ui.hold('rod'); if (at) return angle.cast(at, biteIn() * 1.5); const x = player.x + Math.sin(player.ry) * 4, z = player.z + Math.cos(player.ry) * 4; angle.cast({ wx: x, wz: z, dry: world.groundY(x, z) }, 1.6 + Math.random() * 2.2);
}
const biteIn = () => (1.5 + Math.random() * 3) * (1 - S.up.rod * .15) * (sky.wetNow ? .6 : 1) * (S.flags.mended ? .75 : 1) * (perk('drip') ? .5 : 1) * (owns(S, 'float') ? .67 : 1) * (spoil(S, 'vale') ? .67 : 1);
function interaction() {
  const thread = mode !== 'inside' && !rest && !angle.on && !eggs.show && (mourn.prompt() || tale.prompt() || witch.prompt() || cookbook.prompt()); if (thread) return thread;
  if (mode === 'inside') return inner.target ? [inner.target.label, () => {}] : null;
  if (level?.lair) return lairs.prompt() || trip.prompt(); if (level?.wild) return gloam.prompt();
  if (mode === 'cave') {
    const find = vault.prompt() || eggs.prompt() || odd.prompt() || trip.prompt(); if (find) return find;
    if (near(level.up, 2)) return [trip.purse ? `Climb out and keep the purse: ${COIN} ${trip.purse}` : 'Climb back to the surface', () => goSurface(W.CAVE.x, W.CAVE.z + 3)];
    if (level.chest && !level.chest.open && near(level.chest, 2)) return ['Open the chest', openChest];
    if (near(level.down, 2.2)) {
      if (level.boss && level.zombies.some(z => z.type === 'king')) return ['Sealed while the King stands', () => {}];
      return [`Descend to floor ${level.depth + 1}${trip.next()}`, () => goDown(level.depth + 1)];
    }
    return null;
  }
  if (homely.show) return null; if (eggs.show) return null; if (rest) return ['Stand up', stand];
  if (angle.on) return angle.prompt();
  if (fest.on) return null; const event = fest.prompt(), pup = dogs.prompt(); if (event && !(pup && event[0].startsWith('Read'))) return event;
  const best = nearest(spirits, player.x, player.z, 3.2, waiting);
  if (best) {
    const g = W.GOODS[best.good], e = ITEMS[best.good];
    if (!S.inv[best.good]) return [`This spirit wants ${e} ${best.good}`, () => toast(`Bring ${e} ${best.good} back here`)];
    return [`Serve ${e}  (+${g.price} ${COIN})`, () => {
      S.inv[best.good]--; const tip = perk('bloom') || Math.random() < .3 ? 4 : 0, got = Math.round(g.price * (gifted(S, 'price') ? 1.1 : 1) * (spoil(S, 'plain') ? 1.1 : 1) * (owns(S, 'spice') ? 1.1 : 1) * (1 + trades.did('sell') * .05)) + tip; S.coins += got; S.served++;
      toast(`${COIN} +${got}${tip ? ' with a tip' : ''}`); sfx.coin(); sparks.burst(best.x, player.y + 1.6, best.z, 0xffd070, 26, 2.6, .9, .22, 2); net.act('q', best.id); dismiss(best); hud(); save();
    }];
  }
  if (pup) return pup;
  if (toys.held) return toys.prompt(); { const c = shops.prompt(); if (c) return c; }
  const who = people.prompt(player); if (who && !feel.nodeFirst(people.V, nodesBy()) && !(/^Pet /.test(who[0]) && odd.prompt())) return who; const find = eggs.prompt() || odd.prompt(); if (find) return find;
  if (near(HALL, 2)) return [`${net.share.eatery().nights ? 'Step into' : 'Open up'} ${net.share.eatery().name}`, () => net.hall()]; const hd = homeDoor(); if (hd) return hd;
  { const g = homely.prompt() || travel.prompt() || armory.prompt(); if (g) return g; }
  let sp0 = null; for (const s of spotsBy()) if (near(s, s.r ? s.r - .2 : s.seat ? 3.4 : 2.7) || (s.seat && hyp(player.x - s.seat[0], player.z - s.seat[1]) < 2.4)) { sp0 = s; break; } if (sp0) return [sp0.act, () => useSpot(sp0)];
  if (near(W.RENT, 2.2)) { const r = Math.floor(build.land.rent || 0); return [r ? `Collect rent (+${r} ${COIN})` : `Rent box: ${build.rate()} ${COIN} a minute`, () => { if (!r) return toast(build.rate() ? 'Nothing in the box yet' : 'Build homes and residents will pay rent here'); S.coins += r; build.land.rent -= r; sfx.coin(); toast(`${COIN} +${r} rent`); hud(); save(); }]; }
  { const g = gloam.surface() || lairs.surface(); if (g) return g; }
  if (near(W.CAVE, 3.4)) return ['Enter the Hollow', cavePanel];
  if (near(W.SMITH, 2.6)) return ['Smithy: upgrade tools', smithPanel];
  if (near(W.BENCH, 2.6)) return ['Workshop: craft lanterns', benchPanel];
  if (near(W.INN, 3)) return ['Rest at the inn', restPanel];
  if (townNow.stalls < 5 && near(W.STALLS[townNow.stalls], 2.4)) {
    const cost = { coins: [60, 150, 300, 600][townNow.stalls - 1], wood: 4 + townNow.stalls * 2 };
    return [`Build a stall: ${costText(cost)}`, () => {
      if (!has(cost)) return toast(`You need ${costText(cost)}`);
      pay(cost); S.stalls = townNow.stalls + 1; seeTown(); net.act('b', S.stalls); banner('Your market grows'); sfx.shrine(); hud(); save();
    }];
  }
  for (const sh of world.shrines) {
    if (!near(sh, 4.4)) continue;
    if (S.lit[sh.n]) return [`${sh.name} is shining`, () => { S.hp = maxHp(); hud(); toast('The shrine restores you'); }];
    return [`${townNow.lit[sh.n] ? 'Add your light to' : 'Light'} ${sh.name}: ${costText(sh.cost)}`, () => {
      if (!has(sh.cost)) return toast(`The shrine asks for ${costText(sh.cost)}`);
      pay(sh.cost); S.lit[sh.n] = true; S.coins += 80; seeTown(); net.act('f', sh.n); banner(`${sh.name} shines again`); toast(`${COIN} +80 offering returned`); sfx.shrine(); hud(); save();
    }];
  }
  const spot = world.fishing.find(f => near(f, 2.6));
  if (spot) return ['Cast your line', () => { ui.hold('rod'); angle.cast(spot, biteIn()); }];
  const { LAND } = W, atHome = player.x > LAND.x - 1 && player.x < LAND.x + LAND.w && player.z > LAND.z && player.z < LAND.z + LAND.d;
  /* trees only give wood to somebody with the axe in hand, and stone only breaks under the pickaxe; without them, whatever else is close comes first */
  const NEEDS = { wood: 'axe', stone: 'pick' }, armed = n => !NEEDS[n.type] || NEEDS[n.type] === S.tool, node = nearest(nodesBy(), player.x, player.z, 0, n => armed(n) && grown(n)), bare = !node && nearest(nodesBy(), player.x, player.z, 0, n => !armed(n) && grown(n));
  if (node) {
    const label = { wood: ic('axe') + 'Chop wood', stone: ic('pick') + 'Mine stone', herb: ic('herb') + 'Pick herbs', rice: ic('rice') + 'Harvest rice' }[node.type];
    const reap = () => {
      const tk = { wood: 'wood', stone: 'mine', herb: 'garden', rice: 'garden' }[node.type], bonus = (node.type === 'wood' ? S.up.axe : node.type === 'stone' ? S.up.pick : 0) + trades.extra(tk) + (perk({ wood: 'nut', stone: 'stone', herb: 'moss' }[node.type]) ? 1 : 0) + shops.more(node.type); trades.did(tk, 1, node.type); net.act('r', nodeKey(node));
      give(node.type, (node.n || (node.type === 'wood' ? 2 : 1)) + bonus + (node.type === 'herb' && (sky.kind === 'aurora' || Math.random() < .3) ? 1 : 0) + (buff.luck > clock ? 1 : 0) + (homely.fed('fish') ? 1 : 0));
    };
    return [label, () => {
      feel.face(node.x, node.z); ui.hold(TOOL_OF[node.type]); if (node.type === 'wood' || node.type === 'stone') return labor.use(node, () => { pluck(node, true); reap(); });
      pluck(node); doing('pick', .60); sfx.pick(); reap();
    }, true];
  }
  const lift = toys.prompt(); if (lift) return lift; const pal = net.prompt(player.x, player.z); if (pal) return pal; const hi = feel.calm && people.passer(player); if (hi) return hi; if (atHome && net.view) return [`This is ${net.viewed.name}'s land`, () => toast('Only the owner can build here')];
  if (S.tool === 'rod' && !weight.swimming) return ['Cast your line', castHere];
  if (bare) { const t = NEEDS[bare.type], touch = document.body.classList.contains('touch'), w = bare.type === 'wood'; return [ic(t) + (touch ? w ? 'Chop wood: tap the axe first' : 'Mine stone: tap the pickaxe first' : w ? 'Take the axe to chop wood' : 'Take the pickaxe to mine stone'), () => ui.nudge(t), false, touch ? '' : w ? '2' : '3']; }
  if (atHome && S.intro > 2) return ['Build on your land', () => build.toggle(true)];
  const pat = dogs.prompt(true); if (pat) return pat;
  return eggs.idlePrompt();
}
function lightShrine(sh, on = true) { sh.dim ??= sh.orb.material.color.clone(); if (on) sh.orb.material.color.set(sh.color).multiplyScalar(5); else sh.orb.material.color.copy(sh.dim); sh.beam.visible = !!on; sh.orb.cage.visible = !on; }
world.shrines.forEach(s => S.lit[s.n] && lightShrine(s));

let current = null, shake = 0, hurtK = 0;
const useNow = () => { if (mode === 'inside') { if (!paused) inner.press(); return; } if (!paused) { const c = Math.atan2(player.x - camera.position.x, player.z - camera.position.z); current?.[1](); if (people.cur) { const v = people.cur, a = Math.atan2(player.x - v.x, player.z - v.z), y = view.yaw - a; void c; talkSide = Math.sin(y) >= 0 ? 1 : -1; } } };
const proj = new THREE.Vector3();
/* companions add small bonuses; see eggs.js */
let perk = () => false;
const fight = initFight({ S, player, decals, sparks, sfx, camera, maxHp, toast, banner, hud, get level() { return level; }, project: (x, y, z) => proj.set(x, y, z).project(camera), shake: k => shake = Math.max(shake, k), act: (...a) => net.act(...a), kill: (z, i) => kill(z, i), pet: k => perk(k), busy: () => paused || mode !== 'cave' || travelling, chip, hurt: (...a) => hurt(...a), thump: (...a) => odd.thump(...a) });
/* ---------- eggs, companions and things to find ---------- */
eggs = initEggs({ S, $, world, player, decals, sparks, sfx, audio, toast, banner, camera, gfx, trades, openPanel, closePanel, save, hud, give, fight, touch: coarse, get mode() { return mode; }, get scene() { return level ? level.scene : world.scene; }, shake: k => shake = Math.max(shake, k), hush: on => { document.body.classList.toggle('scenic', on); keys.clear(); stick.x = stick.y = 0; }, walk: (x, z) => (level || world).walkable(x, z), ground: (x, z) => (level || world).groundY(x, z) });
perk = eggs.perk;
const dogs = initDogs({ S, world, player, camera, sparks, sfx, audio, sky, toast, give, save, hud, maxHp, ITEMS, people, get mode() { return mode; }, get resting() { return !!rest; } });
people.onGreet = k => dogs.greet(k);
const teller = { S, gfx, world, player, camera, people, dogs, audio, sfx, sparks, sky, toast, banner, give, save, hud, openPanel, closePanel, kill: (z, i) => kill(z, i), get mode() { return mode; }, get level() { return level; }, get eerie() { return eerie; }, after: (s, f) => tale.T.after(s, f) };
const tale = initTale(teller);
const eerie = initEerie(Object.assign(Object.create(teller, {}), { tale }));
const gloam = initGloam(Object.assign(Object.create(teller, {}), { W, net, decals: (...a) => decals.play(...a), goDown, goSurface, openChest, blessed: () => witch.blessed() }));
const lairs = initLairs(Object.assign(Object.create(teller, {}), { shake: k => shake = Math.max(shake, k), net, decals: (...a) => decals.play(...a), D, goDown, goSurface, openChest, trip }));
const witch = initWitch(Object.assign(Object.create(teller, {}), { W, gloam, goDown, goSurface }));
const mourn = initMourning(Object.assign(Object.create(teller, {}), { witch, act: (...a) => net.act(...a) }));
const maps = initMap({ W, world, S, player, HALL, SPOTS, people, eggs, get view() { return view; }, spirits, get shops() { return shops; }, get level() { return level; }, get mode() { return mode; }, get fest() { return fest; }, get net() { return net; }, town: () => townNow, get lairs() { return lairs; }, goals: () => level ? level.lair ? lairs.dots() : witch.dots() : quests.dots() });
$('mapkey').innerHTML = maps.key();
const onPlot = () => player.x > W.LAND.x - 7 && player.x < W.LAND.x + W.LAND.w + 5 && player.z > W.LAND.z - 5 && player.z < W.LAND.z + W.LAND.d + 5;
const travel = initTravel({ world, S, player, sfx, audio, sparks, toast, banner, hop, sit, openPanel, save, hud, near, night: () => sky.night, heal: () => { S.hp = maxHp(); }, openMap: () => $('mini').click(), shopArms: s => shops.arms(s) });
maps.use(travel);
const shops = initShops(Object.assign(Object.create(teller, {}), { net, trades, maxHp, COIN, ITEMS, luck: s => { buff.luck = Math.max(buff.luck, clock + s); }, follow: id => { quests.follow(id); hud(); } }));
const cookbook = initCookbook(Object.assign(Object.create(teller, {}), { W, tale, net, has, pay, costText, ITEMS, COIN, gate: () => [gloam.gate.position.x, gloam.gate.position.z, 3.4], changed: () => inner?.changed(), shift: () => mode === 'inside' && inner.shift }));
const evening = initEvening(Object.assign(Object.create(teller, {}), { tale, net, SPOTS }));
const vault = initVault({ decals, sparks, sfx, toast, banner, player, hurt, from: audio.from, loot: v => { const c = Math.round((70 + v.deep * 25) * (1 + trades.lv('hunt') * .1) * (perk('coral') ? 1.5 : 1)); S.coins += c; toast(`${COIN} +${c} from the old chest`); fight.gain(20 + v.deep * 8); give('ember', 2 + (v.deep / 2 | 0)); trades.did('hunt', 5); } });
/* ---------- tonight's list and the festivals ---------- */
fest = initFest({ S, world, player, sparks, decals, sfx, audio, camera, toast, banner, save, hud, COIN, mode: () => mode, did: k => night.did(k), act: (...a) => net.act(...a), say: (...a) => fight.say(...a), still: () => { keys.clear(); stick.x = stick.y = 0; stick.id = null; $('joy').style.display = 'none'; document.exitPointerLock?.(); } });
night = initNight({ S, toast, banner, sfx, save, hud, give, sparks, world, audio, player, people, sky, COIN, maxHp, mode: () => mode, night: () => net.night, rest: () => rest, land: () => build.land.items.length, fest: () => fest, odd: () => odd, spots: SPOTS.length });
homely = initHome(Object.assign(Object.create(teller, {}), { W, build, net, inner, HALL, ITEMS, COIN, has, pay, costText, maxHp, fresh: !data, swap: f => fadeSwap(f), leaveAll: () => { stand(); people.stop(); toTown(); player.go = 0; }, snap: () => snapCamera(), warp: () => eggs.warp(), refresh: () => build.use(net.share.home(), net.share.split()), rest: () => restPanel(), sleep: () => restFor(0), follow: id => { quests.follow(id); questT = performance.now() + 14000; hud(); }, sell: () => quests.stall(), busy: () => paused || travelling || build.on || !!people.cur || !!rest || !!fest?.on || inner.decor.on || !!inner.shift || !!level }));
bed = initBed(Object.assign(Object.create(teller, {}), { inner, net, homely, swap: f => fadeSwap(f), travelling: () => travelling, warp: () => eggs.warp(), grows: () => !!homely.plan?.ready && !inner.own, grown: () => homely.grown(), leaveAll: () => { stand(); people.stop(); toTown(); player.go = 0; }, outdoors: () => { const q = world.snap(player.x, player.z + 1); if (q) { player.x = q[0]; player.z = q[1]; } snapCamera(); }, weather: () => Object.keys(WEATHER).indexOf(morning()),
  morning: kd => { S.time = (Math.floor(S.time / NIGHT) + 1) * NIGHT; S.hp = maxHp(); people.reset(); sky.set(Object.keys(WEATHER)[kd], kd === 3 || kd === 4 ? 45 : 140, true); banner(`Day ${net.night}`); sfx.get(); hud(); save(); } }));
const quests = initQuests({ get armory() { return armory; }, S, W, shops, lairs, world, player, spirits, tale, witch, mourn, homely, get people() { return people; }, get eggs() { return eggs; }, get night() { return night; }, get fest() { return fest; }, get first() { return first; }, face: id => people.face(id), person: () => S.track === 'who' && people.by[S.who] });
const first = initFirst({ S, W, world, player, spirits, people, inner, view: null, toast, banner, sfx, save, hud, fresh: !data, get mode() { return mode; }, get yaw() { return view.yaw; }, get paused() { return paused; }, get scene() { return rest || build.on || eggs.show || fest.on || people.cur; } });
const apron = initApron({ S, inner, toast, sfx, save, hud, get net() { return net; }, get mode() { return mode; }, get paused() { return paused; } }); inner.teach = apron;
odd = initOdd({ S, world, player, sparks, decals, sfx, audio, toast, banner, save, hud, give, openPanel, sky, COIN, maxHp, mode: () => mode, level: () => level, night: () => net.night, busy: () => !!(paused || people.cur || rest || build.on || eggs.show || fest.on || homely.show), wear: () => armory.dress(), act: (...a) => net.act(...a), say: (...a) => fight.say(...a), shake: k => shake = Math.max(shake, k) });
const armory = initArmory({ S, world, player, sparks, sfx, toast, banner, save, hud, COIN, hero, fight, has, pay, costText, get mode() { return mode; }, get live() { return started && !paused; } });
ui.handed = () => armory.dress(); if (S.tool !== 'staff') armory.dress();
function attack() {
  if (mode === 'inside' || build.on || people.cur || rest || paused) return;
  if (angle.on) return angle.strike(); if (mode === 'surface' && toys.held) { if (orb?.mouse) toys.draw(); else toys.loose(.55); return; } if (mode === 'cave') ui.hold('staff');
  if (mode === 'surface' && S.tool !== 'staff' && current && (current[2] || /^Cast/.test(current[0]))) { labor.tap(); return useNow(); }
  if (mode === 'surface' && feel.beside(people.V, world.npcs)) return player.emT > 0 ? null : act('wave');
  const was = player.swing; fight.swing(); if (mode === 'surface' && player.swing > was) blowT = player.swingD * .38;
}
/* ember crystals break under anything that would hurt the dead */
function chip(test) {
  for (let i = level.crystals.length - 1; i >= 0; i--) {
    const c = level.crystals[i]; if (!test(c)) continue; sfx.chop(); c.m.scale.multiplyScalar(.75); decals.play(D.star, c.x, .9, c.z, .9, 0xff9a40, .2); sparks.burst(c.x, .8, c.z, 0xff7a28, 18, 4, .6, .2);
    if (--c.hp <= 0) { level.scene.remove(c.m); level.crystals.splice(i, 1); give('ember', 1 + S.up.pick + (level.depth / 4 | 0) + trades.extra('mine') + (perk('stone') ? 1 : 0) + (spoil(S, 'copper') ? 1 : 0) + owns(S, 'magnet')); trades.did('mine', 1, 'ember'); }
  }
}
function kill(z, i) {
  const king = z.type === 'king', boss = !!z.t.boss, s = z.t.scale; level.zombies.splice(i, 1); fight.fell(z); decals.play(D.ring, z.x, .15, z.z, 1.9 * s, 0x9affb8, .45); for (let k = 0; k < (boss ? 9 : 4); k++) decals.play(D.puff, z.x + (Math.random() - .5) * s, .5 * s + Math.random() * .7 * s, z.z + (Math.random() - .5) * s, .55 * s, 0x5f8a78, .7 + Math.random() * .3, k, k, 1, .7); sparks.burst(z.x, s * .8, z.z, 0x8affa0, boss ? 120 : 18, 4 * s, .8, .18, 1); sfx.fall(s); S.kills++;
  const coins = Math.round((boss ? 200 : (z.type === 'brute' || z.type === 'warden' ? 14 : 5) * (z.t.elder ? 3 : 1) * (level.mod?.id === 'swift' ? 1.5 : 1)) * (1 + level.depth * .15) * (perk('gold') ? 1.1 : 1) * (spoil(S, 'coast') ? 1.25 : 1));
  S.coins += coins; toast(`${COIN} +${coins}`); trip.kill(z, coins); fight.gain(Math.round(z.t.xp * (1 + level.depth * .12)));
  if (Math.random() < .14 && S.hp < maxHp()) { const n = Math.min(Math.round(maxHp() * .08), Math.ceil(maxHp() - S.hp)); S.hp += n; fight.say(player.x, 2.3, player.z, '+' + n, 'heal'); }
  if (king) { eggs.king(z.x, z.z, level); armory.king(); banner('The King falls'); sfx.shrine(); S.checkpoint = Math.max(S.checkpoint, level.depth + 1); give('ember', 6); level.stairGlow.material.color.set(0x40ffc0); }
  else if (boss && level.lair) lairs.won(z); else if (boss) witch.won(z);
  else if (Math.random() < .3 || z.t.elder) give('ember', z.t.elder ? 2 : 1);
  if (spoil(S, 'reeds') && S.hp > 0 && S.hp < maxHp()) S.hp = Math.min(maxHp(), S.hp + 4);
  night.did('kill');
  hud(); save();
}
function hurt(dmg) {
  if (player.inv > 0 || travelling) return; dmg = Math.round(dmg * (spoil(S, 'snow') ? .875 : 1));
  S.hp -= dmg; player.inv = .6; sfx.hurt(); fight.say(player.x, 2.3, player.z, dmg, 'hurt'); decals.play(D.star, player.x, 1.1, player.z, 1.1, 0xff5a48, .2, .5);
  hurtK = 1; shake = .3;
  hud(); if (S.hp <= 0 && !shops.flask()) die();
}
/* a press that comes a moment too early is kept, and fires as soon as it can */
let blowT = 0, soonT = 0; function pressed(dt) { if (soonT > 0 && ((soonT -= dt) <= 0 || player.dashCool <= 0)) { soonT = 0; dash(); } }
function dash() { if (player.dashCool > 0 && player.dashCool <= .12) { soonT = .13; return; } if (mode !== 'inside' && !paused && !people.cur && !rest && player.dashCool <= 0) { fight.dodge(); player.dash = .18; player.dashCool = (perk('spark') ? .6 : .85) * (gifted(S, 'feet') ? .8 : 1) * (spoil(S, 'maple') ? .8 : 1); player.inv = Math.max(player.inv, .3); sfx.dash(); } }

/* ---------- input ---------- */
const keys = new Set(), stick = { x: 0, y: 0, id: null, ox: 0, oy: 0 };
addEventListener('keydown', e => {
  if (/INPUT|TEXTAREA/.test(e.target.tagName) && e.target.type !== 'range' && e.key !== 'Escape') return; if (book.key(e, e.key.toLowerCase()) || !started) return; if (e.key === 'Enter' && !paused && !people.cur && !build.on && !inner.decor.on) { e.preventDefault(); return net.chat(); }
  if (bed.on && !paused && /^(e|escape)$/i.test(e.key)) { e.preventDefault(); if (!e.repeat) bed.up(); return; }
  if (mode === 'inside' && !paused) { const q = e.key.toLowerCase(); if (q.startsWith('arrow') || q === ' ') e.preventDefault(); keys.add(q); if (!e.repeat) { const t = TABS.find(t => t[3].toLowerCase() === q); if (q === 'tab' || q === 'escape') { e.preventDefault(); inner.decor.on ? inner.key(q) : menu(); } else if (t && !inner.decor.on) book.toggle(t[0]); else inner.key(q); } return; }
  if (people.cur) { const q = e.key.toLowerCase(); e.preventDefault(); if (e.repeat) return; if (q === 'escape') people.stop(); else if (q === 'e' || q === 'enter' || q === ' ') people.enter(); else if (q === 'w' || q === 'arrowup' || q === 'a' || q === 'arrowleft') people.move(-1); else if (q === 's' || q === 'arrowdown' || q === 'd' || q === 'arrowright') people.move(1); else if (+q > 0) people.choose(+q - 1); return; }
  if (build.on) { const q = e.key.toLowerCase(); if (q.startsWith('arrow')) e.preventDefault(); keys.add(q); if (!e.repeat) build.key(q); return; }
  /* whatever stopped the game is gone, so the game goes on */ if (paused && !book.on && !travelling) paused = false;
  if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); if (e.repeat) return; if (e.key === 'Tab' && mode === 'cave' && !paused) fight.cycle(); else if (!stopGestures()) menu(); return; }
  const k = e.key.toLowerCase();
  if (k.startsWith('arrow') || k === ' ') e.preventDefault();
  keys.add(k);
  if (e.repeat) return;
  if (k === 'x' && !paused) armory.next(1); if (k === 'e') { labor.tap(); useNow(); } if (k === 'c') lookAhead(); if (k === 'shift') dash(); if (k === ' ' || k === 'f') hopUp(); if (k === 'v' && !paused) $('emotes').classList.toggle('on');
  if (+k > 0 && !paused) { if ($('emotes').classList.contains('on') && EM[k - 1]) { act(EM[k - 1]); stopGestures(); } else if (mode === 'cave' && k < 5) fight.use(k - 1); else ui.key(+k); }
  { const t = TABS.find(t => t[3].toLowerCase() === k); if (t) book.toggle(t[0]); } if (k === 'b' && !paused && mode === 'surface') { const d = onPlot(); net.view && d ? toast(`This is ${net.viewed.name}'s land`) : d ? build.toggle(true) : toast('Your land is on the headland, along the coast road from the harbour. Build there.'); }
});
const stopGestures = () => { const on = $('emotes').classList.contains('on'); $('emotes').classList.remove('on'); return on; };
addEventListener('keyup', e => { const q = e.key.toLowerCase(); keys.delete(q); if (q === 'e' || q === ' ') inner.release(); if (q === 'f' || q === ' ') weight.release(); });
addEventListener('pointerup', e => { if (e.pointerType !== 'mouse') inner.release(); });
addEventListener('blur', () => { keys.clear(); weight.release(); if (toys.aiming) toys.loose(); });
const cv = $('c');
cv.addEventListener('pointerdown', e => {
  if (paused || people.cur || (stick.id !== null && e.clientX <= innerWidth * .5)) return;
  if (e.pointerType === 'mouse') { orb = { id: e.pointerId, x: e.clientX, y: e.clientY, far: 0, mouse: true, hit: e.button === 0 && mode !== 'inside' }; document.pointerLockElement || cv.setPointerCapture?.(e.pointerId); if (e.button === 0 && (mode === 'cave' || mode === 'surface' && toys.held)) { orb.hit = false; attack(); } return; }
  if (e.clientX > innerWidth * .5) { orb = { id: e.pointerId, x: e.clientX, y: e.clientY }; cv.setPointerCapture?.(e.pointerId); return; }
  stick.id = e.pointerId; stick.ox = e.clientX; stick.oy = e.clientY;
  Object.assign($('joy').style, { display: 'block', left: e.clientX + 'px', top: e.clientY + 'px' });
  cv.setPointerCapture?.(e.pointerId);
});
cv.addEventListener('pointermove', e => {
  if (orb && e.pointerId === orb.id) { const dx = e.clientX - orb.x, dy = e.clientY - orb.y; orb.far += Math.abs(dx) + Math.abs(dy); turnView(dx * -.0056 * S.cam.speed, dy * .0042 * S.cam.speed * (S.cam.flip ? -1 : 1)); orb.x = e.clientX; orb.y = e.clientY; return; }
  if (e.pointerId !== stick.id) return;
  let dx = (e.clientX - stick.ox) / 46, dy = (e.clientY - stick.oy) / 46;
  const l = hyp(dx, dy); if (l > 1) { dx /= l; dy /= l; }
  stick.x = dx; stick.y = dy; $('knob').style.transform = `translate(${dx * 36}px,${dy * 36}px)`;
});
const release = e => { if (e.pointerType === 'mouse' && toys.aiming) toys.loose(); if (orb?.id === e.pointerId) { if (orb.hit && orb.far < 6 && e.type === 'pointerup' && mode === 'surface') attack(); orb = null; } if (e.pointerId !== stick.id) return; stick.id = null; stick.x = stick.y = 0; $('joy').style.display = 'none'; $('knob').style.transform = ''; };
cv.addEventListener('pointerup', release); cv.addEventListener('pointercancel', release);
const press = (id, fn) => $(id).addEventListener('pointerdown', e => { e.preventDefault(); fn(); });
press('atk', attack); press('dash', dash); press('jump', hopUp); for (const e of ['pointerup', 'pointercancel']) addEventListener(e, q => { if (q.target?.id === 'jump') weight.release(); }); press('use', () => { labor.tap(); useNow(); feel.grab(); });
addEventListener('contextmenu', e => e.preventDefault());

$('bMenu').onclick = menu; $('quest').onkeydown = e => { if (e.key === 'Enter') { e.stopPropagation(); $('quest').click(); } }; $('quest').onclick = () => { questT = $('quest').classList.contains('open') ? 0 : performance.now() + 9000; hud(); }; $('dash').innerHTML = I.dash; $('jump').innerHTML = I.jump;
/* The camera only turns when the player turns it. Drag, two-finger swipe, or Q and R to look; scroll or pinch to move closer; C looks where the hero faces. */
let clock = performance.now() / 1000; const LENS = .514; let dist = S.cam.dist, orb = null; const view = { yaw: .55, pitch: .045, d: 8, idle: 9, sy: .55, sp: .045, vx: 0, vz: 0, run: 0, x: 0, y: 0, z: 0, up: 0, tie: 1, seek: 0 };
const LOW = () => mode === 'cave' ? .62 : .03;
function turnView(a, b) { if (mode === 'inside') return inner.look(a, b); view.idle = 0; view.yaw += a; view.pitch = Math.max(LOW(), Math.min(1.25, view.pitch + b)); }
function lookAhead() { let d = player.ry + Math.PI - view.yaw; view.yaw += Math.atan2(Math.sin(d), Math.cos(d)); view.idle = 0; }
const zoomBy = k => { S.cam.dist = dist = Math.max(6, Math.min(24, dist * k)); }; let swipe = { at: 0, way: '' };
addEventListener('wheel', e => {
  if (e.ctrlKey && e.cancelable) e.preventDefault(); if (mode === 'inside' || build.on || paused || people.cur) return;
  const t = performance.now(), ax = Math.abs(e.deltaX), ay = Math.abs(e.deltaY); if (e.ctrlKey) return zoomBy(1 + Math.max(-30, Math.min(30, e.deltaY)) * .010);
  if (t - swipe.at > 220) swipe.way = ''; swipe.at = t; if (!swipe.way && ax + ay > 3) swipe.way = ax > ay * 1.3 ? 'x' : 'y'; /* one swipe does one thing */
  if (swipe.way === 'x') turnView(e.deltaX * .0032 * S.cam.speed, 0); else zoomBy(1 + Math.max(-60, Math.min(60, e.deltaY)) * .0022);
}, { passive: false });
function dressUp(first) { wardrobe({ S, gfx, openPanel, sfx, first, form: (l, r) => heroGeo(l, r, true), wear: () => { armory.dress(); save(); } }); }
const EM = Object.keys(EMOTES);
function act(k) { if (paused || rest || people.cur || build.on || angle.on) return; player.em = k; player.emT = player.emD = k === 'dance' ? 4 : 1.9; net.act('e', EM.indexOf(k)); if (mode === 'surface') { people.greet(player, k); if (k === 'dance') { audio.drum(1); setTimeout(() => audio.drum(0), 300); } } sfx.get(); }
$('emotes').innerHTML = EM.map((k, i) => `<button data-e="${k}"><kbd>${i + 1}</kbd>${EMOTES[k]}</button>`).join('');
$('emotes').onclick = e => { const b = e.target.closest('[data-e]'); if (b) { act(b.dataset.e); $('emotes').classList.remove('on'); } };
let mute = false;
$('mini').onclick = () => book.toggle('map');
$('nick').value = S.name; $('nick').onkeydown = e => { if (e.key === 'Enter') $('start').click(); };
let stage = null; function curtain() { sky.stage = undefined; if (stage?.x !== undefined) { player.x = stage.x; player.z = stage.z; player.y = world.groundY(stage.x, stage.z); view.yaw = stage.yaw; snapCamera(); } stage = null; }
const setOff = () => { S.begun = 1; S.name = $('nick').value.replace(/[<>&"'`]/g, '').trim().slice(0, 16) || S.name; curtain(); save(); $('intro').classList.remove('on'); document.body.classList.remove('titled'); questT = performance.now() + 7000; document.activeElement?.blur?.(); paused = false; started = true; startAudio(); banner(homely.start()); hud(); pending?.(); };
/* whoever has never set out in this world stands before the mirror first */
const mirror = { name: S.name, go() { $('nick').value = mirror.name; closePanel(); setOff(); } }; $('start').onclick = () => { if (S.begun) return setOff(); mirror.name = $('nick').value; dressUp(mirror); };
initTitle({ S, keep, fresh: !S.begun, dress: () => dressUp(), worlds: pages.worlds, settings: () => settings() });
const pad = initPad({ stick, book, look: (a, b) => turnView(a * S.cam.speed, b * S.cam.speed), zoom: k => zoomBy(k), cycle: d => mode === 'cave' ? armory.next(d) : ui.cycle(d), arm: d => armory.next(d), get started() { return started; }, get talking() { return !!people.cur; }, get inside() { return mode === 'inside'; } });

const drawMap = (c, full) => maps.draw(c, full);

/* ---------- loop ---------- */
const camPos = new THREE.Vector3(), camAt = new THREE.Vector3(), goal = new THREE.Vector3(), look = new THREE.Vector3();
/* pull the camera in when a wall or slope stands between it and the hero */
function clearDist(x, y, z, dx, dy, dz, d) { if (level?.woody && level.lair) { /* a hall with trees for walls: the lens may stand between the first trunks, not in the crowns behind them */ let q = 0; for (let t = .8; t < d; t += .3) if (/* nor behind the arch */ hyp(x + dx * t - level.down.x, z + dz * t - level.down.z) < 1.7 && t > 1.4) return Math.max(2.6, t - .5); else if (!level.walkable(x + dx * t, z + dz * t)) { if ((q += .3) > 1.1) return Math.max(3.2, t - .9); } else q = 0; return d; } if (level?.woody) return d; const top = level?.lair ? 4.6 : 3.4, W0 = mode === 'cave' ? (a, b, h) => h < top && !level.walkable(a, b) : world.wall; for (let t = .8, q = 0, e = 0; t < d + .3; t += .3) { const X = x + dx * t, Y = y + dy * t, Z = z + dz * t; if (W0(X, Z, Y)) return Math.max(2.1, Math.min(t, e || t) - .55); /* a corner of the eaves may cross the picture; a whole roof may not */ if (mode !== 'cave' && over(X, Z, Y)) { e ||= t; if ((q += .3) > 1 || t > d - .3) return Math.max(2.1, e - .5); } else if (q) q = e = 0; } return d; }
const tgt = new THREE.Vector3(); let talkSide = 1;
const LEAN = [[1.0, .2, .65], [1.9, .8, .56], [2.6, 1.8, .5], [1.5, 3.2, .7], [2.2, 4.6, .6]]; /* where a bank would crowd the picture: metres aside, metres ahead, how much below the lens it has to stay */
/* towers and mills: where, and how high above their foot they end */
const TOWERS = [[42, 86, 9.9], [193, 193.3, 12.8], [212, -30, 10.6], [150, 62, 12.2], [206, 36, 12.2], [146, -34, 12.2], [116, 72, 12.2], [-31, -22.4, 21.5]];
/* how much of a step back one takes, and how far the view sinks, so that the top of a tower one looks at stays in the picture: [0 to 1, angle] */
function towers(yaw, pitch, d) { let k = 0, s = 0; if (pitch < .22) for (const [x, z, h] of TOWERS) { const a = x - view.x, b = z - view.z, l = hyp(a, b); if (l > 36 || l < 4) continue; const on = THREE.MathUtils.smoothstep(-(a * Math.sin(yaw) + b * Math.cos(yaw)) / l, .80, .93) * THREE.MathUtils.smoothstep(l, 4, 8) * (1 - THREE.MathUtils.smoothstep(l, 28, 36)) * (1 - THREE.MathUtils.smoothstep(pitch, .12, .22)); if (on <= 0) continue; const miss = Math.atan2(world.hAt(x, z) + h - view.y - 1.1, l + d * 1.3) + .05 + pitch - camera.fov * Math.PI / 360; k = Math.max(k, on * Math.min(1, Math.max(0, miss / .10))); s = Math.max(s, on * Math.min(.15, Math.max(0, miss))); } return [k, s]; }
function camGoal(dt = 1) {
  if (build.on && build.cam.frame) return build.cam.frame(look, goal, world.base);
  if (build.on) { const k = build.cam.zoom * .82; look.set(build.cam.x, world.base, build.cam.z); return goal.set(build.cam.x, world.base + 21 * k, build.cam.z + 16.5 * k); }
  const snap = dt === 1, glide = k => snap ? 1 : 1 - Math.exp(-dt * k); view.sy += (view.yaw - view.sy) * glide(38); view.sp += (view.pitch - view.sp) * glide(38); view.dz = view.dz === undefined || snap ? dist : view.dz + (dist - view.dz) * glide(9);
  let yaw = view.sy, pitch = view.sp, d = view.dz * LENS * (innerWidth < innerHeight ? 1.1 : 1);
  if (homely.show) { const f = homely.cam(); yaw = f.yaw; pitch = f.pitch; d = f.d; tgt.set(f.x, f.y, f.z); } else
  if (people.cur) { const v = people.cur, a = Math.atan2(player.x - v.x, player.z - v.z); yaw = a + talkSide * .70; pitch = .12; d = 6.0 * LENS; if (people.still) { /* everybody stands round: over your shoulder, and close enough to see who is speaking */ const k = .86; yaw = a + talkSide * .30; pitch = .10; d = 3.7 * LENS; tgt.set(player.x + (v.x - player.x) * k, player.y + (v.f.n === 'Yuzu' ? .85 : 1.12), player.z + (v.z - player.z) * k); } else tgt.set((player.x + v.x * 1.6) / 2.6, player.y + (innerWidth < innerHeight ? .2 : .62), (player.z + v.z * 1.6) / 2.6); }
  else if (eggs?.show) { const s = eggs.show, g = eggs.base; yaw = s.a + .55 + Math.sin(s.t * .3) * .12; pitch = .22; d = (s.t < 2.9 ? 5.6 - s.t * .45 : 4.6) * LENS; tgt.set((-10 + s.x) / 2, g + (s.t < 3.6 ? 1.25 : .95), (15.5 + s.z) / 2); }
  else if (fest?.on) { const f = fest.cam(); yaw = f.yaw; pitch = f.pitch; d = f.d; tgt.set(f.x, f.y, f.z); }
  else if (rest) { const [a, b, e] = rest.s.view; yaw = a + Math.sin(rest.t * .05) * .5 + (view.yaw - view.yaw0); pitch = Math.max(.03, b + (view.pitch - view.pitch0)); d = e * .92; tgt.set(rest.x, player.y + 1.55, rest.z); }
  else {
    /* on a soft spring: the hero sets off first, the view follows, settles a little ahead of where they are going, and draws back a touch at a run */
    const far = snap || hyp(player.x - view.x, player.z - view.z) > 8, w = 8.5, lead = 2 / w + .14;
    if (far) { view.x = player.x; view.z = player.z; view.vx = view.vz = 0; } else for (let h = Math.min(dt, .1), n = Math.ceil(h / .02), t = h / n; n > 0; n--) { view.vx += ((player.x + (player.vx || 0) * lead - view.x) * w * w - 2 * w * view.vx) * t; view.vz += ((player.z + (player.vz || 0) * lead - view.z) * w * w - 2 * w * view.vz) * t; view.x += view.vx * t; view.z += view.vz * t; }
    view.run += (Math.min(1, hyp(player.vx || 0, player.vz || 0) / 6.3) - view.run) * glide(1.4); d *= 1.20 + view.run * .09; { /* the view does not bob along with a jump, it waits for the landing */ if (!weight.air || player.y < player.lens) player.lens = player.y; view.y = far ? player.lens : view.y + (player.lens - view.y) * glide(7); }
    tgt.set(view.x + Math.cos(yaw) * .45, view.y + 1.53, view.z - Math.sin(yaw) * .45);
    if (mode === 'cave') { pitch = Math.max(level.woody ? .16 : .24, pitch); /* somebody very large: a step back, and the view lifts to its face */ const b = level.lair && level.zombies.find(z => z.t.boss), want = b && !b.calm ? Math.max(0, Math.min(1, (15 - hyp(b.x - player.x, b.z - player.z)) / 4)) : 0; view.big = snap ? want : (view.big || 0) + (want - (view.big || 0)) * glide(1.6); d *= 1.12 + .30 * view.big; tgt.y += .62 * view.big; }
    /* in a tight lane it rises a little to see over the roof, never sideways */
    else { { const still = view.idle > .8, [k, s] = still || snap ? towers(yaw, pitch, d) : [view.back || 0, view.sink || 0], g = snap ? 1 : glide(1.1); /* never while a hand turns the view */ view.back = (view.back || 0) + (k - (view.back || 0)) * g; view.sink = (view.sink || 0) + (s - (view.sink || 0)) * g; d *= 1 + .34 * view.back; pitch -= view.sink; } if (snap || (view.seek -= dt) < 0) { view.seek = .2; view.lift = 0; let best = 0, bl = 0; for (const u of [0, .12, .24, .36, .50, .64]) { if (u > .36 && best > d * .60) { view.lift = bl; break; } const pt = Math.min(1.2, pitch + u), q = Math.cos(pt); const free = Math.min(clearDist(tgt.x, tgt.y, tgt.z, Math.sin(yaw) * q, Math.sin(pt), Math.cos(yaw) * q, d), world.hill(tgt.x, tgt.y, tgt.z, Math.sin(yaw) * q, Math.sin(pt), Math.cos(yaw) * q, d)); view.lift = pt - pitch; if (free >= d * .9) break; if (free > best + d * (u > .36 ? .16 : .04)) { best = free; bl = view.lift; } else view.lift = bl; } } view.up += ((view.idle < .5 ? Math.min(view.up, view.lift) : view.lift) - view.up) * glide(1.6); pitch += view.up; } }
  const cp = Math.cos(pitch), dx = Math.sin(yaw) * cp, dy = Math.sin(pitch), dz = Math.cos(yaw) * cp, lim = mode === 'cave' || people.cur || rest || eggs?.show ? clearDist(tgt.x, tgt.y, tgt.z, dx, dy, dz, d) : Math.max(2.1, Math.min(clearDist(tgt.x, tgt.y, tgt.z, dx, dy, dz, d), world.hill(tgt.x, tgt.y, tgt.z, dx, dy, dz, d)));
  if (snap) { view.d = lim; view.dv = 0; } else { const w = lim < view.d ? 8.5 : 5, h = Math.min(dt, .1), n = Math.ceil(h / .02), t = h / n; for (let i = 0; i < n; i++) { view.dv += ((lim - view.d) * w * w - 2 * w * view.dv) * t; view.d += view.dv * t; } } look.copy(tgt); goal.set(tgt.x + dx * view.d, tgt.y + dy * view.d, tgt.z + dz * view.d); if (mode !== 'cave') {
    /* a bank beside the lens fills half the picture: the view leans away from it, and a little over it */
    if (!homely.show && !rest) { const cx = Math.cos(yaw), sz = -Math.sin(yaw), side = s => { let h = 0; for (const [r, f, m] of LEAN) h = Math.max(h, (world.hAt(goal.x + cx * r * s - Math.sin(yaw) * f, goal.z + sz * r * s - Math.cos(yaw) * f) - goal.y + m) / 1.3); return Math.min(1, h); }, a = side(-1), b = side(1), w0 = (a - b) * 2.3; let k = w0; for (let n = 0; n < 5 && world.wall(goal.x + cx * k * 1.2, goal.z + sz * k * 1.2, goal.y); n++) k *= .6; goal.x += cx * k; goal.z += sz * k; goal.y += Math.max(a, b) * .35 + Math.min(a, b) * .7;
      /* and out from under the eaves of a house that stands right beside it */ let ex = 0, ez = 0; for (let i = 0; i < 8; i++) { const an = i * Math.PI / 4, sx = Math.sin(an), cz = Math.cos(an); for (const q of [.4, .9, 1.4, 1.9]) if (world.wall(goal.x + sx * q, goal.z + cz * q, goal.y - 1.4)) { ex -= sx * (2.3 - q); ez -= cz * (2.3 - q); break; } } const el = Math.hypot(ex, ez), em = el > 0 ? Math.min(1.9, el) / el : 0, g2 = glide(3); view.ex = (view.ex || 0) + (ex * em - (view.ex || 0)) * g2; view.ez = (view.ez || 0) + (ez * em - (view.ez || 0)) * g2; if (!world.wall(goal.x + view.ex, goal.z + view.ez, goal.y)) { /* but never so far that one looks down on one's own hat */ const gx = goal.x - tgt.x, gz = goal.z - tgt.z, r0 = Math.min(hyp(gx, gz), 2.7); let k = 1; for (let n = 0; n < 6 && hyp(gx + view.ex * k, gz + view.ez * k) < r0 * .96; n++) k *= .7; if (k < .15) k = 0; goal.x += view.ex * k; goal.z += view.ez * k; } }
    goal.y = Math.max(goal.y, Math.max(0, world.hAt(goal.x, goal.z)) + .55); } return goal;
}
function snapCamera() { gfx.fresh = true; view.sy = view.yaw; view.sp = view.pitch; view.up = 0; view.tie = 1; camPos.copy(camGoal()); camAt.copy(look); U.uCamP.value.copy(camPos); }
player.y = world.groundY(player.x, player.z); snapCamera();

const REGION = { 'Whispering Forest': 0x9cff50, 'Edge of the Gloamwood': 0x7f8cff, 'Bamboo Deep': 0x9cff50, 'Great Shrine Hill': 0xff9ab8, 'Maple Lake': 0xffa050, 'The Hollow': 0x60ffb0, 'Moonwater Harbor': 0x70c8ff, 'Your Land': 0xd8ff70, 'Lantern City': 0xffa040, 'Rice Village': 0xe8e060 };
Object.assign(REGION, FAR_AIR);
let spotAt = -9; const eye = { x: 0, z: 0, fx: 0, fz: -1 };
let last = clock, hudT = 0, mapT = 0, mapY = 0, place = '';
const caveEase = (p, r) => { let d = 0; for (let i = 0; i < 3; i++) if ((d = easeCells(p, r, (x, z) => !level.walkable(x, z), 2)) < .004) break; return d; };
const BODY = { top: RUN, slow: 1, eager: 0, clock: 0, ease: caveEase };
measureTops(world);
const ramble = initRamble({ W: world, player, sfx, puff: (x, y, z) => breath(4, x, y, z, .16, .9, 0, 0, .26, weight.soil.name, .45, .5) });
const canStand = (x, z) => {
  const walk = mode === 'cave' ? level.walkable : world.walkable;
  return walk(x - .3, z - .3) && walk(x + .3, z - .3) && walk(x - .3, z + .3) && walk(x + .3, z + .3);
};
/* what the place sounds like: its tune, the air, and feet on whatever is underfoot */
addEventListener('click', e => { if (e.target.closest?.('button') && !e.target.closest('#bar,.act,#use,#close,#bMenu')) sfx.tick(); });
let airT = 0, inX = 0, inZ = 0, inStep = 0;
const earshot = initEarshot({ world, player, sky, audio, sfx, inner, witch, people, get fest() { return fest; }, get yaw() { return view.sy; } });
function underfoot() { if (mode === 'cave') return level.woody ? 'grass' : 'cave'; if (player.y < .32 && world.hAt(player.x, player.z) < .2) return 'water'; if (Math.abs(world.hAt(player.x, player.z) - world.groundY(player.x, player.z)) > .06) return 'wood'; if (sky.p.snow > .45 || world.snowy(player.x, player.z) > .45) return 'snow'; return world.under(player.x, player.z); }
function soundscape(dt) {
  audio.hear(player.x, player.z, view.sy); if (mode !== 'inside' && hero.b0?.hit && dt > 0 && !rest) footfall(hero.b0.hit);
  if (mode === 'inside') { inStep += hyp(inner.P.x - inX, inner.P.z - inZ); inX = inner.P.x; inZ = inner.P.z; if (inStep > 1.25) { inStep = 0; sfx.step('wood', .8); } }
  if ((airT -= dt) > 0) return; const el = .3; airT = el;
  earshot(mode, level, el);
}
function stepInside(dt, ix, iz) {
  world.mood.place('cave'); world.mood.update(dt, 0, 0, sky.hour, null);
  inner.step(dt, ix, iz, clock, paused); soundscape(dt); net.tick(dt, clock); sky.changed = false; sky.update(paused ? 0 : dt, camera, false, () => {}); sparks.update(dt); shake = hurtK = 0;
  current = paused || inner.decor.on ? null : interaction(); ui.update(dt, current, 0); first.update(dt); apron.update(dt);
  if ((hudT -= dt) < 0) { hudT = .2; place = ''; $('place').textContent = inner.room.eat ? inner.E.name : inner.room.name || ''; hud(); }
}
/* what will be needed further along the way is made ahead: behind the title, while you stand and look or read, and in thin slices on the walk */
let calm = 0; function prepare(dt) { calm = started && !paused && (player.go > .05 || people.cur || mode === 'cave') ? 0 : calm + dt; work(started ? 2 : 8, player.x, player.z, !started ? (calmN ^= 1) : calm > 1.2); } let calmN = 0;
const sole = (x, z) => { if (mode === 'cave') return 0; const y = world.groundY(x, z); return y < player.y - .30 ? player.y : y; };
function step(dt) {
  const real = dt; if (!paused) dt = fight.slow(dt); clock += dt; U.uTime.value = clock % 3600; if (paused && net.on && net.live().length) S.time += dt;
  bed?.tick(real); homely.tick(paused ? 0 : dt, !paused && !build.on && !people.cur && !travelling);
  if (!paused) {
    S.time = (S.time || 0) + dt;
    let ix = stick.x, iz = stick.y;
    if (keys.has('a') || keys.has('arrowleft')) ix -= 1;
    if (keys.has('d') || keys.has('arrowright')) ix += 1;
    if (keys.has('w') || keys.has('arrowup')) iz -= 1;
    if (keys.has('s') || keys.has('arrowdown')) iz += 1;
    if (mode === 'inside') { const l = hyp(ix, iz); if (l > 1) { ix /= l; iz /= l; } if (!inner.decor.on) { if (keys.has('q')) inner.look(2 * dt, 0); if (keys.has('r')) inner.look(-2 * dt, 0); } build.tick(dt); return stepInside(dt, ix, iz); }
    if (build.on) { build.pan(ix, iz, dt); ix = iz = 0; }
    if (people.cur || eggs.show) ix = iz = 0;
    if (fest.on || homely.show) ix = iz = 0;
    if (rest && hyp(ix, iz) > .3 && rest.t > .5) stand();
    if (rest) { ix = iz = 0; player.x = rest.x; player.z = rest.z; }
    if (angle.fight) ix = iz = 0; const len = hyp(ix, iz);
    if (len > 1) { ix /= len; iz /= len; }
    if (keys.has('q')) turnView(-2.4 * dt * S.cam.speed, 0); if (keys.has('r')) turnView(2.4 * dt * S.cam.speed, 0); view.idle += dt;
    if (S.cam.follow && view.idle > .8 && len > .2 && !orb) view.yaw -= ix * dt * (.55 + Math.abs(ix) * .5);
    { const c = Math.cos(view.yaw), q = Math.sin(view.yaw), a = ix * c + iz * q; iz = -ix * q + iz * c; ix = a; }
    /* above ground there is time to look around; only underground does one hurry */ const speed = RUN * (mode === 'cave' ? 1 : .84) * (1 + S.up.boots * .1) * (perk('cloud') ? 1.08 : 1) * (spoil(S, 'oldroot') ? 1.08 : 1) * (homely.fed('broth') ? 1.1 : 1) * shops.pace();
    player.cool -= dt; player.dashCool -= dt; player.inv -= dt; player.swing = Math.max(0, player.swing - dt);
    if (len > .1) { player.ry = Math.atan2(ix, iz); if (angle.on && !angle.fight) angle.stop(); } else if (toys.aiming && orb?.mouse) player.ry = view.yaw + Math.PI; /* standing still, one throws where one looks */
    if (player.dash > 0 && (player.trail = (player.trail || 0) - dt) < 0) { player.trail = .03; if (mode !== 'surface') decals.play(D.puff, player.x, player.y + .5, player.z, .55, 0xa8dcea, .3, player.dash * 40, player.dash * 9, .8, .5); else breath(1, player.x - Math.sin(player.ry) * .2, player.y, player.z - Math.cos(player.ry) * .2, .10, .3, -Math.sin(player.ry) * .8, -Math.cos(player.ry) * .8, .20 + player.dash * 1.2, weight.soil.name, .5, .6); } feel.still(dt);
    /* weight.js moves the body; what it runs into for a while, ramble.js climbs over */
    const ox = player.x, oz = player.z; if (!rest) { if (ramble.on) { ramble.fly(dt); weight.moved(); } else { BODY.top = speed; BODY.slow = (mode === 'cave' && player.swing > .05) || player.doT > .1 ? .45 : toys.aiming ? .5 : toys.held ? .86 : 1; BODY.eager = mode === 'cave' || stick.id !== null ? 1 : 0; BODY.clock = clock; const go = mode === 'surface' && len > .3 ? ramble.steer(ix, iz, dt) : null; weight.tick(dt, go ? go.x : ix, go ? go.z : iz, BODY); if (mode === 'surface' && player.dash <= 0 && !build.on && !weight.air) ramble.push(len > .1 ? ix / Math.min(1, len) : 0, len > .1 ? iz / Math.min(1, len) : 0, len > .4 ? speed * weight.soil.top * dt * .5 : 0, player.x - ox, player.z - oz, dt); } }
    const moved = hyp(player.x - ox, player.z - oz); if (mode === 'surface' && player.dash > 0 && moved < 4 * dt && dt > 0 && labor.rattle(player.ry, 1.3, 1.5)) { player.dash = 0; feel.jolt(.1); }
    pressed(real); labor.tick(dt); if (mode === 'surface') { if (blowT > 0 && (blowT -= dt) <= 0) { const s = Math.sin(player.ry), c = Math.cos(player.ry), k = player.swingK === 1 ? -1 : 1; toys.strike(player.swingK === 2); labor.rattle(player.ry, 1.9, player.swingK === 2 ? 1.4 : 1); bend.knock(player.x + s * 1.1, player.z + c * 1.1, 1.5, (s * .5 - c * k) * 5, (c * .5 + s * k) * 5); } toys.tick(dt, !weight.swimming && !people.cur && !rest && !build.on); brush(dt); } else toys.leave(); if (dt > 0) { const k = Math.min(1, dt * 14), c = Math.min(1, 6.6 / Math.max(.1, moved / dt)) / dt; player.vx = (player.vx || 0) + ((player.x - ox) * c - (player.vx || 0)) * k; player.vz = (player.vz || 0) + ((player.z - oz) * c - (player.vz || 0)) * k; } dust(dt);
    player.step += moved * 2.1; player.go += ((moved > dt ? 1 : 0) - player.go) * Math.min(1, dt * 12);
    if (angle.on) mode === 'surface' ? angle.tick(dt) : angle.stop();
    if (mode === 'cave') level.update(dt, clock, player, hurt, net.mates(), fight.struck);
    else updateMarket(dt);
    build.tick(dt);
  }
  if (mode === 'inside') return stepInside(dt, 0, 0);
  if (rest) player.y = world.groundY(rest.s.seat[0], rest.s.seat[1]) + seatAt(rest);
  if (sky.changed) { sky.changed = false; if (mode === 'surface' && !paused && !people.cur) toast({ rain: 'Rain moves in over the roofs', storm: 'Thunder, close by', snow: 'It begins to snow', mist: 'Mist comes up off the water', breeze: 'The wind picks up', aurora: 'Green light spills across the sky', clear: 'The sky clears' }[sky.kind]); }
  world.mood.off = S.spook === false;
  if (mode !== 'surface') world.mood.place(level?.lair?.mood || (level?.woody ? 'gloam' : 'cave'));
  world.mood.update(real, player.x, player.z, sky.hour, mode === 'surface' ? sky.p : null);
  if (mode === 'surface') world.life.update(paused ? 0 : dt, player.x, player.z, sky.late, sky.p, world.mood.at, world.hasWater());
  if (mode === 'surface') { const f = camera.getWorldDirection(pv), fl = hyp(f.x, f.z) || 1; Object.assign(eye, { x: camera.position.x, z: camera.position.z, fx: f.x / fl, fz: f.z / fl, hush: people.cur || null, hide: fest.hides }); world.update(dt, clock, build.on ? build.cam.x : player.x, build.on ? build.cam.z : player.z, sparks, eye, sky.p.rain); { const m = net.mayor(), h = {}; for (const p of net.live()) if (p.talk && p.w[0] === 'o') h[p.talk - 1] = p; people.follow(m?.v || null, h); } people.update(dt, clock, player, eye, !paused && !build.on && !rest); spotLife(dt);
    if (!paused) travel.tick(dt);
    if (!paused) for (const s of spotsBy()) if (!S.seen.includes(s.id) && near(s, Math.max(6, s.r + 3))) { S.seen.push(s.id); banner(s.n); spotAt = clock; audio.chime(); S.coins += 20; toast(`${COIN} +20 for a new place`); save(); } }
  sky.update(paused && !build.on ? 0 : dt, camera, mode === 'surface', d => { shake = Math.max(shake, .1 / d); });
  world.soul.update(mode === 'surface' && !paused ? dt : 0, player.x, player.y, player.z, sky, camera, mode === 'surface' && !paused && !build.on && !people.cur && !angle.on, world.quiet);
  if (mode === 'cave') people.voices(dt, player, !paused);
  tale.update(paused ? 0 : dt, clock, !paused && !build.on); witch.update(paused ? 0 : dt, clock, !paused && !build.on && !rest); mourn.update(paused ? 0 : dt, clock, !paused && !build.on && !rest); gloam.update(paused ? 0 : dt); lairs.update(paused ? 0 : dt); if (mode !== 'inside') cookbook.update(paused ? 0 : dt);
  eerie.update(paused ? 0 : dt, !paused && !build.on && !rest);
  evening.update(paused ? 0 : dt, clock, !paused && !build.on); shops.update(paused ? 0 : dt, clock, !paused && !build.on);
  if (mode === 'surface') { dogs.friends(net.live()); dogs.tick(dt); dogs.update(paused ? 0 : dt, clock, !paused && !build.on && !rest); }
  if (mode === 'cave') vault.update(paused ? 0 : dt); eggs.update(dt, clock, paused); motes.update(dt); sparks.update(dt); fight.update(paused ? 0 : dt, real); decals.update(dt);
  if (mode === 'surface') fest.update(paused ? 0 : dt, clock, paused); night.update(dt, paused); armory.update(paused ? 0 : dt); odd.update(paused ? 0 : dt, clock, paused);
  /* at speed the body points along its path and only leans towards where you steer; slowly, it simply turns */
  let turn = player.ry - player.face; turn = Math.atan2(Math.sin(turn), Math.cos(turn)); if (player.go > .3 && feel.v > 2.4 && player.dash <= 0 && !feel.skid && !rest) { let q = feel.way - player.face; q = Math.atan2(Math.sin(q), Math.cos(q)); if (Math.abs(q - turn) < 2.4) turn = q * .6 + turn * .4; } player.face += turn * (1 - Math.exp(-dt * (feel.skid ? 11 : 18)));
  const sw = player.swing > 0 ? player.swing / (player.swingD || .25) : 0;
  let em = null; if (player.emT > 0) { player.emT -= dt; if (player.go > .4) player.emT = 0; else em = emote(player.em, player.emD - player.emT); }
  const talkTo = people.cur, pose = HP; pose.yaw = (em?.[5] || 0) + (player.go < .1 && !talkTo ? Math.sin(clock * .5) * Math.max(0, Math.sin(clock * .23)) * .6 : 0); pose.pitch = (em?.[6] || 0) + (rest ? .18 : 0); pose.mouth = em && player.em !== 'bow' ? .6 : 0; pose.left = em ? em[1] : rest ? (rest.s.id === 'swing' ? 1.5 : 0) : 0; pose.dye = null;
  pose.sit = !!rest; pose.kick = rest?.s.id === 'swing'; pose.floor = rest ? seatAt(rest) : 0; pose.slope = player.go > .1 ? player.grade || 0 : 0; pose.ground = rest || em?.[3] ? null : sole; Crowd.act = deed(paused ? 0 : dt);
  hero.begin(); boards(dt); hero.put(player.x, player.y + plank + (em?.[3] || 0), player.z, player.face + (em?.[4] || 0) + (sw > 0 ? swingTurn(player.swingK || 0, 1 - sw) : 0), 1.12, player.step, player.go, em ? em[0] : rest ? (rest.s.id === 'swing' ? 1.5 : 0) : 0, player.inv > 0 && hurtK > .05 ? .8 : 0, em?.[2] || 0, pose); hero.end();
  U.uHero.value.set(player.x, player.y + .9, player.z);
  const fl = 1 + Math.sin(clock * 9) * .04 + Math.sin(clock * 23) * .025, lx = player.x + Math.sin(player.face - .8) * .55, lz = player.z + Math.cos(player.face - .8) * .55;
  if (mode === 'cave') { U.uDynP.value[0].set(lx, player.y + 1.9, lz, 10 + S.up.light * 2.6 + (S.flags.reunited || S.flags.released ? 3 : 0)); const k = (1.75 + S.up.light * .5) * fl; U.uDynC.value[0].set(k, k * .60, k * .27, 0); }
  else { U.uDynP.value[0].set(lx, player.y + 1.8, lz, 7.5 + S.up.light); const g = glow(S); U.uDynC.value[0].set(g[0] * fl, g[1] * fl, g[2] * fl, 0); }

  /* scenes glide in and out; walking about, the camera is fixed to the hero */
  const g2 = camGoal(dt), scene = people.cur || rest || build.on || eggs.show || fest.on || homely.show; view.tie = scene ? 0 : Math.min(1, view.tie + dt / .9); const pull = scene ? 3.4 : 3.4 + view.tie ** 2 * 40, kk = view.tie >= 1 ? 1 : 1 - Math.exp(-dt * pull); camPos.lerp(g2, kk); camAt.lerp(look, kk);
  nudge.update(dt); litter.update(dt); shake = Math.max(0, shake - dt * 1.4); hurtK = Math.max(0, hurtK - dt * 3.5);
  camera.position.copy(camPos); camera.position.x += Math.sin(clock * 71) * shake * .5; camera.position.y += Math.sin(clock * 83) * shake * .4; camera.position.x += nudge.x; camera.position.y += nudge.y; camera.position.z += nudge.z; camera.lookAt(camAt); camera.updateMatrixWorld();
  soundscape(paused ? 0 : dt); net.tick(dt, clock); prepare(real);
  drawSpirits();

  current = paused || build.on || people.cur ? null : interaction() || (mode === 'surface' ? people.cat(player) : null);
  feel.hold(dt, keys.has('e'), current, useNow);
  ui.update(dt, current, feel.ring); first.update(dt); apron.update(dt);

  /* the arrow turns with you, so the small map keeps up while you move */
  if ((mapT -= dt) < 0 && !$('bigmap').classList.contains('on')) { mapT = player.go > .05 || Math.abs(view.sy - mapY) > .02 ? .1 : .3; mapY = view.sy; drawMap($('miniC'), false); }
  if ((hudT -= dt) < 0) {
    hudT = .2; if (mode === 'surface') seeTown();
    const p = level?.lair ? level.lair.n : level?.wild ? 'The Gloamwood' : mode === 'cave' ? `Hollow, floor ${level.depth}` : near(W.WOOD, 11) ? 'Edge of the Gloamwood' : (W.PLACES.find(q => near(q, q.r))?.name || 'Countryside');
    if (p !== place) { if (place && first.step > 1 && mode === 'surface' && p !== 'Countryside' && !paused && clock - spotAt > 3) banner(p); place = p; $('place').textContent = p; if (mode === 'surface') motes.goal.set(REGION[p] ?? 0xc8e070).multiplyScalar(.8); }
    if (mode === 'surface') world.mood.place(p);
    hud();
  }
}
function draw() {
  if (mode === 'inside') { const F = gfx.P.final.uniforms, d = inner.decor.on; F.uSat.value = 1; F.uDof.value = d ? 0 : inner.lean > .3 ? .5 : 0; F.uNear.value = d ? 0 : inner.lean > .3 ? .9 : 0; F.uTilt.value = 0; F.uHurt.value = 0; const t = inner.target; return gfx.render(inner.scene, d ? 14 : inner.lean > .3 ? .40 : t ? Math.max(.7, Math.hypot(t.x - camera.position.x, t.y - camera.position.y, t.z - camera.position.z)) : 3, { fog: inner.fog, range: inner.range }); }
  U.uTalk.value = people.cur ? 1 : 0; gfx.P.final.uniforms.uNear.value = people.cur ? 2.2 : 0; gfx.P.final.uniforms.uSat.value = (1 + (world.mood.sat - 1.2) * .5) * (1 - .42 * mourn.gloom);
  gfx.P.final.uniforms.uDof.value = people.cur ? .5 : 0; gfx.P.final.uniforms.uTilt.value = people.cur ? .1 : 0;
  const cave = mode === 'cave', src = cave ? level : world;
  gfx.P.final.uniforms.uHurt.value = Math.max(hurtK, S.hp < maxHp() * .25 ? .35 + Math.sin(clock * 5) * .12 : 0);
  gfx.lod = cave ? caveLod : world.detail; if (!cave) world.detail.update(camera.position, build.on ? camAt : U.uHero.value, 1 / 60, gfx.fresh);
  gfx.render(src.scene, camera.position.distanceTo(build.on || people.cur || fest.on || homely.show ? camAt : U.uHero.value), { water: !cave && world.seesWater(camera, clock) ? world.water : null, fog: src.fog, range: src.range });
}
/* the small number in the corner, for whoever wants it */
let mEl = null, mAt = 0; function meter(raw) { if (!S.meter) { if (mEl) mEl.hidden = true; return; } if (!mEl) { mEl = document.createElement('div'); mEl.id = 'rate'; document.body.append(mEl); } mEl.hidden = false; if ((mAt += raw) < .5 && raw) return; mAt = 0; mEl.textContent = `${Math.round(pace.fps) || '…'} a second · slowest ${pace.slowest} ms · ${pace.level.n}`; }
function loop(now) {
  pace.rest = paused && started; pace.still = paused || !(player.go > .05);
  if (!self.__lwManual && pace.skip(now)) return requestAnimationFrame(loop);
  const t = now / 1000, raw = Math.max(0, t - last); last = t; pad(raw); step(even(raw, pace.beat)); draw(); pace.tick(raw); meter(raw);
  if (!self.__lwManual) requestAnimationFrame(loop);
}
hud(); step(.016); rush(700, W.SPAWN.x, W.SPAWN.z); gfx.warm(world.scene, world.detail); people.face('haru'); draw(); document.body.classList.add('ready');
requestAnimationFrame(loop);
if (Array.isArray(S.where) && world.open(+S.where[0], +S.where[1])) { player.x = +S.where[0]; player.z = +S.where[1]; player.y = world.groundY(player.x, player.z); snapCamera(); }
else if (homely.at.on && !S.landAt) { homely.stand(2.2); snapCamera(); }
/* the title is the picture: dusk on your own land. A new world simply begins there; an old one goes back to where it was left */
if (world.open(LOOK.x, LOOK.z)) { stage = data ? { x: player.x, z: player.z, yaw: view.yaw } : { }; player.x = LOOK.x; player.z = LOOK.z; player.y = world.groundY(LOOK.x, LOOK.z); player.ry = player.face = LOOK.yaw + Math.PI; view.yaw = LOOK.yaw; view.pitch = .045; sky.stage = 5.75; snapCamera(); }
setInterval(() => started && save(), 8000);
/* once per world: there is far more than the town */
setInterval(() => { if (S.roads || !started || paused || S.intro !== 9 || mode !== 'surface' || people.cur || rest || build.on) return; S.roads = 1; banner('The roads are open'); toast(coarse ? 'Tap the map to see how far they go' : 'Press M to see how far they go'); }, 6000);
window.__lw = { shops, lairs, get homely() { return homely; }, get bed() { return bed; }, armory, hero, weight, ramble, labor, litter, nudge, toys, bend,
  panels: { smith: smithPanel, bench: benchPanel, shop: shopPanel, rest: restPanel, cave: cavePanel },
  night, fest, odd, trip, feel, keys, act, maxHp,
  gloam, witch, mourn, maps, interaction,
  travel, onPlot,
  setDist: d => { S.cam.dist = dist = d; }, angle, pad, ui, book, quests, first, apron, keep, dogs, tale, eerie, evening, cookbook, gloam, eggs, vault, trades, KINDS, net, fight, decals, kill, inner, get paused() { return paused; }, S, player, world, spirits, gfx, build, people, sky, view, SPOTS, useSpot, stand, journal, get rest() { return rest; }, get current() { return current; }, use: () => useNow(), set dist(v) { dist = v; }, camera, get level() { return level; }, get mode() { return mode; }, goDown, goSurface, attack, hurt, step, draw, hud, snapCamera, get pr() { return pr; } };

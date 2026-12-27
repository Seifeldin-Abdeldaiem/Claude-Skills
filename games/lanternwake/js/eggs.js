/* Eggs to find, a blue fire to warm them, and the companions that hatch and walk with you.
   Also buried treasure, which companions can smell. One of each kind; what you find is yours for good. */
import * as THREE from 'three';
import { surf } from './gfx.js';
import { Crowd } from './chars.js';
import { D } from './decals.js';
import { ic } from './icons.js';
import { KINDS, kindOf, eggGeo, shellGeo, nestGeo, flameGeo, petGeo } from './critters.js';
import { hyp } from './mb.js';
import { ahead } from './ahead.js';
import { Pen, PAL, tone } from './brush.js';

export const HEARTH = { x: -10, z: 15.5 }, WARM = 45;
export const freshEggs = () => ({ got: {}, bag: [], fire: null, pals: {}, out: null, spot: KINDS.map(() => Math.random() * 60 | 0), far: 1, dig: null, digs: 0 });
export function mendEggs(S) { const old = S.eggs?.far === 1, f = freshEggs(), e = S.eggs = Object.assign(f, S.eggs && typeof S.eggs === 'object' ? S.eggs : {}); /* a save from the days when nests lay in the open: what is not found yet moves to a better place */ if (!old) { e.spot = freshEggs().spot; e.far = 1; } e.bag = e.bag.filter(kindOf); if (e.out && !e.pals[e.out]) e.out = null; if (e.fire && !kindOf(e.fire.k)) e.fire = null; }
const SIZE = .60, PET = .60;

/* freshly turned earth: a low heap and the clods that rolled off it */
const UP = new THREE.Vector3(0, 1, 0), clods = () => { const p = new Pen(); p.rock(0, .03, 0, [.27, .15, .25], 61, tone(PAL.earth, 1.04), 0, .62, 3); for (let i = 0; i < 15; i++) { const a = i * 2.4, d = .06 + i * .029, s = .11 - i * .0045; p.rock(Math.cos(a) * d, .20 - d * .40, Math.sin(a) * d, [s * 1.2, s * .8, s], 70 + i, tone(PAL.earth, .88 + (i % 4) * .10), 0, .56, 1); } return p.geo(); };

export function initEggs(G) {
  const { S, world, player, decals, sparks, sfx, audio, toast, banner, camera, gfx } = G, E = () => S.eggs, mat = surf('solid', { still: 1, nocut: 1 }), wild = [];
  const mk = (geo, scene, s = 1) => { const m = new THREE.Mesh(geo, mat); m.castShadow = m.receiveShadow = true; m.scale.setScalar(s); scene?.add(m); return m; };
  let NEST = null; const nest = () => NEST ??= nestGeo(), geos = {}, egg = (k, c = 0) => geos[k + c] ??= eggGeo(k, c);

  /* ---- nests ---- */
  function place(k, x, y, z, scene, cave) { const g = new THREE.Group(), n = mk(nest(), g, .56), e = mk(egg(k.id), g, .36); void n; e.position.y = .02; g.position.set(x, y, z); g.rotation.y = x * 3; scene.add(g); wild.push({ k, x, y, z, g, e, cave, t: Math.random() * 4 }); }
  function outdoors() { KINDS.forEach((k, i) => { if (!k.at || E().got[k.id] || wild.some(w => w.k === k)) return; const a = k.at[E().spot[i] % k.at.length]; place(k, a[0], world.groundY(a[0], a[1]), a[1], world.scene, false); }); }
  function clear(cave) { for (let i = wild.length - 1; i >= 0; i--) if (wild[i].cave === cave) { wild[i].g.removeFromParent(); wild.splice(i, 1); } }
  function floor(level) { clear(true); if (level.wild || level.lair) return; for (const k of KINDS) { if (!Array.isArray(k.cave) || E().got[k.id] || Math.random() < .45 || level.boss || level.depth < k.cave[0] || (level.depth > k.cave[1] && Math.random() < .5)) continue; /* in a corner, with rock on two sides at least */ const rock = (x, z) => [[2, 0], [-2, 0], [0, 2], [0, -2]].filter(([a, b]) => !level.walkable(x + a, z + b)).length; for (let t = 0; t < 1200; t++) { const x = Math.random() * 80 - 40, z = Math.random() * 80 - 40; if ((t > 900 || rock(x, z) > 1) && [[0, 0], [.7, 0], [-.7, 0], [0, .7], [0, -.7]].every(([a, b]) => level.walkable(x + a, z + b)) && hyp(x - level.up.x, z - level.up.z) > 18) { place(k, x, 0, z, level.scene, true); break; } } } warp(); }
  function king(x, z, level) { const k = kindOf('gold'); if (!E().got.gold && !wild.some(w => w.k === k)) { place(k, x, 0, z, level.scene, true); toast('Something round rolls out from behind the throne'); } }
  function take(w) { E().got[w.k.id] = 1; E().bag.push(w.k.id); w.e.removeFromParent(); w.gone = 1; wild.splice(wild.indexOf(w), 1); if (!w.cave) setTimeout(() => w.g.removeFromParent(), 20000); sfx.get(); audio.chime(); sparks.burst(w.x, w.y + .6, w.z, w.k.c, 34, 2.6, 1.1, .22, 0); banner(w.k.egg); toast(Object.keys(E().got).length === 1 ? 'Warm it at the blue hearth in the city square' : `${Object.keys(E().got).length} of 12 found`); G.save(); G.hud(); }

  /* ---- the hearth ---- */
  const base = world.groundY(HEARTH.x, HEARTH.z), flame = mk(flameGeo(), world.scene); flame.position.set(HEARTH.x, base, HEARTH.z); flame.castShadow = false; const hot = mk(egg('moss'), world.scene, SIZE); hot.visible = false; let hotK = '';
  const left = () => E().fire ? Math.max(0, E().fire.at - (S.time || 0)) : 0;
  function setHot(k, c) { if (hotK === k + c) return; hotK = k + c; hot.geometry = egg(k, c); }

  /* ---- hatching: a short scene of its own ---- */
  let show = null; const shell = [mk(egg('moss'), world.scene, SIZE), mk(egg('moss'), world.scene, SIZE)]; shell.forEach(m => m.visible = false);
  function hatch() { const f = E().fire; if (!f || left() > 0 || show) return; const k = kindOf(f.k), a = .75; show = { k, t: 0, n: 0, a, crowd: null, x: HEARTH.x + Math.sin(a) * 1.55, z: HEARTH.z + Math.cos(a) * 1.55 }; const r = 3.1; player.x = HEARTH.x + Math.sin(a) * r; player.z = HEARTH.z + Math.cos(a) * r; player.ry = a + Math.PI; petGeo(k.id); G.hush(true); }
  function scene(dt, clock) {
    const s = show, y0 = base + .92; s.t += dt; const t = s.t; hot.visible = t < 2.9;
    const beats = [.5, 1.3, 2.1]; if (s.n < 3 && t > beats[s.n]) { s.n++; setHot(s.k.id, s.n); sfx.tap(); if (s.n > 1) sfx.crack(); sparks.burst(HEARTH.x, y0 + .5, HEARTH.z, 0xfff0b8, 8 * s.n, 2, .5, .16, 2); }
    const w = s.n ? Math.max(0, 1 - (t - beats[s.n - 1]) / .55) : 0; hot.position.set(HEARTH.x, y0 + Math.abs(Math.sin(w * 9)) * .09 * w, HEARTH.z); hot.rotation.set(Math.sin(t * 34) * .16 * w, s.a, Math.cos(t * 29) * .16 * w);
    if (t > 2.6 && t < 2.9) hot.scale.setScalar(SIZE * (1 + (t - 2.6) * .5));
    if (t > 2.9 && !s.crowd) { sfx.hatch(); s.crowd = new Crowd(petGeo(s.k.id), 1, world.scene); shell.forEach((m, i) => { m.geometry = shellGeo(s.k.id, i); m.visible = true; }); sparks.burst(HEARTH.x, y0 + .4, HEARTH.z, s.k.c, 70, 5, 1.2, .26, 1.5); sparks.burst(HEARTH.x, y0 + .4, HEARTH.z, 0xfff4c8, 40, 3, 1.5, .18, -.4); decals.play(D.ring, HEARTH.x, y0 + .1, HEARTH.z, 3.2, 0xfff0b0, .7); decals.play(D.beam, HEARTH.x, y0, HEARTH.z, 2.2, 0xfff0c0, .8); hot.scale.setScalar(SIZE); G.shake(.12); }
    if (s.crowd) { const u = t - 2.9, k = Math.min(1, u / .5), j = Math.min(1, Math.max(0, (u - 1.15) / .55)), g = world.groundY(s.x, s.z), pop = 1 + Math.sin(Math.min(1, u / .45) * 3.14) * .22, hop = j > 0 && j < 1 ? Math.sin(j * 3.14) * .7 : 0, joy = u > 1.9 ? Math.abs(Math.sin((u - 1.9) * 7)) * .16 * Math.max(0, 1 - (u - 1.9) / 1.6) : 0; const x = HEARTH.x + (s.x - HEARTH.x) * j, z = HEARTH.z + (s.z - HEARTH.z) * j, y = y0 - .05 + (g - y0 + .05) * j + hop + joy + (s.k.fly || 0) * j; if (j >= 1 && !s.landed) { s.landed = true; sfx.pet(s.k.v); decals.play(D.puff, s.x, g + .2, s.z, .7, 0xd8c8a8, .5); } s.crowd.begin(); s.crowd.put(x, y, z, s.a, PET * k * pop, clock * 8, j > 0 && j < 1 ? 1 : 0, 0, u < .3 ? 1 - u / .3 : 0, 0, { yaw: Math.sin(clock * 3) * .2, pitch: -.1 }); s.crowd.end(); shell.forEach((m, i) => { const q = Math.min(1, u * 1.4); m.position.set(HEARTH.x + (i ? .55 : -.2) * q, y0 - .03 + (i ? Math.sin(q * 3.14) * 1.1 - q * .16 : 0), HEARTH.z + (i ? .3 : -.1) * q); m.rotation.set(i ? q * 2.6 : 0, s.a, i ? q * 1.4 : 0); m.scale.setScalar(SIZE * (i && u > 1.5 ? Math.max(.001, 1 - (u - 1.5)) : 1)); });
      if (u > 2.2 && !s.asked) { s.asked = true; naming(s.k, true); } }
  }
  function born(name) { const s = show, k = s.k; E().pals[k.id] = { name, love: 0 }; E().fire = null; E().out = k.id; s.crowd.m.removeFromParent(); shell.forEach(m => m.visible = false); show = null; pet = null; follow(); pet.x = s.x; pet.z = s.z; pet.ry = s.a; G.hush(false); toast(`${ic('heart')} ${k.perk}`); G.save(); G.hud(); }
  function naming(k, first) {
    G.openPanel(first ? `A ${k.n} hatched` : k.n, `<div class="petname"><img src="${pic(k, true)}" alt=""><div><p>${k.perk}.</p><input id="petn" maxlength="14" value="" autocomplete="off" aria-label="Name"><button class="big" id="petok">${first ? 'Welcome home' : 'Save name'}</button></div></div>`, () => { const f = G.$('petn'), done = () => { const n = f.value.replace(/[<>&"'`]/g, '').trim().slice(0, 14) || k.n; if (first) { if (show) born(n); } else { E().pals[k.id].name = n; G.save(); } G.closePanel(); if (!first) book(); }; f.value = first ? k.n : E().pals[k.id].name; f.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') done(); }; G.$('petok').onclick = done; if (!G.touch) { f.focus(); f.select(); } });
  }
  const closed = () => { if (show?.asked) born(show.k.n); };

  /* ---- companions ---- */
  let pet = null; const others = new Map();
  function follow() { const id = E().out; if (!id) { pet?.crowd.m.removeFromParent(); pet = null; return; } if (pet?.id === id) return; pet?.crowd.m.removeFromParent(); pet = body(id); warp(); }
  const body = id => ({ id, k: kindOf(id), x: player.x, z: player.z, y: player.y, ry: 0, ph: 0, go: 0, hop: 0, idle: 0, yaw: 0, crowd: new Crowd(petGeo(id), 1) });
  function warp() { if (pet) { const a = player.ry + 2.6; pet.x = player.x + Math.sin(a) * 1.1; pet.z = player.z + Math.cos(a) * 1.1; pet.y = player.y; if (!G.walk(pet.x, pet.z)) { pet.x = player.x; pet.z = player.z; } } }
  function walk(q, tx, tz, ty, dt, clock, scene, stay = .9) {
    let dx = tx - q.x, dz = tz - q.z, d = hyp(dx, dz); if (d > 14) { q.x = tx; q.z = tz; q.y = ty; d = 0; } const v = d > stay ? Math.min(10, (d - stay) * 4.2 + 1.2) : 0; let sx = v ? dx / d * v * dt : 0, sz = v ? dz / d * v * dt : 0; if (v && hyp(sx, sz) > d) { sx = dx; sz = dz; } if (G.walk(q.x + sx, q.z + sz) || !G.walk(q.x, q.z)) { q.x += sx; q.z += sz; } else if (G.walk(q.x + sx, q.z)) q.x += sx; else if (G.walk(q.x, q.z + sz)) q.z += sz;
    q.go += (Math.min(1, v / 5) - q.go) * Math.min(1, dt * 10); q.ph += v * dt * 3.6; const want = v > .3 ? Math.atan2(dx, dz) : q.face ?? q.ry; let a = want - q.ry; a = Math.atan2(Math.sin(a), Math.cos(a)); q.ry += a * Math.min(1, dt * 9); q.hop = Math.max(0, q.hop - dt); const g = G.ground(q.x, q.z), fly = q.k.fly || 0; q.y += (g - q.y) * Math.min(1, dt * 12);
    if (q.crowd.m.parent !== scene) scene.add(q.crowd.m); const y = q.y + (fly ? fly + Math.sin(clock * 2.6 + q.x) * .10 : Math.abs(Math.sin(q.ph * .5)) * .10 * q.go) + Math.abs(Math.sin(q.hop * 8)) * .32 * Math.min(1, q.hop * 3); q.crowd.m.visible = true; q.crowd.begin(); q.crowd.put(q.x, y, q.z, q.ry, PET, q.ph, q.go, 0, 0, q.go * .10, { yaw: q.go < .2 ? Math.sin(clock * .7 + q.x) * .4 : 0, pitch: q.nose ? .5 + Math.sin(clock * 9) * .1 : 0, mouth: q.hop > 0 ? .5 : 0 }); q.crowd.end();
  }
  let bite = 2, stroke = 0;
  function pat() { stroke = 1.2; pet.hop = 1.1; pet.face = Math.atan2(player.x - pet.x, player.z - pet.z); player.ry = pet.face + Math.PI; sfx.pet(pet.k.v); const p = E().pals[pet.id]; p.love++; sparks.burst(pet.x, pet.y + 1.1, pet.z, 0xff7a9a, 10, 1.1, 1.1, .20, -1.2); if (p.love === 10) toast(`${ic('heart')} ${p.name} adores you`); player.em = 'bow'; }

  /* ---- buried treasure ---- */
  let mound = null, digT = 4;
  function bury() { for (let t = 0; t < 60; t++) { const a = Math.random() * 6.283, r = 30 + Math.random() * 45, x = player.x + Math.cos(a) * r, z = player.z + Math.sin(a) * r, p = world.snap(x, z); if (p && ['grass', 'sand'].includes(world.under(...p)) && Math.hypot(...p) > 40 && Math.abs(p[0]) < 95 && Math.abs(p[1]) < 100) { E().dig = [+p[0].toFixed(1), +p[1].toFixed(1)]; return; } } }
  function dig() { const [x, z] = E().dig, y = world.groundY(x, z), n = ++E().digs, c = Math.round((30 + Math.random() * 40 + Math.min(60, n * 3)) * (perk('coral') ? 1.5 : 1) * (1 + G.trades.lv('hunt') * .1)); E().dig = null; digT = 70 + Math.random() * 50; mound.visible = false; sfx.dig(); setTimeout(() => sfx.chest(), 260); decals.play(D.puff, x, y + .3, z, 1.3, 0x9a7a50, .7); sparks.burst(x, y + .5, z, 0xffd060, 50, 5, 1, .24, 5); S.coins += c; toast(`${ic('coin')} +${c} buried coins`); const it = ['ember', 'herb', 'rice', 'fish'][Math.random() * 4 | 0]; G.give(it, 1 + (Math.random() * 3 | 0)); G.trades.did('hunt', 3); if (pet) { pet.hop = 1.2; sfx.pet(pet.k.v); } G.save(); G.hud(); }

  const perk = id => E().out === id && !!E().pals[id];
  const heap = () => { if (!mound) { mound = mk(clods(), world.scene); mound.visible = false; } }; ahead(heap, 0, 18);
  function update(dt, clock, paused) {
    const surface = G.mode === 'surface'; if (show) scene(dt, clock);
    if (surface) {
      const f = E().fire; flame.rotation.y = clock * .4; const q = 1 + Math.sin(clock * 11) * .06 + Math.sin(clock * 17) * .04; flame.scale.set(1, q, 1); const d = hyp(player.x - HEARTH.x, player.z - HEARTH.z); if (d < 34 && Math.random() < dt * 26) { const a = Math.random() * 6.283; sparks.burst(HEARTH.x + Math.cos(a) * .6, base + 1.0, HEARTH.z + Math.sin(a) * .6, Math.random() < .3 ? 0x8fe4ff : 0x1f7dff, 1, .35, .8, .55, -2.6); }
      if (!show) { hot.visible = !!f; if (f) { const r = left(); setHot(f.k, r > 0 ? r < WARM * .33 ? 1 : 0 : 2); const w = r > 0 ? (Math.sin(clock * .9) > .86 ? .07 : 0) : .10; hot.position.set(HEARTH.x, base + .92, HEARTH.z); hot.rotation.set(Math.sin(clock * 21) * w, clock * .1, Math.cos(clock * 17) * w); if (r <= 0) { if (d < 26) decals.hold(D.mark, HEARTH.x, base + .16, HEARTH.z, 2.3, 0x9ff0ff, .5, 0, 0, .8); if (!f.told) { f.told = 1; toast(`${ic('egg')} The ${kindOf(f.k).egg} is ready to hatch`); if (d < 30) audio.from(HEARTH.x, HEARTH.z, () => sfx.crack()); } } } }
      if (!paused) { if (!E().dig) { if ((digT -= dt) < 0) { digT = 9; bury(); } } else { const [x, z] = E().dig, r = hyp(player.x - x, player.z - z), y = world.groundY(x, z); heap(); mound.visible = r < 40; if (mound.position.x !== x || mound.position.z !== z) { mound.position.set(x, y, z); mound.quaternion.setFromUnitVectors(UP, new THREE.Vector3(world.groundY(x - .5, z) - world.groundY(x + .5, z), 1, world.groundY(x, z - .5) - world.groundY(x, z + .5)).normalize()); } if (r < 22 && Math.random() < dt * 4) sparks.burst(x + (Math.random() - .5) * .6, y + .3, z + (Math.random() - .5) * .6, 0xffe08a, 1, .3, 1.2, .24, -.8); } }
    }
    for (const w of wild) { if (w.cave !== (G.mode === 'cave')) continue; const d = hyp(w.x - player.x, w.z - player.z), seen = w.cave || d < 44; if (w.g.visible !== seen) w.g.visible = seen; if (d > 34) continue; w.t += dt; const j = Math.max(0, Math.sin(w.t * 1.1) - .82) * 5; w.e.rotation.set(Math.sin(w.t * 26) * .07 * j, w.t * .15, Math.cos(w.t * 23) * .07 * j); /* nothing shines and nothing points: whoever is right beside it hears it knock */ if (d < 6 && j > .4 && !w.tap) { w.tap = 1; audio.from(w.x, w.z, () => sfx.tap()); } else if (j <= 0) w.tap = 0; }
    if (!pet && E().out) follow(); if (!pet) return; if (G.mode === 'inside') { pet.crowd.m.visible = false; return; }
    stroke -= dt; let tx = player.x - Math.sin(player.ry) * 1.3 + Math.cos(player.ry) * .8, tz = player.z - Math.cos(player.ry) * 1.3 - Math.sin(player.ry) * .8, stay = .55; pet.nose = false; if (player.go > .2) pet.face = undefined;
    if (stroke > 0) { tx = pet.x; tz = pet.z; }
    else if (surface && E().dig && !show) { const [x, z] = E().dig, r = hyp(player.x - x, player.z - z); if (r < 24) { const k = Math.min(1, 5.5 / Math.max(r, .1)); tx = player.x + (x - player.x) * k; tz = player.z + (z - player.z) * k; pet.nose = hyp(pet.x - x, pet.z - z) < 1.6 || pet.go < .3; pet.face = Math.atan2(x - pet.x, z - pet.z); if ((pet.sniff = (pet.sniff || 0) - dt) < 0) { pet.sniff = 2.4; audio.from(pet.x, pet.z, () => sfx.pet(pet.k.v, r < 6 ? 1 : 0)); if (!pet.said) { pet.said = 1; toast(`${E().pals[pet.id].name} smells something. Follow!`); } } } }
    else if (G.mode === 'cave' && !paused) { bite -= dt; const z = G.fight.target; if (z && hyp(z.x - player.x, z.z - player.z) < 7) { if (bite < .5) { tx = z.x; tz = z.z; stay = .8; } if (bite < 0) { bite = 2.4; const dx = z.x - pet.x, dz = z.z - pet.z, d = hyp(dx, dz) || 1; if (d < 2.4) { pet.hop = .4; G.fight.nip(z, .45, dx / d * 3, dz / d * 3, pet.k.c); audio.from(pet.x, pet.z, () => sfx.pet(pet.k.v)); } } } }
    walk(pet, tx, tz, player.y, paused ? 0 : dt, clock, G.scene, stay);
  }
  /* a friend's companion, drawn from what their game says they have out */
  function friend(p, dt, clock, scene, on) { let q = others.get(p.tag); const id = p.pet?.[0]; if (!on || !id) { if (q) { q.crowd.m.removeFromParent(); others.delete(p.tag); } return; } if (!q || q.id !== id) { q?.crowd.m.removeFromParent(); q = body(id); q.x = p.x; q.z = p.z; q.y = p.y; others.set(p.tag, q); } walk(q, p.x - Math.sin(p.ry) * 1.3 + Math.cos(p.ry) * .8, p.z - Math.cos(p.ry) * 1.3 - Math.sin(p.ry) * .8, p.y, dt, clock, scene, .55); }
  function gone(tag) { const q = others.get(tag); if (q) { q.crowd.m.removeFromParent(); others.delete(tag); } }

  /* ---- what the button offers ---- */
  const near = (o, r) => hyp(player.x - o.x, player.z - o.z) < r;
  function prompt() {
    const cave = G.mode === 'cave', w = wild.find(w => w.cave === cave && near(w, 1.45)); if (w) return [`${ic('egg')}Take the ${w.k.egg}`, () => take(w)]; if (cave) return null;
    if (E().dig && near({ x: E().dig[0], z: E().dig[1] }, 1.7)) return ['Dig here', dig];
    if (near(HEARTH, 3)) { const f = E().fire; if (f) { const r = left(); return r > 0 ? [`${ic('egg')}Warming: ${Math.ceil(r)} s`, () => toast('Resting at the inn passes the time too')] : [`${ic('egg')}Help it hatch`, hatch]; } if (E().bag.length) { const k = kindOf(E().bag[0]); return [`${ic('egg')}Warm the ${k.egg}`, () => { E().bag.shift(); E().fire = { k: k.id, at: (S.time || 0) + WARM }; sfx.flame(); sparks.burst(HEARTH.x, base + 1.3, HEARTH.z, 0x7fe6ff, 50, 3, 1.2, .24, -1); G.save(); G.hud(); }]; } return ['The egg hearth', book]; }
    return null;
  }
  const idlePrompt = () => pet && !show && player.go < .1 && stroke < 0 && near(pet, 2.1) ? [`${ic('heart')}Pet ${E().pals[pet.id].name}`, pat] : null;

  /* ---- the collection ---- */
  const pics = {}; function pic(k, grown) { const id = k.id + (grown ? 1 : 0); return pics[id] ??= gfx.thumb([[grown ? petGeo(k.id) : egg(k.id), mat]], 168, false, grown ? -.45 : 0).toDataURL(); }
  /* what to look for next, so the page is of use before the first egg is found */
  const clues = () => { const L = KINDS.filter(q => !E().got[q.id] && !E().pals[q.id]).slice(0, 2); return L.length ? `<h3>Clues</h3><div class="clues">${L.map(q => `<div><span>${q.hint}</span></div>`).join('')}</div>` : ''; };
  function book(sel) {
    const e = E(), n = Object.keys(e.pals).length, k = typeof sel === 'string' ? kindOf(sel) : null, state = q => e.pals[q.id] ? 3 : e.fire?.k === q.id ? 2 : e.got[q.id] ? 1 : 0, s = k ? state(k) : 0, p = k && e.pals[k.id];
    const info = !k ? `<p class="eginfo">${n ? 'Pick who walks with you. Each one helps in its own way.' : 'Twelve eggs lie hidden, eight around the island and four in the Hollow. Nothing marks them. Leave the roads, look behind things, and listen: up close they knock. Warm them at the blue hearth in the city square.'}</p>` : `<div class="eginfo"><b>${p ? p.name : s ? k.egg : 'Not found yet'}</b><small>${s === 3 ? `${k.n}. ${k.perk}.` : s === 2 ? 'Warming at the hearth.' : s === 1 ? 'In your bag. Warm it at the blue hearth.' : k.hint}</small>${p ? `<div><button id="egwalk">${e.out === k.id ? 'Stay home' : 'Walk together'}</button><button class="alt" id="egname">Rename</button></div>` : ''}</div>`;
    G.openPanel(`Eggs <span class="dim">${n}/12</span>`, `<div class="eggs">${KINDS.map(q => { const t = state(q); return `<button data-k="${q.id}" class="${t ? '' : 'un'}${k === q ? ' sel' : ''}${e.out === q.id ? ' out' : ''}" title="${t ? q.egg : 'Not found yet'}"><img src="${pic(q, t === 3)}" alt="${t === 3 ? e.pals[q.id].name : t ? q.egg : 'Not found yet'}"></button>`; }).join('')}</div>${info}${k ? '' : clues()}`, () => { G.$('panelBox').classList.add('wide'); document.querySelectorAll('#panelBox [data-k]').forEach(b => b.onclick = () => book(b.dataset.k)); const w = G.$('egwalk'); if (w) { w.onclick = () => { e.out = e.out === k.id ? null : k.id; follow(); if (e.out) sfx.pet(k.v); G.save(); book(k.id); }; G.$('egname').onclick = () => naming(k, false); } });
  }
  const dots = () => { const o = []; if (E().fire && left() <= 0) o.push([HEARTH.x, HEARTH.z, '#7fe6ff']); for (const w of wild) if (!w.cave && perk('moon') && hyp(w.x - player.x, w.z - player.z) < 32) o.push([w.x, w.z, '#ffffff']); if (perk('moon') && E().dig) o.push([...E().dig, '#ffd34a']); return o; };
  outdoors(); follow();
  return { others, update, floor, leaveCave: () => { clear(true); warp(); }, king, prompt, idlePrompt, book: () => book(), perk, friend, gone, closed, dots, warp, get show() { return show; }, get wild() { return wild; }, get pet() { return pet; }, hatch, bury, base, card: () => E().out ? [E().out, E().pals[E().out].name] : null };
}
export { KINDS, kindOf };

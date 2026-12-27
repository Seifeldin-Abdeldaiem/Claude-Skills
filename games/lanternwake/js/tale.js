/* The teller: walks a player through story.js one step at a time, moves the lamplighter about, and puts street lamps out and on again.
   Progress is each player's own. Nothing here is shared with friends, so nobody can hold anybody up. */
import * as THREE from 'three';
import { figure, Crowd } from './chars.js';
import { WARM } from './build.js';
import { FOLK } from './folk.js';
import { STEPS, LAMPS, CHAPTERS, PAGES, RECAP, MITSU, LETTERS } from './story.js';
import { hyp } from './mb.js';

/* lights that cancel the baked glow of a lamp that has gone out; the light field reads this list whenever it is baked */
export const darkness = [];
const byId = Object.fromEntries(STEPS.map(s => [s.id, s]));
export const mendTale = S => { const t = S.tale && typeof S.tale === 'object' && !Array.isArray(S.tale) ? S.tale : {}, arr = v => Array.isArray(v) ? v : []; S.tale = { at: byId[t.at] ? t.at : null, on: t.on || null, f: t.f && typeof t.f === 'object' ? t.f : {}, asked: arr(t.asked).filter(i => FOLK[i]), help: arr(t.help).filter(i => FOLK[i]), dead: arr(t.dead).filter(i => LAMPS[i]), wait: +t.wait || 0, done: +t.done || 0, post: +t.post || 0 }; };

export function initTale(G) {
  const { S, world, player, people, dogs, audio, sfx, sparks, toast, banner, save, hud, sky } = G; mendTale(S);
  const Z = S.tale, face = (x, z) => Math.atan2(x - player.x, z - player.z), dist = (x, z) => hyp(player.x - x, player.z - z), snap = p => world.snap(...p) || p;

  /* ---- street lamps ---- */
  const posts = world.things('lamp').map(h => ({ h, x: h.m.elements[12], z: h.m.elements[14] })), V3 = new THREE.Matrix4(), white = new THREE.Color(1, 1, 1), out = new THREE.Color(.10, .115, .15);
  const lamps = LAMPS.map(([x, z]) => { let b = null, d = 1e9; for (const p of posts) { const q = hyp(p.x - x, p.z - z); if (q < d) { d = q; b = p; } } return { x: b.x, z: b.z, all: posts.filter(p => hyp(p.x - b.x, p.z - b.z) < .1) }; });
  /* the two hundred and seventh, by the mouth of the Hollow: there once the story is told */
  const LAST = world.snap(78.6, -68.4) || [78.6, -68.4], last = new THREE.InstancedMesh(...world.models('lamp')[0], 1); last.setMatrixAt(0, V3.makeTranslation(LAST[0], world.groundY(...LAST), LAST[1])); last.setColorAt(0, white); last.castShadow = true; last.computeBoundingSphere(); world.scene.add(last);
  let shown = '-', due = false;
  /* the seat outside the tea house, for whoever stays */
  const BX = -.62, BZ = -1.05, bench = new THREE.Group(); for (const [g, m] of world.models('bench')) { const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; bench.add(o); } bench.rotation.y = .5; bench.visible = false; world.scene.add(bench);
  function lampsNow() { const k = Z.dead.join() + (Z.done ? '!' : ''); if (k === shown) return; shown = k; darkness.length = 0; lamps.forEach((l, i) => { const d = Z.dead.includes(i); for (const p of l.all) { const c = d ? out : white; p.h.herd.tint(p.h.i, c.r, c.g, c.b); } if (d) darkness.push({ x: l.x, y: 2.6, z: l.z, c: WARM.map ? WARM.map(v => -v) : [-WARM.r, -WARM.g, -WARM.b], i: 2.6, r: 10, free: true }); }); last.visible = !!Z.done; if (Z.done) darkness.push({ x: LAST[0], y: 2.6, z: LAST[1], c: WARM, i: 3, r: 12, free: true }); due = true; }
  const setDead = (i, on) => { const a = Z.dead.indexOf(i); if (on && a < 0) Z.dead.push(i); else if (!on && a >= 0) Z.dead.splice(a, 1); lampsNow(); };
  function light(i) { const l = lamps[i]; setDead(i, false); sfx.wick(); sparks.burst(l.x, world.groundY(l.x, l.z) + 2.5, l.z, 0xffc070, 30, 1.4, 1.1, .22, -.5); player.ry = face(l.x, l.z); player.em = 'cheer'; player.emT = player.emD = .9; Z.f.lit = (Z.f.lit || 0) + 1; if (Z.f.lit === 1) T.after(1.6, () => toast('It catches. Far down the lane, a pole taps twice on the stone')); save(); }

  /* ---- the lamplighter ---- */
  const geo = figure({ seed: 77, kind: 'person', robe: 0x39465a, coat: 0x242a38, coatTrim: 0xb98a4a, pat: 'plain', sash: 0x9a5a34, hat: 'cone', hold: 'staff', hair: 0xd2ccc2, brow: 0xd2ccc2, style: 'short', skin: 0xe6bd97, eyes: 'happy', res: .028 });
  const M = { id: 'mitsu', geo, f: { get n() { return Z.f.named ? 'Mitsu' : 'The lamplighter'; }, job: 'Lamps', look: ['person'], plain: true }, c: new Crowd(geo, 1, world.scene), x: 0, z: 0, y: 0, ry: 0, face: 0, s: 1.16, k: 0, on: false, go: 0, ph: 0, to: null, mode: '' };
  const put = (x, z, o = {}) => { Object.assign(M, { x, z, y: ground(x, z), s: 1.16, to: null, on: true, mode: 'here', far: 0, t: 0 }, o); M.ry = M.face = o.ry ?? face(x, z) + Math.PI; }, gone = () => { M.on = false; M.mode = ''; };
  const ground = (x, z) => G.level ? 0 : world.groundY(x, z);
  function drawMitsu(dt, t) {
    if (M.mode === 'loom') { M.t += dt; const d = dist(M.x, M.z), f = Math.sin(player.ry) * (M.x - player.x) + Math.cos(player.ry) * (M.z - player.z); if (d < M.far || M.t > 45 || (M.t > 5 && f < 0)) { gone(); if (d < 24) sfx.pole(); T.warm(3.5); } }
    let mv = 0; if (M.to) { const dx = M.to[0] - M.x, dz = M.to[1] - M.z, d = hyp(dx, dz), s = Math.min(d, 1.5 * dt); if (d < .1) { M.to = null; if (M.mode === 'leave') gone(); } else { M.x += dx / d * s; M.z += dz / d * s; M.ry = Math.atan2(dx, dz); M.ph += s * 2.4; mv = 1; if ((M.tap = (M.tap || 0) - dt) < 0) { M.tap = 1.5; audio.from(M.x, M.z, () => sfx.pole(), 12); } } } else if (M.mode !== 'loom' && M.on && dist(M.x, M.z) < 7) M.ry = Math.atan2(player.x - M.x, player.z - M.z);
    M.k += ((M.on ? 1 : 0) - M.k) * Math.min(1, dt * (M.on ? 9 : 14)); M.go += (mv - M.go) * Math.min(1, dt * 8); let a = M.ry - M.face; a = Math.atan2(Math.sin(a), Math.cos(a)); M.face += a * Math.min(1, dt * 6); if (M.on) M.y += (ground(M.x, M.z) - M.y) * Math.min(1, dt * 12);
    const o = M.o ||= {}, talk = people.cur === M && people.talking; o.yaw = talk ? Math.sin(t * 1.7) * .09 : 0; o.pitch = M.mode === 'loom' ? -.12 : talk ? Math.sin(t * 3.1) * .05 : -.04 + Math.sin(t * .7) * .04; o.left = talk ? .3 + Math.sin(t * 2.1) * .22 : .05; o.mouth = talk ? .5 + .5 * Math.sin(t * 15) * Math.sin(t * 6.3) : 0;
    const home = G.level ? G.level.scene : world.scene; if (M.on && M.c.m.parent !== home) home.add(M.c.m);
    M.c.begin(); if (M.k > .02 && hyp(M.x - G.camera.position.x, M.z - G.camera.position.z) < 80 && G.mode !== 'inside') M.c.put(M.x, M.y, M.z, M.face, M.s * (.25 + .75 * M.k), M.ph, M.go, .16 + Math.sin(t * 1.1) * .03, 0, .05, o); M.c.end();
  }

  /* ---- a dog that shows you something: it runs ahead, waits, and looks back ---- */
  function follow(d, pts, on) { pts = pts.map(snap); T.lead = { d, pts, i: 0, on, t: 0 }; leg(); }
  function leg() { const l = T.lead, p = l.pts[l.i]; dogs.order(l.d, { x: p[0], z: p[1], v: Math.min(4.6, l.d.top * .75), t: 9e9, act: 'sit', keep: true, stay: .4 }); l.d.path = world.path(l.d.x, l.d.z, ...p); }
  function lead(dt) {
    const l = T.lead, d = l.d, p = l.pts[l.i], pd = dist(d.x, d.z); if (pd > 60 || G.mode !== 'surface') { d.goal = null; T.lead = null; return; } if (!d.goal && !(d.pet > 0)) leg(); if (!d.goal) return;
    const there = hyp(d.x - p[0], d.z - p[1]) < .8; d.goal.v = pd > 12 ? .01 : pd > 8 ? 2.4 : Math.min(4.8, d.top * .75); if (pd > 11 && (l.b = (l.b || 0) - dt) < 0) { l.b = 4.5; dogs.bark(d, 1, 1); d.want = Math.atan2(player.x - d.x, player.z - d.z); }
    if (there && pd < 5.5 && (l.t += dt) > .9) { l.t = 0; const i = l.i++; T.stopAt = p; if (l.i >= l.pts.length) { T.lead = null; } else T.after(1.6, () => T.lead === l && leg()); l.on(T, i, l.pts.length); }
  }

  /* ---- what story.js can ask for ---- */
  const jobs = []; /* [seconds, fn] */
  const grass = (() => { for (let r = 0; r < 12; r += .5) for (let a = 0; a < 6.28; a += .5) { const x = -31 + Math.cos(a) * r, z = -13 + Math.sin(a) * r; if (world.walkable(x, z) && world.walkable(x + 1, z) && world.under(x, z) === 'grass') return [x, z]; } return snap([-30, -12]); })();
  const T = {
    S, player, world, people, dogs, audio, sfx, sparks, toast, save, hud, give: G.give, face, stopAt: [0, 0], t: 0, lead: null, playing: 0, gather: 0, dig: grass, dig3: () => [grass[0], world.groundY(...grass) + .2, grass[1]], night: () => sky.night, step: null,
    talk: (v, text, o) => people.scene(v, text, o), speak: (text, o) => { M.to = null; M.ry = Math.atan2(player.x - M.x, player.z - M.z); player.ry = face(M.x, M.z); people.scene(M, text, o); }, back: t => people.back(t), stop: () => people.stop(), react: (v, k) => people.react(v, k),
    after: (s, f) => jobs.push([s, f]), eerie: (n, s) => G.eerie?.pulse(n, s), warm: (s = 2.5) => S.spook !== false && T.after(s, () => dogs.comfort()), calm: () => audio.quiet(14),
    lamp: i => [lamps[i].x, lamps[i].z], isDead: i => Z.dead.includes(i), deadCount: () => Z.dead.length, firstDead: () => { let b = null, m = 1e9; for (const i of Z.dead) { const d = dist(lamps[i].x, lamps[i].z); if (d < m) { m = d; b = i; } } return b === null ? null : T.lamp(b); },
    loom: (x, z, far) => { if (S.spook === false) return; const p = snap([x, z]); put(...p, { mode: 'loom', far, s: 1.36, t: 0, ry: face(...p) }); T.eerie(.35, 9); }, murphy: (x, z) => { const p = snap([x, z]), m = dogs.by.murphy; dogs.order(m, { x: p[0], z: p[1], v: 4.4, t: 240, act: 'sit', keep: true, face: { x: p[0], z: p[1] - 9 } }); if (hyp(m.x - p[0], m.z - p[1]) > 26 && dist(m.x, m.z) > 16) { const q = snap([p[0] + 1, p[1] + 3]); if (dist(...q) > 7) dogs.place(m, ...q); } m.happy = 9; },
    follow, come: (x0, z0, x1, z1) => { put(...snap([x0, z0]), { ry: 0 }); M.to = [x1, z1]; M.mode = 'here'; }, away: () => { M.to = snap([M.x + .4, M.z - 13]); M.mode = 'leave'; }, leaveCave: () => { M.mode = 'leave'; M.to = [M.x + Math.sin(M.face + 2.6) * 2.2, M.z + Math.cos(M.face + 2.6) * 2.2]; },
    names: a => { const n = a.map(i => FOLK[i].n); return n.length > 1 ? n.slice(0, -1).join(', ') + ' and ' + n.at(-1) : n[0] || 'The neighbours'; },
    choose: (text, title, list, f) => G.openPanel(title, `<p>${text}</p>${list.map((n, i) => `<button class="big" data-n="${i}">${n}</button>`).join('')}`, () => document.querySelectorAll('#panelBox [data-n]').forEach(b => b.onclick = () => { G.closePanel(); f(T, list[+b.dataset.n]); })),
    read: () => { T.next(); G.openPanel('A biscuit tin', `<p>Inside: a pencil, a very old biscuit, and a notebook.</p>${PAGES.map(p => `<p>${p}</p>`).join('')}`); },
    M, sheet: (title, html, label) => G.openPanel(title, `${html}<button class="big" id="tok">${label}</button>`, () => document.getElementById('tok').onclick = () => G.closePanel()),
    next, finish,
  };
  function next(id, then) { const i = STEPS.findIndex(s => s.id === Z.at); let s = id ? byId[id] : STEPS[i + 1]; while (s?.skip) s = STEPS[STEPS.indexOf(s) + 1]; if (!s) return; const ch = byId[Z.at]?.ch; Z.at = s.id; Z.on = null; Z.wait = S.time + (s.rest || 0); T.step = null; if (ch !== s.ch && ch !== undefined) { sfx.shrine(); toast(`${CHAPTERS[ch]}: written in your journal`); } then?.(); save(); hud(); }
  function finish(v) { Z.done = sky.night; Z.dead.length = 0; Z.at = 'shio'; lampsNow(); audio.lullaby({ voice: 'hum', end: 1, chords: 1, v: .13 }); people.scene(v, 'I have been counting you the whole time.', [['Goodnight, Shio.', () => { people.stop(); banner('Two hundred and seven'); toast('The song has its ending back. Listen for it late in the evening'); for (let i = 0; i < 6; i++) T.after(1 + i * .8, () => world.firework(sparks, player.x - 10 + i * 4, player.z - 14, 0xffc070)); }]]); S.coins += 207; save(); hud(); }

  /* ---- the king knows the song ---- */
  let hums = 0, humT = 0, floor = null; const king = () => G.level?.boss && G.level.zombies.find(z => z.type === 'king');
  function hum() { const z = king(); hums++; humT = 6.5; audio.lullaby({ voice: 'hum', from: [0, 16, 24][hums - 1] || 24, to: hums < 3 ? [8, 24][hums - 1] : 0, end: hums >= 3, v: .2, dry: 1 }); player.inv = Math.max(player.inv, 2.2); z.state = 'recover'; z.timer = 4.2; z.slowT = 7; sparks.burst(z.x, 2.6, z.z, 0xffd890, 24, 1.2, 1.6, .24, -.5); toast(['He stops, and listens', 'He lowers his hands', ''][hums - 1] || 'He is almost asleep');
    if (hums >= 3 && Z.f.tsune) { z.timer = 10; const at = { x: z.x, z: z.z, y: .6, s: 1.5 }; T.after(1.6, () => people.say(player, 'Tsune. Everyone is home.', 2.8)); T.after(4.8, () => people.say(at, '...All of them?', 2.4)); T.after(7.4, () => people.say(player, 'All of them. You can put the light out.', 2.6)); }
    if (hums >= 3 && !G.level.slave) T.after(Z.f.tsune ? 9.6 : 3.4, () => { const l = G.level, i = l?.zombies.indexOf(z); if (i >= 0) { Z.f.lull = 1; G.kill(z, i); toast(Z.f.tsune ? 'He puts out his lamp. Then he puts his head down like a child, and he is asleep' : 'He puts his head down like a child. He is asleep'); } }); }

  /* ---- each frame ---- */
  let slow = 0, seat = null, meetAt = null;
  function update(dt, t, live) {
    for (let i = jobs.length - 1; i >= 0; i--) if ((jobs[i][0] -= dt) <= 0) { const f = jobs[i][1]; jobs.splice(i, 1); f(); }
    if (due && G.mode === 'surface') { due = false; world.relight(); }
    if (G.level !== floor) { floor = G.level; hums = 0; humT = 0; meetAt = null; if (M.mode !== 'loom') gone(); } humT -= dt; if (people.cur === M) player.inv = Math.max(player.inv, 1);
    if (G.level && M.on && dt) wary(dt);
    if (T.lead) lead(dt); const s = T.step;
    if ((slow -= dt) < 0) { slow = .4; tick(); }
    if (s && live && !people.cur) s.update?.(T, dt);
    drawMitsu(dt, t);
  }
  /* the dead do not care for that lamp: they back off from it, and stand still while the two of you talk */
  function wary(dt) { for (const z of G.level.zombies) { if (z.type === 'king' || z.net) continue; const dx = z.x - M.x, dz = z.z - M.z, d = hyp(dx, dz) || 1; if (d < 6.5) { const x = z.x + dx / d * dt * 4.5, q = z.z + dz / d * dt * 4.5; if (G.level.walkable(x, q)) { z.x = x; z.z = q; } } if (d < 10 && (people.cur === M || d < 6.5)) { z.state = 'recover'; z.timer = .5; } } }
  function tick() {
    if (Z.f.gone && M.on && M.mode !== 'loom' && (dist(M.x, M.z) > 11 || (Z.done && sky.night > Z.f.gone && people.cur !== M))) gone();
    if (!Z.at) { if (S.served >= 3 && people.met() >= 3) { Z.at = 'count'; Z.wait = S.time + 20; save(); } return; }
    if (Z.done) { if (Z.f.stay && G.mode === 'surface') { seat ??= snap([-5.2, .9]); if (!M.on && dist(...seat) > 9 || (M.mode !== 'sit' && dist(...seat) > 9)) { put(...seat, { ry: .5 }); M.mode = 'sit'; } bench.position.set(seat[0] + BX, world.groundY(seat[0] + BX, seat[1] + BZ), seat[1] + BZ); bench.visible = true; } if (Z.f.gone) { const l = LETTERS[Z.post]; if (l && sky.night >= Z.f.gone + l[0]) { Z.post++; toast('A letter from Mitsu. It is in your journal'); sfx.open(); save(); } } return; }
    if (S.time < Z.wait) { T.step = null; return; } const s = byId[Z.at];
    if (T.step !== s) { T.step = s; T.t = 0; if (Z.on !== s.id) { Z.on = s.id; for (const i of s.dead || []) if (!Z.dead.includes(i)) Z.dead.push(i); lampsNow(); hud(); save(); } if (G.mode === 'surface') s.enter?.(T); }
    if (s.over?.(T)) return next(); if (s.rung && T.rang) { T.rang = 0; T.gather = 1; next(); toast('Doors open, all the way down the hill'); }
    if (s.surface && G.mode === 'surface' && M.mode !== 'here') { const p = snap(s.surface); if (dist(...p) > 8 || M.on === false) put(...p, { ry: .5 }); }
    const l = G.level?.wild || G.level?.lair ? null : G.level; if (l && s.king && l.boss && !king() && !l.zombies.some(z => z.type === 'king') && l.at !== 0 && (T.saw === l || l.slave)) { next(); } else if (l && king()) T.saw = l;
    if (l && s.cave && l.depth >= s.cave && !M.on) { meetAt = spot(l); if (meetAt) { put(...meetAt); audio.from(M.x, M.z, () => sfx.pole(), 20); } }
  }
  /* somewhere open, a few steps from the stairs: the more room round it, the better the camera sits */
  function spot(l) { const c = byId[Z.at].cave === 1 ? player : l.down; let best = null, bs = 0; for (let r = 2.8; r < 10; r += .8) for (let i = 0; i < 12; i++) { const a = i * .52 + r, x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r; if (!l.walkable(x, z) || hyp(x - l.down.x, z - l.down.z) < 2.6 || hyp(x - l.up.x, z - l.up.z) < 2.6) continue; let n = 0; for (let j = 0; j < 8; j++) for (const q of [.6, 1.6, 2.8, 4]) if (l.walkable(x + Math.cos(j * .785) * q, z + Math.sin(j * .785) * q)) n++; else break; const s = n - r * .5; if (s > bs) { bs = s; best = [x, z]; } } return best; }

  function prompt() {
    const s = T.step; if (T.playing || people.cur) return null;
    if (M.on && M.k > .8 && !M.to && dist(M.x, M.z) < 2.6 && M.mode !== 'loom') { if (s?.meet && !Z.done) return [G.level && !Z.f.named ? 'Talk' : 'Talk to Mitsu', () => s.meet(T)]; if (Z.done) return ['Talk to Mitsu', () => T.speak(MITSU[sky.night % MITSU.length], [['Goodnight, Mitsu.', () => { people.stop(); if (Z.f.said !== sky.night) { Z.f.said = sky.night; sfx.pet(); dogs.order(dogs.by.murphy, { x: M.x + 1, z: M.z + .3, v: 2.4, t: 20, act: 'lie', face: M }); } }]])]; }
    if (G.mode === 'cave') { const k = s?.king && king(); return k && humT < 0 && hums < 3 && dist(k.x, k.z) < 11 ? ['Hum the song', hum] : null; }
    if (s) { const p = s.prompt?.(T); if (p) return p; }
    if (Z.f.wick) for (const i of Z.dead) if (dist(lamps[i].x, lamps[i].z) < 2.2) return ['Light the lamp', () => light(i)];
    return null;
  }
  /* lines a neighbour's conversation gains */
  people.ext = v => { const s = T.step, o = s?.menu && !Z.done ? s.menu(T, v) : null; return o ? [[`<b class="new">${o[0]}</b>`, o[1]]] : null; };
  people.extNews = v => { const s = T.step; return !!(s?.menu && !Z.done && s.id !== 'share' && s.id !== 'who' && s.menu(T, v)); };
  /* when the bell calls, everyone comes up to the temple */
  people.call = (v, p) => T.gather && p && v.id !== 'aoi' && Z.at === 'share' ? 'bell' : p;
  people.story = () => { if (!Z.at) return null; const c = Z.done ? 10 : byId[Z.at].ch, q = quest(); return { n: `${Z.done ? 10 : c}/10`, html: `${Z.done ? '' : `<div class="row"><div class="m">${CHAPTERS[c]}<small>${q ? q[1] : 'Nothing to do about it just now. The night goes on.'}</small></div></div>`}${Z.f.gone ? LETTERS.slice(0, Z.post).map(l => `<div class="row"><div class="m">A letter from Mitsu<small>${l[1]}</small></div></div>`).reverse().join('') : ''}${RECAP.slice(0, c).map((r, i) => `<div class="row"><div class="m">${CHAPTERS[i]}<small>${r}${i === 5 ? Z.f.truth ? ' You told them how long it had been.' : ' You told them the soup was still warm.' : i === 8 && Z.f.lull ? ' You hummed it to him, all the way to the end.' : i === 9 ? Z.f.stay ? ' They have a bench outside the tea house, and opinions.' : ' They have gone to see the sea.' : ''}</small></div></div>`).reverse().join('')}` }; };
  function quest() { const s = T.step; if (!s || Z.done || S.time < Z.wait) return null; const q = typeof s.q === 'function' ? s.q(T) : s.q; return q || null; }
  const goal = () => { const s = T.step; return !s || Z.done || G.level ? null : s.goal2?.(T) || s.goal?.(T) || null; };
  lampsNow();
  /* the lane empties before anybody is seen at the end of it */
  const LANE = { x: 0, z: -31, r: 17 }, EMPTY = ['lane', 'end', 'ring', 'name'];
  /* once the story is taken up it has the objective line, in the Hollow too, on the floors where it has something to say */
  function now() {
    if (!Z.at || Z.at === 'count' || Z.done) return null; const q = quest(), l = G.level; if (!q || G.mode === 'inside' || l?.wild || l?.lair) return null; if (!l) return q;
    if (Z.at === 'below') return [q[0], l.depth < 3 ? 'Somebody is counting, further down. Follow the green stairs to the third floor.' : 'Somebody is counting on this floor, not far from the stairs.'];
    if (Z.at === 'king' && king()) return [q[0], 'He knows the song. Go close and hum it to him, three times. Or fight.'];
    return Z.at === 'come' ? q : null;
  }
  return { now, get empty() { return !Z.done && (EMPTY.includes(Z.at) || (T.lead && Z.at === 'round')) && S.spook !== false ? LANE : null; }, posts, lamps, light, setDead, update, prompt, quest, goal, T, M, step: () => T.step?.id, next, ring: () => { if (T.step?.rung) T.rang = 1; }, dots: () => { const g = goal(); return g ? [[g[0], g[1], '#ffd070']] : []; }, get done() { return !!Z.done; }, lampsNow };
}

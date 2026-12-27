/* What the town does when nobody asks it to. The same people as before, given something to do together: groups that talk, children who run,
   listeners round a flute, somebody sweeping, somebody going home. And the sounds that belong to each place, played from where the place is. */
import { TOWN } from './chars.js';
import { STALLS } from './world.js';
import { DAYTALK, byDay } from './day.js';
import { hyp } from './mb.js';

const pick = a => a[Math.random() * a.length | 0], rnd = (a, b) => a + Math.random() * (b - a);
/* overheard. The first speaks, the second answers, and that is all you get */
const HEARD = [
  ['Is this seat taken?', 'It is a barrel.'], ['I told him it was not a hat.', 'And he still wore it?'], ['We should do this more often.', 'We do this every night.'], ['Your soup or mine?', 'Whose is on fire less?'], ['She says the moon is following her.', 'It is. It told me.'],
  ['I dreamt I was a ferry.', 'Busy?'], ['Did you lock the door?', 'We do not have a door. We have a curtain.'], ['How is your knee?', 'It says rain. It has been wrong since spring.'], ['Two dumplings each.', 'There are five.', 'Exactly.'], ['He named the boat after me.', 'It sank, dear.'],
  ['What are you reading?', 'The noodle sign. It is very good.'], ['My sister is coming on Thursday.', 'I am so sorry.'], ['I only came out for salt.', 'When?', 'Tuesday.'], ['Look at those two.', 'They have been about to hold hands for an hour.'], ['Do you think fish get bored?', 'I think that one is.'],
  ['You are standing on my shadow.', 'Sorry. Better?'], ['I forgot what I was angry about.', 'The bucket.', 'THE BUCKET.'], ['My tooth hurts.', 'Which one?', 'The one I sold.'], ['He proposed.', 'What did you say?', '"Hold this ladder."'], ['I could live here.', 'You do live here.'],
];
const RAINY = [['Is it raining on you as well?', 'A little to the left, yes.'], ['I just hung the washing out.', 'It is having a second wash.'], ['Come under. There is room.', 'There is not.', 'Come under anyway.']], COLD = [['It is snowing on the soup.', 'It is seasoning.'], ['Your nose is red.', 'It is doing its best.']], GREEN = [['The sky is doing the thing again.', 'Shh. Look at it.']];
const HOUR = [[0, 2, ['Are they open yet?', 'They are pretending not to be.']], [0, 2, ['First night here?', 'Is it that obvious?', 'You are holding the map upside down.']], [8, 12, ['Should we go home?', 'In a minute.', 'You said that last night.']], [8, 12, ['Listen.', 'I cannot hear anything.', 'I know. Nice, isn\'t it.']], [7, 12, ['Carry me.', 'You are forty.']]];
const DOGS = { heidi: [['Did that sausage just give me an order?', 'I would do it, if I were you.']], ketchup: [['Where is my bun?', 'Which way did the dog go?']], murphy: [['Is he yours?', 'He is his own. He visits.']] };
const TALE = [[1, ['Was that lamp always out?', 'What lamp?', 'Exactly.']], [3, ['Somebody was singing last night.', 'In the well?', 'I was not going to say it.']], [4, ['It is darker than last week.', 'You are standing in the dark bit.']]];
/* what they say about what you did last night */
const DEED = {
  deep: ['You went down again. We heard you come up. We were not waiting. We were.', 'How deep was it? No. Do not tell me. How deep?'], king: ['They say the King lay down for you.', 'Nori has already sold a drawing of you and the King. It is mostly the King.'],
  serve: ['My aunt ate at your stall. She has not complained since. It is worrying.', 'Is it true you served a ghost and got a tip?'], cook: ['I had a bowl at your place. I had three bowls at your place.', 'You run the long hall, yes? The one with the queue.'],
  shrine: ['The hill is lit again. My gran cried, and then she denied it.', 'That was you, at the shrine. I saw it from my bath.'], build: ['There is a new roof out on the headland. Yours? It is nearly straight.', 'I walked by your land. Somebody has been carrying a lot of wood.'],
  egg: ['Something hatched, I hear. Is it house-trained?', 'Your little friend looked at me. I gave it my lunch.'], fish: ['Kaji says you have the hands for it. Kaji says that to nobody.'], dog: ['You were out with the dog. The dog told everyone.'], lamp: ['You put the lamp back on in our street. I found my keys.'],
};
const COOK = ['Buns! Hot buns!', 'Last of the chestnuts!', 'Broth, broth, broth!', 'Mind your fingers, it is hot!', 'Two for one! ...One and a half for one!'];
const AFTER = ['I did four lamps tonight. FOUR. My arms.', 'You take the odd ones, I take the even ones.', 'Mine went out. I sneezed. Do not tell Shio.', 'I never looked up before. They are all a bit different.', 'Goodnight, lamp. ...What? Everyone does it.'];

export function initEvening(G) {
  const { S, world, player, people, dogs, audio, sfx, sky, sparks, tale } = G, N = world.npcs, hy = hyp, dist = o => hy(o.x - player.x, o.z - player.z);
  const free = n => !n.job && !n.away && !n.land && !(n.hold > 0) && !(n.emT > 0), child = n => TOWN[n.g]?.small;
  const open = (ax, az, bx, bz) => { const d = hy(bx - ax, bz - az), k = Math.ceil(d / .6); for (let i = 1; i <= k; i++) if (!world.walkable(ax + (bx - ax) * i / k, az + (bz - az) * i / k)) return false; return true; };
  const near = (x, z, r, f = free) => N.filter(n => hy(n.x - x, n.z - z) < r && f(n)).sort((a, b) => hy(a.x - x, a.z - z) - hy(b.x - x, b.z - z));

  /* three dogs moved in, so a few of the square's thirty idlers stay at home: the picture costs what it did */
  N.filter(n => n.hx === 0 && n.hz === 8 && !TOWN[n.g]?.small && !TOWN[n.g]?.hold).slice(0, 5).concat(N.filter(n => n.hz === -10).slice(0, 2)).forEach(n => { n.x = n.tx = n.z = n.tz = 900 + n.ph; n.wait = 9e9; n.away = [0, 0]; n.gone = true; });
  /* ---- scenes: small plays for people who are standing about anyway ---- */
  const plays = []; /* {k, who, t, d, x, z, ...} */
  const join = (n, p) => { n.job = p; n.sp0 = n.sp; }, leave = n => { n.job = null; n.sp = n.sp0 ?? n.sp; n.tx = n.x; n.tz = n.z; n.wait = .5 + Math.random() * 2; };
  const end = p => { p.who.forEach(leave); plays.splice(plays.indexOf(p), 1); };
  /* stand on this spot and look over there */
  function mark(n, x, z, fx, fz, dt, sp = 1.5) { n.tx = x; n.tz = z; const d = hy(n.x - x, n.z - z); n.sp = sp; if (d > .32) { n.wait = 0; return false; } n.wait = .4; let a = Math.atan2(fx - n.x, fz - n.z) - n.ry; a = Math.atan2(Math.sin(a), Math.cos(a)); if (!(n.hold > 0)) n.ry += a * Math.min(1, dt * 6); return true; }
  const lines = () => { const w = [...HEARD]; if (sky.p.rain > .3) w.push(...RAINY, ...RAINY, ...RAINY); if (sky.p.snow > .3) w.push(...COLD, ...COLD, ...COLD, ...COLD); if (sky.kind === 'aurora') w.push(...GREEN, ...GREEN, ...GREEN, ...GREEN, ...GREEN); if (byDay(sky)) w.push(...DAYTALK, ...DAYTALK); else for (const [a, b, l] of HOUR) if (sky.late >= a && sky.late < b) w.push(l, l); for (const d of dogs.D) if (dist(d) < 14) w.push(...DOGS[d.id], ...DOGS[d.id]); if (S.tale.at && !S.tale.done) for (const [c, l] of TALE) if (S.tale.dead.length >= c) w.push(l); return w; };
  const told = []; const line = () => { const l = lines().filter(l => !told.includes(l)), p = pick(l) || HEARD[0]; told.push(p); if (told.length > 16) told.shift(); return p; };
  const spots = []; { /* open ground away from walls, stalls and each other */ for (const [cx, cz, r, n] of [[0, 8, 14, 9], [0, -12, 16, 6], [0, 28, 16, 5], [28, 0, 12, 4], [-28, 0, 12, 4], [0, 92, 18, 7], [68, -5, 12, 3], [-20, -20, 9, 3]]) for (let i = 0, k = 0; k < 160 && i < n; k++) { const a = k * 2.4, q = Math.sqrt(k / 160) * r, x = cx + Math.cos(a) * q, z = cz + Math.sin(a) * q; let ok = Math.abs(x) + Math.abs(z - 3.4) > 5.2 && hy(x - 5, z - 18) > 3 && !STALLS.some(q => hy(q.x - x, q.z + 1 - z) < 3.6); for (let j = 0; j < 8 && ok; j++) ok = world.walkable(x + Math.cos(j * .785) * 1.9, z + Math.sin(j * .785) * 1.9); if (ok && !spots.some(s => hy(s[0] - x, s[1] - z) < 5.4)) { spots.push([x, z]); i++; } } }
  const PLAY = {
    /* three or four people in a ring; one two-line exchange, then the odd laugh */
    ring(p, dt) {
      const n = p.who.length, r = n < 3 ? .86 : n < 4 ? 1.02 : 1.26; let here = 0; p.who.forEach((w, i) => { const a = p.a + i / n * 6.283; if (mark(w, p.x + Math.sin(a) * r, p.z + Math.cos(a) * r, p.x, p.z, dt)) here++; });
      if (here < n) return; p.on = (p.on || 0) + dt; const d = dist(p); if ((p.say = (p.say ?? rnd(.8, 2)) - dt) < 0 && d < 15 && !people.cur) { p.l ??= p.said ? null : line(); if (p.l && p.i < p.l.length) { const w = p.who[(p.first + p.i) % 2]; people.say(w, p.l[p.i++], 3); p.say = 2.5; if (d < 9) audio.from(w.x, w.z, () => audio.chirp(child(w) ? 1.5 : 1), 9); } else if (p.l) { p.l = null; p.said = true; const w = pick(p.who); w.em = 'laugh'; w.emT = w.emD = 1.5; audio.from(w.x, w.z, () => audio.laugh(child(w) ? 1.6 : rnd(.8, 1.3)), 14); p.say = rnd(6, 12); } else { p.say = rnd(7, 13); const w = pick(p.who); w.em = pick(['laugh', 'laugh', 'bow', 'clap']); w.emT = w.emD = 1.5; } }
    },
    /* children, round and round */
    chase(p, dt, t) { const R = 4.15; p.who.forEach((w, i) => { const a = t * (4.0 / R) - i * .62 + p.a; w.sp = 4.6; w.wait = 0; w.tx = Math.sin(a) * R; w.tz = 3.4 + Math.cos(a) * R; }); if ((p.say = (p.say ?? 2) - dt) < 0) { p.say = rnd(3, 7); const w = pick(p.who); audio.from(w.x, w.z, () => audio.laugh(rnd(1.6, 2.1), .9), 15); if (Math.random() < .3 && dist(w) < 13) people.say(w, pick(['You cannot catch me!', 'No tagging the dog!', 'Again! Again!', 'I am it! No, you are it!', 'Slow down, Heidi!']), 2.2); } },
    /* round Ren, when there is music */
    listen(p, dt) { const v = people.by.ren; if (v.hidden || v.route?.length || hy(v.x - p.x, v.z - p.z) > 1.5) { p.t = 99; return; } let here = 0; p.who.forEach((w, i) => { const a = v.face + (i - (p.who.length - 1) / 2) * .46, r = 3.1 + i % 2 * 1.0; if (mark(w, v.x + Math.sin(a) * r, v.z + Math.cos(a) * r, v.x, v.z, dt)) here++; }); if (here > 2 && (p.say = (p.say ?? 9) - dt) < 0) { p.say = rnd(11, 18); p.who.forEach(w => { if (Math.random() < .8) { w.em = 'clap'; w.emT = w.emD = rnd(1.4, 2.2); } }); if (dist(p) < 16) { audio.from(p.x, p.z, () => { for (let i = 0; i < 9; i++) setTimeout(() => sfx.pat?.(), 70 * i + Math.random() * 60); }, 9); if (Math.random() < .4) people.say(pick(p.who), pick(['Play the sad one.', 'That is the one my mother liked.', 'One more, Ren.', 'I know this. How do I know this?']), 2.6); } } },
    /* one broom, short strokes */
    sweep(p, dt, t) { const w = p.who[0], k = Math.floor(t / 1.1) % 2; w.sp = .8; w.wait = 0; w.tx = p.x + (k ? .45 : -.35) + Math.floor(p.t / 6) * .35; w.tz = p.z; if ((p.say = (p.say || 0) - dt) < 0) { p.say = 2.2; audio.from(w.x, w.z, () => audio.amb.brush(), 8); } },
    /* somebody stops, looks up, and puts a hand out */
    drops(p, dt) { p.who.forEach(w => { w.wait = .4; });  },
    /* the new lamplighters, at dusk */
    lamp(p, dt) { const w = p.who[0]; if (!mark(w, p.x, p.z, p.lx, p.lz, dt, 2)) return; if (!p.lit) { p.lit = 1; w.em = 'cheer'; w.emT = w.emD = 1.6; audio.from(p.lx, p.lz, () => sfx.wick(), 10); sparks.burst(p.lx, world.groundY(p.lx, p.lz) + 2.5, p.lz, 0xffc070, 16, 1, 1, .2, -.5); if (dist(w) < 13 && Math.random() < .6) people.say(w, pick(AFTER), 3.2); p.d = p.t + 4; } },
    cook(p, dt) { const w = p.who[0]; mark(w, p.x, p.z, player.x, player.z, dt); if ((p.say = (p.say ?? 1.5) - dt) < 0) { p.say = rnd(12, 22); audio.from(w.x, w.z, () => audio.call(rnd(.85, 1.3)), 16); if (dist(w) < 14) people.say(w, pick(COOK), 2.6); w.em = 'wave'; w.emT = w.emD = 1.4; } },
  };
  function stage(k, who, x, z, d, o = {}) { const p = { k, who, x, z, t: 0, d, a: Math.random() * 6.28, i: 0, first: Math.random() * 2 | 0, ...o }; who.forEach(n => join(n, p)); plays.push(p); return p; }
  function direct() {
    const count = k => plays.filter(p => p.k === k).length, late = sky.late > 8.8 && sky.late < 12;
    for (const s of spots) { if (plays.length > 9 || count('ring') >= (late ? 3 : 6)) break; const d = hy(s[0] - player.x, s[1] - player.z); if (d > 40 || d < 3 || Math.random() < .55 || plays.some(p => hy(p.x - s[0], p.z - s[1]) < 5) || (tale.empty && hy(s[0] - tale.empty.x, s[1] - tale.empty.z) < tale.empty.r + 1)) continue; const c = near(s[0], s[1], 9).filter(n => open(n.x, n.z, s[0], s[1])).slice(0, 2 + (Math.random() * 3 | 0)); if (c.length > 1) stage('ring', c, s[0], s[1], rnd(26, 52)); }
    if (hy(player.x, player.z - 3.4) < 40) {
      if (!count('chase') && (sky.late < 4 || sky.late > 14) && Math.random() < .5) { const c = near(0, 3.4, 20, n => free(n) && child(n)).slice(0, 3); if (c.length > 1) stage('chase', c, 0, 3.4, rnd(18, 30)); }
      const v = people.by.ren; if (!count('listen') && !v.hidden && !v.route?.length && v.at === 'stage') { const c = near(v.x, v.z, 13).filter(n => open(n.x, n.z, v.x + Math.sin(v.face) * 2, v.z + Math.cos(v.face) * 2)).slice(0, 5); if (c.length > 2) stage('listen', c, v.x, v.z, rnd(50, 90)); }
    }
    if (!count('sweep')) { const w = near(player.x, player.z, 30, n => free(n) && TOWN[n.g]?.hold === 'broom')[0]; if (w && world.walkable(w.x + 2.4, w.z)) stage('sweep', [w], w.x, w.z, 30); }
    if (!count('cook') && (sky.late < 7 || sky.late > 14)) { const w = near(player.x, player.z, 26, n => free(n) && TOWN[n.g]?.hold === 'tray')[0]; if (w) stage('cook', [w], w.x, w.z, 40); }
    if (tale.done && sky.late > .8 && sky.late < 3 && !count('lamp')) { const l = tale.posts.filter(p => { const d = dist(p); return d > 4 && d < 22; }); const p = pick(l); if (p) { const a = Math.atan2(player.x - p.x, player.z - p.z), x = p.x + Math.sin(a) * 1, z = p.z + Math.cos(a) * 1, w = near(x, z, 9).find(n => open(n.x, n.z, x, z)); if (w && world.walkable(x, z)) stage('lamp', [w], x, z, 14, { lx: p.x, lz: p.z }); } }
  }

  /* ---- rain begins, somebody is always surprised ---- */
  let wet = false; function rain() { const r = sky.p.rain > .22; if (r === wet) return; wet = r; if (!r) return; const c = near(player.x, player.z, 16).slice(0, 5); c.forEach((n, i) => { n.wait = 2.5; n.em = 'wave'; n.emT = n.emD = 1.5; if (i % 2 === 0) people.say(n, pick(['Was that a drop?', 'Here it comes.', 'My washing!', 'Oh, lovely. Oh, no. Oh, lovely.', 'I knew it. I said so. Nobody listens.']), 2.8); }); }
  /* ---- the street thins out before dawn and fills again at dusk, always behind your back ---- */
  let homeI = 0; function homeward() { const back = sky.late < 8.6 || sky.late > 11.75; for (let q = 0; q < 6; q++) { const n = N[homeI = (homeI + 1) % N.length]; if (!n || n.land || n.gone) continue; const cam = G.camera.position; const lane = tale.empty, inLane = lane && hy((n.away ? n.away[0] : n.x) - lane.x, (n.away ? n.away[1] : n.z) - lane.z) < lane.r; if (n.away) { if (back && !inLane && hy(n.away[0] - cam.x, n.away[1] - cam.z) > 24) { [n.x, n.z] = n.away; n.tx = n.x; n.tz = n.z; n.wait = 1; n.away = null; } continue; } const share = (homeI * 7 % 10) / 10, gone = (sky.late - 8.6) / 2.2 * .6; if (!inLane && (back || share >= gone) || n.hold > 0) continue; if (n.job) { if (inLane) end(n.job); continue; } const dx = n.x - cam.x, dz = n.z - cam.z, d = hy(dx, dz); if (d > 46 || (d > 20 && camBack(dx, dz))) { n.away = [n.x, n.z]; n.x = n.tx = 900 + homeI; n.z = n.tz = 900; n.wait = 9e9; } } }
  const camBack = (dx, dz) => { const m = G.camera.matrixWorld.elements; return dx * -m[8] + dz * -m[10] < 0; };

  /* ---- remembered ---- */
  const E0 = S.eve = S.eve && typeof S.eve === 'object' ? S.eve : { n: 0, at: null, last: [] }, tally = () => ({ deep: S.deepest, king: S.checkpoint, serve: S.served, cook: S.eat?.served || G.net?.share.eatery().nights || 0, shrine: S.lit.filter(Boolean).length, build: S.land?.items?.length || 0, egg: Object.keys(S.eggs?.pals || {}).length, dog: Object.values(S.dogs.d).reduce((a, d) => a + (d.n || 0), 0), lamp: S.tale.f.lit || 0, fish: S.trade?.fish?.x || S.trade?.fish || 0 });
  if (!Array.isArray(E0.last)) E0.last = [];
  function remember() { if (E0.n === sky.night && E0.at) return; const b = tally(); if (E0.at) { const m = Object.keys(b).filter(k => typeof b[k] === 'number' && b[k] > (E0.at[k] || 0)); if (m.length) E0.last = m; } E0.at = b; E0.n = sky.night; }
  let hail = 25; function greet(dt) { if ((hail -= dt) > 0 || people.cur || player.go < .2 || !E0.last.length) return; const n = near(player.x, player.z, 3.6)[0]; if (!n) return; const k = E0.last.filter(k => DEED[k]); if (!k.length) { hail = 60; return; } hail = rnd(80, 150); n.hold = 3.4; n.em = 'wave'; n.emT = n.emD = 1.7; people.say(n, pick(DEED[pick(k)]), 4); audio.chirp(1); }

  /* ---- sounds that live somewhere ---- [x, z, sound, seconds between, how far it carries, when] */
  const A = audio.amb, evening = () => sky.late < 8.6 || sky.late > 14, night = () => dry() && !byDay(sky), dry = () => sky.p.rain < .3 && sky.p.snow < .2, V = [
    [-25, -8, () => A.frog(), .9, 15, night], [-23, -12, () => A.frog(2), 1.7, 15, night], [12, 37, () => A.frog(), 1.1, 15, night], [-64, 78, () => A.frog(), .8, 18, night], [-60, 74, () => A.frog(1), 1.5, 18, night], [60, 24, () => A.frog(3), 1.3, 14, night],
    [-31, -8, () => A.tip(), 17, 14], [-60, -60, () => A.knock(), 2.4, 20], [-54, -52, () => A.knock(), 3.3, 18], [14, 51, () => A.glass(), 2.2, 16, () => sky.p.wind > .12], [-9, -3, () => A.kettle(), 13, 9], [-9, -3, () => A.bowls(), 6, 10, evening], [9, -4, () => A.bowls(), 5, 11, evening],
    [30.9, -4, () => A.saw(), 7, 11, () => byDay(sky)], [-5, 92, () => A.creak(), 3.4, 15], [9, 95, () => A.hull(), 4.1, 15], [14, 104, () => A.buoy(), 9, 26], [0, 100, () => A.gull(), 11, 24, () => sky.late < 1 || sky.late > 11], [0, -52, () => A.far(), 38, 60, () => sky.late > 2 && sky.late < 8 && dry()],
    [11, 1, () => A.shutter(), 9, 13, () => sky.late > 8.5 && sky.late < 9], [-11, 7, () => A.shutter(), 12, 13, () => sky.late > 8.7 && sky.late < 9.2], [22, -4, () => A.shutter(), 30, 13, () => sky.late > 8.5 && sky.late < 9.1]].map(v => ({ v, t: Math.random() * v[3] }));
  function sounds(dt) { for (const s of V) { const [x, z, f, every, r, when] = s.v; if (hy(player.x - x, player.z - z) > r * 1.5) continue; if ((s.t -= dt) < 0) { s.t = every * rnd(.6, 1.5); if (!when || when()) audio.from(x, z, f, r); } } }
  /* water close by: how much, and on which side */
  let lapT = 0; function water(dt) { if ((lapT -= dt) > 0) return; lapT = .5; let best = 99, bx = 0, bz = 0; for (const r of [2.5, 5, 8]) { for (let i = 0; i < 10; i++) { const a = i * .628, x = player.x + Math.cos(a) * r, z = player.z + Math.sin(a) * r; if (world.isWater(x, z)) { best = r; bx += Math.cos(a); bz += Math.sin(a); } } if (best < 99) break; } if (best > 90) return audio.lap(0); audio.lap(1 / (1 + best * .22), bx, bz); }

  /* ---- the walking dog and the Hollow: no dog goes down there. They wait, and they make a fuss after ---- */
  let was = 'surface'; function hollow() { const d = dogs.by[S.dogs.out]; if (was === 'cave' && G.mode === 'surface') { if (d) { d.balk = null; dogs.place(d, ...(world.snap(player.x + 2.2, player.z + 3) || [player.x, player.z])); d.happy = 6; d.spin = 1.2; dogs.bark(d, 3); dogs.order(d, { follow: player, v: d.top, stay: 1, t: 4, act: 'stand', face: player }); } } if (G.mode !== 'inside') was = G.mode; if (!d || G.mode !== 'surface') return; const q = hy(player.x - 76, player.z + 76); if (!d.balk && q < 15 && !tale.done && S.spook !== false) { d.balk = { x: 76, z: -76 }; dogs.voice(d, 'whine', 0); d.path = null; } else if (d.balk && (q > 18 || tale.done)) { d.balk = null; d.happy = 2; } }

  let tk = 0, mx = 0, cal = 0; function update(dt, t, live) {
    if ((mx -= Math.max(dt, .016)) < 0) { mx = .3; audio.mix({ talk: people.cur ? 1 : 0, uneasy: Math.min(1, G.eerie.amount * 1.3), hour: G.mode === 'surface' && sky.late < 12 ? sky.late : 0, day: G.mode === 'surface' ? sky.day : 0, done: tale.done }, .3); if (G.mode !== 'surface') audio.lap(0); hollow(); }
    if (G.mode !== 'surface' || dt <= 0) return;
    for (let i = plays.length - 1; i >= 0; i--) { const p = plays[i]; p.t += dt; if (p.t > p.d || hy(p.x - player.x, p.z - player.z) > 55) { end(p); continue; } PLAY[p.k](p, dt, t); }
    if ((tk -= dt) < 0) { tk = 1.6; direct(); rain(); remember(); } if ((cal -= dt) < 0) { cal = .25; homeward(); }
    if (live) greet(dt); sounds(dt); water(dt);
  }
  return { update, plays, spots, stage, direct, PLAY, DEED, HEARD, get away() { return N.filter(n => n.away && !n.gone).length; } };
}

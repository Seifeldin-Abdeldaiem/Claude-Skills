/* Heidi, Ketchup and Murphy: where they spend the night, what they want, and how they feel about you.
   Their day is a timetable read off the shared clock, so friends find the same dog on the same corner without a word sent between games. */
import { DOGS, hound, dogGeo } from './hounds.js';
import { ic } from './icons.js';
import { hyp } from './mb.js';

const pick = a => a[Math.random() * a.length | 0], clamp = (x, a, b) => Math.max(a, Math.min(b, x)), wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
/* corners the dogs like */
const AT = { hall: [12.6, .2], hearth: [-8.2, 13.6], tea: [-4.6, -.6], stalls: [3.4, 11.9], smith: [18.9, -1], bench: [34, -1], pond: [-28.2, -6.4], gate: [40.6, 1.7], cherry: [2.9, .6], well: [3.4, 16.8], north: [8, -19], bridge: [1.6, -26], quay: [-8.4, 88.6] };
/* [hour from 08:00 in steps of two clock hours, corner, what they do there]. Three kinds of day each: a game at noon, the lamps at dusk, the hearth when the town sleeps. */
const DAY = {
  heidi: [[[0, 'hall', 'sit'], [.9, 'stalls', 'patrol'], [2.2, 'cherry', 'play'], [3, 'smith', 'sniff'], [4.2, 'tea', 'sit'], [5.4, 'stalls', 'patrol'], [7.4, 'well', 'patrol'], [8.5, 'hearth', 'sleep'], [11.3, 'hall', 'sit']], [[0, 'tea', 'sit'], [1, 'bench', 'sit'], [2.6, 'cherry', 'play'], [3.4, 'well', 'patrol'], [4.8, 'hall', 'sit'], [5.6, 'stalls', 'patrol'], [7.4, 'tea', 'sit'], [8.4, 'hearth', 'sleep'], [11.2, 'tea', 'sit']], [[0, 'stalls', 'patrol'], [1.6, 'cherry', 'play'], [2.4, 'pond', 'watch'], [4, 'gate', 'patrol'], [5.4, 'stalls', 'patrol'], [7, 'cherry', 'sit'], [8.4, 'hearth', 'sleep'], [11.2, 'stalls', 'sit']]],
  ketchup: [[[0, 'hall', 'beg'], [1, 'stalls', 'sniff'], [2.2, 'cherry', 'play'], [3, 'pond', 'watch'], [4.4, 'tea', 'beg'], [5.6, 'stalls', 'beg'], [7, 'hall', 'beg'], [8.4, 'hearth', 'sleep'], [11.2, 'tea', 'beg']], [[0, 'stalls', 'sniff'], [.4, 'quay', 'beg'], [1.8, 'cherry', 'lie'], [2.6, 'cherry', 'play'], [3.4, 'tea', 'beg'], [5, 'stalls', 'sniff'], [6.6, 'hall', 'beg'], [8.4, 'hearth', 'sleep'], [11, 'stalls', 'sniff']], [[0, 'tea', 'beg'], [1.6, 'cherry', 'play'], [2.4, 'hall', 'beg'], [3.6, 'smith', 'lie'], [5, 'stalls', 'sniff'], [7, 'tea', 'beg'], [8.4, 'hearth', 'sleep'], [11.2, 'tea', 'beg']]],
  murphy: [[[0, 'tea', 'lie'], [1.5, 'cherry', 'lie'], [3.2, 'gate', 'sit'], [4.7, 'tea', 'lie'], [5.6, 'north', 'lamp'], [6.8, 'cherry', 'lie'], [7.8, 'gate', 'sit'], [8.9, 'hearth', 'sleep'], [10.8, 'north', 'lamp']], [[0, 'tea', 'lie'], [1.4, 'pond', 'lie'], [3.2, 'cherry', 'lie'], [5.4, 'bridge', 'lamp'], [6.8, 'tea', 'lie'], [8.6, 'hearth', 'sleep'], [10.8, 'bridge', 'lamp']], [[0, 'cherry', 'lie'], [1.6, 'stalls', 'sit'], [3.2, 'gate', 'sit'], [5.4, 'north', 'lamp'], [6.8, 'tea', 'lie'], [8.6, 'hearth', 'sleep'], [10.8, 'north', 'lamp']]],
};
const OFF = [[.2, -.5], [1.7, .7], [-1.5, .9]];
/* what people say when a dog is at their feet */
const SAID = {
  heidi: ['Heidi, that is my foot.', 'She has inspected the dumplings. We may open.', 'I would move, but she is in charge.', 'She barked at the moon until it went behind a cloud. She counts that as a win.', 'Yes, Heidi. Straight away, Heidi.'],
  ketchup: ['Where did my skewer go?', 'Do not look at me like that. You ate.', 'Ketchup! Drop it! ...Or swallow it. Fine.', 'That was for my mother.', 'He is not hungry. He is never not hungry.'],
  murphy: ['Hello, old man.', 'Sit with me a minute, Murphy.', 'He walked my boy home last night. Nobody asked him to.', 'Mind Murphy. No, do not hurry him. Just mind him.', 'Good dog. Best dog. Do not tell the others.'],
  'haru|ketchup': ['He ate my glove. Then he came back for the other one.'], 'haru|heidi': ['She growls at the anvil. The anvil has not answered back yet.'], 'sumi|heidi': ['I made her a tiny lantern. She buried it.'], 'tome|ketchup': ['You have had two suppers. I served you both.'], 'tome|murphy': ['There you are, dear. Your rug is where you left it.'], 'yuzu|heidi': ['Heidi is a knight too! She outranks me.'], 'yuzu|murphy': ['Murphy lets me read to him. He likes the sad bits.'], 'toku|murphy': ['He keeps watch with me. He is better at it.'], 'ren|heidi': ['She sings along. I wish she would not.'], 'ibo|murphy': ['Two old men and one pond. Room for everybody.'], 'nori|ketchup': ['One fish cake. ONE. ...Three.'], 'mika|ketchup': ['Out of the rice, you.'],
};
const LV = [0, 3, 8]; /* knows you, likes you, would follow you anywhere */
export const freshDogs = () => ({ out: null, d: {} });
export const mendDogs = S => { const w = S.dogs && typeof S.dogs === 'object' ? S.dogs : {}; S.dogs = { out: DOGS.some(d => d.id === w.out) ? w.out : null, d: w.d && typeof w.d === 'object' ? w.d : {} }; };

export function initDogs(G) {
  const { S, world, player, sparks, sfx, audio, sky, toast, give, ITEMS, people } = G; mendDogs(S);
  const rec = id => S.dogs.d[id] ||= { p: 0, met: false, pet: 0, fed: 0 }, level = id => { const p = S.dogs.d[id]?.p || 0; return p >= LV[2] ? 2 : p >= LV[1] ? 1 : 0; };
  const R = {}; for (const k in AT) R[k] = world.snap(...AT[k]) || AT[k];
  /* a ring round the old cherry tree that is clear all the way */
  let ringR = 2.9; for (const r of [2.7, 2.9, 3.1, 3.3, 3.6]) { let ok = true; for (let i = 0; i < 24; i++) if (!world.walkable(Math.sin(i * .262) * r, 3.4 + Math.cos(i * .262) * r)) ok = false; if (ok) { ringR = r; break; } }
  const D = DOGS.map((d, i) => { const h = hound(d, world.scene), el = document.createElement('div'); el.className = 'tag'; document.getElementById('bubs').append(el); return { ...d, i, h, el, x: 0, z: 0, y: 1, ry: 0, ph: i * 2, go: 0, sit: 0, lie: 0, yaw: 0, pitch: 0, wag: .3, mouth: 0, tilt: 0, shake: 0, mode: 'track', t: 0, goal: null, look: null, said: 6 + i * 5, fun: 9 + i * 7, pant: 0, claw: 0, path: null, wet: 0, stuck: 0, eyes: 0, hush: 0 }; }), by = Object.fromEntries(D.map(d => [d.id, d]));

  /* ---- the timetable ---- */
  const legs = new Map(); /* walks between corners, worked out once; both ways use the same road */
  function road(a, b) { const k = a < b ? a + b : b + a; let l = legs.get(k); if (!l) { const [p, q] = a < b ? [R[a], R[b]] : [R[b], R[a]], pts = [p, ...(world.path(...p, ...q) || [q])], at = [0]; for (let i = 1; i < pts.length; i++) at.push(at[i - 1] + hyp(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); legs.set(k, l = { pts, at, len: at.at(-1) }); } return l; }
  /* tonight's roads before the first frame, tomorrow's while the machine has nothing better to do */
  const plan = n => DOGS.flatMap(d => { const p = DAY[d.id][n % 3]; return p.map((e, i) => [i ? p[i - 1][1] : DAY[d.id][(n + 2) % 3].at(-1)[1], e[1]]); }).filter(([a, b]) => a !== b);
  const idle = self.requestIdleCallback ? f => requestIdleCallback(f, { timeout: 4000 }) : f => setTimeout(f, 700); let ahead = 0;
  const lay = q => { if (q.length) idle(() => { road(...q.shift()); lay(q); }); };
  const TK = { x: 0, z: 0, act: '', on: false, run: 0, face: 0 };
  function along(l, d, back) { if (back) d = l.len - d; d = clamp(d, 0, l.len); let i = 1; while (i < l.at.length - 1 && l.at[i] < d) i++; const a = l.pts[i - 1], b = l.pts[i], k = (d - l.at[i - 1]) / ((l.at[i] - l.at[i - 1]) || 1); TK.x = a[0] + (b[0] - a[0]) * k; TK.z = a[1] + (b[1] - a[1]) * k; }
  function track(d) {
    const h = sky.hour, n = sky.night, plan = DAY[d.id][n % 3]; let i = plan.length - 1; while (i > 0 && plan[i][0] > h) i--; const [t0, at, act] = plan[i], was = i ? plan[i - 1][1] : DAY[d.id][(n + 2) % 3].at(-1)[1], sec = (h - t0) * 80, o = OFF[d.i];
    TK.act = act; TK.on = false; TK.run = 0;
    if (was !== at) { const l = road(was, at), gone = sec * d.pace * 1.15; if (gone < l.len) { along(l, gone + .9, was > at); TK.on = true; return TK; } }
    const c = R[at]; TK.x = c[0] + o[0]; TK.z = c[1] + o[1];
    if (cosy && at === 'hearth') { TK.x = cosy.s[d.i][0]; TK.z = cosy.s[d.i][1]; }
    if (act === 'patrol') { const k = Math.floor(S.time / 9), a = Math.sin(k * 12.9 + d.i) * 9, r = 1.5 + Math.abs(Math.sin(k * 7.3)) * 3.2; TK.x = c[0] + Math.sin(a) * r; TK.z = c[1] + Math.cos(a) * r; }
    else if (act === 'play') { const cyc = S.time % 46; if (cyc < 27) { const a = S.time * 4.3 / ringR + (d.id === 'heidi' ? .95 : 0); TK.x = Math.sin(a) * ringR; TK.z = 3.4 + Math.cos(a) * ringR; TK.run = 1; } }
    else if (act === 'lamp') { const k = Math.floor(S.time / 16) % 3, x = c[0] + (k - 1) * 4.6; if (at === 'north') { TK.x = x; TK.z = c[1] + .4; } }
    return TK;
  }

  /* cushions of their own beside your steps: at night they go there instead of to the hearth in the town */
  let cosy = null; const hearth0 = R.hearth;
  function home(spots, a = 0) { if (!spots === !cosy && (!spots || (cosy.s[0][0] === spots[0][0] && cosy.s[0][1] === spots[0][1]))) return; cosy = spots && { s: spots, a }; R.hearth = spots ? world.snap(spots[1][0] + Math.sin(a) * .9, spots[1][1] + Math.cos(a) * .9) || hearth0 : hearth0; for (const k of [...legs.keys()]) if (k.includes('hearth')) legs.delete(k); }

  /* ---- moving ---- */
  /* a dog is longer than a point: it keeps half its length away from tubs, walls and water */
  const okay = (x, z) => world.walkable(x, z) && world.walkable(x + .42, z) && world.walkable(x - .42, z) && world.walkable(x, z + .42) && world.walkable(x, z - .42), clear = (x, z) => { for (let r = 0; r < 4; r += .4) for (let i = 0; i < (r ? 12 : 1); i++) { const a = x + Math.sin(i * .524) * r, b = z + Math.cos(i * .524) * r; if (okay(a, b)) return [a, b]; } return [x, z]; };
  function run(d, tx, tz, v, dt, stay = .25) {
    const dx = tx - d.x, dz = tz - d.z, r = hyp(dx, dz); if (r <= stay) { d.v = 0; return true; } const s = Math.min(r - stay * .5, v * dt), sx = dx / r * s, sz = dz / r * s; d.v = v; const x0 = d.x, z0 = d.z;
    if (okay(d.x + sx, d.z + sz) || !okay(d.x, d.z)) { d.x += sx; d.z += sz; } else if (okay(d.x + sx, d.z)) d.x += sx; else if (okay(d.x, d.z + sz)) d.z += sz;
    d.stuck = hyp(d.x - x0, d.z - z0) < s * .3 ? d.stuck + dt : 0; d.want = Math.atan2(dx, dz); return false;
  }
  /* go somewhere that may be round a corner */
  function reach(d, tx, tz, v, dt, stay) {
    const far = hyp(tx - d.x, tz - d.z); if (d.path) { const e = d.path.at(-1); if (!e || hyp(e[0] - tx, e[1] - tz) > 2.5) d.path = null; } if (!d.path && d.stuck > .35 && far > 1.6 && (d.plot = (d.plot || 0) - dt) < 0) { d.plot = 1.5; d.stuck = 0; d.path = world.path(d.x, d.z, tx, tz); }
    if (d.path?.length) { if (run(d, ...d.path[0], v, dt, .3)) d.path.shift(); if (!d.path.length) d.path = null; return false; } return run(d, tx, tz, v, dt, stay);
  }
  const place = (d, x, z) => { [x, z] = clear(x, z); d.x = x; d.z = z; d.y = world.groundY(x, z); d.path = null; d.stuck = 0; };
  const seen = d => { const dx = d.x - player.x, dz = d.z - player.z; return dx * dx + dz * dz < 900; };
  for (const l of plan(sky.night)) road(...l); D.forEach(d => { const k = track(d); place(d, k.x, k.z); });

  /* ---- noises ---- */
  const voice = (d, f, ...a) => { if (hyp(d.x - player.x, d.z - player.z) < 26) audio.from(d.x, d.z, () => sfx[f]?.(d.v0 || DOGS[d.i].v, ...a), 13); };
  function bark(d, n = 1, soft = 0) { d.yap = .16; for (let i = 0; i < n; i++) setTimeout(() => { d.yap = .16; voice(d, 'bark', soft); }, i * 240); }
  const near = (d, x, z, r) => hyp(d.x - x, d.z - z) < r;
  const hearts = (d, n = 10) => sparks.burst(d.x, d.y + .8 * d.s, d.z, 0xff7a9a, n, 1.1, 1.1, .19, -1.2);
  const who = (d, r) => { let b = null, m = r; for (const v of people.V) if (!v.hidden) { const q = hyp(v.x - d.x, v.z - d.z); if (q < m) { m = q; b = v; } } for (const n of world.npcs) { const q = hyp(n.x - d.x, n.z - d.z); if (q < m) { m = q; b = n; } } return b; };
  const order = (d, goal) => { d.goal = { t: 6, v: d.top * .6, stay: .3, act: 'stand', ...goal }; d.path = null; };

  /* ---- friendship ---- */
  function warm(d, n) { const r = rec(d.id), a = level(d.id); r.p += n; const b = level(d.id); if (b > a) { sfx.shrine?.(); toast(b === 2 ? `${ic('heart')} ${d.n} would like to walk with you` : `${ic('heart')} ${d.n} ${{ heidi: 'has decided to allow you', ketchup: 'thinks you smell of dinner', murphy: 'leans on your leg' }[d.id]}`); } G.save(); }
  function pet(d) {
    const r = rec(d.id), first = !r.met; r.met = true; d.pet = 2.4; d.goal = null; player.ry = Math.atan2(d.x - player.x, d.z - player.z); player.em = 'bow'; player.emT = player.emD = 1.6; hearts(d); voice(d, 'whine', 1); if (d.id === 'ketchup') setTimeout(() => voice(d, 'pant'), 500);
    if (first) toast(`${ic('heart')} The tag says ${d.n}`); if (r.pet !== sky.night) { r.pet = sky.night; r.n = (r.n || 0) + 1; warm(d, 1); } else G.save(); d.soft = 7; G.hud?.();
  }
  const HUNGER = { heidi: ['fish', 'rice'], ketchup: ['fish', 'rice', 'herb'], murphy: ['rice', 'fish'] };
  const snack = d => rec(d.id).fed !== sky.night && HUNGER[d.id].find(k => S.inv[k] > 0);
  function feed(d, k) { S.inv[k]--; rec(d.id).fed = sky.night; d.eat = 1.8; d.goal = null; voice(d, 'munch'); hearts(d, 14); toast(`${ITEMS[k]} ${{ heidi: 'Heidi accepts your tribute', ketchup: 'Gone. Was there one?', murphy: 'Murphy takes it very gently' }[d.id]}`); warm(d, 2); G.hud?.(); }
  function join(d) { if (S.dogs.out && S.dogs.out !== d.id) part(by[S.dogs.out]); S.dogs.out = d.id; d.goal = null; bark(d, 1, 1); d.spin = 1.1; toast(`${ic('heart')} ${d.n} walks with you`); G.save(); }
  function part(d) { S.dogs.out = null; toast(`${d.n} trots off home`); d.mode = 'track'; G.save(); }

  /* ---- small scenes, only when somebody is there to see them ---- */
  const calm = d => d.mode === 'track' && !d.goal && !(d.pet > 0) && !d.busy;
  const FUN = {
    heidi: [
      d => { const k = by.ketchup; if (!calm(k) || !near(k, d.x, d.z, 9)) return; order(d, { x: k.x + .9, z: k.z, v: 3, t: 4, act: 'stand', face: k, end: () => { bark(d, 2); order(k, { x: k.x, z: k.z, t: 5, act: 'sit', face: d }); if (Math.random() < .5) setTimeout(() => order(by.ketchup, { x: k.x, z: k.z, t: 3, act: 'lie', face: d }), 3500); } }); return 1; },
      d => { const n = world.npcs.find(n => near(d, n.x, n.z, 6)); if (!n) return; order(d, { x: n.x + Math.sin(n.ry) * .9, z: n.z + Math.cos(n.ry) * .9, v: 2.6, t: 6, act: 'sit', face: n, end: () => { n.hold = 3; n.em = 'bow'; n.emT = n.emD = 1.9; people.say(n, pick(SAID.heidi), 3.2); } }); return 1; },
      d => { bark(d, 1); d.look = { x: d.x + 8, z: d.z - 8, t: 2.5 }; return 1; },
    ],
    ketchup: [
      d => { const n = world.npcs.find(n => near(d, n.x, n.z, 7)); if (!n) return; const a = Math.random() * 6.28, bx = d.x + Math.sin(a) * 6, bz = d.z + Math.cos(a) * 6; order(d, { x: n.x + .7, z: n.z + .5, v: 2.2, t: 5, act: 'sniff', face: n, end: () => { d.loot = 5; voice(d, 'munch'); n.hold = 3.4; n.em = 'laugh'; n.emT = n.emD = 1.6; people.say(n, pick(SAID.ketchup), 3.4); order(d, { x: bx, z: bz, v: d.top, t: 4, act: 'lie' }); } }); return 1; },
      d => { d.spin = 1.3; bark(d, 1, 1); return 1; },
      d => { order(d, { x: d.x + (Math.random() - .5) * 4, z: d.z + (Math.random() - .5) * 4, v: 1.4, t: 6, act: 'sniff' }); return 1; },
    ],
    murphy: [
      d => { const n = who(d, 7); if (!n) return; order(d, { x: n.x + Math.cos(n.ry ?? 0) * .85, z: n.z - Math.sin(n.ry ?? 0) * .85, v: 1.3, t: 9, act: 'sit', face: n, end: () => { if (!n.id) { n.hold = 4; n.em = 'bow'; n.emT = n.emD = 1.9; } people.say(n, pick(n.id && SAID[n.id + '|murphy'] || SAID.murphy), 3.4); d.wag = .7; } }); return 1; },
      d => { order(d, { x: d.x, z: d.z, t: 8, act: 'lie' }); voice(d, 'huff'); return 1; },
    ],
  };
  function chatter(d, dt) { if ((d.said -= dt) > 0) return; d.said = 26 + Math.random() * 30; if (!near(d, player.x, player.z, 11)) return; const v = people.V.find(v => !v.hidden && !v.route && near(d, v.x, v.z, 3.2) && SAID[v.id + '|' + d.id]); if (v) people.say(v, SAID[v.id + '|' + d.id][0], 3.4); }

  /* ---- what each dog wants right now ---- */
  const carry = () => S.inv.fish > 0 || S.inv.rice > 0;
  function think(d, dt, t, live) {
    const pd = hyp(d.x - player.x, d.z - player.z), out = S.dogs.out === d.id, guest = d.lead; d.v = 0; d.pose = 'stand'; d.busy = false; d.sniff = false;
    if (d.pet > 0) { d.pet -= dt; d.want = Math.atan2(player.x - d.x, player.z - d.z); d.pose = d.id === 'murphy' ? 'sit' : 'stand'; d.happy = 1; d.busy = true; return; }
    if (d.eat > 0) { d.eat -= dt; d.sniff = true; d.happy = 1; d.busy = true; return; }
    if (d.fear > 0) { d.fear -= dt; d.busy = true; const f = d.dread; if (f) { d.want = Math.atan2(f.x - d.x, f.z - d.z); if (d.id === 'heidi' && (d.grr = (d.grr || 0) - dt) < 0) { d.grr = 1.7 + Math.random(); voice(d, 'growl'); } } if (d.fear <= 0) { d.shake = .9; voice(d, 'flap'); } return; }
    if (d.goal) { const g = d.goal; g.t -= dt; d.busy = true; if (g.follow) { g.x = g.follow.x; g.z = g.follow.z; } const there = reach(d, g.x, g.z, g.v, dt, g.stay); if (there) { d.pose = g.act === 'lie' || g.act === 'sit' ? g.act : 'stand'; d.sniff = g.act === 'sniff'; if (g.face) d.want = Math.atan2(g.face.x - d.x, g.face.z - d.z); if (g.end) { const e = g.end; g.end = null; e(); if (d.goal !== g) return; g.t = Math.max(g.t, 2.5); } } if (g.t < 0 && !g.keep) d.goal = null; return; }
    /* walking with a person: you, or a friend whose game says so */
    const lead = out && G.mode === 'surface' ? player : guest; if (lead) {
      d.mode = 'out'; const side = d.i === 0 ? -1 : 1, f = lead.ry ?? 0, bx = lead.x - Math.sin(f) * .9 + Math.cos(f) * 1.15 * side, bz = lead.z - Math.cos(f) * .9 - Math.sin(f) * 1.15 * side, r = hyp(bx - d.x, bz - d.z); if (r > 17) { place(d, lead.x - Math.sin(f) * 1.4, lead.z - Math.cos(f) * 1.4); if (!okay(d.x, d.z)) place(d, lead.x, lead.z); return; }
      if (d.balk) { d.want = Math.atan2(d.balk.x - d.x, d.balk.z - d.z); d.pose = 'sit'; if (hyp(lead.x - d.x, lead.z - d.z) > 16.5) { d.v = 0; } return; }
      const v = r > .7 ? Math.min(d.top * 1.15, 1.1 + (r - .6) * 3.1) : 0; if (v) { d.still = 0; reach(d, bx, bz, v, dt, .55); } else { d.still = (d.still || 0) + dt; d.want = Math.atan2(lead.x - d.x, lead.z - d.z); d.pose = G.resting && lead === player ? 'lie' : d.still > 9 ? 'lie' : d.still > 2.4 ? 'sit' : 'stand'; if (d.still > 1 && d.still < 2.3) d.sniff = true; }
      return;
    }
    if (d.mode === 'out') { d.mode = 'track'; }
    d.mode = 'track'; const k = track(d), away = hyp(k.x - d.x, k.z - d.z);
    if (away > 34 && (!seen(d) || pd > 40)) { place(d, k.x, k.z); return; }
    /* rain: Heidi will not have it */
    if (d.id === 'heidi' && sky.p.rain > .3 && k.act !== 'sleep' && !k.on) { const c = R.tea; if (!reach(d, c[0] - 1.4, c[1] - .6, 3.4, dt, .5)) return; d.pose = 'sit'; d.want = 0; d.cross = 1; return; } d.cross = 0;
    /* you smell of supper */
    if (live && pd < 5.5 && carry() && level(d.id) >= 1 && k.act !== 'sleep' && rec(d.id).fed !== sky.night && away < 13 && d.id !== 'murphy') { d.beg = (d.beg || 0) + dt; if (d.beg < 14) { d.want = Math.atan2(player.x - d.x, player.z - d.z); if (pd > 1.8) reach(d, player.x, player.z, 2.6, dt, 1.5); else { d.pose = 'sit'; d.plead = 1; if ((d.ask = (d.ask || 1.5) - dt) < 0) { d.ask = 4 + Math.random() * 3; voice(d, 'whine', 0); } } return; } } else if (pd > 12) d.beg = 0; d.plead = 0;
    /* somebody they love comes round the corner */
    if (live && pd < 7 && level(d.id) >= 1 && d.hi !== sky.night && k.act !== 'sleep' && away < 12) { d.hi = sky.night; bark(d, d.id === 'murphy' ? 1 : 2, 1); d.happy = 1.5; order(d, { follow: player, v: d.top * .7, stay: 1.1, t: 3.6, act: d.id === 'murphy' ? 'sit' : 'stand', face: player }); return; }
    if (k.on || k.run) { reach(d, k.x, k.z, k.run ? Math.max(5, away * 2.2) : away > 2 ? Math.min(d.top * .75, d.pace + away * .9) : d.pace * 1.25, dt, k.run ? .15 : .3); if (k.run && (d.yell = (d.yell || 3) - dt) < 0) { d.yell = 5 + Math.random() * 6; bark(d, 1); } return; }
    if (!reach(d, k.x, k.z, away > 3 ? Math.min(d.top * .7, 1.4 + away * .6) : d.pace, dt, .35)) return;
    d.pose = { sleep: 'lie', lie: 'lie', sit: 'sit', beg: 'sit', watch: 'sit', lamp: 'sit', play: 'lie' }[k.act] || 'stand'; d.asleep = k.act === 'sleep'; if (k.act === 'sniff' || k.act === 'patrol') d.sniff = Math.sin(t * .37 + d.i) > .1; if (k.act === 'lamp') { d.up = 1; d.want = d.want ?? 0; } else d.up = 0; if (d.asleep && pd < 2.2 && player.go > .3) d.asleep = false;
    if (k.act === 'beg') d.want = Math.atan2(R.hall[0] - d.x, -4 - d.z); if (k.act === 'watch') d.want = Math.atan2(-24.6 - d.x, -10.6 - d.z); if (d.asleep) d.want = cosy ? cosy.a + (d.i - 1) * .5 : Math.atan2(-10 - d.x, 15.5 - d.z);
    if (live && pd < 17 && !d.asleep && (d.fun -= dt) < 0) { d.fun = 17 + Math.random() * 26; const l = FUN[d.id]; for (let n = 0, j = Math.random() * l.length | 0; n < l.length; n++, j++) if (l[j % l.length](d)) break; }
  }

  /* gifts from a dog that walks with you */
  let dig = 95; function perks(dt) { const d = by[S.dogs.out]; if (!d || G.mode !== 'surface' || player.go < .2) { if (d?.id === 'murphy' && player.go < .1 && near(d, player.x, player.z, 3)) S.hp = Math.min(G.maxHp(), S.hp + dt * 2.2); return; } if (d.id === 'ketchup' && !d.goal && (dig -= dt) < 0) { dig = 110 + Math.random() * 60; const k = pick(['herb', 'rice', 'stone', 'fish']); order(d, { x: d.x, z: d.z, t: 1.8, act: 'sniff', end: () => { voice(d, 'munch'); setTimeout(() => { give(k, 1); toast(`Ketchup found something. It is ${k === 'fish' || k === 'rice' ? 'mostly whole' : 'quite wet'}`); }, 900); } }); } }

  /* ---- draw ---- */
  const PO = { yaw: 0, pitch: 0, left: 0, mouth: 0, dye: [0, 0, 0] };
  function show(d, dt, t, live) {
    const cd = hyp(d.x - G.camera.position.x, d.z - G.camera.position.z), vis = G.mode === 'surface' && cd < 74, pd = hyp(d.x - player.x, d.z - player.z), e = k => Math.min(1, dt * k), v = d.v || 0;
    const top = d.i === 0 ? 3.0 : 3.6, sp = v < .1 ? 0 : v < top ? .35 + v / top * .65 : 1 + Math.min(1, (v - top) / 2.4); d.go += (sp - d.go) * e(9); d.ph += v * dt * d.step * (v > top ? .56 : .82) / d.s; d.spin = Math.max(0, (d.spin || 0) - dt);
    let a = wrap((d.want ?? d.ry) - d.ry); d.ry += a * e(v > 3 ? 10 : 6) + (d.spin > 0 ? dt * 11 : 0); d.y += (world.groundY(d.x, d.z) - d.y) * e(13); const moving = d.go > .2;
    d.sit += ((d.pose === 'sit' && !moving ? 1 : 0) - d.sit) * e(5); d.lie += ((d.pose === 'lie' && !moving ? 1 : 0) - d.lie) * e(3.4);
    /* where the head goes: at you, at the ground, at whatever is wrong */
    let yaw = 0, pit = 0, wag = moving ? .3 : .12, mouth = 0, tilt = 0; const lk = d.look; if (lk && (lk.t -= dt) < 0) d.look = null; const f = d.look || (d.fear > 0 && d.dread) || (d.goal?.face) || (pd < 6 && !d.asleep ? player : null);
    if (f && !d.sniff) { yaw = clamp(wrap(Math.atan2(f.x - d.x, f.z - d.z) - d.ry), -1.1, 1.1); pit = f === player ? clamp((1.55 - .8 * d.s) / Math.max(1.2, pd), .06, .62) : .12; }
    if (!f && !moving && !d.asleep) yaw = Math.sin(t * .31 + d.i * 3) * .55 * Math.max(0, Math.sin(t * .17 + d.i)); if (d.up) { pit = .75; wag = .5; } if (d.sniff) { pit = -1.42 + Math.sin(t * 9) * .07; yaw = Math.sin(t * 1.3) * .35; if ((d.snf = (d.snf || 0) - dt) < 0) { d.snf = .9 + Math.random() * 1.4; if (pd < 12) voice(d, 'sniff'); } } if (d.asleep) { pit = d.i === 0 ? -.75 : -.62; yaw = .35; wag = 0; }
    if (d.happy > 0) { d.happy -= dt; wag = 1; } if (d.pet > 0 || d.eat > 0) wag = 1; else if (pd < 5 && rec(d.id).met && !d.asleep) wag = Math.max(wag, .55); if (d.plead) { tilt = Math.sin(t * .9) > .2 ? .34 : 0; wag = .8; } if (d.fear > 0 || d.balk) { wag = -.9; pit = .1; } if (d.cross) { wag = 0; pit = -.12; }
    if (d.v > 3) d.pant = 7; d.pant = Math.max(0, d.pant - dt); if (d.pant > 0 && !d.sniff) { mouth = .55 + Math.sin(t * 13) * .18; if (!moving && pd < 9 && (d.puf = (d.puf || 0) - dt) < 0) { d.puf = 1.6; voice(d, 'pant'); } } if (d.yap > 0) { d.yap -= dt; mouth = 1; pit += .18; } if (d.eat > 0) mouth = .5 + .5 * Math.sin(t * 15);
    if (sky.p.rain > .3 && G.mode === 'surface') d.wet = Math.min(1, d.wet + dt * .06); if (d.wet > .5 && !moving && Math.random() < dt * (sky.p.rain > .3 ? .07 : .5)) { d.wet = sky.p.rain > .3 ? .2 : 0; d.shake = 1; if (pd < 16) voice(d, 'flap'); sparks.burst(d.x, d.y + .6, d.z, 0x8fb8d0, 26, 2.6, .5, .10, 7); } d.shake = Math.max(0, d.shake - dt * 1.1);
    d.yaw += (yaw - d.yaw) * e(5.5); d.pitch += (pit - d.pitch) * e(6); d.wag += (wag - d.wag) * e(5); d.mouth += (mouth - d.mouth) * e(16); d.tilt += (tilt - d.tilt) * e(7);
    /* nails on stone */
    if (moving && pd < 13 && (d.claw -= dt * (1 + d.go)) < 0) { d.claw = d.i === 0 ? .15 : .24; const g = world.under(d.x, d.z); if (g !== 'grass' && g !== 'sand') voice(d, 'claws'); }
    const s = d.shake; PO.yaw = d.yaw; PO.pitch = d.pitch; PO.left = d.wag; PO.mouth = d.mouth * (d.i === 0 ? .55 : 1); PO.dye[0] = d.lie; PO.dye[1] = d.tilt; PO.dye[2] = s > 0 ? Math.min(1, s * 2.2) : 0; d.h.u.uRg5.value.w = d.asleep && d.lie > .8 ? 1 : 0;
    d.h.c.begin(); if (vis) d.h.c.put(d.x, d.y, d.z, d.ry, d.s, d.ph, d.go, d.sit, 0, 0, PO); d.h.c.end();
    const r = S.dogs.d[d.id], tg = r?.met ? d.n : ''; if (d.tk !== tg) { d.tk = tg; d.el.textContent = tg; } people.pin(d.el, d.x, d.y + (d.i ? 1.15 : .8) * d.s + .15, d.z, live && vis && !people.cur && !!tg && pd < 5 && !people.busy(d));
  }
  /* while you play at a festival stand, no dog climbs on it: they come round and sit down behind you */
  function aside(d, dt) { const fx = Math.sin(player.ry), fz = Math.cos(player.ry), u = (d.x - player.x) * fx + (d.z - player.z) * fz, w = (d.x - player.x) * fz - (d.z - player.z) * fx; if (u < -1.1 || u > 4 || Math.abs(w) > 2.6) return; const s = d.id === 'heidi' ? -1 : 1, k = Math.min(1, dt * 3), tu = Math.abs(w) < 1.9 ? u : -1.5, tw = Math.abs(w) < 1.9 ? s * 2.2 : w; const nu = u + (tu - u) * k, nw = w + (tw - w) * k; d.x = player.x + fx * nu + fz * nw; d.z = player.z + fz * nu - fx * nw; d.goal = null; d.want = Math.atan2(player.x + fx - d.x, player.z + fz - d.z); d.pose = u < -.9 ? 'sit' : 'stand'; }
  function update(dt, t, live) { if (ahead !== sky.night) { ahead = sky.night; lay(plan(sky.night + 1)); } const play = document.body.classList.contains('festive'); for (const d of D) { if (dt > 0) think(d, dt, t, live); if (dt > 0 && play) aside(d, dt); if (dt > 0) chatter(d, dt); show(d, dt, t, live); } perks(dt); }

  /* ---- what the button offers ---- */
  function prompt(late) {
    let b = null, bs = 2; for (const d of D) { const q = hyp(d.x - player.x, d.z - player.z); if (q > 1.75) continue; const s = q + Math.abs(wrap(Math.atan2(d.x - player.x, d.z - player.z) - player.ry)) * .5; if (s < bs) { bs = s; b = d; } } if (!b || player.go > .6) return null;
    for (const v of people.V) if (!v.hidden) { const q = hyp(v.x - player.x, v.z - player.z); if (q < 2.5 && q + Math.abs(wrap(Math.atan2(v.x - player.x, v.z - player.z) - player.ry)) * .5 < bs + .1) return null; }
    const r = rec(b.id), H = ic('heart'); if (b.pet > 1.2 || b.eat > 0) return null; if (!r.met) return [`${H}Let the dog sniff your hand`, () => pet(b)]; if (S.dogs.out === b.id && !late) return null; if (r.pet === sky.night) { const k = snack(b); if (k) return [`Give ${b.n} ${k === 'fish' ? 'a fish' : k === 'rice' ? 'some rice' : 'a herb'} ${ITEMS[k]}`, () => feed(b, k)]; if (level(b.id) >= 2 && S.dogs.out !== b.id) return [`${H}Walk with ${b.n}`, () => join(b)]; if (late && S.dogs.out === b.id && b.soft > 0) return [`Send ${b.n} home`, () => part(b)]; } return late ? [`${H}Pet ${b.n}`, () => pet(b)] : null;
  }
  /* you waved, danced, clapped */
  function greet(k) { for (const d of D) { if (d.soft > 0) d.soft = 0; if (!near(d, player.x, player.z, 11) || d.pet > 0) continue; if (k === 'wave' || k === 'clap') { bark(d, 1, 1); d.asleep = false; order(d, { follow: player, v: d.top * .7, stay: 1.2, t: 5, act: 'sit', face: player }); } else if (k === 'dance') { d.spin = 1.4; d.happy = 2; if (d.i === 0) bark(d, 3); } else if (k === 'bow' && d.id === 'murphy') order(d, { x: d.x, z: d.z, t: 3, act: 'lie' }); } }
  /* something is wrong over there */
  function scare(x, z, secs = 5, r = 22) { let n = 0; for (const d of D) if (near(d, player.x, player.z, r) && !(d.pet > 0)) { d.dread = { x, z }; d.fear = secs + d.i * .3; d.goal = null; d.asleep = false; n++; if (d.id === 'ketchup') voice(d, 'whine', 0); } return n; }
  /* and now it is all right again */
  function comfort() { let b = null, m = 60; for (const d of [by.murphy, by.ketchup, by.heidi]) { const q = hyp(d.x - player.x, d.z - player.z); if (q < m) { m = q; b = d; } } if (!b) return null; if (m > 24) { const a = player.ry + Math.PI, p = world.snap(player.x + Math.sin(a) * 13, player.z + Math.cos(a) * 13); if (p && !near(b, player.x, player.z, 34)) place(b, ...p); } b.fear = 0; b.goal = null; b.happy = 4; order(b, { follow: player, v: b.top * .8, stay: 1.05, t: 9, act: 'sit', face: player, end: () => { voice(b, 'whine', 1); hearts(b, 6); } }); return b; }
  const card = () => S.dogs.out ? DOGS.findIndex(d => d.id === S.dogs.out) + 1 : 0;
  /* a dog out with a friend keeps to that friend. Yours stays yours. */
  function friends(ps) { for (const d of D) d.lead = null; for (const p of ps) { const d = D[(p.dog | 0) - 1]; if (d && !d.lead && S.dogs.out !== d.id && p.w[0] === 'o' && Number.isFinite(p.x)) d.lead = p; } }
  return { home, D, by, rec, level, update, prompt, greet, scare, comfort, order, bark, voice, place, track, card, friends, pet, feed, join, part, near, geo: dogGeo, tick: dt => { for (const d of D) if (d.soft > 0) d.soft -= dt; } };
}

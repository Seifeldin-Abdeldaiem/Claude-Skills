/* Ten odd things on the island. Nothing points at them. Finding one is worth a quiet chime and a line in the journal. */
import * as THREE from 'three';
import { clamp, lerp, smooth } from './mb.js';
import { surf } from './gfx.js';
import { D } from './decals.js';
import { Crowd, emote } from './chars.js';
import { ic } from './icons.js';
import * as K from './curios.js';
import { RACK, UGG, CROW, DOOR, SNOW, STACK, WELL, STONES, PIER } from './places.js';

/* id: name, what the journal says once found, and the hint before that */
export const ODD = {
  uggs: ['Black Uggs', 'Somebody left these at the hot spring. Somebody very, very large.', 'Bathers leave their shoes by the water.'],
  crow: ['Good manners', 'The scarecrow waved back. The crow on its shoulder saw nothing.', 'Be polite to whoever watches over the rice.'],
  song: ['Five wet stones', 'Walked in the right mood, the beach plays along.', 'Some stones on the west beach are worth stepping on.'],
  post: ['Late post', 'A bottle with a letter in it. They only come ashore after midnight.', 'After midnight the tide brings the post.'],
  door: ['A very small house', 'Three knocks, and three knocks back.', 'Not every door in the city is your size.'],
  whale: ['The one who passes', 'It came up beside the pier, looked at you, and went on.', 'Stand still at the end of the pier, for longer than you want to.'],
  well: ['The proud well', 'It takes a coin, and a second one. The third it throws back.', 'The well in the square has its pride.'],
  tea: ['Tea for two', 'Down there somebody had already poured the second cup.', 'On some floors of the Hollow it smells of tea.'],
  snow: ['Someone in the square', 'Nobody saw who built it. It was wearing your kind of smile.', 'When it snows, look around the square.'],
  stack: ['Five on top of each other', 'They stood. You hardly dared to breathe.', 'By the falls there are flat stones, and time.'],
};
const IDS = Object.keys(ODD), HITS = 9;
const LETTERS = ['To whoever finds this. I have eaten your half of the dumplings. I am on a boat now. You cannot reach me.', 'I threw this in to see how far it gets. If you are reading it, it got to you. That is far enough.', 'Dear sea. Please bring back my left sandal. The right one misses it.', 'I was afraid of the dark for years. Then I learned that it is only the island with its eyes closed. Sleep well.', 'If found, please return to the water. It likes travelling.', 'I am eight and this is my best secret: there is a small house in the city, and somebody lives in it.'];

export function initOdd(G) {
  const { S, world, player, sparks, decals, sfx, audio, toast, save, sky, COIN } = G, scene = world.scene, solid = surf('solid', { nocut: true }), gy = world.groundY; S.odd = S.odd && typeof S.odd === 'object' ? S.odd : {};
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = new THREE.Vector3(), Z = new THREE.Vector3(); let clock = 0, slowT = 0, tNight = 0;
  const near = (o, r) => Math.hypot(player.x - o.x, player.z - o.z) < r, far = [];
  const mesh = (geo, at, ry = 0, s = 1, reach = 46) => { const m = new THREE.Mesh(geo, solid); m.position.set(at.x, at.y ?? gy(at.x, at.z), at.z); m.rotation.y = ry; m.scale.setScalar(s); m.castShadow = m.receiveShadow = true; scene.add(m); m.userData.on = true; if (reach) far.push([m, reach]); return m; };
  const has = id => !!S.odd[id]; function find(id) { if (has(id)) return false; const first = !count(); S.odd[id] = G.night(); const [n] = ODD[id]; setTimeout(() => { toast(`${ic('star')} <b>${n}</b>. Oddities ${count()}/${IDS.length}${first ? '. They are in your journal' : ''}`); audio.chime(); }, 700); save(); return true; }
  const count = () => IDS.filter(has).length;

  /* ---- 1. two boots, taller than you ---- */
  const rack = mesh(K.rackGeo(), RACK, .12), boots = new THREE.InstancedMesh(K.giantBoot(), surf('solid'), 2), pair = mesh(K.pairGeo(), UGG, .5, 1.12); boots.castShadow = boots.receiveShadow = true; boots.frustumCulled = false; boots.userData.on = !S.uggs; scene.add(boots); far.push([boots, 42]); pair.userData.on = false; pair.visible = false;
  const B = [-1, 1].map((s, i) => ({ x: UGG.x + s * 1.02, z: UGG.z + s * .16, ry: .30 + s * .16, r: .95, sx: 0, sz: 0, vx: 0, vz: 0, q: 0, i, s: 1, burst: false })), uy = gy(UGG.x, UGG.z); let hits = 0, gone = S.uggs ? 9 : 0, fluff = 0;
  /* real tufts of wool: they pop out, slow down in the air and sail to the ground */
  const TN = 130, tufts = new THREE.InstancedMesh(K.tuftGeo(), solid, TN), W = Array.from({ length: TN }, () => ({ t: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, s: 1, r: 0 })); tufts.frustumCulled = false; tufts.castShadow = false; tufts.visible = false; scene.add(tufts); let tn = 0, wt = 0;
  const wool = (x, y, z, n, sp = 2.4) => { wt = 6; for (let i = 0; i < n; i++) { const w = W[tn++ % TN], a = Math.random() * 6.28, e = Math.random() * 2 - .5, v = sp * (.4 + Math.random() * .9); w.t = 3 + Math.random() * 2.6; w.x = x + (Math.random() - .5) * .5; w.y = y; w.z = z + (Math.random() - .5) * .5; w.vx = Math.sin(a) * v; w.vz = Math.cos(a) * v; w.vy = e * v + .6; w.s = .45 + Math.random() * .95; w.r = a; } };
  function drawWool(dt) { wt -= dt; tufts.visible = wt > 0; if (!tufts.visible) return; const q = Math.exp(-dt * 2.6); W.forEach((w, i) => { w.t -= dt; w.vx *= q; w.vz *= q; w.vy = w.vy * q - dt * 1.5; const g = uy + .06; if (w.t > 0) { w.x += (w.vx + Math.sin(clock * 1.7 + w.r) * .25) * dt; w.z += w.vz * dt; w.y = Math.max(g, w.y + w.vy * dt); } const s = w.t > 0 ? w.s * Math.min(1, w.t * 1.6) : 0; M.compose(P.set(w.x, w.y, w.z), Q.setFromEuler(E.set(w.r + (w.y > g ? clock : 0), w.r * 2, 0)), Z.setScalar(s)); tufts.setMatrixAt(i, M); }); tufts.instanceMatrix.needsUpdate = true; }
  function thump(test, big) {
    if (S.uggs || gone || !boots.visible) return; let hit = false; for (const b of B) if (test(b)) { hit = true; const dx = b.x - player.x, dz = b.z - player.z, d = Math.hypot(dx, dz) || 1, f = big ? 6 : 3.4; b.vx += dz / d * f; b.vz -= dx / d * f; b.q = big ? 1 : .7; wool(b.x - dx / d * .8, uy + 1.2 + Math.random() * .9, b.z - dz / d * .8, big ? 14 : 7); decals.play(D.star, b.x - dx / d * .85, uy + 1.2, b.z - dz / d * .85, big ? 1.5 : 1, 0xfff0d6, .16); }
    if (!hit) return; hits += big ? 2 : 1; sfx.hit(big ? .5 : .25); sfx.step('grass', 1); G.shake(big ? .16 : .08); if (hits >= HITS) burst();
  }
  function burst() { gone = .001; sfx.slam(); sfx.fall(1.6); G.shake(.4); for (const b of B) { for (let i = 0; i < 5; i++) wool(b.x + (Math.random() - .5) * 1.4, uy + .5 + i * .55, b.z + (Math.random() - .5) * 1.4, 13, 5); decals.play(D.puff, b.x, uy + 1.2, b.z, 3.2, 0xf6ead2, .7); decals.play(D.ring, b.x, uy + .08, b.z, 3.4, 0xfff0d6, .5); } fluff = 5; sparks.burst(UGG.x, uy + 1.6, UGG.z, 0xfff0d6, 40, 5, .5, .3, 2); }
  function drawBoots(dt) {
    for (const b of B) { const k = 62; b.vx += (-b.sx * k - b.vx * 4.2) * dt; b.vz += (-b.sz * k - b.vz * 4.2) * dt; b.sx = clamp(b.sx + b.vx * dt, -.45, .45); b.sz = clamp(b.sz + b.vz * dt, -.45, .45); b.q = Math.max(0, b.q - dt * 2.6); const sq = Math.sin(b.q * 9) * b.q * .16 + hits / HITS * .06, g = gone ? Math.min(1, gone / .16) : 0, pop = gone ? 1 + g * .3 : 1; M.compose(P.set(b.x, uy - .02, b.z), Q.setFromEuler(E.set(b.sx, b.ry, b.sz, 'YXZ')), Z.set((1 + sq * .7) * pop, (1 - sq) * pop, (1 + sq * .7) * pop)); boots.setMatrixAt(b.i, M); } boots.instanceMatrix.needsUpdate = true;
  }
  function take() { S.uggs = 1; S.look.uggs = 'black'; pair.userData.on = pair.visible = false; G.wear(); sfx.get(); G.banner('Black Uggs'); toast(`${ic('star')} Yours now. Soft, warm and quiet. You can change shoes in the wardrobe`); find('uggs'); save(); }

  /* ---- 2. the one who minds the rice ---- */
  const crow = new Crowd(K.crowGeo(), 1, scene), cy = gy(CROW.x, CROW.z), pose = { yaw: 0, pitch: 0, left: 0, mouth: 0, roll: 0 }; let cq = null, seenEm = 0, cEm = null, cT = 0;
  /* ---- 3. five stones ---- */
  const cx0 = STONES[2]; mesh(K.stonesGeo(STONES, gy, cx0[0], cx0[1]), { x: cx0[0], y: 0, z: cx0[1] }, 0); let onStone = -1, sung = [], sungT = 0;
  /* ---- 4. the post ---- */
  const bottle = mesh(K.bottleGeo(), { x: 0, y: 0, z: 0 }, 0, 1.25, 0); bottle.visible = false; let bNight = 0; const shore = {}; const wash = n => { const x = 26 + (n * 3.7 % 11); let z = 104; for (let i = 0; i < 60 && gy(x, z) > .10; i++) z += .25; shore.x = x; shore.z = z; bottle.position.set(x, gy(x, z) + .10, z); bottle.rotation.set(1.25, n * 1.9 % 6, 0, 'YXZ'); };
  /* ---- 5. the small house ---- */
  const dy = gy(DOOR.x, DOOR.z); mesh(K.doorGeo(), DOOR, .12, 1.15, 34); let knocks = 0, knockT = 0, answer = 0;
  /* ---- 6. it passes ---- */
  const whale = mesh(K.whaleGeo(), { x: 0, y: -9, z: 0 }, 0, 1, 0); whale.visible = false; whale.castShadow = false; let still = 0, pass = -1, wNight = 0, blow = false;
  /* ---- 7. the well ---- */
  let dropped = 0;
  /* ---- 9 and 10 ---- */
  const snowman = mesh(K.snowGeo(), SNOW, .5, 1.05); snowman.userData.on = false; const sy = gy(STACK.x, STACK.z), stones = new THREE.InstancedMesh(K.pebbleGeo(), solid, 11); stones.castShadow = stones.receiveShadow = true; stones.frustumCulled = false; scene.add(stones); stones.userData.on = true; far.push([stones, 34]);
  const SIZE = [1.25, 1.02, .84, .66, .48], loose = [[-.72, .34], [.66, .5], [-.5, -.62], [.78, -.3], [.1, .86], [-1.05, -.1]], st = { n: has('stack') ? 5 : 0, sway: 0, t: 0, off: [0, 0, 0, 0, 0], fall: 0, hold: 0 };
  function drawStones(dt) {
    st.t += dt; if (st.fall > 0) { st.fall -= dt; if (st.fall <= 0) { st.n = 0; } } const w = st.n < 5 && !st.fall ? Math.sin(st.t * 2.1) * (.03 + st.n * .016) : 0; st.sway = w; let y = sy;
    for (let i = 0; i < 5; i++) { const s = SIZE[i], up = i < st.n, l = loose[i], f = st.fall > 0 ? 1 - st.fall / .7 : 0; if (up) { const x = STACK.x + st.off[i] + w * i * .7 + f * Math.sin(i * 2.2) * i * .22, z = STACK.z + f * Math.cos(i * 2.2) * i * .22; M.compose(P.set(x, lerp(y, sy, f * f), z), Q.setFromEuler(E.set(f * i * .4, i * 1.9, w * .5 + f * i * .5)), Z.setScalar(s)); y += .165 * s; } else M.compose(P.set(STACK.x + l[0], gy(STACK.x + l[0], STACK.z + l[1]), STACK.z + l[1]), Q.setFromEuler(E.set(0, i * 2.3, 0)), Z.setScalar(s)); stones.setMatrixAt(i, M); }
    /* an older, smaller stack beside it, so you know what the stones are for */
    let y2 = sy; for (let i = 0; i < 4; i++) { const s = .62 - i * .12; M.compose(P.set(STACK.x + 1.35 + Math.sin(i * 3) * .02, y2, STACK.z - .7), Q.setFromEuler(E.set(0, i * 1.3, 0)), Z.setScalar(s)); stones.setMatrixAt(5 + i, M); y2 += .165 * s; } for (let i = 9; i < 11; i++) { M.compose(P.set(STACK.x - 1.1 + i * .05, sy, STACK.z + (i - 9) * .5 - .9), Q.setFromEuler(E.set(0, i, 0)), Z.setScalar(.5)); stones.setMatrixAt(i, M); } stones.instanceMatrix.needsUpdate = true;
  }
  function lay() {
    if (st.fall > 0) return; const off = st.sway * (st.n ? 1.1 : 0), miss = Math.abs(st.sway) > .032 && st.n > 0; if (miss) { st.fall = .7; sfx.mine(); setTimeout(() => sfx.tap(), 140); setTimeout(() => sfx.tap(), 260); return G.say(STACK.x, sy + 1.2, STACK.z, 'Too soon', 'note'); } st.off[st.n] = (st.off[st.n - 1] || 0) + off * .5; st.n++; st.t = 0; sfx.tap(); audio.note(st.n - 1); decals.play(D.ring, STACK.x, sy + .06, STACK.z, .9, 0xcfe8ff, .5); if (st.n === 5) { sparks.burst(STACK.x, sy + .9, STACK.z, 0xcfe8ff, 26, 1.6, 1.4, .12, -.4); find('stack'); audio.chime(); }
  }

  /* ---- 8. somewhere below ---- */
  let sipped = 0;
  function tea(l) { if (sipped === l.seed) return ['Bow to your host', () => { player.em = 'bow'; player.emD = player.emT = 1.6; G.say(l.tea.x, 1.9, l.tea.z - .7, 'He bows back, with a small click', 'note'); }]; return ['Take the second cup', () => { sipped = l.seed; S.hp = G.maxHp(); sfx.pour(); audio.note(2); sparks.burst(player.x, 1.2, player.z, 0xffe0a8, 20, 1.4, 1.1, .16, -.6); toast('Jasmine. Far too hot, and exactly right. You feel whole again'); find('tea'); G.hud(); }]; }

  function prompt() {
    const mode = G.mode(); if (mode === 'cave') { const l = G.level(); return l?.tea && near(l.tea, 1.9) ? tea(l) : null; } if (mode !== 'surface') return null;
    if (pair.visible && near(UGG, 1.8)) return [ic('star') + 'Pick up the boots', take]; if (!S.uggs && !gone && boots.visible && near(UGG, 3.0) && !near(RACK, 1.0)) return ['Read the tag', () => toast(hits ? 'The tag says: large. The seams are giving way' : 'The tag says: large. They wobble a little when you lean on them')]; if (near(RACK, 1.5)) return ['Look at the shoes', () => toast(S.uggs ? 'Seven pairs, and a gap with a lot of fluff in it' : 'Seven pairs of sandals. And then there is that')];
    if (bottle.visible && near(shore, 1.7)) return ['Pick up the bottle', () => { bottle.visible = false; bNight = G.night(); sfx.pick(); G.openPanel('A bottle, with a letter', `<p style="font:italic 600 21px/1.45 'Cormorant Garamond',serif;color:#ffe9c0;padding:6px 2px 10px">${LETTERS[G.night() % LETTERS.length]}</p>`, () => {}); find('post'); }];
    if (near(DOOR, 1.5)) return ['Knock', () => { if (answer) return; knocks = knockT > 0 ? knocks + 1 : 1; knockT = 1.6; sfx.tap(); G.say(DOOR.x, dy + .95, DOOR.z + .2, 'tok', 'note'); }];
    if (near(WELL, 2.3)) return S.coins > 0 ? ['Drop a coin in the well', () => { S.coins--; dropped++; sfx.coin(); const n = dropped; setTimeout(() => { sfx.splash(); if (n % 3) return; S.coins += 1 + (has('well') ? 0 : 9); G.hud(); sparks.burst(WELL.x, gy(WELL.x, WELL.z) + 1.3, WELL.z, 0xffd070, 16, 3, .8, .16, 5); G.say(player.x, player.y + 2.3, player.z, 'Ow', 'note'); sfx.clink(1.2); toast(has('well') ? 'It throws that one back too' : `The well throws it back, and ${COIN} 9 more. Hard`); find('well'); }, 850); G.hud(); }] : null;
    if (snowman.visible && near(SNOW, 1.8)) return ['Straighten the hat', () => { sfx.pick(); sparks.burst(SNOW.x, gy(SNOW.x, SNOW.z) + 1.2, SNOW.z, 0xffffff, 18, 1.4, 1, .1, 1.5); if (!find('snow')) toast('It looks pleased. It always looks pleased'); }];
    if (st.n < 5 && st.fall <= 0 && near(STACK, 1.7)) return [st.n ? 'Lay the next stone when it stands still' : 'Lay a flat stone', lay]; return null;
  }

  function update(dt, t, paused) {
    clock = t; if (G.mode() !== 'surface') { still = 0; return; } const x = player.x, z = player.z;
    /* only what is close is drawn at all */
    if ((slowT -= dt) < 0) { slowT = .4; for (const [m, r] of far) m.visible = m.userData.on && Math.hypot(m === boots ? UGG.x - x : m === stones ? STACK.x - x : m.position.x - x, m === boots ? UGG.z - z : m === stones ? STACK.z - z : m.position.z - z) < r; snowman.userData.on = sky.kind === 'snow'; const n = G.night(); if (n !== tNight) { tNight = n; dropped = 0; if (st.n === 5 && !has('stack')) st.n = 0; } const late = sky.hour >= 8 && bNight !== n; if (late && !bottle.visible) wash(n); bottle.visible = late && Math.hypot(shore.x - x, shore.z - z) < 48; }
    drawWool(dt); if (gone && gone < 9) { gone += dt; if (gone > .16) { boots.userData.on = boots.visible = false; if (!S.uggs && gone > .9) { gone = 9; pair.userData.on = pair.visible = true; pair.position.y = uy + 1.8; pair.userData.v = 0; } } if (boots.visible) drawBoots(dt); } else if (boots.visible) drawBoots(dt);
    if (pair.visible) { if (pair.position.y > uy) { pair.userData.v -= dt * 9; pair.position.y += pair.userData.v * dt; if (pair.position.y <= uy) { pair.position.y = uy; if (pair.userData.v < -1.4) { pair.userData.v *= -.4; pair.position.y = uy + .001; sfx.step('grass', 1); } } } else if (Math.random() < dt * 2) sparks.burst(UGG.x, uy + .5, UGG.z, 0xffe6b0, 2, .7, 1.1, .10, -.5); }
    if (fluff > 0) { fluff -= dt; if (Math.random() < dt * 7) wool(UGG.x + (Math.random() - .5) * 5, uy + 3 + Math.random(), UGG.z + (Math.random() - .5) * 4, 1, .4); }
    /* the scarecrow waits until you are done, then does the same */
    const dc = Math.hypot(CROW.x - x, CROW.z - z); crow.begin(); if (dc < 46) {
      if (player.emT > 0 && dc < 8) { cq = player.em; seenEm = .55; } else if (cq && (seenEm -= dt) < 0) { cEm = cq; cq = null; cT = 2.2; sfx.step('grass', 1); if (cEm === 'wave' || cEm === 'bow') find('crow'); } if (cT > 0) cT -= dt; const e = cT > 0 ? emote(cEm, 2.2 - cT) : null; pose.left = e ? e.left ?? 0 : .1; pose.yaw = e ? e.yaw || 0 : 0; pose.pitch = e ? e.pitch || 0 : .05; pose.roll = (e?.roll || 0) + Math.sin(t * .9) * .03; const ry = e ? Math.atan2(x - CROW.x, z - CROW.z) : -.9; crow.ry = crow.ry === undefined ? ry : crow.ry + Math.atan2(Math.sin(ry - crow.ry), Math.cos(ry - crow.ry)) * Math.min(1, dt * 5); crow.put(CROW.x, cy + (e?.y || 0) * .4, CROW.z, crow.ry, 1.22, 0, 0, e ? e.swing || 0 : .1, 0, e?.lean || 0, pose);
    } crow.end(); if (paused) return;
    /* stones that sing */
    let s = -1; if (z > 100) for (let i = 0; i < 5; i++) if (Math.hypot(STONES[i][0] - x, STONES[i][1] - z) < .62) s = i; if (s !== onStone) { onStone = s; if (s >= 0) { audio.note(s); setTimeout(() => audio.note(s + 2), 70); decals.play(D.ring, STONES[s][0], gy(STONES[s][0], STONES[s][1]) + .3, STONES[s][1], 1.1, 0x9fe8e0, .9); sparks.burst(STONES[s][0], .7, STONES[s][1], 0x9fe8e0, 8, 1, 1, .10, -.6); if (!sung.includes(s)) sung.push(s); sungT = 6; if (sung.length === 5) { sung = []; [0, 2, 4, 3, 4].forEach((k, i) => setTimeout(() => { audio.note(k); decals.play(D.ring, STONES[i][0], gy(STONES[i][0], STONES[i][1]) + .3, STONES[i][1], 1.5, 0xffe0a0, 1.1); }, 500 + i * 190)); find('song'); } } } if (sungT > 0 && (sungT -= dt) <= 0) sung = [];
    /* somebody small is home */
    if (knockT > 0 && (knockT -= dt) <= 0) { if (knocks === 3) answer = .01; else if (knocks > 3) G.say(DOOR.x, dy + .95, DOOR.z + .2, 'All right, all right', 'note'); knocks = 0; } if (answer) { const a = answer; answer += dt; for (const k of [.5, .8, 1.1]) if (a < k && answer >= k) { sfx.tick(); sfx.tap(); G.say(DOOR.x + (k - .8) * .8, dy + .8 + k * .2, DOOR.z + .2, 'tok', 'note'); } if (a < 1.9 && answer >= 1.9) { sparks.burst(DOOR.x, dy + .5, DOOR.z + .15, 0xffd890, 16, .9, 1.2, .08, -.4); if (find('door')) { G.give('ember', 1); toast(`Something small is pushed out under the door: ${ic('ember')}`); } } if (answer > 2.6) answer = 0; }
    /* and somebody large */
    if (pass < 0) { still = z > PIER.z - 3.6 && Math.abs(x) < 3.5 && player.go < .05 && !G.busy() ? still + dt : 0; if (still > 11 && wNight !== G.night()) { pass = 0; wNight = G.night(); blow = false; still = 0; audio.hum(); } }
    else { pass += dt; const T = 17, u = pass / T; whale.visible = u < 1; const wx = lerp(-34, 34, u), rise = Math.sin(clamp((u - .12) / .76) * Math.PI); whale.position.set(wx, -3.4 + rise * 3.5 + Math.sin(pass * .8) * .12, PIER.z + 9.6 + Math.sin(u * Math.PI) * -1.4); whale.rotation.set(-Math.cos(clamp((u - .12) / .76) * Math.PI) * .20, Math.PI / 2, Math.sin(pass * .6) * .05, 'YXZ'); if (Math.random() < dt * 14 && rise > .25) sparks.burst(wx + (Math.random() - .6) * 9, .3, whale.position.z + (Math.random() - .5) * 3, 0x9ff4ff, 2, .8, 1.6, .12, -.3); if (!blow && u > .46) { blow = true; for (let i = 0; i < 4; i++) sparks.burst(wx + 3.2, 1.6 + i * .9, whale.position.z, 0xcff8ff, 22, 1.5 + i * .4, 1.8, .24, 2.2); sfx.splash(); audio.note(0); setTimeout(() => audio.note(4), 420); find('whale'); } if ((pass * 2 | 0) !== ((pass - dt) * 2 | 0) && rise > .2) decals.play(D.ring, wx + 3, .06, whale.position.z, 4.5, 0x8fe4f0, 1.8, 0, 0, .3); if (u >= 1) { pass = -1; whale.visible = false; } }
    if (stones.visible) drawStones(dt);
  }
  /* the page in the journal */
  const page = () => `<p>Things nobody else seems to have noticed. ${count() === IDS.length ? 'You found every one of them.' : ''}</p>` + IDS.map(id => { const [n, was, hint] = ODD[id]; return `<div class="row"${has(id) ? '' : ' style="opacity:.62"'}><div>${has(id) ? `<b>${n}</b><br><span style="color:#ecd6b0">${was}</span>` : `<span style="color:#ecd6b0">${hint}</span>`}</div>${has(id) ? `<span class="done" style="white-space:nowrap">night ${S.odd[id]}</span>` : ''}</div>`; }).join('');
  drawBoots(0); drawStones(0); crow.begin(); crow.end();
  return { find, count, has, total: IDS.length, page, prompt, update, thump, take, get hits() { return hits; }, get pair() { return pair.visible; }, get stack() { return st; }, get whale() { return pass; }, bottle, shore, whaleMesh: whale };
}

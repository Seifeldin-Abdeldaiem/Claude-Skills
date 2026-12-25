/* Small wrong things. Rare, quiet, never explained at the time, and always followed by something kind.
   None of it happens when the player has switched it off (S.spook === false). None of it takes control away, and none of it is loud. */
import * as THREE from 'three';
import { MB, C, L } from './mb.js';
import { surf } from './gfx.js';
import { ell, un, mirror, blob, cone } from './sculpt.js';

const pick = a => a[Math.random() * a.length | 0], wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const KIND = ['Cold tonight. Have a chestnut.', 'There you are. We were just talking about you.', 'You look like you have seen a tax collector.', 'Walk with us a bit, if you like.', 'Lovely night. Quiet, for a second there.'];
/* a fox mask on a post, the kind people hang out for the festival */
function mask() { const m = new MB(91); m.lathe(0, 0, 0, [[.05, 0], [.042, .8], [.045, 1.52], [0, 1.54]], 8, 0x5a3a28, L.wood); const w = C(0xf2e8da), r = C(0xb5352a); blob(m, un(.05, ell(0, 1.62, .06, .19, .22, .07), cone(0, 1.55, .10, 0, 1.52, .25, .075, .03), mirror(cone(.12, 1.78, .04, .16, 1.96, .02, .06, .012))), { lo: [-.26, 1.36, -.05], hi: [.26, 2.02, .30], res: .026, c: (x, y) => { const e = Math.hypot((Math.abs(x) - .085) * 1, (y - 1.655) * 2.1); return e < .045 ? C(0x14090a) : (e < .066 || (y > 1.86 && Math.abs(x) > .1) || Math.hypot(x, (y - 1.76) * .7) < .03) ? r : w; }, l: L.plain }); m.ball(0, 1.525, .272, .022, .016, .014, 0x14090a, L.plain, { n: 4, seg: 7 }); return m.geo(); }

export function initEerie(G) {
  const { S, world, player, camera, people, dogs, audio, sfx, sky } = G, on = () => S.spook !== false, dist = (x, z) => Math.hypot(player.x - x, player.z - z);
  let amount = 0, goal = 0, left = 0, sent = 0, cool = 150, tonight = 0, night = 0, ev = null, mode0 = null;
  const look = new THREE.Vector3(), seen = (x, z) => { camera.getWorldDirection(look); const dx = x - camera.position.x, dz = z - camera.position.z, l = Math.hypot(dx, dz) || 1, f = Math.hypot(look.x, look.z) || 1; return (dx * look.x + dz * look.z) / l / f > .55; };
  /* the air goes thin for a while. The look of it, if the picture side has one, is asked for politely */
  const pulse = (n, secs = 8) => { if (on()) { goal = Math.max(goal, n); left = Math.max(left, secs); } };
  function air(dt) { if ((left -= dt) < 0 || !on()) goal = 0; amount += (goal - amount) * Math.min(1, dt * (goal > amount ? .5 : .35)); if (amount < .004) amount = 0; if (Math.abs(amount - sent) > .01 || (!amount && sent)) { sent = amount; for (const o of [world, G.gfx]) (o.mood?.eerie ?? o.eerie)?.call(o.mood ?? o, amount, player.x, player.z, 26); } }

  /* masks: they look along the lane. Unless you are not looking */
  const im = new THREE.InstancedMesh(mask(), surf('solid'), 3), D = new THREE.Object3D(), M = [[-3.6, -14.4, 1.1], [3.7, -21.8, -1.2], [-19.4, -18.2, .6]].map(([x, z, ry]) => { const p = world.snap(x, z) || [x, z]; return { x: p[0], z: p[1], home: ry, ry }; });
  const setMask = (m, i) => { D.position.set(m.x, world.groundY(m.x, m.z), m.z); D.rotation.set(0, m.ry, 0); D.updateMatrix(); im.setMatrixAt(i, D.matrix); im.instanceMatrix.needsUpdate = true; }; M.forEach(setMask); im.castShadow = im.receiveShadow = true; im.computeBoundingSphere(); world.scene.add(im); let maskT = 0;
  const MAN = { x: 0, z: 0 }; void MAN;
  function masks(dt) { if ((maskT -= dt) > 0) return; maskT = .35; const watch = on() && sky.night > 1 && sky.hour > 2.5; im.visible = Math.hypot(camera.position.x + 6, camera.position.z + 18) < 70; M.forEach((m, i) => { const d = dist(m.x, m.z); if (d > 30 || seen(m.x, m.z)) return; const w = watch && d < 22 && d > 2 ? Math.atan2(player.x - m.x, player.z - m.z) : m.home; if (Math.abs(wrap(w - m.ry)) > .12) { m.ry = w; setMask(m, i); } }); }

  /* paper lanterns, found once, so that they can lean */
  const paper = []; { const g = world.models('lant').map(m => m[0]), m = new THREE.Matrix4(); world.scene.traverse(o => { if (o.isInstancedMesh && g.includes(o.geometry)) for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); paper.push({ o, i, m: m.clone(), x: m.elements[12], z: m.elements[14] }); } }); }
  const Q = new THREE.Quaternion(), R = new THREE.Matrix4(), P = new THREE.Matrix4(), axis = new THREE.Vector3();
  function lean(list, k) { for (const l of list) { const dx = 76 - l.x, dz = -76 - l.z, d = Math.hypot(dx, dz); axis.set(dz / d, 0, -dx / d); R.makeRotationFromQuaternion(Q.setFromAxisAngle(axis, k)); P.copy(l.m); const x = P.elements[12], y = P.elements[13], z = P.elements[14]; P.setPosition(0, -.3, 0).premultiply(R).setPosition(P.elements[12] + x, P.elements[13] + y + .3, P.elements[14] + z); l.o.setMatrixAt(l.i, k ? P : l.m); l.o.instanceMatrix.needsUpdate = true; } }

  const crowd = r => world.npcs.filter(n => dist(n.x, n.z) < r);
  const EV = {
    lanterns: { ok: () => dist(0, 0) < 40, run: () => { const l = paper.filter(p => dist(p.x, p.z) < 34); if (l.length < 6) return 0; pulse(.35, 10); ev.list = l; return 12; }, step: t => lean(ev.list, Math.sin(Math.min(1, t / 3) * 1.571) * Math.min(1, Math.max(0, (12 - t) / 1.4)) * .42), end: () => lean(ev.list, 0) },
    figure: { ok: () => !G.tale.M.on && !G.tale.done, run: () => { for (const [x, z] of [[0, -39], [-41, 0], [0, 42], [43, 1], [-14, -25], [14, 30], [-30, 12], [22, -24]]) { const d = dist(x, z); if (d > 24 && d < 42 && seen(x, z)) { G.tale.T.loom(x, z, 14); return 9; } } return 0; } },
    still: { ok: () => crowd(24).length > 6, run: () => { const n = pick(crowd(20).filter(n => dist(n.x, n.z) > 9 && seen(n.x, n.z))); if (!n) return 0; n.hold = 30; ev.n = n; pulse(.3, 12); return 26; }, step: () => { const n = ev.n; if (dist(n.x, n.z) < 4.2) { n.hold = 3; n.em = 'laugh'; n.emT = n.emD = 1.6; people.say(n, pick(['Sorry. Miles away.', 'Was I staring? I was counting the lamps.', 'Oh! I thought you were somebody else. Evening.']), 3); ev.t = 99; } }, end: () => { ev.n.hold = Math.min(ev.n.hold, 1); } },
    tune: { ok: () => true, run: () => { audio.wrong(8); return 9; } },
    frogs: { ok: () => audio.isHushed && !audio.isHushed(), run: () => { audio.hush(13); audio.quiet(12); pulse(.4, 11); return 13; } },
    steps: { ok: () => true, run: () => 40, step: () => { const g = player.go > .5; if (ev.g && !g && (ev.c = ev.c || 0) < 4) { ev.c++; G.after(.42, () => { audio.from(player.x - Math.sin(player.ry) * 4, player.z - Math.cos(player.ry) * 4, () => sfx.step('stone', .8), 14); }); if (ev.c === 4) ev.t = Math.max(ev.t, 36); } ev.g = g; } },
    stare: { ok: () => dogs.D.some(d => dist(d.x, d.z) < 13 && !d.asleep), run: () => { const a = Math.random() * 6.28; dogs.scare(player.x + Math.sin(a) * 17, player.z + Math.cos(a) * 17, 5.5, 14); audio.hush(6); pulse(.25, 5); return 7; } },
  };
  let under = 60;
  function deep(dt) { const l = G.level; if (!l || l.depth < 2 || G.tale.done || (under -= dt) > 0) return; under = 70 + Math.random() * 80; if (l.zombies.some(z => z.state !== 'idle' && dist(z.x, z.z) < 13)) { under = 12; return; } const n = 3 + (Math.random() * 3 | 0); for (let i = 0; i < n; i++) G.after(i * 1.25, () => G.level === l && sfx.under()); if (S.tale.f.heard) G.after(n * 1.25 + .5, () => G.level === l && people.say({ x: player.x, z: player.z + 1.4, y: -1.3, s: .9 }, `...${pick(['forty-one', 'eighty-eight', 'one hundred and twelve', 'one hundred and forty'])}...`, 2.4)); }

  let last = '';
  function update(dt, live) {
    air(dt); if (G.mode === 'surface') masks(dt);
    if (!on()) { if (ev) { EV[ev.k].end?.(); ev = null; } return; } if (G.mode === 'cave') { deep(dt); return; } if (G.mode !== 'surface') return;
    if (sky.night !== night) { night = sky.night; tonight = 0; }
    if (ev) { ev.t += dt; EV[ev.k].step?.(ev.t); if (ev.t > ev.d) { EV[ev.k].end?.(); ev = null; G.after(2.2, kind); } return; }
    if (!live || (cool -= dt) > 0) return; if (S.served < 3 || tonight >= 2 || sky.hour < 2 || sky.hour > 11 || people.cur || G.tale.T.playing || G.tale.T.lead) { cool = 15; return; }
    start(pick(Object.keys(EV).filter(k => k !== last && EV[k].ok())));
  }
  function start(k) { ev = { k, t: 0, d: 0 }; const d = EV[k].run(); if (!d) { ev = null; cool = 6; return false; } ev.d = d; last = k; tonight++; cool = 210 + Math.random() * 200; return true; }
  /* and then somebody is nice to you */
  function kind() { if (G.mode !== 'surface') return; const n = crowd(8)[0]; if (n && Math.random() < .5) { n.hold = 3; people.say(n, pick(KIND), 3.2); } else dogs.comfort(); }
  return { update, pulse, start, EV, get now() { return ev; }, get amount() { return amount; }, M };
}

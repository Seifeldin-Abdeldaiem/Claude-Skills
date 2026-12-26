/* The lairs from the player's side: twelve doors on the island, what waits behind them, the moment its ruler looks up, and what you carry home.
   The words and numbers are in lairdata.js, the ground is dug by cave.js. */
import * as THREE from 'three';
import { LAIRS, lairId, lairOf, lairDepth, STEPS, spoil } from './lairdata.js';
import { TYPES, crawler } from './foes.js';
import { BEASTS1 } from './lairbeasts1.js';
import { BEASTS2 } from './lairbeasts2.js';
import { Pen, PAL, pair, mixp, tone, nz, rng, lerp, ss, sin, cos, pow, PI, tuft, lampion, soft } from './craft.js';
import { whittle } from './whittle.js';
import { surf } from './gfx.js';
import { ic } from './icons.js';
import { hyp } from './mb.js';

const GEO = { ...BEASTS1, ...BEASTS2 }, made = {};
export const beast = t => made[t] ??= (GEO[t] || crawler)();

/* ---- the door ---- old stones leaning on each other over a way down, a lamp on each side, and somebody looking out */
const STONE = [[pair('#c3bd9f', '#54606a'), .95], [pair('#dcb78f', '#6b5162'), .15], [pair('#bcccd2', '#4d6280'), .30], [pair('#c98f78', '#5a3a4a'), .05], [pair('#bdb0d2', '#4e4470'), .20]], rgb = c => [(c >> 16 & 255) / 255, (c >> 8 & 255) / 255, (c & 255) / 255];
export function doorGeo(l) {
  const P = new Pen(), R = rng(880 + l.kit * 7 + (l.wood || 0)), [st, moss] = STONE[l.kit], c = rgb(l.c), glow = [c.map(v => lerp(v, 1, .35)), c]; soft(P);
  /* the hill it goes in to: broad stones at the back, sinking away */
  for (const [x, y, z, a, b, d] of [[0, .85, -1.15, 1.75, 1.45, .95], [-1.25, .45, -.95, .95, .95, .9], [1.3, .5, -1.0, .95, 1.05, .9], [-.5, .2, -1.95, 1.3, .8, .8], [.8, .25, -1.85, 1.1, .75, .8]]) P.rock(x, y, z, [a, b, d], 40 + x * 3 + z, tone(st, .86 + R() * .1), moss, .58, 4);
  /* the ring round the dark, each stone turned its own way */
  for (let i = 0; i < 9; i++) { const a = PI * (i + .5) / 9, w = 1.24 + (R() - .5) * .10, s = i === 4 ? 1.22 : .92 + R() * .22; P.rock(cos(a) * w, -.04 + sin(a) * 1.72, -.05 + (R() - .5) * .12, [.36 * s, .33 * s, .42], 70 + i * 3, tone(st, .96 + R() * .16), moss * (.3 + .7 * sin(a)), .56, 3); }
  /* darkness, a little of its light far down, and two eyes */
  P.fx = [0, .02, 1, 0]; P.sheet(18, 8, (u, v) => { const a = PI * u; return [cos(a) * 1.16 * (1 - v), (sin(a) * 1.62) * (1 - v) + .05 * v, -.28 - .05 * v]; }, pair('#171022', '#0c0814'), { nor: () => [0, 0, 1] });
  P.fx = [0, .42, 1, 0]; P.sheet(16, 6, (u, v) => { const a = PI * u, k = 1 - v; return [cos(a) * .74 * k, sin(a) * .52 * k * (1 + .12 * sin(u * 17)) + .02, -.20 - .01 * v]; }, (u, v) => tone(glow, .10 + .55 * v * v), { nor: () => [0, 0, 1] });
  P.fx = [0, 2.4, 1, 0]; for (const s of [-1, 1]) P.rock(-.18 + s * .115, .92 + s * .02, -.17, [.045, .062, .02], 5, glow, 0, .95, 1); soft(P);
  /* flat steps, and what the years laid round them */
  for (let i = 0; i < 3; i++) P.rock((R() - .5) * .2, .0 - i * .015, .55 + i * .55, [.86 - i * .10, .10, .32], 20 + i, tone(st, 1.05), moss * .4, .62, 3); for (let i = 0; i < 8; i++) P.rock((i % 2 ? 1 : -1) * (1.15 + R() * .8), .04, .3 + R() * 1.3, [.12 + R() * .12, .10 + R() * .06, .14], 8 + i, st, moss, .56, 2);
  for (const s of [-1, 1]) { P.tube([[s * 1.62, -.1, .62, .062], [s * 1.66, .9, .60, .050], [s * 1.60, 1.72, .62, .042], [s * 1.44, 1.86, .66, .026]], PAL.dark, { nu: 6, nv: 8, rough: .25 }); lampion(P, s * 1.42, 1.56, .68, .17, glow); }
  if (l.kit !== 2 && l.kit !== 3) for (let i = 0; i < 12; i++) tuft(P, R, (i % 2 ? 1 : -1) * (1.3 + R() * .9), (R() - .5) * 2.2, 5, .32);
  void mixp; void nz; void pow; void ss; return P.geo(1);
}

/* ---- the ruler, cut in stone, for your land ---- the creature itself, standing still, with its colours worn down to rock */
const stones = {};
export function statueGeo(i) {
  return stones[i] ??= (() => {
    const l = LAIRS[i], src = beast(l.boss[0]), g = (src.index.count > 21000 ? whittle(src, [7000])[0] : src).clone(), col = g.attributes.color, uv = g.attributes.uv, ax = g.attributes.aux, [hi, lo] = STONE[l.kit][0];
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color', 'aux'].includes(k)) g.deleteAttribute(k); g.userData = {};
    for (let k = 0; k < col.count; k++) { const y = col.getX(k) * .35 + col.getY(k) * .5 + col.getZ(k) * .15, t = .52 + Math.min(.62, y * .75); col.setXYZ(k, hi[0] * t, hi[1] * t, hi[2] * t); if (ax.getX(k) > 29) { uv.setXY(k, lo[0] * t, lo[2] * t); ax.setW(k, lo[1] * t); } if (ax.getZ(k) < 40) ax.setZ(k, 0); ax.setY(k, ax.getY(k) > 1.2 ? ax.getY(k) * .5 : 0); }
    const s = 1.05; g.scale(s, s, s); g.translate(0, .34, 0); g.computeBoundingSphere(); return g;
  })();
}
export function plinthGeo(i) { const l = LAIRS[i], P = new Pen(), R = rng(960 + i), [st, moss] = STONE[l.kit]; soft(P); P.at(0, .10, 0); P.block(1.75, .24, 1.75, tone(st, .92), .02, .03); P.out(); P.at(0, .26, 0); P.block(1.42, .18, 1.42, tone(st, 1.05), .02, .03); P.out(); for (let k = 0; k < 6; k++) { const a = k * 1.05 + R(); P.rock(cos(a) * .98, .03, sin(a) * .98, [.13, .09, .12], k, st, moss, .56, 2); } return P.geo(1); }

export function initLairs(G) {
  const { S, world, player, sfx, toast, banner, sparks, D, trip } = G, near = (o, r) => hyp(player.x - o.x, player.z - o.z) < r, spot = l => ({ x: l.dx, z: l.dz }), out = l => [l.dx + Math.sin(l.ry) * 2.7, l.dz + Math.cos(l.ry) * 2.7], doors = new Map(), told = new Set();
  const count = () => LAIRS.filter(l => spoil(S, l.id)).length, ruler = L => L.zombies.find(z => z.t.boss), here = id => G.net.live().find(p => p.w[0] === 'c' && lairOf(p.w[1])?.id === id);
  /* friends share a lair: whoever is inside first decides how hard it is. Otherwise it grows with you */
  const tier = l => { const p = here(l.id); return p ? lairDepth(p.w[1]) : Math.max(1, Math.min(STEPS, 1 + Math.floor(((S.lv || 1) - 1) / 2))); };
  const go = l => G.goDown(lairId(LAIRS.indexOf(l), tier(l)));
  function board(l) {
    const w = S.lairs.won[l.id] || 0, f = TYPES[l.foe[0]], b = TYPES[l.boss[0]], p = here(l.id), row = (i, t, d) => `<div class="row"><div class="i">${ic(i)}</div><div class="m"><b>${t}</b><small>${d}</small></div></div>`;
    G.openPanel(l.n, `<p class="dim">Under the ${l.at.replace(/^The /, '')}${p ? `. ${p.name} is inside` : ''}</p>${row('lair', b.n, w ? `Beaten ${w === 1 ? 'once' : w + ' times'}` : 'Rules here. Nobody has come back to say how')}${row('cave', `Home of the ${f.n.toLowerCase()}`, 'Three chambers of them, then the hall')}${row(w ? 'done' : 'star', l.gift.n, `${l.gift.d}${w ? ' Yours for good' : ' For good, and a statue for your land'}`)}<button class="big" id="lin">Go in</button>`, () => document.getElementById('lin').onclick = () => { G.closePanel(); go(l); });
  }
  const surface = () => { const l = LAIRS.find(l => near(spot(l), 3.3)); return l ? [`Look in: ${l.n}`, () => board(l)] : null; };
  function prompt() {
    const L = G.level, l = L?.lair; if (!l) return null; const b = ruler(L);
    if (near(L.up, 2)) return [trip.purse ? 'Go back out, and keep the purse' : 'Go back out', () => G.goSurface(...out(l))];
    if (L.chest && !L.chest.open && near(L.chest, 2)) return ['Open the chest', () => G.openChest(L.chest)];
    if (near(L.down, 2.4)) return b ? [`Closed while ${b.t.n.split(',')[0]} stands`, () => {}] : ['Go home', () => G.goSurface(...out(l))];
    return null;
  }
  const quest = () => { const L = G.level, l = L?.lair; if (!l) return null; const b = ruler(L), n = L.zombies.filter(z => !z.t.boss && z.calm !== 'late').length; return [l.n, (b ? b.calm ? `${TYPES[l.boss[0]].n} waits in the great hall at the far end.${n ? ` ${n} of its own stand between you.` : ''}` : `Watch the ground: it shows where the next blow lands.` : `${l.gift.n} is yours. The way out is open.`) + trip.line()]; };
  /* it is over: everything that served it lets go, and you get what it kept */
  function won(z) {
    const L = G.level, l = L.lair, first = !spoil(S, l.id); S.lairs.won[l.id] = (S.lairs.won[l.id] || 0) + 1; banner(`${TYPES[l.boss[0]].n} falls`); sfx.shrine(); G.give('ember', 6); L.stairGlow.material.color.set(l.c); L.stairGlow.material.opacity = .14;
    G.decals(D.beam, z.x, 0, z.z, 4, l.c, 1.4); G.decals(D.ring, z.x, .15, z.z, 8, l.c, 1); sparks.burst(z.x, 1.6, z.z, l.c, 90, 5, 1.6, .24, 0);
    if (!L.slave) for (const [n, o] of L.zombies.filter(o => hyp(o.x - z.x, o.z - z.z) < 17).entries()) G.after(.5 + n * .16, () => { const i = G.level === L ? L.zombies.indexOf(o) : -1; if (i >= 0) G.kill(o, i); });
    G.after(2.6, () => { if (G.level !== L) return; if (!first) return toast(`Beaten ${S.lairs.won[l.id]} times now. The way out is open`); S.hp = Math.min(S.hp + 20, 999); sfx.level(); G.openPanel(l.gift.n, `<div class="row"><div class="i">${ic('star')}</div><div class="m"><b>${l.gift.d}</b><small>For good, wherever you go</small></div></div><div class="row"><div class="i">${ic('home')}</div><div class="m"><b>A statue of ${TYPES[l.boss[0]].n}</b><small>Under Trophies when you build on your land</small></div></div><p class="dim">${count()} of ${LAIRS.length} rulers beaten</p>`); G.hud(); });
    G.save();
  }
  let slow = 0, was = null;
  function update(dt) {
    const L = G.level, l = L?.lair;
    if (l) { if (L.woody) L.gloom(player.x, player.z); const b = ruler(L); if (b?.calm && !L.slave && [player, ...G.net.mates()].some(p => hyp(p.x - b.x, p.z - b.z) < 9.5)) L.rouse(); if (was !== L) { was = L; L.met = false; } if (b && !b.calm && !L.met) { L.met = true; banner(b.t.n); sfx.slam(); sfx.groan(2.6); G.shake?.(.3); G.decals(D.ring, b.x, .15, b.z, 6, l.c, .8); } return; }
    if ((slow -= dt) > 0) return; slow = .4; const c = G.camera.position;
    for (const l of LAIRS) { const d = hyp(c.x - l.dx, c.z - l.dz); let m = doors.get(l); if (!m && d < 80) { m = new THREE.Mesh(doorGeo(l), surf('solid', { nocut: true })); m.position.set(l.dx, world.groundY(l.dx, l.dz) - .05, l.dz); m.rotation.y = l.ry; m.castShadow = m.receiveShadow = true; world.scene.add(m); doors.set(l, m); } if (m) m.visible = d < 85;
      if (G.mode === 'surface' && !told.has(l.id) && !spoil(S, l.id) && near(spot(l), 11)) { told.add(l.id); toast(`Something breathes under these stones: ${l.n}`); } }
  }
  /* the nearest one still standing, for the journal */
  const next = () => { let b = null, bd = 1e9; for (const l of LAIRS) { if (spoil(S, l.id)) continue; const d = hyp(l.dx - player.x, l.dz - player.z); if (d < bd) { bd = d; b = l; } } return b; };
  const task = () => { const l = next(); return l && (S.lv || 1) >= 2 ? { q: [`Rulers of the wild ${count()}/${LAIRS.length}`, `Nearest: ${TYPES[l.boss[0]].n}, in ${l.n}, ${l.at}.`], at: out(l) } : null; };
  const marks = () => LAIRS.map(l => ({ x: l.dx, z: l.dz, k: 'lair', c: spoil(S, l.id) ? '#4f7a3f' : '#7a2f3a', dim: spoil(S, l.id) }));
  const dots = () => { const L = G.level; if (!L?.lair) return []; const b = ruler(L); return [[b ? b.x : L.down.x, b ? b.z : L.down.z, '#ffcf6e']]; };
  return { surface, prompt, quest, won, update, task, marks, dots, go, count, doors };
}

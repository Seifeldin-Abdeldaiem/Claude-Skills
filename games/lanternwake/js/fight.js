/* Fighting in the Hollow: a three-swing chain, four abilities, target lock, dodging, levels, and everything that shows it on screen. */
import { on } from './shops.js';
import { U } from './gfx.js';
import { D } from './decals.js';
import { hits, rain, fanned } from './foes.js';
import { I } from './icons.js';
import { hyp } from './mb.js';
import { spoil } from './lairdata.js';
import { initBrawl, SLOW, FREEZE } from './brawl.js';
import { ARMS, armAt } from './arms.js';

export const ABIL = [
  { id: 'bolt', n: 'Ember Shot', d: 'A bolt that follows your target and bursts.', lv: 1, cd: 3.2, c: 0xffa040 },
  { id: 'wheel', n: 'Lantern Wheel', d: 'Spin and strike everything around you, twice.', lv: 2, cd: 7, c: 0xffd070 },
  { id: 'well', n: 'Moonwell', d: 'A circle of light that heals you and friends, and slows the dead.', lv: 4, cd: 18, c: 0x7fe6ff },
  { id: 'star', n: 'Falling Star', d: 'Call down a star on your target. Huge damage.', lv: 6, cd: 24, c: 0xc9a2ff },
];
export const MAXLV = 30, need = l => Math.round(34 * Math.pow(l, 1.55));
const WARN = 0xff4a38, WARN2 = 0xffa22e;

export function initFight(G) {
  const { S, player, decals, sparks, sfx, camera } = G, $ = id => document.getElementById(id), cds = [0, 0, 0, 0], bolts = [], wells = [], stars = [], later = [], fuses = [];
  let combo = 0, comboT = 0, want = null, target = null, locked = false, edge = 0, stop = 0, glow = 0, glowC = [1, .5, .2], barHtml = '', lastFoe = null, foeT = 0;
  S.xp ??= Math.min(2600, (S.kills || 0) * 5); S.lv ??= 1; while (S.lv < MAXLV && S.xp >= need(S.lv)) { S.xp -= need(S.lv); S.lv++; }
  const L = () => G.level, power = () => (13 + S.up.staff * 7 + (S.flags.trained ? 6 : 0)) * (1 + (S.lv - 1) * .055) * (G.level?.mod?.id === 'glass' ? 1.5 : 1) * (on(S, 'fire') ? 1.2 : 1), later_ = (t, f) => later.push({ t, f, l: L() });
  const near = (o, r) => hyp(o.x - player.x, o.z - player.z) < r;

  /* ---- numbers and bars over heads ---- */
  const box = $('nums'), pool = Array.from({ length: 26 }, () => { const e = document.createElement('div'); e.className = 'num'; box.append(e); return { e, t: 0 }; }); let pi = 0;
  const pin = (e, x, y, z, dx = 0, dy = 0) => { const v = G.project(x, y, z), on = v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1; e.style.display = on ? '' : 'none'; if (on) e.style.transform = `translate(${((v.x * .5 + .5) * innerWidth + dx).toFixed(1)}px,${((.5 - v.y * .5) * innerHeight + dy).toFixed(1)}px) translate(-50%,-50%)`; };
  function say(x, y, z, text, cls = '') { const n = pool[pi = (pi + 1) % pool.length]; n.x = x; n.y = y; n.z = z; n.t = .85; n.dx = (Math.random() - .5) * 46; n.e.innerHTML = `<b class="${cls}">${text}</b>`; }
  const bars = new Map();
  function heads(dt) {
    for (const n of pool) { if (n.t <= 0) continue; n.t -= dt; if (n.t <= 0) { n.e.style.display = 'none'; continue; } const k = 1 - n.t / .85; pin(n.e, n.x, n.y, n.z, n.dx * k, -52 * (1 - Math.pow(1 - k, 3))); n.e.style.opacity = Math.min(1, n.t * 4); }
    const l = L(), seen = new Set(); if (l) for (const z of l.zombies) { if (z.t.boss || !near(z, 17) || (z.hp >= z.max && z !== target)) continue; seen.add(z); let b = bars.get(z); if (!b) { b = document.createElement('div'); b.className = 'hb'; b.innerHTML = '<i></i><b></b>'; box.append(b); bars.set(z, b); } const w = Math.max(0, z.hp / z.max * 100).toFixed(0) + '%'; if (b.dataset.w !== w) { b.dataset.w = w; b.firstChild.style.width = b.lastChild.style.width = w; } b.classList.toggle('on', z === target); pin(b, z.x, (z.t.top || 1.72) * z.t.scale + .35 + (z.type === 'wisp' ? .5 : 0), z.z); }
    for (const [z, b] of bars) if (!seen.has(z)) { b.remove(); bars.delete(z); }
  }

  /* ---- who we are fighting ---- */
  function pick() {
    const l = L(); if (!l) { target = null; return; } if (target && (!l.zombies.includes(target) || !near(target, 15))) { target = null; locked = false; } if (locked) return; let b = null, bs = 1e9; const fx = Math.sin(player.ry), fz = Math.cos(player.ry);
    for (const z of l.zombies) { const dx = z.x - player.x, dz = z.z - player.z, d = hyp(dx, dz); if (d > 10) continue; const s = d - (dx * fx + dz * fz) / (d || 1) * 1.8 - (z === target ? 1.2 : 0); if (s < bs) { bs = s; b = z; } } target = b;
  }
  function cycle() { const l = L(); if (!l) return; const a = l.zombies.filter(z => near(z, 14)).sort((p, q) => hyp(p.x - player.x, p.z - player.z) - hyp(q.x - player.x, q.z - player.z)); if (!a.length) return; target = a[(a.indexOf(target) + 1) % a.length]; locked = true; sfx.tick(); }

  /* ---- dealing damage ---- */
  let told = [], floor0 = null, clinkT = 0;
  /* a warden's shield: from the front only a heavy blow gets through, and that one opens him up */
  const guarded = z => { if (!z.t.guard || z.state === 'recover') return false; const dx = player.x - z.x, dz = player.z - z.z, d = hyp(dx, dz) || 1; return (dx * Math.sin(z.ry) + dz * Math.cos(z.ry)) / d > Math.cos(z.t.guard); };
  function hit(z, mul, kx, kz, heavy = false, c = 0xffb040, fx = 0) {
    const l = L(); if (!l || !l.zombies.includes(z)) return; const block = guarded(z), nap = z.state === 'idle', sure = edge > 0 || (nap && l.mod?.id === 'sleep'); if (block) { if (!heavy) { mul *= .12; kx *= .15; kz *= .15; } else mul *= .7; } const crit = (sure && (!block || heavy)) || (!block || heavy) && Math.random() < .08 + (G.pet('gold') ? .05 : 0) + (S.stamps >= 20 ? .05 : 0) + (spoil(S, 'mere') ? .07 : 0); if (sure) edge = 0; const n = Math.max(1, Math.round(power() * mul * (G.pet('ember') ? 1.12 : 1) * (heavy && spoil(S, 'bamboo') ? 1.2 : 1) * (.92 + Math.random() * .16) * (crit ? 1.9 : 1))), h = z.t.scale * 1.1 + (z.type === 'wisp' ? .4 : 0);
    say(z.x, h + .5, z.z, n, crit ? 'crit' : heavy ? 'big' : ''); decals.play(D.star, z.x, h * .85, z.z, crit ? 1.25 : heavy ? 1 : .72, crit ? 0xffe27a : c, crit ? .26 : .19, Math.random() * 1.57); if (crit || heavy) decals.play(D.ring, z.x, .15, z.z, 1.5 * z.t.scale, crit ? 0xffd860 : c, .32); sparks.burst(z.x, h * .85, z.z, c, crit ? 16 : 9, crit ? 7 : 5, .32, .15, 9);
    if (block) { const a = z.ry, sx = z.x + Math.sin(a) * .6, sz = z.z + Math.cos(a) * .6; sparks.burst(sx, .9, sz, 0xffe6b0, heavy ? 30 : 12, heavy ? 7 : 4.5, .35, .12, 7); if (heavy) { sfx.slam(); say(z.x, h + 1.0, z.z, 'Guard broken', 'note'); decals.play(D.ring, z.x, .15, z.z, 2.6, 0xffe0a0, .4); } else { sfx.parry(); if ((clinkT -= 1) < 0) { clinkT = 2; say(z.x, h + 1.0, z.z, 'Blocked', 'pal'); } } }
    sfx.hit(heavy || crit ? 1 : .55, crit, S.arm, z.type); G.shake(crit ? .20 : heavy ? .15 : .07); stop = Math.max(stop, crit || heavy ? .070 : .042); lastFoe = z; foeT = 5; z.flash = .1; if (z.state === 'idle') z.state = 'chase'; if (G.pet('frost')) z.slowT = 1.6; if (fx) chill(z, fx);
    if (l.slave) told.push([z.id, n, +kx.toFixed(1), +kz.toFixed(1), (heavy ? 1 : 0) | fx << 1]); else land(z, n, kx, kz, heavy);
  }
  const flush = () => { while (told.length) G.act('h', told.splice(0, 10)); };
  /* a blow landing in the game that moves the dead: from this player or a friend */
  function land(z, n, kx, kz, heavy, by, fx = 0) {
    const l = L(), i = l.zombies.indexOf(z); if (i < 0) return; if (fx) chill(z, fx); z.hp -= n; z.flash = .1; if (by) say(z.x, z.t.scale * 1.1 + .3, z.z, n, 'pal'); const w = 1 / (z.t.scale * z.t.scale); z.kx = kx * w; z.kz = kz * w; if (hyp(z.kx, z.kz) > 5) z.thrown = new Set([z.id]); if (heavy && z.t.guard && z.state !== 'recover') { z.state = 'recover'; z.timer = 1.7; z.stag = true; } if (z.state === 'idle') z.state = 'chase';
    /* a light blow interrupts once. After that they grit their teeth: step out of the mark, or finish with the big one */
    if (z.state === 'windup' && ((z.t.scale < 1.2 && (heavy || !z.firm)) || (heavy && (z.type === 'brute' || z.t.elder)))) { z.firm = true; z.state = 'recover'; z.timer = .45; z.stag = true; } if (z.hp <= 0) G.kill(z, i);
  }
  /* cold: slower for a while, or stopped where they stand. Kings only shiver */
  function chill(z, fx) { z.slowT = Math.max(z.slowT || 0, fx === FREEZE ? 2.6 : 1.7); if (fx === FREEZE && !z.t.boss) { z.state = 'recover'; z.timer = 1.4; z.stag = true; decals.play(D.beam, z.x, 0, z.z, .8 * z.t.scale, 0xbfe8ff, .5, 0, 0, .7); decals.play(D.disc, z.x, .12, z.z, .8 * z.t.scale, 0xbfe8ff, 1.3, 0, 0, .7); } }
  /* thrown into a wall, or into somebody else: both feel it */
  function bump(z, o) { const l = L(); if (!l || l.slave) return; const n = Math.round(power() * .45); if (o) { const kx = z.kx * .7, kz = z.kz * .7; z.kx *= .4; z.kz *= .4; decals.play(D.star, (z.x + o.x) / 2, .9, (z.z + o.z) / 2, .8, 0xffe0b0, .16); say(o.x, o.t.scale * 1.1 + .4, o.z, n); land(o, n, kx, kz, false); } else { decals.play(D.ring, z.x, .15, z.z, 1.5, 0xd8c8a8, .3); sparks.burst(z.x, .7, z.z, 0xb0a490, 12, 3.5, .5, .18, 8); say(z.x, z.t.scale * 1.1 + .4, z.z, n, 'big'); sfx.hit(.8); stop = Math.max(stop, .05); land(z, n, 0, 0, false); if (l.zombies.includes(z) && z.t.scale < 1.3) { z.state = 'recover'; z.timer = .7; z.stag = true; } } }
  /* something is about to burst: the ring on the ground says when */
  function fell(z) { if (z.spent) return; if (z.type === 'puff') fuses.push({ x: z.x, z: z.z, t: .45, d: .45, r: 2.7, m: 1.9, own: 0, c: 0xb8f07a }); else if (L()?.mod?.id === 'spore') fuses.push({ x: z.x, z: z.z, t: .8, d: .8, r: 2.1, m: 1.1, own: Math.round(z.dmg * .7), c: 0xb8f07a }); }
  function blast(x, z1, r, m, own, c) { const l = L(); decals.play(D.ring, x, .15, z1, r * 1.15, c, .45); decals.play(D.star, x, .8, z1, r * .6, c, .22); for (let i = 0; i < 7; i++) { const a = i * .9, q = r * .55; decals.play(D.puff, x + Math.sin(a) * q, .5 + (i % 3) * .3, z1 + Math.cos(a) * q, 1.1, 0x8fc060, .8 + i * .05, i, i, .8, .8); } sparks.burst(x, .7, z1, c, 34, 5, .9, .18, 2); sfx.burst(); if (near({ x, z: z1 }, 14)) G.shake(.14); if (own && near({ x, z: z1 }, r)) G.hurt(own, { x, z: z1 }); if (l.slave) return; const n = Math.round(power() * m); for (const o of [...l.zombies]) { const d = hyp(o.x - x, o.z - z1) || 1; if (d < r + o.t.scale * .3 && o.hp > 0) { say(o.x, o.t.scale * 1.1 + .3, o.z, n, 'big'); land(o, n, (o.x - x) / d * 9, (o.z - z1) / d * 9, true); } } }
  function rage(z) { G.banner(z.t.cry || (z.type === 'enju' ? 'He has stopped smiling' : 'The King is awake')); const l = L(); if (l.lair && !l.slave) for (const o of l.zombies) if (o.calm === 'late') { o.calm = false; o.state = 'chase'; o.timer = .3; } sfx.slam(); sfx.groan(3); G.shake(.4); decals.play(D.ring, z.x, .15, z.z, 7, 0xd58cff, .8); decals.play(D.beam, z.x, 0, z.z, 3, 0xa050ff, .8); sparks.burst(z.x, 2, z.z, 0xd58cff, 80, 7, 1.2, .24, 2); z.state = 'recover'; z.timer = 1.1; }
  const inArc = (o, r, extra, wide) => { const dx = o.x - player.x, dz = o.z - player.z, d = hyp(dx, dz); return d < r + extra && (wide || d < 1.2 || (dx * Math.sin(player.ry) + dz * Math.cos(player.ry)) / d > .15); };
  const face = o => { if (o) player.ry = Math.atan2(o.x - player.x, o.z - player.z); };
  const light = (c, k) => { glowC = c; glow = k; };

  /* every other weapon: see arms.js and brawl.js */
  const brawl = initBrawl({ S, player, decals, sparks, sfx, get level() { return L(); }, get target() { return target; }, hit, pick, face, flush, refund: n => refund(n), later: later_, act: G.act, shake: G.shake, chip: f => G.chip(f), thump: (f, big) => G.thump?.(f, big),
    back: s => { s.mine = true; s.vx *= -1.7; s.vz *= -1.7; s.life = 2; decals.play(D.star, s.x, 1, s.z, 1.1, 0xfff0a0, .2); sfx.parry(); say(player.x, 2.4, player.z, 'Returned!', 'note'); },
    heal: k => { const n = Math.min(Math.ceil(G.maxHp() * k), Math.ceil(G.maxHp() - S.hp)); if (S.hp > 0 && n > 0) { S.hp += n; say(player.x, 2.3, player.z, '+' + n, 'heal'); G.hud(); } } });
  /* ---- the staff: right, left, then a full turn ---- */
  function swing() {
    if (player.cool > 0) { if (player.cool < .2) want = ['swing', .25]; return; }
    combo = comboT > 0 ? (combo + 1) % 3 : 0; const l = L(), k = combo, big = k === 2, R = 2.55 + S.up.staff * .16 + (big ? .55 : 0); comboT = big ? 0 : .85; if (ARMS[S.arm]?.m) { comboT = big ? 0 : ARMS[S.arm].cool[k] + .55; return brawl.strike(S.arm, k); } player.cool = big ? .50 : .33; player.swing = player.swingD = big ? .38 : .25; player.swingK = k; sfx.swing(k); G.act('s', k);
    if (l) { pick(); if (target) { face(target); const d = hyp(target.x - player.x, target.z - player.z), r = 1.2 + target.t.scale * .4; if (d > r && d < 5.2) { player.lunge = .11; player.lungeV = Math.min(17, (d - r) / .11); } } }
    decals.play(D.slash, player.x, player.y + .85, player.z, R + .25, big ? 0xffc04a : 0xffa53c, big ? .42 : .30, player.ry, big ? 3 : k ? 1 : -1); if (big) decals.play(D.ring, player.x, player.y + .13, player.z, R + .4, 0xffb84a, .38); if (!l) { const R2 = R; later_(.055, () => G.thump?.(o => inArc(o, R2, o.r || .4, big), big)); return; }
    later_(.055, () => { let n = 0; for (const z of [...l.zombies]) if (inArc(z, R, z.t.scale * .35, big)) { n++; const d = hyp(z.x - player.x, z.z - player.z) || 1, f = big ? 12 : 6; hit(z, big ? 1.55 : 1, (z.x - player.x) / d * f, (z.z - player.z) / d * f, big); } for (const s of l.shots) if (!s.mine && inArc(s, R, .8, big)) { s.mine = true; s.vx *= -1.7; s.vz *= -1.7; s.life = 2; decals.play(D.star, s.x, 1, s.z, 1.1, 0xfff0a0, .2); sfx.parry(); say(player.x, 2.4, player.z, 'Returned!', 'note'); } G.chip(o => inArc(o, R, .3, big)); flush(); if (big && n) refund(n); });
  }
  /* a full chain that connects gives your abilities back sooner */
  function refund(n) { const k = Math.min(2, .35 + n * .35); let any = false; for (let i = 0; i < 4; i++) if (cds[i] > 0) { cds[i] = Math.max(.01, cds[i] - k); any = true; const b = bar.children[i]; if (b) { b.classList.remove('back'); void b.offsetWidth; b.classList.add('back'); } } if (any) sfx.tick(); }

  /* ---- the four abilities ---- */
  const cast = {
    bolt() { pick(); face(target); player.swing = player.swingD = .28; player.swingK = 0; player.cool = .25; const a = player.ry, s = { x: player.x + Math.sin(a) * .7, z: player.z + Math.cos(a) * .7, y: 1.05, vx: Math.sin(a) * 15, vz: Math.cos(a) * 15, life: 1.1, tg: target, mine: true }; bolts.push(s); sfx.bolt(); light([1, .5, .16], 1); return [Math.round(a * 100)]; },
    wheel() { player.swing = player.swingD = .55; player.swingK = 3; player.cool = .5; const l = L(); sfx.wheel(); for (const t of [.05, .27]) later_(t, () => { decals.play(D.slash, player.x, player.y + .5 + t, player.z, 3.9, t > .1 ? 0xffe08a : 0xffb040, .36, player.ry + t * 9, 3); decals.play(D.ring, player.x, .14, player.z, 4.1, 0xffb84a, .42); light([1, .62, .22], 1.2); for (const z of [...l.zombies]) if (near(z, 3.7 + z.t.scale * .35)) { const d = hyp(z.x - player.x, z.z - player.z) || 1; hit(z, 1.25, (z.x - player.x) / d * 10, (z.z - player.z) / d * 10, t > .1); } G.chip(o => near(o, 3.9)); flush(); }); return []; },
    well() { well(player.x, player.z, true); return [Math.round(player.x * 10), Math.round(player.z * 10)]; },
    star() { pick(); const a = player.ry, l = L(); let x = target ? target.x : player.x + Math.sin(a) * 5, z = target ? target.z : player.z + Math.cos(a) * 5; for (let k = 0; k < 8 && !l.walkable(x, z); k++) { x += (player.x - x) * .25; z += (player.z - z) * .25; } face(target); star(x, z, true); return [Math.round(x * 10), Math.round(z * 10)]; },
  };
  function well(x, z, mine) { wells.push({ x, z, t: 0, d: 6, mine, tick: 0 }); sfx.well(); decals.play(D.ring, x, .14, z, 3.8, 0x9fefff, .5); }
  function star(x, z, mine) { stars.push({ x, z, t: 0, mine }); sfx.charge(); }
  function use(i) {
    const a = ABIL[i], l = L(); if (!a || !l || G.busy()) return; if (S.lv < a.lv) { sfx.no(); return G.toast(`${a.n} opens at level ${a.lv}`); } if (cds[i] > 0 || player.cool > .12) { if (cds[i] < .35) want = [i, .4]; else sfx.no(); return; }
    cds[i] = a.cd * (G.pet('spark') ? .85 : 1); const r = cast[a.id](); G.act('s', 10 + i, ...r); draw();
  }

  /* ---- what friends do, seen from here ---- */
  function friend(p, k, x, z) {
    if (k < 3 && ARMS[armAt(p.arm)].m) return brawl.friend(p, k, armAt(p.arm));
    if (k < 3) { p.swing = p.swingD = k === 2 ? .38 : .25; p.swingK = k; decals.play(D.slash, p.x, p.y + .85, p.z, k === 2 ? 3.3 : 2.8, p.hue, k === 2 ? .42 : .3, p.ry, k === 2 ? 3 : k ? 1 : -1, .85); return; }
    if (!L()) return; const X = (+x || 0) / 10, Z = (+z || 0) / 10; if (k === 10) { const a = (+x || 0) / 100; p.swing = p.swingD = .28; p.swingK = 0; bolts.push({ x: p.x, z: p.z, y: 1.05, vx: Math.sin(a) * 15, vz: Math.cos(a) * 15, life: 1, mine: false }); } if (k === 11) { p.swing = p.swingD = .55; p.swingK = 3; for (const t of [0, .22]) later_(t, () => decals.play(D.slash, p.x, p.y + .6, p.z, 3.9, p.hue, .36, p.ry + t * 9, 3, .85)); } if (k === 12 && hyp(X - p.x, Z - p.z) < 6) well(X, Z, false); if (k === 13 && hyp(X - p.x, Z - p.z) < 20) star(X, Z, false);
  }

  /* ---- dodging ---- */
  function dodge() { const l = L(); if (!l) return; let close = l.zombies.some(z => z.state === 'windup' && (z.left ?? z.timer) < .30 && hits(z, player.x, player.z, .5)) || l.shots.some(s => !s.mine && near(s, 2)); if (close) { edge = 3; say(player.x, 2.5, player.z, 'Perfect dodge', 'note'); sfx.dodge(); decals.play(D.ring, player.x, .14, player.z, 2, 0x9fe8ff, .4); stop = .12; if (cds[0] > 0) cds[0] = 0; } }

  /* ---- levels ---- */
  function gain(n) { if (S.lv >= MAXLV) return; S.xp += n; while (S.lv < MAXLV && S.xp >= need(S.lv)) { S.xp -= need(S.lv); S.lv++; S.hp = G.maxHp(); const a = ABIL.find(q => q.lv === S.lv); G.banner(`Level ${S.lv}`); if (a) G.toast(`New ability: ${a.n}`); sfx.level(); decals.play(D.beam, player.x, player.y, player.z, 2.6, 0xffd878, 1.1); decals.play(D.ring, player.x, player.y + .14, player.z, 4.5, 0xffd878, .8); sparks.burst(player.x, player.y + 1, player.z, 0xffd070, 40, 4, 1.2, .18, 1); } draw(); }

  /* ---- each frame ---- */
  function shots(dt) {
    const l = L();
    for (let i = bolts.length - 1; i >= 0; i--) { const b = bolts[i]; b.life -= dt; if (b.tg && l.zombies.includes(b.tg)) { const a = Math.atan2(b.tg.x - b.x, b.tg.z - b.z), c = Math.atan2(b.vx, b.vz); let d = a - c; d = Math.atan2(Math.sin(d), Math.cos(d)); const n = c + Math.max(-dt * 9, Math.min(dt * 9, d)); b.vx = Math.sin(n) * 15; b.vz = Math.cos(n) * 15; } b.x += b.vx * dt; b.z += b.vz * dt;
      decals.hold(D.orb, b.x, b.y, b.z, .42, 0xff9a3c); if ((b.tr = (b.tr || 0) - dt) < 0) { b.tr = .025; decals.play(D.orb, b.x, b.y, b.z, .26, 0xff7a28, .22, 0, 0, .7, -.8); } const z = l.zombies.find(q => hyp(q.x - b.x, q.z - b.z) < .55 + q.t.scale * .35);
      if (z || b.life <= 0 || !l.walkable(b.x, b.z)) { bolts.splice(i, 1); decals.play(D.ring, b.x, .15, b.z, 2.1, 0xffa040, .36); decals.play(D.star, b.x, b.y, b.z, 1.3, 0xffb050, .22, .4); sparks.burst(b.x, b.y, b.z, 0xff9a40, 16, 6, .4, .16, 7); light([1, .5, .16], .8); if (b.mine) { sfx.burst(); for (const q of [...l.zombies]) { const d = hyp(q.x - b.x, q.z - b.z) || 1; if (q === z || d < 1.9) hit(q, q === z ? 1.7 : .8, (q.x - b.x) / d * 7, (q.z - b.z) / d * 7, q === z, 0xff9040); } G.chip(o => hyp(o.x - b.x, o.z - b.z) < 1.8); flush(); } } }
    for (let i = wells.length - 1; i >= 0; i--) { const w = wells[i]; w.t += dt; if (w.t > w.d) { wells.splice(i, 1); continue; } decals.hold(D.well, w.x, .13, w.z, 3.5, 0x86e8ff, w.t / w.d); for (const z of l.zombies) if (hyp(z.x - w.x, z.z - w.z) < 3.5) z.slowT = .2; if ((w.tick -= dt) < 0) { w.tick = .8; if (near(w, 3.5) && S.hp > 0 && S.hp < G.maxHp()) { const n = Math.min(Math.round(G.maxHp() * .055), Math.ceil(G.maxHp() - S.hp)); S.hp += n; say(player.x, 2.3, player.z, '+' + n, 'heal'); G.hud(); } sparks.burst(w.x + (Math.random() - .5) * 5, .3, w.z + (Math.random() - .5) * 5, 0x9fefff, 3, .6, 1.2, .13, -1.4); } }
    for (let i = stars.length - 1; i >= 0; i--) { const s = stars[i]; s.t += dt; const k = s.t / .75; if (k < 1) { decals.hold(D.disc, s.x, .13, s.z, 3.6, 0xc9a2ff, k); decals.hold(D.orb, s.x + (1 - k) * 3, 1 + (1 - k) * 11, s.z - (1 - k) * 2, .7 + k * .5, 0xd8b8ff); continue; } stars.splice(i, 1); decals.play(D.beam, s.x, 0, s.z, 3.4, 0xcfa8ff, .55); decals.play(D.ring, s.x, .15, s.z, 5.2, 0xd8b8ff, .6); decals.play(D.ring, s.x, .16, s.z, 3.2, 0xffffff, .35); decals.play(D.star, s.x, 1.1, s.z, 2, 0xe4d0ff, .28); sparks.burst(s.x, .6, s.z, 0xd8b8ff, 60, 9, .8, .2, 9); sfx.star(); G.shake(.42); light([.75, .55, 1], 1.8);
      if (s.mine) { for (const z of [...l.zombies]) { const d = hyp(z.x - s.x, z.z - s.z) || 1; if (d < 3.7 + z.t.scale * .3) hit(z, 4.2, (z.x - s.x) / d * 13, (z.z - s.z) / d * 13, true, 0xd8b8ff); } G.chip(o => hyp(o.x - s.x, o.z - s.z) < 3.8); flush(); } }
    for (const s of l.shots) { { /* spat in an arc: up a little, then down */ const e = Math.max(0, 1 - s.life / 2.2); s.y = s.mine ? 1 : .95 + .55 * Math.sin(Math.min(1, e * 1.7) * 3.14) - .35 * e; } decals.hold(D.orb, s.x, s.y, s.z, .5, s.mine ? 0xffe27a : s.c || 0xff5a2a); if (s.mine) { const z = l.zombies.find(q => hyp(q.x - s.x, q.z - s.z) < .6 + q.t.scale * .4); if (z) { s.life = 0; hit(z, 2.2, s.vx * .5, s.vz * .5, true); flush(); } } }
  }
  /* the ground shows where each blow will land, filling up as it comes */
  function warnings() {
    const l = L(); for (const f of fuses) decals.hold(D.disc, f.x, .12, f.z, f.r, f.c, 1 - f.t / f.d); for (const z of l.zombies) { if (z.t.elder && near(z, 20)) decals.hold(D.rune, z.x, .11, z.z, .82 * z.t.scale, 0xffc860, .6, 0, 0, .55); if (z.state !== 'windup') continue; const a = z.t.atk[z.ak || 0], t = Math.min(1, 1 - (z.left ?? z.timer) / a.wind), c = t > .72 ? WARN : WARN2; if (!near(z, 20)) continue;
      if (a.s === 'disc') decals.hold(D.disc, z.x, .12, z.z, a.r, c, t); else if (a.s === 'cone') decals.hold(D.cone, z.x, .12, z.z, a.r, c, t, z.ry, a.arc); else if (a.s === 'line') for (const q of fanned(z, a)) decals.hold(D.line, z.x + Math.sin(q) * a.r * .5, .12, z.z + Math.cos(q) * a.r * .5, a.r * .5, c, t, q, a.w / (a.r * .5)); else if (a.s === 'bolt') for (const q of fanned(z, a)) decals.hold(D.line, z.x + Math.sin(q) * a.r * .5, .12, z.z + Math.cos(q) * a.r * .5, a.r * .5, c, t, q, .030, .45); else for (const [x, y] of rain(z)) if (l.walkable(x, y)) decals.hold(D.disc, x, .12, y, a.r, c, t); }
  }
  /* cave.js tells us when a foe's blow lands, for the shapes and sound that go with it */
  function struck(z) { if (z.type === 'puff') { z.spent = true; blast(z.x, z.z, 2.7, 1.9, 0, 0xb8f07a); const l = L(); if (!l.slave) later_(0, () => { const i = l.zombies.indexOf(z); if (i >= 0) G.kill(z, i); }); return; } const a = z.t.atk[z.ak || 0]; if (!near(z, 18)) return; if (z.t.odd) return oddly(z, a); if (a.s === 'disc') { decals.play(D.ring, z.x, .14, z.z, a.r * 1.1, 0xffb080, .45); sfx.slam(); G.shake(Math.max(0, .34 - hyp(z.x - player.x, z.z - player.z) * .02)); sparks.burst(z.x, .2, z.z, 0x9a8a78, 26, 6, .6, .3, 9); } else if (a.s === 'rain') { for (const [x, y] of rain(z)) if (L().walkable(x, y)) { decals.play(D.beam, x, 0, y, 1.5, z.t.c || 0xc080ff, .4); decals.play(D.ring, x, .14, y, 2, z.t.c || 0xd0a0ff, .4); } sfx.slam(); G.shake(.25); } else if (a.s === 'cone') { decals.play(D.slash, z.x, .7 * z.t.scale, z.z, a.r, 0xff7a5a, .28, z.ry, 1, .8); sfx.claw(z.t.scale); } else if (a.s === 'line') sfx.claw(.8); else sfx.spit(); }

  /* the small ones make less of it, each in its own way */
  function oddly(z, a) {
    const s = Math.sin(z.ry), c = Math.cos(z.ry), ahead = (d, f, side = 0) => f(z.x + s * d + c * side, z.z + c * d - s * side, d);
    if (z.type === 'simmerling') { for (let i = 0; i < 6; i++) ahead(.5 + i * .58, (x, y) => decals.play(D.puff, x, .45 + i * .05, y, .42 + i * .13, 0xf6ead8, .42 + i * .07, i, i * 2, .7, .9), (i % 2 - .5) * .1 * i); sfx.steam(1.3); sfx.spit(); }
    else if (a.s === 'cone') { decals.play(D.slash, z.x, .4, z.z, a.r, z.t.c, .3, z.ry, 1, .8); for (let i = 0; i < 5; i++) { const q = (i - 2) * .5; ahead(Math.cos(q) * 1.1, (x, y) => decals.play(D.puff, x, .3, y, .5, z.t.c, .45, i, i, .75, .8), Math.sin(q) * 1.1); } sparks.burst(z.x + s, .4, z.z + c, z.t.c, 14, 4, .5, .2, 9); sfx.claw(.55); }
    else if (a.s === 'disc') { const big = z.type === 'grumbell'; decals.play(D.ring, z.x, .14, z.z, a.r * 1.1, z.t.c || 0xffb080, .45); if (big) decals.play(D.ring, z.x, .5, z.z, a.r * .7, 0xfff0c0, .6, 0, 0, .7); sparks.burst(z.x, .2, z.z, 0x9a8a78, big ? 16 : 9, 5, .5, .22, 9); big ? sfx.hit(1, false, 'hammer', 'bell') : sfx.hit(.8, false, null, 'bone'); G.shake(Math.max(0, (big ? .22 : .10) - hyp(z.x - player.x, z.z - player.z) * .015)); }
    else if (a.n && a.s === 'line') { for (const q of fanned(z, a)) decals.play(D.line, z.x + Math.sin(q) * a.r * .5, .5, z.z + Math.cos(q) * a.r * .5, a.r * .5, z.t.c, .3, q, a.w / (a.r * .5), .9); sfx.fold(1.4); sfx.claw(.6); }
    else if (a.s === 'line') sfx.claw(.7); else sfx.spit();
  }

  const foe = $('foe'), bar = $('bar'), LOCK = I.lock;
  function draw() { const h = ABIL.map((a, i) => `<button data-i="${i}" class="${S.lv < a.lv ? 'no' : ''}" aria-label="${a.n}" title="${a.n}: ${a.d}">${S.lv < a.lv ? `${LOCK}<small>Lv ${a.lv}</small>` : I['ab_' + a.id]}<i></i><b></b><kbd>${i + 1}</kbd></button>`).join(''); if (h !== barHtml) bar.innerHTML = barHtml = h; $('lvl').textContent = 'Lv ' + S.lv; $('xp').firstChild.style.width = (S.lv >= MAXLV ? 100 : S.xp / need(S.lv) * 100) + '%'; }
  bar.addEventListener('pointerdown', e => { const b = e.target.closest('[data-i]'); if (b) { e.preventDefault(); use(+b.dataset.i); } });
  function update(dt, real) {
    const l = L(); document.body.classList.toggle('fight', !!l); comboT -= dt; edge -= dt; glow = Math.max(0, glow - dt * 3.2); for (let i = 0; i < 4; i++) { const was = cds[i]; cds[i] = Math.max(0, cds[i] - dt * (l?.mod?.id === 'clear' ? 2 : 1) * (spoil(S, 'isles') ? 1.125 : 1)); const b = bar.children[i]; if (l && b && (was > 0 || b.dataset.d)) { b.style.setProperty('--p', cds[i] / ABIL[i].cd); b.children[b.children.length - 2].textContent = cds[i] > 0 ? Math.ceil(cds[i]) : ''; b.dataset.d = cds[i] > 0 ? '1' : ''; if (was > 0 && !cds[i]) { b.classList.remove('ready'); void b.offsetWidth; b.classList.add('ready'); sfx.ready(); } } }
    for (let i = later.length - 1; i >= 0; i--) { const q = later[i]; if (q.l !== l) later.splice(i, 1); else if ((q.t -= dt) <= 0) { later.splice(i, 1); q.f(); } }
    brawl.update(dt); if (want && (want[1] -= dt) < 0) want = null; else if (want && !G.busy()) { const w = want[0]; if (w === 'swing' ? player.cool <= 0 : cds[w] <= 0 && player.cool <= .12) { want = null; w === 'swing' ? swing() : use(w); } }
    if (l && l !== floor0) { floor0 = l; l.bump = bump; l.rage = rage; fuses.length = 0; }
    if (l) { pick(); shots(dt); for (let i = fuses.length - 1; i >= 0; i--) { const f = fuses[i]; if ((f.t -= dt) <= 0) { fuses.splice(i, 1); blast(f.x, f.z, f.r, f.m, f.own, f.c); } } warnings(); if (target) decals.hold(D.mark, target.x, .125, target.z, .75 * target.t.scale + .35, locked ? 0xff6a4a : 0xffd98a, 0, 0, 0, locked ? 1 : .75); if (edge > 0) decals.hold(D.ring, player.x, .13, player.z, 1.1, 0x9fe8ff, .35, 0, 0, .8); }
    const k = Math.max(0, glow); U.uDynP.value[4]?.set(player.x, player.y + 1.6, player.z, k > .01 ? 9 : 0); U.uDynC.value[4]?.set(glowC[0] * k * 2, glowC[1] * k * 2, glowC[2] * k * 2, 0);
    heads(real); foeT -= dt; const king = l?.zombies.find(z => z.t.boss && !z.calm && (z.state !== 'idle' || z.hp < z.max)), f = king || (l && target) || null; foe.classList.toggle('on', !!f); foe.classList.toggle('boss', !!king); if (f) { const nm = f.t.n + (king ? '' : ` <small>Lv ${l.depth}</small>`); if (foe.dataset.n !== nm) { foe.dataset.n = nm; foe.children[0].innerHTML = nm; } const w = Math.max(0, f.hp / f.max * 100).toFixed(1) + '%'; if (foe.dataset.w !== w) { foe.dataset.w = w; foe.children[1].children[0].style.width = foe.children[1].children[1].style.width = w; } }
  }
  function leave() { brawl.clear(); bolts.length = wells.length = stars.length = later.length = 0; target = null; locked = false; want = null; for (const b of bars.values()) b.remove(); bars.clear(); for (const n of pool) { n.t = 0; n.e.style.display = 'none'; } }
  draw();
  /* a companion's bite: small, never critical, and it does not steal the moment */
  function nip(z, mul, kx, kz, c) { const l = L(); if (!l || !l.zombies.includes(z)) return; const n = Math.max(1, Math.round(power() * mul)); say(z.x, z.t.scale * 1.1 + .3, z.z, n, 'pal'); decals.play(D.star, z.x, z.t.scale * .8, z.z, .6, c, .18); if (l.slave) G.act('h', [[z.id, n, +kx.toFixed(1), +kz.toFixed(1), 0]]); else land(z, n, kx, kz, false); }
  void SLOW;
  return { brawl, again: () => { combo = 0; comboT = 0; want = null; }, fell, nip, swing, use, cycle, dodge, land, friend, gain, update, leave, struck, say, draw, cds, get target() { return target; }, set target(z) { target = z; locked = !!z; }, get combo() { return combo; }, get edge() { return edge; },
    /* the short freeze when a blow lands */
    slow(dt) { if (stop > 0) { stop -= dt; return dt * .08; } return dt; } };
}

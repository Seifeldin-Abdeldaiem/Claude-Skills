/* What each weapon does when it swings: whom it reaches, how hard, and the light that goes with it. The staff itself lives in fight.js; numbers are in arms.js. */
import { D } from './decals.js';
import { ARMS, armN } from './arms.js';
import { code } from './moves.js';
import { hyp } from './mb.js';

export const SLOW = 1, FREEZE = 2;
const S6 = Math.sin, C6 = Math.cos;

export function initBrawl(F) {
  const { S, player, decals, sparks, sfx } = F, fly = [];
  /* better steel reaches further by the same share for every weapon, as it does for the staff */
  const reach = (a, k) => a.r * (1 + S.up.staff * .0627) * (k === 2 && !a.shot && !a.line ? 1.15 : a.line && k === 2 ? 1.2 : 1);
  const ahead = (o, d) => [o.x + S6(o.ry) * d, o.z + C6(o.ry) * d];

  /* ---- light and air ---- o: whoever swings, c: their colour. Drawn the same for you and for friends */
  const slash = (o, r, c, life, par, y = .85, a = .82, turn = 0) => decals.play(D.slash, o.x, o.y + y, o.z, r, c, life, o.ry + turn, par, a);
  const ringAt = (o, r, c, life, a = 1, y = .13) => decals.play(D.ring, o.x, o.y + y, o.z, r, c, life, 0, 0, a);
  const SHOW = {
    twins(o, k, a, c, R, at) {
      if (k < 2) return at(a.hit[k] - .04, () => slash(o, R - .15, c, .17, k ? 1 : -1, k ? .95 : 1.05, .7));
      at(.07, () => { slash(o, R - .1, c, .2, 1, 1.15, .7); slash(o, R - .3, c, .2, -1, .7, .7); }); at(.19, () => slash(o, R, 0xffb890, .22, 1, .95, .7, .3)); at(.27, () => { slash(o, R + .1, c, .24, -1, .85, .7, -.3); const [x, z] = ahead(o, 1.2); decals.play(D.star, x, o.y + 1, z, 1.1, 0xfff2e4, .18, .785); });
    },
    harpoon(o, k, a, c, R, at) {
      at(a.hit[k] - .03, () => { for (let i = 0; i < 6; i++) { const [x, z] = ahead(o, 1.1 + (R - 1.1) * i / 5); decals.play(D.orb, x, o.y + 1.02, z, .15 + i * .055, c, .13 + i * .022, 0, 0, .75, -.6); } const [x, z] = ahead(o, R); decals.play(D.star, x, o.y + 1.02, z, k === 2 ? 1.5 : .95, 0xe8fbff, .18, .785); sparks.burst(x, o.y + 1, z, c, k === 2 ? 14 : 7, 3.4, .3, .11, 4); if (k === 2) decals.play(D.line, ...((q) => [q[0], o.y + .12, q[1]])(ahead(o, R / 2 + .4)), R / 2, c, .30, o.ry, .16, .55); });
      if (k === 2) at(a.hit[2] + .16, () => { for (let i = 0; i < 5; i++) { const [x, z] = ahead(o, R - i * .75); decals.play(D.orb, x, o.y + 1.02, z, .30 - i * .03, c, .16 + i * .02, 0, 0, .6, -.8); } });
    },
    hammer(o, k, a, c, R, at) {
      if (k < 2) { at(a.hit[k] - .06, () => slash(o, R + .25, c, .30, k ? 1 : -1, .95)); return at(a.hit[k], () => { const [x, z] = ahead(o, 1.45); decals.play(D.star, x, o.y + .95, z, 1.35, 0xffe9b0, .2, .4); decals.play(D.ring, x, o.y + .13, z, 1.9, c, .34); }); }
      at(a.hit[2], () => { const [x, z] = ahead(o, 1.5); decals.play(D.ring, x, o.y + .14, z, R * 1.42, c, .55); decals.play(D.ring, x, o.y + .15, z, R * .9, 0xfff4d8, .36); decals.play(D.star, x, o.y + .5, z, 2.1, 0xfff0c0, .22, .4); for (let i = 0; i < 7; i++) { const q = i * .898; decals.play(D.puff, x + S6(q) * 1.1, o.y + .25, z + C6(q) * 1.1, .75, 0xc8b490, .55 + i * .03, i, i * 3, .6, 1); } sparks.burst(x, o.y + .3, z, 0xffd890, 26, 6.5, .5, .16, 9); }); at(a.hit[2] + .14, () => { const [x, z] = ahead(o, 1.5); decals.play(D.ring, x, o.y + .14, z, R * 1.75, c, .6, 0, 0, .55); });
    },
    fan(o, k, a, c, R, at) {
      if (k < 2) return at(a.hit[k] - .02, () => { slash(o, 1.5, c, .22, k ? 1 : -1, 1.0, .8); for (const q of [-.42, 0, .42]) fly.push({ k: 'gust', x: o.x, y: o.y + .8 + Math.abs(q) * .3, z: o.z, a: o.ry + q, v: 9.5, t: 0, d: (R - 1.0) / 9.5, c, r0: .7, r1: 1.7 }); });
      at(a.hit[2], () => { slash(o, 2.0, c, .26, 1, 1.0); ringAt(o, 1.8, c, .3, .7); });
    },
    bow(o, k, a, c, R, at) { at(a.hit[k], () => { const [x, z] = ahead(o, .85); decals.play(D.star, x, o.y + 1.2, z, k === 2 ? 1.1 : .7, 0xffe6a0, .14, .785); }); },
    flail(o, k, a, c, R, at) {
      if (k < 2) return at(a.hit[k] - .06, () => { slash(o, R + .2, c, .34, k ? 1 : -1, 1.0); slash(o, 1.7, 0xffd890, .30, k ? 1 : -1, 1.0, .7); });
      at(.13, () => { slash(o, R + .1, c, .36, 3, 1.15); ringAt(o, R, c, .36, .6); }); at(.40, () => { slash(o, R + .35, 0xffc878, .40, 3, .75, 1, 2.4); ringAt(o, R + .45, 0xffb060, .42); });
    },
    scythe(o, k, a, c, R, at) {
      if (k < 2) return at(a.hit[k] - .06, () => { slash(o, R + .25, c, .36, k ? 1 : -1, .75); slash(o, R - .30, 0xdffff6, .28, k ? 1 : -1, .70, .55); });
      at(a.hit[2] - .08, () => { slash(o, R + .3, c, .44, 3, .7); ringAt(o, R + .3, c, .4, .8); }); at(a.hit[2] + .14, () => fly.push({ k: 'tide', x: o.x, y: o.y, z: o.z, a: o.ry, v: 10.5, t: 0, d: .46, c, r0: 1.5, r1: 2.7 }));
    },
    chime(o, k, a, c, R, at) {
      at(a.hit[k], () => { const [x, z] = ahead(o, .5); decals.play(D.star, x, o.y + (k === 2 ? 2.1 : 1.35), z, k === 2 ? 1.6 : 1.0, 0xffffff, .24, .785); ringAt(o, R + .15, c, .46); ringAt(o, R * .62, 0xf4fbff, .32, .8); if (k === 2) { ringAt(o, R + .5, 0x8fd0ff, .7, .7); decals.play(D.mark, o.x, o.y + .13, o.z, R * .82, c, .5, 0, 0, .55); } const n = k === 2 ? 11 : 6; for (let i = 0; i < n; i++) { const q = i / n * 6.283 + k, r = R * (.62 + (i % 3) * .14); decals.play(D.star, o.x + S6(q) * r, o.y + .35 + (i % 2) * .4, o.z + C6(q) * r, k === 2 ? .42 : .28, 0xdff2ff, .34 + (i % 4) * .07, .4); } sparks.burst(o.x, o.y + .8, o.z, c, k === 2 ? 26 : 10, 3.2, .7, .10, 1.4); });
    },
  };
  const show = (id, o, k, c, at) => SHOW[id](o, k, ARMS[id], c, reach(ARMS[id], k), at);

  /* ---- you ---- */
  function strike(id, k) {
    const a = ARMS[id], l = F.level, big = k === 2, R = reach(a, k), n = big && a.cuts || 1, gap = id === 'flail' ? .27 : .09, at = (t, f) => F.later(Math.max(.001, t), f);
    player.cool = a.cool[k]; player.swing = player.swingD = a.d[k]; player.swingK = code(armN(id), k); sfx.arm(id, k); F.act('s', k);
    if (l) { F.pick(); const t = F.target; if (t) { F.face(t); const d = hyp(t.x - player.x, t.z - player.z), r = a.close + t.t.scale * .4; if (a.leap && d > r && d < a.leap) { player.lunge = .11; player.lungeV = Math.min(17, (d - r) / .11); } } }
    show(id, player, k, a.c, at); if (a.shot) return at(a.hit[k], () => loose(a, k, R)); if (id === 'fan' && big) return at(a.hit[2], () => { const [x, z] = ahead(player, 1.2); fly.push({ k: 'whirl', x, y: player.y, z, a: player.ry, v: 8.4, t: 0, d: .92, c: a.c, mine: true, got: new Set(), m: a.m[2], push: a.push[2] }); if (!F.level) F.thump(o => test(a, o, R, o.r || .4, k), true); });
    let done = false; for (let i = 0; i < n; i++) at(a.hit[k] + i * gap, () => { const c = land(id, a, k, R, i, n); if (c && big && !done) { done = true; F.refund(c); } });
  }
  /* is somebody inside the swing? */
  function test(a, o, R, pad, k) {
    let x = player.x, z = player.z; if (a.heavy && k === 2) { x += S6(player.ry) * 1.5; z += C6(player.ry) * 1.5; }
    const dx = o.x - x, dz = o.z - z, d = hyp(dx, dz), f = dx * S6(player.ry) + dz * C6(player.ry); if (a.line) return f > -.3 && f < R + pad && Math.abs(dx * C6(player.ry) - dz * S6(player.ry)) < a.line + pad;
    return d < R + pad && (k === 2 && a.cos < .1 || d < 1.1 || f / d > a.cos);
  }
  function land(id, a, k, R, i, n) {
    const l = F.level, big = k === 2, last = i === n - 1; if (!l) { if (!i) F.thump(o => test(a, o, R, o.r || .4, k), big); return 0; }
    const heavy = !!a.heavy || big && id !== 'twins' && last; let c = 0;
    for (const z of [...l.zombies]) { if (!test(a, z, R, z.t.scale * .35, k)) continue; c++; const d = hyp(z.x - player.x, z.z - player.z) || 1, p = last ? a.push[k] : 1.5, f = p < 0 ? -Math.min(-p, Math.max(0, d - 1.3) * 6) : p; F.hit(z, a.m[k], (z.x - player.x) / d * f, (z.z - player.z) / d * f, heavy, a.c, id === 'chime' ? big ? FREEZE : SLOW : 0); }
    for (const s of l.shots) if (!s.mine && test(a, s, R, .8, k)) F.back(s); F.chip(o => test(a, o, R, .3, k)); F.flush();
    if (id === 'hammer' && big) F.shake(.24); if (id === 'scythe' && big && c) { F.heal(Math.min(4, c) * .016); F.later(.14, () => fly.push({ k: 'cut', x: player.x, y: player.y, z: player.z, a: player.ry, v: 10.5, t: 0, d: .46, mine: true, got: new Set(), m: .8, push: 6, c: a.c })); }
    return c;
  }
  function loose(a, k, R) { const l = F.level, n = k === 2 ? 3 : 1; for (let i = 0; i < n; i++) { const q = player.ry + (n > 1 ? (i - 1) * .15 : 0), [x, z] = [player.x + S6(q) * .8, player.z + C6(q) * .8]; fly.push({ k: 'arrow', x, y: player.y + 1.12, z, a: q, v: 22, t: 0, d: R / 22, c: a.c, mine: true, m: a.m[k], push: a.push[k], big: k === 2 }); } if (!l) F.thump(o => { const dx = o.x - player.x, dz = o.z - player.z, f = dx * S6(player.ry) + dz * C6(player.ry); return f > 0 && f < R && Math.abs(dx * C6(player.ry) - dz * S6(player.ry)) < (o.r || .4) + .3; }, k === 2); }

  /* ---- things that leave the hand: arrows, gusts, a wave ---- */
  const puff = (x, y, z, c, r) => decals.play(D.orb, x, y, z, r, c, .16, 0, 0, .55, -.8);
  function update(dt) {
    const l = F.level;
    for (let i = fly.length - 1; i >= 0; i--) {
      const f = fly[i], e = Math.min(1, (f.t += dt) / f.d); f.x += S6(f.a) * f.v * dt; f.z += C6(f.a) * f.v * dt; let gone = f.t >= f.d;
      if (f.k === 'gust') decals.hold(D.slash, f.x - S6(f.a) * f.r0, f.y, f.z - C6(f.a) * f.r0, f.r0 + (f.r1 - f.r0) * e, f.c, .30 + e * .62, f.a, 1, .55 * (1 - e * .6));
      else if (f.k === 'tide') { const r = f.r0 + (f.r1 - f.r0) * e; for (const [s, y, w] of [[1, .28, 1], [-1, .5, .6]]) decals.hold(D.slash, f.x - S6(f.a) * r * .5, f.y + y, f.z - C6(f.a) * r * .5, r * (s > 0 ? 1 : .9), s > 0 ? f.c : 0xe4fff8, .32 + e * .55, f.a, s, w * (1 - e * .5)); if (Math.random() < .7) sparks.burst(f.x + (Math.random() - .5) * r, f.y + .4, f.z + (Math.random() - .5) * r, f.c, 3, 1.8, .4, .10, 7); }
      else if (f.k === 'whirl') { const g = 1 - Math.max(0, e - .75) * 4, s = f.t * 15; for (let j = 0; j < 4; j++) decals.hold(D.slash, f.x, f.y + .15 + j * .42, f.z, .62 + j * .24, j % 2 ? 0xf2fffa : f.c, .42, s + j * 1.9, j % 2 ? 1 : 3, .85 * g); if (Math.random() < .6) decals.play(D.puff, f.x, f.y + .3, f.z, .5, 0xd8e8dc, .4, s, s, .35, 1); }
      else if (f.k === 'arrow') { /* an arrow climbs a little and comes down */ f.y0 ??= f.y; f.y = f.y0 + 1.5 * e * (1 - e) - .62 * e * e; decals.hold(D.orb, f.x, f.y, f.z, .22, 0xfff0b0); for (let j = 1; j < 5; j++) decals.hold(D.orb, f.x - S6(f.a) * j * .17, f.y, f.z - C6(f.a) * j * .17, .19 - j * .03, f.c, 0, 0, 0, .8 - j * .14); if ((f.tr = (f.tr || 0) - dt) < 0) { f.tr = .03; puff(f.x, f.y, f.z, 0xff8a30, .15); } if (l && !l.walkable(f.x, f.z)) gone = true; }
      if (l && f.mine) {
        /* the whirlwind carries the light ones along with it */
        if (f.k === 'whirl' && !l.slave) for (const z of f.got) if (z.t && z.hp > 0 && z.t.scale < 1.3 && hyp(z.x - f.x, z.z - f.z) < 1.5) { z.kx = S6(f.a) * 10; z.kz = C6(f.a) * 10; }
        for (const z of [...l.zombies]) { const w = f.k === 'arrow' ? .32 : f.k === 'cut' ? 1.35 : 1.15, d = hyp(z.x - f.x, z.z - f.z); if (d > w + z.t.scale * .38 || f.got?.has(z)) continue; f.got?.add(z); const p = f.push; F.hit(z, f.m, S6(f.a) * p, C6(f.a) * p, f.big || f.k === 'whirl', f.c, 0); if (f.k === 'arrow') { gone = true; if (f.big) for (const q of [...l.zombies]) if (q !== z && hyp(q.x - f.x, q.z - f.z) < 1.4) F.hit(q, .35, S6(f.a) * 3, C6(f.a) * 3, false, f.c, 0); break; } }
        if (f.k !== 'arrow') for (const s of l.shots) if (!s.mine && hyp(s.x - f.x, s.z - f.z) < 1.4) F.back(s); F.chip(o => !f.got?.has(o) && hyp(o.x - f.x, o.z - f.z) < (f.k === 'arrow' ? .75 : 1.2) && (f.got ? f.got.add(o) : gone = true, true)); F.flush();
      }
      if (gone) { fly.splice(i, 1); if (f.k === 'arrow') { decals.play(D.star, f.x, f.y, f.z, f.big ? 1.0 : .7, 0xffe0a0, .16, .4); sparks.burst(f.x, f.y, f.z, f.c, f.big ? 12 : 7, 3, .4, .11, 6); if (f.big) decals.play(D.ring, f.x, f.y - .98, f.z, 1.5, f.c, .3); } }
    }
  }

  /* ---- a friend swings: the same light in their colour, and no harm done ---- */
  function friend(p, k, id) {
    const a = ARMS[id]; p.swing = p.swingD = a.d[k]; p.swingK = code(armN(id), k); const at = (t, f) => F.later(Math.max(.001, t), f); show(id, p, k, p.hue, at);
    if (a.shot) at(a.hit[k], () => { for (let i = 0; i < (k === 2 ? 3 : 1); i++) { const q = p.ry + (k === 2 ? (i - 1) * .15 : 0); fly.push({ k: 'arrow', x: p.x + S6(q) * .8, y: p.y + 1.12, z: p.z + C6(q) * .8, a: q, v: 22, t: 0, d: .4, c: p.hue }); } }); if (id === 'fan' && k === 2) at(a.hit[2], () => fly.push({ k: 'whirl', x: p.x + S6(p.ry) * 1.2, y: p.y, z: p.z + C6(p.ry) * 1.2, a: p.ry, v: 8.4, t: 0, d: .92, c: p.hue }));
  }
  return { strike, friend, update, clear: () => { fly.length = 0; }, reach, get flying() { return fly.length; } };
}

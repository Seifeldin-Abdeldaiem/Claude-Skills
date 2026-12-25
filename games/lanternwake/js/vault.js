/* Things to find in the Hollow besides trouble: rune floors that lock an old chest, and vents that spit fire.
   A rune floor is a one-line puzzle: light every tile, moving from one to the next, without stepping on a lit one twice. */
import * as THREE from 'three';
import { MB, C, L, rng, tint } from './mb.js';
import { surf } from './gfx.js';
import { D } from './decals.js';

let KIT = null;
function kit() {
  if (KIT) return KIT; const g = f => { const m = new MB(41); f(m, m.R); return m.geo(); }, ST = C(0x8b8c98), DK = C(0x4b4a58), AU = 0xd9a441;
  KIT = {
    tile: g(m => { m.box(0, -.02, 0, 1.14, .12, 1.14, tint(ST, .9), L.rock); m.box(0, .035, 0, .98, .03, .98, tint(ST, 1.1), L.rock); }),
    body: g(m => { m.box(0, .10, 0, 2.3, .22, 1.6, ST, L.rock); m.box(0, .30, 0, 1.95, .20, 1.3, tint(ST, .85), L.rock); m.box(0, .74, 0, 1.45, .70, .92, 0x3c2436, L.wood); for (const x of [-.72, 0, .72]) m.box(x, .75, 0, .10, .74, .98, AU, L.plain); m.box(0, 1.08, 0, 1.52, .07, .98, AU, L.plain); m.box(0, .42, 0, 1.52, .07, .98, AU, L.plain); for (const s of [-1, 1]) { m.lathe(s * 1.0, .40, .45, [[.13, 0], [.10, .06], [.08, .5], [.15, .58], [.15, .64], [0, .66]], 10, ST, L.rock); m.ball(s * 1.0, 1.16, .45, .09, .12, .09, 0x8fe8ff, L.plain, { e: 3, n: 6, seg: 9 }); } }),
    lid: g(m => { m.push(0, 0, 0, 0, 1, 0, Math.PI / 2); m.lathe(0, -.73, 0, [[0, 0], [.46, 0], [.46, 1.46], [0, 1.46]], 20, 0x4a2c42, L.wood); for (const y of [-.77, -.05, .67]) m.lathe(0, y, 0, [[.44, 0], [.49, 0], [.49, .10], [.44, .10]], 20, AU, L.plain); m.pop(); m.box(0, .02, .47, .30, .34, .08, 0xffd060, L.plain, { e: .5 }); m.ball(0, .06, .52, .06, .06, .03, 0x8fe8ff, L.plain, { e: 2.5 }); }),
    vent: g((m, R) => { m.lathe(0, -.03, 0, [[.82, 0], [.80, .09], [.62, .12], [.58, .04], [0, .02]], 20, DK, L.rock); for (let i = -2; i <= 2; i++) m.box(i * .22, .09, 0, .07, .05, 2 * Math.sqrt(Math.max(.02, .36 - i * i * .0484)), 0x2c2a34, L.plain); for (let i = 0; i < 7; i++) { const a = R() * 6.28; m.ball(Math.cos(a) * .30, .03, Math.sin(a) * .30, .10, .03, .10, 0xff6a20, L.plain, { e: 1.6, n: 3, seg: 6 }); } }),
  };
  KIT.mat = surf('solid', { nocut: true }); return KIT;
}
const DIR = [[1, 0], [-1, 0], [0, 1], [0, -1]], P = 1.24;
/* carve a floor by walking a random line first, so there is always at least one answer */
function rune(R, w, h, want) { let best = []; for (let t = 0; t < 60 && best.length < want; t++) { const seen = new Set(), path = []; let x = R() * w | 0, y = R() * h | 0; for (;;) { path.push([x, y]); seen.add(x + ',' + y); const o = DIR.map(([a, b]) => [x + a, y + b]).filter(([a, b]) => a >= 0 && b >= 0 && a < w && b < h && !seen.has(a + ',' + b)); if (!o.length || path.length >= want) break; [x, y] = o[R() * o.length | 0]; } if (path.length > best.length) best = path; } return best; }

export function initVault(G) {
  const { decals, sparks, sfx, toast, banner, player } = G; let L0 = null, V = null, vents = [], meshes = [];
  const mesh = (geo, x, y, z) => { const m = new THREE.Mesh(geo, KIT.mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; L0.scene.add(m); meshes.push(m); return m; };
  const area = (x, z, a, b) => { for (let i = -a; i <= a; i += 1) for (let j = -b; j <= b; j += 1) if (!L0.walkable(x + i, z + j)) return false; return true; }, busy = (x, z, r) => [L0.up, L0.down, L0.chest, L0.tea, L0.font, ...L0.crystals].some(o => o && Math.hypot(o.x - x, o.z - z) < r);
  function enter(level) {
    leave(); if (level.wild) return; L0 = level; const K = kit(), R = rng(level.seed + 77), depth = level.depth; V = null;
    if (depth >= 2 && !level.boss && (depth === 2 || R() < .7)) { const w = depth < 4 ? 3 : 4, h = depth < 7 ? 3 : 4, hw = Math.ceil(w * P / 2 + .6), hd = Math.ceil(h * P / 2 + 1.7);
      for (let t = 0; t < 500 && !V; t++) { const x = Math.round((R() - .5) * 70), z = Math.round((R() - .5) * 70); if (!area(x, z, hw, hd) || busy(x, z, 5.5)) continue; const path = rune(R, w, h, Math.max(6, w * h - (R() * 3 | 0))); V = { x, z, tiles: path.map(([a, b]) => ({ a, b, x: x + (a - (w - 1) / 2) * P, z: z + (b - (h - 1) / 2) * P + .8, on: false, pop: 0 })), order: [], last: null, open: 0, got: false, cx: x, cz: z - h * P / 2 - .3, wrong: 0, deep: depth, seen: false }; }
      if (V) { for (const q of V.tiles) q.m = mesh(K.tile, q.x, 0, q.z); mesh(K.body, V.cx, 0, V.cz); V.lid = mesh(K.lid, V.cx, 1.12, V.cz); } }
    vents = []; const n = depth < 2 ? 0 : Math.min(12, 3 + depth); for (let t = 0; t < 600 && vents.length < n; t++) { const x = Math.round((R() - .5) * 78), z = Math.round((R() - .5) * 78); if (!area(x, z, 1, 1) || busy(x, z, 4) || (V && Math.hypot(V.x - x, V.z - z) < 6) || vents.some(v => Math.hypot(v.x - x, v.z - z) < 7)) continue; vents.push({ x, z, t: R() * 3.6, hit: false }); mesh(K.vent, x, 0, z); }
  }
  function leave() { meshes.forEach(m => m.removeFromParent()); meshes = []; V = null; vents = []; L0 = null; }
  function step(q) {
    if (q === V.last) return; const lastOk = !V.last || Math.abs(q.a - V.last.a) + Math.abs(q.b - V.last.b) === 1;
    if (q.on || !lastOk) { if (V.order.length > 1) { sfx.wrong(); V.wrong = .5; } for (const t of V.tiles) t.on = false; V.order = []; }
    V.last = q; q.on = true; q.pop = 1; V.order.push(q); sfx.tile(V.order.length - 1); decals.play(D.rune, q.x, .10, q.z, .78, 0xbff6ff, .35, 0, 0, .9);
    if (V.order.length === V.tiles.length) { V.open = .001; sfx.shrine(); banner('The old lock opens'); V.tiles.forEach((t, i) => setTimeout(() => L0 && sparks.burst(t.x, .3, t.z, 0x8fe8ff, 8, 2, .9, .16, -1), i * 60)); }
  }
  function update(dt) {
    if (!L0) return;
    if (V) {
      const d = Math.hypot(player.x - V.x, player.z - V.z); if (d < 5 && !V.seen) { V.seen = true; toast('Light every tile in one line. Do not step on a lit one'); }
      if (!V.open && d < 9) { const q = V.tiles.find(t => Math.abs(t.x - player.x) < .50 && Math.abs(t.z - player.z) < .50); if (q) step(q); else if (V.order.length && d > 5.5) { V.tiles.forEach(t => t.on = false); V.order = []; V.last = null; } }
      V.wrong = Math.max(0, V.wrong - dt); if (V.open) V.open = Math.min(1, V.open + dt * 1.3); if (V.lid) { const k = V.got ? 1 : 0; V.gape = (V.gape || 0) + (k - (V.gape || 0)) * Math.min(1, dt * 6); V.lid.rotation.x = -V.gape * 1.5; V.lid.position.set(V.cx, 1.12 + V.gape * .18, V.cz - V.gape * .42); }
      if (d < 22) for (const t of V.tiles) { t.pop = Math.max(0, t.pop - dt * 4); t.m.position.y = t.on ? -.05 : 0; decals.hold(D.rune, t.x, .075, t.z, .62, V.wrong > 0 ? 0xff6a50 : t.on || V.open ? 0x7fe8ff : 0xd8b870, t.on || V.open ? 1 : .0, 0, 0, V.got ? .25 : t.on ? 1 : .75); }
      if (V.open && !V.got && d < 22) decals.hold(D.mark, V.cx, .24, V.cz, 1.7, 0x8fe8ff, .5, 0, 0, .9);
    }
    for (const v of vents) { const d = Math.hypot(player.x - v.x, player.z - v.z); v.t += dt; if (v.t > 3.6) { v.t = 0; v.hit = false; v.roar = false; } if (d > 20) continue;
      if (v.t > 1.7 && v.t < 2.7) decals.hold(D.disc, v.x, .15, v.z, 1.25, 0xff8a2a, v.t - 1.7, 0, 0, 1);
      else if (v.t >= 2.7 && v.t < 3.4) { if (!v.roar) { v.roar = true; G.from(v.x, v.z, () => sfx.flame()); decals.play(D.ring, v.x, .16, v.z, 1.7, 0xffb050, .4); } sparks.burst(v.x + (Math.random() - .5) * .8, .3 + Math.random() * 1.6, v.z + (Math.random() - .5) * .8, Math.random() < .35 ? 0xffc860 : 0xff5a12, 5, 1.7, .5, .85, -7); if (!v.hit && d < 1.25) { v.hit = true; G.hurt(9 + L0.depth * 1.5); } } }
  }
  /* what the button offers here */
  function prompt() { if (!V || !V.open || V.got || Math.hypot(player.x - V.cx, player.z - V.cz) > 2.4) return null; return ['Open the old chest', () => { V.got = true; sfx.chest(); sparks.burst(V.cx, 1.3, V.cz, 0xffd060, 60, 5, 1.1, .26, 3); decals.play(D.beam, V.cx, .3, V.cz, 1.6, 0xffe08a, .9); G.loot(V); }]; }
  return { enter, leave, update, prompt, get vault() { return V; }, get vents() { return vents; } };
}

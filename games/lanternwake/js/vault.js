/* Things to find in the Hollow besides trouble: rune floors that lock an old chest, and vents that spit fire.
   A rune floor is a one-line puzzle: light every tile, moving from one to the next, without stepping on a lit one twice. */
import * as THREE from 'three';
import { rng, hyp } from './mb.js';
import { VAULT } from './deepwares.js';
import { surf } from './gfx.js';
import { D } from './decals.js';

let KIT = null;
function kit() {
  if (KIT) return KIT; KIT = Object.fromEntries(Object.entries(VAULT).map(([k, f]) => [k, f()]));
  KIT.mat = surf('solid', { nocut: true }); return KIT;
}
const DIR = [[1, 0], [-1, 0], [0, 1], [0, -1]], P = 1.24;
/* carve a floor by walking a random line first, so there is always at least one answer */
function rune(R, w, h, want) { let best = []; for (let t = 0; t < 60 && best.length < want; t++) { const seen = new Set(), path = []; let x = R() * w | 0, y = R() * h | 0; for (;;) { path.push([x, y]); seen.add(x + ',' + y); const o = DIR.map(([a, b]) => [x + a, y + b]).filter(([a, b]) => a >= 0 && b >= 0 && a < w && b < h && !seen.has(a + ',' + b)); if (!o.length || path.length >= want) break; [x, y] = o[R() * o.length | 0]; } if (path.length > best.length) best = path; } return best; }

export function initVault(G) {
  const { decals, sparks, sfx, toast, banner, player } = G; let L0 = null, V = null, vents = [], meshes = [];
  const mesh = (geo, x, y, z) => { const m = new THREE.Mesh(geo, KIT.mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; L0.scene.add(m); meshes.push(m); return m; };
  const area = (x, z, a, b) => { for (let i = -a; i <= a; i += 1) for (let j = -b; j <= b; j += 1) if (!L0.walkable(x + i, z + j)) return false; return true; }, busy = (x, z, r) => [L0.up, L0.down, L0.chest, L0.tea, L0.font, ...L0.crystals].some(o => o && hyp(o.x - x, o.z - z) < r);
  function enter(level) {
    leave(); if (level.wild || level.lair) return; L0 = level; const K = kit(), R = rng(level.seed + 77), depth = level.depth; V = null;
    if (depth >= 2 && !level.boss && (depth === 2 || R() < .7)) { const w = depth < 4 ? 3 : 4, h = depth < 7 ? 3 : 4, hw = Math.ceil(w * P / 2 + .6), hd = Math.ceil(h * P / 2 + 1.7);
      for (let t = 0; t < 500 && !V; t++) { const x = Math.round((R() - .5) * 70), z = Math.round((R() - .5) * 70); if (!area(x, z, hw, hd) || busy(x, z, 5.5)) continue; const path = rune(R, w, h, Math.max(6, w * h - (R() * 3 | 0))); V = { x, z, tiles: path.map(([a, b]) => ({ a, b, x: x + (a - (w - 1) / 2) * P, z: z + (b - (h - 1) / 2) * P + .8, on: false, pop: 0 })), order: [], last: null, open: 0, got: false, cx: x, cz: z - h * P / 2 - .3, wrong: 0, deep: depth, seen: false }; }
      if (V) { for (const q of V.tiles) q.m = mesh(K.tile, q.x, 0, q.z); mesh(K.body, V.cx, 0, V.cz); V.lid = mesh(K.lid, V.cx, 1.12, V.cz); } }
    vents = []; const n = depth < 2 ? 0 : Math.min(12, 3 + depth); for (let t = 0; t < 600 && vents.length < n; t++) { const x = Math.round((R() - .5) * 78), z = Math.round((R() - .5) * 78); if (!area(x, z, 1, 1) || busy(x, z, 4) || (V && hyp(V.x - x, V.z - z) < 6) || vents.some(v => hyp(v.x - x, v.z - z) < 7)) continue; vents.push({ x, z, t: R() * 3.6, hit: false }); mesh(K.vent, x, 0, z); }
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
      const d = hyp(player.x - V.x, player.z - V.z); if (d < 5 && !V.seen) { V.seen = true; toast('Light every tile in one line. Do not step on a lit one'); }
      if (!V.open && d < 9) { const q = V.tiles.find(t => Math.abs(t.x - player.x) < .50 && Math.abs(t.z - player.z) < .50); if (q) step(q); else if (V.order.length && d > 5.5) { V.tiles.forEach(t => t.on = false); V.order = []; V.last = null; } }
      V.wrong = Math.max(0, V.wrong - dt); if (V.open) V.open = Math.min(1, V.open + dt * 1.3); if (V.lid) { const k = V.got ? 1 : 0; V.gape = (V.gape || 0) + (k - (V.gape || 0)) * Math.min(1, dt * 6); V.lid.rotation.x = -V.gape * 1.5; V.lid.position.set(V.cx, 1.12 + V.gape * .18, V.cz - V.gape * .42); }
      if (d < 22) for (const t of V.tiles) { t.pop = Math.max(0, t.pop - dt * 4); t.m.position.y = t.on ? -.05 : 0; decals.hold(D.rune, t.x, .075, t.z, .62, V.wrong > 0 ? 0xff6a50 : t.on || V.open ? 0x7fe8ff : 0xd8b870, t.on || V.open ? 1 : .0, 0, 0, V.got ? .25 : t.on ? 1 : .75); }
      if (V.open && !V.got && d < 22) decals.hold(D.mark, V.cx, .24, V.cz, 1.7, 0x8fe8ff, .5, 0, 0, .9);
    }
    for (const v of vents) { const d = hyp(player.x - v.x, player.z - v.z); v.t += dt; if (v.t > 3.6) { v.t = 0; v.hit = false; v.roar = false; } if (d > 20) continue;
      if (v.t > 1.7 && v.t < 2.7) decals.hold(D.disc, v.x, .15, v.z, 1.25, 0xff8a2a, v.t - 1.7, 0, 0, 1);
      else if (v.t >= 2.7 && v.t < 3.4) { if (!v.roar) { v.roar = true; G.from(v.x, v.z, () => sfx.flame()); decals.play(D.ring, v.x, .16, v.z, 1.7, 0xffb050, .4); } sparks.burst(v.x + (Math.random() - .5) * .8, .3 + Math.random() * 1.6, v.z + (Math.random() - .5) * .8, Math.random() < .35 ? 0xffc860 : 0xff5a12, 5, 1.7, .5, .85, -7); if (!v.hit && d < 1.25) { v.hit = true; G.hurt(9 + L0.depth * 1.5); } } }
  }
  /* what the button offers here */
  function prompt() { if (!V || !V.open || V.got || hyp(player.x - V.cx, player.z - V.cz) > 2.4) return null; return ['Open the old chest', () => { V.got = true; sfx.chest(); sparks.burst(V.cx, 1.3, V.cz, 0xffd060, 60, 5, 1.1, .26, 3); decals.play(D.beam, V.cx, .3, V.cz, 1.6, 0xffe08a, .9); G.loot(V); }]; }
  return { enter, leave, update, prompt, get vault() { return V; }, get vents() { return vents; } };
}

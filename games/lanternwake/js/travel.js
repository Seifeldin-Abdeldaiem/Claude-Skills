/* Finding your way: what you have walked is remembered, waystones you have touched carry you back, and signposts tell you where the roads go. */
import { WAYS } from './regions.js';
import { SPOTS } from './spots.js';
import { ic } from './icons.js';
import { hyp } from './mb.js';
import { LAND } from './ground.js';
import { closeBy } from './near.js';

const M = 48, CELL = 10, OLD = ['city', 'harbor', 'shrine', 'land', 'farms', 'hollow', 'forest', 'maple', 'bamboo'], WIND = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
export const compass = (dx, dz) => WIND[(Math.round(Math.atan2(dx, -dz) / (Math.PI / 4)) + 8) % 8];

/* what has been walked is a grid of 10 m squares, saved as one letter for every four */
export class Fog {
  constructor(s) { this.on = new Uint8Array(M * M); this.n = 0; for (let i = 0; i < M * M / 4 && i < s.length; i++) { const v = parseInt(s[i], 16) || 0; for (let b = 0; b < 4; b++) this.on[i * 4 + b] = v >> b & 1; } }
  text() { let s = ''; for (let i = 0; i < M * M; i += 4) s += (this.on[i] | this.on[i + 1] << 1 | this.on[i + 2] << 2 | this.on[i + 3] << 3).toString(16); return s; }
  lift(x, z, r) { let hit = false; const a = (x + 240) / CELL, b = (z + 240) / CELL, q = r / CELL; for (let j = Math.max(0, Math.floor(b - q)); j <= Math.min(M - 1, b + q); j++) for (let i = Math.max(0, Math.floor(a - q)); i <= Math.min(M - 1, a + q); i++) if (!this.on[j * M + i] && hyp(i + .5 - a, j + .5 - b) <= q) { this.on[j * M + i] = 1; hit = true; } if (hit) this.n++; return hit; }
  seen(x, z) { const i = Math.floor((x + 240) / CELL), j = Math.floor((z + 240) / CELL); return i >= 0 && j >= 0 && i < M && j < M && this.on[j * M + i] === 1; }
}

const shore = f => { f.lift(LAND.x + LAND.w / 2, LAND.z + LAND.d / 2, 38); f.lift(58, 104, 20); f.lift(38, 92, 20); f.lift(12, 84, 20); };
/* worlds saved before the country grew: they know the old island and its stones */
export function mendTravel(S, old) {
  if (typeof S.fog !== 'string') { const f = new Fog(''); if (old) for (let x = -115; x < 120; x += 10) for (let z = -115; z < 120; z += 10) f.lift(x, z, 9); else { f.lift(0, 6, 62); shore(f); } S.fog = f.text(); }
  /* your land and the shore on the way to it, also in worlds from before it lay there */
  if (!S.bay) { const f = new Fog(S.fog); shore(f); S.fog = f.text(); }
  if (!Array.isArray(S.ways)) S.ways = old ? [...OLD] : ['city', 'land']; S.ways = S.ways.filter(w => WAYS.some(q => q[0] === w)); if (!S.spotN || typeof S.spotN !== 'object') S.spotN = {};
}

export function initTravel(G) {
  const { world, S, player, sfx, audio, sparks, toast, banner, hop, sit, openPanel, save, hud, near } = G, far = world.far, fog = new Fog(S.fog); let t = 0, dirty = 0;
  const known = () => far.ways.filter(w => S.ways.includes(w.id)), known1 = id => S.ways.includes(id);
  function tick(dt) {
    if ((t -= dt) > 0) return; t = .4; far.posts.tick(player.x, player.z); if (fog.lift(player.x, player.z, 37)) { S.fog = fog.text(); if (++dirty > 12) { dirty = 0; save(); } }
    for (const w of far.ways) if (Math.abs(w.x - player.x) < 3.4 && Math.abs(w.z - player.z) < 3.4 && !S.ways.includes(w.id)) { S.ways.push(w.id); audio.chime(); for (let i = 0; i < 3; i++) sparks.burst(w.x, player.y + .6 + i * .6, w.z, 0x8fe8ff, 22, 2.4, 1.2, .22, -.6); banner('Waystone lit'); toast(`${w.n}: tap this stone on the map to come back here`); save(); }
  }
  function go(id) { const w = far.ways.find(q => q.id === id); if (!w || !S.ways.includes(id)) return; audio.chime(); hop(w.x, w.z, w.n, true); }
  const waysBy = closeBy(far.ways, 3, player), signsBy = closeBy(far.signs, 3, player);
  function prompt() {
    for (const w of waysBy()) if (near(w, 2.3)) return ['Travel by waystone', () => G.openMap()];
    for (const s of signsBy()) if (near(s, 1.9)) return ['Read the signpost', () => openPanel('Signpost', `<div class="rows">${s.arms.concat(G.shopArms?.(s) || []).map(([n, dx, dz]) => `<div class="row"><div class="i">${ic('map')}</div><div class="m"><b>${n}</b><small>${Math.max(10, Math.round(hyp(dx, dz) / 10) * 10)} metres, ${compass(dx, dz)}</small></div></div>`).join('')}</div>`)];
    return null;
  }
  /* what the quiet places beyond the old coast do. The small gifts come once a night. */
  function spot(s) {
    if (s.seat) sit(s, s.say); else { toast(s.say); audio.chime(); sparks.burst(s.x, player.y + 1.2, s.z, 0xffe0a0, 14, 1.8, 1, .2, -.4); }
    if (s.gift && S.spotN[s.id] !== G.night()) { S.spotN[s.id] = G.night(); S.coins += s.gift; sfx.coin(); setTimeout(() => toast(`${ic('coin')} +${s.gift}`), 1500); hud(); save(); } if (s.id === 'hut' || s.id === 'camp') { G.heal(); hud(); }
  }
  return { tick, go, prompt, spot, fog, known, knows: known1, ways: far.ways, total: far.ways.length, places: SPOTS.length };
}

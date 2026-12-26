/* What is within earshot, worked out about three times a second: which piece of music belongs here, how many people are near, how far the sea is and on which side. */
import { country } from './lands.js';
import { hyp } from './mb.js';

/* the old island, place by place: name, x, z, how far it reaches */
const NEAR = [['none', 76, -76, 17], ['city', 0, 0, 50], ['harbour', 0, 96, 36], ['rice', 76, 22, 34], ['land', 76, -25, 30], ['shrine', 0, -72, 34], ['forest', -74, -4, 44], ['forest', -66, -72, 40], ['forest', -66, 66, 38], ['rice', 60, -7, 14], ['plain', 60, 60, 30], ['plain', 36, -84, 26]];
const FAR = { isles: 'coast', coast: 'coast', snow: 'snow', giants: 'forest', oldroot: 'forest', vale: 'plain', plain: 'plain', copper: 'shrine', reeds: 'marsh' }, WOODS = { oldroot: 1, giants: .9, vale: .35, reeds: .3, plain: .15, copper: .15 };
const FALLS = [[-45.6, -180], [148, -202], [-150, -194], [-19, -62]];
export function region(x, z) {
  const c = country(x, z); if (c !== 'old') { if (hyp(x - 172, z - 14) < 36) return 'rice'; if (hyp(x + 178, z - 10) < 46) return 'marsh'; if (hyp(x - 190, z - 182) < 34) return 'coast'; return FAR[c] || 'plain'; }
  let best = 'plain', d = 1.25; for (const [n, a, b, r] of NEAR) { const q = hyp(x - a, z - b) / r; if (q < d) { d = q; best = n; } } return best;
}
export function initEarshot(G) {
  const { world, player, sky, audio } = G, out = { crowd: 0, trees: 0, sea: 0, seaTo: 0, seaFar: 0, brook: 0, falls: 0, fallsTo: 0, fire: 0, snow: 0, clock: 12 }; let turn = 0; const ring = [new Float32Array(8), new Float32Array(8), new Float32Array(8)];
  const close = (x, z, r) => Math.max(0, 1 - hyp(player.x - x, player.z - z) / r), side = (dx, dz) => { const y = G.yaw; return (dx * Math.cos(y) - dz * Math.sin(y)) / (hyp(dx, dz) || 1); };
  function surface(dt) {
    const { x, z } = player, land = country(x, z), old = land === 'old', bay = z > 58 && Math.abs(x) < 80;
    /* people: everybody within sixteen paces, the near ones count for more */
    let n = 0; for (const p of world.npcs) { const a = p.x - x, b = p.z - z, q = a * a + b * b; if (q < 256) n += 1 - q / 330; } out.crowd = Math.min(1, n / 11);
    /* water on three rings, one ring a turn: the sea by how near it is, brooks and ponds only close by */
    const r = [11, 26, 48][turn], R = ring[turn]; for (let i = 0; i < 8; i++) R[i] = world.hAt(x + Math.sin(i * .785) * r, z + Math.cos(i * .785) * r) < -.1 ? 1 : 0; turn = (turn + 1) % 3;
    let s = 0, sx = 0, sz = 0, wet = 0; for (let k = 0; k < 3; k++) for (let i = 0; i < 8; i++) if (ring[k][i]) { const w = [.30, .13, .055][k]; if (k === 0) wet++; s += w; sx += Math.sin(i * .785) * w; sz += Math.cos(i * .785) * w; } const salt = old ? bay : land === 'coast' || land === 'isles' || hyp(x, z) > 205; out.sea = salt ? Math.min(1, s) : 0; out.seaTo = salt && s ? side(sx, sz) * Math.min(.6, hyp(sx, sz) / s) : 0; out.seaFar = wet ? 0 : .55;
    out.brook = Math.max(salt ? 0 : Math.min(.8, wet / 5), close(-24, -65, 24)); let f = 0, fx = 0, fz = 0; for (const [a, b] of FALLS) { const c = close(a, b, a === -19 ? 22 : 46); if (c > f) { f = c; fx = a - x; fz = b - z; } } out.falls = f; out.fallsTo = f ? side(fx, fz) * .6 : 0;
    out.trees = old ? Math.min(1, Math.max(close(-74, -4, 50), close(-66, -70, 42), close(-68, 66, 42), close(0, -84, 38), .12) * 2) : WOODS[land] || 0; out.fire = close(-29, 97, 14); out.snow = Math.max(sky.p.snow, land === 'snow' ? .5 : 0); out.clock = sky.clock;
    audio.setHour(sky.clock); const N = G.nettle, there = N?.on && hyp(N.x - x, N.z - z) < (G.talking === N ? 20 : 6.5); audio.setScene(there ? 'nettle' : G.festive ? 'fest' : region(x, z)); audio.air(out, dt); audio.around(dt);
  }
  return { surface };
}

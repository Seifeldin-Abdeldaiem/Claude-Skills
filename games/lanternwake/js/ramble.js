/* Off the road: hillsides are climbed or slid down, only a real cliff turns you aside; and whatever is still in the way after a moment is hopped over. */
import { hyp } from './mb.js';

export const CLIFF = 1.5, WADE = -2.15, AFLOAT = -.92; /* metres up for each metre along; how deep the water may be and still be crossed; where the feet hang in deep water */
const HOPS = [0, .45, -.45, .9, -.9], q = { x: 0, z: 0 };

/* after a step from (ox, oz): what went up steeper than a cliff is taken back, so the walker follows the foot of it */
export function climb(p, ox, oz, W, ease) {
  const dx = p.x - ox, dz = p.z - oz, l = hyp(dx, dz); if (l < 1e-4) return 0; const h = W.hAt, y = Math.max(AFLOAT, h(p.x, p.z)), ux = dx / l, uz = dz / l, up = (h(p.x + ux * .45, p.z + uz * .45) - y) / .45;
  if (up <= CLIFF || W.groundY(p.x, p.z) - y > .2 || W.onRoad(p.x, p.z)) return up;
  let gx = h(p.x + .45, p.z) - h(p.x - .45, p.z), gz = h(p.x, p.z + .45) - h(p.x, p.z - .45); const g = hyp(gx, gz) || 1; gx /= g; gz /= g; const k = Math.max(0, dx * gx + dz * gz);
  p.x = ox + dx - gx * k; p.z = oz + dz - gz * k; ease(p, .3); return up;
}

/* the height the feet are at: the ground, or afloat in a river, chest deep */
export const footing = (W, x, z) => { const y = W.groundY(x, z); return y < AFLOAT ? AFLOAT : y; };

export function initRamble({ W, player, sfx, puff }) {
  let held = 0, hop = null; const ease = (p, r) => W.slide(p, r);
  const clear = (x, z) => { q.x = x; q.z = z; return ease(q, .3) < .02 && hyp(q.x - x, q.z - z) < .03; };
  /* somewhere just beyond that is open, not behind a house, and not a storey up */
  function over(ux, uz, far) {
    const y0 = footing(W, player.x, player.z);
    for (const a of HOPS) { const c = Math.cos(a), s = Math.sin(a), vx = ux * c - uz * s, vz = ux * s + uz * c; for (let d = 1; d <= far; d += .2) { const x = player.x + vx * d, z = player.z + vz * d; if (!W.inside(x, z) || W.tall(x, z)) break; const y = footing(W, x, z); if (y - y0 > 1.9) break; if (clear(x, z)) { if (d < 1.15 && y - y0 < .5) continue; return { x, z, y, d }; } } }
    return null;
  }
  return {
    get on() { return !!hop; }, stop() { hop = null; held = 0; },
    /* ux, uz: where the stick points; went: how much of the wanted step came true */
    push(ux, uz, want, went, dt) {
      if (want < .01 || went > want * .3) { held = Math.max(0, held - dt * 3); return; } if ((held += dt) < .28) return;
      const t = over(ux, uz, held > .9 ? 4.2 : 2.6); if (!t) { if (held > 1.3) held = .5; return; }
      held = 0; const y0 = footing(W, player.x, player.z); hop = { x0: player.x, z0: player.z, y0, x1: t.x, z1: t.z, y1: t.y, t: 0, T: .26 + t.d * .06, up: .35 + Math.max(0, t.y - y0) * .25 + t.d * .08 }; sfx.dash(); puff(player.x, player.y, player.z);
    },
    fly(dt) {
      const k = Math.min(1, (hop.t += dt) / hop.T), e = k; player.x = hop.x0 + (hop.x1 - hop.x0) * e; player.z = hop.z0 + (hop.z1 - hop.z0) * e;
      player.y = Math.max(hop.y0 + (hop.y1 - hop.y0) * Math.sin(k * 1.5708) + Math.sin(k * Math.PI) * hop.up, footing(W, player.x, player.z)); if (k >= 1) { puff(hop.x1, hop.y1, hop.z1); hop = null; }
    },
  };
}

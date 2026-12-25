/* How moving and doing things feels: a short push before full speed, a short slide to a stop, a dash that starts hard and lands soft,
   and prompts that offer what you are looking at rather than whoever happens to stand closest. */
import { UGG } from './places.js';

export const DASH = .18;
export function initFeel(G) {
  const { player } = G; let vx = 0, vz = 0, wait = 0, held = false, last = '', shyT = 0; const out = { x: 0, z: 0 };
  const turn = (x, z) => { const d = Math.hypot(x - player.x, z - player.z) || 1e-3; return ((x - player.x) * Math.sin(player.ry) + (z - player.z) * Math.cos(player.ry)) / d; };
  addEventListener('pointerup', () => held = false); addEventListener('pointercancel', () => held = false); addEventListener('blur', () => held = false);
  return {
    /* tx, tz: the speed the stick asks for */
    run(tx, tz, dt) { const go = Math.hypot(tx, tz) > .05, k = 1 - Math.exp(-dt * (go ? 20 : 26)); vx += (tx - vx) * k; vz += (tz - vz) * k; if (!go && Math.hypot(vx, vz) < .12) vx = vz = 0; out.x = vx; out.z = vz; return out; },
    dash(left) { const v = 10 + 20 * Math.max(0, left) / DASH; vx = Math.sin(player.ry) * v * .55; vz = Math.cos(player.ry) * v * .55; return v; },
    stop() { vx = vz = 0; },
    /* something to gather straight ahead beats a neighbour off to the side */
    nodeFirst(folk, nodes) {
      const rate = (x, z) => Math.hypot(x - player.x, z - player.z) - turn(x, z) * 1.2; let n = 1e9, f = 1e9;
      for (const q of nodes) if (!q.until && Math.hypot(q.x - player.x, q.z - player.z) < q.r) n = Math.min(n, rate(q.x, q.z)); if (n > 1e8) return false;
      for (const v of folk) if (!v.hidden && Math.hypot(v.x - player.x, v.z - player.z) < 2.5) f = Math.min(f, rate(v.x, v.z)); return n + .4 < f;
    },
    /* nobody gets a stick waved in their face: with someone right in front of you, you wave a hand instead */
    beside(folk, crowd) { if (Math.hypot(player.x - UGG.x, player.z - UGG.z) < 3.4) return false; const hit = v => !v.hidden && Math.hypot(v.x - player.x, v.z - player.z) < 1.9 && turn(v.x, v.z) > .35; return folk.some(hit) || crowd.some(hit); },
    /* passers-by only count when you stop and look at them */
    still(dt) { shyT = player.go < .3 ? shyT + dt : 0; }, get calm() { return shyT > .35; },
    grab() { held = true; },
    get ring() { return wait < .42 ? 1 - Math.max(0, wait) / .36 : 0; },
    /* keep E (or the button) down to go on gathering */
    hold(dt, down, now, use) { const same = now?.[2] && (down || held); if (!same) { wait = .42; last = ''; return; } if ((wait -= dt) > 0) return; wait = .36; use(); },
    face(x, z) { if (Math.hypot(x - player.x, z - player.z) > .25) player.ry = Math.atan2(x - player.x, z - player.z); },
  };
}

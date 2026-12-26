/* How moving and doing things feels: a step at once, a walk that grows into a run, arcs and skids at speed, a dash that starts hard and lands soft,
   and prompts that offer what you are looking at rather than whoever happens to stand closest. */
import { UGG } from './places.js';

export const DASH = .18, WALK = 3.4, RUN = 6.3;
const ease = k => (k = Math.max(0, Math.min(1, k))) * k * (3 - 2 * k);
export function initFeel(G) {
  const { player } = G; let v = 0, hd = player.ry, warm = 0, skid = 0, from = 0, aimed = 0, wait = 0, held = false, last = '', shyT = 0; const out = { x: 0, z: 0 };
  const turn = (x, z) => { const d = Math.hypot(x - player.x, z - player.z) || 1e-3; return ((x - player.x) * Math.sin(player.ry) + (z - player.z) * Math.cos(player.ry)) / d; };
  addEventListener('pointerup', () => held = false); addEventListener('pointercancel', () => held = false); addEventListener('blur', () => held = false);
  return {
    /* ix, iz: the stick, 0 to 1. top: this body's best speed. eager: danger near, so run at once. grade: how steep the way ahead climbs.
       The first frame already moves. Then a walk, and after a moment (or with the stick pushed right out) a run. At a run you turn in an arc, and
       a sharp about-turn costs a skid; at a walk you turn on the spot. */
    run(ix, iz, dt, top, eager = 1, grade = 0) {
      const push = Math.min(1, Math.hypot(ix, iz)), want = push > .1 ? Math.atan2(ix, iz) : hd; skid = Math.max(0, skid - dt);
      if (push > .8) warm = Math.min(1.1, Math.max(warm, eager ? .40 : 0) + dt); else warm = Math.max(0, warm - dt * (push > .1 ? 2.2 : 4.5));
      const k = WALK / RUN + (1 - WALK / RUN) * ease((warm - .26) / .54), aim = push > .1 ? top * k * Math.min(1, push / .85) * (1 - Math.max(-.10, Math.min(.34, grade * .5))) : 0;
      if (push <= .1) { v -= Math.max(16, v * 11) * dt; if (v < .15) v = 0; }
      else {
        let d = want - hd; d = Math.atan2(Math.sin(d), Math.cos(d)); const off = Math.abs(d);
        if (v < 1.2) { hd = want; v = Math.max(v, 1.15 * Math.min(1, push / .5)); }
        else if (off > 2.25 && v > 3.9 && !skid) { skid = .20; from = v; warm *= .55; }
        if (skid > 0) { v -= from * dt / .17; if (v < .9) { skid = 0; hd = want; v = 1.5; } }
        else { const rate = v < 2.4 ? 24 : 4.4 + 17 / v, turn = Math.min(off, Math.max(off * 12, 3) * dt, rate * dt); hd += Math.sign(d) * turn; const brake = v * (1 - Math.min(1, off * .9) * Math.min(1, v / 7) * .55); aimed = Math.min(aim, Math.max(2.4, off > .5 ? brake : aim)); v += (aimed - v) * (1 - Math.exp(-dt * (aimed > v ? 13 : 12))); }
      }
      out.x = Math.sin(hd) * v; out.z = Math.cos(hd) * v; return out;
    },
    /* what the ground and the walls left of that speed */
    felt(d, dt) { if (dt <= 0 || v < 1) return; const got = d / dt; if (got < v * .6) { v += (Math.max(1, got) - v) * Math.min(1, dt * 9); if (got < v * .3) warm = Math.min(warm, .3); } },
    get skid() { return skid > 0; }, get v() { return v; }, get way() { return hd; },
    dash(left) { const q = 10 + 20 * Math.max(0, left) / DASH; hd = player.ry; v = Math.min(6.2, q * .55); warm = Math.max(warm, .75); return q; },
    stop() { v = warm = skid = 0; },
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

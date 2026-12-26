/* How moving and doing things feels: full speed in a sixth of a second, a stop in two short steps, arcs and skids at speed, a dash that starts hard and lands soft,
   and prompts that offer what you are looking at rather than whoever happens to stand closest. */
import { UGG } from './places.js';
import { hyp } from './mb.js';

const ROAD = { stop: 1, go: 1, turn: 1 }, PUSH = 46, GRIP = 34;
export const DASH = .18, RUN = 6.3;
export function initFeel(G) {
  const { player } = G; let v = 0, hd = player.ry, skid = 0, from = 0, aimed = 0, wait = 0, held = false, last = '', shyT = 0; const out = { x: 0, z: 0 };
  const turn = (x, z) => { const d = hyp(x - player.x, z - player.z) || 1e-3; return ((x - player.x) * Math.sin(player.ry) + (z - player.z) * Math.cos(player.ry)) / d; };
  addEventListener('pointerup', () => held = false); addEventListener('pointercancel', () => held = false); addEventListener('blur', () => held = false);
  return {
    /* ix, iz: the stick, 0 to 1. top: this body's best speed. grade: how steep the way ahead climbs.
       The first frame already moves; a sixth of a second later you are at full speed. Half a stick is a walk. At a run you turn in a tight arc, and
       a sharp about-turn costs a hair of a skid and is pushed off from; at a walk you turn on the spot. Let go, and two short steps end it. */
    run(ix, iz, dt, top, eager = 1, grade = 0, soil = ROAD) {
      const push = Math.min(1, hyp(ix, iz)), want = push > .1 ? Math.atan2(ix, iz) : hd; skid = Math.max(0, skid - dt);
      const aim = push > .1 ? top * Math.min(1, push / .92) * (1 - Math.max(-.20, Math.min(.52, grade * (grade > 0 ? .68 : .42)))) : 0;
      if (push <= .1) { v -= (GRIP + v * 3.5) * dt * soil.stop; if (v < .15) v = 0; }
      else {
        let d = want - hd; d = Math.atan2(Math.sin(d), Math.cos(d)); const off = Math.abs(d);
        if (v < 1.2) { hd = want; v = Math.max(v, 1.4 * Math.min(1, push / .5)); }
        else if (off > 2.25 && v > 3.4 && !skid) { skid = .16 / Math.min(1, soil.stop + .1); from = v; }
        if (skid > 0) { v -= from * dt / .115 * Math.min(1, soil.stop + .1); if (v < .6) { skid = 0; hd = want; v = 2.2; } }
        else { const rate = v < 2.4 ? 26 * soil.turn : (5.5 + 24 / v) * soil.turn, turn = Math.min(off, Math.max(off * 15, 3) * dt, rate * dt); hd += Math.sign(d) * turn; const brake = v * (1 - Math.min(1, off * .9) * Math.min(1, v / 7) * .5); aimed = Math.min(aim, Math.max(2.4, off > .5 ? brake : aim));
          if (aimed > v) v = Math.min(aimed, v + PUSH * soil.go * (1.06 - .60 * v / Math.max(1, aimed)) * dt); else v += (aimed - v) * (1 - Math.exp(-dt * 14 * soil.stop)); }
      }
      out.x = Math.sin(hd) * v; out.z = Math.cos(hd) * v; return out;
    },
    /* off the ground you keep what you had: a little steering, a little push */
    fly(ix, iz, dt, top) {
      const push = Math.min(1, hyp(ix, iz)); if (push > .1) { let d = Math.atan2(ix, iz) - hd; d = Math.atan2(Math.sin(d), Math.cos(d)); const off = Math.abs(d); if (v < 1) hd += d; else hd += Math.sign(d) * Math.min(off, 2.6 * dt); const aim = Math.max(2.2, Math.min(v, top)) * push * Math.max(.25, Math.cos(off)); v += (aim - v) * (1 - Math.exp(-dt * (aim > v ? 5 : 2.2))); } else v *= Math.exp(-dt * 1.3);
      out.x = Math.sin(hd) * v; out.z = Math.cos(hd) * v; return out;
    },
    jolt(k) { v *= k; },
    /* what the ground and the walls left of that speed */
    felt(d, dt) { if (dt <= 0 || v < 1) return; const got = d / dt; if (got < v * .6) { v += (Math.max(1, got) - v) * Math.min(1, dt * 9); } },
    get skid() { return skid > 0; }, get v() { return v; }, get way() { return hd; },
    dash(left) { const q = 10 + 20 * Math.max(0, left) / DASH; hd = player.ry; v = Math.min(6.2, q * .55); return q; },
    stop() { v = skid = 0; },
    /* something to gather straight ahead beats a neighbour off to the side */
    nodeFirst(folk, nodes) {
      const rate = (x, z) => hyp(x - player.x, z - player.z) - turn(x, z) * 1.2; let n = 1e9, f = 1e9;
      for (const q of nodes) if (!q.until && hyp(q.x - player.x, q.z - player.z) < q.r) n = Math.min(n, rate(q.x, q.z)); if (n > 1e8) return false;
      for (const v of folk) if (!v.hidden && hyp(v.x - player.x, v.z - player.z) < 2.5) f = Math.min(f, rate(v.x, v.z)); return n + .4 < f;
    },
    /* nobody gets a stick waved in their face: with someone right in front of you, you wave a hand instead */
    beside(folk, crowd) { if (hyp(player.x - UGG.x, player.z - UGG.z) < 3.4) return false; const hit = v => !v.hidden && hyp(v.x - player.x, v.z - player.z) < 1.9 && turn(v.x, v.z) > .35; return folk.some(hit) || crowd.some(hit); },
    /* passers-by only count when you stop and look at them */
    still(dt) { shyT = player.go < .3 ? shyT + dt : 0; }, get calm() { return shyT > .35; },
    grab() { held = true; },
    get ring() { return wait < .42 ? 1 - Math.max(0, wait) / .36 : 0; },
    /* keep E (or the button) down to go on gathering */
    hold(dt, down, now, use) { const same = now?.[2] && (down || held); if (!same) { wait = .42; last = ''; return; } if ((wait -= dt) > 0) return; wait = .36; use(); },
    face(x, z) { if (hyp(x - player.x, z - player.z) > .25) player.ry = Math.atan2(x - player.x, z - player.z); },
  };
}

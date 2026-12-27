/* Fishing. Cast, wait for the float to go under, strike, and then bring the fish in: hold to reel, let go when it bolts.
   Too much pull and the line snaps, too little for too long and the fish slips the hook. One button does it all. */
import * as THREE from 'three';
import { U } from './gfx.js';

/* w: how often, n: how many fish it is worth, p: how hard it pulls, cm: from, to */
export const CATCH = [
  { id: 'minnow', n: 'Silver minnow', w: 38, worth: 1, p: .50, cm: [7, 15] },
  { id: 'perch', n: 'Reed perch', w: 30, worth: 1, p: .66, cm: [17, 33] },
  { id: 'trout', n: 'River trout', w: 19, worth: 2, p: .84, cm: [34, 58] },
  { id: 'carp', n: 'Lantern carp', w: 10, worth: 3, p: 1.0, cm: [52, 84] },
  { id: 'eel', n: 'Moon eel', w: 3, worth: 4, p: 1.18, cm: [82, 131], night: true }];
/* what hangs on a hook that was thrown in the grass: text, coins */
const FOUND = [['An old boot. Not even a pair', 1], ['A button, still shiny', 2], ['A very surprised beetle. You let it go', 0], ['Somebody\'s lost coin purse, nearly empty', 4], ['A knot. It was your own', 0], ['A tin cup with a dent', 2]];
const LOW = .24, HIGH = .80, clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), pick = (a, b) => a + Math.random() * (b - a);

/* which one has taken the hook. The first two catches of a new angler are small ones */
export function draw(done, night, wet, r = Math.random()) {
  const l = CATCH.map(c => done < 2 && c.p > .7 ? 0 : c.w * (c.night ? night ? 3 : 0 : 1) * (wet && c.p > .8 ? 1.7 : 1)); let k = r * l.reduce((a, b) => a + b, 0);
  for (let i = 0; i < l.length; i++) if ((k -= l[i]) <= 0 && l[i]) return CATCH[i]; return CATCH[0];
}
/* the fight itself: numbers only, so that it can be played through without a screen. strong: 0..n, what the rod can take */
export function battle(c, strong = 0, soft = 1) {
  const p = c.p * soft, give = 1 - Math.min(.35, strong * .07); let t = pick(.7, 1.2), slack = 0, over = 0;
  const f = { c, pull: .42, far: 1, mood: 'calm', clean: true, end: null, hint: 0,
    step(dt, hold) {
      if (f.end) return f.end; if ((t -= dt) <= 0) { if (f.mood === 'calm') { f.mood = 'tell'; t = .45; } else if (f.mood === 'tell') { f.mood = 'run'; t = pick(.6, .9) * (.70 + .30 * p); } else { f.mood = 'calm'; t = pick(1.3, 2.4) / (.7 + .4 * p); } }
      const run = f.mood === 'run'; f.pull = clamp(f.pull + dt * (hold ? run ? (.14 + .52 * p) * give : (.21 + .06 * p) * give : run ? .16 * p - .22 : -.52), 0, 1.02);
      if (hold) f.far -= dt * (run ? .06 : .175) / (.86 + .34 * p) * (f.pull < LOW ? .55 : f.pull > HIGH ? .7 : 1); else if (run) f.far += dt * .035 * p; f.far = Math.min(1, f.far);
      if (f.pull > .9) f.clean = false; over = f.pull >= 1 ? over + dt : 0; slack = f.pull < .07 ? slack + dt : Math.max(0, slack - dt * 2); f.slack = clamp(slack / 1.5);
      if (over > .10) f.end = 'snap'; else if (slack > 1.5) f.end = 'slip'; else if (f.far <= 0) f.end = 'got'; return f.end;
    } }; return f;
}

const CSS = `#angle{position:fixed;left:50%;bottom:calc(30px + var(--b));transform:translateX(-50%);z-index:7;display:none;width:min(440px,calc(100vw - 32px));border:12px solid transparent;border-image:var(--f-cloth) 18 fill/13px;color:var(--cream);padding:2px 8px 6px;pointer-events:none;text-align:center}
#angle.on{display:block}.angling #dock,.angling #use,.angling #banner{opacity:0!important;pointer-events:none}.angling .act,.angling #joy{visibility:hidden}
#angle b{display:block;font:500 21px/1.3 var(--kiwi);color:var(--cream)}#angle.run b{color:#ffb39a}
#angle .ln{position:relative;height:20px;margin:7px 0 9px;border-radius:10px;background:linear-gradient(90deg,#3d5c74 0 ${LOW * 100 - 3}%,#5f9a63 ${LOW * 100}% ${HIGH * 100 - 3}%,#c8763a ${HIGH * 100}% 90%,#c23b34 94%);box-shadow:inset 0 0 0 2px rgba(20,14,34,.55)}
#angle .ln i{position:absolute;left:0;top:-5px;width:8px;height:30px;margin-left:-4px;border-radius:4px;background:#fff6dc;box-shadow:0 0 0 2px rgba(30,20,44,.8);will-change:transform}
#angle .wy{position:relative;height:5px;border-radius:3px;background:rgba(255,243,218,.22);margin:12px 14px 9px}#angle .wy u{position:absolute;right:0;top:0;height:100%;border-radius:3px;background:var(--gold)}#angle .wy svg{position:absolute;top:-10px;width:36px;height:24px;margin-left:-18px;fill:var(--gold)}#angle small{font-size:14.5px;color:var(--dim)}
#angle.run .ln{animation:angl .09s infinite alternate}@keyframes angl{from{transform:translateX(-1.5px)}to{transform:translateX(1.5px)}}@media(prefers-reduced-motion:reduce){#angle.run .ln{animation:none}}`;
const FISH = '<svg viewBox="0 0 36 24"><path d="M2 12C8 3 19 3 26 11l8-7c-2 5-2 11 0 16l-8-7C19 21 8 21 2 12Z"/><circle cx="9" cy="10.5" r="1.7" fill="#2a2040"/></svg>';

export function initAngling(G) {
  const { S, player, sfx, sparks, scene, camera } = G; let on = null, hold = false, ui = null, el = null; const book = () => S.angler ||= { n: 0, best: {} };
  /* the float and the line. Neither exists before the first cast */
  let set = null; const N = 14, A = new THREE.Vector3(), B = new THREE.Vector3(), P = new THREE.Vector3(), Q = new THREE.Vector3(), V = new THREE.Vector3();
  function kit() {
    if (set) return set; const hat = new THREE.MeshBasicMaterial({ color: 0xe0503a }), belly = new THREE.MeshBasicMaterial({ color: 0xfff1d8 }), g = new THREE.Group(), top = new THREE.Mesh(new THREE.SphereGeometry(.11, 14, 7, 0, 6.2832, 0, 1.5708), hat), low = new THREE.Mesh(new THREE.SphereGeometry(.11, 14, 7, 0, 6.2832, 1.5708, 1.5708), belly), tip = new THREE.Mesh(new THREE.CylinderGeometry(.016, .016, .16, 6), belly); tip.position.y = .17; g.add(top, low, tip);
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 6), 3).setUsage(THREE.DynamicDrawUsage)); lg.setIndex(Array.from({ length: N - 1 }, (_, i) => [i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2]).flat()); const line = new THREE.Mesh(lg, new THREE.MeshBasicMaterial({ color: 0xfff6e2, side: THREE.DoubleSide })); line.frustumCulled = false;
    for (const m of [top, low, tip, line]) m.layers.set(1); g.visible = line.visible = false; scene.add(g, line); return set = { g, line, hat, belly };
  }
  function hud() { if (!ui) { const e = document.createElement('style'); e.textContent = CSS; ui = document.createElement('div'); ui.id = 'angle'; ui.setAttribute('role', 'status'); ui.innerHTML = `<b></b><div class="ln"><i></i></div><div class="wy"><u></u>${FISH}</div><small></small>`; document.head.append(e); document.body.append(ui); el = { t: ui.querySelector('b'), i: ui.querySelector('.ln i'), u: ui.querySelector('.wy u'), f: ui.querySelector('.wy svg'), s: ui.querySelector('small'), w: ui.querySelector('.ln') }; } return ui; }
  function show(f) {
    const t = f.mood === 'run' ? 'It bolts! Let go!' : f.mood === 'tell' ? 'It is about to bolt…' : f.pull > HIGH ? 'Easy, the line is singing' : f.slack > .3 ? 'The line is slack, reel!' : hold ? 'Reeling in' : 'Hold to reel'; if (el.t.textContent !== t) el.t.textContent = t; ui.classList.toggle('run', f.mood === 'run');
    el.i.style.transform = `translateX(${(clamp(f.pull) * el.wide).toFixed(1)}px)`; el.u.style.width = (1 - f.far) * 100 + '%'; el.f.style.left = f.far * 100 + '%';
  }
  function close() { on = null; hold = false; document.body.classList.remove('angling'); ui?.classList.remove('on'); if (set) set.g.visible = set.line.visible = false; }
  const api = {
    get on() { return on; }, get fight() { return on?.f || null; },
    cast(spot, wait) { kit(); on = { dry: spot.dry ?? null, spot, wait, bite: 0, t: 0, f: null, x: spot.wx, z: spot.wz, y: 0, sway: 0, go: 0 }; G.face(spot.wx, spot.wz); setTimeout(() => spot.dry == null ? sfx.splash() : sfx.tick(), 300); },
    /* the button, before the fight has begun */
    strike() {
      if (!on || on.f) return; if (on.bite <= 0) { const dryWas = on.dry != null; close(); G.toast(!dryWas ? 'Too soon, it slipped away' : 'You reel it in again'); G.doing('reel', .5); return; }
      if (on.dry != null) { const x = on.x, z = on.z, y = on.dry, f = FOUND[Math.random() * FOUND.length | 0]; close(); G.doing('reel', .5); sparks.burst(x, y + .3, z, 0xffe0a0, 12, 2.4, .5, .16, 7); sfx.reel(); return G.found(f); }
      const a = book(), c = draw(a.n, G.dark(), G.wet()); on.f = battle(c, S.up.rod, a.n < 2 ? .72 : 1); hold = true; hud().classList.add('on'); document.body.classList.add('angling'); el.wide = el.w.clientWidth; el.s.innerHTML = G.touch ? 'Hold anywhere to reel. Let go when the fish bolts.' : '<b style="display:inline;font:inherit;color:var(--cream)">Hold E</b> or the mouse to reel. Let go when the fish bolts. Esc cuts the line.'; el.s.hidden = a.n > 5; show(on.f); G.still(); sfx.splash();
    },
    pull(v) { hold = v; }, stop() { if (on) close(); },
    prompt: () => on.f ? null : [on.bite > 0 ? G.ic('bite') + 'Pull now!' : on.dry == null ? 'Waiting for a bite…' : 'Waiting. There is no water here…', api.strike],
    tick(dt) {
      if (!on) return; const { spot, f } = on, k = kit();
      if (!f) { if (on.wait > 0) { if ((on.wait -= dt) <= 0) { on.bite = .95 + S.up.rod * .15; sfx.bite(); sparks.burst(spot.wx, (on.dry ?? 0) + .2, spot.wz, on.dry == null ? 0xa0e8ff : 0xd8e8a0, 24, 3, .6, .2, 8); } } else if ((on.bite -= dt) <= 0) { const d = on.dry != null; close(); G.toast(d ? 'Whatever it was, it has let go' : 'The fish got away'); return; } }
      else {
        const was = f.mood, end = f.step(dt, hold), run = f.mood === 'run'; if (was !== f.mood && f.mood !== 'calm') { sparks.burst(on.x, .15, on.z, 0xbfeaff, run ? 26 : 10, run ? 3.4 : 1.8, .6, .2, 9); if (run) { sfx.splash(); on.go = Math.random() < .5 ? -1 : 1; } }
        on.sway += ((run ? on.go * 1.5 : Math.sin(on.t * 1.1) * .5) - on.sway) * Math.min(1, dt * (run ? 3.2 : 1.6)); if (hold && !run && (on.tick = (on.tick || 0) - dt) < 0) { on.tick = .55; sfx.reel(); } show(f);
        if (end) { const c = f.c, clean = f.clean, x = on.x, z = on.z; close(); G.doing('reel', .5); if (end === 'got') land(c, clean, x, z); else { sfx.splash(); G.toast(end === 'snap' ? 'The line snapped. Let go when it bolts' : 'It slipped the hook. Keep the line tight'); } return; }
      }
      /* where the float is: out at the ripples, and nearer with every turn of the reel */
      const dx = spot.wx - player.x, dz = spot.wz - player.z, d = Math.hypot(dx, dz) || 1, r = f ? .42 + .70 * f.far : 1, dip = on.bite > 0 || f ? .10 + Math.sin(on.t * 17) * .035 : 0; on.x = player.x + dx * r - dz / d * on.sway * (.3 + .7 * r); on.z = player.z + dz * r + dx / d * on.sway * (.3 + .7 * r); on.y = on.dry == null ? .05 + Math.sin(on.t * 2.3) * .025 - dip : on.dry + .13 + (on.bite > 0 ? Math.abs(Math.sin(on.t * 15)) * .07 : 0);
      if (f && (on.wake = (on.wake || 0) - dt) < 0) { on.wake = f.mood === 'run' ? .07 : .30; sparks.burst(on.x, .08, on.z, 0xbfeaff, 3, 1.3, .45, .14, 7); }
      const out = clamp((on.t - .30) / .28), light = .34 + .66 * U.uDay.value; k.hat.color.setRGB(.74 * light, .14 * light, .07 * light); k.belly.color.setRGB(.95 * light, .84 * light, .66 * light); k.g.visible = k.line.visible = out > 0; k.g.position.set(on.x, on.y, on.z); k.g.rotation.set(f ? .5 : on.bite > 0 ? .3 : .06, on.t * .4, Math.sin(on.t * 1.7) * .08);
      /* from the tip of the rod to the float. It hangs when it is slack and stands like a string when it is not */
      G.tip(A); if (f || on.bite > 0) A.y += Math.sin(on.t * 21) * .012; B.set(on.x, on.y + .2, on.z); B.lerpVectors(A, B, out); if (out < 1) k.g.position.set(B.x, B.y - .2 + Math.sin(out * 3.14) * .9, B.z);
      const sag = f ? .55 * (1 - clamp(f.pull * 1.5)) : .42, hum = f && f.pull > HIGH ? .012 : 0, a = k.line.geometry.attributes.position; for (let i = 0; i < N; i++) { const t = i / (N - 1); P.lerpVectors(A, k.g.position, t); P.y += (1 - t) * 0 + t * .2 - Math.sin(t * 3.1416) * sag + hum * Math.sin(on.t * 90 + i * 2) * Math.sin(t * 3.1416); V.subVectors(B, A); Q.subVectors(camera.position, P); const w = .0011 * Q.length() + .001; V.cross(Q).normalize().multiplyScalar(w); a.setXYZ(i * 2, P.x + V.x, P.y + V.y, P.z + V.z); a.setXYZ(i * 2 + 1, P.x - V.x, P.y - V.y, P.z - V.z); } a.needsUpdate = true;
      const hot = f ? clamp((f.pull - HIGH) / .2) : 0; k.line.material.color.setRGB(.95 * light, (.90 - .55 * hot) * light, (.78 - .62 * hot) * light);
    },
  };
  function land(c, clean, x, z) {
    const a = book(), cm = Math.round(pick(...c.cm)), rec = cm > (a.best[c.id] || 0), first = !a.best[c.id]; a.n++; if (rec) a.best[c.id] = cm;
    sparks.burst(x, .3, z, 0xbfeaff, 34, 4.2, .8, .22, 9); sfx.splash(); const n = c.worth + (clean && c.worth > 1 ? 1 : 0); G.got(n);
    G.toast(`<b>${c.n}</b>, ${cm} cm${first ? '. Your first one' : rec ? '. Your biggest yet' : ''}${clean && c.worth > 1 ? '. A clean fight: one more' : ''}`);
  }
  /* while a fish is on the line every press belongs to it */
  const mine = e => { if (e.cancelable) e.preventDefault(); e.stopImmediatePropagation(); };
  addEventListener('keydown', e => { if (!on?.f || e.metaKey || e.ctrlKey) return; mine(e); const k = e.key.toLowerCase(); if (k === 'escape') { close(); G.toast('You cut the line'); } else if (k === 'e' || k === ' ' || k === 'enter') hold = true; }, true);
  addEventListener('keyup', e => { const k = e.key.toLowerCase(); if (on?.f && (k === 'e' || k === ' ' || k === 'enter')) hold = false; }, true);
  addEventListener('pointerdown', e => { if (!on?.f) return; mine(e); hold = true; }, true); for (const n of ['pointerup', 'pointercancel', 'blur']) addEventListener(n, () => { if (on?.f) hold = false; }, true);
  return api;
}

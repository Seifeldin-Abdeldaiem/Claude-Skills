/* What the two hands do in the kitchen. Each frame this looks at what is cooking in front of you and says where each hand belongs: round the ladle, on the
   pan's handle, either side of the rice. It changes nothing about the cooking; it only follows it. */
import * as THREE from 'three';
import { TOOL, INV, FLOOR } from './palms.js';
import { LID } from './kitchenware.js';
const { sin, cos, abs, min, max, hypot } = Math, clamp = (x, a = 0, b = 1) => max(a, min(b, x)), v = new THREE.Vector3(), w = new THREE.Vector3(), DONE = 9;
/* is this place before you, and within reach */
const before = (x, y, z, far = 1.75) => { v.set(x, y, z).applyMatrix4(INV); return v.z < -.18 && hypot(v.x, v.z) < far && abs(v.x / v.z) < .85 ? 1 - abs(v.x / v.z) : 0; };
let best = '', far = 0, NN = null; const see = (k, X, Y = 1.05, Z = -5, d) => { const q = before(X, Y, Z, d); if (q > far) { far = q; best = k; } }, on = i => NN[i] && NN[i].k !== DONE;
/* the hand goes round the handle of something that stands in the room */
const onTool = (H, key, m, T) => { v.set(T.h[0], T.h[1], T.h[2]).applyQuaternion(m.quaternion).add(m.position); w.set(T.u[0], T.u[1], T.u[2]).applyQuaternion(m.quaternion); H.R.take(key, T.grip, v.x, v.y, v.z, w.x, w.y, w.z); };

/* the kitchen under the arms: bench, griddle, grill, serving counter */
const step = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); }, under = (x, z) => .912 * step(-4.36, -4.48, z) + step(-4.52, -4.62, z) * (.095 * step(.66, .58, abs(x)) + .12 * step(.52, .42, abs(x - 2.05)));
/* o: { K, stove, held, carry, bottle, at, BY, BZ, t, low } */
export function handwork(H, o) {
  FLOOR.at = o.K ? under : null; const { R, L, act } = H, { K, stove, at, BY, BZ, t } = o;
  if (o.held) { /* thumbs over the rim of the tray, fingers under it, one hand a little further round than the other */ const c = o.carry.position, y = c.y - .014, k = .055; R.near('tray', 'tray', c.x + .184, y + k * .22, c.z + .045, .26, -.95, -.08, -.56, .16, -.80); L.near('tray', 'tray', c.x - .180, y + k * .32, c.z + .075, -.30, -.93, -.04, .48, .20, -.85); return; }
  const g = H.busy ? act.k : '', u = g ? act.t / act.d : 0, { x, y, z } = act;
  H.busyAt = g === 'whisk' || g === 'chop' || g === 'roll';
  if (g === 'whisk') { const a = act.t * 13; H.wield('whisk', x + cos(a) * .022, y + .035, z + sin(a) * .022, -.75, .05); L.take(g, 'cup', x - .098, y + .055, z + .035, -.90, .34, .22, .30, -.30, -.90); return; }
  if (g === 'chop') { const a = abs(sin(act.t * 11)); H.wield('knife', x + .05 - u * .10, y + a * .045, z + .02, -1.15, .10 * a); L.take(g, 'cup', x - .11 - u * .03, y + .062, z + .015, -.50, .85, .16, .62, -.20, -.75); return; }
  if (g === 'roll') { H.wield('pin', x, y, z + sin(act.t * 9) * .055, .06, 0); return; }
  if (g === 'pour') { const k = sin(u * 3.14); R.take(g, 'rod', x, y + k * .02, z, -1, 0, 0); L.take(g, 'flat', x - .20, y - .16, z + .16, -.6, .7, .3, .5, -.1, -.86); return; }
  if (g === 'warm') { const b = sin(t * 2.1) * .012; R.near(g, 'flat', .125, -.150 + b, -.520, .18, .62, .76, -.20, .74, -.64); L.near(g, 'flat', -.140, -.165 - b, -.500, -.24, .58, .78, .24, .76, -.60); return; }
  if (g === 'drop') { const k = u * u * (3 - 2 * u), h = sin(u * 3.14) * .12; L.take(g, 'pinch', x + (at.pot - .10 - x) * k, y + .03 + (.33 - .03) * k + h, z + (BZ + .10 - z) * k, .10, -.90, -.42, 0, .42, -.90); }
  best = ''; far = 0;
  if (K) {
    const N = NN = stove.N;
    if (on(2) || K.pot.st === 'cook') see('pot', at.pot, 1.25); if ((K.board.st > 0 && K.board.st < 4) || on(0) && N[0].k < 5) see('board', at.board); if (on(3) || K.grid.st === 'cook') see('pan', 0); if (o.bottle.visible) { best = 'syrup'; far = 2; }
    for (const i of [0, 1]) if (K.grill[i] || on(6 + i)) see('fire' + i, at.grill - .21 + i * .42); if (on(1)) see('dough', -2.98, 1.1); if (on(4) && N[4].t > 1.6) see('lid', 3.1, 1.2); if (on(5) && N[5].h) see('honey', 6.52, 1, BZ + .4);
    H.busyAt = !!best && best !== 'syrup';
    if (best === 'pot') { const s = on(2) && N[2]; if (!s) { const a = t * 1.5; H.wield('ladle', at.pot + cos(a) * .07, 1.158, BZ + .02 + sin(a) * .06, -.78, sin(a) * .05); }
      else if (s.id === 'noodles' && s.k < 3 && s.m.a) { const p = s.m.a.position, e = .51 * s.m.a.scale.x, q = s.h ? s.v : 0; R.take('pull', 'thick', p.x + e, p.y, p.z, -.90, .06, -.30 + q * .3); L.take('pull', 'thick', p.x - e, p.y - .008, p.z + .012, .92, .02, -.26 + q * .3); }
      else if (s.m.u?.visible) onTool(H, 'pot' + s.id, s.m.u, s.id === 'noodles' ? TOOL.sticks : TOOL.ladle); }
    else if (best === 'board') { const s = on(0) && N[0], X = at.board, Z = BZ + .08; if (s) { const k = s.k / 5, q = s.sq || 0; R.take('fold', 'pinch', X + .052 - k * .085, .985 - q * .012, Z + .030 + k * .010, -.42, -.72, -.56, .20, .60, -.78); L.take('fold', 'cup', X - .068, .985, Z + .018, -.86, .46, .22, .42, -.30, -.86); }
      else { const q = clamp(K.board.sq || 0), e = .070 + (1 - q) * .020; R.take('rice', 'cup', X + e, 1.004 + q * .006, Z + .012, .84, .48, .26, -.30, -.12, -.95); L.take('rice', 'cup', X - e, .992 - q * .004, Z + .024, -.92, .30, .24, .22, -.30, -.93); } }
    else if (best === 'pan') { const s = on(3) && N[3]; if (s) { const odd = s.k % 2, ro = s.ro || 0; H.wield('sticks', .02, 1.034 + ro * .02, BZ + (odd ? .10 - ro * .20 : .045 + sin(t * 1.7) * .02), -1.02, ro * .16 - .40); L.take('pan', 'rod', .052, 1.0645, BZ + .305, -.12, .03, -1, -.86, -.16, .30); }
      else { let i = K.grid.s.findIndex(c => !c.side); const c = K.grid.s[i < 0 ? 2 : i], p = c?.m?.position, l = K.grid.s.find(c => c.side && c.f < .55), q = l ? l.m.position : p; const h = l ? sin(l.f / .55 * 3.14) : 0; H.wield('turner', (q ? q.x : 0) + .075, 1.014 + h * .13, (q ? q.z : BZ) + .055 - h * .02, -.80, -h * .5); } }
    else if (best === 'syrup') { const b = o.bottle, a = b.rotation.z, X = -sin(a), Y = cos(a); R.take('syrup', 'thick', b.position.x + X * .038, b.position.y + Y * .038, b.position.z, X, Y, 0); }
    else if (best.startsWith('fire')) { const i = +best[4], s = on(6 + i), f = K.grill[i], X = at.grill - .21 + i * .42; if (s) { const q = N[6 + i], m = q.m.a, h = sin((q.f || 0) * 3.14); H.wield('sticks', X + .035, (m ? m.position.y : 1.052) + .022, BZ + .055, -1.05, h * .25 - .42); } else H.wield('sticks', X + .01, (f.f < 1 ? f.m.position.y : 1.075) + .01, BZ + .05, -1.05, (f.f < 1 ? sin(f.f * 3.14) * .15 : 0) - .42); }
    else if (best === 'dough') { const s = N[1], q = sin(clamp(s.tn || 0) * 3.14), e = .185 - q * .080, Y = 1.145 - q * .035; R.take('dough', 'cup', -2.98 + e, Y, BZ + .055, .80, .52, .28, -.40, -.20, -.90); L.take('dough', 'cup', -2.98 - e - .012, Y - .010, BZ + .075, -.86, .42, .26, .34, -.30, -.90); }
    else if (best === 'lid') R.take('lid', 'pinch', LID[0] + .004, LID[1] + .070 + max(0, N[4].w ? abs(sin(t * 23)) * .008 : 0), LID[2] + .004, -.22, -.86, -.46, 0, .47, -.88);
    else if (best === 'honey') { const X = -sin(1.95), Y = cos(1.95); R.take('honey', 'thick', 6.52 + .052 + X * .036, .93 + .238 + Y * .036, BZ + .43, X, Y, 0); }
  }
  /* anything else that is pressed, opened, picked up or put down: the right hand goes out to it */
  if (g === 'touch' && !R.job && !H.want) { v.set(x, y, z).applyMatrix4(INV); const l = v.length() || 1, k = min(l - .02, .64) / l; v.multiplyScalar(k); R.near('touch', 'lax', v.x + .035, v.y - .045, v.z, v.x - .10, v.y + .02, v.z, .35, .92, .1); }
}
/* the first movement of a dish, before the work itself begins */
export const START = { tamago: ['whisk', .9, -.64, 1.0, -5.04], hotpot: ['chop', 1.1, -1.34, .924, -5.15], dumplings: ['roll', .55, -3.44, .932, -4.78] };

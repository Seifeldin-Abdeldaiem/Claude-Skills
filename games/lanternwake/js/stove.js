/* The ten newer dishes, made by hand. Each has one thing of its own to do: fold in one breath, turn between hammer blows, roll, pull and let go,
   keep turning, watch the steam, put things in by how long they take, stir before it boils over, pour the honey.
   Eight places can be at work at once. A place is { id, k: which step, t: seconds, q: how well so far, n: plates left, v: whatever that dish measures }.
   To friends in the same kitchen a place is sent as six numbers. */
import { DISHES, DK, span, medal, bowls } from './cookery.js';
import { plateGeo, foldGeo, doughGeo, eggLayer, eggRoll, eggPan, pullGeo, stickRaw, bunRaw, cakeTin, honeyTop, honeyLine, potTop, floats } from './plates.js';
import { PROP, HOT, PIN, LID, mallet, steamLid, ladle, sticks } from './kitchenware.js';

export const PLACES = 8, DONE = 9; const B = 0, M = 1, POT = 2, PAN = 3, STEAM = 4, OVN = 5, FIRE = 6;
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), r2 = x => Math.round((x || 0) * 100) / 100;
/* how good a moment was: 1 inside the good part, less the further outside */
const hit = (x, [a, b]) => { const w = (b - a) / 2 || 1, d = Math.abs(x - (a + b) / 2) / w; return d <= 1 ? 1 : clamp(1 - (d - 1) * .55, .12); };

export function initStove(G) {
  const { mesh, props, at, BY, BZ, sfx, sparks, steam, toast } = G, E = () => G.E, N = Array(PLACES).fill(null), sp = (id, a, b) => span(E(), id, a, b), rnd = Math.random;
  const flash = (x, y, z, good) => sparks.burst(x, y, z, good ? 0xffd070 : 0x9a8a7a, good ? 7 : 4, good ? .9 : .5, .5, .035, 1.4);
  /* one moment of the hands: f how good it was, w how much of the dish it is */
  const mark = (s, f, w, x, y, z) => { s.q += f * w; flash(x, y, z, f > .9); if (f > .9) s.id === 'tamago' || s.id === 'skewers' ? sfx.clink(.8) : sfx.right(); }; /* the pan sings by itself when it is right, so there the hands only clink */
  const show = (s, name, geo, x, y, z) => { let m = s.m[name]; if (!geo) { if (m) m.visible = false; return m; } if (!m) { m = s.m[name] = mesh(geo, x, y, z); props.add(m); } else if (m.geometry !== geo) m.geometry = geo; m.visible = true; return m; };
  const wipe = s => { for (const k in s.m) props.remove(s.m[k]); s.m = {}; };
  const big = () => !!E().tools?.includes('pot');
  /* ---- one entry for each dish ---- */
  const FOLD = 3.4, LAYER = 5.2, BOIL = 6.5, HEAT = 13, WARM = 16, BUN = 13, BAKE = 16, BLOW = 1.5;
  const foldAt = i => (i + 1) / 6, foldW = () => sp('dumplings', 0, .10)[1] - .05, foldZ = s => [foldAt(s.k) - foldW(), foldAt(s.k) + foldW()], up = () => .66 - (sp('mochi', 0, .3)[1] - .3);
  const lift = t => { const f = (t / BLOW) % 1; return f < .10 ? 0 : f < .46 ? (f - .10) / .36 : f < .86 ? 1 : 1 - ((f - .86) / .14) ** 2; };
  const LAMP = [['rice', 'Add the rice, from Mika'], ['fish', 'Add the fish, from Kaji'], ['greens', 'Add the greens, from the road'], ['lamp', 'Add the ember, to keep it warm']];
  const ZH = [[.03, .24], [.35, .57], [.70, .90]], ZL = [[.10, .22], [.34, .46], [.58, .70], [.82, .94]], tin = t => t < 4 ? 0 : t < 8 ? 1 : t < 12.5 ? 2 : 3;
  const D = {
    dumplings: { place: B, go: 'Fold the dumplings', x: at.board, y: 1.0, z: BZ + .06, r: .38,
      label: s => s.k > 4 ? 'Done' : `Fold (${s.k}/5)`, bar: s => s.k > 4 ? null : [s.v, ...foldZ(s)], init: s => { s.v = -.10; sfx.knife(); },
      act(s) { if (s.k > 4) return; mark(s, hit(s.v, foldZ(s)), .2, at.board - .06 + s.k * .03, 1.03, BZ + .08); s.k++; s.sq = 1; sfx.fold(); },
      step(s, dt) { if (s.k < 5) { s.v += dt / FOLD; if (s.v > foldAt(s.k) + foldW() * 1.5) { s.q += .03; s.k++; s.sq = .6; } } else if ((s.w = (s.w || 0) + dt) > .35) return finish(s, 1); s.sq = Math.max(0, (s.sq || 0) - dt * 6); const m = show(s, 'a', foldGeo(s.k), at.board, .953, BZ + .08); m.scale.set(1 + s.sq * .08, 1 - s.sq * .16, 1 + s.sq * .08); } },
    mochi: { place: M, go: 'Pound the mochi', x: -2.98, y: 1.08, z: BZ - .02, r: .3,
      label: s => s.k > 4 ? 'One last blow' : s.v ? 'Wait for the hammer' : `Turn it (${s.k}/5)`, bar: s => [lift(s.t), up(), 1],
      act(s) { if (s.v || s.k > 4) return; const h = lift(s.t); s.v = 1; if (h < .2) { toast('Mind your fingers!'); s.sq = 1; sfx.sad(); flash(-2.98, 1.1, BZ, false); s.q -= .06; return; } mark(s, h >= up() ? 1 : .5, .2, -2.98, 1.12, BZ + .04); s.k++; s.tn = 1; sfx.fold(); },
      step(s, dt) { const a = Math.floor(s.t / BLOW), b = Math.floor((s.t + dt) / BLOW); s.t += dt; if (b > a) { s.v = 0; s.sq = 1; sfx.knead(); sfx.pat(); steam(-2.98, 1.12, BZ, 2); if (s.k > 4) return finish(s, 1); } s.sq = Math.max(0, (s.sq || 0) - dt * 4); s.tn = Math.max(0, (s.tn || 0) - dt * 3); const m = show(s, 'a', doughGeo(s.k), -2.98, BY + .090, BZ - .02), o = Math.sin(s.tn * 3.14); m.scale.set(1 + s.sq * .13, (1 - s.sq * .3) * .9, 1 + s.sq * .13); m.rotation.set(o * .7, s.k * 1.26 - s.tn * 1.26, 0); m.position.y = BY + .090 + o * .05; } },
    tamago: { place: PAN, go: 'Pour the first layer', x: 0, y: 1.02, z: BZ, r: .4,
      label: s => s.k > 4 ? 'Done' : s.k % 2 ? 'Pour the next layer' : `Roll it up (${s.k / 2 + 1}/3)`, bar: s => s.k % 2 ? null : [s.t / LAYER, ...sp('tamago', 1.8 / LAYER, 3.4 / LAYER)], init: () => { sfx.whisk(); sfx.sizzle(1); },
      act(s) { if (s.ro > 0 || s.k > 4) return; if (s.k % 2) { s.k++; s.t = 0; sfx.pour(); sfx.sizzle(1); } else if (s.t > .7) { mark(s, hit(s.t / LAYER, sp('tamago', 1.8 / LAYER, 3.4 / LAYER)), 1 / 3, 0, 1.06, BZ); s.k++; s.t = 0; s.ro = 1; sfx.sizzle(.8); sfx.fold(); } },
      step(s, dt) { s.t += dt; s.ro = Math.max(0, (s.ro || 0) - dt * 2.2); show(s, 'pan', eggPan(), 0, 1.006, BZ); const odd = s.k % 2, n = s.k >> 1, flat = !odd || s.ro > 0, L0 = show(s, 'a', flat ? eggLayer() : null, 0, 1.0155, BZ), u = odd ? s.ro : clamp(.25 + s.t * 1.6); if (flat) { L0.scale.set(odd ? 1 : u, 1, u); L0.position.set(0, 1.0155 + (!odd && s.t > LAYER * .82 ? Math.sin(s.t * 30) * .0012 : 0), BZ + (odd ? (1 - u) * .12 : 0)); } const k = n + odd, R0 = show(s, 'r', k ? eggRoll(k) : null, 0, 1.016, BZ); if (k) { R0.position.set(0, 1.016 + (s.ro > 0 ? .012 : 0), BZ + (odd ? .09 - s.ro * .20 : .09)); R0.rotation.x = odd ? -s.ro * 5 : 0; } if (rnd() < dt * 5) steam(rnd() * .2 - .1, 1.06, BZ); if (s.k > 4 && s.ro <= 0 && s.t > .55) finish(s, 1); } },
    noodles: { place: POT, go: 'Pull the noodles', x: at.pot, y: 1.2, z: BZ + .16, r: .4, hold: s => s.k < 3,
      label: s => s.k > 2 ? s.t < 1 ? 'Into the pot' : 'Lift the noodles' : s.h ? 'Let go in the green' : `Hold to pull (${s.k}/3)`, bar: s => s.k > 2 ? [s.t / BOIL, ...sp('noodles', 2.5 / BOIL, 3.9 / BOIL)] : [s.v, ...sp('noodles', .62, .84)], init: s => { s.v = 0; sfx.knead(); },
      act(s) { if (s.k < 3) { if (!s.h) { s.h = 1; s.v = 0; sfx.fold(); } } else if (s.t > 1) { mark(s, hit(s.t / BOIL, sp('noodles', 2.5 / BOIL, 3.9 / BOIL)), .4, at.pot, 1.3, BZ); sfx.splash(); finish(s, bowls(E()) - 2); } },
      free(s) { s.h = 0; if (s.v < .12) return; mark(s, hit(s.v, sp('noodles', .62, .84)), .2, at.pot, 1.32, BZ + .3); D.noodles.next(s); }, next(s) { s.k++; s.v = 0; s.ro = 1; s.t = 0; sfx.knead(); if (s.k > 2) sfx.splash(); },
      step(s, dt) { if (s.h && (s.v += dt / 1.5) > 1.04) { s.h = 0; s.q += .03; toast('Snap. A bit too far'); sfx.crack(); D.noodles.next(s); G.bump('x' + POT); } if (s.k > 2) s.t = Math.min(14, s.t + dt); s.ro = Math.max(0, (s.ro || 0) - dt * 3); const drop = s.k > 2 ? clamp(s.t / .55) : 0, m = show(s, 'a', s.k < 3 ? pullGeo(s.k) : drop < 1 ? pullGeo(3) : null, at.pot, 1.36, BZ + .33); if (m?.visible) { m.scale.set(.22 + clamp(s.v) * 1.05, 1.35 - clamp(s.v) * 1.1 + s.ro * .5, 1); m.position.set(at.pot, 1.36 - drop * .18, BZ + .33 - drop * .33); } water(s, drop); } },
    hotpot: { place: POT, go: 'Heat the pot', x: at.pot, y: 1.2, z: BZ, r: .3,
      label: s => s.k === 7 ? 'Almost there' : 'Warming up. What takes longest goes in first', bar: s => [s.t / HEAT, 0, 0], init: () => sfx.splash(), act() {},
      more(s, add) { HOT.forEach(([k, x], i) => { if (!(s.k & 1 << i)) add(x, .99, PROP.hotpot[2], .075, `Add the ${k}`, () => { mark(s, hit(s.t / HEAT, sp('hotpot', ...ZH[i])), 1 / 3, x, 1.03, PROP.hotpot[2]); s.k |= 1 << i; s.st = 1; G.drop?.(x, .99, PROP.hotpot[2]); sfx.knife(); sfx.splash(); }, { bar: () => [s.t / HEAT, ...sp('hotpot', ...ZH[i])] }); }); },
      step(s, dt) { if (s.k < 7) s.t = Math.min(HEAT, s.t + dt); else if ((s.w = (s.w || 0) + dt) > 1.4) return finish(s, bowls(E())); water(s, 1); for (let i = 0; i < 3; i++) bob(s, HOT[i][0], s.k & 1 << i); } },
    lampsoup: { place: POT, go: 'Start the lamplighter\'s soup', x: at.pot, y: 1.2, z: BZ, r: .3,
      label: s => s.k > 3 ? 'Leave it be. It knows the way' : 'No hurry. Everything in its own time', bar: s => [s.t / WARM, 0, 0], init: () => sfx.splash(), act() {},
      more(s, add) { if (s.k > 3) return; const [x, y, z] = PROP.lampsoup, i = s.k; add(x - .13 + i * .087, y + .02, z, .13, LAMP[i][1], () => { mark(s, hit(s.t / WARM, sp('lampsoup', ...ZL[i])), .25, at.pot, 1.3, BZ); s.k++; s.st = 1; G.drop?.(x - .13 + i * .087, y + .02, z); sfx.splash(); G.audio.note([0, 2, 4, 7][i]); }, { bar: () => [s.t / WARM, ...sp('lampsoup', ...ZL[i])] }); },
      step(s, dt) { if (s.k < 4) s.t = Math.min(WARM, s.t + dt); else { if (!s.w) sparks.burst(at.pot, 1.3, BZ, 0xffc060, 26, .7, 1.8, .05, -.5); if ((s.w = (s.w || 0) + dt) > 2.2) return finish(s, bowls(E())); } water(s, 1); for (let i = 0; i < 4; i++) bob(s, LAMP[i][0], s.k > i); if (s.k > 3 && rnd() < dt * 9) sparks.burst(at.pot + rnd() * .2 - .1, 1.26, BZ, 0xffb050, 1, .12, 1.6, .03, -.5); } },
    broth: { place: POT, go: 'Wake the pepper', x: at.pot, y: 1.2, z: BZ, r: .36,
      label: s => `Stir it down (${Math.min(99, Math.round((s.g || 0) / 7 * 100))}%)`, bar: s => [s.v, ...sp('broth', .44, .74)], init: s => { s.v = .3; s.g = 0; sfx.splash(); },
      act(s) { s.v = Math.max(.04, s.v - .25); s.st = 1; sfx.pour(); },
      step(s, dt) { s.t += dt; s.g = s.g || 0; const [a, b] = sp('broth', .44, .74), ok = s.v > a && s.v < b; s.v += (.17 + .09 * Math.sin(s.t * 1.7) + s.g * .008) * dt; if (s.t > .8) { s.g += dt * (ok ? 1 : .3); s.q += ok ? dt / 7 : 0; } if (s.v > 1) { s.v = .5; s.q -= .15; sfx.steam(); sfx.scorch(); toast('It boiled over!'); for (let i = 0; i < 8; i++) steam(at.pot + rnd() * .4 - .2, 1.25, BZ, 2); } const m = water(s, 1); m.rotation.y += dt * (s.st * 5 + .2); m.position.y += clamp(s.v - .3) * .035; if (rnd() < dt * s.v * 9) steam(at.pot + rnd() * .3 - .15, 1.22, BZ + rnd() * .2 - .1); if (s.v > .8 && rnd() < dt * 8) sparks.burst(at.pot + rnd() * .3 - .15, 1.24, BZ, 0x8fe0ff, 1, .3, .8, .035, -.3); if (s.g >= 7) finish(s, bowls(E()) - 2); } },
    buns: { place: STEAM, go: 'Steam the buns', x: 3.1, y: 1.14, z: BZ, r: .28,
      label: s => s.t < 1.6 ? 'Lid on' : 'Lift the lid when the steam is thick', bar: s => medal(E(), 'buns') ? [s.t / BUN, ...sp('buns', 7 / BUN, 9.4 / BUN)] : null, init: () => sfx.pat(),
      act(s) { if (s.t < 1.6) return; mark(s, hit(s.t / BUN, sp('buns', 7 / BUN, 9.4 / BUN)), 1, 3.1, 1.25, BZ); sfx.steam(); for (let i = 0; i < 12; i++) steam(3.1 + rnd() * .3 - .15, 1.2, BZ, 1); finish(s, 2); },
      step(s, dt, t) { s.t += dt; show(s, 'a', bunRaw(), 3.1, BY + .20, BZ); const ripe = s.t > 7 && s.t < 9.8, l = show(s, 'l', steamLid(), ...LID); if (s.t > 7 && !s.w) { s.w = 1; sfx.whistle(); } l.position.y = LID[1] + (ripe ? Math.abs(Math.sin(t * 23)) * .012 : 0); l.rotation.z = ripe ? Math.sin(t * 31) * .03 : 0; const rate = s.t < 3 ? .8 : s.t < 7 ? 1 + (s.t - 3) * 2 : ripe ? 34 : 7; if (rnd() < dt * rate) steam(3.1 + (rnd() < .5 ? -.18 : .18), 1.2, BZ, ripe ? 2 : 1); } },
    honeycake: { place: OVN, go: 'Slide the cake in', x: 6.52, y: 1.0, z: BZ + .34, r: .4, hold: s => s.k === 1,
      label: s => s.k ? s.h ? 'Let go when it looks right' : 'Hold to pour the honey' : s.t < 2 ? 'Baking' : 'Take it out', bar: s => s.k ? [s.v, ...sp('honeycake', .60, .82)] : [s.t / BAKE, ...sp('honeycake', 8 / BAKE, 11 / BAKE)], init: () => { sfx.sizzle(1.2); sfx.pat(); },
      act(s) { if (s.k) { s.h = 1; return; } if (s.t < 2) return; mark(s, hit(s.t / BAKE, sp('honeycake', 8 / BAKE, 11 / BAKE)), .6, 6.52, 1.05, BZ + .3); s.k = 1; s.v = 0; sfx.crunch(); },
      free(s) { s.h = 0; if (s.v < .2) return; mark(s, hit(s.v, sp('honeycake', .60, .82)), .4, 6.52, 1.0, BZ + .44); finish(s, 4); },
      step(s, dt) { if (!s.k) { if (s.t < 12.5 && s.t + dt >= 12.5) sfx.scorch(); s.t += dt; if (rnd() < dt * 1.5) sfx.sizzle(.12); } else if (s.h) { s.v += dt * .30; if (rnd() < dt * 5) sfx.drop(); if (s.v > 1.03) return D.honeycake.free(s); } const c = tin(s.t), m = show(s, 'a', cakeTin(c), 6.52, .90, BZ); m.position.set(6.52, s.k ? .872 : .905, BZ + (s.k ? .43 : .10)); const h = show(s, 'h', s.k && s.v > .02 ? honeyTop() : null, 6.52, .95, BZ + .43); if (h?.visible) { const w = .03 + Math.sqrt(clamp(s.v)) * .092; h.scale.set(w, .6 + s.v * 1.5, w); h.position.y = .918 + c * .020; } show(s, 'j', s.h ? honeyLine() : null, 6.52, .93, BZ + .43); } },
    skewers: { place: FIRE, go: 'Grill skewers', y: 1.07, z: BZ, r: .2,
      label: s => s.k < 3 ? `Turn them (${s.k}/3)` : 'Lift them onto a plate', bar: s => [s.t / 5.6, ...sp('skewers', 1.9 / 5.6, 3.5 / 5.6)], init: () => sfx.sizzle(1.4),
      act(s) { if (s.t < .5) return; mark(s, hit(s.t / 5.6, sp('skewers', 1.9 / 5.6, 3.5 / 5.6)), .25, s.x, 1.1, BZ); if (s.k < 3) { s.k++; s.t = 0; s.f = 1; sfx.sizzle(1.1); } else { sfx.crunch(); finish(s, 1); } },
      step(s, dt) { s.t += dt; s.f = Math.max(0, (s.f || 0) - dt * 3); const c = s.t > 6 ? 1.4 : s.k > 2 ? 1 : s.k > 0 ? .5 : 0, m = show(s, 'a', stickRaw(c), s.x, 1.052, BZ); m.rotation.set((s.k - s.f) * 3.142, 1.45, 0, 'YXZ'); m.position.y = 1.052 + Math.sin(s.f * 3.14) * .10 + (s.k % 2 ? .036 : 0); if (rnd() < dt * 5) steam(s.x, 1.1, BZ); if (rnd() < dt * 2) { sfx.sizzle(.3); sparks.burst(s.x, 1.04, BZ, 0xff8030, 3, .5, .4, .03, 1); } } },
  };
  /* the soup in the pot; a bigger pot holds it a little higher */
  const water = (s, k) => { const b = big(), m = show(s, 'w', potTop(s.id), at.pot, 1.145, BZ); m.scale.set(b ? 1.15 : 1, 1, b ? 1.15 : 1); m.position.y = (b ? 1.165 : 1.145) + Math.sin(performance.now() * .005) * .002; if (rnd() < k * .16) steam(at.pot, 1.22, BZ); if (s.k !== DONE && rnd() < k * .02) sfx.bubble(s.id === 'broth' ? .5 + clamp(s.v) * .6 : .7);
    /* the ladle leans on the rim and goes round when somebody stirs; noodles are fished for with long sticks */
    if (s.id !== 'noodles' || s.k > 2) { const n = s.id === 'noodles', u = show(s, 'u', n ? sticks() : ladle(), at.pot, 1.16, BZ), a = .7 + (s.la || 0), o = s.st || 0, r = .055 + .035 * (1 - o); u.position.set(at.pot + Math.cos(a) * r, (b ? 1.175 : 1.155) + (n ? Math.abs(Math.sin((s.la || 0) * 2)) * .03 : 0), BZ + Math.sin(a) * r); u.rotation.set(Math.sin(a) * .12 * o, -.75 - Math.sin(a) * .3 * o, Math.cos(a) * .10 * o); } return m; };
  const bob = (s, k, on) => { const m = show(s, k, on ? floats(k) : null, at.pot, 1.15, BZ); if (m?.visible) m.position.y = (big() ? 1.170 : 1.150) + Math.sin(performance.now() * .003 + k.length) * .002; };
  /* where a finished dish waits to be taken */
  const REST = [[at.board, .952, BZ + .08], [-2.98, 1.085, BZ], [at.pot, 1.18, BZ], [0, 1.008, BZ], [3.1, BY + .200, BZ], [6.52, .872, BZ + .44], [at.grill - .21, 1.06, BZ], [at.grill + .21, 1.06, BZ]];
  function finish(s, n) { const i = N.indexOf(s); if (i < 0) return; s.k = DONE; s.q = clamp(s.q); s.n = n + (i === POT && medal(E(), s.id) > 1 ? 2 : 0); s.h = 0; s.t = 0; rest(s, i); if (i !== STEAM) sfx.plate(); G.bump('x' + i); }
  function rest(s, i) { wipe(s); if (i === POT) { water(s, 0); if (s.id === 'hotpot') for (const [k] of HOT) bob(s, k, 1); if (s.id === 'lampsoup') for (const [k] of LAMP) bob(s, k, 1); return; } show(s, 'p', plateGeo(s.id), ...REST[i]); }
  const free = i => !N[i] && G.idle(i), spotOf = id => { const p = D[id].place; return p === FIRE && !free(FIRE) && free(FIRE + 1) ? FIRE + 1 : p; };
  function start(id) { const i = spotOf(id); if (!free(i)) return toast('Something is cooking there already'); if (!G.need(id)) return G.short(id); G.use(id); const s = N[i] = { id, k: 0, t: 0, q: 0, n: 0, v: 0, m: {}, x: REST[i][0] }; D[id].init?.(s); G.start?.(id); }
  /* everything there is to press at the moment. on: tonight's board */
  function points(add, on) {
    for (const id in D) if (on.includes(id)) { const [x, y, z, r] = PROP[id]; if (free(spotOf(id))) add(x, y, z, r, G.need(id) ? D[id].go : `Not enough for ${DISHES[id].n.toLowerCase()}`, () => start(id)); }
    for (let i = 0; i < PLACES; i++) { const s = N[i]; if (!s) continue; const d = D[s.id], x = i >= FIRE ? s.x : d.x;
      if (s.k === DONE) { const what = DISHES[s.id].n.toLowerCase().replace(/^the /, ''); add(x, d.y, d.z, d.r, G.held ? 'Your hands are full' : s.n > 1 ? `Take the ${what} (${s.n} left)` : `Take the ${what}`, () => { if (G.held) return; if (i === POT) sfx.pour(); G.take(s.id, s.q, i !== POT && i !== OVN); if (--s.n < 1) { wipe(s); N[i] = null; } }); continue; }
      add(x, d.y, d.z, d.r, d.label(s), () => d.act(s), { hold: d.hold?.(s), bar: () => d.bar(s) }); d.more?.(s, add); }
  }
  let mal = null;
  function step(dt, t) {
    for (let i = 0; i < PLACES; i++) { const s = N[i]; if (!s) continue; if (i === POT) { s.st = Math.max(0, (s.st || 0) - dt * .9); s.la = (s.la || 0) + dt * (s.st * 7.5 + (s.k !== DONE && s.id === 'noodles' ? .8 : 0)); } if (s.k !== DONE) D[s.id].step(s, dt, t); else if (i === STEAM && rnd() < dt * 3) steam(3.1, 1.2, BZ); else if (i === POT && rnd() < dt * 6) steam(at.pot, 1.22, BZ); }
    /* the hammer rests half way up */
    const s = N[M]; if (s || G.board().includes('mochi')) { if (!mal) mal = mesh(mallet(), ...PIN); if (mal.parent !== props) props.add(mal); mal.visible = true; mal.rotation.x = -(s && s.k !== DONE ? lift(s.t) : .8) * .95 + .02; } else if (mal) mal.visible = false;
  }
  function reset() { for (const s of N) if (s) wipe(s); N.fill(null); }
  /* how far along the food in the pan and over the fire is, for the sound of it: 0 raw, 1 just right, more is burning; -1 nothing there */
  const heat = () => { let d = -1; for (const s of N) if (s && s.k !== DONE && (s.id === 'skewers' || s.id === 'tamago' && !(s.k % 2))) d = Math.max(d, G.along(s.t, 1.8, 3.4)); return d; };
  /* letting go of the button */
  function release() { for (let i = 0; i < PLACES; i++) { const s = N[i]; if (s?.h) { D[s.id].free(s); G.bump('x' + i); } } }
  /* ---- the same kitchen, seen by friends ---- */
  const tell = i => { const s = N[i]; return s ? [1 + DK.indexOf(s.id), s.k, r2(s.t), r2(s.q), s.n, r2(s.id === 'broth' && s.k !== DONE ? clamp(s.v, 0, .99) + Math.round((s.g || 0) * 10) : s.v)] : [0]; };
  const sig = i => { const s = N[i]; return s ? `${s.id},${s.k},${s.n},${s.id === 'broth' && s.k !== DONE ? r2(s.v) : ''}` : ''; };
  const nn = (x, a, b) => typeof x === 'number' && isFinite(x) ? clamp(x, a, b) : a;
  function heard(a, i) {
    const id = DK[(nn(a[0], 0, 99) | 0) - 1], d = id && Object.hasOwn(D, id) && D[id]; if (!d || (d.place === FIRE ? i < FIRE : d.place !== i)) { if (N[i]) wipe(N[i]); N[i] = null; return; }
    let s = N[i]; const k = nn(a[1], 0, DONE) | 0; if (!s || s.id !== id) { if (s) wipe(s); s = N[i] = { id, m: {}, x: REST[i][0], n: 0, k: -1 }; }
    if (s.k !== k) { s.sq = 1; s.w = 0; if (k === DONE || s.k === DONE) wipe(s); } s.k = k; s.t = nn(a[2], 0, 99); s.q = nn(a[3], 0, 1); s.n = nn(a[4], 0, 12) | 0; const v = nn(a[5], -1, 200); if (id === 'broth') { s.g = Math.floor(v) / 10; s.v = v % 1; } else s.v = v; if (k === DONE) rest(s, i);
  }
  return { N, D, points, step, heat, reset, release, tell, sig, heard, start, busy: i => !!N[i], has: id => N.some(s => s?.id === id && (s.k !== DONE || s.n > 0)) };
}

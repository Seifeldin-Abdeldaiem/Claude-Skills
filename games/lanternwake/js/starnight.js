/* A star evening: one announced guest, one wish, a few words, and a star that is hung over the counter while everyone watches.
   Only the game that runs the floor plays it. Friends see the guest and then the new star. */
import { STARS, COURSE, DISHES, due } from './cookery.js';
import { beast } from './chars.js';
import { STARX, STARY, STARZ } from './kitchenware.js';

/* the three who come from away: a bear who runs the ferry, a silver fox who writes, and a very old cook */
const AWAY = [['bear', { robe: 0x24365e, pat: 'plain', sash: 0xb5402c, coat: 0x1e2c50, coatTrim: 0xe8b84a, hat: 'cap', build: 'broad', wide: 1.12, brow: 0x2a1a14, browR: .016, mouth: 'smirk', noBow: true, seed: 61 }], ['fox', { robe: 0x6a3f8c, pat: 'star', sash: 0xf0c860, fur: 0xdfe3ec, fur2: 0xffffff, fur3: 0x5a5672, long: true, build: 'soft', face: 'monocle', cape: 0x3a2458, capePat: 'star', iris: 0x7a4ab0, lash: true, seed: 62 }], ['tanuki', { robe: 0xe9e2d2, pat: 'plain', sash: 0x2c2a34, apron: 0xf7f1e2, fur: 0x9a938c, fur2: 0xefe9de, fur3: 0x4a4644, age: 'old', build: 'broad', brow: 0xf4efe6, browR: .022, browT: -.2, scarf: 0x35587a, noBow: true, seed: 63 }]], made = [];
export const awayGeo = i => made[i] ??= beast(...AWAY[i] || AWAY[0]);
const NTH = ['first', 'second', 'third', 'fourth', 'fifth'], KIND = ['small', 'warm', 'sweet'], ENOUGH = .6;
export function initStarNight(G) {
  const { sfx, sparks, banner, toast, audio, bubble, ringOf } = G; let plan = null, show = null;
  const say = (g, l) => { g.lines = l.slice(); g.lt = 0; };
  /* the doors open: is anybody expected? */
  function begin() { const s = due(G.E); plan = s ? { s, i: G.E.stars, wait: 16, left: s.many || 1, got: 0, sum: 0, over: false } : null; show = null; return s; }
  const end = () => { const p = plan; plan = null; show = null; return p; };
  const here = () => G.guests.filter(g => g.star);
  /* who is sent next, and when. Called while the doors are open; true when it has filled the next place at the door itself */
  function send(dt) {
    const p = plan; if (!p || p.over || show) return false; if ((p.wait -= dt) > 0) return false; if (p.left < 1) return false;
    const V = G.people.V, used = q => G.guests.some(g => g.v === q), v = p.s.from === 'all' ? V.filter(q => q.id !== 'aoi' && !used(q)).sort((a, b) => (G.met(b.id) ? 1 : 0) - (G.met(a.id) ? 1 : 0))[0] : typeof p.s.from === 'string' ? G.people.by[p.s.from] : null;
    const g = G.arrive({ v, away: v ? -1 : p.s.from, want: p.s.dish || 'onigiri' }); if (!g) { p.wait = 2; return false; }
    g.star = p.s; g.course = 0; p.left--; p.wait = p.s.many ? 4.5 : 0; if (p.s.many ? !p.met : true) { p.met = true; banner(p.s.many ? 'The whole street is here' : `${p.s.who} is here`); sfx.shrine(); if (p.s.many) say(g, p.s.hello); } if (!p.s.many) say(g, p.s.hello); return true;
  }
  /* a line at a time over the guest's head, then the ring with the wish */
  const LINE = 2.7; function talk(g, dt) { if (!g.lines) return false; if ((g.lt -= dt) <= 0) { const l = g.lines.shift(); if (l === undefined) { g.lines = null; return false; } bubble(g, `<span>${l}</span>`, 'talk'); audio.chirp?.(.8 + (g.id % 5) * .12); g.lt = LINE; } return true; }
  const wish = g => g.star.riddle ? '<span class="wish">Something yellow, rolled up like a letter</span>' : g.star.courses ? `<span class="wish">Something ${KIND[g.course]}</span>` : ringOf(g.want);
  const patience = g => g.star.quick || (g.star.many ? 120 : 150);
  const label = (g, held) => { const n = g.star.many ? g.v?.f.n || 'your neighbour' : g.star.who; return held ? `Give ${n} the ${DISHES[held].n.toLowerCase()}` : g.star.riddle ? `${n} remembers something yellow, rolled up like a letter` : g.star.courses ? `${n} would like something ${KIND[g.course]}` : `${n} is waiting for ${DISHES[g.want].n.toLowerCase()}`; };
  const fits = (g, id) => g.star.courses ? COURSE[KIND[g.course]].includes(id) : id === g.want;
  /* a plate that was not the wish comes back into your hands */
  function wrong(g) { g.pat -= 8; bubble(g, `<span>${g.star.riddle ? ['Lovely. But no.', 'Rounder than I remember. No.', 'It was yellow, dear.'][Math.random() * 3 | 0] : g.star.courses ? `I said ${KIND[g.course]}.` : 'Kind of you. But I came for something else.'}</span>`, 'talk'); g.say = 2.4; sfx.sad(); }
  function served(g, q) { const p = plan; if (!p || p.over) return; p.sum += q; if (q >= ENOUGH) p.got++; else if (p.s.many) p.left++; }
  /* the plate is empty. True if the guest stays */
  function ate(g) {
    const p = plan, s = g.star; if (!p || p.over) return false;
    if (s.courses && g.course < 2) { g.course++; g.st = 'wait'; g.pat = g.max; g.want = COURSE[KIND[g.course]].find(id => G.E.menu.includes(id)) || g.want; return true; }
    const enough = s.courses ? p.got >= 2 && p.sum / 3 >= ENOUGH : s.many ? p.got >= s.many : p.got > 0;
    if (s.many && !enough) { g.st = 'stay'; return true; }
    if (enough) { win(g); return true; } lose(g); return false;
  }
  function lose(g) { const p = plan; if (!p || p.over) return; p.over = true; p.lost = true; toast(`${p.s.who === 'The whole street' ? 'Your neighbours' : p.s.who}: “${p.s.no[0]}”`); for (const o of here()) if (o !== g && o.st !== 'out') G.leave(o, true); }
  /* somebody expected gave up waiting. One of many is replaced by the next while there is time */
  function gone() { const p = plan; if (!p || p.over) return; if (p.s.many) p.left++; else lose(null); }
  /* last orders: whoever has not come by now is not coming */
  const close = () => { const p = plan; if (p && !p.over && !here().some(g => ['in', 'sit', 'wait', 'eat'].includes(g.st))) lose(null); };
  /* ---- the small scene ---- */
  function win(g) { const p = plan; p.over = true; g.st = 'stay'; g.t = 0; show = { g, t: 0, k: -1, p }; G.quiet(true); audio.lullaby?.({ voice: 'flute', v: .10 }); }
  const T0 = .8, HANG = 1.5;
  function step(dt) {
    if (!show) return; const { g, p } = show, L = p.s.yes, was = show.t; show.t += dt; const k = Math.floor((show.t - T0) / LINE);
    if (k !== show.k && k >= 0 && k < L.length) { show.k = k; bubble(g, `<span>${L[k]}</span>`, 'talk'); audio.chirp?.(.9); }
    const at = T0 + L.length * LINE - .6, end = at + HANG; if (show.t > at && show.t < end) { const u = (show.t - at) / HANG, e = u * u * (3 - 2 * u), x = g.x + (STARX(p.i) - g.x) * e, z = g.z + (STARZ - g.z) * e, y = 1.3 + (STARY - 1.3) * e + Math.sin(u * 3.14) * .5; for (let i = 0; i < 3; i++) sparks.burst(x, y, z, i ? 0xffd070 : 0xfff2c0, 2, .25, .9, .05, .4); }
    if (was <= at && show.t > at) { bubble(g, '<span>...</span>', 'talk'); g.b?.remove(); g.b = null; sfx.swing(); }
    if (was <= end && show.t > end) { G.star(); sparks.burst(STARX(p.i), STARY, STARZ + .1, 0xffd878, 60, 2.2, 1.4, .07, .8); sfx.shrine(); audio.chime?.(); banner(`Your ${NTH[p.i]} star`); }
    if (show.t > end + 3.2) { const h = here(); show = null; G.quiet(false); for (const o of h) if (o.st !== 'out') G.leave(o, true); }
  }
  /* where everyone looks: the guest, then the star on its way up */
  const look = v => { const { g, t, p } = show, at = T0 + p.s.yes.length * LINE - .6, e = Math.max(0, Math.min(1, (t - at) / HANG)); const h = 1.02 + (g.s?.up || 0); return v.set(g.x + (STARX(p.i) - g.x) * e, h + (STARY - h) * e, g.z + (STARZ - g.z) * e); };
  const at = () => { const { g, t, p } = show; return { g, up: Math.max(0, Math.min(1, (t - T0 - p.s.yes.length * LINE + .6) / HANG)) }; };
  return { at, tonight: () => { const s = plan && !plan.over && plan.s.short; return s ? s[0].toUpperCase() + s.slice(1) + '.' : ''; }, begin, end, send, talk, wish, label, fits, wrong, served, ate, gone, close, step, look, patience, get plan() { return plan; }, get on() { return !!show; }, get show() { return show; }, skip() { if (show && show.t > .5) { const at = T0 + show.p.s.yes.length * LINE - .6; if (show.t < at - .1) show.t = Math.min(at - .05, T0 + LINE * (Math.floor((show.t - T0) / LINE) + 1)); } } };
}

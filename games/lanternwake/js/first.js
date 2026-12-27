/* The first minutes of a new world: walk, look, say hello, gather, sell, cook. One thing at a time, done by doing it, and it can be skipped.
   The rest of the interface comes in as it is needed. Worlds from before this existed never see it. */
import { HALL } from './inside.js';
import { hyp } from './mb.js';

const K = (...a) => a.map(k => `<kbd>${k}</kbd>`).join(' ');
export function initFirst(G) {
  const { S, player, world, toast, sfx, save } = G, touch = document.body.classList.contains('touch'), hint = document.createElement('div'); hint.id = 'hint'; hint.className = 'chip'; document.body.append(hint); const body = document.body.classList;
  if (S.intro === undefined) S.intro = G.fresh ? 0 : 9; let x0 = 0, z0 = 0, run = 0, yaw = null, wood0 = 0, shown = -1, wait = 0;
  const stock = () => S.inv.herb + S.inv.rice + S.inv.fish, open = () => [...world.nodes].filter(n => !n.until && (n.type === 'herb' || n.type === 'rice')).reduce((b, n) => { const d = hyp(n.x - player.x, n.z - player.z); return !b || d < b.d ? { n, d } : b; }, null)?.n;
  const guest = () => G.spirits.find(s => s.state === 'wait' && S.inv[s.good]);
  const home = () => player.x > 52 && player.z > 90, hello = `Somebody close by would like to meet you. Walk up to them and ${touch ? 'tap the red button.' : 'press ' + K('E') + '.'}`; let was = false;
  const STEPS = [
    { t: 'Take a walk', d: touch ? 'Slide your left thumb to walk.' : `${K('W', 'A', 'S', 'D')} to walk`, ok: () => { run += hyp(player.x - x0, player.z - z0) < 2 ? hyp(player.x - x0, player.z - z0) : 0; x0 = player.x; z0 = player.z; return run > 5; } },
    { t: 'Look around', d: touch ? 'Slide your right thumb to look around. Pinch to come closer.' : `Drag the mouse, or ${K('Q', 'R')}, to look around`, ok: () => { yaw ??= G.yaw; return Math.abs(G.yaw - yaw) > .7; } },
    /* a new world begins on your own land: the road comes first */
    { get t() { return home() ? 'Into the city' : 'Say hello'; }, get d() { return home() ? 'Take the lane along the shore, round the bay to the harbour. The signposts know the way.' : hello; }, ok: () => !home() && G.people.met() > 0 && !G.people.cur, goal: () => { if (home()) return [44, 91.4, 3]; let b = null, d = 1e9; for (const v of G.people.V) if (!v.hidden) { const e = hyp(v.x - player.x, v.z - player.z); if (e < d) { d = e; b = v; } } return b && [b.x, b.z, 3.2]; } },
    { t: 'Gather something', d: `Herbs and rice sell well. Follow the marker and ${touch ? 'hold the red button.' : 'hold ' + K('E') + '.'}`, ok: () => stock() > 1, goal: () => { const n = open(); return n && [n.x, n.z, 2]; } },
    { t: 'Sell it', d: 'Spirits come to your stall in the square. The bubble shows what each one would like.', ok: () => S.served > 0, goal: () => { const s = guest(); return s ? [s.x, s.z, 3.4] : [G.W.STALLS[0].x, G.W.STALLS[0].z + 1.4, 3.4]; } },
    { t: 'Cook for somebody', get d() { return G.mode !== 'inside' ? 'The long hall north of the square is your kitchen. Go in.' : G.inner.shift ? 'Read the ring over a guest, make that dish at the bench, and carry it over.' : touch ? 'Tap the ledger on the counter and open the doors.' : `Press ${K('F')} to open the doors.`; }, ok: () => (S.trade.cook || 0) > 0 || S.eat.nights > 0, goal: () => [HALL.x, HALL.z, 3.4] },
  ];
  /* somebody who is already far into things does not need this */
  const past = () => S.served > 3 || S.deepest > 0 || S.eat.nights > 0 && S.intro < 5;
  const on = () => S.intro < STEPS.length, early = () => on() && S.intro < 2 && G.mode === 'surface';
  function draw() {
    const e = early(); body.toggle('early', e); hint.classList.toggle('on', e && !G.scene && !G.paused); if (shown === S.intro) return; shown = S.intro; if (!e) return;
    hint.innerHTML = `<b>${STEPS[S.intro].d}</b><button type="button">Skip</button>`; hint.querySelector('button').onclick = skip;
  }
  function next() { S.intro++; run = 0; yaw = null; if (!on()) end(); else { sfx.tile?.(1 + S.intro); wait = .5; } save(); G.hud(); }
  function end() { S.intro = 9; S.coins += 20; sfx.shrine(); G.banner('You know your way about'); toast(touch ? 'The red book holds everything else: map, journal, people' : `${K('Tab')} opens your book: map, journal, people`); }
  function skip() { S.intro = 9; shown = -1; draw(); sfx.close(); save(); G.hud(); toast(touch ? 'How to play is in the red book' : `How to play is in your book, ${K('Tab')}`); }
  document.getElementById('qskip').onclick = e => { e.stopPropagation(); skip(); };
  return {
    update(dt) { if (!on()) { if (shown >= 0) { shown = -1; body.remove('early'); hint.classList.remove('on'); } return; } if (past()) { S.intro = 9; return; } draw(); if (G.paused || (wait -= dt) > 0) return; if (S.intro === 2 && home() !== was) { was = !was; G.hud(); } if (STEPS[S.intro].ok()) next(); },
    quest: () => on() && !early() && (G.mode === 'surface' || (S.intro === 5 && G.mode === 'inside' && G.inner.room.eat)) ? [STEPS[S.intro].t, STEPS[S.intro].d] : null,
    goal: () => on() ? STEPS[S.intro].goal?.() || null : null,
    /* while learning to sell, somebody always asks for what you carry */
    wants: pool => { if (S.intro !== 4) return pool; const p = pool.filter(k => S.inv[k]); return p.length ? p : pool; },
    skip, again() { S.intro = 0; shown = -1; run = 0; x0 = player.x; z0 = player.z; yaw = null; }, get on() { return on(); }, get step() { return S.intro; },
  };
}

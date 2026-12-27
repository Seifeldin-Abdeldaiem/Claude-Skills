/* The first time behind your own counter: make one dish, open the doors, read the ring, serve it. Learned by doing it, one line at a time, and it can be skipped.
   The first guest orders what you have just learned to make, and is in no hurry. */
const K = k => `<kbd>${k}</kbd>`, FIRST = 'onigiri';
export function initApron(G) {
  const { S, inner, toast, sfx, save, hud } = G, touch = document.body.classList.contains('touch'), el = document.createElement('div'), press = touch ? 'the red button' : K('E'); el.id = 'hint'; el.className = 'chip cooktip'; document.body.append(el);
  if (S.apron === undefined) S.apron = S.eat?.nights > 0 || S.trade?.cook > 0 ? 9 : 0;
  const waiting = () => inner.guests.find(g => g.st === 'wait'), has = () => !!inner.heldN || inner.K?.pass.some(Boolean), working = () => (inner.K?.board.st || 0) > 0, at = [-3.6, 1.35, -4.6];
  const STEPS = [
    { d: `This kitchen is yours. Walk up to the counter and ${touch ? 'tap' : 'press'} ${press} to go behind it.`, ok: () => inner.P.z < -2.4, goal: () => [0, 1.35, -2.3] },
    { d: `Make something first. Find the rice board on the left and ${touch ? 'tap' : 'press'} ${press}.`, ok: () => working() || has(), goal: () => at },
    { get d() { return inner.K?.board.st > 3 ? 'That is an onigiri. Pick it up.' : `Now press it three times. ${touch ? 'Tap' : 'Press'} when the mark is in the green: the better your timing, the better they pay.`; }, ok: () => has(), goal: () => at },
    { d: touch ? 'Good. Now let them in: tap the ledger on the counter and open the doors.' : `Good. Now let them in: ${K('F')} opens the doors.`, ok: () => !!inner.shift, goal: () => [3.7, 1.5, -2.3] },
    { d: 'Somebody is coming in. Give them a moment to sit down.', ok: () => !!waiting() },
    { get d() { return inner.P.z < -2.4 ? `The picture over a guest is what they want, and the ring around it is how long they will wait. ${touch ? 'Tap' : 'Press'} ${press} at the counter to go out to them.` : `Walk up to them and ${touch ? 'tap' : 'press'} ${press} to serve it.`; }, ok: () => served > 0 || inner.guests.some(g => g.st === 'eat'), goal: () => { const g = waiting(); return g && [g.x, 1.95 + (g.s.up || 0), g.z]; } },
    { d: 'That is all there is to it: read, cook, carry. The pantry shows what you have left, and the ledger buys more and teaches you new dishes.', ok: () => (rest -= .1) < 0, goal: () => null },
  ];
  let shown = '', served = 0, rest = 9, slow = 0, on = false, patience = 240;
  const here = () => S.apron < STEPS.length && G.mode === 'inside' && inner.room.eat && !inner.own && !inner.boss && !G.net?.partners?.();
  function draw() { const t = STEPS[S.apron]?.d; if (!t) return; if (t === shown) return; shown = t; el.innerHTML = `<b>${t}</b><button type="button">Skip</button>`; el.querySelector('button').onclick = end; }
  function end() { S.apron = 9; el.classList.remove('on'); on = false; save(); hud(); }
  return {
    update(dt) {
      if (S.apron > 8) return; const h = here() && !G.paused && !inner.decor.on && !inner.star.on; if (h !== on) { on = h; el.classList.toggle('on', h); } if (!h || (slow -= dt) > 0) return; slow = .1; if (inner.shift) patience -= .1;
      /* somebody who already knows their way runs ahead: the steps they have done are passed over together */
      let n = 0; while (S.apron < STEPS.length && STEPS[S.apron].ok()) { S.apron++; n++; } if (n) { if (S.apron >= STEPS.length) return end(); sfx.tile?.(2 + S.apron); if (S.apron === STEPS.length - 1) { sfx.shrine(); rest = 9; } save(); } draw();
    },
    /* the first guest wants what you can already make, and waits as long as it takes */
    want: can => S.apron < 6 && !inner.guests.length && can.includes(FIRST) ? FIRST : null, calm: () => S.apron < 6 && patience > 0 && inner.guests.length < 2 && !(inner.shift?.n > 0) && here(), served() { served++; },
    goal: () => on && STEPS[S.apron]?.goal?.() || null, again() { S.apron = 0; shown = ''; served = 0; rest = 9; patience = 240; }, skip: end, get on() { return on; }, get step() { return S.apron; },
  };
}

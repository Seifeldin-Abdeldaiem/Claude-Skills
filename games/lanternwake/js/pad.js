/* A game controller: sticks to walk and look, A uses, X swings, B dashes, Y opens the map, Start the book. In the book the d-pad moves and A presses. */
export function initPad(G) {
  const was = {}; let on = false; const out = { x: 0, y: 0 }, dead = v => Math.abs(v) < .18 ? 0 : v;
  addEventListener('gamepadconnected', () => on = true); addEventListener('gamepaddisconnected', () => { on = !!navigator.getGamepads?.().some(Boolean); G.stick.x = G.stick.y = 0; });
  const send = (k, type) => dispatchEvent(new KeyboardEvent(type, { key: k, bubbles: true }));
  /* a button that behaves like a key */
  const KEYS = { 0: 'e', 2: ' ', 1: 'shift', 3: 'm', 9: 'Escape', 8: 'j', 10: 'c', 11: 'f' }, HALL = { 3: 'f', 11: 'F13' };
  return dt => {
    if (!on) return; const p = [...navigator.getGamepads()].find(Boolean); if (!p) return; const b = i => !!p.buttons[i]?.pressed, book = G.book.on || !G.started, hit = i => { const n = b(i), o = was[i]; was[i] = n; return n && !o; }, [x, y, rx, ry] = p.axes.map(dead);
    if (book) { if (hit(12)) G.book.move(0, -1); if (hit(13)) G.book.move(0, 1); if (hit(14)) G.book.move(-1, 0); if (hit(15)) G.book.move(1, 0); if (hit(0)) document.activeElement?.click?.(); if (G.started && (hit(1) || hit(9))) G.book.close(); return; }
    if (G.talking) { if (hit(12)) send('w', 'keydown'); if (hit(13)) send('s', 'keydown'); if (hit(0)) send('e', 'keydown'); if (hit(1)) send('Escape', 'keydown'); return; }
    if (x || y || out.x || out.y) { G.stick.x = out.x = x; G.stick.y = out.y = y; } if (rx || ry) G.look(rx * dt * 3, ry * dt * 1.8);
    for (const i in KEYS) { const k = G.inside && HALL[i] || KEYS[i], n = b(i); if (n !== !!was[i]) { was[i] = n; send(k, n ? 'keydown' : 'keyup'); } }
    if (hit(4)) G.cycle(-1); if (hit(5)) G.cycle(1); if (hit(6)) G.arm(-1); if (hit(7)) G.arm(1); if (hit(12)) G.zoom(.85); if (hit(13)) G.zoom(1.18);
  };
}

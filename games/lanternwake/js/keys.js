/* One place that makes sense of the keyboard, before anybody else hears it.
   A key is known by where it sits when what it types is no letter from a to z: with another language switched on, or Alt held, W is still the way forward.
   A key that is let go is the key that was pressed, whatever it would type by now; and a Mac does not say when a letter is let go while Cmd is down. */
const down = new Map(), typing = t => /INPUT|TEXTAREA|SELECT/.test(t?.tagName || '') && t.type !== 'range';
const named = (e, k) => { if (e.key !== k) Object.defineProperty(e, 'key', { value: k, configurable: true }); };
addEventListener('keydown', e => { if (typing(e.target)) return; const m = /^Key([A-Z])$/.exec(e.code || ''); if (m && !/^[a-z]$/i.test(e.key)) named(e, m[1].toLowerCase()); if (e.code) down.set(e.code, e.key); }, true);
addEventListener('keyup', e => {
  const k = down.get(e.code); if (k !== undefined) { named(e, k); down.delete(e.code); }
  if (e.key === 'Meta') { const l = [...down]; down.clear(); for (const [code, key] of l) if (!/^(Meta|Shift|Alt|Control)/.test(code)) dispatchEvent(new KeyboardEvent('keyup', { key, code })); }
}, true);
addEventListener('blur', () => down.clear());
/* the page lies in a frame: a press on the picture brings the keyboard back to it */
addEventListener('pointerdown', () => { try { if (!document.hasFocus()) focus(); } catch { /* not allowed here */ } }, true);

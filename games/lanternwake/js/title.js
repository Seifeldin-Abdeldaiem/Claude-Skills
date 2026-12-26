/* The first screen: go on where you left off, begin another world, or choose between the three. */
import { ic } from './icons.js';
import { about } from './pages.js';

const $ = id => document.getElementById(id);
export function initTitle(G) {
  const { S, keep, fresh } = G, w = keep.slots().find(s => s.on).w, more = (id, i, t, f) => { $(id).innerHTML = `${ic(i)}<span>${t}</span>`; $(id).onclick = f; };
  if (!fresh && w) { $('named').style.display = 'none'; $('start').innerHTML = `Continue<small>${(w.name || 'Your world').replace(/[<>&"]/g, '')}. ${about(w)}</small>`; }
  else $('start').textContent = 'Begin';
  const other = keep.slots().filter(s => !s.on), empty = other.find(s => !s.w);
  if (fresh && !other.some(s => s.w)) $('tnew').remove(); else if (fresh) more('tnew', 'home', 'Go back to a world', () => G.worlds()); else more('tnew', 'lantern', 'New world', () => { if (!empty) return G.worlds(); $('tnew').lastChild.textContent = 'Opening'; keep.pick(empty.n); });
  more('tlist', 'map', 'Worlds', () => G.worlds()); if (fresh) $('tlist').remove(); more('tset', 'gear', 'Settings', () => G.settings());
  /* a new world starts at the mirror; in an old one the mirror stands beside the door */
  if (fresh) { $('named').style.display = 'none'; $('tlook').remove(); } else more('tlook', 'look', 'Change your look', () => G.dress(false));
  const said = () => { const s = keep.state(); $('tsaid').textContent = { account: 'Your world is saved with your Claude account.', browser: 'Your world is saved in this browser.', none: 'This browser will not keep your world. Copy the save code under Worlds before you leave.' }[s.where]; };
  said(); const t = setInterval(() => $('intro').classList.contains('on') ? said() : clearInterval(t), 2000);
  if (!matchMedia('(pointer:coarse)').matches) $('start').focus({ preventScroll: true, focusVisible: false });
}

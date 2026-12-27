/* The book: every page that is not the world itself, in one place with ribbons down the side. A shop or a letter is a single sheet of the same paper.
   Whoever opens a page only gives a title and what stands on it; the title decides which ribbon it belongs to. */
import { ic } from './icons.js';

const $ = id => document.getElementById(id);
/* id, picture, name on the ribbon, key, the titles that belong there */
export const TABS = [['bag', 'bag', 'Bag', 'I', /^Bag/], ['journal', 'book', 'Journal', 'J', /^Journal/], ['map', 'map', 'Map', 'M', /^Map/], ['people', 'heart', 'People', 'N', /^People/], ['trades', 'trade', 'Skills', 'T', /^(Trades|Skills)/], ['eggs', 'egg', 'Companions', 'G', /^Eggs/], ['pals', 'pals', 'Friends', 'P', /^Together/], ['save', 'save', 'Worlds', 'L', /^Your worlds/], ['set', 'gear', 'Settings', 'K', /^Settings/], ['look', 'look', 'Wardrobe', 'O', /^Wardrobe/, 1], ['help', 'help', 'How to play', 'H', /^How to play/, 1]];
const HEAD = { eggs: t => t.replace(/^Eggs/, 'Companions'), pals: () => 'Friends' };

export function initBook(G) {
  const { sfx } = G, panel = $('panel'), frame = $('frame'), box = $('panelBox'), rail = $('ptabs'), body = document.body.classList, spots = {}; let tab = null, last = 'bag', down = 0, title = '';
  addEventListener('pointerdown', () => down++, true); for (const k of ['pointerup', 'pointercancel']) addEventListener(k, () => { down = 0; if (panel.style.pointerEvents) setTimeout(() => panel.style.pointerEvents = '', 40); }, true); addEventListener('blur', () => { down = 0; panel.style.pointerEvents = ''; });
  rail.innerHTML = TABS.map(([id, i, n, k, , foot], j) => `${foot && !TABS[j - 1][5] ? '<span class="gap"></span>' : ''}<button id="m_${id}" role="tab" class="${foot ? 'foot' : ''}" title="${n}" aria-label="${n}">${ic(i)}<span>${n}</span></button>`).join(''); for (const [id] of TABS) $('m_' + id).onclick = () => go(id);
  $('close').onclick = () => close();
  panel.addEventListener('pointerdown', e => { if (e.target === panel && G.started && !/found|hatched/.test(title)) close(); });
  const isOn = () => panel.classList.contains('on');

  let since = 0;
  function open(name, html, wire) { since = performance.now();
    const was = isOn() ? title : null, t = G.started ? TABS.find(q => q[4].test(name)) : null, id = t?.[0] || null, same = was === name || (id && id === tab && was !== null);
    if (was === null) { if (down) panel.style.pointerEvents = 'none'; frame.style.animation = ''; } /* the press that opened it is not also a press on it */
    if (was !== null && tab) spots[tab] = box.scrollTop; if (!same) keepMap(false); G.still(); title = name; tab = id; if (id && !t[5]) last = id;
    frame.className = id ? 'book' + (id === 'map' ? ' map' : '') : ''; for (const [q] of TABS) $('m_' + q).setAttribute('aria-selected', q === id);
    $('phead').firstElementChild.innerHTML = HEAD[id]?.(name) || name; box.className = ''; box.innerHTML = html; panel.dataset.t = name; panel.setAttribute('aria-label', name.replace(/<.*/s, '')); panel.classList.add('on'); body.add('reading'); if (!same) { was === null ? sfx.open() : sfx.tick(); box.scrollTop = id && spots[id] || 0; }
    wire?.(); if (!id && box.classList.contains('wide')) frame.classList.add('wide');
    if (!same && !box.contains(document.activeElement)) (id ? $('m_' + id) : box.querySelector('button:not(:disabled)') || $('close')).focus({ preventScroll: true, focusVisible: false });
  }
  function close() { if (!isOn()) return G.closed(false); sfx.close(); if (tab) spots[tab] = box.scrollTop; keepMap(false); panel.dataset.t = ''; panel.classList.remove('on'); panel.style.pointerEvents = ''; body.remove('reading'); tab = null; document.activeElement?.blur?.(); G.closed(true); }
  /* the big map lives in the page while its ribbon is up, and waits outside the book otherwise */
  const map = $('bigmap'); function keepMap(on) { if (on === map.classList.contains('on')) return; map.classList.toggle('on', on); if (on) { box.append(map); G.drawMap(); } else document.body.append(map); }
  const PAGES = { ...G.pages, map: () => { open('Map', '', () => keepMap(true)); } };
  const go = id => { if (id !== tab) PAGES[id](); };
  map.onclick = () => close();
  /* what the letter keys and the red book do: open there, turn to it, or shut the book if it is there already */
  const toggle = id => { if (isOn()) return tab && tab !== id ? go(id) : close(); if (G.free()) PAGES[id](); };
  const menu = () => isOn() ? close() : G.free() && PAGES[last]();
  /* arrows, the d-pad: to the nearest thing that way */
  function move(dx, dy, root = isOn() ? frame : $('intro')) {
    const l = [...root.querySelectorAll('button,input,select,summary,textarea')].filter(b => !b.disabled && b.offsetParent), a = l.includes(document.activeElement) ? document.activeElement : null; if (!a) return l[0]?.focus();
    const r = a.getBoundingClientRect(), cx = r.x + r.width / 2, cy = r.y + r.height / 2; let best = null, bd = 1e9;
    for (const b of l) { if (b === a) continue; const q = b.getBoundingClientRect(), x = Math.max(q.left, Math.min(cx, q.right)) - cx, y = Math.max(q.top, Math.min(cy, q.bottom)) - cy, f = dx ? (q.x + q.width / 2 - cx) * dx : (q.y + q.height / 2 - cy) * dy; if (f <= 2) continue; const s = dx ? Math.abs(y) : Math.abs(x), d = f + s * 3; if (d < bd) { bd = d; best = b; } }
    best?.focus(); best?.scrollIntoView({ block: 'nearest' });
  }
  /* true when the key was for the book */
  function key(e, k) {
    if (!isOn()) return false; const t = TABS.find(q => q[3].toLowerCase() === k), el = document.activeElement, kind = el?.type;
    if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); if (!e.repeat) { if (G.started || e.key === 'Escape') close(); } } else if (k.startsWith('arrow')) { const h = k === 'arrowleft' ? -1 : k === 'arrowright' ? 1 : 0, u = k === 'arrowup' ? -1 : k === 'arrowdown' ? 1 : 0; if (h && kind === 'range' || u && el?.tagName === 'SELECT') return true; e.preventDefault(); move(h, u); } else if (t && !e.repeat && tab) toggle(t[0]); else if (!tab && !e.repeat && /^[wasde]$/.test(k) && G.started && performance.now() - since > 700 && !box.querySelector('button,input,select,textarea')) { e.preventDefault(); close(); }
    return true;
  }
  return { open, close, toggle, menu, key, move, go, get on() { return isOn(); }, get tab() { return tab; } };
}

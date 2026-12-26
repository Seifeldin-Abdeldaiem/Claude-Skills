/* Pages of the book that belong to nobody else: the bag, the people you know, and where your worlds are kept. */
import { ic, I } from './icons.js';
import { WARES, sells } from './wares.js';

const $ = id => document.getElementById(id), esc = t => String(t).replace(/[<>&"]/g, '');
const ago = t => { const s = (Date.now() - t) / 1000; return !t ? 'not yet' : s < 50 ? 'just now' : s < 3600 ? `${Math.round(s / 60)} min ago` : s < 86400 ? `${Math.round(s / 3600)} h ago` : new Date(t).toLocaleDateString(); };
export const about = w => `Day ${w.night}, level ${w.lv}, ${w.coins} coins`;

export function initPages(G) {
  const { S, keep, sfx, COIN } = G; let pick = null;

  function bag() {
    const keys = Object.keys(WARES).filter(k => ['flour', 'eggs', 'persimmon'].includes(k) ? S.inv[k] : !['pepper', 'truffle', 'honey'].includes(k) || S.inv[k] || S.gloam?.seen); pick = keys.includes(pick) ? pick : keys.find(k => S.inv[k]) || 'wood'; const w = WARES[pick], n = S.inv[pick], on = S.bar.indexOf(pick);
    G.open(`Bag <span class="purse">${COIN} ${S.coins}</span>`, `<div class="bagtop"><div><div class="bagrow">${keys.map(k => `<button class="slot ${S.inv[k] ? '' : 'zero'}${k === pick ? ' sel' : ''}" data-k="${k}" aria-label="${WARES[k].n}, ${S.inv[k]}">${I[k]}<span>${S.inv[k]}</span></button>`).join('')}</div><h3>On your bar</h3><div class="quick">${S.bar.map((k, i) => `<button class="slot ${S.inv[k] ? '' : 'zero'}${k === pick ? ' sel' : ''}" data-b="${i}" aria-label="Place ${i + 1}: ${WARES[k].n}">${I[k]}<kbd>${i + 5}</kbd></button>`).join('')}</div><p class="dim">${on < 0 ? `Choose a place to keep ${w.n.toLowerCase()} at hand.` : 'These are at hand while you walk.'}</p></div>
<div class="about">${ic(pick)}<h3>${w.n}</h3><p>${w.d}</p><dl><div><dt>You have</dt><dd>${n}</dd></div><div><dt>Where it comes from</dt><dd>${w.get}</dd></div><div><dt>What it sells for</dt><dd>${sells(pick)}</dd></div></dl>${w.heal ? `<button class="btn" id="eat" ${n && S.hp < G.maxHp() - .5 ? '' : 'disabled'}>${S.hp < G.maxHp() - .5 ? `Eat one, mends ${w.heal}` : 'You are not hurt'}</button>` : ''}</div></div>${G.arms.page()}`, () => {
      const box = $('panelBox'); G.arms.page.wire(box, bag); box.querySelectorAll('[data-k]').forEach(b => b.onclick = () => { pick = b.dataset.k; sfx.tick(); bag(); box.querySelector(`[data-k=${pick}]`).focus({ preventScroll: true, focusVisible: false }); });
      box.querySelectorAll('[data-b]').forEach(b => b.onclick = () => { const i = +b.dataset.b, was = S.bar.indexOf(pick); if (was >= 0) S.bar[was] = S.bar[i]; S.bar[i] = pick; sfx.get(); bag(); G.hud(); });
      if ($('eat')) $('eat').onclick = () => { S.inv[pick]--; S.hp = Math.min(G.maxHp(), S.hp + w.heal); sfx.pick(); bag(); G.hud(); };
    });
  }

  function people() { const acts = G.gestures(); G.open('People', `${acts}${G.folk()}`, () => { const box = $('panelBox'); box.querySelectorAll('[data-e]').forEach(b => b.onclick = () => { G.close(); G.act(b.dataset.e); }); box.querySelectorAll('[data-find]').forEach(b => b.onclick = () => { G.find(b.dataset.find); G.close(); }); }); }

  /* where this world is kept, the other two, and a copy as text */
  function worlds() {
    const w = keep.state(), said = { account: 'It is kept with your Claude account, so it is there on any computer or phone you sign in on.', browser: 'It is kept in this browser only. Copy the save code below to be safe.', none: 'This browser will not keep it. Copy the save code below before you leave.' }[w.where], here = G.started;
    G.open('Your worlds', `${here ? `<p id="wsaid">${said} The game also saves by itself while you play.</p><button class="big" id="wsave">Save now</button><h3>Three worlds</h3>` : ''}${keep.slots().map(({ n, on, w }) => `<div class="row"><div class="i">${ic(w ? 'home' : 'lantern')}</div><div class="m">World ${n}${w?.name ? `, ${esc(w.name)}` : ''}${on && here ? ' <span class="here">You are here</span>' : ''}<small>${w ? `${about(w)}. Saved ${ago(w.at)}` : 'Empty'}</small></div>${on && here ? '<button class="alt" id="reset">Start over</button>' : `<button data-go="${n}">${w ? 'Play' : 'Start new'}</button>`}${w && !(on && here) ? `<button class="alt" data-del="${n}">Erase</button>` : ''}</div>`).join('')}
<details ${w.where === 'account' ? '' : 'open'}><summary>Save code</summary><p class="dim">A copy of this world as text. Keep it anywhere, and paste it here to bring the world back.</p><textarea id="wcode" rows="3" spellcheck="false" aria-label="Save code"></textarea><button id="wcopy">Copy my code</button> <button id="wuse">Load this code</button></details>`, () => {
      if ($('reset')) $('reset').onclick = () => { $('reset').textContent = 'Erase and start over?'; $('reset').onclick = () => keep.wipe(keep.slot); };
      if ($('wsave')) $('wsave').onclick = async () => { $('wsave').textContent = 'Saving'; await keep.save(true); const s = keep.state(); if ($('wsave')) $('wsave').textContent = s.where === 'none' ? 'Could not save here. Copy the code' : 'Saved'; sfx.coin(); };
      $('panelBox').querySelectorAll('[data-go]').forEach(b => b.onclick = () => { b.textContent = 'Opening'; if (+b.dataset.go === keep.slot) { G.close(); G.begin(); } else keep.pick(+b.dataset.go); });
      $('panelBox').querySelectorAll('[data-del]').forEach(b => b.onclick = async () => { if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Erase for good?'; sfx.no?.(); return; } b.disabled = true; await keep.wipe(+b.dataset.del); worlds(); });
      $('wcopy').onclick = async () => { const t = $('wcode'); t.value = keep.code(); t.select(); try { await navigator.clipboard.writeText(t.value); $('wcopy').textContent = 'Copied'; } catch { $('wcopy').textContent = 'Select it and copy'; } };
      $('wuse').onclick = () => { if ($('wuse').dataset.sure) { if (!keep.use($('wcode').value)) { $('wuse').textContent = 'That code does not work'; delete $('wuse').dataset.sure; } } else { $('wuse').dataset.sure = 1; $('wuse').textContent = `Tap again to replace world ${keep.slot}`; } };
    });
  }
  return { bag, people, worlds };
}

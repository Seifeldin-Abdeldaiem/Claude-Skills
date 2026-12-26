/* Trades: you get better at what you spend your time on. Seven of them, five ranks each. */
import { ic } from './icons.js';

export const RANKS = ['Novice', 'Apprentice', 'Adept', 'Expert', 'Master'], AT = [0, 12, 40, 100, 220];
export const TRADES = {
  garden: { n: 'Gardener', i: 'herb', d: 'Pick herbs and harvest rice', b: r => `${r * 12}% chance of one more` },
  wood: { n: 'Woodcutter', i: 'wood', d: 'Chop trees', b: r => `${r * 12}% chance of one more` },
  mine: { n: 'Miner', i: 'pick', d: 'Mine rocks and ember crystals', b: r => `${r * 12}% chance of one more` },
  fish: { n: 'Angler', i: 'fish', d: 'Fish at the blue ripples', b: r => `${r * 12}% chance of one more` },
  sell: { n: 'Merchant', i: 'coin', d: 'Serve spirits at your stalls', b: r => `${r * 5}% better prices` },
  cook: { n: 'Cook', i: 'rice', d: 'Feed guests in your restaurant', b: r => `${r * 4}% more for every dish` },
  hunt: { n: 'Treasure hunter', i: 'chest', d: 'Dig up treasure and open chests', b: r => `${r * 10}% more inside` },
};
export const rank = xp => { let r = 0; while (r < 4 && xp >= AT[r + 1]) r++; return r; };

export function initTrades({ S, toast, banner, sfx, save }) {
  const lv = k => rank(S.trade[k] || 0);
  /* n: how much practice this was. Returns the rank before it */
  function did(k, n = 1, sub) { api.on?.(k, sub); const was = lv(k); S.trade[k] = (S.trade[k] || 0) + n; const r = lv(k); if (r > was) { banner(`${RANKS[r]} ${TRADES[k].n}`); toast(`${ic(TRADES[k].i)} ${TRADES[k].b(r)}`); sfx.level(); save(); } return was; }
  const extra = k => Math.random() < lv(k) * .12 ? 1 : 0;
  const html = () => '<div class="trd">' + Object.entries(TRADES).map(([k, t]) => { const xp = S.trade[k] || 0, r = rank(xp), a = AT[r], b = AT[r + 1]; return `<div class="row"><div class="i">${ic(t.i)}</div><div class="m">${t.n} <span class="dim">${RANKS[r]}</span><small>${r ? t.b(r) : t.d}</small><small class="nx">${b ? `${xp - a}/${b - a} to ${RANKS[r + 1]}: ${t.b(r + 1)}` : 'As good as it gets'}</small><div class="xpbar"><i style="width:${b ? Math.min(100, (xp - a) / (b - a) * 100) : 100}%"></i></div></div></div>`; }).join('') + '</div>';
  const api = { did, extra, lv, html }; return api;
}

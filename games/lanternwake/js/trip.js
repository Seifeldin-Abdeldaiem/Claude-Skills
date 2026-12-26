/* One trip into the Hollow. Besides the coins you pick up, a purse fills as you fight. It grows faster the deeper this trip goes,
   it is yours once you climb out, and the dark keeps it if you fall. So: one more floor, or home? */
import { D } from './decals.js';
import { hyp } from './mb.js';

export function initTrip(G) {
  const { S, sfx } = G; let purse = 0, floors = 0, row = 0, rowT = 0, drunk = null;
  const rate = (n = floors) => .20 + Math.max(0, n - 1) * .15, pc = n => Math.round(rate(n) * 100);
  /* the page was closed in the middle of a trip: nobody fell, so the purse is theirs */
  { const n = Math.max(0, Math.min(99999, S.held | 0)); S.held = 0; if (n) { S.coins += n; setTimeout(() => G.toast(`The purse from last time was still in your coat: ${G.COIN} +${n}`), 4000); } }
  return {
    get purse() { return purse; }, get floors() { return floors; },
    down(fresh) { if (fresh) { purse = 0; floors = 0; } floors++; row = 0; },
    /* quick kills, one after another, are worth a little more each */
    kill(z, coins) { const now = performance.now(); row = now < rowT ? row + 1 : 1; rowT = now + 4500; purse += Math.max(1, Math.round(coins * rate())); if (row >= 3) { const n = Math.min(12, row); purse += n; if (row === 3 || row % 5 === 0) { G.say(G.player.x, 2.6, G.player.z, `${row} in a row`, 'note'); sfx.tile(Math.min(8, row / 2 | 0)); } } S.held = purse; },
    next: () => purse ? `  (purse ${G.COIN} ${purse}, then +${pc(floors + 1)}%)` : '',
    line: () => purse ? `<br>Purse ${G.COIN} <b>${purse}</b>` : '',
    home() { if (purse) { S.coins += purse; const n = purse; setTimeout(() => { G.toast(`You climb out with the purse: ${G.COIN} +${n}`); sfx.coin(); }, 900); } S.purse = Math.max(+S.purse || 0, purse); purse = 0; floors = 0; S.held = 0; },
    lose() { if (purse) G.toast(`The purse is gone, and the ${G.COIN} ${purse} in it`); purse = 0; floors = 0; S.held = 0; },
    /* the spring on every third floor */
    prompt() { const l = G.level, f = l?.font; if (!f || drunk === l.seed || hyp(G.player.x - f.x, G.player.z - f.z) > 2.1) return null; return ['Drink from the spring', () => { drunk = l.seed; const n = Math.round(Math.min(G.maxHp() - S.hp, G.maxHp() * .7)); S.hp += n; if (n > 0) G.say(G.player.x, 2.3, G.player.z, '+' + n, 'heal'); else G.toast('Cold and clear. You were not even thirsty'); sfx.well(); G.decals(D.ring, f.x, .16, f.z, 3, 0x8fe8ff, .7); G.sparks.burst(f.x, 1, f.z, 0x9ff0ff, 40, 2.4, 1.2, .16, -1); f.m.material !== null && (f.m.scale.y = .985); G.hud(); G.save(); }]; },
  };
}

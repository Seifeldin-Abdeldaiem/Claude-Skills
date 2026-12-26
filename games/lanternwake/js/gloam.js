/* The Gloamwood from the player's side: the gate on the island, how dark it gets, picking the three rare ingredients,
   what noise does, and what the wood keeps when you fall. The ground itself is built by cave.js and dressed by wood.js. */
import * as THREE from 'three';
import { surf } from './gfx.js';
import { gateGeo } from './wood.js';
import { RARE, RK } from './rare.js';
import { ic } from './icons.js';
import { D } from './decals.js';
import { hyp } from './mb.js';

/* a level's number says what it is: under 500 a floor of the Hollow, 500 and up the wood, 700 and up the clearing in the middle */
import { lairOf, lairDepth, LAIR0 } from './lairdata.js';
export const kindOf = id => id >= LAIR0 ? null : id >= 700 ? 'heart' : id >= 500 ? 'wood' : null, depthOf = id => id >= LAIR0 ? lairDepth(id) : id >= 700 ? id - 700 : id >= 500 ? id - 500 : id;
export const levelName = id => lairOf(id)?.n || ({ heart: 'The heart of the Gloamwood', wood: 'The Gloamwood' })[kindOf(id)] || `The Hollow, floor ${id}`;

export function initGloam(G) {
  const { S, world, player, sfx, audio, sparks, toast, W } = G, AT = W.WOOD, near = (o, r) => hyp(player.x - o.x, player.z - o.z) < r;
  const Z = S.wood = Object.assign({ trips: 0, got: 0 }, S.wood && typeof S.wood === 'object' ? S.wood : {});
  const gate = new THREE.Mesh(gateGeo(), surf('solid', { nocut: true })); gate.position.set(AT.x, world.groundY(AT.x, AT.z) - .05, AT.z); gate.rotation.y = AT.ry; gate.castShadow = gate.receiveShadow = true; world.scene.add(gate);
  let picked = {}, air = 0, mine = false, dark = 0, called = null;
  const total = () => RK.reduce((n, k) => n + (picked[k] || 0), 0), out = { x: AT.x + Math.sin(AT.ry) * 2.6, z: AT.z + Math.cos(AT.ry) * 2.6 };
  /* friends share a wood: whoever is inside first decides how hard it is */
  const tier = heart => { const p = G.net.live().find(p => p.w[0] === 'c' && kindOf(p.w[1]) === (heart ? 'heart' : 'wood')); return p ? depthOf(p.w[1]) : Math.max(2, Math.min(14, 2 + Math.floor(((S.lv || 1) - 1) / 2))); };
  const go = () => { picked = {}; Z.trips++; G.goDown(500 + tier()); };
  const leave = () => G.goSurface(out.x, out.z);
  const board = () => G.openPanel('A board, nailed to a tree', `<p>It says <b>GO HOME</b> in three different kinds of handwriting. Behind it the lamps stop.</p><p>The dead walk in there, and it gets darker the further you go. But three things grow in the Gloamwood and nowhere else, and people will pay almost anything to taste them:</p>${RK.map(k => `<div class="row"><div class="i">${ic(k)}</div><div class="m"><b>${RARE[k].n[0].toUpperCase() + RARE[k].n.slice(1)}</b><small>${RARE[k].d}</small></div><b>×${RARE[k].mul}</b></div>`).join('')}<p>Put one on a finished dish and the guest pays that many times the price. If you fall in there, the wood takes back half of what you picked.</p><button class="big" id="gin">Go in</button>`, () => document.getElementById('gin').onclick = () => { G.closePanel(); go(); });

  function pick(f) {
    if (f.got) return; f.got = true; const L = G.level, n = { pepper: 3, truffle: 2, honey: 2 }[f.k] + (G.blessed() ? 1 : 0); f.m.visible = f.shaft.visible = false; picked[f.k] = (picked[f.k] || 0) + n; const first = !Z.got; Z.got += n;
    sparks.burst(f.x, .8, f.z, RARE[f.k].c, 34, 2.6, 1.1, .2, 1); G.decals(D.ring, f.x, .16, f.z, 9, RARE[f.k].c, .9); sfx.chop(); G.give(f.k, n); player.em = 'cheer'; player.emT = player.emD = .8;
    if (first) setTimeout(() => toast('Put it on a finished dish, at the spice jars in your kitchen'), 1500);
    /* the snap of a stem carries in a quiet wood */
    let woke = 0; if (!L.slave) for (const z of L.zombies) if (z.state === 'idle' && hyp(z.x - f.x, z.z - f.z) < (f.k === 'honey' ? 16 : 12)) { z.state = 'chase'; z.timer = .3 + Math.random() * .8; woke++; } if (woke) { G.after(.5, () => audio.from(f.x + 6, f.z + 4, () => sfx.groan(1.3), 24)); if (Z.got < 12) toast('Something heard that'); }
  }
  function prompt() {
    const L = G.level; if (!L?.wild) return null;
    const f = L.forage.find(f => !f.got && near(f, 1.7)); if (f) return [ic(f.k) + RARE[f.k].pick, () => pick(f)];
    if (near(L.up, 2)) return ['Go back out through the gate', leave];
    if (L.chest && !L.chest.open && near(L.chest, 2)) return ['Open the chest', () => G.openChest(L.chest)];
    if (near(L.down, 2.2)) { if (L.zombies.some(z => z.t.boss)) return ['The way out is closed', () => {}]; return ['Follow the lights out of the wood', leave]; }
    return null;
  }
  /* half of this trip's ingredients stay behind, never anything you brought home before */
  function lose() { let n = 0; for (const k of RK) { const l = Math.min(S.inv[k], Math.ceil((picked[k] || 0) / 2)); S.inv[k] -= l; n += l; } picked = {}; if (n) toast(`The Gloamwood kept ${n} of the things you picked`); }
  const surface = () => near(AT, 3.1) ? ['Enter the Gloamwood', Z.trips ? go : board] : null;
  function update(dt) {
    const L = G.level; if (L?.wild) { L.gloom(player.x, player.z); const d = Math.min(1, hyp(player.x - L.up.x, player.z - L.up.z) / 34); dark = d; if ((air -= dt) < 0) { air = .4; world.mood.eerie(G.people.cur ? 0 : L.wild === 'heart' ? .16 : .05 + d * .17); mine = true; }
      for (const f of L.forage) if (!f.got) f.shaft.material.opacity = .10 + Math.sin(performance.now() * .0017 + f.x) * .035; return; }
    if ((air -= dt) > 0) return; air = .4; gate.visible = hyp(G.camera.position.x - AT.x, G.camera.position.z - AT.z) < 95; if (G.eerie.amount > 0) { mine = false; return; }
    const d = hyp(player.x - AT.x, player.z - AT.z); if (G.mode === 'surface' && d < 21) { world.mood.eerie(.62, AT.x, AT.z, 17); mine = true; if (d < 13 && called !== G.sky.night) { called = G.sky.night; audio.from(AT.x + 4, AT.z, () => sfx.groan(1.6), 30); } } else if (mine) { mine = false; world.mood.eerie(0); }
  }
  const quest = () => { const L = G.level; if (!L?.wild) return null; const n = L.forage.filter(f => !f.got).length; return ['The Gloamwood', `${n ? 'Look for thin beams of light between the trees: something rare grows there. The honey is deepest in.' : 'You have picked it clean. Time to go home.'}${total() ? `<br>This trip ${RK.filter(k => picked[k]).map(k => `${ic(k)}<b>${picked[k]}</b>`).join(' ')}` : ''}`]; };
  return { prompt, surface, update, lose, quest, tier, out, gate, go, Z, home() { picked = {}; }, get picked() { return picked; }, get dark() { return dark; } };
}

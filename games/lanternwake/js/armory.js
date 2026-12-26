/* Which weapons are yours and which one is in your hand: finding them, choosing one in the book or on the way, and the two that stand somewhere in the world. */
import * as THREE from 'three';
import { MB, L, hyp } from './mb.js';
import { surf } from './gfx.js';
import { I, ic } from './icons.js';
import { ARMS, IDS, armGeo, armed } from './arms.js';

const $ = id => document.getElementById(id);
/* what the smithy makes, and how deep you must have been before it knows how */
const FORGE = { twins: { cost: { coins: 60, stone: 4 }, deep: 0 }, hammer: { cost: { coins: 240, stone: 12, ember: 6 }, deep: 4 } };
const CART = { x: 168.5, z: 8.2, ry: .35, coins: 220 }, HULL = { x: 84.6, z: 208.2, ry: -.6 };

/* a handcart with cabbages, a money box, and room for something longer */
function cartGeo() {
  const m = new MB(77), wood = 0x8a6040, dark = 0x5a3c28; m.box(0, .62, 0, 1.5, .09, .95, wood, L.wood); for (const z of [-.46, .46]) m.box(0, .80, z, 1.5, .28, .06, wood, L.wood); m.box(-.73, .80, 0, .06, .28, .92, dark, L.wood);
  for (const z of [-.42, .42]) m.box(1.05, .60, z, 1.0, .07, .07, dark, L.wood); m.box(1.52, .60, 0, .07, .07, .92, dark, L.wood); m.box(.95, .28, .30, .07, .62, .07, dark, L.wood); m.box(.95, .28, -.30, .07, .62, .07, dark, L.wood);
  for (const z of [-.58, .58]) { m.push(-.2, .42, z, 0, 1, Math.PI / 2); m.lathe(0, -.035, 0, [[.34, 0], [.42, 0], [.42, .07], [.34, .07], [.34, 0]], 18, dark, L.wood); m.lathe(0, -.06, 0, [[0, 0], [.07, 0], [.07, .12], [0, .12]], 10, wood, L.wood); for (let i = 0; i < 3; i++) { const a = i * Math.PI / 3; m.push(0, 0, 0, a); m.box(0, 0, 0, .72, .045, .05, wood, L.wood); m.pop(); } m.pop(); }
  for (const [x, z, r, c] of [[-.45, -.2, .17, 0x8fbf5a], [-.15, .18, .18, 0x9acb62], [-.5, .2, .15, 0x7fb050], [-.12, -.22, .15, 0xe08a3a], [.16, -.05, .16, 0xe8963e]]) m.ball(x, .68 + r * .8, z, r, r * .82, r, c, L.plain, { n: 6, seg: 10 });
  m.box(.52, .79, .22, .30, .24, .24, 0xb5402c, L.wood); m.box(.52, .915, .22, .33, .03, .27, 0xd9a444, L.plain); m.box(.52, .934, .22, .11, .012, .025, 0x2a1712, L.plain); return m.geo();
}

export function initArmory(G) {
  const { S, world, player, sparks, sfx, toast, banner, save, hud, COIN } = G, touch = document.body.classList.contains('touch'), solid = surf('solid', { nocut: true });
  const has = id => S.arms.includes(id), near = (o, r) => hyp(player.x - o.x, player.z - o.z) < r;

  /* ---- in the hand and on the bar ---- */
  const dress = () => G.hero.swap(armed(S.look, S.tool === 'axe' || S.tool === 'pick' ? S.tool : S.arm));
  function show() {
    const a = ARMS[S.arm], slot = document.querySelector('#tools [data-t=staff]'); slot.querySelector('svg').outerHTML = I[S.arm]; slot.dataset.tip = a.n; slot.setAttribute('aria-label', a.n); $('atk').innerHTML = I[S.arm];
    /* the small button shows what you would get */ const b = $('arm'), then = S.arms[(S.arms.indexOf(S.arm) + 1) % S.arms.length]; b.innerHTML = I[then] + (touch ? '' : '<kbd>X</kbd>'); b.setAttribute('aria-label', `Change to ${ARMS[then].n}`); b.dataset.tip = ARMS[then].n; document.body.classList.toggle('armed', S.arms.length > 1);
  }
  function equip(id, quiet) { if (!has(id) || id === S.arm) return; S.arm = id; if (player.swing > 0) player.swing = 0; G.fight.again(); dress(); show(); if (!quiet) sfx.arm(id, 0); save(); }
  /* the next one you own, and a strip that says which */
  const strip = $('armpick'); let stripT = 0;
  function open(t) { stripT = t; strip.style.setProperty('--n', S.arms.length); strip.innerHTML = S.arms.map(id => `<button class="slot${id === S.arm ? ' sel' : ''}" data-w="${id}" aria-label="${ARMS[id].n}">${ic(id)}</button>`).join('') + `<b>${ARMS[S.arm].n}</b>`; strip.classList.add('on'); }
  const next = (d = 1) => { if (S.arms.length < 2) return; const i = S.arms.indexOf(S.arm); equip(S.arms[(i + d + S.arms.length) % S.arms.length]); open(1.6); };
  strip.onclick = e => { const b = e.target.closest('[data-w]'); if (b) { equip(b.dataset.w); open(.7); } };
  { let t = 0, long = false; const b = $('arm'), up = () => { clearTimeout(t); t = 0; }; b.addEventListener('pointerdown', e => { e.preventDefault(); long = false; t = setTimeout(() => { t = 0; long = true; open(5); }, 350); }); b.addEventListener('pointerup', () => { const was = t; up(); if (was && !long) next(1); }); b.addEventListener('pointercancel', up); b.addEventListener('pointerleave', up); b.onkeydown = e => { if (e.key === 'Enter') { e.stopPropagation(); next(1); } }; }

  /* ---- a new one ---- */
  function gain(id, line) {
    if (has(id)) return false; S.arms = IDS.filter(k => k === id || has(k)); equip(id, true); const a = ARMS[id]; banner(a.n); setTimeout(() => toast(`${ic(id)} ${line || a.good}`), 500); sfx.shrine(); sparks.burst(player.x, player.y + 1.2, player.z, a.c, 40, 3.4, .9, .2); setTimeout(() => S.arms.length === 2 && toast(touch ? 'The small round button changes your weapon' : '<kbd>X</kbd> changes your weapon'), 3600); page.pick = id; show(); hud(); save(); return true;
  }
  const chest = l => { if (l.wild) gain('bow'); else if (l.depth >= 3) gain('flail'); }, king = () => gain('chime');

  /* ---- the smithy ---- */
  const price = id => { const c = { ...FORGE[id].cost }; if (S.flags.peace) c.coins = Math.round(c.coins * .8); return c; };
  const smith = () => Object.keys(FORGE).filter(id => !has(id)).map(id => { const a = ARMS[id], ok = S.deepest >= FORGE[id].deep; return `<div class="row"><div class="i">${ic(id)}</div><div class="m">${a.n}<small>${ok ? a.good : `The smith wants to hear about floor ${FORGE[id].deep} of the Hollow first`}</small>${ok ? `<span class="cost">${G.costText(price(id))}</span>` : ''}</div>${ok ? `<button data-arm="${id}" ${G.has(price(id)) ? '' : 'disabled'}>Forge</button>` : ''}</div>`; }).join('');
  const smithWire = (box, again) => box.querySelectorAll('[data-arm]').forEach(b => b.onclick = () => { const id = b.dataset.arm, c = price(id); if (has(id) || !G.has(c)) return; G.pay(c); gain(id); again(); });

  /* ---- the book ---- */
  const pips = (n, w) => `<span class="pips" aria-label="${w} ${n} of 5">${[1, 2, 3, 4, 5].map(i => `<i class="${i <= n ? 'on' : ''}"></i>`).join('')}</span>`;
  function page() {
    const id = page.pick && ARMS[page.pick] ? page.pick : S.arm, a = ARMS[id], own = has(id);
    return `<section class="arms"><h3>Weapons</h3><div class="armrow">${IDS.map(k => `<button class="slot${has(k) ? '' : ' unknown'}${k === id ? ' sel' : ''}${k === S.arm ? ' held' : ''}" data-w="${k}" aria-label="${has(k) ? ARMS[k].n + (k === S.arm ? ', in your hand' : '') : 'Not found yet'}">${ic(k)}</button>`).join('')}</div>
<div class="armsay"><b>${a.n}</b>${own ? `<p>${a.d}</p>` : `<p><b>Not yours yet.</b> ${a.at}.</p>`}<div class="armstat"><span>Strength ${pips(a.stat[0], 'Strength')}</span><span>Speed ${pips(a.stat[1], 'Speed')}</span><span>Reach ${pips(a.stat[2], 'Reach')}</span></div><p class="dim">${a.good}.${own ? id === S.arm ? ' It is in your hand.' : '' : ''}</p></div></section>`;
  }
  page.wire = (box, again) => box.querySelectorAll('.armrow [data-w]').forEach(b => b.onclick = () => { page.pick = b.dataset.w; if (has(page.pick)) equip(page.pick); else sfx.tick(); again(); box.querySelector(`.armrow [data-w=${page.pick}]`)?.focus({ preventScroll: true, focusVisible: false }); });

  /* ---- two that wait in the world ---- */
  const put = (geo, o, y, rx, ry, rz) => { const m = new THREE.Mesh(geo, solid); m.position.set(o.x, world.groundY(o.x, o.z) + y, o.z); m.rotation.set(rx, ry, rz, 'YXZ'); m.castShadow = m.receiveShadow = true; m.visible = false; world.scene.add(m); return m; };
  const cart = put(cartGeo(), CART, 0, 0, CART.ry, 0), blade = put(armGeo('scythe', false, true), { x: CART.x - Math.cos(CART.ry) * .15, z: CART.z + Math.sin(CART.ry) * .15 }, 1.62, 0, CART.ry + Math.PI / 2, 0), spear = put(armGeo('harpoon', false, true), HULL, .74, .26, HULL.ry, 0); blade.rotation.set(.55, CART.ry + Math.PI / 2, 0, 'YXZ'); blade.scale.setScalar(1.12); spear.scale.setScalar(1.12);
  function prompt() {
    if (!has('harpoon') && near(HULL, 2)) return ['Pull out the harpoon', () => gain('harpoon')];
    if (!has('scythe') && near(CART, 2.5)) return [`${ARMS.scythe.n} for ${CART.coins} ${COIN}`, () => { if (S.coins < CART.coins) return toast(`The box is honest: ${CART.coins} ${COIN}`); S.coins -= CART.coins; sfx.coin(); gain('scythe'); }]; return null;
  }
  let slow = 0;
  function update(dt) {
    if (stripT > 0 && (stripT -= dt) <= 0) strip.classList.remove('on'); if ((slow -= dt) > 0) return; slow = .4; const on = G.mode === 'surface';
    cart.visible = on && near(CART, 60); blade.visible = cart.visible && !has('scythe'); spear.visible = on && !has('harpoon') && near(HULL, 60); if (spear.visible && Math.random() < .5) sparks.burst(HULL.x, spear.position.y + .5, HULL.z, 0x9fe8ff, 3, .7, .9, .09, -.4);
    if (on && G.live && (S.stamps || 0) >= 3 && !has('fan')) gain('fan', 'From the town, for three stamps');
  }
  show(); return { gain, equip, next, open, chest, king, smith, smithWire, page, prompt, update, dress, show, has, CART, HULL, get strip() { return stripT > 0; } };
}

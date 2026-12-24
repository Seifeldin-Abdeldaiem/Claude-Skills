import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import * as W from './world.js';
import { buildLevel } from './cave.js';
import { person, vmat } from './chars.js';
import { G, glowTex } from './util.js';
import { startAudio, setMuted, setCave, sfx } from './audio.js';

const $ = id => document.getElementById(id);
const SAVE = 'lanternwake-v1';
const ITEMS = { wood: '🪵', stone: '🪨', herb: '🌿', rice: '🍚', fish: '🐟', ember: '🔥', lantern: '🏮' };
const UP = {
  axe: { e: '🪓', n: 'Axe', d: 'More wood per chop', mat: 'wood' },
  pick: { e: '⛏️', n: 'Pickaxe', d: 'More stone and ember', mat: 'stone' },
  rod: { e: '🎣', n: 'Fishing rod', d: 'Faster bites, longer window', mat: 'wood' },
  staff: { e: '🗡️', n: 'Lantern staff', d: 'Hits harder and wider', mat: 'ember' },
  light: { e: '🏮', n: 'Lantern flame', d: 'See further in the Hollow', mat: 'ember' },
  boots: { e: '🥾', n: 'Boots', d: 'Walk faster', mat: 'herb' },
  heart: { e: '❤️', n: 'Spirit heart', d: '+25 max health', mat: 'rice' },
};
const fresh = () => ({ coins: 0, inv: Object.fromEntries(Object.keys(ITEMS).map(k => [k, 0])), up: Object.fromEntries(Object.keys(UP).map(k => [k, 0])), lit: [false, false, false, false, false], stalls: 1, deepest: 0, checkpoint: 1, served: 0, kills: 0, hp: 100 });

let data = window.claude?.hot?.data?.coins !== undefined ? window.claude.hot.data : null;
if (!data) { try { data = JSON.parse(localStorage.getItem(SAVE)); } catch { /* storage blocked */ } }
const S = Object.assign(fresh(), data || {});
S.inv = Object.assign(fresh().inv, S.inv); S.up = Object.assign(fresh().up, S.up);
const save = () => { try { localStorage.setItem(SAVE, JSON.stringify(S)); } catch { /* storage blocked */ } };
window.claude?.hot?.snapshot(() => S);
const maxHp = () => 100 + S.up.heart * 25;
S.hp = Math.min(maxHp(), S.hp || maxHp());

/* ---------- renderer ---------- */
const coarse = matchMedia('(pointer:coarse)').matches;
const renderer = new THREE.WebGLRenderer({ canvas: $('c'), antialias: !coarse, powerPreference: 'high-performance' });
let pr = Math.min(devicePixelRatio, coarse ? 1.5 : 1.75);
renderer.setPixelRatio(pr);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.38;
const camera = new THREE.PerspectiveCamera(36, 1, 1, 260);
const world = W.buildWorld(coarse ? 1 : 2);
const composer = new EffectComposer(renderer);
const renderPass = new RenderPass(world.scene, camera);
const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), .7, .5, .72);
composer.addPass(renderPass); composer.addPass(bloom); composer.addPass(new OutputPass());
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false); composer.setPixelRatio(pr); composer.setSize(w, h);
  camera.aspect = w / h; camera.fov = w < h ? 46 : 36; camera.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();

/* ---------- player ---------- */
const player = { x: W.SPAWN.x, z: W.SPAWN.z, ry: Math.PI, swing: 0, cool: 0, dash: 0, dashCool: 0, inv: 0, step: 0 };
const hero = new THREE.Group();
hero.add(new THREE.Mesh(person({ robe: 0x2f5f8a, sash: 0xffd27a, hat: 0xd9b56a, staff: true }), vmat()));
const flame = new THREE.Mesh(G.ball, new THREE.MeshBasicMaterial({ color: 0xffc060 }));
flame.position.set(.56, 1.85, .14); flame.scale.set(.36, .44, .36); hero.add(flame);
const halo = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: glowTex(), color: 0xffa850, transparent: true, opacity: .3, blending: THREE.AdditiveBlending, depthWrite: false }));
halo.scale.setScalar(7); halo.position.y = .08; hero.add(halo);
const slash = new THREE.Mesh(new THREE.RingGeometry(.8, 2.2, 20, 1, Math.PI * 1.5 - 1.2, 2.4).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffd890, transparent: true, opacity: 0, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }));
slash.position.y = .8; hero.add(slash);
const heroLight = new THREE.PointLight(0xffb060, 10, 10, 1.6); heroLight.position.set(.5, 2.2, .4); hero.add(heroLight);
world.scene.add(hero);

/* ---------- market ---------- */
const stalls = [], spirits = [];
const addStall = n => { const m = W.stallMesh(n); world.scene.add(m); stalls[n] = m; };
for (let i = 0; i < S.stalls; i++) addStall(i);
let spiritT = 2, spiritN = 0;
function updateMarket(dt, t) {
  if ((spiritT -= dt) < 0) {
    spiritT = 5 + Math.random() * 5;
    const free = [...Array(S.stalls).keys()].filter(i => !spirits.some(s => s.stall === i && s.state !== 'leave'));
    if (free.length) {
      const stall = free[Math.random() * free.length | 0];
      const pool = S.deepest || S.inv.lantern ? ['rice', 'herb', 'fish', 'lantern'] : ['rice', 'herb', 'fish'];
      const good = pool[Math.random() * pool.length | 0];
      const m = W.spiritMesh(spiritN++); m.position.set(W.STALLS[stall].x, 0, 23); world.scene.add(m);
      spirits.push({ stall, good, m, state: 'come', patience: 90 });
    }
  }
  for (let i = spirits.length - 1; i >= 0; i--) {
    const s = spirits[i], goal = s.state === 'leave' ? 24 : W.STALLS[s.stall].z + .7;
    const dz = goal - s.m.position.z;
    if (Math.abs(dz) > .1) { s.m.position.z += Math.sign(dz) * Math.min(Math.abs(dz), 2.4 * dt); s.m.rotation.y = dz > 0 ? 0 : Math.PI; }
    else if (s.state === 'come') { s.state = 'wait'; s.bub = W.bubble(s.good); s.m.add(s.bub); }
    else if (s.state === 'leave') { world.scene.remove(s.m); spirits.splice(i, 1); continue; }
    s.m.position.y = .15 + Math.sin(t * 2.4 + i) * .12;
    if (s.state === 'wait' && (s.patience -= dt) < 0) dismiss(s);
  }
}
function dismiss(s) { s.state = 'leave'; if (s.bub) { s.m.remove(s.bub); s.bub.material.map.dispose(); s.bub.material.dispose(); s.bub = null; } }

/* ---------- UI ---------- */
function toast(msg) {
  const d = document.createElement('div'); d.className = 'toast chip'; d.textContent = msg;
  $('toasts').append(d); setTimeout(() => d.remove(), 2600);
  while ($('toasts').children.length > 4) $('toasts').firstChild.remove();
}
let bannerT;
function banner(msg) { $('banner').textContent = msg; $('banner').style.opacity = 1; clearTimeout(bannerT); bannerT = setTimeout(() => $('banner').style.opacity = 0, 2400); }
function give(item, n) { S.inv[item] += n; toast(`${ITEMS[item]} +${n} ${item}`); sfx.get(); hud(); save(); }
const has = cost => Object.entries(cost).every(([k, v]) => (k === 'coins' ? S.coins : S.inv[k]) >= v);
const pay = cost => { for (const [k, v] of Object.entries(cost)) k === 'coins' ? S.coins -= v : S.inv[k] -= v; };
const costText = cost => Object.entries(cost).map(([k, v]) => `${v} ${k === 'coins' ? '🪙' : ITEMS[k]}`).join('  ');

function hud() {
  $('coins').textContent = S.coins;
  $('hpfill').style.width = Math.max(0, S.hp / maxHp() * 100) + '%';
  $('bag').innerHTML = Object.entries(ITEMS).map(([k, e]) => `<div class="slot ${S.inv[k] ? '' : 'zero'}" title="${k}">${e}<span>${S.inv[k]}</span></div>`).join('');
  const lit = S.lit.filter(Boolean).length;
  let q;
  if (mode === 'cave') q = [`Floor ${level.depth}: ${level.theme.name}`, level.boss && level.zombies.some(z => z.type === 'king') ? 'Defeat the Hollow King to open the way down.' : `${level.zombies.length} restless dead. Find the green stairs to go deeper.`];
  else if (S.served < 3) q = ['Open for business', `Serve spirits at your stall in the city square (${S.served}/3). Gather what their bubble shows.`];
  else if (lit < 5) { const i = S.lit.indexOf(false), s = W.SHRINES[i]; q = [`Relight the shrines ${lit}/5`, `${s.name}: bring ${costText(s.cost)}`]; }
  else if (S.deepest < 10) q = ['Into the dark', `The island glows again. Reach floor 10 of the Hollow (best: ${S.deepest}).`];
  else q = ['Keeper of the island', `Deepest floor ${S.deepest}. Spirits served ${S.served}.`];
  $('qt').textContent = q[0]; $('qd').textContent = q[1];
}

let paused = true;
function openPanel(title, html, wire) {
  const panel = $('panel');
  if (!panel.classList.contains('on')) { panel.style.pointerEvents = 'none'; setTimeout(() => panel.style.pointerEvents = '', 350); } // swallow the tap that opened it
  paused = true; stick.x = stick.y = 0; keys.clear();
  $('panelBox').innerHTML = `<h2>${title}</h2>${html}<button class="big alt" id="close">Close</button>`;
  $('panel').classList.add('on');
  $('close').onclick = closePanel;
  wire?.();
}
function closePanel() { $('panel').classList.remove('on'); paused = false; hud(); save(); }

function smithPanel() {
  const rows = Object.entries(UP).map(([k, u]) => {
    const lv = S.up[k], cost = { coins: [40, 110, 260, 520][lv], [u.mat]: [4, 9, 16, 26][lv] };
    return `<div class="row"><div class="i">${u.e}</div><div class="m">${u.n} <span class="pips">${'◆'.repeat(lv)}${'◇'.repeat(4 - lv)}</span><small>${u.d}${lv < 4 ? ' · ' + costText(cost) : ''}</small></div>${lv < 4 ? `<button data-k="${k}" ${has(cost) ? '' : 'disabled'}>Upgrade</button>` : 'MAX'}</div>`;
  }).join('');
  openPanel('Upgrade tools', `<p>You have ${S.coins} 🪙</p>${rows}`, () => {
    $('panelBox').querySelectorAll('[data-k]').forEach(b => b.onclick = () => {
      const k = b.dataset.k, lv = S.up[k], cost = { coins: [40, 110, 260, 520][lv], [UP[k].mat]: [4, 9, 16, 26][lv] };
      if (!has(cost)) return;
      pay(cost); S.up[k]++; if (k === 'heart') S.hp = maxHp(); sfx.coin(); save(); smithPanel();
    });
  });
}
function benchPanel() {
  const cost = { wood: 3, herb: 1 };
  openPanel('Lantern workshop', `<div class="row"><div class="i">🏮</div><div class="m">Paper lantern (you have ${S.inv.lantern})<small>${costText(cost)} · spirits pay 34 🪙</small></div><button id="craft" ${has(cost) ? '' : 'disabled'}>Craft</button></div>`, () => {
    $('craft').onclick = () => { pay(cost); give('lantern', 1); benchPanel(); };
  });
}
function cavePanel() {
  const floors = [1]; for (let f = 6; f <= S.checkpoint; f += 5) floors.push(f);
  openPanel('The Hollow', `<p>Cold air rises from below. The dead walk down there, and ember crystals burn in the walls. Deeper floors hit harder and pay better.</p><p>Deepest reached: ${S.deepest || 'none yet'}</p>${floors.map(f => `<button class="big" data-f="${f}">Descend to floor ${f}</button>`).join('')}`, () => {
    $('panelBox').querySelectorAll('[data-f]').forEach(b => b.onclick = () => { closePanel(); goDown(+b.dataset.f); });
  });
}
const helpPanel = () => openPanel('How to play', `<p><b>Gather</b> glowing herbs, chop trees, mine rocks, harvest rice and fish at the blue ripples.</p><p><b>Trade</b>: spirits queue at your stalls with a wish. Bring it and tap the gold button.</p><p><b>Grow</b>: upgrade at the smithy (east of the square), craft lanterns at the workshop (west), add stalls in the square, rest at the inn.</p><p><b>Shrines</b> need offerings. <b>The Hollow</b> is north-east. Every fifth floor has a king.</p><button class="big alt" id="reset">Start a new game</button>`, () => {
  $('reset').onclick = () => { $('reset').textContent = 'Tap again to erase progress'; $('reset').onclick = () => { try { localStorage.removeItem(SAVE); } catch { /* storage blocked */ } Object.assign(S, fresh()); window.claude?.hot?.snapshot(() => S); location.reload(); }; };
});

/* ---------- cave travel ---------- */
let mode = 'surface', level = null, travelling = false;
function fadeSwap(fn) {
  if (travelling) return; travelling = true; paused = true; $('fade').style.opacity = 1;
  setTimeout(() => { fn(); $('fade').style.opacity = 0; paused = false; travelling = false; }, 380);
}
function goDown(depth) {
  fadeSwap(() => {
    level?.dispose();
    level = buildLevel(depth); mode = 'cave';
    level.scene.add(hero); renderPass.scene = level.scene;
    player.x = level.up.x; player.z = level.up.z + .4; player.inv = 1.5; heroLight.intensity = 0;
    S.deepest = Math.max(S.deepest, depth); setCave(true); sfx.stairs();
    banner(level.boss ? 'The Hollow King' : `Floor ${depth}`); snapCamera(); hud(); save();
  });
}
function goSurface(x, z) {
  fadeSwap(() => {
    level?.dispose(); level = null; mode = 'surface';
    world.scene.add(hero); renderPass.scene = world.scene;
    player.x = x; player.z = z; heroLight.intensity = 10; setCave(false); snapCamera(); hud(); save();
  });
}
function die() {
  const lost = Math.floor(S.coins * .2);
  S.coins -= lost; S.hp = maxHp(); save();
  banner('You wake at the inn'); toast(`The dark kept ${lost} 🪙`);
  goSurface(W.INN.x, W.INN.z + 2);
}

/* ---------- actions ---------- */
let fishing = null;
const near = (p, r) => Math.hypot(player.x - p.x, player.z - p.z) < r;
function interaction() {
  if (mode === 'cave') {
    if (near(level.up, 2)) return ['Climb back to the surface', () => goSurface(W.CAVE.x, W.CAVE.z + 3)];
    if (level.chest && !level.chest.open && near(level.chest, 2)) return ['Open the chest', () => {
      level.chest.open = true; level.chest.m.scale.y = .6;
      const c = 20 + level.depth * 12; S.coins += c; toast(`🪙 +${c} coins`); sfx.coin(); give('ember', 1 + (level.depth / 3 | 0));
    }];
    if (near(level.down, 2.2)) {
      if (level.boss && level.zombies.some(z => z.type === 'king')) return ['Sealed while the King stands', () => {}];
      return [`Descend to floor ${level.depth + 1}`, () => goDown(level.depth + 1)];
    }
    return null;
  }
  if (fishing) return [fishing.bite > 0 ? '❗ Pull now!' : 'Waiting for a bite…', reel];
  let best = null, bd = 3.2;
  for (const s of spirits) {
    if (s.state !== 'wait') continue;
    const d = Math.hypot(player.x - s.m.position.x, player.z - s.m.position.z);
    if (d < bd) { bd = d; best = s; }
  }
  if (best) {
    const g = W.GOODS[best.good];
    if (!S.inv[best.good]) return [`This spirit wants ${g.e} ${best.good}`, () => toast(`Bring ${g.e} ${best.good} back here`)];
    return [`Serve ${g.e}  (+${g.price} 🪙)`, () => {
      S.inv[best.good]--; const tip = Math.random() < .3 ? 4 : 0; S.coins += g.price + tip; S.served++;
      toast(`🪙 +${g.price + tip}${tip ? ' with a tip' : ''}`); sfx.coin(); dismiss(best); hud(); save();
    }];
  }
  if (near(W.CAVE, 3.4)) return ['Enter the Hollow', cavePanel];
  if (near(W.SMITH, 2.6)) return ['Smithy: upgrade tools', smithPanel];
  if (near(W.BENCH, 2.6)) return ['Workshop: craft lanterns', benchPanel];
  if (near(W.INN, 3)) return ['Rest at the inn', () => { S.hp = maxHp(); hud(); save(); banner('Rested'); sfx.get(); }];
  if (S.stalls < 5 && near(W.STALLS[S.stalls], 2.4)) {
    const cost = { coins: [60, 150, 300, 600][S.stalls - 1], wood: 4 + S.stalls * 2 };
    return [`Build a stall: ${costText(cost)}`, () => {
      if (!has(cost)) return toast(`You need ${costText(cost)}`);
      pay(cost); addStall(S.stalls++); banner('Your market grows'); sfx.shrine(); hud(); save();
    }];
  }
  for (const sh of world.shrines) {
    if (!near(sh, 4.4)) continue;
    if (S.lit[sh.n]) return [`${sh.name} is shining`, () => { S.hp = maxHp(); hud(); toast('The shrine restores you'); }];
    return [`Light ${sh.name}: ${costText(sh.cost)}`, () => {
      if (!has(sh.cost)) return toast(`The shrine asks for ${costText(sh.cost)}`);
      pay(sh.cost); S.lit[sh.n] = true; S.coins += 80; lightShrine(sh); banner(`${sh.name} shines again`); toast('🪙 +80 offering returned'); sfx.shrine(); hud(); save();
      for (let i = 0; i < 6; i++) setTimeout(() => world.firework(sh.x + (Math.random() - .5) * 12, sh.z - 6, sh.color), i * 350);
    }];
  }
  const spot = world.fishing.find(f => near(f, 2.6));
  if (spot) return ['Cast your line', () => { fishing = { spot, wait: (1.5 + Math.random() * 3) * (1 - S.up.rod * .15), bite: 0 }; sfx.splash(); }];
  const t = performance.now() / 1000;
  let node = null, nd = 1e9;
  for (const n of world.nodes) {
    if (n.until) continue;
    const d = Math.hypot(player.x - n.x, player.z - n.z);
    if (d < n.r && d < nd) { nd = d; node = n; }
  }
  if (node) {
    const label = { wood: '🪓 Chop wood', stone: '⛏️ Mine stone', herb: '🌿 Pick herbs', rice: '🌾 Harvest rice' }[node.type];
    return [label, () => {
      const bonus = node.type === 'wood' ? S.up.axe : node.type === 'stone' ? S.up.pick : 0;
      node.until = clock + (node.type === 'wood' ? 60 : 40);
      node.handles.forEach(h => h.mesh && (h.mesh.setMatrixAt(h.i, new THREE.Matrix4().makeScale(0, 0, 0)), h.mesh.instanceMatrix.needsUpdate = true));
      player.swing = .25; sfx.chop();
      give(node.type, (node.type === 'wood' ? 2 : 1) + bonus + (node.type === 'herb' && Math.random() < .3 ? 1 : 0));
    }];
  }
  return null;
}
function reel() {
  if (!fishing) return;
  if (fishing.bite > 0) give('fish', 1 + (Math.random() < S.up.rod * .2 ? 1 : 0));
  else toast('Too soon, it slipped away');
  fishing = null;
}
function lightShrine(sh) { sh.orb.material.color.set(sh.color); sh.beam.visible = true; }
world.shrines.forEach(s => S.lit[s.n] && lightShrine(s));

let current = null;
const useNow = () => { if (!paused) current?.[1](); };
function attack() {
  if (paused || player.cool > 0) return;
  if (fishing) return reel();
  player.cool = .42; player.swing = .25; sfx.swing();
  if (mode !== 'cave') return;
  const range = 2.5 + S.up.staff * .18, dmg = 14 + S.up.staff * 8;
  let aim = null, ad = range + 1.2;
  for (const z of level.zombies) { const d = Math.hypot(z.x - player.x, z.z - player.z); if (d < ad) { ad = d; aim = z; } }
  if (aim) player.ry = Math.atan2(aim.x - player.x, aim.z - player.z);
  const fx = Math.sin(player.ry), fz = Math.cos(player.ry);
  const inArc = (o, extra) => { const dx = o.x - player.x, dz = o.z - player.z, d = Math.hypot(dx, dz); return d < range + extra && (d < 1.3 || (dx * fx + dz * fz) / d > .25); };
  for (let i = level.zombies.length - 1; i >= 0; i--) {
    const z = level.zombies[i];
    if (!inArc(z, z.t.scale * .35)) continue;
    z.hp -= dmg; z.flash = .1; sfx.hit();
    const k = 9 / (z.t.scale * z.t.scale); z.kx = fx * k; z.kz = fz * k;
    if (z.state === 'windup' && z.t.scale < 1.2) { z.state = 'recover'; z.timer = .35; }
    if (z.hp <= 0) kill(z, i);
  }
  for (let i = level.crystals.length - 1; i >= 0; i--) {
    const c = level.crystals[i];
    if (!inArc(c, .3)) continue;
    sfx.chop(); c.m.scale.multiplyScalar(.75);
    if (--c.hp <= 0) { level.scene.remove(c.m); level.crystals.splice(i, 1); give('ember', 1 + S.up.pick + (level.depth / 4 | 0)); }
  }
}
function kill(z, i) {
  level.scene.remove(z.m); z.m.material.dispose(); level.zombies.splice(i, 1); S.kills++;
  const coins = Math.round((z.type === 'king' ? 200 : z.type === 'brute' ? 14 : 5) * (1 + level.depth * .15));
  S.coins += coins; toast(`🪙 +${coins}`);
  if (z.type === 'king') { banner('The King falls'); sfx.shrine(); S.checkpoint = Math.max(S.checkpoint, level.depth + 1); give('ember', 6); level.stairGlow.material.color.set(0x60ffd0); }
  else if (Math.random() < .3) give('ember', 1);
  hud(); save();
}
function hurt(dmg) {
  if (player.inv > 0 || travelling) return;
  S.hp -= dmg; player.inv = .6; sfx.hurt();
  $('hurt').style.opacity = .85; setTimeout(() => $('hurt').style.opacity = 0, 180);
  hud(); if (S.hp <= 0) die();
}
function dash() { if (!paused && player.dashCool <= 0) { player.dash = .18; player.dashCool = .9; player.inv = Math.max(player.inv, .25); sfx.swing(); } }

/* ---------- input ---------- */
const keys = new Set(), stick = { x: 0, y: 0, id: null, ox: 0, oy: 0 };
addEventListener('keydown', e => {
  if (e.key === 'Escape') { if (!$('intro').classList.contains('on')) { $('bigmap').classList.remove('on'); closePanel(); } return; }
  const k = e.key.toLowerCase();
  if (k.startsWith('arrow') || k === ' ') e.preventDefault();
  keys.add(k);
  if (e.repeat) return;
  if (k === ' ') attack(); if (k === 'e') useNow(); if (k === 'shift') dash(); if (k === 'm') toggleMap();
});
addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));
addEventListener('blur', () => keys.clear());
const cv = $('c');
cv.addEventListener('pointerdown', e => {
  if (paused || stick.id !== null) return;
  if (e.clientX > innerWidth * .65 && e.pointerType === 'touch') return;
  stick.id = e.pointerId; stick.ox = e.clientX; stick.oy = e.clientY;
  Object.assign($('joy').style, { display: 'block', left: e.clientX + 'px', top: e.clientY + 'px' });
  cv.setPointerCapture?.(e.pointerId);
});
cv.addEventListener('pointermove', e => {
  if (e.pointerId !== stick.id) return;
  let dx = (e.clientX - stick.ox) / 46, dy = (e.clientY - stick.oy) / 46;
  const l = Math.hypot(dx, dy); if (l > 1) { dx /= l; dy /= l; }
  stick.x = dx; stick.y = dy; $('knob').style.transform = `translate(${dx * 36}px,${dy * 36}px)`;
});
const release = e => { if (e.pointerId !== stick.id) return; stick.id = null; stick.x = stick.y = 0; $('joy').style.display = 'none'; $('knob').style.transform = ''; };
cv.addEventListener('pointerup', release); cv.addEventListener('pointercancel', release);
const press = (id, fn) => $(id).addEventListener('pointerdown', e => { e.preventDefault(); fn(); });
press('atk', attack); press('dash', dash); press('use', useNow);
addEventListener('contextmenu', e => e.preventDefault());

let zoom = 1;
const ZOOMS = [.85, 1.22, 1.7];
addEventListener('wheel', e => { zoom = Math.max(0, Math.min(2, zoom + Math.sign(e.deltaY))); }, { passive: true });
$('bZoom').onclick = () => zoom = (zoom + 1) % 3;
let mute = false;
$('bMute').onclick = () => { mute = !mute; setMuted(mute); $('bMute').textContent = mute ? '🔇' : '🔊'; };
$('bHelp').onclick = helpPanel;
function toggleMap() {
  const on = $('bigmap').classList.toggle('on'); paused = on;
  if (on) drawMap($('bigC'), true);
}
$('bMap').onclick = toggleMap; $('mini').onclick = toggleMap; $('bigmap').onclick = toggleMap;
$('start').onclick = () => { $('intro').classList.remove('on'); paused = false; startAudio(); banner('Lantern City'); };

function drawMap(canvas, full) {
  const g = canvas.getContext('2d'), w = canvas.width;
  g.imageSmoothingEnabled = false; g.clearRect(0, 0, w, w);
  const cave = mode === 'cave';
  const src = cave ? level.map : world.map;
  const toMap = (x, z) => cave ? [x * level.mapScale + level.mapHalf, z * level.mapScale + level.mapHalf] : [x + W.H, z + W.H];
  const [px, py] = toMap(player.x, player.z);
  const span = full || cave ? src.width : 72;
  const sx = full || cave ? 0 : px - span / 2, sy = full || cave ? 0 : py - span / 2, k = w / span;
  g.drawImage(src, -sx * k, -sy * k, src.width * k, src.height * k);
  const dot = (x, z, color, r) => { const [a, b] = toMap(x, z); g.fillStyle = color; g.beginPath(); g.arc((a - sx) * k, (b - sy) * k, r, 0, 7); g.fill(); };
  if (!cave) {
    for (const sh of W.SHRINES.entries()) dot(sh[1].x, sh[1].z, S.lit[sh[0]] ? '#ffe070' : '#8898a8', full ? 4 : 3);
    dot(W.CAVE.x, W.CAVE.z, '#c070ff', full ? 5 : 3.5);
    dot(W.SMITH.x, W.SMITH.z, '#ff7050', 2.5);
    for (const s of spirits) if (s.state === 'wait') dot(s.m.position.x, s.m.position.z, '#70e8ff', 2);
    if (full) {
      g.font = '600 8px sans-serif'; g.textAlign = 'center';
      for (const p of W.PLACES) { g.strokeStyle = '#000'; g.lineWidth = 2.5; g.strokeText(p.name, p.x + W.H, p.z + W.H - 6); g.fillStyle = '#ffe8c0'; g.fillText(p.name, p.x + W.H, p.z + W.H - 6); }
    }
  } else for (const z of level.zombies) if (Math.hypot(z.x - player.x, z.z - player.z) < 16) dot(z.x, z.z, '#80e060', 1.6);
  dot(player.x, player.z, '#fff', full ? 4 : 3.5);
}

/* ---------- loop ---------- */
const camPos = new THREE.Vector3(), camAt = new THREE.Vector3();
const camGoal = () => { const k = ZOOMS[zoom] * (innerWidth < innerHeight ? 1 : .85) * (mode === 'cave' ? .84 : 1); return new THREE.Vector3(player.x, 21 * k, player.z + 17 * k); };
function snapCamera() { camPos.copy(camGoal()); camAt.set(player.x, .8, player.z); }
snapCamera();

let clock = performance.now() / 1000, last = clock, hudT = 0, place = '', frames = 0, ft = 0, bloomOn = true;
const canStand = (x, z) => {
  const walk = mode === 'cave' ? level.walkable : world.walkable;
  return walk(x - .3, z - .3) && walk(x + .3, z - .3) && walk(x - .3, z + .3) && walk(x + .3, z + .3);
};
function step(dt) {
  clock += dt;
  if (!paused) {
    let ix = stick.x, iz = stick.y;
    if (keys.has('a') || keys.has('arrowleft')) ix -= 1;
    if (keys.has('d') || keys.has('arrowright')) ix += 1;
    if (keys.has('w') || keys.has('arrowup')) iz -= 1;
    if (keys.has('s') || keys.has('arrowdown')) iz += 1;
    const len = Math.hypot(ix, iz);
    if (len > 1) { ix /= len; iz /= len; }
    let speed = 6.4 * (1 + S.up.boots * .1), vx = ix * speed, vz = iz * speed;
    player.cool -= dt; player.dashCool -= dt; player.inv -= dt; player.swing = Math.max(0, player.swing - dt);
    if (len > .1) { player.ry = Math.atan2(ix, iz); if (fishing) fishing = null; }
    if (player.dash > 0) { player.dash -= dt; vx = Math.sin(player.ry) * 22; vz = Math.cos(player.ry) * 22; }
    const nx = player.x + vx * dt, nz = player.z + vz * dt;
    const stuck = !canStand(player.x, player.z);
    if (stuck || canStand(nx, player.z)) player.x = nx;
    if (stuck || canStand(player.x, nz)) player.z = nz;
    player.step += Math.hypot(vx, vz) * dt;
    if (fishing) {
      if (fishing.wait > 0) { if ((fishing.wait -= dt) <= 0) { fishing.bite = .9 + S.up.rod * .15; sfx.bite(); } }
      else if ((fishing.bite -= dt) <= 0) { fishing = null; toast('The fish got away'); }
    }
    if (mode === 'cave') level.update(dt, clock, player, hurt);
    else updateMarket(dt, clock);
  }
  if (mode === 'surface') world.update(dt, clock, player.x, player.z);
  hero.position.set(player.x, Math.abs(Math.sin(player.step * 2.2)) * .12, player.z);
  hero.rotation.y = player.ry;
  hero.rotation.x = player.swing > 0 ? Math.sin(player.swing * 12) * .25 : 0;
  slash.material.opacity = player.swing * 3;
  flame.scale.setScalar(.38 + Math.sin(clock * 9) * .03);
  if (mode === 'cave') { level.lamp.position.set(player.x, 3, player.z); level.lamp.distance = 14 + S.up.light * 3.5; level.lamp.intensity = 46 + S.up.light * 9; }

  camPos.lerp(camGoal(), 1 - Math.pow(.002, dt));
  camAt.lerp(new THREE.Vector3(player.x, .8, player.z), 1 - Math.pow(.0005, dt));
  camera.position.copy(camPos); camera.lookAt(camAt);

  current = paused ? null : interaction();
  const use = $('use');
  if (current) { if (use.textContent !== current[0]) use.textContent = current[0]; use.style.display = 'block'; }
  else use.style.display = 'none';

  if ((hudT -= dt) < 0) {
    hudT = .2;
    if (!$('bigmap').classList.contains('on')) drawMap($('miniC'), false);
    const p = mode === 'cave' ? `Hollow, floor ${level.depth}` : (W.PLACES.find(p => near(p, p.r))?.name || 'Countryside');
    if (p !== place) { if (place && mode === 'surface' && p !== 'Countryside' && !paused) banner(p); place = p; $('place').textContent = p; }
    hud();
  }
}
function loop(now) {
  const t = now / 1000, dt = Math.min(.05, Math.max(0, t - last)); last = t;
  step(dt);
  bloomOn ? composer.render(dt) : renderer.render(renderPass.scene, camera);
  /* drop quality if the device cannot keep up */
  frames++; ft += dt;
  if (ft > 4) {
    if (frames / ft < 27) { if (pr > 1) { pr = 1; renderer.setPixelRatio(pr); resize(); } else bloomOn = false; }
    frames = ft = 0;
  }
  requestAnimationFrame(loop);
}
hud();
requestAnimationFrame(loop);
setInterval(save, 8000);
window.__lw = { S, player, world, spirits, get level() { return level; }, get mode() { return mode; }, goDown, goSurface, attack, hurt, step, hud };

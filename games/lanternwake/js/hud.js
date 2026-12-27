/* What lies over the world while you walk: news, names of places, the bar with tools and quick things, what E does here and beside what,
   and the marker that leads to the next thing to do. Nothing in here changes the rules of the game except eating something from the bar. */
import { LAIRS } from './lairdata.js';
import * as THREE from 'three';
import { I, ic } from './icons.js';
import { WARES, TOOLS, mendBar, sells } from './wares.js';
import { HEARTH } from './eggs.js';
import { HALL } from './inside.js';
import { BOOTH } from './places.js';
import { hyp } from './mb.js';

const $ = id => document.getElementById(id), clamp = (v, a, b) => v < a ? a : v > b ? b : v;

export function initHud(G) {
  const { S, ITEMS, camera, world, player, sfx, W } = G, body = document.body.classList, touch = body.contains('touch');
  let W0 = innerWidth, H0 = innerHeight; addEventListener('resize', () => { W0 = innerWidth; H0 = innerHeight; });
  S.bar = mendBar(S.bar); if (!TOOLS.some(t => t[0] === S.tool)) S.tool = 'staff';
  $('bMenu').innerHTML = I.book + (touch ? '' : '<kbd>Tab</kbd>'); $('hpI').innerHTML = I.heart; $('coinI').innerHTML = I.coin;

  /* ---- news: two lines at most, and the same sort of news adds up in one line ---- */
  const news = [];
  const drop = n => { clearTimeout(n.t); n.el.remove(); const i = news.indexOf(n); if (i >= 0) news.splice(i, 1); };
  const age = (n, len) => { clearTimeout(n.t); n.el.classList.remove('out'); n.t = setTimeout(() => { n.el.classList.add('out'); n.t = setTimeout(() => drop(n), 170); }, 2300 + Math.min(3200, len * 38)); };
  function toast(msg) {
    const m = /^(<i class="ic">.*<\/i>) \+(\d+)(.*)$/s.exec(msg), key = m ? m[1] + m[3] : msg, old = news.find(n => n.key === key && n.el.isConnected);
    if (old) { if (m) { old.n += +m[2]; old.el.innerHTML = `${m[1]} +${old.n}${m[3]}`; } return age(old, m ? 12 : msg.length); }
    const el = document.createElement('div'); el.className = 'toast chip'; el.innerHTML = msg; $('toasts').append(el); const n = { key, el, n: m ? +m[2] : 0 }; news.push(n); age(n, m ? 12 : el.textContent.length);
    while (news.length > 2) drop(news[0]);
  }
  let bannerT = 0;
  function banner(msg) { const b = $('banner'); b.firstChild.textContent = msg; b.style.opacity = ''; b.classList.add('on'); clearTimeout(bannerT); bannerT = setTimeout(() => b.classList.remove('on'), 2000 + msg.length * 25); }

  /* ---- the bar ---- */
  const tools = $('tools'), bag = $('bag'); let was = null, sig = '', ate = -9;
  tools.innerHTML = TOOLS.map(([k, n], i) => `<button class="slot" data-t="${k}" data-tip="${n}" aria-label="${n}">${I[k]}<kbd>${i + 1}</kbd></button>`).join('');
  const hold = k => { if (!k || S.tool === k && tools.querySelector('.sel')) return; S.tool = k; for (const b of tools.children) { const on = b.dataset.t === k; b.classList.toggle('sel', on); b.setAttribute('aria-pressed', on); } G.handed?.(); };
  /* you asked for something this tool cannot do: the right one hops */
  const nudge = k => { const b = tools.querySelector(`[data-t=${k}]`); wake(); b.classList.remove('hop'); void b.offsetWidth; b.classList.add('hop'); sfx.tick(); };
  hold(S.tool); tools.querySelector(`[data-t=${S.tool}]`).classList.add('sel');
  tools.onclick = e => { const b = e.target.closest('[data-t]'); if (!b) return; if (touch && b.dataset.t === S.tool) hold(TOOLS[(TOOLS.findIndex(t => t[0] === S.tool) + 1) % TOOLS.length][0]); else if (b.dataset.t === 'staff' && S.tool === 'staff') G.rearm(); else hold(b.dataset.t); };
  /* the kitchen shows its pantry here; everywhere else, five things from your bag */
  function bar() {
    const pan = G.mode === 'inside' && G.inner?.room.eat, src = pan ? G.inner.E.stock : S.inv, keys = pan ? [...Object.keys(src).filter(k => ITEMS[k] && (src[k] || 'rice herb fish'.includes(k))), ...Object.keys(S.inv).filter(k => 'pepper truffle honey'.includes(k) && S.inv[k])] : S.bar, n = k => (pan && k in src ? src : S.inv)[k] || 0, now = keys.map(k => k + n(k)).join() + pan;
    if (now === sig) return; const ch = was && was.pan === !!pan ? keys.filter(k => k in was.n && was.n[k] < n(k)) : []; sig = now; was = { pan: !!pan, n: Object.fromEntries(keys.map(k => [k, n(k)])) };
    bag.innerHTML = keys.map((k, i) => `<button class="slot ${n(k) ? '' : 'zero'}${ch.includes(k) ? ' up' : ''}${pan ? ' off' : ''}" data-q="${i}" data-tip="${WARES[k].n}" aria-label="${WARES[k].n}, ${n(k)}">${I[k]}<span>${n(k)}</span>${pan || touch ? '' : `<kbd>${i + 5}</kbd>`}</button>`).join('');
  }
  bag.onclick = e => { const b = e.target.closest('[data-q]'); if (b) quick(+b.dataset.q); };
  function quick(i) {
    const k = S.bar[i], w = WARES[k]; if (!w || G.mode === 'inside' || G.paused) return;
    if (w.heal && S.inv[k] > 0 && S.hp < G.maxHp() - .5) { const t = performance.now() / 1000; if (t - ate < 2.5) return; ate = t; S.inv[k]--; const v = Math.min(w.heal, Math.ceil(G.maxHp() - S.hp)); S.hp += v; sfx.pick(); G.say(player.x, 2.3, player.z, '+' + v, 'heal'); G.hud(); return G.save(); }
    sfx.tick(); toast(S.inv[k] ? `${ITEMS[k]} ${w.heal ? 'Mends ' + w.heal + ' health. ' : ''}Sells for ${sells(k)}` : `${ITEMS[k]} ${w.get}`);
  }

  /* ---- where the thing is that E would use: the nearest one the words could be about ---- */
  const at = { x: 0, y: 0, z: 0, on: false }, use = $('use'), pip = $('pip'), v = new THREE.Vector3(); let label = null, seekT = 0, w0 = 0, h0 = 0, bd = 0, taught = 0;
  const near = (x, z, h) => { const d = hyp(x - player.x, z - player.z); if (d < bd) { bd = d; at.x = x; at.z = z; at.h = h; } };
  const PLACES = [[HALL, 2.6], [W.CAVE, 2.6], [W.SMITH, 2], [W.BENCH, 1.8], [W.INN, 2.6], [W.RENT, 1.7], [W.WOOD, 2.6], [HEARTH, 1.9], [BOOTH, 2.1]];
  let folk = false;
  function seek(text) {
    bd = 4.8; const l = G.level; folk = /^(Talk|Say hello|Serve|This spirit|Ask |Tell |Call |Pet|Stroke)/.test(text);
    if (l) { near(l.up.x, l.up.z, 1.6); if (l.down) near(l.down.x, l.down.z, 1.4); if (l.chest && !l.chest.open) near(l.chest.x, l.chest.z, 1.3); if (l.forage) for (const f of l.forage) if (!f.got) near(f.x, f.z, 1); for (const e of G.eggs.wild) if (e.cave) near(e.x, e.z, 1.2); }
    else if (/^(Cast|Waiting|Pull)/.test(text)) { bd = 9; for (const f of world.fishing) if (hyp(f.x - player.x, f.z - player.z) < 3) near(f.wx ?? f.x, f.wz ?? f.z, .4); }
    else if (/^(Talk|Say hello|Ask |Tell |Call )/.test(text)) { for (const p of G.people.V) if (!p.hidden) near(p.x, p.z, 2.5); if (/^Say/.test(text)) { bd = 1.7; for (const p of world.npcs) near(p.x, p.z, 2.3); } }
    else if (/^(Serve|Bring|This spirit)/.test(text)) { for (const s of G.spirits) if (s.state === 'wait') near(s.x, s.z, 1.5); }
    else if (/(Chop|Mine|Pick|Harvest)/.test(text)) { for (const n of world.nodes) if (!n.until && Math.abs(n.x - player.x) < 5) near(n.x, n.z, n.type === 'wood' ? 2 : 1.2); for (const e of G.eggs.wild) if (!e.cave) near(e.x, e.z, 1.2); }
    else if (/^(Pet|Stroke|.*<\/i>Pet|Let )/.test(text)) { for (const b of G.people.beasts) near(b.x, b.z, 1.1); for (const d of G.dogs.D) near(d.x, d.z, 1.2); const p = G.eggs.pet; if (p) near(p.x, p.z, 1.3); }
    else { G.homely?.pips(near); for (const [p, h] of PLACES) near(p.x, p.z, h); for (const s of world.shrines) near(s.x, s.z, 2.6); for (const s of G.SPOTS) near(s.x, s.z, 1.9); for (const s of W.STALLS) near(s.x, s.z, 2.4); for (const l of LAIRS) near(l.dx, l.dz, 2.6); for (const e of G.eggs.wild) if (!e.cave) near(e.x, e.z, 1.2); for (const p of G.people.V) if (!p.hidden) near(p.x, p.z, 2.5); }
    at.on = bd < (/^(Cast|Waiting|Pull)/.test(text) ? 9 : 4.8); if (at.on) at.y = (l || world).groundY(at.x, at.z);
  }
  /* heads near the hero, as boxes on the screen; and what a chip set down at x, y would cover of them */
  const HD = new Float64Array(56), SH = new Float64Array(2); let hn = 0, site = 0, siteT = 0, show0 = true;
  const head = (x, z, s, WW, H) => { if (hn >= 14) return; v.set(x, (G.level || world).groundY(x, z) + 1.34 * s, z).applyMatrix4(camera.matrixWorldInverse); const d = -v.z; if (d < 1) return; const e = camera.projectionMatrix.elements, q = hn++ * 4; HD[q] = (v.x * e[0] / d * .5 + .5) * WW; HD[q + 1] = (.5 - v.y * e[5] / d * .5) * H; HD[q + 2] = .21 * s * e[5] / d * .5 * H; HD[q + 3] = .30 * s * e[5] / d * .5 * H; };
  let zl = 1e9, zb = 0, tr = 0, tb = 0;
  function heads(hx, hz, WW, H) {
    hn = 0; head(hx, hz, 1.1, WW, H); if (G.mode !== 'surface') return; const P = G.people.V, N = world.npcs, S0 = G.spirits;
    for (let i = 0; i < P.length; i++) if (!P[i].hidden && Math.abs(P[i].x - hx) < 7 && Math.abs(P[i].z - hz) < 7) head(P[i].x, P[i].z, P[i].s || 1, WW, H);
    for (let i = 0; i < S0.length; i++) if (Math.abs(S0[i].x - hx) < 7 && Math.abs(S0[i].z - hz) < 7) head(S0[i].x, S0[i].z, 1, WW, H);
    for (let i = 0; i < N.length; i++) if (Math.abs(N[i].x - hx) < 6 && Math.abs(N[i].z - hz) < 6) head(N[i].x, N[i].z, N[i].s || 1, WW, H);
  }
  const cost = (x, y) => { let c = 0; for (let i = 0; i < hn; i++) { const q = i * 4, w = Math.min(x + w0, HD[q] + HD[q + 2]) - Math.max(x, HD[q] - HD[q + 2]), h = Math.min(y + h0, HD[q + 1] + HD[q + 3]) - Math.max(y, HD[q + 1] - HD[q + 3]); if (w > 0 && h > 0) c += w * h * (i ? 1 : 1.5) + 120; } return c; };
  /* over the place, higher, to either side, higher at the side, and under it */
  const OX = [0, 0, 1, -1, 0, 0], OY = [0, -44, 34, 34, -92, 150];
  const place = (k, i, at, full) => k ? clamp(at - h0 - 8 + OY[i], 84, full - h0 - 104) : clamp(at - w0 / 2 + OX[i] * (w0 / 2 + 46), 12, full - w0 - 12);
  /* the words, and a ring round the key that shows when the next one falls */
  function prompt(cur, ring, dt) {
    if (!cur) { if (label !== null) { label = null; use.style.display = 'none'; pip.style.display = 'none'; } return; }
    const text = cur[0]; if (label !== text) { const show = label === null; label = text; use.innerHTML = `<kbd>${cur[3] || 'E'}</kbd><span>${text}</span>${cur[2] && taught < 3 ? '<span class="hold">hold</span>' : ''}`; use.classList.toggle('ring', !!cur[2]); if (show) { use.style.display = 'flex'; show0 = true; } w0 = use.offsetWidth; h0 = use.offsetHeight; seekT = 0; }
    if (cur[2]) { if (ring > 0 && !use.dataset.p) taught++; use.style.setProperty('--p', ring.toFixed(2)); use.dataset.p = ring > 0 ? 1 : ''; }
    const H = H0, WW = W0; if (G.mode === 'inside') { const q = G.inner.target; if (q && !body.contains('lean')) { v.set(q.x, q.y, q.z).project(camera); pip.style.display = v.z < 1 ? 'block' : 'none'; pip.style.transform = `translate(${((v.x * .5 + .5) * WW).toFixed(1)}px,${((.5 - v.y * .5) * H).toFixed(1)}px) rotate(45deg)`; } else pip.style.display = 'none'; use.style.transform = touch ? '' : `translate(${(WW - w0) / 2 | 0}px,${(body.contains('lean') ? H * .76 + 30 : H * .5 + 76) | 0}px)`; return; }
    if ((seekT -= dt) < 0) { seekT = .15; seek(text.replace(/^<i.*?<\/i>/s, '')); }
    const hx = player.x, hz = player.z; if (at.on) v.set(at.x, at.y + at.h, at.z); else v.set(hx, player.y + 2.5, hz); v.project(camera); let x = (v.x * .5 + .5) * WW, y = (.5 - v.y * .5) * H;
    if (touch) { pip.style.display = at.on && !folk ? 'block' : 'none'; pip.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) rotate(45deg)`; use.style.transform = ''; return; }
    /* never over anybody's head: of the places round about, the first that covers nobody, and it stays there until another is much better */
    if ((siteT -= dt) < 0 || show0) { siteT = .2; heads(hx, hz, WW, H); let b = -1, bc = 1e9; for (let i = 0; i < 6; i++) { const c = cost(place(0, i, x, WW), place(1, i, y, H)) + i * 60 - (i === site ? 260 : 0); if (c < bc) { bc = c; b = i; } } site = b; }
    { const tx = place(0, site, x, WW) - x, ty = place(1, site, y, H) - y, k = show0 ? 1 : 1 - Math.exp(-dt * 11); SH[0] += (tx - SH[0]) * k; SH[1] += (ty - SH[1]) * k; show0 = false; } x += SH[0]; y += SH[1];
    /* and never on the clock, the health or the map */ if (x < tr && y < tb) y = tb; if (x + w0 > zl && y < zb) x = Math.max(tr, zl - w0); use.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
  }

  /* ---- the marker: over the place itself, or at the edge of the screen on the way to it ---- */
  const mark = $('goal'), arrow = mark.querySelector('u'), far = mark.querySelector('b'); let goal = null, goalT = 0, shown = false, off = null, said = '';
  const clampTo = (x, a) => Math.max(-a, Math.min(a, x));
  function lead(dt, live) {
    if ((goalT -= dt) < 0) { goalT = .3; goal = live && S.mark !== false && G.mode === 'surface' ? G.goal() : null; }
    if (G.mode === 'inside') { const g = live && S.mark !== false && G.apron?.goal(); if (!!g !== shown) { shown = !!g; mark.style.display = g ? 'block' : 'none'; } if (!g) return; if (off !== false) { off = false; mark.classList.remove('off'); } if (said) far.textContent = said = ''; const W1 = W0, H1 = H0; v.set(...g).project(camera); const b = v.z > 1, x = clampTo(b ? v.x > 0 ? -1 : 1 : v.x, .9), y = clampTo(b ? 0 : v.y, .62); mark.style.transform = `translate(${((x * .5 + .5) * W1).toFixed(1)}px,${((.5 - y * .5) * H1).toFixed(1)}px)`; return; }
    const d = goal ? hyp(goal[0] - player.x, goal[1] - player.z) : 0, on = !!goal && live && d > 3.6; if (on !== shown) { shown = on; mark.style.display = on ? 'block' : 'none'; } if (!on) return;
    const H = H0, WW = W0, tall = H > WW; v.set(goal[0], world.groundY(goal[0], goal[1]) + (goal[2] || 3), goal[1]).project(camera); let x = (v.x * .5 + .5) * WW, y = (.5 - v.y * .5) * H; const cx = WW / 2, cy = H * (tall ? .53 : .5), rx = WW / 2 - 40, ry = H * (tall ? .24 : .5) - (tall ? 0 : 112);
    const out = v.z > 1 || ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 > 1; if (out) { const yaw = G.view.sy, dx = goal[0] - player.x, dz = goal[1] - player.z, sx = dx * Math.cos(yaw) - dz * Math.sin(yaw), sy = dx * Math.sin(yaw) + dz * Math.cos(yaw), a = Math.atan2(sy, sx); x = cx + Math.cos(a) * rx; y = cy + Math.sin(a) * ry; arrow.style.setProperty('--a', (a + Math.PI / 2).toFixed(3) + 'rad'); }
    if (x > zl - 14 && y < zb + 14) { y = zb + 14; if (H < 500 && y > H * .6) y = H * .6; }
    if (out !== off) { off = out; mark.classList.toggle('off', out); } const t = Math.round(d) + ' m'; if (t !== said) { said = t; far.textContent = t; } mark.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
  }

  /* ---- once a frame ---- */
  let keyFor = 'surface', calm = false, still = 0, sum = '';
  /* on a walk with nothing to do the menus step back and leave the island to itself. Anything done with a tool, the bag or the pointer brings them back */
  const wake = () => { still = 0; if (calm) { calm = false; body.remove('calm'); } };
  addEventListener('keydown', e => { if (!/^(Key[WASDQR]|Arrow|Shift|Space)/.test(e.code)) wake(); }, true); addEventListener('pointerdown', e => { if (e.target.closest?.('.hud,#dock')) wake(); }, true); addEventListener('wheel', () => { still = Math.min(still, 3); }, { passive: true, capture: true });
  addEventListener('pointermove', e => { if (calm && e.clientY > H0 - 110 && !e.buttons && !document.pointerLockElement) wake(); });
  function rest(dt) {
    const s = S.coins + '|' + S.hp + '|' + S.tool + '|' + $('qt')?.textContent; if (s !== sum) { sum = s; wake(); }
    if (touch || G.mode !== 'surface' || G.paused || body.contains('fight') || body.contains('building') || S.hp < G.maxHp() * .6) return wake();
    still += dt; const walks = (player.go || 0) > .3; if (use.classList.contains('quiet') !== (/Build on your land/.test(label || '') && (walks || calm))) use.classList.toggle('quiet');
    /* the island comes first: a few steps, and everything that is not needed steps back. A key, a coin, a wound, a new task or a pointer at the edge brings it back */
    if (!calm && still > (walks ? 1.6 : 4.5) + (S.tool === 'staff' ? 0 : 3)) { calm = true; body.add('calm'); body.toggle('newcomer', !/Day ([2-9]|\d\d)/.test($('dayn').textContent)); }
  }
  let talking = false, zoneT = 0;
  function update(dt, cur, ring) { const t = !!G.people.cur; if (t !== talking) { talking = t; body.toggle('talking', t); } if ((zoneT -= dt) < 0) { zoneT = .3; const r = $('quest').getBoundingClientRect(), m = $('mini').getBoundingClientRect(); zl = Math.min(r.left, m.left) - 8; zb = Math.max(r.bottom, m.bottom) + 12; { const t = $('tl').getBoundingClientRect(); tr = t.right + 10; tb = t.bottom + 10; } G.people.zone(zl, zb); if (keyFor !== G.mode && !touch) { keyFor = G.mode; $('bMenu').lastChild.textContent = keyFor === 'cave' ? 'Esc' : 'Tab'; } } rest(dt); prompt(cur, ring, dt); lead(dt, !t && !G.paused && !G.scene); }
  /* keys 1 to 4 take a tool in hand, 5 to 9 use a quick thing */
  const key = n => { if (n === 1 && S.tool === 'staff') G.rearm(); else if (n <= 4) { hold(TOOLS[n - 1][0]); sfx.tick(); } else quick(n - 5); };
  const cycle = d => { const i = TOOLS.findIndex(t => t[0] === S.tool); hold(TOOLS[(i + d + TOOLS.length) % TOOLS.length][0]); sfx.tick(); };
  return { nudge, set handed(f) { G.handed = f; }, cycle, toast, banner, bar, update, key, quick, hold, again: () => { sig = ''; bar(); }, get tool() { return S.tool; }, get anchor() { return at; } };
}

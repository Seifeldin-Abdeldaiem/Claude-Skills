/* What lies over the world while you walk: news, names of places, the bar with tools and quick things, what E does here and beside what,
   and the marker that leads to the next thing to do. Nothing in here changes the rules of the game except eating something from the bar. */
import * as THREE from 'three';
import { I, ic } from './icons.js';
import { WARES, TOOLS, mendBar, sells } from './wares.js';
import { HEARTH } from './eggs.js';
import { HALL } from './inside.js';
import { BOOTH } from './places.js';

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
  const hold = k => { if (!k || S.tool === k && tools.querySelector('.sel')) return; S.tool = k; for (const b of tools.children) { const on = b.dataset.t === k; b.classList.toggle('sel', on); b.setAttribute('aria-pressed', on); } };
  hold(S.tool); tools.querySelector(`[data-t=${S.tool}]`).classList.add('sel');
  tools.onclick = e => { const b = e.target.closest('[data-t]'); if (!b) return; if (touch && b.dataset.t === S.tool) hold(TOOLS[(TOOLS.findIndex(t => t[0] === S.tool) + 1) % TOOLS.length][0]); else hold(b.dataset.t); };
  /* the kitchen shows its pantry here; everywhere else, five things from your bag */
  function bar() {
    const pan = G.mode === 'inside' && G.inner?.room.eat, src = pan ? G.inner.E.stock : S.inv, keys = pan ? [...Object.keys(src).filter(k => ITEMS[k]), ...Object.keys(S.inv).filter(k => 'pepper truffle honey'.includes(k) && S.inv[k])] : S.bar, n = k => (pan && k in src ? src : S.inv)[k] || 0, now = keys.map(k => k + n(k)).join() + pan;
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
  const near = (x, z, h) => { const d = Math.hypot(x - player.x, z - player.z); if (d < bd) { bd = d; at.x = x; at.z = z; at.h = h; } };
  const PLACES = [[HALL, 2.6], [W.CAVE, 2.6], [W.SMITH, 2], [W.BENCH, 1.8], [W.INN, 2.6], [W.RENT, 1.7], [W.WOOD, 2.6], [HEARTH, 1.9], [BOOTH, 2.1]];
  let folk = false;
  function seek(text) {
    bd = 4.8; const l = G.level; folk = /^(Talk|Say hello|Serve|This spirit|Ask |Tell |Call |Pet|Stroke)/.test(text);
    if (l) { near(l.up.x, l.up.z, 1.6); if (l.down) near(l.down.x, l.down.z, 1.4); if (l.chest && !l.chest.open) near(l.chest.x, l.chest.z, 1.3); if (l.forage) for (const f of l.forage) if (!f.got) near(f.x, f.z, 1); for (const e of G.eggs.wild) if (e.cave) near(e.x, e.z, 1.2); }
    else if (/^(Cast|Waiting|Pull)/.test(text)) { bd = 9; for (const f of world.fishing) if (Math.hypot(f.x - player.x, f.z - player.z) < 3) near(f.wx ?? f.x, f.wz ?? f.z, .4); }
    else if (/^(Talk|Say hello|Ask |Tell |Call )/.test(text)) { for (const p of G.people.V) if (!p.hidden) near(p.x, p.z, 2.5); if (/^Say/.test(text)) { bd = 1.7; for (const p of world.npcs) near(p.x, p.z, 2.3); } }
    else if (/^(Serve|Bring|This spirit)/.test(text)) { for (const s of G.spirits) if (s.state === 'wait') near(s.x, s.z, 1.5); }
    else if (/(Chop|Mine|Pick|Harvest)/.test(text)) { for (const n of world.nodes) if (!n.until && Math.abs(n.x - player.x) < 5) near(n.x, n.z, n.type === 'wood' ? 2 : 1.2); for (const e of G.eggs.wild) if (!e.cave) near(e.x, e.z, 1.2); }
    else if (/^(Pet|Stroke|.*<\/i>Pet|Let )/.test(text)) { for (const b of G.people.beasts) near(b.x, b.z, 1.1); for (const d of G.dogs.D) near(d.x, d.z, 1.2); const p = G.eggs.pet; if (p) near(p.x, p.z, 1.3); }
    else { for (const [p, h] of PLACES) near(p.x, p.z, h); for (const s of world.shrines) near(s.x, s.z, 2.6); for (const s of G.SPOTS) near(s.x, s.z, 1.9); for (const s of W.STALLS) near(s.x, s.z, 2.4); for (const e of G.eggs.wild) if (!e.cave) near(e.x, e.z, 1.2); for (const p of G.people.V) if (!p.hidden) near(p.x, p.z, 2.5); }
    at.on = bd < (/^(Cast|Waiting|Pull)/.test(text) ? 9 : 4.8); if (at.on) at.y = (l || world).groundY(at.x, at.z);
  }
  /* the words, and a ring round the key that shows when the next one falls */
  function prompt(cur, ring, dt) {
    if (!cur) { if (label !== null) { label = null; use.style.display = 'none'; pip.style.display = 'none'; } return; }
    const text = cur[0]; if (label !== text) { const show = label === null; label = text; use.innerHTML = `<kbd>E</kbd><span>${text}</span>${cur[2] && taught < 3 ? '<span class="hold">hold</span>' : ''}`; use.classList.toggle('ring', !!cur[2]); if (show) use.style.display = 'flex'; w0 = use.offsetWidth; h0 = use.offsetHeight; seekT = 0; }
    if (cur[2]) { if (ring > 0 && !use.dataset.p) taught++; use.style.setProperty('--p', ring.toFixed(2)); use.dataset.p = ring > 0 ? 1 : ''; }
    const H = H0, WW = W0; if (G.mode === 'inside') { const q = G.inner.target; if (q && !body.contains('lean')) { v.set(q.x, q.y, q.z).project(camera); pip.style.display = v.z < 1 ? 'block' : 'none'; pip.style.transform = `translate(${((v.x * .5 + .5) * WW).toFixed(1)}px,${((.5 - v.y * .5) * H).toFixed(1)}px) rotate(45deg)`; } else pip.style.display = 'none'; use.style.transform = touch ? '' : `translate(${(WW - w0) / 2 | 0}px,${(body.contains('lean') ? H * .76 + 30 : H * .5 + 76) | 0}px)`; return; }
    if ((seekT -= dt) < 0) { seekT = .15; seek(text.replace(/^<i.*?<\/i>/s, '')); }
    const hx = player.x, hz = player.z; if (at.on) v.set(at.x, at.y + at.h, at.z); else v.set(hx, player.y + 2.5, hz); v.project(camera); let x = (v.x * .5 + .5) * WW, y = (.5 - v.y * .5) * H;
    if (touch) { pip.style.display = at.on && !folk ? 'block' : 'none'; pip.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px) rotate(45deg)`; use.style.transform = ''; return; }
    /* never over the hero's head */
    v.set(hx, player.y + 2.05, hz).project(camera); const px = (v.x * .5 + .5) * WW, py = (.5 - v.y * .5) * H; if (Math.abs(px - x) < w0 / 2 + 20 && y > py - 6 && y - h0 < py + 60) y = py - 8;
    x = clamp(x - w0 / 2, 12, WW - w0 - 12); y = clamp(y - h0 - 8, 84, H - h0 - 104); use.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
  }

  /* ---- the marker: over the place itself, or at the edge of the screen on the way to it ---- */
  let zl = 1e9, zb = 0; const mark = $('goal'), arrow = mark.querySelector('u'), far = mark.querySelector('b'); let goal = null, goalT = 0, shown = false, off = null, said = '';
  function lead(dt, live) {
    if ((goalT -= dt) < 0) { goalT = .3; goal = live && S.mark !== false && G.mode === 'surface' ? G.goal() : null; }
    const d = goal ? Math.hypot(goal[0] - player.x, goal[1] - player.z) : 0, on = !!goal && live && d > 3.6; if (on !== shown) { shown = on; mark.style.display = on ? 'block' : 'none'; } if (!on) return;
    const H = H0, WW = W0, tall = H > WW; v.set(goal[0], world.groundY(goal[0], goal[1]) + (goal[2] || 3), goal[1]).project(camera); let x = (v.x * .5 + .5) * WW, y = (.5 - v.y * .5) * H; const cx = WW / 2, cy = H * (tall ? .53 : .5), rx = WW / 2 - 40, ry = H * (tall ? .24 : .5) - (tall ? 0 : 112);
    const out = v.z > 1 || ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 > 1; if (out) { const yaw = G.view.sy, dx = goal[0] - player.x, dz = goal[1] - player.z, sx = dx * Math.cos(yaw) - dz * Math.sin(yaw), sy = dx * Math.sin(yaw) + dz * Math.cos(yaw), a = Math.atan2(sy, sx); x = cx + Math.cos(a) * rx; y = cy + Math.sin(a) * ry; arrow.style.setProperty('--a', (a + Math.PI / 2).toFixed(3) + 'rad'); }
    if (x > zl - 14 && y < zb + 14) { y = zb + 14; if (H < 500 && y > H * .6) y = H * .6; }
    if (out !== off) { off = out; mark.classList.toggle('off', out); } const t = Math.round(d) + ' m'; if (t !== said) { said = t; far.textContent = t; } mark.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
  }

  /* ---- once a frame ---- */
  let keyFor = 'surface';
  let talking = false, zoneT = 0;
  function update(dt, cur, ring) { const t = !!G.people.cur; if (t !== talking) { talking = t; body.toggle('talking', t); } if ((zoneT -= dt) < 0) { zoneT = .3; const r = $('quest').getBoundingClientRect(), m = $('mini').getBoundingClientRect(); zl = Math.min(r.left, m.left) - 8; zb = Math.max(r.bottom, m.bottom) + 12; G.people.zone(zl, zb); if (keyFor !== G.mode && !touch) { keyFor = G.mode; $('bMenu').lastChild.textContent = keyFor === 'cave' ? 'Esc' : 'Tab'; } } prompt(cur, ring, dt); lead(dt, !t && !G.paused && !G.scene); }
  /* keys 1 to 4 take a tool in hand, 5 to 9 use a quick thing */
  const key = n => { if (n <= 4) { hold(TOOLS[n - 1][0]); sfx.tick(); } else quick(n - 5); };
  const cycle = d => { const i = TOOLS.findIndex(t => t[0] === S.tool); hold(TOOLS[(i + d + TOOLS.length) % TOOLS.length][0]); sfx.tick(); };
  return { cycle, toast, banner, bar, update, key, quick, hold, again: () => { sig = ''; bar(); }, get tool() { return S.tool; }, get anchor() { return at; } };
}

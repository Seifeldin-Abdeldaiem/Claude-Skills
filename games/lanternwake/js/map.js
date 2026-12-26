/* The small map in the corner and the big one behind M.
   North is always up. The arrow is you and points where you walk; the pale fan is where you are looking.
   Places are small pictures, the same ones on both maps. The gold marker is what you are meant to do next, and it waits at the edge when it is far away. */
import { I } from './icons.js';
import { hyp } from './mb.js';

const pic = k => { const m = new Image(); m.src = 'data:image/svg+xml,' + encodeURIComponent(I[k].replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" ')); return m; };

export function initMap(G) {
  /* the big map: how far in, and which place is in the middle */
  const V = { k: 1, x: 0, z: 0, pick: null }, clampV = () => { V.k = Math.max(1, Math.min(6, V.k)); const h = G.W.H / V.k, m = G.W.H - h; V.x = Math.max(-m, Math.min(m, V.x)); V.z = Math.max(-m, Math.min(m, V.z)); };
  const { W, world, S, player, HALL, SPOTS } = G, pics = {}, art = k => pics[k] ??= pic(k), R = 31; /* how many steps the small map reaches */
  const marks = () => [
    ...W.SHRINES.map((s, i) => ({ x: s.x, z: s.z, k: 'torii', c: G.town().lit[i] ? '#d9912b' : '#59616c', dim: !G.town().lit[i] })),
    { x: W.CAVE.x, z: W.CAVE.z, k: 'cave', c: '#5a3a86' }, { x: W.WOOD.x, z: W.WOOD.z, k: 'gloam', c: '#1f4a48' }, { x: W.SMITH.x, z: W.SMITH.z, k: 'pick', c: '#8a3f2a' }, { x: W.INN.x, z: W.INN.z, k: 'tea', c: '#4b6b3a' },
    { x: HALL.x, z: HALL.z, k: 'soup', c: '#b0541e' }, { x: W.LAND.x + W.LAND.w / 2, z: W.LAND.z + W.LAND.d / 2, k: 'home', c: '#3f7a3a' }, ...(G.lairs?.marks() || []), ...(G.shops?.marks() || []),
  ].filter(q => q.tip || G.travel.fog.seen(q.x, q.z));
  /* clouds over whatever nobody has walked yet: soft puffs, drawn once and again only when more country is known */
  let veil = null, veilN = -1; const puff = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), f = g.createRadialGradient(32, 32, 4, 32, 32, 32); f.addColorStop(0, 'rgba(255,255,255,1)'); f.addColorStop(.45, 'rgba(255,255,255,.8)'); f.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = f; g.fillRect(0, 0, 64, 64); return c; })();
  const clouds = () => {
    const F = G.travel.fog; if (veil && veilN === F.n) return veil; veilN = F.n; veil ??= document.createElement('canvas'); veil.width = veil.height = 768; const g = veil.getContext('2d'), rnd = (i, j, k) => { const v = Math.sin(i * 127.1 + j * 311.7 + k * 74.7) * 43758.5; return v - Math.floor(v); };
    /* a dim bed, then rounded heaps lit from the upper left */
    for (const [dx, dy, r0, al] of [[0, 0, 26, 1], [5, 6, 15, .5], [-3, -4, 13, .55]]) for (let j = 0; j < 48; j++) for (let i = 0; i < 48; i++) if (!F.on[j * 48 + i]) { const a = rnd(i, j, dx), b = rnd(j, i, dy + 3); if (r0 < 20 && a < .35) continue; const r = r0 * (.8 + b * .5); g.globalAlpha = al * (.7 + a * .3); g.drawImage(puff, i * 16 + 8 + dx - r + (b - .5) * 14, j * 16 + 8 + dy - r + (a - .5) * 14, r * 2, r * 2); if (r0 === 26) continue; }
    const q = document.createElement('canvas'); q.width = q.height = 768; const h = q.getContext('2d'); h.fillStyle = '#c9a468'; h.fillRect(0, 0, 768, 768); for (let n = 0; n < 900; n++) { const x = rnd(n, 1, 5) * 768, y = rnd(n, 2, 6) * 768, r = 16 + rnd(n, 3, 7) * 34; h.globalAlpha = .16; h.drawImage(puff, x - r, y - r * .62, r * 2, r * 1.24); }
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-in'; g.drawImage(q, 0, 0); g.globalCompositeOperation = 'source-over'; return veil; };
  function stone(g, x, y, r, on, sel) { g.save(); g.translate(x, y); if (sel) { g.fillStyle = 'rgba(143,232,255,.35)'; g.beginPath(); g.arc(0, 0, r * 2.1, 0, 7); g.fill(); } g.beginPath(); g.moveTo(-r * .62, r); g.lineTo(-r * .5, -r * .7); g.quadraticCurveTo(0, -r * 1.35, r * .5, -r * .7); g.lineTo(r * .62, r); g.closePath(); g.lineJoin = 'round'; g.lineWidth = r * .5; g.strokeStyle = '#1c0f0a'; g.stroke(); g.fillStyle = on ? '#59d4f2' : '#6c6a70'; g.fill(); g.lineWidth = r * .2; g.strokeStyle = on ? '#eafcff' : '#9b989e'; g.beginPath(); g.moveTo(0, -r * .5); g.lineTo(0, r * .55); g.moveTo(-r * .28, -r * .1); g.lineTo(0, -r * .5); g.lineTo(r * .28, -r * .1); g.stroke(); g.restore(); }

  /* the arrow is drawn pointing north, then turned. face 0 looks south */
  function arrow(g, x, y, face, r, fill = '#ffffff', rim = '#24120b') {
    g.save(); g.translate(x, y); g.rotate(Math.PI - face); g.beginPath(); g.moveTo(0, -r); g.lineTo(r * .74, r * .82); g.lineTo(0, r * .42); g.lineTo(-r * .74, r * .82); g.closePath();
    g.lineJoin = 'round'; g.lineWidth = r * .5; g.strokeStyle = rim; g.stroke(); g.fillStyle = fill; g.fill(); g.restore();
  }
  function fan(g, x, y, yaw, r) { g.save(); g.translate(x, y); g.rotate(-yaw); const f = g.createRadialGradient(0, 0, 0, 0, 0, r); f.addColorStop(0, 'rgba(255,244,210,.50)'); f.addColorStop(1, 'rgba(255,244,210,0)'); g.fillStyle = f; g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, r, -Math.PI / 2 - .5, -Math.PI / 2 + .5); g.closePath(); g.fill(); g.restore(); }

  /* The small map is drawn many times a second, and scaling the whole island for that stalls some machines for half a second. So a piece of it, twice as wide
     as the round window and already at its size, is kept in ordinary memory and only cut anew after a walk of some twenty steps. */
  const quick = { willReadFrequently: true }, sheet = (w, h = w) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  let bit = null, bitOf = null, bitX = 0, bitY = 0, flat = null, flatOf = null, dusk = null;
  function piece(src, x, y, k, w) {
    bit ??= sheet(w * 2); if (bitOf === src && Math.abs(x - bitX) * k < w * .42 && Math.abs(y - bitY) * k < w * .42) return bit;
    /* a plain copy of the island first: the one it is painted on may live in the graphics card */
    if (flatOf !== src) { flat ??= sheet(8); flat.width = src.width; flat.height = src.height; flat.getContext('2d', quick).drawImage(src, 0, 0); flatOf = src; }
    bitOf = src; bitX = x; bitY = y; const b = bit.getContext('2d', quick), s = w * 2 / k; b.fillStyle = G.mode === 'cave' ? '#120d0c' : '#16414c'; b.fillRect(0, 0, w * 2, w * 2); const sx = x - s / 2, sy = y - s / 2, x0 = Math.max(0, sx), y0 = Math.max(0, sy), x1 = Math.min(src.width, sx + s), y1 = Math.min(src.height, sy + s); b.imageSmoothingEnabled = true; if (x1 > x0 && y1 > y0) b.drawImage(flat, x0, y0, x1 - x0, y1 - y0, (x0 - sx) * k, (y0 - sy) * k, (x1 - x0) * k, (y1 - y0) * k); return bit;
  }
  const rim = w => { if (dusk?.width === w) return dusk; dusk = sheet(w); const g = dusk.getContext('2d', quick), c = w / 2, v = g.createRadialGradient(c, c, c * .72, c, c, c); v.addColorStop(0, 'rgba(12,6,4,0)'); v.addColorStop(1, 'rgba(12,6,4,.62)'); g.fillStyle = v; g.fillRect(0, 0, w, w); return dusk; };
  let miniPx = 0; addEventListener('resize', () => miniPx = 0);
  function draw(canvas, full) {
    const g = canvas.getContext('2d', full ? undefined : quick), w = canvas.width, level = G.level, cave = G.mode === 'cave', src = cave ? level.map : world.map, px = full ? w / (canvas.clientWidth || 700) : miniPx ||= w / (canvas.clientWidth || 170); /* canvas pixels in one pixel on screen */
    const m = cave ? level.mapScale : 2, o = cave ? level.mapHalf : W.H * 2, wide = full && !cave, span = wide ? src.width / V.k : full ? src.width : R * 2 * m, k = w / span, ox = wide ? V.x * m + o - span / 2 : full ? 0 : player.x * m + o - span / 2, oy = wide ? V.z * m + o - span / 2 : full ? 0 : player.z * m + o - span / 2;
    const X = x => (x * m + o - ox) * k, Y = z => (z * m + o - oy) * k, c = w / 2;
    g.setTransform(1, 0, 0, 1, 0, 0); g.imageSmoothingEnabled = true; if (full) { g.fillStyle = cave ? '#120d0c' : '#16414c'; g.fillRect(0, 0, w, w); g.drawImage(src, -ox * k, -oy * k, src.width * k, src.height * k); }
    else { const x = ox + span / 2, y = oy + span / 2, p = piece(src, x, y, k, w); g.drawImage(p, (x - bitX) * k + w / 2, (y - bitY) * k + w / 2, w, w, 0, 0, w, w); g.drawImage(rim(w), 0, 0); }
    const dot = (x, y, col, r) => { g.fillStyle = '#20100a'; g.beginPath(); g.arc(x, y, (r + 1.5) * px, 0, 7); g.fill(); g.fillStyle = col; g.beginPath(); g.arc(x, y, r * px, 0, 7); g.fill(); };
    const badge = (x, y, q, r) => { r *= px; g.globalAlpha = q.dim ? .82 : 1; g.fillStyle = 'rgba(28,14,9,.9)'; g.beginPath(); g.arc(x, y, r + 1.6 * px, 0, 7); g.fill(); g.fillStyle = q.c; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); const i = art(q.k); if (i.complete && i.naturalWidth) g.drawImage(i, x - r * .8, y - r * .8, r * 1.6, r * 1.6); g.globalAlpha = 1; };
    /* something you may be looking for: in its place if the map reaches that far, otherwise at the edge with a small arrow towards it */
    const goal = (x, z, col, size = 5) => { let a = X(x), b = Y(z); const d = hyp(a - c, b - c), lim = c - 13 * px; if (!full && d > lim) { const u = (a - c) / d, v = (b - c) / d; a = c + u * lim; b = c + v * lim; arrow(g, a + u * 5.5 * px, b + v * 5.5 * px, Math.atan2(u, v), 5.2 * px, col); } dot(a, b, col, size); };
    if (wide) { g.globalAlpha = .58; g.drawImage(clouds(), -ox * k, -oy * k, src.width * k, src.height * k); g.globalAlpha = 1; }
    if (!cave) {
      for (const v of G.people.V) if (S.folk[v.id]?.met && !v.hidden) dot(X(v.x), Y(v.z), '#ff9ab8', full ? 3 : 2.6);
      for (const p of SPOTS) if (full && S.seen.includes(p.id)) dot(X(p.x), Y(p.z), '#b8f0c8', 3);
      for (const q of marks()) badge(X(q.x), Y(q.z), q, full ? 12 : 9.5);
      for (const s of G.spirits) if (s.state === 'wait') dot(X(s.x), Y(s.z), '#70e8ff', 2.4);
      for (const [x, z, col] of G.eggs.dots()) goal(x, z, col, 3); { const f = G.fest?.dot(); if (f) dot(X(f[0]), Y(f[1]), f[2], 4); }
      /* names go on last, and step up out of the way of a picture */
      for (const q of G.travel.ways) { const on = G.travel.knows(q.id); if (full || on) stone(g, X(q.x), Y(q.z), (full ? 9 : 7) * px, on, full && V.pick === q.id); }
      /* no name may lie on another: the wide countries come first, the rest show when you look closer */
      if (full) { const fs = 14 * px, M = marks(), put = []; g.font = `800 ${fs}px Nunito, sans-serif`; g.textAlign = 'center'; g.lineWidth = fs * .26; g.lineJoin = 'round';
        const NAMES = [...W.PLACES.filter(p => !p.far), ...(V.k > 1.8 && G.shops?.names() || [])].sort((a, b) => b.r - a.r); for (const p of NAMES) { { const on = G.travel.fog.seen(p.x, p.z); g.fillStyle = on ? '#fff1d2' : '#4a2c1a'; g.strokeStyle = on ? '#1c0f0a' : 'rgba(243,222,176,.85)'; } const h = g.measureText(p.name).width / 2; let a = X(p.x), b = Y(p.z) - 16 * px; if (a < -h || a > w + h || b < 0 || b > w + fs) continue; a = Math.max(h + 5 * px, Math.min(w - h - 5 * px, a)); b = Math.max(fs + 3 * px, b); for (const q of M) { const u = X(q.x), v = Y(q.z); if (Math.abs(u - a) < h + 13 * px && Math.abs(v - b + fs * .35) < 20 * px) b = v - 18 * px; } if (put.some(q => Math.abs(q[0] - a) < q[2] + h + 4 * px && Math.abs(q[1] - b) < fs * 1.12)) continue; put.push([a, b, h]); g.strokeText(p.name, a, b); g.fillText(p.name, a, b); } }
    } else {
      for (const z of level.zombies) if (hyp(z.x - player.x, z.z - player.z) < 17) dot(X(z.x), Y(z.z), '#ff6a4e', z.t.elder ? 3.4 : 2.4);
      if (level.forage) for (const f of level.forage) if (!f.got && hyp(f.x - player.x, f.z - player.z) < 15) { const i = art(f.k), r = 9 * px; g.drawImage(i, X(f.x) - r, Y(f.z) - r, r * 2, r * 2); }
      goal(level.up.x, level.up.z, '#ffd080', 3.6); if (full || hyp(level.down.x - player.x, level.down.z - player.z) < R) goal(level.down.x, level.down.z, '#50ffd0', 3.6);
    }
    for (const [x, z, col] of G.goals()) goal(x, z, col, 5);
    for (const p of G.net.mates()) { goal(p.x, p.z, p.hue, 4); }
    const x = X(player.x), y = Y(player.z); fan(g, x, y, G.view.sy ?? G.view.yaw, (full ? 34 : 40) * px); arrow(g, x, y, player.face, (full ? 11 : 10.5) * px);
    if (!full) { g.font = `800 ${12 * px}px Nunito, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 4 * px; g.lineJoin = 'round'; g.strokeStyle = '#1c0f0a'; g.strokeText('N', c, 11 * px); g.fillStyle = '#ffe2ab'; g.fillText('N', c, 11 * px); g.textBaseline = 'alphabetic'; }
  }
  /* what the pictures mean, under the big map */
  const key = () => [['<svg viewBox="0 0 32 32"><path d="M16 3 26 27 16 21 6 27z" fill="#fff" stroke="#24120b" stroke-width="3" stroke-linejoin="round"/></svg>', 'You', '#0000'], [I.soup, 'Your kitchen', '#b0541e'], [I.home, 'Your land', '#3f7a3a'], [I.pick, 'Smithy', '#8a3f2a'], [I.tea, 'Inn', '#4b6b3a'], [I.torii, 'Shrine', '#d9912b'], [I.cave, 'The Hollow', '#5a3a86'], [I.gloam, 'The Gloamwood', '#1f4a48'], ['<svg viewBox="0 0 32 32"><path d="M9 28 10 10q6-9 12 0l1 18z" fill="#59d4f2" stroke="#1c0f0a" stroke-width="3" stroke-linejoin="round"/></svg>', 'Waystone: tap to travel', '#0000'], [I.sh_lamp, 'Small shops', '#f6e7c6']].map(([s, n, c]) => `<span><i style="background:${c}">${s}</i>${n}</span>`).join('') + '<span><i class="g"></i>What to do next</span>';
  /* ---- the big map under the hand: drag, pinch, wheel, and a tap on a lit stone ---- */
  const big = document.getElementById('bigC'), box = document.getElementById('bigmap'), bar = document.createElement('div'); bar.id = 'mapbar'; bar.innerHTML = '<button data-z="-1" aria-label="Zoom out">−</button><button data-z="1" aria-label="Zoom in">+</button><button data-z="0" aria-label="Show where I am">◎</button><button class="go" hidden></button>'; const goB = bar.querySelector('.go'), css = document.createElement('style');
  css.textContent = '#bigmap.modal canvas{width:min(92vw,76vh);height:min(92vw,76vh)}#mapbar{display:flex;flex-wrap:wrap;justify-content:center;gap:8px;flex:0 0 auto;width:100%;padding:2px 0 6px}#mapbar button{min-width:46px;height:46px;border-radius:23px;padding:0 14px;font-size:20px;font-weight:800;background:#3a261d;color:#ffe8c0;border:2px solid #6b4a36}#mapbar .go{font-size:15px;background:#1f6f86;border-color:#8fe8ff;color:#fff;height:auto;min-height:46px;max-width:100%}#mapbar [hidden]{display:none}#bigC{touch-action:none;cursor:grab}@media (max-height:480px){#bigmap.modal canvas{width:92vh;height:92vh}#bigmap.modal .key{display:block;position:absolute;right:calc(14px + env(safe-area-inset-right));bottom:12px;width:calc(50vw - 46vh - 30px)}#bigmap.modal .key>span{display:none}}'; document.head.append(css); 
  const ptr = new Map(); let moved = 0, pinch = 0; const paint = () => draw(big, true), caveOn = () => G.mode === 'cave', unit = () => G.W.H * 2 / V.k / (big.clientWidth || 700), choose = id => { V.pick = id; const w = G.travel.ways.find(q => q.id === id); goB.hidden = !w; if (w) goB.textContent = `Travel to ${w.n}`; };
  const zoom = (f, cx = 0, cy = 0) => { const u = unit(); V.k *= f; V.k = Math.max(1, Math.min(6, V.k)); const v = unit(); V.x += cx * (u - v); V.z += cy * (u - v); clampV(); paint(); };
  big.addEventListener('pointerdown', e => { big.setPointerCapture?.(e.pointerId); ptr.set(e.pointerId, [e.clientX, e.clientY]); if (ptr.size === 1) moved = 0; pinch = 0; });
  big.addEventListener('pointermove', e => { const p = ptr.get(e.pointerId); if (!p || caveOn()) return; const dx = e.clientX - p[0], dy = e.clientY - p[1]; p[0] = e.clientX; p[1] = e.clientY; moved += Math.abs(dx) + Math.abs(dy);
    if (ptr.size === 1) { const u = unit(); V.x -= dx * u; V.z -= dy * u; clampV(); paint(); } else if (ptr.size === 2) { const [a, b] = [...ptr.values()], d = hyp(a[0] - b[0], a[1] - b[1]), r = big.getBoundingClientRect(); if (pinch) zoom(d / pinch, (a[0] + b[0]) / 2 - r.left - r.width / 2, (a[1] + b[1]) / 2 - r.top - r.height / 2); pinch = d; } });
  const lift = e => { if (!ptr.delete(e.pointerId)) return; pinch = 0; if (e.type !== 'pointerup' || ptr.size || moved > 9 || caveOn()) return; const r = big.getBoundingClientRect(), u = unit(), x = V.x + (e.clientX - r.left - r.width / 2) * u, z = V.z + (e.clientY - r.top - r.height / 2) * u; let best = null, bd = 24 * u; for (const q of G.travel.known()) { const d = hyp(q.x - x, q.z - z); if (d < bd) { bd = d; best = q.id; } } choose(best); paint(); };
  big.addEventListener('pointerup', lift); big.addEventListener('pointercancel', lift); big.addEventListener('click', e => e.stopPropagation()); bar.addEventListener('click', e => { e.stopPropagation(); const b = e.target.closest('button'); if (!b) return; if (b === goB) { const id = V.pick; box.click(); G.travel.go(id); return; } const z = +b.dataset.z; if (z) zoom(z > 0 ? 1.5 : 1 / 1.5); else { V.k = Math.max(V.k, 2.6); V.x = player.x; V.z = player.z; clampV(); paint(); } });
  box.addEventListener('wheel', e => { if (caveOn()) return; e.preventDefault(); e.stopPropagation(); const r = big.getBoundingClientRect(); zoom(Math.exp(-Math.max(-60, Math.min(60, e.deltaY)) * .004), e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2); }, { passive: false });
  /* the map opens on the whole island: first where you could go, then a closer look */
  const open = () => { const cave = caveOn(); bar.hidden = cave; bar.style.display = cave ? 'none' : ''; choose(null); ptr.clear(); V.k = 1; V.x = player.x; V.z = player.z; clampV(); };
  /* whoever puts the map up, it starts afresh; the buttons sit above the list of pictures */
  new MutationObserver(() => { const on = box.classList.contains('on'); if (on === up) return; up = on; if (!on) return; document.getElementById('mapkey')?.prepend(bar); open(); paint(); }).observe(box, { attributes: true, attributeFilter: ['class'] }); let up = false;
  return { draw, key, open, V, choose, use: t => { G = Object.create(G, { travel: { value: t } }); } };
}

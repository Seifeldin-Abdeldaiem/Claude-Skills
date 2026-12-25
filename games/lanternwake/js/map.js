/* The small map in the corner and the big one behind M.
   North is always up. The arrow is you and points where you walk; the pale fan is where you are looking.
   Places are small pictures, the same ones on both maps. The gold marker is what you are meant to do next, and it waits at the edge when it is far away. */
import { I } from './icons.js';

const pic = k => { const m = new Image(); m.src = 'data:image/svg+xml,' + encodeURIComponent(I[k].replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" ')); return m; };

export function initMap(G) {
  const { W, world, S, player, HALL, SPOTS } = G, pics = {}, art = k => pics[k] ??= pic(k), R = 31; /* how many steps the small map reaches */
  const marks = () => [
    ...W.SHRINES.map((s, i) => ({ x: s.x, z: s.z, k: 'torii', c: G.town().lit[i] ? '#d9912b' : '#59616c', dim: !G.town().lit[i] })),
    { x: W.CAVE.x, z: W.CAVE.z, k: 'cave', c: '#5a3a86' }, { x: W.WOOD.x, z: W.WOOD.z, k: 'gloam', c: '#1f4a48' }, { x: W.SMITH.x, z: W.SMITH.z, k: 'pick', c: '#8a3f2a' }, { x: W.INN.x, z: W.INN.z, k: 'tea', c: '#4b6b3a' },
    { x: HALL.x, z: HALL.z, k: 'soup', c: '#b0541e' }, { x: W.LAND.x + W.LAND.w / 2, z: W.LAND.z + W.LAND.d / 2, k: 'home', c: '#3f7a3a' },
  ];
  /* the arrow is drawn pointing north, then turned. face 0 looks south */
  function arrow(g, x, y, face, r, fill = '#ffffff', rim = '#24120b') {
    g.save(); g.translate(x, y); g.rotate(Math.PI - face); g.beginPath(); g.moveTo(0, -r); g.lineTo(r * .74, r * .82); g.lineTo(0, r * .42); g.lineTo(-r * .74, r * .82); g.closePath();
    g.lineJoin = 'round'; g.lineWidth = r * .5; g.strokeStyle = rim; g.stroke(); g.fillStyle = fill; g.fill(); g.restore();
  }
  function fan(g, x, y, yaw, r) { g.save(); g.translate(x, y); g.rotate(-yaw); const f = g.createRadialGradient(0, 0, 0, 0, 0, r); f.addColorStop(0, 'rgba(255,244,210,.50)'); f.addColorStop(1, 'rgba(255,244,210,0)'); g.fillStyle = f; g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, r, -Math.PI / 2 - .5, -Math.PI / 2 + .5); g.closePath(); g.fill(); g.restore(); }

  function draw(canvas, full) {
    const g = canvas.getContext('2d'), w = canvas.width, level = G.level, cave = G.mode === 'cave', src = cave ? level.map : world.map, px = w / (canvas.clientWidth || (full ? 700 : 170)); /* canvas pixels in one pixel on screen */
    const m = cave ? level.mapScale : 2, o = cave ? level.mapHalf : W.H * 2, span = full ? src.width : R * 2 * m, k = w / span, ox = full ? 0 : player.x * m + o - span / 2, oy = full ? 0 : player.z * m + o - span / 2;
    const X = x => (x * m + o - ox) * k, Y = z => (z * m + o - oy) * k, c = w / 2;
    g.setTransform(1, 0, 0, 1, 0, 0); g.imageSmoothingEnabled = true; g.fillStyle = cave ? '#120d0c' : '#16414c'; g.fillRect(0, 0, w, w); g.drawImage(src, -ox * k, -oy * k, src.width * k, src.height * k);
    if (!full) { const v = g.createRadialGradient(c, c, c * .72, c, c, c); v.addColorStop(0, 'rgba(12,6,4,0)'); v.addColorStop(1, 'rgba(12,6,4,.62)'); g.fillStyle = v; g.fillRect(0, 0, w, w); }
    const dot = (x, y, col, r) => { g.fillStyle = '#20100a'; g.beginPath(); g.arc(x, y, (r + 1.5) * px, 0, 7); g.fill(); g.fillStyle = col; g.beginPath(); g.arc(x, y, r * px, 0, 7); g.fill(); };
    const badge = (x, y, q, r) => { r *= px; g.globalAlpha = q.dim ? .82 : 1; g.fillStyle = 'rgba(28,14,9,.9)'; g.beginPath(); g.arc(x, y, r + 1.6 * px, 0, 7); g.fill(); g.fillStyle = q.c; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); const i = art(q.k); if (i.complete && i.naturalWidth) g.drawImage(i, x - r * .8, y - r * .8, r * 1.6, r * 1.6); g.globalAlpha = 1; };
    /* something you may be looking for: in its place if the map reaches that far, otherwise at the edge with a small arrow towards it */
    const goal = (x, z, col, size = 5) => { let a = X(x), b = Y(z); const d = Math.hypot(a - c, b - c), lim = c - 13 * px; if (!full && d > lim) { const u = (a - c) / d, v = (b - c) / d; a = c + u * lim; b = c + v * lim; arrow(g, a + u * 5.5 * px, b + v * 5.5 * px, Math.atan2(u, v), 5.2 * px, col); } dot(a, b, col, size); };
    if (!cave) {
      for (const v of G.people.V) if (S.folk[v.id]?.met && !v.hidden) dot(X(v.x), Y(v.z), '#ff9ab8', full ? 3 : 2.6);
      for (const p of SPOTS) if (full && S.seen.includes(p.id)) dot(X(p.x), Y(p.z), '#b8f0c8', 3);
      for (const q of marks()) badge(X(q.x), Y(q.z), q, full ? 12 : 9.5);
      for (const s of G.spirits) if (s.state === 'wait') dot(X(s.x), Y(s.z), '#70e8ff', 2.4);
      for (const [x, z, col] of G.eggs.dots()) goal(x, z, col, 3); { const f = G.fest?.dot(); if (f) dot(X(f[0]), Y(f[1]), f[2], 4); }
      /* names go on last, and step up out of the way of a picture */
      if (full) { const fs = 14.5 * px, M = marks(); g.font = `800 ${fs}px Nunito, sans-serif`; g.textAlign = 'center'; g.lineWidth = fs * .3; g.lineJoin = 'round'; g.strokeStyle = '#1c0f0a'; g.fillStyle = '#ffe8c0'; for (const p of W.PLACES) { const a = X(p.x), h = g.measureText(p.name).width / 2; let b = Y(p.z - 9); for (const q of M) { const u = X(q.x), v = Y(q.z); if (Math.abs(u - a) < h + 13 * px && Math.abs(v - b + fs * .35) < 20 * px) b = v - 18 * px; } g.strokeText(p.name, a, b); g.fillText(p.name, a, b); } }
    } else {
      for (const z of level.zombies) if (Math.hypot(z.x - player.x, z.z - player.z) < 17) dot(X(z.x), Y(z.z), '#ff6a4e', z.t.elder ? 3.4 : 2.4);
      if (level.forage) for (const f of level.forage) if (!f.got && Math.hypot(f.x - player.x, f.z - player.z) < 15) { const i = art(f.k), r = 9 * px; g.drawImage(i, X(f.x) - r, Y(f.z) - r, r * 2, r * 2); }
      goal(level.up.x, level.up.z, '#ffd080', 3.6); if (full || Math.hypot(level.down.x - player.x, level.down.z - player.z) < R) goal(level.down.x, level.down.z, '#50ffd0', 3.6);
    }
    for (const [x, z, col] of G.goals()) goal(x, z, col, 5);
    for (const p of G.net.mates()) { goal(p.x, p.z, p.hue, 4); }
    const x = X(player.x), y = Y(player.z); fan(g, x, y, G.view.sy ?? G.view.yaw, (full ? 34 : 40) * px); arrow(g, x, y, player.face, (full ? 11 : 10.5) * px);
    if (!full) { g.font = `800 ${12 * px}px Nunito, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 4 * px; g.lineJoin = 'round'; g.strokeStyle = '#1c0f0a'; g.strokeText('N', c, 11 * px); g.fillStyle = '#ffe2ab'; g.fillText('N', c, 11 * px); g.textBaseline = 'alphabetic'; }
  }
  /* what the pictures mean, under the big map */
  const key = () => [['<svg viewBox="0 0 32 32"><path d="M16 3 26 27 16 21 6 27z" fill="#fff" stroke="#24120b" stroke-width="3" stroke-linejoin="round"/></svg>', 'You', '#0000'], [I.soup, 'Your kitchen', '#b0541e'], [I.home, 'Your land', '#3f7a3a'], [I.pick, 'Smithy', '#8a3f2a'], [I.tea, 'Inn', '#4b6b3a'], [I.torii, 'Shrine', '#d9912b'], [I.cave, 'The Hollow', '#5a3a86'], [I.gloam, 'The Gloamwood', '#1f4a48']].map(([s, n, c]) => `<span><i style="background:${c}">${s}</i>${n}</span>`).join('') + '<span><i class="g"></i>What to do next</span>';
  return { draw, key };
}

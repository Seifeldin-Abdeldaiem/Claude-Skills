/* The little drawn marks of the shops: a sprout, a fish, a cup. The same drawing hangs on the sign, sits on the map and heads the shop's page.
   A mark is a list of [colour, points, strip]; points run from -1 to 1 with y up. A strip is a band with its two edges one after the other. */
const { sin, cos, PI } = Math, R = '#c8432f', D = '#5b3346', G = '#e0a13c', B = '#3f5b8c', L = '#6f8a45', W = '#fff3d8';
const el = (x, y, a, b, n = 14, r = 0) => Array.from({ length: n }, (_, i) => { const t = i / n * 2 * PI, u = cos(t) * a, v = sin(t) * b; return [x + u * cos(r) - v * sin(r), y + u * sin(r) + v * cos(r)]; });
const band = (n, f, w) => { const a = [], b = []; for (let i = 0; i <= n; i++) { const t = i / n, [x, y] = f(t), [u, v] = f(t + 1e-3), l = Math.hypot(u - x, v - y) || 1, k = (typeof w === 'function' ? w(t) : w) / l; a.push([x - (v - y) * k, y + (u - x) * k]); b.push([x + (v - y) * k, y - (u - x) * k]); } return [...a, ...b.reverse()]; };
const line = (x, y, u, v, w) => band(1, t => [x + (u - x) * t, y + (v - y) * t], w), arc = (x, y, r, a, b, w, n = 12) => band(n, t => [x + cos(a + (b - a) * t) * r, y + sin(a + (b - a) * t) * r], w);
const steam = (x, y, h, c = R) => [c, band(8, t => [x + sin(t * 6) * .10, y + t * h], t => .07 * sin(t * PI * .86 + .3)), 1];
export const MARK = {
  seeds: [[D, el(0, -.62, .52, .20)], [L, line(0, -.6, 0, .15, .06), 1], [L, el(-.36, .34, .44, .22, 14, -.55)], [L, el(.40, .46, .48, .24, 14, .6)]],
  fish: [[R, [[.45, 0], [.95, .5], [.82, 0], [.95, -.5]]], [R, el(-.12, 0, .72, .42, 18)], [W, el(-.48, .1, .1, .1, 8)], [W, arc(-.42, 0, .42, -.7, .7, .035, 6), 1]],
  tea: [[B, [[-.62, .05], [.52, .05], [.36, -.62], [-.46, -.62]]], [B, arc(.52, -.22, .24, -1.4, 1.4, .06, 8), 1], [G, [[-.78, -.70], [.68, -.70], [.55, -.82], [-.65, -.82]]], steam(-.26, .22, .6), steam(.14, .22, .7)],
  spring: [[R, arc(0, -.1, .72, PI * 1.08 - .55, PI * 1.92 + .55, .13, 16), 1], steam(-.36, -.35, .95), steam(0, -.35, 1.25), steam(.36, -.35, .95)],
  snow: [...[0, 1, 2].flatMap(i => { const a = i * PI / 3 + PI / 6, c = cos(a), s = sin(a); return [[B, line(-c * .86, -s * .86, c * .86, s * .86, .065), 1], ...[-1, 1].flatMap(q => [-1, 1].map(t => { const e = a + t * .8; return [B, line(q * c * .45, q * s * .45, q * (c * .45 + cos(e) * .3), q * (s * .45 + sin(e) * .3), .05), 1]; }))]; }), [R, el(0, 0, .15, .15, 8)]],
  whet: [[D, el(0, -.52, .82, .24, 16)], [B, [[-.86, .02], [.1, .1], [.62, .42], [.72, .72], [.2, .42], [-.8, .30]]], [G, line(-.86, .16, -.98, .15, .15), 1]],
  curio: [[D, [[-.95, 0], [-.5, .42], [0, .58], [.5, .42], [.95, 0], [.5, -.42], [0, -.58], [-.5, -.42]]], [W, [[-.74, 0], [-.4, .27], [0, .38], [.4, .27], [.74, 0], [.4, -.27], [0, -.38], [-.4, -.27]]], [R, el(0, 0, .28, .28, 12)], [D, el(0, 0, .12, .12, 8)]],
  pets: [[G, Array.from({ length: 18 }, (_, i) => { const t = i / 18 * 2 * PI; return [cos(t) * .56 * (1 - .16 * sin(t)), sin(t) * .78 - .02]; })], [R, el(-.18, .22, .13, .15, 8)], [R, el(.22, -.05, .16, .18, 8)], [R, el(-.14, -.40, .14, .15, 8)]],
  lamp: [[D, line(-.3, .72, .3, .72, .09), 1], [R, el(0, 0, .62, .68, 18)], [G, line(-.58, .25, .58, .25, .035), 1], [G, line(-.61, -.05, .61, -.05, .035), 1], [G, line(-.55, -.35, .55, -.35, .035), 1], [D, line(-.3, -.72, .3, -.72, .09), 1]],
  box: [['#e8772f', el(0, -.12, .74, .62, 18)], [L, Array.from({ length: 8 }, (_, i) => { const a = i / 8 * 2 * PI + .4, r = i % 2 ? .16 : .46; return [cos(a) * r, .36 + sin(a) * r * .6]; })], [D, line(0, .4, .06, .78, .05), 1]],
  tailor: [[R, [[-.92, .02], [-.7, .48], [-.3, .76], [0, .86], [.3, .76], [.7, .48], [.92, .02], [.62, .16], [.31, .02], [0, .16], [-.31, .02], [-.62, .16]]], [D, line(0, .1, 0, -.72, .05), 1], [D, arc(.16, -.72, .16, PI, 2 * PI, .05, 6), 1]],
  books: [[B, [[0, .42], [-.45, .56], [-.94, .44], [-.94, -.52], [-.45, -.40], [0, -.56]]], [B, [[0, .42], [.45, .56], [.94, .44], [.94, -.52], [.45, -.40], [0, -.56]]], [W, [[-.07, .28], [-.45, .40], [-.8, .32], [-.8, -.34], [-.45, -.24], [-.07, -.36]]], [W, [[.07, .28], [.45, .40], [.8, .32], [.8, -.34], [.45, -.24], [.07, -.36]]], [R, line(.45, .5, .45, -.1, .07), 1]],
  pickle: [[D, el(0, -.16, .70, .60, 16)], [G, [[-.5, .42], [.5, .42], [.42, .68], [-.42, .68]]], [R, el(0, -.16, .30, .30, 10)], [L, el(.14, .10, .22, .09, 8, .5)]],
  wagon: [[G, band(18, t => { const a = 1.05 + t * 4.2; return [cos(a) * .62 - .06, sin(a) * .62]; }, t => .24 * sin(t * PI)), 1], [R, Array.from({ length: 10 }, (_, i) => { const a = i / 10 * 2 * PI + PI / 2, r = i % 2 ? .12 : .30; return [.42 + cos(a) * r, .12 + sin(a) * r]; })]],
};
/* as a picture for the page and the map */
export const markSvg = id => `<svg viewBox="-1.1 -1.1 2.2 2.2" aria-hidden="true">${MARK[id].map(([c, p]) => `<path d="M${p.map(([x, y]) => `${x.toFixed(2)} ${(-y).toFixed(2)}`).join('L')}z" fill="${c}"/>`).join('')}</svg>`;

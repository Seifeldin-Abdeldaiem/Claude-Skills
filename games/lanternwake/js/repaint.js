/* Gives a sculpted animal the same two washes of colour as everything drawn with the brush: a warm one in the light, a cooler one that leans to plum
   in the shade, long soft strokes along the body, and a paler belly. Its shape, its joints and its glow stay as they were. */
import { nz, ss, lerp, sin, max, min, abs } from './brush.js';
export function repaint(g, o = {}) {
  const p = g.attributes.position, n = g.attributes.normal, c = g.attributes.color, x = g.attributes.aux, t = g.attributes.uv, plum = o.plum || [.36, .25, .44], k = o.stroke ?? .16;
  for (let i = 0; i < p.count; i++) {
    const ly = x.getX(i); if (o.keep && ly > 13.5 && ly < 19.5) continue; /* woven patterns are the cloth's own */
    const X = p.getX(i), Y = p.getY(i), Z = p.getZ(i), up = n.getY(i), ao = x.getW(i), eye = x.getY(i) > 0, q = [c.getX(i), c.getY(i), c.getZ(i)].map(v => Math.pow(max(0, v), 1 / 2.2)), hi = max(...q), lo = min(...q), dark = 1 - ss(.10, .34, hi);
    /* strokes run down the coat, broad ones with fine ones inside */
    const s = eye ? 1 : (o.black ? 1 - .24 * dark : 1) * (1 + (1 - dark * .6) * k * ((nz(X * 9 + 11, Z * 9 + Y * 2.2 + 7) - .5) * 1.1 + (nz(X * 27 + 3, Z * 27 + Y * 6 + 5) - .5) * .7) + .05 * up), a = lerp(.72, 1, ao), warm = (hi - lo) * .10;
    const L = q.map((v, j) => min(1, v * s * [1.03 + warm * .4, 1.0, .97][j] + .012)), S = q.map((v, j) => lerp(v * [.60, .50, .66][j], plum[j] * (.35 + .75 * hi), .30) * a * (1 + (s - 1) * .8));
    c.setXYZ(i, ...L); t.setXY(i, S[0], S[2]); x.setX(i, o.thin && !eye ? 31 : 30); x.setW(i, S[1]);
  }
  return g;
}

/* What bends when somebody goes by: grass, bushes, door curtains, washing, lanterns. A small square of springs lies over the ground round the player, half a
   metre to a cell. Whoever passes presses it aside; it comes back slowly and swings a little past. The leaves and cloths read it on the graphics chip, so a
   thousand blades cost no more than one. Nothing is made anew while playing. */
import * as THREE from 'three';
import { U } from './gfx.js';

const N = 64, CELL = .5, SPAN = N * CELL, HALF = N / 2 - 2;
export function makeBend(player) {
  const bx = new Float32Array(N * N), bz = new Float32Array(N * N), sx = new Float32Array(N * N), sz = new Float32Array(N * N), vx = new Float32Array(N * N), vz = new Float32Array(N * N), px = new Uint8Array(N * N * 4).fill(128);
  const tex = new THREE.DataTexture(px, N, N, THREE.RGBAFormat); tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.magFilter = tex.minFilter = THREE.LinearFilter; tex.needsUpdate = true; U.uBend.value = tex; const on = U.uBendK.value;
  let cx = 1e9, cz = 0, busy = 0, acc = 0; const at = (i, j) => (j & N - 1) * N + (i & N - 1), wipe = k => { bx[k] = bz[k] = sx[k] = sz[k] = vx[k] = vz[k] = 0; };
  const byte = v => v <= -1 ? 1 : v >= 1 ? 255 : 128 + v * 127 | 0;
  /* a round thing at x, z going vx, vz: what is under it leans outward and along with it */
  function press(x, z, r, mx, mz, k = 1) {
    if (Math.abs(x - player.x) > SPAN * .45 || Math.abs(z - player.z) > SPAN * .45) return; const R = r + .55, i0 = Math.floor((x - R) / CELL), i1 = Math.ceil((x + R) / CELL), j0 = Math.floor((z - R) / CELL), j1 = Math.ceil((z + R) / CELL), v = Math.hypot(mx, mz), go = Math.min(1, v / 5);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const dx = (i + .5) * CELL - x, dz = (j + .5) * CELL - z, d = Math.hypot(dx, dz) || .01; if (d > R) continue; const w = (1 - d / R) * k, q = Math.min(1, w * 1.9), c = at(i, j), a = (dx / d * .8 + mx / (v + .3) * .55 * go) * q, b = (dz / d * .8 + mz / (v + .3) * .55 * go) * q; if (Math.hypot(bx[c], bz[c]) < Math.hypot(a, b) + .15) { bx[c] += (a - bx[c]) * .5; bz[c] += (b - bz[c]) * .5; } vx[c] += mx * w * .085; vz[c] += mz * w * .085; }
    busy = 3;
  }
  return {
    press,
    /* a blow or a gust in one place, that sets things swinging */
    knock(x, z, r, dx, dz) { const n = Math.ceil(r / CELL), i0 = Math.floor(x / CELL), j0 = Math.floor(z / CELL); if (Math.abs(x - player.x) > SPAN * .4 || Math.abs(z - player.z) > SPAN * .4) return; for (let j = -n; j <= n; j++) for (let i = -n; i <= n; i++) { const w = 1 - Math.hypot(i, j) * CELL / r; if (w > 0) { const c = at(i0 + i, j0 + j); vx[c] += dx * w; vz[c] += dz * w; } } busy = 3; },
    tick(dt) {
      const nx = Math.floor(player.x / CELL), nz = Math.floor(player.z / CELL);
      if (Math.abs(nx - cx) > HALF || Math.abs(nz - cz) > HALF) { for (let k = 0; k < N * N; k++) wipe(k); cx = nx; cz = nz; busy = .1; } else { /* the square walks along; what comes in on one side starts at rest */ while (cx !== nx) { const s = Math.sign(nx - cx); cx += s; for (let j = 0; j < N; j++) wipe(j * N + (cx + s * (N / 2 - 1) & N - 1)); } while (cz !== nz) { const s = Math.sign(nz - cz); cz += s; for (let i = 0; i < N; i++) wipe((cz + s * (N / 2 - 1) & N - 1) * N + i); } }
      if (busy <= 0) { on.x = 0; return; } busy -= dt; acc = Math.min(.05, acc + dt); if (acc < .008) return; const h = acc; acc = 0; const back = Math.exp(-h * 1.5), damp = Math.exp(-h * 2.1);
      for (let k = 0, p = 0; k < N * N; k++, p += 4) { if (bx[k] || bz[k] || sx[k] || sz[k] || vx[k] || vz[k]) { bx[k] *= back; bz[k] *= back; vx[k] = (vx[k] - sx[k] * 44 * h) * damp; vz[k] = (vz[k] - sz[k] * 44 * h) * damp; sx[k] += vx[k] * h; sz[k] += vz[k] * h; if (Math.abs(bx[k]) + Math.abs(bz[k]) + Math.abs(sx[k]) + Math.abs(sz[k]) + Math.abs(vx[k]) + Math.abs(vz[k]) < .006) wipe(k); } px[p] = byte(bx[k]); px[p + 1] = byte(bz[k]); px[p + 2] = byte(sx[k]); px[p + 3] = byte(sz[k]); }
      tex.needsUpdate = true; on.x = 1; on.y = 1 / SPAN;
    },
    lean(x, z, o) { const c = at(Math.floor(x / CELL), Math.floor(z / CELL)); o.x = bx[c]; o.z = bz[c]; o.sx = sx[c]; o.sz = sz[c]; return o; },
  };
}

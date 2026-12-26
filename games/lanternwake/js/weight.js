/* The weight of a body: what is underfoot decides how it sets off, turns and stops; hills pull; a jump has a take-off, an arc and a landing; water carries.
   Everything runs in steps of at most a 120th of a second, so 30, 60 and 120 pictures a second feel the same. Nothing here draws. */
import { hyp } from './mb.js';
import { walk, stride } from './step.js';
import { AFLOAT, CLIFF, climb } from './ramble.js';
import { initFeel } from './feel.js';
import { riverX } from './lands.js';

export const STEP = 1 / 120;
/* top: share of the full speed, go: how fast it is reached, stop: how fast it is lost, turn: how sharply you can bear off, hold: the steepest bank (metres up per metre) you can stand on */
export const SOIL = {
  stone: { top: 1, go: 1, stop: 1, turn: 1, hold: 9 }, wood: { top: 1, go: 1, stop: .95, turn: 1, hold: 9 }, grass: { top: .98, go: .92, stop: .85, turn: .95, hold: 1.0 }, sand: { top: .84, go: .62, stop: 1.15, turn: .85, hold: .74 },
  snow: { top: .86, go: .55, stop: .40, turn: .62, hold: .62 }, shallow: { top: .80, go: .55, stop: .80, turn: .80, hold: 9 }, deep: { top: .50, go: .22, stop: .20, turn: .45, hold: 9 }, cave: { top: 1, go: 1, stop: 1, turn: 1, hold: 9 },
};
/* the jump: height of a long and of a short press, and how heavy it is going up and coming down */
const HIGH = 1.22, UPG = 19.5, CUT = 46, DOWNG = 27, V0 = Math.sqrt(2 * HIGH * UPG), COYOTE = .11, EARLY = .13, LEDGE = .17;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, q = { x: 0, z: 0 };

/* how high the low things stand that somebody can jump over or on to. Found once from the models themselves */
export function measureTops(W) {
  for (const h of W.things()) {
    const e = h.m.elements, x = e[12], z = e[14], l = W.shapes.get(Math.floor(x / 4) * 1000 + Math.floor(z / 4)); if (!l) continue; let s = null; for (const o of l) if (!o.seen && Math.abs(o.x - x) < .3 && Math.abs(o.z - z) < .3) { s = o; break; } if (!s) continue;
    const g = W.models(h.name)[0][0]; if (!g.boundingBox) g.computeBoundingBox(); const y = e[13] + g.boundingBox.max.y * e[5], rise = y - W.hAt(x, z); s.seen = 1; if (rise > 0 && rise < 1.5) s.top = y - (/^rock/.test(h.name) ? rise * .16 : .02);
  }
}

export function makeBody({ player: P, W, sfx, on = {} }) {
  const feel = initFeel({ player: P }), soil = { ...SOIL.stone, name: 'stone', depth: 0 }; let feet = 0, jumpAt = 9, offAt = 9, down = false, vy = 0, air = false, high = 0, sx = 0, sz = 0, lx = P.x, lz = P.z, last = 0, side = 1, wasDeep = false, swimV = 0, aside = 0, flown = 0, last0 = 0;
  const slide = (p, r) => W().slide(p, r, feet);
  /* the ground as the body feels it: kerbs and steps become slopes, a narrow gap is stepped over, and a crate counts once you are on it */
  const span = (g, x, z, dx, dz) => Math.min(Math.max(g(x + dx, z + dz), g(x + dx * 2, z + dz * 2)), Math.max(g(x - dx, z - dz), g(x - dx * 2, z - dz * 2)));
  /* groundY keeps everybody else just under the surface; you go in properly */
  const bed = (x, z) => { const w = W(), y = w.groundY(x, z); return y === -.2 ? w.hAt(x, z) : y; };
  function floor(x, z) {
    const w = W(); if (!w.hAt) return 0; const g = bed; let y;
    const a0 = Math.sin(feel.way) * .35, b0 = Math.cos(feel.way) * .35, y0 = g(x, z), a = Math.max(y0, span(g, x, z, a0, b0), span(g, x, z, .35, 0), span(g, x, z, 0, .35)); y = a;
    if (P.go > .05) { const f = Math.max(g(x + a0, z + b0), Math.min(a, g(x + a0 * 2, z + b0 * 2))), b = Math.max(g(x - a0, z - b0), Math.min(a, g(x - a0 * 2, z - b0 * 2))); y = a + ((a * 2 + f + b) / 4 - a) * P.go; }
    /* under a high bridge there is a river to swim in */
    if (y - feet > 2.3) { const h = w.hAt(x, z); if (h < feet + .6) y = h; }
    return Math.max(y, w.topAt(x, z, feet));
  }
  function ground(x, z) {
    const w = W(); let n = 'cave'; soil.depth = 0; if (w.hAt) { const h = w.hAt(x, z), dry = w.groundY(x, z) - h > .06 || feet > h + .4; soil.depth = dry ? 0 : Math.max(0, -h); n = soil.depth > .72 ? 'deep' : soil.depth > .06 ? 'shallow' : dry ? 'wood' : w.snowy?.(x, z) > .45 || (on.snow?.() && w.under(x, z) !== 'wood') ? 'snow' : w.under(x, z); if (n === 'water') n = 'sand'; }
    const s = SOIL[n] || SOIL.stone; soil.name = n; soil.top = s.top; soil.go = s.go; soil.stop = s.stop; soil.turn = s.turn; soil.hold = s.hold; if (n === 'shallow') soil.top = 1 - .55 * clamp(soil.depth / .72, 0, 1); return soil;
  }
  const slopeAt = (x, z) => { const h = W().hAt; q.x = (h(x + .4, z) - h(x - .4, z)) / .8; q.z = (h(x, z + .4) - h(x, z - .4)) / .8; return hyp(q.x, q.z); };
  function land(speed) { const k = clamp((speed - 2.6) / 8, 0, 1.25); air = false; vy = 0; last = k; feel.jolt(1 - k * .30); offAt = 0; on.land?.(k, soil.name, high - feet); }
  function leap(k = 1) { vy = V0 * k * (soil.name === 'deep' ? .80 : soil.name === 'shallow' ? .88 : 1); air = true; jumpAt = 9; offAt = 9; flown = 0; high = P.y; P.y += .001; on.jump?.(soil.name); }

  /* one small step. ix, iz: the stick in world directions, 0 to 1 */
  function sub(h, ix, iz, o) {
    const w = W(), land0 = !!w.hAt, push = Math.min(1, hyp(ix, iz)), x0 = P.x, z0 = P.z; feet = P.y; jumpAt += h; offAt += h; if (!air) ground(x0, z0);
    const deep = land0 && !air && soil.name === 'deep'; let gx = 0, gz = 0, g = 0; if (land0 && !air && soil.hold < 9 && !w.onRoad(x0, z0)) { g = slopeAt(x0, z0); gx = q.x; gz = q.z; }
    let vx, vz; if (P.dash > 0) { P.dash -= h; const v = feel.dash(P.dash); vx = Math.sin(P.ry) * v; vz = Math.cos(P.ry) * v; }
    else {
      const a = feel.way, up = air ? 0 : land0 ? (w.groundY(x0 + Math.sin(a) * .7, z0 + Math.cos(a) * .7) - w.groundY(x0 - Math.sin(a) * .3, z0 - Math.cos(a) * .3)) : 0; P.grade = (P.grade || 0) + (clamp(up, -.9, .9) - (P.grade || 0)) * Math.min(1, h * 9);
      const f = air ? feel.fly(ix, iz, h, o.top) : feel.run(ix, iz, h, o.top * soil.top * o.slow, o.eager, P.grade, soil); vx = f.x; vz = f.z;
    }
    if (P.lunge > 0) { P.lunge -= h; vx = Math.sin(P.ry) * P.lungeV; vz = Math.cos(P.ry) * P.lungeV; }
    /* a bank too steep to stand on slides away under you, unless you are working your way up it */
    if (g > soil.hold && !air) { const uphill = push > .1 ? Math.max(0, (ix * gx + iz * gz) / (g * push)) * push : 0, k = (g - soil.hold) * 11 * (1 - uphill * .92) * h / g; sx -= gx * k; sz -= gz * k; const s = hyp(sx, sz); if (s > 5.5) { sx *= 5.5 / s; sz *= 5.5 / s; } const e = Math.exp(-h * (1.2 + uphill * 7)); sx *= e; sz *= e; }
    else if (sx || sz) { const e = Math.exp(-h * (air ? .4 : soil.name === 'snow' ? 2.6 : 6.5)); sx *= e; sz *= e; if (hyp(sx, sz) < .05) sx = sz = 0; }
    vx += sx; vz += sz; if (deep) { /* the river takes you along */ const d = Math.abs(x0 - riverX(z0)); if (d < 5 && Math.abs(z0) < 118) { const v = .55 * clamp((5 - d) / 2.5, 0, 1); vx += (riverX(z0 + 1) - riverX(z0 - 1)) * .5 * v; vz += v; } }
    /* the step itself */
    const mx = vx * h, mz = vz * h, want = hyp(mx, mz); if (want > 1e-6) {
      if (!land0) (P.dash > 0 || P.lunge > 0 ? walk : stride)(P, mx, mz, .3, o.ease); else {
        (P.dash > 0 || P.lunge > 0 || air ? walk : stride)(P, mx, mz, .3, slide);
        /* a deck or a wall top well above the feet is a wall */
        const rise = floor(P.x, P.z) - Math.max(feet, AFLOAT); if (rise > (air ? .22 : .62) && w.groundY(P.x, P.z) - w.hAt(P.x, P.z) > .3) { const X = P.x, Z = P.z, ok = (x, z) => { q.x = x; q.z = z; return floor(x, z) - Math.max(feet, AFLOAT) < (air ? .22 : .62) && slide(q, .3) < .02; }; if (ok(X, z0)) P.z = z0; else if (ok(x0, Z)) P.x = x0; else { P.x = x0; P.z = z0; } }
        if (!air || P.y - w.hAt(P.x, P.z) < .5) { const up = climb(P, x0, z0, w, slide), got = hyp(P.x - x0, P.z - z0);
          /* straight at a cliff: follow its foot, on the side that leads on */
          if (up > CLIFF && got < want * .45 && push > .3 && !air) { const s = slopeAt(x0, z0) || 1, tx = -q.z / s, tz = q.x / s, d = tx * vx + tz * vz; if (Math.abs(d) > want / h * .25) side = Math.sign(d); q.x = x0; q.z = z0; walk(q, tx * side * want * .72, tz * side * want * .72, .3, slide); const l = hyp(q.x - x0, q.z - z0); if (l < want * .3 && (aside += h) > .25) { side = -side; aside = 0; } if (l > got && w.hAt(q.x, q.z) - w.hAt(x0, z0) < CLIFF * l + .01) { P.x = q.x; P.z = q.z; } } }
      }
    }
    if (P.dash <= 0 && !(P.lunge > 0) && !air) feel.felt(Math.max(0, hyp(P.x - x0, P.z - z0) - hyp(sx, sz) * h), h);
    /* ---- up and down ---- */
    const gy0 = floor(P.x, P.z), afloat = land0 && gy0 < AFLOAT + .02, gy = afloat ? AFLOAT : gy0;
    if (air) {
      flown += h; const cut = vy > 0 && !down && flown > .045, grav = vy > 0 ? cut ? CUT : UPG : DOWNG; P.y += vy * h - grav * h * h / 2; vy = Math.max(-19, vy - grav * h); high = Math.max(high, P.y);
      if (P.y <= gy && vy <= .5) { const sp = -vy; ground(P.x, P.z); if (afloat) { air = false; swimV = vy * .55; wasDeep = true; on.splash?.(clamp(sp / 9, .15, 1)); vy = 0; } else { P.y = gy; const wet = soil.name === 'shallow'; land(sp); if (wet) on.splash?.(clamp(sp / 12, .1, .7)); } }
    } else if (afloat) {
      if (!wasDeep) { wasDeep = true; swimV = Math.min(0, (gy - P.y) * 2); on.splash?.(clamp(feel.v / 9, .1, .7)); } swimV += ((AFLOAT + Math.sin(o.clock * 2.1) * .035 - P.y) * 46 - swimV * 6) * h; P.y += swimV * h;
    } else {
      wasDeep = false; const fell = P.y - gy; if (fell > .36 || (last0 - gy > LEDGE && fell > .12)) { air = true; vy = 0; offAt = 0; flown = 1; high = P.y; } else { P.y += (gy - P.y) * (1 - Math.exp(-h * 26)); P.y = clamp(P.y, gy - .16, gy + .36); }
    }
    last0 = gy; if (P.dash <= 0) if (air ? offAt < COYOTE && jumpAt < EARLY && flown >= 1 : jumpAt < EARLY) leap();
  }
  return {
    feel, soil, floor: (x, z) => { feet = P.y; return floor(x, z); }, slide,
    get air() { return air; }, get vy() { return vy; }, get high() { return high; }, get last() { return last; }, get flown() { return flown > .9 ? .1 : flown; }, get swimming() { return wasDeep && !air; }, get slip() { return hyp(sx, sz); }, get deepest() { return high; },
    press() { jumpAt = 0; down = true; }, release() { down = false; }, get held() { return down; },
    /* thrown by something: a blow, a spring */
    kick(x, z, up = 0) { sx += x; sz += z; if (up) { vy = up; air = true; flown = 1; high = P.y; offAt = 9; } },
    /* put down somewhere else */
    settle() { air = false; vy = 0; sx = sz = 0; swimV = 0; feet = 99; const w = W(); feet = w.hAt ? w.groundY(P.x, P.z) : 0; last0 = floor(P.x, P.z); const wet = w.hAt && last0 < AFLOAT; P.y = wet ? AFLOAT : last0; last0 = P.y; wasDeep = !!wet; lx = P.x; lz = P.z; jumpAt = 9; },
    tick(dt, ix, iz, o) { if (hyp(P.x - lx, P.z - lz) > 1.2) this.settle(); const n = Math.max(1, Math.ceil(dt / STEP - .02)), h = dt / n; for (let i = 0; i < n; i++) sub(h, ix, iz, o); lx = P.x; lz = P.z; },
    moved() { lx = P.x; lz = P.z; last0 = P.y; air = false; vy = 0; },
  };
}

/* Mesh builder: every solid thing in the game is modelled in code with this.
   Each vertex carries tint colour, UVs in metres, and aux = (material layer, glow, anim/wind, ambient occlusion). */
import * as THREE from 'three';

export const L = { plain: 0, cobble: 1, dirt: 2, grass: 3, forest: 4, sand: 5, rock: 6, wood: 7, plaster: 8, tile: 9, soil: 10, thatch: 11, cloth: 12, bark: 13, wave: 14, star: 15, blossom: 16, stripe: 17, check: 18, arrow: 19, knit: 20, fur: 21 };

/* Dice that can be laid aside. The land by the bay was put there long after everything else had been sown, and nothing else was to move for it: between off() and on() other dice
   are thrown, and then the first ones go on from where they once stood by then. `held` tells how often they had been thrown at each return, in base 36. */
export function rng(seed, held) {
  let a = seed >>> 0, b = 0, away = false, i = 0; const l = held?.split(' ');
  const roll = () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  roll.off = () => { if (away) return; away = true; b = a; a = (a ^ 0x5bd1e995) >>> 0; };
  roll.to = n => { a = (seed + n * 0x6D2B79F5 % 4294967296) >>> 0; };
  roll.on = same => { if (!away) return; away = false; a = b; if (same) return; const n = parseInt(l?.[i++], 36); if (n) roll.to(n); };
  roll.sync = () => { roll.on(); roll.off(); roll.on(); };
  return roll;
}
const sinHash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
/* the same numbers, remembered: a big island asks for them millions of times */
const HT = new Float64Array(1 << 20).fill(-1), hash = (x, y) => { if (x < -512 || y < -512 || x > 511 || y > 511) return sinHash(x, y); const k = (x + 512) << 10 | (y + 512), v = HT[k]; return v >= 0 ? v : HT[k] = sinHash(x, y); };
export function noise(x, y) {
  const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j;
  const u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g);
  const a = hash(i, j), b = hash(i + 1, j), c = hash(i, j + 1), d = hash(i + 1, j + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const lerp = (a, b, t) => a + (b - a) * t;
/* a distance. Math.hypot is careful with huge numbers, but slow, and each call leaves a scrap of memory behind */
export const hyp = (x, z) => Math.sqrt(x * x + z * z);

const cc = new Map(), tmp = new THREE.Color();
export function C(hex, mul = 1) {
  const k = hex + mul * 1e9;
  if (!cc.has(k)) { tmp.set(hex); cc.set(k, [tmp.r * mul, tmp.g * mul, tmp.b * mul]); }
  return cc.get(k);
}
export const tint = (c, m) => [c[0] * m, c[1] * m, c[2] * m];
export const mixc = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

const V = new THREE.Vector3(), N3 = new THREE.Vector3(), E = new THREE.Euler(), Q = new THREE.Quaternion(), S3 = new THREE.Vector3(), M4 = new THREE.Matrix4();

export class MB {
  constructor(seed = 1) { this.p = []; this.n = []; this.t = []; this.c = []; this.a = []; this.ix = []; this.M = new THREE.Matrix4(); this.st = []; this.R = rng(seed); }
  push(x = 0, y = 0, z = 0, ry = 0, s = 1, rx = 0, rz = 0) {
    this.st.push(this.M.clone());
    M4.compose(V.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz, 'YXZ')), typeof s === 'number' ? S3.set(s, s, s) : S3.set(...s));
    this.M.multiply(M4); return this;
  }
  pop() { this.M = this.st.pop(); return this; }
  /* fk: default animation part for everything built while it is set; fu: pivot height for blinking eyes and talking mouths */
  vert(x, y, z, nx, ny, nz, u, v, c, l, e = 0, k = 0, ao = 1) {
    if (this.fk && !k) k = this.fk; if (this.fu !== undefined) { u = this.fu; v = 0; }
    V.set(x, y, z).applyMatrix4(this.M); N3.set(nx, ny, nz).transformDirection(this.M);
    this.p.push(V.x, V.y, V.z); this.n.push(N3.x, N3.y, N3.z); this.t.push(u, v); this.c.push(c[0], c[1], c[2]); this.a.push(l, e, k, ao);
    return this.p.length / 3 - 1;
  }
  tri(a, b, c) { this.ix.push(a, b, c); }
  box(x, y, z, w, h, d, c, l = L.wood, o = {}) {
    if (Array.isArray(c) === false) c = C(c);
    const rot = o.rx || o.ry || o.rz;
    this.push(x, y, z, o.ry || 0, 1, o.rx || 0, o.rz || 0);
    const j = l === L.wood ? .82 + this.R() * .36 : 1, cc2 = tint(c, j), ou = this.R() * 9, ov = this.R() * 9;
    const a = w / 2, b = h / 2, q = d / 2, e = o.e || 0, k = o.k || 0, aoB = o.ao ?? 1, H = [a, b, q], mn = Math.min(w, h, d), r = mn < .085 ? 0 : Math.min(.075, mn * .27), P = [], ids = [], grain = l === L.wood || l === L.bark;
    /* every edge is rounded over: eight corners, each split between its three faces */
    for (let n = 0; n < 8; n++) for (let f = 0; f < 3; f++) {
      const g = [n & 1 ? 1 : -1, n & 2 ? 1 : -1, n & 4 ? 1 : -1], p = H.map((v, t) => g[t] * (t === f ? v : v - r)), [m1, m2] = f === 0 ? [2, 1] : f === 1 ? [0, 2] : [0, 1], sw = grain && H[m2] > H[m1], nn = [0, 0, 0]; nn[f] = g[f];
      P.push(p); ids.push(this.vert(...p, ...nn, p[sw ? m2 : m1] + ou, p[sw ? m1 : m2] + ov, cc2, l, e, k, g[1] < 0 ? aoB : 1));
    }
    const sub = (u, v) => [u[0] - v[0], u[1] - v[1], u[2] - v[2]], quad = (A, B, D, F) => { const u = sub(P[B], P[A]), v = sub(P[D], P[A]), c0 = P[A], out = (u[1] * v[2] - u[2] * v[1]) * (c0[0] + P[D][0]) + (u[2] * v[0] - u[0] * v[2]) * (c0[1] + P[D][1]) + (u[0] * v[1] - u[1] * v[0]) * (c0[2] + P[D][2]) > 0, t = [A, B, D, F].map(n => ids[n]); if (F === undefined) out ? this.ix.push(t[0], t[1], t[2]) : this.ix.push(t[0], t[2], t[1]); else out ? this.ix.push(t[0], t[1], t[2], t[0], t[2], t[3]) : this.ix.push(t[0], t[2], t[1], t[0], t[3], t[2]); };
    for (let f = 0; f < 3; f++) { const u = 1 << (f + 1) % 3, v = 1 << (f + 2) % 3, z = 1 << f; for (const s of [0, z]) quad(s * 3 + f, (s | u) * 3 + f, (s | u | v) * 3 + f, (s | v) * 3 + f); if (r) for (const s of [0, u]) for (const t of [0, v]) { const A = s | t, B = A | z; quad(A * 3 + (f + 1) % 3, B * 3 + (f + 1) % 3, B * 3 + (f + 2) % 3, A * 3 + (f + 2) % 3); } }
    if (r) for (let n = 0; n < 8; n++) quad(n * 3, n * 3 + 1, n * 3 + 2);
    return this.pop();
  }
  /* surface of revolution; prof = [[radius, y], ...] bottom to top */
  lathe(x, y, z, prof, seg, c, l = L.plain, o = {}) {
    if (!Array.isArray(c)) c = C(c);
    this.push(x, y, z, o.ry || 0, [o.sx || 1, o.sy || 1, o.sz || 1], o.rx || 0, o.rz || 0);
    const base = this.p.length / 3; let run = 0;
    for (let i = 0; i < prof.length; i++) {
      const [r, py] = prof[i], a = prof[Math.max(0, i - 1)], b = prof[Math.min(prof.length - 1, i + 1)];
      if (i) run += Math.hypot(r - prof[i - 1][0], py - prof[i - 1][1]);
      let nr = b[1] - a[1], ny = -(b[0] - a[0]); const nl = Math.hypot(nr, ny) || 1; nr /= nl; ny /= nl;
            for (let s = 0; s <= seg; s++) {
        const th = s / seg * Math.PI * 2, cs = Math.cos(th), sn = Math.sin(th), cl = o.cf ? o.cf(i / (prof.length - 1), c, th) : c;
        this.vert(cs * r, py, sn * r, cs * nr, ny, sn * nr, l === L.bark || l === L.wood ? run : o.ur ? s / seg * o.ur : s / seg * 6.28 * Math.max(.1, prof[0][0]), l === L.bark || l === L.wood ? s / seg * 1.2 : run, cl, l, o.e || 0, o.k || 0, o.ao ? lerp(o.ao, 1, i / (prof.length - 1)) : 1);
      }
    }
    for (let i = 0; i < prof.length - 1; i++) for (let s = 0; s < seg; s++) {
      const a = base + i * (seg + 1) + s, b = a + 1, d = a + seg + 1, e = d + 1;
      this.ix.push(a, d, b, b, d, e);
    }
    return this.pop();
  }
  cyl(x, y, z, r0, r1, h, c, l = L.wood, o = {}) {
    return this.lathe(x, y, z, [[0, 0], [r0, 0], [r0, .0001], [r1, h], [r1, h + .0001], [0, h + .0002]], o.seg || 8, c, l, o);
  }
  ball(x, y, z, rx, ry, rz, c, l = L.plain, o = {}) {
    const n = o.n || 7, prof = [];
    for (let i = 0; i <= n; i++) { const a = -Math.PI / 2 + i / n * Math.PI; prof.push([Math.max(.0001, Math.cos(a)), Math.sin(a)]); }
    return this.lathe(x, y, z, prof, o.seg || 12, c, l, { ...o, sx: rx, sy: ry, sz: rz });
  }
  tube(pts, r, c, l = L.wood, seg = 5, o = {}) {
    if (!Array.isArray(c)) c = C(c);
    const base = this.p.length / 3, up = new THREE.Vector3(0, 1, 0), T = new THREE.Vector3(), A = new THREE.Vector3(), B = new THREE.Vector3(); let run = 0;
    pts.forEach((p, i) => {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
      T.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize();
      A.crossVectors(T, Math.abs(T.y) > .95 ? up.set(1, 0, 0) : up.set(0, 1, 0)).normalize(); B.crossVectors(A, T);
      if (i) run += Math.hypot(p[0] - a[0], p[1] - a[1], p[2] - a[2]);
      const rr = typeof r === 'function' ? r(i / (pts.length - 1)) : r;
      for (let s = 0; s <= seg; s++) {
        const th = s / seg * 6.2832, cs = Math.cos(th), sn = Math.sin(th), nx = A.x * cs + B.x * sn, ny = A.y * cs + B.y * sn, nz = A.z * cs + B.z * sn;
        this.vert(p[0] + nx * rr, p[1] + ny * rr, p[2] + nz * rr, nx, ny, nz, l >= 20 ? s / seg * .5 : run, l >= 20 ? run : s / seg * .8, o.cf ? o.cf(i / (pts.length - 1), c) : c, l, o.e || 0, o.k || 0, 1);
      }
    });
    for (let i = 0; i < pts.length - 1; i++) for (let s = 0; s < seg; s++) {
      const a = base + i * (seg + 1) + s, b = a + 1, d = a + seg + 1, e = d + 1; this.ix.push(a, b, d, b, e, d);
    }
    return this;
  }
  /* parametric patch: f(u,v) -> [x,y,z,U,V,shade]; normals from differences */
  grid(nu, nv, f, c, l, o = {}) {
    if (typeof c !== 'function' && !Array.isArray(c)) c = C(c);
    const P = [], base = this.p.length / 3, sg = o.flip ? -1 : 1;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) P.push(f(i / nu, j / nv));
    const at = (i, j) => P[clamp(j, 0, nv) * (nu + 1) + clamp(i, 0, nu)];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const p = at(i, j), a = at(i - 1, j), b = at(i + 1, j), d = at(i, j - 1), e = at(i, j + 1);
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = e[0] - d[0], vy = e[1] - d[1], vz = e[2] - d[2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const nl = (Math.hypot(nx, ny, nz) || 1) * sg;
      this.vert(p[0], p[1], p[2], nx / nl, ny / nl, nz / nl, p[3], p[4], typeof c === 'function' ? c(i / nu, j / nv) : p[5] === undefined ? c : tint(c, p[5]), l, o.e || 0, o.ks ? p[6] : o.kv ? o.kv * j / nv + .002 : o.k || 0, 1);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = base + j * (nu + 1) + i, b = a + 1, d = a + nu + 1, e = d + 1;
      sg > 0 ? this.ix.push(a, b, d, b, e, d) : this.ix.push(a, d, b, b, d, e);
    }
    return this;
  }
  /* bend every point made since vertex n0 */
  warp(f, n0 = 0) { for (let i = n0 * 3; i < this.p.length; i += 3) { const q = f(this.p[i], this.p[i + 1], this.p[i + 2]); this.p[i] = q[0]; this.p[i + 1] = q[1]; this.p[i + 2] = q[2]; } return this; }
  geo() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.t, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('aux', new THREE.Float32BufferAttribute(this.a, 4)); g.setIndex(this.ix); g.computeBoundingSphere();
    return g;
  }
}

/* Instanced props, split into map chunks so off-screen ones are culled. */
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);
/* One wind has blown over the island for years: what stands outdoors leans with it, more in some places than in others, and never by quite the same amount */
const LEAN = { lamp: .055, toro: .03, fence: .06, ropepost: .10, reed: .16, fern: .12, flower: .12, bush: .07, azalea: .07, sakura: .075, maple: .075, oak: .06, gold: .07, pine: .035, bamboo: .10, mile: .06, andon: .045, nobori: .06, palm: .15, giant: .03, pillar: .05, scare: .09, grave: .10, rice: .10, stump: .05, sign: .03, pinwheels: .08, oldmaple: 0 }, WIND = [.856, .518], AX = new THREE.Vector3(WIND[1], 0, -WIND[0]), TILT = new THREE.Quaternion();
const lean = (name, x, z, q) => { const l = LEAN[name.replace(/\d+$/, '')]; if (l) q.premultiply(TILT.setFromAxisAngle(AX, l * (.2 + 1.5 * noise(x * .05, z * .05) + 1.7 * (noise(x * 3.7, z * 3.7) - .5)))); return q; };
export class Batcher {
  constructor(chunk = 24) { this.chunk = chunk; this.kinds = {}; this.items = new Map(); }
  kind(name, meshes, o = {}) { this.kinds[name] = { meshes, o }; }
  add(name, x, y, z, s = 1, ry = 0, color = null, rx = 0, rz = 0) {
    const key = `${name}|${Math.floor(x / this.chunk)}|${Math.floor(z / this.chunk)}`;
    let list = this.items.get(key); if (!list) this.items.set(key, list = []);
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), rx || rz ? new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')) : lean(name, x, z, new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0))),
      typeof s === 'number' ? new THREE.Vector3(s, s, s) : new THREE.Vector3(...s));
    const h = { name, m, color, meshes: null, i: list.length }; list.push(h); return h;
  }
  build(parent, only) {
    const col = new THREE.Color();
    for (const list of this.items.values()) {
      if (only && !only(list[0].name)) continue;
      const { meshes, o } = this.kinds[list[0].name]; if (o.shuffle) { let s = list.length * 7 + 3; for (let i = list.length - 1; i > 0; i--) { s = (s * 1103515245 + 12345) & 0x7fffffff; const j = s % (i + 1); [list[i], list[j]] = [list[j], list[i]]; } list.forEach((h, i) => h.i = i); }
      const out = meshes.map(([geo, mat]) => {
        const im = new THREE.InstancedMesh(geo, mat, list.length);
        list.forEach((h, i) => { im.setMatrixAt(i, h.m); if (h.color) im.setColorAt(i, col.setRGB(...h.color)); });
        if (!im.instanceColor && o.tinted) im.setColorAt(0, col.setRGB(1, 1, 1));
        im.computeBoundingSphere(); im.boundingSphere.radius += 1;
        im.castShadow = o.cast !== false; im.receiveShadow = true; if (o.layer) im.layers.set(o.layer);
        parent.add(im); return im;
      });
      list.forEach(h => h.meshes = out);
    }
  }
  static show(h, on) { if (h.herd) return h.herd.show(h.i, on); h.meshes?.forEach(m => { m.setMatrixAt(h.i, on ? h.m : ZERO); m.instanceMatrix.needsUpdate = true; }); }
}

import * as THREE from 'three';
import { G, part, merge, rng, noise, roofGeo, canvasTex, glowTex, emojiTex, Batcher } from './util.js';
import { person, fox, vmat } from './chars.js';

export const N = 240, H = N / 2;
export const T = { water: 0, sand: 1, grass: 2, forest: 3, road: 4, paving: 5, soil: 6, wood: 7, paddy: 8 };

export const PLACES = [
  { name: 'Lantern City', x: 0, z: 0, r: 38 },
  { name: 'Moonwater Harbor', x: 0, z: 90, r: 30 },
  { name: 'Whispering Forest', x: -74, z: -4, r: 36 },
  { name: 'Great Shrine Hill', x: 0, z: -84, r: 30 },
  { name: 'Rice Village', x: 76, z: 22, r: 32 },
  { name: 'The Hollow', x: 74, z: -70, r: 26 },
  { name: 'Maple Lake', x: -68, z: 66, r: 30 },
  { name: 'Bamboo Deep', x: -66, z: -70, r: 28 },
];
export const SHRINES = [
  { name: 'Forest Spring', x: -82, z: -14, cost: { wood: 8 }, color: 0x55ffc0 },
  { name: 'Great Shrine', x: 0, z: -94, cost: { wood: 10, herb: 5 }, color: 0xff7a5a },
  { name: 'Harvest Shrine', x: 90, z: 40, cost: { rice: 8, stone: 6 }, color: 0xffd54a },
  { name: 'Maple Shrine', x: -84, z: 74, cost: { fish: 5, ember: 4 }, color: 0xff6ab0 },
  { name: 'Tide Shrine', x: 36, z: 94, cost: { ember: 10, lantern: 3 }, color: 0x66c8ff },
];
export const CAVE = { x: 76, z: -76 };
export const SMITH = { x: 16, z: -6 };
export const BENCH = { x: -16, z: -6 };
export const INN = { x: -15, z: 16 };
export const STALLS = [{ x: 0, z: 10 }, { x: -7, z: 10 }, { x: 7, z: 10 }, { x: -7, z: 2 }, { x: 7, z: 2 }];
export const SPAWN = { x: 0, z: 18 };

const ROADS = [
  [[0, 0], [2, 30], [0, 60], [0, 86], [0, 100]],
  [[0, 0], [-24, 0], [-40, 0], [-56, -6], [-72, -4], [-82, -10]],
  [[0, 0], [0, -30], [-2, -56], [0, -78], [0, -90]],
  [[0, 0], [30, 2], [52, 14], [76, 22], [90, 36]],
  [[14, -14], [36, -36], [56, -52], [72, -68], [76, -73]],
  [[76, 22], [80, -20], [70, -50], [72, -68]],
  [[0, 86], [20, 90], [36, 92]],
  [[0, 66], [-30, 58], [-52, 60], [-68, 60], [-84, 71]],
  [[-72, -4], [-70, -36], [-66, -66], [-40, -60], [-2, -56]],
  [[-60, -6], [-66, 30], [-68, 60]],
];
const riverX = z => -38 + 8 * Math.sin(z * .048);
const LAKE = { x: -64, z: 76, rx: 15, rz: 10 };

export function buildWorld(quality) {
  const R = rng(7), scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b1a26);
  scene.fog = new THREE.Fog(0x0b1a26, 62, 135);
  const tile = new Uint8Array(N * N), solid = new Uint8Array(N * N);
  const idx = (x, z) => (Math.floor(z + H) * N + Math.floor(x + H));
  const inside = (x, z) => x >= -H && x < H && z >= -H && z < H;
  const get = (x, z) => inside(x, z) ? tile[idx(x, z)] : 0;

  /* ---- terrain ---- */
  const segs = [];
  ROADS.forEach(r => { for (let i = 0; i < r.length - 1; i++) segs.push([r[i], r[i + 1]]); });
  const roadDist = (x, z) => {
    let best = 1e9;
    for (const [[ax, az], [bx, bz]] of segs) {
      const dx = bx - ax, dz = bz - az;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
      best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
    }
    return best;
  };
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = i - H + .5, z = j - H + .5;
    const d = Math.pow(Math.pow(x / 112, 4) + Math.pow(z / 108, 4), .25) + (noise(x * .08, z * .08) - .5) * .11;
    let t = d > 1 ? T.water : d > .94 ? T.sand : T.grass;
    if (t === T.grass && (Math.hypot(x + 74, z + 4) < 40 || Math.hypot(x + 66, z + 70) < 30)) t = T.forest;
    const riv = Math.abs(x - riverX(z)) < 3.2;
    const lake = Math.pow((x - LAKE.x) / LAKE.rx, 2) + Math.pow((z - LAKE.z) / LAKE.rz, 2) < 1;
    if (riv || lake) t = T.water;
    const rd = roadDist(x, z);
    if (rd < 1.8) t = t === T.water ? T.wood : T.road;
    if (t !== T.water && t !== T.wood && Math.hypot(x, z * 1.1) < 30) {
      const gx = ((x % 14) + 14) % 14, gz = ((z % 12) + 12) % 12;
      if (gx < 3 || gz < 3 || (Math.abs(x) < 13 && z > -4 && z < 17)) t = T.paving;
    }
    if (t === T.grass && x > 56 && x < 100 && z > -6 && z < 52 && rd > 4) {
      const fx = Math.floor((x - 56) / 9), fz = Math.floor((z + 6) / 9);
      const gx = (x - 56) % 9, gz = (z + 6) % 9;
      if (gx > 1.5 && gz > 1.5) t = (fx + fz) % 2 ? T.soil : T.paddy;
    }
    tile[j * N + i] = t;
  }
  /* harbor docks */
  for (const [x0, z0, x1, z1] of [[-2, 92, 2, 116], [-20, 104, 20, 107], [-22, 96, -19, 116], [19, 96, 22, 116]])
    for (let z = z0; z < z1; z++) for (let x = x0; x < x1; x++) if (tile[idx(x, z)] === T.water) tile[idx(x, z)] = T.wood;

  /* ---- ground mesh ---- */
  const COL = [0x0c2228, 0x8a7656, 0x35543c, 0x22402f, 0x8b6a49, 0x6d6670, 0x5a3b2c, 0x74492e, 0x1f4b50].map(c => new THREE.Color(c));
  const geo = new THREE.PlaneGeometry(N, N, N, N);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position, cols = new Float32Array(pos.count * 3), c = new THREE.Color();
  for (let v = 0; v < pos.count; v++) {
    const x = pos.getX(v), z = pos.getZ(v);
    c.setRGB(0, 0, 0); let water = 0;
    for (const [dx, dz] of [[-.5, -.5], [.5, -.5], [-.5, .5], [.5, .5]]) {
      const t = get(x + dx, z + dz);
      c.add(COL[t]);
      if (t === T.water || t === T.wood) water++;
    }
    c.multiplyScalar(.25 * (.82 + noise(x * .35, z * .35) * .3 + (R() - .5) * .08));
    cols.set([c.r, c.g, c.b], v * 3);
    pos.setY(v, water === 4 ? -1.6 : water * -.12);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  geo.computeVertexNormals();
  scene.add(new THREE.Mesh(geo, vmat()));

  /* ---- water ---- */
  const waterMat = new THREE.ShaderMaterial({
    transparent: true, fog: false,
    uniforms: { t: { value: 0 } },
    vertexShader: `varying vec3 w; void main(){ vec4 p = modelMatrix*vec4(position,1.); w = p.xyz; gl_Position = projectionMatrix*viewMatrix*p; }`,
    fragmentShader: `uniform float t; varying vec3 w;
      void main(){
        float a = sin(w.x*.55+t*.9+sin(w.z*.31)) + sin(w.z*.75-t*1.1+sin(w.x*.23));
        float glint = pow(max(0., sin(w.x*2.1+t*1.7)*sin(w.z*1.7-t*1.3)*sin((w.x+w.z)*.43+t*.4)), 8.);
        vec3 col = mix(vec3(.012,.07,.095), vec3(.04,.17,.2), smoothstep(-1.2,1.8,a));
        col += vec3(1.,.62,.25)*glint*1.6;
        float d = length(w - cameraPosition);
        col = mix(col, vec3(.0033,.01,.019), smoothstep(62.,135.,d));
        gl_FragColor = vec4(col, .88);
        #include <colorspace_fragment>
      }`,
  });
  const water = new THREE.Mesh(new THREE.PlaneGeometry(520, 520).rotateX(-Math.PI / 2), waterMat);
  water.position.y = -.42;
  scene.add(water);

  /* ---- batched scenery ---- */
  const B = new Batcher(48);
  const flat = vmat();
  const white = new THREE.MeshLambertMaterial();
  const lit = new THREE.MeshBasicMaterial();
  const shoji = canvasTex(64, 64, g => {
    g.fillStyle = '#ffc56e'; g.fillRect(0, 0, 64, 64);
    g.strokeStyle = '#4a2a18'; g.lineWidth = 3;
    for (let i = 0; i <= 64; i += 16) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 64); g.moveTo(0, i * 1.0); g.lineTo(64, i * 1.0); g.stroke(); }
    g.lineWidth = 7; g.strokeRect(0, 0, 64, 64);
  });
  B.kind('box', G.box, white);
  B.kind('cyl', G.cyl, white);
  B.kind('rock', G.rock, white);
  B.kind('roof', roofGeo(), new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, flatShading: true }));
  B.kind('cone', G.cone, white);
  B.kind('window', G.plane, new THREE.MeshBasicMaterial({ map: shoji, side: THREE.DoubleSide }));
  B.kind('lantern', new THREE.SphereGeometry(.5, 8, 6), lit);
  B.kind('glow', new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: glowTex(), transparent: true, opacity: .27, blending: THREE.AdditiveBlending, depthWrite: false }));
  const trunk = (h, col = 0x4a2f22) => part(G.cyl, col, 0, h / 2, 0, 0, 0, 0, .34, h, .34);
  const crown = (a, b, c3) => merge([
    trunk(1.6), part(G.ball, a, 0, 2.3, 0, 0, 0, 0, 2.3, 1.7, 2.3),
    part(G.ball, b, .7, 2.9, .2, 0, .6, 0, 1.5, 1.3, 1.5), part(G.ball, c3, -.6, 3.1, -.3, 0, 1.2, 0, 1.4, 1.2, 1.4)]);
  B.kind('oak', crown(0x2e5a3a, 0x3d7045, 0x4d8250), flat);
  B.kind('maple', crown(0xa8452c, 0xc9682c, 0xe09236), flat);
  B.kind('gold', crown(0x9a6d24, 0xbd8b2c, 0xd9ab45), flat);
  B.kind('sakura', crown(0xc9668a, 0xe58aa8, 0xf5b1c4), flat);
  B.kind('pine', merge([trunk(1.2), part(G.cone, 0x1f4436, 0, 1.9, 0, 0, 0, 0, 2.3, 1.9, 2.3),
    part(G.cone, 0x285240, 0, 2.8, 0, 0, .4, 0, 1.8, 1.7, 1.8), part(G.cone, 0x33604a, 0, 3.6, 0, 0, .8, 0, 1.2, 1.4, 1.2)]), flat);
  B.kind('bamboo', merge([part(G.cyl, 0x6f9a48, 0, 2.6, 0, 0, 0, 0, .22, 5.2, .22),
    part(G.cyl, 0x6f9a48, .4, 2.1, .2, 0, 0, .06, .18, 4.2, .18),
    part(G.cone, 0x4f8a44, 0, 4.9, 0, 0, 0, 0, 1.3, 1.1, 1.3), part(G.cone, 0x62a052, .45, 3.9, .2, 0, 1, 0, 1.0, .9, 1.0)]), flat);
  B.kind('bush', merge([part(G.ball, 0x2f5c3e, 0, .35, 0, 0, 0, 0, 1.1, .8, 1.1), part(G.ball, 0x40704a, .4, .3, .2, 0, 1, 0, .7, .6, .7)]), flat);
  B.kind('herb', merge([part(G.ball, 0x3f9a63, 0, .25, 0, 0, 0, 0, .8, .5, .8),
    part(G.ball, 0xd8ffb0, .22, .55, .1, 0, 0, 0, .22, .22, .22), part(G.ball, 0xd8ffb0, -.2, .5, -.15, 0, 0, 0, .2, .2, .2),
    part(G.ball, 0xfff2a8, 0, .62, -.02, 0, 0, 0, .18, .18, .18)]), lit.clone());
  B.kinds.herb.mat.vertexColors = true;
  B.kind('rice', merge([-.3, 0, .3].flatMap(x => [-.3, 0, .3].map(z =>
    part(G.cone, (x + z) > 0 ? 0xe8c558 : 0xd2a93e, x, .35, z, 0, 0, x * .3, .2, .7, .2)))), flat);

  const lights = [];          // warm spots that real point lights can attach to
  const addGlow = (x, z, r, color = 0xff9a3c, y = .06) => B.add('glow', x, y, z, r, 1, r, 0, color);
  const block = (x, z, w, d) => {
    for (let a = Math.floor(x - w / 2); a < x + w / 2; a++)
      for (let b = Math.floor(z - d / 2); b < z + d / 2; b++) if (inside(a, b)) solid[idx(a + .5, b + .5)] = 1;
  };
  const free = (x, z, r) => {
    for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) {
      if (!inside(x + a, z + b)) return false;
      const i = idx(x + a, z + b);
      if (solid[i] || tile[i] === T.water || tile[i] === T.road || tile[i] === T.paving || tile[i] === T.wood) return false;
    }
    return true;
  };

  const lantern = (x, y, z, s = .5, color = 0xffa046) => {
    B.add('lantern', x, y, z, s, s * 1.2, s, 0, color);
    B.add('box', x, y + s * .66, z, s * .55, .07, s * .55, 0, 0x2a1810);
    B.add('box', x, y - s * .66, z, s * .55, .07, s * .55, 0, 0x2a1810);
  };
  const post = (x, z, color) => {
    B.add('cyl', x, 1.2, z, .16, 2.4, .16, 0, 0x4a2c1e);
    lantern(x, 2.55, z, .55, color);
    addGlow(x, z, 7, color);
    lights.push({ x, y: 2.4, z, color: 0xff9a44 });
    block(x, z, .6, .6);
  };
  const lanternString = (ax, az, bx, bz, y = 3.4) => {
    const len = Math.hypot(bx - ax, bz - az), n = Math.max(2, Math.floor(len / 1.3));
    for (const [px, pz] of [[ax, az], [bx, bz]]) B.add('cyl', px, y / 2 + .1, pz, .14, y + .2, .14, 0, 0x3a2218);
    for (let i = 1; i < n; i++) {
      const t = i / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t, sag = Math.sin(t * Math.PI) * .6;
      B.add('lantern', x, y - sag, z, .34, .42, .34, 0, i % 3 ? 0xff8a3a : 0xff5038);
      if (i % 3 === 0) addGlow(x, z, 3.4, 0xff7a30);
    }
  };

  const ROOFS = [0x2c4450, 0x24363f, 0x5a2b2b, 0x3b2f4a, 0x1f4a44];
  const WALLS = [0xcfae84, 0xb98e66, 0x8d6348, 0xd8c2a0, 0x9c4a38];
  let houses = 0;
  function house(x, z, w, d, floors = 1, roofCol, wallCol) {
    houses++;
    roofCol ??= ROOFS[R() * ROOFS.length | 0];
    wallCol ??= WALLS[R() * WALLS.length | 0];
    B.add('box', x, .15, z, w + .6, .3, d + .6, 0, 0x4a3a34);
    let y = .3, ww = w, dd = d;
    for (let f = 0; f < floors; f++) {
      B.add('box', x, y + 1.05, z, ww, 2.1, dd, 0, wallCol);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) B.add('box', x + sx * ww / 2, y + 1.05, z + sz * dd / 2, .22, 2.15, .22, 0, 0x3b2418);
      const n = Math.max(1, Math.floor(ww / 1.7));
      for (let k = 0; k < n; k++) {
        const wx = x - ww / 2 + (k + .5) * ww / n;
        B.add('window', wx, y + 1.0, z + dd / 2 + .02, Math.min(1.1, ww / n - .3), 1.3, 1);
        if (R() < .6) B.add('window', wx, y + 1.0, z - dd / 2 - .02, .9, 1.1, 1);
      }
      for (const s of [-1, 1]) B.add('window', x + s * (ww / 2 + .02), y + 1.0, z, Math.min(1.4, dd - 1), 1.2, 1, Math.PI / 2);
      y += 2.1;
      B.add('roof', x, y, z, ww + 1.1, f === floors - 1 ? 1.9 : .9, dd + 1.1, 0, roofCol);
      if (f < floors - 1) { y += .55; ww *= .78; dd *= .78; }
    }
    lantern(x - w / 2 - .1, 2.0, z + d / 2 + .35);
    lantern(x + w / 2 + .1, 2.0, z + d / 2 + .35);
    addGlow(x, z + d / 2 + 1.2, w + 4);
    lights.push({ x, y: 2.2, z: z + d / 2 + 1, color: 0xffb060 });
    block(x, z, w + .4, d + .4);
  }
  const stone = (x, z) => {
    B.add('box', x, .2, z, .8, .4, .8, 0, 0x6f7078);
    B.add('cyl', x, .8, z, .3, .8, .3, 0, 0x7b7c84);
    B.add('box', x, 1.4, z, .7, .5, .7, 0, 0x8a8b92);
    B.add('lantern', x, 1.4, z, .42, .36, .74, 0, 0xffc870);
    B.add('roof', x, 1.65, z, 1, .45, 1, 0, 0x565860);
    addGlow(x, z, 3.6);
    block(x, z, .8, .8);
  };
  const torii = (x, z, s = 1, ry = 0) => {
    const cos = Math.cos(ry), sin = Math.sin(ry);
    for (const k of [-1, 1]) {
      B.add('cyl', x + cos * k * 2.3 * s, 2 * s, z - sin * k * 2.3 * s, .42 * s, 4 * s, .42 * s, 0, 0xc0392b);
      block(x + cos * k * 2.3 * s, z - sin * k * 2.3 * s, .8, .8);
    }
    B.add('box', x, 4.15 * s, z, 6.4 * s, .34 * s, .6 * s, ry, 0x6a2f2c);
    B.add('box', x, 3.82 * s, z, 5.9 * s, .34 * s, .42 * s, ry, 0xd14532);
    B.add('box', x, 3.0 * s, z, 5.0 * s, .26 * s, .3 * s, ry, 0xc0392b);
  };

  /* ---- city ---- */
  const special = [SMITH, BENCH, INN];
  house(SMITH.x, SMITH.z - 4, 6, 4, 1, 0x5a2b2b, 0x8d6348);
  B.add('box', SMITH.x, .5, SMITH.z, 1.4, .7, .8, 0, 0x3a3d46); B.add('box', SMITH.x, .95, SMITH.z, 1.9, .26, .9, 0, 0x555a66);
  house(BENCH.x, BENCH.z - 4, 6, 4, 1, 0x1f4a44, 0xcfae84);
  B.add('box', BENCH.x, .55, BENCH.z, 2.4, .2, 1.1, 0, 0x8a5a36);
  lantern(BENCH.x - .6, 1.0, BENCH.z, .45); lantern(BENCH.x + .5, 1.0, BENCH.z, .45, 0xff5038);
  house(INN.x - 6, INN.z - 1, 6, 5, 3, 0x5a2b2b, 0xd8c2a0);
  /* a lot is free if no road, water or other building is under it */
  const fits = (x, z, w, d) => {
    for (let a = -w / 2 - .3; a <= w / 2 + .3; a += .6) for (let b = -d / 2 - .3; b <= d / 2 + .3; b += .6) {
      const t = get(x + a, z + b);
      if (t === T.water || t === T.road || t === T.wood || solid[idx(x + a, z + b)]) return false;
    }
    return true;
  };
  /* pagoda */
  house(24.5, 19.5, 6, 6, 4, 0x24363f, 0x9c4a38);
  /* two or three houses on every city block between the streets */
  for (let kx = -3; kx <= 2; kx++) for (let kz = -3; kz <= 2; kz++) for (const [ox, oz] of [[5.6, 7.4], [11.2, 7.4], [8.4, 7.4]]) {
    const x = kx * 14 + ox, z = kz * 12 + oz, w = 3.6 + R() * 1.2, d = 3 + R() * 1.4;
    if (Math.hypot(x, z) > 38 || (Math.abs(x) < 15 && z > -8 && z < 20)) continue;
    if (special.some(s => Math.hypot(x - s.x, z - s.z) < 8) || !fits(x, z, w, d)) continue;
    house(x, z, w, d, R() < .3 ? 2 : 1);
  }
  lanternString(-12, -2, 12, -2); lanternString(-12, 16, 12, 16, 3.8);
  lanternString(-12, -2, -12, 16); lanternString(12, -2, 12, 16);
  for (let z = -26; z <= 26; z += 13) { post(-2.6, z === 13 ? 20 : z - 3); post(3.4, z + 4); }
  torii(0, 24, 1);
  for (const s of STALLS) block(s.x, s.z - .9, 2.6, .8);

  /* ---- harbor ---- */
  for (const [x, z] of [[-14, 82], [-7, 80], [10, 81], [18, 80], [-26, 84], [-16, 72], [14, 72], [8, 70], [26, 80]])
    if (fits(x, z, 4.4, 3.2)) house(x, z, 4 + R(), 3.2, R() < .2 ? 2 : 1);
  for (const [x, z] of [[-2.4, 93], [2.4, 99], [-20.5, 115], [20.5, 115], [-12, 104.4], [12, 106.6], [0, 115]]) post(x, z);
  lanternString(-20, 104, 20, 104, 2.8);
  /* lighthouse */
  B.add('cyl', 42, 4, 88, 3, 8, 3, 0, 0xd8c2a0); B.add('cyl', 42, 8.6, 88, 2.2, 1.4, 2.2, 0, 0xffd27a);
  B.add('cone', 42, 10, 88, 3.2, 1.6, 3.2, 0, 0x9c3a30); addGlow(42, 88, 18, 0xffc060); block(42, 88, 3.4, 3.4);

  /* ---- shrine hill, torii path, sakura ---- */
  for (let z = -46; z >= -82; z -= 7) { torii(-1, z, .85); stone(-5, z - 3.5); stone(3.4, z - 3.5); }
  house(0, -103, 9, 5, 2, 0x5a2b2b, 0xb23a2e);
  for (let i = 0; i < 90; i++) {
    const x = (R() - .5) * 52, z = -60 - R() * 40;
    if (free(x, z, 2) && Math.abs(x) > 7) { B.add('sakura', x, 0, z, .8 + R() * .5, undefined, undefined, R() * 6); block(x, z, .9, .9); }
  }

  /* ---- rice village ---- */
  for (const [x, z] of [[58, -2], [68, -10], [84, -8], [96, 8], [60, 46], [72, 56], [98, 24], [50, 30]])
    if (fits(x, z, 4.8, 3.4)) house(x, z, 4.4 + R(), 3.4, 1, 0x6b5228, 0xb98e66);
  for (const [x, z] of [[70, 19], [82, 27], [60, 13], [92, 33]]) post(x, z);

  /* ---- harvestable nodes ---- */
  const nodes = [];
  const node = (type, x, z, handles, r = 1.6) => nodes.push({ type, x, z, handles, r, until: 0, solid: false });
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const t = tile[j * N + i], x = i - H + .5, z = j - H + .5;
    if (t === T.soil && i % 2 === 0 && j % 2 === 0) node('rice', x, z, [B.add('rice', x, 0, z, 1.3)], 1.4);
    if (t === T.paddy && R() < .07) B.add('rice', x, -.05, z, .6);
  }
  /* cave surrounds: rocks and dead trees */
  for (let i = 0; i < 260; i++) {
    const a = R() * 6.283, d = 4 + R() * 20, x = CAVE.x + Math.cos(a) * d, z = CAVE.z + Math.sin(a) * d * .8;
    if (!free(x, z, 1) || (z > CAVE.z && Math.abs(x - CAVE.x) < 7)) continue;
    const s = .8 + R() * (d > 12 ? 3 : 1.6);
    const h = B.add('rock', x, s * .25, z, s, s * .8, s, R() * 6, 0x4a4c5a);
    block(x, z, Math.min(s, 2), Math.min(s, 2));
    if (i % 9 === 0) node('stone', x, z + s * .4, [h], 2.2);
  }
  B.add('rock', CAVE.x, 1.5, CAVE.z - 3.6, 9, 7, 5, .3, 0x3c3e4c);
  B.add('rock', CAVE.x - 3.4, 1, CAVE.z - 1.5, 3, 5, 3, 1, 0x45475a);
  B.add('rock', CAVE.x + 3.4, 1, CAVE.z - 1.5, 3, 5, 3, 2, 0x45475a);
  B.add('box', CAVE.x, 1.3, CAVE.z - 1.15, 3.2, 2.8, .2, 0, 0x020203);
  block(CAVE.x, CAVE.z - 3, 9, 3);
  for (let i = 0; i < 26; i++) {
    const x = CAVE.x - 14 + R() * 28, z = CAVE.z + 6 + R() * 12;
    if (free(x, z, 1) && Math.abs(x - CAVE.x) > 4) { B.add('box', x, .5, z, .7, 1, .25, (R() - .5) * .5, 0x6c6f7c, 0, (R() - .5) * .3); block(x, z, .7, .5); }
  }
  for (const k of [-2.6, 2.6]) post(CAVE.x + k, CAVE.z + 1, 0x70ff9a);

  /* forests and countryside */
  for (let k = 0; k < 9000; k++) {
    const x = (R() - .5) * N * .96, z = (R() - .5) * N * .96;
    if (!free(x, z, 1) || roadDist(x, z) < 3.4) continue;
    const t = get(x, z);
    if (t !== T.grass && t !== T.forest) continue;
    if (Math.hypot(x, z) < 36 || Math.hypot(x - CAVE.x, z - CAVE.z) < 24) continue;
    if (SHRINES.some(s => Math.hypot(x - s.x, z - s.z) < 7)) continue;
    const bamboo = Math.hypot(x + 66, z + 70) < 30, forest = t === T.forest, maple = Math.hypot(x + 68, z - 66) < 34;
    const patch = noise(x * .07 + 9, z * .07);
    if (!forest && !bamboo && !maple && (patch < .52 || R() < .45)) {
      if (R() < .12) B.add('bush', x, 0, z, .6 + R() * .8, undefined, undefined, R() * 6);
      continue;
    }
    const kind = bamboo ? 'bamboo' : maple ? (R() < .7 ? 'maple' : 'gold') : forest ? (R() < .5 ? 'oak' : 'pine') : ['oak', 'pine', 'maple', 'gold'][R() * 4 | 0];
    const s = .75 + R() * .55;
    const h = B.add(kind, x, 0, z, s, s, s, R() * 6);
    block(x, z, .9, .9);
    if (k % 7 === 0) node('wood', x, z, [h], 2.0);
  }
  for (let k = 0; k < 1600; k++) {
    const x = (R() - .5) * N * .9, z = (R() - .5) * N * .9;
    if (!free(x, z, 0) || Math.hypot(x, z) < 34) continue;
    if (get(x, z) === T.forest || R() < .25) node('herb', x, z, [B.add('herb', x, 0, z, .8 + R() * .3)], 1.5);
    else B.add('bush', x, 0, z, .35 + R() * .3);
  }
  for (let i = 0; i < 70; i++) {
    const x = (R() - .5) * 190, z = (R() - .5) * 180;
    if (free(x, z, 1) && Math.hypot(x, z) > 36) { const h = B.add('rock', x, .35, z, 1.3 + R(), 1, 1.3, R() * 6, 0x70727c); block(x, z, 1, 1); node('stone', x, z, [h], 2.0); }
  }
  /* roadside lanterns everywhere */
  ROADS.forEach(r => {
    for (let i = 0; i < r.length - 1; i++) {
      const [ax, az] = r[i], [bx, bz] = r[i + 1], len = Math.hypot(bx - ax, bz - az);
      for (let d = 6, n = 0; d < len; d += 11, n++) {
        const side = n % 2 ? 2.5 : -2.5;
        const x = ax + (bx - ax) * d / len - (bz - az) / len * side, z = az + (bz - az) * d / len + (bx - ax) / len * side;
        if (free(x, z, 0) && Math.hypot(x, z) > 30) (n % 3 ? stone(x, z) : post(x, z));
      }
    }
  });
  /* bridge rails */
  for (let j = 1; j < N - 1; j++) for (let i = 1; i < N - 1; i++) {
    if (tile[j * N + i] !== T.wood) continue;
    const x = i - H + .5, z = j - H + .5;
    B.add('box', x, -.06, z, 1.02, .16, 1.02, 0, (i + j) % 2 ? 0x8a5a36 : 0x7a4e2f);
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      if (tile[(j + dz) * N + i + dx] !== T.water) continue;
      B.add('box', x + dx * .46, .62, z + dz * .46, dz ? 1 : .1, .12, dx ? 1 : .1, 0, 0xb23a2e);
      if ((i + j) % 3 === 0) B.add('cyl', x + dx * .46, .2, z + dz * .46, .18, 1.2, .18, 0, 0x8c2e24);
      if ((i * 3 + j) % 11 === 0) { lantern(x + dx * .46, 1.1, z + dz * .46, .38); addGlow(x, z, 4, 0xff9a3c, .05); }
    }
  }

  /* shrines */
  const shrines = SHRINES.map((s, n) => {
    B.add('cyl', s.x, .2, s.z, 5.4, .4, 5.4, 0, 0x6c6e78);
    B.add('cyl', s.x, .45, s.z, 4, .2, 4, 0, 0x14363c);
    torii(s.x, s.z + 3.6, .7);
    stone(s.x - 3.4, s.z); stone(s.x + 3.4, s.z);
    block(s.x, s.z, 3, 3);
    const orb = new THREE.Mesh(G.ball, new THREE.MeshBasicMaterial({ color: 0x34424a }));
    orb.position.set(s.x, 2.2, s.z); orb.scale.setScalar(1.3);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(.5, 1.6, 26, 12, 1, true),
      new THREE.MeshBasicMaterial({ color: s.color, transparent: true, opacity: .16, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    beam.position.set(s.x, 13, s.z); beam.visible = false;
    scene.add(orb, beam);
    return { ...s, orb, beam, n };
  });

  B.build(scene);

  /* ---- fishing spots ---- */
  const fishing = [[-3, 110], [3, 112], [-18, 108], [18, 108], [-22.5, 112], [-55, 76], [-72, 68], [riverX(20) + 4, 20], [riverX(-28) - 4, -28], [riverX(38) + 4, 38], [-10, 106]]
    .map(([x, z]) => {
      const ring = new THREE.Mesh(new THREE.RingGeometry(.5, .66, 20).rotateX(-Math.PI / 2),
        new THREE.MeshBasicMaterial({ color: 0x9ff0ff, transparent: true, opacity: .8 }));
      // put the splash in the water next to where the player stands
      let wx = x, wz = z;
      for (const [dx, dz] of [[2, 0], [-2, 0], [0, 2], [0, -2], [3.5, 0], [-3.5, 0], [0, 3.5]])
        if (get(x + dx, z + dz) === T.water) { wx = x + dx; wz = z + dz; break; }
      ring.position.set(wx, -.3, wz); scene.add(ring);
      let px = x, pz = z;
      for (let r = 0; r < 8 && get(px, pz) === T.water; r++) { px += (riverX(pz) < px ? 1 : -1); }
      return { x: px, z: pz, wx, wz, ring };
    });

  /* ---- floating lanterns, boats, koi ---- */
  const floatGeo = merge([part(G.box, 0x5a3420, 0, 0, 0, 0, 0, 0, .7, .08, .7), part(G.box, 0xffb050, 0, .25, 0, 0, 0, 0, .34, .4, .34)]);
  const floats = new THREE.InstancedMesh(floatGeo, new THREE.MeshBasicMaterial({ vertexColors: true }), 170);
  const fdata = [];
  for (let i = 0; i < 170; i++) {
    if (i < 70) fdata.push({ river: true, z: -100 + R() * 200, off: (R() - .5) * 4.4, sp: .4 + R() * .6, ph: R() * 6 });
    else if (i < 95) fdata.push({ x: LAKE.x + (R() - .5) * 22, z: LAKE.z + (R() - .5) * 13, ph: R() * 6 });
    else fdata.push({ x: (R() - .5) * 90, z: 110 + R() * 24, ph: R() * 6 });
  }
  floats.frustumCulled = false;
  scene.add(floats);
  const boatGeo = merge([part(G.box, 0x6a3f28, 0, .1, 0, 0, 0, 0, 1.6, .5, 4), part(G.cone, 0x6a3f28, 0, .1, 2.5, Math.PI / 2, 0, 0, 1.6, 1.2, .5),
    part(G.box, 0x2c4450, 0, 1.2, -.6, 0, 0, 0, 1.6, .2, 1.8), part(G.cyl, 0x3a2418, 0, .7, -.6, 0, 0, 0, .14, 1.1, .14), part(G.ball, 0xffc060, 0, .8, 1.6, 0, 0, 0, .55, .65, .55)]);
  const boats = [];
  for (const [cx, cz, rx, rz, sp] of [[-34, 114, 10, 6, .09], [34, 116, 12, 7, -.07], [0, 128, 40, 8, .04], [-64, 76, 9, 5, .12], [118, 10, 6, 40, .03], [-116, -20, 5, 44, -.025]]) {
    const m = new THREE.Mesh(boatGeo, vmat()); scene.add(m); boats.push({ m, cx, cz, rx, rz, sp, a: R() * 6 });
  }

  /* ---- crowds ---- */
  const walkable = (x, z) => inside(x, z) && !solid[idx(x, z)] && tile[idx(x, z)] !== T.water;
  const clearLine = (ax, az, bx, bz) => {
    const n = Math.ceil(Math.hypot(bx - ax, bz - az) * 2);
    for (let i = 0; i <= n; i++) if (!walkable(ax + (bx - ax) * i / n, az + (bz - az) * i / n)) return false;
    return true;
  };
  const robes = [0x8c3b3b, 0x3b5d8c, 0x4d7a52, 0x8a5f9c, 0xc28a3a, 0x3f6e70, 0xb05a6a];
  const groups = [...robes.map((r, i) => person({ robe: r, hat: i % 3 === 0 ? 0xc9a86a : null, hair: i % 2 ? 0x2a1a18 : 0x6a4632 })), fox(0x8c3b3b), fox(0x3f6e70)];
  const hubs = [[0, 6, 14, 55], [0, 0, 30, 45], [0, 96, 16, 30], [76, 22, 16, 18], [-70, -4, 14, 9], [0, -74, 6, 10], [-64, 60, 10, 10]];
  const npcs = [];
  for (const [hx, hz, hr, count] of hubs) for (let i = 0; i < count; i++) {
    for (let tries = 0; tries < 60; tries++) {
      const x = hx + (R() - .5) * 2 * hr, z = hz + (R() - .5) * 2 * hr;
      if (walkable(x, z)) { npcs.push({ x, z, tx: x, tz: z, hx, hz, hr, sp: 1 + R() * 1.6, wait: R() * 3, ry: R() * 6, g: R() * groups.length | 0, ph: R() * 6 }); break; }
    }
  }
  const crowd = groups.map((g, gi) => {
    const list = npcs.filter(n => n.g === gi);
    const m = new THREE.InstancedMesh(g, vmat(), Math.max(1, list.length));
    m.count = list.length; m.frustumCulled = false; scene.add(m);
    return { m, list };
  });

  /* ---- wisps and fireflies ---- */
  const dots = (count, color, size, place) => {
    const p = new Float32Array(count * 3), base = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) base.set(place(), i * 3);
    p.set(base);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    const m = new THREE.Points(g, new THREE.PointsMaterial({ color, size, map: glowTex(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    m.frustumCulled = false; scene.add(m);
    return { g, p, base };
  };
  const fireflies = dots(1500, 0xc8ff70, .42, () => [(R() - .5) * 220, .4 + R() * 2.4, (R() - .5) * 210]);
  const petals = dots(500, 0xffa8c0, .3, () => [(R() - .5) * 60, R() * 6, -58 - R() * 46]);
  const wisps = dots(140, 0x8fe8ff, 1.5, () => [(R() - .5) * 200, 1 + R() * 2, (R() - .5) * 190]);
  const smoke = new THREE.PointsMaterial({ color: 0x8890a8, size: 1.6, map: glowTex(), transparent: true, opacity: .16, depthWrite: false });
  const sp = new Float32Array(300 * 3), chim = lights.filter((_, i) => i % 2 === 0).slice(0, 60);
  const sg = new THREE.BufferGeometry(); sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
  const smokePts = new THREE.Points(sg, smoke); smokePts.frustumCulled = false; scene.add(smokePts);

  /* ---- fireworks ---- */
  const bursts = [];
  const burstTex = glowTex();
  function firework(x, z, color) {
    const n = 90, p = new Float32Array(n * 3), v = [];
    for (let i = 0; i < n; i++) {
      p.set([x, 9, z], i * 3);
      const a = R() * 6.283, b = Math.acos(2 * R() - 1), s = 3 + R() * 4;
      v.push([Math.sin(b) * Math.cos(a) * s, Math.cos(b) * s, Math.sin(b) * Math.sin(a) * s]);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    const m = new THREE.Points(g, new THREE.PointsMaterial({ color, size: .8, map: burstTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    m.frustumCulled = false; scene.add(m); bursts.push({ m, p, v, t: 0 });
  }

  /* ---- lights ---- */
  scene.add(new THREE.HemisphereLight(0xa6c4ee, 0x52362c, 1.85));
  const moon = new THREE.DirectionalLight(0xbcd0ff, 1.0); moon.position.set(-30, 50, 20); scene.add(moon);
  const pool = Array.from({ length: quality > 1 ? 6 : 4 }, () => { const l = new THREE.PointLight(0xffa050, 0, 13, 1.6); scene.add(l); return l; });

  const dummy = new THREE.Object3D();
  let poolT = 0, smokeT = 0, fwT = 8;
  function update(dt, t, px, pz) {
    waterMat.uniforms.t.value = t;
    if ((poolT -= dt) < 0) {
      poolT = .35;
      const near = lights.map(l => [(l.x - px) ** 2 + (l.z - pz) ** 2, l]).filter(a => a[0] < 1000).sort((a, b) => a[0] - b[0]);
      pool.forEach((pl, i) => {
        const l = near[i]?.[1];
        pl.intensity = l ? 14 : 0;
        if (l) { pl.position.set(l.x, l.y, l.z); pl.color.set(l.color); }
      });
    }
    for (const { m, list } of crowd) {
      list.forEach((n, i) => {
        const dx = n.tx - n.x, dz = n.tz - n.z, d = Math.hypot(dx, dz);
        let moving = false;
        if (n.wait > 0) n.wait -= dt;
        else if (d < .2) {
          const x = n.x + (Math.random() - .5) * 16, z = n.z + (Math.random() - .5) * 16;
          if (Math.hypot(x - n.hx, z - n.hz) < n.hr * 1.4 && clearLine(n.x, n.z, x, z)) { n.tx = x; n.tz = z; n.wait = Math.random() * 2.5; }
        } else {
          const s = Math.min(d, n.sp * dt);
          n.x += dx / d * s; n.z += dz / d * s; n.ry = Math.atan2(dx, dz); moving = true;
        }
        dummy.position.set(n.x, moving ? Math.abs(Math.sin(t * 8 + n.ph)) * .1 : 0, n.z);
        dummy.rotation.set(0, n.ry, moving ? Math.sin(t * 8 + n.ph) * .06 : 0);
        dummy.scale.setScalar(.92);
        dummy.updateMatrix(); m.setMatrixAt(i, dummy.matrix);
      });
      m.instanceMatrix.needsUpdate = true;
    }
    fdata.forEach((f, i) => {
      if (f.river) {
        f.z += f.sp * dt; if (f.z > 104) f.z = -104;
        dummy.position.set(riverX(f.z) + f.off, -.34 + Math.sin(t * 2 + f.ph) * .05, f.z);
      } else dummy.position.set(f.x + Math.sin(t * .2 + f.ph) * 1.2, -.34 + Math.sin(t * 2 + f.ph) * .06, f.z + Math.cos(t * .17 + f.ph));
      dummy.rotation.set(0, f.ph + t * .1, 0); dummy.scale.setScalar(1); dummy.updateMatrix(); floats.setMatrixAt(i, dummy.matrix);
    });
    floats.instanceMatrix.needsUpdate = true;
    for (const b of boats) {
      b.a += b.sp * dt;
      b.m.position.set(b.cx + Math.cos(b.a) * b.rx, -.4 + Math.sin(t * 1.4 + b.a * 9) * .07, b.cz + Math.sin(b.a) * b.rz);
      b.m.rotation.y = Math.atan2(-Math.sin(b.a) * b.rx * Math.sign(b.sp), Math.cos(b.a) * b.rz * Math.sign(b.sp));
    }
    const drift = (d, ax, ay, sp2) => {
      for (let i = 0; i < d.p.length; i += 3) {
        d.p[i] = d.base[i] + Math.sin(t * sp2 + i) * ax;
        d.p[i + 1] = d.base[i + 1] + Math.sin(t * sp2 * 1.7 + i * .7) * ay;
        d.p[i + 2] = d.base[i + 2] + Math.cos(t * sp2 * .8 + i) * ax;
      }
      d.g.attributes.position.needsUpdate = true;
    };
    drift(fireflies, 1.2, .5, .6); drift(wisps, 3, .6, .25); drift(petals, 2.5, 1.5, .45);
    smokeT += dt;
    for (let i = 0; i < 300; i++) {
      const c2 = chim[i % Math.max(1, chim.length)]; if (!c2) break;
      const a = (smokeT * .18 + i * .2137) % 1;
      sp.set([c2.x + a * 1.8 + Math.sin(i), 4 + a * 4, c2.z - 2.5], i * 3);
    }
    sg.attributes.position.needsUpdate = true;
    for (const f of fishing) { const k = .7 + (t * .8 + f.x) % 1; f.ring.scale.setScalar(k); f.ring.material.opacity = 1.7 - k; }
    if ((fwT -= dt) < 0) { fwT = 7 + Math.random() * 9; firework((Math.random() - .5) * 40 + (pz > 50 ? 0 : px), pz > 50 ? 122 : pz - 16, [0xffb050, 0xff6a8a, 0x8fe8ff, 0xc8ff70][Math.random() * 4 | 0]); }
    for (let k = bursts.length - 1; k >= 0; k--) {
      const b = bursts[k]; b.t += dt;
      for (let i = 0; i < b.v.length; i++) {
        b.v[i][1] -= 3 * dt;
        for (let a = 0; a < 3; a++) { b.p[i * 3 + a] += b.v[i][a] * dt; b.v[i][a] *= 1 - dt * 1.2; }
      }
      b.m.geometry.attributes.position.needsUpdate = true;
      b.m.material.opacity = Math.max(0, 1 - b.t / 2.2);
      if (b.t > 2.2) { scene.remove(b.m); b.m.geometry.dispose(); b.m.material.dispose(); bursts.splice(k, 1); }
    }
    orbs(t);
    for (const n of nodes) if (n.until && t > n.until) { n.until = 0; n.handles.forEach(h => Batcher.show(h, true)); }
  }
  const orbs = t => shrines.forEach(s => { s.orb.position.y = 2.2 + Math.sin(t * 1.5 + s.n) * .2; });

  /* minimap image */
  const map = document.createElement('canvas'); map.width = map.height = N;
  const mg = map.getContext('2d'), img = mg.createImageData(N, N);
  const MC = [[14, 44, 56], [178, 154, 110], [62, 100, 68], [40, 76, 52], [196, 156, 104], [150, 140, 152], [128, 86, 62], [176, 114, 70], [48, 104, 108]];
  for (let i = 0; i < N * N; i++) {
    const c2 = solid[i] && tile[i] !== T.water ? (tile[i] === T.forest ? [26, 54, 40] : [110, 76, 70]) : MC[tile[i]];
    img.data.set([...c2, 255], i * 4);
  }
  mg.putImageData(img, 0, 0);

  return { scene, houses, update, walkable, nodes, shrines, fishing, firework, map, npcs };
}

/* Market spirits: foxes and ghosts that queue at your stalls. */
export const GOODS = { rice: { e: '🍚', price: 9 }, herb: { e: '🌿', price: 10 }, fish: { e: '🐟', price: 16 }, lantern: { e: '🏮', price: 34 } };
export function stallMesh(n) {
  const g = new THREE.Group();
  const top = [0xb23a2e, 0x2f6a74, 0xc28a3a, 0x6a4a8a, 0x3f7a4c][n];
  g.add(new THREE.Mesh(merge([
    part(G.box, 0x7a4a2e, 0, .55, -.9, 0, 0, 0, 2.6, 1.0, .8), part(G.box, 0x9c6a40, 0, 1.1, -.9, 0, 0, 0, 2.8, .12, 1.0),
    part(G.cyl, 0x3a2218, -1.3, 1.4, -1.5, 0, 0, 0, .12, 2.8, .12), part(G.cyl, 0x3a2218, 1.3, 1.4, -1.5, 0, 0, 0, .12, 2.8, .12),
    part(G.box, top, 0, 2.85, -1.2, .28, 0, 0, 3.1, .14, 1.6),
    part(G.ball, 0xd8c060, -.8, 1.3, -.85, 0, 0, 0, .4, .3, .4), part(G.ball, 0x6fae5a, 0, 1.3, -.85, 0, 0, 0, .4, .3, .4), part(G.ball, 0x7ab8d0, .8, 1.3, -.85, 0, 0, 0, .4, .3, .4),
  ]), vmat()));
  const l = new THREE.Mesh(G.ball, new THREE.MeshBasicMaterial({ color: 0xffa046 }));
  l.position.set(1.5, 2.3, -.5); l.scale.set(.5, .65, .5); g.add(l);
  const l2 = l.clone(); l2.position.x = -1.5; g.add(l2);
  g.position.set(STALLS[n].x, 0, STALLS[n].z);
  return g;
}
export function spiritMesh(kind) {
  const geoS = kind % 3 === 2
    ? merge([part(G.ball, 0xdff6ff, 0, 1.15, 0, 0, 0, 0, .95, 1, .9), part(G.cone, 0xbfe6ff, 0, .55, 0, Math.PI, 0, 0, .8, .9, .75),
      part(G.box, 0x123040, -.18, 1.2, .43, 0, 0, 0, .1, .16, .05), part(G.box, 0x123040, .18, 1.2, .43, 0, 0, 0, .1, .16, .05)])
    : fox([0x6a3a8a, 0x2f6a74, 0x9c4a38][kind % 3]);
  const m = new THREE.Mesh(geoS, kind % 3 === 2 ? new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: .8 }) : vmat());
  return m;
}
export const bubble = good => {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: emojiTex(GOODS[good].e), depthTest: false }));
  s.scale.setScalar(1.3); s.position.y = 2.7; s.renderOrder = 10;
  return s;
};

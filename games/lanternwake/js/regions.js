/* What grows, stands and lives in the new country, region by region. Its own dice, so that the old island stays as it was. */
import * as WI from './wilds.js';
import * as WW from './wildwares.js';
import * as THREE from 'three';
import { C, L, MB, rng, noise, clamp, smooth, lerp } from './mb.js';
import { surf } from './gfx.js';
import { ledges } from './rocks.js';
import { dress } from './roadside.js';
import * as A from './build.js';
import * as W from './farwares.js';
import * as FW from './fieldwares.js';
import { WAY, wayGeo } from './waywares.js';
import { deer } from './beasts.js';
import { T, H, N, BASE, FIELDS, ROADS, inTown } from './ground.js';
import { initSigns, forks } from './signs.js';
import { crowGeo } from './curios.js';
import { PATHS, POOLS, POURS, white } from './lands.js';
import { flowM, SPOTS, clearFar } from './spots.js';
import { boat } from './waterwares.js';

/* names, for the banner, the map and the journal. The first that fits wins. */
export const FAR_PLACES = [
  { name: 'Long White Fall', x: -46, z: -172, r: 21 }, { name: 'Tansy Mill', x: 174, z: 14, r: 30 }, { name: 'Lamp Point', x: 193, z: 190, r: 22 }, { name: 'Beck Gorge', x: -134, z: -152, r: 26 }, { name: 'Reedwater', x: -186, z: 118, r: 28 },
  { name: 'Pearl String Isles', x: 0, z: 182, r: 58 }, { name: 'Snowbell Heights', x: -6, z: -206, r: 46 }, { name: 'Copper Steps', x: 158, z: -132, r: 62 }, { name: 'Stillmere', x: -178, z: 10, r: 42 }, { name: 'Meltwater Vale', x: 8, z: -142, r: 52 }, { name: 'The Elder Grove', x: -206, z: -76, r: 34 },
  { name: 'Saltglass Coast', x: 160, z: 146, r: 46 }, { name: 'Reedwater Marsh', x: -148, z: 142, r: 58 }, { name: 'Oldroot Forest', x: -142, z: -44, r: 70 }, { name: 'Windrow Plain', x: 178, z: 56, r: 86 }, { name: 'Snowbell Heights', x: 0, z: -205, r: 120, far: 1 },
];
/* stones that remember who touched them */
export const WAYS = [
  ['city', 'Lantern City', 4.6, 24], ['harbor', 'Moonwater Harbor', 5, 82], ['shrine', 'Great Shrine Hill', -5, -46], ['land', 'Your Land', 47.8, -36], ['farms', 'Rice Village', 80, 28], ['hollow', 'The Hollow', 68, -61], ['forest', 'Whispering Forest', -75, -8], ['maple', 'Maple Lake', -55, 57], ['bamboo', 'Bamboo Deep', -62, -78],
  ['vale', 'Meltwater Vale', -28, -151], ['hut', 'Snowbell Heights', -9, -201], ['copper', 'Copper Steps', 162, -150], ['mill', 'Tansy Mill', 163, 10], ['coast', 'Saltglass Coast', 162, 136], ['point', 'Lamp Point', 186, 176], ['isles', 'Pearl String Isles', 5, 146], ['reeds', 'Reedwater', -186, 112], ['mere', 'Stillmere', -144, 56], ['oldroot', 'Oldroot Forest', -139, -31], ['elders', 'The Elder Grove', -208, -45],
];
/* where the boards of the signposts lead to: the end of your lane and the foot of the long stairs, not the waystones beside them */
const GOALS = WAYS.map(([id, n, x, z]) => id === 'city' ? [n, 0, 0, 1] : id === 'land' ? [n, 50.5, -29] : id === 'shrine' ? [n, 0, -88] : [n, x, z]);
/* nothing green stands on snow */
const TENDER = { flower: 1, fern: 1, azalea: 1, redbush: 1, reed: 1 };
const WEAR = { oldroot: 1, giants: 1 };

export function settle(K) {
  const { scene, B, F, kind, hAt, slope, get, tile, solid, idx, inside, roadDist, landAt, solidM, noCut, geoAt, lamp, toro, light, shade, block, free, free2, node, string, lant, place, fits, HV, spots } = K, R = rng(2027), moving = [], turning = [], fishing = [], pick = l => l[R() * l.length | 0], jit = (a = .4, b = .22) => { const v = 1 - a / 2 + R() * a, w = (R() - .5) * b; return [v * (1 + w), v, v * (1 - w)]; };
  const put = (k, x, z, s = 1, ry = R() * 6.283, c = null, dy = 0) => B.add(k, x, hAt(x, z) + dy, z, s, ry, c), any = (k, n) => k + (R() * n | 0);
  const plant = (k, x, z, s, c = jit()) => { const m = any(k, F[k].length), ry = R() * 6.283; return z < -128 && TENDER[k] && white(x, z) > .42 ? null : B.add(m, x, hAt(x, z), z, s, ry, c); }, rock = (x, z, s, sy = .9, hard = 1) => { const h = B.add(s > 1.15 ? any('bluff', 3) : any('rock', 5), x, hAt(x, z) + s * (.12 - Math.min(.62, Math.max(0, slope(x, z) - .55) * .7)), z, [s, s * sy, s * (.8 + R() * .4)], R() * 6.283); if (hard) { const w = Math.min(2.4, s * 1.5); block(x, z, w, w, s * .62); shade(x, z, s * 1.3, s * 1.1, .9); } return h; };
  const tree = (k, x, z, s, c) => { const h = plant(k, x, z, s, c); block(x, z, .9, .9, .26 * (s.length ? s[0] : s) + .04); shade(x, z, .8, .8, .5); return h; };
  const ringOf = (n, r, f, a0 = 0) => { for (let i = 0; i < n; i++) { const a = a0 + i / n * 6.283; f(Math.cos(a) * r, Math.sin(a) * r, a, i); } };

  /* ---- models ---- */
  const wide = surf('solid', { double: true }), leafy = F.mats.leafM; kind('mill', FW.mill()); [0, 1, 2].forEach(k => kind('palm' + k, WW.palm(k), wide)); [0, 1].forEach(k => kind('giant' + k, WI.giant(k), undefined, { far: 158 })); [0, 1, 2].forEach(k => kind('pillar' + k, WW.pillar(k))); kind('arch', WW.arch()); kind('slab', WW.slab()); kind('log', WW.log()); kind('stump', WW.stump()); [0, 1].forEach(k => kind('shroom' + k, WW.shroom(k), solidM, { cast: false })); kind('bloom', FW.bloom(), solidM, { cast: false, tinted: true });
  kind('hay', FW.hay()); kind('scare', crowGeo(true)); [0, 1].forEach(k => kind('crag' + k, ledges(k), F.mats.rockM, { tinted: true })), [0, 1].forEach(k => kind('ledges' + k, ledges(k), F.mats.rockM, { tinted: true })); kind('shell', WW.shell(), solidM, { cast: false }); kind('drift', WW.drift()); kind('way', WI.way()); kind('cairn', WW.cairn()); kind('brazier', WW.brazier()); kind('heron', WI.heron()); kind('skiff', boat(), noCut); kind('shellhorn', FW.horn()); [0, 1, 2].forEach(k => K.B.kind('oak' + k + 'top', [F.oak[k][1]], { tinted: true })); [0, 1, 2].forEach(k => kind('fruit' + k, FW.fruit(F.oak[k][1][0]), solidM, { cast: false }));
  const MV = A.millHouses(), MILL = MV.map((h, i) => ['mv' + i, h]); MV.forEach((h, i) => kind('mv' + i, h.geo));

  /* ---- villages ---- */
  const { row } = K; row('S', 146, 165.4, 11.4, MILL); row('S', 178.4, 206, 8.2, MILL); row('N', 178.4, 197, 17.4, MILL); row('N', 148, 166.4, 27.2, MILL); row('E', 26, 43, 168.4, MILL); row('W', 26, 43, 175.6, MILL); row('E', -12, 2, 166.4, MILL);
  { const x = 172, z = 14; B.add('planter', x, hAt(x, z), z, 1); B.add('gold0', x, hAt(x, z) + .3, z, 1.2, 1); block(x, z, 3, 3); shade(x, z, .9, .9, .6); ringOf(6, 7.2, (a, b) => { if (free2(x + a, z + b)) lamp(x + a, z + b); }, .5); for (const [a, b, k, ry] of [[-6.4, -4.6, 0, .9], [6.2, -4.8, 2, -.8], [-6.2, 4.8, 4, 2.2]]) { B.add('stall' + k, x + a, hAt(x + a, z + b), z + b, .95, ry); block(x + a, z + b, 2, 2); light(x + a * .7, 2, z + b * .7, A.WARM, 1.9, 7, true); }
    for (const [a, b, k] of [[4.4, 5.2, 1], [-3.2, 6.4, 2]]) { B.add('para' + k, x + a, hAt(x + a, z + b), z + b, 1, R()); block(x + a, z + b + .5, 1.2, 1.2); light(x + a + .6, 1.7, z + b + .6, A.WARM, 1.1, 5, true); } B.add('well', x + 1.4, hAt(x + 1.4, z - 6.8), z - 6.8, 1); block(x + 1.4, z - 6.8, 2, 2);
    for (const [a, b, c, d] of [[-8, -3, 8, -3], [-8, 3.4, 8, 3.4]]) string(x + a, z + b, x + c, z + d, 4.6); ringOf(8, 9.6, (a, b, w, i) => { const u = x + a, v = z + b; if (get(u, v) === T.grass && free2(u, v) && roadDist(u, v) > 2.4) { B.add('nobori' + i % 4, u, hAt(u, v), v, 1, R() * .5); block(u, v, .3, .3); } }, .3);
    for (let i = 0; i < 70; i++) { const u = x + (R() - .5) * 60, v = z + (R() - .5) * 52; if (!free(u, v, 0) || roadDist(u, v) < 2.4) continue; const q = R(); if (q < .2) { put('hay', u, v, 1); block(u, v, 1.2, 1.2, .62); } else if (q < .45) { put(R() < .6 ? 'barrel' : 'crate', u, v); block(u, v, .6, .6); } else if (q < .6) tree('gold', u, v, .8 + R() * .3); else plant(pick(['azalea', 'bush', 'flower']), u, v, .7 + R() * .5); } }
  /* Reedwater: four thatched houses round a landing */
  row('S', -204, -183, 111.4, K.FARM); row('N', -206, -186, 124.2, K.FARM); for (const [x, z] of [[-184, 119.4], [-196, 119.6], [-178, 111]]) if (free2(x, z)) lamp(x, z); put('skiff', -171, 119, 1, .5); light(-171, 1.4, 119, A.WARM, 1.6, 6, true); { const x = -193, z = 121.6; B.add('stall1', x, hAt(x, z), z, 1, Math.PI); block(x, z + .8, 2.6, .9); light(x, 2, z - .6, A.WARM, 1.9, 7, true); }
  /* the fishers of the Saltglass coast */
  row('S', 178, 184, 124.6, K.KURA); row('W', 118, 137, 189.4, K.HOMES); for (const [x, z] of [[183.6, 126], [188.6, 116]]) if (free2(x, z)) lamp(x, z); for (const [x, z, k] of [[151, 131, 0], [159, 130.6, 1], [168, 151, 2], [131, 147, 0], [142, 151, 1]]) if (free2(x, z)) { put('para' + k, x, z, 1); block(x, z + .4, 1.1, 1.1); light(x + .5, 1.7, z + .5, A.WARM, 1.1, 5, true); }
  place('hv7', HV[7], -14, -214.6, .12); place('hv4', HV[4], -6, -212.4, -.16); for (const [x, z] of [[-19.6, -201.4], [-8, -209.6], [-19.6, -210]]) if (!solid[idx(x, z)]) lamp(x, z); string(-20.6, -208.6, -7.6, -208.6, 4.4);

  /* ---- landmarks and quiet places ---- */
  const spot = id => SPOTS.find(s => s.id === id), glow = (x, z, c, i, r, y = 1.2) => light(x, y, z, c, i, r, true), seat = (s, extra = 0) => { const [x, z, , ry] = s.seat; B.add('bench', x, hAt(x, z), z, 1, ry + Math.PI + extra); block(x, z, 1.2, .5); };
  { const s = spot('hut'); put('brazier', s.x, s.z, 1.1, 0); block(s.x, s.z, 1, 1); glow(s.x, s.z, [1, .45, .15], 4, 11); seat(s); const o = [2.4, -.4]; B.add('bench', s.x + o[0], hAt(s.x, s.z), s.z + o[1], 1, -Math.PI / 2); }
  { const s = spot('longfall'); seat(s); toro(s.seat[0] - 2, s.seat[1] + .6); glow(-45.6, -174, [.35, .75, 1], 3, 14); }
  { const s = spot('cairn'); put('cairn', s.x, s.z, 1.5, 0); block(s.x, s.z, 1.6, 1.6, .8); ringOf(5, 3.4, (a, b, w, i) => { put('cairn', s.x + a, s.z + b, .4 + R() * .3); }); toro(s.x + 3, s.z + 2.6); }
  { const s = spot('mill'); seat(s); }
  for (const [x, z, ry] of [[212, -30, .3], [150, 62, .2], [206, 36, -.5], [146, -34, .5], [116, 72, .4]]) { put('mill', x, z, 1, ry); block(x, z, 4.4, 4.4, 2.35); shade(x, z, 3.4, 3.4, 1); const o = new THREE.Mesh(sailGeo ??= FW.sails(), wide); o.position.set(x + Math.sin(ry) * 2.2, hAt(x, z) + 7.35, z + Math.cos(ry) * 2.2); o.rotation.order = 'YXZ'; o.rotation.y = ry; o.castShadow = true; o.visible = false; scene.add(o); moving.push(o); turning.push({ o, x, z, v: .35 + R() * .25 }); light(x + Math.sin(ry) * 3.6, 2, z + Math.cos(ry) * 3.6, A.WARM, 2, 9, true); put('hay', x + 3.8, z + 1.8, 1); block(x + 3.8, z + 1.8, 1.2, 1.2, .62); }
  { const s = spot('orchard'); for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) { if (!i && !j) continue; const x = s.x + i * 4.7, z = s.z + j * 4.7, q = R() * 6.283, k = .9 + R() * .15; if (Math.hypot(i, j) > 2.5) continue; const o = R() * 3 | 0; B.add('oak' + o, x, hAt(x, z), z, k, q, [1.08, 1.05, .8]); B.add('fruit' + o, x, hAt(x, z), z, k, q); block(x, z, .9, .9, .3); shade(x, z, .8, .8, .5); if (R() < .5) { put('crate', x + 1.1, z + .7, .8); block(x + 1.1, z + .7, .5, .5); } } glow(s.x, s.z, A.WARM, 2.4, 10); lamp(s.x + 1.6, s.z + 1.2); }
  { const s = spot('beacon'), Z = s.z + 3.9; geoAt(A.lighthouse(13.3, 31), s.x, hAt(s.x, s.z), Z, Math.PI); block(s.x, Z, 5, 5, 2.7); shade(s.x, Z, 4.6, 4.6); glow(s.x + 2, s.z - 1, A.AMBER, 4.5, 18, 4); const y = hAt(s.x, s.z) + 14.4; const beam = new THREE.Mesh(new THREE.CylinderGeometry(.5, 3.2, 40, 14, 1, true).rotateX(Math.PI / 2).translate(0, 0, 21), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, vertexShader: 'varying float d; varying vec3 n,v; void main(){ d=position.z/42.; vec4 p=modelViewMatrix*vec4(position,1.); v=normalize(-p.xyz); n=normalize(normalMatrix*normal); gl_Position=projectionMatrix*p; }', fragmentShader: 'varying float d; varying vec3 n,v; void main(){ float f=pow(abs(dot(n,v)),1.6); gl_FragColor=vec4(vec3(1.,.78,.42)*f*pow(1.-d,1.7)*.42,0.); }' })); beam.position.set(s.x, y, Z); beam.layers.set(1); beam.renderOrder = 4; beam.frustumCulled = false; beam.visible = false; scene.add(beam); moving.push(beam); turning.push({ o: beam, x: s.x, z: Z, v: .32, beam: 1 }); }
  { const s = spot('pools'); glow(s.x, s.z, [.4, .85, 1], 2, 9); }
  { const s = spot('wreck'); geoAt(FW.wreck(), s.x, hAt(s.x, s.z) - .1, s.z, .7); for (const [a, b] of [[-1.4, -1.8], [0, 0], [1.6, 2]]) block(s.x + a, s.z + b, 2, 2, 1.1); glow(s.x + 1.5, s.z + .6, A.WARM, 2.2, 9); }
  { const s = spot('shells'); ringOf(7, 2.6, (a, b, w, i) => { const x = s.x + a, z = s.z + b; put('shellhorn', x, z, .8 + (i % 3) * .22, -w); block(x, z, .5, .5, .3); }); glow(s.x, s.z, [1, .7, .8], 2.2, 9); }
  { const s = spot('gate'); put('arch', s.x, s.z - 2.4, 1.05, .1); block(s.x - 2.1, s.z - 2.4, 1.2, 1.2); block(s.x + 2.1, s.z - 2.4, 1.2, 1.2); put('slab', s.x, s.z, 1, .1); for (const [a, b, k] of [[-4.2, 1.6, 1], [4, 2, 2]]) { put('pillar' + k, s.x + a, s.z + b, 1); block(s.x + a, s.z + b, 1, 1, .5); } glow(s.x, s.z - 2, [.35, 1, .8], 3, 12); }
  { const s = spot('court'); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) put('slab', s.x + i * 5.2, s.z + j * 5.2, 1, R() < .5 ? 0 : Math.PI / 2); ringOf(8, 8.6, (a, b, w, i) => { const k = i % 3; put('pillar' + k, s.x + a, s.z + b, 1.1); block(s.x + a, s.z + b, 1.1, 1.1, .55); if (i % 2) glow(s.x + a * .8, s.z + b * .8, [.35, 1, .7], 1.3, 6); }, .2); put('arch', s.x, s.z - 11, 1.1, 0); for (const k of [-2.3, 2.3]) block(s.x + k, s.z - 11, 1.2, 1.2); put('cairn', s.x, s.z, .9); block(s.x, s.z, 1.2, 1.2, .55); }
  { const s = spot('elders'); [[0, -5.4, 0], [-6, 4, 1], [6.4, 3.4, 0]].forEach(([a, b, k]) => big(s.x + a, s.z + b, k, 1.15)); glow(s.x, s.z, [.4, 1, .65], 3, 14); for (let i = 0; i < 26; i++) { const a = R() * 6.283, d = 3 + R() * 9, x = s.x + Math.cos(a) * d, z = s.z + Math.sin(a) * d; if (free(x, z, 0)) put('shroom1', x, z, .9 + R()); } }
  { const s = spot('glow'); glow(-104, -62, [.2, .85, 1], 4.5, 15, .8); ringOf(26, 8.6, (a, b) => { const x = -104 + a * (.95 + R() * .3), z = -62 + b * (.8 + R() * .3); if (!free2(x, z)) return; R() < .5 ? put('shroom1', x, z, .9 + R() * .9) : plant('fern', x, z, .9 + R() * .5); }); seat(s); }
  { const s = spot('hide'); seat(s); for (const [x, z] of [[-214, 121.4], [-224, 131], [-209, 143], [-203, 150]]) put('heron', x, z, 1, R() * 6, null, get(x, z) === T.water ? .3 : 0); }
  { const s = spot('beck'); seat(s); toro(s.x - 2.4, s.z + .8); }
  { const s = spot('paint'); seat(s); }
  { const s = spot('camp'); put('brazier', s.x, s.z, 1, 0); block(s.x, s.z, 1, 1); glow(s.x, s.z, [1, .45, .15], 4, 11); for (const [a, b, r] of [[2.2, .6, 1.5], [-1.9, 1.3, -.9], [.2, -2.3, 0]]) { put('log', s.x + a, s.z + b, .8, r); block(s.x + a, s.z + b, 1, 1, .5); } }
  /* one of the giants: its own trunk, and the crown of an oak grown large */
  function big(x, z, k = R() * 2 | 0, s = .9 + R() * .3) { const y = hAt(x, z), c = jit(.3); B.add('giant' + k, x, y, z, s, R() * 6.283); const o = [2.5 * s, 1.9 * s, 2.5 * s], q = 'oak' + (R() * 3 | 0); B.add(q + 'top', x, y + (7.6 + k) * s, z, o, R() * 6.283, c); B.add(q + 'top', x + 2.4 * s, y + (5.6 + k) * s, z + 1.8 * s, [1.7 * s, 1.4 * s, 1.7 * s], R() * 6, c); B.add(q + 'top', x - 2.2 * s, y + (6.1 + k) * s, z - 1.6 * s, [1.7 * s, 1.4 * s, 1.7 * s], R() * 6, c); block(x, z, 3.6, 3.6, 1.65 * s); shade(x, z, 2.4, 2.4, .7); }

  /* ---- waystones, signposts, stairs, lamps by the road ---- */
  const nook = (x, z, r0 = 0) => { for (let r = r0, a = 0; r < 12; a += 1.1, r += .16) { const u = Math.floor(x + Math.cos(a) * r) + .5, v = Math.floor(z + Math.sin(a) * r) + .5; let ok = inside(u, v) && slope(u, v) < .3 && hAt(u, v) > .5; for (let i = -1; i <= 1 && ok; i++) for (let j = -1; j <= 1 && ok; j++) if (solid[idx(u + i, v + j)] || get(u + i, v + j) === T.water || get(u + i, v + j) === T.wood) ok = false; if (ok && (get(u, v) === T.paving ? Math.abs(u) > 3 && Math.abs(v) > 3.4 : roadDist(u, v) > 2.6)) return [u, v]; } return null; };
  const ways = WAYS.map(([id, n, x, z]) => { const p = nook(x, z); if (!p) return null; put('way', p[0], p[1], 1, id === 'land' ? Math.PI / 2 : 0); block(p[0], p[1], 1.4, 1.4, .8); glow(p[0], p[1], [.35, .85, 1], 1.7, 7); return { id, n, x: p[0], z: p[1] }; }).filter(Boolean);
  /* a post stands on the verge, as near to the fork as there is room, never on your land */
  const verge = s => { let best = null, bd = 1e9; for (let i = -18; i <= 18; i++) for (let j = -18; j <= 18; j++) { const u = Math.floor(s.x + i * .5) + .5, v = Math.floor(s.z + j * .5) + .5, d = Math.hypot(u - s.x, v - s.z); if (d > 9 || d * .7 >= bd || !inside(u, v) || solid[idx(u, v)] || slope(u, v) > .4 || hAt(u, v) < .5 || get(u, v) === T.water || get(u, v) === T.wood || (u > 49 && u < 103 && v > -41 && v < -9) || [.25, .5, .75].some(k => { const x = s.x + (u - s.x) * k, z = s.z + (v - s.z) * k; return get(x, z) === T.water || (!s.gate && get(x, z) === T.paving); })) continue; if (get(u, v) === T.paving ? Math.abs(u) < 3 || Math.abs(v) < 3 : roadDist(u, v) < 1.9) continue; let n = 0; for (let a = -4; a <= 4; a++) for (let b = -4; b <= 4; b++) if (inside(u + a, v + b) && solid[idx(u + a, v + b)]) n += 1 / (1 + a * a + b * b); /* one mostly looks north: what stands south of a post hides its boards */ for (let b = 1; b <= 7; b++) for (let a = -2; a <= 2; a++) if (inside(u + a, v + b) && solid[idx(u + a, v + b)]) n += .22; if (d * .7 + n * 2.6 < bd) { bd = d * .7 + n * 2.6; best = [u, v]; } } return best; };
  const posts = initSigns(scene, forks([...ROADS, ...PATHS], GOALS, inTown).map(s => { const p = verge(s); if (!p) return null; block(p[0], p[1], .5, .5, .16); return { ...s, x: p[0], z: p[1] }; }).filter(Boolean), hAt), signs = posts.list.map(s => ({ x: s.x, z: s.z, arms: s.arms.map(([n, dx, dz, d]) => [n, dx * d, dz * d]) }));
  for (const r of PATHS) for (let i = 0; i < r.length - 1; i++) { const [ax, az, ay = 0] = r[i], [bx, bz, by = 0] = r[i + 1], l = Math.hypot(bx - ax, bz - az), up = by - ay; if (Math.abs(up) / l < .27) continue; if (Math.abs(hAt(lerp(ax, bx, .15), lerp(az, bz, .15)) - hAt(lerp(ax, bx, .85), lerp(az, bz, .85))) < Math.abs(up) * .4) continue; const n = Math.max(1, Math.round(Math.abs(up) / 1.25)), s = Math.sign(up), dx = (bx - ax) / l * s, dz = (bz - az) / l * s, x0 = up > 0 ? ax : bx, z0 = up > 0 ? az : bz, y0 = BASE + Math.min(ay, by); for (let k = 0; k < n; k++) if (hAt(x0 + dx * l * (k + .9) / n, z0 + dz * l * (k + .9) / n) - hAt(x0 + dx * l * (k + .1) / n, z0 + dz * l * (k + .1) / n) > l / n * .8 * .34) B.add('stairs', x0 + dx * l * k / n, y0 + Math.abs(up) * k / n + .03, z0 + dz * l * k / n, [.86, Math.abs(up) / n / 1.25, l / n / 3.2], Math.atan2(-dx, -dz)); }
  for (const r of PATHS) { let run = 5, side = 1; for (let i = 0; i < r.length - 1; i++) { const [ax, az] = r[i], [bx, bz] = r[i + 1], l = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / l, dz = (bz - az) / l; for (; run < l; run += 13) { side = -side; const x = ax + dx * run - dz * 2.7 * side, z = az + dz * run + dx * 2.7 * side; if (free(x, z, 0) && landAt(x, z) !== 'old' && slope(x, z) < .5) (R() < .45 ? lamp : toro)(x, z); } run -= l; } }

  /* ---- fields and flower rows ---- */
  for (const [x0, z0, x1, z1] of FIELDS) { for (let x = x0 + 1; x < x1 - .6; x += 1.1) { if ((x - x0) % 5 > 3.3) continue; for (let z = z0 + .6; z < z1 - 1; z += 2.1) { const hs = []; for (const a of [0, 1]) { const u = x + (R() - .5) * .3, v = z + a * 1.05; hs.push(put('rice0', u, v, 1.05 + R() * .3, R() * 6, [1.08, 1, .86])); } if (R() < .34) node('rice', x, z + .5, hs, 1.4); } } put('scare', (x0 + x1) / 2 + 3.9 - ((x1 - x0) / 2 + 3.9) % 5 + .4, (z0 + z1) / 2, 1.1, R() * 6); }
  const ROWS = [[1.5, .18, .16], [1.6, .62, .10], [1.55, 1.2, .22], [1.5, .45, .85], [.75, .42, 1.5], [1.55, 1.5, 1.35]]; for (const [x0, z0, x1, z1] of [[139, 70, 168, 86], [182, 72, 196, 86], [146, -24, 164, -14], [196, -62, 222, -46], [112, 46, 126, 58]]) { let n = 0; for (let z = z0; z < z1; z += 1.35, n++) for (let x = x0 + (n % 2) * .4; x < x1; x += .8) { const u = x + (R() - .5) * .2, v = z + (R() - .5) * .16; if (roadDist(u, v) < 2.3 || solid[idx(u, v)] || get(u, v) !== T.grass || slope(u, v) > .7) continue; const c = ROWS[n % 6], j = .85 + R() * .3; put('bloom', u, v, 1 + R() * .3, R() * 6, [c[0] * j * .62, c[1] * j * .62, c[2] * j * .62]); } }

  /* ---- everything that grows ---- one walk over every square metre outside the old island */
  const GREEN = {
    oldroot: { t: .030, k: ['oak', 'oak', 'oak', 'pine', 'gold', 'maple'], s: [.95, 1.5], fern: .20, bush: .03, flower: .03, log: .0035, shroom: .012, rock: .009, giant: .0011 },
    giants: { t: .015, k: ['pine', 'pine', 'oak'], s: [1.3, 2.0], fern: .24, bush: .02, flower: .015, log: .006, shroom: .03, rock: .012, giant: .0022 },
    vale: { t: .024, k: ['gold', 'gold', 'oak', 'sakura', 'pine'], s: [.8, 1.3], patch: 1, fern: .035, bush: .022, flower: .13, log: .0008, shroom: .002, rock: .010 },
    plain: { t: .010, k: ['oak', 'gold', 'sakura'], s: [.9, 1.35], patch: 1, fern: .01, bush: .012, azalea: .008, flower: .17, rock: .005 },
    copper: { t: .020, k: ['maple', 'maple', 'gold', 'pine'], s: [.7, 1.25], patch: 1, fern: .02, redbush: .032, flower: .03, rock: .004, crag: .013, stump: .002 },
    reeds: { t: .010, k: ['sakura', 'oak', 'gold'], s: [.8, 1.2], patch: 1, fern: .04, bush: .02, flower: .09, reed: .11, rock: .005, log: .001 },
    coast: { t: 0, k: [], s: [1, 1], palm: .007, bush: .018, azalea: .008, flower: .07, reed: .05, rock: .008 },
    isles: { t: 0, k: [], s: [1, 1], palm: .020, bush: .026, azalea: .012, flower: .11, fern: .05, reed: .03, rock: .012 },
    snow: { t: .030, k: ['pine', 'pine', 'pine', 'pine', 'gold'], s: [.8, 1.7], patch: 1, bush: .006, flower: .012, rock: .018, stump: .002 },
  };
  const foot = (x, z) => { const h = hAt(x, z); return hAt(x + 1.6, z) > h + 1.7 || hAt(x - 1.6, z) > h + 1.7 || hAt(x, z + 1.6) > h + 1.7 || hAt(x, z - 1.6) > h + 1.7; };
  /* no trunk stands in the clearing of a quiet place, so that one can look about there */
  const CLEAR = SPOTS.filter(s => s.far), open = (x, z) => { for (const s of CLEAR) { const a = x - s.x, b = z - s.z; if (a * a + b * b < 110) return false; } return true; };
  let trees = 0, stones = 0; const near = (x, z) => { const i = idx(x, z); return tile[i - 1] === T.water || tile[i + 1] === T.water || tile[i - N] === T.water || tile[i + N] === T.water; };
  for (let j = 3; j < N - 3; j++) for (let i = 3; i < N - 3; i++) {
    const x = i - H + R(), z = j - H + R(), g = landAt(x, z); if (g === 'old') continue; const q = j * N + i, t = tile[q], G = GREEN[g], rim = Math.min(i, N - i, j) < 9; if (t === T.road || t === T.wood || t === T.paving || t === T.soil) continue;
    if (t === T.water) { const y = hAt(x, z); if (y > -.8 && y < -.05 && R() < .055) rock(x, z, .35 + R() * .6, .9, 0); else if (g !== 'coast' && g !== 'isles' && y > -1.0 && R() < (g === 'reeds' ? .20 : .06)) plant('reed', x, z, .9 + R() * .6, [1, 1, .9]); else if ((g === 'reeds' || g === 'oldroot') && y < -.5 && R() < .03) put('lily0', x, z, .7 + R() * .6, R() * 6, null, -y); continue; }
    const sl = slope(x, z); if (sl > .8) { if (sl > 1.7 || POURS.some(q => Math.abs(x - q[0]) < q[1] && Math.abs(z - q[2]) < 14)) continue; if (hAt(x, z) > .5 && R() < (rim ? .05 : .08)) { if (g === 'copper' && R() < .5) put('crag' + (R() * 2 | 0), x, z, .7 + R() * .7, R() * 6, jit(.3)); else rock(x, z, .6 + R() * .95, .85 + R() * .5, 0); } else if (R() < .05 && WEAR[g]) plant('fern', x, z, .9 + R() * .5); continue; }
    if (solid[q]) continue; const rd = roadDist(x, z), r = R(), wood = G.patch ? smooth(.55, .64, noise(x * .045 + 30, z * .045)) * 1.5 : smooth(.36, .48, noise(x * .042 + 30, z * .042)) * 1.05;
    if (t === T.sand) { if (g === 'copper') { if (r < .02) put('crag' + (R() * 2 | 0), x, z, .4 + R() * .6, R() * 6, jit(.3)); else if (r < .035) plant('redbush', x, z, .6 + R() * .5); else if (r < .06) plant('reed', x, z, .4 + R() * .3, [1.4, 1.1, .7]); continue; } if (rd > 2.6 && r < .010 && hAt(x, z) > .55 && free(x, z, 1)) { put('palm' + (R() * 3 | 0), x, z, .85 + R() * .4, R() * 6, jit(.2)); block(x, z, .8, .8, .26); shade(x, z, .8, .8, .4); } else if (r < .028) put('shell', x, z, .8 + R() * .5); else if (r < .033) { put('drift', x, z, .8 + R() * .6); } else if (r < .050) rock(x, z, .25 + R() * .5, .8, 0); else if (r < .066 && hAt(x, z) > .6) plant('reed', x, z, .45 + R() * .35, [1.25, 1.1, .75]); continue; }
    /* fallen stones and ferns lie along the foot of every cliff */
    if (rd > 2.6 && !rim && foot(x, z) && !POURS.some(q => Math.abs(x - q[0]) < q[1] && Math.abs(z - q[2]) < 14)) { const q = R(); if (q < .30) { if (g === 'copper' && q < .12) put('crag' + (R() * 2 | 0), x, z, .4 + R() * .7, R() * 6, jit(.3)); else rock(x, z, .3 + R() * R() * 1.2, .85, 0); continue; } if (q < .62) { plant(pick(g === 'copper' ? ['redbush', 'reed'] : g === 'snow' ? ['bush'] : ['fern', 'fern', 'bush', 'azalea']), x, z, .7 + R() * .6); continue; } }
    if (!clearFar(x, z)) { if (r < .10) plant('flower', x, z, .8 + R() * .5); continue; }
    if (rd > 3.3 && free(x, z, 1)) {
      if (G.giant && r < G.giant && rd > 6 && free(x, z, 2)) { big(x, z); continue; }
      if (R() < G.t * wood && rd > 4.6 && open(x, z)) { const s = lerp(G.s[0], G.s[1], R()), h = tree(pick(G.k), x, z, s, g === 'plain' ? [1.05, 1.05, .8] : undefined); if (++trees % 9 === 0 && !rim) node('wood', x, z, [h], 2.0); continue; }
      if (G.palm && r < G.palm) { put('palm' + (R() * 3 | 0), x, z, .9 + R() * .4, R() * 6, jit(.2)); block(x, z, .8, .8, .26); shade(x, z, .8, .8, .4); continue; }
      if (G.crag && R() < G.crag) { const s = .9 + R() * .9; const h = put('crag' + (R() * 2 | 0), x, z, s, R() * 6, jit(.3)); block(x, z, 1.4, 1.4, s * .8); if (++stones % 3 === 0) node('stone', x, z, [h], 2.2); continue; }
      if (R() < G.rock) { const s = .6 + R() * .9, h = rock(x, z, s); if (s > .75 && ++stones % 2 === 0 && !rim) node('stone', x, z, [h], 1.4 + s); continue; }
      if (G.log && R() < G.log) { put('log', x, z, .9 + R() * .4); block(x, z, 1.4, 1.4, .8); continue; } if (G.stump && R() < G.stump) { put('stump', x, z, 1); block(x, z, .8, .8, .4); continue; }
      if (!rim && R() < .0016) { node('herb', x, z, [B.add('herb0', x, hAt(x, z), z, 1 + R() * .4, R() * 6)], 1.5); continue; }
    }
    if (rd < 2) continue; const dim = rim ? .5 : 1, bank = near(x, z) ? 3 : 1, thickets = .5 + noise(x * .11 + 8, z * .11) * 1.2; let u = R(); const hit = (k, c, f) => { const v = (G[k] || 0) * dim * c; if (u < v) { f(); return true; } u -= v; return false; };
    if (hit('flower', smooth(.42, .66, noise(x * .07, z * .07 + 60)) * 1.9, () => plant('flower', x, z, .85 + R() * .7, g === 'plain' ? pick([[1.25, .8, .9], [1.3, 1.15, .6], [.8, .85, 1.35], [1.3, 1.3, 1.3]]) : g === 'copper' ? [1.4, .8, .5] : jit()))) continue;
    if (hit('fern', thickets, () => plant('fern', x, z, .7 + R() * .75))) continue; if (hit('reed', bank * thickets * .7, () => plant('reed', x, z, .7 + R() * .5, g === 'coast' || g === 'isles' ? [1.25, 1.1, .75] : [1, 1, .9]))) continue;
    if (hit('bush', thickets * wood || .4, () => plant('bush', x, z, .7 + R() * .7))) continue; if (hit('azalea', 1, () => plant('azalea', x, z, .7 + R() * .6))) continue; if (hit('redbush', 1, () => plant('redbush', x, z, .7 + R() * .6))) continue; if (hit('shroom', thickets, () => put('shroom' + (R() < .3 ? 1 : 0), x, z, .8 + R() * .9))) continue;
  }

  dress({ ...K, kind: (n, g, ...r) => K.kind(n, WAY[n] ? wayGeo(n) : g, ...r) }, { big, white });

  /* ---- waterfalls ---- */
  const falls = [[-45.6, -200, -176.4, 3.4], [-41.4, -194, -178, 1.5], [-49.6, -194, -178, 1.7], [148, -212, -200.4, 2.6], [-150, -206, -191.8, 2.4]].map(([cx, z0, z1, w], k) => {
    const n = 110, p = [], uv = [], fl = [], ix = [], X = z => cx + Math.sin(z * .3 + k) * .35; let run = 0, ly = null; for (let i = 0; i <= n; i++) { const z = lerp(z0, z1, i / n), y = Math.max(.07, hAt(X(z), z) + .22), dz = (z1 - z0) / n, dy = ly === null ? 0 : Math.max(0, ly - y), st = clamp(dy / dz * .5); run += Math.hypot(dz, dy); const ww = w * (1 + .25 * st); for (const s of [0, 1]) { p.push(X(z) + (s - .5) * ww, y + st * .1, z + st * .55); uv.push(s, run); fl.push(st, 0); } ly = Math.min(ly ?? 99, y); if (i < n) { const a = i * 2; ix.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('fl', new THREE.Float32BufferAttribute(fl, 2)); g.setIndex(ix); const o = new THREE.Mesh(g, fallM ??= flowM(false)); o.layers.set(1); o.renderOrder = 2; o.visible = false; scene.add(o); return { o, x: cx, z: z1, r: w };
  });
  for (const p of POOLS.slice(1)) ringOf(Math.round((p.rx + p.rz) * 1.5), 1, (a, b) => { const x = p.x + a * p.rx * (1.14 + R() * .16), z = p.z + b * p.rz * (1.14 + R() * .16); if (get(x, z) === T.water || get(x, z) === T.road || get(x, z) === T.wood) return; R() < .5 ? rock(x, z, .4 + R() * .6, .85, 0) : plant(pick(landAt(x, z) === 'coast' ? ['reed', 'bush'] : ['fern', 'reed', 'azalea']), x, z, .8 + R() * .4); });

  /* ---- creatures ---- a few in each region, walking about only while somebody is near to see them */
  const HERDS = [['sheep', 152, -44, 9, 7], ['sheep', 200, 62, 10, 6], ['sheep', 128, 58, 8, 5], ['deer', -118, -40, 12, 4], ['deer', -4, -132, 14, 5], ['deer', -190, -56, 10, 3], ['deer', 128, -100, 12, 3], ['crab', 146, 156, 8, 7], ['crab', 210, 160, 9, 6], ['crab', 8, 162, 8, 5], ['crab', 52, 180, 7, 4], ['crab', -48, 190, 7, 4]], pace = { sheep: .5, deer: 1.1, crab: 1.3 }, MOSTB = { sheep: 18, deer: 12, crab: 18 };
  const flocks = {}, beasts = []; for (const k in pace) { const m = flocks[k] = new THREE.InstancedMesh(FLOCK[k](), solidM, MOSTB[k]); m.count = 0; m.frustumCulled = false; m.castShadow = m.receiveShadow = true; m.layers.set(0); scene.add(m); } for (const [k, hx, hz, r, n] of HERDS) for (let i = 0; i < n; i++) for (let e = 0; e < 30; e++) { const x = hx + (R() - .5) * 2 * r, z = hz + (R() - .5) * 2 * r; if (!solid[idx(x, z)] && get(x, z) !== T.water && slope(x, z) < .5) { beasts.push({ k, x, z, hx, hz, r, tx: x, tz: z, ry: R() * 6, w: R() * 6, s: .85 + R() * .3 }); break; } }

  /* ---- places to fish and people to meet ---- */
  for (const p of [[-52, -170], [-144, 12], [-178, 37], [-172, 104], [141, 143], [2.5, 134], [50, 183], [-7, 223], [94, 195], [-92, 212], [199, 62], [120, -24], [-63, -129], [168, 160], [-206, 128], [204, 172]]) fishing.push(p);
  const crowds = [[172, 14, 16, 14], [196, 12, 10, 5], [172, 40, 8, 3], [-192, 118, 12, 7], [-14, -206, 8, 4], [186, 126, 10, 5], [0, 151, 12, 3], [51, 169, 10, 3], [-7, 208, 12, 3], [-126, 112, 8, 2], [98, -150, 6, 2], [-150, 60, 8, 2], [112, 110, 8, 2], [-204, -36, 10, 2], [150, 140, 10, 3]];

  const D = new THREE.Object3D(); let spray = 0;
  function update(dt, t, px, pz, fx) {
    for (const s of turning) { const on = Math.abs(s.x - px) < (s.beam ? 170 : 125) && Math.abs(s.z - pz) < (s.beam ? 170 : 125); if (s.o.visible !== on) s.o.visible = on; if (on) { if (s.beam) s.o.rotation.y += dt * s.v; else s.o.rotation.z -= dt * s.v; } }
    for (const f of falls) { const on = Math.abs(f.x - px) < 110 && Math.abs(f.z - pz) < 110; if (f.o.visible !== on) f.o.visible = on; if (on && fx && Math.abs(f.x - px) < 34 && Math.abs(f.z - pz) < 34 && (spray += dt * f.r) > .22) { spray = 0; fx.burst(f.x + (Math.random() - .5) * f.r, .4 + Math.random() * .5, f.z + .6, 0xbfe4f2, 2, 1.1, 1.3, .55, -.5); } }
    for (const k in flocks) flocks[k].count = 0;
    for (const b of beasts) { const dx = b.x - px, dz = b.z - pz; if (dx * dx + dz * dz > 4200) continue; const m = flocks[b.k]; if (m.count >= MOSTB[b.k]) continue; const near = dx * dx + dz * dz < 9 && b.k !== 'sheep'; let go = 0;
      if (near && b.w > .1) { b.w = 0; const l = Math.hypot(dx, dz) || 1; b.tx = b.x + dx / l * 5; b.tz = b.z + dz / l * 5; }
      if ((b.w -= dt) < 0) { const ex = b.tx - b.x, ez = b.tz - b.z, d = Math.hypot(ex, ez); if (d < .15) { b.w = 2 + Math.random() * 6; const a = Math.random() * 6.283, r = Math.random() * b.r; b.tx = b.hx + Math.cos(a) * r; b.tz = b.hz + Math.sin(a) * r; const l = Math.hypot(b.tx - b.x, b.tz - b.z); if (l > 4) { b.tx = b.x + (b.tx - b.x) / l * 4; b.tz = b.z + (b.tz - b.z) / l * 4; } } else { const s = Math.min(d, pace[b.k] * (near ? 3 : 1) * dt), x = b.x + ex / d * s, z = b.z + ez / d * s; if (solid[idx(x, z)] || get(x, z) === T.water) { b.tx = b.x; b.tz = b.z; } else { b.x = x; b.z = z; go = 1; } let a = Math.atan2(ex, ez) + (b.k === 'crab' ? Math.PI / 2 : 0) - b.ry; a = Math.atan2(Math.sin(a), Math.cos(a)); b.ry += a * Math.min(1, dt * 6); } }
      D.position.set(b.x, hAt(b.x, b.z) + (go ? Math.abs(Math.sin(t * 9 + b.r + b.s * 40)) * .05 : 0), b.z); D.rotation.set(go ? Math.sin(t * 9 + b.s * 40) * .04 : b.k === 'crab' ? 0 : Math.max(0, Math.sin(t * .4 + b.s * 90)) * .10, b.ry, 0); D.scale.setScalar(b.s); D.updateMatrix(); m.setMatrixAt(m.count++, D.matrix); }
    for (const k in flocks) { const m = flocks[k]; m.visible = m.count > 0; if (m.count) m.instanceMatrix.needsUpdate = true; }
  }
  return { ways, signs, posts, fishing, crowds, moving, white, update, falls, beasts };
}
const FLOCK = { sheep: WI.sheep, deer: () => deer({ horn: 1 }).scale(1.75, 1.75, 1.75), crab: FW.crab };
let sailGeo = null, fallM = null; const CREAM = 0xf0e4c8;

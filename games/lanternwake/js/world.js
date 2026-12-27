/* The island: terrain, towns, forests, light field and everyone who lives there. */
import { LAIRS } from './lairdata.js';
import { statueGeo, plinthGeo } from './lairs.js';
import { stall } from './stallwares.js';
import { boat, floatLantern } from './waterwares.js';
import * as SW from './streetwares.js';
import { quay } from './nature.js';
import { sleepingLamp } from './beasts.js';
import * as THREE from 'three';
import { bluff } from './rocks.js';
import { lite } from './speed.js';
import { MB, C, L, rng, noise, Batcher, clamp, lerp, tint, smooth } from './mb.js';
import { U, Q, surf, dataTex, toHalf } from './gfx.js';
import { makeFlora } from './flora.js';
import * as A from './build.js';
import { figure, farFigure, beast, ghost, Crowd, TOWN, DYES, tiny, shadeBodies, shareCopies } from './chars.js';
import { Throng, gather, FOLK } from './throng.js';
import { makeWater, beam } from './fx.js';
import { Stage } from './herd.js';
import { Mood } from './mood.js';
import { stone as cobble } from './houses.js';
import { Life } from './life.js';
import { easeCells } from './step.js';
import { buildSpots, SPOTS, clearOf, bare } from './spots.js';
import { WADE } from './ramble.js';
import { Soul, bend, calm, dwell, compose, hearths, worn } from './soul.js';
import { N, H, T, LAND, SHRINES, CAVE, BASE, DECK, FLIGHTS, RISE, ROADS, MEADOW, onLand, onMeadow, DOCKS, PONDS, LAKE, riverX, hillX, canalSd, inCanal, inTown, makeGround } from './ground.js';
import { HN, BRIDGES, paintCountry, white, PATHS, resown, dicing } from './lands.js';
import { HELD } from './held.js';
import { Meadow } from './meadow.js';
import { Turf } from './turf.js';
import { makeBridge } from './bridges.js';
import { openTown, gone, tidy, weed, move } from './town.js';
import { openShops, SITES, PITCHES } from './shopfronts.js';
import { glades, trim, verge } from './glades.js';
import { homestead, meadow as meadowOf, trail, vista } from './homestead.js'; import { reshape } from './relief.js';
import { homeGeo } from './homegeo.js'; import { STAGES, crop } from './homes.js';
import { settle, FAR_PLACES } from './regions.js';
import { HEARTH } from './eggs.js'; import { hearthGeo } from './critters.js';
import { SOLID, CART } from './places.js';
import { barrel } from './festwares.js';
export { SPOTS, N, H, T, LAND, SHRINES, CAVE };

/* the old island in the middle, where every thing keeps the place it always had */
const N0 = 240, H0 = N0 / 2;
export const RENT = { x: LAND.x - 1.6, z: LAND.z + 13.4 };
export const PLACES = [
  { name: 'Your Land', x: LAND.x + 25, z: LAND.z + 15, r: 27 },
  { name: 'Lantern City', x: 0, z: 0, r: 47 },
  { name: 'Moonwater Harbor', x: 0, z: 90, r: 30 },
  { name: 'Whispering Forest', x: -74, z: -4, r: 36 },
  { name: 'Great Shrine Hill', x: 0, z: -84, r: 30 },
  { name: 'Rice Village', x: 76, z: 22, r: 32 },
  { name: 'The Hollow', x: 74, z: -70, r: 26 },
  { name: 'Maple Lake', x: -68, z: 66, r: 30 },
  { name: 'Bamboo Deep', x: -66, z: -70, r: 28 },
  ...FAR_PLACES,
];
export const WOOD = { x: -64.2, z: -28, ry: -Math.PI / 2 }; /* the gate of the Gloamwood, off the forest road */
export const SMITH = { x: 22.6, z: -3.5 };
export const BENCH = { x: 30.9, z: -3.5 };
export const INN = { x: -9, z: -2.6 };
export const STALLS = [{ x: 0, z: 10 }, { x: -7, z: 10 }, { x: 7, z: 10 }, { x: -7, z: 2 }, { x: 7, z: 2 }];
export const SPAWN = { x: 0, z: 18 };

export const MOON = new THREE.Vector3(-.72, .62, -.24);

export function buildWorld(gfx, extraLights) {
  const R = rng(7, HELD.world), scene = new THREE.Scene(); 
  const G0 = makeGround(), { tile, solid, HG, hAt, slope, landAt } = G0, roadDist = (x, z) => G0.roads.at(x, z);
  const idx = (x, z) => (Math.floor(z + H) * N + Math.floor(x + H)), inside = (x, z) => x >= -H && x < H && z >= -H && z < H, get = (x, z) => inside(x, z) ? tile[idx(x, z)] : 0;
  const segs = []; ROADS.forEach(r => { for (let i = 0; i < r.length - 1; i++) segs.push([r[i], r[i + 1]]); });

  const groundM = surf('ground'), statics = [];
  /* splat weights */
  const SN = N * 2, sa = new Uint8Array(SN * SN * 4), sb = new Uint8Array(SN * SN * 4), acc = new Float32Array(8);
  const chan = [6, 2, 0, 1, 3, 4, 5, 3, 5];
  /* most squares lie among their own kind: only the seams need the slow way */
  const alike = new Uint8Array(N * N); for (let j = 2; j < N - 2; j++) for (let i = 2; i < N - 2; i++) { const t = tile[j * N + i]; let ok = 1; for (let b = -2; b <= 2 && ok; b++) for (let k = (j + b) * N + i - 2, e = k + 5; k < e; k++) if (tile[k] !== t) { ok = 0; break; } alike[j * N + i] = ok; }
  for (let j = 0; j < SN; j++) for (let i = 0; i < SN; i++) {
    const q = (j * SN + i) * 4, c = (j >> 1) * N + (i >> 1); if (alike[c]) { const t = tile[c]; if (t === T.water) { sa[q + 2] = 252; sb[q + 2] = 88; } else { const k = chan[t]; (k < 4 ? sa : sb)[q + (k & 3)] = 252; } if (t === T.grass && i > 636 && j < 348 && landAt((i + .5) / 2 - H, (j + .5) / 2 - H) === 'copper') { const v = 96 + noise(i * .025, j * .025) * 60; sa[q] = 252 - v; sa[q + 3] = v; } continue; }
    acc.fill(0); const x = (i + .5) / 2 - H, z = (j + .5) / 2 - H, /* the top of the river bank is green, not sand */ bank = Math.abs(x - riverX(z)) < 4.5 && hAt(x, z) > .2 && landAt(x, z) === 'old' ? Math.hypot(x + 66, z + 70) < 30 || Math.hypot(x + 74, z + 4) < 40 ? 2 : 1 : 0, jx = (noise(x * .9, z * .9) - .5) * 1.1, jz = (noise(x * .9 + 40, z * .9) - .5) * 1.1;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const t = get(x + a * .55 + jx, z + b * .55 + jz); const up = bank && t === T.water; acc[up ? bank - 1 : t === T.water ? 2 : chan[t]]++; if (t === T.water && !up) acc[6] += .35; }
    for (let k = 0; k < 4; k++) { sa[q + k] = acc[k] / 9.1 * 255; sb[q + k] = Math.min(255, acc[4 + k] / 9.1 * 255); }
  }

  /* the new roads: each country has its own width and its own stones underfoot, and no edge runs straight */
  const WAYS2 = { plain: [1.75, .1, 1], vale: [1.55, .42, 0], copper: [2.1, .28, 0], coast: [1.7, .30, 0], isles: [1.45, .34, 0], reeds: [1.45, .12, 1], oldroot: [1.35, .58, 0], giants: [1.35, .66, 0], snow: [1.6, .40, 0] };
  for (let j = 8; j < SN - 8; j++) for (let i = 8; i < SN - 8; i++) {
    const x = (i + .5) / 2 - H, z = (j + .5) / 2 - H, rd = roadDist(x, z); if (rd > 3.6) continue; const t = tile[(j >> 1) * N + (i >> 1)]; if (t !== T.road && t !== T.grass && t !== T.forest && t !== T.sand) continue; const g = landAt(x, z), W = WAYS2[g]; if (!W) continue;
    const n1 = noise(x * .10 + 50, z * .10), n2 = noise(x * .7, z * .7), w = W[0] * (.72 + n1 * .62) + (n2 - .5) * .9, on = smooth(w + .42, w - .42, rd), q = (j * SN + i) * 4, sandy = g !== 'oldroot' && g !== 'giants' && (() => { let n = 0; for (const [a, b] of [[3, 0], [-3, 0], [0, 3], [0, -3], [2.2, 2.2], [-2.2, 2.2], [2.2, -2.2], [-2.2, -2.2]]) { const u = get(x + a, z + b); n += u === T.sand ? 1 : u === T.grass || u === T.forest ? -1 : 0; } return n > 0; })(), base = g === 'oldroot' || g === 'giants' ? 1 : t === T.road ? sandy ? 2 : 0 : sa[q + 2] > 60 ? 2 : 0;
    /* stones sunk into the road in patches; on the plain two ruts with grass between them */
    let st = smooth(.62, .74, noise(x * .16 + 7, z * .16) * .7 + W[1] * .5 + (noise(x * 1.3, z * 1.3) - .5) * .3) * smooth(w - .1, w - .7, rd), rut = W[2] ? smooth(.55, .15, rd) * smooth(.30, .5, noise(x * .2 + 90, z * .2)) * .85 : 0;
    sa[q] = sa[q + 1] = sa[q + 2] = sa[q + 3] = 0; sb[q] = sb[q + 1] = 0; sa[q + base] = 252 * Math.max(1 - on, on * rut); sa[q + 3] = 252 * on * (1 - rut) * (1 - st); sb[q] = 252 * on * (1 - rut) * st;
  }

  /* ---- scatter helpers ---- */
  const B = new Batcher(24), solidM = surf('solid'), noCut = surf('solid', { nocut: true }), slimM = surf('solid', { nocut: true, whole: true, slim: 1.75 }), F = makeFlora(surf('solid', { nocut: true, whole: true, slim: 1.15 }), noCut, surf('solid', { nocut: true, whole: true })), farM = surf('solid', { far: true });
  /* how far off a thing is still drawn, by kind */
  const FAR = { grit: 26, flower: 52, fern: 50, herb: 60, rice: 74, lily: 60, reed: 60, barrel: 70, crate: 70, kerb: 76, kerbB: 76, rock: 108, ropepost: 80, rope: 80, wash: 90, lant: 96, bush: 88, azalea: 88, redbush: 88, fence: 100, vine: 60, face: 128, rib: 260, heap: 80, pots: 70, picnic: 70, mile: 60, pinwheels: 80 }, DRY = new Set(['flower', 'fern', 'herb', 'rice', 'barrel', 'crate', 'fence', 'box', 'anvil', 'workbench', 'grave', 'bed', 'planter', 'sign', 'lily', 'hearth']), VARY = { oak: 1, maple: 1, gold: 1, sakura: 1, pine: 1, bamboo: 1, rock: 2 };
  for (const v of F.rock) { const g = v[0][0]; g.userData.far = lite(g, .3); } /* small stones far off and in the water */
  const LOWS = new Set(['fern', 'flower', 'grass', 'reed', 'lily', 'rice', 'herb', 'vine']);
  for (const [k, vars] of Object.entries(F)) if (Array.isArray(vars)) vars.forEach((m, i) => B.kind(k + i, m, { cast: !LOWS.has(k), shuffle: k === 'grass', layer: k === 'grass' ? 1 : 0, vary: VARY[k], tinted: k !== 'rock' }));
  /* tall narrow things that step aside for the lens as a whole, and how wide each of them is */
  const NARROW = { giant: 2.4, para: 1.9, shroom: 1.2, stump: 1.2, pillar: 1.35, palm: 1.1, way: 2.25, strpole: 1, shrinelet: 1.4, chimes: 1.3, mile: 1.1, brazier: 1.2, scare: 1.1, icelamp: 1.1, pinwheels: 1.2, cairn: 1.3, nets: 1.5, grave: 1.1, sign: 1.2, bench: 1.5, crate: 1.3, barrel: 1.1, hay: 1.4, bollard: 1.1, drift: 1.5 }, slims = new Map(), slim = (k, d) => { const q = k + (d ? 'd' : ''); if (!slims.has(q)) slims.set(q, surf('solid', { nocut: true, whole: true, slim: k, double: d })); return slims.get(q); };
  const kind = (n, geo, m = solidM, o) => { const w = NARROW[n.replace(/\d+$/, '')]; if (w && (m === solidM || n.startsWith('palm'))) m = slim(w, n.startsWith('palm')); if (F[n] || named.has(n)) console.error('two models are called ' + n); named.add(n); return B.kind(n, [[geo, m]], o); }, named = new Set();
  const lights = [], light = (x, y, z, c, i, r, free) => lights.push({ x, y, z, c, i, r, free });
  const occ = new Uint8Array(SN * SN);
  const shade = (x, z, w, d, v = 1) => { v *= 255; for (let a = Math.floor((x - w / 2 + H) * 2); a < (x + w / 2 + H) * 2; a++) for (let b = Math.floor((z - d / 2 + H) * 2); b < (z + d / 2 + H) * 2; b++) if (a >= 0 && b >= 0 && a < SN && b < SN) occ[b * SN + a] = Math.max(occ[b * SN + a], v); };
  /* what the player bumps into: the true outline of each thing, held in 4 m squares. The coarse grid above stays for planting and for finding routes. */
  const own = new Uint8Array(N * N), shapes = new Map(); let lastShape = null;
  const shape = (x, z, hw, hd, r = 0) => { const s = lastShape = { x, z, hw, hd, r, n: null }, ex = r || hw, ez = r || hd; for (let a = Math.floor((x - ex - 1) / 4); a <= Math.floor((x + ex + 1) / 4); a++) for (let b = Math.floor((z - ez - 1) / 4); b <= Math.floor((z + ez + 1) / 4); b++) { const k = a * 1000 + b; let l = shapes.get(k); if (!l) shapes.set(k, l = []); l.push(s); } };
  const BARS = []; /* market stalls: low, but the camera must not stand behind one */
  const block = (x, z, w, d, r = 0, sw = w, sd = d) => { shape(x, z, sw / 2, sd / 2, r); for (let a = Math.floor(x - w / 2); a < x + w / 2; a++) for (let b = Math.floor(z - d / 2); b < z + d / 2; b++) if (inside(a, b)) solid[idx(a + .5, b + .5)] = 1; };
  const free = (x, z, r) => { for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) { if (!inside(x + a, z + b)) return false; const i = idx(x + a, z + b), t = tile[i]; if (solid[i] || t === T.water || t === T.road || t === T.paving || t === T.wood) return false; } return true; };
  const pick = (n, k) => k + (R() * F[k].length | 0), jit = () => { const v = .8 + R() * .4, w = (R() - .5) * .22; return [v * (1 + w), v, v * (1 - w)]; };
  [0, 1, 2].forEach(k => B.kind('bluff' + k, [[bluff(k), F.mats.rockM]], {}));
  const plant = (k, x, z, s, ry = R() * 6.28) => B.add(pick(0, k), x, hAt(x, z), z, s, ry, k === 'rock' ? null : jit());
  const tree = (k, x, z, s) => { if (vista(x, z)) return plant(R() < .5 ? 'fern' : 'bush', x, z, .7); const h = plant(k, x, z, s); block(x, z, .9, .9, .26 * s + .04); shade(x, z, .8, .8, .5); return h; };
  const rockAt = (x, z, s, sy = 1, solidR = 1) => { if (s > 1.15 && solidR) s = Math.min(s, Math.max(1, (roadDist(x, z) - 1.7) * 1.15)); const h = B.add(s > 1.15 ? 'bluff' + (R() * 3 | 0) : pick(0, 'rock'), x, hAt(x, z) + s * (.12 - Math.min(.62, Math.max(0, slope(x, z) - .55) * .7)), z, [s, s * sy, s * (.8 + R() * .4)], R() * 6.28); if (solidR) { block(x, z, Math.min(2.4, s * 1.5), Math.min(2.4, s * 1.5), s * .62); shade(x, z, s * 1.4, s * 1.2, .9); } return h; };

  /* ---- kinds ---- */
  const HV = A.cityHouses(), TV = A.farmHouses(), KV = A.storeHouses(), SP = A.landmarks();
  HV.forEach((h, i) => kind('hv' + i, h.geo)); TV.forEach((h, i) => kind('tv' + i, h.geo)); KV.forEach((h, i) => kind('kv' + i, h.geo)); for (const k in SP) kind(k, SP[k].geo); kind('gate', A.gate()); kind('gateS', A.gate(5.4)); kind('well', SW.well()); kind('planter', SW.planter()); for (const [k, i] of [['kerb', 0], ['kerbB', 1]]) { const g = quay(i); g.userData.far = lite(g, .4, 1); kind(k, g); } kind('bed', SW.bed()); kind('box', SW.letterBox());
  kind('toro', SW.stoneLamp(), slimM); kind('andon', SW.andon(), slimM); kind('lamp', SW.lampPost(), slimM, { tinted: true }); kind('torii', SW.torii()); kind('bench', SW.bench()); [0xb5402c, 0x2f7278, 0xd9a441].forEach((c, i) => kind('para' + i, SW.parasolSet(c)));
  const OWNHOME = {}; STAGES.forEach((s, i) => { const g = homeGeo(i); kind(s.id, g); OWNHOME[s.id] = { li: g.userData.li || [], lamp: g.userData.lamp, smoke: g.userData.smoke }; });
  for (let i = 0; i < 5; i++) kind('stall' + i, stall(i)); kind('sign', SW.signBoard()); kind('anvil', SW.anvil()); kind('workbench', SW.workbench());
  { kind('barrel', barrel()); kind('crate', SW.crates()); kind('lant', SW.lant(), noCut, { cast: false }); }
  kind('stairs', SW.stairs(RISE)); kind('fence', SW.fence());

  const LANT = [[1, .56, .20], [1, .34, .12], [1, .64, .28]];
  const lant = (x, y, z, k = 0, s = 1) => B.add('lant', x, y, z, s, 0, LANT[k]);
  /* a house may stand turned: a little, then one turned box holds it; far out of line, then a handful of small squares do */
  const place = (name, spec, x, z, ry = 0, tw = 0) => { ry += tw; if (Math.abs(ry - Math.round(ry / (Math.PI / 2)) * Math.PI / 2) > .3) { const y = hAt(x, z) - .02, c = Math.cos(ry), s = Math.sin(ry); B.add(name, x, y, z, 1, ry); spec.li.forEach(l => light(x + l.x * c + l.z * s, l.y, z - l.x * s + l.z * c, l.c, l.i, l.r)); const w = spec.w - .4, d = spec.d - .6, nx = Math.ceil(w / 1.25), nz = Math.ceil(d / 1.25), e = Math.max(w / nx, d / nz); for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { const u = (i + .5) / nx * w - w / 2, v = (j + .5) / nz * d - d / 2, px = x + u * c + v * s, pz = z - u * s + v * c; block(px, pz, e - .3, e - .3, 0, e + .04, e + .04); } shade(x, z, w * .72, d * .72); houses++; return; }
    if (!tw && gone(x, z)) { const sd = Math.abs(Math.sin(ry)) > .5; block(x, z, (sd ? spec.d : spec.w) - .8, (sd ? spec.w : spec.d) - 1); houses++; return; } const y = hAt(x, z) - .02, c = Math.cos(ry), s = Math.sin(ry); B.add(name, x, y, z, 1, ry); spec.li.forEach(l => light(x + l.x * c + l.z * s, l.y, z - l.x * s + l.z * c, l.c, l.i, l.r)); const side = Math.abs(s) > .5, w = side ? spec.d : spec.w, d = side ? spec.w : spec.d; block(x, z, w - .8, d - 1, 0, w - .2, d - .4); { const t = ry - Math.round(ry / (Math.PI / 2)) * Math.PI / 2; if (Math.abs(t) > .001) { lastShape.tc = Math.cos(t); lastShape.ts = Math.sin(t); } } shade(x, z, w - 1.7, d - 1.9); houses++; };
  let houses = 0;
  const fits = (x, z, w, d) => { for (let a = -w / 2 - .2; a <= w / 2 + .2; a += .6) for (let b = -d / 2 - .2; b <= d / 2 + .2; b += .6) { const t = get(x + a, z + b); if (t === T.water || t === T.road || t === T.wood || t === T.paving || solid[idx(x + a, z + b)] || slope(x + a, z + b) > .4) return false; } return true; };
  const toro = (x, z) => { B.add('toro', x, hAt(x, z), z, 1, R() * .3); light(x, 1.4, z, A.AMBER, 1.5, 6.5, true); block(x, z, .7, .7); };
  const andon = (x, z, y = hAt(x, z)) => { B.add('andon', x, y, z, 1, 0); light(x, 1.2, z, A.WARM, 1.5, 6.5, true); block(x, z, .5, .5); };
  const lamp = (x, z, y = hAt(x, z), ry = 0) => { B.add('lamp', x, y, z, 1, ry); light(x, 2.6, z, A.WARM, 2.6, 10, true); block(x, z, .5, .5, .2); };
  const geoAt = (geo, x, y, z, ry = 0, m = solidM) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.y = ry; o.castShadow = o.receiveShadow = true; scene.add(o); statics.push(o); return o; };
  const cords = new MB(21), POLES = [0, 1, 2].map(k => kind('strpole' + k, SW.stringPole(k)));
  const string = (ax, az, bx, bz, y = 3.7, pole = true, r = .022) => { const len = Math.hypot(bx - ax, bz - az), n = Math.max(3, Math.round(len / 2.3)), ya = hAt(ax, az) + y, yb = hAt(bx, bz) + y, pt = t => [lerp(ax, bx, t), lerp(ya, yb, t) - Math.sin(t * Math.PI) * len * .055, lerp(az, bz, t)]; cords.tube(Array.from({ length: 13 }, (_, i) => pt(i / 12)), r, C(0x3a241c), L.plain, 4); if (pole) for (const [x, z] of [[ax, az], [bx, bz]]) { { const g = hAt(x, z); const o = x === ax && z === az ? 1 : -1; const v = Math.abs(Math.round(x * 3 + z * 5)) % POLES.length; B.add('strpole' + v, x, g, z, [1, y / 4.2, 1], Math.atan2(-(bz - az) * o, (bx - ax) * o)); } block(x, z, .3, .3); } for (let i = 1; i < n; i++) { const p = pt(i / n); lant(p[0], p[1], p[2], i % 4 === 0 ? 1 : i % 4 === 2 ? 2 : 0, .8 + (i % 3) * .14); if (i % 2 === 1) light(p[0], y - .5, p[2], i % 4 === 0 ? A.RED : A.WARM, .9, 6.5, true); } };

  const free2 = (x, z) => { const t = get(x, z); return t !== T.water && t !== T.wood && !solid[idx(x, z)]; };
  /* Terraced row: houses stand shoulder to shoulder with their fronts on the street line, facing S, N, E or W. */
  /* Nobody here built with a ruler: a house looks at the bend of its road, stands a little further back than the next one, and in the city, where ground is dear, much less so. Taken from the place itself, so everybody sees the same street. */
  const roofsUp = [], roofFree = (x, z, a, b) => roofsUp.every(q => Math.abs(q[0] - x) > q[2] + a - .1 || Math.abs(q[1] - z) > q[3] + b - .1);
  const settleIn = (x, z, h, ry, along, out) => {
    const loose = Math.abs(x) < 48 && Math.abs(z) < 47 ? .45 : 1, ra = (along ? h.w : h.d + .3) / 2, rb = (along ? h.d + .3 : h.w) / 2, n1 = Math.abs(Math.sin(x * 12.9898 + z * 78.233) * 43758.5453) % 1, n2 = Math.abs(Math.sin(x * 39.346 + z * 11.135) * 24634.6345) % 1; let gx = 0, gz = 0; const fx = x + Math.sin(ry) * h.d / 2, fz = z + Math.cos(ry) * h.d / 2; for (const e of [2, 4]) { gx += roadDist(fx - e, fz) - roadDist(fx + e, fz); gz += roadDist(fx, fz - e) - roadDist(fx, fz + e); }
    let t = Math.hypot(gx, gz) > .4 ? Math.atan2(gx, gz) - ry : 0; t = Math.atan2(Math.sin(t), Math.cos(t)); if (Math.abs(t) > .8) t = 0; t = (Math.max(-.11, Math.min(.11, t * .6)) + (n1 - .5) * (loose < 1 ? .11 : .19)) * loose;
    for (const k of [1, .55, .2]) { const b = out * n2 * 1.5 * loose * k, sl = (n1 - .5) * .24, px = along ? x + sl : x + b, pz = along ? z + b : z + sl; if (roofFree(px, pz, ra + (loose < 1 ? 0 : .2), rb + (loose < 1 ? 0 : .2)) && (along ? fits(px, pz, h.w - .9, h.d - 1.3) : fits(px, pz, h.d - 1.3, h.w - .9))) { roofsUp.push([px, pz, ra, rb]); return [px, pz, ry + t]; } } roofsUp.push([x, z, ra, rb]); return [x, z, ry + t * .4];
  };
  const row = (face, a0, a1, front, pool) => {
    let a = a0, last = -1; const along = face === 'S' || face === 'N', out = face === 'S' || face === 'E' ? -1 : 1, ry = { S: 0, N: Math.PI, E: Math.PI / 2, W: -Math.PI / 2 }[face];
    while (a < a1 - 4) {
      let hit = null; for (let k = 0, o = R() * pool.length | 0; k < pool.length && !hit; k++) { const i = (o + k) % pool.length, [name, h] = pool[i], w = h.w + .3; if ((i === last && pool.length > 2) || a + w > a1 + .3) continue; const c = a + w / 2, f = front + out * h.d / 2, x = along ? c : f, z = along ? f : c; if (along ? fits(x, z, h.w - 1, h.d - 1.4) : fits(x, z, h.d - 1.4, h.w - 1)) { place(name, h, ...settleIn(x, z, h, ry, along, out)); hit = w; last = i; } }
      a += hit || .7; /* in the villages the room that is left over lies between the houses, now more, now less, not all at the end of the row */
      if (hit && !(Math.abs(front) < 48 && Math.abs(a0) < 47)) { const m = Math.min(...pool.map(p => p[1].w)) + .3, left = a1 + .3 - a; if (left > 0) a += (left % m) * (.30 + .65 * (Math.abs(Math.sin(a * 7.13 + front * 3.7) * 9182.37) % 1)); }
    }
  };
  const hv = (...n) => n.map(i => ['hv' + i, HV[i]]), HOMES = hv(0, 2, 4, 5, 7, 1), LOW = hv(0, 2, 4, 7), SHOPS = hv(1, 3, 5, 6, 4), FARM = TV.map((h, i) => ['tv' + i, h]), KURA = KV.map((h, i) => ['kv' + i, h]);

  /* ---- the town ---- */
  const lineZ = -4.6; for (const [n, x] of [['smith', SMITH.x], ['work', BENCH.x], ['tea', INN.x], ['hall', 9]]) place(n, SP[n], x, (n === 'tea' || n === 'hall' ? -3.4 : lineZ) - SP[n].d / 2);
  B.add('anvil', SMITH.x, hAt(SMITH.x, SMITH.z), SMITH.z, 1); light(SMITH.x - 1.4, 1, SMITH.z, [1, .32, .08], 2.4, 7, true); B.add('workbench', BENCH.x, hAt(BENCH.x, BENCH.z), BENCH.z, 1); light(BENCH.x, 1.6, BENCH.z, A.WARM, 1.8, 7, true);
  /* temple quarter: path, pond garden and pagoda on the river side */
  place('pagoda', SP.pagoda, -31, -22.4); B.add('torii', -31, hAt(-31, -10), -10, .8); for (const z of [-7, -13, -16.5]) for (const s of [-1, 1]) toro(-31 + s * 2, z);
  kind('hearth', hearthGeo()); B.add('hearth', HEARTH.x, hAt(HEARTH.x, HEARTH.z), HEARTH.z, 1, 0); block(HEARTH.x, HEARTH.z, 2.2, 2.2); shade(HEARTH.x, HEARTH.z, 1.6, 1.6, .5); light(HEARTH.x, 1.9, HEARTH.z, [.30, .72, 1], 3.0, 9, true);
  const spots = buildSpots({ scene, B, kind, block, shade, light, hAt, geoAt, rockAt, plant, R, lant, DECK, mergedCords: cords });
  /* market square and the rows that frame it */
  row('E', 3.2, 18.2, -13.5, SHOPS); row('W', 3.2, 18.2, 13.5, SHOPS);
  /* main street */
  row('N', 20.4, 35.4, 2.9, LOW); row('N', -29, -20.2, 2.9, LOW);
  /* north lane, both sides */
  for (const [a, b] of [[-15.4, -3.1], [3.1, 15.4], [18.6, 35.4]]) { row('N', a, b, -17.2, LOW); row('S', a, b, -20.8, HOMES); }
  /* south lane and the canal front */
  row('S', 20.4, 35.4, 18.1, HOMES); row('S', -28, -20.2, 18.1, HOMES);
  for (const [a, b] of [[-25, -18.7], [-15.4, -3.1], [3.1, 15.4], [18.6, 35.2]]) { row('N', a, b, 21.6, LOW); row('S', a, b, 33.2, SHOPS); }
  /* gates at the bridge heads */
  for (const [x, z, ry] of [[0, -31.6, 0], [0, 35.6, 0], [37.6, 0, Math.PI / 2], [-20.4, 0, Math.PI / 2]]) { B.add('gate', x, hAt(x, z), z, 1, ry); const c = Math.cos(ry), q = Math.sin(ry); for (const k of [-3.5, 3.5]) block(x + k * c, z + k * q, .7, .7); light(x, 3, z, A.RED, 2.4, 9, true); }
  /* square: old cherry tree, notice board, lamps, tea corners, garlands from eave to eave */
  B.add('planter', 0, hAt(0, 3.4), 3.4, 1); B.add('sakura0', 0, hAt(0, 3.4) + .3, 3.4, 1.15, 1); block(0, 3.4, 3, 3); shade(0, 3.4, .9, .9, .6); for (const [x, z] of [[-2, 4.6], [2, 4.6], [0, 1.2]]) light(x, .8, z, A.AMBER, 1.3, 5.5, true);
  B.add('sign', -5, hAt(-5, 18.2), 18.2, 1); block(-5, 18.2, 3.2, .5); light(-5, 1.5, 19.1, A.AMBER, .9, 6, true); B.add('well', 5, hAt(5, 18), 18, 1); block(5, 18, 2, 2);
  STALLS.forEach(s => block(s.x, s.z - .9, 2.6, .8));
  for (const q of SOLID) block(...q);
  /* planted corners round the square: a tree in a ring of stones with azaleas at its feet */
  for (const [x, z, k] of [[-12.3, 21.2, 'gold'], [12.3, 21.2, 'maple'], [-12.6, -2.3, 'maple'], [12.6, -2.3, 'gold'], [-6.6, 20.9, 'sakura'], [6.6, 20.9, 'gold']]) { if (x === 6.6) { R(); plant('azalea', x, z, .8); block(x, z, .9, .9, .4); } else tree(k, x, z, .62 + R() * .12); for (let i = 0; i < 9; i++) { const a = bend(i / 9 * 6.283, x), q = 1.05 + R() * .3; rockAt(x + Math.cos(a) * q, z + Math.sin(a) * q, .16 + R() * R() * .30, .8, 0); if (i % 2) plant(R() < .6 ? 'azalea' : 'redbush', x + Math.cos(a) * .72, z + Math.sin(a) * .72, .42 + R() * .15); } }
  for (const s of [-1, 1]) { string(s * 12.6, -2.9, 0, 5.4, 5, false); string(s * 12.6, 9.5, 0, 5.4, 5, false); } string(-12.6, 16.4, 12.6, 16.4, 5.6, false);
  for (const [x, z, r] of [[-11.9, -.2, .5], [-11.5, 7.4, .2], [11.8, 4.9, 2.9], [11.2, 12.9, 3.5]]) lamp(x, z, hAt(x, z), r); /* four are enough, each by a door */
  [[-11.2, 3.5, 0, 1, .10], [-10.7, 10.4, 2, 1, -.13], [-11.1, 16.6, 3, 1, .07], [11, 16.2, 0, -1, .16]].forEach(([x, z, k, f, t]) => { B.add('stall' + k, x, hAt(x, z), z, .92, f * Math.PI / 2 + t); block(x - f * .8, z, .9, 2.6); BARS.push([x, z, 1.5, 1.9]); light(x + f * .6, 2, z, A.WARM, 1.9, 7, true); });
  [[-4.3, 15.2, 0], [8, 14.6, 1], [-4.4, 6.6, 2], [4.4, 6.6, 0]].forEach(([x, z, k]) => { B.add('para' + k, x, hAt(x, z), z, 1, R() * 1.2 - .6); block(x, z + .5, 1.2, 1.2); light(x + .6, 1.7, z + .6, A.WARM, 1.1, 5, true); });
  /* street furniture where somebody wanted it: never two opposite each other, never the same step twice, and now and then a dark stretch */
  const Zs = rng(2207), along = (ax, az, bx, bz, gap, off, f) => { const len = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / len, dz = (bz - az) / len; let s = 1; for (let d = gap * (.25 + Zs() * .4), n = 0; d < len; d += gap * (.34 + Zs() * .62), n++) { s = Zs() < .78 ? -s : s; const o = off + (Zs() - .5) * .3, x = ax + dx * d - dz * o * s, z = az + dz * d + dx * o * s; if (free2(x, z) && get(x, z) === T.paving) f(x, z, n, s); } };
  for (const [a, b] of [[-29, -4], [22, 34]]) { along(0, a, 0, b, 8.4, 2.6, (x, z, n, s) => lamp(x, z, hAt(x, z), s > 0 ? Zs() * .8 : 3.14 - Zs() * .8)); for (let z = a + 6; z < b - 1; z += 14.4) { const k = (Zs() - .5) * 2.4; string(-2.9, z + k, 2.9, z - k, 4.2 + Zs() * .4); } }
  for (const [a, b] of [[-29, -14], [15, 36]]) { along(a, 0, b, 0, 8.4, 2.3, (x, z, n, s) => { if (z < 0 && (Math.abs(x - SMITH.x) < 2.4 || Math.abs(x - BENCH.x) < 2.4)) return; lamp(x, z, hAt(x, z), s * (1.57 + (Zs() - .5) * .8)); }); for (let x = a + 6; x < b - 1; x += 14.4) { const k = (Zs() - .5) * 2.4; string(x + k, -2.6, x - k, 2.6, 4.2 + Zs() * .4); } }
  along(-15, -19, 35, -19, 11, 1.3, (x, z) => andon(x, z)); along(-26, 19.8, 35, 19.8, 11, 1.2, (x, z) => Math.abs(x) > 14 && andon(x, z));
  /* canal banks: stone kerb, willows' place taken by cherries and gold, lamps and benches on the promenade */
  for (let x = -46; x < 48; x += .5) for (let z = -42; z < 46; z += .5) { const sd = canalSd(x, z); if (x < riverX(z) + 4.4 || Math.abs(Math.abs(sd) - 2.75) > .26) continue; const e = .4, gx = canalSd(x + e, z) - canalSd(x - e, z), gz = canalSd(x, z + e) - canalSd(x, z - e), l = Math.hypot(gx, gz) || 1, ry = Math.atan2(gx, gz), tan = x * gz / l - z * gx / l; if (Math.abs(((tan % 2) + 2) % 2) >= .5 || roadDist(x, z) < 3) continue; B.add(x * 2 + z * 2 & 2 ? 'kerb' : 'kerbB', x, hAt(x + gx / l * (sd > 0 ? .6 : -.6), z + gz / l * (sd > 0 ? .6 : -.6)) - .08, z, 1, ry); const m = Math.round(tan / 2); const wild = noise(m * 1.37 + 5, sd > 0 ? 3 : 9); if (sd > 0 ? wild > .60 : m % 7 === (wild > .5 ? 0 : 3)) { const k = sd > 0 ? 1.1 + wild * 1.5 : -.75, px = x + gx / l * k, pz = z + gz / l * k; if (sd > 0) { if (free(px, pz, 0) && roadDist(px, pz) > 4.5) tree(m % 2 ? 'sakura' : 'gold', px, pz, .7 + R() * .2); } else if (free2(px, pz)) (wild > .5 ? (B.add('bench', px, hAt(px, pz), pz, 1, ry + Math.PI + (wild - .7) * .8), block(px, pz, .6, .6)) : andon(px, pz)); } }
  /* back gardens */
  for (let i = 0; i < 2600; i++) { const x = -40 + R() * 80, z = -32 + R() * 70; if (!inTown(x, z) || get(x, z) !== T.grass || !free(x, z, 0)) continue; const r = R(); if (r < .25 && fits(x, z, 1.7, 1.7)) tree(x < -19 && z < 0 ? ['maple', 'sakura', 'pine'][R() * 3 | 0] : ['maple', 'gold', 'sakura', 'gold', 'maple', 'pine'][R() * 6 | 0], x, z, .55 + R() * .3); else plant(['bush', 'azalea', 'redbush', 'fern', 'flower'][R() * 5 | 0], x, z, .55 + R() * .5); }
  for (let i = 0; i < 500; i++) { const x = -34 + R() * 72, z = -28 + R() * 62; if (get(x, z) !== T.grass || !inTown(x, z) || solid[idx(x, z)]) continue; if (![[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => get(x + a, z + b) === T.paving)) continue; if (R() < .5) { B.add(R() < .6 ? 'barrel' : 'crate', x, hAt(x, z), z, .95, R() * 6); block(x, z, .6, .6); } }
  for (const p of PONDS.slice(0, 1)) for (let i = 0; i < 44; i++) { const a = bend(i / 44 * 6.283, 3), k = 1.10 + R() * .22, x = p.x + Math.cos(a) * p.rx * k, z = p.z + Math.sin(a) * p.rz * k; if (get(x, z) === T.paving || solid[idx(x, z)]) continue; R() < .55 ? rockAt(x, z, .3 + R() * .35, .8, 0) : plant(R() < .4 ? 'azalea' : R() < .5 ? 'fern' : 'reed', x, z, .7 + R() * .4); }

  /* ---- bridges and docks ---- */
  const decks = [];
  for (const [[ax, az], [bx, bz]] of segs) { const len = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / len, dz = (bz - az) / len; let a = null, canalB = false; for (let d = 0; d <= len; d += .25) { const x = ax + dx * d, z = az + dz * d, cn = inCanal(x, z, 2.95), wet = cn || Math.abs(x - riverX(z)) < 3.9; if (cn) canalB = true; void 0; if (wet && a === null) a = d; if ((!wet || d + .25 > len) && a !== null) { const l = d - a; if (l > 4) { const m = a + l / 2, b = A.bridge(l + 2.4, canalB ? 5.2 : 3.9, canalB ? .75 : 1.0), ry = Math.atan2(dx, dz), cx = ax + dx * m, cz = az + dz * m; geoAt(b.geo, cx, BASE, cz, ry); b.li.forEach(q => light(cx + q.x * Math.cos(ry) + q.z * Math.sin(ry), 2.6, cz - q.x * Math.sin(ry) + q.z * Math.cos(ry), q.c, q.i, q.r, true)); decks.push({ cx, cz, dx, dz, len: l + 2.4, Y: b.Y, y: BASE, w: 3 }); } a = null; canalB = false; } } }
  /* the new bridges, each in its own style, with rails that hold */
  for (const q of BRIDGES) { const [ax, az] = q.a, [bx, bz] = q.b, l = Math.hypot(bx - ax, bz - az), dx = (bx - ax) / l, dz = (bz - az) / l, len = l + (q.s === 'rope' ? 0 : 1.2), y = BASE + (q.y || 0), b = makeBridge(q.s, len, q.w, [q.a, q.b].map(p => q.s === 'pier' && !DOCKS.some(d => p[0] >= d[0] - 1 && p[0] <= d[2] + 1 && p[1] >= d[1] - 2 && p[1] <= d[3] + 2) ? 1 : 0)), ry = Math.atan2(dx, dz), cx = (ax + bx) / 2, cz = (az + bz) / 2, co = Math.cos(ry), si = Math.sin(ry); geoAt(b.geo, cx, y, cz, ry); decks.push({ cx, cz, dx, dz, len, Y: b.Y, y, w: q.w + 1.6, q });
    b.li.forEach(o => light(cx + o.x * co + o.z * si, o.y, cz - o.x * si + o.z * co, o.c, o.i, o.r, true)); for (const s of [-1, 1]) for (let d = .2; d < l; d += .45) if (!b.open || d > b.open[0] - .6 && d < l + .6 - b.open[1]) shape(ax + dx * d + dz * s * (q.w + .24), az + dz * d - dx * s * (q.w + .24), .24, .24, .24); }
  /* water beside a bridge is still water: nobody stands there */
  for (const b of decks) if (b.q) for (let i = Math.floor(b.cx - b.len / 2 - 4); i < b.cx + b.len / 2 + 4; i++) for (let j = Math.floor(b.cz - b.len / 2 - 4); j < b.cz + b.len / 2 + 4; j++) { const x = i + .5, z = j + .5; if (get(x, z) !== T.wood || hAt(x, z) > .35 || DOCKS.some(([a, c, d, e]) => x > a - .5 && x < d + .5 && z > c - .5 && z < e + .5)) continue; let on = false; for (const q of decks) { const u = x - q.cx, v = z - q.cz, t = (u * q.dx + v * q.dz) / q.len + .5; if (t > -.05 && t < 1.05 && Math.abs(u * q.dz - v * q.dx) < (q.q ? q.q.w : q.w) + .45) { on = true; break; } } if (!on) { tile[idx(x, z)] = T.water; } }
  for (const [x0, z0, x1, z1] of DOCKS) { const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2; geoAt(SW.dock(x1 - x0, z1 - z0, (x, z) => DOCKS.some(([a, b, c, e]) => (a !== x0 || b !== z0) && cx + x > a - .6 && cx + x < c + .6 && cz + z > b - 2.3 && cz + z < e + 2.3)), cx, DECK, cz); }
  /* the ends of a bridge reach out over the bank: stand on the planks there, not in them */
  const ramp = (x, z, h) => { let y = -.2; for (const b of decks) { const u = x - b.cx, v = z - b.cz; if (u * u + v * v > b.len * b.len * .25 + 4) continue; const t = (u * b.dx + v * b.dz) / b.len + .5; if (t > 0 && t < 1 && Math.abs(u * b.dz - v * b.dx) < (b.q ? b.q.w + .2 : 1.95)) { const p = b.y + b.Y(t); if (p - h < 1) y = Math.max(y, p); } } return y; };
  const groundY = (x, z) => { if (get(x, z) !== T.wood) { const h = hAt(x, z); return Math.max(h, ramp(x, z, h)); } if (DOCKS.some(([a, b, c, e]) => x > a - .5 && x < c + .5 && z > b - .5 && z < e + .5)) return DECK; let y = DECK; for (const b of decks) { const u = x - b.cx, v = z - b.cz; if (u * u + v * v > b.len * b.len * .36 + 9) continue; const t = (u * b.dx + v * b.dz) / b.len + .5, s = Math.abs(u * b.dz - v * b.dx); if (t > -.05 && t < 1.05 && s < b.w) y = b.y + b.Y(t); } return y; };
  for (const [x, z] of [[-1.7, 94.2], [1.7, 101.8], [-1.7, 115.4], [-21.6, 99.3], [-19.4, 112.8], [21.6, 105.2], [19.5, 114.6], [-12.4, 104.4], [10.6, 106.6]]) andon(x, z, DECK);
  string(-19.6, 104.3, -2, 104.3, 3.2); string(2, 104.3, 19.6, 104.3, 3.2);

  /* ---- harbor ---- */
  /* warehouses line the quay, fishermen's houses line the avenue behind */
  row('S', -28, -2.6, 84.8, KURA); row('S', 2.6, 33, 84.8, KURA); row('E', 69, 78.8, -2.5, HOMES); row('W', 50, 78.8, 2.5, HOMES); row('E', 46, 58, -2.5, HOMES);
  [[-6, 90, 2], [6.5, 90.4, 4], [13, 89, 1], [-13, 90, 3]].forEach(([x, z, k]) => { if (get(x, z) === T.water) return; B.add('stall' + k, x, hAt(x, z), z, 1); block(x, z - .8, 2.6, .9); BARS.push([x, z, 1.9, 1.5]); light(x, 2, z + .6, A.WARM, 2.2, 7.5, true); });
  string(-12, 86.5, -2.6, 86.5, 3.8); string(2.6, 86.5, 13, 86.5, 3.8);
  for (let i = 0; i < 26; i++) { const x = (R() - .5) * 40, z = 86 + R() * 9; if (get(x, z) === T.sand || get(x, z) === T.grass) if (!solid[idx(x, z)] && Math.abs(x) > 3) { B.add(R() < .5 ? 'barrel' : 'crate', x, hAt(x, z), z, 1, R() * 6); block(x, z, .6, .6); } }
  { geoAt(A.lighthouse(5.9), 42, hAt(42, 86), 86); light(42, 5, 88.6, A.AMBER, 6, 18, true); block(42, 86, 4, 4); shade(42, 86, 4, 4); }

  /* ---- shrine hill ---- */
  for (const f of FLIGHTS) B.add('stairs', hillX(f - 1.6), hAt(hillX(f), f + .4), f, 1);
  for (const z of [-44, -50, -60.2, -64.6 - .8, -72.6, -79.8]) { const x = hillX(z); B.add('torii', x, hAt(x, z), z, .92); const one = z === -44 ? 0 : noise(z * 1.7, 4) > .5 ? 1 : -1; /* each of these was given by somebody. Some were never followed by a second */ for (const s of [-1, 1]) { block(x + s * 2.05, z, .6, .6); if (!one || one === s) toro(x + s * (3.4 + noise(z, s) * 1.0), z + 1.0 + noise(z, s + 5) * 1.4); } light(x, 2.6, z, A.RED, 1.3, 7, true); }
  place('shrine', SP.shrine, 0, -101.4);
  for (let i = 0; i < 420; i++) { const x = (R() - .5) * 74, z = -56 - R() * 46; if (free(x, z, 1) && clearOf(x, z) && Math.abs(x - hillX(z)) > 5.4 && Math.hypot(x, z + 94) > 7 && R() < .5) tree(R() < .72 ? 'sakura' : R() < .5 ? 'maple' : 'pine', x, z, .75 + R() * .4); }

  /* ---- rice village ---- */
  /* farmhouses on the hamlet lane and along the road, fields behind */
  row('N', 57, 66.4, -4.0, FARM); row('N', 69.6, 78, -4.0, FARM); row('W', -4, 19, 82.6, FARM); B.add('well', 68, hAt(68, -2.4), -2.4, 1); block(68, -2.4, 2, 2); B.add('gateS', 54.9, hAt(54.9, -3), -3, .8); for (const k of [-2.2, 2.2]) block(54.9 + k, -3, .5, .5); light(54.9, 2.6, -3, A.RED, 1.8, 8, true);
  for (const [x, z, r] of [[60.4, -4.9, .3], [79.2, -4.6, 2.7], [81.0, -9.6, 5.2], [97.6, -4.8, .1]]) if (free2(x, z)) lamp(x, z, hAt(x, z), r); for (const [x, z] of [[70, 21.4], [84, 27.4], [91, 34]]) if (free2(x, z)) lamp(x, z);

  /* ---- your land: fenced, with its own gate at the end of the lane ---- */
  { const { x, z, w, d } = LAND, gate = z + 11; for (let i = 1; i < w; i += 2) { for (const q of [z - .6, z + d + .6]) { const o = u => (noise(u * .16, q) - .5) * .9, zz = q + o(x + i); B.add('fence', x + i, hAt(x + i, zz), zz, [1.03, .9 + .25 * noise(i * .7, q), 1], -Math.atan2(o(x + i + 1) - o(x + i - 1), 2)); } } for (let i = 1; i < d; i += 2) for (const q of [x + w + .6, x - .6]) { if (q < x && Math.abs(z + i - gate) < 1.7) continue; const o = u => (noise(u * .16, q) - .5) * .9 * (q < x ? smooth(1.5, 6, Math.abs(u - gate)) : 1), xx = q + o(z + i); B.add('fence', xx, hAt(xx, z + i), z + i, [1.03, .9 + .25 * noise(i * .7, q), 1], Math.PI / 2 + Math.atan2(o(z + i + 1) - o(z + i - 1), 2)); }
    for (let i = -1; i <= w; i++) for (let j = -1; j <= d; j++) if ((i === -1 || j === -1 || i === w || j === d) && !(i === -1 && Math.abs(z + j + .5 - gate) < 1.6)) solid[idx(x + i + .5, z + j + .5)] = own[idx(x + i + .5, z + j + .5)] = 1;
    { B.add('lamp', x - .95, hAt(x - 1, gate), gate - 1.95, .92, -.5); light(x - .4, 2.2, gate - 1.9, A.WARM, 2.0, 7, true); toro(x - 1.15, gate + 2.1); } /* one lamp to find the gate by, and a stone lantern that was there first */ B.add('box', RENT.x, hAt(RENT.x, RENT.z), RENT.z, 1); }

  /* ---- harvest ---- */
  const nodes = [], node = (type, x, z, handles, r = 1.6) => nodes.push({ type, x, z, handles, r, until: 0 }) && (type === 'wood' || type === 'stone') && lastShape && lastShape.x === x && lastShape.z === z && (lastShape.n = nodes.at(-1));
  for (let j = H - H0; j < H + H0; j++) for (let i = H - H0; i < H + H0; i++) { const t = tile[j * N + i], x = i - H + .5, z = j - H + .5; if (t === T.soil && i % 2 === 0 && j % 2 === 0) { const hs = []; for (const a of [0, 1]) for (const b of [0, 1]) for (const e of [-.25, .25]) if (get(x + a, z + b) === T.soil) hs.push(plant('rice', x + a + e, z + b + (R() - .5) * .2, .95 + R() * .25)); node('rice', x + .5, z + .5, hs, 1.4); } if (t === T.paddy && R() < .8) { const h = B.add('rice0', x + (R() - .5) * .3, hAt(x, z), z, .55 + R() * .2, R() * 6, [.45, .85, .5]); void h; } }

  /* ---- the Hollow's mouth ---- */
  const chips = [];
  { const { x, z } = CAVE, y = hAt(x, z); geoAt(SW.hollowMouth().scale(1.32, 1.32, 1.1), x, y, z); /* one great mouth among great stones */
    for (const [ox, oz, s, sy] of /* none of them may stand in the dark of the door */ [[-6.0, -2.6, 3.4, 1.3], [6.4, -2.6, 4.1, 1.4], [.2, -7.0, 5.8, 1.45], [-8.6, -1.2, 2.2, .9], [9.0, -1.0, 1.9, 1.0], [-3.6, -7.0, 3.8, 1.5], [4.2, -7.0, 3.8, 1.35]]) B.add('bluff' + (R() * 3 | 0), x + ox, y + s * .5, z + oz, [s, s * sy, s], R() * 6); block(x, z - 3.4, 17, 4); shade(x, z - 3.6, 15, 4); light(x, 2, z + .8, [.25, 1, .5], 4, 11, true);
    for (let i = 0; i < 260; i++) { const a = R() * 6.283, d = 6 + R() * 20, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d * .9; if (!free(px, pz, 1) || (pz > z - 1 && Math.abs(px - x) < 5) || roadDist(px, pz) < 3.4) continue; const s = .5 + R() * (d > 13 ? 1.8 : .9), h = rockAt(px, pz, s, .8 + R() * .6); chips.push([h, i % 7]); if (i % 7 === 0) node('stone', px, pz, [h], 1.4 + s); }
    kind('grave', SW.gravestone()); for (let i = 0; i < 60; i++) { const px = x - 13 + R() * 26, pz = z + 6 + R() * 11; if (free(px, pz, 0) && roadDist(px, pz) > 2.6 && slope(px, pz) < .5) { B.add('grave', px, hAt(px, pz), pz, .8 + R() * .5, (R() - .5) * .5, null, 0, (R() - .5) * .25); block(px, pz, .7, .5); if (i % 6 === 0) light(px, .4, pz + .5, [.2, .9, .6], .9, 4, true); } } for (const k of [-3.4, 3.4]) toro(x + k, z + 2.4); }

  /* ---- shrines ---- */
  let cageG; const orbG = new THREE.SphereGeometry(.5, 24, 16), shrines = SHRINES.map((s, n) => { const y = hAt(s.x, s.z), geo = SW.shrineBase(s.color); geoAt(geo, s.x, y, s.z); B.add('torii', s.x, hAt(s.x, s.z + 4.4), s.z + 4.4, .72); for (const k of [-1.6, 1.6]) block(s.x + k, s.z + 4.4, .5, .5); for (const k of [-4.1, 4.1]) toro(s.x + k, s.z + .5); block(s.x, s.z, 4, 4); const orb = new THREE.Mesh(orbG, new THREE.MeshBasicMaterial({ color: 0x0a1216 })); orb.position.set(s.x, y + 2.5, s.z); orb.scale.setScalar(.82); orb.cage = new THREE.Mesh(cageG ??= sleepingLamp(), solidM); orb.add(orb.cage); const bm = beam(s.color); bm.position.set(s.x, y + 14, s.z); bm.visible = false; scene.add(orb, bm); light(s.x, .8, s.z, [new THREE.Color(s.color)].map(c => [c.r, c.g, c.b])[0], .8, 6, true); return { ...s, orb, beam: bm, n, y, lit: false }; });

  /* round the old meadow a fence once ran, with a lamp and a stone lantern at its gate. Nothing is sown on that line even now */
  const fenced = (x, z) => onMeadow(x, z, 1) && !onMeadow(x, z, 0) && (x > 50 || Math.abs(z + 29) > 1.6) || x > 48 && x < 50 && z > -32 && z < -26 && Math.abs(z + 29) > 1;
  /* ---- roadside lights ---- */
  /* lights beside the roads: in twos and threes where somebody once stopped, then nothing for a while. Never a row. */
  { const Z = rng(8821), spot = (x, z) => free(x, z, 0) && clearOf(x, z) && canalSd(x, z) > 3.5 && !(z < -42 && Math.abs(x) < 7) && !fenced(x, z); let side = 1;
    ROADS.forEach(r => { for (let i = 0; i < r.length - 1; i++) { const [ax, az] = r[i], [bx, bz] = r[i + 1], len = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / len, uz = (bz - az) / len; if (Z() < .7) side = -side;
      const set = (d, s, far, big) => { for (let o = 1.2; o < 6; o += .2) { const x = ax + ux * d - uz * s * o, z = az + uz * d + ux * s * o; if (roadDist(x, z) < far) continue; if (spot(x, z)) big ? lamp(x, z, hAt(x, z), Math.atan2(uz * s, ux * -s) + (Z() - .5) * .7) : toro(x, z); return; } };
      for (let d = 3 + Z() * 6; d < len - 1; d += 8 + Z() * Z() * 16) { const k = Z(); set(d, side, 2.1 + Z() * .6, k < .5); if (k > .28 && k < .72) set(d + .9 + Z() * 1.2, side, 2.9 + Z() * 1.1, false); if (k > .9) set(d + 2.4, -side, 2.3 + Z(), true); if (Z() < .55) side = -side; } } }); }

  /* ---- forests ---- */
  /* where nothing is sown at random: your land, and the old meadow, which is planted by hand further down */
  const kept = (x, z, m) => onMeadow(x, z, m) || onLand(x, z, m);
  const wild = (x, z) => canalSd(x, z) > 5 && clearOf(x, z) && !kept(x, z, 2) && Math.hypot(x - CAVE.x, z - CAVE.z) > 20 && !SHRINES.some(s => Math.hypot(x - s.x, z - s.z) < 7.5);
  const byLane = (x, z) => x > 40 && z > 92.5 && landAt(x, z) === 'old';
  for (let k = 0; k < 17000; k++) {
    R.on(); const x = (R() - .5) * N0 * .96, z = (R() - .5) * N0 * .96; if (byLane(x, z)) R.off(); if (landAt(x, z) !== 'old' || !free(x, z, 1) || !wild(x, z) || roadDist(x, z) < 3.5) continue; const t = get(x, z); if (t !== T.grass && t !== T.forest) continue;
    const bamboo = Math.hypot(x + 66, z + 70) < 30, forest = t === T.forest, maple = Math.hypot(x + 68, z - 66) < 34, patch = noise(x * .07 + 9, z * .07); const glade = noise(x * .042 + 60, z * .042), home = Math.hypot(Math.max(0, Math.abs(x - MEADOW.x - MEADOW.w / 2) - MEADOW.w / 2), Math.max(0, Math.abs(z - MEADOW.z - MEADOW.d / 2) - MEADOW.d / 2)); /* groves with open ground between them: from most places one sees out to the hills */
    if (!bamboo && (glade < (forest ? .42 : .47) || home < 15 || roadDist(x, z) < 6.5 && R() < .55)) { if (R() < .05) plant(['bush', 'azalea', 'fern'][R() * 3 | 0], x, z, .7 + R() * .6); continue; }
    if (!forest && !bamboo && !maple && (patch < .54 || R() < .6)) { if (R() < .16) plant(['bush', 'azalea', 'bush'][R() * 3 | 0], x, z, .8 + R() * .7); continue; } if (R() < .25) continue;
    const kd = bamboo ? (R() < .85 ? 'bamboo' : 'maple') : maple ? (R() < .68 ? 'maple' : R() < .7 ? 'gold' : 'pine') : forest ? (R() < .5 ? 'oak' : R() < .75 ? 'pine' : 'gold') : ['oak', 'pine', 'maple', 'gold', 'oak'][R() * 5 | 0];
    if (bamboo && (roadDist(x, z) < 5 || Math.hypot(x + 50.5, z + 46) < 7)) continue; const h = tree(kd, x, z, .8 + R() * .5); if (k % 5 === 0) node('wood', x, z, [h], 2.0);
  }
  for (let j = H - H0; j < H + H0; j++) for (let i = H - H0; i < H + H0; i++) { const x = i - H + .5, z = j - H + .5; dicing(x, z, R); if (landAt(x, z) !== 'old') continue; const sl = slope(x, z), t = tile[j * N + i]; if (sl > .8 && clearOf(x, z) && t !== T.road && t !== T.wood && t !== T.paving && hAt(x, z) > .6) { const r = R(); /* a bank is grass and fern; now and then a big old stone looks out of it */ if (r < .018) rockAt(x, z, 1.15 + R() * 1.1, .70 + R() * .3, 0); else if (r < .16) plant(['fern', 'fern', 'bush', 'fern', 'flower', 'azalea'][R() * 6 | 0], x, z, .7 + R() * .6); } else if (t === T.water && hAt(x, z) > -.7 && R() < .10) rockAt(x, z, .35 + R() * .5, .9, 0); else if (t === T.sand && R() < .03) rockAt(x, z, .25 + R() * .6, .8, 0); else if ((t === T.grass || t === T.forest) && hAt(x, z) < .8 && Math.abs(x - riverX(z)) < 6 && R() < .5) plant('reed', x, z, .7 + R() * .5); }
  R.on(); R.zone = 0;
  for (let k = 0; k < 2600; k++) { R.on(); const x = (R() - .5) * N0 * .9, z = (R() - .5) * N0 * .9; if (byLane(x, z)) R.off(); if (landAt(x, z) !== 'old' || !free(x, z, 0) || !wild(x, z)) continue; const fo = get(x, z) === T.forest; if (k % 2 && (fo || R() < .3)) node('herb', x, z, [B.add('herb0', x, hAt(x, z), z, 1 + R() * .4, R() * 6)], 1.5); }
  for (let i = 0; i < 90; i++) { R.on(); const x = (R() - .5) * 190, z = (R() - .5) * 180; if (byLane(x, z)) R.off(); if (landAt(x, z) === 'old' && free(x, z, 1) && wild(x, z) && roadDist(x, z) > 3) node('stone', x, z, [rockAt(x, z, .8 + R() * .5, .9)], 2.2); }
  R.on(); R.zone = 0;
  /* small stones that feet have pushed to the edge of the road: a few together, then none */
  { const Z = rng(4417, HELD.grit), m = new MB(77); cobble(m, 0, 0, 0, [1, .62, .9], 3, 0, undefined, 0); B.kind('grit', [[m.geo(), solidM]], { cast: false, tinted: true });
    for (let i = 0; i < 26000; i++) { Z.on(); const x = (Z() - .5) * N * .94, z = (Z() - .5) * N * .94, r = roadDist(x, z); if (resown(x, z)) Z.off(); if (r > 2 || r < .5) continue; if (noise(x * .45 + 70, z * .45) < .54 || solid[idx(x, z)] || get(x, z) === T.water || get(x, z) === T.wood || get(x, z) === T.paving) continue; for (let k = 0; k < 3; k++) { const s = .03 + Z() * Z() * .085, a = x + (Z() - .5) * .7, b = z + (Z() - .5) * .7, c = .85 + Z() * .3; B.add('grit', a, hAt(a, b) + s * .15, b, s, Z() * 6.28, [c, c, c]); } } }
  block(WOOD.x + .7, WOOD.z, 1.3, 4.2); block(CART.x, CART.z, 2.1, .9);

  /* ---- ground cover ---- */
  /* which squares of the player's land are bare: paved, or under something */
  const paved = new Uint8Array(LAND.w * LAND.d), landCell = (x, z) => { const i = Math.floor(x - LAND.x), j = Math.floor(z - LAND.z); return i < 0 || j < 0 || i >= LAND.w || j >= LAND.d ? -1 : j * LAND.w + i; };
  const LUSH = { old: 1, plain: 1.12, vale: 1.05, reeds: 1.1, coast: .7, isles: .9, oldroot: 1, giants: 1, copper: .55, snow: .16 }, HUE = { plain: [1.32, 1.08, .70], vale: [.94, 1.06, 1], reeds: [1.26, 1.03, .78], coast: [1.42, 1.04, .78], isles: [1.28, 1.08, .74], oldroot: [.80, .98, .92], giants: [.76, .96, .98], copper: [1.95, .97, .70], snow: [.9, 1, 1.1] };
  const thick = (x, z) => { if (!inside(x, z)) return 0; const t = tile[idx(x, z)]; if (t === T.road && landAt(x, z) === 'old') return inTown(x, z) || roadDist(x, z) < 1.35 ? 0 : .42 * dens; /* the edge of a path is grown over, not cut */ if (t === T.road) { const r = roadDist(x, z), g = landAt(x, z); return g === 'snow' ? 0 : (r > 1.35 ? .34 : r < .42 && (g === 'plain' || g === 'reeds') && noise(x * .2 + 90, z * .2) > .42 ? .5 : 0) * dens * (g === 'copper' || g === 'coast' || g === 'isles' ? .4 : 1); } /* and it hangs over the edge of the river */ if (t === T.water && hAt(x, z) > .28 && Math.abs(x - riverX(z)) < 4.5 && landAt(x, z) === 'old') return .8 * dens; if (t !== T.grass && t !== T.forest && t !== T.sand) return 0; const c = landCell(x, z); if (c >= 0 && paved[c]) return 0; if (c >= 0) { const w = trail(x, z); if (w > .62) return 0; if (w > .3) return dens * .16; } return (t === T.sand ? (landAt(x, z) === 'coast' && slope(x, z) > .36 ? .16 * dens : .12) : (t === T.forest ? .74 : 1) * LUSH[landAt(x, z)] * dens * (z < -128 ? 1 - .94 * white(x, z) : 1) * (.60 + noise(Math.floor(x + H0) * .16, Math.floor(z + H0) * .16) * .72)); }, dens = 6.0 * Q.grass;
  const hue = (x, z, o) => { const h = HUE[landAt(x, z)]; if (h) { o[0] = h[0]; o[1] = h[1]; o[2] = h[2]; } };
  for (let j = H - H0; j < H + H0; j++) for (let i = H - H0; i < H + H0; i++) { dicing(i - H + .5, j - H + .5, R); const t = tile[j * N + i]; if (t !== T.grass && t !== T.forest && t !== T.sand) continue; const fo = t === T.forest; if (landAt(i - H + .5, j - H + .5) !== 'old' || kept(i - H + .5, j - H + .5, 0)) continue;
    if (R() < (fo ? .20 : .045) * (1 - .85 * calm(i - H, j - H))) { const x = i - H + R(), z = j - H + R(); if (!solid[idx(x, z)] && !fenced(x, z) && !bare(x, z) && slope(x, z) < .6) plant('fern', x, z, .6 + R() * .6); } if (R() < .32 * smooth(.56, .72, noise(i * .21, j * .21)) * (1 - .8 * calm(i - H, j - H)) && !fo) { const x = i - H + R(), z = j - H + R(); if (slope(x, z) < .5 && !bare(x, z)) plant('flower', x, z, .8 + R() * .7); } }

  R.on(); R.zone = 0;
  /* the player's own meadow: its flowers make room for whatever is built or paved */
  const wildLand = Array.from(paved, () => null); { const Z = rng(5230); for (let c = 0; c < paved.length; c++) { const x = LAND.x + c % LAND.w + Z(), z = LAND.z + Math.floor(c / LAND.w) + Z(), v = noise(x * .13, z * .13 + 9), q = Z(); if (q < (v > .64 ? .34 : v > .58 ? .05 : .006)) wildLand[c] = B.add('flower' + (noise(x * .09 + 2, z * .09) > .55 ? 0 : 1 + (Z() < .3)), x, hAt(x, z), z, .8 + Z() * .6, Z() * 6, [.8 + Z() * .5, .8 + Z() * .5, .8 + Z() * .5]); else if (q > .985) wildLand[c] = B.add('fern' + (Z() * F.fern.length | 0), x, hAt(x, z), z, .6 + Z() * .4, Z() * 6); } }

  /* ---- the new country ---- */
  const far = settle({ dice: R, scene, gfx, B, F, kind, plant, tree, rockAt, node, light, shade, block, shape, geoAt, lamp, toro, andon, string, lant, row, fits, free, free2, place, hAt, slope, get, tile, solid, idx, inside, roadDist, landAt, clearOf, solidM, noCut, canalSd, FARM, HOMES, KURA, HV, spots, G0 });

  const stood = compose({ B, F, hAt, get, T, solid, own, idx, shapes, nodes, inTown, landAt, roads: [...ROADS, ...PATHS], free, roadDist, slope, light, shape, land: (x, z) => kept(x, z, 5), far: (x, z) => SPOTS.some(s => (s.x - x) ** 2 + (s.z - z) ** 2 < ((s.r || 3) + 5) ** 2) || (x - 204) ** 2 + (z - 92) ** 2 < 240 });
  stood.homes = hearths({ B, F, kind, house: A.house, place, light, lamp, hAt, idx, nodes, solid, own, shapes, shape, sa, sb, SN, H, roadDist, free, get, T, landAt, slope });
  dwell({ B, kind, hAt, free, slope, roadDist, block, shut: (x, z) => SITES.some(s => (s.x - x) ** 2 + (s.z - z) ** 2 < 64) || PITCHES.some(p => (p.x - x) ** 2 + (p.z - z) ** 2 < 49) || SPOTS.some(p => (p.x - x) ** 2 + (p.z - z) ** 2 < 25) });
  openTown({ B, F, hAt, tile, idx, HG, sa, sb, SN, shape, shapes, solid, own, occ, shade, block, toro, andon, light, lights, get, geoAt, decks, nodes }, A.bridge); tidy({ B, hAt, shapes, solid, own, idx, lights, nodes, toro, block });
  const shops = openShops({ B, kind, hAt, HG, HN, H, SN, N, T, idx, get, tile, solid, own, shapes, shape, shade, light, lights, sa, sb, nodes, coat: surf('solid', { double: true }) });
  const yard = homestead({ B, F, hAt, tile, idx, HG, sa, sb, SN, nodes, shape, shade, block, toro, lamp, andon, light, lights, get, solid, last: () => lastShape });
  meadowOf({ B, F, hAt, get, T, H, SN, sa, sb, idx, solid, block, shape, shade, roadDist });
  glades({ B, chips, hAt, nodes, shapes, solid, own, idx, block, shade, toro, tile, T, get, HG, HN, H, lights, lamp, roads: G0.roads, landAt, WOOD, occ });
  for (let c = 0; c < paved.length; c++) if (wildLand[c]) { const e = wildLand[c].m.elements; if (trail(e[12], e[14]) > .3) { for (const l of B.items.values()) { const i = l.indexOf(wildLand[c]); if (i >= 0) l.splice(i, 1); } wildLand[c] = null; } }

  weed({ B, hAt, shapes, solid, own, idx, lights, nodes, block, ways: far.ways }); move({ B, hAt, shapes, solid, own, idx, lights, nodes, occ });
 verge({ B, nodes }); reshape(G0, { B, statics, hAt, tile, solid, own, T });
  for (const l of LAIRS) { block(l.dx, l.dz, 2.9, 2.9, 1.45); shade(l.dx, l.dz, 1.9, 1.7, .8); const c = [l.c >> 16 & 255, l.c >> 8 & 255, l.c & 255].map(v => (v / 255) ** 1.6), s = Math.sin(l.ry), q = Math.cos(l.ry); light(l.dx + s * 1.1, 1.3, l.dz + q * 1.1, c, 1.7, 7, true); }



  /* ---- water life ---- */
  const water = makeWater(MOON); water.scale.set(1.5, 1, 1.5); scene.add(water);
  const floats = [], FG = [0, 1].map(k => { const m = new THREE.InstancedMesh(lite(floatLantern(k), .03), noCut, 160); m.count = 0; m.frustumCulled = false; m.castShadow = false; scene.add(m); return m; });
  for (let i = 0; i < 90; i++) floats.push({ k: 0, river: true, z: -100 + R() * 200, off: (R() - .5) * 4, sp: .3 + R() * .5, ph: R() * 6 });
  const still = (x, z, k) => { if (get(x, z) !== T.water || hAt(x, z) > -.25) return; floats.push({ k, x, z, ph: R() * 6 }); light(x, .4, z, k ? [1, .35, .45] : A.WARM, k ? .8 : 1.1, 4.5, true); };
  for (const p of PONDS) { const big = p === LAKE; for (let i = 0; i < (big ? 46 : 22); i++) { const a = R() * 6.28, r = Math.sqrt(R()) * .9; still(p.x + Math.cos(a) * p.rx * r, p.z + Math.sin(a) * p.rz * r, R() < .5 ? 1 : 0); } for (let i = 0; i < (big ? 26 : 9); i++) { const a = R() * 6.28, r = Math.sqrt(R()) * .92, x = p.x + Math.cos(a) * p.rx * r, z = p.z + Math.sin(a) * p.rz * r; if (get(x, z) === T.water && hAt(x, z) < -.2) B.add('lily0', x, 0, z, .7 + R() * .5, R() * 6); } }
  for (let i = 0; i < 60; i++) still((R() - .5) * 80, 108 + R() * 11, 0);
  for (let i = 0; i < 700; i++) { const x = -44 + R() * 90, z = -38 + R() * 80; if (inCanal(x, z, 1.2) && x > riverX(z) + 3 && roadDist(x, z) > 3.4 && R() < .5) still(x, z, R() < .3 ? 1 : 0); }
  const boatG = boat(), boats = [[-34, 118, 10, 6, .09], [34, 116, 12, 7, -.07], [30, 132, 13, 6, .05], [-64, 76, 9, 5, .12], [-178, 16, 17, 9, .05], [28, 188, 12, 6, -.05], [128, 180, 14, 7, .05]].map(([cx, cz, rx, rz, sp]) => ({ m: geoAt(boatG, cx, 0, cz, 0, noCut), cx, cz, rx, rz, sp, a: R() * 6 }));
  for (const [x, z, ry] of [[-8.4, 108, .52], [9.8, 100, -.34], [-16.8, 111, .22], [16.6, 108.2, -.12]]) { const g = hAt(x, z), dry = g > .1, o = geoAt(boatG, x, dry ? g + .24 : 0, z, ry, noCut); if (dry) { o.rotation.z = x < 0 ? .16 : -.13; o.rotation.x = -.05; o.updateMatrix(); } light(x, dry ? g + 1.5 : 1.4, z + 1, A.WARM, 1.6, 6, true); }

  /* no snow lies on a cord, and against the sky it is dark: nothing of it looks up */ { const g = cords.geo(), n = g.attributes.normal; for (let i = 0; i < n.count; i++) if (n.getY(i) > -.2) n.setY(i, -.2); geoAt(g, 0, 0, 0, 0, noCut).castShadow = false; }

  /* ---- light field ---- */

  const h16 = new Float32Array(SN * SN); for (let j = 0; j < SN; j++) for (let i = 0; i < SN; i++) { const k = j * HN + i; h16[j * SN + i] = (HG[k] + HG[k + 1] + HG[k + HN] + HG[k + HN + 1]) / 4; }
  const occT = dataTex(occ, SN, SN, THREE.RedFormat, THREE.UnsignedByteType), hgtT = dataTex(toHalf(h16), SN, SN, THREE.RedFormat, THREE.HalfFloatType), sA = dataTex(sa, SN, SN, THREE.RGBAFormat, THREE.UnsignedByteType), sB = dataTex(sb, SN, SN, THREE.RGBAFormat, THREE.UnsignedByteType);
  const cty = paintCountry(G0.sea), landT = dataTex(cty.land, cty.size, cty.size, THREE.RGBAFormat, THREE.UnsignedByteType), seaT = dataTex(cty.sea, cty.size, cty.size, THREE.RGBAFormat, THREE.UnsignedByteType);
  let landLights = [];
  let rt = null; const relight = () => { rt?.dispose(); rt = gfx.bake([...lights.filter(l => !l.n?.gone), ...landLights, ...extraLights()], N, N * Q.lf / 2, occT); enter(); };
  const amb = new THREE.Color(.040, .078, .092);
  const enter = () => { U.uLFA.value = rt.textures[0]; U.uLFB.value = rt.textures[1]; U.uOcc.value = occT; U.uHgt.value = hgtT; U.uSplA.value = sA; U.uSplB.value = sB; U.uLand.value = landT; U.uSea.value = seaT; U.uSize.value = N; U.uCave.value = 0; U.uAmb.value.copy(amb); };

  /* ---- moon ---- */
  const hemi = new THREE.HemisphereLight(0x5fa6b4, 0x1c2a22, .62); scene.add(hemi); const moon = new THREE.DirectionalLight(0xa4c4dc, 1.75); moon.castShadow = true; moon.shadow.mapSize.setScalar(Q.shadow); Object.assign(moon.shadow.camera, { left: -36, right: 36, top: 36, bottom: -36, near: 1, far: 140 }); moon.shadow.bias = -.0006; moon.shadow.normalBias = .06; moon.shadow.radius = 3; scene.add(moon, moon.target);

  /* festival banners: along the harbor road, at the gates, by the shrine steps and in the village */
  for (const k of [0, 1, 2, 3]) kind('nobori' + k, SW.nobori(k), surf('solid', { double: true, nocut: true, whole: true, slim: true, cloth: true })); [[-6.4, -29.6, 0], [6.4, -29.6, 0], [-6.4, 37.8, 1], [6.4, 37.8, 1], [40, -5.4, 2], [40, 5.4, 2], [-9.5, 83.5, 1], [9.5, 83.5, 3], [-19, 85, 1], [-4.6, -47, 0], [4.6, -47, 0], [66, 9, 2]].forEach(([x, z, k]) => { if (inside(x, z) && get(x, z) !== T.water && hAt(x, z) > .2) { B.add('nobori' + k, x, hAt(x, z), z, 1, R() * .5 - .25); block(x, z, .3, .3); } });
  /* metres to the nearest open water, for deciding what the mirror has to show */
  const dry = new Float32Array(N * N).fill(99); { for (let i = 0; i < N * N; i++) if (tile[i] === T.water || (tile[i] === T.wood && HG[(i / N | 0) * 2 * HN + (i % N) * 2] < -.1)) dry[i] = 0; const go = (i, j, a, b, w) => { const u = i + a, v = j + b; if (u >= 0 && v >= 0 && u < N && v < N) dry[j * N + i] = Math.min(dry[j * N + i], dry[v * N + u] + w); }; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { go(i, j, -1, 0, 1); go(i, j, 0, -1, 1); go(i, j, -1, -1, 1.41); go(i, j, 1, -1, 1.41); } for (let j = N - 1; j >= 0; j--) for (let i = N - 1; i >= 0; i--) { go(i, j, 1, 0, 1); go(i, j, 0, 1, 1); go(i, j, 1, 1, 1.41); go(i, j, -1, 1, 1.41); } }
  const shore = (x, z) => inside(x, z) ? dry[idx(x, z)] : 0; Crowd.wet = (x, z) => shore(x, z) < 7;
  /* ---- everything that stands still, in as few draw calls as possible ---- */
  const plain = new Map([[solidM, farM], [F.bamboo[0][0][1], farM], [noCut, farM], [slimM, farM], ...[...slims].filter(([k]) => !k.endsWith('d')).map(([, m]) => [m, farM]), [F.mats.leafM, F.mats.cover], [F.mats.low, F.mats.cover]]), detail = new Stage(scene, gfx, moon, MOON, plain, shore), things = [], turf = new Turf(scene, detail.shade, HG, groundM), meadow = new Meadow(scene, B.kinds.grass0.meshes[0], thick, hue, hAt, (x, z) => bare(x, z) || worn(x, z) || shops.bare(x, z), (x, z) => white(x, z) > .3 ? .34 : landAt(x, z) === 'copper' ? .5 : 3.4, (x, z) => Math.min(trim(x, z), inTown(x, z) || onLand(x, z, 0) ? 1 : .50 + .50 * smooth(1.3, 3.6, roadDist(x, z)))); detail.parts.push(turf, meadow);
  for (const list of B.items.values()) for (const h of list) things.push(h);
  for (const k in B.kinds) { const s = k.replace(/\d+$/, ''), o = B.kinds[k].o ||= {}; o.far = FAR[s]; o.mirror = !DRY.has(s); }
  /* petals and dry leaves fly only near the trees that drop them, and never lie on snow */
  { const M = cty.size, a = cty.sea; for (let j = 0; j < M; j++) for (let i = 0; i < M; i++) { const x = i * 2 - H + 1, z = j * 2 - H + 1, t = tile[idx(x, z)]; a[(j * M + i) * 4 + 3] = t === T.water ? 0 : white(x, z) > .3 ? 0 : t === T.sand ? 8 : 26; } for (const h of things) { const w = /^sakura/.test(h.name) ? 1 : /^(maple|gold)/.test(h.name) ? .7 : /^(azalea|redbush)/.test(h.name) ? .3 : 0; if (!w) continue; const x = h.m.elements[12], z = h.m.elements[14], r = w > .5 ? 7 : 3; for (let v = -r; v <= r; v += 2) for (let u = -r; u <= r; u += 2) { const d = Math.hypot(u, v); if (d > r || !inside(x + u, z + v) || white(x + u, z + v) > .4) continue; const q = ((z + v + H) / 2 | 0) * M + ((x + u + H) / 2 | 0); a[q * 4 + 3] = Math.max(a[q * 4 + 3], 255 * w * (1 - d / r * .7) * .85); } } seaT.needsUpdate = true; }
  detail.add(things, B.kinds); const mood = new Mood(gfx), life = new Life(scene, things, shore, (x, z) => get(x, z) === T.water && hAt(x, z) < -.45, H, { x: -52, y: BASE + .3, z: -54.5 }, [[-25.8, -11.4], [-23.2, -10.4], [-25, -8.9], [-24.4, -12.2]]), soul = new Soul(scene, things, B.kinds, (x, z) => get(x, z) === T.water && hAt(x, z) < -.3); const moving = new Set([...boats.map(b => b.m), spots.bell, spots.log, spots.drum, spots.swing]); for (const o of far.moving) moving.add(o); for (const o of statics) if (!moving.has(o)) detail.still(o); meadow.update(SPAWN.x, SPAWN.z, true);

  /* ---- fishing ---- */
  const under = (x, z) => ['water', 'sand', 'grass', 'grass', 'stone', 'stone', 'grass', 'wood', 'water'][get(x, z)] || 'grass';
  const walkable = (x, z) => inside(x, z) && !solid[idx(x, z)] && tile[idx(x, z)] !== T.water;
  /* ease a round body out of whatever it touches, so it slides along instead of stopping. Returns how deep it still is. */
  const RIM = H - 3, hard = (x, z) => x < -RIM || x > RIM || z < -RIM || z > RIM || own[idx(x, z)] || tile[idx(x, z)] === T.water && hAt(x, z) < WADE;
  const slide = (p, r, y = -99) => {
    let deep = 0; for (let it = 0; it < 4; it++) {
      deep = easeCells(p, r, hard, 1);
      const l = shapes.get(Math.floor(p.x / 4) * 1000 + Math.floor(p.z / 4)); if (l) for (const s of l) {
        if (s.n?.until || s.n?.gone || y > s.top - .24) continue; let dx = p.x - s.x, dz = p.z - s.z; const tc = s.tc ?? 1, ts = s.ts ?? 0; /* a house may stand a few degrees off the grid */ if (ts) { const lx = dx * tc - dz * ts; dz = dx * ts + dz * tc; dx = lx; } const px = dx, pz = dz;
        if (s.r) { const d = Math.hypot(dx, dz), o = s.r + r - d; if (o <= 0) continue; if (d < 1e-4) { dx = 1; dz = 0; } const k = o / (d || 1); p.x += dx * k; p.z += dz * k; deep = Math.max(deep, o); continue; }
        const qx = Math.max(-s.hw, Math.min(s.hw, dx)), qz = Math.max(-s.hd, Math.min(s.hd, dz)), ex = dx - qx, ez = dz - qz, d = Math.hypot(ex, ez); if (d >= r) continue;
        if (d > 1e-4) { const k = (r - d) / d; dx += ex * k; dz += ez * k; deep = Math.max(deep, r - d); } else { const ox = s.hw + r - Math.abs(dx), oz = s.hd + r - Math.abs(dz); if (ox < oz) dx += ox * (dx < 0 ? -1 : 1); else dz += oz * (dz < 0 ? -1 : 1); deep = Math.max(deep, Math.min(ox, oz)); }
        dx -= px; dz -= pz; p.x += dx * tc + dz * ts; p.z += dz * tc - dx * ts;
      }
      if (deep < .004) break;
    }
    return deep;
  };
  /* the top of a crate or a rock, for feet that have already got up there (weight.js measures s.top; without one a thing cannot be stood on) */
  const topAt = (x, z, y) => { let t = -99; const l = shapes.get(Math.floor(x / 4) * 1000 + Math.floor(z / 4)); if (l) for (const s of l) if (s.top != null && y > s.top - .26 && s.top > t && !s.n?.until && !s.n?.gone && (s.r ? (x - s.x) * (x - s.x) + (z - s.z) * (z - s.z) < (s.r + .1) * (s.r + .1) : Math.abs(x - s.x) < s.hw + .12 && Math.abs(z - s.z) < s.hd + .12)) t = s.top; return t; };
  const ringG = new THREE.RingGeometry(.5, .6, 28).rotateX(-Math.PI / 2);
  const fishing = [[-1.4, 111], [1.4, 113], [-19.6, 109], [19.6, 109], [-21.4, 113], [-52, 76], [-72, 63], [riverX(20) + 5, 20], [riverX(-28) - 5, -28], [riverX(38) + 5, 38], [-10, 106], [-20, -10], [30, 35.6], ...far.fishing].map(([x, z]) => {
    let px = x, pz = z; for (let r = 0; r < 24 && !walkable(px, pz); r++) { px = x + Math.cos(r * 2.4) * r * .35; pz = z + Math.sin(r * 2.4) * r * .35; }
    let wx = px, wz = pz; for (let r = 1.5; r < 6 && wx === px && wz === pz; r += .5) for (let a = 0; a < 6.28; a += .52) if (get(px + Math.cos(a) * r, pz + Math.sin(a) * r) === T.water && hAt(px + Math.cos(a) * r, pz + Math.sin(a) * r) < -.3) { wx = px + Math.cos(a) * r; wz = pz + Math.sin(a) * r; break; }
    const ring = new THREE.Mesh(ringG, new THREE.MeshBasicMaterial({ color: 0x9ff0ff, transparent: true, opacity: .8, depthWrite: false })); ring.position.set(wx, .04, wz); ring.renderOrder = 2; ring.layers.set(1); scene.add(ring); return { x: px, z: pz, wx, wz, ring };
  });

  /* keep only what a player can walk to */
  const reach = new Uint8Array(N * N), qq = new Int32Array(N * N), D4 = [1, -1, N, -N]; { let e = 1; qq[0] = idx(SPAWN.x, SPAWN.z); reach[qq[0]] = 1; for (let h = 0; h < e; h++) for (let d = 0; d < 4; d++) { const n = qq[h] + D4[d]; if (n >= 0 && n < N * N && !reach[n] && !solid[n] && tile[n] !== T.water) { reach[n] = 1; qq[e++] = n; } } }
  const near = (x, z) => { for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (inside(x + a, z + b) && reach[idx(x + a, z + b)] && Math.abs(hAt(x + a, z + b) - hAt(x, z)) < 1.2) return true; return false; };
  { const keep = nodes.filter(n => near(n.x, n.z)); nodes.length = 0; for (const n of keep) nodes.push(n); }

  /* ---- crowds ---- */
  const looks = TOWN.map(figure);
  const crowds = looks.map(g => new Crowd(g, 40, scene)), distant = TOWN.map(o => new Crowd(farFigure(o), 60, scene)), npcs = [];
  const clear = (ax, az, bx, bz) => { const n = Math.ceil(Math.hypot(bx - ax, bz - az) * 2); for (let i = 0; i <= n; i++) if (!walkable(ax + (bx - ax) * i / n, az + (bz - az) * i / n)) return false; return true; };
  const PATH = new Set([T.road, T.paving, T.wood, T.sand]);
  gather(npcs, [...FOLK, ...far.crowds], (x, z) => walkable(x, z) && PATH.has(get(x, z)) && !!reach[idx(x, z)], looks.length, DYES);
  /* nobody begins the day on the line from the south gate to the stalls, where one stops to look: that company meets to one side of the square instead */
  { const line = (x, z) => Math.abs(x) < 3 && z > 8.5 && z < 30; for (const n of npcs) { if (n.lead) continue; const l = n.band || [n]; if (!l.some(m => line(m.x, m.z))) continue; for (const [u, v] of [[-6, 0], [6, 0], [-7, -4], [7, -4], [-7, -8], [7, -8], [-6, -10], [6, -10], [-8, -12], [8, -12], [-5, -14], [5, -14], [-7, -17], [7, -17]]) if (l.every(m => walkable(m.x + u, m.z + v) && !line(m.x + u, m.z + v) && npcs.every(o => l.includes(o) || Math.hypot(o.x - m.x - u, o.z - m.z - v) > 1.8))) { for (const m of l) { m.x = m.tx += u; m.z = m.tz += v; } break; } } }

  /* ---- the player's buildings ---- */
  let landHerd = null; const lq = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0), GROUND = [[0, 0], [0, 3], [1, 0], [0, 2], [1, 1]];
  const models = id => { if (!B.kinds[id] && id.startsWith('st_')) { const i = LAIRS.findIndex(l => 'st_' + l.id === id); B.kind(id, [[statueGeo(i), solidM], [plinthGeo(i), solidM]]); } return B.kinds[id].meshes; }, SPEC = { tv0: TV[0], tv1: TV[1], hv1: HV[1], hv3: HV[3], tea: SP.tea, kv0: KV[0] }; Object.assign(SPEC, OWNHOME);
  function setLand(land, CAT, now) {
    const built = [], put = (m, x, y, z, ry, s) => { const h = { name: m, m: new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), lq.setFromAxisAngle(UP, ry), new THREE.Vector3(s, s, s)), color: null }; built.push(h); return h; }; if (landHerd) detail.drop(landHerd); landHerd = null; landLights = []; const fires = [], grown = {}, covered = new Set(), { x: X, z: Z, w: LW, d: LD } = LAND;
    for (let i = nodes.length - 1; i >= 0; i--) if (nodes[i].land) { grown[nodes[i].x + ',' + nodes[i].z] = nodes[i].until; nodes.splice(i, 1); } for (let i = npcs.length - 1; i >= 0; i--) if (npcs[i].land) npcs.splice(i, 1);
    for (let i = 0; i < LW; i++) for (let j = 0; j < LD; j++) solid[idx(X + i + .5, Z + j + .5)] = own[idx(X + i + .5, Z + j + .5)] = 0; for (let i = 0; i < LW * 2; i++) for (let j = 0; j < LD * 2; j++) occ[((Z + H) * 2 + j) * SN + (X + H) * 2 + i] = 0;
    for (const [id, x, z, r] of land.items) {
      const c = CAT[id]; if (!c) continue; if (c.need) models(c.m); const [w, d] = r % 2 ? [c.d, c.w] : [c.w, c.d], cx = X + x + w / 2, cz = Z + z + d / 2, y = hAt(cx, cz), ry = r * Math.PI / 2; put(c.m, cx, y - .02, cz, ry, c.s || 1);
      const co = Math.cos(ry), si = Math.sin(ry), sm = SPEC[c.m]?.smoke; if (sm) fires.push([cx + sm[0] * co + sm[2] * si, y + sm[1], cz - sm[0] * si + sm[2] * co]); for (const l of [...(SPEC[c.m]?.li || []), ...(c.li || [])]) landLights.push({ x: cx + l.x * co + l.z * si, y: l.y + y - BASE, z: cz - l.x * si + l.z * co, c: l.c, i: l.i, r: l.r, free: !!c.li });
      const pad = c.pad ?? 0; if (c.solid !== false) for (let i = 0; i < w; i++) for (let j = 0; j < d; j++) if (!c.core || (i >= pad && j >= pad && i < w - pad && j < d - pad)) solid[idx(X + x + i + .5, Z + z + j + .5)] = own[idx(X + x + i + .5, Z + z + j + .5)] = 1;
      if (c.shade) shade(cx, cz, w * c.shade, d * c.shade, c.tall ?? (c.rent ? 1 : .5)); if (c.w * c.d > 1 || c.solid !== false) for (let i = 0; i < w; i++) for (let j = 0; j < d; j++) covered.add((z + j) * LW + x + i);
      if (c.crop) { const cg = []; for (const [q, e] of c.crop === 'rice' ? [[-.5, -.5], [0, -.5], [.5, -.5], [-.5, 0], [0, 0], [.5, 0], [-.5, .5], [0, .5], [.5, .5]] : [[-.4, -.4], [.4, -.4], [0, 0], [-.4, .4], [.4, .4]]) cg.push(put(c.crop + '0', cx + q, y + .12, cz + e, q * 9 + e * 5, 1)); const until = grown[cx + ',' + cz] || 0; nodes.push({ type: c.crop, x: cx, z: cz, handles: cg, r: 2, until, land: true, n: crop(land) }); }
      for (let k = 0; k < (c.folk || 0); k++) npcs.push({ x: cx, z: cz + d / 2 * co + .8, tx: cx, tz: cz + d / 2 + .8, hx: X + LW / 2, hz: Z + LD / 2, hr: LW / 2, sp: .9, wait: k, ry: 0, g: (cx * 7 + cz * 3 + k * 5 | 0) % looks.length, ph: k, s: 1, land: true, free: true });
    }
    soul.hearths(fires);
    if (built.length) { landHerd = detail.add(built, B.kinds); for (const n of nodes) if (n.land && n.until) n.handles.forEach(h => Batcher.show(h, false)); }
    for (const n of npcs) if (n.land && !walkable(n.x, n.z)) for (let r = 1, a = 0; r < 14; a += 1.1, r += .15) { const x = n.hx + Math.cos(a) * r, z = n.hz + Math.sin(a) * r; if (walkable(x, z)) { n.x = n.tx = x; n.z = n.tz = z; break; } }
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let i = 0; i < LW; i++) for (let j = 0; j < LD; j++) { const k = j * LW + i, g = +(land.g[k] || 0); { const v = g || covered.has(k) ? 1 : 0; if (paved[k] !== v) { paved[k] = v; if (wildLand[k]) Batcher.show(wildLand[k], !v); x0 = Math.min(x0, X + i); x1 = Math.max(x1, X + i + 1); z0 = Math.min(z0, Z + j); z1 = Math.max(z1, Z + j + 1); } } for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) { const q = (((Z + j + H) * 2 + b) * SN + (X + i + H) * 2 + a) * 4; for (let c = 0; c < 4; c++) sa[q + c] = sb[q + c] = 0; const [t, c] = GROUND[g]; (t ? sb : sa)[q + c] = 250; if (!g && !covered.has(k)) { const e = trail(X + i + a * .5 + .25, Z + j + b * .5 + .25); sa[q] = 250 * (1 - e); sa[q + 3] = 250 * e; } } }
    for (const t of yard.grove) { let on = true; for (let a = -2; a <= 2 && on; a++) for (let b = -2; b <= 2; b++) { const c = landCell(t.x + a, t.z + b); if (c >= 0 && a * a + b * b < 6 && paved[c]) { on = false; break; } } if (t.n.gone === on) { t.n.gone = !on; Batcher.show(t.h, on); } }
    if (x1 > x0) meadow.redo(x0, z0, x1, z1); sA.needsUpdate = sB.needsUpdate = true; occT.needsUpdate = true; void now; relight();
  }

  /* ---- frame ---- */
  const UMB = [0xb5402c, 0x2f7278, 0xd9a441, 0x6a4a8c, 0xe8dcc0].map(c => new THREE.Color(c)), D = new THREE.Object3D(), brolly = new Crowd(SW.brolly(), 200, scene); brolly.m.setColorAt(0, UMB[0]); let fwT = 8, waterNear = true, wt = 0;
  const small = distant.map(c => new Crowd(tiny(c.base), 90, scene)), SH = shadeBodies(), shades = SH.G.map(g => new Crowd(g, 200, scene)); shareCopies(crowds, distant, small, shades);
  const throng = new Throng({ npcs, near: crowds, mid: distant, small, shades, shadeOf: SH.of, brolly, hues: UMB, hAt, groundY, walkable, clear, path: (x, z) => PATH.has(get(x, z)) });
  /* view: camera x, z and its forward direction. rain: 0..1, opens umbrellas */
  function update(dt, t, px, pz, fx, view, rain = 0) {
    throng.update(dt, t, px, pz, gfx.cam, view, rain);
    FG[0].count = FG[1].count = 0; for (const f of floats) { let x = f.x, z = f.z; if (f.river) { f.z += f.sp * dt; if (f.z > 104) f.z = -104; x = riverX(f.z) + f.off * .6; z = f.z; } else { x += Math.sin(t * .2 + f.ph) * .3; z += Math.cos(t * .17 + f.ph) * .3; } if ((x - px) * (x - px) + (z - pz) * (z - pz) > 3844) continue; const glow = clamp((U.uLit.value - (f.ph % 1) * .8) * 6); if (glow <= 0) continue; const m = FG[f.k]; if (m.count >= 160) continue; D.position.set(x, Math.sin(t * 1.6 + f.ph) * .025, z); D.rotation.set(Math.sin(t + f.ph) * .05, f.ph + t * .08, 0); D.scale.setScalar(glow); D.updateMatrix(); m.setMatrixAt(m.count++, D.matrix); } for (let i = 0; i < 2; i++) { const m = FG[i]; m.visible = m.count > 0; if (m.visible) m.instanceMatrix.needsUpdate = true; }
    let slot = 1; for (const b of boats) { b.a += b.sp * dt; const x = b.cx + Math.cos(b.a) * b.rx, z = b.cz + Math.sin(b.a) * b.rz; b.m.position.set(x, Math.sin(t * 1.4 + b.a * 9) * .05, z); b.m.visible = (x - px) * (x - px) + (z - pz) * (z - pz) < 14400; b.m.rotation.set(0, Math.atan2(-Math.sin(b.a) * b.rx * Math.sign(b.sp), Math.cos(b.a) * b.rz * Math.sign(b.sp)), Math.sin(t * 1.1 + b.a) * .03); if (slot < 3 && (x - px) * (x - px) + (z - pz) * (z - pz) < 1156) { U.uDynP.value[slot].set(x, 1.6, z, 7); U.uDynC.value[slot].set(1.6, .8, .3, 0); slot++; } } for (; slot < 3; slot++) U.uDynP.value[slot].w = 0;
    for (const f of fishing) { const k = .7 + (t * .7 + f.x) % 1; f.ring.scale.setScalar(k); f.ring.material.opacity = (1.7 - k) * .8; }
    if (U.uDay.value < .2 && (fwT -= dt) < 0) { fwT = 6 + Math.random() * 8; const c = [0xffb050, 0xff6a8a, 0x8fe8ff, 0xc8ff70][Math.random() * 4 | 0]; if (rain < .1 && U.uDay.value < .1) { const a = Math.atan2(view.fx, view.fz) + (Math.random() - .5) * .9, r = 34 + Math.random() * 14; firework(fx, view.x + Math.sin(a) * r, view.z + Math.cos(a) * r, c); } }
    for (const s of shrines) { s.orb.position.y = s.y + 2.5 + Math.sin(t * 1.5 + s.n) * .12; }
    for (const n of nodes) if (n.until && t > n.until) { n.until = 0; n.handles.forEach(h => Batcher.show(h, true)); if (n.obj) n.obj.visible = true; }
    for (const f of fishing) { const on = Math.abs(f.wx - px) < 70 && Math.abs(f.wz - pz) < 70; if (f.ring.visible !== on) f.ring.visible = on; }
    meadow.update(px, pz); far.update(dt, t, px, pz, fx, rain);
    detail.frame(px + view.fx * 14, pz + view.fz * 14, Q.shadow);
    if ((wt -= dt) < 0) { wt = .3; waterNear = false; for (let a = -48; a <= 48 && !waterNear; a += 3) for (let b = -48; b <= 48; b += 3) if (get(px + a, pz + b) === T.water) { waterNear = true; break; } }
  }
  /* is any water inside the picture? if not, the mirror pass is skipped */
  const FR = new THREE.Frustum(), FM = new THREE.Matrix4(), FS = new THREE.Sphere(new THREE.Vector3(), 4.5); let seen = true, seenT = 0;
  const seesWater = (cam, now) => { if (now - seenT < .15 && now >= seenT) return seen; seenT = now; seen = false; if (!waterNear) return false; FR.setFromProjectionMatrix(FM.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); const cx = Math.round(cam.position.x / 3) * 3, cz = Math.round(cam.position.z / 3) * 3; for (let a = -75; a <= 75; a += 3) for (let b = -75; b <= 75; b += 3) { const x = cx + a, z = cz + b; if (inside(x, z) ? tile[idx(x, z)] === T.water : z > 190) { FS.center.set(x, 0, z); if (FR.intersectsSphere(FS)) return seen = true; } } return false; };
  const firework = (fx, x, z, c) => { const y = 13 + Math.random() * 6; fx.burst(x, y, z, c, 90, 9, 1.7, .6, 2.2); fx.burst(x, y, z, 0xfff0c0, 20, 3, .7, .5, 1); };

  /* walking routes for the named neighbours: roads first, then anywhere they fit */
  const snap = (x, z) => { for (let r = 0, a = 0; r < 9; a += 1.3, r += .12) { const u = x + Math.cos(a) * r, v = z + Math.sin(a) * r; if (walkable(u, v) && reach[idx(u, v)]) return [u, v]; } return null; };
  const PF = new Int32Array(N * N), PQ = new Int32Array(N * N);
  function path(ax, az, bx, bz) {
    const s = snap(ax, az), e = snap(bx, bz); if (!s || !e) return null; const a = idx(...s), b = idx(...e), from = PF.fill(-1), q = PQ;
    for (const strict of [true, false]) { from.fill(-1); let h = 0, n = 0; q[n++] = b; from[b] = b; while (h < n && from[a] < 0) { const c = q[h++]; for (const d of [1, -1, N, -N]) { const k = c + d; if (k < 0 || k >= N * N || from[k] >= 0 || !reach[k] || solid[k]) continue; if (strict && !PATH.has(tile[k])) { const x = k % N - H, z = (k / N | 0) - H; if (Math.hypot(x - ax, z - az) > 10 && Math.hypot(x - bx, z - bz) > 12) continue; } from[k] = c; q[n++] = k; } }
      if (from[a] >= 0) { const pts = []; let c = a; while (c !== b) { c = from[c]; pts.push([c % N - H + .5, (c / N | 0) - H + .5]); } const o = []; let p = s, i = 0; while (i < pts.length) { let j = Math.min(pts.length - 1, i + 14); while (j > i && !clear(p[0], p[1], pts[j][0], pts[j][1])) j--; o.push(pts[j]); p = pts[j]; i = j + 1; } if (o.length) o[o.length - 1] = e; return o; } }
    return null;
  }
  /* true where a building would block the camera */
  const wall = (x, z, y) => { if (!inside(x, z)) return false; const h = hAt(x, z), o = occ[Math.floor((z + H) * 2) * SN + Math.floor((x + H) * 2)]; if (y < h + 3.9) for (const q of BARS) if (Math.abs(x - q[0]) < q[2] && Math.abs(z - q[1]) < q[3]) return true; return y < h - .6 || (o > 216 && y < h + (o > 242 ? 6.2 : 2)); };

  /* ---- map picture ---- */
  const map = document.createElement('canvas'); map.width = map.height = N * 2; const mg = map.getContext('2d'), img = mg.createImageData(N * 2, N * 2), MC = [[22, 62, 74], [186, 162, 116], [74, 108, 62], [42, 82, 50], [186, 148, 98], [152, 140, 134], [142, 100, 66], [150, 100, 64], [84, 118, 74]], ROOF = [150, 72, 56], TREE = [36, 66, 40], SNOW = [206, 216, 226];
  { const o = img.data, W2 = N * 2; for (let j = 0; j < W2; j++) for (let i = 0; i < W2; i++) { const q = j * W2 + i, c = (j >> 1) * N + (i >> 1), t = tile[c], x = (i + .5) / 2 - H, z = (j + .5) / 2 - H, a = HG[Math.max(0, j - 1) * HN + Math.max(0, i - 1)], b = HG[Math.min(HN - 1, j + 2) * HN + Math.min(HN - 1, i + 2)], h = h16[q], w = occ[q], sn = far.white(x, z) * (t === T.water ? 0 : .8); let k = 1 + clamp((a - b) * .26, -.38, .38) + (noise(x * .7, z * .7) - .5) * .12 + Math.min(.25, Math.max(0, h - 1) * .018), C3 = w > 242 ? ROOF : w > 102 ? TREE : MC[t]; if (t === T.water) { C3 = MC[0]; k *= 1.15 + clamp(h, -2, 0) * .3; } for (let e = 0; e < 3; e++) { const v = C3[e]; o[q * 4 + e] = (v + (SNOW[e] - v) * sn) * k; } o[q * 4 + 3] = 255; } } mg.putImageData(img, 0, 0);

  const plotG = SW.plotMark();
  const stallMeshes = STALLS.map((s, n) => { BARS.push([s.x, s.z, 1.9, 1.6]); const y = hAt(s.x, s.z), a = geoAt(stall(n, n % 2), s.x, y, s.z), b = geoAt(plotG, s.x, y, s.z); return { a, b }; });
  stallMeshes.forEach(s => { detail.still(s.a); detail.still(s.b); }); const setStalls = n => stallMeshes.forEach((s, i) => { detail.show(s.a, i < n); detail.show(s.b, i >= n); });

  /* how far the camera may stand back before a hillside comes between it and the hero */
  const hill = (x, y, z, dx, dy, dz, d) => { for (let t = 2; t <= d; t += .6) if (hAt(x + dx * t, z + dz * t) > y + dy * t + .15) return Math.max(3.2, t - .9); return d; };
  /* for whoever leaves the road */
  const onRoad = (x, z) => { const t = get(x, z); return t === T.road || t === T.paving || t === T.wood; }, tall = (x, z) => occ[Math.floor((z + H) * 2) * SN + Math.floor((x + H) * 2)] > 216, qo = { x: 0, z: 0 }, open = (x, z) => { qo.x = x; qo.z = z; return inside(x, z) && slide(qo, .28) < .02 && Math.hypot(qo.x - x, qo.z - z) < .05; };
  return { shops, onRoad, tall, open, hill, far, bridges: BRIDGES, landAt, groundTime: G0, mood, life, soul, stood, quiet: (x, z) => ({ land: landAt(x, z), white: white(x, z) > .4, grass: get(x, z) === T.grass || get(x, z) === T.forest }), scene, houses, update, under, walkable, groundY, nodes, shrines, fishing, firework, map, npcs, water, relight, enter, setStalls, setLand, models, things: name => name ? things.filter(h => h.name === name) : things, shapes, snowy: far.white, topAt, base: BASE, moon, hemi, amb, spots, get, path, snap, wall, looks, hAt, inside, throng, cheer: v => { throng.cheer = Math.max(throng.cheer, v); }, isWater: (x, z) => get(x, z) === T.water && hAt(x, z) < -.3, slide, hasWater: () => waterNear, seesWater, detail, fog: new THREE.Color(.010, .030, .040), range: [48, 130], lightCount: () => lights.length };
}
/* Spirits who queue at the player's stalls. */
export const GOODS = { rice: { price: 9 }, herb: { price: 10 }, fish: { price: 16 }, lantern: { price: 34 } };
export const spiritCrowds = scene => [beast('bunny', { seed: 31, robe: 0x7a4a9a, pat: 'star', hat: 'sack', eyes: 'happy', scarf: 0xe0b03c }), beast('fox', { seed: 32, robe: 0x2f7f8a, pat: 'wave', hold: 'lamp', hat: 'mask' }), ghost(), beast('cat', { seed: 33, robe: 0xc4503a, pat: 'blossom', hat: 'leaf', eyes: 'happy', patch: 0x4a4048 }), beast('tanuki', { seed: 34, robe: 0x3f62a0, pat: 'check', hat: 'straw', gourd: true }), beast('frog', { seed: 35, robe: 0xe0933a, pat: 'arrow', hat: 'flowers' })].map(g => new Crowd(g, 6, scene));

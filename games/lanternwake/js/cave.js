import * as THREE from 'three';
import { G, part, merge, rng, glowTex, Batcher } from './util.js';
import { zombie, vmat } from './chars.js';

export const S = 44;               // cells per side
const C = 2;                       // metres per cell
const toW = i => (i - S / 2 + .5) * C;

const THEMES = [
  { name: 'Mossy Burrows', floor: 0x3a4438, wall: 0x4a5448, glow: 0x7affc0, fog: 0x07120e },
  { name: 'Bone Catacombs', floor: 0x4a3c38, wall: 0x6a5650, glow: 0xffb060, fog: 0x140c0a },
  { name: 'Drowned Grotto', floor: 0x26404c, wall: 0x365868, glow: 0x60d0ff, fog: 0x06101a },
  { name: 'Ember Depths', floor: 0x45261e, wall: 0x5e3026, glow: 0xff6030, fog: 0x160806 },
  { name: 'The Violet Dark', floor: 0x32264a, wall: 0x46346a, glow: 0xc080ff, fog: 0x0c0716 },
];
const TYPES = {
  walker: { skin: 0x7fae78, cloth: 0x4a5a70, hp: 26, speed: 2.2, dmg: 9, scale: 1 },
  runner: { skin: 0xa8b860, cloth: 0x7a3a3a, hp: 16, speed: 4.1, dmg: 7, scale: .85 },
  brute: { skin: 0x6a8a9a, cloth: 0x3a3040, hp: 70, speed: 1.6, dmg: 18, scale: 1.45 },
  king: { skin: 0x8a70b0, cloth: 0x501838, hp: 300, speed: 2.6, dmg: 24, scale: 2.3 },
};

export function buildLevel(depth) {
  const R = rng(1000 + depth * 7919 + (Math.random() * 1e6 | 0));
  const theme = THEMES[Math.floor((depth - 1) / 2) % THEMES.length];
  const boss = depth % 5 === 0;

  /* cellular-automata cavern, keeping only the region connected to the start */
  let g, region, start;
  for (let attempt = 0; attempt < 30; attempt++) {
    g = Array.from({ length: S * S }, (_, k) => {
      const i = k % S, j = k / S | 0;
      return i < 2 || j < 2 || i > S - 3 || j > S - 3 || R() < .43 ? 1 : 0;
    });
    for (let it = 0; it < 4; it++) {
      g = g.map((v, k) => {
        const i = k % S, j = k / S | 0;
        if (i < 2 || j < 2 || i > S - 3 || j > S - 3) return 1;
        let n = 0;
        for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) n += g[(j + b) * S + i + a];
        return n >= 5 ? 1 : 0;
      });
    }
    const seen = new Int32Array(S * S).fill(-1);
    let best = [];
    for (let k = 0; k < S * S; k++) {
      if (g[k] || seen[k] >= 0) continue;
      const q = [k]; seen[k] = 0;
      for (let h = 0; h < q.length; h++) for (const d of [1, -1, S, -S]) {
        const n = q[h] + d; if (!g[n] && seen[n] < 0) { seen[n] = 0; q.push(n); }
      }
      if (q.length > best.length) best = q;
    }
    region = best;
    if (region.length > S * S * .34) break;
  }
  for (let k = 0; k < S * S; k++) g[k] = 1;
  region.forEach(k => g[k] = 0);
  start = region[R() * region.length | 0];
  const dist = new Int32Array(S * S).fill(-1); dist[start] = 0;
  const q = [start];
  for (let h = 0; h < q.length; h++) for (const d of [1, -1, S, -S]) {
    const n = q[h] + d; if (!g[n] && dist[n] < 0) { dist[n] = dist[q[h]] + 1; q.push(n); }
  }
  const exit = q[q.length - 1];
  const at = k => ({ x: toW(k % S), z: toW(k / S | 0) });

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(theme.fog);
  scene.fog = new THREE.Fog(theme.fog, 34, 66);
  const B = new Batcher(32);
  const white = new THREE.MeshLambertMaterial({ flatShading: true });
  B.kind('floor', new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), white);
  B.kind('rock', G.rock, white);
  B.kind('box', G.box, white);
  B.kind('cyl', G.cyl, white);
  B.kind('gem', new THREE.OctahedronGeometry(.5), new THREE.MeshBasicMaterial());
  B.kind('glow', new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: glowTex(), transparent: true, opacity: .4, blending: THREE.AdditiveBlending, depthWrite: false }));

  const col = new THREE.Color(), lights = [], crystals = [];
  for (let k = 0; k < S * S; k++) {
    const { x, z } = at(k);
    if (!g[k]) {
      col.set(theme.floor).multiplyScalar(.75 + R() * .5);
      B.add('floor', x, 0, z, C, 1, C, 0, col.getHex());
      if (R() < .1) B.add('rock', x + R() - .5, .1, z + R() - .5, .3 + R() * .3, .3, .4, R() * 6, theme.wall);
      if (R() < .03) { B.add('box', x, .08, z, .9, .1, .12, R() * 6, 0xd8d0b8); B.add('cyl', x + .4, .15, z + .3, .3, .3, .3, 0, 0xd8d0b8); }
    } else {
      let near = false;
      for (const d of [1, -1, S, -S, S + 1, S - 1, -S + 1, -S - 1]) if (g[k + d] === 0) near = true;
      if (!near) continue;
      col.set(theme.wall).multiplyScalar(.7 + R() * .5);
      const h = .9 + R() * .9;
      B.add('rock', x, h * .3, z, C * 1.35, h * 1.1, C * 1.35, R() * 6, col.getHex());
      if (R() < .07) {
        const zz = z + (g[k + S] === 0 ? 1.1 : 0), xx = x + (g[k + 1] === 0 ? 1.1 : g[k - 1] === 0 ? -1.1 : 0);
        for (let i = 0; i < 3; i++) B.add('gem', xx + (R() - .5) * .8, .5 + R() * .8, zz + (R() - .5) * .5, .35, .9 + R() * .7, .35, R() * 6, theme.glow, (R() - .5) * .8, (R() - .5) * .8);
        B.add('glow', xx, .05, zz, 6, 1, 6, 0, theme.glow);
        lights.push({ x: xx, z: zz });
      }
    }
  }

  /* breakable ember crystals */
  const floorCells = region.filter(k => dist[k] > 4 && k !== exit);
  const take = () => floorCells.splice(R() * floorCells.length | 0, 1)[0];
  for (let i = 0; i < 5 + Math.min(6, depth) && floorCells.length; i++) {
    const p = at(take());
    const m = new THREE.Mesh(merge([part(new THREE.OctahedronGeometry(.5), 0xff8a3c, 0, .7, 0, 0, 0, .2, .7, 1.4, .7),
      part(new THREE.OctahedronGeometry(.5), 0xffc86a, .4, .4, .2, 0, 0, -.5, .4, .8, .4)]), new THREE.MeshBasicMaterial({ vertexColors: true }));
    m.position.set(p.x, 0, p.z); scene.add(m);
    crystals.push({ ...p, m, hp: 2 });
  }
  let chest = null;
  if (floorCells.length) {
    const p = at(take());
    const m = new THREE.Mesh(merge([part(G.box, 0x7a4a26, 0, .35, 0, 0, 0, 0, 1.2, .7, .8), part(G.box, 0x9c6434, 0, .82, 0, 0, 0, 0, 1.24, .26, .84),
      part(G.box, 0xffd060, 0, .62, .43, 0, 0, 0, .24, .3, .06)]), vmat());
    m.position.set(p.x, 0, p.z); scene.add(m);
    chest = { ...p, m, open: false };
  }

  /* stairs */
  const up = at(start), down = at(exit);
  for (let i = 0; i < 4; i++) B.add('box', up.x, .15 + i * .28, up.z - .8 - i * .35, 1.8, .28, .5, 0, 0x8a7a68);
  B.add('glow', up.x, .06, up.z, 5, 1, 5, 0, 0xffc070);
  B.add('box', down.x, .02, down.z, 2.2, .04, 2.2, 0, 0x020203);
  for (let i = 0; i < 3; i++) B.add('box', down.x, .05 + i * .001, down.z - .6 + i * .6, 1.8, .04, .26, 0, 0x6a5a4a);
  for (const k of [-1.25, 1.25]) B.add('box', down.x + k, .25, down.z, .3, .5, 2.6, 0, 0x8a7a68);
  const stairGlow = new THREE.Mesh(new THREE.PlaneGeometry(5, 5).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: glowTex(), color: boss ? 0xff3030 : 0x60ffd0, transparent: true, opacity: .6, blending: THREE.AdditiveBlending, depthWrite: false }));
  stairGlow.position.set(down.x, .12, down.z); scene.add(stairGlow);
  B.build(scene);

  /* zombies */
  const geos = {};
  for (const [name, t] of Object.entries(TYPES)) geos[name] = zombie(t.skin, t.cloth, name === 'king');
  const zombies = [];
  const hpMul = 1 + (depth - 1) * .16, dmgMul = 1 + (depth - 1) * .09;
  function spawn(type, p) {
    const t = TYPES[type];
    const m = new THREE.Mesh(geos[type], new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x0c1408 }));
    m.scale.setScalar(t.scale); m.position.set(p.x, 0, p.z); scene.add(m);
    zombies.push({ type, t, m, x: p.x, z: p.z, hp: t.hp * hpMul, max: t.hp * hpMul, dmg: t.dmg * dmgMul, state: 'idle', timer: 0, kx: 0, kz: 0, flash: 0, wx: 0, wz: 0, ph: R() * 6, rise: 0 });
  }
  const spots = region.filter(k => dist[k] > 8);
  const count = Math.min(30, 6 + depth * 2);
  for (let i = 0; i < count && spots.length; i++) {
    const r = R();
    spawn(depth >= 3 && r < .12 ? 'brute' : depth >= 2 && r < .38 ? 'runner' : 'walker', at(spots.splice(R() * spots.length | 0, 1)[0]));
  }
  if (boss) spawn('king', down);

  scene.add(new THREE.HemisphereLight(0x9fb0d8, 0x3a2618, 1.3));
  const pool = Array.from({ length: 4 }, () => { const l = new THREE.PointLight(theme.glow, 0, 11, 1.5); scene.add(l); return l; });
  const lamp = new THREE.PointLight(0xffb868, 40, 16, 1.4); scene.add(lamp);
  const dust = new Float32Array(300 * 3);
  for (let i = 0; i < 300; i++) { const p = at(region[R() * region.length | 0]); dust.set([p.x, .3 + R() * 3, p.z], i * 3); }
  const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(dust, 3));
  scene.add(new THREE.Points(dg, new THREE.PointsMaterial({ color: theme.glow, size: .22, map: glowTex(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })));

  const walkable = (x, z) => {
    const i = Math.floor(x / C + S / 2), j = Math.floor(z / C + S / 2);
    return i >= 0 && j >= 0 && i < S && j < S && !g[j * S + i];
  };

  /* small map for the HUD */
  const map = document.createElement('canvas'); map.width = map.height = S;
  const mg = map.getContext('2d');
  mg.fillStyle = '#0a0a0e'; mg.fillRect(0, 0, S, S);
  mg.fillStyle = '#7a6a60';
  region.forEach(k => mg.fillRect(k % S, k / S | 0, 1, 1));
  mg.fillStyle = '#ffd080'; mg.fillRect(start % S - 1, (start / S | 0) - 1, 3, 3);
  mg.fillStyle = '#50ffd0'; mg.fillRect(exit % S - 1, (exit / S | 0) - 1, 3, 3);

  function dispose() {
    scene.traverse(o => { o.geometry?.dispose(); o.material?.map?.dispose(); o.material?.dispose?.(); if (o.isInstancedMesh) o.dispose(); });
  }

  let poolT = 0;
  function update(dt, t, p, onHit) {
    if ((poolT -= dt) < 0) {
      poolT = .4;
      const near = lights.map(l => [(l.x - p.x) ** 2 + (l.z - p.z) ** 2, l]).sort((a, b) => a[0] - b[0]);
      pool.forEach((pl, i) => { const l = near[i]?.[1]; pl.intensity = l ? 12 : 0; if (l) pl.position.set(l.x, 1.6, l.z); });
    }
    for (const c of crystals) c.m.rotation.y = Math.sin(t + c.x) * .2;
    for (const z of zombies) {
      const dx = p.x - z.x, dz = p.z - z.z, d = Math.hypot(dx, dz) || .001;
      const reach = .9 + z.t.scale * .55;
      let mx = 0, mz = 0;
      z.timer -= dt;
      if (z.state === 'idle') {
        if (d < 11 || z.hp < z.max) z.state = 'chase';
        else {
          if (z.timer < 0) { z.timer = 1 + Math.random() * 3; const a = Math.random() * 6.3, s = Math.random() < .5 ? .5 : 0; z.wx = Math.cos(a) * s; z.wz = Math.sin(a) * s; }
          mx = z.wx; mz = z.wz;
        }
      } else if (z.state === 'chase') {
        if (d < reach) { z.state = 'windup'; z.timer = .55; }
        else { mx = dx / d * z.t.speed; mz = dz / d * z.t.speed; }
      } else if (z.state === 'windup' && z.timer < 0) {
        if (d < reach + .45) onHit(z.dmg, z);
        z.state = 'recover'; z.timer = .7;
      } else if (z.state === 'recover' && z.timer < 0) z.state = 'chase';
      mx += z.kx; mz += z.kz; z.kx *= Math.pow(.002, dt); z.kz *= Math.pow(.002, dt);
      for (const o of zombies) {
        if (o === z) continue;
        const ox = z.x - o.x, oz = z.z - o.z, od = ox * ox + oz * oz;
        if (od < .8 && od > 0) { mx += ox / od * .6; mz += oz / od * .6; }
      }
      if (walkable(z.x + mx * dt + Math.sign(mx) * .35, z.z)) z.x += mx * dt;
      if (walkable(z.x, z.z + mz * dt + Math.sign(mz) * .35)) z.z += mz * dt;
      const sw = Math.sin(t * (z.type === 'runner' ? 11 : 6) + z.ph);
      z.m.position.set(z.x, Math.abs(sw) * .08, z.z);
      z.m.rotation.set(z.state === 'windup' ? -.3 : z.state === 'recover' ? .25 : 0, z.state === 'idle' ? Math.atan2(z.wx, z.wz || 1) : Math.atan2(dx, dz), sw * .08);
      z.flash -= dt;
      z.m.material.emissive.setHex(z.flash > 0 ? 0xffffff : z.state === 'windup' ? 0x701008 : 0x0c1408);
    }
  }

  return { scene, depth, boss, theme, walkable, zombies, crystals, chest, up, down, lamp, map, mapScale: 1 / C, mapHalf: S / 2, update, dispose, stairGlow };
}

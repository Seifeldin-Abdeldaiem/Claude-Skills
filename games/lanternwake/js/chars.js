/* Plush-toy people and spirits. aux.z marks limbs (1,2 feet · 3,4 arms) so the vertex shader can walk them. */
import * as THREE from 'three';
import { MB, C, L, tint, mixc } from './mb.js';
import { chochin } from './build.js';
import { surf } from './gfx.js';

const eye = (m, x, y, z, c = 0x1c1214, happy = false) => happy ? m.tube([[x - .055, y - .012, z - .005], [x, y + .03, z + .008], [x + .055, y - .012, z - .005]], .013, C(c), L.plain, 5) : (m.ball(x, y, z, .035, .05, .022, c, L.plain, { n: 5, seg: 8 }), m.ball(x + .012, y + .02, z + .018, .011, .013, .008, 0xffffff, L.plain, { n: 3, seg: 5, e: .5 }));
function body(m, robe, sash, trim, o = {}) {
  const w = o.fat || 1, r = C(robe), t = C(trim);
  for (const s of [-1, 1]) { m.ball(s * .12, .075, .045, .095, .075, .14, o.feet || 0x3a2a22, L.plain, { k: s < 0 ? 1 : 2, n: 5, seg: 9 }); m.cyl(s * .12, .08, 0, .065, .075, .26, o.leg || 0x4a3a34, L.cloth, { k: s < 0 ? 1 : 2, seg: 8 }); }
  m.lathe(0, .2, 0, [[.0, .02], [.27 * w, 0], [.29 * w, .06], [.265 * w, .24], [.235 * w, .4], [.225 * w, .52], [.19, .66], [.11, .74], [0, .75]], 18, r, L.cloth, { sz: .86, cf: (q, c) => q < .16 ? t : tint(c, .8 + q * .3) });
  m.lathe(0, .56, 0, [[.236 * w, 0], [.25 * w, .02], [.246 * w, .13], [.23 * w, .15]], 18, C(sash), L.cloth, { sz: .87 }); m.box(0, .63, -.23 * w, .2, .17, .09, C(sash), L.cloth);
  for (const s of [-1, 1]) m.tube([[s * .13, .92, .06], [s * .05, .84, .185], [-s * .06, .72, .205]], .026, t, L.cloth, 5);
  for (const s of [-1, 1]) { const k = s < 0 ? 3 : 4; m.lathe(s * .19, .86, 0, [[.065, 0], [.075, -.1], [.105, -.27], [.115, -.3], [.0, -.28]].reverse(), 10, r, L.cloth, { k, rz: s * .32, cf: (q, c) => q < .3 ? t : c }); m.ball(s * .30, .55, .02, .058, .06, .058, o.skin || 0xf2c9a4, L.plain, { k, n: 5, seg: 8 }); }
}
const HATS = { straw: m => { m.lathe(0, 1.53, 0, [[.52, -.10], [.5, -.07], [.3, .08], [.12, .2], [.02, .27], [0, .27]], 22, 0xd9b36a, L.thatch); m.lathe(0, 1.51, 0, [[.0, .22], [.3, .06], [.5, -.09]], 22, 0x8a6a3a, L.thatch); m.lathe(0, 1.6, 0, [[.245, -.01], [.235, .025]], 18, 0x9c3a2c, L.cloth); }, sack: m => { m.ball(0, 1.62, 0, .24, .16, .22, 0xc9a35a, L.cloth); m.lathe(0, 1.52, 0, [[.27, 0], [.3, .035], [.27, .07]], 16, 0x8a6a3a, L.thatch); }, leaf: m => { m.push(0, 1.62, 0, 0, 1, -.15, .1); m.lathe(0, 0, 0, [[0, .05], [.2, .035], [.3, -.03]].reverse(), 9, 0x7ca23c, L.plain); m.pop(); m.cyl(0, 1.63, 0, .015, .01, .13, 0x5a7a2c, L.plain); } };
export function person(o = {}) {
  const m = new MB(o.seed || 1), sk = o.skin || 0xf4cda8; body(m, o.robe, o.sash || 0xe5bb6a, o.trim || 0xf3e6cd, { ...o, skin: sk });
  m.ball(0, 1.27, .0, .315, .295, .29, sk, L.plain, { n: 12, seg: 20 });
  const h = C(o.hair || 0x2a1b18); m.lathe(0, 1.29, -.03, [[.335, -.04], [.345, .06], [.32, .16], [.24, .26], [.12, .315], [0, .325]], 20, h, L.bark, { sz: .96 }); m.ball(0, 1.24, -.13, .315, .27, .215, h, L.bark, { n: 9, seg: 16 }); for (let i = -2; i <= 2; i++) m.ball(i * .105, 1.43 - Math.abs(i) * .035, .225 - Math.abs(i) * .035, .08, .075, .06, h, L.bark, { n: 5, seg: 8 }); if (o.bun) m.ball(0, 1.66, -.09, .125, .115, .125, h, L.bark);
  for (const s of [-1, 1]) { eye(m, s * .108, 1.25, .278, 0x2a1512, o.happy); m.ball(s * .185, 1.185, .238, .042, .025, .02, 0xf09a84, L.plain, { n: 4, seg: 8 }); } m.tube([[-.035, 1.163, .278], [0, 1.15, .284], [.035, 1.163, .278]], .009, C(0x8a4030), L.plain, 4);
  if (o.hat) HATS[o.hat](m); if (o.lamp) lampArm(m); if (o.staff) staffArm(m); return m.geo();
}
const lampArm = m => { m.tube([[.3, .55, .04], [.32, .6, .25], [.32, .62, .42]], .016, C(0x5a3a26), L.wood, 5, { k: 4 }); m.lathe(.32, .28, .42, [[.05, 0], [.1, .05], [.115, .13], [.1, .21], [.05, .26]], 10, C(0xffc478), L.plain, { e: 4, k: 4 }); };
const staffArm = m => { m.cyl(.32, .02, .12, .028, .024, 1.75, 0x6b452c, L.wood, { k: 4, seg: 7 }); m.tube([[.32, 1.74, .12], [.32, 1.9, .16], [.32, 1.93, .28], [.32, 1.86, .34]], .022, C(0xb98a3c), L.plain, 6, { k: 4 }); m.lathe(.32, 1.5, .34, [[.05, 0], [.12, .06], [.135, .15], [.12, .25], [.05, .31]], 12, C(0xffc878), L.plain, { e: 5, k: 4 }); m.cyl(.32, 1.8, .34, .07, .05, .05, 0x3a261c, L.plain, { k: 4 }); m.cyl(.32, 1.46, .34, .05, .07, .05, 0x3a261c, L.plain, { k: 4 }); };
export function beast(kind, o = {}) {
  const m = new MB(o.seed || 2), F = { fox: [0xe48a3c, 0xfff0da], cat: [0xf1ede4, 0xffd7cc], bunny: [0xf7f0e2, 0xffc9c4], tanuki: [0x9a7450, 0xe6d3b0], frog: [0x6fa04c, 0xdbe8a8] }[kind], f = C(F[0]), w = C(F[1]);
  body(m, o.robe, o.sash || 0xe5bb6a, o.trim || 0xf3e6cd, { fat: kind === 'tanuki' || kind === 'frog' ? 1.25 : 1.1, skin: F[0], feet: F[0], leg: F[0] });
  m.ball(0, 1.24, 0, .36, .315, .315, f, L.cloth, { n: 12, seg: 20 }); m.ball(0, 1.17, .19, .205, .145, .155, w, L.cloth, { n: 8, seg: 14 }); m.ball(0, 1.215, .345, .032, .024, .02, 0x3a1c1c, L.plain, { n: 4, seg: 8 });
  for (const s of [-1, 1]) { if (kind === 'frog') { m.ball(s * .19, 1.5, .1, .115, .115, .1, f, L.plain); m.ball(s * .19, 1.51, .175, .06, .065, .04, 0x181010, L.plain); } else eye(m, s * .15, 1.285, kind === 'tanuki' ? .312 : .288, 0x20120e, o.happy && kind !== 'tanuki');
    m.ball(s * .235, 1.17, .225, .05, .03, .025, 0xf59a8c, L.plain, { n: 4, seg: 8 });
    if (kind === 'bunny') { m.lathe(s * .13, 1.48, -.02, [[.055, 0], [.088, .16], [.08, .34], [.03, .46], [0, .48]], 10, f, L.cloth, { rz: -s * .16, sz: .55 }); m.lathe(s * .13, 1.52, .028, [[.02, 0], [.045, .16], [.04, .3], [0, .38]], 8, w, L.cloth, { rz: -s * .16, sz: .3 }); }
    else if (kind !== 'frog') { m.lathe(s * .21, 1.43, -.01, [[.125, 0], [.09, .12], [.03, .25], [0, .28]], 8, f, L.cloth, { rz: -s * .3, sz: .6 }); m.lathe(s * .21, 1.45, .045, [[.075, 0], [.05, .1], [0, .19]], 7, kind === 'fox' ? C(0x4a2a1c) : w, L.cloth, { rz: -s * .3, sz: .35 }); } }
  if (kind === 'fox') { m.tube([[0, .35, -.2], [.05, .4, -.42], [.08, .6, -.55], [.05, .82, -.52]], t => .05 + Math.sin(t * 2.6) * .1, f, L.cloth, 9); m.ball(.04, .88, -.5, .075, .11, .075, w, L.cloth); }
  if (kind === 'tanuki') { for (const s of [-1, 1]) m.ball(s * .15, 1.27, .245, .1, .075, .06, 0x3e2a20, L.cloth); m.ball(0, .4, -.3, .14, .12, .2, 0x6a4c34, L.cloth); }
  if (kind === 'cat') m.tube([[0, .35, -.2], [0, .45, -.4], [.1, .75, -.46], [.0, .95, -.42]], .045, f, L.cloth, 7); if (kind === 'bunny') m.ball(0, .4, -.27, .09, .09, .09, w, L.cloth);
  if (o.hat) { m.push(0, kind === 'frog' ? .05 : .0, 0); HATS[o.hat](m); m.pop(); } if (o.lamp) lampArm(m); return m.geo();
}
export function ghost() { const m = new MB(5), c = C(0xcfeeff); m.lathe(0, .25, 0, [[0, .05], [.2, 0], [.33, .1], [.36, .4], [.34, .7], [.24, .95], [.1, 1.06], [0, 1.08]], 18, c, L.plain, { e: .55, cf: (q, k) => mixc([.12, .32, .5], k, q) }); for (const s of [-1, 1]) { eye(m, s * .11, 1.02, .30, 0x102030); m.ball(s * .33, .7, .1, .09, .07, .09, c, L.plain, { e: .5, k: s < 0 ? 3 : 4 }); m.ball(s * .19, .95, .29, .045, .025, .02, 0xff9fb0, L.plain); } HATS.leaf(m.push(0, -.3, 0)); m.pop(); return m.geo(); }
export function zombie(type) {
  const T = { walker: [0x86a36c, 0x4b586c], runner: [0xa7ae62, 0x7c3a34], brute: [0x6d8c96, 0x453a4c], king: [0x8d78b8, 0x5c1a34] }[type], m = new MB(300 + type.length), s = C(T[0]), c = C(T[1]), R = m.R, big = type === 'brute' || type === 'king' ? 1.3 : 1;
  for (const q of [-1, 1]) { m.cyl(q * .13, .06, 0, .085, .1, .42, tint(c, .55), L.cloth, { k: q < 0 ? 1 : 2, seg: 8 }); m.ball(q * .13, .07, .06, .1, .075, .16, tint(s, .7), L.plain, { k: q < 0 ? 1 : 2 }); }
  m.lathe(0, .42, 0, [[.0, .0], [.22 * big, 0], [.25 * big, .1], [.24 * big, .3], [.27 * big, .48], [.16, .6], [0, .62]], 14, c, L.cloth, { sz: .8, rx: .12 }); for (let i = 0; i < 9; i++) { const a = i * .7; m.box(Math.cos(a) * .22 * big, .38, Math.sin(a) * .18 * big, .09, .16 + R() * .16, .025, tint(c, .7), L.cloth, { ry: -a + 1.57, rz: (R() - .5) * .4 }); }
  for (let i = 0; i < 4; i++) m.tube([[-.13, .62 + i * .08, .19 * big], [0, .60 + i * .08, .235 * big], [.13, .62 + i * .08, .19 * big]], .016, C(0xd9cfb4), L.plain, 5);
  for (const q of [-1, 1]) { const k = q < 0 ? 3 : 4; m.tube([[q * .25 * big, .95, .02], [q * .33 * big, .9, .25], [q * .27 * big, .92, .55]], t => (.09 - t * .025) * big, s, L.plain, 8, { k }); m.ball(q * .27 * big, .92, .6, .08 * big, .065 * big, .09 * big, tint(s, .85), L.plain, { k }); for (let i = -1; i <= 1; i++) m.lathe(q * .27 * big + i * .045, .91, .66, [[.022, 0], [.0, .1]], 5, 0x2a2420, L.plain, { rx: Math.PI / 2, k }); m.lathe(q * .25 * big, .84, .0, [[.12 * big, 0], [.14 * big, .1], [.08, .2]], 9, c, L.cloth, { k }); }
  m.push(0, 0, .07); m.ball(0, 1.28, 0, .29, .295, .28, s, L.plain, { n: 11, seg: 18 }); m.ball(.0, 1.14, .1, .21, .13, .17, tint(s, .92), L.plain); m.ball(0, 1.12, .235, .13, .045, .06, 0x1c0c0c, L.plain); for (let i = -2; i <= 2; i++) m.box(i * .045, 1.143 - Math.abs(i) * .004, .285, .026, .04, .02, 0xe9e0c0, L.plain); for (const q of [-1, 1]) { m.ball(q * .115, 1.31, .235, .075, .07, .05, 0x1a1414, L.plain); m.ball(q * .115, 1.31, .27, .036, .036, .025, type === 'king' ? 0xd58cff : 0xffb03c, L.plain, { e: 5 }); }
  if (type === 'walker') HATS.straw(m.push(.05, -.02, -.02, 0, 1, -.1, -.22)) || m.pop(); else if (type !== 'king') for (let i = 0; i < 9; i++) m.ball(Math.cos(i * 2.4) * .16, 1.5 + R() * .05, Math.sin(i * 2.4) * .16 - .04, .08, .07, .08, 0x2a2622, L.bark, { n: 4, seg: 6 });
  m.pop(); if (type === 'brute') for (const q of [-1, 1]) { m.ball(q * .36, 1.03, 0, .19, .16, .19, 0x5a5e6a, L.rock); for (let i = 0; i < 3; i++) m.lathe(q * (.3 + i * .08), 1.14, 0, [[.04, 0], [0, .17]], 6, 0xb8bac4, L.plain, { rz: -q * .3 * i }); }
  if (type === 'king') { m.lathe(0, 1.5, .05, [[.22, 0], [.24, .1], [.23, .12]], 16, 0xe0aa3c, L.plain); for (let i = 0; i < 8; i++) { const a = i * .785; m.lathe(Math.cos(a) * .22, 1.6, .05 + Math.sin(a) * .22, [[.05, 0], [.02, .16], [0, .24]], 6, 0xf0bd4c, L.plain); m.ball(Math.cos(a) * .24, 1.56, .05 + Math.sin(a) * .24, .03, .03, .03, 0xc060ff, L.plain, { e: 4 }); } m.grid(10, 8, (u, v) => { const x = (u - .5) * (.7 + v * .7); return [-x, 1.08 - v * .98, -.2 - v * .32 - Math.cos(u * 12) * .03, u * 2, v * 2]; }, C(0x6a1430), L.cloth); for (let i = 0; i < 9; i++) m.ball((i - 4) * .09, 1.06, -.1 - Math.abs(i - 4) * -.02, .085, .08, .1, 0xe9dcc4, L.cloth, { n: 4, seg: 7 }); }
  return m.geo();
}

/* Instanced actors: one draw call per look, each instance with its own walk phase, stride, arm swing and flash. */
const D = new THREE.Object3D(); let crowdMat;
export class Crowd {
  constructor(geo, max, parent) {
    crowdMat ??= surf('crowd'); this.g = geo.clone(); this.a = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); this.a.setUsage(THREE.DynamicDrawUsage); this.g.setAttribute('aAnim', this.a);
    this.m = new THREE.InstancedMesh(this.g, crowdMat, max); this.m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.m.frustumCulled = false; this.m.castShadow = this.m.receiveShadow = true; this.m.count = 0; parent?.add(this.m);
  }
  begin() { this.n = 0; }
  put(x, y, z, ry, s, phase = 0, stride = 0, swing = 0, flash = 0, lean = 0) { const i = this.n++; if (i >= this.a.count) return; D.position.set(x, y, z); D.rotation.set(lean, ry, 0, 'YXZ'); D.scale.setScalar(s); D.updateMatrix(); this.m.setMatrixAt(i, D.matrix); this.a.setXYZW(i, phase, stride, swing, flash); }
  end() { this.m.count = Math.min(this.n, this.a.count); this.m.visible = this.n > 0; this.m.instanceMatrix.needsUpdate = true; this.a.needsUpdate = true; }
}

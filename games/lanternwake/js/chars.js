/* Everyone in the game. body.js sculpts them, rig.js moves them, and this file keeps the town's looks, the emotes and the crowds that draw many people in one call. */
import * as THREE from 'three';
import { lods, lite, CROWDS, detailK } from './speed.js';
import { C, L, tint } from './mb.js';
import { surf, crowdShade, U } from './gfx.js';
import { front } from './sculpt.js';
import { FUR, PATS } from './body.js';
import { figure, farFigure } from './cast.js';
import { GAIT, body, pose, row, owns, kept, SPIN } from './rig.js';
import { whittle } from './whittle.js';

export { figure, farFigure, PATS };
export { ghost, zombie } from './spirits.js';
export const KINDS = ['person', ...Object.keys(FUR)];
export const person = o => figure({ ...o, kind: 'person' });
export const beast = (kind, o) => figure({ ...o, kind });

/* faces for the small creatures (critters.js) */
export function eyes(m, f, o) {
  const x0 = o.ex ?? .118, y = o.ey ?? 1.165, r = o.er ?? 1, st = o.eyes || 'dot';
  for (const s of [-1, 1]) { const x = s * x0, z = front(f, x, y), ry = s * .28; m.push(x, y, z, ry);
    if (st === 'happy') at(m, 5, () => m.tube([[-.050, -.016, .004], [-.028, .014, .013], [0, .026, .016], [.028, .014, .013], [.050, -.016, .004]], .0125, C(0x2a1614), L.plain, 6));
    else { m.fk = 6; m.fu = y; m.ball(0, 0, .0, .033 * r, .046 * r, .016, 0x1d1214, L.plain, { n: 8, seg: 12 }); if (o.iris) m.ball(0, -.014 * r, .006, .024 * r, .026 * r, .0125, o.iris, L.plain, { n: 6, seg: 10, e: .12 }); m.ball(-s * .004 + .010, .018 * r, .013, .0115 * r, .013 * r, .006, 0xffffff, L.plain, { n: 5, seg: 8, e: 1 }); m.ball(-.011, -.018 * r, .013, .006 * r, .007 * r, .005, 0xffffff, L.plain, { n: 4, seg: 6, e: .8 }); m.fu = undefined; m.fk = 5;
      if (st === 'sleepy') m.tube([[-.045, .012, .008], [0, .024, .018], [.045, .010, .008]], .015, C(o.lid || 0xe0ad86), L.plain, 6); if (o.lash) m.tube([[-s * .034, .034, .008], [0, .050, .014], [s * .030, .040, .008], [s * .052, .048, -.004]], .0085, C(0x2a1614), L.plain, 5); }
    m.pop(); m.fk = 5;
    if (o.brow) { const by = y + (o.browY ?? .085), q = o.browT ?? 0; m.tube([-.045, 0, .045].map((d, i) => { const X = x + d, Y = by + (i === 1 ? .008 : 0) + q * d * s; return [X, Y, front(f, X, Y) + .004]; }), o.browR ?? .011, C(o.brow), L.fur, 5); }
    if (o.blush !== 0) { const bx = s * (x0 + .068), byy = y - .062; m.push(bx, byy, front(f, bx, byy) - .004, s * .62, 1, .12); m.ball(0, 0, 0, .040, .023, .008, o.blush || 0xf0907c, L.plain, { n: 5, seg: 10 }); m.pop(); }
    if (o.freckles) for (let i = 0; i < 4; i++) { const X = s * (x0 - .02 + i * .022), Y = y - .055 + (i % 2) * .016; m.ball(X, Y, front(f, X, Y), .0062, .0062, .004, 0xb5673c, L.plain, { n: 3, seg: 6 }); } }
}
const at = (m, k, f) => { const o = m.fk; m.fk = k; f(); m.fk = o; };
export function mouth(m, f, y, o) {
  const P = (x, dy) => [x, y + dy, front(f, x, y + dy) + .002], c = C(0x7a3428), M = o.mouth || 'smile';
  at(m, 5, () => { if (M === 'smile') m.tube([P(-.034, .008), P(-.016, -.004), P(0, -.007), P(.016, -.004), P(.034, .008)], .0075, c, L.plain, 5); if (M === 'cat') m.tube([P(-.044, .004), P(-.022, -.010), P(0, .004), P(.022, -.010), P(.044, .004)], .0075, c, L.plain, 5); if (M === 'flat') m.tube([P(-.026, 0), P(0, .001), P(.026, 0)], .0075, c, L.plain, 5); if (M === 'smirk') m.tube([P(-.030, -.004), P(0, -.004), P(.036, .014)], .0075, c, L.plain, 5); if (M === 'wide') m.tube([P(-.13, .022), P(-.06, -.004), P(0, -.010), P(.06, -.004), P(.13, .022)], .009, c, L.plain, 5); });
  m.fk = 10; m.fu = y - .012; m.ball(0, y - .012, front(f, 0, y - .012) - .004, .026, .0062, .012, 0x5a1c1c, L.plain, { n: 6, seg: 10 }); m.fu = undefined; m.fk = 5;
}

/* ---- the town crowd: one sculpt per look, and every passer-by dyed their own colour ---- */
export const DYES = /* what the island's dyers can do: madder, indigo, moss, plum, ochre, pond, faded rose, slate, straw, walnut, undyed linen */ [0xb5483c, 0x3a5f8c, 0x5f8456, 0x7a5a94, 0xc48a3c, 0x3f7f7c, 0xc07482, 0x4a5684, 0x9aa050, 0xc8693c, 0x8a5e48, 0x467058, 0xa04458, 0xd9c8a4].map(c => C(c));
export const TOWN = [
  { style: 'bun', long: true, build: 'soft', hair: 0x3a2018, pat: 'blossom', hold: 'fan', eyes: 'happy', sash: 0xf0d9a0, fringe: 'side' }, { style: 'short', hair: 0x1c1a24, pat: 'stripe', hold: 'lamp', skin: 0xd9a078, fringe: 'spiky', bag: 0x8a5a34 }, { style: 'braids', hair: 0x8a4a24, pat: 'check', hold: 'apple', freckles: true, sash: 0xfff0d0, iris: 0x4a8a5a }, { style: 'topknot', build: 'proud', wide: 1.12, hair: 0x241a1a, pat: 'wave', brow: 0x241a1a, skin: 0xe8b48c, coat: 0x2f3a52, mouth: 'smirk', fringe: 'back' }, { style: 'thin', age: 'old', long: true, hair: 0xd8d4cc, pat: 'star', eyes: 'happy', face: 'beard', shawl: 0x8a5a4a, brow: 0xe8e4dc }, { style: 'twin', hair: 0x2a1a30, pat: 'blossom', hold: 'balloon', eyes: 'dot', lash: true, iris: 0x8a5ab0, small: true }, { style: 'pony', long: true, build: 'soft', hair: 0x5a2f1c, pat: 'arrow', hold: 'parasol', lash: true, skin: 0xf6d2b0 }, { style: 'messy', hair: 0xc9883a, pat: 'check', hold: 'skewer', scarf: 0xe0b03c, small: true, face: 'plaster', bow: 0xb5402c },
  { kind: 'fox', pat: 'wave', hold: 'lamp', eyes: 'happy' }, { kind: 'fox', long: true, build: 'soft', fur: 0xf2e8dc, fur2: 0xffffff, fur3: 0x8a7a8a, pat: 'arrow', scarf: 0xb5402c, hat: 'cone' }, { kind: 'cat', build: 'soft', hem: .58, patch: 0xe39a4c, pat: 'blossom', hold: 'fishbag' }, { kind: 'cat', age: 'old', long: true, fur: 0x6a6470, stripes: 0x3a343e, fur2: 0xe8e0e4, pat: 'stripe', hat: 'leaf', iris: 0xe0b03c }, { kind: 'cat', fur: 0xe0954a, stripes: 0xb0602a, pat: 'star', apron: 0xf3e6cd, hold: 'tray' }, { kind: 'bunny', long: true, build: 'soft', pat: 'blossom', eyes: 'happy', hold: 'lamp' }, { kind: 'bunny', lop: true, fur: 0xb98a62, pat: 'check', bag: 0xc4503a, small: true }, { kind: 'tanuki', build: 'broad', pat: 'stripe', hat: 'straw', gourd: true }, { kind: 'frog', age: 'old', long: true, pat: 'wave', hat: 'leaf', shawl: 0xe0a03c }, { kind: 'bear', build: 'broad', wide: 1.12, pat: 'arrow', scarf: 0x3f7dae, eyes: 'happy', hold: 'skewer' }, { kind: 'mouse', pat: 'star', hat: 'sack', hold: 'broom', small: true },
].map((o, i) => ({ seed: 20 + i, robe: 0xc2453a, ...o }));

/* Emotes shared by the player, neighbours and the crowd: right arm, left arm, lean, lift, turn, head yaw, head pitch */
export const EMOTES = { wave: 'Wave', bow: 'Bow', dance: 'Dance', cheer: 'Cheer', clap: 'Clap', laugh: 'Laugh' };
export function emote(k, t) {
  const s = Math.sin;
  return { wave: [2.55, .1, 0, 0, 0, s(t * 5) * .12, .08], bow: [.25, .25, Math.min(1, t * 3, Math.max(0, 1.9 - t) * 3) * .75, 0, 0, 0, -.15], dance: [1.6 + s(t * 7) * .9, 1.6 - s(t * 7) * .9, s(t * 7) * .06, Math.abs(s(t * 7)) * .14, s(t * 3.5) * .9, s(t * 7) * .25, 0], cheer: [2.6, 2.6, 0, Math.abs(s(t * 8)) * .30, 0, 0, .2], clap: [1.15 + s(t * 16) * .14, 1.15 + s(t * 16) * .14, .05, 0, 0, 0, .1], laugh: [.5, .5, .10 + s(t * 14) * .05, Math.abs(s(t * 14)) * .03, 0, 0, .22 + s(t * 14) * .06] }[k];
}

/* the whole body only turns for the big swings (k 2 a full turn, 3 two turns; e runs 0 to 1). The small ones come from hips, shoulders and arms: rig.js */
export const busy = (swing, d, k, dash, fish) => { if (swing > 0) { DO.act = 'swing'; DO.e = 1 - swing / (d || .25); DO.n = k || 0; } else if (dash) { DO.act = 'dash'; DO.e = .5; } else if (fish) { DO.act = 'fish'; DO.e = fish; DO.n = 0; } else return null; return DO; };
const DO = { act: '', e: 0, n: 0 };
export const swingTurn = (k, e) => { if (k > 7) return -(SPIN[k]?.(e) || 0); if (k < 2) return 0; const q = 1 - Math.pow(1 - e, 2.4); return k === 2 ? -q * 6.283 : -q * 12.566; };
/* Instanced actors: one draw call per look, each instance with its own pose and dye. A model with a skeleton (userData.rig) keeps a body per person, so that
   everyone walks at their own rhythm; the rest are posed by the four plain numbers of aAnim and aPose. */
/* people are sculpted again more coarsely for the usual distance; from that, and for the dead, a mesh is thinned for shadows and far-off crowds. Those
   keep twice the detail in the face and the hands: they are blown up before the mesh is thinned, and set back afterwards */
const FINE = { 25: 1.28, 26: 1.28, 27: 1.28, 30: 1.28, 33: 1.28, 36: 1.28, 44: 1.2, 37: .63, 38: .63 };
function small(geo, cell) {
  const scale = (g, k) => { const P = g.attributes.position.array, X = g.attributes.aux.array; for (let i = 0, n = P.length / 3; i < n; i++) { const c = FINE[X[i * 4 + 2]]; if (c) { P[i * 3] *= k; P[i * 3 + 1] = c + (P[i * 3 + 1] - c) * k; P[i * 3 + 2] *= k; } } };
  scale(geo, 2.1); const g = lite(geo, cell); scale(geo, 1 / 2.1); if (g !== geo) scale(g, 1 / 2.1); return g;
}
/* the smallest copy, for people more than a stone's throw away. Head, face, ears and hands are kept longest, since they are what one looks at */
const DEAR = { 25: 5, 26: 14, 27: 5, 30: 9, 33: 2.5, 44: 2.5, 42: 2, 43: 2, 37: 2, 38: 2, 31: 1.6, 32: 2, 28: 1.6 };
export const tiny = (geo, n = 1200) => whittle(geo, [n], DEAR)[0];
/* the plain bodies whose shadows everybody shares, and who takes which: a short robe, a long one, a wide hat, a parasol, a balloon */
export const shadeBodies = () => { const bare = o => ({ ...o, hold: null, hat: null, bag: null }), G = [bare(TOWN[1]), bare(TOWN[0]), TOWN[9], TOWN[6], TOWN[5]].map(o => whittle(farFigure(o), [520])[0]); return { G, of: TOWN.map(o => o.hold === 'parasol' ? 3 : o.hold === 'balloon' ? 4 : o.hat === 'cone' || o.hat === 'straw' ? 2 : o.long ? 1 : 0) }; };
/* the three copies stand in for each other too (in the water, say), so that no others need making */
export const shareCopies = (near, mid, small, shades) => { near.forEach((c, i) => { const m = mid[i], s = small[i], g = c.m.geometry; c.lod = [g, c.dress(m.base), c.dress(s.base)]; m.lod = [m.m.geometry, m.m.geometry, m.dress(s.base)]; s.lod = [s.m.geometry, s.m.geometry, s.m.geometry]; c.lit = m.lit = s.lit = true; m.full = 99; }); for (const c of shades) { c.shade = true; c.m.visible = false; c.lod = [c.m.geometry, c.m.geometry, c.m.geometry]; } };
const D = new THREE.Object3D(); let crowdMat, lastT = -1, turnN = 0; const BODIES = new WeakMap(), slim = new WeakMap();
export class Crowd {
  /* set by the island: true where someone could be mirrored in water */
  static wet = null;
  /* set just before put(): who this is, and what they are busy with: { act, e, n } */
  static who = null; static act = null;
  constructor(geo, max, parent) {
    crowdMat ??= surf('crowd'); this.max = max; this.full = max === 1 ? 15 : 12.5; const b = this.b = new THREE.InstancedInterleavedBuffer(new Float32Array(max * 28), 28); b.setUsage(THREE.DynamicDrawUsage); this.v = b.array; this.a = new THREE.InterleavedBufferAttribute(b, 4, 16); this.p = new THREE.InterleavedBufferAttribute(b, 4, 20); this.d = new THREE.InterleavedBufferAttribute(b, 4, 24);
    this.m = new THREE.InstancedMesh(this.dress(geo), crowdMat, 1); this.m.instanceMatrix = new THREE.InterleavedBufferAttribute(b, 16, 0); this.m.frustumCulled = false; this.m.castShadow = this.m.receiveShadow = true; this.m.customDepthMaterial = crowdShade(); this.m.renderOrder = -7; this.m.count = 0; this.m.userData.crowd = this; this.base = geo; this.rig = geo.userData.rig ? geo.userData : null; this.own = []; this.lod = null; parent?.add(this.m);
  }
  dress(geo) { const g = new THREE.BufferGeometry(); for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]); g.setIndex(geo.index); g.boundingSphere = geo.boundingSphere; g.setAttribute('aAnim', this.a); g.setAttribute('aPose', this.p); g.setAttribute('aDye', this.d); return g; }
  swap(geo) { this.back(); this.lod?.forEach(g => g.dispose()); this.m.geometry.dispose(); this.m.geometry = this.dress(geo); this.base = geo; this.rig = geo.userData.rig ? geo.userData : null; this.lod = null; }
  /* a light copy with the same moving parts, for shadows and reflections, and for the crowd itself when far off */
  copies() { if (this.lod) return this.lod; let l; if (this.rig) { l = slim.get(this.base); if (!l && this.rig.copies) slim.set(this.base, l = this.rig.copies(small)); if (!l) { const a = this.rig.mid ? this.rig.mid() : small(this.base, .026), b = small(a, .046); slim.set(this.base, l = [a, b]); } } else l = lods(this.base, true).slice(1); return this.lod = [this.m.geometry, ...l.map(g => g === this.base ? this.m.geometry : this.dress(g))]; }
  light() { if (!this.held) { this.held = this.m.geometry; this.m.geometry = this.copies()[2]; } }
  back() { if (this.held) { this.m.geometry = this.held; this.held = null; } }
  /* somebody drawn by another crowd, here only for their shadow */
  echo(c) { const i = this.n; if (i >= this.max || c.n > c.max || !c.n) return; this.n++; this.v.set(c.v.subarray((c.n - 1) * 28, c.n * 28), i * 28); }
  begin() { this.n = 0; this.near = 1e9; this.wet = !Crowd.wet; CROWDS.add(this); }
  /* the body of whoever is being drawn: named, or the only one here, or whoever stood closest to this spot a moment ago */
  body(x, z) {
    const who = Crowd.who; Crowd.who = null; if (who) { let b = BODIES.get(who); if (!b) BODIES.set(who, b = body()); return b; } const own = this.own; if (this.max === 1) return own[0] ??= body();
    const now = U.uTime.value; let best = null, bd = 1.5; for (const b of own) { if (b.seen === now) continue; const d = Math.abs(b.x - x) + Math.abs(b.z - z); if (d < bd) { bd = d; best = b; } } if (!best) { best = own.find(b => now - b.seen > 1 || now < b.seen); if (best) best.t = -1; else own.push(best = body()); } best.seen = now; return best;
  }
  put(x, y, z, ry, s, phase = 0, stride = 0, swing = 0, flash = 0, lean = 0, o = null) {
    const i = this.n++, act = Crowd.act; Crowd.act = null; if (i >= this.max) { Crowd.who = null; return; } const c0 = U.uCamP.value, dq = (x - c0.x) ** 2 + (y - c0.y) ** 2 + (z - c0.z) ** 2; if (dq < this.near) this.near = dq; const v = this.v, k = i * 28; let pitch = lean, r = 0;
    if (this.rig) {
      const u = this.rig, b = this.b0 = this.body(x, z); r = b.row || 0; if (!r || !owns(r, b)) r = b.row = row(b); const G = GAIT[u.rig] || GAIT.plain, tip = Math.abs(lean) > .95; pitch = tip ? lean : 0;
      /* far off, a pose is worked out every second or third frame, in turn; nobody can tell */
      const now = U.uTime.value, nth = dq > 1600 ? 4 : dq > 720 ? 3 : dq > 260 ? 2 : 1; if (now !== lastT) { lastT = now; turnN++; }
      if (nth > 1 && b.t >= 0 && now - b.t < .1 && now >= b.t && (turnN + r) % nth) kept(r); else {
      P.yaw = o?.yaw || 0; P.pitch = o?.pitch || 0; P.left = o?.left || 0; P.mouth = o?.mouth || 0; P.act = act?.act; P.e = act?.e; P.n = act?.n; P.sit = o?.sit ?? y === SEAT; P.kick = o?.kick; P.slope = o?.slope || 0; P.ground = o?.ground; P.floor = y === SEAT ? STOOL : o?.floor; P.ph = o?.ph; P.v = o?.v; pose(r, b, u.piv, x, y, z, ry, s, U.uTime.value, phase, stride, swing, tip ? 0 : lean, flash, P, u.hold, G, u.right, u.tails); }
      if (y === SEAT) y = STOOL;
    }
    D.position.set(x, y, z); D.rotation.set(pitch, ry, o?.roll || 0, 'YXZ'); D.scale.setScalar(s); D.updateMatrix(); if (!this.wet && Crowd.wet(x, z)) this.wet = true; const e = D.matrix.elements; for (let j = 0; j < 16; j++) v[k + j] = e[j]; v[k + 16] = phase; v[k + 17] = stride; v[k + 18] = swing; v[k + 19] = flash;
    if (o) { v[k + 20] = o.yaw || 0; v[k + 21] = o.pitch || 0; v[k + 22] = o.left || 0; v[k + 23] = o.mouth || 0; const c = o.dye; if (c) { v[k + 24] = c[0]; v[k + 25] = c[1]; v[k + 26] = c[2]; v[k + 27] = 1; } else { v[k + 24] = phase * .1 % 1; v[k + 25] = v[k + 26] = v[k + 27] = 0; } } else for (let j = 20; j < 28; j++) v[k + j] = 0; if (r) v[k + 20] = r;
  }
  end() { Crowd.who = null; this.m.count = Math.min(this.n, this.max); this.m.visible = this.n > 0 && !this.shade; if (this.n && (this.light2 || this.base.index?.count > 9000)) { const d = Math.sqrt(this.near) / (detailK.v * detailK.lens), k = d < this.full || this.max === 1 && d < 60 ? 0 : d < 32 ? 1 : 2, g = k ? this.copies()[k] : this.lod ? this.lod[0] : this.m.geometry; if (this.m.geometry !== g) this.m.geometry = g; } if (this.n) { const b = this.b; b.clearUpdateRanges(); b.addUpdateRange(0, this.m.count * 28); b.needsUpdate = true; } }
}
/* one object for every pose, filled anew each time. inside.js seats its guests by putting them at SEAT; STOOL is how high the cushion really is */
const P = {}, SEAT = -.27, STOOL = .10;

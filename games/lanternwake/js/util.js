import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
export function noise(x, y) {
  const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j;
  const u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g);
  const a = hash(i, j), b = hash(i + 1, j), c = hash(i, j + 1), d = hash(i + 1, j + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

/* Paint a geometry with one vertex colour and place it, ready for merging. */
export function part(geo, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  g.deleteAttribute('uv');
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    new THREE.Vector3(sx, sy, sz));
  g.applyMatrix4(m);
  const c = new THREE.Color(color), n = g.attributes.position.count, arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) arr.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}
export const merge = parts => mergeGeometries(parts, false);

export const G = {
  box: new THREE.BoxGeometry(1, 1, 1),
  cyl: new THREE.CylinderGeometry(.5, .5, 1, 7),
  cone: new THREE.ConeGeometry(.5, 1, 7),
  ball: new THREE.IcosahedronGeometry(.5, 1),
  rock: new THREE.DodecahedronGeometry(.5, 0),
  plane: new THREE.PlaneGeometry(1, 1),
};

/* Japanese hip roof with flared eaves, 1x1 footprint, height 1. */
export function roofGeo() {
  const ring = (w, d, y) => [[-w, y, -d], [w, y, -d], [w, y, d], [-w, y, d]];
  const R = [ring(.66, .66, .02), ring(.46, .46, .2), ring(.26, .08, .72), ring(.24, .02, 1)];
  const p = [];
  for (let k = 0; k < R.length - 1; k++) {
    for (let i = 0; i < 4; i++) {
      const a = R[k][i], b = R[k][(i + 1) % 4], c = R[k + 1][(i + 1) % 4], d = R[k + 1][i];
      p.push(...a, ...c, ...b, ...a, ...d, ...c);
    }
  }
  const t = R[R.length - 1];
  p.push(...t[0], ...t[2], ...t[1], ...t[0], ...t[3], ...t[2]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.computeVertexNormals();
  return g;
}

export function canvasTex(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
export const glowTex = () => canvasTex(64, 64, g => {
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,1)');
  r.addColorStop(.4, 'rgba(255,255,255,.35)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
});
export const emojiTex = (e, ring = '#ffc35c') => canvasTex(96, 96, g => {
  g.fillStyle = 'rgba(30,18,22,.88)'; g.beginPath(); g.arc(48, 48, 42, 0, 7); g.fill();
  g.strokeStyle = ring; g.lineWidth = 5; g.stroke();
  g.font = '46px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(e, 48, 52);
});

/* Instanced meshes, split into map chunks so off-screen ones are culled. */
export class Batcher {
  constructor(chunk = 48) { this.chunk = chunk; this.kinds = {}; this.items = new Map(); }
  kind(name, geo, mat) { this.kinds[name] = { geo, mat }; }
  add(name, x, y, z, sx = 1, sy = sx, sz = sx, ry = 0, color = 0xffffff, rx = 0, rz = 0) {
    const key = `${name}|${Math.floor(x / this.chunk)}|${Math.floor(z / this.chunk)}`;
    let list = this.items.get(key);
    if (!list) this.items.set(key, list = []);
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')),
      new THREE.Vector3(sx, sy, sz));
    const h = { name, m, color, mesh: null, i: list.length };
    list.push(h);
    return h;
  }
  build(parent) {
    const col = new THREE.Color();
    for (const list of this.items.values()) {
      const { geo, mat } = this.kinds[list[0].name];
      const mesh = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach((h, i) => { mesh.setMatrixAt(i, h.m); mesh.setColorAt(i, col.set(h.color)); h.mesh = mesh; });
      mesh.computeBoundingSphere();
      parent.add(mesh);
    }
  }
  static show(h, on) {
    if (!h.mesh) return;
    h.mesh.setMatrixAt(h.i, on ? h.m : ZERO);
    h.mesh.instanceMatrix.needsUpdate = true;
  }
}
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

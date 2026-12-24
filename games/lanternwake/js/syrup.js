/* Hotcakes with a real syrup: a thin viscous film solved on a grid, flowing over the stack, round the butter, down the sides and into the plate.
   Shading is in two passes. The first multiplies by how much light the amber lets through at that depth, the second adds reflections and glow. */
import * as THREE from 'three';
import { U } from './gfx.js';
import { MB, L, C, tint, mixc, noise, clamp, smooth } from './mb.js';

const n = 96, SPAN = .30, CELL = SPAN / n, TOP = .0795, PLATE = .0145;
const rim = a => .0815 * (1 + .018 * Math.sin(a * 3 + 1) + .012 * Math.sin(a * 5 + 2));
export const stackTop = TOP;
/* the ground the syrup runs over */
const T = new Float32Array(n * n), MOB = new Float32Array(n * n), NX = new Float32Array(n * n * 3), STEEP = new Float32Array(n * n);
for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
  const x = (i + .5) * CELL - SPAN / 2, z = (j + .5) * CELL - SPAN / 2, r = Math.hypot(x, z), a = Math.atan2(z, x), R = rim(a), side = smooth(R - .0045, R + .0055, r), dome = -.0035 * smooth(.35, 1, r / R), plate = PLATE + smooth(.088, .128, r) * .0105 + smooth(.128, .134, r) * .02;
  const bx = Math.max(Math.abs(x - .004) - .009, 0), bz = Math.max(Math.abs(z + .003) - .009, 0), but = smooth(.009, .0045, Math.hypot(bx, bz)) * .0085;
  T[j * n + i] = (TOP + dome + (noise(x * 160, z * 160) - .5) * .0011 + but) * (1 - side) + plate * side; MOB[j * n + i] = .35 + 1.5 * noise(x * 95 + 7, z * 95) ** 1.5;
}
for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const h = (a, b) => T[clamp(b, 0, n - 1) * n + clamp(a, 0, n - 1)], x = h(i - 1, j) - h(i + 1, j), z = h(i, j - 1) - h(i, j + 1), y = 2 * CELL, l = Math.hypot(x, y, z), k = (j * n + i) * 3; NX[k] = x / l; NX[k + 1] = y / l; NX[k + 2] = z / l; STEEP[j * n + i] = smooth(.75, .3, y / l); }

const VS = 'attribute float h; varying float vH; varying vec3 vN,vP; void main(){ vH=h; vec4 p=modelMatrix*vec4(position,1.); vP=p.xyz; vN=normalize(mat3(modelMatrix)*normal); gl_Position=projectionMatrix*viewMatrix*p; }';
const base = { transparent: true, depthWrite: false, vertexShader: VS, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 };
const soak = new THREE.ShaderMaterial({ ...base, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, uniforms: {}, fragmentShader: 'varying float vH; varying vec3 vN,vP; void main(){ vec3 V=normalize(cameraPosition-vP); float path=max(vH-.00025,0.)/max(.35,abs(dot(normalize(vN),V))); gl_FragColor=vec4(exp(-path*vec3(58.,185.,620.)),1.); }' });
const shine = new THREE.ShaderMaterial({ ...base, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, uniforms: { uLFA: U.uLFA, uSize: U.uSize },
  fragmentShader: /* glsl */`uniform sampler2D uLFA; uniform float uSize; varying float vH; varying vec3 vN,vP;
  float box(vec2 p,vec2 b){ vec2 d=abs(p)-b; return smoothstep(.035,-.02,max(d.x,d.y)); }
  void main(){ float a=smoothstep(.00025,.0011,vH); if(a<.004) discard; vec3 N=normalize(vN),V=normalize(cameraPosition-vP),R=reflect(-V,N); vec3 E=min(texture2D(uLFA,vP.xz/uSize+.5).rgb,vec3(3.));
    float F=.04+.96*pow(1.-max(dot(N,V),0.),5.); vec3 env=mix(vec3(.02,.018,.016),vec3(.22,.12,.05),smoothstep(-.1,.9,R.y));
    /* paper windows and a hanging lantern, reflected */
    if(R.y>.02){ vec2 q=R.xz/R.y; for(int i=0;i<3;i++){ vec2 c=q-vec2(float(i)*1.5-1.5,-.85); float m=box(c,vec2(.36,.27)); m*=smoothstep(.02,.05,abs(fract(c.x*3.8)-.5)*.26+.02)*smoothstep(.01,.05,abs(c.y)); env+=vec3(1.5,1.0,.55)*m; } env+=vec3(9.,5.4,2.2)*smoothstep(.17,.10,length((q-vec2(.42,.55))*vec2(1.,.8))); env+=vec3(5.,3.,1.4)*smoothstep(.10,.05,length(q-vec2(-.9,.5))); }
    vec3 glow=vec3(.60,.20,.022)*(1.-exp(-vH*260.))*(.16+.42*dot(E,vec3(.33)))*(.55+.6*pow(1.-max(dot(N,V),0.),2.));
    gl_FragColor=vec4((env*(F*1.5+.035)*(1.+dot(E,vec3(.3)))+glow)*a,1.); }` });

export class Syrup {
  constructor() {
    this.h = new Float32Array(n * n); this.b = new Float32Array(n * n); this.vol = 0; this.live = 0;
    const g = this.geo = new THREE.BufferGeometry(), ix = []; for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) { const a = j * n + i; ix.push(a, a + n, a + 1, a + 1, a + n, a + n + 1); }
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * n * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * n * 3).map((_, i) => i % 3 === 1 ? 1 : 0), 3)); g.setAttribute('h', new THREE.BufferAttribute(new Float32Array(n * n), 1)); g.setIndex(ix); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, .05, 0), .25); this.skin();
  }
  reset() { this.h.fill(0); this.vol = this.live = 0; this.skin(); }
  /* x, z on the stack in metres, amount in seconds of pouring */
  pour(x, z, s) { const ci = (x + SPAN / 2) / CELL, cj = (z + SPAN / 2) / CELL; let w = 0; const c = []; for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) { const a = Math.round(ci) + i, b = Math.round(cj) + j, d = Math.hypot(a - ci, b - cj); if (d < 2.6 && a > 0 && b > 0 && a < n - 1 && b < n - 1) { const k = 1 - d / 2.6; w += k; c.push([b * n + a, k]); } } for (const [k, v] of c) this.h[k] += v / w * 3.4 * s; this.vol += s; this.live = 4; }
  step(k = 3) {
    if (this.live <= 0) return; const { h, b } = this;
    for (let q = 0; q < k; q++) { b.set(h); for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) { const a = j * n + i, v = h[a]; const st = STEEP[a]; if (v < .00055 + .0005 * (1.8 - MOB[a]) + st * .0009) continue; const s0 = T[a] + v, m = MOB[a] * 14000 * v * v, cap = v * (.062 - st * .040); for (const d of [1, -1, n, -n]) { const s = s0 - T[a + d] - h[a + d]; if (s > 0) { const f = Math.min(m * s, cap, s * .2); b[a] -= f; b[a + d] += f; } } } h.set(b); }
    this.live -= k / 180;
  }
  skin() {
    const { h } = this, P = this.geo.attributes.position, N = this.geo.attributes.normal, A = this.geo.attributes.h, s = this.b; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * n + i; s[a] = i && j && i < n - 1 && j < n - 1 ? h[a] * .36 + (h[a - 1] + h[a + 1] + h[a - n] + h[a + n]) * .11 + (h[a - n - 1] + h[a - n + 1] + h[a + n - 1] + h[a + n + 1]) * .05 : 0; }
    for (let a = 0; a < n * n; a++) { const i = a % n, j = a / n | 0; P.array[a * 3] = (i + .5) * CELL - SPAN / 2 + NX[a * 3] * s[a]; P.array[a * 3 + 1] = T[a] + NX[a * 3 + 1] * s[a]; P.array[a * 3 + 2] = (j + .5) * CELL - SPAN / 2 + NX[a * 3 + 2] * s[a]; A.array[a] = s[a]; }
    for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) { const a = (j * n + i) * 3, l = a - 3, r = a + 3, u = a - n * 3, d = a + n * 3, p = P.array, ax = p[r] - p[l], ay = p[r + 1] - p[l + 1], az = p[r + 2] - p[l + 2], bx = p[d] - p[u], by = p[d + 1] - p[u + 1], bz = p[d + 2] - p[u + 2], x = by * az - bz * ay, y = bz * ax - bx * az, z = bx * ay - by * ax, q = Math.hypot(x, y, z) || 1; N.array[a] = x / q; N.array[a + 1] = y / q; N.array[a + 2] = z / q; }
    P.needsUpdate = N.needsUpdate = A.needsUpdate = true;
  }
  /* what is on the plate that should not be: over-poured syrup */
  meshes() { const g = new THREE.Group(); [soak, shine].forEach((m, i) => { const o = new THREE.Mesh(this.geo, m); o.renderOrder = 4 + i; g.add(o); }); return g; }
}
let poured; export const finished = () => (poured ??= (() => { const s = new Syrup(); for (let i = 0; i < 260; i++) { if (i < 130) s.pour(Math.cos(i * .11) * .034 * (i / 130), Math.sin(i * .11) * .034, 1 / 60); s.live = 4; s.step(3); } s.skin(); return s; })()).meshes();

/* falling thread of syrup, from spout to surface */
export function thread() { const s = 14, g = new THREE.CylinderGeometry(1, 1, 1, 12, s, true); g.setAttribute('h', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count).fill(.0042), 1)); const o = new THREE.Group(); for (const [i, m] of [soak, shine].entries()) { const q = new THREE.Mesh(g, m); q.renderOrder = 6 + i; q.frustumCulled = false; o.add(q); } o.set = (a, b, r, t) => { const p = g.attributes.position; for (let j = 0; j <= s; j++) for (let i = 0; i <= 12; i++) { const k = j * 13 + i, v = j / s, c = i / 12 * 6.2832, R = r * (1.5 - v * .9 + (v > .9 ? (v - .9) * 9 : 0)), wob = Math.sin(t * 9 + v * 7) * .0012 * v; p.setXYZ(k, a.x + (b.x - a.x) * v * v + Math.cos(c) * R + wob, a.y + (b.y - a.y) * v, a.z + (b.z - a.z) * v * v + Math.sin(c) * R); } p.needsUpdate = true; }; return o; }

/* a hotcake. The shader (part 21) reads uv as centimetres across the cake and adds the crust, bubbles and crumb */
export function cakeGeo(o = {}) {
  const m = new MB(3), r = o.r || .0815, h = o.h || .0215, seg = 56, face = C(o.top || 0xc87a2c), under = C(o.bot || 0xc87a2c), crumb = C(o.side || 0xf4dca0), k = o.wet ? 20 : 21, prof = [];
  for (let i = 0; i <= 9; i++) prof.push([r * (.86 * i / 9), h + (i / 9 > .8 ? 0 : 0) + .0012 * (1 - (i / 9) ** 2), 0]); for (let i = 1; i <= 12; i++) { const a = i / 12 * Math.PI; prof.push([r * .86 + Math.sin(a) * r * .14, h / 2 + Math.cos(a) * h / 2, Math.sin(a)]); } for (let i = 1; i <= 4; i++) prof.push([r * .86 * (1 - i / 4), 0, 2]);
  const id = m.p.length / 3; prof.forEach(([R, y, s], q) => { for (let i = 0; i <= seg; i++) { const a = i / seg * 6.28318, w = 1 + (.018 * Math.sin(a * 3 + 1 + (o.seed || 0)) + .012 * Math.sin(a * 5 + 2)) * smooth(.3, .8, R / r), x = Math.cos(a) * R * w, z = Math.sin(a) * R * w, p0 = prof[Math.max(0, q - 1)], p1 = prof[Math.min(prof.length - 1, q + 1)]; let nr = p0[1] - p1[1], ny = p1[0] - p0[0]; const l = Math.hypot(nr, ny) || 1; nr /= l; ny /= l; const up = s === 2 ? 0 : 1 - s, t = s === 2 ? 1 : s, bot = y < h / 2; let c = mixc(bot ? under : face, crumb, s === 2 ? 0 : smooth(.35, .85, t)); if (s < 2) c = tint(c, 1 - .18 * smooth(.8, .97, R / r) * (1 - t)); void up; m.vert(x, y, z, Math.cos(a) * nr, ny, Math.sin(a) * nr, s > 0 && s < 2 ? a * r * 100 + 40 : x * 100, s > 0 && s < 2 ? y * 100 + 40 : z * 100, c, L.plain, 0, k, .92 - .25 * smooth(.6, 0, y / h) * (s < 2 ? s : 1)); } });
  for (let q = 0; q < prof.length - 1; q++) for (let i = 0; i < seg; i++) { const a = id + q * (seg + 1) + i, b = a + seg + 1; m.ix.push(a, a + 1, b, a + 1, b + 1, b); } return m.geo();
}

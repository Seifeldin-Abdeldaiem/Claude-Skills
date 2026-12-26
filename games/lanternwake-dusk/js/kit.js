/* The drawing kit. Every surface carries two chosen colours, one for light and one for shade, and the edge between them wanders like a brush. */
import * as THREE from 'three';
export const { sin, cos, PI, abs, min, max, hypot, sqrt, pow, floor } = Math;
export const clamp = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t, ss = (a, b, v) => { v = clamp((v - a) / (b - a)); return v * v * (3 - 2 * v); };
export const rng = s => () => (s = (s * 16807) % 2147483647) / 2147483647;
const NZ = new Uint8Array(256 * 256); { const r = rng(9173); for (let i = 0; i < 65536; i++) NZ[i] = r() * 256; }
export const nz = (x, y) => { const i = floor(x), j = floor(y); let f = x - i, g = y - j; f = f * f * (3 - 2 * f); g = g * g * (3 - 2 * g); const q = (a, b) => NZ[(b & 255) * 256 + (a & 255)] / 255; return lerp(lerp(q(i, j), q(i + 1, j), f), lerp(q(i, j + 1), q(i + 1, j + 1), f), g); };
export const hex = h => { const n = parseInt(h.slice(1), 16); return [(n >> 16) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };
export const pair = (l, s) => [hex(l), hex(s)], mixp = (a, b, t) => [0, 1].map(k => [0, 1, 2].map(i => lerp(a[k][i], b[k][i], t))), tone = (p, k) => p.map(c => c.map(v => v * k));

export const PAL = {
  grass: pair('#a69f45', '#33524f'), straw: pair('#cda650', '#535b4c'), deep: pair('#748d49', '#213f49'), path: pair('#e0b483', '#7c5b6b'), earth: pair('#ab7756', '#523c53'),
  plaster: pair('#f8e2bb', '#8f7788'), wood: pair('#b26d4c', '#4e3447'), dark: pair('#7d4a42', '#33253c'), thatch: pair('#e2b26c', '#6d525c'), thatch2: pair('#c58f58', '#553f54'), moss: pair('#99a24b', '#455c50'),
  stone: pair('#d2bfa8', '#655f7c'), leafA: pair('#f59a4d', '#8d3f50'), leafB: pair('#fdc067', '#a9544d'), leafC: pair('#dc6640', '#6b2f4a'), bark: pair('#a8705c', '#3f2c44'),
  cloak: pair('#5673a6', '#2a315c'), trim: pair('#f1c46d', '#94634f'), hat: pair('#f6d795', '#94705f'), scarf: pair('#f4573a', '#942a43'), skin: pair('#f9c69c', '#b06f7c'), hair: pair('#7a4a40', '#2c2039'), boot: pair('#9d6044', '#46303f'), cloth: pair('#6a4a63', '#312747'),
  cream: pair('#fff0cf', '#a98e95'), lily: pair('#ff5b3d', '#a92b45'), plume: pair('#ffe9c0', '#b48b8c'), dog: pair('#b56a42', '#56303c'), tan: pair('#e9ab72', '#8f5a58'), ink: pair('#2a1f30', '#1c1628'),
};

/* ---- light and sky, shared by everything ---- */
export const SUN = new THREE.Vector3(-.30, .155, -.94).normalize(), NL = 6;
export const U = {
  uTime: { value: 0 }, uSun: { value: SUN }, uSh: { value: null }, uSM: { value: new THREE.Matrix4() }, uNz: { value: null }, uCam: { value: new THREE.Vector3() }, uHero: { value: new THREE.Vector3() },
  uP: { value: Array.from({ length: NL }, () => new THREE.Vector4()) }, uPc: { value: Array.from({ length: NL }, () => new THREE.Vector3()) },
};
{ const t = new THREE.DataTexture(NZ, 256, 256, THREE.RedFormat, THREE.UnsignedByteType); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; U.uNz.value = t; }
export const GL = /* glsl */`
uniform sampler2D uNz; uniform float uTime; uniform vec3 uSun,uCam,uHero;
float vt(vec2 p){ vec2 i=floor(p),f=p-i; return texture2D(uNz,(i+f*f*(3.-2.*f)+.5)/256.).r; }
float fbm(vec2 p){ return vt(p)*.55+vt(p*2.1+17.)*.28+vt(p*4.3+41.)*.17; }
vec3 skyBase(vec3 d){ float s=max(dot(normalize(vec3(d.x,0.,d.z)),normalize(vec3(uSun.x,0.,uSun.z))),0.),h=max(d.y,0.); s=pow(s,2.2);
  vec3 hor=mix(vec3(.80,.56,.60),vec3(1.,.80,.52),s),low=mix(vec3(.60,.46,.62),vec3(.98,.60,.46),s),mid=mix(vec3(.36,.37,.60),vec3(.62,.44,.60),s*.9),top=vec3(.155,.215,.40);
  vec3 c=mix(hor,low,smoothstep(.0,.13,h)); c=mix(c,mid,smoothstep(.08,.34,h)); return mix(c,top,smoothstep(.24,.80,h)); }
float gust(vec2 p){ float a=dot(p,vec2(.16,.10))-uTime*.85+sin(dot(p,vec2(-.07,.13))+uTime*.07)*1.2; return smoothstep(.35,1.,sin(a)*.5+.5); }`;

const VERT = /* glsl */`${GL}
attribute vec3 cl,cs; attribute vec4 fx; varying vec3 vL,vS,vN,vW; varying vec4 vF; varying vec2 vU; varying vec3 vR;
#ifdef INST
attribute vec3 icl,ics;
#endif
void main(){ mat4 M=modelMatrix; vF=fx; vU=uv; vL=cl; vS=cs;
#ifdef USE_INSTANCING
  M=modelMatrix*instanceMatrix;
#endif
  vec4 w=M*vec4(position,1.); vec3 root=(M*vec4(0.,0.,0.,1.)).xyz; vR=root;
#ifdef INST
  /* cl.r: how far up the blade. The foot takes the colour of the ground it grows from */
  float t=cl.r; vL=mix(icl,mix(icl,vec3(.95,.80,.44),.30),t*t); vS=mix(ics*.92,mix(ics,vec3(.42,.52,.46),.35),t); vF.y=0.;
  vec2 hd=w.xz-uHero.xz; float pr=smoothstep(.62,.10,length(hd))*fx.x; w.xz+=normalize(hd+1e-3)*pr*.24; w.y-=pr*.16; float nc=smoothstep(1.0,3.6,distance(root,uCam)); w.xyz=mix(root,w.xyz,vec3(mix(.4,1.,nc),mix(.16,1.,nc),mix(.4,1.,nc)));
#endif
  float g=gust(w.xz); float k=fx.x; w.xz+=k*(vec2(.16,.10)*g+vec2(sin(uTime*1.6+w.x*1.7+w.z),cos(uTime*1.3+w.z*1.9))*.035*(.6+g)); w.x+=k*sin(uTime*7.+w.x*9.+w.z*5.)*.012*g; w.y-=k*g*.03;
  vW=w.xyz; vN=normalize(mat3(M)*normal); gl_Position=projectionMatrix*viewMatrix*w; }`;
const LEAFCUT = /* glsl */`
#ifdef LEAF
  if(texture2D(uLeaf,vU).a<.5) discard;
#endif`;
const FRAG = /* glsl */`precision highp float; precision highp sampler2DShadow; ${GL}
varying vec3 vL,vS,vN,vW,vR; varying vec4 vF; varying vec2 vU; uniform sampler2DShadow uSh; uniform mat4 uSM; uniform vec4 uP[${NL}]; uniform vec3 uPc[${NL}];
#ifdef LEAF
uniform sampler2D uLeaf;
#endif
float shade(vec3 p){ vec4 c=uSM*vec4(p,1.); vec3 q=c.xyz; if(q.x<.002||q.y<.002||q.x>.998||q.y>.998||q.z>1.) return 1.; q.z-=.0022; float s=0.; const float e=1./2048.; s+=texture(uSh,q); s+=texture(uSh,q+vec3(e*1.4,e*.5,0.)); s+=texture(uSh,q+vec3(-e*1.4,-e*.5,0.)); s+=texture(uSh,q+vec3(-e*.5,e*1.4,0.)); s+=texture(uSh,q+vec3(e*.5,-e*1.4,0.)); return s*.2; }
void main(){ ${LEAFCUT}
  float cd=distance(vW,uCam); if(cd<1.7&&fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584))))>smoothstep(.9,1.7,cd)) discard;
  vec3 N=normalize(vN),V=normalize(uCam-vW);
#ifdef TWO
  if(!gl_FrontFacing) N=-N;
#endif
  vec2 bp=abs(N.y)>.6?vW.xz:abs(N.x)>abs(N.z)?vW.zy:vW.xy; float b1=vt(bp*2.6+vF.w*31.),b2=vt(bp*vec2(9.,5.)+vF.w*17.),br=b1*.6+b2*.4-.5;
  vec3 sp=vW;
#ifdef INST
  sp=vR+vec3(0.,.12+.55*vL.r*0.,0.); 
#endif
  sp+=N*.03; sp.xz+=(vec2(vt(vW.xz*3.1+5.),vt(vW.xz*3.1+55.))-.5)*.16;
  float nl=dot(N,uSun),sh=1.;
#ifdef GROUND
  nl+=.10;
#endif
#ifndef FLAT
  sh=shade(sp);
#endif
 float t=smoothstep(-.07,.07,nl-.10+br*.42)*smoothstep(.36,.64,sh+br*.30);
#ifdef INST
  t=smoothstep(.36,.64,sh+br*.30)*.96;
#endif
  vec3 shd=vS*(.86+.26*N.y)+vec3(.10,.03,-.02)*max(-N.y,0.); shd*=1.+br*.13; vec3 lit=vL*(1.+br*.12); lit=mix(lit,lit*vec3(1.10,1.03,.92)+vec3(.05,.03,0.),smoothstep(-.02,.10,nl-.66+br*.5));
  vec3 c=mix(shd,lit,t); float f0=1.;
  /* the last sun catches the edges of whatever stands in front of it */
  float back=pow(max(dot(-V,uSun),0.),2.5),rim=pow(1.-max(dot(N,V),0.),2.6); c+=max(1.-c,0.)*vec3(1.,.62,.34)*(vF.z*back*(.12+.75*rim)*smoothstep(.3,.7,sh));
  /* lanterns: a warm pool in two steps, with soft falloff between */
  for(int i=0;i<${NL};i++){ float R=uP[i].w; if(R<=0.) continue; vec3 l=uP[i].xyz-vW; float d=length(l); if(d>R) continue; float a=1.-d/R; a*=a;
#ifdef INST
    float w=.75;
#else
    float w=clamp(dot(N,l/d)*.75+.35,0.,1.);
#endif
    float e=a*w*1.6+br*.10*a; float q=e*.55+.26*smoothstep(.16,.24,e)+.30*smoothstep(.52,.62,e); vec3 body=mix(vL,vS,.12); c+=max(vec3(1.)-c*vec3(.92,1.,1.05),0.)*body*uPc[i]*q*(1.-t*.55); }
#ifdef FLAT
  c=vL*(1.+br*.05); f0=0.;
#endif
  c=mix(c,vL*vF.y,step(.01,vF.y));
  float d=distance(vW,uCam); vec3 vd=normalize(vW-uCam); vec3 fg=skyBase(normalize(vec3(vd.x,.035,vd.z))); float f=1.-exp(-max(d-7.,0.)*.0105); f=max(f,smoothstep(-1.5,-13.,vW.y)*.85*smoothstep(12.,40.,d)); c=mix(c,fg,f0*(f*step(vF.y,.01)*.92+f*.4*step(.01,vF.y)));
  gl_FragColor=vec4(c,1.); }`;
let leafTex = null; const mats = {};
export function mat(o = {}) {
  const k = JSON.stringify(o); if (mats[k]) return mats[k]; const defines = {}; if (o.inst) defines.INST = 1; if (o.leaf) defines.LEAF = 1; if (o.two) defines.TWO = 1; if (o.flat) defines.FLAT = 1; if (o.ground) defines.GROUND = 1; const uniforms = { ...U, uLeaf: { value: leafTex ??= leaves() } }, side = o.two || o.leaf || o.inst ? THREE.DoubleSide : THREE.FrontSide;
  const m = new THREE.ShaderMaterial({ defines, uniforms, vertexShader: VERT, fragmentShader: FRAG, side }); m.userData.dm = new THREE.ShaderMaterial({ defines, uniforms, vertexShader: VERT, fragmentShader: `precision highp float; varying vec2 vU; uniform sampler2D uLeaf; void main(){ ${LEAFCUT}\n gl_FragColor=vec4(1.); }`, side: THREE.DoubleSide, colorWrite: false }); return mats[k] = m;
}
/* one brushful of leaves */
function leaves() {
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d'), r = rng(77); g.fillStyle = '#fff'; g.translate(S / 2, S / 2);
  for (let i = 0; i < 26; i++) { const a = r() * 6.283, d = sqrt(r()) * 88, l = 20 + r() * 20; g.save(); g.rotate(a); g.translate(d, 0); g.rotate((r() - .5) * 1.8); g.beginPath(); g.moveTo(-l * .6, 0); g.quadraticCurveTo(0, -l * .52, l * .75, 0); g.quadraticCurveTo(0, l * .52, -l * .6, 0); g.fill(); g.restore(); }
  const t = new THREE.CanvasTexture(c); t.anisotropy = 4; return t;
}

/* ---- building surfaces by hand ---- */
export class Pen {
  constructor() { this.p = []; this.n = []; this.l = []; this.s = []; this.f = []; this.u = []; this.i = []; this.m = new THREE.Matrix4(); this.st = []; this.fx = [0, 0, 1, 0]; this.v = new THREE.Vector3(); }
  at(x, y, z, ry = 0, rx = 0, rz = 0, s = 1) { this.st.push(this.m.clone()); this.m.multiply(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(s, s, s))); return this; }
  out() { this.m = this.st.pop(); return this; }
  vert(q, n, c, uv, f = this.fx) { const v = this.v; v.set(q[0], q[1], q[2]).applyMatrix4(this.m); this.p.push(v.x, v.y, v.z); v.set(n[0], n[1], n[2]).transformDirection(this.m); this.n.push(v.x, v.y, v.z); this.l.push(...c[0]); this.s.push(...c[1]); this.f.push(...f); this.u.push(uv ? uv[0] : 0, uv ? uv[1] : 0); return this.p.length / 3 - 1; }
  /* any surface that two numbers can describe. fn(u, v) gives a point, col(u, v) its pair of colours */
  sheet(nu, nv, fn, col, o = {}) {
    const c = typeof col === 'function' ? col : () => col, e = 1e-3, b = this.p.length / 3, sg = o.flip ? -1 : 1;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const u = i / nu, v = j / nv, q = fn(u, v), a = fn(u > .5 ? u - e : u + e, v), d = fn(u, v > .5 ? v - e : v + e), su = u > .5 ? -1 : 1, sv = v > .5 ? -1 : 1, x = [(a[0] - q[0]) * su, (a[1] - q[1]) * su, (a[2] - q[2]) * su], y = [(d[0] - q[0]) * sv, (d[1] - q[1]) * sv, (d[2] - q[2]) * sv]; let n = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]]; const l = hypot(...n); n = l < 1e-12 ? (o.pole || [0, 1, 0]) : n.map(t => t / l * sg); if (o.nor) n = o.nor(q, n); this.vert(q, n, c(u, v), [u, v], o.fx ? o.fx(u, v) : this.fx); }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const k = b + j * (nu + 1) + i, w = nu + 1; if (o.flip) this.i.push(k, k + w, k + 1, k + 1, k + w, k + w + 1); else this.i.push(k, k + 1, k + w, k + 1, k + w + 1, k + w); } return this;
  }
  /* a limb: a path of points [x, y, z, r], rounded through them */
  tube(P, col, o = {}) {
    const C = new THREE.CatmullRomCurve3(P.map(q => new THREE.Vector3(q[0], q[1], q[2]))), nv = o.nv || max(4, P.length * 4), nu = o.nu || 9, F = C.computeFrenetFrames(nv, false), A = []; for (let i = 0; i <= nv; i++) A.push(C.getPoint(i / nv));
    const R = v => { const k = v * (P.length - 1), i = min(P.length - 2, floor(k)); return lerp(P[i][3], P[i + 1][3], ss(0, 1, k - i)); }, c = typeof col === 'function' ? col : () => col, b = this.p.length / 3;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const v = j / nv, a = i / nu * 6.28318 + (o.twist || 0) * v, B = F.binormals[j], N = F.normals[j], r = R(v) * (o.rough ? 1 + (nz(i % nu * 1.7 + 3, v * 9 + P[0][0]) - .5) * o.rough : 1) * (o.flute ? 1 + o.flute * sin(a * 4 + v * 3) : 1), x = cos(a), y = sin(a), n = [N.x * x + B.x * y, N.y * x + B.y * y, N.z * x + B.z * y]; this.vert([A[j].x + n[0] * r, A[j].y + n[1] * r, A[j].z + n[2] * r], n, c(i / nu, v), [i / nu, v], o.fx ? o.fx(i / nu, v) : this.fx); }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const k = b + j * (nu + 1) + i, w = nu + 1; this.i.push(k, k + 1, k + w, k + 1, k + w + 1, k + w); }
    if (o.cap !== false) for (const e of [0, nv]) { const t = C.getTangent(e / nv).multiplyScalar(e ? 1 : -1), q = this.vert([A[e].x, A[e].y, A[e].z], [t.x, t.y, t.z], o.end || c(0, e / nv)), r = []; for (let i = 0; i <= nu; i++) { const s = (b + e * (nu + 1) + i) * 3; this.p.push(this.p[s], this.p[s + 1], this.p[s + 2]); const w = this.v.set(t.x, t.y, t.z).transformDirection(this.m); this.n.push(w.x, w.y, w.z); const cc = o.end || c(0, e / nv); this.l.push(...cc[0]); this.s.push(...cc[1]); this.f.push(...this.fx); this.u.push(0, 0); r.push(this.p.length / 3 - 1); } for (let i = 0; i < nu; i++) e ? this.i.push(q, r[i], r[i + 1]) : this.i.push(q, r[i + 1], r[i]); }
    return this;
  }
  /* a hand-cut block: corners a little off, edges planed */
  block(w, h, d, col, j = .012, bev = .014) {
    const R = this.R ??= rng(4242), q = []; for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) q.push([x * w / 2 + (R() - .5) * j * 2, y * h / 2 + (R() - .5) * j * 2, z * d / 2 + (R() - .5) * j * 2]); const id = (x, y, z) => (x > 0 ? 4 : 0) + (y > 0 ? 2 : 0) + (z > 0 ? 1 : 0), F = [[[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]], [[0, 1, 0], [0, 0, 1], [1, 0, 0]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]], [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [0, 1, 0], [1, 0, 0]]], c0 = tone(col, .93 + R() * .14), hi = [c0[0].map(v => min(1, v * 1.16)), c0[1].map(v => v * 1.18)], at = {};
    bev = min(bev, w * .2, h * .2, d * .2); for (const [n, a, b] of F) { const r = []; for (const [s, t] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const k = [0, 1, 2].map(i => n[i] + a[i] * s + b[i] * t), c = q[id(...k)], v = c.map((e, i) => e - (a[i] * s + b[i] * t) * bev); r.push(this.vert(v, n, c0)); at[n.join() + '|' + k.join()] = v; } this.i.push(r[0], r[1], r[2], r[0], r[2], r[3]); }
    for (let i = 0; i < 6; i++) for (let k = i + 1; k < 6; k++) { const a = F[i][0], b = F[k][0]; if (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) continue; const e = [0, 1, 2].map(t => a[t] || b[t] ? 0 : 1), n = a.map((t, y) => (t + b[y]) * .7071), pts = [[a, -1], [b, -1], [b, 1], [a, 1]].map(([f, s]) => at[f.join() + '|' + [0, 1, 2].map(t => a[t] + b[t] + e[t] * s).join()]), x = pts[1].map((t, y) => t - pts[0][y]), y = pts[2].map((t, z) => t - pts[0][z]), cr = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]], up = cr[0] * n[0] + cr[1] * n[1] + cr[2] * n[2] > 0, r = pts.map(p => this.vert(p, n, hi)); up ? this.i.push(r[0], r[1], r[2], r[0], r[2], r[3]) : this.i.push(r[0], r[2], r[1], r[0], r[3], r[2]); }
    return this;
  }
  /* a stone: facets, not a ball. moss settles on top */
  rock(x, y, z, s, seed, c = PAL.stone, moss = 0) {
    const g = new THREE.IcosahedronGeometry(1, max(...s) > .35 ? 6 : max(...s) > .1 ? 3 : 1).attributes.position, R = rng(seed * 971 + 7), cuts = Array.from({ length: 10 }, () => [new THREE.Vector3(R() - .5, R() * .9 - .35, R() - .5).normalize(), .46 + R() * .34]), v = new THREE.Vector3(), Q = []; for (let i = 0; i < g.count; i++) { v.fromBufferAttribute(g, i); for (let k = 0; k < 2; k++) for (const [n, d] of cuts) { const e = v.dot(n) - d; if (e > 0) v.addScaledVector(n, -e); } Q.push([x + v.x * s[0] * 1.3, y + v.y * s[1] * 1.3, z + v.z * s[2] * 1.3]); }
    const S = new Map(), key = q => q.map(t => (t * 2e3) | 0).join(), nn = []; for (let i = 0; i < Q.length; i += 3) { const [a, b, d] = [Q[i], Q[i + 1], Q[i + 2]], e = b.map((t, k) => t - a[k]), f = d.map((t, k) => t - a[k]), n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]]; for (const q of [a, b, d]) { const k = key(q), w = S.get(k) || [0, 0, 0]; w[0] += n[0]; w[1] += n[1]; w[2] += n[2]; S.set(k, w); } } const N = q => { const w = S.get(key(q)), l = hypot(...w) || 1; return w.map(t => t / l); };
    for (let i = 0; i < Q.length; i += 3) { const [a, b, d] = [Q[i], Q[i + 1], Q[i + 2]], e = b.map((t, k) => t - a[k]), f = d.map((t, k) => t - a[k]); let n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]]; const l = hypot(...n) || 1; n = n.map(t => t / l); const col = mixp(c, PAL.moss, moss * ss(.45, .8, n[1] + (nz(a[0] * 3, a[2] * 3) - .5) * .5)); this.i.push(this.vert(a, N(a), col), this.vert(b, N(b), col), this.vert(d, N(d), col)); } return this;
  }
  geo() { const g = new THREE.BufferGeometry(), a = (n, d, k) => g.setAttribute(n, new THREE.Float32BufferAttribute(d, k)); a('position', this.p, 3); a('normal', this.n, 3); a('cl', this.l, 3); a('cs', this.s, 3); a('fx', this.f, 4); a('uv', this.u, 2); g.setIndex(this.i); return g; }
  mesh(o) { const m = new THREE.Mesh(this.geo(), mat(o)); m.userData.cast = !(o && o.nocast); return m; }
}

/* ---- carving: a shape is a distance, and the skin is drawn where it is nought ---- */
export const smin = (a, b, k) => { const h = clamp(.5 + .5 * (b - a) / k); return lerp(b, a, h) - k * h * (1 - h); }, smax = (a, b, k) => -smin(-a, -b, k);
export const ell = (x, y, z, a, b, c) => { const k = hypot(x / a, y / b, z / c), q = hypot(x / a / a, y / b / b, z / c / c); return q < 1e-9 ? -min(a, b, c) : k * (k - 1) / q; };
export const cap = (x, y, z, A, B, r0, r1) => { const u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], w = [x - A[0], y - A[1], z - A[2]], h = clamp((u[0] * w[0] + u[1] * w[1] + u[2] * w[2]) / (u[0] ** 2 + u[1] ** 2 + u[2] ** 2)); return hypot(w[0] - u[0] * h, w[1] - u[1] * h, w[2] - u[2] * h) - lerp(r0, r1, h); };
export function carve(pen, f, lo, hi, step, col) {
  const n = lo.map((l, k) => Math.ceil((hi[k] - l) / step) + 1), [X, Y] = n, at = (i, j, k) => i + X * (j + Y * k), D = new Float32Array(X * Y * n[2]), id = new Int32Array(D.length).fill(-1), P = (i, j, k) => [lo[0] + i * step, lo[1] + j * step, lo[2] + k * step]; for (let k = 0; k < n[2]; k++) for (let j = 0; j < Y; j++) for (let i = 0; i < X; i++) D[at(i, j, k)] = f(...P(i, j, k));
  const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]], c = typeof col === 'function' ? col : () => col, h = step * .6;
  for (let k = 0; k < n[2] - 1; k++) for (let j = 0; j < Y - 1; j++) for (let i = 0; i < X - 1; i++) { const d = []; let m = 0; for (let q = 0; q < 8; q++) { d[q] = D[at(i + (q & 1), j + (q >> 1 & 1), k + (q >> 2))]; if (d[q] < 0) m |= 1 << q; } if (!m || m === 255) continue; let x = 0, y = 0, z = 0, w = 0; for (const [a, b] of E) if ((d[a] < 0) !== (d[b] < 0)) { const t = d[a] / (d[a] - d[b]); x += lerp(a & 1, b & 1, t); y += lerp(a >> 1 & 1, b >> 1 & 1, t); z += lerp(a >> 2, b >> 2, t); w++; } const p = P(i + x / w, j + y / w, k + z / w), g = [f(p[0] + h, p[1], p[2]) - f(p[0] - h, p[1], p[2]), f(p[0], p[1] + h, p[2]) - f(p[0], p[1] - h, p[2]), f(p[0], p[1], p[2] + h) - f(p[0], p[1], p[2] - h)], l = hypot(...g) || 1; id[at(i, j, k)] = pen.vert(p, g.map(t => t / l), c(...p)); }
  for (let k = 1; k < n[2] - 1; k++) for (let j = 1; j < Y - 1; j++) for (let i = 1; i < X - 1; i++) { const a = D[at(i, j, k)] < 0; for (const [di, dj, dk, A, B, C] of [[1, 0, 0, [0, -1, -1], [0, 0, -1], [0, -1, 0]], [0, 1, 0, [-1, 0, -1], [-1, 0, 0], [0, 0, -1]], [0, 0, 1, [-1, -1, 0], [0, -1, 0], [-1, 0, 0]]]) { if (a === D[at(i + di, j + dj, k + dk)] < 0) continue; const g = o => id[at(i + o[0], j + o[1], k + o[2])], q = [g(A), g(B), id[at(i, j, k)], g(C)]; if (min(...q) < 0) continue; a ? pen.i.push(q[0], q[1], q[2], q[0], q[2], q[3]) : pen.i.push(q[0], q[2], q[1], q[0], q[3], q[2]); } }
  return pen;
}

/* Particles and water. */
import * as THREE from 'three';
import { U, VT } from './gfx.js';
import { NOISE, glowTex } from './tex.js';
import { rng } from './mb.js';

/* drifting motes that wrap around the player: fireflies, embers, petals or cave dust by colour */
export class Motes {
  constructor(n = 520) {
    const R = rng(77), s = new Float32Array(n * 4); for (let i = 0; i < s.length; i++) s[i] = R();
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('sd', new THREE.BufferAttribute(s, 4));
    this.u = { uTime: U.uTime, uHero: U.uHero, uHgt: U.uHgt, uSize: U.uSize, uCol: { value: new THREE.Color(.8, 1, .3) }, uPx: { value: 800 }, tG: { value: glowTex() } };
    this.goal = new THREE.Color(.8, 1, .3);
    this.m = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: this.u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `attribute vec4 sd; uniform float uTime,uSize,uPx; uniform vec3 uHero; uniform sampler2D uHgt; varying float vA;
        void main(){ vec3 B=vec3(62.,1.,54.); vec2 b=sd.xy*B.xz+vec2(sin(uTime*.31+sd.z*40.),cos(uTime*.23+sd.w*40.))*1.6+vec2(uTime*.25,uTime*.12); b=mod(b-uHero.xz+B.xz*.5,B.xz)-B.xz*.5+uHero.xz;
          float gy=max(0.,texture2D(uHgt,b/uSize+.5).r); vec3 p=vec3(b.x,gy+.3+sd.z*sd.z*4.5+sin(uTime*.9+sd.w*30.)*.25,b.y); vec4 v=viewMatrix*vec4(p,1.); gl_Position=projectionMatrix*v; float bl=.5+.5*sin(uTime*(1.+sd.z*2.)+sd.w*60.); vA=bl*bl; gl_PointSize=uPx*(.10+.12*sd.w)/-v.z; }`,
      fragmentShader: `uniform vec3 uCol; uniform sampler2D tG; varying float vA; void main(){ float g=texture2D(tG,gl_PointCoord).a; gl_FragColor=vec4(uCol*(g*g*2.4)*vA,1.); }` }));
    this.m.frustumCulled = false; this.m.layers.set(1);
  }
  update(dt) { this.u.uCol.value.lerp(this.goal, Math.min(1, dt * 1.5)); }
}
export class Sparks {
  constructor(n = 900) {
    this.n = n; this.i = 0; this.p = new Float32Array(n * 3).fill(-999); this.c = new Float32Array(n * 4); this.v = Array.from({ length: n }, () => [0, 0, 0, 0, 1, 0]);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', this.pa = new THREE.BufferAttribute(this.p, 3)); g.setAttribute('col', this.ca = new THREE.BufferAttribute(this.c, 4));
    this.u = { uPx: { value: 800 }, tG: { value: glowTex() } };
    this.m = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: this.u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: 'attribute vec4 col; uniform float uPx; varying vec3 vC; void main(){ vC=col.rgb; vec4 v=viewMatrix*vec4(position,1.); gl_Position=projectionMatrix*v; gl_PointSize=uPx*col.a/-v.z; }',
      fragmentShader: 'uniform sampler2D tG; varying vec3 vC; void main(){ float g=texture2D(tG,gl_PointCoord).a; gl_FragColor=vec4(vC*g*g*3.,1.); }' }));
    this.m.frustumCulled = false; this.m.layers.set(1);
  }
  burst(x, y, z, color, n = 14, speed = 3, life = .7, size = .28, grav = 5) {
    const c = new THREE.Color(color);
    for (let k = 0; k < n; k++) { const i = this.i = (this.i + 1) % this.n, a = Math.random() * 6.283, b = Math.acos(2 * Math.random() - 1), s = speed * (.4 + Math.random() * .8), l = life * (.6 + Math.random() * .6);
      this.p.set([x, y, z], i * 3); this.v[i] = [Math.sin(b) * Math.cos(a) * s, Math.cos(b) * s, Math.sin(b) * Math.sin(a) * s, l, l, grav, c.r, c.g, c.b, size]; }
  }
  update(dt) {
    for (let i = 0; i < this.n; i++) { const v = this.v[i]; if (v[3] <= 0) continue; v[3] -= dt; if (v[3] <= 0) { this.p[i * 3 + 1] = -999; continue; } const d = 1 - dt * 1.4; v[1] -= v[5] * dt; for (let a = 0; a < 3; a++) { this.p[i * 3 + a] += v[a] * dt; v[a] *= d; } const f = v[3] / v[4]; this.c[i * 4] = v[6] * f; this.c[i * 4 + 1] = v[7] * f; this.c[i * 4 + 2] = v[8] * f; this.c[i * 4 + 3] = v[9] * (.5 + .5 * f); }
    this.pa.needsUpdate = this.ca.needsUpdate = true;
  }
}
export function makeWater(moon) {
  const u = { uNz: U.uNz, uRain: U.uRain, uTime: U.uTime, uSize: U.uSize, uLFA: U.uLFA, uHgt: U.uHgt, tR: { value: null }, uRM: { value: new THREE.Matrix4() }, uMoon: { value: moon.clone().normalize() } };
  const m = new THREE.Mesh(new THREE.PlaneGeometry(560, 560).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: true,
    vertexShader: 'varying vec3 vW; void main(){ vec4 p=modelMatrix*vec4(position,1.); vW=p.xyz; gl_Position=projectionMatrix*viewMatrix*p; }',
    fragmentShader: /* glsl */`precision highp float; varying vec3 vW; uniform float uTime,uSize,uRain; uniform sampler2D uLFA,uHgt,tR,uNz; uniform mat4 uRM; uniform vec3 uMoon; ${NOISE} ${VT}
      float wv(vec2 p){ return vt(p*.55+vec2(uTime*.28,uTime*.12))*.6+vt(p*1.6-vec2(uTime*.35,-uTime*.22))*.28+vt(p*4.2+vec2(-uTime*.5,uTime*.6))*.12; }
      void main(){ vec2 q=vW.xz/uSize+.5; float dep=max(0.,-texture2D(uHgt,q).r); if(q.x<0.||q.y<0.||q.x>1.||q.y>1.) dep=2.5;
        float e=.09; float h=wv(vW.xz),hx=wv(vW.xz+vec2(e,0.)),hz=wv(vW.xz+vec2(0.,e)); float amp=mix(.35,1.,smoothstep(.2,2.2,dep)); vec3 N=normalize(vec3((h-hx)/e*.24*amp,1.,(h-hz)/e*.24*amp)); if(uRain>.02){ for(int i=0;i<2;i++){ vec2 g=vW.xz*(1.5+float(i))+float(i)*17.; vec2 id=floor(g); vec2 o=fract(g)-.5; float t=uTime*1.3+h1(id+3.)*9.; vec2 c=(h2(id+floor(t)*3.)-.5)*.5; float f=fract(t); vec2 e2=o-c; float l=length(e2); float rg=sin((l-f*.45)*46.)*smoothstep(.10,.0,abs(l-f*.45))*(1.-f); N.xz+=e2/max(l,.01)*rg*.5*uRain; } N=normalize(N); } vec3 V=normalize(cameraPosition-vW);
        vec4 r=uRM*vec4(vW,1.); vec2 ru=r.xy/r.w+N.xz*vec2(.10,.16); vec3 R=min(texture2D(tR,clamp(ru,.002,.998)).rgb,vec3(6.)); float F=.05+.95*pow(1.-max(dot(N,V),0.),4.2); F=clamp(F*1.9+.10,0.,1.);
        vec3 shal=vec3(.035,.20,.19),deep=vec3(.006,.034,.048); vec3 c=mix(shal,deep,smoothstep(.1,1.7,dep)); vec3 E=texture2D(uLFA,q).rgb; E/=1.+.55*max(E.r,E.g); c=c*(.55+E*1.1)+c*vec3(.4,.8,1.)*.35;
        c=mix(c,R,F); vec3 H=normalize(uMoon+V); float ms=max(dot(N,H),0.); c+=vec3(.55,.75,.95)*(pow(ms,1400.)*1.5+pow(ms,220.)*.10); c+=E*pow(max(0.,h-.54)*3.,2.)*.5;
        float fw=vt(vW.xz*2.4+uTime*.2); float band=sin(dep*13.-uTime*1.5+fw*3.)*.5+.5; float foam=smoothstep(.34,.0,dep)*smoothstep(.52,.9,band*.6+fw*.6)+smoothstep(.09,.0,dep)*.6; c=mix(c,vec3(.20,.30,.32)+E*.20,clamp(foam,0.,1.)*.55);
        float a=mix(.35,.97,smoothstep(.0,1.15,dep)); a=max(a,max(foam*.8,F)); gl_FragColor=vec4(c,a); }` }));
  m.uniforms = u; m.receiveShadow = false; m.renderOrder = 1; return m;
}
export function beam(color, h = 26) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(.7, 1.5, h, 20, 1, true), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { c: { value: new THREE.Color(color) }, uTime: U.uTime },
    vertexShader: 'varying vec2 u; varying vec3 n,v; void main(){ u=uv; vec4 p=modelViewMatrix*vec4(position,1.); v=normalize(-p.xyz); n=normalize(normalMatrix*normal); gl_Position=projectionMatrix*p; }', fragmentShader: 'uniform vec3 c; uniform float uTime; varying vec2 u; varying vec3 n,v; void main(){ float f=pow(abs(dot(n,v)),2.); gl_FragColor=vec4(c*f*pow(1.-u.y,1.6)*(.5+.08*sin(uTime*2.+u.y*20.)),1.); }' }));
  m.layers.set(1); return m;
}

/* Sky dome, the dusk-night-dawn cycle, and weather that wets streets, whitens roofs, bends trees and lights the clouds. */
import * as THREE from 'three';
import { U } from './gfx.js';
import { NOISE } from './tex.js';
import { rng, lerp, smooth, clamp } from './mb.js';

const V3 = (...a) => new THREE.Vector3(...a);
/* one night runs 18:00 to 06:00 */
export const NIGHT = 960;
const PHASE = [
  [0, { top: [.075, .10, .22], hor: [.34, .165, .10], sun: [1, .60, .34], li: 2.3, amb: [.080, .080, .090], hemi: .95, star: .1 }],
  [1.1, { top: [.045, .06, .17], hor: [.17, .085, .115], sun: [.86, .60, .66], li: 1.4, amb: [.050, .062, .080], hemi: .68, star: .4 }],
  [2.2, { top: [.005, .013, .032], hor: [.014, .040, .056], sun: [.46, .76, .84], li: .95, amb: [.024, .046, .054], hemi: .42, star: 1 }],
  [9.8, { top: [.005, .013, .032], hor: [.014, .040, .056], sun: [.46, .76, .84], li: .95, amb: [.024, .046, .054], hemi: .42, star: 1 }],
  [10.4, { top: [.05, .08, .20], hor: [.19, .115, .15], sun: [.95, .68, .66], li: 2.0, amb: [.08, .09, .115], hemi: 1.0, star: .35 }],
  [11.3, { top: [.12, .18, .32], hor: [.42, .26, .20], sun: [1, .74, .52], li: 2.8, amb: [.11, .11, .12], hemi: 1.2, star: 0 }],
  [12, { top: [.075, .10, .22], hor: [.34, .165, .10], sun: [1, .60, .34], li: 2.7, amb: [.105, .095, .105], hemi: 1.15, star: .1 }],
];
export const WEATHER = {
  clear: { n: 'Clear', cloud: .18, rain: 0, snow: 0, wind: 1, leaf: .10, near: 44, far: 132, li: 1, haze: 1, aur: 0 },
  breeze: { n: 'Windy', cloud: .34, rain: 0, snow: 0, wind: 2.7, leaf: 1, near: 44, far: 130, li: 1, haze: .9, aur: 0 },
  mist: { n: 'Mist', cloud: .62, rain: 0, snow: 0, wind: .5, leaf: .05, near: 9, far: 62, li: .72, haze: 1.9, aur: 0 },
  rain: { n: 'Rain', cloud: .92, rain: .62, snow: 0, wind: 1.5, leaf: .15, near: 28, far: 95, li: .62, haze: 1.35, aur: 0 },
  storm: { n: 'Storm', cloud: 1, rain: 1, snow: 0, wind: 3.4, leaf: .5, near: 22, far: 82, li: .42, haze: 1.3, aur: 0 },
  snow: { n: 'Snow', cloud: .78, rain: 0, snow: 1, wind: .8, leaf: 0, near: 24, far: 92, li: .92, haze: 1.2, aur: 0 },
  aurora: { n: 'Aurora', cloud: .05, rain: 0, snow: 0, wind: .8, leaf: .05, near: 48, far: 140, li: 1.1, haze: .8, aur: 1 },
};
const NEXT = { clear: ['breeze', 'mist', 'rain', 'aurora', 'snow'], breeze: ['clear', 'storm', 'rain', 'clear'], mist: ['clear', 'rain', 'aurora'], rain: ['storm', 'clear', 'mist', 'aurora'], storm: ['rain', 'clear'], snow: ['clear', 'snow', 'aurora'], aurora: ['clear', 'breeze', 'snow'] };

function falling(kind, n, hero) {
  const R = rng(kind.length * 31), sd = new Float32Array(n * 4); for (let i = 0; i < sd.length; i++) sd[i] = R(); for (let i = 0; i < n; i++) sd[i * 4 + 3] = i / n;
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-.5, -.5, 0, .5, -.5, 0, .5, .5, 0, -.5, .5, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('sd', new THREE.InstancedBufferAttribute(sd, 4)); g.instanceCount = n;
  const u = { uTime: U.uTime, uC: { value: V3() }, uAmt: { value: 0 }, uWind: U.uWind, uHgt: U.uHgt, uSize: U.uSize, uLit: { value: V3(1, 1, 1) }, uLFA: U.uLFA };
  const head = `attribute vec4 sd; uniform float uTime,uAmt,uWind,uSize; uniform vec3 uC; uniform sampler2D uHgt,uLFA; varying vec2 q; varying float a; varying vec3 lt; vec3 wrap(vec3 p,vec3 b){ return mod(p-uC+b*.5,b)-b*.5+uC; }`, tail = 'lt=min(texture2D(uLFA,p.xz/uSize+.5).rgb,vec3(3.)); gl_Position=projectionMatrix*v; if(sd.w>=uAmt) gl_Position=vec4(9.);';
  const VS = {
    rain: `void main(){ q=position.xy+.5; vec3 b=vec3(34.,17.,34.); vec3 vel=vec3(uWind*1.6,-21.-sd.x*5.,uWind*.5); vec3 p=wrap(vec3(sd.x,sd.y,sd.z)*b+vel*uTime,b); vec4 v=viewMatrix*vec4(p,1.); vec4 v2=viewMatrix*vec4(p+vel*.028,1.); vec2 d=normalize((v2.xy-v.xy)+1e-5); vec2 s=vec2(-d.y,d.x); v.xy+=s*position.x*.018; v.xyz+=(v2.xyz-v.xyz)*position.y; a=smoothstep(1.,5.,-v.z); ${tail} }`,
    splash: `void main(){ q=position.xy+.5; float t=uTime*1.7+sd.y*9.; float k=floor(t); vec2 b=vec2(30.); vec2 c=fract(sd.xz*91.7+k*vec2(.618,.383))*b; c=mod(c-uC.xz+b*.5,b)-b*.5+uC.xz; float f=fract(t); vec3 p=vec3(c.x,max(.02,texture2D(uHgt,c/uSize+.5).r)+.04,c.y)+vec3(position.x,0.,position.y)*(.08+f*.36); vec4 v=viewMatrix*vec4(p,1.); a=1.-f; ${tail} }`,
    snow: `void main(){ q=position.xy+.5; vec3 b=vec3(36.,16.,36.); vec3 p=wrap(vec3(sd.x,sd.y,sd.z)*b+vec3(uWind*.9*uTime+sin(uTime*.8+sd.x*40.)*.7,-(1.1+sd.y)*uTime,cos(uTime*.6+sd.z*40.)*.6),b); vec4 v=viewMatrix*vec4(p,1.); v.xy+=position.xy*(.05+.07*sd.x); a=smoothstep(1.,4.,-v.z); ${tail} }`,
    leaf: `void main(){ q=position.xy+.5; vec3 b=vec3(40.,9.,36.); vec3 p=wrap(vec3(sd.x,sd.y,sd.z)*b+vec3((1.4+sd.x)*uWind*uTime,-(.5+sd.y*.5)*uTime+sin(uTime*1.7+sd.x*30.)*.5,sin(uTime*.9+sd.z*20.)*1.2+uWind*.3*uTime),b); p.y=max(p.y,texture2D(uHgt,p.xz/uSize+.5).r+.1); float r=uTime*(2.+sd.y*3.)+sd.x*20.; vec3 e=vec3(cos(r),sin(r)*.7,sin(r*.7)),f=normalize(vec3(-sin(r*.6),cos(r),.4)); p+=(e*position.x+f*position.y)*(.10+.08*sd.z); vec4 v=viewMatrix*vec4(p,1.); a=sd.z; ${tail} }`,
  }[kind];
  const FS = { rain: 'gl_FragColor=vec4((vec3(.30,.40,.48)*uLit+lt*.45),.30*a*(1.-abs(q.x*2.-1.)));', splash: 'float r=length(q-.5)*2.; gl_FragColor=vec4(vec3(.32,.42,.48)*uLit+lt*.5,a*.55*smoothstep(.55,.85,r)*smoothstep(1.,.88,r));', snow: 'float r=length(q-.5)*2.; gl_FragColor=vec4(vec3(.62,.70,.80)*uLit+lt*.5,a*smoothstep(1.,.2,r)*.95);', leaf: 'vec2 w=q-.5; if(abs(w.x)>.5*(1.-pow(abs(w.y*2.),2.))*.6) discard; vec3 c=a<.4?vec3(.75,.30,.34):a<.7?vec3(.62,.20,.05):vec3(.66,.42,.07); gl_FragColor=vec4(c*(.35*uLit+lt*.8),1.);' }[kind];
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: u, vertexShader: head + VS, fragmentShader: `uniform vec3 uLit; varying vec2 q; varying float a; varying vec3 lt; void main(){ ${FS} }`, transparent: kind !== 'leaf', depthWrite: false, side: THREE.DoubleSide }));
  m.frustumCulled = false; m.layers.set(1); m.renderOrder = 5; u.uC.value = hero; return m;
}

export class Sky {
  constructor(world, S, audio) {
    this.w = world; this.S = S; this.audio = audio; this.kind = 'clear'; this.left = 55; this.p = { ...WEATHER.clear }; this.flash = 0; this.boltT = 6; this.wet = 0; this.snow = 0; this.star = 0; this.col = new THREE.Color();
    this.u = { uTime: U.uTime, uTop: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uCloud: { value: .2 }, uStar: { value: 1 }, uAur: { value: 0 }, uFlash: { value: 0 }, uMoon: { value: V3(-.86, .30, -.40).normalize() }, uShoot: { value: new THREE.Vector4(0, 0, 0, 0) } };
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(200, 40, 20), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: this.u, vertexShader: 'varying vec3 d; void main(){ d=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); gl_Position.z=gl_Position.w*.9999999; }',
      fragmentShader: /* glsl */`precision highp float; varying vec3 d; uniform float uTime,uCloud,uStar,uAur,uFlash; uniform vec3 uTop,uHor,uMoon; uniform vec4 uShoot; ${NOISE}
        void main(){ vec3 r=normalize(d); float y=max(r.y,0.); vec3 c=mix(uHor,uTop,pow(smoothstep(0.,.55,y),.6)); vec2 B=vec2(999.);
          vec2 sp=vec2(atan(r.x,r.z)*62.,r.y*96.); vec2 id=floor(sp); vec2 h=h2(id+500.); float st=step(.80,h1(id+900.))*smoothstep(.02+.09*h.x*h.y,.0,length(fract(sp)-.2-h*.6))*(.6+.4*sin(uTime*(1.+h.x*3.)+h.y*20.)); c+=vec3(.9,.95,1.)*st*uStar*(1.-uCloud)*smoothstep(.02,.25,y)*2.2; float mw=vn(sp*.06+3.,B)*vn(sp*.13,B); c+=vec3(.05,.06,.10)*mw*uStar*(1.-uCloud);
          float md=dot(r,uMoon); float disc=smoothstep(.9988,.9991,md); float cr=.75+.25*vn(r.xy*90.,B); c+=(vec3(1.,.94,.80)*disc*cr*2.6+vec3(.30,.36,.40)*pow(max(md,0.),700.)+vec3(.05,.07,.09)*pow(max(md,0.),40.))*(1.-uCloud*.85);
          vec2 cp=r.xz/(y+.16)*1.1+uTime*.006; float cl=fbm(cp*1.6+vec2(uTime*.01,0.),B); float cv=smoothstep(1.02-uCloud*.85,1.25-uCloud*.7,cl+.35)*smoothstep(0.,.12,y); vec3 cc=mix(uHor*1.15+.012,uTop*1.5+.02,cl)+vec3(.10,.11,.12)*pow(max(md,0.),8.)*(1.-uCloud*.6)+uFlash*vec3(.8,.9,1.1)*(.4+cl); c=mix(c,cc,cv*.85);
          if(uAur>.01){ float ax=atan(r.x,-r.z)*3.; for(int i=0;i<3;i++){ float fi=float(i); float w=vn(vec2(ax*1.3+uTime*.05+fi*7.,fi*3.+uTime*.03),B); float b=.14+.13*fi+w*.20; float k=smoothstep(b-.02,b+.01,y)*exp(-max(0.,y-b)*9.); float ry=.55+.45*vn(vec2(ax*26.+fi*9.,uTime*.4),B); c+=mix(vec3(.10,.95,.50),vec3(.55,.20,.85),smoothstep(0.,.20,y-b))*k*ry*.55*uAur; } }
          if(uShoot.w>0.){ vec3 s0=normalize(uShoot.xyz); vec3 dir=normalize(vec3(.7,-.38,0.)); vec3 hd=normalize(s0+dir*(1.-uShoot.w)*.8); vec3 o=r-hd; float al=-dot(o,dir); float ds=length(o+dir*al); c+=vec3(.9,.95,1.)*smoothstep(.0035,.0,ds)*step(0.,al)*smoothstep(.22,0.,al)*3.*smoothstep(0.,.2,uShoot.w); }
          gl_FragColor=vec4(c,1.); }` }));
    this.dome.renderOrder = 2.5; /* last, so that only sky that is really seen gets painted */ this.dome.frustumCulled = false; world.scene.add(this.dome); world.scene.background = null;
    this.fx = Object.fromEntries([['rain', 2600], ['splash', 420], ['snow', 1700], ['leaf', 260]].map(([k, n]) => { const m = falling(k, n, U.uHero.value); world.scene.add(m); return [k, m]; }));
  }
  get hour() { return (this.S.time % NIGHT) / NIGHT * 12; }          // hours since 18:00
  get night() { return Math.floor(this.S.time / NIGHT) + 1; }
  get wetNow() { return this.kind === 'rain' || this.kind === 'storm'; }
  set(kind, secs = 110 + Math.random() * 90, now = false) { this.kind = kind; this.left = secs; if (now) { Object.assign(this.p, WEATHER[kind]); this.wet = this.wetNow ? 1 : 0; this.snow = kind === 'snow' ? 1 : 0; } }
  shoot() { this.star = 1; const a = -.7 + Math.random() * .9; this.u.uShoot.value.set(Math.sin(a), .34 + Math.random() * .12, -Math.cos(a), 1); }
  update(dt, cam, surface, onThunder) {
    if ((this.left -= dt) < 0) { const o = NEXT[this.kind]; this.set(o[Math.random() * o.length | 0]); this.changed = true; }
    const W = WEATHER[this.kind], p = this.p, k = 1 - Math.exp(-dt * .28); for (const q in p) if (typeof p[q] === 'number') p[q] += (W[q] - p[q]) * k;
    this.wet += ((this.wetNow ? 1 : 0) - this.wet) * (1 - Math.exp(-dt * (this.wetNow ? .16 : .035))); this.snow += ((this.kind === 'snow' ? 1 : 0) - this.snow) * (1 - Math.exp(-dt * (this.kind === 'snow' ? .07 : .06)));
    if (!surface) return; const h = this.hour; let i = 0; while (i < PHASE.length - 2 && h > PHASE[i + 1][0]) i++; const [t0, a] = PHASE[i], [t1, b] = PHASE[i + 1], t = smooth(0, 1, (h - t0) / (t1 - t0)), mix = (x, y) => x.map((v, j) => lerp(v, y[j], t)), L = p.li;
    if (this.kind === 'storm' && p.rain > .6 && (this.boltT -= dt) < 0) { this.boltT = 5 + Math.random() * 9; this.flash = 1; const d = .5 + Math.random() * 2; if (surface) { this.audio.thunder(d); onThunder?.(d); } }
    this.flash = Math.max(0, this.flash - dt * 2.4); const fl = this.flash > 0 ? this.flash * (.55 + .45 * Math.sin(this.flash * 40)) : 0;
    if (this.star > 0) { this.star -= dt * .9; this.u.uShoot.value.w = Math.max(0, this.star); } else if (p.cloud < .35 && h > 1.6 && h < 10.5 && Math.random() < dt * (this.S.flags?.star ? .12 : .06)) this.shoot();
    const gray = p.cloud * .5, tone = c => { const m = (c[0] + c[1] + c[2]) / 3; return c.map(v => lerp(v, m * .9, gray) * lerp(1, .8, p.cloud)); }, top = tone(mix(a.top, b.top)), hor = tone(mix(a.hor, b.hor)), au = p.aur;
    this.u.uTop.value.setRGB(...top); this.u.uHor.value.setRGB(hor[0], hor[1] + au * .02, hor[2] + au * .01); this.u.uCloud.value = p.cloud; this.u.uStar.value = lerp(a.star, b.star, t); this.u.uAur.value = au * this.u.uStar.value; this.u.uFlash.value = fl;
    this.dome.position.copy(cam.position); const w = this.w, sn = this.snow;
    w.moon.color.setRGB(...mix(a.sun, b.sun)); w.moon.intensity = lerp(a.li, b.li, t) * L + fl * 9; w.hemi.intensity = lerp(a.hemi, b.hemi, t) * lerp(1, .85, p.cloud) + fl * 2 + sn * .25; const am = mix(a.amb, b.amb); w.amb.setRGB(am[0] + au * .01, am[1] + au * .045, am[2] + au * .03).multiplyScalar(1 + sn * .3); w.fog.copy(this.u.uHor.value).multiplyScalar(this.kind === 'mist' ? 1.25 : 1); w.range[0] = p.near; w.range[1] = p.far;
    if (surface) { U.uAmb.value.copy(w.amb); U.uWet.value = this.wet; U.uSnow.value = sn; U.uWind.value = p.wind; U.uRain.value = p.rain; U.uHaze.value = p.haze; }
    const lit = V3(...am).multiplyScalar(9).addScalar(.18 + fl * 3); for (const [n, v] of [['rain', p.rain], ['splash', p.rain], ['snow', p.snow], ['leaf', p.leaf]]) { const m = this.fx[n]; m.visible = v > .02; m.material.uniforms.uAmt.value = v; m.material.uniforms.uLit.value.copy(lit); }
    this.audio.setRain(surface ? p.rain : 0, surface ? clamp((p.wind - .8) / 2.6) : 0);
  }
}

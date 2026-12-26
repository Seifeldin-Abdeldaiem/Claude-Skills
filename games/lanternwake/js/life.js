/* Small life that is always there: petals that settle and lift again, steam over the food stalls, moths at lanterns, fireflies along
   the shore, fish under the water, rings on it, a few birds or bats now and then, and festival banners.
   Everything moves on the graphics chip; per frame only a handful of numbers change. Each group is one draw call. */
import * as THREE from 'three';
import { U } from './gfx.js';
import { rng, hyp } from './mb.js';
import { SMOKE } from './build.js';

const VT = `uniform sampler2D uNz; float vt(vec2 p){ vec2 i=floor(p),f=p-i; return texture2D(uNz,(i+f*f*(3.-2.*f)+.5)/256.).r; }`;
const HEAD = `attribute vec4 a,b; uniform float uTime,uSize,uWind,uAmt; uniform vec3 uHero; uniform sampler2D uHgt,uLFA,uSea; varying vec2 q; varying vec4 v;
  float hh(float n){ return fract(sin(n*12.9898)*43758.5453); } float ground(vec2 p){ return texture2D(uHgt,p/uSize+.5).r; } vec3 glow(vec2 p){ return min(texture2D(uLFA,p/uSize+.5).rgb,vec3(2.4)); }`;
/* head, body and tail, and wings in two parts that bend while they beat */
const BIRD = [0, 0, .72, .07, 0, .30, .08, 0, -.12, .13, 0, -.52, 0, 0, -.44, -.13, 0, -.52, -.08, 0, -.12, -.07, 0, .30, .34, 0, .36, .38, 0, .02, .66, 0, .20, .64, 0, -.03, 1, 0, -.20, -.34, 0, .36, -.38, 0, .02, -.66, 0, .20, -.64, 0, -.03, -1, 0, -.20], BIRDX = [0, 1, 7, 1, 2, 7, 2, 6, 7, 2, 3, 4, 2, 4, 6, 6, 4, 5, 1, 8, 9, 1, 9, 2, 8, 10, 11, 8, 11, 9, 10, 12, 11, 7, 14, 13, 7, 6, 14, 13, 16, 15, 13, 14, 16, 15, 16, 17];
const QUAD = [-.5, 0, -.5, .5, 0, -.5, .5, 0, .5, -.5, 0, .5];
function flock(n, fill, vs, fs, uniforms, o = {}) {
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(o.pos || QUAD, 3)); g.setIndex(o.ix || [0, 2, 1, 0, 3, 2]); const A = new Float32Array(n * 4), B = new Float32Array(n * 4); for (let i = 0; i < n; i++) { const [p, q] = fill(i); A.set(p, i * 4); B.set(q, i * 4); }
  g.setAttribute('a', new THREE.InstancedBufferAttribute(A, 4)); g.setAttribute('b', new THREE.InstancedBufferAttribute(B, 4)); g.instanceCount = n;
  const u = { uTime: U.uTime, uSize: U.uSize, uWind: U.uWind, uHero: U.uHero, uHgt: U.uHgt, uLFA: U.uLFA, uSea: U.uSea, uNz: U.uNz, uAmb: U.uAmb, uAmt: { value: 1 }, ...uniforms };
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: u, vertexShader: HEAD + vs, fragmentShader: `precision highp float; varying vec2 q; varying vec4 v; uniform float uTime,uAmt; uniform vec3 uAmb; ${VT} ${fs}`, side: THREE.DoubleSide, depthWrite: false, ...(o.solid ? {} : { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation }) }));
  m.frustumCulled = false; m.matrixAutoUpdate = false; m.layers.set(1); m.renderOrder = o.order ?? 3; m.u = u; return m;
}

export class Life {
  /* things: everything that stands on the island (name and matrix), shore: metres to water, water: true where a fish can swim, pools: small ponds that always have carp */
  constructor(scene, things, shore, water, H, spring, pools = []) {
    const R = rng(909), of = rx => things.filter(t => rx.test(t.name)).map(t => t.m.elements), pick = (l, n) => { l = l.slice(); for (let i = l.length - 1; i > 0; i--) { const j = R() * (i + 1) | 0; [l[i], l[j]] = [l[j], l[i]]; } return l.slice(0, n); }; this.all = []; this.t = 14; const add = m => { scene.add(m); this.all.push(m); return m; };

    /* petals and leaves: each lies still for a while, hops on with the wind, and jumps aside when someone walks through */
    this.petals = add(flock(300, () => [[R(), R(), R(), R()], [R() * 9, R(), R(), R()]], `uniform float uGo; uniform vec3 uCA,uCB; varying vec3 c;
      vec2 hop(float k){ return vec2(hh(k+a.z*91.)*1.3+.35,hh(k*1.7+a.w*57.)*1.4-.7); }
      void main(){ q=position.xz+.5; vec2 B=vec2(34.,30.); float T=5.+7.*b.y,n=uTime*(.7+.3*min(uWind,2.4))/T+b.x,k=floor(n),f=n-k,mv=smoothstep(.70,1.,f); vec2 p=a.xy*B+vec2(1.05,.2)*(k+mv)+hop(k)*mv+vec2(hh(a.z*7.+k),hh(a.w*9.+k))*0.;
        p=mod(p-uHero.xz+B*.5,B)-B*.5; float edge=smoothstep(.5,.42,abs(p.x)/B.x)*smoothstep(.5,.42,abs(p.y)/B.y); vec2 away=p; float d=length(p); float up=uGo*smoothstep(1.35,.25,d); p+=uHero.xz+away/max(d,.1)*up*.45;
        float gy=ground(p),fly=sin(mv*3.1416); float y=max(gy,-.02)+.035+fly*(.18+.6*a.z)+up*(.25+.45*a.w); float r=b.z*6.28+mv*(4.+b.w*9.)+up*5.,tl=.18+fly*1.1+up*1.2; vec3 e=vec3(cos(r),sin(r*1.7)*tl*.6,sin(r)),g=normalize(vec3(-sin(r),cos(r*1.3)*tl,cos(r)));
        vec3 w=vec3(p.x,y,p.y)+(e*position.x+g*position.z)*(.12+.09*b.w)*step(a.w*.98,uAmt)*edge*step(fract(a.z*53.),texture2D(uSea,p/uSize+.5).a); c=(b.y<.5?uCA:uCB)*(.75+.5*b.z)*(uAmb0()+glow(p)*.62); gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`.replace('uAmb0()', '(uAmb*5.+.06)').replace('uniform float uGo;', 'uniform float uGo; uniform vec3 uAmb;'),
      'varying vec3 c; void main(){ vec2 w=q-.5; if(abs(w.x)>.46*(1.-4.*w.y*w.y)*(.7+.6*q.y)) discard; gl_FragColor=vec4(c*(.8+.4*q.y),1.); }', { uGo: { value: 0 }, uCA: { value: new THREE.Vector3(.8, .4, .4) }, uCB: { value: new THREE.Vector3(.8, .5, .3) } }, { solid: true, order: 2 }));

    /* steam and smoke: soft clouds that rise, spread and thin out */
    const src = []; for (const id in SMOKE) for (const e of of(new RegExp('^' + id + '$'))) { const [x, y, z] = SMOKE[id]; src.push([e[12] + e[0] * x + e[8] * z, e[13] + e[5] * y, e[14] + e[2] * x + e[10] * z, 2.1]); } for (const e of of(/^stall\d/)) { const s = hyp(e[0], e[2]); for (const k of [-.7, .5]) src.push([e[12] + e[0] / s * k + e[8] / s * -.75 + e[8] / s * .9, e[13] + 1.35, e[14] + e[2] / s * k + e[10] / s * .15, .8]); } for (const e of of(/^hearth/)) src.push([e[12], e[13] + 1.6, e[14], .7]); for (const e of of(/^anvil/)) src.push([e[12] - 1.4, e[13] + 1, e[14], 1.1]); if (spring) for (let i = 0; i < 6; i++) { const w = i * 1.05; src.push([spring.x + Math.cos(w) * 1.7, spring.y + .1, spring.z + Math.sin(w) * 1.5, 2]); }
    this.steam = add(flock(src.length * 5, i => { const s = src[i / 5 | 0]; return [s, [(i % 5) / 5 + R() * .1, R(), R(), .17 + R() * .06]]; }, `void main(){ q=position.xz+.5; float f=fract(uTime*b.w+b.x),r=(.16+f*.62)*(.7+.3*a.w); vec3 p=a.xyz+vec3((b.y-.5)*.3+f*f*uWind*.55+sin(uTime*.9+b.z*6.+f*4.)*.10*f,f*1.55*a.w,(b.z-.5)*.3+f*f*uWind*.18); vec4 e=viewMatrix*vec4(p,1.); float near=smoothstep(2.,5.,-e.z)*smoothstep(46.,34.,-e.z); e.xy+=position.xz*r*2.*step(.01,near); v=vec4(glow(p.xz)*.16+.012,smoothstep(0.,.16,f)*(1.-f)*(1.-f)*near); gl_Position=projectionMatrix*e; q+=vec2(b.y,b.z)*7.; }`,
      'void main(){ vec2 o=fract(q)*0.; vec2 w=v.w>0.?q:q; w=w; gl_FragColor=vec4(0.); }', {}, { order: 4 }));
    this.steam.material.fragmentShader = `precision highp float; varying vec2 q; varying vec4 v; varying vec2 r2; uniform float uTime; ${VT} void main(){ float d=length(r2)*2.; float n=vt(q*2.6-vec2(0.,uTime*.25))*.6+vt(q*6.)*.4; float k=smoothstep(1.,.15,d+(n-.5)*.7)*v.w; gl_FragColor=vec4((v.rgb+vec3(.010,.014,.016))*k*1.5,k*.22); }`;
    this.steam.material.vertexShader = this.steam.material.vertexShader.replace('void main(){ q=position.xz+.5;', 'varying vec2 r2; void main(){ r2=position.xz; q=position.xz+.5;');

    /* moths: one or two at some of the lanterns */
    const lamps = [...of(/^lamp$/).map(e => [e[12] + e[0] * .5, e[13] + 2.55, e[14] + e[2] * .5]), ...of(/^toro$/).map(e => [e[12], e[13] + 1.5, e[14]]), ...of(/^andon$/).map(e => [e[12], e[13] + 1.35, e[14]])], ml = pick(lamps, 190), wing = [0, 0, -.5, 1, 0, -.6, .8, 0, .5, 0, 0, .3, 0, 0, -.5, -1, 0, -.6, -.8, 0, .5, 0, 0, .3];
    this.moths = add(flock(ml.length * 2, i => [[...ml[i >> 1], R()], [R(), R(), R(), R()]], `void main(){ q=position.xz; float t=uTime*(.9+b.x*.7)+b.y*40.; float r=.30+.22*sin(t*1.3+b.z*9.)+.16*sin(t*2.9); float an=t*2.1*(b.w<.5?1.:-1.); vec3 o=vec3(cos(an)*r,sin(t*1.7)*.24+sin(t*4.3)*.07,sin(an*.93+1.)*r); vec3 p=a.xyz+o; float fl=sin(uTime*26.+b.z*50.); vec2 h=normalize(vec2(-sin(an),cos(an))*(b.w<.5?1.:-1.)); vec3 s=vec3(h.y,0.,-h.x); float k=.055*step(a.w,uAmt)*step(distance(p,uHero),30.); vec3 w=p+(s*position.x*(.35+.65*abs(fl))+vec3(0.,1.,0.)*abs(position.x)*fl*.7+vec3(h.x,0.,h.y)*position.z)*k; v=vec4(glow(a.xz)*.5+.10,1.); gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`,
      'void main(){ float e=1.-.45*smoothstep(.45,.95,abs(q.x)); gl_FragColor=vec4(v.rgb*vec3(1.,.90,.72)*e*.9,1.); }', {}, { pos: wing, ix: [0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6], solid: true, order: 2 }));

    /* fireflies in loose groups along the shore, away from the streets; each group glows in its own slow rhythm */
    const banks = []; for (let n = 0; n < 16000 && banks.length < 110; n++) { const x = (R() * 2 - 1) * (H - 6), z = (R() * 2 - 1) * (H - 6), s = shore(x, z); if (s < 1 || s > 4 || hyp(x, z) < 40 || banks.some(b => hyp(b[0] - x, b[1] - z) < 13)) continue; banks.push([x, z]); }
    this.flies = add(flock(banks.length * 9, i => { const b = banks[i / 9 | 0], w = R() * 6.28, r = Math.sqrt(R()) * 4.2; return [[b[0] + Math.cos(w) * r, .35 + R() * R() * 1.7, b[1] + Math.sin(w) * r, i / 9 | 0], [R(), R(), R(), R()]]; }, `void main(){ q=position.xz*2.; float t=uTime*(.25+.2*b.x)+b.y*30.; vec3 p=a.xyz+vec3(sin(t*1.3)+.4*sin(t*3.1),.25*sin(t*1.9+b.z*6.),cos(t*1.1+b.w*5.)+.3*cos(t*2.7))*.7; p.y+=max(0.,ground(p.xz)); float w=sin(uTime*.95+a.w*2.1+b.z*.9); vec4 e=viewMatrix*vec4(p,1.); float k=pow(max(0.,w),3.)*uAmt*smoothstep(60.,44.,-e.z); e.xy+=position.xz*.34*step(.004,k); v=vec4(vec3(.62,1.,.22)*k,0.); gl_Position=projectionMatrix*e; }`,
      'void main(){ float d=dot(q,q); if(d>1.) discard; float g=exp(-d*7.)*(1.-d); gl_FragColor=vec4(v.rgb*(g*1.3+exp(-d*90.)*4.),0.); }', {}, { order: 4 }));

    /* under and on the water: 0 a fish, 1 a ring where one came up, 2 the light of a boat far out */
    const wet = pools.map(([x, z]) => [x, z, 0]); for (let n = 0; n < 40000 && wet.length < 340; n++) { const x = (R() * 2 - 1) * (H - 3), z = (R() * 2 - 1) * (H - 3); if (!water(x, z)) continue; const k = wet.length % 5 < 3 ? 0 : 1; if (k === 0 && !(water(x + 1.7, z) && water(x - 1.7, z) && water(x, z + 1.7) && water(x, z - 1.7))) continue; if (wet.some(w => hyp(w[0] - x, w[1] - z) < 4)) continue; wet.push([x, z, k]); } for (let i = 0; i < 26; i++) { wet.push([(i / 25 - .5) * 420 + (R() - .5) * 14, H + 8 + R() * 44, 2]); }
    this.pond = add(flock(wet.length, i => [[wet[i][0], wet[i][1], wet[i][2], R()], [R(), R(), R(), R()]], `void main(){ q=position.xz*2.; vec3 p; float k=0.;
        if(a.z<.5){ float s=b.x<.5?1.:-1.,w=uTime*(.22+.25*b.y)*s+a.w*40.; float r=.8+.8*b.z+.25*sin(uTime*.31+b.w*9.); vec2 c=a.xy+vec2(cos(w),sin(w))*r,h=vec2(-sin(w),cos(w))*s; float l=.42+.30*b.w; p=vec3(c.x,.03,c.y)+vec3(h.x,0.,h.y)*position.x*l*2.+vec3(-h.y,0.,h.x)*position.z*l*(1.+.0*q.y); k=1.; }
        else if(a.z<1.5){ float T=5.+9.*b.x,n=uTime/T+b.y; float f=fract(n)*T/2.2; vec2 c=a.xy+(vec2(hh(floor(n)+a.w*9.),hh(floor(n)*1.7+b.w*5.))-.5)*1.6; k=f<1.?1.-f:0.; p=vec3(c.x,.035,c.y)+vec3(position.x,0.,position.z)*(.3+f*2.2)*step(.001,k); }
        else { vec2 d=normalize(a.xy-cameraPosition.xz); p=vec3(a.x,.05,a.y)+vec3(-d.y,0.,d.x)*position.x*1.5+vec3(d.x,0.,d.y)*(position.z-.5)*11.; k=.75+.25*sin(uTime*.7+b.x*20.); }
        v=vec4(glow(a.xy),k*step(distance(a.xy,uHero.xz),a.z<1.5?40.:999.)); w0=a.z; sd=b.x*6.+a.w; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`.replace('void main(){', 'varying float w0,sd; void main(){'),
      `varying float w0,sd; void main(){ if(v.w<.003) discard; if(w0<.5){ float wag=sin(uTime*5.+sd-q.x*2.2)*.16*(.4-q.x*.6); float y=q.y-wag,x=q.x; float body=length(vec2((x-.18)/.72,y/.30)),tail=max(abs(y)-(-x-.40)*.44,abs(x+.64)-.22); float d=min(smoothstep(1.,.75,body),1.)+smoothstep(.05,-.05,tail); d=min(d,1.)*.62; float koi=step(.35,fract(sd*3.7)),pat=smoothstep(.60,.70,vt(vec2(x*1.1+sd*5.,y*.9))); vec3 c=mix(vec3(.05,.04,.03),mix(vec3(.95,.22,.03),vec3(.75,.66,.52),pat),koi); c*=.55+.45*smoothstep(.9,.0,length(vec2((x-.18)/.72,y/.30))); gl_FragColor=vec4(c*(v.rgb*.42+uAmb*.6)*d,d); }
        else if(w0<1.5){ float r=length(q); float k=(smoothstep(.12,.0,abs(r-.88))+.5*smoothstep(.10,.0,abs(r-.60)))*v.w*.5; gl_FragColor=vec4((vec3(.10,.16,.19)+v.rgb*.22)*k,k*.15); }
        else { float y=(1.-q.y)*.5; float rip=.55+.45*vt(vec2(q.x*2.+sd,y*16.-uTime*1.3)); float k=exp(-abs(q.x)*(7.-4.*y))*exp(-y*2.6)*rip*smoothstep(1.,.9,abs(q.y))+exp(-(q.x*q.x*60.+(1.-q.y)*(1.-q.y)*900.))*3.; gl_FragColor=vec4(vec3(1.,.52,.18)*k*v.w*.9,0.); } }`, {}, { order: 3 }));

    /* a few birds, or bats once it is late, cross the view */
    this.birds = add(flock(9, i => [[(i % 3 - 1) * 1.5 + R(), R() * .9, -i * .85 + R() * .6, R()], [R(), R(), R(), R()]], `uniform vec4 uAt; uniform vec3 uDir; uniform float uBat; void main(){ q=position.xz; vec3 d=vec3(uDir.x,0.,uDir.y),s=vec3(d.z,0.,-d.x); float j=mix(.12,.75,uBat); vec3 p=uAt.xyz+s*(a.x*1.4+sin(uTime*(1.3+uBat*2.)+b.x*9.)*j)+d*a.z*1.3+vec3(0.,a.y+sin(uTime*(1.1+uBat*2.6)+b.y*9.)*j,0.); float ph=uTime*mix(6.,19.,uBat)*(.9+.2*b.z)+b.w*9.,x=abs(position.x),rest=mix(smoothstep(-.3,.5,sin(uTime*.7+b.w*20.)),1.,uBat); float lift=x*(.12+.55*rest*sin(ph))+max(0.,x-.35)*.6*rest*sin(ph-1.1); vec3 w=p+(s*position.x*(1.-.22*rest*abs(sin(ph))*x)+vec3(0.,lift,0.)+d*(position.z-uBat*.28*x*x))*mix(.42,.24,uBat); v=vec4(glow(p.xz),1.); gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`,
      'uniform float uBat; void main(){ float tip=smoothstep(.62,.72,abs(q.x))+smoothstep(-.40,-.46,q.y); vec3 c=mix(mix(vec3(.62,.62,.60),vec3(.07,.07,.09),min(tip,1.))*(uAmb*5.+.04),vec3(.012,.010,.016),uBat); gl_FragColor=vec4(c+v.rgb*.05*(1.-uBat),1.); }', { uAt: { value: new THREE.Vector4(0, -50, 0, 0) }, uDir: { value: new THREE.Vector3(1, 0, 0) }, uBat: { value: 0 } }, { pos: BIRD, ix: BIRDX, solid: true, order: 2 })); this.birds.visible = false; this.fly = null; this.go = 0; this.lx = this.lz = 0;
  }
  update(dt, x, z, hour, sky, mood, near) {
    const v = dt > 0 ? Math.min(1, hyp(x - this.lx, z - this.lz) / dt / 5) : 0; this.lx = x; this.lz = z; this.go += (v - this.go) * Math.min(1, dt * (v > this.go ? 14 : 2.2)); const p = this.petals.u; p.uGo.value = this.go; p.uCA.value.copy(mood.a); p.uCB.value.copy(mood.b); const dry = 1 - Math.max(sky.snow, 0); p.uAmt.value = mood.n * dry * (sky.wind > 2 ? 1 : .8); this.petals.visible = p.uAmt.value > .02;
    const calm = Math.max(0, 1 - sky.rain * 2) * dry; this.moths.u.uAmt.value = calm; this.moths.visible = calm > .02 && U.uLit.value > .15; const late = Math.min(1, Math.max(0, (hour - .8) / 1.2)) * Math.min(1, Math.max(0, (10.8 - hour))); this.flies.u.uAmt.value = calm * late; this.flies.visible = calm * late > .02; this.pond.visible = near;
    if (this.fly) { const f = this.fly, a = this.birds.u.uAt.value; f.t += dt; a.x += f.dx * f.s * dt; a.z += f.dz * f.s * dt; if (f.t > f.end) { this.fly = null; this.birds.visible = false; this.t = 26 + Math.random() * 34; } }
    else if ((this.t -= dt) < 0) this.cross(x, z, hour > 1.8 && hour < 10.2, sky.rain);
  }
  /* send them over now, coming in from one side of the view */
  cross(x, z, bat = false, rain = 0) {
    if (rain > .3) { this.t = 20; return; } const w = Math.random() * 6.283, dx = Math.cos(w), dz = Math.sin(w), s = bat ? 6.5 : 5, o = (Math.random() - .5) * 9, u = this.birds.u; this.fly = { dx, dz, s, t: 0, end: 52 / s }; /* their way leads between the eye and the player, so that they are really seen */ const c = U.uCamP.value, h = U.uHero.value, k = bat ? .30 : .36, mx = h.x + (c.x - h.x) * k, mz = h.z + (c.z - h.z) * k; u.uAt.value.set(mx - dx * 26 - dz * o * .3, h.y + Math.max(2.2, (c.y - h.y) * k), mz - dz * 26 + dx * o * .3, 0); u.uDir.value.set(dx, dz, 0); u.uBat.value = bat ? 1 : 0; this.birds.visible = true;
  }
}

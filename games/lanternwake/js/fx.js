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
    this.u = { uTime: U.uTime, uHero: U.uHero, uHgt: U.uHgt, uSize: U.uSize, uDay: U.uDay, uCol: { value: new THREE.Color(.8, 1, .3) }, uPx: { value: 800 }, tG: { value: glowTex() } };
    this.goal = new THREE.Color(.8, 1, .3);
    this.m = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: this.u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `attribute vec4 sd; uniform float uTime,uSize,uPx,uDay; uniform vec3 uHero; uniform sampler2D uHgt; varying float vA;
        void main(){ vec3 B=vec3(62.,1.,54.); vec2 b=sd.xy*B.xz+vec2(sin(uTime*.31+sd.z*40.),cos(uTime*.23+sd.w*40.))*1.6+vec2(uTime*.25,uTime*.12); b=mod(b-uHero.xz+B.xz*.5,B.xz)-B.xz*.5+uHero.xz;
          float gy=max(0.,texture2D(uHgt,b/uSize+.5).r); vec3 p=vec3(b.x,gy+.3+sd.z*sd.z*4.5+sin(uTime*.9+sd.w*30.)*.25,b.y); vec4 v=viewMatrix*vec4(p,1.); gl_Position=projectionMatrix*v; float bl=.5+.5*sin(uTime*(1.+sd.z*2.)+sd.w*60.); vA=bl*bl; gl_PointSize=uPx*(.10+.12*sd.w)*(1.-.62*uDay)/-v.z; }`,
      fragmentShader: `uniform vec3 uCol; uniform float uDay; uniform sampler2D tG; varying float vA; void main(){ float g=texture2D(tG,gl_PointCoord).a; gl_FragColor=vec4(mix(uCol*(g*g*2.4),vec3(1.,.93,.66)*g*g*.55,uDay)*vA,1.); }` }));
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
/* Clear water: turquoise over the sand, blue where it is deep, light playing on the bed, and a line of foam that comes and goes at the edge. */
export function makeWater(moon) {
  const u = { uNz: U.uNz, uSea: U.uSea, uRain: U.uRain, uTime: U.uTime, uSize: U.uSize, uLFA: U.uLFA, uHgt: U.uHgt, uDay: U.uDay, uLit: U.uLit, uCld: U.uCld, uAmb: U.uAmb, uWind: U.uWind, tR: { value: null }, uRM: { value: new THREE.Matrix4() }, uMoon: { value: moon.clone().normalize() }, uSunC: { value: new THREE.Vector3(1, .9, .7) }, uSky: { value: new THREE.Vector3(.3, .5, .8) } };
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1100, 1100).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: true,
    vertexShader: 'varying vec3 vW; void main(){ vec4 p=modelMatrix*vec4(position,1.); vW=p.xyz; gl_Position=projectionMatrix*viewMatrix*p; }',
    fragmentShader: /* glsl */`precision highp float; varying vec3 vW; uniform float uTime,uSize,uRain,uDay,uLit,uCld,uWind; uniform sampler2D uLFA,uHgt,tR,uNz,uSea; uniform mat4 uRM; uniform vec3 uMoon,uSunC,uSky,uAmb; ${NOISE} ${VT}
      float wv(vec2 p){ return vt(p*.55+vec2(uTime*.28,uTime*.12))*.6+vt(p*1.6-vec2(uTime*.35,-uTime*.22))*.28+vt(p*4.2+vec2(-uTime*.5,uTime*.6))*.12; }
      void main(){ vec2 q=vW.xz/uSize+.5; float dep=max(0.,-texture2D(uHgt,q).r); dep=mix(dep,3.4,smoothstep(.465,.497,max(abs(q.x-.5),abs(q.y-.5))));
        float e=.09; float h=wv(vW.xz),hx=wv(vW.xz+vec2(e,0.)),hz=wv(vW.xz+vec2(0.,e)); float amp=mix(.35,1.,smoothstep(.2,2.2,dep)); vec3 N=normalize(vec3((h-hx)/e*.24*amp,1.,(h-hz)/e*.24*amp)); float drops=0.; if(uRain>.02){ for(int i=0;i<3;i++){ vec2 g=vW.xz*(1.2+float(i)*.8)+float(i)*17.; vec2 id=floor(g); vec2 o=fract(g)-.5; float t=uTime*1.3+h1(id+3.)*9.; vec2 c=(h2(id+floor(t)*3.)-.5)*.5; float f=fract(t); vec2 e2=o-c; float l=length(e2); float rg=sin((l-f*.45)*46.)*smoothstep(.10,.0,abs(l-f*.45))*(1.-f); N.xz+=e2/max(l,.01)*rg*.62*uRain; drops+=max(rg,0.)*uRain; } N=normalize(N); } vec3 V=normalize(cameraPosition-vW);
        vec4 r=uRM*vec4(vW,1.); vec2 ru=r.xy/r.w+N.xz*vec2(.10,.16); vec3 R=min(texture2D(tR,clamp(ru,.002,.998)).rgb,vec3(6.)); float F=.05+.95*pow(1.-max(dot(N,V),0.),4.2); F=clamp(F*1.9+.10,0.,1.);
        vec3 E=uLit>0.?texture2D(uLFA,q).rgb*uLit:vec3(0.); E/=1.+.55*max(E.r,E.g);
        /* night */
        vec3 c=vec3(0.); if(uDay<1.){ c=mix(vec3(.035,.20,.19),vec3(.006,.034,.048),smoothstep(.1,1.7,dep)); c=c*(.55+E*1.1)+c*vec3(.4,.8,1.)*.35; }
        /* day */
        float shade=1.,far=smoothstep(14.,60.,distance(cameraPosition,vW)); vec3 day=vec3(0.),H=normalize(uMoon+V); float ms=max(dot(N,H),0.); if(uDay>0.){ if(uCld>0.) shade=1.-uCld*.8*smoothstep(.46,.72,vt(vW.xz*.021+uTime*vec2(.030,.011))*.72+vt(vW.xz*.067+uTime*vec2(.034,.02))*.28);
          float patchy=vt(vW.xz*.07+uTime*.01)*.7+vt(vW.xz*.21+9.)*.3; float d2=dep*(.72+.56*patchy);
          /* the open sea is clear and deep blue, rivers and lakes are green over their stones, meltwater is steel, the marsh is brown */
          vec3 sea=texture2D(uSea,q).rgb; if(max(abs(q.x-.5),abs(q.y-.5))>.497) sea=vec3(1.,0.,0.);
          vec3 c0=mix(vec3(.20,.42,.27),vec3(.15,.56,.45),sea.r),c1=mix(vec3(.045,.235,.215),vec3(.020,.31,.38),sea.r),c2=mix(vec3(.016,.120,.165),vec3(.009,.135,.30),sea.r),c3=mix(vec3(.008,.060,.105),vec3(.005,.055,.175),sea.r);
          c0=mix(c0,vec3(.27,.38,.42),sea.g); c1=mix(c1,vec3(.095,.205,.265),sea.g); c2=mix(c2,vec3(.032,.100,.155),sea.g); c3=mix(c3,vec3(.014,.050,.090),sea.g);
          c0=mix(c0,vec3(.20,.21,.085),sea.b); c1=mix(c1,vec3(.095,.125,.055),sea.b); c2=mix(c2,vec3(.040,.068,.040),sea.b); c3=mix(c3,vec3(.018,.036,.026),sea.b);
          vec3 body=mix(c0,c1,smoothstep(.03,.70,d2)); body=mix(body,c2,smoothstep(.60,1.5,d2)); body=mix(body,c3,smoothstep(1.4,2.9,d2));
          /* reefs and weed on the bed, seen through the first metres */
          float reef=smoothstep(.55,.72,vt(vW.xz*.34+50.)*.65+vt(vW.xz*1.3+20.)*.35)*smoothstep(.45,.9,dep)*smoothstep(2.6,1.3,dep); body=mix(body,body*vec3(.42,.62,.62),reef*.75);
          vec2 cp=vW.xz*1.15+N.xz*1.6; float ca=1.-abs(vt(cp+vec2(uTime*.32,uTime*.18))-vt(cp*1.27-vec2(uTime*.27,-uTime*.21)+7.))*2.4; ca=pow(max(ca,0.),7.); body+=vec3(.20,.42,.34)*ca*smoothstep(1.7,.25,dep)*smoothstep(.02,.2,dep)*(1.-far)*.55*(.35+.65*sea.r)*(1.-uRain);
          body*=.80+.55*h; vec3 light=uSunC*.55*shade+uAmb*1.5+uSky*.16; day=body*light*1.55*(1.-.52*uRain); }
        c=mix(c,day,uDay); F*=mix(1.,.62,uDay); c=mix(c,mix(R,R*.6+uSky*.35,uDay*.5)*(1.-.45*uRain*uDay),F); c+=(uAmb*1.6+.05)*drops*.55;
        vec3 sc=mix(vec3(.55,.75,.95),uSunC,uDay); c+=sc*(pow(ms,1400.)*mix(1.5,2.6,uDay)+pow(ms,220.)*mix(.10,.16,uDay))*shade; c+=E*pow(max(0.,h-.54)*3.,2.)*.5;
        /* sparkle: tiny facets that catch the sun for a moment */
        if(uDay>0.){ float g1=vt(vW.xz*11.3+vec2(uTime*.9,-uTime*.6)),g2=vt(vW.xz*8.7-vec2(uTime*.7,uTime*.8)+33.); float gl=smoothstep(.86,.95,g1*g2*1.18)*(.25+pow(max(dot(vec3(N.x*.4,1.,N.z*.4),H),0.),10.)); c+=uSunC*gl*2.4*uDay*shade*(1.-far*.6)*smoothstep(.15,.6,dep)*(1.-uRain); }
        float fw=vt(vW.xz*2.4+uTime*.2),fn=vt(vW.xz*.45+3.),fine=vt(vW.xz*7.+vec2(uTime*.25,0.));
        float wash=sin(uTime*.75+fn*7.)*.5+.5, line=.09+.22*wash+(fw-.5)*.16; float edge=smoothstep(line,line-.12,dep), rim=smoothstep(.085,.02,abs(dep-line)); float run=fract(uTime*.11+fn*1.3),out2=.25+run*1.15; float roll=smoothstep(.12,.0,abs(dep-out2+(fw-.5)*.26))*(1.-run)*smoothstep(.35,.62,fine*.5+fw*.5)*smoothstep(0.,.12,run);
        float foam=max(edge*(.34+.60*smoothstep(.40,.60,fine)),max(rim*smoothstep(.18,.42,fine*.6+fw*.4),roll*.9)); vec3 fc=mix(vec3(.20,.30,.32)+E*.20,(vec3(.80,.86,.86))*(uSunC*.6*shade+uAmb*1.4+.12)*1.25,uDay); c=mix(c,fc,clamp(foam,0.,1.)*mix(.5,.95,uDay));
        float a=mix(mix(.35,.44,uDay),.97,smoothstep(.0,mix(1.15,1.4,uDay),dep)); a*=smoothstep(0.,.05,dep+foam*.2); a=max(a,max(foam*.9,F*smoothstep(0.,.12,dep))); gl_FragColor=vec4(c,a); }` }));
  m.uniforms = u; m.receiveShadow = false; m.renderOrder = 1; return m;
}
export function beam(color, h = 26) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(.7, 1.5, h, 20, 1, true), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { c: { value: new THREE.Color(color) }, uTime: U.uTime },
    vertexShader: 'varying vec2 u; varying vec3 n,v; void main(){ u=uv; vec4 p=modelViewMatrix*vec4(position,1.); v=normalize(-p.xyz); n=normalize(normalMatrix*normal); gl_Position=projectionMatrix*p; }', fragmentShader: 'uniform vec3 c; uniform float uTime; varying vec2 u; varying vec3 n,v; void main(){ float f=pow(abs(dot(n,v)),2.); gl_FragColor=vec4(c*f*pow(1.-u.y,1.6)*(.5+.08*sin(uTime*2.+u.y*20.)),1.); }' }));
  m.layers.set(1); return m;
}

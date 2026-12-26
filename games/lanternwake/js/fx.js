/* Particles and water. */
import * as THREE from 'three';
import { U, VT } from './gfx.js';
import { TONE, SKY, EYE } from './paint.js';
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
    this.hot = true; const c = new THREE.Color(color);
    for (let k = 0; k < n; k++) { const i = this.i = (this.i + 1) % this.n, a = Math.random() * 6.283, b = Math.acos(2 * Math.random() - 1), s = speed * (.4 + Math.random() * .8), l = life * (.6 + Math.random() * .6);
      this.p.set([x, y, z], i * 3); this.v[i] = [Math.sin(b) * Math.cos(a) * s, Math.cos(b) * s, Math.sin(b) * Math.sin(a) * s, l, l, grav, c.r, c.g, c.b, size]; }
  }
  update(dt) {
    if (!this.hot) return; this.hot = false; /* no spark alive: nothing to move or send */
    for (let i = 0; i < this.n; i++) { const v = this.v[i]; if (v[3] <= 0) continue; this.hot = true; v[3] -= dt; if (v[3] <= 0) { this.p[i * 3 + 1] = -999; continue; } const d = 1 - dt * 1.4; v[1] -= v[5] * dt; for (let a = 0; a < 3; a++) { this.p[i * 3 + a] += v[a] * dt; v[a] *= d; } const f = v[3] / v[4]; this.c[i * 4] = v[6] * f; this.c[i * 4 + 1] = v[7] * f; this.c[i * 4 + 2] = v[8] * f; this.c[i * 4 + 3] = v[9] * (.5 + .5 * f); }
    this.pa.needsUpdate = this.ca.needsUpdate = true;
  }
}
/* Clear water: turquoise over the sand, blue where it is deep, light playing on the bed, and a line of foam that comes and goes at the edge. */
export function makeWater(moon) {
  const u = { ...TONE, uNz: U.uNz, uSea: U.uSea, uRain: U.uRain, uTime: U.uTime, uSize: U.uSize, uLFA: U.uLFA, uHgt: U.uHgt, uDay: U.uDay, uLit: U.uLit, uCld: U.uCld, uAmb: U.uAmb, uWind: U.uWind, tR: { value: null }, uRM: { value: new THREE.Matrix4() }, uMoon: { value: moon.clone().normalize() }, uSunC: { value: new THREE.Vector3(1, .9, .7) }, uSky: { value: new THREE.Vector3(.3, .5, .8) } };
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1100, 1100).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ uniforms: u, transparent: true, depthWrite: true,
    vertexShader: 'varying vec3 vW; void main(){ vec4 p=modelMatrix*vec4(position,1.); vW=p.xyz; gl_Position=projectionMatrix*viewMatrix*p; }',
    fragmentShader: /* glsl */`precision highp float; varying vec3 vW; uniform float uTime,uSize,uRain,uDay,uLit,uCld,uWind,p_dir,p_pool; uniform sampler2D uLFA,uHgt,tR,uNz,uSea; uniform mat4 uRM; uniform vec3 uMoon,p_key,p_shS,p_shA,p_sun; ${SKY} ${EYE} ${NOISE} ${VT}
      void main(){ vec2 q=vW.xz/uSize+.5; float dep=max(0.,-texture2D(uHgt,q).r); dep=mix(dep,3.4,smoothstep(.465,.497,max(abs(q.x-.5),abs(q.y-.5)))); vec3 V=normalize(cameraPosition-vW); float dist=distance(cameraPosition,vW),far=smoothstep(10.,60.,dist);
        /* long slow strokes that belong to the water, not to the eye: the low view lays them flat by itself */
        vec2 pq=mat2(.80,.60,-.60,.80)*vW.xz+(vec2(vt(vW.xz*.21+11.),vt(vW.xz*.21+37.))-.5)*2.4; float w1=vt(vW.xz*.55+vec2(uTime*.22,uTime*.10)),w2=vt(vW.xz*1.5-vec2(uTime*.26,-uTime*.17)+7.),h=w1*.62+w2*.38; vec2 wob=vec2(w2-.5,w1-.5); float amp=mix(.35,1.,smoothstep(.2,2.2,dep))*(.7+.3*min(uWind,2.));
        float drops=0.; if(uRain>.02) for(int i=0;i<3;i++){ vec2 g=vW.xz*(1.2+float(i)*.8)+float(i)*17.,id=floor(g),o=fract(g)-.5; float t=uTime*1.3+h1(id+3.)*9.; vec2 c=(h2(id+floor(t)*3.)-.5)*.5; float f=fract(t),l=length(o-c); drops+=smoothstep(.05,.0,abs(l-f*.40))*(1.-f)*uRain; }
        vec3 sea=texture2D(uSea,q).rgb; if(max(abs(q.x-.5),abs(q.y-.5))>.497) sea=vec3(1.,0.,0.); float d2=dep*(.75+.5*vt(vW.xz*.12+uTime*.01))+(h-.5)*.25;
        vec3 c0=mix(vec3(.56,.72,.56),vec3(.55,.83,.74),sea.r),c1=mix(vec3(.30,.56,.54),vec3(.27,.66,.68),sea.r),c2=mix(vec3(.19,.41,.47),vec3(.17,.48,.61),sea.r),c3=mix(vec3(.135,.29,.39),vec3(.12,.33,.52),sea.r);
        c0=mix(mix(c0,vec3(.60,.72,.75),sea.g),vec3(.52,.53,.36),sea.b); c1=mix(mix(c1,vec3(.40,.55,.61),sea.g),vec3(.38,.44,.31),sea.b); c2=mix(mix(c2,vec3(.26,.40,.48),sea.g),vec3(.26,.34,.27),sea.b); c3=mix(mix(c3,vec3(.18,.28,.38),sea.g),vec3(.18,.25,.22),sea.b);
        vec3 body=mix(c0,c1,smoothstep(.12,.42,d2)); body=mix(body,c2,smoothstep(.70,1.15,d2)); body=mix(body,c3,smoothstep(1.7,2.4,d2)); float weed=smoothstep(.56,.62,vt(vW.xz*.34+50.)*.65+vt(vW.xz*1.3+20.)*.35)*smoothstep(.45,.9,dep)*smoothstep(2.6,1.3,dep); body*=1.-weed*vec3(.24,.14,.12);
        float cl=uCld<=0.?1.:1.-uCld*.5*smoothstep(.555,.635,vt(vW.xz*.034+uTime*vec2(.044,.017))*.70+vt(vW.xz*.105+uTime*vec2(.050,.03))*.30); vec3 c=mix(body*p_shS*1.05+p_shA,body*p_key,.72*p_dir*cl); float bright=dot(p_key,vec3(.33))*(.35+.65*p_dir*cl);
        /* the picture of the other bank, broken up by the strokes */
        vec4 r=uRM*vec4(vW,1.); vec2 ru=r.xy/r.w+wob*vec2(.030,.075)*amp*(1.+drops); vec3 R=p_eye(min(texture2D(tR,clamp(ru,.002,.998)).rgb,vec3(3.))); float F=.10+.90*pow(1.-max(V.y,0.),3.2); F*=.55+.75*smoothstep(.35,.65,h+(vt(pq*vec2(.62,.95)+uTime*.08)-.5)*.5); F=clamp(F,0.,.92)*(1.-.4*uRain); c=mix(c,R,F);
        vec3 E=uLit>0.?texture2D(uLFA,q).rgb*uLit:vec3(0.); float m=max(E.r,max(E.g,E.b)); if(m>.004) c+=max(1.-c,0.)*(E/m)*(1.-exp(-m*.9))*p_pool*(.16+.34*smoothstep(.56,.60,vt(pq*vec2(1.3,1.9)+vec2(uTime*.10,uTime*.22))));
        /* the road of light under a low sun or the moon, and dabs of light by day */
        vec3 L=uDay>.05?p_sun:uMoon; float road=pow(max(dot(normalize(vec3(-V.x,0.,-V.z)),normalize(vec3(L.x,0.,L.z)+1e-4)),0.),mix(60.,26.,smoothstep(.5,.1,L.y))),dab=vt(pq*vec2(1.7,2.5)+vec2(uTime*.16,uTime*.28))*.6+vt(vW.xz*3.1-uTime*.3)*.4; float gl=smoothstep(.60-.20*road,.66-.20*road,dab)*(road*.95+.10*smoothstep(.15,.5,L.y)*(1.-far)); vec3 gc=mix(vec3(.80,.88,.97),mix(vec3(1.,.97,.88),vec3(1.,.86,.60),smoothstep(.45,.12,L.y)),smoothstep(.02,.2,uDay)); c=mix(c,gc,min(.92,gl)*(1.-uRain)*mix(.55,1.,uDay)*step(.02,dep)); c+=drops*.16*bright;
        /* foam: a torn white line that breathes in and out along the bank */
        /* metres from the bank, however steep it falls: still water has a pale shallow with a ragged edge, so that the shore is a line and not a mist */ float slp=clamp(length(vec2(dFdx(dep),dFdy(dep)))/max(length(vec2(length(dFdx(vW.xz)),length(dFdy(vW.xz)))),1e-4),.12,2.5),dm=dep/slp,px=.006+dist*.0014,shl=(.55*smoothstep(.62+px*2.,.62-px*2.,dm+(vt(vW.xz*2.1+60.)-.5)*.60)+.45*smoothstep(.27+px*2.,.27-px*2.,dm+(vt(vW.xz*3.3)-.5)*.30))*smoothstep(1.,.8,dep)*(1.-smoothstep(.35,.75,sea.r))*smoothstep(40.,20.,dist); c=mix(c,mix(c,c0*(p_shS*1.0+p_shA+p_key*.55*p_dir*cl),.66),shl);
        float fn=vt(vW.xz*.45+3.),fw=vt(vW.xz*2.4+uTime*.2),wash=sin(uTime*.75+fn*7.)*.5+.5,line=.10+.20*wash+(fw-.5)*.18; float foam=max(smoothstep(line,line-.03,dep)*smoothstep(.40,.46,vt(vW.xz*5.+uTime*.2)*.6+.25),smoothstep(.030,.018,abs(dep-line-.07))*smoothstep(.36,.44,fw)); float run=fract(uTime*.11+fn*1.3); foam=max(foam,smoothstep(.035,.02,abs(dep-.25-run*1.1+(fw-.5)*.26))*(1.-run)*step(.5,fw)*.8*sea.r); /* a pond has no surf: only a soft pale lip where it meets the bank */ foam=mix(foam*.10+.85*smoothstep(.034+px,.034-px,abs(dm-.09-.04*wash-(fw-.5)*.10))*smoothstep(.30,.37,fw)*step(dep,.6)*smoothstep(40.,22.,dist),foam,smoothstep(.35,.75,sea.r)); vec3 fc=vec3(.97,.97,.94)*mix(p_shS*1.5+p_shA,p_key,p_dir*cl*.8+.1); c=mix(c,min(fc,1.),foam*.9);
        float a=mix(.42,.97,smoothstep(.0,1.25,dep)); /* the rim of the water is torn, not cut */ float rim=smoothstep(0.,.030,dep-fw*.045); a*=mix(rim,smoothstep(0.,.03,dep+foam*.2),smoothstep(.35,.75,sea.r)); a=max(a,max(foam*.95,F*smoothstep(.02,.55,dep))); a=max(a,shl*.42*rim); gl_FragColor=vec4(p_lin(c),a); }` }));
  m.uniforms = u; m.receiveShadow = false; m.renderOrder = 1; return m;
}
export function beam(color, h = 26) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(.7, 1.5, h, 20, 1, true), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { c: { value: new THREE.Color(color) }, uTime: U.uTime },
    vertexShader: 'varying vec2 u; varying vec3 n,v; void main(){ u=uv; vec4 p=modelViewMatrix*vec4(position,1.); v=normalize(-p.xyz); n=normalize(normalMatrix*normal); gl_Position=projectionMatrix*p; }', fragmentShader: 'uniform vec3 c; uniform float uTime; varying vec2 u; varying vec3 n,v; void main(){ float f=pow(abs(dot(n,v)),2.); gl_FragColor=vec4(c*f*pow(1.-u.y,1.6)*(.5+.08*sin(uTime*2.+u.y*20.)),1.); }' }));
  m.layers.set(1); return m;
}

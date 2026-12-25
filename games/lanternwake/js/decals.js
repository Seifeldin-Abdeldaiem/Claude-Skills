/* Clean combat shapes: one draw call for every ring, arc, warning, flash and bolt. Drawn as crisp coloured shapes, not as light, so they stay readable on a bright floor. */
import * as THREE from 'three';
import { U } from './gfx.js';

/* flat kinds lie on the ground and point where rot says; the rest face the camera */
export const D = { ring: 0, disc: 1, cone: 2, mark: 3, well: 4, line: 5, slash: 6, rune: 7, star: 10, orb: 11, beam: 12, puff: 13 };
const FRAG = /* glsl */`precision highp float; uniform float uTime; varying vec2 q; varying vec4 vB,vC;
  float h(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
  float n2(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y); }
  float edge(float d,float w){ float a=fwidth(d)*1.2; return smoothstep(w+a,w-a,d); }
  void main(){ float k=floor(vB.x+.5),t=vB.y,p=vB.w,r=length(q),an=atan(q.x,q.y); vec3 c=vC.rgb; float a=0.,g=1.4,o=1.;
    if(k<.5){ float R=1.-pow(1.-t,2.6),w=.055*(1.-t)+.005; a=edge(abs(r-R*.9),w)*(1.-t*t); a+=smoothstep(.35,0.,abs(r-R*.82))*step(r,R*.9)*.22*(1.-t); g=1.5; }
    else if(k<1.5){ float in1=edge(r,.97),bd=edge(abs(r-.945),.028),fl=edge(r,t*.95); a=in1*.20+in1*fl*.26+bd*.95; g=1.+bd*1.1+fl*smoothstep(.12,0.,abs(r-t*.95))*1.2; }
    else if(k<2.5){ float dA=(abs(an)-p)*r,in1=edge(r,.97)*edge(dA,0.),bd=in1*(1.-edge(r,.925)*edge(dA,-.035)),fl=edge(r,t*.96); a=in1*.18+in1*fl*.28+bd*.9; g=1.+bd*1.1+in1*fl*smoothstep(.12,0.,abs(r-t*.95))*1.2; }
    else if(k<3.5){ float s=an+uTime*.9,seg=abs(fract(s/1.5708)-.5); a=edge(abs(r-.86),.030)*smoothstep(.36,.33,seg)+edge(abs(r-.70),.013)*.55; float tk=abs(fract((s+.785)/1.5708)-.5)*r; a+=edge(tk,.055*(1.-r)*3.)*step(.78,r)*step(r,1.); g=1.7; }
    else if(k<4.5){ float bd=edge(abs(r-.95),.020)+edge(abs(r-.86),.007)*.7; float pt=abs(cos((an+uTime*.25)*4.)),pr=.30+.42*pow(pt,.7); float pe=edge(abs(r-pr),.012)*.8; float sw=n2(vec2(an*2.+uTime*.5,r*6.-uTime*1.6)); a=(bd+pe+edge(r,.95)*(.10+.16*smoothstep(.55,.9,sw)))*min(1.,min(t*9.,(1.-t)*6.)); g=1.5; }
    else if(k<5.5){ vec2 e=abs(q); float w=p,in1=edge(e.x,w)*edge(e.y,.98),bd=in1*(1.-edge(e.x,w-.05)*edge(e.y,.95)),fl=step(q.y*.5+.5,t); a=in1*.18+in1*fl*.26+bd*.9; float ch=abs(fract(q.y*3.-abs(q.x)*1.6-uTime*1.8)-.5); a+=in1*edge(ch,.10)*.35; g=1.+bd; }
    else if(k<6.5){ float dir=sign(p),W=abs(p)>2.5?3.1:1.42,hd=mix(-W,W,1.-pow(1.-min(t*1.7,1.),2.2)),s=an*dir,back=(hd-s)/(W*1.55); float tr=clamp(1.-back,0.,1.)*step(s,hd+.02)*step(0.,back+.02); float th=.30*pow(tr,1.4)*(1.-smoothstep(.45,1.,t)*.8)+.002,mid=.80,ou=mid+.12; float body=edge(abs(r-(ou-th*.5)),th*.5)*step(.001,tr); float hot=edge(abs(r-(ou-th*.12)),th*.12)*step(.001,tr); a=body*(.35+.65*tr)*(1.-smoothstep(.6,1.,t)); c=mix(c,vec3(1.,.97,.88),hot*.9+smoothstep(.75,1.,tr)*.35); g=1.5+hot*1.8; }
    else if(k<7.5){ vec2 e=abs(q); float m=max(e.x,e.y),bd=edge(abs(m-.86),.035),dm=edge(abs(e.x+e.y-.52),.045),ct=edge(r,.13); a=bd*.8+dm*.9+ct+edge(m,.86)*.16; a*=mix(.30,1.,t); g=mix(.7,1.8,t); }
    else if(k<10.5){ float f=1.-t; vec2 e=abs(q)/max(f,.02); float s1=edge(e.x*e.y*14.+max(e.x,e.y)*.12,.12); vec2 d=abs(mat2(.707,.707,-.707,.707)*q)/max(f*.55,.02); float s2=edge(d.x*d.y*14.+max(d.x,d.y)*.12,.12); a=max(s1,s2)*step(max(e.x,e.y),1.); a=max(a,edge(r,.16*f)); c=mix(c,vec3(1.,.98,.92),smoothstep(.45,0.,r)); g=3.; }
    else if(k<11.5){ float core=edge(r,.34+.03*sin(uTime*30.)),hl=smoothstep(1.,.25,r); a=max(core,hl*hl*.55); c=mix(c,vec3(1.,.98,.90),core*.8); g=1.4+core*2.; o=mix(.25,1.,core); }
    else if(k<12.5){ float f=1.-t,w=.34*f*f+.015,x=abs(q.x)/w; a=smoothstep(1.,.75,x)*smoothstep(1.,.2,q.y)*(1.-t*t)*.85; c=mix(c,vec3(1.,.98,.95),smoothstep(.5,.35,x)*.8); g=1.35; o=.9; }
    else { float n=n2(q*3.+p*7.)*.45; a=smoothstep(.95,.55,r+n*(.4+t))*pow(1.-t,1.5)*.6; g=.9; }
    a=clamp(a,0.,1.)*vC.a; if(a<.004) discard; gl_FragColor=vec4(c*a*g,a*o); }`;

export class Decals {
  constructor(max = 150) {
    this.max = max; this.live = []; this.now = [];
    const g = new THREE.InstancedBufferGeometry(), b = new THREE.PlaneGeometry(2, 2); g.index = b.index; g.setAttribute('position', b.attributes.position);
    const at = n => { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); return a; }; this.A = at('iA'); this.B = at('iB'); this.C = at('iC'); g.instanceCount = 0; this.g = g;
    this.m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { uTime: U.uTime }, fragmentShader: FRAG,
      vertexShader: `attribute vec4 iA,iB,iC; varying vec2 q; varying vec4 vB,vC; void main(){ q=position.xy; vB=iB; vC=iC; vec3 w; float s=sin(iB.z),c=cos(iB.z);
        if(iB.x<9.5){ vec2 l=q*iA.w; float tilt=0.; if(iB.x>4.5&&iB.x<5.5) l.x=q.x*iA.w; if(iB.x>5.5&&iB.x<6.5&&abs(iB.w)<2.5) tilt=.20*sign(iB.w)*q.x*iA.w; w=iA.xyz+vec3(l.x*c+l.y*s,tilt,l.y*c-l.x*s); }
        else { vec3 r=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]),u=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]); if(iB.x>11.5&&iB.x<12.5){ u=vec3(0.,1.,0.); w=iA.xyz+r*q.x*iA.w*.5+u*(q.y+1.)*iA.w*1.6; } else { vec2 l=vec2(q.x*c-q.y*s,q.x*s+q.y*c)*iA.w; w=iA.xyz+r*l.x+u*l.y; } }
        gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }` }));
    this.m.frustumCulled = false; this.m.layers.set(1); this.m.renderOrder = 3; this.c = new THREE.Color();
  }
  /* a shape that plays once */
  play(kind, x, y, z, size, color, life = .4, rot = 0, par = 0, alpha = 1, grow = 0) { this.live.push({ kind, x, y, z, size, c: this.c.set(color).toArray(), life, t: 0, rot, par, alpha, grow }); if (this.live.length > 90) this.live.shift(); }
  /* a shape for this frame only, for things the game keeps track of itself */
  hold(kind, x, y, z, size, color, t = 0, rot = 0, par = 0, alpha = 1) { this.now.push({ kind, x, y, z, size, c: this.c.set(color).toArray(), k: t, rot, par, alpha }); }
  update(dt) {
    for (let i = this.live.length - 1; i >= 0; i--) { const d = this.live[i]; d.t += dt; if (d.t >= d.life) this.live.splice(i, 1); }
    let n = 0; const put = (d, t) => { if (n >= this.max) return; this.A.setXYZW(n, d.x, d.y, d.z, d.size * (1 + (d.grow || 0) * t)); this.B.setXYZW(n, d.kind, t, d.rot, d.par); this.C.setXYZW(n, d.c[0], d.c[1], d.c[2], d.alpha); n++; };
    for (const d of this.now) put(d, d.k); for (const d of this.live) put(d, d.t / d.life); this.now.length = 0;
    this.g.instanceCount = n; this.m.visible = n > 0; this.A.needsUpdate = this.B.needsUpdate = this.C.needsUpdate = true;
  }
}

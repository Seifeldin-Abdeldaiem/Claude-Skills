/* All surface materials are generated on the GPU at start-up: 22 tileable layers of albedo+height and normal+roughness. */
import * as THREE from 'three';
import { rng } from './mb.js';

const NOISE = /* glsl */`
float h1(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec2 h2(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973)); q+=dot(q,q.yzx+33.33); return fract((q.xx+q.yz)*q.zy); }
float vn(vec2 p,vec2 per){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(h1(mod(i,per)),h1(mod(i+vec2(1,0),per)),f.x),mix(h1(mod(i+vec2(0,1),per)),h1(mod(i+1.,per)),f.x),f.y); }
float fbm(vec2 p,vec2 per){ float s=0.,a=.5; for(int i=0;i<5;i++){ s+=a*vn(p,per); p*=2.; per*=2.; a*=.5; } return s; }
vec4 voro(vec2 p,vec2 per){ vec2 n=floor(p),f=fract(p); float a=9.,b=9.; vec2 id=vec2(0);
  for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){ vec2 g=vec2(i,j),c=mod(n+g,per); vec2 r=g+h2(c+7.)*.8+.1-f; float d=dot(r,r); if(d<a){b=a;a=d;id=c;}else if(d<b)b=d; }
  a=sqrt(a);b=sqrt(b); return vec4(a,b-a,h1(id+3.),h1(id+11.)); }`;

const LAYERS = /* glsl */`
precision highp float; uniform int uL; varying vec2 vUv; ${NOISE}
/* painted strokes: grass blades and small leaves laid over one another. Returns shade along the stroke, height, a random number, and how much of it is there */
vec4 strokes(vec2 u,float P,float L,float W,float seed,float lean){ vec2 n=floor(u*P),f=fract(u*P); vec4 r=vec4(0.); for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){ vec2 g=vec2(i,j),c=mod(n+g,P)+seed; vec2 o=h2(c)*.9; float k=h1(c+5.),a=(h1(c+9.)-.5)*lean; vec2 d=f-g-o; d=mat2(cos(a),sin(a),-sin(a),cos(a))*d; float t=d.y/L+.5; if(t<0.||t>1.) continue; float w=W*sin(pow(t,.7)*3.1416)+.002; float m=smoothstep(w,w*.55,abs(d.x)); if(m>.02&&k>r.y) r=vec4(t+.22*smoothstep(-.6,.6,d.x/w),k,h1(c+13.),m); } return r; }
void main(){
  vec2 u=vUv; vec3 c=vec3(.8); float h=.5; float n=fbm(u*6.,vec2(6.)), f=fbm(u*32.,vec2(32.));
  vec2 w=vec2(fbm(u*8.,vec2(8.)),fbm(u*8.+31.,vec2(8.)))-.5;
  if(uL==0){ c=vec3(.84+.16*f); h=f*.2; }
  else if(uL==1||uL==22){ /* hand-laid stone: small setts in uneven courses, or long worn slabs for the main walks */
    bool sl=uL==22; float R=sl?5.:15.,K=sl?3.:10.; vec2 q=u; q.y+=(fbm(u*4.,vec2(4.))-.5)*(sl?.010:.022); q.x+=(fbm(u*5.+17.,vec2(5.))-.5)*.014; float y=q.y*R,r=mod(floor(y),R),x=q.x*K+h1(vec2(r,3.))*K; float i=floor(x);
    #define J(k) (h1(vec2(mod(k,K),r+7.))*.56-.28)
    if(x<i+J(i)) i-=1.; else if(x>i+1.+J(i+1.)) i+=1.; float x0=i+J(i),x1=i+1.+J(i+1.); vec2 id=vec2(mod(i,K),r); float k1=h1(id+21.),k2=h1(id+43.),k3=h1(id+67.);
    vec2 hs=vec2((x1-x0)/K,1./R)*.5, p=vec2(x-(x0+x1)*.5,0.)/vec2(K,1.); p.y=(fract(y)-.5)/R; hs-=(sl?.0022:.0034)+k3*.0014; float rr=sl?.010:.016; vec2 dq=abs(p)-hs+rr; float d=length(max(dq,0.))+min(max(dq.x,dq.y),0.)-rr; d+=(f-.5)*(sl?.004:.007);
    float e=smoothstep(.0016,-.0022,d),dm=smoothstep(.0,sl?-.016:-.024,d); float wear=fbm(u*3.+5.,vec2(3.)); h=e*(.50+.16*k1+.24*dm)+f*.10+(1.-e)*.10*n;
    vec3 s=mix(vec3(.42,.34,.29),vec3(.56,.44,.33),k1); s=mix(s,vec3(.33,.35,.40),step(.74,k2)*.8); s=mix(s,vec3(.56,.35,.26),step(k2,.20)*.7); s*=.78+.30*f+.16*dm+.10*k3; s=mix(s,vec3(.27,.31,.17),smoothstep(.62,.78,n+f*.25-dm*.12)*.45);
    vec3 j=mix(vec3(.20,.145,.10),vec3(.15,.20,.08),smoothstep(.50,.72,wear)); c=mix(j*(.7+.6*f),s,e); }
  else if(uL==2){ vec4 v=voro(u*20.,vec2(20.)); float p=step(.90,v.z)*smoothstep(.40,.26,v.x); vec4 g=voro(u*7.+w*1.2,vec2(7.)); float trod=smoothstep(.30,.72,n); h=n*.55+f*.25+p*.35;
    c=mix(vec3(.20,.085,.034),vec3(.46,.235,.092),n*.75+f*.35)*(.80+.34*f); c=mix(c,vec3(.56,.315,.13),trod*.30); c*=.90+.16*smoothstep(0.,.2,g.y); c=mix(c,mix(vec3(.30,.24,.20),vec3(.50,.38,.27),v.w)*(.8+.4*f)*(1.-.35*smoothstep(.18,.34,v.x)),p); }
  else if(uL==3){ c=mix(vec3(.018,.052,.018),vec3(.050,.115,.026),n); h=.1; for(int k=0;k<3;k++){ float fk=float(k); vec4 s=strokes(u+w*.010,17.+fk*6.,1.10,.105,fk*41.,2.6); vec3 g=mix(vec3(.030,.090,.022),mix(vec3(.105,.255,.040),vec3(.205,.300,.045),s.z),s.x); g*=.72+.42*s.y; c=mix(c,g,s.w); h=mix(h,.25+.2*fk+.25*s.x,s.w); } c*=.80+.40*n; }
  else if(uL==4){ c=mix(vec3(.030,.052,.018),vec3(.070,.110,.030),n)*(.7+.6*f); h=n*.2; for(int k=0;k<3;k++){ float fk=float(k); vec4 s=strokes(u+w*.02,11.+fk*5.,.72-.08*fk,.17,fk*57.+7.,6.28); bool dry=s.z>.80-.10*fk; vec3 g=dry?mix(vec3(.105,.050,.018),vec3(.30,.150,.045),s.x):mix(vec3(.022,.080,.032),mix(vec3(.080,.235,.055),vec3(.165,.275,.045),s.z),s.x); g*=.70+.45*s.y; c=mix(c,g,s.w*step(.28,s.y)); h=mix(h,.2+.2*fk+.2*s.x,s.w); } c*=.72+.5*n; }
  else if(uL==5){ float r=sin((u.y*22.+w.x*3.2+w.y*1.4)*6.2832)*.5+.5; vec4 v=voro(u*26.,vec2(26.)); float sh=step(.965,v.z)*smoothstep(.34,.2,v.x); h=r*.22+f*.2+n*.2+sh*.4; c=mix(vec3(.52,.315,.135),vec3(.80,.545,.275),r*.30+n*.62)*(.86+.22*f); c=mix(c,mix(vec3(.80,.70,.58),vec3(.62,.36,.26),v.w),sh); }
  else if(uL==6){ /* broken stone: a few big faces with soft worn edges, chips and brush marks, only here and there a real crack */
    vec4 a=voro(u*3.+w*1.1,vec2(3.)),b=voro(u*9.+w*1.6,vec2(9.)); float cr=mix(1.,smoothstep(-.02,.22,a.y),smoothstep(.46,.66,n)*.8),c2=mix(1.,smoothstep(.0,.16,b.y),smoothstep(.50,.72,f)*.6); float br=fbm(vec2(u.x*5.+w.x*2.,u.y*22.+w.y*4.),vec2(5.,22.));
    h=(1.-a.x)*.42+a.z*.22+b.z*.10*c2+f*.16+br*.16; h*=.75+.25*cr; c=mix(vec3(.60,.60,.63),vec3(.76,.73,.69),a.z*.6+b.w*.4)*(.62+.30*f+.36*br)*(.72+.28*cr)*(.85+.15*c2)*(1.06-.24*a.x); }
  else if(uL==7){ float g=fbm(vec2(u.x*5.+w.x*.8,u.y*46.+w.x*5.),vec2(5.,46.)); float k=fbm(vec2(u.x*3.,u.y*120.),vec2(3.,120.)); h=g*.55+k*.3; c=vec3(1.,.95,.88)*(.42+.55*g+.28*k); c*=1.-.45*smoothstep(.62,.75,k); }
  else if(uL==8){ h=n*.25+f*.2; c=vec3(1.,.97,.92)*(.72+.18*n+.18*f); c*=1.-.22*smoothstep(.55,.8,fbm(u*vec2(12.,3.),vec2(12.,3.))); }
  else if(uL==9){ vec2 q=u*vec2(10.,10.); float col=floor(q.x); float row=fract(q.y); vec2 id=mod(floor(q),10.); float r1=h1(id+5.); float arch=1.-abs(fract(q.x)-.5)*2.;
    float lip=smoothstep(0.,.10,row); h=(1.-row)*.65*lip+.18*arch+f*.08; c=vec3(.80,.90,.92)*(.58+.42*r1)*(.55+.45*lip)*(.72+.4*f); c=mix(c,vec3(.55,.62,.35),smoothstep(.62,.8,n)*.45); }
  else if(uL==10){ float r=pow(sin(u.x*8.*6.2832)*.5+.5,1.4); h=r*.8+f*.25; c=mix(vec3(.13,.08,.055),vec3(.33,.21,.14),r*.7+f*.3); }
  else if(uL==11){ float s=fbm(vec2(u.x*90.,u.y*7.),vec2(90.,7.)); float r=fract(u.y*5.+w.x*.3); h=s*.6+(1.-r)*.35; c=vec3(1.,.90,.68)*(.38+.62*s)*(.65+.35*smoothstep(0.,.12,r)); }
  else if(uL==12){ vec2 q=u*96.*6.2832; float t=sin(q.x)*sin(q.y)*.5+.5; h=t*.25+n*.4; c=vec3(.80+.12*t+.14*n); }
  else if(uL==13){ float s=fbm(vec2(u.x*6.+w.x*2.,u.y*34.+w.y*7.),vec2(6.,34.)); vec4 v=voro(vec2(u.x*7.,u.y*22.)+w*2.,vec2(7.,22.)); h=s*.5+smoothstep(0.,.3,v.y)*.45; c=vec3(1.,.93,.85)*(.35+.5*s+.3*smoothstep(0.,.25,v.y)); }
  else if(uL==21){ float s=fbm(vec2(u.x*70.+w.x*7.,u.y*9.+w.y*2.),vec2(70.,9.)),t=fbm(vec2(u.x*26.+w.x*5.,u.y*6.),vec2(26.,6.)); h=s*.7+t*.3; c=vec3(1.,.97,.93)*(.42+.52*s+.34*t); }
  else if(uL==20){ vec2 q=u*vec2(16.,20.); float col=floor(q.x); vec2 g=vec2(fract(q.x)-.5,fract(q.y+abs(fract(q.x)-.5)*.9)-.5); float st=smoothstep(.5,.1,abs(g.y))*smoothstep(.52,.2,abs(g.x)); h=st*.8+f*.15; c=vec3(.45+.55*st+.1*f); }
  else { /* woven textiles: height above .6 marks the dyed motif */
    float t=(sin(u.x*402.12)*sin(u.y*402.12))*.5+.5, m=0.;
    if(uL==14){ vec2 q=u*vec2(6.,12.); for(int k=2;k>=0;k--){ float r=floor(q.y)+float(k)-0.; float ox=mod(r,2.)*.5; vec2 g=vec2(fract(q.x+ox)-.5,(q.y-r)*.5); float d=length(g); if(d<.5&&g.y>-.0+(-.5)) { m=smoothstep(.05,.02,abs(fract(d*6.+.25)-.5)-.14); } } }
    else if(uL==15){ vec2 q=u*vec2(5.,5.); vec2 g=abs(fract(q)-.5); float a=min(g.x,g.y),b=abs(g.x-g.y),d=abs(g.x+g.y-.5); m=smoothstep(.045,.025,min(min(a,b),min(d,min(abs(g.x*2.+g.y-.5),abs(g.y*2.+g.x-.5))))); }
    else if(uL==16){ for(int j=-1;j<=1;j++)for(int i=-1;i<=1;i++){ vec2 c0=floor(u*5.)+vec2(i,j); vec2 id=mod(c0,5.); vec2 g=u*5.-c0-.5-(h2(id+3.)-.5)*.6; float R=.20+.16*h1(id+9.); float a=atan(g.y,g.x)+h1(id)*6.28,d=length(g)/R; float p=.72+.28*cos(a*5.); p*=1.-.18*smoothstep(.9,1.,cos(a*5.)); m=max(m,smoothstep(p,p-.12,d)*(1.-smoothstep(.2,.12,d))); } }
    else if(uL==17){ float x=fract(u.x*8.); m=smoothstep(.02,.0,abs(x-.35)-.09)+smoothstep(.02,.0,abs(x-.62)-.025)+smoothstep(.02,.0,abs(x-.12)-.02); }
    else if(uL==18){ vec2 q=floor(u*10.); m=mod(q.x+q.y,2.); }
    else { vec2 q=u*vec2(8.,4.); float col=floor(q.x); float x=fract(q.x)-.5; float y=fract(q.y+mod(col,2.)*.5+abs(x)*.55); m=smoothstep(.02,.0,abs(y-.3)-.2)*step(.03,abs(x)); }
    m=clamp(m,0.,1.); h=m*.62+t*.12+n*.2+(1.-m)*.04; c=vec3(.80+.12*t+.16*n); }
  gl_FragColor=vec4(sqrt(clamp(c,0.,1.)),clamp(h,0.,1.));
}`;
const NORMALS = /* glsl */`
precision highp float; uniform sampler2D tA; uniform int uL; uniform float uE; varying vec2 vUv;
void main(){ float e=uE,g=1./512.; float h=texture2D(tA,vUv).a;
  float dx=texture2D(tA,vUv+vec2(e,0)).a-texture2D(tA,vUv-vec2(e,0)).a, dy=texture2D(tA,vUv+vec2(0,e)).a-texture2D(tA,vUv-vec2(0,e)).a;
  float k=uL==1?3.6:uL==22?2.6:uL==9?5.:uL==6?4.5:uL==13?5.:uL==0?1.:uL==8?1.5:uL==12?1.2:uL>=14&&uL<20?.8:uL==21?1.6:3.;
  k*=g/e; vec3 n=normalize(vec3(-dx*k,-dy*k,1.)); float av=0.; for(int i=0;i<8;i++){ float a=float(i)*.785; av+=texture2D(tA,vUv+vec2(cos(a),sin(a))*g*7.).a; }
  float cav=clamp(1.+(h-av/8.)*2.2,.35,1.15);
  float r=uL==1||uL==22?.74-.22*h:uL==9?.5:uL==7?.72:uL==6?.8:.92; gl_FragColor=vec4(n.xy*.5+.5,r,cav/1.15); }`;

/* 256 x 256 random values. vt() in gfx.js reads smooth noise from it with a single texture read. */
export function noiseTex() {
  const R = rng(4242), n = 256, d = new Uint8Array(n * n); for (let i = 0; i < d.length; i++) d[i] = R() * 256;
  const t = new THREE.DataTexture(d, n, n, THREE.RedFormat, THREE.UnsignedByteType); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.unpackAlignment = 1; t.needsUpdate = true; return t;
}
export function buildLayers(renderer, size = 512) {
  /* drawn and copied inside the graphics card. Reading the pictures back to send them up again cost three seconds of waiting */
  const S = size, n = 23, gl = renderer.getContext(), props = renderer.properties, out = [0].map(() => {
    const t = new THREE.DataArrayTexture(null, S, S, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = true; t.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy()); t.source.dataReady = false; t.needsUpdate = true; renderer.initTexture(t); return t;
  });
  const keep = (t, i) => { renderer.state.activeTexture(gl.TEXTURE0); renderer.state.bindTexture(gl.TEXTURE_2D_ARRAY, props.get(t).__webglTexture); gl.copyTexSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, 0, 0, S, S); };
  const opt = { depthBuffer: false, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping };
  const ra = new THREE.WebGLRenderTarget(S, S, opt);
  const vs = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy*2.,0.,1.); }';
  const ma = new THREE.ShaderMaterial({ vertexShader: vs, fragmentShader: LAYERS, uniforms: { uL: { value: 0 } }, blending: THREE.NoBlending, depthTest: false });
  const q = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), ma); q.frustumCulled = false;
  const sc = new THREE.Scene(); sc.add(q); const cam = new THREE.Camera();
  for (let i = 0; i < n; i++) {
    ma.uniforms.uL.value = i;
    q.material = ma; renderer.setRenderTarget(ra); renderer.render(sc, cam);
    keep(out[0], i);
  }
  renderer.setRenderTarget(null); ra.dispose(); ma.dispose();
  for (const t of out) { renderer.state.bindTexture(gl.TEXTURE_2D_ARRAY, props.get(t).__webglTexture); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); } renderer.state.unbindTexture();
  /* the mean colour of each layer, so that the pattern can be kept faint without a second look at the texture */
  const mean = Array.from({ length: n }, () => new THREE.Vector3(1, 1, 1)), rt = new THREE.WebGLRenderTarget(n, 1, { depthBuffer: false }), mm = new THREE.ShaderMaterial({ vertexShader: vs, fragmentShader: 'precision highp sampler2DArray; uniform sampler2DArray t; varying vec2 vUv; void main(){ gl_FragColor=vec4(textureLod(t,vec3(.5,.5,floor(vUv.x*' + n + '.)),12.).rgb,1.); }', uniforms: { t: { value: out[0] } }, blending: THREE.NoBlending, depthTest: false }), px = new Uint8Array(n * 4);
  q.material = mm; renderer.setRenderTarget(rt); renderer.render(sc, cam); renderer.readRenderTargetPixels(rt, 0, 0, n, 1, px); renderer.setRenderTarget(null); for (let i = 0; i < n; i++) mean[i].set(px[i * 4] / 255, px[i * 4 + 1] / 255, px[i * 4 + 2] / 255); rt.dispose(); mm.dispose(); return [out[0], mean];
}

/* Leaf atlas, 4x3 cells: broad, small, pine, bamboo / fern, blossom, ginkgo, lily / one large leaf, one flower head, ivy, flower spike */
export const CELL = { broad: 0, small: 1, pine: 2, bamboo: 3, fern: 4, blossom: 5, ginkgo: 6, lily: 7, single: 8, head: 9, ivy: 10, spire: 11 };
export function leafAtlas() {
  const S = 384, W = S * 4, H = S * 3, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d', { willReadFrequently: true }), R = rng(5);
  const grey = (v, warm = 0) => `rgb(${Math.min(255, v + warm) | 0},${v | 0},${Math.max(0, v - 18 - warm) | 0})`;
  const leaf = (x, y, a, len, wd, v, rib = true) => {
    g.save(); g.translate(x, y); g.rotate(a);
    const gr = g.createLinearGradient(0, 0, len, 0); gr.addColorStop(0, grey(v * .55)); gr.addColorStop(.55, grey(v * .9)); gr.addColorStop(1, grey(Math.min(255, v * 1.12), 6));
    g.fillStyle = gr; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(len * .35, -wd, len, 0); g.quadraticCurveTo(len * .35, wd, 0, 0); g.fill();
    if (rib) { g.strokeStyle = `rgba(20,24,10,.35)`; g.lineWidth = 2; g.beginPath(); g.moveTo(4, 0); g.lineTo(len * .9, 0); g.stroke(); }
    g.restore();
  };
  /* a painted leaf: dark rim where it lies over the next one, one half in the light, pale rib, bright tip */
  const bold = (x, y, a, len, wd, v, belly = .42) => {
    const side = (s, k, grow) => { g.beginPath(); g.moveTo(-grow, 0); g.bezierCurveTo(len * belly * .5, s * (wd + grow) * 1.25, len * (belly + .25), s * (wd + grow) * 1.05, len + grow * 1.6, 0); g.closePath(); g.fillStyle = k; g.fill(); };
    const ramp = q => { const r = g.createLinearGradient(0, 0, len, 0); r.addColorStop(0, grey(v * q * .42)); r.addColorStop(.4, grey(v * q * .82)); r.addColorStop(1, grey(Math.min(255, v * q * 1.16), 8)); return r; };
    g.save(); g.translate(x, y); g.rotate(a); side(1, grey(v * .30), 2.6); side(-1, grey(v * .30), 2.6); const up = Math.cos(a) > 0 ? -1 : 1; side(up, ramp(1.08), 0); side(-up, ramp(.78), 0);
    g.strokeStyle = grey(Math.min(255, v * 1.18), 10); g.lineWidth = Math.max(1.4, len * .022); g.beginPath(); g.moveTo(len * .06, 0); g.lineTo(len * .86, 0); g.stroke(); g.restore();
  };
  const cell = (i, f) => { g.save(); g.translate((i % 4) * S, (i / 4 | 0) * S); g.beginPath(); g.rect(4, 4, S - 8, S - 8); g.clip(); f(); g.restore(); };
  const c = S / 2;
  /* a spray of large leaves in three rings, darkest behind */
  cell(0, () => { for (const [n, r0, len, wd, v0, v1, off] of [[13, .20, .27, .070, 62, 96, 0], [11, .13, .27, .074, 104, 140, .3], [8, .055, .25, .072, 150, 188, .1], [5, .01, .20, .062, 196, 236, .5]]) for (let i = 0; i < n; i++) { const a = (i + off + (R() - .5) * .5) / n * 6.283, q = r0 * (.85 + R() * .3); bold(c + Math.cos(a) * q * S, c + Math.sin(a) * q * S, a + (R() - .5) * .7, len * S * (.82 + R() * .3), wd * S * (.85 + R() * .3), v0 + R() * (v1 - v0)); } });
  /* a brushful of fine leaves, each on its own, with air between them; one half of each lies in the light, so that right before the eye it is a leaf and no scrap of paper */
  for (let i = 0; i < 150; i++) R();
  cell(1, () => { const R = rng(23); for (let i = 0; i < 56; i++) { const a = i * 2.39996 + R() * .5, d = Math.sqrt((i + .5) / 56) * 146, l = 21 + R() * 19, v = 150 + R() * 96; g.save(); g.translate(c, c); g.rotate(a); g.translate(d, 0); g.rotate((R() - .5) * 2.2); for (const s of [-1, 1]) { g.fillStyle = grey(Math.min(255, v * (s < 0 ? 1.07 : .86))); g.beginPath(); g.moveTo(-l * .62, 0); g.quadraticCurveTo(-l * .02, s * l * .52, l * .82, 0); g.closePath(); g.fill(); } g.restore(); } });
  /* a bough of fir: twigs to both sides, each thick with short soft needles, pale at the ends */
  cell(2, () => { const x0 = c, y0 = S * .03, bough = (x, y, a, len, v, w) => { const dx = Math.cos(a), dy = Math.sin(a); for (let s = 0; s <= 1; s += .055) for (const sd of [-1, 1]) { const px = x + dx * len * s, py = y + dy * len * s, l = w * (1.05 - s * .62) * (.8 + R() * .4), q = a + sd * (1.0 - s * .35 + (R() - .5) * .3), ex = px + Math.cos(q) * l, ey = py + Math.sin(q) * l, k = v * (.62 + s * .55) * (.86 + R() * .28); g.lineCap = 'round'; g.strokeStyle = grey(k * .42); g.lineWidth = 9.5; g.beginPath(); g.moveTo(px, py); g.lineTo(ex, ey); g.stroke(); const gr = g.createLinearGradient(px, py, ex, ey); gr.addColorStop(0, grey(k * .6)); gr.addColorStop(1, grey(Math.min(255, k * 1.25))); g.strokeStyle = gr; g.lineWidth = 5.6; g.beginPath(); g.moveTo(px, py); g.lineTo(ex, ey); g.stroke(); } };
    for (let k = 7; k >= 0; k--) { const f = k / 7, y = y0 + S * (.06 + f * .56), l = S * (.20 + .24 * Math.sin((1 - f) * 2.2 + .4)); for (const sd of [-1, 1]) bough(x0, y, Math.PI / 2 - sd * (.95 - f * .35), l, 96 + (1 - f) * 40 + R() * 24, S * .075); } bough(x0, y0, Math.PI / 2, S * .88, 178, S * .085); });
  cell(3, () => { for (let k = 0; k < 30; k++) { const t = k / 30, x = c + (R() - .5) * S * .5, y = S * .12 + R() * S * .38; bold(x, y, Math.PI / 2 + (R() - .5) * 1.9, 96 + R() * 60, 10 + R() * 4, 84 + t * 148, .3); } });
  cell(4, () => { for (let s = 0; s < 1; s += .046) { const x = S * .04 + s * S * .86, l = Math.sin(Math.min(1, s * 1.05 + .16) * Math.PI) * 118 + 16; for (const d of [-1, 1]) bold(x, c, d * (1.22 - s * .55), l, 13.5 - s * 4, 124 + s * 96 + R() * 26, .32); } bold(S * .02, c, 0, S * .95, 4.5, 190); });
  cell(5, () => { for (let k = 0; k < 105; k++) { const t = k / 105, a = R() * 6.28, r = Math.sqrt(R()) * S * .4, x = c + Math.cos(a) * r, y = c + Math.sin(a) * r, v = 150 + t * 95 + R() * 10; g.fillStyle = `rgb(${v | 0},${v * .93 | 0},${v * .96 | 0})`;
    for (let j = 0; j < 5; j++) { g.beginPath(); g.ellipse(x + Math.cos(j * 1.257) * 9, y + Math.sin(j * 1.257) * 9, 9.5, 7, j * 1.257, 0, 7); g.fill(); } g.fillStyle = 'rgba(170,80,90,.8)'; g.beginPath(); g.arc(x, y, 3.4, 0, 7); g.fill(); } });
  cell(6, () => { for (let k = 0; k < 95; k++) { const t = k / 95, a = R() * 6.28, r = Math.sqrt(R()) * S * .38, v = 105 + t * 130 + R() * 20; g.save(); g.translate(c + Math.cos(a) * r, c + Math.sin(a) * r); g.rotate(R() * 6.28); const gr = g.createRadialGradient(0, 0, 0, 0, 0, 30); gr.addColorStop(0, grey(v * .55)); gr.addColorStop(1, grey(v, 8)); g.fillStyle = gr; g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, 25 + R() * 7, -.85, .85); g.closePath(); g.fill(); g.restore(); } });
  cell(7, () => { g.fillStyle = grey(170); g.beginPath(); g.moveTo(c, c); g.arc(c, c, S * .43, .22, 6.06); g.closePath(); g.fill(); g.strokeStyle = 'rgba(230,240,170,.45)'; g.lineWidth = 3; for (let a = .3; a < 6; a += .42) { g.beginPath(); g.moveTo(c, c); g.lineTo(c + Math.cos(a) * S * .4, c + Math.sin(a) * S * .4); g.stroke(); } });
  cell(8, () => { bold(S * .03, c, 0, S * .92, S * .34, 176, .40); g.lineCap = 'round'; for (const s of [-1, 1]) for (let k = 0; k < 8; k++) { const x = S * (.08 + k * .095), e = Math.sin(Math.min(1, (k + 1.6) / 8.6) * Math.PI) * S * .27; g.strokeStyle = 'rgba(40,52,20,.30)'; g.lineWidth = 5; g.beginPath(); g.moveTo(x, c); g.quadraticCurveTo(x + S * .10, c + s * e * .4, x + S * .20, c + s * e); g.stroke(); g.strokeStyle = 'rgba(236,250,190,.38)'; g.lineWidth = 2.4; g.beginPath(); g.moveTo(x + 4, c); g.quadraticCurveTo(x + S * .10 + 5, c + s * e * .4, x + S * .20 + 5, c + s * e); g.stroke(); } });
  cell(9, () => { for (const [n, r, v, o] of [[9, .43, 190, 0], [8, .37, 246, .35]]) for (let k = 0; k < n; k++) { const a = (k + o) / n * 6.283; g.save(); g.translate(c, c); g.rotate(a); const q = g.createLinearGradient(0, 0, S * r, 0); q.addColorStop(0, `rgb(${v * .62 | 0},${v * .62 | 0},${v * .60 | 0})`); q.addColorStop(1, `rgb(${v},${v},${v})`); g.fillStyle = q; g.beginPath(); g.ellipse(S * r * .56, 0, S * r * .46, S * .098, 0, 0, 7); g.fill(); g.restore(); } g.fillStyle = 'rgb(168,96,20)'; g.beginPath(); g.arc(c, c, S * .115, 0, 7); g.fill(); g.fillStyle = 'rgb(255,206,66)'; g.beginPath(); g.arc(c - 4, c - 5, S * .092, 0, 7); g.fill(); });
  cell(10, () => { for (let k = 0; k < 40; k++) { const t = k / 40, a = R() * 6.28, r = Math.sqrt(R()) * S * (.38 - .10 * t), x = c + Math.cos(a) * r, y = c + Math.sin(a) * r, v = 74 + t * 150 + R() * 22, b = R() * 6.28; for (let j = 0; j < 3; j++) { const q = b + j * 2.094, px = x + Math.cos(q) * 15, py = y + Math.sin(q) * 15; g.fillStyle = grey(v * .34); g.beginPath(); g.arc(px, py, 19, 0, 7); g.fill(); const w = g.createRadialGradient(x, y, 2, px, py, 24); w.addColorStop(0, grey(v * .55)); w.addColorStop(1, grey(v * 1.05)); g.fillStyle = w; g.beginPath(); g.arc(px, py, 16.5, 0, 7); g.fill(); } } });
  cell(11, () => { g.strokeStyle = 'rgb(70,104,52)'; g.lineWidth = 9; g.beginPath(); g.moveTo(c, S); g.lineTo(c, S * .1); g.stroke(); for (let k = 0; k < 46; k++) { const t = k / 46, y = S * (.80 - t * .72), w = S * (.17 * (1 - t) + .022), x = c + (k % 3 - 1) * w * .62 + (R() - .5) * 9, r = S * (.062 * (1 - t * .62)), v = 150 + R() * 100 | 0; g.fillStyle = `rgb(${v * .42 | 0},${v * .40 | 0},${v * .44 | 0})`; g.beginPath(); g.arc(x, y + 2, r + 2.5, 0, 7); g.fill(); g.fillStyle = `rgb(${v},${v * .97 | 0},${v})`; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); } });
  const im = g.getImageData(0, 0, W, H), d = im.data, out = new Uint8Array(d.length);
  for (let i = 0; i < d.length; i += 4) { const a = d[i + 3]; out[i] = a > 8 ? d[i] : 120; out[i + 1] = a > 8 ? d[i + 1] : 125; out[i + 2] = a > 8 ? d[i + 2] : 100; out[i + 3] = a; }
  const t = new THREE.DataTexture(out, W, H); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}
export const cellUV = (i, u, v) => [((i % 4) + .02 + u * .96) / 4, ((i / 4 | 0) + .02 + v * .96) / 3];

export function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
export const glowTex = () => canvasTex(64, 64, g => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, '#fff'); r.addColorStop(.25, 'rgba(255,255,255,.55)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); });
export { NOISE };

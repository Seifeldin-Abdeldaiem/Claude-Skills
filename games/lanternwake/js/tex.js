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
    vec3 s=mix(vec3(.40,.35,.31),vec3(.50,.42,.34),k1); s=mix(s,vec3(.33,.35,.36),step(.72,k2)*.75); s=mix(s,vec3(.47,.35,.28),step(k2,.14)*.6); s*=.78+.30*f+.16*dm+.10*k3; s=mix(s,vec3(.27,.31,.17),smoothstep(.56,.74,n+f*.25-dm*.12)*.55);
    vec3 j=mix(vec3(.21,.17,.12),vec3(.19,.24,.10),smoothstep(.35,.65,wear)); c=mix(j*(.7+.6*f),s,e); }
  else if(uL==2){ vec4 v=voro(u*22.,vec2(22.)); float p=step(.74,v.z)*smoothstep(.42,.28,v.x); h=n*.5+f*.25+p*.35;
    c=mix(vec3(.30,.20,.13),vec3(.50,.35,.22),n)*(.75+.5*f); c=mix(c,vec3(.52,.46,.40)*(.7+.5*v.w),p); }
  else if(uL==3){ float s=fbm(vec2(u.x*40.+w.x*6.,u.y*14.),vec2(40.,14.)); h=s*.7; c=mix(vec3(.09,.15,.045),vec3(.24,.31,.09),s*.8+n*.3); c=mix(c,vec3(.33,.31,.12),smoothstep(.62,.85,n)*.4); }
  else if(uL==4){ vec4 v=voro(u*20.+w*1.5,vec2(20.)); float l=smoothstep(.5,.25,v.x)*step(.35,v.z); h=n*.4+l*.4; vec3 lf=mix(vec3(.34,.20,.08),vec3(.42,.32,.10),v.w); c=mix(mix(vec3(.10,.10,.05),vec3(.17,.19,.08),n),lf*(.6+.6*f),l*.65); }
  else if(uL==5){ float r=sin((u.y*26.+w.x*2.2)*6.2832)*.5+.5; h=r*.25+f*.2+n*.2; c=mix(vec3(.55,.42,.27),vec3(.74,.60,.40),r*.35+n*.6)*(.85+.25*f); }
  else if(uL==6){ vec4 a=voro(u*4.+w*1.4,vec2(4.)),b=voro(u*11.+w*2.,vec2(11.)); float cr=smoothstep(.0,.10,a.y)*smoothstep(-.03,.05,b.y+a.z*.12);
    h=a.z*.45+b.z*.2+f*.25; h*=.4+.6*cr; c=mix(vec3(.55,.56,.60),vec3(.80,.77,.72),a.z)*(.62+.55*f)*(.45+.55*cr)*(.8+.35*b.z); }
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
  const S = size, n = 23, A = new Uint8Array(S * S * 4 * n), B = new Uint8Array(S * S * 4 * n);
  const opt = { depthBuffer: false, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping };
  const ra = new THREE.WebGLRenderTarget(S, S, opt), rb = new THREE.WebGLRenderTarget(S, S, opt);
  const vs = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy*2.,0.,1.); }';
  const ma = new THREE.ShaderMaterial({ vertexShader: vs, fragmentShader: LAYERS, uniforms: { uL: { value: 0 } }, blending: THREE.NoBlending, depthTest: false });
  const mb = new THREE.ShaderMaterial({ vertexShader: vs, fragmentShader: NORMALS, uniforms: { uL: { value: 0 }, uE: { value: 1 / S }, tA: { value: ra.texture } }, blending: THREE.NoBlending, depthTest: false });
  const q = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), ma); q.frustumCulled = false;
  const sc = new THREE.Scene(); sc.add(q); const cam = new THREE.Camera();
  for (let i = 0; i < n; i++) {
    ma.uniforms.uL.value = mb.uniforms.uL.value = i;
    q.material = ma; renderer.setRenderTarget(ra); renderer.render(sc, cam);
    renderer.readRenderTargetPixels(ra, 0, 0, S, S, A.subarray(i * S * S * 4, (i + 1) * S * S * 4));
    q.material = mb; renderer.setRenderTarget(rb); renderer.render(sc, cam);
    renderer.readRenderTargetPixels(rb, 0, 0, S, S, B.subarray(i * S * S * 4, (i + 1) * S * S * 4));
  }
  renderer.setRenderTarget(null); ra.dispose(); rb.dispose(); ma.dispose(); mb.dispose();
  return [A, B].map(d => {
    const t = new THREE.DataArrayTexture(d, S, S, n);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = true; t.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy()); t.needsUpdate = true; return t;
  });
}

/* Leaf atlas, 4x2 cells: broad, small, pine, bamboo / fern, blossom, ginkgo, lily */
export const CELL = { broad: 0, small: 1, pine: 2, bamboo: 3, fern: 4, blossom: 5, ginkgo: 6, lily: 7 };
export function leafAtlas() {
  const S = 384, W = S * 4, H = S * 2, cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d', { willReadFrequently: true }), R = rng(5);
  const grey = (v, warm = 0) => `rgb(${Math.min(255, v + warm) | 0},${v | 0},${Math.max(0, v - 18 - warm) | 0})`;
  const leaf = (x, y, a, len, wd, v, rib = true) => {
    g.save(); g.translate(x, y); g.rotate(a);
    const gr = g.createLinearGradient(0, 0, len, 0); gr.addColorStop(0, grey(v * .55)); gr.addColorStop(.55, grey(v * .9)); gr.addColorStop(1, grey(Math.min(255, v * 1.12), 6));
    g.fillStyle = gr; g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(len * .35, -wd, len, 0); g.quadraticCurveTo(len * .35, wd, 0, 0); g.fill();
    if (rib) { g.strokeStyle = `rgba(20,24,10,.35)`; g.lineWidth = 2; g.beginPath(); g.moveTo(4, 0); g.lineTo(len * .9, 0); g.stroke(); }
    g.restore();
  };
  const cell = (i, f) => { g.save(); g.translate((i % 4) * S, (i / 4 | 0) * S); g.beginPath(); g.rect(4, 4, S - 8, S - 8); g.clip(); f(); g.restore(); };
  const c = S / 2;
  cell(0, () => { for (let k = 0; k < 46; k++) { const t = k / 46, a = R() * 6.28, r = (1 - t) * S * .27; leaf(c + Math.cos(a) * r, c + Math.sin(a) * r, a + (R() - .5) * .9, 62 + R() * 34, 24 + R() * 8, 95 + t * 140 + R() * 20); } });
  cell(1, () => { for (let k = 0; k < 120; k++) { const t = k / 120, a = R() * 6.28, r = Math.sqrt(R()) * S * .38, x = c + Math.cos(a) * r, y = c + Math.sin(a) * r, b = R() * 6.28, v = 90 + t * 140 + R() * 25;
    for (let j = -2; j <= 2; j++) leaf(x, y, b + j * .55, 30 - Math.abs(j) * 5, 7, v, false); } });
  cell(2, () => { for (let b = 0; b < 11; b++) { const a = -Math.PI / 2 + (b - 5) * .33 + Math.PI, x0 = c, y0 = S * .12, len = S * (.72 - Math.abs(b - 5) * .035); const t = 1 - Math.abs(b - 5) / 6;
    const dx = Math.cos(a), dy = Math.abs(Math.sin(a)) + .15;
    for (let s = 0; s < 1; s += .03) for (const sd of [-1, 1]) { const x = x0 + dx * len * s * .9, y = y0 + dy * len * s * .85; g.strokeStyle = grey(80 + t * 60 + s * 95 + R() * 22); g.lineWidth = 3.2; g.beginPath(); g.moveTo(x, y); g.lineTo(x + dx * 16 + sd * 15, y + dy * 18 + R() * 5); g.stroke(); } } });
  cell(3, () => { for (let k = 0; k < 34; k++) { const t = k / 34, x = c + (R() - .5) * S * .5, y = S * .15 + R() * S * .4; leaf(x, y, Math.PI / 2 + (R() - .5) * 1.9, 90 + R() * 55, 10 + R() * 4, 100 + t * 135); } });
  cell(4, () => { for (let s = 0; s < 1; s += .028) { const x = S * .05 + s * S * .9, l = Math.sin(Math.min(1, s * 1.1 + .12) * Math.PI) * 88 + 10; for (const d of [-1, 1]) leaf(x, c, d * (1.25 - s * .5), l, 9, 130 + s * 90 + R() * 25, false); } leaf(S * .04, c, 0, S * .92, 4, 150, false); });
  cell(5, () => { for (let k = 0; k < 105; k++) { const t = k / 105, a = R() * 6.28, r = Math.sqrt(R()) * S * .4, x = c + Math.cos(a) * r, y = c + Math.sin(a) * r, v = 150 + t * 95 + R() * 10; g.fillStyle = `rgb(${v | 0},${v * .93 | 0},${v * .96 | 0})`;
    for (let j = 0; j < 5; j++) { g.beginPath(); g.ellipse(x + Math.cos(j * 1.257) * 9, y + Math.sin(j * 1.257) * 9, 9.5, 7, j * 1.257, 0, 7); g.fill(); } g.fillStyle = 'rgba(170,80,90,.8)'; g.beginPath(); g.arc(x, y, 3.4, 0, 7); g.fill(); } });
  cell(6, () => { for (let k = 0; k < 95; k++) { const t = k / 95, a = R() * 6.28, r = Math.sqrt(R()) * S * .38, v = 105 + t * 130 + R() * 20; g.save(); g.translate(c + Math.cos(a) * r, c + Math.sin(a) * r); g.rotate(R() * 6.28); const gr = g.createRadialGradient(0, 0, 0, 0, 0, 30); gr.addColorStop(0, grey(v * .55)); gr.addColorStop(1, grey(v, 8)); g.fillStyle = gr; g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, 25 + R() * 7, -.85, .85); g.closePath(); g.fill(); g.restore(); } });
  cell(7, () => { g.fillStyle = grey(170); g.beginPath(); g.moveTo(c, c); g.arc(c, c, S * .43, .22, 6.06); g.closePath(); g.fill(); g.strokeStyle = 'rgba(230,240,170,.45)'; g.lineWidth = 3; for (let a = .3; a < 6; a += .42) { g.beginPath(); g.moveTo(c, c); g.lineTo(c + Math.cos(a) * S * .4, c + Math.sin(a) * S * .4); g.stroke(); } });
  const im = g.getImageData(0, 0, W, H), d = im.data, out = new Uint8Array(d.length);
  for (let i = 0; i < d.length; i += 4) { const a = d[i + 3]; out[i] = a > 8 ? d[i] : 120; out[i + 1] = a > 8 ? d[i + 1] : 125; out[i + 2] = a > 8 ? d[i + 2] : 100; out[i + 3] = a; }
  const t = new THREE.DataTexture(out, W, H); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}
export const cellUV = (i, u, v) => [((i % 4) + .02 + u * .96) / 4, ((i / 4 | 0) + .02 + v * .96) / 2];

export function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
export const glowTex = () => canvasTex(64, 64, g => { const r = g.createRadialGradient(32, 32, 0, 32, 32, 32); r.addColorStop(0, '#fff'); r.addColorStop(.25, 'rgba(255,255,255,.55)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64); });
export { NOISE };

/* What you see through the windows and the open door of a home: sky at the right hour, hills, cherry trees, the lane with its lamps.
   One mesh for all panes, drawn by one small shader that looks along the real line of sight, so the view shifts as you walk about. */
import * as THREE from 'three';
import { U } from './gfx.js';

/* colours as they look on the screen; the last line of the shader turns them into light. hour (0 is 08:00, 12 a day later), sky above, sky at the edge, how dark the land is, how much the lamps glow, stars */
const KEYS = [
  [0, [.42, .64, .88], [.98, .88, .74], 1, .10, 0], [1, [.40, .66, .92], [.86, .92, .90], 1, 0, 0], [4.2, [.40, .62, .90], [.94, .90, .80], 1, 0, 0],
  [5.3, [.46, .46, .74], [1.0, .74, .54], .86, .55, 0], [6.1, [.40, .28, .52], [.96, .58, .56], .66, 1, .15], [7.2, [.13, .12, .29], [.36, .24, .44], .40, 1, 1],
  [10.7, [.14, .13, .31], [.36, .26, .46], .40, 1, 1], [11.3, [.42, .42, .68], [.96, .68, .62], .72, .7, .2], [12, [.42, .64, .88], [.98, .88, .74], 1, .10, 0],
];
const VS = 'varying vec3 vW; varying vec2 vQ; void main(){ vQ=uv; vec4 p=modelMatrix*vec4(position,1.); vW=p.xyz; gl_Position=projectionMatrix*viewMatrix*p; }';
const FS = /* glsl */`uniform vec3 uTop,uHor; uniform vec4 uK; uniform float uTime,uRain; uniform vec4 uL[10]; varying vec3 vW; varying vec2 vQ;
float h1(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float n2(vec2 p){ vec2 i=floor(p),f=p-i; f=f*f*(3.-2.*f); return mix(mix(h1(i),h1(i+vec2(1.,0.)),f.x),mix(h1(i+vec2(0.,1.)),h1(i+1.),f.x),f.y); }
void main(){
  vec3 eye=cameraPosition+vec3(0.,.45,0.), d=normalize(vW-cameraPosition); /* everything goes round without a seam: whole numbers of waves, or noise on a circle */ vec2 o=normalize(d.xz); float a=atan(d.x,d.z), y=d.y, land=uK.x, px=fwidth(y)*1.2;
  vec3 c=mix(uHor,uTop,smoothstep(-.02,.62,y));
  c+=uHor*.55*smoothstep(.55,.95,n2(o*2.2+vec2(y*13.)+uTime*.004)*.7+n2(o*6.+vec2(y*30.))*.3)*smoothstep(.02,.16,y)*(1.-uRain*.5);
  { vec2 s=vec2(a*35.014,y*46.); float k=h1(floor(s)); c+=uK.z*step(.965,k)*smoothstep(.16,.02,length(fract(s)-.5))*smoothstep(.12,.4,y)*(1.-uRain)*vec3(.9,.95,1.); }
  float r=.150+.050*sin(a*2.+.6)+.026*sin(a*5.+2.)+.012*sin(a*13.); c=mix(c,mix(uHor,uTop,.45)*.82,smoothstep(px,-px,y-r));
  r=.085+.030*sin(a*4.+4.)+.012*sin(a*9.+1.); c=mix(c,mix(vec3(.26,.42,.38)*land,mix(uHor,uTop,.5),.38),smoothstep(px,-px,y-r));
  /* the ground: grass in strokes, and a lane from the door */
  if(y<-.006){ float t=eye.y/-y; vec2 p=eye.xz+d.xz*t; float fog=smoothstep(8.,60.,t), g=n2(p*vec2(1.3,.8))*.6+n2(p*vec2(9.,3.))*.4*(1.-smoothstep(6.,20.,t))+(n2(p*vec2(30.,8.))-.5)*.5*(1.-smoothstep(3.,9.,t));
    vec3 e=mix(vec3(.24,.40,.20),vec3(.56,.64,.30),g); float way=abs(p.x-sin(p.y*.22-1.)*1.1)-1.05-.3*n2(p*2.); e=mix(e,vec3(.80,.58,.42)*(.86+.2*n2(p*3.)),smoothstep(.12,-.12,way)*step(0.,p.y));
    float lit=0.; for(int i=0;i<10;i++){ vec2 q=p-uL[i].xz; lit+=1./(1.+dot(q,q)*.5); } c=mix(e*land+e*vec3(1.0,.62,.24)*min(lit*.9,1.)*uK.y*.75,mix(uHor*.8,vec3(.30,.42,.34)*land,.5),fog); }
  /* cherry trees and bushes, in front of the hills */
  { float hd=.028+.030*n2(o*4.+7.)+.016*n2(o*17.+30.)+.006*n2(o*70.+90.); vec3 q=mix(vec3(.18,.34,.26),vec3(.36,.50,.30),n2(vec2(a*60.,y*90.))); c=mix(c,mix(q*(land*.85+.1),uHor,.16),smoothstep(px,-px,y-hd)*smoothstep(-.05,-.035,y)); }
  for(int j=0;j<2;j++){ float fj=float(j), cn=18.+fj*9., cw=6.28318/cn, k=(a/6.28318+.5)*cn+fj*.37, i=floor(k), im=mod(i,cn), s=h1(vec2(im,3.+fj)), s2=h1(vec2(im,9.+fj)); if(s2>.72) continue; float f=(k-i-.5-(s-.5)*.3)*cw, hi=(.13+.11*s)*(1.-fj*.22), rx=min(hi*(.60+.3*s2),(.5-abs(s-.5)*.3)*cw/1.18), cy=hi*.86;
    float lean=(s-.5)*.12*(y+.03); c=mix(c,vec3(.30,.19,.18)*(land*.8+.15),smoothstep(px,-px,abs(f-lean)-.008-.010*smoothstep(.04,-.05,y))*step(-.042,y)*step(y,cy));
    float rag=(n2(vec2(a*42.,y*48.)+s*9.)-.5)*.42+(n2(vec2(a*120.,y*130.))-.5)*.26, e=length(vec2(f/rx,(y-cy)/(hi*.42)))+rag; if(e>1.1) continue; float lit=.5+.5*clamp((y-cy)/(hi*.42)+f/rx*.5,-1.,1.), g=n2(vec2(a*90.,y*100.));
    vec3 q=s>.34?mix(vec3(.70,.36,.56),vec3(1.,.76,.82),lit*.7+g*.35):mix(vec3(.24,.40,.28),vec3(.52,.64,.34),lit*.7+g*.3); q*=land*.85+.12; q+=q*vec3(.5,.25,.08)*uK.y*(1.-lit)*.8; c=mix(c,q,smoothstep(1.,.90,e)); }
  /* lamps on posts along the lane and by the fence */
  for(int i=0;i<10;i++){ vec3 L=uL[i].xyz, v=L-eye; float n=length(v), k=dot(v.xz,v.xz)/max(dot(d.xz,v.xz),1e-4); if(dot(d,v)<0.) continue; vec3 q=eye+d*k-L; float s=length(q.xz), e=.004*n; if(k<0.) continue;
    c=mix(c,vec3(.34,.20,.17)*(land*.7+.3),smoothstep(.045+e,.045,s)*step(q.y,.34)*step(-L.y,q.y)); float b=length(vec2(s,q.y*.84)); c=mix(c,mix(vec3(.92,.76,.56),vec3(1.,.86,.52)-vec3(0.,.9,1.2)*b*b*8.,uK.y),smoothstep(.21+e,.21,b)); c+=max(1.-c,0.)*vec3(1.,.55,.22)*uK.y*.040/(b*b+.07)*smoothstep(2.6,.2,b); }
  c=mix(c,(uHor+uTop)*.35,uRain*.35); float st=h1(vec2(floor(a*160.),1.)); c+=uRain*.14*step(.72,st)*smoothstep(.75,1.,fract(y*3.+st*7.+uTime*(1.7+st)))*(land+.3);
  /* old glass: a little milky, brighter along the edge */
  vec2 q=abs(vQ-.5)*2.; c=mix(c,uHor,.03+.08*pow(max(q.x,q.y),6.)); gl_FragColor=vec4(-log(1.-min(pow(max(c,0.),vec3(2.2)),vec3(.93)))/1.5,1.);
}`;
/* the same places as in shell(): every pane the walls have, and the open door */
function panes(w, d) {
  const p = [], uv = [], m = new THREE.Matrix4(), t = new THREE.Matrix4(), v = new THREE.Vector3(), quad = (x, y, z, ww, hh) => { for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) { v.set(x + (a - .5) * ww, y + (b - .5) * hh, z).applyMatrix4(m); p.push(v.x, v.y, v.z); uv.push(a, b); } };
  const wall = (W, win) => { const n = Math.max(2, Math.round(W / 2.3)); for (let i = 0; i < n; i++) if (win(i, n)) quad(-W / 2 + (i + .5) * W / n, 1.72, .0545, Math.min(1.5, W / n - .4), 1.1); };
  const at = (x, z, r) => m.makeRotationY(r).premultiply(t.makeTranslation(x, 0, z)); at(0, -d / 2, 0); wall(w, (i, n) => i !== n >> 1); at(-w / 2, 0, Math.PI / 2); wall(d, i => i % 2 === 0); at(w / 2, 0, -Math.PI / 2); wall(d, i => i % 2 === 1);
  const side = (w - 1.7) / 2; for (const s of [-1, 1]) { at(s * (.85 + side / 2), d / 2, Math.PI); wall(side, () => true); } at(0, d / 2, Math.PI); quad(0, 1.05, -.34, 3.4, 2.7);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); return g;
}
const mid = (x, y, t) => x + (y - x) * t;
export function initOutlook(sky) {
  const L = Array.from({ length: 10 }, () => new THREE.Vector4()), u = { uTop: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uK: { value: new THREE.Vector4() }, uTime: U.uTime, uRain: { value: 0 }, uL: { value: L } };
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.ShaderMaterial({ uniforms: u, vertexShader: VS, fragmentShader: FS })); mesh.frustumCulled = false; let key = '';
  return {
    mesh, u,
    set(w, d) { const k = w + ',' + d; if (k === key) return; key = k; mesh.geometry.dispose(); mesh.geometry = panes(w, d); const z = d / 2; [[-1.9, z + 3], [2.1, z + 6.5], [-1.6, z + 11], [2.6, z + 17], [-1.5, z + 25], [-w / 2 - 6, -2.5], [w / 2 + 6.5, 1.5], [-2.5, -z - 6], [3.8, -z - 9], [w / 2 + 11, -5]].forEach(([x, q], i) => L[i].set(x, 1.95 + (i % 3) * .12, q, 0)); },
    tick() { const h = sky.hour; let i = 0; while (i < KEYS.length - 2 && h > KEYS[i + 1][0]) i++; const a = KEYS[i], b = KEYS[i + 1]; let t = (h - a[0]) / (b[0] - a[0]); t = t < 0 ? 0 : t > 1 ? 1 : t; u.uTop.value.setRGB(mid(a[1][0], b[1][0], t), mid(a[1][1], b[1][1], t), mid(a[1][2], b[1][2], t)); u.uHor.value.setRGB(mid(a[2][0], b[2][0], t), mid(a[2][1], b[2][1], t), mid(a[2][2], b[2][2], t)); u.uK.value.set(mid(a[3], b[3], t), mid(a[4], b[4], t), mid(a[5], b[5], t), 0); u.uRain.value += ((sky.kind === 'rain' || sky.kind === 'storm' ? 1 : 0) - u.uRain.value) * .1; },
  };
}

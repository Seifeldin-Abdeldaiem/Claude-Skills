/* What you see through the windows and the open door of a home: sky at the right hour, hills, cherry trees, the lane with its lamps.
   One mesh for all panes, drawn by one small shader that looks along the real line of sight, so the view shifts as you walk about. */
import * as THREE from 'three';
import { U } from './gfx.js';

/* hour (0 is 08:00, 12 a day later), sky above, sky at the edge, how dark the land is, how much the lamps glow, stars */
const KEYS = [
  [0, [.20, .40, .66], [.80, .74, .62], .95, .10, 0], [1, [.17, .40, .72], [.66, .78, .80], 1, 0, 0], [4.2, [.17, .38, .70], [.74, .74, .68], 1, 0, 0],
  [5.3, [.25, .24, .52], [1.0, .54, .32], .72, .55, 0], [6.1, [.20, .13, .36], [.90, .36, .40], .42, 1, .15], [7.2, [.035, .036, .12], [.17, .10, .24], .20, 1, 1],
  [10.7, [.035, .040, .13], [.17, .12, .26], .20, 1, 1], [11.3, [.17, .19, .42], [.88, .48, .44], .50, .7, .2], [12, [.20, .40, .66], [.80, .74, .62], .95, .10, 0],
];
const VS = 'varying vec3 vW; varying vec2 vQ; void main(){ vQ=uv; vec4 p=modelMatrix*vec4(position,1.); vW=p.xyz; gl_Position=projectionMatrix*viewMatrix*p; }';
const FS = /* glsl */`uniform vec3 uTop,uHor; uniform vec4 uK; uniform float uTime,uRain; uniform vec4 uL[10]; varying vec3 vW; varying vec2 vQ;
float h1(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float n2(vec2 p){ vec2 i=floor(p),f=p-i; f=f*f*(3.-2.*f); return mix(mix(h1(i),h1(i+vec2(1.,0.)),f.x),mix(h1(i+vec2(0.,1.)),h1(i+1.),f.x),f.y); }
void main(){
  vec3 eye=cameraPosition+vec3(0.,.45,0.), d=normalize(vW-cameraPosition); float a=atan(d.x,d.z), y=d.y, land=uK.x, px=fwidth(y)*1.2;
  vec3 c=mix(uHor,uTop,smoothstep(-.02,.62,y));
  c+=uHor*.55*smoothstep(.55,.95,n2(vec2(a*2.2,y*13.)+uTime*.004)*.7+n2(vec2(a*6.,y*30.))*.3)*smoothstep(.02,.16,y)*(1.-uRain*.5);
  { vec2 s=vec2(a*34.,y*46.); float k=h1(floor(s)); c+=uK.z*step(.965,k)*smoothstep(.16,.02,length(fract(s)-.5))*smoothstep(.12,.4,y)*(1.-uRain)*vec3(.9,.95,1.); }
  float r=.150+.050*sin(a*2.3+.6)+.026*sin(a*5.1+2.)+.012*sin(a*13.); c=mix(c,mix(uHor,uTop,.45)*.82,smoothstep(px,-px,y-r));
  r=.085+.030*sin(a*3.7+4.)+.012*sin(a*9.+1.); c=mix(c,mix(vec3(.10,.20,.17)*land,mix(uHor,uTop,.5),.42),smoothstep(px,-px,y-r));
  /* the ground: grass in strokes, and a lane from the door */
  if(y<-.006){ float t=eye.y/-y; vec2 p=eye.xz+d.xz*t; float fog=smoothstep(8.,60.,t), g=n2(p*vec2(1.3,.8))*.6+n2(p*vec2(9.,3.))*.4*(1.-smoothstep(6.,20.,t));
    vec3 e=mix(vec3(.07,.16,.07),vec3(.24,.34,.10),g); float way=abs(p.x-sin(p.y*.22-1.)*1.1)-1.05-.3*n2(p*2.); e=mix(e,vec3(.46,.30,.17)*(.8+.35*n2(p*3.)),smoothstep(.12,-.12,way)*step(0.,p.y));
    float lit=0.; for(int i=0;i<10;i++){ vec2 q=p-uL[i].xz; lit+=1./(1.+dot(q,q)*.5); } c=mix(e*(land+.05)+e*vec3(1.7,.95,.42)*lit*uK.y*2.2,mix(uHor*.7,vec3(.12,.2,.16)*land,.4),fog); }
  /* cherry trees and bushes, in front of the hills */
  { float k=a*7.+2., i=floor(k), f=k-i-.5, s=h1(vec2(i,3.)); float top=.05+.11*s, w=.42+.1*s; float rag=n2(vec2(a*60.,y*70.))*.05+n2(vec2(a*22.,y*26.))*.05; float e=length(vec2(f/w,(y-top*.55)/(top*.75)))+rag*4.-.2; vec3 q=s>.45?mix(vec3(.80,.32,.46),vec3(1.,.62,.66),n2(vec2(a*40.,y*48.))*step(0.,s)):mix(vec3(.10,.24,.14),vec3(.26,.40,.16),n2(vec2(a*40.,y*48.)));
    q*=land*.8+.10; q+=q*vec3(1.4,.7,.35)*uK.y*smoothstep(.10,-.06,y); c=mix(c,q,smoothstep(1.,.92,e)*smoothstep(-.05,-.02,y)); }
  /* lamps on posts along the lane and by the fence */
  for(int i=0;i<10;i++){ vec3 L=uL[i].xyz, v=L-eye; float n=length(v), k=dot(v.xz,v.xz)/max(dot(d.xz,v.xz),1e-4); if(dot(d,v)<0.) continue; vec3 q=eye+d*k-L; float s=length(q.xz), e=.004*n; if(k<0.) continue;
    c=mix(c,vec3(.10,.06,.05)*(land+.35),smoothstep(.045+e,.045,s)*step(q.y,.34)*step(-L.y,q.y)); float b=length(vec2(s,q.y*.84)); c=mix(c,mix(vec3(.86,.62,.40)*(land+.1),vec3(1.9,1.05,.40)*(1.25-b*2.2),uK.y),smoothstep(.21+e,.21,b)); c+=vec3(1.,.50,.18)*uK.y*.030/(b*b+.045)*smoothstep(2.4,.2,b); }
  c=mix(c,(uHor+uTop)*.35,uRain*.35); float st=h1(vec2(floor(a*160.),1.)); c+=uRain*.10*step(.72,st)*smoothstep(.75,1.,fract(y*3.+st*7.+uTime*(1.7+st)))*(land+.3);
  /* old glass: a little milky, brighter along the edge */
  vec2 q=abs(vQ-.5)*2.; c=mix(c,uHor*.8+.02,.06+.10*pow(max(q.x,q.y),6.)); gl_FragColor=vec4(c,1.);
}`;
/* the same places as in shell(): every pane the walls have, and the open door */
function panes(w, d) {
  const p = [], uv = [], m = new THREE.Matrix4(), t = new THREE.Matrix4(), v = new THREE.Vector3(), quad = (x, y, z, ww, hh) => { for (const [a, b] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) { v.set(x + (a - .5) * ww, y + (b - .5) * hh, z).applyMatrix4(m); p.push(v.x, v.y, v.z); uv.push(a, b); } };
  const wall = (W, win) => { const n = Math.max(2, Math.round(W / 2.3)); for (let i = 0; i < n; i++) if (win(i, n)) quad(-W / 2 + (i + .5) * W / n, 1.72, .0545, Math.min(1.5, W / n - .4), 1.1); };
  const at = (x, z, r) => m.makeRotationY(r).premultiply(t.makeTranslation(x, 0, z)); at(0, -d / 2, 0); wall(w, (i, n) => i !== n >> 1); at(-w / 2, 0, Math.PI / 2); wall(d, i => i % 2 === 0); at(w / 2, 0, -Math.PI / 2); wall(d, i => i % 2 === 1);
  const side = (w - 1.7) / 2; for (const s of [-1, 1]) { at(s * (.85 + side / 2), d / 2, Math.PI); wall(side, () => true); } at(0, d / 2, Math.PI); quad(0, 1.2, -.34, 1.7, 2.4);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); return g;
}
export function initOutlook(sky) {
  const L = Array.from({ length: 10 }, () => new THREE.Vector4()), u = { uTop: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uK: { value: new THREE.Vector4() }, uTime: U.uTime, uRain: { value: 0 }, uL: { value: L } };
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.ShaderMaterial({ uniforms: u, vertexShader: VS, fragmentShader: FS })); mesh.frustumCulled = false; let key = '';
  return {
    mesh, u,
    set(w, d) { const k = w + ',' + d; if (k === key) return; key = k; mesh.geometry.dispose(); mesh.geometry = panes(w, d); const z = d / 2; [[-1.9, z + 3], [2.1, z + 6.5], [-1.6, z + 11], [2.6, z + 17], [-1.5, z + 25], [-w / 2 - 6, -2.5], [w / 2 + 6.5, 1.5], [-2.5, -z - 6], [3.8, -z - 9], [w / 2 + 11, -5]].forEach(([x, q], i) => L[i].set(x, 1.95 + (i % 3) * .12, q, 0)); },
    tick() { const h = sky.hour; let i = 0; while (i < KEYS.length - 2 && h > KEYS[i + 1][0]) i++; const a = KEYS[i], b = KEYS[i + 1]; let t = (h - a[0]) / (b[0] - a[0]); t = t < 0 ? 0 : t > 1 ? 1 : t; const f = (x, y) => x + (y - x) * t; u.uTop.value.setRGB(f(a[1][0], b[1][0]), f(a[1][1], b[1][1]), f(a[1][2], b[1][2])); u.uHor.value.setRGB(f(a[2][0], b[2][0]), f(a[2][1], b[2][1]), f(a[2][2], b[2][2])); u.uK.value.set(f(a[3], b[3]), f(a[4], b[4]), f(a[5], b[5]), 0); u.uRain.value += ((sky.kind === 'rain' || sky.kind === 'storm' ? 1 : 0) - u.uRain.value) * .1; },
  };
}

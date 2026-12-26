/* Small things that fly up and come down: leaves, wood chips, stone splinters, drops, clods of snow, and the footprints left behind.
   One draw call for all of them. A piece is written once, when it is thrown; the graphics chip works out its flight from then on, and it
   stops where it lands, lies there a while and fades. Nothing is made anew while playing. */
import * as THREE from 'three';
import { U } from './gfx.js';

export const LEAF = 0, CHIP = 1, DROP = 2, CLOD = 3, FOOT = 4, PUFF = 5;
const N = 640, FEET = 160, C = new THREE.Color();
/* how much the air slows each kind, how heavy it is, and how long it lies there afterwards */
const DRAG = [2.6, .7, .5, .9, 1, 1], HEFT = [2.6, 9.8, 9.8, 9.8, 0, 0], REST = [5.5, 6, 0, .4, 0, 0];

const VERT = /* glsl */`attribute vec4 a,b,c,d; uniform float uTime,uSize,uWind; uniform vec3 uAmb; uniform sampler2D uLFA; varying vec2 q; varying vec4 v; varying float kd;
  void main(){ float k=floor(c.x+.5),t=mod(uTime-b.w+3600.,3600.),T=c.y,rest=c.z,L=min(t,T); kd=k; q=position.xz*2.; vec4 col=d; float s=c.w,seed=fract(col.a*77.7)+fract(a.x*3.1);
    if(t>T+rest||b.w<-1.){ gl_Position=vec4(2.,2.,2.,1.); return; }
    float fade=1.-smoothstep(T+rest*.6,T+rest+.001,t); vec3 lit=uAmb*5.+.07+min(texture2D(uLFA,a.xz/uSize+.5).rgb,vec3(2.4))*.62; vec3 p=a.xyz;
    if(k>4.5){ /* a breath of dust: rolls out, rises a little, thins */ float u=t/T,o2=(1.-exp(-5.*t))/5.; p+=b.xyz*o2; vec4 e5=viewMatrix*vec4(p,1.); float w=seed*6.; vec2 l5=position.xz*s*(.7+1.5*sqrt(u)); e5.xy+=vec2(l5.x*cos(w)-l5.y*sin(w),l5.x*sin(w)+l5.y*cos(w)); kd=5.+fract(seed*3.)*.9; v=vec4(col.rgb*lit*vec3(1.55,1.18,.76),floor(col.a)*.01*(1.-u)*(1.-u)*smoothstep(0.,.05,u)); gl_Position=projectionMatrix*e5; return; }
    if(k>3.5){ /* a footprint: flat, pointing the way it went */ float r=b.x; vec2 l=vec2(position.x*.62,position.z)*s; p.x+=l.x*cos(r)+l.y*sin(r); p.z+=l.y*cos(r)-l.x*sin(r); p.y+=l.x*b.y+l.y*b.z; v=vec4(col.rgb*lit*.40,smoothstep(0.,.06,t)*(1.-smoothstep(T*.45,T,t))*floor(col.a)*.01); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); return; }
    float dr=k<.5?2.6:k<1.5?.7:k<2.5?.5:.9,g=k<.5?2.6:9.8,e=(1.-exp(-dr*L))/dr; p+=b.xyz*e; p.y-=g*(L-e)/dr; float air=1.-smoothstep(T-.12,T,t);
    if(k<.5){ p.xz+=vec2(sin(L*4.6+seed*40.),cos(L*3.7+seed*23.))*.13*smoothstep(0.,.5,L)*(.4+.6*air); p.x+=uWind*.16*L; }
    if(k>1.5&&k<2.5||k>2.5){ /* round things look at you */ vec4 e4=viewMatrix*vec4(p,1.); vec2 st=k<2.5?vec2(.42,1.05):vec2(1.); e4.xy+=position.xz*s*st*fade; v=vec4(col.rgb*lit*(k<2.5?1.5:1.1),k<2.5?.62:1.); gl_Position=projectionMatrix*e4; return; }
    float r=seed*20.+L*(k<.5?5.:15.)*(.6+fract(seed*7.)),tl=air*(k<.5?.9:1.)+.06; vec3 e1=vec3(cos(r),sin(r*1.3)*tl,sin(r)),e2=normalize(vec3(-sin(r),cos(r*1.1)*tl+.02,cos(r))); p+=(e1*position.x*(k<.5?.62:.42)+e2*position.z)*s*fade; p.y+=.02;
    v=vec4(col.rgb*lit*(.72+.4*abs(sin(r*1.7))),1.); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`;
const FRAG = /* glsl */`precision highp float; varying vec2 q; varying vec4 v; varying float kd;
  void main(){ float al=1.; if(kd<.5){ float w=.98*(1.-q.y*q.y)*(.75+.25*q.y); if(abs(q.x)>w) discard; gl_FragColor=vec4(v.rgb*(abs(q.x)<.09?1.25:1.),1.); return; }
    if(kd<1.5){ if(abs(q.x)>.9-.35*q.y) discard; gl_FragColor=vec4(v.rgb*(q.x>.55?.72:1.),1.); return; }
    if(kd<2.5){ float r=dot(q,q); al=smoothstep(1.,.35,r)*v.a; gl_FragColor=vec4(v.rgb*al,al*.6); return; }
    if(kd<3.5){ float r=length(q); if(r>.94) discard; gl_FragColor=vec4(v.rgb*(1.06-.34*smoothstep(-.4,1.,-q.y)),1.); return; }
    if(kd>4.5){ float n=fract(kd)*40.,an=atan(q.x,q.y); al=smoothstep(1.,.15,length(q)*(1.+.14*sin(an*3.+n)+.09*sin(an*5.-n*2.)))*v.a; if(al<.006) discard; gl_FragColor=vec4(v.rgb*al,al); return; }
    /* sole and heel */ vec2 h=q-vec2(0.,-.62),b=q-vec2(0.,.28); float m=min(length(h/vec2(.62,.32)),length(b/vec2(.86,.62))); al=smoothstep(1.,.62,m)*v.a; if(al<.01) discard; gl_FragColor=vec4(v.rgb*al,al); }`;

export function makeLitter(scene, floor) {
  const g = new THREE.InstancedBufferGeometry(), all = N + FEET; g.setAttribute('position', new THREE.Float32BufferAttribute([-.5, 0, -.5, .5, 0, -.5, .5, 0, .5, -.5, 0, .5], 3)); g.setIndex([0, 2, 1, 0, 3, 2]);
  const at = n => { const x = new THREE.InstancedBufferAttribute(new Float32Array(all * 4), 4); x.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, x); return x; }, A = at('a'), B = at('b'), K = at('c'), D = at('d'), L = [A, B, K, D]; for (let i = 0; i < all; i++) B.array[i * 4 + 3] = -9; g.instanceCount = 0;
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { uTime: U.uTime, uSize: U.uSize, uWind: U.uWind, uAmb: U.uAmb, uLFA: U.uLFA } }));
  mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.layers.set(1); mesh.renderOrder = 2.5; mesh.visible = false; scene.add(mesh);
  let next = FEET, foot = 0, till = -1, high = 0, lo = 1e9, hi = -1, seed = 7; const R = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const put = (i, x, y, z, w, bx, by, bz, bt, kind, fly, rest, size, r, g2, b2, a) => { const j = i * 4, a0 = A.array, b0 = B.array, c0 = K.array, d0 = D.array; a0[j] = x; a0[j + 1] = y; a0[j + 2] = z; a0[j + 3] = w; b0[j] = bx; b0[j + 1] = by; b0[j + 2] = bz; b0[j + 3] = bt; c0[j] = kind; c0[j + 1] = fly; c0[j + 2] = rest; c0[j + 3] = size; d0[j] = r; d0[j + 1] = g2; d0[j + 2] = b2; d0[j + 3] = a; lo = Math.min(lo, i); hi = Math.max(hi, i); high = Math.max(high, i + 1); till = Math.max(till, fly + rest); };
  /* when does it come down? the height it falls, solved in a few steps of Newton */
  const lands = (y, v, k) => { const d = DRAG[k], q = HEFT[k]; let t = .5 + Math.max(0, v) * .2; for (let i = 0; i < 7; i++) { const e = Math.exp(-d * t), f = y + v * (1 - e) / d - q * (t - (1 - e) / d) / d, s = v * e - q * (1 - e) / d; if (s > -.05) { t += .3; continue; } t = Math.max(.02, Math.min(6, t - f / s)); } return t; };
  return {
    mesh, R,
    /* one piece: where, how fast, what, how large, colour */
    fling(kind, x, y, z, vx, vy, vz, size, color, rest = REST[kind]) { C.set(color); const f = .82 + R() * .36, gy = floor(x + vx * .25, z + vz * .25), t = lands(Math.max(.02, y - Math.max(gy, kind === DROP ? -.05 : gy)), vy, kind); put(next, x, y, z, 0, vx, vy, vz, U.uTime.value, kind, t, rest * (.7 + R() * .6) + (rest ? 0 : .02), size, C.r * f, C.g * f, C.b * f, R()); if (++next >= all) next = FEET; },
    /* many at once, in a cone round a direction */
    spray(kind, n, x, y, z, dx, dy, dz, spread, speed, size, color, color2 = color) { for (let i = 0; i < n; i++) { const a = R() * 6.283, s = Math.sqrt(R()) * spread, k = speed * (.45 + R() * .75); this.fling(kind, x + (R() - .5) * .12, y + (R() - .5) * .12, z + (R() - .5) * .12, (dx + Math.cos(a) * s) * k, (dy + (R() - .3) * spread * .8) * k, (dz + Math.sin(a) * s) * k, size * (.65 + R() * .7), R() < .5 ? color : color2); } },
    /* leaves out of a crown: they let go one after another, all over it */
    shed(n, x, y, z, r, color, color2) { for (let i = 0; i < n; i++) { const a = R() * 6.283, d = Math.sqrt(R()) * r; this.fling(LEAF, x + Math.cos(a) * d, y + (R() - .5) * r * .8, z + Math.sin(a) * d, Math.cos(a) * (.3 + R() * .8), .4 + R() * 1.3, Math.sin(a) * (.3 + R() * .8), .15 + R() * .09, R() < .6 ? color : color2); } },
    /* rot: where the toes point; sx, sz: the slope along it */
    print(x, y, z, rot, size, color, strong, last, sx = 0, sz = 0) { C.set(color); put(foot, x, y, z, 0, rot, sx, sz, U.uTime.value, FOOT, last, .01, size, C.r, C.g, C.b, Math.round(strong * 100) + R() * .9); foot = (foot + 1) % FEET; },
    /* a few breaths of dust round a point: r how far apart, push how hard they roll out, dx, dz where to */
    puff(n, x, y, z, r, push, dx, dz, size, color, strong = .5, life = .55) { C.set(color); for (let i = 0; i < n; i++) { const a = (i + R() * .7) / n * 6.283, s = Math.sin(a), c = Math.cos(a); put(next, x + s * r, y + size * .35, z + c * r, 0, s * push + dx, .25 + R() * .35, c * push + dz, U.uTime.value, PUFF, life * (.75 + R() * .5), .01, size * (.8 + R() * .5), C.r, C.g, C.b, Math.round(strong * 100) + R() * .9); if (++next >= all) next = FEET; } },
    update(dt) { if (till > -1) till -= dt; mesh.visible = till > -.2; g.instanceCount = high; if (hi >= 0) { for (const x of L) { x.clearUpdateRanges(); x.addUpdateRange(lo * 4, (hi - lo + 1) * 4); x.needsUpdate = true; } lo = 1e9; hi = -1; } },
    clear() { B.array.fill(-9); high = 0; till = -1; lo = 0; hi = all - 1; },
  };
}

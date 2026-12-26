/* The three town dogs as models: sculpted bodies and one shader that walks, trots, runs, sits, lies, sniffs, shakes and wags them.
   Each dog is a single draw call. Parts: 0 body and neck, 1 2 front legs, 3 4 back legs, 5 head, 6 eyes, 7 ears, 8 tail, 9 collar, 10 jaw, 12 nose. */
import * as THREE from 'three';
import { MB, C, L, tint, mixc, clamp } from './mb.js';
import { ell, cone, line, un, mirror, blob, front } from './sculpt.js';
import { surf, U } from './gfx.js';
import { Crowd } from './chars.js';
import { repaint } from './repaint.js';

/* shoulder, hip, neck and head hinges, knees, tail root, ears, how far the body drops when lying and how steeply it sits */
const RIG = {
  lab: { sh: [.46, .25], hip: [.46, -.29], neck: [.60, .27], head: [.84, .49], knee: [.24, .27], tail: [.56, -.40], ear: [.095, .925, .50], drop: .285, sit: .60, amp: .60, gloss: .80, rim: .11 },
  dach: { sh: [.215, .31], hip: [.215, -.36], neck: [.31, .34], head: [.47, .53], knee: [.115, .12], tail: [.30, -.47], ear: [.066, .545, .515], drop: .115, sit: .26, amp: .82, gloss: .86, rim: .035 },
};

/* a wide-headed, deep-chested labrador with a thick otter tail */
function lab(o) {
  const m = new MB(o.seed), f = C(o.c), hi = C(o.sheen), grey = C(0x8d8a8c), k = o.fat || 1;
  const coat = (x, y, z, a, b) => mixc(f, hi, clamp((b || 0) * .55 + .05));
  const body = un(.12, ell(0, .47, .20, .178 * k, .185, .21), ell(0, .475, -.04, .165 * k, .160, .26), ell(0, .485, -.30, .158 * k, .160, .16), ell(0, .40, .27, .115, .13, .13)), neck = cone(0, .58, .26, 0, .80, .44, .135, .108);
  blob(m, un(.10, body, neck), { lo: [-.25, .24, -.50], hi: [.25, .94, .58], res: .040, c: coat, l: L.fur, vr: 2 });
  for (const s of [-1, 1]) {
    const x = s * .108 * k; blob(m, un(.035, cone(x, .46, .245, x, .24, .235, .082, .052), cone(x, .24, .235, x, .07, .245, .050, .043), toes(x, .034, .285, .056, .036, .072, .034)), { lo: [x - .11, -.05, .10], hi: [x + .11, .56, .37], res: .029, c: coat, l: L.fur, k: s < 0 ? 1 : 2 });
    blob(m, un(.045, ell(x, .42, -.285, .080, .150, .125), cone(x, .33, -.25, x, .175, -.395, .070, .042), cone(x, .175, -.395, x, .06, -.365, .041, .037), toes(x, .032, -.325, .053, .034, .070, .034)), { lo: [x - .12, -.05, -.48], hi: [x + .12, .58, -.13], res: .031, c: coat, l: L.fur, k: s < 0 ? 3 : 4 });
  }
  const skull = ell(0, .885, .485, .142, .118, .150), snout = un(.04, ell(0, .842, .615, .086, .066, .105), ell(0, .848, .682, .072, .058, .062)), cheek = mirror(ell(.075, .835, .545, .062, .062, .075)), brow = mirror(ell(.055, .945, .570, .048, .030, .038)), head = un(.055, skull, snout, cheek, brow);
  blob(m, head, { lo: [-.19, .74, .30], hi: [.19, 1.03, .78], res: .027, c: (x, y, z, a, b) => mixc(coat(x, y, z, a, b), grey, (o.grey || 0) * clamp((z - .60) * 9 + (.86 - y) * 5) * clamp((.90 - y) * 16)), l: L.fur, k: 5, vr: 2 });
  blob(m, un(.03, ell(0, .800, .615, .056, .024, .095), ell(0, .806, .54, .05, .03, .05)), { lo: [-.09, .76, .46], hi: [.09, .85, .74], res: .022, c: mixc(f, grey, (o.grey || 0) * .9), l: L.fur, k: 10 });
  blob(m, ell(0, .818, .640, .034, .011, .078), { lo: [-.05, .79, .54], hi: [.05, .85, .74], res: .015, c: C(0xd9707a), l: L.plain, k: 10 });
  const zz = (x, y) => front(head, x, y, .9); m.ball(0, .872, zz(0, .868) + .004, .030, .023, .020, 0x0b0a0c, L.plain, { n: 6, seg: 10, k: 12 }); m.ball(-.008, .888, zz(0, .868) + .017, .008, .005, .005, 0xdfe8f0, L.plain, { n: 3, seg: 6, k: 12, e: .5 });
  eyes(m, zz, .060, .918, .0245, o.iris || 0x5a3418);
  blob(m, mirror(un(.03, ell(.120, .930, .478, .034, .026, .058), ell(.152, .868, .492, .020, .072, .062), ell(.150, .815, .515, .017, .034, .036))), { lo: [-.21, .75, .38], hi: [.21, .99, .60], res: .027, c: (x, y, z, a, b) => mixc(tint(f, .8), hi, clamp(b * .5)), l: L.fur, k: 7 });
  brush(m, [[0, .500, -.33, .060], [0, .528, -.47, .066], [0, .540, -.64, .054], [0, .528, -.76, .043], [0, .540, -.86, .026], [0, .552, -.90, .006]], .016, coat); m.hide = un(.10, body, neck);
  return m;
}
/* a proud sausage: long back, deep keel, short bowed legs, ears like petals */
function dach(o) {
  const m = new MB(o.seed), f = C(o.c), tan = C(o.tan), dark = tint(f, .62);
  const coat = (x, y, z, a, b) => mixc(mixc(f, dark, clamp((b || 0) * .7) * .55), tan, clamp((.185 - y) * 11) * .55 + clamp((z - .34) * 7) * clamp((.33 - y) * 8) * .85);
  const body = un(.10, ell(0, .245, .27, .130, .135, .19), ell(0, .245, .02, .116, .112, .27), ell(0, .25, -.30, .118, .118, .20), ell(0, .205, .30, .085, .098, .13)), neck = cone(0, .29, .33, 0, .46, .50, .098, .076);
  blob(m, un(.08, body, neck), { lo: [-.19, .06, -.54], hi: [.19, .58, .61], res: .032, c: coat, l: L.fur, vr: 2 });
  for (const s of [-1, 1]) {
    const x = s * .092, paw = (a, y) => mixc(f, tan, clamp((.125 - y) * 14)); blob(m, un(.03, cone(x, .215, .30, x * 1.06, .11, .285, .062, .043), cone(x * 1.06, .11, .285, x * 1.12, .045, .30, .042, .038), toes(x * 1.16, .029, .338, .050, .031, .062, .028)), { lo: [x - .10, -.05, .19], hi: [x + .10, .28, .41], res: .024, c: paw, l: L.fur, k: s < 0 ? 1 : 2 });
    blob(m, un(.035, ell(x, .205, -.355, .062, .088, .092), cone(x, .145, -.335, x * 1.04, .080, -.405, .048, .035), cone(x * 1.04, .080, -.405, x * 1.06, .04, -.385, .034, .032), toes(x * 1.08, .027, -.347, .047, .029, .058, .028)), { lo: [x - .10, -.05, -.48], hi: [x + .10, .30, -.24], res: .025, c: paw, l: L.fur, k: s < 0 ? 3 : 4 });
  }
  const skull = ell(0, .505, .525, .094, .082, .108), snout = un(.035, cone(0, .488, .59, 0, .470, .775, .060, .036), ell(0, .470, .785, .037, .032, .038)), brow = mirror(ell(.040, .548, .580, .034, .020, .028)), cheek = mirror(ell(.048, .470, .555, .044, .045, .060)), head = un(.045, skull, snout, brow, cheek);
  blob(m, head, { lo: [-.14, .39, .39], hi: [.14, .62, .87], res: .022, c: (x, y, z, a, b) => { const c = mixc(coat(x, .4, .2, a, b), tan, clamp((z - .60) * 6) * clamp((.492 - y) * 22 + .15) * .9), dot = Math.hypot(Math.abs(x) - .038, y - .565, (z - .60) * .6); return mixc(c, tan, clamp((.021 - dot) * 90) * .9); }, l: L.fur, k: 5, vr: 2 });
  blob(m, un(.02, cone(0, .438, .58, 0, .436, .745, .032, .022)), { lo: [-.05, .40, .52], hi: [.05, .47, .79], res: .017, c: mixc(f, tan, .8), l: L.fur, k: 10 });
  blob(m, ell(0, .452, .665, .021, .008, .070), { lo: [-.04, .435, .57], hi: [.04, .47, .75], res: .012, c: C(0xe07c84), l: L.plain, k: 10 });
  const zz = (x, y) => front(head, x, y, 1); m.ball(0, .482, zz(0, .478) + .003, .022, .017, .016, 0x140c0c, L.plain, { n: 6, seg: 10, k: 12 }); m.ball(-.006, .494, zz(0, .478) + .013, .006, .004, .004, 0xf0f4f8, L.plain, { n: 3, seg: 6, k: 12, e: .5 });
  eyes(m, zz, .046, .532, .0205, 0x3a1f10);
  blob(m, mirror(un(.03, ell(.084, .540, .508, .024, .022, .046), ell(.112, .455, .512, .016, .080, .056), ell(.114, .375, .520, .014, .050, .050))), { lo: [-.16, .29, .42], hi: [.16, .59, .60], res: .021, c: (x, y) => mixc(dark, tint(f, .8), clamp((y - .42) * 6)), l: L.fur, k: 7 });
  brush(m, [[0, .292, -.42, .046], [0, .304, -.54, .034], [0, .328, -.66, .026], [0, .366, -.77, .019], [0, .412, -.86, .011], [0, .434, -.89, .003]], .004, (x, y, z, a, b) => mixc(f, dark, clamp(b) * .5)); m.hide = un(.08, body, neck);
  return m;
}
/* dark round eyes with a warm ring and a highlight that survives the night */
function eyes(m, zz, ex, ey, r, iris) { for (const s of [-1, 1]) { const z = zz(s * ex, ey) - r * .30; m.fu = ey; m.ball(s * ex, ey, z, r * 1.08, r * 1.12, r * .95, iris, L.plain, { n: 6, seg: 10, k: 6 }); m.ball(s * ex * 1.02, ey, z + r * .40, r * .80, r * .86, r * .70, 0x050406, L.plain, { n: 6, seg: 10, k: 6 }); m.ball(s * ex * 1.02 + r * .26, ey + r * .38, z + r * .98, r * .27, r * .27, r * .18, 0xffffff, L.plain, { n: 4, seg: 7, k: 6, e: 1.3 }); m.fu = undefined; } }
/* a paw with its toes pressed in */
function toes(x, y, z, a, b, c, g) { const f = ell(x, y, z, a, b, c); return (X, Y, Z) => { const d = f(X, Y, Z), q = Math.min(Math.abs(X - x - g * .5), Math.abs(X - x + g * .5)) / .010; return d + .009 * Math.exp(-q * q) * clamp((Z - z) / c * 1.8); }; }
/* a tail in one sweep: round on top, a fringe of hair below */
function brush(m, pts, fringe, col) { const n = pts.length - 1, S = 26, at = t => { const x = clamp(t) * n, i = Math.min(n - 1, x | 0), k = x - i, a = pts[Math.max(0, i - 1)], b = pts[i], c = pts[i + 1], d = pts[Math.min(n, i + 2)]; return [0, 1, 2, 3].map(j => .5 * (2 * b[j] + (c[j] - a[j]) * k + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * k * k + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * k * k * k)); };
  m.grid(14, S, (u, v) => { const a = u * 6.28318, p = at(v), q = at(Math.min(1, v + .02)), o = at(Math.max(0, v - .02)), ty = q[1] - o[1], tz = q[2] - o[2], l = Math.hypot(ty, tz) || 1, r = Math.max(.001, p[3]) * (1 + .035 * Math.sin(v * 23 + a * 2)), dn = Math.max(0, -Math.cos(a)), y = Math.cos(a) * r - dn * dn * fringe * Math.sin(Math.min(1, v * 1.15) * 3.1416) * (1 + .5 * Math.sin(v * 34)); return [Math.sin(a) * r, p[1] - y * tz / l, p[2] + y * ty / l, u, v]; }, (u, v) => { const t = .5 + .5 * Math.cos(u * 6.28318); return col(.05, .4, -.5, 0, t * .8); }, L.fur, { k: 8 }); }
/* the way out to the skin of the neck, all round a tilted ring */
const ringR = (m, a, tilt, r) => { const c = Math.cos(tilt), s = Math.sin(tilt); return (th, h = 0) => { let lo = r * .3, hi = r * 2.2; for (let i = 0; i < 18; i++) { const q = (lo + hi) / 2, x = Math.sin(th) * q, z0 = Math.cos(th) * q, y = h * c - z0 * s, z = h * s + z0 * c; if (m.hide(a[0] + x, a[1] + y, a[2] + z) < 0) lo = q; else hi = q; } return lo; }; };
/* what goes round the neck follows its line, so nothing floats */
function collar(m, a, b, r, c, tag, w = .03) { const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...d), tilt = Math.atan2(d[2], d[1]); m.push(a[0], a[1], a[2], 0, 1, tilt); const fit = ringR(m, a, tilt, r); m.grid(28, 6, (u, v) => { const th = u * 6.28318, t = v * 2 - 1, k = Math.sqrt(Math.max(0, 1 - t * t * t * t)); return [Math.sin(th) * (fit(th, t * w) - .006 + k * .020), t * w, Math.cos(th) * (fit(th, t * w) - .006 + k * .020), u, v]; }, (u, v) => tint(C(c), v > .3 && v < .7 ? 1.12 : .9), L.cloth, { k: 9 }); r = fit(0); if (tag) { m.ball(0, -w - .012, r + .020, .021, .021, .007, tag, L.plain, { n: 5, seg: 10, k: 9, e: .25 }); } m.pop(); void l; }
function bandana(m, a, r, tilt, c) { const c1 = C(c), pale = C(0xf6e6d0); m.push(a[0], a[1], a[2], 0, 1, tilt); const fit = ringR(m, a, tilt, r); m.grid(28, 6, (u, v) => { const th = u * 6.28318, t = v * 2 - 1, k = Math.sqrt(Math.max(0, 1 - t * t * t * t)), q = fit(th, t * .028) - .006 + k * .026 + .003 * Math.sin(th * 9 + t * 4); return [Math.sin(th) * q, t * .028, Math.cos(th) * q, u, v]; }, (u, v) => tint(c1, .92 + .16 * v), L.cloth, { k: 9 }); r = fit(0) - .012;
  m.grid(12, 8, (u, v) => { const t = (u - .5) * 2, w = (1 - v) * 1.05, an = t * w, R = r + .026 + v * .016 + Math.sin(v * 3.1) * .016; return [Math.sin(an) * R, .005 - v * .215, Math.cos(an) * R + v * .030, u, v]; }, (u, v) => { const p = (Math.sin(u * 25) > .78 && Math.sin(v * 17 + 1) > .55) ? 1 : 0; return mixc(tint(c1, 1 - v * .18), pale, p * .8); }, L.cloth, { k: 9, flip: true }); m.ball(0, .0, -r - .026, .030, .024, .022, c1, L.cloth, { k: 9, n: 5, seg: 8 }); for (const s of [-1, 1]) m.ball(s * .030, -.040, -r - .030, .014, .040, .010, c1, L.cloth, { k: 9, n: 5, seg: 8 }); m.pop(); }

const POSE = /* glsl */`
  uniform vec4 uRg1,uRg2,uRg3,uRg4,uRg5;
  vec3 dX(vec3 p,float a){ float c=cos(a),s=sin(a); return vec3(p.x,p.y*c+p.z*s,p.z*c-p.y*s); }
  vec3 dY(vec3 p,float a){ float c=cos(a),s=sin(a); return vec3(p.x*c+p.z*s,p.y,p.z*c-p.x*s); }
  vec3 dZ(vec3 p,float a){ float c=cos(a),s=sin(a); return vec3(p.x*c-p.y*s,p.x*s+p.y*c,p.z); }
  /* uRg1 shoulder y z, hip y z. uRg2 neck y z, head y z. uRg3 knee front, knee back, tail y z. uRg4 ear xyz, stride. uRg5 lie drop, sit angle */
  vec3 dogP(vec3 p,float part){
    float ph=aAnim.x, st=min(aAnim.y,1.), run=smoothstep(1.05,1.7,aAnim.y), sit=aAnim.z, lie=aDye.x, shk=aDye.z, tm=uTime;
    vec3 sh=vec3(0.,uRg1.x,uRg1.y), hip=vec3(0.,uRg1.z,uRg1.w); float th=sit*uRg5.y, bob=abs(sin(ph))*st*.018*(1.-run)+run*(.5+.5*sin(ph+.9))*.07, rock=run*sin(ph)*.13, br=sin(tm*(2.1+uRg5.z*5.)+ph*.1);
    if(part>.5&&part<4.5){
      bool fr=part<2.5; float side=(part==1.||part==3.)?1.:-1., off=fr?(side>0.?0.:mix(3.1416,.55,run)):(side>0.?mix(3.1416,3.55,run):mix(0.,4.1,run)), sw=sin(ph+off), lift=max(0.,cos(ph+off));
      vec3 pv=fr?sh:hip; float a=sw*uRg4.w*(st*.80+run*.42), kn=fr?uRg3.x:uRg3.y, below=smoothstep(kn+.05,kn-.03,p.y), fold=(fr?-1.15:-.75)*lift*st*(1.+run*.35);
      vec3 q=p; vec3 kv=vec3(p.x,kn,fr?pv.z:pv.z+.03); q=mix(q,kv+dX(q-kv,fold),below);
      float rest=fr?lie*1.27:max(sit,lie)*1.27, an=fr?uRg3.x*.30:uRg3.y*.30; { vec3 av=vec3(p.x,an,q.z); av.z=mix(pv.z,q.z,.35); q=mix(q,av+dX(q-av,-rest*.95),smoothstep(an+.03,an-.02,p.y)); } if(!fr) q.x*=1.+.30*max(sit,lie); if(fr) q.x*=1.-.12*lie;
      q=dX(q-pv,a*(1.-rest)+rest+(fr?-sit*.05:0.))+pv; if(!fr) q=sh+dX(q-sh,0.)+(dX(hip-sh,th+rock)-(hip-sh)); q.y+=bob-lie*uRg5.x; return q; }
    /* the neck bends into the body: its weight grows from chest to skull */
    vec3 nk=vec3(0.,uRg2.x,uRg2.y), ax=vec3(0.,uRg2.z,uRg2.w)-nk; float w=(part==0.||part==9.)?smoothstep(.0,1.,dot(p-nk,ax)/dot(ax,ax)):part==8.?0.:1.;
    vec3 hd=vec3(0.,uRg2.z,uRg2.w);
    if(part==6.){ float bl=smoothstep(.975,1.,sin(tm*.71+ph*.01+uRg4.x*90.)); p.y=mix(p.y,uv.x,max(bl,uRg5.w)*.93); }
    if(part==10.){ vec3 j=hd+vec3(0.,-.03,.02); p=j+dX(p-j,-aPose.w*.42); }
    if(part==7.){ float s=p.x<0.?-1.:1.; vec3 e=vec3(uRg4.x*s,uRg4.y,uRg4.z); float fl=st*abs(sin(ph))*.16+run*(.35+.55*abs(sin(ph)))+shk*(.7+.6*sin(tm*41.+s))+smoothstep(.95,.99,sin(tm*.53+s*2.+uRg4.x*70.))*.25; vec3 q=dZ(p-e,s*fl); q=dX(q,clamp(-aPose.y,-.5,1.4)*.62-run*.45); p=e+q; }
    if(w>0.){ vec3 q=p; if(aDye.y!=0.&&w>.6) q=hd+dZ(q-hd,aDye.y*smoothstep(.6,1.,w)); q=nk+dX(dY(q-nk,aPose.x*w*.75),(aPose.y-th*.9-rock*.6)*w); if(w>.6) q=q; p=q; }
    if(part==8.){ vec3 t0=vec3(0.,uRg3.z,uRg3.w); float d=clamp((t0.z-p.z)*2.2,0.,1.), wg=max(aPose.z,0.), tuck=max(-aPose.z,0.); vec3 q=dX(p-t0,-wg*.42+tuck*.95-run*.35+sit*.35-lie*.10-.10); q=dY(q,sin(tm*(8.+wg*7.)-d*1.3)*wg*(.25+.75*d)*.75+sin(tm*1.3)*.05); p=t0+q; }
    if(part==0.||part==9.){ p.x*=1.+.018*br*(1.-w); p.y+=.004*br; }
    vec3 q=sh+dX(p-sh,th+rock); q.x+=shk*sin(tm*41.+p.z*5.)*.035; q=mix(q,vec3(0.,uRg1.x,q.z)+dZ(q-vec3(0.,uRg1.x,q.z),sin(tm*41.+p.z*5.)*.34),shk); q.y+=bob-lie*uRg5.x; q.x+=sin(ph)*st*.012; return q; }
  vec3 dogN(vec3 n,float part){ return normalize(dogP(position+n*.01,part)-dogP(position,part)); }`;
const MAIN = 'void main() {';
/* the crowd's own material with the dogs' skeleton put in its place, plus a wet shine for noses and a rim so that black reads at night */
function hide(rig) {
  const r = RIG[rig], u = { uRg1: { value: new THREE.Vector4(...r.sh, ...r.hip) }, uRg2: { value: new THREE.Vector4(...r.neck, ...r.head) }, uRg3: { value: new THREE.Vector4(...r.knee, ...r.tail) }, uRg4: { value: new THREE.Vector4(...r.ear, r.amp) }, uRg5: { value: new THREE.Vector4(r.drop, r.sit, 0, 0) }, uGl: { value: new THREE.Vector2(r.gloss, r.rim) } };
  const m = surf('crowd'), was = m.onBeforeCompile; m.customProgramCacheKey = () => 'hound';
  m.onBeforeCompile = s => { was(s); Object.assign(s.uniforms, u); s.vertexShader = s.vertexShader.replace(MAIN, POSE + '\n' + MAIN).replace('objectNormal=turnN(objectNormal,', 'objectNormal=dogN(objectNormal,').replace('crowdPose(transformed);', 'transformed=dogP(transformed,floor(aux.z+.5));');
    s.fragmentShader = s.fragmentShader.replace(MAIN, 'uniform vec2 uGl;\n' + MAIN).replace('float roughnessFactor=nr.b;', 'float roughnessFactor=nr.b; { float pt=floor(vAux.z+.5); roughnessFactor=pt==6.||pt==12.?.10:pt==9.?.8:mix(roughnessFactor,uGl.x,.8); }').replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n { float rq=pow(1.-max(dot(normal,normalize(vViewPosition)),0.),2.6); vec3 wn=inverseTransformDirection(normal,viewMatrix); reflectedLight.indirectDiffuse+=uGl.y*rq*(.45+.55*wn.y)*(vec3(.55,.72,.92)+uAmb*3.); }'); m.userData.ok = /dogP\(transformed/.test(s.vertexShader) && /dogN\(objectNormal/.test(s.vertexShader); };
  const d = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); d.customProgramCacheKey = () => 'houndshade'; d.onBeforeCompile = s => { Object.assign(s.uniforms, u, { uTime: U.uTime }); s.vertexShader = s.vertexShader.replace(MAIN, 'attribute vec4 aux,aAnim,aPose,aDye; uniform float uTime;\n' + POSE + '\n' + MAIN).replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed=dogP(transformed,floor(aux.z+.5));'); };
  return [m, d, u];
}

export const DOGS = [
  { id: 'heidi', n: 'Heidi', they: 'she', rig: 'dach', s: 1.30, v: 1.45, pace: 1.35, top: 6.4, step: 8.6, make: () => { const m = dach({ seed: 801, c: 0x8a4a24, tan: 0xd39a62 }); collar(m, [0, .375, .415], [0, .46, .50], .098, 0x2f7f86, 0xf0c860, .020); return m; } },
  { id: 'ketchup', n: 'Ketchup', they: 'he', rig: 'lab', s: 1.12, v: 1, pace: 1.7, top: 7.4, step: 5.0, make: () => { const m = lab({ seed: 802, c: 0x2a2130, sheen: 0x5d4d68 }); bandana(m, [0, .675, .335], .134, .62, 0xc42f26); return m; } },
  { id: 'murphy', n: 'Murphy', they: 'he', rig: 'lab', s: 1.22, v: .82, pace: 1.15, top: 6.0, step: 4.6, make: () => { const m = lab({ seed: 803, c: 0x2d2430, sheen: 0x62526a, grey: .95, fat: 1.07, iris: 0x6a4220 }); collar(m, [0, .690, .345], [0, .80, .44], .133, 0x3a6a9c, 0xe8d9b0, .027); return m; } },
];
export const dogGeo = d => d.geo ??= repaint(d.make().geo(), { stroke: .30, black: true });
/* one dog, ready to draw */
export function hound(d, scene) { const c = new Crowd(dogGeo(d), 1, scene), [m, shade, u] = hide(d.rig); c.m.material = m; c.m.customDepthMaterial = shade; return { c, u, m }; }

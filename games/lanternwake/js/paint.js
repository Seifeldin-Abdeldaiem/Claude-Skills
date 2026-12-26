/* The look of the whole game. Every surface has its own colour, a chosen way of turning towards the light and a chosen way of falling into shade,
   with a brushed edge between the two. Nothing here is worked out from physics; each number was picked by eye. */
import * as THREE from 'three';

const v = (...a) => new THREE.Vector3(...a);
/* key, add: what sunlight does to a colour. shS, shA: what shade does. back: light that comes through leaves and round edges. pool: lantern strength.
   The sky is five bands, each with a colour away from the sun (0) and one towards it (1). cloud0, cloud1: dark and lit side of the clouds. */
export const HOURS = {
  morn: { key: v(1.10, .97, .82), shS: v(.47, .50, .60), shA: v(.055, .045, .115), back: v(1, .74, .44), pool: .20, hor0: v(.92, .78, .74), hor1: v(1.0, .86, .64), low0: v(.74, .68, .80), low1: v(.98, .76, .66), mid0: v(.50, .54, .76), mid1: v(.66, .62, .78), top: v(.29, .38, .64), cl0: v(.64, .58, .76), cl1: v(1.0, .86, .74) },
  noon: { key: v(1.10, 1.00, .82), shS: v(.47, .50, .59), shA: v(.055, .045, .115), back: v(1, .80, .46), pool: .10, hor0: v(.93, .82, .76), hor1: v(1.0, .90, .72), low0: v(.74, .76, .85), low1: v(.92, .82, .76), mid0: v(.48, .59, .80), mid1: v(.60, .66, .82), top: v(.30, .43, .70), cl0: v(.72, .70, .84), cl1: v(1.0, .92, .82) },
  gold: { key: v(1.16, 1.00, .72), shS: v(.47, .50, .60), shA: v(.05, .045, .11), back: v(1, .70, .34), pool: .35, hor0: v(.86, .72, .68), hor1: v(1.0, .85, .54), low0: v(.68, .62, .72), low1: v(1.0, .74, .50), mid0: v(.44, .52, .74), mid1: v(.74, .62, .66), top: v(.23, .33, .58), cl0: v(.58, .50, .68), cl1: v(1.0, .80, .60) },
  dusk: { key: v(1.09, .95, .76), shS: v(.43, .46, .54), shA: v(.05, .04, .115), back: v(1, .62, .32), pool: .85, hor0: v(.93, .67, .58), hor1: v(1.0, .80, .52), low0: v(.80, .55, .60), low1: v(.99, .66, .47), mid0: v(.49, .41, .62), mid1: v(.66, .46, .60), top: v(.235, .245, .46), cl0: v(.44, .37, .58), cl1: v(1.0, .67, .52) },
  blue: { key: v(.70, .66, .80), shS: v(.33, .38, .53), shA: v(.035, .04, .115), back: v(.9, .55, .50), pool: 1, hor0: v(.42, .37, .55), hor1: v(.80, .50, .50), low0: v(.31, .31, .52), low1: v(.55, .37, .53), mid0: v(.18, .21, .41), mid1: v(.27, .25, .46), top: v(.075, .11, .27), cl0: v(.20, .20, .39), cl1: v(.52, .36, .50) },
  night: { key: v(.53, .66, .86), shS: v(.25, .32, .46), shA: v(.018, .034, .085), back: v(.45, .62, .95), pool: 1.05, hor0: v(.19, .26, .44), hor1: v(.26, .33, .50), low0: v(.13, .20, .38), low1: v(.17, .24, .42), mid0: v(.075, .125, .29), mid1: v(.09, .14, .31), top: v(.035, .062, .18), cl0: v(.10, .14, .30), cl1: v(.28, .35, .54) },
  /* rooms, the Hollow, the Gloamwood */
  room: { key: v(1.06, .99, .87), shS: v(.62, .57, .60), shA: v(.05, .04, .07), back: v(0, 0, 0), pool: .42 },
  roomdusk: { key: v(1.08, .95, .78), shS: v(.56, .515, .545), shA: v(.05, .03, .075), back: v(0, 0, 0), pool: .72 },
  roomnight: { key: v(.70, .58, .56), shS: v(.47, .37, .42), shA: v(.035, .025, .065), back: v(0, 0, 0), pool: .95 },
  cave: { key: v(.47, .57, .78), shS: v(.27, .30, .41), shA: v(.024, .028, .064), back: v(0, 0, 0), pool: 1.1 },
  wood: { key: v(.53, .64, .90), shS: v(.25, .30, .48), shA: v(.024, .028, .088), back: v(.3, .35, .6), pool: 1.1 },
};
/* what the clock says: [hour of the game's day, which light] */
export const CLOCK = [[0, 'morn'], [1.3, 'noon'], [3.6, 'noon'], [4.7, 'gold'], [5.45, 'dusk'], [6.15, 'dusk'], [6.75, 'blue'], [7.5, 'night'], [10.5, 'night'], [11.15, 'blue'], [11.6, 'morn'], [12, 'morn']];
export const TONE = Object.fromEntries(Object.entries(HOURS.dusk).map(([k, x]) => ['p_' + k, { value: x.isVector3 ? x.clone() : x }])); TONE.p_sun = { value: v(-.3, .155, -.94).normalize() }; TONE.p_out = { value: 1 }; TONE.p_dir = { value: 1 }; TONE.p_cloud = { value: .2 };
const GREY = v(), tmp = v();
/* a and b are names from HOURS, t how far from one to the other. cloud and rain wash the colour out by day */
export function light(a, b, t, dull = 0) { const A = HOURS[a], B = HOURS[b]; for (const k in A) { const u = TONE['p_' + k]; if (!A[k].isVector3) { u.value = A[k] + (B[k] - A[k]) * t; continue; } const o = u.value.copy(A[k]).lerp(B[k], t); if (dull > 0 && k !== 'back') { const g = o.x * .3 + o.y * .5 + o.z * .2; o.lerp(GREY.set(g * .90, g * .97, g * 1.08), dull * .72); if (k === 'key') o.lerp(tmp.copy(TONE.p_shS.value).multiplyScalar(1.45), dull * .45); else if (k === 'shS') o.multiplyScalar(1 + dull * .16); } else if (dull > 0) o.multiplyScalar(1 - dull); } }

export const SKY = /* glsl */`uniform vec3 p_hor0,p_hor1,p_low0,p_low1,p_mid0,p_mid1,p_top,p_cl0,p_cl1;
vec3 skyBase(vec3 d){ float s=max(dot(normalize(vec3(d.x,0.,d.z)+1e-4),normalize(vec3(p_sun.x,0.,p_sun.z)+1e-4)),0.),h=max(d.y,0.); s=pow(s,2.2);
  vec3 c=mix(mix(p_hor0,p_hor1,s),mix(p_low0,p_low1,s),smoothstep(.0,.13,h)); c=mix(c,mix(p_mid0,p_mid1,s*.9),smoothstep(.08,.34,h)); return mix(c,p_top,smoothstep(.24,.80,h)); }`;
/* everything is mixed as the eye sees it and handed on as light */
/* what distance does to a colour: everything far away turns into one more of those hills */
export const FAR = `vec3 farCol(vec3 r){ vec3 b=skyBase(vec3(r.x,max(r.y*.5,.0),r.z)); return mix(b,mix(p_mid0,p_top,.38)*vec3(1.02,.98,1.12),.50); }`;
export const EYE = 'vec3 p_lin(vec3 c){ return -log(1.-min(pow(max(c,0.),vec3(2.2)),vec3(.93)))/1.5; } vec3 p_eye(vec3 c){ return pow(1.-exp(-1.5*max(c,0.)),vec3(1./2.2)); } vec3 p_rt(vec3 c){ return sqrt(max(c,0.)); }';

export const DECL = /* glsl */`uniform vec3 p_key,p_shS,p_shA,p_back,p_sun; uniform float p_pool,p_out,p_dir; ${EYE}
/* the meadow of the dusk picture: three greens, each a pair of light and shade, laid over each other in wide patches */
vec3 meadowMix(vec2 p,vec3 a,vec3 b,vec3 c){ float n=vt(p*.055+40.),m=vt(p*.17+11.); return mix(mix(a,b,smoothstep(.42,.63,n*.7+m*.3)),c,smoothstep(.58,.78,vt(p*.040+90.)*.65+m*.35)); }
vec3 meadowCol(vec2 p,vec3 cty){ return meadowMix(p,vec3(0.592,0.643,0.343),vec3(0.414,0.570,0.362),vec3(0.692,0.676,0.386))*mix(vec3(1.),sqrt(max(cty*2.,0.)),.85); }
vec3 meadowShade(vec2 p,vec3 cty){ return meadowMix(p,vec3(0.200,0.322,0.310),vec3(0.129,0.247,0.286),vec3(0.325,0.357,0.298))*mix(vec3(1.),sqrt(max(cty*2.,0.)),.6); }
/* things made by hand (brush.js) bring their own shaded colour along, chosen for dusk; at other hours it moves with everything else */
/* light through thin cloth takes some of the cloth's colour: a blue cloak has pale blue ridges, not pink ones */ vec3 p_B=vec3(1.); vec3 p_S=vec3(-1.); const vec3 p_K=vec3(1.10,.97,.79); vec3 ownShade(vec3 d,vec3 dk){ return p_S.x<0.?dk:dk*clamp(p_S/(d*vec3(.43,.46,.54)+vec3(.05,.04,.115)*(.75+.5*d)),.45,1.9); }
/* d: the thing's own colour as seen in plain light. nl: how it faces the light. sh: 0 in shadow. br: brushwork, -.5 to .5 */
vec3 painted(vec3 d,vec3 N,vec3 V,float nl,float sh,float br,float thin,vec3 E,float shy){
  float t=smoothstep(-.07,.07,nl-.10+br*.42)*mix(smoothstep(.36,.64,sh+br*.30),.16+.84*smoothstep(.0,1.,sh+br*.10),step(.6,uCave)*step(uCave,.8))*shy;
  vec3 dk=ownShade(d,d*p_shS+p_shA*(.75+.5*d))*(.93+.18*N.y); dk+=vec3(.05,.015,-.01)*max(-N.y,0.)*d; dk*=1.+br*.13; vec3 lt=d*p_key*(1.+br*.10); lt=mix(lt,lt*mix(vec3(1.08,1.03,.94),vec3(1.02,1.,.97),smoothstep(.25,.6,p_sun.y))+p_key*.035,smoothstep(-.02,.10,nl-.66+br*.5));
  vec3 c=mix(dk,lt,t); float bk=pow(max(dot(-V,p_sun),0.),2.5)*p_out,rim=pow(1.-max(dot(N,V),0.),2.6); c+=max(1.-c,0.)*p_back*p_B*(thin*bk*(.12+.75*rim)*smoothstep(.3,.7,sh));
  /* lanterns: a warm pool in two steps, soft between */
  float m=max(E.r,max(E.g,E.b)); if(m>.004){ float w=1.-exp(-m*1.25)+br*.07*min(1.,m*4.); float q=w*.52+.22*smoothstep(.17,.25,w)+.24*smoothstep(.50,.60,w); vec3 hue=mix(vec3(1.),E/m,.80)*vec3(1.05,1.02,1.12); /* the sun outshines a lantern; the moon does not. By night the pool is one warm patch, and moon shadows drown in it */ float nm=smoothstep(.0,.28,p_key.b-p_key.r)*p_out; c=mix(c,mix(dk,lt,.42),nm*smoothstep(.06,.40,w)); c+=max(vec3(1.)-c*vec3(.92,1.,1.05),0.)*mix(d,vec3(.5),.10)*hue*q*p_pool*(1.-mix(t*.55,.20,nm)*p_out); }
  return c; }
`;
/* a lit paper lamp or window: pale in the middle, deep at the rim */
const GLOW = /* glsl */`{ float g=vAux.y; if(g>0.){ float nv=max(dot(N,V),0.),fl=.96+.03*sin(uTime*5.+vW.x*3.1+vW.z*2.3)+.04*sin(uTime*.85+vW.x*.21+vW.z*.17); SHADES
  fl*=mix(.04,1.,lampOn(vW.xz)); if(uEer.w>.002){ float ee=eer(vW.xz); fl*=1.-ee*(.55+.35*step(.35,fract(sin(floor(uTime*11.)*7.3+floor(vW.x*.4)*3.1)*43.7))); }
  vec3 h=vColor.rgb/max(.001,max(vColor.r,max(vColor.g,vColor.b))); float w=clamp(g*.42,0.,1.)*fl; vec3 mid=mix(h,vec3(1.,.90,.58),.55)*1.06,edge=h*vec3(1.,.66,.42); vec3 em=mix(edge,mid,smoothstep(.15,.95,nv))*(.66+.34*smoothstep(.72,.97,max(vColor.r,max(vColor.g,vColor.b)))); c=mix(c,em,min(1.,w*1.25)); glow=w; } }`;

/* walls, wood, cloth, people: their colour times the pattern of what they are made of, the pattern kept faint */
const BODY = (solid, crowd) => /* glsl */`
  float ly=floor(vAux.x+.5),room=step(.6,uCave)*step(uCave,.8); vec2 mu=vM*(ly>13.5?1.:mix(.25,.62,room)); vec4 A1=texture(uA,vec3(mu,min(ly,21.))); vec3 av=uMean[int(min(ly,21.))],tx=mix(av,A1.rgb,ly>13.5?.9:${crowd ? '.35' : '.55'}); vec3 lc=vColor.rgb;
  if(ly>13.5&&ly<19.5){ float mw=max(.05,fwidth(A1.a)*.8),mt=smoothstep(.55-mw,.55+mw,A1.a); lc=${crowd ? '/* woven in, not printed on: from across the street a robe is one colour first */ mix(lc,mix(lc*1.5,vec3(.90,.76,.54),.26),mt*.52)' : 'mix(lc,mix(lc*1.6,vec3(.92,.74,.44),.40),mt*.85)'}; }
  lc*=tx*tx*(ly==6.?1.35:1.55)*mix(1.,vAux.w,.55);
  ${solid ? `if(vAux.z>20.5){ vec2 k=vM*1.1+300.; float a1=vt(k*.9)*.5+vt(k*2.3)*.3+vt(k*6.1)*.2,side=step(30.,vM.y); vec2 pc=floor(vM*(side>.5?9.:3.4)),pf=fract(vM*(side>.5?9.:3.4))-.5; float ph=h1(pc+17.),pr=mix(.06,.34,fract(ph*7.3)),pore=step(side>.5?.35:.62,ph)*smoothstep(pr,pr*.45,length(pf-(h2(pc)-.5)*.5)); float lace=smoothstep(.52,.70,a1)*.75+smoothstep(.60,.74,vt(k*4.4))*.3; if(side<.5) lc=mix(lc*1.12,lc*vec3(.52,.36,.22),lace); lc*=.86+.28*vt(vM*17.+90.); lc*=1.-pore*(side>.5?.42:.55); }
  if(ly==6.){ float ms=smoothstep(.45,.85,N.y+vt(vW.xz*2.)*.4-.25)*(1.-uCave); lc=mix(lc,vec3(.17,.24,.075)*(.7+.6*A1.a),ms*.8*smoothstep(2.4,1.5,vColor.r/max(vColor.b,.02))); }` : ''}
  d=p_rt(lc); float gy=dot(d,vec3(.3,.5,.2)); d=mix(vec3(gy),d,.80)*vec3(1.03,1.,.96); d=.045+d*.955; thin=${crowd ? '1.' : '.55'}; E=lamps(vW,N);
  /* a pale colour keeps its hue instead of running over into yellow */ d/=max(1.,max(d.r,max(d.g,d.b))*1.06);
  if(uDay>0.&&vAux.y>.75&&vAux.y<.85) d=mix(d,vec3(.36,.70,.70),uDay*.8);
  if(ly>29.5&&ly<32.){ d=vColor.rgb/p_K; p_S=vec3(vM.x,vAux.w,vM.y); thin=ly>30.5?1.3:.7;${crowd ? ' /* moonlight cools a dye, it does not make neon of it; and in full sun blue cloth pales */ { vec3 q=p_key/p_K; float g=dot(q,vec3(.3,.5,.2)); d*=mix(vec3(1.),vec3(g)/q,.62*(1.-smoothstep(.60,.95,q.r))); d=mix(d,vec3(dot(d,vec3(.3,.5,.2))),smoothstep(.02,.22,d.b-d.r)*mix(.22,.24,uDay)); d*=1.-.06*uDay*smoothstep(.02,.22,d.b-d.r); { float bl=smoothstep(.02,.22,p_S.b-p_S.r); p_S=mix(p_S,vec3(dot(p_S,vec3(.3,.5,.2))),.20*bl); p_B=mix(vec3(1.),vec3(.80,1.18,2.3),bl*.85*smoothstep(-.1,.3,p_back.r-p_back.b)); } }' : ''} }`;
const GROUND = /* glsl */`
  if(N.y<0.) N=-N; vec2 q=mapUV(vW.xz); vec4 cty=uCave<.5&&uSize>479.?texture2D(uLand,q):vec4(.5,.5,.5,0.),a=texture2D(uSplA,q),b=texture2D(uSplB,q); float gr=0.;
  float r1=vt(vW.xz*1.1+vW.y*.6)-.5,r2=vt(vW.xz*3.7+vW.y*1.7)-.5,r3=vt(vW.xz*.6+9.),rag=r1*.17+r2*.10,steep=smoothstep(.87,.66,N.y+rag),wide=(1.-uCave)*step(.5,step(54.,abs(vW.x+6.))+step(48.,abs(vW.z-2.))+step(vW.x,-32.5)),bank=wide*(1.-cty.a)*smoothstep(1.12,.62,vW.y+rag*1.6);
  float w[8]; w[0]=a.r;w[1]=a.g;w[2]=a.b;w[3]=a.a;w[4]=b.r;w[5]=b.g;w[6]=b.b+steep*2.5*(1.-bank*.94);w[7]=b.a; w[3]+=bank*smoothstep(.97,.80,N.y+rag*.5)*1.7*(1.-step(.99,uCave));
  /* each kind of ground is a wash of its own; where two meet the edge is torn like paper */
  w[0]+=r2*.55+r1*.25; w[1]+=r1*.5-r2*.2; w[2]-=r1*.4; w[3]-=r2*.5; w[4]+=.10; w[5]-=r2*.3; vec3 P[8]; P[0]=meadowCol(vW.xz,cty.rgb); P[1]=mix(vec3(.43,.46,.27),vec3(.47,.445,.27),smoothstep(.45,.7,vt(vW.xz*.31+50.)))*mix(vec3(1.),sqrt(cty.rgb*2.),.8); vec3 ck=mix(vec3(1.),sqrt(cty.rgb*2.),.55);
  P[2]=vec3(.80,.735,.665)*mix(vec3(1.),ck,.4); P[3]=mix(vec3(0.799,0.728,0.650),vec3(0.610,0.481,0.427),smoothstep(.62,.9,r3)*.6)*ck; P[4]=vec3(.715,.675,.645); P[5]=vec3(.55,.40,.325)*ck; float gw=0.,gv=1.; { /* bare rock: broad planes of warm and cool, and across them the lines of old layers, thick and thin, that start and stop as a brush would. Moss only where a ledge would hold it */
    float al=dot(vW.xz,vec2(.92,.80)),near2=smoothstep(58.,18.,distance(vW,uCamP)),wv=vW.y+al*.13+vt(vec2(al*.16,vW.y*.10+3.))*2.6+r1*.16; float y2=wv*.62+.55*sin(wv*1.27)+.25*sin(wv*2.9+1.),lb=floor(y2),lf2=fract(y2),lh=ign(vec2(lb*3.+.7,2.3));
    /* planes as a knife would lay them: broad blocks with straight crooked sides, course upon course */ float c3=floor(y2*.42+.3*sin(al*.21)),sx=al*.115+ign(vec2(c3*7.+.3,1.1))*9.+vW.y*.05*sin(c3*2.7)+r2*.02,bi=floor(sx); float pl=.30+.42*mix(ign(vec2(bi+.5,c3*3.1+2.)),ign(vec2(bi+1.5,c3*3.1+2.)),smoothstep(.96,1.,fract(sx))),br=smoothstep(.44,.60,vt(vec2(al*.75+lb*5.3,lb*2.7))); /* where a line is drawn at all */
    P[6]=mix(vec3(.75,.69,.63),vec3(.60,.555,.56),smoothstep(.40,.56,pl)); P[6]*=.92+.16*lh; P[6]=mix(P[6],P[6]*(lh>.5?vec3(1.07,.97,.90):vec3(.95,.97,1.05)),.6);
    P[6]*=1.+near2*((smoothstep(.38,.64,vt(vec2(al*.8+vW.y*.7,vW.y*3.4-al*.9)))-.5)*.15+(vt(vec2(al*2.2,vW.y*6.5-al*1.2))-.5)*.08);
    float seam=smoothstep(.11+.10*r2,.01,lf2)*br; P[6]=mix(P[6],P[6]*vec3(.62,.57,.70),seam*(.35+.40*near2)); P[6]*=1.+.13*br*smoothstep(.80,.93,lf2);
    float ms2=smoothstep(.54,.70,vt(vec2(al*.42+lb*3.7,lb*1.9+vW.y*.2))+(N.y-.45)*.45)*smoothstep(.45+.4*r2,.90,lf2+r2*.4); P[6]=mix(P[6],vec3(.47,.535,.33),ms2*.75*(1.-vSn))*ck; P[6]=mix(P[6],mix(vec3(.60,.60,.68),vec3(.50,.51,.61),smoothstep(.40,.56,pl))*(.93+.14*lh)*(1.-.24*seam),smoothstep(.02,.45,vSn)*.92);
    /* where the country is green, grass comes down over the bank in tongues, and bare stone looks out between them */
    float gn=smoothstep(-.10,-.02,cty.g-cty.r)*(1.-vSn); if(gn>.01){ float tg=vt(vec2(al*.42+vW.y*.12,vW.y*.34+7.))*.62+vt(vec2(al*1.2,vW.y*.95))*.38+(N.y-.42)*.75+.46*smoothstep(.30,.50,N.y)+r2*.10; float bl=smoothstep(.36,.64,vt(vec2(al*2.1+vW.y*.8,vW.y*2.3-al*.6)+vt(vW.xz*.9)*1.2)),b2=vt(vec2(al*6.,vW.y*5.+al)); tg=smoothstep(.47,.56,tg+(bl-.5)*.10*near2+(b2-.5)*.10*near2)*gn; gw=tg; P[6]=mix(P[6],mix(P[0],P[0]*vec3(.70,.80,.72),smoothstep(.62,.40,vt(vec2(al*1.1,vW.y*.8+3.)))),tg*.94); gv=1.+tg*near2*((bl-.5)*.13+(smoothstep(.28,.72,vt(vec2(al*3.6+vW.y*1.9,vW.y*3.2-al*1.4)+r2))-.5)*.14+(b2-.5)*.09); P[6]*=gv; P[6]*=1.-.20*gn*smoothstep(.0,.5,tg)*smoothstep(1.,.5,tg); } } P[7]=vec3(.68,.53,.42)*ck;
  float sum=0.; d=vec3(0.); for(int i=0;i<8;i++){ float k=max(w[i],0.); k*=k; k*=k; k*=k; d+=P[i]*k; sum+=k; if(i<2) gr+=k; if(i==6) gr+=k*gw; } d/=max(sum,1e-5); gr/=max(sum,1e-5);
  float pv=max(w[4],0.); if(pv>.55&&uCave<.5&&N.y>.8){ /* a street: the same trodden sand as every path on the island, with flat stones let into it one by one. Each has its own outline and a clean edge; here and there one was never laid */
      float pd=distance(vW,uCamP),far=smoothstep(34.,9.,pd); vec2 vp=vW.xz*1.30+vec2(vt(vW.xz*.8),vt(vW.xz*.8+31.))*.55,vc=floor(vp),vf=vp-vc,mr=vec2(0.),mi=vec2(0.); float f1=9.,e=9.;
      for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 g=vec2(float(x),float(y)),o=vc+g,q=g+vec2(ign(o*3.+1.7),ign(o.yx*5.+4.1))*.66+.17-vf; float l=dot(q,q); if(l<f1){ f1=l; mr=q; mi=o; } }
      for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 g=vec2(float(x),float(y)),o=vc+g,q=g+vec2(ign(o*3.+1.7),ign(o.yx*5.+4.1))*.66+.17-vf,dq=q-mr; if(dot(dq,dq)>1e-4) e=min(e,dot(.5*(mr+q),normalize(dq))); }
      float hs=ign(mi*11.+3.7),h2=fract(hs*13.7),gap=.075+.055*h2; e=min(e-gap,(.60+.10*h2-sqrt(f1))*.8)+(vt(vW.xz*5.)-.5)*.022; float fw=.006+pd*.0022,laid=step(hs,mix(.20,.80,smoothstep(.60,1.05,pv))),near3=smoothstep(52.,24.,pd),on=mix(.62*mix(.25,.86,smoothstep(.60,1.05,pv)),smoothstep(-fw,fw,e)*laid,near3);
      vec3 sd=P[3]*(1.-.11*laid*near3*smoothstep(-.10,-.01,e)),st=mix(vec3(.705,.660,.650),vec3(.625,.615,.665),smoothstep(.25,.75,fract(hs*5.3)))*(.95+.09*h2); st*=1.+far*((vt(vec2(vW.x*1.1+vW.z*.5,vW.z*3.2-vW.x*.4)+hs*30.)-.5)*.07+.055*smoothstep(.075,.03,e)*smoothstep(-.2,.5,-mr.y)); float ms=smoothstep(.62,.78,vt(vW.xz*.40+40.)); sd=mix(sd,vec3(.50,.55,.33),ms*.55*laid*near3*smoothstep(-.12,-.02,e));
      d=mix(d,mix(sd,st,on),smoothstep(.55,.80,pv));
    vec2 sq=vW.xz-vec2(0.,3.4); float r=length(sq); if(r<7.2){ float an=atan(sq.y,sq.x)/6.28318,qq=r+r3*.05; float edge=smoothstep(.045,.015,abs(qq-2.9))+smoothstep(.045,.015,abs(qq-4.2))+smoothstep(.045,.015,abs(qq-6.9))+smoothstep(.04,.015,abs(qq-5.)),pet=smoothstep(.1,.0,abs(abs(qq-5.95)-.80*abs(sin(an*37.699)))-.05),band=smoothstep(2.9,3.,qq)*smoothstep(7.,6.8,qq); vec3 mo=mix(vec3(1.03,1.01,.98),vec3(.84,.79,.82),pet); mo=mix(mo,vec3(.80,.90,.94),step(4.2,qq)*step(qq,5.)*step(.5,fract(an*36.))); /* laid from wedges, in three rings, each its own shade */ float ring=qq<2.9?0.:qq<4.2?1.:qq<5.?2.:3.,cn=ring<.5?12.:ring<1.5?22.:ring<2.5?36.:30.,wa=an*cn+ring*.37,wi=floor(wa),wf=abs(fract(wa)-.5),wh=ign(vec2(wi*3.+ring*17.,ring*5.+2.)); float wj=smoothstep(.5-.045/max(.2,r*6.283/cn),.5,wf); mo*=(.95+.09*wh)*mix(vec3(1.),fract(wh*7.)>.5?vec3(1.05,.98,.94):vec3(.95,.97,1.03),.6); mo*=1.+far*((smoothstep(.40,.62,vt(vec2(an*60.+wh*9.,r*4.5)))-.5)*.16+(vt(vec2(an*130.,r*9.+wh*5.))-.5)*.10); mo*=1.-.42*wj*(1.-pet);
      mo*=1.-.42*clamp(edge,0.,1.); d=mix(d,vec3(.76,.69,.64)*mo,band*.94); } }
  d*=.96+.08*r3; if(uCave>.5) d*=mix(1.,.30,smoothstep(1.7,3.6,vW.y))*vec3(.86,.90,.96); d*=mix(1.,.72,smoothstep(.45,.0,vW.y)*(1.-uCave)); float cd=distance(vW,uCamP);
  if(uCave>.9&&cd<34.&&N.y>.72){ /* the floor of the Hollow: old rock, split into plates that no two hands would draw alike. Moss takes some of the cracks, water darkens others */ vec2 vp=vW.xz*.62+vec2(r1,r3)*.55+vec2(r2*.12),vc=floor(vp),vf=fract(vp),vi=vec2(0.); float f1=9.,f2=9.; for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 g=vec2(float(x),float(y)),o=vc+g; vec2 jt=vec2(ign(o*3.+1.7),ign(o.yx*5.+4.1))*.86+.07; float e=dot(g+jt-vf,g+jt-vf); if(e<f1){ f2=f1; f1=e; vi=o; } else if(e<f2) f2=e; } f1=sqrt(f1); f2=sqrt(f2);
    float ck2=f2-f1,vh=ign(vi*9.+2.3),fr=smoothstep(34.,18.,cd)*smoothstep(.72,.86,N.y),pth=smoothstep(.25,.7,w[3]),big=fr*(1.-.55*pth)*(1.-.72*smoothstep(.3,.9,gr)); float va=(vh-.5)*5.; vec2 vb=vec2(vW.x*cos(va)+vW.z*sin(va),vW.z*cos(va)-vW.x*sin(va));
    d*=1.+big*((vh-.5)*.40+(smoothstep(.40,.62,vt(vec2(vb.x*.9+vh*37.,vb.y*4.6)))-.5)*.20+(vt(vec2(vb.x*2.1,vb.y*9.+vh*21.))-.5)*.12); d=mix(d,d*(vh<.4?vec3(1.10,.98,.88):vec3(.90,.98,1.12)),big*.6);
    float line=smoothstep(.055+.045*r2,.012,ck2),lip=smoothstep(.045,.085,ck2)*smoothstep(.20,.11,ck2),mo=smoothstep(.52,.70,vt(vW.xz*.23+60.)); d*=1.+.20*lip*big; d=mix(d,mix(d*vec3(.42,.40,.52),vec3(.33,.43,.22),mo*.8),line*big*.9); d=mix(d,mix(d,vec3(.36,.47,.25),.8),big*mo*smoothstep(.62,.72,vt(vW.xz*2.7+3.))*smoothstep(.30,.06,ck2)*.8); d*=1.-.26*fr*smoothstep(.62,.74,vt(vW.xz*.31+17.)); }
  if(uCave<.5&&cd<46.&&N.y>.9&&vW.y>.4){ /* leaves that have come down */ float dens=smoothstep(.48,.72,vt(vW.xz*.13+70.)); if(dens>.02) for(int k=0;k<2;k++){ vec2 lp=vW.xz*(k==0?2.3:3.1)+float(k)*17.3,lc=floor(lp),lh=vec2(ign(lc*3.+.5),ign(lc.yx*7.+2.5)); if(lh.x>dens*.5) continue; vec2 lf=fract(lp)-.5-(vec2(ign(lc*5.+1.5),ign(lc*11.+4.5))-.5)*.55; float la=lh.y*6.283; lf=mat2(cos(la),-sin(la),sin(la),cos(la))*lf; float ld=length(lf*vec2(1.,1.9))+abs(lf.y)*.35; d=mix(d,lh.y<.34?vec3(.90,.58,.27):lh.y<.62?vec3(.80,.38,.25):vec3(.90,.64,.62),smoothstep(.115,.085,ld)*.9); } }
  /* a path in shade is plum; a wall of rock in shade is slate blue, or whole valleys would go pink */ p_S=mix(d*mix(vec3(.607,.490,.646),vec3(.515,.520,.690),step(uCave,.5)*max(max(smoothstep(.35,.65,w[6]),.30*smoothstep(.3,.7,w[4])),smoothstep(-.05,.28,p_key.b-p_key.r)))*(1.-.10*step(uCave,.5)*smoothstep(-.05,.28,p_key.b-p_key.r)),meadowShade(vW.xz,cty.rgb)*(1.+(gv-1.)*.55),gr); nl+=.06; E=lamps(vW,N);`;

export function fragment(mode, o, COMMON, SHADES) {
  const leaf = mode === 'leaf' || mode === 'grass', solid = mode === 'solid', crowd = mode === 'crowd', ground = mode === 'ground';
  return /* glsl */`#include <common>
#include <packing>
${COMMON}
${DECL} ${ground ? SKY : ''}
#include <color_pars_fragment>
#include <normal_pars_fragment>
#include <lights_pars_begin>
#include <shadowmap_pars_fragment>
${mode === 'leaf' ? 'uniform sampler2D map; varying vec2 vMapUv;' : ''} ${leaf ? 'varying vec3 vE;' : ''} ${o.whole ? 'varying float vHide;' : ''} ${solid ? '\n#ifdef USE_MAP\nuniform sampler2D map; varying vec2 vMapUv;\n#endif\n' + SHADES : ''}
vec3 lamps(vec3 p,vec3 N){ vec3 d=vec3(0.); if(uLit>0.){ vec2 q=mapUV(p.xz+N.xz*.5); vec3 E=texture2D(uLFA,q).rgb; if(E.r+E.g>.002){ vec4 B=texture2D(uLFB,q); E*=uLan*.92; if(uEer.w>.002) E*=1.-.78*eer(p.xz); float w=max(B.w,1e-4),up=B.z/w-(p.y-texture2D(uHgt,q).r); vec3 L=normalize(vec3(B.x/w,up+.001,B.y/w)); d=E*clamp((dot(N,L)+.45)/1.45,0.,1.)/(1.+.16*max(0.,-up)*max(0.,-up)+.02*up*up)*lampOn(p.xz); } }
  for(int i=0;i<6;i++){ float R=uDynP[i].w; if(R<=0.)continue; vec3 l=uDynP[i].xyz-p; float r2=dot(l,l); if(r2>R*R)continue; float at=1.-r2/(R*R); at=at*at/(1.+r2*.22); d+=uDynC[i].rgb*at*clamp((dot(N,normalize(l))+.35)/1.35,0.,1.)*max(uLit,.0); } return d; }
void main(){
  ${solid && !o.nocut && !o.far || mode === 'leaf' && !o.nocut ? `${o.whole ? '/* a bush between the lens and the hero is left out as a whole */ if(uCut>0.&&vHide>.5+(ign(gl_FragCoord.xy)-.5)*.25) discard;' : ''}${o.cane ? '/* canes on the way from the lens to the hero step out of the picture, each at its full height */ if(uCut>0.){ vec2 ax=uHero.xz-uCamP.xz,ce=vW.xz-uCamP.xz; float t=dot(ce,ax)/max(.01,dot(ax,ax)); if(length(ce)<1.8||t>0.&&t<.96&&length(ce-ax*t)<.66) discard; }' : 'cutout(vAux.y);'}${mode === 'leaf' ? ' if(uCut>0.&&length(vW-uCamP)<2.3+(vt(vW.xz*3.+vW.y*2.)-.5)*.5) discard;' : ''}` : solid && o.nocut ? (o.whole ? 'if(uCut>0.&&vHide>.5+(ign(gl_FragCoord.xy)-.5)*.25) discard; ' : '') + 'nearfade();' : crowd ? '/* somebody right in front of the lens thins out like mist */ if(uCut>0.){ float nz=length(vW-uCamP); if(nz<2.3&&smoothstep(1.35,2.2,nz)<ign(gl_FragCoord.xy)*.98+.01) discard; }' : ''}
  vec3 N=normalize(vNormal); ${leaf ? '' : '\n#ifdef DOUBLE_SIDED\n if(!gl_FrontFacing) N=-N;\n#endif\n'} N=inverseTransformDirection(N,viewMatrix); vec3 V=normalize(cameraPosition-vW); float al=1.,thin=0.,glow=0.,shy=p_dir; vec3 E;
  float nl=0.,sh=1.;
#if NUM_DIR_LIGHTS > 0
  nl=dot(N,inverseTransformDirection(directionalLights[0].direction,viewMatrix));
  #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
  ${crowd ? '/* a cloak is a single sheet: it must not lie in its own shadow, only in that of the body and the hat, with an edge torn like brushwork */ sh=moonShade(vDirectionalShadowCoord[0]+vec4((vec2(vt(vW.xz*3.1+vW.y*2.3+5.),vt(vW.xz*3.1-vW.y*1.7+55.))-.5)*.0022*(1.-step(.6,uCave)),-mix(.0030,.0009,smoothstep(.20,.55,p_sun.y)),0.))*cloudShade(vW.xz);' : 'sh=moonShade(vDirectionalShadowCoord[0])*cloudShade(vW.xz);'}
  #endif
#else
  shy=0.;
#endif
  ${crowd ? 'vec2 bp=vM*3.;' : 'vec2 bp=abs(N.y)>.6?vW.xz:abs(N.x)>abs(N.z)?vW.zy:vW.xy;'}
  float br=(vt(bp*2.6)*.6+vt(bp*vec2(9.,5.)+17.)*.4-.5)*(1.-.68*step(.6,uCave)*step(uCave,.8)); ${ground ? 'br*=mix(1.,.30,smoothstep(.80,.55,N.y))*mix(1.,.45,smoothstep(30.,90.,distance(cameraPosition,vW)));' : ''} vec3 d; float open=step(uCave,.5);
  ${ground ? GROUND : leaf ? /* glsl */`
  ${mode === 'leaf' ? 'vec4 tx=texture2D(map,vMapUv); float fw=max(fwidth(tx.a),.04); al=smoothstep(.42-fw*.5,.42+fw*.5,tx.a); if(al<.02&&vAux.x<29.5) discard; vec3 lc=vColor.rgb*mix(vec3(.62),tx.rgb,.35)*mix(1.,vAux.w,.45); d=p_rt(lc*1.9); { float gy=dot(d,vec3(.3,.5,.2)); d=mix(vec3(gy),d,.84); d*=max(1.,.40/max(gy,.12)); d*=vec3(1.04,1.,.93); } if(vAux.x>28.5){ d=vColor.rgb/p_K; if(vAux.x>29.5){ al=1.; p_S=vec3(vM.x,vAux.w,vM.y); } else { p_S=vColor.rgb*mix(vec3(.40,.56,.78),vec3(.60,.47,.74),smoothstep(-.03,.14,vColor.r-vColor.g)); d*=.90+.16*tx.r; } }' : `vec3 cty=uSize>479.&&uCave<.5?texture2D(uLand,mapUV(vW.xz)).rgb:vec3(.5); float up=smoothstep(.15,1.,vAux.w); d=meadowCol(vW.xz,cty); vec3 own=p_rt(vColor.rgb*2.); p_S=meadowShade(vW.xz,cty); d=mix(d,vec3(.864,.825,.557),.30*up*up); p_S=mix(p_S*.92,mix(p_S,vec3(.42,.52,.46),.35),up); if(vColor.r>vColor.g*1.02||vColor.b>vColor.g*.8){ d=mix(d,own,.8*up); p_S=d*vec3(.42,.50,.62); } nl=.55; N=vec3(0.,1.,0.);`}
  thin=${mode === 'leaf' ? 'mix(.55,1.4,smoothstep(.60,.25,p_sun.y))' : '.62*up'}; E=vE*1.5;` : BODY(solid, crowd) + (solid ? '\n#ifdef USE_MAP\n { d=pow(texture2D(map,vMapUv).rgb,vec3(1./2.2))/p_K; p_S=d*vec3(.56,.48,.62); }\n#endif\n' : '')}
  if((uSnow+vSn)*open>.003){ float sn=max(uSnow,vSn*.96)*open*step(${ground || leaf ? '0.' : 'vAux.y'},.01); if(sn>.003){ vec2 sq=mix(vec2(dot(vW.xz,vec2(.8,.6)),vW.y),vW.xz,step(.72,N.y)); float u=N.y+${ground ? '.30+' : ''}(vt(sq*.55)-.5)*.26+(vt(sq*2.6+7.)-.5)*.07; float k=smoothstep(1.24-sn*.62,1.29-sn*.62,u+.02)*smoothstep(.02,.30,sn)*${leaf ? '.72*smoothstep(.35,.9,vAux.w)' : ground ? 'smoothstep(.3,.6,vW.y)*.96' : '.96'}; /* white in the sun, not sand: the sun's own yellow is taken out again. The wind has drawn long drifts in it, and their hollows are lilac */ vec2 dq=vec2(dot(vW.xz,vec2(.86,.51)),dot(vW.xz,vec2(-.51,.86))); float dw=vt(dq*vec2(.16,.62)+vt(vW.xz*.11)*2.4),d2=vt(dq*vec2(.55,2.3)+9.),sfar=smoothstep(60.,14.,distance(vW,uCamP)),hol=smoothstep(.50,.34,dw)*.75+smoothstep(.44,.30,d2)*.38*sfar; vec3 wh=vec3(.755,.870,1.075)*(.97+.06*vt(vW.xz*.35)); wh=mix(wh,vec3(.575,.695,1.0),clamp(hol,0.,1.)*${leaf ? '0.' : '.80'}); wh*=1.+.05*smoothstep(.60,.72,dw); if(p_S.x>=0.) p_S=mix(p_S,vec3(.50,.545,.71),k); d=mix(d,wh,k); } }
  float wt=uWet*open; d*=mix(vec3(1.),vec3(.80,.84,.90),wt*${leaf ? '.4' : '.8'});
  ${leaf || ground ? '' : `{ /* yellow straw under a blue moon would come out grey-green. A painter mixes lilac for it */ float nt=smoothstep(.02,.28,p_key.b-p_key.r)*open; if(nt>0.){ float ye=smoothstep(.08,.28,d.g-d.b)*smoothstep(-.04,.05,d.r-d.g)*nt; d=mix(d,dot(d,vec3(.35,.45,.20))*vec3(1.24,.96,1.14),ye*.72); if(p_S.x>=0.) p_S=mix(p_S,dot(p_S,vec3(.35,.45,.20))*vec3(1.16,.94,1.24),ye*.6); } }`}
  vec3 c=painted(d,N,V,nl,sh,br,thin,E,shy);
  ${leaf || ground ? '' : GLOW.replace('SHADES', solid ? 'if(vAux.z>9.5&&vAux.z<11.1){ fl*=windowShade(vM,vAux.z-10.); }' : '')}
  ${ground ? 'if(wt>.003){ float pd=wt*smoothstep(.52,.62,vt(vW.xz*.42)*.75+vt(vW.xz*1.7)*.25)*smoothstep(.93,.985,N.y)*(gr>.5?.25:.8); vec3 R=reflect(-V,N); float F=.25+.6*pow(1.-max(dot(N,V),0.),3.); c=mix(c,skyBase(R)+E*.35,pd*F); }' : ''}
  ${solid ? 'if(vAux.z>19.5&&vAux.z<20.5){ vec3 R=reflect(-V,N); float F=.05+.75*pow(1.-max(dot(N,V),0.),4.),bx=smoothstep(.55,.62,R.y)*smoothstep(.06,.02,abs(fract(R.x*1.6+.5)-.5)-.24)*smoothstep(.06,.02,abs(fract(R.z*1.6)-.5)-.30); c+=(vec3(.42,.40,.42)*(.3+.7*smoothstep(-.2,.7,R.y))+vec3(1.,.9,.68)*bx*1.6)*F; }' : ''}
  if(uEer.w>.002){ float ek=eer(vW.xz)*smoothstep(.9,4.2,distance(vW.xz,uHero.xz)); float eg=dot(c,vec3(.32,.50,.18)); c=mix(c,vec3(eg)*vec3(.80,.97,1.08),ek*.85)*(1.-.30*ek); }
  gl_FragColor=vec4(p_lin(c)*(1.+glow*mix(.30,1.3,smoothstep(4.,18.,distance(cameraPosition,vW)))),al);
}`;
}

/* clouds in long dry strokes lit from below, stars, moon, northern lights */
export const DOME = /* glsl */`precision highp float; varying vec3 d; uniform sampler2D uNz; uniform float uTime,uCloud,uStar,uAur,uFlash,uDay,uSnowy; uniform vec3 p_sun,uMoon; uniform vec4 uShoot; ${SKY} ${EYE}
float vt(vec2 p){ vec2 i=floor(p),f=p-i; return texture2D(uNz,(i+f*f*(3.-2.*f)+.5)/256.).r; } float fb(vec2 p){ return vt(p)*.55+vt(p*2.1+17.)*.28+vt(p*4.3+41.)*.17; }
float cs(vec2 w){ w.x+=uTime*.0035; w.y+=.35*vt(vec2(w.x*.5,3.)); return fb(w*vec2(1.25,1.9)+3.)*.62+fb(w*vec2(2.6,6.5)+20.)*.38; }
float cn(vec3 v){ float a=atan(v.x,-v.z),b=atan(-v.x,v.z),y=5.2*v.y/(.55+v.y),k=smoothstep(2.0,2.7,abs(a)); return mix(cs(vec2(a*2.1,y)),cs(vec2(b*2.1+31.,y)),k); }
void main(){ vec3 v=normalize(d),c=skyBase(v); float s=distance(v,p_sun),sunny=smoothstep(.02,.25,uDay)*(1.-uCloud*.85),y=max(v.y,0.),low=smoothstep(.55,.12,p_sun.y);
  c+=max(1.-c,0.)*mix(vec3(1.,.93,.72),vec3(1.,.62,.30),low)*(.62*exp(-s*7.)+.26*low*exp(-s*2.2))*sunny;
  float th=mix(.52,.30,uCloud*uCloud),n=cn(v),band=smoothstep(.02,.15,y)*mix(smoothstep(.95,.35,y),1.,uCloud),body=smoothstep(th-.02,th+.035,n+.05*band-.02)*band,core=smoothstep(th+.05,th+.11,n)*band,up=cn(normalize(v+p_sun*.05+vec3(0.,.022,0.))),lit=smoothstep(.035,-.02,up-n+.012)*(1.-uCloud*.6),near=exp(-s*1.25);
  vec3 cl=mix(p_cl0,p_cl1,lit*mix(.75,.35+.65*near,low)); cl=mix(cl,vec3(1.,.83,.58),lit*near*.6*low*sunny); float md=dot(v,uMoon); cl+=vec3(.10,.12,.16)*pow(max(md,0.),8.)*(1.-uDay); c=mix(c,cl,body*mix(.62,.92,uCloud)); c=mix(c,p_cl0*.92,core*(1.-lit)*.5); c+=uFlash*vec3(.30,.34,.44)*(.4+n);
  float hot=0.,disc=smoothstep(.0535,.0505,s+(vt(v.xy*90.)-.5)*.0016)*sunny*(1.-core*.6); c=mix(c,vec3(1.,.96,.84),disc); hot=disc*1.6;
  float mr=(distance(v,uMoon)); float moon=smoothstep(.062,.059,mr)*(1.-uDay)*smoothstep(.70,.95,1.-uDay)*(1.-body*.8); c+=max(1.-c,0.)*vec3(.45,.58,.80)*(.34*exp(-mr*8.)+.12*exp(-mr*2.))*(1.-uDay)*(1.-uCloud*.8); c=mix(c,mix(vec3(.86,.88,.90),vec3(1.,.97,.88),vt(v.xy*34.)),moon); hot+=moon*.35;
  vec2 q=v.xz/(y+.4),g=floor(q*70.),f=fract(q*70.)-.5; float h=fract(sin(dot(g,vec2(12.99,78.23)))*43758.5); c+=vec3(1.,.95,.85)*step(.965,h)*(.35+.65*step(.988,h))*smoothstep(.17,.02,length(f))*smoothstep(.10,.55,y)*(.55+.45*sin(uTime*1.3+h*900.))*(1.-body)*uStar;
  if(uAur>.01){ float ax=atan(v.x,-v.z)*3.; for(int i=0;i<3;i++){ float fi=float(i),w=vt(vec2(ax*1.3+uTime*.05+fi*7.,fi*3.+uTime*.03)),b=.14+.13*fi+w*.20,k=smoothstep(b-.02,b+.01,y)*exp(-max(0.,y-b)*9.),ry=.55+.45*vt(vec2(ax*26.+fi*9.,uTime*.4)); c+=max(1.-c,0.)*mix(vec3(.25,.95,.62),vec3(.62,.36,.90),smoothstep(0.,.20,y-b))*k*ry*.75*uAur; } }
  if(uShoot.w>0.){ vec3 s0=normalize(uShoot.xyz),dir=normalize(vec3(.7,-.38,0.)),o=v-normalize(s0+dir*(1.-uShoot.w)*.8); float al=-dot(o,dir),ds=length(o+dir*al); c+=vec3(.9,.95,1.)*smoothstep(.0035,.0,ds)*step(0.,al)*smoothstep(.22,0.,al)*smoothstep(0.,.2,uShoot.w); }
  /* hills behind the island, one behind the other, each paler and closer to the colour of the air */
  { float el=v.y/max(length(v.xz),.001); if(el<.32){ vec2 r=normalize(v.xz); float sn=pow(max(dot(r,normalize(p_sun.xz+1e-4)),0.),2.2); vec3 air=mix(mix(p_hor0,p_hor1,sn),mix(p_low0,p_low1,sn),.35),deep=mix(p_mid0,p_top,.30)*vec3(1.06,.96,1.02);
    for(int i=0;i<4;i++){ float f=float(i),hh=mix(.165,.048,f/3.)*(1.-.34*sn)*(.34+1.05*vt(r*(4.6+f*1.7)+f*23.7+60.))+.020*(vt(r*(11.+f*5.)+f*9.1)-.5)*(1.+f*.25)+.004*(vt(r*(46.+f*12.))-.5); float k=smoothstep(0.,.0022,hh-el); if(k>0.){ vec3 hc=mix(air,deep,.60+.12*f); hc=mix(hc,air,.42*smoothstep(hh,hh-.075,el)*(1.-.12*f)); hc=mix(hc,hc*1.10+.02,smoothstep(.012,.0,hh-el)*.6*sn); c=mix(c,hc,k); hot*=1.-k; } } } }
  gl_FragColor=vec4(p_lin(c)*(1.+hot),1.); }`;
/* the hour of the day decides which two lights are mixed; the sun and the moon hand over while neither casts a shadow */
export function atHour(h, cloud, rain) { let i = 0; while (i < CLOCK.length - 2 && h > CLOCK[i + 1][0]) i++; const [t0, a] = CLOCK[i], [t1, b] = CLOCK[i + 1]; let t = Math.max(0, Math.min(1, (h - t0) / (t1 - t0))); t = t * t * (3 - 2 * t); const dull = Math.max(0, (cloud - .3) / .7) * .8 + rain * .2; light(a, b, t, dull); const gap = x => Math.min(1, Math.max(0, (Math.abs(h - x) - .06) / .30)); TONE.p_dir.value = gap(6.5) * gap(11) * (1 - .9 * Math.min(1, dull)); TONE.p_out.value = 1; }
export const within = name => { light(name, name, 0); TONE.p_out.value = 0; TONE.p_dir.value = 1; };

/* a room follows the clock too: clear by day, amber when the sun is low, lamplight and dark corners at night */
const INDOORS = [[0, 'room'], [3.9, 'room'], [5.3, 'roomdusk'], [6.1, 'roomdusk'], [7.2, 'roomnight'], [10.7, 'roomnight'], [11.7, 'room'], [12, 'room']];
export function indoorHour(h) { let i = 0; while (i < INDOORS.length - 2 && h > INDOORS[i + 1][0]) i++; const [t0, a] = INDOORS[i], [t1, b] = INDOORS[i + 1], t = Math.max(0, Math.min(1, (h - t0) / (t1 - t0))); light(a, b, t * t * (3 - 2 * t)); TONE.p_dir.value = 1; TONE.p_out.value = 0; }

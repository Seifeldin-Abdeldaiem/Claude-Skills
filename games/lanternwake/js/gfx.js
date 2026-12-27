/* Renderer: baked light field for hundreds of shadowed lanterns, moon shadows, planar water reflections,
   ambient occlusion, volumetric haze, bloom, depth of field and film grade. */
import * as THREE from 'three';
import { buildLayers, leafAtlas, noiseTex, NOISE } from './tex.js';
import { TONE, SKY, FAR, EYE, MEADOW, fragment, light, within } from './paint.js';
import { RIG_FN, poses, portrait } from './rig.js';
import { KEEN } from './keen.js';

export const Q = Object.assign({ msaa: 4, shadow: 2048, refl: .5, vol: 7, dof: 14, grass: 1, lf: 8, scale: 1, tex: 512 }, self.__lwQ || {});
const v4s = n => Array.from({ length: n }, () => new THREE.Vector4());
export const DYN = 6;
export const U = { uLodK: { value: 1 }, uFarK: { value: 1 }, uTuft: { value: 1 },
  uPose: { value: poses }, uTime: { value: 0 }, uA: { value: null }, uMean: { value: null }, uLFA: { value: null }, uLFB: { value: null }, uOcc: { value: null }, uHgt: { value: null },
  uSplA: { value: null }, uSplB: { value: null }, uSize: { value: 240 }, uHero: { value: new THREE.Vector3() }, uCamP: { value: new THREE.Vector3() }, uCut: { value: 1 }, uTalk: { value: 0 }, uCutR: { value: 1.5 },
  uDynP: { value: v4s(DYN) }, uDynC: { value: v4s(DYN) }, uCave: { value: 0 }, uWet: { value: 0 }, uSnow: { value: 0 }, uWind: { value: 1 }, uRain: { value: 0 }, uHaze: { value: 1 }, uAmb: { value: new THREE.Color(0) }, uNz: { value: null }, uSh: { value: null }, uEer: { value: new THREE.Vector4(0, 0, 0, 0) }, /* one thing that shudders or topples: where it stands, and how far it leans which way */ uKick: { value: new THREE.Vector4(0, 0, 0, 0) }, /* bend.js: which way the ground cover leans round the player, and how it swings */ uBend: { value: null }, uBendK: { value: new THREE.Vector2(0, 0) }, uLan: { value: 1.22 }, uShR: { value: 1 / Q.shadow },
  /* uDay: how much daylight there is. uLit: how many of the lanterns are burning. uCld: how dark the shadows of passing clouds are */
  uDay: { value: 0 }, uLit: { value: 1 }, uCld: { value: 0 },
  /* uLand: colour of each country's ground, and in alpha how much snow lies there. uSea: open sea, cold water, marsh water */
  uLand: { value: null }, uSea: { value: null },
};

/* value noise read from a small picture: the same look as vn() for one texture read */
export const VT = /* glsl */`
float vt(vec2 p){ vec2 i=floor(p),f=p-i; return texture2D(uNz,(i+f*f*(3.-2.*f)+.5)/256.).r; }`;
/* how strongly a place is out of sorts, 0 to 1: see mood.js. Radius 0 means everywhere. */
const EER = /* glsl */`
float eer(vec2 p){ return uEer.w*(uEer.z<=0.?1.:smoothstep(uEer.z,uEer.z*.35,distance(p,uEer.xy))); }`;
/* lanterns are lit one after another at dusk and put out again at dawn: neighbours share a moment */
const LAMP = /* glsl */`
float lampOn(vec2 p){ return uLit>=1.?1.:uLit<=0.?0.:smoothstep(0.,.10,uLit*1.12-clamp(vt(p*.17+31.)*1.5-.25,0.,1.)); }`;
/* gusts that travel over the land, so that one hears, sees and feels the same wind cross the grass and then the trees */
const GUST = /* glsl */`
float gust(vec2 p){ float a=dot(p,vec2(.092,.056))-uTime*.62+sin(dot(p,vec2(-.05,.083))+uTime*.05)*1.1; return smoothstep(.45,1.,sin(a)*.5+.5)*min(1.5,.30+uWind*.45); }`;
const CLOUDS = /* glsl */`float cloudShade(vec2 p){ /* a cloud dims the ground, it does not put it out: half the sun still comes through */ return uCld<=0.?1.:1.-uCld*.47*smoothstep(.555,.635,vt(p*.034+uTime*vec2(.044,.017))*.70+vt(p*.105+uTime*vec2(.050,.03))*.30); }`;
const COMMON = /* glsl */`
uniform highp sampler2DArray uA; uniform vec3 uMean[23]; uniform sampler2D uLFA, uLFB, uOcc, uHgt, uSplA, uSplB; uniform float uTime, uSize, uCutR, uCut, uCave, uWet, uSnow; uniform vec3 uHero, uCamP, uAmb;
uniform vec4 uDynP[${DYN}], uDynC[${DYN}]; uniform float uDay,uLit,uCld; uniform sampler2D uNz,uLand; uniform highp sampler2DShadow uSh; uniform float uShR,uLan; uniform vec4 uEer;
varying vec3 vW; varying vec4 vAux; varying vec2 vM; varying float vSn;
${NOISE} ${VT} ${EER} ${LAMP}
${CLOUDS}
/* moon shadow: four soft samples, compared by the graphics chip itself */
float moonShade(vec4 c){ vec3 p=c.xyz/c.w; if(p.x<=0.||p.y<=0.||p.x>=1.||p.y>=1.||p.z>=1.) return 1.; p.z-=.0003; vec2 ed=min(p.xy,1.-p.xy); float rim=smoothstep(0.,.09,min(ed.x,ed.y)); /* towards the end of the map shade lets go softly, not along a ruler */ vec2 a=vec2(1.45,.60)*uShR*(uCave>.6&&uCave<.8?7.:1.),b=vec2(-a.y,a.x); return 1.-rim+rim*.25*(texture(uSh,vec3(p.xy+a,p.z))+texture(uSh,vec3(p.xy-a,p.z))+texture(uSh,vec3(p.xy+b,p.z))+texture(uSh,vec3(p.xy-b,p.z))); }
float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
vec2 mapUV(vec2 xz){ return xz/uSize+.5; }
void nearfade(){ if(uCut>0.){ float n=length(vW-uCamP); if(smoothstep(1.2,2.0,n)<.5+(ign(gl_FragCoord.xy)-.5)*.1) discard; } }
/* whatever stands between the eye and the hero steps aside as a whole: roofs and boughs early, low things only when close */
/* a lamp is small and lovely: it is never cut in half */
void cutAt(float lamp,vec3 q,float th){ if(uCut<=0.) return; vec3 d=uHero+vec3(0.,.15,0.)-uCamP; float L=length(d),t=dot(q-uCamP,d)/(L*L),n=length(q-uCamP); float k=1.-smoothstep(.98,1.10,n); if(t>0.&&t<.93&&lamp<.05){ float r=length(q-uCamP-d*t),R=mix(.28,.66,t)*(1.-smoothstep(.86,.93,t)); /* no hole with an edge: it thins out like mist */ k=max(k,(1.-smoothstep(R*.45,R*1.45+.02,r))*step(uHero.y-.95,q.y)); } if(k>.03&&k*1.06>th) discard; }
void cutout(float lamp){ cutAt(lamp,vW,.5+(vt(vec2(vW.x+vW.z*.7,vW.y*1.3+vW.z)*4.)-.5)*.7); /* the edge is torn paper, never a screen of dots */ }
`;
/* Characters are posed in the vertex shader. aAnim = walk phase, stride, right arm, flash. aPose = head yaw, head pitch, left arm, mouth.
   Parts: 1,2 feet · 3 left arm · 4 right arm · 5 head · 6 eyes · 7 ears · 8 tail · 9 loose cloth · 10 mouth */
const CROWD_FN = /* glsl */`attribute vec4 aAnim,aPose,aDye; ${RIG_FN}
  vec3 rotX(vec3 p,float a){ float c=cos(a),s=sin(a); return vec3(p.x,p.y*c+p.z*s,p.z*c-p.y*s); }
  vec3 rotY(vec3 p,float a){ float c=cos(a),s=sin(a); return vec3(p.x*c+p.z*s,p.y,p.z*c-p.x*s); }
  float armA(float part){ float sw=sin(aAnim.x)*aAnim.y; return part==3.?-sw*.7+aPose.z:sw*.7+aAnim.z; }
  bool isHead(float p){ return p==5.||p==6.||p==7.||p==10.; }
  vec3 turnN(vec3 n,float part){ if(part>19.5) return rig(part,position,n); if(part==3.||part==4.) return rotX(n,armA(part)); if(isHead(part)) return rotY(rotX(n,aPose.y),aPose.x); return n; }
  void crowdPose(inout vec3 p){ float part=floor(aux.z+.5); if(part>19.5){ p=rigP; return; } float sw=sin(aAnim.x)*aAnim.y,seed=instanceMatrix[3].x*.37+instanceMatrix[3].z*.21; float s0=float(gl_InstanceID)*2.17+aDye.r*9.;
    if(part==1.||part==2.){ float a=(part==1.?1.:-1.)*sw*.75; float py=p.y-.34,cz=p.z; p.y=.34+py*cos(a)-cz*sin(a)*.3; p.z=cz-py*sin(a); return; }
    if(part==3.||part==4.){ float a=armA(part); p=rotX(p-vec3(0.,.86,0.),a)+vec3(0.,.86,0.); float wv=smoothstep(1.9,2.3,a); p.x+=wv*sin(uTime*9.+s0)*(p.y-.86)*.32; }
    float br=sin(uTime*1.9+s0); if(part==0.||part==9.) p.xz*=1.+.012*br*smoothstep(.4,.8,p.y);
    if(part==6.){ float bl=smoothstep(.97,1.,sin(uTime*.83+s0*1.7))+smoothstep(.985,1.,sin(uTime*1.31+s0)); p.y=mix(p.y,uv.x,min(bl,1.)*.92); }
    if(part==10.) p.y=uv.x+(p.y-uv.x)*(1.+aPose.w*4.6);
    if(part==7.){ float tw=smoothstep(.93,.97,sin(uTime*.7+s0*3.)); p.x+=tw*sin(uTime*26.)*.05*max(0.,p.y-1.42)*3.; }
    if(part==11.){ float w=max(0.,abs(p.x)-.10); p.y+=w*sin(uTime*11.+s0)*.85; p.z-=w*cos(uTime*11.+s0)*.18; }
    if(isHead(part)){ p=rotY(rotX(p-vec3(0.,1.02,0.),aPose.y),aPose.x)+vec3(0.,1.02,0.); p.y+=br*.006; }
    if(part==8.){ float d=clamp(-p.z-.18,0.,.6); p.x+=sin(uTime*2.6+s0-d*3.)*d*.34; p.y+=sin(uTime*1.7+s0)*d*.08; }
    if(part==9.){ float d=clamp(.98-p.y,0.,1.)*smoothstep(.0,-.12,p.z); p.z-=d*(aAnim.y*.42+.05*sin(uTime*2.1+p.x*4.+s0)); p.x+=d*.09*sin(uTime*1.8+p.y*5.+s0); p.y+=d*aAnim.y*.10; }
    p.y+=abs(cos(aAnim.x))*aAnim.y*.05; p.x+=sw*.03*p.y; }`;
/* shadows of people, posed like the people themselves */
let shade; export const crowdShade = () => { if (shade) return shade; shade = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); shade.customProgramCacheKey = () => 'crowdshade'; shade.onBeforeCompile = s => { s.uniforms.uTime = U.uTime; s.uniforms.uPose = U.uPose; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aux; uniform float uTime;\n' + CROWD_FN).replace('#include <begin_vertex>', '#include <begin_vertex>\n turnN(vec3(0.,1.,0.),floor(aux.z+.5)); crowdPose(transformed);'); }; return shade; };

/* someone at home: now and then a shape goes slowly past behind the paper */
const SHADES = /* glsl */`
float windowShade(vec2 u,float s){ float on=step(.56,s); if(on<.5) return 1.; float t=uTime*(.045+.05*fract(s*37.))+s*91.; float k=fract(t),x=abs(k*2.-1.)*2.6-.8,far=.75+.25*fract(s*17.); vec2 p=vec2((u.x-x)*.82,u.y-.02*abs(sin(uTime*3.))*step(.1,fract(t*.5)))/far;
  float head=length(p-vec2(0.,.52))-.115,body=length((p-vec2(0.,.08))*vec2(1.,.62))-.21,ear=min(length((p-vec2(-.075,.65))*vec2(1.,.55))-.035,length((p-vec2(.075,.65))*vec2(1.,.55))-.035); if(fract(s*7.)<.6) head=min(head,ear); float d=min(head,body); return mix(1.,.30,smoothstep(.05,-.035,d)); }`;
/* light for leaves and grass, worked out at the corners */
const LEAFLIT = /* glsl */`uniform float uLit; uniform sampler2D uLFA,uLFB,uHgt; ${LAMP} uniform float uSize,uLan; uniform vec4 uDynP[${DYN}],uDynC[${DYN}]; varying vec3 vE;
  vec3 leafLit(vec3 p,vec3 N){ if(uLit<=0.) return vec3(0.); vec2 q=(p.xz+N.xz*.5)/uSize+.5; vec4 B=texture2D(uLFB,q); vec3 E=texture2D(uLFA,q).rgb*uLan; if(uEer.w>.002) E*=1.-.78*eer(p.xz); E/=1.+.26*max(E.r,E.g); float w=max(B.w,1e-4),up=B.z/w-(p.y-texture2D(uHgt,q).r); vec3 Ld=normalize(vec3(B.x/w,up+.001,B.y/w)); float nl=dot(N,Ld); vec3 d=E*(.29+.50*nl+.21*abs(nl))/(1.+.16*max(0.,-up)*max(0.,-up)+.02*up*up);
    for(int i=0;i<${DYN};i++){ float R=uDynP[i].w; if(R<=0.)continue; vec3 l=uDynP[i].xyz-p; float r2=dot(l,l); if(r2>R*R)continue; float at=1.-r2/(R*R); at=at*at/(1.+r2*.22); nl=dot(N,normalize(l)); d+=uDynC[i].rgb*at*(.20+.55*nl+.25*abs(nl)); } return d*lampOn(p.xz); }`;
/* Patches MeshStandardMaterial. mode: solid | leaf | grass | ground | crowd */
export function surf(mode, o = {}) {
  const leaf = mode === 'leaf' || mode === 'grass';
  const m = new THREE.MeshStandardMaterial({ vertexColors: mode !== 'ground', roughness: .9, metalness: 0, side: leaf || o.double ? THREE.DoubleSide : THREE.FrontSide });
  if (mode === 'leaf') { m.map = leafMap; m.alphaTest = .42; m.alphaToCoverage = Q.msaa > 0; }
  m.customProgramCacheKey = () => mode + (o.slim ? 'l' + o.slim : o.whole ? 'w' : o.nocut ? 'n' : '') + (o.still ? 's' : '') + (o.far ? 'f' : '') + (o.cane ? 'b' : '') + (o.cloth ? 'c' : '');
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U, TONE);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      ${mode === 'solid' || mode === 'leaf' ? 'attribute vec4 aLod; attribute vec3 aMorph; uniform float uLodK,uFarK;' : mode === 'grass' ? 'attribute vec4 aLod; uniform float uTuft;\n#define TUFT0 5.5\n#define TUFT1 4.\n' : ''} attribute vec4 aux; uniform float uTime,uWind; uniform vec3 uHero,uCamP; uniform vec4 uEer,uKick; uniform sampler2D uBend; uniform vec2 uBendK; ${EER} ${GUST} ${mode === 'crowd' ? 'uniform float uCut, uTalk; ' + CROWD_FN : ''}  varying vec3 vW; varying vec4 vAux; varying vec2 vM; varying float vSn; uniform sampler2D uLand,uNz; uniform float uCave; ${VT} ${mode === 'ground' ? '' : 'varying vec3 vG; uniform float uCld; ' + CLOUDS} ${mode === 'grass' ? 'varying vec3 vMC,vMS; uniform vec3 p_key,p_sun; ' + MEADOW : ''} ${leaf ? LEAFLIT : 'uniform float uSize;'} ${o.whole ? 'varying float vHide;' : ''}`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${mode === 'crowd' ? 'objectNormal=turnN(objectNormal,floor(aux.z+.5));' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      vAux=${mode === 'ground' ? 'vec4(0.,0.,0.,1.)' : 'aux'}; vM=uv;
      #ifdef USE_INSTANCING
        vec3 io=instanceMatrix[3].xyz;
      #else
        vec3 io=vec3(0.);
      #endif
      ${mode === 'solid' || mode === 'leaf' ? `/* what goes away melts into its lighter copy before it is exchanged for it, and at the end of sight it sinks to the ground: nothing appears, nothing changes (herd.js) */
      if(aLod.z>0.){
        #ifdef USE_INSTANCING
          float ls=length(instanceMatrix[1].xyz); vec3 lo=(modelMatrix*vec4(io,1.)).xyz;
        #else
          float ls=1.; vec3 lo=modelMatrix[3].xyz;
        #endif
        float ld=distance(lo,uCamP); if(aLod.x>0.){ float lt=aLod.x*uLodK; transformed=mix(transformed,aMorph,smoothstep(lt*.70,max(lt*.71,lt-1.3),ld-aLod.y*ls)); }
        transformed*=1.-smoothstep(aLod.z*uFarK*.84,aLod.z*uFarK*.985,ld); }` : ''}
      ${mode === 'grass' ? `/* each tuft comes up by itself as you draw near, and changes from its plain to its fine blades at a place of its own (meadow.js) */
      #ifdef USE_INSTANCING
      { float rk=instanceMatrix[0].w; if(rk>0.){ vec2 tp=instanceMatrix[3].xz; float td=distance(tp,uCamP.xz),tw=uTuft*(1.-instanceMatrix[1].w)*clamp(1.12-td/34.,.28,1.)*clamp((72.-td)/32.,0.,1.),th=TUFT0+TUFT1*fract(rk*61.7),fine=1.-smoothstep(th-.8,th+.8,td); transformed*=smoothstep(rk-.07,rk+.07,tw)*(aLod.x>1.5?1.-fine:fine); } }
      #endif` : ''}
      ${mode === 'grass' || (leaf && o.low) ? `
#ifdef USE_INSTANCING
 { float nr=distance((modelMatrix*vec4(io,1.)).xyz,uCamP); /* what stands at the lens keeps low, so that it never hides the hero's feet */ transformed.y*=mix(.34,1.,smoothstep(.9,3.4,nr)); }
#endif
` : ''} ${mode === 'leaf' && o.nocut && !o.whole ? `
#ifdef USE_INSTANCING
 /* a clump of tall grass right at the lens ducks away, or one plume of it fills half the picture */ transformed*=smoothstep(1.3,2.7,distance((modelMatrix*vec4(io,1.)).xz,uCamP.xz));
#endif
` : ''} ${leaf && !o.still ? `{ float k=aux.z*mix(1.,uWind,.8); float g=gust(io.xz+position.xz); vec2 ph=(io.xz+position.xz)*.8; vec2 bo=k*vec2(sin(uTime*1.7+ph.x)*(.05+.03*g)+g*.24+sin(uTime*8.+ph.x*5.)*.035*g,cos(uTime*1.4+ph.y)*.05+g*.10); /* a blade bends, it does not grow */ float bl=length(bo),bh=max(position.y,.02); bo*=bh/(bh+bl*.8); transformed.xz+=bo; transformed.y+=k*(sin(uTime*3.1+ph.x*3.)*.015-g*.05)*min(1.,bh)-min(bh*.5,dot(bo,bo)/(bh*2.+.1)); vColor.rgb*=1.+${mode === 'grass' ? '.55*min(k,.8)' : '.10'}*g;
        #ifdef USE_INSTANCING
          vec3 wq=(instanceMatrix*vec4(transformed,1.)).xyz; /* a single plant leans as one piece from its root, a patch of grass blade by blade */ vec2 rt=${mode === 'grass' ? 'wq.xz' : 'mix(wq.xz,io.xz,.88)'},hd=rt-uHero.xz; float pr=smoothstep(1.15,.2,length(hd))*smoothstep(1.4,.6,wq.y-uHero.y+.4)*min(1.,k*2.5); if(pr>.002) transformed+=(vec3(normalize(hd+.001)*.42,-.30).xzy*pr)*mat3(instanceMatrix)/dot(instanceMatrix[0].xyz,instanceMatrix[0].xyz);
          if(uBendK.x>.5&&k>.004&&max(abs(hd.x),abs(hd.y))<13.&&wq.y-uHero.y<1.9){ vec4 bf=(texture2D(uBend,rt*uBendK.y)*255.-128.)/127.; float bk=min(1.,k*2.6),low=smoothstep(2.6,.5,wq.y-uHero.y+.9); vec2 bv=bf.xy*.46*low+bf.zw*.34; transformed+=(vec3(bv.x,-.55*length(bv)*min(1.,max(position.y,0.)*2.),bv.y)*bk)*mat3(instanceMatrix)/dot(instanceMatrix[0].xyz,instanceMatrix[0].xyz); }
        #endif
        }` : ''}
      ${mode === 'solid' && !o.still ? `
      /* aux.z: up to 1 cloth, 2 to 3 things that hang, 10 to 11 a lit paper window */
      if(aux.z>.001&&aux.z<3.5){ vec2 wp=io.xz+position.xz; float g=gust(wp),q=min(1.4,uWind); if(aux.z<1.1) transformed+=objectNormal*aux.z*(sin(uTime*2.1+wp.x*1.7+wp.y*1.3+position.y*2.4)*(.035+.05*q)+g*(.20+.07*sin(uTime*9.+position.y*7.+wp.x*3.)));
        else { float w=aux.z-2.; transformed.xz+=w*(vec2(sin(uTime*1.3+wp.x*.6),cos(uTime*1.05+wp.y*.6))*(.03+.05*q)+vec2(.13,.06)*g); if(uEer.w>.002){ float e=eer(wp); vec2 to=uEer.xy-wp; transformed.xz+=w*e*.5*to/max(1.,length(to))+w*e*.05*sin(uTime*13.+wp.x*9.); transformed.y+=w*e*.10; } }
        #ifdef USE_INSTANCING
        vec3 bq=(instanceMatrix*vec4(position,1.)).xyz; if(uBendK.x>.5&&max(abs(bq.x-uHero.x),abs(bq.z-uHero.z))<13.&&bq.y-uHero.y<3.4){ vec4 bf=(texture2D(uBend,bq.xz*uBendK.y)*255.-128.)/127.; float bw=aux.z<1.1?aux.z*1.1:(aux.z-2.)*.9; vec2 bv=bf.zw*.75+bf.xy*.16; transformed+=(vec3(bv.x,length(bv)*.18,bv.y)*bw)*mat3(instanceMatrix)/dot(instanceMatrix[0].xyz,instanceMatrix[0].xyz); }
        #endif
        }
      if(aux.z>9.5&&aux.z<11.1) vAux.z=10.+fract(aux.z+io.x*.137+io.z*.071)*.98;` : ''}
      ${mode === 'solid' || mode === 'leaf' ? `
#ifdef USE_INSTANCING
 if(abs(uKick.z)+abs(uKick.w)>.0002&&distance(io.xz,uKick.xy)<.12){ mat3 im=mat3(instanceMatrix); vec3 kp=im*transformed; float ka=length(uKick.zw)*(1.+${leaf ? '.35*aux.z' : '0.'}); vec2 kd=normalize(uKick.zw); float kh=dot(kp.xz,kd); vec3 kq=kp; kq.xz+=kd*(kh*(cos(ka)-1.)+kp.y*sin(ka)); kq.y=kp.y*cos(ka)-kh*sin(ka); transformed+=(kq-kp)*im/dot(im[0],im[0]); }
#endif
` : ''}
      ${mode === 'crowd' ? 'crowdPose(transformed); vAux.y+=aAnim.w; if(aux.x>13.5&&aux.x<19.5&&aDye.a>0.) vColor.rgb=mix(vColor.rgb,aDye.rgb*(.7+.3*aux.w),aDye.a);\n#ifdef USE_INSTANCING\n /* whoever stands right at the lens is not drawn at all */ if(uCut>0.&&distance((instanceMatrix*vec4(0.,.8,0.,1.)).xyz,uCamP)<mix(3.3,1.1,uTalk)&&distance(instanceMatrix[3].xz,uHero.xz)>.45) transformed*=0.;\n#endif\n' : ''}`)
      .replace('#include <project_vertex>', `${mode === 'grass' ? THREE.ShaderChunk.project_vertex.replace('mvPosition = instanceMatrix * mvPosition;', 'mvPosition = vec4((instanceMatrix * mvPosition).xyz, 1.);') : '#include <project_vertex>'}
      { vec4 wp=vec4(transformed,1.);
      #ifdef USE_INSTANCING
        wp=instanceMatrix*wp;
      #endif
      ${leaf ? `/* walk in to a bush and it parts: leaves are pressed outwards and down, round whoever stands there */ { vec2 pa=wp.xz-uHero.xz; float pl=length(pa),pk=(1.-smoothstep(.75,1.75,pl))*step(wp.y,uHero.y+1.3)*step(uHero.y-1.6,wp.y); if(pk>0.){ wp.xz+=pa/max(pl,.05)*pk*.85; wp.y-=max(0.,wp.y-uHero.y+.95)*pk*.72; } }` : ''}
      ${o.whole ? `/* a stone that stands before the hero goes as a whole; half a stone is no stone */ vHide=0.;
      #ifdef USE_INSTANCING
      ${o.slim ? `/* a post right before the lens, or between it and the hero, is left out altogether */ vec2 ce=(modelMatrix*instanceMatrix*vec4(0.,0.,0.,1.)).xz-uCamP.xz,ax=uHero.xz-uCamP.xz; float at=dot(ce,ax)/max(.01,dot(ax,ax)); float kw=${(+o.slim || 1).toFixed(2)}; vHide=1.-smoothstep(1.85+.65*kw,1.95+.75*kw,length(ce)); if(at>0.&&at<.94) vHide=max(vHide,1.-smoothstep(.56*kw,.70*kw,length(ce-ax*at))); else if(at>=.94&&at<1.) vHide=max(vHide,1.-smoothstep(.40,.50,length(ce-ax*at)));` : `{ float rr=length(instanceMatrix[0].xyz)*.8; vec3 ce=(modelMatrix*instanceMatrix*vec4(0.,.4,0.,1.)).xyz-uCamP,ax=uHero-uCamP; float at=dot(ce,ax)/dot(ax,ax); if(at>0.&&at<.97) vHide=(1.-smoothstep(rr*1.0,rr*1.35,length(ce-ax*at)))*step(uHero.y-.5,ce.y+uCamP.y+rr*.5); /* nor does a boulder ever lean on the lens */ vHide=max(vHide,1.-smoothstep(rr*1.5+.5,rr*1.5+1.2,length(ce))); }`}
      #else
      { vec3 ce=modelMatrix[3].xyz+vec3(0.,1.7,0.)-uCamP,ax=uHero-uCamP; float at=dot(ce,ax)/dot(ax,ax); if(at>0.&&at<.97) vHide=1.-smoothstep(1.7,2.2,length(ce-ax*at)); vHide=max(vHide,1.-smoothstep(3.0,3.5,length(ce.xz))); }
      #endif` : ''}
      vW=(modelMatrix*wp).xyz; vSn=uCave<.5&&uSize>479.?texture2D(uLand,vW.xz/uSize+.5).a:0.; ${leaf ? 'vE=leafLit(vW,inverseTransformDirection(transformedNormal,viewMatrix));' : ''} ${mode === 'ground' ? '' : 'vG=vec3(.5,cloudShade(vW.xz),0.);'} ${mode === 'grass' ? `/* wide, slow things hardly change across a blade: its colour in the light and in the shade, the drift it stands in and its brushwork are asked at its corners */ { vec3 ct=uSize>479.&&uCave<.5?texture2D(uLand,vW.xz/uSize+.5).rgb:vec3(.5); vMC=meadowCol(vW.xz,ct); vMS=meadowShade(vW.xz,ct); float md=distance(vW,uCamP); vG.x=.5; if(md<70.&&uCave<.6){ /* the standing grass wears the same three greens as the lawn below it */ float la0=vt(vW.xz*1.4+7.),la=vt(vW.xz*.36+13.)*.74+la0*.26,l1=smoothstep(.54,.58,la),l2=smoothstep(.44,.40,la),mk=smoothstep(70.,34.,md); vG.x=la*.5+la0*.5; vMC*=mix(vec3(1.),mix(mix(vec3(1.),mix(vec3(1.10,1.06,.88),vec3(1.06,1.06,1.01),highSun()),l1),vec3(.82,.895,.97),l2),mk); vMS*=1.+mk*(l1*.14-l2*.14); } vG.z=(vt(vW.xz*2.6)*.6+vt(vW.xz*vec2(9.,5.)+17.)*.4-.5)*(1.-.68*step(.6,uCave)*step(uCave,.8)); }` : ''} }`);
    s.fragmentShader = fragment(mode, o, COMMON, SHADES);
  };
  return m;
}
let leafMap = null;

/* ---- pipeline ---- */
const FSV = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy*2.,0.,1.); }';
const quad = new THREE.Mesh(new THREE.PlaneGeometry(1, 1)); quad.frustumCulled = false;
const qs = new THREE.Scene(); qs.add(quad); const qc = new THREE.Camera();
const pass = (fragmentShader, uniforms, extra = {}) => new THREE.ShaderMaterial({ vertexShader: FSV, fragmentShader, uniforms, depthTest: false, depthWrite: false, blending: THREE.NoBlending, ...extra });

export class Gfx {
  constructor(canvas) {
    const r = this.r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
    r.toneMapping = THREE.NoToneMapping; r.autoClear = true; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; r.shadowMap.autoUpdate = false; r.info.autoReset = false;
    [U.uA.value, U.uMean.value] = buildLayers(r, Q.tex); leafMap = leafAtlas(); this.leafMap = leafMap; U.uNz.value = noiseTex();
    this.cam = new THREE.PerspectiveCamera(30, 1, .5, 230); this.rcam = new THREE.PerspectiveCamera();
    const P = this.P = {};
/* light of the lanterns in the air and mist on the ground: soft, so a small picture is enough */
    P.aux = pass(/* glsl */`precision highp float; varying vec2 vUv; uniform sampler2D tD; uniform mat4 uIVP; uniform vec3 uC; uniform sampler2D uLFA,uHgt,uNz; uniform float uSize,uTime,uCave,uHaze,uLow,uLit; uniform vec3 uMist; uniform vec4 uEer; ${VT} ${EER}
      void main(){ vec4 h=uIVP*vec4(vec3(vUv,texture2D(tD,vUv).r)*2.-1.,1.); vec3 p=h.xyz/h.w; float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
        vec3 rd=p-uC; float len=length(rd); rd/=len; len=min(len,75.); float top=uCave>.5?4.:9.; float t0=rd.y<0.?max(0.,(top-uC.y)/rd.y):0.; float sl=max(0.,len-t0)/float(${Q.vol}); vec3 sc=vec3(0.);
        if(uLit>0.) for(int i=0;i<${Q.vol};i++){ vec3 q=uC+rd*(t0+sl*(float(i)+j)); vec2 m=q.xz/uSize+.5; float gy=max(0.,texture2D(uHgt,m).r); float den=exp(-max(0.,q.y-gy-1.2)*.42)*(.45+.9*vt(q.xz*.22+vec2(uTime*.12,uTime*.05)+q.y*.2)); sc+=min(texture2D(uLFA,m).rgb,vec3(1.8))*den*sl; }
        sc*=uLit*(uCave>.5?(uCave<.6?.0125:uCave<.9?.010:.030):.0075*uHaze); float mist=0.;
        float ee=uEer.w>.002?eer(p.xz):0.,lo=uLow*(1.-ee*.5)+ee*.62; if(lo>.01&&length(p-uC)<130.){ vec2 g=p.xz*.085+vec2(uTime*.022,uTime*.013); float gy=max(0.,texture2D(uHgt,p.xz/uSize+.5).r),pa=vt(g)*.62+vt(g*2.7-uTime*.03)*.38; mist=smoothstep(1.5+ee*1.2,0.,p.y-gy)*smoothstep(1.9,.4,gy)*smoothstep(.40-ee*.35,.78,pa)*lo*(1.-.4*abs(rd.y))*smoothstep(2.,14.,length(p-uC)); }
        gl_FragColor=vec4(sc,min(mist,.85)); }`,
      { tD: { value: null }, uIVP: { value: new THREE.Matrix4() }, uC: U.uCamP, uLFA: U.uLFA, uHgt: U.uHgt, uSize: U.uSize, uTime: U.uTime, uCave: U.uCave, uHaze: U.uHaze, uLit: U.uLit, uLow: { value: 0 }, uMist: { value: new THREE.Color(.05, .07, .08) }, uEer: U.uEer, uNz: U.uNz });
    P.blur = pass(/* glsl */`precision highp float; varying vec2 vUv; uniform sampler2D tA; uniform vec2 uR; void main(){ vec4 s=vec4(0.); for(int y=-1;y<=2;y++)for(int x=-1;x<=2;x++) s+=texture2D(tA,vUv+(vec2(x,y)-.5)/uR); gl_FragColor=s/16.; }`, { tA: { value: null }, uR: { value: new THREE.Vector2() } });
    /* distance: things take on the colour of the sky behind them */
    const AIR = /* glsl */`uniform sampler2D tC,tX,tD; uniform mat4 uIVP; uniform vec3 uC,uFog,uMist; uniform vec2 uFogR; uniform float uDay,p_out; uniform vec3 p_sun; ${SKY} ${EYE} ${FAR}
      vec4 air(vec2 u){ vec3 c=p_eye(texture2D(tC,u).rgb),raw=texture2D(tC,u).rgb; vec4 x=texture2D(tX,u); float zb=texture2D(tD,u).r; vec4 p=uIVP*vec4(vec3(u,zb)*2.-1.,1.); vec3 r=p.xyz/p.w-uC; float d=length(r),sky=step(.999995,zb); r/=d; vec3 fc=p_out>.5?mix(farCol(r),uFog,step(1.,uFog.r)):p_rt(uFog);
        float k=d-uFogR.x*.35,f=(1.-exp(-max(k,0.)*max(k,0.)*3.1/(uFogR.y*uFogR.y)))*(1.-sky)*.94; float over=max(0.,max(raw.r,max(raw.g,raw.b))-1.77); if(p_out>.5&&uFog.r<1.){ /* thin air between here and there: every row of roofs and trees a little paler than the one before it */ float hz=(1.-exp(-max(d-11.,0.)*mix(.0100,.0062,uDay)))*(1.-sky)*.70; c=mix(c,mix(skyBase(normalize(vec3(r.x,.05,r.z))),mix(p_mid0,p_mid1,.35),.58),hz*(1.-min(1.,over)*.6)); }
        c=mix(c,fc,f*(1.-min(1.,over)*.5)); vec3 mc=p_out>.5?mix(p_hor0,p_cl1,.35):p_rt(uMist)*1.15; c=mix(c,mc,x.a*.8*(1.-sky)); c+=max(1.-c,0.)*p_rt(x.rgb*x.rgb*3.)*(1.-.5*sky); return vec4(p_lin(c)*(1.+over*.55*(1.-f)),sky>.5?-1.:d); }`;
    const airU = { uDay: U.uDay, tC: { value: null }, tX: { value: null }, tD: { value: null }, uIVP: P.aux.uniforms.uIVP, uC: U.uCamP, uFog: { value: new THREE.Color() }, uFogR: { value: new THREE.Vector2(60, 150) }, uMist: P.aux.uniforms.uMist }; for (const k in TONE) airU[k] = TONE[k];
    P.comp = pass(`precision highp float; varying vec2 vUv; ${AIR} void main(){ gl_FragColor=air(vUv); }`, airU);
    P.down = pass(/* glsl */`precision highp float; varying vec2 vUv; uniform sampler2D tA; uniform vec2 uR; uniform float uK,uDay; vec3 s(vec2 o){ return min(texture2D(tA,vUv+o/uR).rgb,vec3(24.)); }
      void main(){ vec3 c=s(vec2(0))*.125+(s(vec2(-1,-1))+s(vec2(1,-1))+s(vec2(-1,1))+s(vec2(1,1)))*.125+(s(vec2(-2,0))+s(vec2(2,0))+s(vec2(0,-2))+s(vec2(0,2)))*.0625+(s(vec2(-2,-2))+s(vec2(2,-2))+s(vec2(-2,2))+s(vec2(2,2)))*.03125; if(uK>0.){ float l=max(c.r,max(c.g,c.b)); c*=smoothstep(1.85,3.6,l); } gl_FragColor=vec4(c,1.); }`, { uDay: U.uDay, tA: { value: null }, uR: { value: new THREE.Vector2() }, uK: { value: 0 } });
    P.up = pass(/* glsl */`precision highp float; varying vec2 vUv; uniform sampler2D tA; uniform vec2 uR; uniform float uK; void main(){ vec3 c=vec3(0.); for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ float w=(2.-abs(float(x)))*(2.-abs(float(y))); c+=texture2D(tA,vUv+vec2(x,y)/uR).rgb*w; } gl_FragColor=vec4(c/16.*uK,1.); }`, { tA: { value: null }, uR: { value: new THREE.Vector2() }, uK: { value: 1 } }, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation, transparent: true });
const last = blur => pass(`${blur ? '#define BLUR' : ''}
      precision highp float; varying vec2 vUv; uniform sampler2D tB,tF; uniform vec2 uR; uniform float uDof,uNear,uTilt,uF,uTime,uSat,uHurt,uN; uniform vec3 uShade,uGlow; uniform vec4 uVig; ${AIR}
      float h(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
      float coc(float d){ if(d<0.) return 0.; float k=(d-uF)/uF; return clamp((k>0.?k*uDof:-k*uNear)-.12,0.,1.); }
      void main(){
        #ifdef BLUR
        vec4 c0=texture2D(tF,vUv); float cc=clamp(coc(c0.a)+smoothstep(.30,.56,abs(vUv.y-.5))*uTilt,0.,1.); vec3 s=c0.rgb; float w=1.; float mr=uR.y*.0085,r0=h(gl_FragCoord.xy)*6.283;
        if(cc>=.004) for(int i=0;i<${Q.dof};i++){ if(float(i)>=uN) break; float t=sqrt((float(i)+.5)/uN),a=float(i)*2.39996+r0*.35; vec2 o=vec2(cos(a),sin(a))*t*mr; vec4 q=texture2D(tF,vUv+o/uR*cc); float k=smoothstep(0.,.35,max(coc(q.a),cc*.6)*(q.a<c0.a?1.:cc*1.2)); s+=q.rgb*k; w+=k; } s/=w;
        #else
        vec3 s=air(vUv).rgb;
        #endif
        s=p_eye(s); vec3 b=texture2D(tB,vUv).rgb; s+=max(1.-s*.8,0.)*(1.-exp(-b*vec3(.62,.46,.34))); vec2 v=vUv-.5; s*=1.-dot(v,v)*(.30+uVig.x*1.5); float l=dot(s,vec3(.299,.587,.114)); s=mix(vec3(l),s,uSat*(1.-uVig.y*.55))*mix(vec3(1.),vec3(.96,.92,1.12),min(1.,uVig.y*1.4)); /* an eerie place is violet, not grey */ s=mix(s,s*s*(3.-2.*s),.22);
        s*=mix(vec3(1.),mix(uShade,uGlow,smoothstep(.10,.62,l)),.30); s=mix(s,vec3(.80,.16,.14),uHurt*smoothstep(.1,.5,dot(v,v)*1.6)); s+=(h(gl_FragCoord.xy)-.5)*.006; gl_FragColor=vec4(s,1.); }`, FU);
    const FU = { ...airU, tB: { value: null }, tF: { value: null }, uR: { value: new THREE.Vector2() }, uDof: { value: 0 }, uNear: { value: 0 }, uTilt: { value: 0 }, uF: { value: 30 }, uTime: U.uTime, uSat: { value: 1 }, uHurt: { value: 0 }, uN: { value: Q.dof }, uShade: { value: new THREE.Vector3(1, 1, 1) }, uGlow: { value: new THREE.Vector3(1, 1, 1) }, uVig: { value: new THREE.Vector4() } }; P.final = last(false); P.soft = last(true);
    P.keen = pass(KEEN, { tS: { value: null }, uS: { value: new THREE.Vector2(1, 1) }, uKeen: { value: .35 } });
    this.pr = 1;
  }
  /* Shadows. Things that stand still are drawn into a picture of their own, only when the square around the player moves on. That is as much work as
     the whole view, and on a walk or a turn of the head it came three times a second, all in one frame. So the next picture grows beside the one in use, a slice
     in every frame, and the two change places when it is done. Every other frame the finished picture is copied and whoever walks about is drawn on top. Depth is compared by the graphics chip, so each surface needs four reads, not sixteen. */
  slim() {
    const r = this.r, m = r.shadowMap, was = m.render, clear = r.clear, target = n => { const d = new THREE.DepthTexture(n, n, THREE.UnsignedIntType); d.compareFunction = THREE.LessEqualCompare; d.minFilter = d.magFilter = THREE.LinearFilter; return new THREE.WebGLRenderTarget(n, n, { depthTexture: d, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); };
    let kept = target(Q.shadow), spare = target(Q.shadow), ready = false, grow = null; const live = target(Q.shadow), gl = r.getContext(), root = new THREE.Group(), leave = () => {};
    const copy = () => { const fb = t => r.properties.get(t).__webglFramebuffer; r.state.bindFramebuffer(gl.READ_FRAMEBUFFER, fb(kept)); gl.blitFramebuffer(0, 0, Q.shadow, Q.shadow, 0, 0, Q.shadow, Q.shadow, gl.DEPTH_BUFFER_BIT, gl.NEAREST); r.state.bindFramebuffer(gl.READ_FRAMEBUFFER, null); };
    m.render = (lights, scene, cam) => {
      if (this.lean) return; const on = m.needsUpdate, sh = lights[0]?.shadow, L = this.lod?.refill && lights[0] !== this.lod.moon ? null : this.lod; /* a room has a lamp of its own: nothing of the town may fall into it */ if (!sh) { m.needsUpdate = false; return; }
      if (!L?.refill) { if (!sh.map) { sh.map = !L && sh.mapSize.x === Q.shadow ? live : target(sh.mapSize.x); sh.camera.updateProjectionMatrix(); } U.uShR.value = 1 / sh.mapSize.x; U.uSh.value = sh.map.depthTexture; if (!on) return; L?.light(); was.call(m, lights, scene, cam); L?.back(); return; }
      U.uShR.value = 1 / Q.shadow; U.uSh.value = live.depthTexture; if (!sh.map) { sh.map = live; sh.camera.updateProjectionMatrix(); } const now = !ready || L.hurry || this.cut && L.stale; /* after a cut to another place nothing may still be old */ if (!on && !now && (this.mirrored || !L.stale && !grow)) return; /* a frame that has just drawn the mirror has done enough */
      const slice = (what, first) => { sh.map = spare; m.needsUpdate = true; r.clear = first ? clear : leave; root.children = what; was.call(m, lights, root, cam); r.clear = clear; };
      let done = false; if (now) { grow = null; L.refill(); L.aim(); slice(L.shade.children, true); done = true; }
      else if (!this.mirrored) { if (L.stale && !grow) grow = { list: L.refill(), k: 0 };
        if (grow) { const back = L.aim(), l = grow.list; let what = l[grow.k], n = 1; /* the view turns away quickly: two at a time */ if (L.behind() > 11 && l[grow.k + 1]) { what = what.concat(l[grow.k + 1]); n = 2; } slice(what, !grow.k); if ((grow.k += n) >= l.length) { grow = null; done = true; } else { back(); sh.updateMatrices(lights[0]); } } }
      if (done) { ready = true; [kept, spare] = [spare, kept]; } else if (!on) { sh.map = live; return; }
      sh.map = live; m.needsUpdate = true; r.clear = copy; L.light(); was.call(m, lights, scene, cam); L.back(); r.clear = clear;
    };
  }
  level(l) { this.lv = l; this.P.final.uniforms.uN.value = Math.max(3, Math.round(Q.dof * l.dof)); }
  /* build the shaders before they are needed, so that nothing stalls mid-walk */
  warm(scene, lod) {
    const r = this.r, was = [], shut = [], kit = new THREE.Group(); { const g = new THREE.PlaneGeometry(.1, .1); for (const side of [THREE.FrontSide, THREE.DoubleSide]) for (const many of [0, 1]) { const mt = new THREE.MeshBasicMaterial({ side }), o = many ? new THREE.InstancedMesh(g, mt, 1) : new THREE.Mesh(g, mt); o.castShadow = true; kit.add(o); } scene.add(kit); } /* every way a thing can throw a shadow, met once before the first step */ scene.traverse(o => { if (!o.isMesh || o.isPoints) { if (!o.visible && !o.isLight && !o.isPoints && !o.isLine && !o.isSprite) { shut.push(o); o.visible = true; } return; } was.push([o, o.frustumCulled, o.visible, o.count, o.material]); if (o.geometry.attributes.position?.count) o.frustumCulled = false; o.visible = true; if (o.isInstancedMesh) { o.count = Math.min(1, o.instanceMatrix.count); o.userData.crowd?.copies(); } });
    this.cam.layers.enable(1); this.cam.layers.enable(2);
    this.main.viewport.set(0, 0, 8, 8); r.setRenderTarget(this.main); r.compile(scene, this.cam); /* a stamp-sized picture is enough, and all shaders are started together, so that they are worked on side by side */
    const l0 = this.lod; this.lod = lod; if (lod) lod.stale = true;
    const ones = lod?.one || [], grass = lod?.grass || []; for (let k = 0; k < (lod ? 3 : 1); k++) { for (const e of ones) { e.o.geometry = e.l[k]; if (e.plain) e.o.material = k ? e.plain : e.mat; } for (const e of grass) e.o.geometry = e.l[k]; r.shadowMap.needsUpdate = true; r.setRenderTarget(this.main); r.render(scene, this.cam); }
    this.main.viewport.set(0, 0, this.W, this.H);
    for (const e of ones) e.o.geometry = e.l[0]; this.cam.layers.disable(2); this.lod = l0; for (const [o, f, v, n, m] of was) { o.frustumCulled = f; o.visible = v; if (o.isInstancedMesh) o.count = n; o.material = m; } for (const o of shut) o.visible = false; scene.remove(kit); kit.traverse(o => { o.geometry?.dispose(); o.material?.dispose(); o.dispose?.(); }); this.fs(this.P.comp, this.aux); this.fs(this.P.soft, null); r.setRenderTarget(null); this.fresh = true;
  }
  /* pr: how fine the world is painted, out: how fine the screen shows it (keen.js) */
  resize(w, h, pr, out = pr) {
    this.r.setPixelRatio(1); const W = Math.max(2, Math.round(w * pr)), H = Math.max(2, Math.round(h * pr)); if (out < pr * 1.08) out = pr; const OW = Math.max(2, Math.round(w * out)), OH = Math.max(2, Math.round(h * out)); if (this.OW !== OW || this.OH !== OH) this.r.setSize(this.OW = OW, this.OH = OH, false); this.up = OW !== W; this.W = W; this.H = H; this.pr = pr;
    [this.main, this.flat, this.aux, this.aux2, this.cmp, this.refl, ...(this.bl || [])].forEach(t => { t?.depthTexture?.dispose(); t?.dispose(); });
    const o = { type: THREE.HalfFloatType, depthBuffer: false };
    this.main = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: Math.min(Q.msaa, this.lv && this.lv.mp < 1 ? 2 : 4), depthTexture: new THREE.DepthTexture(W, H, THREE.UnsignedIntType) });
    this.flat = this.up ? new THREE.WebGLRenderTarget(W, H, { depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }) : null;
    const w2 = Math.ceil(W / 2), h2 = Math.ceil(H / 2), w4 = Math.ceil(W / 4), h4 = Math.ceil(H / 4); this.aux = new THREE.WebGLRenderTarget(w4, h4, o); this.aux2 = new THREE.WebGLRenderTarget(w4, h4, o); this.cmp = null; this.clean = false;
    this.refl = new THREE.WebGLRenderTarget(Math.ceil(W * Math.min(Q.refl, this.lv?.refl ?? 1)), Math.ceil(H * Math.min(Q.refl, this.lv?.refl ?? 1)), { type: THREE.HalfFloatType });
    this.bl = []; let a = w2, b = h2; for (let i = 0; i < 6 && a > 8 && b > 8; i++) { this.bl.push(new THREE.WebGLRenderTarget(a, b, o)); a = Math.ceil(a / 2); b = Math.ceil(b / 2); }
    this.cam.aspect = w / h; this.cam.updateProjectionMatrix();
  }
  fs(mat, target) { quad.material = mat; this.r.setRenderTarget(target); this.r.render(qs, qc); }
  /* mirrored camera for the water plane at y=0, near plane clipped to the surface */
  reflect(scene, water) {
    const c = this.cam, r = this.rcam; r.fov = c.fov; r.aspect = c.aspect; r.near = c.near; r.far = c.far;
    r.position.set(c.position.x, -c.position.y, c.position.z); const d = c.getWorldDirection(new THREE.Vector3()); r.up.set(0, -1, 0); r.lookAt(c.position.x + d.x, -c.position.y - d.y, c.position.z + d.z); r.up.set(0, 1, 0);
    r.projectionMatrix.copy(c.projectionMatrix); r.updateMatrixWorld();
    water.uniforms.uRM.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(r.projectionMatrix).multiply(r.matrixWorldInverse);
    const pl = new THREE.Plane(new THREE.Vector3(0, 1, 0), .02).applyMatrix4(r.matrixWorldInverse), cp = new THREE.Vector4(pl.normal.x, pl.normal.y, pl.normal.z, pl.constant), pm = r.projectionMatrix, e = pm.elements;
    const q = new THREE.Vector4((Math.sign(cp.x) + e[8]) / e[0], (Math.sign(cp.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]); cp.multiplyScalar(2 / cp.dot(q)); e[2] = cp.x; e[6] = cp.y; e[10] = cp.z + 1; e[14] = cp.w;
    r.projectionMatrixInverse.copy(pm).invert(); r.layers.set(0); r.layers.enable(2);
    const cut = U.uCut.value; U.uCut.value = 0; water.visible = false; this.lod?.mirrorOn?.(r); this.lean = true; this.r.setRenderTarget(this.refl); this.r.render(scene, r); this.lean = false; this.lod?.mirrorOff?.(); water.visible = true; U.uCut.value = cut; water.uniforms.tR.value = this.refl.texture;
  }
  render(scene, focus, fx = {}) {
    const r = this.r, P = this.P, c = this.cam; r.info.reset(); const f = this.frame = (this.frame || 0) + 1, all = this.fresh !== false; this.fresh = false; this.cut = all; const ev = this.lv?.every || 2; /* a shadow that follows its owner only every other picture trembles at the feet */ r.shadowMap.needsUpdate = all || ev === 2 || f % ev === 1; c.updateMatrixWorld(); U.uCamP.value.copy(c.position);
    if (fx.water && (all || f % ev === ev - 1 - (ev === 2 ? 1 : 0) || !this.wet)) { this.mirrored = true; const sh = r.shadowMap.needsUpdate; this.reflect(scene, fx.water); r.shadowMap.needsUpdate = sh; scene.matrixWorldAutoUpdate = false; /* the mirror has just moved everything */ } this.wet = !!fx.water;
    c.layers.enable(1); r.setRenderTarget(this.main); r.render(scene, c); this.mirrored = false; scene.matrixWorldAutoUpdate = true;
    P.aux.uniforms.uIVP.value.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse).invert(); const F = P.final.uniforms, soft = F.uDof.value > .02 || F.uNear.value > .02 || F.uTilt.value > .02;
    P.aux.uniforms.tD.value = F.tD.value = this.main.depthTexture; const air = U.uLit.value > 0 || P.aux.uniforms.uLow.value > .01 || U.uEer.value.w > .002; if (air) { this.fs(P.aux, this.aux); P.blur.uniforms.tA.value = this.aux.texture; P.blur.uniforms.uR.value.set(this.aux.width, this.aux.height); this.fs(P.blur, this.aux2); this.clean = false; } else if (!this.clean) { const cc = r.getClearColor(new THREE.Color()), ca = r.getClearAlpha(); r.setClearColor(0, 0); r.setRenderTarget(this.aux2); r.clear(); r.setClearColor(cc, ca); this.clean = true; }
    F.tC.value = this.main.texture; F.tX.value = this.aux2.texture; F.uFog.value.copy(fx.fog); F.uFogR.value.set(...fx.range); if (soft) { this.cmp ??= new THREE.WebGLRenderTarget(this.W, this.H, { type: THREE.HalfFloatType, depthBuffer: false }); this.fs(P.comp, this.cmp); F.tF.value = this.cmp.texture; }
    let src = this.main; this.bl.forEach((t, i) => { P.down.uniforms.tA.value = src.texture; P.down.uniforms.uR.value.set(src.width, src.height); P.down.uniforms.uK.value = i ? 0 : 1; this.fs(P.down, t); src = t; });
    r.autoClear = false; for (let i = this.bl.length - 1; i > 0; i--) { P.up.uniforms.tA.value = this.bl[i].texture; P.up.uniforms.uR.value.set(this.bl[i].width, this.bl[i].height); P.up.uniforms.uK.value = .74; this.fs(P.up, this.bl[i - 1]); } r.autoClear = true;
    F.tB.value = this.bl[0].texture; F.uR.value.set(this.W, this.H); F.uF.value = focus; this.fs(soft ? P.soft : P.final, this.up ? this.flat : null); if (this.up) { const K = P.keen.uniforms; K.tS.value = this.flat.texture; K.uS.value.set(this.W, this.H); this.fs(P.keen, null); }
  }
  /* Studio shot of a model for the build menu. */
  thumb(parts, size = 160, face = false, yaw = 0) { const tall = face === 'full', bust = face === 'bust'; /* bust: head and shoulders, turned as asked */ if (tall || bust) face = false;
    const folk = parts[0][0].userData.rig; if (folk) parts = parts.map(([g, m]) => [portrait(g), m]);
    const sc = this.ts ??= (() => { const q = new THREE.Scene(), k = new THREE.DirectionalLight(0xffe2b8, 3.4), f = new THREE.DirectionalLight(0x86b8d8, 1.3); k.position.set(-3, 5, 4); f.position.set(4, 2, -2); q.add(k, f, new THREE.HemisphereLight(0xcfe0ea, 0x6a5440, 1.7)); return q; })(), g = new THREE.Group(), bb = new THREE.Box3();
    parts.forEach(([geo, mat]) => { const m = new THREE.Mesh(geo, mat); geo.computeBoundingBox(); bb.union(geo.boundingBox); g.add(m); }); bb.min.y = Math.max(bb.min.y, -.2);
    if (folk) { bb.min.set(-.42, 0, -.4); bb.max.set(.42, Math.min(bb.max.y, 1.9), .4); } const c = bb.getCenter(new THREE.Vector3()), r = folk && bust ? .44 : folk && face ? .30 : bb.getSize(new THREE.Vector3()).length() * (face ? .30 : tall ? .47 : .43), at = new THREE.Vector3(-900, 40, 900); g.position.copy(at).sub(c); sc.add(g);
    if (folk && bust) g.position.y += c.y - 1.24; if (yaw) { g.position.sub(at); g.position.applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw).add(at); g.rotation.y = yaw; } if (face) { g.position.y = at.y - (folk ? 1.36 : 1.24); g.rotation.y = -.25; } const cam = new THREE.OrthographicCamera(-r, r, r, -r, .1, 80); cam.layers.enable(1); cam.position.copy(at).add(new THREE.Vector3(...(face ? [0, .12, 1] : tall || bust ? [-.18, .16, 1] : [.5, .62, 1])).normalize().multiplyScalar(30)); cam.lookAt(at);
    const S2 = size * 2, rt = this.trt ??= new THREE.WebGLRenderTarget(S2, S2, { samples: 4 }), px = (rt.setSize(S2, S2), new Uint8Array(S2 * S2 * 4)), cut = U.uCut.value, cp = U.uCamP.value.clone(), am = U.uAmb.value.clone(), cv = U.uCave.value, dy = U.uDay.value, li = U.uLit.value, tone = Object.fromEntries(Object.entries(TONE).map(([k, u]) => [k, u.value.isVector3 ? u.value.clone() : u.value])), cc = this.r.getClearColor(new THREE.Color()), ca = this.r.getClearAlpha();
    within('room'); U.uDay.value = 0; U.uLit.value = 1; U.uCut.value = 0; U.uCave.value = 0; U.uAmb.value.setScalar(.25); this.r.setClearColor(0, 0); this.r.setRenderTarget(rt); this.r.clear(); this.r.render(sc, cam); this.r.readRenderTargetPixels(rt, 0, 0, S2, S2, px); this.r.setRenderTarget(null); this.r.setClearColor(cc, ca); U.uCut.value = cut; U.uAmb.value.copy(am); U.uCave.value = cv; U.uDay.value = dy; U.uLit.value = li; for (const k in tone) TONE[k].value = tone[k]; U.uCamP.value.copy(cp); sc.remove(g);
    const big = document.createElement('canvas'), out = document.createElement('canvas'); big.width = big.height = S2; out.width = out.height = size; const x = big.getContext('2d'), im = x.createImageData(S2, S2); for (let j = 0; j < S2; j++) for (let i = 0; i < S2; i++) { const a = ((S2 - 1 - j) * S2 + i) * 4, b = (j * S2 + i) * 4; for (let k = 0; k < 3; k++) im.data[b + k] = Math.min(255, Math.pow(1 - Math.exp(-1.5 * px[a + k] / 255), 1 / 2.2) * 286); im.data[b + 3] = px[a + 3] > 40 ? 255 : 0; } x.putImageData(im, 0, 0); out.getContext('2d').drawImage(big, 0, 0, size, size); return out;
  }
  /* Bake every static light into two map-sized textures: colour, and mean direction. Walls cast real shadows. */
  bake(lights, size, res, occ) {
    const rt = new THREE.WebGLRenderTarget(res, res, { count: 2, type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    const a = new Float32Array(lights.length * 4), b = new Float32Array(lights.length * 4); lights.forEach((l, i) => { a.set([l.x, l.y, l.z, l.r], i * 4); b.set([l.c[0] * l.i, l.c[1] * l.i, l.c[2] * l.i, l.free ? 1 : 0], i * 4); });
    g.setAttribute('lp', new THREE.InstancedBufferAttribute(a, 4)); g.setAttribute('lc', new THREE.InstancedBufferAttribute(b, 4)); g.instanceCount = lights.length;
    const m = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, uniforms: { uS: { value: size }, uOcc: { value: occ } }, depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor,
      vertexShader: `in vec4 lp,lc; uniform float uS; out vec2 vP; flat out vec4 L,K; void main(){ vP=lp.xz+position.xy*lp.w; L=lp; K=lc; gl_Position=vec4(vP/uS*2.,0.,1.); }`,
      fragmentShader: `precision highp float; in vec2 vP; flat in vec4 L,K; uniform float uS; uniform sampler2D uOcc; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
        void main(){ vec2 d=L.xz-vP; float r2=dot(d,d); float w=1.-r2/(L.w*L.w); if(w<=0.)discard; w*=w; float v=1.; if(K.w<.5) for(int i=0;i<22;i++){ float t=(float(i)+.5)/22.; float o=texture(uOcc,mix(vP,L.xz,t)/uS+.5).r; v*=1.-.5*o*smoothstep(0.,.12,1.-t)*smoothstep(0.,.05,t); } v=smoothstep(.0,.8,v);
        vec3 c=K.rgb*.8*w*v/(1.+(r2+L.y*L.y*.4)*.30); float k=dot(c,vec3(.33)); o0=vec4(c,1.); o1=vec4(d*k,L.y*k,k); }` });
    const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; const s = new THREE.Scene(); s.add(mesh);
    const cc = this.r.getClearColor(new THREE.Color()), ca = this.r.getClearAlpha(); this.r.setClearColor(0, 0); this.r.setRenderTarget(rt); this.r.clear(); this.r.render(s, qc); this.r.setRenderTarget(null); this.r.setClearColor(cc, ca); g.dispose(); m.dispose();
    return rt;
  }
}
export const dataTex = (arr, w, h, format, type, filter = THREE.LinearFilter) => { const t = new THREE.DataTexture(arr, w, h, format, type); t.minFilter = t.magFilter = filter; t.unpackAlignment = 1; t.needsUpdate = true; return t; };
export const toHalf = f => { const h = new Uint16Array(f.length); for (let i = 0; i < f.length; i++) h[i] = THREE.DataUtils.toHalfFloat(f[i]); return h; };

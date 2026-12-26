/* Renderer: baked light field for hundreds of shadowed lanterns, moon shadows, planar water reflections,
   ambient occlusion, volumetric haze, bloom, depth of field and film grade. */
import * as THREE from 'three';
import { buildLayers, leafAtlas, noiseTex, NOISE } from './tex.js';
import { RIG_FN, poses, portrait } from './rig.js';

export const Q = Object.assign({ msaa: 4, shadow: 2048, refl: .5, vol: 14, ao: 10, dof: 22, grass: 1, lf: 8, scale: 1, tex: 768 }, self.__lwQ || {});
const v4s = n => Array.from({ length: n }, () => new THREE.Vector4());
export const DYN = 6;
export const U = {
  uPose: { value: poses }, uTime: { value: 0 }, uA: { value: null }, uN: { value: null }, uLFA: { value: null }, uLFB: { value: null }, uOcc: { value: null }, uHgt: { value: null },
  uSplA: { value: null }, uSplB: { value: null }, uSize: { value: 240 }, uHero: { value: new THREE.Vector3() }, uCamP: { value: new THREE.Vector3() }, uCut: { value: 1 }, uCutR: { value: 1.5 },
  uDynP: { value: v4s(DYN) }, uDynC: { value: v4s(DYN) }, uCave: { value: 0 }, uWet: { value: 0 }, uSnow: { value: 0 }, uWind: { value: 1 }, uRain: { value: 0 }, uHaze: { value: 1 }, uAmb: { value: new THREE.Color(0) }, uNz: { value: null }, uSh: { value: null }, uEer: { value: new THREE.Vector4(0, 0, 0, 0) }, uLan: { value: 1.22 }, uShR: { value: 1 / Q.shadow },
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
const COMMON = /* glsl */`
uniform highp sampler2DArray uA, uN; uniform sampler2D uLFA, uLFB, uOcc, uHgt, uSplA, uSplB; uniform float uTime, uSize, uCutR, uCut, uCave, uWet, uSnow; uniform vec3 uHero, uCamP, uAmb;
uniform vec4 uDynP[${DYN}], uDynC[${DYN}]; uniform float uDay,uLit,uCld; uniform sampler2D uNz,uLand; uniform highp sampler2DShadow uSh; uniform float uShR,uLan; uniform vec4 uEer;
varying vec3 vW; varying vec4 vAux; varying vec2 vM;
${NOISE} ${VT} ${EER} ${LAMP}
float cloudShade(vec2 p){ return uCld<=0.?1.:1.-uCld*smoothstep(.46,.72,vt(p*.021+uTime*vec2(.030,.011))*.72+vt(p*.067+uTime*vec2(.034,.02))*.28); }
/* moon shadow: four soft samples, compared by the graphics chip itself */
float moonShade(vec4 c){ vec3 p=c.xyz/c.w; if(p.x<=0.||p.y<=0.||p.x>=1.||p.y>=1.||p.z>=1.) return 1.; p.z-=.0006; vec2 a=vec2(1.05,.42)*uShR,b=vec2(-a.y,a.x); return .25*(texture(uSh,vec3(p.xy+a,p.z))+texture(uSh,vec3(p.xy-a,p.z))+texture(uSh,vec3(p.xy+b,p.z))+texture(uSh,vec3(p.xy-b,p.z))); }
float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
vec2 mapUV(vec2 xz){ return xz/uSize+.5; }
float occMarch(vec2 a,vec2 b,float j){ float v=1.; for(int i=0;i<9;i++){ float t=(float(i)+j)/9.; v*=1.-.75*texture2D(uOcc,mapUV(mix(a,b,t*.94+.03))).r; } return smoothstep(.02,.75,v); }
vec3 lanterns(vec3 p,vec3 N,vec3 V,float rough,out vec3 spec){
  if(uLit<=0.){ spec=vec3(0.); return vec3(0.); } vec2 q=mapUV(p.xz+N.xz*.5); vec4 B=texture2D(uLFB,q); vec3 E=texture2D(uLFA,q).rgb; E*=uLan*(1.+.07*sin(uTime*.85+p.x*.21+p.z*.17)); if(uEer.w>.002) E*=1.-.78*eer(p.xz); E/=1.+.26*max(E.r,E.g); float gy=texture2D(uHgt,q).r; float w=max(B.w,1e-4);
  float hy=p.y-gy; float up=B.z/w-hy; vec3 Ld=normalize(vec3(B.x/w,up,B.y/w)+vec3(0.,.001,0.)); float fall=1./(1.+.16*max(0.,-up)*max(0.,-up)+.02*up*up);
  float nl=clamp((dot(N,Ld)+.4)/1.4,0.,1.); vec3 d=E*nl*fall; if(uLit<1.){ float on=lampOn(p.xz); if(on<=0.){ spec=vec3(0.); return vec3(0.); } d*=on; E*=on; } vec3 H=normalize(Ld+V); float sp=pow(max(dot(N,H),0.),mix(120.,6.,rough)); spec=E*fall*sp*mix(1.6,.12,rough);
  float j=ign(gl_FragCoord.xy);
  for(int i=0;i<${DYN};i++){ float R=uDynP[i].w; if(R<=0.)continue; vec3 l=uDynP[i].xyz-p; float r2=dot(l,l); if(r2>R*R)continue; float at=1.-r2/(R*R); at=at*at/(1.+r2*.22); vec3 Li=normalize(l); float n2=clamp((dot(N,Li)+.25)/1.25,0.,1.);
    if(i==0) at*=occMarch(p.xz+N.xz*.3,uDynP[0].xz,j); vec3 c=uDynC[i].rgb*at*uLit; d+=c*n2; spec+=c*pow(max(dot(N,normalize(Li+V)),0.),mix(90.,6.,rough))*mix(1.2,.1,rough); }
  return d; }
void nearfade(){ if(uCut>0.){ float n=length(vW-uCamP); if(smoothstep(1.4,3.2,n)<ign(gl_FragCoord.xy)*.98+.01) discard; } }
void cutout(){ nearfade(); vec3 d=uHero-uCamP; float t=dot(vW-uCamP,d)/dot(d,d); if(uCut>0.&&t<.9&&vW.y>uHero.y-.7){ float r=length(vW-uCamP-d*t); float cr=mix(.8,uCutR,smoothstep(1.8,3.2,vW.y-uHero.y))*(1.+.10*sin(atan(vW.y-uHero.y,vW.x-uHero.x)*5.)); if(smoothstep(cr-.035,cr+.035,r)<ign(gl_FragCoord.xy)*.98+.01) discard; } }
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
const DEFAULT_N = 'vec3 wN=inverseTransformDirection(normal,viewMatrix);';

/* someone at home: now and then a shape goes slowly past behind the paper */
const SHADES = /* glsl */`
float windowShade(vec2 u,float s){ float on=step(.56,s); if(on<.5) return 1.; float t=uTime*(.045+.05*fract(s*37.))+s*91.; float k=fract(t),x=abs(k*2.-1.)*2.6-.8,far=.75+.25*fract(s*17.); vec2 p=vec2((u.x-x)*.82,u.y-.02*abs(sin(uTime*3.))*step(.1,fract(t*.5)))/far;
  float head=length(p-vec2(0.,.52))-.115,body=length((p-vec2(0.,.08))*vec2(1.,.62))-.21,ear=min(length((p-vec2(-.075,.65))*vec2(1.,.55))-.035,length((p-vec2(.075,.65))*vec2(1.,.55))-.035); if(fract(s*7.)<.6) head=min(head,ear); float d=min(head,body); return mix(1.,.30,smoothstep(.05,-.035,d)); }`;
/* light for leaves and grass, worked out at the corners */
const LEAFLIT = /* glsl */`uniform float uLit; uniform sampler2D uLFA,uLFB,uHgt,uNz; ${VT} ${LAMP} uniform float uSize,uLan; uniform vec4 uDynP[${DYN}],uDynC[${DYN}]; varying vec3 vE;
  vec3 leafLit(vec3 p,vec3 N){ if(uLit<=0.) return vec3(0.); vec2 q=(p.xz+N.xz*.5)/uSize+.5; vec4 B=texture2D(uLFB,q); vec3 E=texture2D(uLFA,q).rgb*uLan; if(uEer.w>.002) E*=1.-.78*eer(p.xz); E/=1.+.26*max(E.r,E.g); float w=max(B.w,1e-4),up=B.z/w-(p.y-texture2D(uHgt,q).r); vec3 Ld=normalize(vec3(B.x/w,up+.001,B.y/w)); float nl=dot(N,Ld); vec3 d=E*(.29+.50*nl+.21*abs(nl))/(1.+.16*max(0.,-up)*max(0.,-up)+.02*up*up);
    for(int i=0;i<${DYN};i++){ float R=uDynP[i].w; if(R<=0.)continue; vec3 l=uDynP[i].xyz-p; float r2=dot(l,l); if(r2>R*R)continue; float at=1.-r2/(R*R); at=at*at/(1.+r2*.22); nl=dot(N,normalize(l)); d+=uDynC[i].rgb*at*(.20+.55*nl+.25*abs(nl)); } return d*lampOn(p.xz); }`;
const LIGHTS = THREE.ShaderChunk.lights_fragment_begin.replace(/getShadow\( directionalShadowMap\[ i \][^?]*?vDirectionalShadowCoord\[ i \] \)/, 'moonShade( vDirectionalShadowCoord[ i ] )*cloudShade( vW.xz )');
const PLAIN_LIT = THREE.ShaderChunk.lights_physical_pars_fragment.replace('reflectedLight.directSpecular += irradiance * BRDF_GGX( directLight.direction, geometryViewDir, geometryNormal, material );', '').replace('irradiance * BRDF_Lambert( material.diffuseColor )', 'irradiance * 1.14 * BRDF_Lambert( material.diffuseColor ) + directLight.color * material.diffuseColor * vec3( .36, .46, .07 ) * uDay * pow( saturate( .35 - .65 * dot( geometryViewDir, directLight.direction ) ), 2. )').replace('float dotNL = saturate( dot( geometryNormal, directLight.direction ) );', 'float dotNL = saturate( mix( dot( geometryNormal, directLight.direction ), dot( geometryNormal, directLight.direction ) * .72 + .28, uDay ) );');
/* Patches MeshStandardMaterial. mode: solid | leaf | grass | ground | crowd */
export function surf(mode, o = {}) {
  const leaf = mode === 'leaf' || mode === 'grass';
  const m = new THREE.MeshStandardMaterial({ vertexColors: mode !== 'ground', roughness: .9, metalness: 0, side: leaf || o.double ? THREE.DoubleSide : THREE.FrontSide });
  if (mode === 'leaf') { m.map = leafMap; m.alphaTest = .42; m.alphaToCoverage = Q.msaa > 0; }
  m.customProgramCacheKey = () => mode + (o.nocut ? 'n' : '') + (o.still ? 's' : '') + (o.far ? 'f' : '');
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      attribute vec4 aux; uniform float uTime,uWind; uniform vec3 uHero; uniform vec4 uEer; ${EER} ${GUST} ${mode === 'crowd' ? CROWD_FN : ''}  varying vec3 vW; varying vec4 vAux; varying vec2 vM; ${leaf ? LEAFLIT : ''}`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${mode === 'crowd' ? 'objectNormal=turnN(objectNormal,floor(aux.z+.5));' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      vAux=${mode === 'ground' ? 'vec4(0.,0.,0.,1.)' : 'aux'}; vM=uv;
      #ifdef USE_INSTANCING
        vec3 io=instanceMatrix[3].xyz;
      #else
        vec3 io=vec3(0.);
      #endif
      ${leaf && !o.still ? `{ float k=aux.z*mix(1.,uWind,.8); float g=gust(io.xz+position.xz); vec2 ph=(io.xz+position.xz)*.8; vec2 bo=k*vec2(sin(uTime*1.7+ph.x)*(.05+.03*g)+g*.24+sin(uTime*8.+ph.x*5.)*.035*g,cos(uTime*1.4+ph.y)*.05+g*.10); /* a blade bends, it does not grow */ float bl=length(bo),bh=max(position.y,.02); bo*=bh/(bh+bl*.8); transformed.xz+=bo; transformed.y+=k*(sin(uTime*3.1+ph.x*3.)*.015-g*.05)*min(1.,bh)-min(bh*.5,dot(bo,bo)/(bh*2.+.1)); vColor.rgb*=1.+${mode === 'grass' ? '.55*min(k,.8)' : '.10'}*g;
        #ifdef USE_INSTANCING
          vec3 wq=(instanceMatrix*vec4(transformed,1.)).xyz; vec2 hd=wq.xz-uHero.xz; float pr=smoothstep(1.15,.2,length(hd))*smoothstep(1.4,.6,wq.y-uHero.y+.4)*min(1.,k*2.5); if(pr>.002) transformed+=(vec3(normalize(hd+.001)*.42,-.30).xzy*pr)*mat3(instanceMatrix)/dot(instanceMatrix[0].xyz,instanceMatrix[0].xyz);
        #endif
        }` : ''}
      ${mode === 'solid' && !o.still ? `
      /* aux.z: up to 1 cloth, 2 to 3 things that hang, 10 to 11 a lit paper window */
      if(aux.z>.001&&aux.z<3.5){ vec2 wp=io.xz+position.xz; float g=gust(wp),q=min(1.4,uWind); if(aux.z<1.1) transformed+=objectNormal*aux.z*(sin(uTime*2.1+wp.x*1.7+wp.y*1.3+position.y*2.4)*(.035+.05*q)+g*(.20+.07*sin(uTime*9.+position.y*7.+wp.x*3.)));
        else { float w=aux.z-2.; transformed.xz+=w*(vec2(sin(uTime*1.3+wp.x*.6),cos(uTime*1.05+wp.y*.6))*(.03+.05*q)+vec2(.13,.06)*g); if(uEer.w>.002){ float e=eer(wp); vec2 to=uEer.xy-wp; transformed.xz+=w*e*.5*to/max(1.,length(to))+w*e*.05*sin(uTime*13.+wp.x*9.); transformed.y+=w*e*.10; } } }
      if(aux.z>9.5&&aux.z<11.1) vAux.z=10.+fract(aux.z+io.x*.137+io.z*.071)*.98;` : ''}
      ${mode === 'crowd' ? 'crowdPose(transformed); vAux.y+=aAnim.w; if(aux.x>13.5&&aux.x<19.5&&aDye.a>0.) vColor.rgb=mix(vColor.rgb,aDye.rgb*(.7+.3*aux.w),aDye.a);' : ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
      { vec4 wp=vec4(transformed,1.);
      #ifdef USE_INSTANCING
        wp=instanceMatrix*wp;
      #endif
      vW=(modelMatrix*wp).xyz; ${leaf ? 'vE=leafLit(vW,inverseTransformDirection(transformedNormal,viewMatrix));' : ''} }`);
    let f = s.fragmentShader.replace('#include <common>', '#include <common>\n' + COMMON + (mode === 'solid' ? 'float cakeH=0.;' + SHADES : leaf ? 'varying vec3 vE;' : ''));
    f = f.replace('#include <lights_fragment_begin>', LIGHTS); if (leaf) f = f.replace('#include <lights_physical_pars_fragment>', PLAIN_LIT).replace('p.z-=.0006;', 'p.z-=.0034;');
    if (mode === 'solid' && !o.nocut && !o.far) f = f.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n cutout();');
    if (mode === 'solid' && o.nocut) f = f.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n nearfade();');
    if (mode === 'leaf' && !o.nocut) f = f.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n cutout();');
    if (mode === 'ground') {
      f = f.replace('#include <color_fragment>', /* glsl */`
      vec3 gN=inverseTransformDirection(normalize(vNormal),viewMatrix); if(gN.y<0.)gN=-gN; vec2 q=mapUV(vW.xz); vec4 cty=uCave<.5&&uSize>479.?texture2D(uLand,q):vec4(.5,.5,.5,0.); vec4 a=texture2D(uSplA,q),b=texture2D(uSplB,q);
      float w[8]; w[0]=a.r;w[1]=a.g;w[2]=a.b;w[3]=a.a;w[4]=b.r;w[5]=b.g;w[6]=b.b;w[7]=b.a; float rag=(vt(vW.xz*1.1+vW.y*.6)-.5)*.17+(vt(vW.xz*3.7+vW.y*1.7)-.5)*.10; float steep=smoothstep(.87,.66,gN.y+rag); float wide=(1.-uCave)*step(.5,step(54.,abs(vW.x+6.))+step(48.,abs(vW.z-2.))+step(vW.x,-32.5));
      /* the bank of a river is earth, not rock */ float bank=wide*(1.-cty.a)*smoothstep(1.12,.62,vW.y+rag*1.6); w[6]+=steep*2.5*(1.-bank*.94); w[3]+=bank*smoothstep(.97,.80,gN.y+rag*.5)*1.7*(1.-step(.99,uCave));
      int i1=0,i2=0; float m1=-1.,m2=-1.; for(int i=0;i<8;i++){ if(w[i]>m1){m2=m1;i2=i1;m1=w[i];i1=i;}else if(w[i]>m2){m2=w[i];i2=i;} }
      float LT[8]; LT[0]=3.;LT[1]=4.;LT[2]=5.;LT[3]=2.;LT[4]=1.;LT[5]=10.;LT[6]=6.;LT[7]=2.;
      vec2 gu=vW.xz*.25; vec2 sd=abs(gN.x)>abs(gN.z)?vec2(vW.z,vW.y)*.25:vec2(vW.x,vW.y)*.25; float sk=smoothstep(.75,.5,gN.y); vec2 uv1=i1==6&&sk>.5?sd:gu, uv2=i2==6&&sk>.5?sd:gu;
      float wb=0.; if(uCave<.5&&abs(vW.x)<42.&&vW.z>-33.&&vW.z<39.&&(abs(vW.x)<1.6||abs(vW.z)<1.5)){ wb=(vt(vW.xz*.9)-.5)*.5; if(abs(vW.x+wb)<1.25||abs(vW.z+wb)<1.15) LT[4]=22.; } vec2 gx=dFdx(uv2),gy=dFdy(uv2); vec4 A1=texture(uA,vec3(uv1,LT[i1])),N1=texture(uN,vec3(uv1,LT[i1])); A1.rgb=mix(A1.rgb,textureLod(uA,vec3(uv1,LT[i1]),7.).rgb,.50);
      /* most ground is one thing only: the second layer is read where two meet */
      float bl=1.; vec3 al=A1.rgb*A1.rgb*(i1==4?mix(.40,.62,uDay):1.); vec4 nr=N1; if(m2>.01&&m1-m2+A1.a*.45<.63){ vec4 A2=textureGrad(uA,vec3(uv2,LT[i2]),gx,gy); bl=smoothstep(-.18,.18,(m1+A1.a*.45)-(m2+A2.a*.45)); if(bl<1.){ A2.rgb=mix(A2.rgb,textureLod(uA,vec3(uv2,LT[i2]),7.).rgb,.50); nr=mix(textureGrad(uN,vec3(uv2,LT[i2]),gx,gy),N1,bl); al=mix(A2.rgb*A2.rgb*(i2==4?mix(.40,.62,uDay):1.),al,bl); } } nr.a=mix(nr.a,.86,.55); float cd=distance(vW,uCamP);
      float mac=vt(vW.xz*.11),mic=vt(vW.xz*.6+9.); al*=.66+.56*mac+.22*mic; if(uDay>0.&&i1==0) al*=mix(vec3(1.),vec3(1.62,1.46,1.05),smoothstep(15.,36.,cd)*uDay*bl); if(uDay>0.&&i1!=4){ float hue=vt(vW.xz*.045+20.); al*=mix(vec3(1.),mix(vec3(.80,1.0,1.10),vec3(1.22,1.04,.78),hue),uDay*.75*bl); } float pv=i1==4?bl:i2==4?1.-bl:0.; if(pv>0.){ float lit=smoothstep(.60,.78,vt(vW.xz*.45+40.)*.6+vt(vW.xz*3.1)*.4); al=mix(al,vec3(.10,.115,.05),pv*lit*.45); } float rk=(i1==6?bl:i2==6?1.-bl:0.); al=mix(al,al*vec3(.54,.53,.56)*(.52+.62*smoothstep(.30,.62,vt(vec2(vW.y*1.7+vt(vW.xz*.22)*3.4,dot(vW.xz,vec2(.21,.17))))))*mix(vec3(.80,.86,1.08),vec3(1.16,1.04,.88),vt(vW.xz*.23+vW.y*.31)),rk);
      if(rk>0.) al=mix(al,vec3(.10,.15,.04)*(.6+mic),rk*smoothstep(.52,.86,gN.y+mic*.3-.1)*(1.-uCave)*.75*smoothstep(.66,.54,cty.r)); al*=cty.rgb*2.;
      if(uCave>.5){ al*=mix(1.,.10,smoothstep(1.7,3.6,vW.y)); } al*=mix(1.,.45,smoothstep(.45,.0,vW.y)*(1.-uCave)); if(uCave<.5&&cd<46.&&gN.y>.9&&vW.y>.4){ float dens=smoothstep(.48,.72,vt(vW.xz*.13+70.)); if(dens>.02) for(int k=0;k<2;k++){ vec2 lp=vW.xz*(k==0?2.3:3.1)+float(k)*17.3,lc=floor(lp),lh=vec2(ign(lc*3.+.5),ign(lc.yx*7.+2.5)); if(lh.x>dens*.62) continue; vec2 lf=fract(lp)-.5-(vec2(ign(lc*5.+1.5),ign(lc*11.+4.5))-.5)*.55; float la=lh.y*6.283; lf=mat2(cos(la),-sin(la),sin(la),cos(la))*lf; float ld=length(lf*vec2(1.,1.9))+abs(lf.y)*.35; float lm=smoothstep(.115,.085,ld); vec3 lc2=lh.y<.34?vec3(.62,.30,.05):lh.y<.62?vec3(.50,.11,.04):vec3(.70,.36,.40); al=mix(al,lc2*(.6+.8*lh.y),lm*.92); } }
      if(pv>0.&&uCave<.5){ vec2 sq=vW.xz-vec2(0.,3.4); float r=length(sq); if(r<7.2){ float an=atan(sq.y,sq.x)/6.28318,rw=vt(vW.xz*.9)*.05,q=r+rw; float edge=smoothstep(.07,.0,abs(q-2.9))+smoothstep(.07,.0,abs(q-4.2))+smoothstep(.07,.0,abs(q-6.9))+smoothstep(.06,.0,abs(q-5.0)); float pet=smoothstep(.1,.0,abs(abs(q-5.95)-.80*abs(sin(an*37.699)))-.05); float band=smoothstep(2.9,3.0,q)*smoothstep(7.0,6.8,q); vec3 mo=mix(vec3(1.10,1.05,.98),vec3(.55,.52,.52),pet); mo=mix(mo,vec3(.42,.62,.78),step(4.2,q)*step(q,5.0)*step(.5,fract(an*36.))); mo*=1.-.62*clamp(edge,0.,1.); al=mix(al,al*mo,pv*band*.85); } } al*=.86+.28*vt(vW.xz*46.); diffuseColor.rgb=al*nr.a*1.15;`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(nr.b,.35,smoothstep(.45,.05,vW.y)*(1.-uCave));')
        .replace('#include <normal_fragment_maps>', `{ vec2 nx=nr.xy*2.-1.; vec3 wn=inverseTransformDirection(normal,viewMatrix); vec3 T=normalize(vec3(1.,0.,0.)-wn*wn.x),Bt=cross(wn,T)*-1.; wn=normalize(wn+T*nx.x*.58+Bt*-nx.y*-.58); normal=normalize((viewMatrix*vec4(wn,0.)).xyz); }`);
    } else if (!leaf) {
      f = f.replace('#include <color_fragment>', /* glsl */`#include <color_fragment>
      float ly=floor(vAux.x+.5),room=step(.6,uCave)*step(uCave,.8); vec2 mu=vM*(ly>13.5?1.:mix(.25,.62,room)); vec4 A1=texture(uA,vec3(mu,ly)),nr=texture(uN,vec3(mu,ly)); vec3 al=A1.rgb*A1.rgb; al*=.88+.24*vt(vM*(ly>10.5?70.:42.)); if(room>.5&&ly==7.) al*=.80+.26*vt(vec2(vM.x*7.,vM.y*210.))+.18*vt(vec2(vM.x*19.,vM.y*520.)+40.); if(ly>13.5&&ly<19.5){ float mw=max(.05,fwidth(A1.a)*.8),mt=smoothstep(.55-mw,.55+mw,A1.a); diffuseColor.rgb=mix(diffuseColor.rgb,mix(diffuseColor.rgb*1.7,vec3(.92,.74,.44),.62),mt); } diffuseColor.rgb*=al*(ly==6.?1.25:1.35)*nr.a*vAux.w; if(uDay>0.&&vAux.y>.75&&vAux.y<.85){ /* shrine water glows at night; by day it is only water */ float lm=dot(diffuseColor.rgb,vec3(.3,.5,.2)); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.08,.42,.42)*(.5+lm),uDay*.8); } float wA=vAux.w;` + (mode === 'solid' ? `if(vAux.z>20.5){ vec2 k=vM*1.1+300.; float a1=vt(k*.9)*.5+vt(k*2.3)*.3+vt(k*6.1)*.2, side=step(30.,vM.y+vM.x*.0)*step(30.,vM.y); vec2 pc=floor(vM*(side>.5?9.:3.4)),pf=fract(vM*(side>.5?9.:3.4))-.5; float ph=h1(pc+17.), pr=mix(.06,.34,fract(ph*7.3)); float pore=step(side>.5?.35:.62,ph)*smoothstep(pr,pr*.45,length(pf-(h2(pc)-.5)*.5)); vec3 base=diffuseColor.rgb; float lace=smoothstep(.52,.70,a1)*.75+smoothstep(.60,.74,vt(k*4.4))*.3; if(side<.5) base=mix(base*1.12,base*vec3(.52,.36,.22),lace); base*=.86+.28*vt(vM*17.+90.); base*=1.-pore*(side>.5?.42:.55); diffuseColor.rgb=base; cakeH=-pore*.6+a1*.35+vt(vM*13.)*.14; }` : ''))
        .replace('#include <roughnessmap_fragment>', mode === 'solid' ? 'float roughnessFactor=nr.b; float wetK=step(19.5,vAux.z)*step(vAux.z,20.5); roughnessFactor=mix(roughnessFactor,.14,wetK);' : 'float roughnessFactor=nr.b;')
        .replace('#include <normal_fragment_maps>', /* glsl */`{ vec3 dp1=dFdx(-vViewPosition),dp2=dFdy(-vViewPosition); vec2 d1=dFdx(vM),d2=dFdy(vM); vec3 p2=cross(dp2,normal),p1=cross(normal,dp1); vec3 T=p2*d1.x+p1*d2.x,Bt=p2*d1.y+p1*d2.y; float iv=max(dot(T,T),dot(Bt,Bt)); if(iv>0.){ iv=inversesqrt(iv); vec2 nx=nr.xy*2.-1.; normal=normalize(normal+(T*nx.x+Bt*nx.y)*iv*${mode === 'crowd' ? '.5' : '1.1'}); } }
        ${mode === 'solid' ? `if(vAux.z>20.5){ vec3 px=dFdx(-vViewPosition),py=dFdy(-vViewPosition),r1=cross(py,normal),r2=cross(normal,px); float dt=dot(px,r1); vec3 gr=sign(dt)*(dFdx(cakeH)*r1+dFdy(cakeH)*r2); normal=normalize(abs(dt)*normal-gr*.0016); } if(ly==6.){ vec3 wn=inverseTransformDirection(normal,viewMatrix); float ms=smoothstep(.45,.85,wn.y+vt(vW.xz*2.)*.4-.25)*(1.-uCave); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.11,.16,.045)*(.6+.7*A1.a),ms*.8*smoothstep(2.4,1.5,vColor.r/max(vColor.b,.02))); }` : ''}`);
    } else {
      f = f.replace('#include <normal_fragment_begin>', 'vec3 normal=normalize(vNormal); vec3 nonPerturbedNormal=normal; float faceDirection=1.;')
        .replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb*=vAux.w;');
    }
    f = f.replace('#include <lights_fragment_end>', /* glsl */`#include <lights_fragment_end>
      { ${DEFAULT_N} vec3 wV=normalize(cameraPosition-vW); ${leaf ? 'vec3 e=vE;' : 'vec3 sp; vec3 e=lanterns(vW,wN,wV,roughnessFactor,sp);'} reflectedLight.indirectDiffuse+=e*diffuseColor.rgb${leaf ? '*1.75' : ''}; ${leaf ? '' : `reflectedLight.indirectSpecular+=sp*${mode === 'ground' ? '(.55+1.5*uWet)' : '.55'};${mode === 'ground' ? ' if(uDay>0.&&uWet>.01) reflectedLight.indirectSpecular+=uAmb*vec3(.9,1.,1.12)*uDay*uWet*(1.-smoothstep(.05,.45,roughnessFactor))*(.16+1.1*pow(1.-max(dot(wN,wV),0.),2.));' : ''}`}
        float nv0=max(dot(wN,wV),0.); ${mode === 'solid' ? `if(vAux.z>19.5&&vAux.z<20.5){ vec3 rf=reflect(-wV,wN); float fr=.045+.75*pow(1.-nv0,4.); float bx=smoothstep(.55,.62,rf.y)*smoothstep(.06,.02,abs(fract(rf.x*1.6+.5)-.5)-.24)*smoothstep(.06,.02,abs(fract(rf.z*1.6)-.5)-.30); vec3 env=mix(vec3(.030,.045,.050),vec3(.16,.085,.035),smoothstep(-.2,.7,rf.y))+e*.25+vec3(1.5,.98,.52)*bx; reflectedLight.indirectSpecular+=env*fr; }` : ''} float rim=pow(1.-nv0,3.); ${mode === 'crowd' ? 'reflectedLight.indirectDiffuse+=e*(diffuseColor.rgb*.75+.05)*pow(1.-nv0,2.2)*.95;' : ''} reflectedLight.indirectDiffuse+=diffuseColor.rgb*uAmb*(1.+rim*${mode === 'crowd' ? '4.' : '1.2'})${leaf ? '*mix(2.7,3.4,uDay)+diffuseColor.rgb*vec3(.085,.058,.042)*(1.-uCave)*(1.-uDay)' : ''}; }`)
      .replace('#include <opaque_fragment>', `if(uEer.w>.002){ float ek=eer(vW.xz)*smoothstep(.9,4.2,distance(vW.xz,uHero.xz)); float eg=dot(outgoingLight,vec3(.32,.50,.18)); outgoingLight=mix(outgoingLight,vec3(eg)*vec3(.80,.97,1.08),ek*.85)*(1.-.45*ek); }
#include <opaque_fragment>`)
      .replace('#include <emissivemap_fragment>', mode === 'ground' || leaf ? '' : /* glsl */`{ float g=vAux.y; if(g>0.){ float nv=max(dot(normalize(vNormal),normalize(vViewPosition)),0.); vec3 c=vColor.rgb; float fl=.94+.03*sin(uTime*5.+vW.x*3.1+vW.z*2.3)+.06*sin(uTime*.85+vW.x*.21+vW.z*.17); ${mode === 'solid' ? 'if(vAux.z>9.5&&vAux.z<11.1){ fl*=windowShade(vM,vAux.z-10.); if(uDay>0.) diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.50,.47,.41)*(.75+.35*vt(vM*3.)),uDay*.85); }' : ''} fl*=mix(.05,1.,lampOn(vW.xz)); if(uEer.w>.002){ float ee=eer(vW.xz); fl*=1.-ee*(.55+.35*step(.35,fract(sin(floor(uTime*11.)*7.3+floor(vW.x*.4)*3.1)*43.7))); } totalEmissiveRadiance+=c*g*.34*mix(.42,1.,nv)*fl*mix(vec3(1.),vec3(1.15,.66,.34),1.-nv); } }`);
    f = f.replace('#include <lights_physical_fragment>', /* glsl */`{ vec3 sN=inverseTransformDirection(normal,viewMatrix); float open=step(uCave,.5); float gl=${mode === 'ground' ? '0.' : 'vAux.y'};
      ${mode === 'crowd' ? 'diffuseColor.rgb*=1.-.18*uWet*open;' : `float wt=uWet*open*step(gl,.01); ${mode === 'ground' ? `if(wt>.003){ float pd=wt*smoothstep(.52,.62,vt(vW.xz*.42)*.75+vt(vW.xz*1.7)*.25)*smoothstep(.93,.985,sN.y)*(i1<2?.30:1.); diffuseColor.rgb*=mix(1.,mix(.55,.74,uDay),wt)*mix(1.,mix(.45,.70,uDay),pd); roughnessFactor=mix(mix(roughnessFactor,.26,wt*.85),.04,pd); normal=normalize(mix(normal,(viewMatrix*vec4(0.,1.,0.,0.)).xyz,pd*.94)); }` : `diffuseColor.rgb*=mix(1.,.72,wt); roughnessFactor=mix(roughnessFactor,.30,wt*max(sN.y,0.)*.8);`}
      float sn=uSnow*open*step(gl,.01); if(sn>.003){ float up=sN.y+(vt(vW.xz*1.5)-.5)*.35+(vt(vW.xz*7.)-.5)*.2; float c=smoothstep(1.05-sn*.62,1.18-sn*.55,up+.12)*smoothstep(.02,.30,sn); c*=${leaf ? '.72*smoothstep(.35,.9,vAux.w)' : mode === 'ground' ? 'smoothstep(.3,.6,vW.y)*.96' : '.96'}; diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(.47,.55,.66),vec3(.40,.455,.53)*(.86+.20*vt(vW.xz*.8)+.10*vt(vW.xz*9.)),uDay),c); roughnessFactor=mix(roughnessFactor,.85,c); }`} }
      #include <lights_physical_fragment>`);
    f = f.replace('uSnow*open', `max(uSnow,${mode === 'ground' ? 'cty.a' : '(1.-uCave)*step(479.,uSize)*texture2D(uLand,mapUV(vW.xz)).a'}*.96)*open`); /* the white mountains keep their snow */
    s.fragmentShader = f;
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
    [U.uA.value, U.uN.value] = buildLayers(r, Q.tex); leafMap = leafAtlas(); this.leafMap = leafMap; U.uNz.value = noiseTex();
    this.cam = new THREE.PerspectiveCamera(30, 1, .5, 230); this.rcam = new THREE.PerspectiveCamera();
    const P = this.P = {};
    P.aux = pass(/* glsl */`precision highp float; varying vec2 vUv; uniform sampler2D tD; uniform mat4 uIVP,uVP; uniform vec3 uC; uniform sampler2D uLFA,uHgt; uniform float uSize,uTime,uCave,uHaze,uLow,uLit; uniform vec3 uMist; uniform vec4 uEer; uniform vec2 uR; uniform sampler2D uNz; ${VT} ${EER}
      float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
      vec3 wp(vec2 u){ vec4 p=uIVP*vec4(vec3(u,texture2D(tD,u).r)*2.-1.,1.); return p.xyz/p.w; }
      void main(){ vec3 p=wp(vUv); vec2 e=1./uR; vec3 px=wp(vUv+vec2(e.x,0.)),mx=wp(vUv-vec2(e.x,0.)),py=wp(vUv+vec2(0.,e.y)),my=wp(vUv-vec2(0.,e.y));
        vec3 dx=length(px-p)<length(p-mx)?px-p:p-mx, dy=length(py-p)<length(p-my)?py-p:p-my; vec3 N=normalize(cross(dx,dy)); float j=ign(gl_FragCoord.xy),occ=0.;
        for(int i=0;i<${Q.ao};i++){ float t=(float(i)+j)/${Q.ao}.; float a=float(i)*2.399+j*6.283; float z=1.-t*.85; vec3 d=vec3(cos(a)*sqrt(1.-z*z),sin(a)*sqrt(1.-z*z),z); vec3 T=normalize(abs(N.y)<.9?cross(N,vec3(0,1,0)):cross(N,vec3(1,0,0))),B=cross(N,T);
          vec3 s=p+N*.05+(T*d.x+B*d.y+N*d.z)*(.15+1.15*t*t); vec4 c=uVP*vec4(s,1.); vec2 u=c.xy/c.w*.5+.5; vec3 q=wp(u); float ds=length(s-uC),dq=length(q-uC); occ+=step(dq,ds-.04)*smoothstep(2.2,.4,ds-dq); }
        float ao=1.-occ/${Q.ao}.*1.05; ao=clamp(ao,0.,1.);
        vec3 rd=p-uC; float len=length(rd); rd/=len; len=min(len,75.); float top=uCave>.5?4.:9.; float t0=rd.y<0.?max(0.,(top-uC.y)/rd.y):0.; float sl=max(0.,len-t0)/float(${Q.vol}); vec3 sc=vec3(0.);
        if(uLit>0.) for(int i=0;i<${Q.vol};i++){ vec3 q=uC+rd*(t0+sl*(float(i)+j)); vec2 m=q.xz/uSize+.5; float gy=max(0.,texture2D(uHgt,m).r); float hy=q.y-gy; float den=exp(-max(0.,hy-1.2)*.42)*(.45+.9*vt(q.xz*.22+vec2(uTime*.12,uTime*.05)+q.y*.2)); sc+=min(texture2D(uLFA,m).rgb,vec3(1.8))*den*sl; }
        sc*=uLit*${'(uCave>.5?(uCave<.6?.0125:uCave<.9?.010:.034):.0105*uHaze)'};
        /* mist lying on the ground in slow patches */
        float ee=uEer.w>.002?eer(p.xz):0.,lo=uLow*(1.-ee*.5)+ee*.62; if(lo>.01&&length(p-uC)<130.){ vec2 g=p.xz*.085+vec2(uTime*.022,uTime*.013); float gy=max(0.,texture2D(uHgt,p.xz/uSize+.5).r),pa=vt(g)*.62+vt(g*2.7-uTime*.03)*.38; float thick=smoothstep(1.5+ee*1.2,0.,p.y-gy)*smoothstep(1.9,.4,gy)*smoothstep(.40-ee*.35,.78,pa); sc+=uMist*thick*lo*(1.-.4*abs(rd.y)); }
        gl_FragColor=vec4(sc,ao); }`,
      { tD: { value: null }, uIVP: { value: new THREE.Matrix4() }, uVP: { value: new THREE.Matrix4() }, uC: U.uCamP, uLFA: U.uLFA, uHgt: U.uHgt, uSize: U.uSize, uTime: U.uTime, uCave: U.uCave, uHaze: U.uHaze, uLit: U.uLit, uLow: { value: 0 }, uMist: { value: new THREE.Color(.05, .07, .08) }, uEer: U.uEer, uNz: U.uNz, uR: { value: new THREE.Vector2() } });
    P.blur = pass(/* glsl */`precision highp float; varying vec2 vUv; uniform sampler2D tA; uniform vec2 uR; void main(){ vec4 s=vec4(0.); for(int y=-2;y<=2;y++)for(int x=-2;x<=2;x++) s+=texture2D(tA,vUv+vec2(x,y)/uR); gl_FragColor=s/25.; }`, { tA: { value: null }, uR: { value: new THREE.Vector2() } });
    P.comp = pass(/* glsl */`precision highp float; varying vec2 vUv; uniform sampler2D tC,tX,tD; uniform mat4 uIVP; uniform vec3 uC,uFog; uniform vec2 uFogR; uniform float uDay; void main(){ vec3 c=texture2D(tC,vUv).rgb; vec4 x=texture2D(tX,vUv); float zb=texture2D(tD,vUv).r; vec4 p=uIVP*vec4(vec3(vUv,zb)*2.-1.,1.); float d=length(p.xyz/p.w-uC); float sky=step(.999995,zb);
        float lum=dot(c,vec3(.3,.5,.2)); c*=mix(mix(mix(vec3(.26,.24,.30),vec3(.30,.36,.46),uDay),vec3(1.),max(x.a,sky)),vec3(1.),smoothstep(1.2,3.5,lum)); c=mix(c,uFog,smoothstep(uFogR.x,uFogR.y,d)*(1.-sky)*mix(.97,.90,uDay)); gl_FragColor=vec4(min(c+x.rgb,vec3(40.)),sky>.5?-1.:d); }`,
      { uDay: U.uDay, tC: { value: null }, tX: { value: null }, tD: { value: null }, uIVP: P.aux.uniforms.uIVP, uC: U.uCamP, uFog: { value: new THREE.Color() }, uFogR: { value: new THREE.Vector2(60, 150) } });
    P.down = pass(/* glsl */`precision highp float; varying vec2 vUv; uniform sampler2D tA; uniform vec2 uR; uniform float uK,uDay; vec3 s(vec2 o){ return min(texture2D(tA,vUv+o/uR).rgb,vec3(24.)); }
      void main(){ vec3 c=s(vec2(0))*.125+(s(vec2(-1,-1))+s(vec2(1,-1))+s(vec2(-1,1))+s(vec2(1,1)))*.125+(s(vec2(-2,0))+s(vec2(2,0))+s(vec2(0,-2))+s(vec2(0,2)))*.0625+(s(vec2(-2,-2))+s(vec2(2,-2))+s(vec2(-2,2))+s(vec2(2,2)))*.03125; if(uK>0.){ float l=max(c.r,max(c.g,c.b)); c*=smoothstep(mix(.75,1.5,uDay),mix(2.8,6.,uDay),l); } gl_FragColor=vec4(c,1.); }`, { uDay: U.uDay, tA: { value: null }, uR: { value: new THREE.Vector2() }, uK: { value: 0 } });
    P.up = pass(/* glsl */`precision highp float; varying vec2 vUv; uniform sampler2D tA; uniform vec2 uR; uniform float uK; void main(){ vec3 c=vec3(0.); for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ float w=(2.-abs(float(x)))*(2.-abs(float(y))); c+=texture2D(tA,vUv+vec2(x,y)/uR).rgb*w; } gl_FragColor=vec4(c/16.*uK,1.); }`, { tA: { value: null }, uR: { value: new THREE.Vector2() }, uK: { value: 1 } }, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation, transparent: true });
    P.final = pass(/* glsl */`precision highp float; varying vec2 vUv; uniform sampler2D tC,tB; uniform vec2 uR; uniform float uDof,uNear,uTilt,uF,uTime,uSat,uHurt,uN,uDay; uniform vec3 uLift,uShade,uGlow; uniform vec4 uVig;
      float h(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
      vec3 aces(vec3 x){ x=mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777)*x; vec3 a=x*(x+.0245786)-.000090537,b=x*(.983729*x+.432951)+.238081; return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*(a/b),0.,1.); }
      float coc(float d){ if(d<0.) return 0.; float k=(d-uF)/uF; return clamp((k>0.?k*uDof:-k*uNear)-.12,0.,1.); }
      void main(){ vec4 c0=texture2D(tC,vUv); float cc=clamp(coc(c0.a)+smoothstep(.30,.56,abs(vUv.y-.5))*uTilt,0.,1.); vec3 s=c0.rgb; float w=1.; float mr=uR.y*.0085, r0=h(gl_FragCoord.xy)*6.283;
        if(cc>=.004) for(int i=0;i<${Q.dof};i++){ if(float(i)>=uN) break; float t=sqrt((float(i)+.5)/uN), a=float(i)*2.39996+r0*.35; vec2 o=vec2(cos(a),sin(a))*t*mr; vec4 q=texture2D(tC,vUv+o/uR*max(cc,.0)); float k=smoothstep(0.,.35,max(coc(q.a),cc*.6)*(q.a<c0.a?1.:cc*1.2))*(1.+min(dot(q.rgb,vec3(.33)),6.)*.5); s+=q.rgb*k*step(.004,cc); w+=k*step(.004,cc); } s/=w;
        { vec2 px=1./uR; vec3 a1=texture2D(tC,vUv+vec2(px.x,0.)).rgb,a2=texture2D(tC,vUv-vec2(px.x,0.)).rgb,a3=texture2D(tC,vUv+vec2(0.,px.y)).rgb,a4=texture2D(tC,vUv-vec2(0.,px.y)).rgb; vec3 lo=min(c0.rgb,min(min(a1,a2),min(a3,a4))),hi=max(c0.rgb,max(max(a1,a2),max(a3,a4))); vec3 d=c0.rgb-(a1+a2+a3+a4)*.25; float ed=1./(1.+4.*dot(hi-lo,vec3(.33))/(dot(hi,vec3(.33))+.05)); s=clamp(s+d*1.5*ed*(1.-smoothstep(0.,.25,cc)),lo*.8,hi*1.2+step(.02,cc)*50.); } s+=texture2D(tB,vUv).rgb; vec2 v=vUv-.5; s*=1.-dot(v,v)*(mix(1.15,.62,uDay)+uVig.x*1.7); s=aces(s*1.5); s=pow(s,vec3(1./2.2)); float l=dot(s,vec3(.299,.587,.114)); s=mix(vec3(l),s,uSat*(1.-uVig.y)); s=mix(s,s*s*(3.-2.*s),.22);
        { vec3 lf=uLift*(1.-.72*uDay); s=s*(1.-lf)+lf; } s*=mix(uShade,uGlow,smoothstep(.04,.50,l)); s=mix(s,vec3(.75,.05,.03),uHurt*smoothstep(.1,.5,dot(v,v)*1.6)); s+=(h(gl_FragCoord.xy+fract(uTime)*97.)-.5)*.018; gl_FragColor=vec4(s,1.); }`,
      { uDay: U.uDay, tC: { value: null }, tB: { value: null }, uR: { value: new THREE.Vector2() }, uDof: { value: .13 }, uNear: { value: 2.2 }, uTilt: { value: .35 }, uF: { value: 30 }, uTime: U.uTime, uSat: { value: 1.22 }, uHurt: { value: 0 }, uN: { value: Q.dof }, uLift: { value: new THREE.Color(.030, .040, .046) }, uShade: { value: new THREE.Vector3(.72, 1.02, 1.03) }, uGlow: { value: new THREE.Vector3(1.09, .99, .82) }, uVig: { value: new THREE.Vector4() } });
    this.pr = 1;
  }
  /* Shadows. Things that stand still are drawn into a picture of their own, only when the square around the player moves on. Every other frame
     that picture is copied and whoever walks about is drawn on top. Depth is compared by the graphics chip, so each surface needs four reads, not sixteen. */
  slim() {
    const r = this.r, m = r.shadowMap, was = m.render, clear = r.clear, target = n => { const d = new THREE.DepthTexture(n, n, THREE.UnsignedIntType); d.compareFunction = THREE.LessEqualCompare; d.minFilter = d.magFilter = THREE.LinearFilter; return new THREE.WebGLRenderTarget(n, n, { depthTexture: d, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); };
    const kept = target(Q.shadow), live = target(Q.shadow), gl = r.getContext(); let ready = false;
    const copy = () => { const fb = t => r.properties.get(t).__webglFramebuffer; r.state.bindFramebuffer(gl.READ_FRAMEBUFFER, fb(kept)); gl.blitFramebuffer(0, 0, Q.shadow, Q.shadow, 0, 0, Q.shadow, Q.shadow, gl.DEPTH_BUFFER_BIT, gl.NEAREST); r.state.bindFramebuffer(gl.READ_FRAMEBUFFER, null); };
    m.render = (lights, scene, cam) => {
      if (this.lean) return; const on = m.needsUpdate, sh = lights[0]?.shadow, L = this.lod; if (!sh) { m.needsUpdate = false; return; }
      if (!L?.refill) { if (!sh.map) { sh.map = target(sh.mapSize.x); sh.camera.updateProjectionMatrix(); } U.uShR.value = 1 / sh.mapSize.x; U.uSh.value = sh.map.depthTexture; if (!on) return; L?.light(); was.call(m, lights, scene, cam); L?.back(); return; }
      U.uShR.value = 1 / Q.shadow; U.uSh.value = live.depthTexture; if (!sh.map) { sh.map = live; sh.camera.updateProjectionMatrix(); } if (!on && (ready || !L.stale)) return; /* what stands still waits for the next shadow frame, so that it never falls together with the mirror */
      if (L.stale || !ready) { L.refill(); sh.map = kept; m.needsUpdate = true; was.call(m, lights, L.shade, cam); ready = true; }
      sh.map = live; m.needsUpdate = true; r.clear = copy; L.light(); was.call(m, lights, scene, cam); L.back(); r.clear = clear;
    };
  }
  level(l) { this.lv = l; this.P.final.uniforms.uN.value = Math.max(3, Math.round(Q.dof * l.dof)); }
  /* build the shaders before they are needed, so that nothing stalls mid-walk */
  warm(scene, lod) {
    const r = this.r, was = []; scene.traverse(o => { if (!o.isMesh || o.isPoints) return; was.push([o, o.frustumCulled, o.visible, o.count, o.material]); if (o.geometry.attributes.position?.count) o.frustumCulled = false; o.visible = true; if (o.isInstancedMesh) { o.count = Math.min(1, o.instanceMatrix.count); o.userData.crowd?.copies(); } });
    this.cam.layers.enable(1); this.cam.layers.enable(2);
    this.main.viewport.set(0, 0, 8, 8); r.setRenderTarget(this.main); r.compile(scene, this.cam); /* a stamp-sized picture is enough, and all shaders are started together, so that they are worked on side by side */
    const l0 = this.lod; this.lod = lod; if (lod) lod.stale = true;
    const ones = lod?.one || [], grass = lod?.grass || []; for (let k = 0; k < (lod ? 3 : 1); k++) { for (const e of ones) { e.o.geometry = e.l[k]; if (e.plain) e.o.material = k ? e.plain : e.mat; } for (const e of grass) e.o.geometry = e.l[k]; r.shadowMap.needsUpdate = true; r.setRenderTarget(this.main); r.render(scene, this.cam); }
    this.main.viewport.set(0, 0, this.W, this.H);
    for (const e of ones) e.o.geometry = e.l[0]; this.cam.layers.disable(2); this.lod = l0; for (const [o, f, v, n, m] of was) { o.frustumCulled = f; o.visible = v; if (o.isInstancedMesh) o.count = n; o.material = m; } r.setRenderTarget(null); this.fresh = true;
  }
  resize(w, h, pr) {
    this.r.setPixelRatio(1); const W = Math.max(2, Math.round(w * pr)), H = Math.max(2, Math.round(h * pr)); this.r.setSize(W, H, false); this.W = W; this.H = H; this.pr = pr;
    [this.main, this.aux, this.aux2, this.cmp, this.refl, ...(this.bl || [])].forEach(t => { t?.depthTexture?.dispose(); t?.dispose(); });
    const o = { type: THREE.HalfFloatType, depthBuffer: false };
    this.main = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: Math.min(Q.msaa, this.lv && this.lv.mp < 1.3 ? 2 : 4), depthTexture: new THREE.DepthTexture(W, H, THREE.UnsignedIntType) });
    const w2 = Math.ceil(W / 2), h2 = Math.ceil(H / 2); this.aux = new THREE.WebGLRenderTarget(w2, h2, o); this.aux2 = new THREE.WebGLRenderTarget(w2, h2, o); this.cmp = new THREE.WebGLRenderTarget(W, H, o);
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
    const r = this.r, P = this.P, c = this.cam; r.info.reset(); const f = this.frame = (this.frame || 0) + 1, all = this.fresh !== false; this.fresh = false; const ev = this.lv?.every || 2; r.shadowMap.needsUpdate = all || f % ev === 1; c.updateMatrixWorld(); U.uCamP.value.copy(c.position);
    if (fx.water && (all || f % ev === ev - 1 - (ev === 2 ? 1 : 0) || !this.wet)) { const sh = r.shadowMap.needsUpdate; this.reflect(scene, fx.water); r.shadowMap.needsUpdate = sh; } this.wet = !!fx.water;
    c.layers.enable(1); r.setRenderTarget(this.main); r.render(scene, c);
    const vp = P.aux.uniforms.uVP.value.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse); P.aux.uniforms.uIVP.value.copy(vp).invert();
    P.aux.uniforms.tD.value = P.comp.uniforms.tD.value = this.main.depthTexture; P.aux.uniforms.uR.value.set(this.W, this.H); this.fs(P.aux, this.aux);
    P.blur.uniforms.tA.value = this.aux.texture; P.blur.uniforms.uR.value.set(this.aux.width, this.aux.height); this.fs(P.blur, this.aux2);
    P.comp.uniforms.tC.value = this.main.texture; P.comp.uniforms.tX.value = this.aux2.texture; P.comp.uniforms.uFog.value.copy(fx.fog); P.comp.uniforms.uFogR.value.set(...fx.range); this.fs(P.comp, this.cmp);
    let src = this.cmp; this.bl.forEach((t, i) => { P.down.uniforms.tA.value = src.texture; P.down.uniforms.uR.value.set(src.width, src.height); P.down.uniforms.uK.value = i ? 0 : 1; this.fs(P.down, t); src = t; });
    r.autoClear = false; for (let i = this.bl.length - 1; i > 0; i--) { P.up.uniforms.tA.value = this.bl[i].texture; P.up.uniforms.uR.value.set(this.bl[i].width, this.bl[i].height); P.up.uniforms.uK.value = .74; this.fs(P.up, this.bl[i - 1]); } r.autoClear = true;
    const F = P.final.uniforms; F.tC.value = this.cmp.texture; F.tB.value = this.bl[0].texture; F.uR.value.set(this.W, this.H); F.uF.value = focus; this.bloomScale ??= 1; this.fs(P.final, null);
  }
  /* Studio shot of a model for the build menu. */
  thumb(parts, size = 160, face = false, yaw = 0) { const tall = face === 'full'; if (tall) face = false;
    const folk = parts[0][0].userData.rig; if (folk) parts = parts.map(([g, m]) => [portrait(g), m]);
    const sc = this.ts ??= (() => { const q = new THREE.Scene(), k = new THREE.DirectionalLight(0xffe2b8, 3.4), f = new THREE.DirectionalLight(0x86b8d8, 1.3); k.position.set(-3, 5, 4); f.position.set(4, 2, -2); q.add(k, f, new THREE.HemisphereLight(0xcfe0ea, 0x6a5440, 1.7)); return q; })(), g = new THREE.Group(), bb = new THREE.Box3();
    parts.forEach(([geo, mat]) => { const m = new THREE.Mesh(geo, mat); geo.computeBoundingBox(); bb.union(geo.boundingBox); g.add(m); }); bb.min.y = Math.max(bb.min.y, -.2);
    if (folk) { bb.min.set(-.42, 0, -.4); bb.max.set(.42, Math.min(bb.max.y, 1.9), .4); } const c = bb.getCenter(new THREE.Vector3()), r = folk && face ? .30 : bb.getSize(new THREE.Vector3()).length() * (face ? .30 : tall ? .47 : .43), at = new THREE.Vector3(-900, 40, 900); g.position.copy(at).sub(c); sc.add(g);
    if (yaw) { g.position.sub(at); g.position.applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw).add(at); g.rotation.y = yaw; } if (face) { g.position.y = at.y - (folk ? 1.36 : 1.24); g.rotation.y = -.25; } const cam = new THREE.OrthographicCamera(-r, r, r, -r, .1, 80); cam.layers.enable(1); cam.position.copy(at).add(new THREE.Vector3(...(face ? [0, .12, 1] : tall ? [-.18, .16, 1] : [.5, .62, 1])).normalize().multiplyScalar(30)); cam.lookAt(at);
    const S2 = size * 2, rt = this.trt ??= new THREE.WebGLRenderTarget(S2, S2, { samples: 4 }), px = (rt.setSize(S2, S2), new Uint8Array(S2 * S2 * 4)), cut = U.uCut.value, cp = U.uCamP.value.clone(), am = U.uAmb.value.clone(), cv = U.uCave.value, dy = U.uDay.value, li = U.uLit.value, cc = this.r.getClearColor(new THREE.Color()), ca = this.r.getClearAlpha();
    U.uDay.value = 0; U.uLit.value = 1; U.uCut.value = 0; U.uCave.value = 0; U.uAmb.value.setScalar(.25); this.r.setClearColor(0, 0); this.r.setRenderTarget(rt); this.r.clear(); this.r.render(sc, cam); this.r.readRenderTargetPixels(rt, 0, 0, S2, S2, px); this.r.setRenderTarget(null); this.r.setClearColor(cc, ca); U.uCut.value = cut; U.uAmb.value.copy(am); U.uCave.value = cv; U.uDay.value = dy; U.uLit.value = li; U.uCamP.value.copy(cp); sc.remove(g);
    const big = document.createElement('canvas'), out = document.createElement('canvas'); big.width = big.height = S2; out.width = out.height = size; const x = big.getContext('2d'), im = x.createImageData(S2, S2); for (let j = 0; j < S2; j++) for (let i = 0; i < S2; i++) { const a = ((S2 - 1 - j) * S2 + i) * 4, b = (j * S2 + i) * 4; for (let k = 0; k < 3; k++) im.data[b + k] = Math.pow(px[a + k] / 255, 1 / 2.2) * 255; im.data[b + 3] = px[a + 3] > 40 ? 255 : 0; } x.putImageData(im, 0, 0); out.getContext('2d').drawImage(big, 0, 0, size, size); return out;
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

/* Renderer: baked light field for hundreds of shadowed lanterns, moon shadows, planar water reflections,
   ambient occlusion, volumetric haze, bloom, depth of field and film grade. */
import * as THREE from 'three';
import { buildLayers, leafAtlas, noiseTex, NOISE } from './tex.js';

export const Q = Object.assign({ msaa: 4, shadow: 2048, refl: .5, vol: 14, ao: 10, dof: 22, grass: 1, lf: 8, scale: 1, tex: 768 }, self.__lwQ || {});
const v4s = n => Array.from({ length: n }, () => new THREE.Vector4());
export const DYN = 6;
export const U = {
  uTime: { value: 0 }, uA: { value: null }, uN: { value: null }, uLFA: { value: null }, uLFB: { value: null }, uOcc: { value: null }, uHgt: { value: null },
  uSplA: { value: null }, uSplB: { value: null }, uSize: { value: 240 }, uHero: { value: new THREE.Vector3() }, uCamP: { value: new THREE.Vector3() }, uCut: { value: 1 }, uCutR: { value: 1.5 },
  uDynP: { value: v4s(DYN) }, uDynC: { value: v4s(DYN) }, uCave: { value: 0 }, uWet: { value: 0 }, uSnow: { value: 0 }, uWind: { value: 1 }, uRain: { value: 0 }, uHaze: { value: 1 }, uAmb: { value: new THREE.Color(0) }, uNz: { value: null }, uSh: { value: null }, uShR: { value: 1 / Q.shadow },
};

/* value noise read from a small picture: the same look as vn() for one texture read */
const VT = /* glsl */`
float vt(vec2 p){ vec2 i=floor(p),f=p-i; return texture2D(uNz,(i+f*f*(3.-2.*f)+.5)/256.).r; }`;
const COMMON = /* glsl */`
uniform highp sampler2DArray uA, uN; uniform sampler2D uLFA, uLFB, uOcc, uHgt, uSplA, uSplB; uniform float uTime, uSize, uCutR, uCut, uCave, uWet, uSnow; uniform vec3 uHero, uCamP, uAmb;
uniform vec4 uDynP[${DYN}], uDynC[${DYN}]; uniform sampler2D uNz; uniform highp sampler2DShadow uSh; uniform float uShR;
varying vec3 vW; varying vec4 vAux; varying vec2 vM;
${NOISE} ${VT}
/* moon shadow: four soft samples, compared by the graphics chip itself */
float moonShade(vec4 c){ vec3 p=c.xyz/c.w; if(p.x<=0.||p.y<=0.||p.x>=1.||p.y>=1.||p.z>=1.) return 1.; p.z-=.0006; vec2 a=vec2(1.05,.42)*uShR,b=vec2(-a.y,a.x); return .25*(texture(uSh,vec3(p.xy+a,p.z))+texture(uSh,vec3(p.xy-a,p.z))+texture(uSh,vec3(p.xy+b,p.z))+texture(uSh,vec3(p.xy-b,p.z))); }
float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
vec2 mapUV(vec2 xz){ return xz/uSize+.5; }
float occMarch(vec2 a,vec2 b,float j){ float v=1.; for(int i=0;i<9;i++){ float t=(float(i)+j)/9.; v*=1.-.75*texture2D(uOcc,mapUV(mix(a,b,t*.94+.03))).r; } return smoothstep(.02,.75,v); }
vec3 lanterns(vec3 p,vec3 N,vec3 V,float rough,out vec3 spec){
  vec2 q=mapUV(p.xz+N.xz*.5); vec4 B=texture2D(uLFB,q); vec3 E=texture2D(uLFA,q).rgb; E*=1.22; E/=1.+.26*max(E.r,E.g); float gy=texture2D(uHgt,q).r; float w=max(B.w,1e-4);
  float hy=p.y-gy; float up=B.z/w-hy; vec3 Ld=normalize(vec3(B.x/w,up,B.y/w)+vec3(0.,.001,0.)); float fall=1./(1.+.16*max(0.,-up)*max(0.,-up)+.02*up*up);
  float nl=clamp((dot(N,Ld)+.4)/1.4,0.,1.); vec3 d=E*nl*fall; vec3 H=normalize(Ld+V); float sp=pow(max(dot(N,H),0.),mix(120.,6.,rough)); spec=E*fall*sp*mix(1.6,.12,rough);
  float j=ign(gl_FragCoord.xy);
  for(int i=0;i<${DYN};i++){ float R=uDynP[i].w; if(R<=0.)continue; vec3 l=uDynP[i].xyz-p; float r2=dot(l,l); if(r2>R*R)continue; float at=1.-r2/(R*R); at=at*at/(1.+r2*.22); vec3 Li=normalize(l); float n2=clamp((dot(N,Li)+.25)/1.25,0.,1.);
    if(i==0) at*=occMarch(p.xz+N.xz*.3,uDynP[0].xz,j); vec3 c=uDynC[i].rgb*at; d+=c*n2; spec+=c*pow(max(dot(N,normalize(Li+V)),0.),mix(90.,6.,rough))*mix(1.2,.1,rough); }
  return d; }
void nearfade(){ if(uCut>0.){ float n=length(vW-uCamP); if(smoothstep(1.4,3.2,n)<ign(gl_FragCoord.xy)*.98+.01) discard; } }
void cutout(){ nearfade(); vec3 d=uHero-uCamP; float t=dot(vW-uCamP,d)/dot(d,d); if(uCut>0.&&t<.9&&vW.y>uHero.y-.7){ float r=length(vW-uCamP-d*t); float cr=mix(.8,uCutR,smoothstep(1.8,3.2,vW.y-uHero.y))*(1.+.10*sin(atan(vW.y-uHero.y,vW.x-uHero.x)*5.)); if(smoothstep(cr-.09,cr+.09,r)<ign(gl_FragCoord.xy)*.98+.01) discard; } }
`;
/* Characters are posed in the vertex shader. aAnim = walk phase, stride, right arm, flash. aPose = head yaw, head pitch, left arm, mouth.
   Parts: 1,2 feet · 3 left arm · 4 right arm · 5 head · 6 eyes · 7 ears · 8 tail · 9 loose cloth · 10 mouth */
const CROWD_FN = /* glsl */`attribute vec4 aAnim,aPose,aDye;
  vec3 rotX(vec3 p,float a){ float c=cos(a),s=sin(a); return vec3(p.x,p.y*c+p.z*s,p.z*c-p.y*s); }
  vec3 rotY(vec3 p,float a){ float c=cos(a),s=sin(a); return vec3(p.x*c+p.z*s,p.y,p.z*c-p.x*s); }
  float armA(float part){ float sw=sin(aAnim.x)*aAnim.y; return part==3.?-sw*.7+aPose.z:sw*.7+aAnim.z; }
  bool isHead(float p){ return p==5.||p==6.||p==7.||p==10.; }
  vec3 turnN(vec3 n,float part){ if(part==3.||part==4.) return rotX(n,armA(part)); if(isHead(part)) return rotY(rotX(n,aPose.y),aPose.x); return n; }
  void crowdPose(inout vec3 p){ float part=floor(aux.z+.5),sw=sin(aAnim.x)*aAnim.y,seed=instanceMatrix[3].x*.37+instanceMatrix[3].z*.21; float s0=float(gl_InstanceID)*2.17+aDye.r*9.;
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
const DEFAULT_N = 'vec3 wN=inverseTransformDirection(normal,viewMatrix);';

/* light for leaves and grass, worked out at the corners */
const LEAFLIT = /* glsl */`uniform sampler2D uLFA,uLFB,uHgt; uniform float uSize; uniform vec4 uDynP[${DYN}],uDynC[${DYN}]; varying vec3 vE;
  vec3 leafLit(vec3 p,vec3 N){ vec2 q=(p.xz+N.xz*.5)/uSize+.5; vec4 B=texture2D(uLFB,q); vec3 E=texture2D(uLFA,q).rgb*1.22; E/=1.+.26*max(E.r,E.g); float w=max(B.w,1e-4),up=B.z/w-(p.y-texture2D(uHgt,q).r); vec3 Ld=normalize(vec3(B.x/w,up+.001,B.y/w)); vec3 d=E*clamp((dot(N,Ld)+.4)/1.4,0.,1.)/(1.+.16*max(0.,-up)*max(0.,-up)+.02*up*up);
    for(int i=0;i<${DYN};i++){ float R=uDynP[i].w; if(R<=0.)continue; vec3 l=uDynP[i].xyz-p; float r2=dot(l,l); if(r2>R*R)continue; float at=1.-r2/(R*R); at=at*at/(1.+r2*.22); d+=uDynC[i].rgb*at*clamp((dot(N,normalize(l))+.25)/1.25,0.,1.); } return d; }`;
const LIGHTS = THREE.ShaderChunk.lights_fragment_begin.replace(/getShadow\( directionalShadowMap\[ i \][^?]*?vDirectionalShadowCoord\[ i \] \)/, 'moonShade( vDirectionalShadowCoord[ i ] )');
const PLAIN_LIT = THREE.ShaderChunk.lights_physical_pars_fragment.replace('reflectedLight.directSpecular += irradiance * BRDF_GGX( directLight.direction, geometryViewDir, geometryNormal, material );', '');
/* Patches MeshStandardMaterial. mode: solid | leaf | grass | ground | crowd */
export function surf(mode, o = {}) {
  const leaf = mode === 'leaf' || mode === 'grass';
  const m = new THREE.MeshStandardMaterial({ vertexColors: mode !== 'ground', roughness: .9, metalness: 0, side: leaf || o.double ? THREE.DoubleSide : THREE.FrontSide });
  if (mode === 'leaf') { m.map = leafMap; m.alphaTest = .42; m.alphaToCoverage = Q.msaa > 0; }
  m.customProgramCacheKey = () => mode + (o.nocut ? 'n' : '') + (o.still ? 's' : '') + (o.far ? 'f' : '');
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      attribute vec4 aux; uniform float uTime,uWind; uniform vec3 uHero; ${mode === 'crowd' ? CROWD_FN : ''}  varying vec3 vW; varying vec4 vAux; varying vec2 vM; ${leaf ? LEAFLIT : ''}`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${mode === 'crowd' ? 'objectNormal=turnN(objectNormal,floor(aux.z+.5));' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      vAux=${mode === 'ground' ? 'vec4(0.,0.,0.,1.)' : 'aux'}; vM=uv;
      #ifdef USE_INSTANCING
        vec3 io=instanceMatrix[3].xyz;
      #else
        vec3 io=vec3(0.);
      #endif
      ${leaf && !o.still ? `{ float k=aux.z*mix(1.,uWind,.8); float g=sin(uTime*.7+io.x*.09+io.z*.07)*.5+.5; vec2 ph=(io.xz+position.xz)*.8; transformed.x+=k*(sin(uTime*1.7+ph.x)*.06+g*.10); transformed.z+=k*cos(uTime*1.4+ph.y)*.05; transformed.y+=k*sin(uTime*3.1+ph.x*3.)*.015;
        #ifdef USE_INSTANCING
          vec3 wq=(instanceMatrix*vec4(transformed,1.)).xyz; vec2 hd=wq.xz-uHero.xz; float pr=smoothstep(1.15,.2,length(hd))*smoothstep(1.4,.6,wq.y-uHero.y+.4)*min(1.,k*2.5); if(pr>.002) transformed+=(vec3(normalize(hd+.001)*.42,-.30).xzy*pr)*mat3(instanceMatrix)/dot(instanceMatrix[0].xyz,instanceMatrix[0].xyz);
        #endif
        }` : ''}
      ${mode === 'crowd' ? 'crowdPose(transformed); vAux.y+=aAnim.w; if(aux.x>13.5&&aux.x<19.5&&aDye.a>0.) vColor.rgb=mix(vColor.rgb,aDye.rgb*(.7+.3*aux.w),aDye.a);' : ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
      { vec4 wp=vec4(transformed,1.);
      #ifdef USE_INSTANCING
        wp=instanceMatrix*wp;
      #endif
      vW=(modelMatrix*wp).xyz; ${leaf ? 'vE=leafLit(vW,inverseTransformDirection(transformedNormal,viewMatrix));' : ''} }`);
    let f = s.fragmentShader.replace('#include <common>', '#include <common>\n' + COMMON + (mode === 'solid' ? 'float cakeH=0.;' : leaf ? 'varying vec3 vE;' : ''));
    f = f.replace('#include <lights_fragment_begin>', LIGHTS); if (leaf) f = f.replace('#include <lights_physical_pars_fragment>', PLAIN_LIT);
    if (mode === 'solid' && !o.nocut && !o.far) f = f.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n cutout();');
    if (mode === 'solid' && o.nocut) f = f.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n nearfade();');
    if (mode === 'leaf' && !o.nocut) f = f.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n cutout();');
    if (mode === 'ground') {
      f = f.replace('#include <color_fragment>', /* glsl */`
      vec3 gN=normalize(cross(dFdx(vW),dFdy(vW))); if(gN.y<0.)gN=-gN; vec2 q=mapUV(vW.xz); vec4 a=texture2D(uSplA,q),b=texture2D(uSplB,q);
      float w[8]; w[0]=a.r;w[1]=a.g;w[2]=a.b;w[3]=a.a;w[4]=b.r;w[5]=b.g;w[6]=b.b;w[7]=b.a; float steep=smoothstep(.86,.62,gN.y+(vt(vW.xz*1.3)-.5)*.2); w[6]+=steep*2.5;
      int i1=0,i2=0; float m1=-1.,m2=-1.; for(int i=0;i<8;i++){ if(w[i]>m1){m2=m1;i2=i1;m1=w[i];i1=i;}else if(w[i]>m2){m2=w[i];i2=i;} }
      float LT[8]; LT[0]=3.;LT[1]=4.;LT[2]=5.;LT[3]=2.;LT[4]=1.;LT[5]=10.;LT[6]=6.;LT[7]=2.;
      vec2 gu=vW.xz*.25; vec2 sd=abs(gN.x)>abs(gN.z)?vec2(vW.z,vW.y)*.25:vec2(vW.x,vW.y)*.25; float sk=smoothstep(.75,.5,gN.y); vec2 uv1=i1==6&&sk>.5?sd:gu, uv2=i2==6&&sk>.5?sd:gu;
      float wb=0.; if(uCave<.5&&abs(vW.x)<42.&&vW.z>-33.&&vW.z<39.&&(abs(vW.x)<1.6||abs(vW.z)<1.5)){ wb=(vt(vW.xz*.9)-.5)*.5; if(abs(vW.x+wb)<1.25||abs(vW.z+wb)<1.15) LT[4]=22.; } vec2 gx=dFdx(uv2),gy=dFdy(uv2); vec4 A1=texture(uA,vec3(uv1,LT[i1])),N1=texture(uN,vec3(uv1,LT[i1])); A1.rgb=mix(A1.rgb,textureLod(uA,vec3(uv1,LT[i1]),7.).rgb,.50);
      /* most ground is one thing only: the second layer is read where two meet */
      float bl=1.; vec3 al=A1.rgb*A1.rgb*(i1==4?.40:1.); vec4 nr=N1; if(m2>.01&&m1-m2+A1.a*.45<.63){ vec4 A2=textureGrad(uA,vec3(uv2,LT[i2]),gx,gy); bl=smoothstep(-.18,.18,(m1+A1.a*.45)-(m2+A2.a*.45)); if(bl<1.){ A2.rgb=mix(A2.rgb,textureLod(uA,vec3(uv2,LT[i2]),7.).rgb,.50); nr=mix(textureGrad(uN,vec3(uv2,LT[i2]),gx,gy),N1,bl); al=mix(A2.rgb*A2.rgb*(i2==4?.40:1.),al,bl); } } nr.a=mix(nr.a,.86,.55); float cd=distance(vW,uCamP);
      float mac=vt(vW.xz*.11),mic=vt(vW.xz*.6+9.); al*=.66+.56*mac+.22*mic; float pv=i1==4?bl:i2==4?1.-bl:0.; if(pv>0.){ float lit=smoothstep(.60,.78,vt(vW.xz*.45+40.)*.6+vt(vW.xz*3.1)*.4); al=mix(al,vec3(.10,.115,.05),pv*lit*.45); } float rk=(i1==6?bl:i2==6?1.-bl:0.); al=mix(al,al*vec3(.62,.62,.68),rk);
      if(rk>0.) al=mix(al,vec3(.10,.15,.04)*(.6+mic),rk*smoothstep(.45,.8,gN.y+mic*.3-.1)*(1.-uCave)*.75);
      if(uCave>.5){ al*=mix(1.,.10,smoothstep(1.7,3.6,vW.y)); } al*=mix(1.,.45,smoothstep(.45,.0,vW.y)*(1.-uCave)); if(uCave<.5&&cd<46.&&gN.y>.9&&vW.y>.4){ float dens=smoothstep(.48,.72,vt(vW.xz*.13+70.)); if(dens>.02) for(int k=0;k<2;k++){ vec2 lp=vW.xz*(k==0?2.3:3.1)+float(k)*17.3,lc=floor(lp),lh=vec2(ign(lc*3.+.5),ign(lc.yx*7.+2.5)); if(lh.x>dens*.62) continue; vec2 lf=fract(lp)-.5-(vec2(ign(lc*5.+1.5),ign(lc*11.+4.5))-.5)*.55; float la=lh.y*6.283; lf=mat2(cos(la),-sin(la),sin(la),cos(la))*lf; float ld=length(lf*vec2(1.,1.9))+abs(lf.y)*.35; float lm=smoothstep(.115,.085,ld); vec3 lc2=lh.y<.34?vec3(.62,.30,.05):lh.y<.62?vec3(.50,.11,.04):vec3(.70,.36,.40); al=mix(al,lc2*(.6+.8*lh.y),lm*.92); } }
      al*=.86+.28*vt(vW.xz*46.); diffuseColor.rgb=al*nr.a*1.15;`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(nr.b,.35,smoothstep(.45,.05,vW.y)*(1.-uCave));')
        .replace('#include <normal_fragment_maps>', `{ vec2 nx=nr.xy*2.-1.; vec3 wn=inverseTransformDirection(normal,viewMatrix); vec3 T=normalize(vec3(1.,0.,0.)-wn*wn.x),Bt=cross(wn,T)*-1.; wn=normalize(wn+T*nx.x*.58+Bt*-nx.y*-.58); normal=normalize((viewMatrix*vec4(wn,0.)).xyz); }`);
    } else if (!leaf) {
      f = f.replace('#include <color_fragment>', /* glsl */`#include <color_fragment>
      float ly=floor(vAux.x+.5),room=step(.6,uCave)*step(uCave,.8); vec2 mu=vM*(ly>13.5?1.:mix(.25,.62,room)); vec4 A1=texture(uA,vec3(mu,ly)),nr=texture(uN,vec3(mu,ly)); vec3 al=A1.rgb*A1.rgb; al*=.88+.24*vt(vM*(ly>10.5?70.:42.)); if(room>.5&&ly==7.) al*=.80+.26*vt(vec2(vM.x*7.,vM.y*210.))+.18*vt(vec2(vM.x*19.,vM.y*520.)+40.); if(ly>13.5&&ly<19.5){ float mw=max(.05,fwidth(A1.a)*.8),mt=smoothstep(.55-mw,.55+mw,A1.a); diffuseColor.rgb=mix(diffuseColor.rgb,mix(diffuseColor.rgb*1.7,vec3(.92,.74,.44),.62),mt); } diffuseColor.rgb*=al*(ly==6.?1.25:1.35)*nr.a*vAux.w; float wA=vAux.w;` + (mode === 'solid' ? `if(vAux.z>20.5){ vec2 k=vM*1.1+300.; float a1=vt(k*.9)*.5+vt(k*2.3)*.3+vt(k*6.1)*.2, side=step(30.,vM.y+vM.x*.0)*step(30.,vM.y); vec2 pc=floor(vM*(side>.5?9.:3.4)),pf=fract(vM*(side>.5?9.:3.4))-.5; float ph=h1(pc+17.), pr=mix(.06,.34,fract(ph*7.3)); float pore=step(side>.5?.35:.62,ph)*smoothstep(pr,pr*.45,length(pf-(h2(pc)-.5)*.5)); vec3 base=diffuseColor.rgb; float lace=smoothstep(.52,.70,a1)*.75+smoothstep(.60,.74,vt(k*4.4))*.3; if(side<.5) base=mix(base*1.12,base*vec3(.52,.36,.22),lace); base*=.86+.28*vt(vM*17.+90.); base*=1.-pore*(side>.5?.42:.55); diffuseColor.rgb=base; cakeH=-pore*.6+a1*.35+vt(vM*13.)*.14; }` : ''))
        .replace('#include <roughnessmap_fragment>', mode === 'solid' ? 'float roughnessFactor=nr.b; float wetK=step(19.5,vAux.z)*step(vAux.z,20.5); roughnessFactor=mix(roughnessFactor,.14,wetK);' : 'float roughnessFactor=nr.b;')
        .replace('#include <normal_fragment_maps>', /* glsl */`{ vec3 dp1=dFdx(-vViewPosition),dp2=dFdy(-vViewPosition); vec2 d1=dFdx(vM),d2=dFdy(vM); vec3 p2=cross(dp2,normal),p1=cross(normal,dp1); vec3 T=p2*d1.x+p1*d2.x,Bt=p2*d1.y+p1*d2.y; float iv=max(dot(T,T),dot(Bt,Bt)); if(iv>0.){ iv=inversesqrt(iv); vec2 nx=nr.xy*2.-1.; normal=normalize(normal+(T*nx.x+Bt*nx.y)*iv*${mode === 'crowd' ? '.5' : '1.1'}); } }
        ${mode === 'solid' ? `if(vAux.z>20.5){ vec3 px=dFdx(-vViewPosition),py=dFdy(-vViewPosition),r1=cross(py,normal),r2=cross(normal,px); float dt=dot(px,r1); vec3 gr=sign(dt)*(dFdx(cakeH)*r1+dFdy(cakeH)*r2); normal=normalize(abs(dt)*normal-gr*.0016); } if(ly==6.){ vec3 wn=inverseTransformDirection(normal,viewMatrix); float ms=smoothstep(.45,.85,wn.y+vt(vW.xz*2.)*.4-.25)*(1.-uCave); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.11,.16,.045)*(.6+.7*A1.a),ms*.8); }` : ''}`);
    } else {
      f = f.replace('#include <normal_fragment_begin>', 'vec3 normal=normalize(vNormal); vec3 nonPerturbedNormal=normal; float faceDirection=1.;')
        .replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb*=vAux.w;');
    }
    f = f.replace('#include <lights_fragment_end>', /* glsl */`#include <lights_fragment_end>
      { ${DEFAULT_N} vec3 wV=normalize(cameraPosition-vW); ${leaf ? 'vec3 e=vE;' : 'vec3 sp; vec3 e=lanterns(vW,wN,wV,roughnessFactor,sp);'} reflectedLight.indirectDiffuse+=e*diffuseColor.rgb${leaf ? '*1.75' : ''}; ${leaf ? '' : 'reflectedLight.indirectSpecular+=sp*.55;'}
        float nv0=max(dot(wN,wV),0.); ${mode === 'solid' ? `if(vAux.z>19.5&&vAux.z<20.5){ vec3 rf=reflect(-wV,wN); float fr=.045+.75*pow(1.-nv0,4.); float bx=smoothstep(.55,.62,rf.y)*smoothstep(.06,.02,abs(fract(rf.x*1.6+.5)-.5)-.24)*smoothstep(.06,.02,abs(fract(rf.z*1.6)-.5)-.30); vec3 env=mix(vec3(.030,.045,.050),vec3(.16,.085,.035),smoothstep(-.2,.7,rf.y))+e*.25+vec3(1.5,.98,.52)*bx; reflectedLight.indirectSpecular+=env*fr; }` : ''} float rim=pow(1.-nv0,3.); ${mode === 'crowd' ? 'reflectedLight.indirectDiffuse+=e*(diffuseColor.rgb*.75+.05)*pow(1.-nv0,2.2)*.95;' : ''} reflectedLight.indirectDiffuse+=diffuseColor.rgb*uAmb*(1.+rim*${mode === 'crowd' ? '4.' : '1.2'})${leaf ? '*2.1+diffuseColor.rgb*vec3(.055,.040,.026)*(1.-uCave)' : ''}; }`)
      .replace('#include <emissivemap_fragment>', mode === 'ground' || leaf ? '' : /* glsl */`{ float g=vAux.y; if(g>0.){ float nv=max(dot(normalize(vNormal),normalize(vViewPosition)),0.); vec3 c=vColor.rgb; float fl=.93+.07*sin(uTime*5.+vW.x*3.1+vW.z*2.3); totalEmissiveRadiance+=c*g*.34*mix(.42,1.,nv)*fl*mix(vec3(1.),vec3(1.15,.66,.34),1.-nv); } }`);
    f = f.replace('#include <lights_physical_fragment>', /* glsl */`{ vec3 sN=inverseTransformDirection(normal,viewMatrix); float open=step(uCave,.5); float gl=${mode === 'ground' ? '0.' : 'vAux.y'};
      ${mode === 'crowd' ? 'diffuseColor.rgb*=1.-.18*uWet*open;' : `float wt=uWet*open*step(gl,.01); ${mode === 'ground' ? `if(wt>.003){ float pd=wt*smoothstep(.52,.62,vt(vW.xz*.42)*.75+vt(vW.xz*1.7)*.25)*smoothstep(.93,.985,sN.y); diffuseColor.rgb*=mix(1.,.55,wt)*mix(1.,.45,pd); roughnessFactor=mix(mix(roughnessFactor,.34,wt*.8),.04,pd); normal=normalize(mix(normal,(viewMatrix*vec4(0.,1.,0.,0.)).xyz,pd*.94)); }` : `diffuseColor.rgb*=mix(1.,.72,wt); roughnessFactor=mix(roughnessFactor,.30,wt*max(sN.y,0.)*.8);`}
      float sn=uSnow*open*step(gl,.01); if(sn>.003){ float up=sN.y+(vt(vW.xz*1.5)-.5)*.35+(vt(vW.xz*7.)-.5)*.2; float c=smoothstep(1.05-sn*.62,1.18-sn*.55,up+.12); c*=${leaf ? '.72*smoothstep(.35,.9,vAux.w)' : mode === 'ground' ? 'smoothstep(.3,.6,vW.y)*.96' : '.96'}; diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.60,.68,.78),c); roughnessFactor=mix(roughnessFactor,.85,c); }`} }
      #include <lights_physical_fragment>`);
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
    P.aux = pass(/* glsl */`precision highp float; varying vec2 vUv; uniform sampler2D tD; uniform mat4 uIVP,uVP; uniform vec3 uC; uniform sampler2D uLFA,uHgt; uniform float uSize,uTime,uCave,uHaze; uniform vec2 uR; uniform sampler2D uNz; ${VT}
      float ign(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
      vec3 wp(vec2 u){ vec4 p=uIVP*vec4(vec3(u,texture2D(tD,u).r)*2.-1.,1.); return p.xyz/p.w; }
      void main(){ vec3 p=wp(vUv); vec2 e=1./uR; vec3 px=wp(vUv+vec2(e.x,0.)),mx=wp(vUv-vec2(e.x,0.)),py=wp(vUv+vec2(0.,e.y)),my=wp(vUv-vec2(0.,e.y));
        vec3 dx=length(px-p)<length(p-mx)?px-p:p-mx, dy=length(py-p)<length(p-my)?py-p:p-my; vec3 N=normalize(cross(dx,dy)); float j=ign(gl_FragCoord.xy),occ=0.;
        for(int i=0;i<${Q.ao};i++){ float t=(float(i)+j)/${Q.ao}.; float a=float(i)*2.399+j*6.283; float z=1.-t*.85; vec3 d=vec3(cos(a)*sqrt(1.-z*z),sin(a)*sqrt(1.-z*z),z); vec3 T=normalize(abs(N.y)<.9?cross(N,vec3(0,1,0)):cross(N,vec3(1,0,0))),B=cross(N,T);
          vec3 s=p+N*.05+(T*d.x+B*d.y+N*d.z)*(.15+1.15*t*t); vec4 c=uVP*vec4(s,1.); vec2 u=c.xy/c.w*.5+.5; vec3 q=wp(u); float ds=length(s-uC),dq=length(q-uC); occ+=step(dq,ds-.04)*smoothstep(2.2,.4,ds-dq); }
        float ao=1.-occ/${Q.ao}.*1.05; ao=clamp(ao,0.,1.);
        vec3 rd=p-uC; float len=length(rd); rd/=len; len=min(len,75.); float top=uCave>.5?4.:9.; float t0=rd.y<0.?max(0.,(top-uC.y)/rd.y):0.; float sl=max(0.,len-t0)/float(${Q.vol}); vec3 sc=vec3(0.);
        for(int i=0;i<${Q.vol};i++){ vec3 q=uC+rd*(t0+sl*(float(i)+j)); vec2 m=q.xz/uSize+.5; float gy=max(0.,texture2D(uHgt,m).r); float hy=q.y-gy; float den=exp(-max(0.,hy-1.2)*.42)*(.45+.9*vt(q.xz*.22+vec2(uTime*.12,uTime*.05)+q.y*.2)); sc+=min(texture2D(uLFA,m).rgb,vec3(1.8))*den*sl; }
        gl_FragColor=vec4(sc*${'(uCave>.5?(uCave<.9?.010:.034):.0105*uHaze)'},ao); }`,
      { tD: { value: null }, uIVP: { value: new THREE.Matrix4() }, uVP: { value: new THREE.Matrix4() }, uC: U.uCamP, uLFA: U.uLFA, uHgt: U.uHgt, uSize: U.uSize, uTime: U.uTime, uCave: U.uCave, uHaze: U.uHaze, uNz: U.uNz, uR: { value: new THREE.Vector2() } });
    P.blur = pass(/* glsl */`precision highp float; varying vec2 vUv; uniform sampler2D tA; uniform vec2 uR; void main(){ vec4 s=vec4(0.); for(int y=-2;y<=2;y++)for(int x=-2;x<=2;x++) s+=texture2D(tA,vUv+vec2(x,y)/uR); gl_FragColor=s/25.; }`, { tA: { value: null }, uR: { value: new THREE.Vector2() } });
    P.comp = pass(/* glsl */`precision highp float; varying vec2 vUv; uniform sampler2D tC,tX,tD; uniform mat4 uIVP; uniform vec3 uC,uFog; uniform vec2 uFogR; void main(){ vec3 c=texture2D(tC,vUv).rgb; vec4 x=texture2D(tX,vUv); float zb=texture2D(tD,vUv).r; vec4 p=uIVP*vec4(vec3(vUv,zb)*2.-1.,1.); float d=length(p.xyz/p.w-uC); float sky=step(.999995,zb);
        float lum=dot(c,vec3(.3,.5,.2)); c*=mix(mix(vec3(.26,.24,.30),vec3(1.),max(x.a,sky)),vec3(1.),smoothstep(1.2,3.5,lum)); c=mix(c,uFog,smoothstep(uFogR.x,uFogR.y,d)*(1.-sky)*.97); gl_FragColor=vec4(min(c+x.rgb,vec3(40.)),sky>.5?-1.:d); }`,
      { tC: { value: null }, tX: { value: null }, tD: { value: null }, uIVP: P.aux.uniforms.uIVP, uC: U.uCamP, uFog: { value: new THREE.Color() }, uFogR: { value: new THREE.Vector2(60, 150) } });
    P.down = pass(/* glsl */`precision highp float; varying vec2 vUv; uniform sampler2D tA; uniform vec2 uR; uniform float uK; vec3 s(vec2 o){ return min(texture2D(tA,vUv+o/uR).rgb,vec3(24.)); }
      void main(){ vec3 c=s(vec2(0))*.125+(s(vec2(-1,-1))+s(vec2(1,-1))+s(vec2(-1,1))+s(vec2(1,1)))*.125+(s(vec2(-2,0))+s(vec2(2,0))+s(vec2(0,-2))+s(vec2(0,2)))*.0625+(s(vec2(-2,-2))+s(vec2(2,-2))+s(vec2(-2,2))+s(vec2(2,2)))*.03125; if(uK>0.){ float l=max(c.r,max(c.g,c.b)); c*=smoothstep(.75,2.8,l); } gl_FragColor=vec4(c,1.); }`, { tA: { value: null }, uR: { value: new THREE.Vector2() }, uK: { value: 0 } });
    P.up = pass(/* glsl */`precision highp float; varying vec2 vUv; uniform sampler2D tA; uniform vec2 uR; uniform float uK; void main(){ vec3 c=vec3(0.); for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ float w=(2.-abs(float(x)))*(2.-abs(float(y))); c+=texture2D(tA,vUv+vec2(x,y)/uR).rgb*w; } gl_FragColor=vec4(c/16.*uK,1.); }`, { tA: { value: null }, uR: { value: new THREE.Vector2() }, uK: { value: 1 } }, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation, transparent: true });
    P.final = pass(/* glsl */`precision highp float; varying vec2 vUv; uniform sampler2D tC,tB; uniform vec2 uR; uniform float uDof,uNear,uTilt,uF,uTime,uSat,uHurt,uN; uniform vec3 uLift;
      float h(vec2 p){ return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715)))); }
      vec3 aces(vec3 x){ x=mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777)*x; vec3 a=x*(x+.0245786)-.000090537,b=x*(.983729*x+.432951)+.238081; return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*(a/b),0.,1.); }
      float coc(float d){ if(d<0.) return 0.; float k=(d-uF)/uF; return clamp((k>0.?k*uDof:-k*uNear)-.12,0.,1.); }
      void main(){ vec4 c0=texture2D(tC,vUv); float cc=clamp(coc(c0.a)+smoothstep(.30,.56,abs(vUv.y-.5))*uTilt,0.,1.); vec3 s=c0.rgb; float w=1.; float mr=uR.y*.0085, r0=h(gl_FragCoord.xy)*6.283;
        if(cc>=.004) for(int i=0;i<${Q.dof};i++){ if(float(i)>=uN) break; float t=sqrt((float(i)+.5)/uN), a=float(i)*2.39996+r0*.35; vec2 o=vec2(cos(a),sin(a))*t*mr; vec4 q=texture2D(tC,vUv+o/uR*max(cc,.0)); float k=smoothstep(0.,.35,max(coc(q.a),cc*.6)*(q.a<c0.a?1.:cc*1.2))*(1.+min(dot(q.rgb,vec3(.33)),6.)*.5); s+=q.rgb*k*step(.004,cc); w+=k*step(.004,cc); } s/=w;
        { vec2 px=1./uR; vec3 a1=texture2D(tC,vUv+vec2(px.x,0.)).rgb,a2=texture2D(tC,vUv-vec2(px.x,0.)).rgb,a3=texture2D(tC,vUv+vec2(0.,px.y)).rgb,a4=texture2D(tC,vUv-vec2(0.,px.y)).rgb; vec3 lo=min(c0.rgb,min(min(a1,a2),min(a3,a4))),hi=max(c0.rgb,max(max(a1,a2),max(a3,a4))); vec3 d=c0.rgb-(a1+a2+a3+a4)*.25; float ed=1./(1.+4.*dot(hi-lo,vec3(.33))/(dot(hi,vec3(.33))+.05)); s=clamp(s+d*1.5*ed*(1.-smoothstep(0.,.25,cc)),lo*.8,hi*1.2+step(.02,cc)*50.); } s+=texture2D(tB,vUv).rgb; vec2 v=vUv-.5; s*=1.-dot(v,v)*1.15; s=aces(s*1.5); s=pow(s,vec3(1./2.2)); float l=dot(s,vec3(.299,.587,.114)); s=mix(vec3(l),s,uSat); s=mix(s,s*s*(3.-2.*s),.22);
        s=s*(1.-uLift)+uLift; s*=mix(vec3(.72,1.02,1.03),vec3(1.09,.99,.82),smoothstep(.04,.50,l)); s=mix(s,vec3(.75,.05,.03),uHurt*smoothstep(.1,.5,dot(v,v)*1.6)); s+=(h(gl_FragCoord.xy+fract(uTime)*97.)-.5)*.018; gl_FragColor=vec4(s,1.); }`,
      { tC: { value: null }, tB: { value: null }, uR: { value: new THREE.Vector2() }, uDof: { value: .13 }, uNear: { value: 2.2 }, uTilt: { value: .35 }, uF: { value: 30 }, uTime: U.uTime, uSat: { value: 1.22 }, uHurt: { value: 0 }, uN: { value: Q.dof }, uLift: { value: new THREE.Color(.030, .040, .046) } });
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
      U.uShR.value = 1 / Q.shadow; U.uSh.value = live.depthTexture; if (!sh.map) { sh.map = live; sh.camera.updateProjectionMatrix(); } if (!on && !L.stale) return;
      if (L.stale || !ready) { L.refill(); sh.map = kept; m.needsUpdate = true; was.call(m, lights, L.shade, cam); ready = true; }
      sh.map = live; m.needsUpdate = true; r.clear = copy; L.light(); was.call(m, lights, scene, cam); L.back(); r.clear = clear;
    };
  }
  level(l) { this.lv = l; this.P.final.uniforms.uN.value = Math.max(3, Math.round(Q.dof * l.dof)); }
  /* build the shaders before they are needed, so that nothing stalls mid-walk */
  warm(scene, lod) {
    const r = this.r, was = []; scene.traverse(o => { if (!o.isMesh || o.isPoints) return; was.push([o, o.frustumCulled, o.visible, o.count, o.material]); if (o.geometry.attributes.position?.count) o.frustumCulled = false; o.visible = true; if (o.isInstancedMesh) { o.count = Math.min(1, o.instanceMatrix.count); o.userData.crowd?.copies(); } });
    this.cam.layers.enable(1); this.cam.layers.enable(2); const l0 = this.lod; this.lod = lod; if (lod) lod.stale = true;
    const ones = lod?.one || [], grass = lod?.grass || []; for (let k = 0; k < (lod ? 3 : 1); k++) { for (const e of ones) { e.o.geometry = e.l[k]; if (e.plain) e.o.material = k ? e.plain : e.mat; } for (const e of grass) e.o.geometry = e.l[k]; r.shadowMap.needsUpdate = true; r.setRenderTarget(this.main); r.render(scene, this.cam); }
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
    const sc = this.ts ??= (() => { const q = new THREE.Scene(), k = new THREE.DirectionalLight(0xffe2b8, 3.4), f = new THREE.DirectionalLight(0x86b8d8, 1.3); k.position.set(-3, 5, 4); f.position.set(4, 2, -2); q.add(k, f, new THREE.HemisphereLight(0xcfe0ea, 0x6a5440, 1.7)); return q; })(), g = new THREE.Group(), bb = new THREE.Box3();
    parts.forEach(([geo, mat]) => { const m = new THREE.Mesh(geo, mat); geo.computeBoundingBox(); bb.union(geo.boundingBox); g.add(m); }); bb.min.y = Math.max(bb.min.y, -.2);
    const c = bb.getCenter(new THREE.Vector3()), r = bb.getSize(new THREE.Vector3()).length() * (face ? .30 : tall ? .47 : .43), at = new THREE.Vector3(-900, 40, -900); g.position.copy(at).sub(c); sc.add(g);
    if (yaw) { g.position.sub(at); g.position.applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw).add(at); g.rotation.y = yaw; } if (face) { g.position.y = at.y - 1.24; g.rotation.y = -.25; } const cam = new THREE.OrthographicCamera(-r, r, r, -r, .1, 80); cam.layers.enable(1); cam.position.copy(at).add(new THREE.Vector3(...(face ? [0, .12, 1] : tall ? [-.18, .16, 1] : [.5, .62, 1])).normalize().multiplyScalar(30)); cam.lookAt(at);
    const S2 = size * 2, rt = this.trt ??= new THREE.WebGLRenderTarget(S2, S2, { samples: 4 }), px = (rt.setSize(S2, S2), new Uint8Array(S2 * S2 * 4)), cut = U.uCut.value, cp = U.uCamP.value.clone(), am = U.uAmb.value.clone(), cv = U.uCave.value, cc = this.r.getClearColor(new THREE.Color()), ca = this.r.getClearAlpha();
    U.uCut.value = 0; U.uCave.value = 0; U.uAmb.value.setScalar(.25); this.r.setClearColor(0, 0); this.r.setRenderTarget(rt); this.r.clear(); this.r.render(sc, cam); this.r.readRenderTargetPixels(rt, 0, 0, S2, S2, px); this.r.setRenderTarget(null); this.r.setClearColor(cc, ca); U.uCut.value = cut; U.uAmb.value.copy(am); U.uCave.value = cv; U.uCamP.value.copy(cp); sc.remove(g);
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

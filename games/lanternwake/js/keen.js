/* The world is painted a little smaller than the screen and then drawn up to its full size along its own edges, so that a line stays a line.
   After the edge-adaptive upsampling of AMD FidelityFX Super Resolution 1.0, in one pass with the sharpening folded in:
   Copyright (c) 2021 Advanced Micro Devices, Inc. All rights reserved. Permission is hereby granted, free of charge, to any person obtaining a copy of this software and
   associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish,
   distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions: The above
   copyright notice and this permission notice shall be included in all copies or substantial portions of the Software. THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF
   ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
   AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION
   WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE. */
export const KEEN = /* glsl */`precision highp float; uniform sampler2D tS; uniform vec2 uS; uniform float uKeen; varying vec2 vUv;
  vec3 at(ivec2 p){ return texelFetch(tS,clamp(p,ivec2(0),ivec2(uS)-1),0).rgb; } float lum(vec3 c){ return c.g+.5*(c.r+c.b); }
  void way(inout vec2 dir,inout float len,float w,float a,float b,float c,float d,float e){ float x=d-b,y=e-a; dir+=vec2(x,y)*w; float lx=clamp(abs(x)/max(max(abs(d-c),abs(c-b)),1e-5),0.,1.),ly=clamp(abs(y)/max(max(abs(e-c),abs(c-a)),1e-5),0.,1.); len+=(lx*lx+ly*ly)*w; }
  void tap(inout vec3 s,inout float W,vec2 o,vec2 dir,vec2 len,float lob,float clp,vec3 c){ vec2 v=vec2(dot(o,dir),dot(o,vec2(-dir.y,dir.x)))*len; float d=min(dot(v,v),clp),b=.4*d-1.,a=lob*d-1.; b*=b; a*=a; b=1.5625*b-.5625; float w=b*a; s+=c*w; W+=w; }
  void main(){ vec2 q=vUv*uS-.5,p0=floor(q),p=q-p0; ivec2 i0=ivec2(p0);
    vec3 f=at(i0),g=at(i0+ivec2(1,0)),j=at(i0+ivec2(0,1)),k=at(i0+ivec2(1,1)); vec3 lo=min(min(f,g),min(j,k)),hi=max(max(f,g),max(j,k)),flat_=mix(mix(f,g,p.x),mix(j,k,p.x),p.y);
    /* sky, water, a plain wall: nothing to follow here */ if(lum(hi-lo)<.03){ gl_FragColor=vec4(flat_,1.); return; }
    vec3 b=at(i0+ivec2(0,-1)),c=at(i0+ivec2(1,-1)),e=at(i0+ivec2(-1,0)),h=at(i0+ivec2(2,0)),i=at(i0+ivec2(-1,1)),l=at(i0+ivec2(2,1)),n=at(i0+ivec2(0,2)),o=at(i0+ivec2(1,2));
    float bL=lum(b),cL=lum(c),eL=lum(e),fL=lum(f),gL=lum(g),hL=lum(h),iL=lum(i),jL=lum(j),kL=lum(k),lL=lum(l),nL=lum(n),oL=lum(o); vec2 dir=vec2(0.); float len=0.;
    way(dir,len,(1.-p.x)*(1.-p.y),bL,eL,fL,gL,jL); way(dir,len,p.x*(1.-p.y),cL,fL,gL,hL,kL); way(dir,len,(1.-p.x)*p.y,fL,iL,jL,kL,nL); way(dir,len,p.x*p.y,gL,jL,kL,lL,oL);
    float r=dot(dir,dir); dir=r<1./32768.?vec2(1.,0.):dir*inversesqrt(r); len*=.5; len*=len; float st=1./max(abs(dir.x),abs(dir.y)); vec2 L2=vec2(1.+(st-1.)*len,1.-.5*len); float lob=.5-.29*len,clp=1./lob; vec3 s=vec3(0.); float W=0.;
    tap(s,W,vec2(0.,-1.)-p,dir,L2,lob,clp,b); tap(s,W,vec2(1.,-1.)-p,dir,L2,lob,clp,c); tap(s,W,vec2(-1.,1.)-p,dir,L2,lob,clp,i); tap(s,W,vec2(0.,1.)-p,dir,L2,lob,clp,j); tap(s,W,-p,dir,L2,lob,clp,f); tap(s,W,vec2(-1.,0.)-p,dir,L2,lob,clp,e);
    tap(s,W,vec2(1.,1.)-p,dir,L2,lob,clp,k); tap(s,W,vec2(2.,1.)-p,dir,L2,lob,clp,l); tap(s,W,vec2(2.,0.)-p,dir,L2,lob,clp,h); tap(s,W,vec2(1.,0.)-p,dir,L2,lob,clp,g); tap(s,W,vec2(1.,2.)-p,dir,L2,lob,clp,o); tap(s,W,vec2(0.,2.)-p,dir,L2,lob,clp,n); s/=W;
    /* crisper: away from the mean of the surroundings, but never beyond the brightest and darkest neighbour */ vec3 mean=(f+g+j+k)*.15+(b+c+e+h+i+l+n+o)*.05; s+=(s-mean)*uKeen; gl_FragColor=vec4(clamp(s,lo,hi),1.); }`;

/* Small life by day: butterflies over the grass, dragonflies over the water, dandelion seeds on the wind. They live round the player, wherever
   that is, and all of them together are one draw call that moves by itself on the graphics chip. */
import * as THREE from 'three';
import { U } from './gfx.js';
import { rng, clamp } from './mb.js';

const FLY = 34, SEED = 30, WING = [0, 0, -1, 1, 0, -1, 1, 0, 1, 0, 0, 1, 0, 0, -1, -1, 0, -1, -1, 0, 1, 0, 0, 1];
export class DayLife {
  constructor(w) {
    const g = new THREE.InstancedBufferGeometry(), n = FLY + SEED, A = new Float32Array(n * 4), B = new Float32Array(n * 4), R = rng(4711); g.setAttribute('position', new THREE.Float32BufferAttribute(WING, 3)); g.setIndex([0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6]);
    for (let i = 0; i < n; i++) { A.set([R(), R(), R(), i < FLY ? 0 : 1], i * 4); B.set([R(), R(), R(), R()], i * 4); } g.setAttribute('a', new THREE.InstancedBufferAttribute(A, 4)); g.setAttribute('b', new THREE.InstancedBufferAttribute(B, 4)); g.instanceCount = n;
    this.w = w; this.u = { uTime: U.uTime, uSize: U.uSize, uWind: U.uWind, uHero: U.uHero, uHgt: U.uHgt, uAmt: { value: 0 }, uSun: { value: new THREE.Vector3(1, 1, 1) } };
    this.m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: this.u, side: THREE.DoubleSide, vertexShader: `attribute vec4 a,b; uniform float uTime,uSize,uWind,uAmt; uniform vec3 uHero; uniform sampler2D uHgt; varying vec2 q; varying vec3 c; varying vec2 k;
      float gr(vec2 p){ return texture2D(uHgt,p/uSize+.5).r; }
      void main(){ q=position.xz; vec2 B=vec2(38.,34.); float t=uTime; vec3 p,mid; vec2 h; float flap,s;
        if(a.w<.5){ /* wings. Over water the same creature is a dragonfly: straight dashes and a stop, four narrow wings */
          vec2 o=a.xy*B+vec2(t*.22*(b.x-.5),t*.18*(b.y-.5)); o=mod(o-uHero.xz+B*.5,B)-B*.5+uHero.xz; float wet=step(gr(o),-.12); float sp=mix(.55+.5*b.z,.22+.2*b.z,wet),u=t*sp+b.w*50.;
          vec2 f0=vec2(sin(u)+.45*sin(u*2.3+b.x*6.),cos(u*.87+b.y*6.)+.4*sin(u*1.9)); float z=floor(u*1.6),e=smoothstep(.55,1.,fract(u*1.6)); vec2 d0=vec2(sin(z*2.4+b.x*9.),cos(z*3.1+b.y*9.)),d1=vec2(sin((z+1.)*2.4+b.x*9.),cos((z+1.)*3.1+b.y*9.));
          vec2 x=o+mix(f0*1.5,mix(d0,d1,e)*2.6,wet); h=wet>.5?normalize(d1-d0+vec2(.001)):normalize(vec2(cos(u)+.9*cos(u*2.3+b.x*6.),-.87*sin(u*.87+b.y*6.)+.7*cos(u*1.9))+vec2(.001));
          float g=max(gr(x),0.),rest=(1.-wet)*smoothstep(.55,.9,sin(t*.21+b.z*40.)); p=vec3(x.x,g+mix(.55+.75*a.z+.20*sin(t*2.3+b.x*20.)+.10*sin(t*5.1+b.y*9.),.38+.35*a.z+.05*sin(t*3.),wet),x.y); p.y=mix(p.y,p.y*.92,rest);
          flap=wet>.5?.12*sin(t*70.+b.x*9.):mix(.25+.95*abs(sin(t*(8.+4.*b.x)+b.y*20.)),1.15,rest); s=mix(.075+.03*b.z,.13,wet); float r=b.w; c=wet>.5?mix(vec3(.16,.62,.75),vec3(.80,.24,.12),step(.6,r)):r<.3?vec3(1.,.93,.78):r<.52?vec3(1.,.72,.10):r<.72?vec3(.30,.55,1.):r<.86?vec3(1.,.42,.12):vec3(.95,.55,.85); k=vec2(wet,0.);
          mid=p; p+=(vec3(h.y,0.,-h.x)*position.x*cos(flap)+vec3(0.,1.,0.)*abs(position.x)*sin(flap)+vec3(h.x,0.,h.y)*position.z)*s*smoothstep(3.4,6.5,distance(cameraPosition,p)); }
        else { vec2 o=a.xy*B+vec2(t*(.35+.25*b.x),t*.14)*(.5+.5*uWind); o=mod(o-uHero.xz+B*.5,B)-B*.5+uHero.xz; p=vec3(o.x+.3*sin(t*.7+b.y*9.),max(gr(o),0.)+.5+3.2*a.z+.35*sin(t*.5+b.z*20.),o.y); k=vec2(0.,1.); c=vec3(1.); vec4 e=viewMatrix*vec4(p,1.); e.xy+=vec2(position.x,position.z)*.058*step(b.w,uAmt)*step(.1,gr(o)); gl_Position=projectionMatrix*e; if(uAmt<.02||e.z>-4.5||step(b.w,uAmt)<.5) gl_Position=vec4(2.,2.,2.,1.); return; }
        vec4 e=viewMatrix*vec4(p,1.); gl_Position=projectionMatrix*e; /* shown or not as a whole, by where its body is: judged corner by corner, one that crossed the line was pulled across the picture by a wing */ vec2 dd=abs(mid.xz-uHero.xz)/B; if(b.z>uAmt||max(dd.x,dd.y)>.5||-(viewMatrix*vec4(mid,1.)).z<3.2) gl_Position=vec4(2.,2.,2.,1.); }`,
      fragmentShader: `precision highp float; uniform vec3 uSun; varying vec2 q; varying vec3 c; varying vec2 k; void main(){ vec3 o; vec2 w=vec2(abs(q.x),q.y);
        if(k.y>.5){ /* one seed under its parasol: a stalk, the seed below, a fan of down above */ vec2 f=q-vec2(0.,-.05); float r=length(f)/.95,a=atan(f.x,f.y); float down=step(r,1.)*step(.42,r)*step(abs(a),1.2)*step(abs(fract(a*2.1+.5)-.5),.30-.12*r)+step(r,.42)*step(abs(a),1.2)*step(abs(a-floor(a*2.1+.5)/2.1)*r,.035),stalk=step(abs(q.x),.045)*step(q.y,0.)*step(-.8,q.y),grain=step(length((q-vec2(0.,-.82))/vec2(.10,.17)),1.); if(down+stalk+grain<.5) discard; o=grain>.5?vec3(.42,.28,.20):vec3(1.,.96,.86); }
        else if(k.x>.5){ float a=length((w-vec2(.52,.20))/vec2(.50,.13)),b=length((w-vec2(.48,-.12))/vec2(.46,.14)); float body=step(w.x,.06)*step(-1.,q.y); if(min(a,b)>1.&&body<.5) discard; o=body>.5?c:vec3(.80,.93,.95); }
        else { float up=length((w-vec2(.50,.38))/vec2(.50,.52)),lo=length((w-vec2(.38,-.42))/vec2(.38,.40)),d=min(up,lo); float body=step(w.x,.07)*step(abs(q.y),.62); if(d>1.&&body<.5) discard; o=mix(c,c*.18,smoothstep(.74,.86,d)); o=mix(o,vec3(1.,.96,.86),smoothstep(.16,.10,length(w-vec2(.62,.52)))*.8); o*=.72+.28*smoothstep(0.,.5,w.x); if(body>.5) o=vec3(.10,.07,.05); }
        gl_FragColor=vec4(o*uSun,1.); }` }));
    this.m.frustumCulled = false; this.m.visible = false; this.m.renderOrder = 2; w.scene.add(this.m);
  }
  update(sky) {
    const p = sky.p, amt = clamp((sky.day - .35) * 2) * clamp(1 - p.rain * 4) * clamp(1 - sky.snow * 3); this.u.uAmt.value = amt; this.m.visible = amt > .02; if (!this.m.visible) return;
    const c = sky.w.moon.color, i = Math.min(1.25, sky.w.moon.intensity * .22 + .35); this.u.uSun.value.set(c.r * i, c.g * i, c.b * i); const L = sky.w.life; if (L && !L.fly && L.t > 15) L.t = 15; /* birds pass over more often than bats */
  }
}

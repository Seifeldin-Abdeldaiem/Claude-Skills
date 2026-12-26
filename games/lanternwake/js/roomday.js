/* Daylight in a room: the sun stands outside, its windows go bright, and what comes through lies on the floor and moves with the hour.
   One mesh, one draw call: panes over the shoji, patches on the floor, a little lit dust between the two. The lamps stay as they were. */
import * as THREE from 'three';
import { U } from './gfx.js';
import { clamp, lerp } from './mb.js';

const DOOR = 1.7, HIGH = 3.3;
export class RoomDay {
  constructor(scene, sun) {
    this.sun = sun; this.sky = scene.children.find(o => o.isHemisphereLight); this.key = ''; this.c0 = sun.color.clone(); this.p0 = sun.position.clone(); this.h0 = this.sky.color.clone(); this.g0 = this.sky.groundColor.clone(); this.warm = new THREE.Color(); this.cool = new THREE.Color(.78, .88, 1);
    this.u = { uDir: { value: new THREE.Vector3(0, -1, 0) }, uK: { value: 0 }, uC: { value: new THREE.Vector3(1, 1, 1) }, uTone: { value: 1 }, uTime: U.uTime, uBox: { value: new THREE.Vector2(4, 4) } };
    const m = new THREE.ShaderMaterial({ uniforms: this.u, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: `attribute vec4 a; uniform vec3 uDir; uniform vec2 uBox; varying vec2 q; varying vec4 w; void main(){ q=uv; vec3 p=position; vec3 n=vec3(a.x,0.,a.y); float in_=smoothstep(.05,.45,dot(uDir,n)); float down=a.w;
        if(a.z>.5){ p+=uDir*(p.y/-uDir.y)*down; if(a.z<1.5) p.y=.016; } vec2 o=clamp(p.xz,-uBox,uBox); float cut=1.-smoothstep(.0,.6,distance(o,p.xz)); if(a.z>.5&&a.z<1.5) p.xz=o; w=vec4(a.z,a.z<.5?1.:in_,cut,down); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`,
      fragmentShader: `precision highp float; uniform float uK,uTone,uTime; uniform vec3 uC; varying vec2 q; varying vec4 w; void main(){
        if(w.x<.5){ float e=.86+.20*q.y; gl_FragColor=vec4(mix(vec3(.85,.94,1.),uC,.5)*e*uTone*uK*1.5,uK*.94); return; }
        if(w.x<1.5){ vec2 g=abs(fract(q*4.+.5)-.5); float bars=smoothstep(.03,.10,g.x)*smoothstep(.03,.10,g.y),ed=smoothstep(0.,.05,q.x)*smoothstep(1.,.95,q.x)*smoothstep(0.,.05,q.y)*smoothstep(1.,.95,q.y); gl_FragColor=vec4(uC*vec3(1.25,1.0,.70)*(.25+.75*bars)*ed*w.y*w.z*uK*uTone,0.); return; }
        float d=.75+.25*sin(q.x*3.+w.w*7.+uTime*.35); gl_FragColor=vec4(uC*vec3(.085,.075,.058)*d*(1.-w.w*.75)*w.y*uK*uTone*smoothstep(0.,.2,q.y)*smoothstep(1.,.8,q.y),0.); }` });
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 3; this.mesh.visible = false; scene.add(this.mesh); this.fit(8, 8, false);
  }
  /* the same windows as shell() in decor.js draws */
  fit(w, d, eat) {
    const P = [], A = [], T = [], I = [], quad = (c, n, z, f) => { const o = P.length / 3; c.forEach((v, i) => { P.push(v[0], v[1], v[2]); A.push(n[0], n[1], z, f[i]); T.push(v[3], v[4]); }); I.push(o, o + 1, o + 2, o, o + 2, o + 3); };
    const wall = (cx, cz, W, ry, win, sunny) => {
      const c = Math.cos(ry), s = Math.sin(ry), at = (x, y, z) => [cx + x * c + z * s, y, cz - x * s + z * c], nrm = [s, c], n = Math.max(2, Math.round(W / 2.3)); /* nrm: into the room */
      for (let i = 0; i < n; i++) if (win(i, n)) { const x = -W / 2 + (i + .5) * W / n, ww = Math.min(1.5, W / n - .4), cn = z => [[0, 0], [1, 0], [1, 1], [0, 1]].map(([u, v]) => [...at(x + (u - .5) * ww, 1.72 + (v - .5) * 1.1, z), u, v]);
        if (eat) quad(cn(.056), nrm, 0, [0, 0, 0, 0]); if (!sunny) continue; quad(cn(.05), nrm, 1, [1, 1, 1, 1]);
        for (const u of [.18, .5, .82]) quad([[...at(x + (u - .5) * ww, 1.17, .08), u, 0], [...at(x + (u - .5) * ww, 2.27, .08), u, 1], [...at(x + (u - .5) * ww, 2.27, .08), u, 1], [...at(x + (u - .5) * ww, 1.17, .08), u, 0]], nrm, 2, [0, 0, 1, 1]); }
    };
    wall(0, -d / 2, w, 0, eat ? () => false : (i, n) => i !== n >> 1, true); wall(-w / 2, 0, d, Math.PI / 2, i => i % 2 === 0, true); wall(w / 2, 0, d, -Math.PI / 2, i => i % 2 === 1, true);
    const side = (w - DOOR) / 2; for (const s of [-1, 1]) wall(s * (DOOR / 2 + side / 2), d / 2, side, Math.PI, () => true, false);
    if (eat) /* homes look out on outlook.js instead of bright paper */ quad([[-DOOR / 2, 0, d / 2 + .34, 0, 0], [DOOR / 2, 0, d / 2 + .34, 1, 0], [DOOR / 2, HIGH - .9, d / 2 + .34, 1, 1], [-DOOR / 2, HIGH - .9, d / 2 + .34, 0, 1]], [0, -1], 0, [0, 0, 0, 0]);
    const g = this.mesh.geometry; g.dispose(); const n = this.mesh.geometry = new THREE.BufferGeometry(); n.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); n.setAttribute('a', new THREE.Float32BufferAttribute(A, 4)); n.setAttribute('uv', new THREE.Float32BufferAttribute(T, 2)); n.setIndex(I); this.u.uBox.value.set(w / 2 - .06, d / 2 - .06);
  }
  update(sky, room) {
    if (!room.w) return; const key = room.w + '|' + room.d + '|' + !!room.eat; if (key !== this.key) { this.key = key; this.fit(room.w, room.d, !!room.eat); }
    const k = sky.day, dull = clamp(sky.p.cloud * 1.1) * .7, f = clamp(sky.hour / 6), low = Math.abs(f - .45) * 2, a = lerp(1.25, -1.45, f), u = this.u, gold = clamp((sky.hour - 4.4) / 1.4);
    /* morning light comes through the wall on the right, noon from the back, evening from the left */
    const el = lerp(1.15, .55, low), s = Math.sin(a), c = Math.cos(a); u.uDir.value.set(-s * Math.cos(el), -Math.sin(el), c * Math.cos(el) * .8).normalize();
    this.mesh.visible = k > .01; u.uK.value = k; u.uTone.value = lerp(1.15, .62, dull); u.uC.value.set(1, lerp(.93, .66, gold), lerp(.80, .34, gold)); this.warm.setRGB(1, lerp(.93, .70, gold), lerp(.82, .42, gold));
    this.sun.color.copy(this.c0).lerp(this.warm, k); this.sun.intensity = lerp(1, lerp(2.7, 1.4, dull), k); this.sun.position.set(lerp(this.p0.x, s * 5.5, k), this.p0.y, lerp(this.p0.z, -c * 4.5, k));
    this.sky.color.copy(this.h0).lerp(this.cool, k * .8); this.sky.groundColor.copy(this.g0); this.sky.intensity = lerp(.30, lerp(2.1, 1.8, dull), k); U.uAmb.value.setRGB(lerp(.074, .21, k), lerp(.066, .225, k), lerp(.062, .25, k)); U.uLan.value = lerp(1.22, .50, k);
  }
}

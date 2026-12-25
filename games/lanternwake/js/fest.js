/* Festival nights. Every third night something is on: goldfish, lantern boats, ring toss or a drum circle.
   Which one follows from the number of the night, so friends on one island find the same thing in the same place. */
import * as THREE from 'three';
import { MB, C, L, rng, tint, mixc, clamp, lerp } from './mb.js';
import { U, surf } from './gfx.js';
import { NOISE } from './tex.js';
import { D } from './decals.js';
import { Crowd } from './chars.js';
import { blob, ell, un, cone } from './sculpt.js';
import { ic } from './icons.js';
import { BOOTH, PIER } from './places.js';
import * as A from './build.js';

export const FESTS = [
  { id: 'fish', n: 'Goldfish scooping', act: 'Scoop goldfish', in: 'in the city square', rule: ['Move the paper scoop over a fish. Press to dip, let go to lift.', 'Paper gets weak in water. You have three.'], stars: [4, 8, 13], pay: 6, unit: 'points', hue: '#ff8a5c' },
  { id: 'boats', n: 'Lantern boats', act: 'Send out a lantern boat', in: 'at the end of the middle pier in the harbour', rule: ['Steer your boat past the dark ones. Come close and their candles catch.', 'Take as many with you as you can.'], stars: [8, 15, 21], pay: 4, unit: 'boats lit', hue: '#ffc862' },
  { id: 'rings', n: 'Ring toss', act: 'Toss some rings', in: 'in the city square', rule: ['Aim, and press to throw. Nine rings.', 'Front 1, turning table 2, the swinging bell 5.'], stars: [5, 10, 16], pay: 5, unit: 'points', hue: '#8fd6ff' },
  { id: 'drum', n: 'Drum circle', act: 'Join the drum circle', in: 'in the city square', rule: ['Listen, then answer with the same beat.', 'Red is the skin, blue is the rim.'], stars: [13, 20, 26], pay: 4, unit: 'beats', hue: '#ff9ab8' },
];
export const festOf = n => n > 1 && n % 3 === 2 ? FESTS[(n - 2) / 3 % FESTS.length | 0] : null;

/* ---- the models ---- */
const INDIGO = 0x274a6e, RED = 0xb23c2c, CREAM = 0xf3e6cd, WOOD = 0x7c5238, DARK = 0x3a261c;
function stand() {
  const m = new MB(501), y1 = 2.55; for (const s of [-1, 1]) { m.box(s * 1.5, y1 / 2, -1.18, .12, y1, .12, DARK); m.box(s * 1.5, 1.05, -.86, .10, 2.1, .10, DARK); m.box(s * 1.5, 2.1, -1.0, .08, .08, .5, DARK); } m.box(0, y1, -1.18, 3.3, .1, .14, WOOD); m.box(0, .82, -1.1, 3.0, .08, .34, WOOD); m.box(0, .40, -1.1, 2.9, .74, .26, tint(C(WOOD), .8));
  /* striped cloth roof, sagging a little between the poles, with a scalloped hem */
  const col = u => Math.floor(u * 11) % 2 ? C(CREAM) : C(RED), roof = (u, v) => [(u - .5) * 3.5, y1 + .06 - v * v * .30 - v * .16 - Math.sin(u * Math.PI) * .05 * (1 - v), -1.24 + v * .98, u * 3.5, v]; m.grid(33, 5, roof, col, L.cloth); m.grid(33, 5, (u, v) => { const p = roof(u, v); p[1] -= .015; return p; }, u => tint(col(u), .6), L.cloth, { flip: true });
  for (const f of [false, true]) m.grid(66, 2, (u, v) => { const p = roof(u, 1); return [p[0], p[1] - v * (.13 + .07 * Math.abs(Math.sin(u * 11 * Math.PI))), p[2] + (f ? -.008 : .008), u * 3.5, v]; }, (u, v) => tint(col(u), f ? .6 : 1 - v * .1), L.cloth, { flip: f });
  /* curtain behind, dyed with waves */
  for (let i = 0; i < 4; i++) m.grid(6, 5, (u, v) => { const x = -1.42 + i * .71 + u * .69; return [x, 2.44 - v * 1.5, -1.17 + Math.sin(u * 6.28 + i) * .025 * v, x, v * 1.5]; }, C(INDIGO), L.wave, {});
  for (let i = 0; i < 4; i++) m.grid(6, 5, (u, v) => { const x = -1.42 + i * .71 + u * .69; return [x, 2.44 - v * 1.5, -1.185 + Math.sin(u * 6.28 + i) * .025 * v, x, v * 1.5]; }, tint(C(INDIGO), .8), L.wave, { flip: true });
  for (const [x, c] of [[-1.35, 0xffc06a], [1.35, 0xffc06a]]) A.chochin(m, x, 2.02, -.34, .15, c, 3.2, .06);
  return m.geo();
}
/* on an ordinary night the corner is packed away: crates under a cloth, and a board that says what comes next */
function packed() { const m = new MB(502); m.push(-.45, 0, .2, .2); A.crate(m, .62); m.pop(); m.push(.4, 0, .1, -.3); A.crate(m, .56); m.pop(); m.push(-.1, .6, .12, .5); A.crate(m, .44); m.pop(); for (let i = 0; i < 5; i++) m.lathe(.78, .03 + i * .035, .55, [[.17, 0], [.20, .015], [.17, .03]], 18, i % 2 ? RED : CREAM, L.wood); m.box(-.9, .32, .55, .07, .64, .07, DARK); m.box(-.9, .78, .56, .72, .46, .05, WOOD); m.box(-.9, .78, .59, .62, .36, .02, CREAM, L.plain); for (let i = 0; i < 3; i++) m.box(-.9, .88 - i * .10, .603, .42 - i * .08, .032, .008, i ? DARK : RED, L.plain); return m.geo(); }
function tub() {
  const m = new MB(503), W = 1.16, H = .72; for (const s of [-1, 1]) { m.box(0, .27, s * H, W * 2 + .1, .54, .08, WOOD); m.box(s * W, .27, 0, .08, .54, H * 2, WOOD); m.box(0, .55, s * H, W * 2 + .2, .05, .16, tint(C(WOOD), 1.25)); m.box(s * W, .55, 0, .16, .05, H * 2 + .1, tint(C(WOOD), 1.25)); }
  for (const s of [-1, 1]) for (const y of [.12, .42]) m.box(0, y, s * (H + .045), W * 2 + .12, .05, .015, 0xc9973f, L.plain); m.box(0, .16, 0, W * 2 - .06, .04, H * 2 - .06, 0x1d5f74, L.plain);
  for (let i = 0; i < 26; i++) m.ball((m.R() - .5) * 2.1, .185, (m.R() - .5) * 1.25, .03 + m.R() * .035, .018, .03 + m.R() * .03, [0x6f8a86, 0x9ab0a4, 0x4d6e72, 0xc9c0a4][m.R() * 4 | 0], L.plain, { n: 4, seg: 7 }); m.push(.82, .19, -.42); for (let i = 0; i < 6; i++) m.tube([[i * .03, 0, 0], [i * .035 + .02, .1, .02], [i * .03 - .02, .2, .05]], t => .012 * (1 - t) + .003, 0x3f8a4c, L.plain, 4); m.pop();
  /* a bowl for what you catch, on a stool beside the tub */
  m.cyl(1.72, 0, .42, .2, .2, .40, WOOD, L.wood, { seg: 12 }); m.lathe(1.72, .41, .42, [[.05, 0], [.12, .02], [.23, .12], [.27, .22], [.25, .22], [.21, .13], [.1, .05], [0, .045]], 22, 0x3f7fa8, L.plain, { cf: (q, c) => q > .35 && q < .52 ? C(CREAM) : c }); m.lathe(1.72, .57, .42, [[0, 0], [.225, 0]], 18, 0x2f8c9c, L.plain, { k: 20 }); return m.geo();
}
function goldfish() {
  const m = new MB(504), c = C(0xffffff), body = un(.05, ell(0, .3, .06, .115, .145, .25), ell(0, .29, .24, .085, .095, .10));
  blob(m, body, { lo: [-.16, .1, -.24], hi: [.16, .5, .38], res: .034, c, l: L.wave, ur: 5, vr: 7 });
  const fin = (f, k) => { m.grid(7, 5, f, c, L.wave, { k }); m.grid(7, 5, f, tint(c, .9), L.wave, { k, flip: true }); }; for (const s of [-1, 1]) fin((u, v) => [s * (.015 + v * .13 + u * .02), .3 + (u - .5) * (.06 + v * .30), -.17 - v * .30 - Math.abs(u - .5) * .14, .03, .03], 8);
  fin((u, v) => [0, .42 + v * .11 * Math.sin(u * 2.6 + .3), .16 - u * .30 - v * .05, .03, .03], 0); for (const s of [-1, 1]) { fin((u, v) => [s * (.085 + v * .15 * Math.sin(.5 + u * 2.3)), .24 - v * .05, .15 - u * .13 - v * .06, .03, .03], 0); m.ball(s * .088, .325, .245, .026, .034, .034, 0x15100e, L.plain, { n: 5, seg: 8 }); m.ball(s * .105, .337, .258, .009, .010, .010, 0xffffff, L.plain, { n: 3, seg: 5, e: 1 }); }
  return m.geo();
}
function scoop() { const m = new MB(505); m.lathe(0, 0, 0, [[.178, -.012], [.202, 0], [.178, .014], [.172, 0], [.178, -.012]], 30, 0xe05a48, L.plain); m.tube([[0, 0, .19], [0, .05, .34], [0, .13, .62]], t => .016 + t * .008, 0xe05a48, L.plain, 7); return m.geo(); }
function pegs() {
  const m = new MB(506); m.box(0, .22, .40, 2.3, .44, .56, WOOD); m.box(0, .455, .40, 2.36, .04, .62, C(RED), L.cloth); m.box(0, .29, -.18, 2.3, .58, .66, tint(C(WOOD), .85)); m.box(0, .595, -.18, 2.36, .04, .70, C(INDIGO), L.wave); for (const s of [-1, 1]) m.box(s * 1.0, .95, -.62, .07, 1.9, .07, DARK); m.box(0, 1.86, -.62, 2.2, .07, .09, DARK);
  for (const x of [-.72, 0, .72]) peg(m, x, .475, .42, 0xf2c14e); return m.geo();
}
function peg(m, x, y, z, c, h = .24) { m.cyl(x, y, z, .075, .06, .04, DARK, L.wood, { seg: 14 }); m.cyl(x, y + .03, z, .026, .020, h, 0xe8cfa0, L.wood, { seg: 10 }); m.ball(x, y + h + .05, z, .042, .042, .042, c, L.plain, { n: 6, seg: 12 }); }
function table() { const m = new MB(507); m.lathe(0, 0, 0, [[0, 0], [.50, 0], [.52, .02], [.50, .045], [0, .05]], 34, CREAM, L.plain, { cf: (q, c, th) => q > .55 && q < .9 ? C(0x3f7fa8) : c }); for (let i = 0; i < 4; i++) { const a = i * 1.5708; peg(m, Math.sin(a) * .36, .045, Math.cos(a) * .36, 0x7fc4e8, .2); } m.ball(0, .09, 0, .1, .07, .1, 0xc9973f, L.plain); return m.geo(); }
function bell() { const m = new MB(508); m.tube([[-.12, .78, 0], [-.05, .42, 0], [0, .30, 0]], .008, DARK, L.plain, 5); m.tube([[.12, .78, 0], [.05, .42, 0], [0, .30, 0]], .008, DARK, L.plain, 5); m.box(0, .02, 0, .30, .03, .30, tint(C(WOOD), 1.2)); peg(m, 0, .03, 0, 0xffd24a, .18); m.lathe(0, -.02, 0, [[.0, -.12], [.075, -.12], [.06, -.03], [.03, 0], [0, 0]], 14, 0xe0aa3c, L.plain); return m.geo(); }
function ring() { const m = new MB(509); m.lathe(0, 0, 0, [[.088, 0], [.10, -.013], [.113, 0], [.10, .013], [.088, 0]], 26, 0xffffff, L.plain, { cf: (q, c, th) => Math.floor(th / 6.284 * 8) % 2 ? C(0xe0553f) : C(0xfff1d6) }); return m.geo(); }
function taiko(c, s) {
  const m = new MB(510 + c), wood = C(0x8a3426), R = .42 * s, H = .74 * s; m.push(0, 0, 0); for (const q of [-1, 1]) { m.tube([[q * R * .95, 0, .28], [q * R * .8, .34, -.02], [q * R * .62, .62, -.26]], .04, DARK, L.wood, 6); m.tube([[q * R * .95, 0, -.34], [q * R * .85, .3, 0]], .04, DARK, L.wood, 6); } m.box(0, .16, .1, R * 1.9, .06, .06, DARK); m.pop();
  m.push(0, .42, -.02, 0, 1, .78); const pr = []; for (let i = 0; i <= 10; i++) { const t = i / 10; pr.push([R * (.86 + .20 * Math.sin(t * Math.PI)), t * H]); } m.lathe(0, 0, 0, pr, 30, wood, L.wood); for (const y of [.015, H - .03]) { m.lathe(0, y, 0, [[R * .86, -.02], [R * .93, .0], [R * .93, .045], [R * .86, .06]], 30, tint(wood, .55), L.plain); for (let i = 0; i < 26; i++) { const a = i / 26 * 6.283; m.ball(Math.cos(a) * R * .945, y + .022, Math.sin(a) * R * .945, .018, .018, .018, 0xe0b04c, L.plain, { n: 3, seg: 6 }); } }
  m.lathe(0, H + .012, 0, [[R * .9, 0], [R * .84, .014], [R * .5, .016], [R * .3, .016], [0, .016]], 30, C(0xf2e4c6), L.plain, { cf: (q, c0) => q > .7 ? C([0xd9503a, 0x3f7fa8][c]) : q < .28 ? tint(c0, .8) : c0 }); m.pop(); return m.geo();
}
function boat() { const m = new MB(512); for (const s of [1, -1]) m.grid(12, 4, (u, v) => { const t = (u * 2 - 1) * .985, w = .27 * Math.pow(1 - Math.pow(Math.abs(t), 2.4), .7); return [s * w * Math.sqrt(v), -.05 + v * .15 + Math.pow(Math.abs(t), 3) * .12, t * .56, t, v]; }, C(0xf2dcae), L.plain, { flip: s < 0 }); m.grid(12, 2, (u, v) => { const t = (u * 2 - 1) * .9, w = .25 * Math.pow(1 - Math.pow(Math.abs(t), 2.4), .7); return [(v * 2 - 1) * w, .055, t * .5, t, v]; }, C(0x9a6a44), L.wood, {}); const P = C(0xffb45c); m.lathe(0, .07, 0, [[.13, 0], [.155, .03], [.165, .16], [.155, .30], [.12, .33], [0, .335]], 6, P, L.plain, { e: 4.6, cf: (q, c) => tint(c, .5 + .7 * Math.sin(Math.min(1, .25 + q * .8) * 2.6)) }); for (let i = 0; i < 6; i++) { const a = i * 1.0472; m.tube([[Math.cos(a) * .16, .06, Math.sin(a) * .16], [Math.cos(a) * .17, .23, Math.sin(a) * .17], [Math.cos(a) * .145, .39, Math.sin(a) * .145]], .008, DARK, L.plain, 4); } return m.geo(); }

/* shallow water in the tub: caustics below, lamps on top. wear: the holes that open in wet paper */
const waterMat = () => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uTime: U.uTime, uP: { value: new THREE.Vector4(0, 0, 0, 0) } }, vertexShader: 'varying vec2 q; void main(){ q=position.xz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: `precision highp float; varying vec2 q; uniform float uTime; uniform vec4 uP; ${NOISE} float ca(vec2 p){ vec2 B=vec2(999.); float a=vn(p*4.2+vec2(uTime*.35,uTime*.2),B),b=vn(p*4.6-vec2(uTime*.28,-uTime*.31)+20.,B); return pow(1.-abs(a-b)*2.2,9.); }
    void main(){ float d=length(q-uP.xy),rg=sin(d*46.-uP.z*15.)*exp(-d*3.4)*exp(-uP.z*2.4)*uP.w; vec2 p=q+rg*.03; vec3 c=mix(vec3(.02,.13,.17),vec3(.03,.24,.27),vn(p*1.6+uTime*.05,vec2(999.))); float k=ca(p); c+=vec3(.42,.62,.50)*k*.42; float gl=smoothstep(.62,.9,vn(vec2(p.x*2.2+uTime*.12,p.y*9.-uTime*.3),vec2(999.))); c+=vec3(1.1,.62,.25)*gl*.16+vec3(.7,.9,.9)*max(rg,0.)*.5; vec2 e=vec2(1.12,.68)-abs(q); float ed=smoothstep(.07,0.,min(e.x,e.y)); gl_FragColor=vec4(c+vec3(.10,.16,.15)*ed,.30+k*.22+gl*.12+ed*.2); }` });
const paperMat = () => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uW: { value: 0 } }, vertexShader: 'varying vec2 q; void main(){ q=position.xz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: `precision highp float; varying vec2 q; uniform float uW; ${NOISE} void main(){ float n=vn(q*22.+7.,vec2(999.))*.6+vn(q*60.,vec2(999.))*.4, r=length(q)/.176; float h=n*.75+r*.28; if(h<(uW-.45)*1.55) discard; float rim=smoothstep((uW-.45)*1.55+.10,(uW-.45)*1.55,h)*step(.45,uW); vec3 c=mix(vec3(1.05,.98,.84),vec3(.50,.60,.58),clamp(uW*1.1,0.,1.)*.75); c*=.92+.16*n; gl_FragColor=vec4(c-rim*.3,mix(.88,.62,uW)); }` });

const CSS = `#fest{position:fixed;inset:0;z-index:7;display:none;touch-action:none;cursor:crosshair}#fest.on{display:block}#fest .fh{position:absolute;left:0;right:0;top:calc(14px + var(--t));text-align:center;pointer-events:none;display:grid;justify-items:center;gap:8px}#fest .fh h3{font:500 25px/1.15 var(--kiwi);color:var(--ink);border:14px solid transparent;border-image:var(--f-paper) 18 fill/14px;padding:2px 16px 4px}#fest .fh p{font-size:15px;color:var(--cream);max-width:min(560px,calc(100vw - 130px));border:9px solid transparent;border-image:var(--f-cloth) 18 fill/10px;padding:0 6px}#fest.go .fh p{opacity:0;transition:opacity .17s 5s}
#fest .fx{position:absolute;right:calc(16px + var(--r));top:calc(14px + var(--t));width:48px;height:48px;padding:14px;background:var(--cloth);color:var(--cream);box-shadow:inset 0 0 0 1.5px var(--brass)}#fest .fx:hover{background:var(--cloth2)}
#fest .fs{position:absolute;left:50%;bottom:calc(20px + var(--b));transform:translateX(-50%);display:flex;gap:16px;align-items:center;padding:0 10px;border:11px solid transparent;border-image:var(--f-cloth) 18 fill/12px;color:var(--cream);pointer-events:none;font-weight:800}#fest .fs b{font-size:24px;color:var(--gold);font-variant-numeric:tabular-nums;min-width:1.2em;text-align:center}#fest .fs small{color:var(--dim);font-size:15px}#fest .fs u{display:block;width:118px;height:9px;border-radius:5px;background:var(--well);overflow:hidden;text-decoration:none}#fest .fs u i{display:block;height:100%;background:var(--gold);border-radius:5px}#fest .fs:empty{display:none}
#fest .fr{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:min(370px,90vw);padding:4px 10px 6px;border:16px solid transparent;border-image:var(--f-paper) 18 fill/16px;color:var(--ink);text-align:center;display:none;cursor:default;filter:drop-shadow(0 14px 26px rgba(8,12,20,.45))}#fest.end .fr{display:block}#fest.end .fh{visibility:hidden}#fest .fr h3{font:500 27px/1.15 var(--kiwi);color:var(--ink)}#fest .fr .st3{display:flex;justify-content:center;gap:8px;margin:12px 0 6px}#fest .fr .st3 .ic{width:46px;height:46px;margin:0;opacity:.18}#fest .fr .st3 .on{opacity:1;animation:pop .17s 2 alternate}#fest .fr p{margin:6px 0;color:var(--soft)}#fest .fr p b{font-size:20px;color:var(--ink)}
#fest .dr{position:absolute;left:50%;top:calc(120px + var(--t));transform:translateX(-50%);display:none;gap:10px;pointer-events:none;padding:2px 6px;border:11px solid transparent;border-image:var(--f-cloth) 18 fill/12px}#fest.drum .dr{display:flex}#fest .dr i{width:34px;height:34px;border-radius:50%;border:2px dashed rgba(255,243,218,.3);transition:transform .1s,opacity .16s}#fest .dr .d{border:3px solid #ff9a78;background:var(--red)}#fest .dr .k{border:3px solid #8fd0f4;background:#2a628c}#fest .dr .off{opacity:.3}#fest .dr .hit{box-shadow:0 0 0 3px var(--gold);opacity:1}#fest .dr .miss{opacity:.14}#fest .dr .now{transform:scale(1.18)}
#fest .pad{position:absolute;bottom:calc(96px + var(--b));width:112px;height:112px;border-radius:50%;display:none;font:800 18px var(--zen);color:#fff}#fest.drum .pad{display:block}#fest .pad kbd{display:block;margin:4px auto 0;width:30px}.touch #fest .pad kbd{display:none}#fest .pd{left:calc(50% - 250px);background:var(--red);box-shadow:0 0 0 4px #ff9a78}#fest .pk{right:calc(50% - 250px);background:#2a628c;box-shadow:0 0 0 4px #8fd0f4}@media(max-width:640px){#fest .pd{left:20px}#fest .pk{right:20px}#fest .fh h3{font-size:22px}#fest .fh{justify-items:start;left:10px;right:70px;text-align:left}#fest .fh p{max-width:none}#fest .dr{gap:6px;padding:0}#fest .dr i{width:27px;height:27px}}@media(max-height:480px){#fest .pad{bottom:20px;width:92px;height:92px}#fest.drum .dr{top:104px}#fest .fs{bottom:8px;border-width:7px}#fest.drum .fs{gap:9px;padding:0 4px}#fest.drum .fs u{width:60px}#fest .fh{top:6px;gap:4px}#fest .fh h3{font-size:20px;border-width:10px;padding:0 14px 2px}#fest .fr h3{font-size:23px}#fest .fr .st3{margin:4px 0 2px}#fest .fr .st3 .ic{width:36px;height:36px}#fest .fr p{margin:3px 0}#fest .fr .big{margin-top:6px;min-height:42px}}`;

export function initFest(G) {
  const { S, world, player, sparks, decals, sfx, audio, camera, toast, banner, save, hud, COIN } = G, $ = id => document.getElementById(id), scene = world.scene; { const e = document.createElement('style'); e.textContent = CSS; document.head.append(e); }
  S.fest = S.fest && typeof S.fest === 'object' ? S.fest : {};
  const solid = surf('solid', { nocut: true }), base = world.groundY(BOOTH.x, BOOTH.z), grp = new THREE.Group(); grp.position.set(BOOTH.x, base, BOOTH.z); scene.add(grp);
  const mesh = (geo, mat = solid, to = grp, cast = true) => { const m = new THREE.Mesh(geo, mat); m.castShadow = cast; m.receiveShadow = true; to.add(m); return m; }, set = () => { const g = new THREE.Group(); g.visible = false; grp.add(g); return g; };
  const front = mesh(stand()), boxes = mesh(packed()), sets = { fish: set(), rings: set(), drum: set() };
  /* goldfish */
  mesh(tub(), solid, sets.fish); const wm = waterMat(), water = mesh(new THREE.PlaneGeometry(2.24, 1.36).rotateX(-Math.PI / 2), wm, sets.fish, false); water.position.y = .47; water.layers.set(1); water.renderOrder = 1; const school = new Crowd(goldfish(), 18, scene); school.m.castShadow = false;
  const net = new THREE.Group(); mesh(scoop(), solid, net, false); const pm = paperMat(), paper = mesh(new THREE.CircleGeometry(.176, 28).rotateX(-Math.PI / 2), pm, net, false); paper.layers.set(1); paper.renderOrder = 2; net.visible = false; sets.fish.add(net);
  /* rings */
  mesh(pegs(), solid, sets.rings); const turn = mesh(table(), solid, sets.rings); turn.position.set(0, .615, -.18); const swing = mesh(bell(), solid, sets.rings); swing.position.set(0, 1.08, -.62); const rings = new THREE.InstancedMesh(ring(), solid, 9); rings.setColorAt(0, new THREE.Color(1, 1, 1)); rings.count = 0; rings.frustumCulled = false; rings.castShadow = false; sets.rings.add(rings);
  /* drums */
  const theirs = mesh(taiko(1, .92), solid, sets.drum), ours = mesh(taiko(0, 1), solid, sets.drum); theirs.position.set(-.75, 0, -.28); ours.position.set(.72, 0, .42);
  /* boats, out on the harbour */
  const fleet = new THREE.InstancedMesh(boat(), solid, 40); fleet.frustumCulled = false; fleet.castShadow = false; fleet.count = 0; fleet.visible = false; fleet.setColorAt(0, new THREE.Color(1, 1, 1)); fleet.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(fleet);

  const ui = document.createElement('div'); ui.id = 'fest'; ui.innerHTML = '<div class="fh"><h3></h3><p></p></div><div class="dr"></div><button class="pad pd" aria-label="Skin">Skin<kbd>A</kbd></button><button class="pad pk" aria-label="Rim">Rim<kbd>D</kbd></button><div class="fs"></div><button class="fx" aria-label="Leave" title="Leave (Esc)"><svg viewBox="0 0 20 20"><path d="m3 3 14 14M17 3 3 17" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg></button><div class="fr"></div>'; document.body.append(ui); const q = s => ui.querySelector(s), bar = q('.fs');
  let on = null, night = 0, tonight = null, clock = 0; const held = new Set(), ptr = { x: 0, y: 0, down: false, seen: false }, scores = new Map(), M = new THREE.Matrix4(), Qn = new THREE.Quaternion(), Eu = new THREE.Euler(), P3 = new THREE.Vector3(), S3 = new THREE.Vector3(), col = new THREE.Color(), O3 = new THREE.Vector3();

  /* it opens in the golden hour and packs up in the small hours; a round already begun is played to its end */
  let today = null; const hour = () => (S.time % 960) / 80, isOpen = () => { const h = hour(); return h >= 4.7 && h < 9.8; };
  function dusk(n) { night = n; today = festOf(n); scores.clear(); setup(); }
  function setup() {
    tonight = isOpen() ? today : null; if (on && on.f !== tonight) leave(); for (const k in sets) sets[k].visible = tonight?.id === k; boxes.visible = !tonight || tonight.id === 'boats'; if (tonight?.id === 'fish') shoal(); else { school.begin(); school.end(); }
  }
  const place = f => f.id === 'boats' ? PIER : { x: BOOTH.x, z: BOOTH.z + 1.75 }, near = (o, r) => Math.hypot(player.x - o.x, player.z - o.z) < r;
  const nights = () => { for (let k = 1; k < 4; k++) { const f = festOf(night + k); if (f) return [f, k]; } return [FESTS[0], 3]; };
  const word = () => { if (today && hour() < 4.7) return `<b>${today.n}</b> this evening, ${today.in}. It begins when the light turns gold.`; if (tonight) return `<b>${tonight.n}</b> tonight, ${tonight.in}.`; const [f, k] = nights(); return `<b>${f.n}</b> ${k === 1 ? 'tomorrow evening' : `in ${k} days`}, ${f.in}.`; };
  function prompt() {
    if (on || G.mode() !== 'surface') return null; if (tonight && near(place(tonight), tonight.id === 'boats' ? 3 : 1.7)) return [ic('star') + tonight.act, () => start(tonight)];
    if (near({ x: BOOTH.x, z: BOOTH.z + 1.4 }, 1.4)) return [tonight ? 'Read the board' : 'Read the festival board', () => toast(word())]; return null;
  }

  /* ---- a round of whatever is on ---- */
  function start(f) {
    if (on) return; on = { f, t: 0, go: false, score: 0, bx: player.x, bz: player.z, by: player.ry, d: GAMES[f.id].init() }; const [sx, sz, sr] = GAMES[f.id].stand; const o = f.id === 'boats' ? PIER : BOOTH; player.x = o.x + sx; player.z = o.z + sz; player.ry = player.face = sr; player.emT = 0; held.clear(); ptr.down = false; ptr.seen = false;
    document.body.classList.add('scenic', 'festive'); ui.className = 'on ' + f.id; q('.fh h3').textContent = f.n; q('.fh p').innerHTML = f.rule.join('<br>'); bar.innerHTML = '<small>Press to begin</small>'; G.still(); sfx.open(); G.did('look');
  }
  function begin() { on.go = true; on.t = 0; ui.classList.add('go'); sfx.tick(); GAMES[on.f.id].go?.(on.d); }
  function leave() { if (!on) return; const id = on.f.id; GAMES[id].quit?.(on.d); player.x = on.bx; player.z = on.bz; player.ry = player.face = on.by; on = null; ui.className = ''; document.body.classList.remove('scenic', 'festive'); hud(); }
  function finish() {
    const { f, score } = on; on.over = true; on.go = false; const stars = f.stars.filter(s => score >= s).length, r = S.fest[f.id] ||= { best: 0, n: 0 }; if (r.on !== night) { r.on = night; r.paid = 0; r.s = 0; } const c = Math.max(0, score * f.pay - r.paid), up = Math.max(0, stars - r.s); r.paid = Math.max(r.paid, score * f.pay); const rec = score > r.best; r.best = Math.max(r.best, score); r.n++; S.coins += c; const gift = up && stars === 3 ? 'lantern' : up && stars === 2 ? 'ember' : up ? 'fish' : null; r.s = Math.max(r.s, stars); if (gift) S.inv[gift] += up;
    G.did('fest'); G.act('m', FESTS.indexOf(f), score, stars); if (score > (scores.get('me')?.score ?? -1)) scores.set('me', { name: 'You', score }); const line = [...scores.values()].sort((a, b) => b.score - a.score).slice(0, 4), say = ['It was lovely all the same', 'Not bad at all', 'The crowd liked that', 'They will talk about this one'][stars];
    q('.fr').innerHTML = `<h3>${say}</h3><div class="st3">${[0, 1, 2].map(() => ic('star')).join('')}</div><p><b>${score}</b> ${f.unit}${rec && r.n > 1 ? ', your best yet' : r.best > score ? `. Best ${r.best}` : ''}</p>${line.length > 1 ? `<p>${line.map(l => `${l.name} ${l.score}`).join(', ')}</p>` : ''}<p>${c ? `+${c} ${COIN}` : ''}${gift ? ` &nbsp; +${up} ${ic(gift)}` : ''}</p><button class="big" data-a="again">Once more</button><button class="big alt" data-a="done">Done</button>`; bar.innerHTML = ''; ui.classList.add('end'); audio.chime();
    for (let i = 0; i < stars; i++) setTimeout(() => { const s = ui.querySelectorAll('.st3 .ic')[i]; if (s) { s.classList.add('on'); sfx.tile(2 + i * 2); } }, 380 + i * 300); if (stars > 1) { world.cheer(stars); for (let i = 0; i < stars * 2; i++) setTimeout(() => world.firework(sparks, player.x + (Math.random() - .5) * 24, player.z + (f.id === 'boats' ? 26 : -20) - Math.random() * 8, [0xffb050, 0xff6a8a, 0x8fe8ff][i % 3]), 700 + i * 330); } save();
  }
  function again() { const f = on.f; GAMES[f.id].quit?.(on.d); on.over = false; on.t = 0; on.score = 0; on.d = GAMES[f.id].init(); ui.classList.remove('end', 'go'); begin(); }
  q('.fr').onclick = e => { const b = e.target.closest('[data-a]'); if (b) b.dataset.a === 'again' ? again() : leave(); }; q('.fx').onclick = leave;
  const score = n => { on.score += n; const b = bar.querySelector('b'); if (b) { b.textContent = on.score; } };
  const show = (left, note, name = on.f.unit) => { if (bar.dataset.k !== name + on.f.id || !bar.querySelector('b')) { bar.dataset.k = name + on.f.id; bar.innerHTML = `<b></b><small>${name}</small><u><i></i></u><small class="nt"></small>`; } bar.children[0].textContent = on.score; bar.children[2].firstChild.style.width = clamp(left) * 100 + '%'; if (bar.children[3].textContent !== note) bar.children[3].innerHTML = note; };

  /* input goes to the game while it runs, and nowhere else */
  const stop = e => { if (e.cancelable) e.preventDefault(); e.stopImmediatePropagation(); };
  function down() { if (on.over) return; if (!on.go) return begin(); ptr.down = true; GAMES[on.f.id].down?.(on.d); } function up() { if (!on) return; if (ptr.down) { ptr.down = false; if (on.go) GAMES[on.f.id].up?.(on.d); } }
  addEventListener('keydown', e => { if (!on) return; stop(e); const k = e.key.toLowerCase(); if (e.repeat) return; if (k === 'escape') return leave(); if (on.over) { if (k === 'e' || k === 'enter') again(); return; } held.add(k); if (on.go && GAMES[on.f.id].key?.(on.d, k)) return; if (k === 'e' || k === ' ' || k === 'enter') down(); else if (!on.go && !['shift', 'alt', 'control', 'meta', 'tab'].includes(k)) begin(); }, true);
  addEventListener('keyup', e => { if (!on) return; const k = e.key.toLowerCase(); held.delete(k); if (k === 'e' || k === ' ' || k === 'enter') up(); }, true);
  const aim = e => { ptr.x = e.clientX / innerWidth * 2 - 1; ptr.y = 1 - e.clientY / innerHeight * 2; ptr.seen = true; ptr.touch = e.pointerType !== 'mouse'; };
  ui.addEventListener('pointerdown', e => { if (!on || e.target.closest('.fr,.fx')) return; e.preventDefault(); aim(e); const p = e.target.closest('.pad'); if (p && on.go) return GAMES.drum.beat(on.d, p.classList.contains('pk') ? 1 : 0); down(); }); ui.addEventListener('pointermove', e => on && aim(e)); ui.addEventListener('pointerup', up); ui.addEventListener('pointercancel', up);
  /* where the pointer meets a level y above the ground */
  function hitAt(y) { O3.setFromMatrixPosition(camera.matrixWorld); P3.set(ptr.x, ptr.y, .5).unproject(camera).sub(O3); const t = (y - O3.y) / P3.y; return [O3.x + P3.x * t, O3.z + P3.z * t]; }
  const wasd = () => [(held.has('d') || held.has('arrowright') ? 1 : 0) - (held.has('a') || held.has('arrowleft') ? 1 : 0), (held.has('s') || held.has('arrowdown') ? 1 : 0) - (held.has('w') || held.has('arrowup') ? 1 : 0)];

  /* fish live in the tub all night, whether anyone plays or not */
  let fish = []; const KINDS3 = [{ v: 1, w: .15, s: .52, sp: .20, dye: [.86, .13, .03] }, { v: 2, w: .20, s: .62, sp: .17, dye: [.95, .72, .52] }, { v: 3, w: .11, s: .42, sp: .34, dye: [1.0, .52, .03] }];
  const newFish = k => ({ k: KINDS3[k], x: (Math.random() - .5) * 1.9, z: (Math.random() - .5) * 1.05, a: Math.random() * 6.28, turn: 0, tt: 0, run: 0, up: 0, got: 0, ph: Math.random() * 6 }); function shoal() { fish = Array.from({ length: 13 }, (_, i) => newFish(i < 8 ? 0 : i < 11 ? 1 : 2)); }
  function swim(dt, play) {
    for (const f of fish) {
      if (f.got) { f.up += dt * 1.6; continue; } if ((f.tt -= dt) < 0) { f.tt = .5 + Math.random() * 1.4; f.turn = (Math.random() - .5) * 2.4; } f.run = Math.max(0, f.run - dt); const sp = f.k.sp * (f.run > 0 ? 4.2 : 1); f.a += f.turn * dt; const nx = f.x + Math.sin(f.a) * sp * dt, nz = f.z + Math.cos(f.a) * sp * dt; const ex = Math.abs(nx) - .98, ez = Math.abs(nz) - .54; if (ex > 0 || ez > 0) { let d = Math.atan2(-f.x, -f.z) - f.a; d = Math.atan2(Math.sin(d), Math.cos(d)); f.a += d * Math.min(1, dt * 7); }
      f.x = clamp(nx, -1.04, 1.04); f.z = clamp(nz, -.60, .60); f.ph += dt * (3 + sp * 9); for (const o of fish) if (o !== f && !o.got) { const dx = f.x - o.x, dz = f.z - o.z, d = Math.hypot(dx, dz); if (d < .16 && d > .001) { f.x += dx / d * dt * .12; f.z += dz / d * dt * .12; } }
    }
    school.begin(); for (const f of fish) { let x = f.x, z = f.z, y = .185, s = f.k.s, a = f.a + Math.sin(f.ph) * (f.run > 0 ? .34 : .16); if (f.got) { const t = Math.min(1, f.up), i = f.slot; x = lerp(f.gx, 1.72 + Math.sin(i * 2.1 + clock * .5) * .10, t); z = lerp(f.gz, .42 + Math.cos(i * 2.1 + clock * .5) * .10, t); y = lerp(.4, .40, t) + Math.sin(t * Math.PI) * .75; s *= lerp(1, .62, t); a = t < 1 ? f.a + t * 9 : i * 2.1 + clock * .5 + 1.6; if (t >= 1 && i > 5) continue; if (t >= 1 && !f.in) { f.in = true; sfx.splash(); } } school.put(BOOTH.x + x, base + y, BOOTH.z + z, a, s, f.ph, 0, 0, 0, 0, { dye: f.k.dye }); } school.end();
  }

  const GAMES = {
    fish: {
      stand: [-1.72, .55, 1.45], cam: () => frame(BOOTH.x + .22, base + .45, BOOTH.z + .06, .02, 1.02, 1.62, 1.12),
      init() { shoal(); wm.uniforms.uP.value.w = 0; net.visible = true; return { x: 0, z: .1, y: .78, ph: 0, wear: 0, papers: 3, left: 45, vx: 0, vz: 0, n: 0, torn: 0 }; },
      quit() { net.visible = false; },
      down(d) { if (d.torn > 0 || d.ph) return; d.ph = 1; d.pt = 0; d.wear += .07; const u = wm.uniforms.uP.value; u.set(d.x, d.z, 0, 1); sfx.tap(); for (const f of fish) { const r = Math.hypot(f.x - d.x, f.z - d.z); if (r < .42 && !f.got) { if (r > .15) { f.run = .55; f.a = Math.atan2(f.x - d.x, f.z - d.z); } else f.tt = .3; } } },
      up(d) { d.want = true; },
      step(d, dt) {
        d.left -= dt; const [kx, kz] = wasd(); let gx = d.x, gz = d.z; if (kx || kz) { ptr.seen = false; gx = d.x + kx * .5; gz = d.z + kz * .5; } else if (ptr.seen) { const [a, b] = hitAt(base + .47); gx = a - BOOTH.x; gz = b - BOOTH.z - (ptr.touch ? .22 : 0); } gx = clamp(gx, -1.0, 1.0); gz = clamp(gz, -.55, .55); const k = 1 - Math.exp(-dt * (d.ph ? 2.2 : 9)), ox = d.x, oz = d.z; d.x += (gx - d.x) * k; d.z += (gz - d.z) * k; const sp = Math.hypot(d.x - ox, d.z - oz) / Math.max(dt, .001);
        if (d.torn > 0) { d.torn -= dt; if (d.torn <= 0) { if (d.papers <= 0) return true; d.wear = 0; sfx.pick(); } }
        if (d.ph) { d.pt += dt; if (d.ph === 1) { if (d.pt > .12) { d.wear += dt * (.16 + sp * .22); for (const f of fish) if (!f.got && sp > .5 && Math.hypot(f.x - d.x, f.z - d.z) < .34) f.run = .5; } if ((d.want || !ptr.down) && d.pt > .2 || d.wear >= 1) { d.ph = 2; d.pt = 0; d.want = false; catchUp(d); } } else if (d.pt > .22) d.ph = 0; }
        else if (sp > 1.4) for (const f of fish) if (!f.got && !f.run && Math.hypot(f.x - d.x, f.z - d.z) < .26 && Math.random() < dt * 9) { f.run = .4; f.a = Math.atan2(f.x - d.x, f.z - d.z); }
        if (d.wear >= 1 && d.torn <= 0 && d.ph !== 1) { d.papers--; d.torn = .7; sfx.wrong(); }
        if (d.left <= 0) return true; show(d.left / 45, '<span style="letter-spacing:3px">' + '●'.repeat(Math.max(0, d.papers)) + '<span style="opacity:.25">' + '●'.repeat(3 - Math.max(0, d.papers)) + '</span></span>');
      },
      draw(d) { const y = d.ph === 1 ? lerp(.78, .36, Math.min(1, d.pt / .12)) : d.ph === 2 ? lerp(.36, .78, Math.min(1, d.pt / .2)) : .78 + Math.sin(clock * 2.2) * .01; net.position.set(d.x, y, d.z); net.rotation.set(d.ph === 2 ? -.12 : .05, 0, 0); paper.visible = d.torn <= 0; pm.uniforms.uW.value = clamp(d.wear); if (d.ph !== 1) decals.hold(D.disc, BOOTH.x + d.x, base + .475, BOOTH.z + d.z, .17, 0x0c3038, 0, 0, 0, .35); },
    },
    rings: {
      stand: [-1.75, 1.0, 2.6], cam: () => frame(BOOTH.x, base + .78, BOOTH.z - .1, 0, .50, 1.75, 1.05),
      init: () => ({ x: 0, z: .4, n: 9, fly: [], down: [], wob: .02, stuck: [] }), quit() { rings.count = 0; },
      height: z => z > .10 ? .50 : z > -.44 ? .68 : 1.12, spots() { const o = [-.72, 0, .72].map(x => [x, .50, .42, 1]); for (let i = 0; i < 4; i++) { const a = i * 1.5708 + turn.rotation.y; o.push([Math.sin(a) * .36, .68, -.18 + Math.cos(a) * .36, 2, i]); } o.push([swing.position.x, 1.12, -.62, 5]); return o; },
      down(d) { if (d.n <= 0 || d.fly.length > 1) return; d.n--; const y = this.height(d.az), r = { t: 0, x0: .12, y0: .62, z0: 1.9, x: d.ax, y, z: d.az, i: 8 - d.n }; d.fly.push(r); d.wob = Math.min(.13, d.wob + .035); sfx.swing(0); },
      step(d, dt) {
        const [kx, kz] = wasd(); if (kx || kz) { ptr.seen = false; d.x += kx * dt * .9; d.z += kz * dt * .8; } else if (ptr.seen) { let y = this.height(d.z), a = 0, b = 0; for (let i = 0; i < 3; i++) { [a, b] = hitAt(base + y); y = this.height(b - BOOTH.z); } const k = 1 - Math.exp(-dt * 14); d.x += (a - BOOTH.x - d.x) * k; d.z += (b - BOOTH.z - (ptr.touch ? .12 : 0) - d.z) * k; }
        d.x = clamp(d.x, -1.0, 1.0); d.z = clamp(d.z, -.70, .62); d.wob = Math.max(.022, d.wob - dt * .035); d.ax = d.x + Math.sin(clock * 2.3) * d.wob; d.az = d.z + Math.sin(clock * 3.1 + 1) * d.wob * .8;
        for (let i = d.fly.length - 1; i >= 0; i--) { const r = d.fly[i]; r.t += dt / .52; if (r.t < 1) continue; d.fly.splice(i, 1); let best = null, bd = 9; for (const p of this.spots()) { const q0 = Math.hypot(p[0] - r.x, p[2] - r.z); if (q0 < bd) { bd = q0; best = p; } } const wx = BOOTH.x + r.x, wz = BOOTH.z + r.z;
          if (bd < .088) { const old = d.stuck.filter(s => s.p === best[3] && s.k === best[4] && (best[3] !== 1 || Math.abs(s.x - best[0]) < .1)).length; d.stuck.push({ i: r.i, p: best[3], k: best[4], x: best[0], h: old }); score(best[3]); sfx.clink(1.4); audio.note(best[3] === 5 ? 6 : best[3] * 2); G.say(wx, base + best[1] + .55, wz, '+' + best[3], best[3] === 5 ? 'crit' : 'big'); sparks.burst(wx, base + best[1] + .2, wz, best[3] === 5 ? 0xffd24a : 0xffb060, best[3] * 6 + 6, 1.8, .6, .10, 4); if (best[3] === 5) world.cheer(1); }
          else { const a = bd < .19 ? Math.atan2(r.x - best[0], r.z - best[2]) : 0, k = bd < .19 ? 1 : 0; d.down.push({ i: r.i, x: r.x, z: r.z, y: r.y - .02, vx: Math.sin(a) * .8 * k, vz: Math.cos(a) * .8 * k + .25, vy: k ? 1.1 : .5, rx: 0, t: 0 }); sfx[k ? 'clink' : 'tap'](.7); } }
        for (const r of d.down) { r.t += dt; const fl = Math.abs(r.x) < 1.15 && r.z < .70 && r.z > -.95 ? this.height(r.z) - .015 : .02; r.vy -= dt * 6; r.y += r.vy * dt; if (r.y < fl) { r.y = fl; r.vy = Math.abs(r.vy) > .5 ? -r.vy * .35 : 0; r.vx *= .6; r.vz *= .6; } r.x += r.vx * dt; r.z += r.vz * dt; r.rx = Math.min(1, r.t) * 0; }
        show(d.n / 9, `${d.n} ring${d.n === 1 ? '' : 's'}`); if (d.n <= 0 && !d.fly.length) { d.end = (d.end || 0) + dt; if (d.end > .9) return true; }
      },
      draw(d) {
        const at = (i, x, y, z, rx, ry) => { M.compose(P3.set(x, y, z), Qn.setFromEuler(Eu.set(rx, ry, 0)), S3.set(1, 1, 1)); rings.setMatrixAt(i, M); }; for (let i = 0; i < 9; i++) at(i, 0, -5, 0, 0, 0); rings.count = 9;
        for (const s of d.stuck) { let p; if (s.p === 1) p = [s.x, .52, .42]; else if (s.p === 2) { const a = s.k * 1.5708 + turn.rotation.y; p = [Math.sin(a) * .36, .70, -.18 + Math.cos(a) * .36]; } else p = [swing.position.x, 1.14, -.62]; at(s.i, p[0], p[1] + s.h * .028, p[2], .06 * (s.h % 2 ? -1 : 1), s.i); } for (const r of d.down) at(r.i, r.x, r.y, r.z, 0, r.i);
        for (const r of d.fly) { const t = r.t; at(r.i, lerp(r.x0, r.x, t), lerp(r.y0, r.y + .10, t) + Math.sin(t * Math.PI) * .55, lerp(r.z0, r.z, t), Math.sin(t * 9) * .35 * (1 - t), t * 8); } if (d.n > 0 && on.go) { at(9 - d.n, .12 + (d.ax || 0) * .1, .62 + Math.sin(clock * 2) * .015, 1.55, -.5, clock); if (d.ax !== undefined) decals.hold(D.mark, BOOTH.x + d.ax, base + this.height(d.az) + .012, BOOTH.z + d.az, .13, 0xfff0c0, 0, 0, 0, .95); } rings.instanceMatrix.needsUpdate = true; if (rings.instanceColor && !rings.userData.c) { rings.userData.c = 1; for (let i = 0; i < 9; i++) rings.setColorAt(i, col.setRGB(1, 1, 1)); rings.instanceColor.needsUpdate = true; }
      },
    },
    drum: {
      stand: [.80, 1.36, Math.PI], cam: () => frame(BOOTH.x - .02, base + .88, BOOTH.z + .28, -.82, .36, 1.95, 1.42),
      /* eight half-beats called, eight to answer. Harder each round, the same for everyone tonight */
      init() { const R = rng(night * 31 + 5), rounds = [3, 4, 4, 5, 6, 7].map((n, r) => { const s = Array(8).fill(-1), spots = r < 2 ? [0, 2, 4, 6] : [0, 1, 2, 3, 4, 5, 6, 7]; s[0] = 0; let left = n - 1; const pool = spots.filter(i => i && i < 7 + (r > 1 ? 1 : 0)); while (left-- > 0 && pool.length) s[pool.splice(R() * pool.length | 0, 1)[0]] = R() < .4 + r * .02 ? 1 : 0; return s; }); q('.dr').innerHTML = Array(8).fill('<i></i>').join(''); return { rounds, r: 0, t: -1.2, st: null, a: 0, b: 0, last: -1, full: 0 }; },
      quit() {}, STEP: .30,
      row(d, s) { [...q('.dr').children].forEach((e, i) => { const k = d.rounds[d.r][i]; e.className = (k < 0 ? '' : k ? 'k' : 'd') + (k < 0 ? '' : s === 'call' ? ' off' : ''); }); },
      key(d, k) { if (['a', 'arrowleft', 'f', 's'].includes(k)) this.beat(d, 0); else if (['d', 'arrowright', 'j', 'k', ' ', 'e'].includes(k)) this.beat(d, 1); return true; },
      beat(d, k) { audio.drum(k); if (k) sfx.tap(); d.b = 1; d.bk = k; player.swing = player.swingD = .16; player.swingK = k; const x = BOOTH.x + .72, z = BOOTH.z + .62; decals.play(D.ring, x, base + .98, z, k ? .62 : .42, k ? 0x8fd0f4 : 0xff8a6a, .28); if (!d.st) return; const t = d.t - 8 * this.STEP; let bi = -1, bd = .17; d.st.forEach((s, i) => { if (s !== 0) return; const e = Math.abs(t - i * this.STEP); if (d.rounds[d.r][i] === k && e < bd) { bd = e; bi = i; } }); if (bi < 0) return; d.st[bi] = 1; score(1); q('.dr').children[bi].classList.remove('off'); q('.dr').children[bi].classList.add('hit'); sparks.burst(x, base + 1.05, z, k ? 0x8fd0f4 : 0xffa060, bd < .07 ? 12 : 5, 2.2, .45, .11, 3); },
      step(d, dt) {
        d.t += dt; d.a = Math.max(0, d.a - dt * 7); d.b = Math.max(0, d.b - dt * 7); const row = d.rounds[d.r], i = Math.floor(d.t / this.STEP), len = 16; if (d.t < 0) { show(1 - d.r / 6, 'Get ready'); if (!d.shown) { d.shown = true; this.row(d, 'call'); } return; }
        if (i !== d.last) { d.last = i; const els = q('.dr').children; [...els].forEach((e, j) => e.classList.toggle('now', j === i % 8)); if (i < 8 && row[i] >= 0) { d.a = 1; d.ak = row[i]; audio.drum(row[i]); if (row[i]) sfx.tap(); els[i].classList.remove('off'); decals.play(D.ring, BOOTH.x - .75, base + .90, BOOTH.z - .08, row[i] ? .58 : .4, row[i] ? 0x8fd0f4 : 0xff8a6a, .28); } else if (i % 2 === 0 && i < len) sfx.tick(); if (i === 7) { d.st = row.map(k => k < 0 ? 2 : 0); } if (i === 8) [...els].forEach((e, j) => { if (row[j] >= 0 && d.st[j] !== 1) e.classList.add('off'); }); }
        if (d.st && i >= 8) { const t = d.t - 8 * this.STEP; d.st.forEach((s, j) => { if (s === 0 && t - j * this.STEP > .19) { d.st[j] = 3; q('.dr').children[j].classList.add('miss'); } }); } show(1 - (d.r + Math.min(1, d.t / (16 * this.STEP))) / 6, i < 8 ? 'Listen' : i < 16 ? '<span style="color:#ffe2ab">Your turn</span>' : '');
        if (d.t > (len + 1.4) * this.STEP) { if (d.st?.every(s => s === 1 || s === 2)) { d.full++; world.cheer(1); G.say(BOOTH.x, base + 2.2, BOOTH.z, 'Together', 'note'); } if (++d.r >= 6) { d.r = 5; return true; } d.t = -.35; d.last = -1; d.st = null; d.shown = false; }
      },
      draw(d) { theirs.scale.setScalar(1 + d.a * .05); ours.scale.setScalar(1 + d.b * .05); },
    },
    boats: {
      stand: [0, 0, 0], sea: 230, cam: d => { const b = on?.d, z = b ? b.z : PIER.z + 3, x = b ? b.x * .8 : 0, e = Math.min(1, (b?.end || 0) / 2.6), k = e * e * (3 - 2 * e); return frame(PIER.x + x * (1 - k), .5, z + 3.0 - k * 9.5, Math.PI + k * .5, .27 + k * .26, 3.6 + k * 4.6, 3.1 + k * 3.9); },
      init() { const R = rng(night * 77 + 3), o = []; for (let i = 0; i < 26; i++) { const z = PIER.z + 9 + i * 3.7; o.push({ x: clamp(Math.sin(i * .62 + R() * 2) * 3.4 + (R() - .5) * 3, -5.6, 5.6), z, lit: 0, ph: R() * 6, i: -1 }); } fleet.visible = true; return { x: 0, z: PIER.z + 3.4, vx: 0, sp: 1.2, boats: o, tail: [], path: [], end: 0 }; },
      quit() { fleet.visible = false; fleet.count = 0; },
      step(d, dt) {
        let [k] = wasd(); if (!k && ptr.seen && (ptr.down || !ptr.touch)) k = clamp(ptr.x * 2.4, -1, 1); const gust = Math.sin(clock * .7) * .35 + Math.sin(clock * .31 + 2) * .3; d.vx += (k * 3.0 + gust * .8 - d.vx) * (1 - Math.exp(-dt * 1.7)); if (d.end) d.vx *= Math.exp(-dt * 2); d.x = clamp(d.x + d.vx * dt, -6.4, 6.4); d.sp += ((d.end ? 1.1 : 2.35) - d.sp) * Math.min(1, dt * .7); d.z += d.sp * dt; if (!d.path.length || Math.hypot(d.x - d.path[0][0], d.z - d.path[0][1]) > .25) { d.path.unshift([d.x, d.z]); if (d.path.length > 160) d.path.pop(); }
        for (const b of d.boats) { if (b.lit) { b.lit = Math.min(1, b.lit + dt * 1.6); continue; } if (Math.hypot(b.x - d.x, b.z - d.z) < 1.25) { b.lit = .01; b.i = d.tail.length; d.tail.push(b); score(1); audio.note(d.tail.length % 7); sparks.burst(b.x, .5, b.z, 0xffc060, 14, 1.1, .9, .16, -.8); decals.play(D.ring, b.x, .06, b.z, 1.3, 0xffc878, .8); } }
        for (const b of d.tail) { const p = d.path[Math.min(d.path.length - 1, 3 + (b.i + 1) * 4)] || [d.x, d.z], s = (b.i % 2 ? 1 : -1) * (.35 + b.i % 3 * .22), q0 = 1 - Math.exp(-dt * 1.5 * b.lit); b.x += (p[0] + s * (1 + d.end * .9) - b.x) * q0; b.z += (p[1] - b.z) * q0; }
        if ((d.wk = (d.wk || 0) - dt) < 0) { d.wk = .5; decals.play(D.ring, d.x, .05, d.z - .3, .8, 0x9ad0d8, 1.1, 0, 0, .35); } const last = d.boats[d.boats.length - 1].z + 2; if (d.z > last) { d.end += dt; if (d.end > 4.2) return true; } show(1 - (d.z - PIER.z) / (last - PIER.z), d.end ? 'Let them go' : '');
      },
      draw(d) { let n = 0; const put = (x, z, a, lit, ph) => { M.compose(P3.set(x, .02 + Math.sin(clock * 1.6 + ph) * .035, z), Qn.setFromEuler(Eu.set(Math.sin(clock * 1.2 + ph) * .05, a, Math.sin(clock * 1.5 + ph) * .06)), S3.set(1.35, 1.35, 1.35)); fleet.setMatrixAt(n, M); const f = lit > 0 ? (.10 + .9 * lit) * (.95 + Math.sin(clock * 7 + ph * 5) * .05) : .10; fleet.setColorAt(n, col.setRGB(f, f, lit > 0 ? f : .15)); n++; }; put(d.x, d.z, d.vx * .16, 1, 0); for (const b of d.boats) put(b.x, b.z, b.lit ? Math.sin(b.ph) * .2 : b.ph, b.lit, b.ph); fleet.count = n; fleet.instanceMatrix.needsUpdate = true; fleet.instanceColor.needsUpdate = true; },
    },
  };
  function catchUp(d) { let n = 0; for (const f of fish) { if (f.got || n >= 2) continue; if (Math.hypot(f.x - d.x, f.z - d.z) < .165) { if (d.wear + f.k.w > 1.12) { d.wear = 1; f.run = .8; continue; } d.wear += f.k.w; f.got = 1; f.up = 0; f.slot = d.n++; f.gx = f.x; f.gz = f.z; n++; score(f.k.v); G.say(BOOTH.x + f.x, base + 1.0, BOOTH.z + f.z, '+' + f.k.v, f.k.v > 2 ? 'crit' : 'big'); audio.note(f.k.v * 2); fish.push(newFish(Math.random() < .62 ? 0 : Math.random() < .6 ? 1 : 2)); const q0 = fish[fish.length - 1]; q0.x = Math.random() < .5 ? -1 : 1; } } if (n) { sfx.get(); sparks.burst(BOOTH.x + d.x, base + .5, BOOTH.z + d.z, 0x9fe8ff, 12, 1.6, .5, .09, 7); } else sfx.splash(); }
  /* fits what matters into any window: half width and half height that must be in view */
  const fr = {}; function frame(x, y, z, yaw, pitch, hw, hh) { const t = Math.tan(camera.fov * Math.PI / 360); fr.x = x; fr.y = y; fr.z = z; fr.yaw = yaw; fr.pitch = pitch; fr.d = Math.max(hh / t, hw / (t * innerWidth / innerHeight)); return fr; }

  function update(dt, t, paused) {
    clock = t; if (today && !on && !!tonight !== isOpen()) { setup(); if (tonight && !paused) { toast(`<b>${today.n}</b> is starting ${today.in}`); audio.chime(); } } if (!tonight) return; const close = Math.hypot(player.x - BOOTH.x, player.z - BOOTH.z) < 26; if (tonight.id === 'fish') { if (close || on) swim(dt, !!on); else if (school.m.visible) { school.begin(); school.end(); } }
    if (tonight.id === 'rings' && (close || on)) { turn.rotation.y = t * .55; swing.position.x = Math.sin(t * 1.15) * .62; } if (tonight.id === 'fish') { const u = wm.uniforms.uP.value; u.z += dt; }
    if (!on || paused) return; on.t += dt; const g = GAMES[on.f.id]; if (on.go && g.step(on.d, dt)) finish(); if (on) g.draw(on.d);
  }
  /* someone minds the stand: one of the spirits that are drawn anyway */
  function cast(looks, t) { if (!tonight || G.mode() !== 'surface') return; if (tonight.id === 'boats') { if (Math.hypot(player.x - PIER.x, player.z - PIER.z) < 45) looks[0].put(PIER.x + 1.25, world.groundY(PIER.x + 1.25, PIER.z - .8), PIER.z - .8, on ? 0 : -1.2 + Math.sin(t * .4) * .3, 1.12, 0, 0, .3 + Math.sin(t * 1.7) * .2); return; } if (Math.hypot(player.x - BOOTH.x, player.z - BOOTH.z) > 45) return; const dr = tonight.id === 'drum', a = dr ? (on?.d?.a || 0) : 0, side = tonight.id === 'fish' ? -1.72 : 1.68; looks[dr ? 4 % looks.length : 1].put(BOOTH.x + (dr ? -.82 : side), base, BOOTH.z - (dr ? 1.0 : .30), dr ? .1 : side > 0 ? -.75 : .75, 1.12, 0, 0, dr ? 1.0 + a * .9 : Math.sin(t * 1.6) * .25 + .2, 0, 0, { left: dr ? 1.4 - a * .6 : .15, yaw: Math.sin(t * .5) * .3, pitch: 0, mouth: 0 }); }
  /* a friend's score, checked by net.js */
  function heard(p, k, n, s) { if (!tonight || FESTS[k] !== tonight) return; const was = scores.get(p.tag)?.score ?? -1; if (n > was) { scores.set(p.tag, { name: p.name, score: n }); toast(`${p.name}: ${n} ${tonight.unit} at the ${tonight.n.toLowerCase()}`); } }
  /* nobody walks between you and the game while you play */
  const hides = o => !!on && (on.f.id === 'boats' ? Math.hypot(o.x - PIER.x, o.z - PIER.z) < 7 : Math.hypot(o.x - BOOTH.x, o.z - BOOTH.z - 1) < 4.4);
  return { hides, dusk, update, prompt, cast, heard, leave, start: () => tonight && start(tonight), word, where: () => today ? today.in + (tonight ? '' : hour() < 4.7 ? ', from sundown' : ', until the small hours') : '', GAMES, get on() { return on; }, get tonight() { return tonight; }, get fish() { return fish; }, get base() { return base; }, cam: () => GAMES[on.f.id].cam(), dot: () => tonight ? [place(tonight).x, place(tonight).z, tonight.hue] : null, press: down, lift: up, begin, aimAt(x, y) { ptr.x = x; ptr.y = y; ptr.seen = true; }, held };
}

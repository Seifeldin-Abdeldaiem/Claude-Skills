/* Places worth walking to. Each has a model, its own light, and something to do there. */
import * as THREE from 'three';
import { L, lerp, clamp, hyp } from './mb.js';
import { U, VT, surf } from './gfx.js';
import * as A from './build.js';
import * as S from './spotwares.js';

/* r: flattened ground, seat: where you sit (x, z, height, facing), view: camera while you rest (yaw, pitch, distance) */
export const SPOTS = [
  { id: 'bell', n: 'The Evening Bell', x: -23, z: -24.6, r: 0, d: 'A bronze bell in the temple garden. Its note carries to the harbor.', act: 'Ring the bell' },
  { id: 'drum', n: 'Festival Drum', x: 9, z: 19.4, r: 0, d: 'The square drum. Beat it well and the whole market dances.', act: 'Beat the drum' },
  { id: 'tree', n: 'The Spirit Tree', x: -75, z: 11, r: 9.5, d: 'The oldest tree on the island, hung with other people\'s wishes.', act: 'Make a wish', seat: [-71.6, 14.4, .1, -2.4], view: [.75, .10, 9] },
  { id: 'spring', n: 'Bamboo Hot Spring', x: -52, z: -54.5, r: 6.5, d: 'Warm water and bamboo wind. Best in the snow.', act: 'Soak in the spring', seat: [-52, -54, -.62, 0], view: [.3, .42, 9] },
  { id: 'falls', n: 'Silver Thread Falls', x: -24, z: -65, r: 7.6, d: 'Meltwater comes down the shrine hill in four steps.', act: 'Sit by the falls', seat: [-20.6, -60.6, .12, -2.9], view: [.2, .05, 8.5] },
  { id: 'pavilion', n: 'Moon Pavilion', x: -64, z: 73, r: 0, d: 'A small roof over Maple Lake, made for watching the moon.', act: 'Watch the lake', seat: [-64, 73.6, .12, 0], view: [2.55, .10, 10] },
  { id: 'lookout', n: 'Edge of the World', x: 14, z: -91, r: 0, d: 'A bench on the last ridge, with the valley and the white mountains beyond.', act: 'Sit and look out', seat: [14, -91.2, .18, Math.PI], view: [.25, .05, 8] },
  { id: 'fire', n: 'Driftwood Fire', x: -29, z: 97, r: 4, d: 'Fishers leave it burning for whoever comes next.', act: 'Sit by the fire', seat: [-27, 98, .12, -2.0], view: [.5, .14, 7.5] },
  { id: 'swing', n: 'The Long Swing', x: 49, z: 16.5, r: 5, d: 'Somebody hung a swing where the valley opens up.', act: 'Swing', seat: [49, 18.2, .42, 0], view: [2.5, .12, 9] },
  { id: 'chimes', n: 'Chime Meadow', x: 14, z: 51, r: 8, d: 'Glass chimes over a field of moonflowers.', act: 'Play the chimes', seat: null },
  { id: 'fox', n: 'Roadside Fox', x: 45.1, z: -13, r: 3, d: 'A stone fox with a sweet tooth. It pays its debts.', act: 'Leave a rice offering' },
  /* beyond the old coast. Those marked far are built in regions.js, stand on ground that is already level, and need nothing smoothed. */
  { id: 'hut', far: 1, n: 'The Snow Hut', x: -14, z: -204, r: 0, d: 'Two roofs above the clouds and a fire that has never gone out.', act: 'Warm your hands', seat: [-16.2, -203, .12, 2.0], view: [.45, .12, 8.5], say: 'The fire is older than the hut. Somebody always climbs up in time.' },
  { id: 'longfall', far: 1, n: 'The Long White Fall', x: -52.6, z: -165, r: 0, d: 'Fifteen metres of meltwater, falling out of the mountains.', act: 'Sit and listen', seat: [-52.6, -165, .12, 2.3], view: [-.55, -.02, 9], say: 'You feel the fall in your chest before you hear it.' },
  { id: 'cairn', far: 1, n: 'Traveller\'s Cairn', x: 206, z: -108, r: 0, d: 'Every walker adds one stone. The Copper Steps glow below it.', act: 'Add a stone', say: 'You set a flat red stone on the top. It holds.', gift: 12 },
  { id: 'mill', far: 1, n: 'High Windmill', x: 206.5, z: -25.6, r: 0, d: 'Five mills turn on the Windrow. This one has the longest view.', act: 'Sit by the mill', seat: [206.5, -25.6, .12, -.9], view: [2.5, .16, 10], say: 'The sails creak, and the whole plain leans the same way.' },
  { id: 'orchard', far: 1, n: 'Old Row Orchard', x: 204, z: 92, r: 0, d: 'Twenty trees in rows, heavy with red fruit.', act: 'Pick some fruit', say: 'Sweet, and still warm from the day.', gift: 15 },
  { id: 'beacon', far: 1, n: 'Lamp Point Light', x: 193, z: 189.4, r: 0, d: 'Its beam goes round all night, over sea and land alike.', act: 'Knock at the light', say: 'Somebody upstairs calls down: the lamp is lit, all is well.', gift: 20 },
  { id: 'pools', far: 1, n: 'Glassfinger Pools', x: 211, z: 160, r: 0, d: 'At low water the rocks keep small seas of their own.', act: 'Look into the pools', say: 'A crab waves one claw. A star the size of a coin lets go of the rock and drifts.', gift: 12 },
  { id: 'wreck', far: 1, n: 'The Patient Boat', x: 90, z: 209, r: 0, d: 'It ran aground long ago, and still keeps a lantern lit.', act: 'Search the hull', say: 'Under a plank lies a purse, wrapped against the rain.', gift: 30 },
  { id: 'shells', far: 1, n: 'Singing Shells', x: -90, z: 201, r: 0, d: 'Seven great shells. The wind plays a different one each hour.', act: 'Listen to a shell', say: 'It hums one long low note, and the next shell answers.' },
  { id: 'gate', far: 1, n: 'The Sunken Gate', x: -187, z: 6, r: 0, d: 'An island in Stillmere, with one arch and nothing behind it.', act: 'Step through the gate', say: 'Nothing happens. All the same, the lake is quieter now.' },
  { id: 'court', far: 1, n: 'Moss Court', x: -204, z: -34, r: 0, d: 'Pillars of a hall nobody remembers. The moss keeps it warm.', act: 'Read the stones', say: 'One word is left, cut deep: Welcome.', gift: 18 },
  { id: 'elders', far: 1, n: 'The Three Elders', x: -220, z: -72, r: 0, d: 'The largest trees of all. They were here before the river.', act: 'Lay a hand on the bark', say: 'The bark is warm, like the flank of an animal asleep.' },
  { id: 'glow', far: 1, n: 'Glowwater', x: -98.4, z: -52.6, r: 0, d: 'A pool among ferns that shines by itself after dark.', act: 'Sit by the pool', seat: [-98.4, -52.6, .12, -2.4], view: [.6, .16, 8.5], say: 'Small lights rise from the bottom, turn once and sink again.' },
  { id: 'hide', far: 1, n: 'Heron Watch', x: -206, z: 122.6, r: 0, d: 'A bench in the reeds. Sit still and the herons forget you.', act: 'Sit very still', seat: [-206, 122.6, .12, -1.1], view: [.9, .12, 8.5], say: 'One heron takes a single step. It takes a long while over it.' },
  { id: 'beck', far: 1, n: 'Beck Gorge Seat', x: -139.6, z: -159.6, r: 0, d: 'Above the rope bridge, with cold air coming up from the water.', act: 'Sit by the gorge', seat: [-139.6, -159.6, .12, .5], view: [2.6, .16, 9], say: 'The ropes creak long after the last walker has gone.' },
  { id: 'paint', far: 1, n: 'Paintbox Rows', x: 153, z: 67.4, r: 0, d: 'Flowers in stripes, red to white, all the way down the hill.', act: 'Sit among the flowers', seat: [153, 67.4, .12, .2], view: [2.9, .2, 9.5], say: 'From up here it looks as if somebody spilled a paintbox.' },
  { id: 'camp', far: 1, n: 'Shepherd\'s Fire', x: 156, z: -60, r: 0, d: 'A ring of logs on the plain, where the flocks come at dusk.', act: 'Share the fire', say: 'There is a pot of soup, and a note: help yourself.', gift: 10 },
];
export const DOCKS2 = [[-65, 62, -63, 71], [-67, 70.5, -61, 75.5]];
const HOME = SPOTS.filter(s => !s.far), FAR = SPOTS.filter(s => s.far);
export const flatten = (x, z, smooth) => HOME.reduce((a, s) => s.r ? a * smooth(s.r, s.r + 4, hyp(x - s.x, z - s.z)) : a, 1);
/* no grass inside pools or the fire ring */
export const bare = (x, z) => hyp(x + 52, z + 54.5) < 3.4 || hyp(x + 24, z + 65) < 3.2 || hyp(x + 29, z - 97) < 1.5;
/* the same question out in the new country */
export const clearFar = (x, z) => { for (const s of FAR) if (Math.abs(x - s.x) < 5.5 && Math.abs(z - s.z) < 5.5) return false; return true; };
export const clearOf = (x, z) => HOME.every(s => hyp(x - s.x, z - s.z) > (s.r || 3.4) + 1.2) && !(Math.abs(x + 24) < 3.4 && z < -60) && !(Math.abs(x + 64) < 4 && z > 60 && z < 77);

export const flowM = (pool) => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uTime: U.uTime, uLFA: U.uLFA, uSize: U.uSize, uAmb: U.uAmb, uNz: U.uNz }, side: THREE.DoubleSide,
  vertexShader: 'attribute vec2 fl; varying vec2 u,f; varying vec3 w; void main(){ u=uv; f=fl; vec4 p=modelMatrix*vec4(position,1.); w=p.xyz; gl_Position=projectionMatrix*viewMatrix*p; }',
  fragmentShader: `precision highp float; varying vec2 u,f; varying vec3 w; uniform float uTime,uSize; uniform vec3 uAmb; uniform sampler2D uLFA,uNz; ${VT}
    void main(){ vec3 E=texture2D(uLFA,w.xz/uSize+.5).rgb; E/=1.+.5*max(E.r,E.g); ${pool ? `
      float r=length(u-.5)*2.; float n=vt(w.xz*2.+uTime*.4)*.6+vt(w.xz*5.-uTime*.6)*.4; float ring=sin((r-uTime*.12)*34.+n*4.)*.5+.5; vec3 c=mix(vec3(.03,.16,.17),vec3(.01,.05,.07),smoothstep(1.,.2,r)); c+=vec3(.20,.30,.34)*smoothstep(.70,1.05,n+ring*.18)*.4; c=c*(uAmb*8.+E*1.3)+E*pow(n,5.)*.8; gl_FragColor=vec4(c,.86*smoothstep(1.,.94,r+n*.03));` : `
      /* spray at the foot: a few round puffs that rise and thin out */
      if(f.x<-.5){ float m=vt(u*vec2(4.,2.6)+vec2(f.y*9.,-uTime*.32))*.6+vt(u*vec2(9.,6.)+vec2(3.,-uTime*.55))*.4,h=1.-u.y,sd=1.-pow(abs(u.x*2.-1.),2.); float q=smoothstep(.52,.72,m*.55+h*sd*.52)*sd; gl_FragColor=vec4(vec3(.86,.90,.95)*(uAmb*6.2+E*1.1),q*.62*smoothstep(0.,.10,u.y+.04)); return; }
      /* painted in strands: threads of white over pale blue, parting and joining, dark gaps where the rock looks through, foam where it leaps and where it lands */
      float a=.5-abs(u.x-.5),st=mix(.35,1.,f.x),t=uTime*mix(.8,.62,f.x),y1=u.y*mix(.9,.16,f.x)-t; float sx=u.x+(vt(vec2(u.x*3.,u.y*.30-t*.5))-.5)*.10; float r1=vt(vec2(sx*8.,y1)),r2=vt(vec2(sx*23.+5.,y1*1.3+3.)),r3=vt(vec2(sx*58.,y1*1.9)),big=vt(vec2(sx*11.+40.,u.y*.55-t*1.5)); float rag=vt(vec2(sx*5.+20.,u.y*.35-uTime*.5))*.16+r2*.17; float e=smoothstep(rag,rag+.05,a);
      float body=r1*.55+r2*.45,lip=smoothstep(.02,.25,f.x)*smoothstep(.95,.45,f.x); vec3 c=mix(vec3(.22,.35,.57),vec3(.47,.62,.82),smoothstep(.36,.44,body)); c=mix(c,vec3(.80,.87,.94),smoothstep(.50,.56,r2*.7+big*.3)*st); c=mix(c,vec3(.97,.98,1.),smoothstep(.56,.62,r3*.55+r1*.25+big*.20)*st); float fo=max(f.y*smoothstep(.30,.50,big*.45+r2*.2+f.y*.42),lip*smoothstep(.34,.50,r2*.6+r3*.4)); c=mix(c,vec3(.95,.97,1.),fo); float gap=smoothstep(.33,.27,r1*.6+r2*.4)*(1.-fo); c*=uAmb*5.7+E*1.1; gl_FragColor=vec4(c,e*mix(.96,.22,gap)*mix(.72,1.,f.x)*smoothstep(0.,.8,u.y));`} }` });

export function buildSpots({ scene, B, kind, block, shade, light, hAt, geoAt, rockAt, plant, R, lant, DECK, mergedCords }) {
  const at = id => SPOTS.find(s => s.id === id), out = {}, ground = (x, z) => hAt(x, z);
  /* bell */
  { const s = at('bell'), y = ground(s.x, s.z); geoAt(S.bellHouse(), s.x, y, s.z); out.bell = geoAt(S.bell(), s.x, y + 3.25, s.z); out.log = geoAt(S.bellLog(), s.x + 1.95, y + 1.9, s.z, Math.PI / 2); block(s.x, s.z, 3, 3); shade(s.x, s.z, 1, 1, .5); light(s.x, 1.6, s.z + 2, A.WARM, 2.2, 8, true); }
  /* drum */
  { const s = at('drum'), y = ground(s.x, s.z); geoAt(S.drumStand(), s.x, y, s.z); const g = S.drum(); g.rotateX(Math.PI / 2 - .22); out.drum = geoAt(g, s.x, y + 1.35, s.z); block(s.x, s.z, 1.2, 1.2); light(s.x, 1.8, s.z + .8, A.WARM, 1.2, 5, true); }
  /* spirit tree: a giant with lit wishes hanging from it */
  { const s = at('tree'), y = ground(s.x, s.z); geoAt(S.roots(), s.x, y, s.z);
    B.add('sakura1', s.x, y - .3, s.z, [3.1, 2.7, 3.1], .4, [1.15, .95, 1.1]); block(s.x, s.z, 3.4, 3.4, 1.0); shade(s.x, s.z, 1.6, 1.6, .8); for (let i = 0; i < 24; i++) { const a = R() * 6.283, d = 2 + R() * 5.2, h = 3.1 + R() * 3 - d * .16; lant(s.x + Math.cos(a) * d, y + h, s.z + Math.sin(a) * d, i % 5 === 0 ? 1 : 2, .7 + R() * .5); mergedCords.cyl(s.x + Math.cos(a) * d, y + h, s.z + Math.sin(a) * d, .013, .013, 3.4, 0x7d5d49, L.plain, { seg: 4 }); if (i % 3 === 0) light(s.x + Math.cos(a) * d, 1.4, s.z + Math.sin(a) * d, i % 2 ? A.AMBER : [.35, 1, .75], 1.3, 6, true); } light(s.x, 2, s.z, [.3, 1, .7], 3, 13, true); for (let i = 0; i < 40; i++) { const a = R() * 6.283, d = 2.6 + R() * 5; plant(R() < .6 ? 'flower' : 'fern', s.x + Math.cos(a) * d, s.z + Math.sin(a) * d, .8 + R() * .5); } A.andon && B.add('bench', -71.6, hAt(-71.6, 14.4), 14.4, 1, -2.4 + Math.PI); }
  const flat = (mat, geo) => { const o = new THREE.Mesh(geo, mat); o.layers.set(1); o.renderOrder = 2; scene.add(o); return o; }, pool = (x, y, z, r) => { const g = new THREE.CircleGeometry(r, 40).rotateX(-Math.PI / 2); g.setAttribute('fl', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); flat(flowM(true), g).position.set(x, y, z); };
  const ring = (x, z, r, gap, s0) => { for (let i = 0; i < r * 5.4; i++) { const a = i / (r * 5.4) * 6.283; if (Math.abs(Math.atan2(Math.sin(a - gap), Math.cos(a - gap))) < .42) continue; rockAt(x + Math.cos(a) * r, z + Math.sin(a) * r, s0 * (.7 + R() * .7), .85 + R() * .4, 1); } };
  /* hot spring */
  { const s = at('spring'), y = ground(s.x, s.z); pool(s.x, y + .2, s.z, 3.1); ring(s.x, s.z, 3.2, Math.PI / 2, .8); block(s.x, s.z - .6, 4.6, 3.6); light(s.x, .8, s.z, [1, .62, .3], 1.6, 8, true); for (const k of [-1, 1]) { B.add('andon', s.x + k * 3.4, y, s.z + 3.6, 1); light(s.x + k * 3.4, 1.2, s.z + 3.6, A.WARM, 1.6, 7, true); block(s.x + k * 3.4, s.z + 3.6, .5, .5); } geoAt(S.bath(), s.x, y, s.z); }
  /* falls: a ribbon of water laid over the terraces */
  { const s = at('falls'), n = 150, p = [], uv = [], fl = [], ix = [], X = z => s.x + Math.sin(z * .22) * .9, z0 = -97, z1 = -66.5; let run = 0, ly = null; for (let i = 0; i <= n; i++) { const z = lerp(z0, z1, i / n), y = hAt(X(z), z) + .16, dy = ly === null ? 0 : Math.max(0, ly - y); run += hyp((z1 - z0) / n, dy); const st = clamp(dy / ((z1 - z0) / n) * .8); for (const k of [0, 1]) { p.push(X(z) + (k - .5) * 3.1, y + st * .12, z + st * .22); uv.push(k, run); fl.push(st, 0); } ly = y; if (i < n) { const a = i * 2; ix.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('fl', new THREE.Float32BufferAttribute(fl, 2)); g.setIndex(ix); flat(flowM(false), g);
    for (let z = z0; z < z1; z += 1) { block(X(z), z, 2.6, 1); for (const k of [-1, 1]) if (R() < .9) rockAt(X(z) + k * (1.75 + R() * .3), z + R() * .5, .45 + R() * .5, .9 + R() * .5, 0); if (R() < .6) plant(R() < .5 ? 'fern' : 'azalea', X(z) + (R() < .5 ? -1 : 1) * (2.3 + R()), z, .8 + R() * .5); }
    pool(s.x, ground(s.x, s.z) + .14, s.z, 3.0); ring(s.x, s.z, 3.0, 1.1, .62); block(s.x, s.z, 5, 5); light(s.x, 1, s.z, [.3, .75, 1], 2.4, 10, true); light(s.x - 3, 1.2, s.z + 2.4, A.WARM, 1.6, 7, true); B.add('toro', s.x - 3.4, ground(s.x - 3.4, s.z + 3), s.z + 3, 1); block(s.x - 3.4, s.z + 3, .6, .6); B.add('bench', -20.6, hAt(-20.6, -60.6), -60.6, 1, -2.9 + Math.PI); out.foam = [s.x, ground(s.x, s.z) + .3, s.z - 2]; }
  /* pavilion over the lake */
  { const s = at('pavilion'); geoAt(S.moonHouse(), s.x, DECK, s.z); light(s.x, 2, s.z, A.WARM, 3.2, 11, true); block(s.x, s.z + .3, 1.6, .5); for (const a of [-1, 1]) for (const b of [-1, 1]) block(s.x + a * 2.5, s.z + b * 2, .3, .3); }
  /* lookout */
  { const s = at('lookout'), y = ground(s.x, s.z); B.add('bench', s.x, y, s.z, 1, Math.PI); block(s.x, s.z, 1.4, .4); geoAt(S.spyglass(), s.x + 2.2, y, s.z - .4); block(s.x + 2.2, s.z - .4, .5, .5); for (const k of [-3.2, 3.6]) { B.add('toro', s.x + k, ground(s.x + k, s.z + .6), s.z + .6, 1); light(s.x + k, 1.4, s.z + .6, A.AMBER, 1.5, 6.5, true); block(s.x + k, s.z + .6, .6, .6); } B.add('sakura2', s.x - 4.6, ground(s.x - 4.6, s.z + 1.4), s.z + 1.4, 1.2, 1); block(s.x - 4.6, s.z + 1.4, .9, .9); }
  /* fire */
  { const s = at('fire'), y = ground(s.x, s.z); for (const [x, z] of [[2, 1], [-1.8, 1.4], [.2, -2.2]]) block(s.x + x, s.z + z, .8, .8); geoAt(S.beachFire(), s.x, y, s.z); block(s.x, s.z, 1, 1); light(s.x, .9, s.z, [1, .42, .12], 5, 13, true); out.fire = [s.x, y + .3, s.z]; }
  /* swing */
  { const s = at('swing'), y = ground(s.x, s.z); B.add('oak1', s.x - .4, y - .1, s.z - .9, [2.2, 2.1, 2.2], .8, [.95, 1.05, .8]); block(s.x - .4, s.z - .9, 1.7, 1.7, .62); geoAt(S.bough(), s.x - .9, y, s.z); out.swing = geoAt(S.swing(), s.x, y + 4.5, s.z + 1.7); B.add('andon', s.x + 2.4, y, s.z + .4, 1); light(s.x + 2.4, 1.2, s.z + .4, A.WARM, 1.8, 8, true); block(s.x + 2.4, s.z + .4, .5, .5); for (let i = 0; i < 6; i++) lant(s.x - 2 + i * .8, y + 3.6 + (i % 2) * .5, s.z - .2 + (i % 3) * .7, i % 3, .8); light(s.x, 1.8, s.z + 1.4, A.WARM, 1.6, 8, true); }
  /* chimes in a field of moonflowers */
  { const s = at('chimes'), y0 = ground(s.x, s.z); for (let i = 0; i < 7; i++) { const a = i / 7 * 5.2 - 1, x = Math.cos(a) * 3, z = Math.sin(a) * 3; block(s.x + x, s.z + z, .3, .3); light(s.x + x * .7, 1.6, s.z + z * .7, [[.4, .8, 1], [1, .5, .75], [.55, 1, .5]][i % 3], 1.3, 5.5, true); } geoAt(S.glassBells(), s.x, y0, s.z); for (let i = 0; i < 260; i++) { const a = R() * 6.283, d = 1.2 + Math.sqrt(R()) * 8.4, x = s.x + Math.cos(a) * d, z = s.z + Math.sin(a) * d; plant('flower', x, z, .9 + R() * .8); if (i % 14 === 0) B.add('herb0', x, hAt(x, z), z, 1.1, R() * 6); } light(s.x, 1.2, s.z, [.5, .8, 1], 1.6, 9, true); }
  /* fox */
  { const s = at('fox'), y = ground(s.x, s.z); geoAt(S.fox(), s.x, y, s.z, Math.PI / 2, surf('solid', { nocut: true, whole: true })); block(s.x, s.z, 1.2, 1.2); for (const k of [-1.5, 1.5]) { B.add('andon', s.x, y, s.z + k, 1); light(s.x + .4, 1.2, s.z + k, A.RED, 1.6, 6, true); block(s.x, s.z + k, .5, .5); } }
  return out;
}

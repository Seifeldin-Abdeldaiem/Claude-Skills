/* Build mode for the player's own land: a 52 x 30 metre plot saved as a list of placed pieces plus painted ground. */
import * as THREE from 'three';
import { U } from './gfx.js';
import { LAND } from './world.js';
import { ic, I } from './icons.js';
import { sfx } from './audio.js';
import { LAIRS, spoil } from './lairdata.js';
import { HOME_CAT, freshHouse, settle, mendSite } from './homes.js';

const W = [1, .5, .17], AM = [1, .62, .27], R = [1, .3, .13], lamp = (x, y, z, c, i, r) => [{ x, y, z, c, i, r }];
/* m: model, w/d: footprint in metres, folk: residents, rent: coins a minute, core/pad: solid only in the middle */
const tap = s => document.body.classList.contains('touch') ? s.replace('Click', 'Tap') : s;
export const CAT = {
  cottage: { n: 'Cottage', t: 'Homes', m: 'tv0', w: 6, d: 6, core: 1, pad: 1, shade: .72, folk: 1, rent: 1, cost: { wood: 18, stone: 8 } },
  farmhouse: { n: 'Farmhouse', t: 'Homes', m: 'tv1', w: 7, d: 6, core: 1, pad: 1, shade: .72, folk: 2, rent: 2, cost: { coins: 110, wood: 30, stone: 12 } },
  townhouse: { n: 'Townhouse', t: 'Homes', m: 'hv1', w: 7, d: 6, core: 1, pad: 1, shade: .72, folk: 2, rent: 3, cost: { coins: 350, wood: 46, stone: 24 } },
  merchant: { n: 'Merchant house', t: 'Homes', m: 'hv3', w: 7, d: 6, core: 1, pad: 1, shade: .72, folk: 3, rent: 4, cost: { coins: 640, wood: 60, stone: 36 } },
  manor: { n: 'Tea manor', t: 'Homes', m: 'tea', w: 9, d: 8, core: 1, pad: 1, shade: .74, folk: 4, rent: 7, cost: { coins: 1400, wood: 90, stone: 60, ember: 20 } },
  store: { n: 'Storehouse', t: 'Homes', m: 'kv0', w: 8, d: 6, core: 1, pad: 1, shade: .72, rent: 2, cost: { coins: 270, wood: 26, stone: 30 } },
  rice: { n: 'Rice bed', t: 'Garden', m: 'bed', w: 2, d: 2, solid: false, crop: 'rice', cost: { wood: 3 } },
  herbs: { n: 'Herb bed', t: 'Garden', m: 'bed', w: 2, d: 2, solid: false, crop: 'herb', cost: { wood: 3, herb: 2 } },
  sakura: { n: 'Cherry', t: 'Garden', m: 'sakura0', w: 1, d: 1, s: .9, shade: .8, cost: { coins: 15 } },
  maple: { n: 'Red maple', t: 'Garden', m: 'maple1', w: 1, d: 1, s: .9, shade: .8, cost: { coins: 12 } },
  gold: { n: 'Ginkgo', t: 'Garden', m: 'gold0', w: 1, d: 1, s: .9, shade: .8, cost: { coins: 12 } },
  pine: { n: 'Pine', t: 'Garden', m: 'pine0', w: 1, d: 1, s: .85, shade: .8, cost: { coins: 10 } },
  bamboo: { n: 'Bamboo', t: 'Garden', m: 'bamboo0', w: 1, d: 1, s: .8, cost: { coins: 8 } },
  azalea: { n: 'Azalea', t: 'Garden', m: 'azalea0', w: 1, d: 1, solid: false, cost: { coins: 4 } },
  flower: { n: 'Wildflowers', t: 'Garden', m: 'flower0', w: 1, d: 1, s: 1.3, solid: false, cost: { coins: 2 } },
  rock: { n: 'Garden rock', t: 'Garden', m: 'rock1', w: 1, d: 1, s: .6, cost: { stone: 2 } },
  andon: { n: 'Post lamp', t: 'Lights', m: 'andon', w: 1, d: 1, li: lamp(0, 1.2, 0, W, 1.5, 6.5), cost: { wood: 2 } },
  lamp: { n: 'Street lamp', t: 'Lights', m: 'lamp', w: 1, d: 1, li: lamp(0, 2.6, 0, W, 2.6, 10), cost: { wood: 4, lantern: 1 } },
  toro: { n: 'Stone lantern', t: 'Lights', m: 'toro', w: 1, d: 1, li: lamp(0, 1.4, 0, AM, 1.6, 6.5), cost: { stone: 5 } },
  torii: { n: 'Torii', t: 'Lights', m: 'torii', w: 5, d: 1, solid: false, li: lamp(0, 2.6, 0, R, 1.4, 7), cost: { coins: 50, wood: 12 } },
  gate: { n: 'Roofed gate', t: 'Lights', m: 'gateS', w: 6, d: 1, solid: false, li: lamp(0, 2.8, 0, R, 2, 8), cost: { coins: 80, wood: 16 } },
  fence: { n: 'Bamboo fence', t: 'Decor', m: 'fence', w: 2, d: 1, cost: { wood: 1 } },
  bench: { n: 'Bench', t: 'Decor', m: 'bench', w: 2, d: 1, cost: { wood: 3 } },
  para: { n: 'Tea parasol', t: 'Decor', m: 'para0', w: 2, d: 2, li: lamp(.6, 1.7, .6, W, 1.2, 5), cost: { coins: 25, wood: 4 } },
  para2: { n: 'Blue parasol', t: 'Decor', m: 'para1', w: 2, d: 2, li: lamp(.6, 1.7, .6, W, 1.2, 5), cost: { coins: 25, wood: 4 } },
  stall: { n: 'Food stall', t: 'Decor', m: 'stall3', w: 3, d: 3, li: lamp(0, 2, .6, W, 2, 7), cost: { coins: 60, wood: 8 } },
  well: { n: 'Well', t: 'Decor', m: 'well', w: 2, d: 2, cost: { stone: 10, wood: 3 } },
  barrel: { n: 'Barrel', t: 'Decor', m: 'barrel', w: 1, d: 1, cost: { wood: 2 } },
  crate: { n: 'Crates', t: 'Decor', m: 'crate', w: 1, d: 1, cost: { wood: 2 } },
  g0: { n: 'Grass', t: 'Ground', g: 0, cost: {} }, g1: { n: 'Gravel path', t: 'Ground', g: 1, cost: {} }, g2: { n: 'Cobbles', t: 'Ground', g: 2, cost: {} }, g3: { n: 'Sand', t: 'Ground', g: 3, cost: {} }, g4: { n: 'Tilled soil', t: 'Ground', g: 4, cost: {} },
  ...Object.fromEntries(LAIRS.map(l => ['st_' + l.id, { n: l.boss[1].n, t: 'Trophies', m: 'st_' + l.id, w: 2, d: 2, need: l.id, cost: { stone: 6 } }])),
  ...HOME_CAT,
};
const TABS = ['Homes', 'Garden', 'Lights', 'Decor', 'Trophies', 'Ground'], SW = ['#6f8a3a', '#b08c66', '#a8a096', '#d8b684', '#6a452e'];
export const freshLand = () => ({ items: [['andon', 1, 9, 0], ['andon', 1, 12, 0], freshHouse()], g: '0'.repeat(LAND.w * LAND.d), rent: 0 });
/* The plot used to be 22 x 22 from the same corner. Its ground is one long row of digits, so an old row has to be laid out again on the wider plot. */
export function fitGround(g) {
  const n = LAND.w * LAND.d; g = String(g ?? ''); if (!/^[0-4]*$/.test(g)) return '0'.repeat(n); if (g.length === n) return g; if (g.length !== 484) return g.padEnd(n, '0').slice(0, n);
  let s = ''; for (let j = 0; j < LAND.d; j++) s += (j < 22 ? g.slice(j * 22, j * 22 + 22) : '').padEnd(LAND.w, '0'); return s;
}
/* shared land names each painted square; the old names counted along the old rows */
export const fitKey = k => /^g\d+$/.test(k) && +k.slice(1) < 484 ? `g${k.slice(1) % 22},${Math.floor(k.slice(1) / 22)}` : k;
export function mendLand(S) {
  if (!S.land || typeof S.land !== 'object') S.land = freshLand(); if (!Array.isArray(S.land.items)) S.land.items = []; S.land.g = fitGround(S.land.g); settle(S.land, CAT); mendSite(S.land);
  for (const s of Array.isArray(S.shares) ? S.shares : []) { if (s?.kind !== 'land') continue; if (s.doc?.land) { s.doc.land.g = fitGround(s.doc.land.g); if (s.got && Array.isArray(s.doc.land.items)) { settle(s.doc.land, CAT); mendSite(s.doc.land); } } for (const k of Object.keys(s.M || {})) { const q = fitKey(k); if (q !== k) { if (!(q in s.M)) s.M[q] = s.M[k]; delete s.M[k]; } } s.dig = null; }
}
export const homes = land => land.items.filter(i => CAT[i[0]]?.folk).length;

export function initBuild({ S, world, gfx, camera, canvas, has, pay, costText, toast, save, hud, sparks, at }) {
  const $ = id => document.getElementById(id), scene = world.scene, LW = LAND.w, LD = LAND.d, apply = () => world.setLand(land, CAT), show = other => { guest = other; world.setLand(other || land, CAT); }; let home = S, land = S.land, guest = null, share = 1;
  let on = false, tab = 'Homes', sel = null, rot = 0, moving = null, tool = null, cell = null, down = false, ok = false, thumbs = null;
  const cam = { x: LAND.x + LW / 2, z: LAND.z + LD / 2, zoom: 1.35 };
  const size = (id, r) => { const c = CAT[id]; return c.g !== undefined ? [1, 1] : r % 2 ? [c.d, c.w] : [c.w, c.d]; };
  const rect = ([id, x, z, r]) => [x, z, ...size(id, r)], hits = (a, b) => a[0] < b[0] + b[2] && b[0] < a[0] + a[2] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3];
  const fits = (id, x, z, r) => { const q = rect([id, x, z, r]); if (q[0] < 0 || q[1] < 0 || q[0] + q[2] > LW || q[1] + q[3] > LD) return false; if (x < 2 && q[1] < 13 && q[1] + q[3] > 9 && CAT[id].solid !== false) return false; return !land.items.some(i => hits(q, rect(i))); };
  const under = (x, z) => land.items.findIndex(i => { const q = rect(i); return x >= q[0] && z >= q[1] && x < q[0] + q[2] && z < q[1] + q[3]; });

  /* grid plane with footprint highlight, and a glowing ghost of the chosen piece */
  const gu = { f: { value: new THREE.Vector4(-9, -9, 0, 0) }, k: { value: new THREE.Color() }, s: { value: new THREE.Vector2(LW, LD) }, uDay: U.uDay };
  const ground = new THREE.PlaneGeometry(LW, LD, LW, LD).rotateX(-Math.PI / 2); { const p = ground.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, world.hAt(LAND.x + LW / 2 + p.getX(i), LAND.z + LD / 2 + p.getZ(i)) - world.base); }
  const grid = new THREE.Mesh(ground, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: gu, vertexShader: 'varying vec2 p; uniform vec2 s; void main(){ p=vec2(uv.x,1.-uv.y)*s; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'varying vec2 p; uniform vec4 f; uniform vec3 k; uniform vec2 s; uniform float uDay; void main(){ vec2 g=abs(fract(p-.5)-.5)/fwidth(p); float l=1.-min(min(g.x,g.y),1.); vec2 a=step(f.xy,p)*step(p,f.xy+f.zw); float h=a.x*a.y; vec2 G=abs(fract(p/5.-.5)-.5)/fwidth(p/5.); float five=1.-min(min(G.x,G.y)*.55,1.),chk=mod(floor(p.x)+floor(p.y),2.),e=1.-smoothstep(.0,.35,min(min(p.x,s.x-p.x),min(p.y,s.y-p.y))); vec2 o=abs(p-f.xy-f.zw*.5)-f.zw*.5; float edge=1.-smoothstep(.0,.10,abs(max(o.x,o.y))); if(f.z<.5) edge=0.; vec3 c=mix(vec3(1.,.8,.5)*.55,vec3(1.,.96,.80)*.95,uDay); float a0=max(l*mix(.34,.52,uDay),five*mix(.5,.80,uDay))+chk*.07*uDay; a0=max(a0,e*.8); gl_FragColor=vec4(mix(mix(c,k,h),k*1.25,edge),max(max(a0,h*.40),edge*.95)); }' }));
  grid.position.set(cam.x, world.base + .07, cam.z); grid.layers.set(1); grid.renderOrder = 3; grid.visible = false; scene.add(grid);
  const gm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, uniforms: { k: gu.k, uTime: U.uTime }, vertexShader: 'varying vec3 n,v; void main(){ vec4 p=modelViewMatrix*vec4(position,1.); v=normalize(-p.xyz); n=normalize(normalMatrix*normal); gl_Position=projectionMatrix*p; }', fragmentShader: 'uniform vec3 k; uniform float uTime; varying vec3 n,v; void main(){ float d=abs(dot(normalize(n),normalize(v))); float rim=pow(1.-d,2.); gl_FragColor=vec4(k*(.5+.9*rim),(.10+.62*rim)*(.85+.15*sin(uTime*5.))); }' });
  const ID = new THREE.Matrix4(), look = new THREE.Color(), ghost = new THREE.Group(); ghost.visible = false; scene.add(ghost);
  const setGhost = () => { ghost.clear(); if (sel && CAT[sel].m) for (const [g, mat] of world.models(CAT[sel].m)) { const r = new THREE.InstancedMesh(g, mat, 1); r.setMatrixAt(0, ID); r.setColorAt(0, look.set(1, 1, 1)); r.frustumCulled = false; r.layers.set(1); r.receiveShadow = true; ghost.add(r); if (!(mat.alphaTest > 0)) { const m = new THREE.Mesh(g, gm); m.layers.set(1); m.renderOrder = 4; ghost.add(m); } } };
  /* the piece itself stands there before it is bought: washed with green where it fits and with red where it does not */
  const stain = good => { for (const m of ghost.children) if (m.isInstancedMesh) { m.setColorAt(0, good ? look.set(.86, 1.16, .84) : look.set(1.5, .42, .36)); m.instanceColor.needsUpdate = true; } };

  const ray = new THREE.Raycaster(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -world.base), hit = new THREE.Vector3(), nd = new THREE.Vector2();
  function aim(e) { nd.set(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2); ray.setFromCamera(nd, camera); let y = world.base; for (let i = 0; i < 4; i++) { plane.constant = -y; if (!ray.ray.intersectPlane(plane, hit)) return; y = world.hAt(hit.x, hit.z); } cell = { x: hit.x - LAND.x, z: hit.z - LAND.z }; }
  const origin = () => { const [w, d] = sel ? size(sel, rot) : [1, 1]; return [Math.round(cell.x - w / 2), Math.round(cell.z - d / 2)]; };
  function refresh() {
    const live = on && cell && !guest; ghost.visible = false; gu.f.value.set(-9, -9, 0, 0); if (!live) return;
    if (sel) { const [x, z] = origin(), [w, d] = size(sel, rot), c = CAT[sel]; ok = (c.g !== undefined ? x >= 0 && z >= 0 && x < LW && z < LD : fits(sel, x, z, rot)) && (moving || has(c.cost)); gu.k.value.set(ok ? 0x6fd86a : 0xff4a38); gu.f.value.set(x, z, w, d); if (c.m) { stain(ok); ghost.visible = true; ghost.position.set(LAND.x + x + w / 2, world.hAt(LAND.x + x + w / 2, LAND.z + z + d / 2), LAND.z + z + d / 2); ghost.rotation.y = rot * Math.PI / 2; ghost.scale.setScalar(c.s || 1); } }
    else { const i = under(cell.x, cell.z); if (i >= 0) { const q = rect(land.items[i]); gu.k.value.set(tool === 'clear' ? 0xff4a38 : 0xffc862); gu.f.value.set(...q); } }
  }
  function place() {
    if (!cell || !sel) return; const c = CAT[sel], [x, z] = origin(); refresh();
    if (c.g !== undefined) { if (x < 0 || z < 0 || x >= LW || z >= LD) return; const k = z * LW + x; if (land.g[k] === String(c.g)) return; land.g = land.g.slice(0, k) + c.g + land.g.slice(k + 1); apply(); return; }
    if (!ok) { if (!down) toast(!moving && !has(c.cost) ? `You need ${costText(c.cost)}` : 'No room there'); return; }
    if (!moving) pay(c.cost); land.items.push(moving?.[4] ? [sel, x, z, rot, moving[4]] : [sel, x, z, rot]); sfx.chop(); const [w, d] = size(sel, rot); for (let i = 0; i < Math.min(8, w * d); i++) sparks.burst(LAND.x + x + Math.random() * w, world.base + .3, LAND.z + z + Math.random() * d, 0xffc060, 5, 2, .6, .22, 3);
    if (moving) { moving = null; pick(null); } apply(); save(); hud(); draw();
  }
  function remove(i) { if (CAT[land.items[i][0]].home) return toast('This is your house. It can move, but it stays'); const it = land.items.splice(i, 1)[0], id = it[0], back = {}; if (it[4]) delete home.rooms[it[4]]; for (const [k, v] of Object.entries(CAT[id].cost)) { const n = Math.ceil(v / 2); back[k] = n; k === 'coins' ? S.coins += n : S.inv[k] += n; } toast(`Returned ${costText(back)}`); sfx.chop(); apply(); save(); hud(); draw(); }
  const pick = id => { if (moving) { land.items.push(moving); moving = null; apply(); } sel = id; tool = null; setGhost(); draw(); refresh(); };
  const turn = () => { rot = (rot + 1) % 4; refresh(); };
  function lift(i) { const it = land.items.splice(i, 1)[0]; apply(); sel = it[0]; rot = it[3]; moving = it; tool = null; setGhost(); draw(); refresh(); }

  /* what is chosen, and how the place is doing: fills the wide panel on a desk, hidden on small screens */
  const WORTH = [['Homes', i => CAT[i[0]]?.folk], ['Garden', i => CAT[i[0]]?.t === 'Garden'], ['Lights', i => CAT[i[0]]?.t === 'Lights'], ['Decor', i => CAT[i[0]]?.t === 'Decor']];
  function side() {
    const c = sel && CAT[sel], [w, d] = sel ? size(sel, rot) : [0, 0];
    return `<div class="side">${c ? `<b>${c.n}</b><span>${c.g !== undefined ? 'Ground, one square at a time' : `Takes ${w} by ${d} squares`}</span><span>${c.rent ? `Earns ${c.rent} ${ic('coin')} a minute` : c.crop ? 'Grows back after each harvest' : c.folk ? 'Somebody moves in' : 'Free to move at any time'}</span>` : `<b>Your Land</b><span>${WORTH.map(([n, f]) => `${land.items.filter(f).length} ${n.toLowerCase()}`).join(', ')}</span><span>Earns ${+rate().toFixed(1)} ${ic('coin')} a minute</span><span>${land.items.length ? 'Pick a piece on the land to move it' : 'Start with a cottage'}</span>`}</div>`;
  }
  /* the part of the screen above the panel is what one looks at: slide the view so that its middle is the middle of the land */
  let hide = 0, hidden = 0; const watch = new ResizeObserver(() => { hidden = on ? Math.min(.62, $('build').offsetHeight / innerHeight) : 0; }); watch.observe($('build'));
  cam.frame = (look, goal, y) => { hide += (hidden - hide) * .2; const k = cam.zoom * .82, D = 26.7 * k, dz = hide * Math.tan(camera.fov * Math.PI / 360) * D / .786 * .96; look.set(cam.x, y, cam.z + dz); return goal.set(cam.x, y + 21 * k, cam.z + dz + 16.5 * k); };
  function draw() {
    if (!on) return;
    thumbs ??= {}; for (const [id, c] of Object.entries(CAT)) if (c.m && !thumbs[id] && (c.need ? tab === 'Trophies' && spoil(S, c.need) : 1)) thumbs[id] = gfx.thumb([...world.models(c.m), ...(c.crop ? world.models(c.crop + '0') : [])], 144).toDataURL();
    const pc = tab === 'Ground', el = $('build');
    el.innerHTML = `<div class="tabs" role="tablist">${TABS.map(t => `<button role="tab" aria-selected="${t === tab}" data-t="${t}">${t}</button>`).join('')}<span class="sp"></span><button data-a="turn" ${sel && !pc ? '' : 'disabled'}>Rotate <kbd>R</kbd></button><button data-a="clear" aria-pressed="${tool === 'clear'}">Remove <kbd>X</kbd></button><button data-a="put" class="put" ${sel ? '' : 'disabled'}>Place</button><button data-a="done" class="go">Done</button></div>
      <div class="cards">${Object.entries(CAT).filter(([, c]) => c.t === tab && !(c.need && !spoil(S, c.need))).map(([id, c]) => `<button class="card ${sel === id ? 'sel' : ''} ${has(c.cost) ? '' : 'poor'}" data-id="${id}">${c.m ? `<img alt="" src="${thumbs[id]}">` : `<b class="sw" style="background:${SW[c.g]}"></b>`}<span>${c.n}</span><small>${costText(c.cost) || 'Free'}</small></button>`).join('') || '<p class="dim">Beat the ruler of a lair, and its statue is yours to put up here.</p>'}</div>${side()}
      <p class="tip">${moving ? tap('Click to set it down. Esc puts it back.') : sel ? (pc ? 'Drag to paint the ground.' : CAT[sel].rent ? `Earns ${CAT[sel].rent} ${ic('coin')} a minute, collected at the box by your gate.` : CAT[sel].crop ? 'Grows back after each harvest.' : tap('Click your land to place it.')) : tool === 'clear' ? tap('Click a piece to remove it. Half its cost comes back.') : 'Choose a piece, or pick one on your land to move it.'}</p>`; hidden = Math.min(.62, el.offsetHeight / innerHeight);
  }
  $('build').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const { t, id, a } = b.dataset; if (t) { tab = t; pick(null); } else if (id) { if (sel === id) pick(null); else { rot = 0; pick(id); } } else if (a === 'turn') turn(); else if (a === 'clear') { const n = tool === 'clear' ? null : 'clear'; pick(null); tool = n; draw(); } else if (a === 'put') place(); else if (a === 'done') toggle(false); const c = $('build').querySelector('.card.sel'); c?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); });
  canvas.addEventListener('pointermove', e => { if (!on) return; if (e.pointerType === 'mouse' || down) aim(e); if (down && sel && CAT[sel].g !== undefined) place(); refresh(); });
  canvas.addEventListener('pointerdown', e => { if (!on) return; e.stopImmediatePropagation(); aim(e); refresh(); if (e.button === 2) return pick(null); if (sel) { if (CAT[sel].g !== undefined) { place(); down = true; } else if (e.pointerType === 'mouse') place(); else down = true; } else { const i = under(cell.x, cell.z); if (i >= 0) tool === 'clear' ? remove(i) : lift(i); } }, true);
  addEventListener('pointerup', () => { if (down && sel && CAT[sel].g !== undefined) save(); down = false; });
  addEventListener('wheel', e => { if (on) cam.zoom = Math.max(.75, Math.min(2.5, cam.zoom + Math.sign(e.deltaY) * .12)); }, { passive: true });
  function toggle(v = !on) { if (v === on) return; if (!v) pick(null); on = v; grid.visible = v; document.body.classList.toggle('building', v); cell = null; U.uCut.value = v ? 0 : 1; if (v) { const p = at?.(); cam.x = p ? Math.max(LAND.x + 9, Math.min(LAND.x + LW - 9, p.x)) : LAND.x + LW / 2; cam.z = p ? Math.max(LAND.z + 7, Math.min(LAND.z + LD - 3, p.z)) : LAND.z + LD / 2 + 3; draw(); hide = hidden; } else { refresh(); save(); hud(); } }
  function key(k) { if (k === 'escape') { sel || tool ? pick(null) : toggle(false); return true; } if (k === 'b') toggle(false); if (k === 'r') turn(); if (k === 'x') { const n = tool === 'clear' ? null : 'clear'; pick(null); tool = n; draw(); refresh(); } return true; }
  const rate = () => land.items.reduce((a, i) => a + (CAT[i[0]]?.rent || 0), 0) / share, use = (h, n = 1) => { if (h !== home && on) toggle(false); home = h; land = h.land; share = n; if (!guest) apply(); if (on) { draw(); refresh(); } };
  apply();
  return { show, use, CAT, get busy() { return !!moving; }, get land() { return land; }, get on() { return on; }, cam, toggle, key, place, pick, lift, remove, aim, rate, set cell(c) { cell = c; refresh(); }, set rot(r) { rot = r; refresh(); }, pan(x, z, dt) { cam.x = Math.max(LAND.x, Math.min(LAND.x + LW, cam.x + x * dt * 15 * Math.max(1, cam.zoom))); cam.z = Math.max(LAND.z, Math.min(LAND.z + LD + 3, cam.z + z * dt * 15 * Math.max(1, cam.zoom))); }, tick(dt) { const r = rate(); land.rent = Math.min(r * 90, (land.rent || 0) + r * dt / 60); if (home !== S) { const q = S.land.items.reduce((a, i) => a + (CAT[i[0]]?.rent || 0), 0); S.land.rent = Math.min(q * 90, (S.land.rent || 0) + q * dt / 60); } } };
}
export { I };

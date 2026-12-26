/* The wardrobe: how the player looks, saved as plain options for figure(). */
import { figure, KINDS } from './chars.js';
import { detail } from './sculpt.js';
import { surf } from './gfx.js';
import { DYES, NEWDYE } from './goods.js';

const NONE = '';
/* the traveller as one sets out: a wide hat, a long blue cloak, a red scarf, hair tied behind */
export const freshLook = () => ({ kind: 'person', skin: 0xf4c9a2, hair: 0x4a2a1c, style: 'pony', fringe: 'side', iris: 0x7a4a2a, eyes: 'dot', fur: 0, robe: 0xf3e6cd, pat: 'plain', sash: 0xc2453a, trim: 0xf0c050, hat: 'cone', face: NONE, scarf: 0xc2453a, coat: 0, cape: 0x5a6c96, bag: 0x9a6a3c, uggs: NONE, tall: 1 });
/* who never changed the clothes everyone used to start in gets the new ones */
const WAS = { style: 'messy', robe: 0x2b6fa8, pat: 'wave', sash: 0xffc850, trim: 0xfff0d0, hat: 'straw', scarf: 0xd9503a, coat: 0, cape: 0, hair: 0x4a2a1c, kind: 'person' };
export const mendLook = l => { if (l && Object.keys(WAS).every(k => l[k] === WAS[k])) { const n = freshLook(); for (const k of Object.keys(WAS)) l[k] = n[k]; } return l; };
const DYE = [0x2b6fa8, 0xc2453a, 0x3f9a5a, 0x7a4aa0, 0xe0933a, 0x2f8f8a, 0xd0607e, 0x33466e, 0xf0c050, 0x8a5a3a, 0x3a3440, 0xf3e6cd, 0x5a6c96];
const T = {
  Body: [['kind', 'You are', Object.fromEntries(KINDS.map(k => [k, k[0].toUpperCase() + k.slice(1)]))], ['skin', 'Skin', [0xffdcc0, 0xf4c9a2, 0xe8b48c, 0xd9a078, 0xb87a50, 0x8a5638, 0x5f3a28], 'person'], ['fur', 'Fur', [0, 0xe07a30, 0xf2e8dc, 0xefe7da, 0x6a6470, 0x8d6a4a, 0x4a3a38, 0xc9a06a, 0x8fa8b8, 0xd98a9a], 'beast'], ['eyes', 'Eyes', { dot: 'Bright', happy: 'Smiling', sleepy: 'Sleepy' }], ['iris', 'Eye colour', [0x7a4a2a, 0x3f8f6a, 0x3f6fae, 0xe0a030, 0x8a5ab0, 0xc24a4a]], ['face', 'Extras', { [NONE]: 'None', glasses: 'Glasses', plaster: 'Plaster', freckles: 'Freckles', beard: 'Beard', blossom: 'Blossom pin', star: 'Star pin', scar: 'Scar' }]],
  Hair: [['style', 'Cut', { messy: 'Messy', short: 'Short', bob: 'Bob', long: 'Long', pony: 'Ponytail', bun: 'Bun', twin: 'Twin buns', braids: 'Braids', topknot: 'Topknot', thin: 'Thinning', none: 'None' }, 'person'], ['fringe', 'Fringe', { side: 'Swept', soft: 'Soft', spiky: 'Spiky', back: 'Pulled back' }, 'person'], ['hair', 'Colour', [0x2a1b18, 0x4a2a1c, 0x8a4a24, 0xc9883a, 0xe8c878, 0xb8b2ac, 0xf0ece4, 0xb03a3a, 0x3a4a8a, 0x3f7a6a, 0xd9809a], 'person'], ['hat', 'Hat', { [NONE]: 'None', straw: 'Straw hat', cone: 'Farmer\'s hat', leaf: 'Leaf', sack: 'Knit cap', cap: 'Captain\'s cap', band: 'Headband', mask: 'Fox mask', flowers: 'Flower crown', goggles: 'Goggles', feather: 'Feathers', hood: 'Hood', witch: 'Nettle\'s hat' }]],
  Clothes: [['robe', 'Robe', DYE], ['pat', 'Pattern', { plain: 'Plain', wave: 'Waves', star: 'Hemp leaf', blossom: 'Blossom', stripe: 'Stripes', check: 'Checks', arrow: 'Arrows' }], ['sash', 'Sash', DYE], ['trim', 'Trim', [0xfff0d0, 0xf0c050, 0xc2453a, 0x33466e, 0x2f8f8a, 0x3a3440]], ['coat', 'Coat', [0, ...DYE]], ['scarf', 'Scarf', [0, ...DYE]], ['cape', 'Cape', [0, ...DYE]], ['bag', 'Satchel', [0, 0x9a6a3c, 0xc4503a, 0x3f7a6a, 0x33466e]], ['uggs', 'Shoes', { [NONE]: 'Sandals', black: 'Black Uggs' }, 'uggs']],
};
/* a look as a short list, for sending to friends, and back again with every value checked against the wardrobe */
const ROWS = Object.values(T).flat(), okay = (o, v) => Array.isArray(o) ? o.includes(v) : typeof v === 'string' && Object.hasOwn(o, v);
export const packLook = l => ROWS.map(([k]) => l[k]);
export const openLook = a => { const l = freshLook(); if (Array.isArray(a)) ROWS.forEach(([k, , o], i) => { if (okay(o, a[i])) l[k] = a[i]; }); return l; };
export const heroGeo = (l, res = .026, bare = false) => { const o = { ...l, seed: 9, res, hold: 'staff', hero: true, pants: 0x6a4a63 }; if (bare) { delete o.hold; if (bare === 'fist') o.grip = true; } for (const k of ['fur', 'coat', 'scarf', 'cape', 'bag', 'hat', 'face']) if (!o[k]) delete o[k]; if (o.face === 'freckles') { o.freckles = true; delete o.face; } if (o.kind !== 'person') { delete o.style; } return figure(o); };

/* first: { name, go }: the same mirror before the first step in to a new world, with a name to give and a door to go out by */
export function wardrobe({ S, gfx, openPanel, wear, sfx, form = heroGeo, first = null }) {
  let tab = 'Body', turn = -.45, geo = null; const l = S.look, box = document.getElementById('panelBox'), mat = surf('solid', { nocut: true });
  const css = c => '#' + c.toString(16).padStart(6, '0'), who = () => l.kind === 'person' ? 'person' : 'beast', got = c => !NEWDYE.includes(c) || Object.entries(DYES).some(([k, d]) => d[1] === c && S.shop?.own['dye:' + k]); /* the tailor's colours only once bought */
  /* clothes from head to foot, face and hair from close by; rough while it is being turned, fine when it stands */
  const picture = (fine = true) => { const c = gfx.thumb([[geo, mat]], fine ? 600 : 300, tab === 'Clothes' ? 'full' : 'bust', turn), v = document.getElementById('me').getContext('2d'); v.clearRect(0, 0, 600, 600); v.drawImage(c, 0, 0, 600, 600); };
  const build = () => { geo?.dispose(); detail.k = 1.25; geo = form(l, .03); detail.k = 1; };
  function draw() {
    const top = box.scrollTop, rows = T[tab].filter(r => !r[3] || (r[3] === 'uggs' ? S.uggs : r[3] === who())).sort((a, b) => (b[3] === 'uggs') - (a[3] === 'uggs')).map(([k, n, o]) => `<div class="pickrow"><span>${n}</span><div>${Array.isArray(o) ? o.filter(got).map(c => `<button class="dye ${l[k] === c ? 'sel' : ''}" data-k="${k}" data-v="${c}" aria-label="${n} ${c ? css(c) : 'none'}" style="background:${c ? css(c) : 'none'}">${c ? '' : k === 'fur' ? '<svg viewBox="0 0 20 20" style="padding:9px"><path d="m10 1 2.7 6 6.300.7-4.700 4.300 1.300 6.500-5.600-3.300-5.600 3.300 1.300-6.500L1 7.700 7.300 7z" fill="#a8702a"/></svg>' : '<svg viewBox="0 0 20 20" style="padding:10px"><path d="m3 3 14 14M17 3 3 17" stroke="#694833" stroke-width="3" stroke-linecap="round"/></svg>'}</button>`).join('') : Object.entries(o).filter(([v]) => v !== 'witch' || S.witch?.done).map(([v, t]) => `<button class="opt ${l[k] === v ? 'sel' : ''}" data-k="${k}" data-v="${v}">${t}</button>`).join('')}</div></div>`).join('');
    openPanel(first ? 'Who are you?' : 'Wardrobe', `<div class="ward${first ? ' first' : ''}">${first ? '<div class="wl">' : ''}<canvas id="me" width="600" height="600" aria-label="Your character. Drag to turn"></canvas>${first ? '<label for="myname">Your name</label><input id="myname" maxlength="16" autocomplete="off"><button class="big" id="setoff">Set off</button><small>You can change all of this later in the book</small></div>' : ''}<div><div class="tabs" role="tablist">${Object.keys(T).map(t => `<button role="tab" aria-selected="${t === tab}" data-t="${t}">${t}</button>`).join('')}<button data-r="1">Surprise me</button></div>${rows}</div></div>`, () => {
      box.classList.add('wide'); picture(); box.scrollTop = top; if (first) { const n = document.getElementById('myname'); n.value = first.name; n.oninput = () => first.name = n.value; n.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); first.go(); } }; document.getElementById('setoff').onclick = () => first.go(); } let d = null; const me = document.getElementById('me');
      me.onpointerdown = e => { d = e.clientX; me.setPointerCapture(e.pointerId); }; me.onpointermove = e => { if (d === null) return; turn += (e.clientX - d) * .013; d = e.clientX; picture(false); }; me.onpointerup = me.onpointercancel = () => { if (d !== null) picture(); d = null; };
      box.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { tab = b.dataset.t; draw(); });
      box.querySelectorAll('[data-k]').forEach(b => b.onclick = () => { const k = b.dataset.k, v = b.dataset.v; l[k] = b.classList.contains('dye') ? +v : v; sfx.get(); build(); wear(); draw(); });
      box.querySelector('[data-r]').onclick = () => { for (const t of Object.values(T)) for (const [k, , o] of t) { if (k === 'uggs') continue; const v = Array.isArray(o) ? o.filter(got) : Object.keys(o).filter(v => v !== 'witch' || S.witch?.done); l[k] = v[Math.random() * v.length | 0]; if (['coat', 'cape', 'face', 'bag'].includes(k) && Math.random() < .5) l[k] = Array.isArray(o) ? 0 : NONE; } sfx.get(); build(); wear(); draw(); };
    });
  }
  build(); draw();
}

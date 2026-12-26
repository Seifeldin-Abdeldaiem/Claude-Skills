/* Going to bed together. Alone, sleeping is instant. With friends on the island the night only passes once everybody is in bed: whoever lies there already sees who is missing and
   can always get up again. Two fit side by side. The one who has been here longest says when it is morning (did 'dn' in net.js); the message carries the number of the new clock and the
   weather, so that everybody wakes to the same hour, whoever hears it first and whoever drops out halfway. */
import * as THREE from 'three';
import { MB, L, C, mixc } from './mb.js';
import { blob } from './sculpt.js';
import { surf } from './gfx.js';
import { flat } from './homeware.js';
import { ic } from './icons.js';
import { size } from './decor.js';

const $ = id => document.getElementById(id), BEDS = ['dbed', 'mat', 'guest', 'futon'], HIGH = { mat: .10, dbed: .17, guest: .17, futon: .17 }, GAP = .44;
const e = v => String(v).replace(/[<>&"]/g, '');
export function initBed(G) {
  const { S, sky, sfx, toast, inner, net } = G, el = document.createElement('div'); el.id = 'abed'; el.className = 'tray'; document.body.append(el);
  let me = null, due = null, all = 0, noted = new Map(), text = '', cover = null;
  const others = () => net.live(), sleepy = p => !!p.rest;
  /* where the bodies lie: feet towards the room, head on the pillow. side 0 and 1 share the bed, 2 is the floor beside it */
  function place(it, side) { const R = inner.room, [w, d] = size(it[0], it[3]), a = it[3] * Math.PI / 2, cx = it[1] + w / 2 - R.w / 2, cz = it[2] + d / 2 - R.d / 2, s = side === 2 ? 1.45 : (it[0] === 'futon' ? .32 : GAP) * (side ? 1 : -1), f = .66; return { side, x: cx + Math.cos(a) * s + Math.sin(a) * f, z: cz - Math.sin(a) * s + Math.cos(a) * f, a, y: side === 2 ? .06 : HIGH[it[0]] }; }
  const same = (p, q) => Math.abs(p.rest.x - q.x) < .12 && Math.abs(p.rest.z - q.z) < .12, inRoom = () => net.mates().filter(sleepy);
  /* the nearest bed with room in it, on the side you stand on */
  function choose() { const P = inner.P, b = inner.room.data.items.filter(i => BEDS.includes(i[0])).map(i => [i, place(i, 0), place(i, 1)]).sort((a, b) => Math.hypot(a[1].x - P.x, a[1].z - P.z) - Math.hypot(b[1].x - P.x, b[1].z - P.z)); if (!b.length) return null; for (const [, l, r] of b) { const o = [l, r].filter(s => !inRoom().some(p => same(p, s))); if (o.length) return o.sort((s, t) => Math.hypot(s.x - P.x, s.z - P.z) - Math.hypot(t.x - P.x, t.z - P.z))[0]; } return place(b[0][0], 2); }
  const day = () => Math.floor(S.time / 960), tell = () => net.rest(me && [me.side, Math.round(me.x * 100), Math.round(me.z * 100), Math.round(me.y * 100), Math.round(me.a * 100), G.grows() ? 1 : 0]);
  function lie() { const s = choose() || { side: 3, x: inner.P.x, z: inner.P.z, a: 0, y: 0 }; me = { ...s, day: day(), t: 0 }; if (s.side < 3) inner.lie(eye(s)); document.body.classList.add('abed'); sfx.pat(); tell(); all = 0; covers(); draw(); }
  const eye = s => ({ x: s.x - Math.sin(s.a) * 1.36, z: s.z - Math.cos(s.a) * 1.36, y: s.y + .36, yaw: s.a + Math.PI });
  /* false: nobody else is here, so there is nothing to wait for */
  function go() { if (me || !others().length) return !!me; if (inner.room.on && inner.room.data.items.some(i => BEDS.includes(i[0]))) { lie(); return true; } if (net.view) net.seeLand(null); if (!G.homely.goIn(() => { G.homely.stand(1.3); G.warp(); lie(); })) { me = { side: 3, x: 0, z: 0, a: 0, y: 0, day: day(), t: 0 }; tell(); draw(); } return true; }
  function up(quiet) { if (!me) return; const s = me; me = null; all = 0; tell(); document.body.classList.remove('abed'); if (inner.room.on && s.side < 3) { inner.lie(null); beside(s); } draw(); if (!quiet) sfx.pat(); }
  function beside(s) { const P = inner.P, o = s.side ? 1 : -1, c = Math.cos(s.a), n = Math.sin(s.a); for (const [a, b] of [[.95, -.9], [.95, -.3], [1.3, -.6], [.9, .5], [-.5, .7], [0, .9], [1.6, 0], [-1.9, -.6], [-2.3, 0]]) { const x = s.x + c * a * o + n * b, z = s.z - n * a * o + c * b; if (inner.free(x, z)) { P.x = x; P.z = z; break; } } P.yaw = Math.atan2(P.x, P.z) || 0; P.pitch = .06; }
  /* morning, for everybody at once. v: number of the new clock, kd: the weather */
  function dawn(v, kd) { if (!net.newer(v)) return; if (!me) return; due = { v, kd }; }
  function wake() { const d = due; due = null; if (!me) return; const s = me, own = !inner.own; net.dawned(d.v); G.morning(d.kd); up(true); if (G.grown()) return; if (!own && others().some(p => p.rest?.g)) { G.leaveAll(); G.outdoors(); } G.homely.dawn(); }
  function draw() {
    const ps = me ? others() : [], n = ps.filter(sleepy).length + 1, miss = ps.filter(p => !sleepy(p)), t = !me ? '' : due || !miss.length ? '<b>Good night</b>' : `<b>Waiting for ${miss.length > 2 ? `${miss.length} friends` : miss.map(p => e(p.name)).join(' and ')} (${n}/${ps.length + 1})</b><small>${miss.length === 1 ? e(net.where(miss[0])) : 'Morning comes when everybody is in bed'}</small><button>Get up <kbd class="desk">E</kbd></button>`;
    if (t === text) return; text = t; el.innerHTML = t; el.classList.toggle('on', !!t); const b = el.querySelector('button'); if (b) b.onclick = () => up();
  }
  /* quilts drawn up over whoever lies there */
  const quilt = () => { const m = new MB(811); blob(m, (x, y, z) => { const w = .36 + .03 * Math.sin(z * 5), q = Math.hypot(Math.max(Math.abs(x) - w * .60, 0) / .74, Math.max(y, 0) / (z > .46 ? 1.5 : 1.12 - z * .12), Math.max(Math.abs(z) - .52, 0)) - .20; return q + Math.sin(x * 9 + z * 4) * .006; }, { lo: [-.5, -.05, -.8], hi: [.5, .42, .8], res: .045, c: (x, y, z) => z < -.48 ? C(0xf6efdd) : mixc(C(0x2f5d9a), C(0xf0d58e), Math.sin(z * 13) > .6 ? 1 : 0), l: L.cloth }); flat(m, 0); return m.geo(); };
  function covers() { if (!inner.room.on) return; const l = inRoom().map(p => p.rest); if (me && me.side < 3) l.push(me); if (!l.length) { if (cover) cover.visible = false; return; } if (!cover) { cover = new THREE.InstancedMesh(quilt(), surf('solid', { nocut: true }), 6); cover.frustumCulled = false; cover.castShadow = cover.receiveShadow = true; } if (cover.parent !== inner.scene) inner.scene.add(cover); cover.visible = true; cover.count = Math.min(6, l.length); l.slice(0, 6).forEach((s, i) => { O.position.set(s.x - Math.sin(s.a) * .52, s.y + .08, s.z - Math.cos(s.a) * .52); O.rotation.y = s.a; O.updateMatrix(); cover.setMatrixAt(i, O.matrix); }); cover.instanceMatrix.needsUpdate = true; }
  const O = new THREE.Object3D(); let slow = 0;
  function tick(dt) {
    if (due && !G.travelling()) G.swap(wake); if (me) me.t += dt; if ((slow -= dt) > 0) return; const q = .2 - slow; slow = .2; covers();
    const ps = others(); for (const p of ps) { const was = noted.get(p.tag); if (!!p.rest !== !!was) { noted.set(p.tag, !!p.rest); if (p.rest && was !== undefined && !me) toast(`${ic('home')} ${e(p.name)} has gone to bed`); } } for (const t of noted.keys()) if (!ps.some(p => p.tag === t)) noted.delete(t); for (const p of ps) if (!noted.has(p.tag)) noted.set(p.tag, !!p.rest);
    if (!me) { if (text) draw(); return; }
    /* taken somewhere else, or the sun came up by itself */
    if (me.side < 3 && !inner.room.on) return up(true); if (day() !== me.day && !due) { up(true); toast('The sun is up'); return G.homely.dawn(); }
    /* two who chose the same side at the same moment: the one who came to the island later moves over */
    const c = me.side < 2 && inRoom().find(p => same(p, me) && net.before(p)); if (c) { me.side = 3; const s = choose(); if (s) { Object.assign(me, s); inner.lie(eye(me)); } }
    tell(); draw(); if (due) return; if (ps.every(sleepy)) { all += q; const rank = ps.filter(p => net.before(p)).length; if (me.t > .9 && all > .7 + rank * 4) { const w = G.weather(), v = net.next(); net.act('dn', v, w); due = { v, kd: w }; draw(); } } else all = 0;
  }
  return { go, up, tick, dawn, get on() { return !!me; }, get spot() { return me; }, get waiting() { return !!me && !due; }, eye };
}

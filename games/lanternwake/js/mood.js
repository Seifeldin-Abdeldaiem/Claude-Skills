/* Light and air of each place, and a switch for making a place feel wrong.

   world.mood.eerie(amount, x, z, radius)
     amount 0 to 1. With x, z and radius it works around that point only; without them it covers the whole view.
     Colours drain, lanterns there dim, flicker and lean towards the point, mist thickens on the ground, and the edge of the picture darkens
     (only as far as the player is inside it). It fades in and out by itself; the wearer's own lantern stays as it is.
     Call it once to start and with 0 to end. eerie(0) costs nothing and changes nothing. A new call moves or replaces the old one.
   world.mood.now    how strong it is at the player, 0 to 1, for sound and the like
   world.mood.place(name)   the place the player is in; the main loop calls it
   Set world.mood.off = true (Settings: Spooky moments) and every call fades to nothing. */
import { FAR_MOODS } from './farmood.js';
import * as THREE from 'three';
import { U } from './gfx.js';
import { hyp } from './mb.js';

const v = (...a) => new THREE.Vector3(...a);
/* shade: tint of the dark parts, glow: tint of the lit parts, lan: strength of lantern light, low: mist on the ground, mist: its colour, sat: colourfulness, fallen: petals and leaves */
const BASE = { shade: v(.70, 1.00, 1.06), glow: v(1.07, 1.00, .84), lan: 1.12, low: .30, mist: v(0.14, 0.21, 0.24), sat: 1.22, a: v(.62, .30, .10), b: v(.42, .40, .10), n: .45 };
const PLACES = {
  ...FAR_MOODS,
  'Lantern City': { shade: v(.76, .93, 1.14), glow: v(1.08, .99, .85), lan: .98, low: 0, a: v(.85, .38, .46), b: v(.95, .60, .62), n: .8 },
  'Moonwater Harbor': { shade: v(.62, .98, 1.18), glow: v(1.06, 1.00, .86), lan: 1.02, low: .34, mist: v(0.12, 0.22, 0.31), a: v(.60, .42, .12), b: v(.50, .34, .12), n: .35 },
  'Whispering Forest': { shade: v(.62, 1.06, .96), glow: v(1.04, 1.03, .78), lan: 1.02, low: .46, mist: v(0.12, 0.24, 0.19), a: v(.40, .48, .10), b: v(.66, .34, .08), n: .9 },
  'Great Shrine Hill': { shade: v(.80, .92, 1.12), glow: v(1.12, .955, .84), lan: 1.12, low: .22, mist: v(0.22, 0.19, 0.27), a: v(.95, .52, .60), b: v(.90, .70, .74), n: 1 },
  'Rice Village': { shade: v(.70, 1.02, .98), glow: v(1.08, 1.02, .76), lan: 1.08, low: .44, mist: v(0.18, 0.22, 0.18), a: v(.70, .56, .18), b: v(.56, .48, .14), n: .5 },
  'The Hollow': { shade: v(.74, .96, 1.14), glow: v(1.00, .99, .98), lan: .80, low: .95, mist: v(0.10, 0.25, 0.24), sat: 1.02, a: v(.26, .24, .20), b: v(.34, .28, .20), n: .5 },
  'Maple Lake': { shade: v(.80, .90, 1.16), glow: v(1.13, .97, .78), lan: 1.06, low: .60, mist: v(0.22, 0.20, 0.26), a: v(.85, .24, .07), b: v(.90, .46, .08), n: 1 },
  'Bamboo Deep': { shade: v(.58, 1.06, 1.02), glow: v(1.00, 1.04, .82), lan: .98, low: .72, mist: v(0.10, 0.24, 0.21), a: v(.46, .52, .14), b: v(.60, .56, .22), n: .7 },
  'Your Land': { shade: v(.74, .98, 1.04), glow: v(1.09, 1.00, .82), lan: 1.12, low: .16, a: v(.90, .50, .54), b: v(.62, .50, .14), n: .5 },
};
const DAYSHADE = v(.93, .99, 1.08), DAYGLOW = v(1.03, 1.0, .955), DAYMIST = new THREE.Color(.50, .56, .62);
/* late sun: long warm light and blue shade. Rain by day: everything a little greyer and colder. */
const GOLDSHADE = v(.74, .88, 1.30), GOLDGLOW = v(1.15, 1.0, .76), RAINSHADE = v(.86, .95, 1.10), RAINGLOW = v(.93, .98, 1.03), ease = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const GLOAM = { ...BASE, shade: v(.62, .92, 1.34), glow: v(1.02, .97, .98), lan: 1.06, low: 0, sat: 1.06 };
/* the lairs that lie in a wood: one in autumn, one in old green */
const EMBERS = { ...GLOAM, shade: v(1.06, .82, 1.02), glow: v(1.18, .92, .76), lan: 1.14 }, MOSS = { ...GLOAM, shade: v(.72, 1.02, .98), glow: v(1.06, 1.0, .84), lan: 1.12 };
const CAVE = { ...BASE, shade: v(.72, 1.02, 1.03), glow: v(1.09, .99, .82), lan: 1.22, low: 0 };

export class Mood {
  constructor(gfx) { this.g = gfx; this.to = BASE; this.at = { shade: BASE.shade.clone(), glow: BASE.glow.clone(), mist: BASE.mist.clone(), a: BASE.a.clone(), b: BASE.b.clone(), lan: BASE.lan, low: 0, sat: BASE.sat, n: BASE.n }; this.want = 0; this.now = 0; this.k = 0; this.off = false; }
  place(name) { this.to = name === 'cave' ? CAVE : name === 'gloam' ? GLOAM : name === 'embers' ? EMBERS : name === 'moss' ? MOSS : PLACES[name] || BASE; }
  eerie(amount = 0, x, z, radius = 0) {
    amount = Math.max(0, Math.min(1, +amount || 0)); this.want = amount; const e = U.uEer.value; if (!amount) return;
    const px = Number.isFinite(x) ? x : 0, pz = Number.isFinite(z) ? z : 0, r = Number.isFinite(x) && radius > 0 ? radius : 0; if (this.k < .02) e.set(px, pz, r, e.w); else this.next = [px, pz, r]; if (r === e.z) { e.x = px; e.y = pz; this.next = null; }
  }
  /* dt in seconds, where the player stands, time since sunset in hours and the weather numbers */
  update(dt, x, z, hour = 5, sky = null) {
    const A = this.at, T = this.to, k = 1 - Math.exp(-dt * .7), P = this.g.P, F = P.final.uniforms, X = P.aux.uniforms, e = U.uEer.value; for (const q of ['shade', 'glow', 'mist', 'a', 'b']) A[q].lerp(T[q] || BASE[q], k); for (const q of ['lan', 'low', 'sat', 'n']) A[q] += ((T[q] ?? BASE[q]) - A[q]) * k;
    const D = U.uDay.value; const goal = this.off ? 0 : this.next ? 0 : this.want; this.k += (goal - this.k) * (1 - Math.exp(-dt * (goal > this.k ? .9 : 1.6))); if (this.k < .004 && !goal) { this.k = 0; if (this.next) { e.set(...this.next, 0); this.next = null; } } e.w = this.k;
    const d = e.z > 0 ? hyp(x - e.x, z - e.y) : 0, here = this.k * (e.z > 0 ? Math.max(0, Math.min(1, (e.z * 1.15 - d) / (e.z * .7))) : 1); this.now = here;
    F.uShade.value.copy(A.shade).lerp(DAYSHADE, D * .8); F.uGlow.value.copy(A.glow).lerp(DAYGLOW, D * .8); const hr = hour, wet = sky ? Math.min(1, sky.rain * 1.6) * D : 0, gold = ease(4.2, 5.1, hr) * (1 - ease(5.9, 6.5, hr)) * (1 - (sky ? sky.cloud * .8 : 0)); F.uShade.value.lerp(GOLDSHADE, gold * .85).lerp(RAINSHADE, wet); F.uGlow.value.lerp(GOLDGLOW, gold * .85).lerp(RAINGLOW, wet); F.uVig.value.set(here, here * .32, 0, 0); U.uLan.value = A.lan; const late = Math.max(0, Math.min(1, (hour - 6.4) / 1.2)) * (1 - D) + (hour > 11 ? .8 : hour < .7 ? .8 - hour : 0) * D; X.uLow.value = sky ? A.low * (.35 + .65 * late) * (sky.wind > 1.6 ? .35 : 1) * (sky.haze > 1.5 ? 1.7 : 1) * (D > .5 && !(late > 0) && sky.haze < 1.5 ? 0 : 1) : 0; X.uMist.value.setRGB(A.mist.x, A.mist.y, A.mist.z).lerp(DAYMIST, D); this.sat = (A.sat + (1.20 - A.sat) * D) * (1 - .30 * wet) * (1 + .06 * gold);
  }
}

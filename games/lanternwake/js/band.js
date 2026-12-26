/* The band. Every instrument is worked out by hand, sample by sample, at a few pitches; a note plays the nearest one a little faster or slower.
   So a note costs one voice, whatever the instrument is made of. Notes are MIDI numbers (60 is middle C). */
import { E, S, blank, build, osc, hiss, loudness, db, room, voice, rnd } from './sound.js';

const TAU = Math.PI * 2, freq = m => 440 * Math.pow(2, (m - 69) / 12), noise1 = () => Math.random() * 2 - 1;
/* a string, worked out the way a real one rings: a burst of noise going round and round and losing its edge. bright: the plectrum, where: the place it is plucked, ring: seconds */
function string(f, sr, secs, { bright = .5, where = .18, ring = 3, body = 0 }) {
  const n = sr * secs | 0, d = new Float32Array(n), L = sr / f, M = Math.floor(L - .5), fr = L - .5 - M, line = new Float32Array(M + 1), pick = Math.max(1, M * where | 0); let l = 0, avg = 0;
  for (let i = 0; i <= M; i++) { l += (noise1() - l) * bright; line[i] = l; } const raw = line.slice(); for (let i = 0; i <= M; i++) line[i] -= raw[(i + pick) % (M + 1)] * .85; for (const x of line) avg += x / (M + 1); for (let i = 0; i <= M; i++) line[i] -= avg;
  const loss = Math.pow(.001, 1 / (f * ring)); let p = 0, prev = 0, b1 = 0, b2 = 0, c1 = 0, c2 = 0; const R = Math.exp(-Math.PI * 60 / sr), k1 = 2 * R * Math.cos(TAU * 215 / sr), k2 = 2 * R * Math.cos(TAU * 420 / sr), R2 = R * R;
  for (let i = 0; i < n; i++) { const a = line[p], q = line[p === M ? 0 : p + 1], x = a * fr + q * (1 - fr); line[p] = (x + prev) * .5 * loss; prev = x; if (++p > M) p = 0; if (body) { const y = x + k1 * b1 - R2 * b2, z = x + k2 * c1 - R2 * c2; b2 = b1; b1 = y; c2 = c1; c1 = z; d[i] = x + (y * .05 + z * .04) * body; } else d[i] = x; } return d;
}
/* things that are struck: partials that die away, each at its own speed. l: [ratio, loudness, seconds], knock: the felt or the stick */
function struck(f, sr, secs, l, knock = 0, kf = 900, rise = .002) {
  const n = sr * secs | 0, d = new Float32Array(n); for (const [k, v, t] of l) { const w = TAU * f * k / sr; if (w > 2.6) continue; const r = Math.pow(.001, 1 / (t * sr)), c = 2 * r * Math.cos(w), r2 = r * r; let y1 = 0, y2 = -v * Math.sin(w) / r; for (let i = 0; i < n; i++) { const y = c * y1 - r2 * y2; y2 = y1; y1 = y; d[i] += y; } }
  if (knock) { let q = 0; const a = Math.exp(-TAU * kf / sr), m = sr * .05 | 0; for (let i = 0; i < m; i++) { q = q * a + noise1() * (1 - a); d[i] += q * knock * Math.exp(-i / m * 6) * 6; } } const u = Math.max(8, sr * rise | 0); for (let i = 0; i < u; i++) d[i] *= i / u; return d;
}
/* things that are blown or bowed. h: loudness of each overtone, vib: how deep, breath, slide: cents it starts below the note */
function blown(f, sr, secs, { h, vib = .005, rate = 5, breath = 0, slide = 0, beat = 0, trem = 0, late = .35 }) {
  const N = 1024, tab = new Float32Array(N + 1); h.forEach((v, i) => { if (f * (i + 1) < sr * .42) for (let k = 0; k <= N; k++) tab[k] += v * Math.sin(TAU * (i + 1) * k / N); });
  const n = sr * secs | 0, d = new Float32Array(n), R = Math.exp(-Math.PI * 190 / sr), kk = 2 * R * Math.cos(TAU * Math.min(f * 2, sr * .3) / sr), R2 = R * R; let p1 = 0, p2 = .37, y1 = 0, y2 = 0, drift = 0;
  for (let i = 0; i < n; i++) { const t = i / sr, on = Math.min(1, Math.max(0, (t - late) / .6)), s = Math.sin(TAU * rate * t), g = 1 + vib * on * s - slide / 1731 * Math.exp(-t / .045) + drift; if (i % 64 === 0) drift += (noise1() * .0011 - drift) * .06; p1 += f * g / sr; if (p1 >= 1) p1 -= 1; let x = tab[p1 * N | 0]; if (beat) { p2 += f * (g + beat) / sr; if (p2 >= 1) p2 -= 1; x = (x + tab[p2 * N | 0]) * .62; } if (breath) { const y = noise1() + kk * y1 - R2 * y2; y2 = y1; y1 = y; x += y * breath * (.05 + .22 * Math.exp(-t / .05)); } d[i] = x * (1 - trem * on * (.5 + .5 * s)); } return d;
}
/* felt: overtones a little sharp, the high ones gone at once, two strings a hair apart */
const felt = f => { const l = [], t = 3.6 * Math.pow(262 / f, .45); for (let n = 1; n < 10; n++) { const k = n * Math.sqrt(1 + 3.4e-4 * n * n), v = Math.exp(-(n - 1) * (.62 + f / 1500)) * (n === 2 ? .8 : 1), s = t / (1 + .55 * (n - 1)); l.push([k, v, s * .45], [k * 1.0009, v * .55, s]); } return l; };
/* sr: samples a second, step: semitones between worked-out pitches, secs, v: loudness against the others, pan, wet: room, a and r: rise and fall in seconds for held notes, p: how fast it dies away */
const I = {
  koto: { sr: 32000, step: 3, secs: 2.8, v: 1, pan: -.16, wet: 1, make: (f, r, s) => string(f, r, s, { bright: .58, where: .13, ring: Math.min(4.4, 1.3 + 420 / f), body: .8 }) },
  lute: { sr: 24000, step: 3, secs: 2.2, v: .9, pan: .24, wet: 1, make: (f, r, s) => string(f, r, s, { bright: .30, where: .3, ring: Math.min(3.4, 1 + 300 / f), body: 1.4 }) },
  bass: { sr: 22050, step: 4, secs: 2.0, v: .95, pan: 0, wet: 0, cut: .12, make: (f, r, s) => { const d = string(f, r, s, { bright: .16, where: .24, ring: 2.6, body: .5 }), w = TAU * f / r; for (let i = 0; i < d.length; i++) d[i] += .3 * Math.sin(w * i) * Math.exp(-i / r * 2.2) * Math.min(1, i / 200); return d; } },
  piano: { sr: 24000, step: 3, secs: 3.0, v: 1, pan: -.06, wet: 1, make: (f, r, s) => struck(f, r, s, felt(f), .05, 420, .004) },
  bell: { sr: 32000, step: 4, secs: 2.6, v: .62, pan: .3, wet: 2, make: (f, r, s) => struck(f, r, s, [[1, 1, 2.4], [1.003, .4, 2.6], [2.756, .24, .8], [5.404, .07, .3]], .02, 2200) },
  kalimba: { sr: 24000, step: 4, secs: 1.5, v: .8, pan: .28, wet: 1, make: (f, r, s) => struck(f, r, s, [[1, 1, 1.4], [2.99, .22, .22], [5.8, .10, .08]], .06, 1500) },
  marimba: { sr: 24000, step: 4, secs: .9, v: .9, pan: .12, wet: 1, make: (f, r, s) => struck(f, r, s, [[1, 1, .62], [3.93, .26, .14], [9.2, .06, .05]], .10, 1300) },
  flute: { sr: 24000, step: 4, secs: 4.6, v: .85, pan: .08, wet: 2, a: .055, r: .14, make: (f, r, s) => blown(f, r, s, { h: [1, .30, .13, .035, .012], vib: .0062, rate: 4.9, breath: .55, slide: 55, trem: .13 }) },
  low: { sr: 22050, step: 4, secs: 5.4, v: .85, pan: -.2, wet: 2, a: .12, r: .3, make: (f, r, s) => blown(f, r, s, { h: [1, .42, .20, .05, .03], vib: .009, rate: 4.2, breath: 1.1, slide: 90, trem: .2 }) },
  reed: { sr: 24000, step: 4, secs: 3.4, v: .55, pan: .14, wet: 1, a: .04, r: .09, make: (f, r, s) => blown(f, r, s, { h: [1, .62, .50, .26, .16, .09, .06, .03], vib: .0012, rate: 5.4, beat: .0032, trem: .08 }) },
  hum: { sr: 22050, step: 4, secs: 5, v: .8, pan: .05, wet: 2, a: .10, r: .24, make: (f, r, s) => blown(f, r, s, { h: [1, .5, .42, .12, .05, .06, .03].map((v, i) => v * (Math.abs(f * (i + 1) - 640) < 260 ? 1.4 : 1)), vib: .008, rate: 4.8, breath: .12, slide: 70, trem: .10, beat: .0014 }) },
  pad: { sr: 16000, step: 4, secs: 8, v: .7, pan: 0, wet: 2, a: 1.0, r: 1.3, make: (f, r, s) => blown(f, r, s, { h: [1, .34, .20, .07, .05, .02], vib: .0022, rate: .37, beat: .0021, late: 0, trem: .22 }) },
  bow: { sr: 24000, step: 4, secs: 6, v: .5, pan: .3, wet: 2, a: 1.4, r: 1.8, make: (f, r, s) => blown(f, r, s, { h: [1, .1, .3, .04, .09], vib: .004, rate: 3.1, breath: .5, beat: .0017, trem: .3 }) },
  horn: { sr: 22050, step: 4, secs: 3.4, v: .8, pan: 0, wet: 2, a: .05, r: .16, make: (f, r, s) => blown(f, r, s, { h: [1, .8, .56, .36, .22, .13, .08, .05], vib: .004, rate: 4.6, beat: .0028, slide: 60, trem: .06 }) },
};
const lib = new Map(); const near = (k, m) => Math.round(m / I[k].step) * I[k].step;
export const ready = (k, m) => KIT[k] ? !!KIT[k].b : lib.has(k + near(k, m));
/* one pitch of one instrument. It takes a millisecond or three, so the band asks ahead and gets them one at a time */
/* the sound of one pitch as bare numbers: nothing but sums, so that a helper thread can do it while the game goes on */
export function raw(k, q) {
  const o = I[k], d = o.make(freq(q), o.sr, o.secs), n = d.length; let pk = 0, mean = 0; for (const x of d) mean += x / n;
  for (let i = 0; i < n; i++) { d[i] = (d[i] - mean) * Math.min(1, (n - 1 - i) / (o.sr * .12)); const a = Math.abs(d[i]); if (a > pk) pk = a; } const g = Math.min(db(-16 - loudness(d, o.sr, .12)), 2.4 / pk); for (let i = 0; i < n; i++) { const x = d[i] * g, a = Math.abs(x); d[i] = (a < .5 ? x : Math.sign(x) * (.5 + .35 * Math.tanh((a - .5) / .35))) * (i < 48 ? i / 48 : 1); }
  return d;
}
const keep = (key, k, d) => { const b = blank(d.length, I[k].sr); b.getChannelData(0).set(d); lib.set(key, b); if (lib.size > 130) lib.delete(lib.keys().next().value); return b; };
export function sample(k, m) { const q = near(k, m), key = k + q; return lib.get(key) || keep(key, k, raw(k, q)); }
/* the helper thread. Where a page may not have one, the pitches are made here, one at a time between frames */
let hand = null; const asked = new Map();
export function order(k, m) {
  if (hand === null) try { hand = new Worker(new URL('./tuner.js', import.meta.url), { type: 'module' }); hand.onmessage = ({ data: [k, q, d] }) => { asked.delete(k + q); keep(k + q, k, d); }; hand.onerror = () => { hand = false; asked.clear(); }; } catch { hand = false; }
  if (!hand) { sample(k, m); return; } const q = near(k, m), key = k + q; const t = asked.get(key), n = performance.now(); if (t && n - t < 5000) return; if (t) { hand.terminate(); hand = false; asked.clear(); sample(k, m); return; } asked.set(key, n); hand.postMessage([k, q]);
}
/* drums and small things: made in layers, once */
export const KIT = {
  taiko: { secs: .9, v: 1, pan: -.05, wet: 1, f: () => { osc(118, .42, .9, { f2: 62, sl: .10 }); osc(188, .16, .34, { f2: 128, sl: .08 }); osc(286, .07, .14); hiss(.035, .30, { type: 'lowpass', f: 1300 }); } },
  soft: { secs: .7, v: .9, pan: .05, wet: 1, f: () => { osc(104, .34, .9, { f2: 72, sl: .12, a: .008 }); osc(176, .13, .30, { f2: 140, a: .006 }); hiss(.05, .06, { type: 'lowpass', f: 600, a: .006 }); } },
  rim: { secs: .25, v: .5, pan: .35, wet: 1, f: () => { osc(228, .09, .8, { f2: 170 }); osc(540, .03, .25); hiss(.02, .3, { f: 1500 }); } },
  shake: { secs: .14, v: .22, pan: .38, wet: 0, f: () => { hiss(.06, .5, { f: 5200, q: .7, a: .016 }); } },
  brush: { secs: .3, v: .26, pan: .2, wet: 0, f: () => { hiss(.15, .5, { f: 3000, q: .5, a: .04 }); } },
  block: { secs: .16, v: .34, pan: -.36, wet: 1, f: () => { osc(880, .05, .8); osc(1390, .03, .35); } },
  knock: { secs: .3, v: .6, pan: .25, wet: 2, f: () => { osc(330, .10, .8, { f2: 296 }); osc(890, .04, .25); hiss(.012, .2, { f: 900 }); } },
  heart: { secs: .8, v: .9, pan: 0, wet: 1, f: () => { osc(92, .30, .9, { f2: 58, sl: .14, a: .012 }); osc(150, .14, .25, { f2: 104, a: .01 }); } },
};
export const tuneKit = async () => { for (const k in KIT) await drumOf(k); };
const drumOf = k => { const q = KIT[k]; return q.p ??= build(q.secs, q.f).then(b => { const d = b.getChannelData(0), g = Math.min(db(-16 - loudness(d, b.sampleRate)), 3); for (let i = 0; i < d.length; i++) d[i] *= g * Math.min(1, (d.length - 1 - i) / 400); q.b = b; }); };

/* a note. t: when (desk time), d: how long it is held, v: 0 to 1 */
export function note(k, m, t, d, v, o = {}) {
  if (!E || S.muted) return; const drum = KIT[k], q = drum || I[k]; if (drum && !drum.b) return void drumOf(k); const b = drum ? drum.b : sample(k, m), lv = db(-16) * q.v * v; if (!room(lv, t, true)) return;
  const c = E.c, s = c.createBufferSource(), g = c.createGain(), held = q.a !== undefined, rate = (drum ? rnd(.985, 1.015) : freq(m) / freq(near(k, m))) * (S.sour && !drum ? Math.pow(2, S.sour * (.6 + .4 * Math.sin(m)) / 1200) : 1), len = b.duration / rate, p = g.gain, V = q.v * v; p.value = held ? 0 : V;
  s.buffer = b; s.playbackRate.value = rate; let end = t + len; if (held) { const a = Math.min(q.a, d * .5), e = Math.min(t + d, t + len - q.r * 3); p.setValueAtTime(0, t); p.linearRampToValueAtTime(V, t + a); p.setValueAtTime(V, Math.max(t + a, e - .01)); p.setTargetAtTime(0, Math.max(t + a, e), q.r / 2.4); end = Math.min(end, e + q.r * 2.6); } else { p.setValueAtTime(V, t); const x = o.cut || q.cut; if (x) { p.setValueAtTime(V, t + d); p.setTargetAtTime(0, t + d, x); end = Math.min(end, t + d + x * 6); } }
  s.connect(g); s.start(t); s.stop(end); voice(s, g, strip(o.fx ? 'fx' : 'music', k, q), t, end, lv, held ? .25 : 2, true);
}
const strip = (bus, k, q) => E.strips[bus + k] ??= (() => { const n = E.c.createStereoPanner(); n.pan.value = q.pan; n.connect(E.way(bus, q.wet)); return n; })();
export const INST = I;
/* how loud a page of notes will come out, before a single one is played: what each instrument puts in, over the length of the piece. Within a dB and a half of what is measured */
const RING = { koto: .17, lute: .15, bass: .23, piano: .17, bell: .17, kalimba: .16, marimba: .12, taiko: .17, soft: .16, rim: .11, shake: .05, brush: .06, block: .08, knock: .1, heart: .18 };
export function weigh(bars, beat, secs) { let e = 0; for (const b of bars) for (const [, k, , d, v] of b) { const q = KIT[k] || I[k]; e += (q.v * v) ** 2 * (q.a !== undefined ? Math.min(d * beat, 3) * .8 : Math.min(RING[k], Math.max(d * beat, .2) + .15)); } return 10 * Math.log10(e / secs + 1e-9) - 18.7; }

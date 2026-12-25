/* All sound is made here, in code: a small band, tunes for each kind of place, the air around you, and effects built from several layers. */
let ac = null, E = null, muted = false, vols = { music: .8, fx: .9 }, P = null, ear = { x: 0, z: 0, yaw: 0 };
const MG = 1.7, FG = 2.3, rnd = (a, b) => a + Math.random() * (b - a), N = { C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, 'A#': 10, B: 11 };
const hz = n => { const m = /^([A-G]#?)(\d)$/.exec(n); return 440 * Math.pow(2, (N[m[1]] - 9 + (m[2] - 4) * 12) / 12); };

/* ---------- the desk: music, effects and air each have a fader; everything meets a gentle limiter ---------- */
function desk(c) {
  const g = v => { const n = c.createGain(); n.gain.value = v; return n; }, sr = c.sampleRate, out = g(.9), lim = c.createDynamicsCompressor(); lim.threshold.value = -11; lim.ratio.value = 5; lim.attack.value = .004; lim.release.value = .18; out.connect(lim).connect(c.destination);
  const buf = (s, f) => { const b = c.createBuffer(1, sr * s | 0, sr), d = b.getChannelData(0); let l = 0; for (let i = 0; i < d.length; i++) d[i] = l = f(i / d.length, l, i); return b; };
  const room = (s, dull, pre) => { const b = c.createBuffer(2, sr * s | 0, sr); for (let k = 0; k < 2; k++) { const d = b.getChannelData(k); let l = 0; for (let i = pre * sr | 0; i < d.length; i++) { const t = i / d.length; l += ((Math.random() * 2 - 1) - l) * (1 - dull * Math.min(1, .35 + t)); d[i] = l * Math.pow(1 - t, 3.2); } } const v = c.createConvolver(); v.buffer = b; return v; };
  const e = { c, out, music: g(vols.music * MG), fx: g(vols.fx * FG), air: g(vols.fx), wet: g(1), wetCave: g(0), white: buf(2, () => Math.random() * 2 - 1), brown: buf(5, (t, l) => l * .985 + (Math.random() * 2 - 1) * .09), strings: new Map(), loops: {} };
  const small = room(1.7, .55, .012), big = room(4.2, .72, .03); e.send = g(1); e.send.connect(e.wet).connect(small).connect(out); e.send.connect(e.wetCave).connect(big).connect(out); e.music.connect(out); e.fx.connect(out); e.air.connect(out);
  /* seams of the brown loop are blended so it never clicks */
  { const d = e.brown.getChannelData(0), n = sr * .2 | 0, L = d.length; for (let i = 0; i < n; i++) { const k = i / n; d[L - n + i] = d[L - n + i] * (1 - k) + d[i] * k; } }
  return e;
}
const now = () => E.c.currentTime, live = () => E && !muted;
/* where a sound goes: level, side, how much room. P is set while something away from the player makes a noise */
function to(v, o = {}) { const g = E.c.createGain(), pan = E.c.createStereoPanner(), k = P ? P.v : 1; g.gain.value = 0; pan.pan.value = Math.max(-1, Math.min(1, (o.pan || 0) + (P ? P.pan : 0))); g.connect(pan).connect(o.bus || E.fx); if (o.wet) { const s = E.c.createGain(); s.gain.value = o.wet * (o.bus === E.music ? vols.music * MG : vols.fx * (o.bus === E.air ? 1 : FG)); pan.connect(s).connect(E.send); } return [g, v * k]; }
function env(g, v, t, a, d, hold = 0) { const p = g.gain; p.setValueAtTime(0, t); p.linearRampToValueAtTime(v, t + a); if (hold) p.setValueAtTime(v, t + a + hold); p.exponentialRampToValueAtTime(Math.max(.00004, v * .012), t + a + hold + d); p.linearRampToValueAtTime(0, t + a + hold + d + .03); }
/* a pitched layer */
function osc(f, d, v, o = {}) { if (!live()) return; const t = (o.t ?? now()) + (o.w || 0), n = E.c.createOscillator(), [g, V] = to(v, o); n.type = o.type || 'sine'; n.frequency.setValueAtTime(f, t); if (o.f2) n.frequency.exponentialRampToValueAtTime(Math.max(18, o.f2), t + (o.sl || d)); if (o.vib) { const l = E.c.createOscillator(), lg = E.c.createGain(); l.frequency.value = o.vib; lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(f * (o.vibD || .006), t + d * .5); l.connect(lg).connect(n.frequency); l.start(t); l.stop(t + d + .6); } env(g, V, t, o.a ?? .004, d, o.hold); if (o.lp) { const q = E.c.createBiquadFilter(); q.type = 'lowpass'; q.frequency.setValueAtTime(o.lp, t); if (o.lp2) q.frequency.exponentialRampToValueAtTime(o.lp2, t + d); q.Q.value = o.q || .7; n.connect(q).connect(g); } else n.connect(g); n.start(t); n.stop(t + (o.a ?? .004) + (o.hold || 0) + d + .05); }
/* a breathy or gritty layer */
function hiss(d, v, o = {}) { if (!live()) return; const t = (o.t ?? now()) + (o.w || 0), n = E.c.createBufferSource(), q = E.c.createBiquadFilter(), [g, V] = to(v, o); n.buffer = o.brown ? E.brown : E.white; n.loop = true; q.type = o.type || 'bandpass'; q.frequency.setValueAtTime(o.f || 1200, t); if (o.f2) q.frequency.exponentialRampToValueAtTime(o.f2, t + d); q.Q.value = o.q || .8; n.connect(q).connect(g); env(g, V, t, o.a ?? .002, d, o.hold); n.start(t, Math.random() * 1.8); n.stop(t + (o.a ?? .002) + (o.hold || 0) + d + .05); }

/* ---------- the band ---------- */
/* a plucked string, worked out the way a real one rings: a burst of noise going round and round and losing its edge */
function string(f, bright) { const key = f.toFixed(1) + bright; let b = E.strings.get(key); if (b) return b; const sr = E.c.sampleRate, L = Math.max(2, sr / f), n = sr * Math.min(3.2, 1.3 + 260 / f) | 0; b = E.c.createBuffer(1, n, sr); const d = b.getChannelData(0), N0 = Math.floor(L - .5), fr = L - .5 - N0, line = new Float32Array(N0 + 2); let l = 0; for (let i = 0; i <= N0; i++) { l += ((Math.random() * 2 - 1) - l) * bright; line[i] = l; } let avg = 0; for (let i = 0; i <= N0; i++) avg += line[i] / (N0 + 1); for (let i = 0; i <= N0; i++) line[i] -= avg; const loss = Math.pow(.001, 1 / (f * Math.min(4.5, 1.2 + 330 / f))); let p = 0, prev = 0; const M = N0 + 1; let peak = 0; for (let i = 0; i < n; i++) { const a = line[p], q = line[(p + 1) % M], x = a * fr + q * (1 - fr); d[i] = x; line[p] = (x + prev) * .5 * loss; prev = x; p = (p + 1) % M; peak = Math.max(peak, Math.abs(x)); } for (let i = 0; i < n; i++) d[i] *= .8 / peak * Math.min(1, (n - i) / 2000); E.strings.set(key, b); return b; }
const band = {
  koto(f, t, v = .3, o = {}) { const s = E.c.createBufferSource(), [g, V] = to(v, { bus: E.music, wet: .32, pan: -.18, ...o }); s.buffer = string(f, .55); s.playbackRate.setValueAtTime(1.012, t); s.playbackRate.exponentialRampToValueAtTime(1, t + .05); g.gain.setValueAtTime(V, t); s.connect(g); s.start(t); },
  bass(f, t, v = .3, o = {}) { const s = E.c.createBufferSource(), [g, V] = to(v, { bus: E.music, wet: .06, ...o }); s.buffer = string(f, .16); g.gain.setValueAtTime(V, t); g.gain.setTargetAtTime(0, t + (o.len || .5), .12); s.connect(g); s.start(t); osc(f, .5, v * .5, { t, bus: E.music, a: .008 }); },
  kalimba(f, t, v = .16, o = {}) { const b = { bus: E.music, wet: .4, pan: .25, ...o, t }; osc(f, 1.1, v, b); osc(f * 2.99, .16, v * .28, b); osc(f * 5.8, .05, v * .16, b); },
  marimba(f, t, v = .2, o = {}) { const b = { bus: E.music, wet: .16, pan: .12, ...o, t }; osc(f, .38, v, b); osc(f * 3.93, .09, v * .4, b); hiss(.012, v * .3, { ...b, f: 2200 }); },
  flute(f, t, d, v = .12, o = {}) { const b = { bus: E.music, wet: .45, pan: .08, ...o, t, a: .07, hold: Math.max(.02, d - .16), vib: 5.1, vibD: .007 }; osc(f, .2, v, b); osc(f * 2, .16, v * .22, b); osc(f * 3, .12, v * .06, b); hiss(.12, v * .20, { ...b, f: f * 2, q: 3, vib: 0 }); },
  pad(fs, t, d, v = .05, o = {}) { fs.forEach((f, i) => { for (const k of [-1, 1]) osc(f * (1 + k * .0028), 1.6, v, { bus: E.music, wet: .5, t, a: 1.1, hold: Math.max(.1, d - 1), type: 'triangle', lp: 900, pan: k * .5 * (i % 2 ? 1 : .6), ...o }); }); },
  horn(f, t, d, v = .10, o = {}) { for (const k of [.997, 1.003]) osc(f * k, .25, v, { bus: E.music, wet: .4, t, a: .05, hold: Math.max(.02, d - .2), type: 'sawtooth', lp: 480, lp2: 900, vib: 4.6, vibD: .004, ...o }); },
  taiko(t, v = .5, o = {}) { const b = { bus: E.music, wet: .22, ...o, t }; osc(o.hi ? 210 : 128, o.hi ? .16 : .36, v, { ...b, f2: o.hi ? 130 : 48, sl: .09 }); hiss(.04, v * .35, { ...b, type: 'lowpass', f: 1500 }); },
  shake(t, v = .05, o = {}) { hiss(.05, v, { bus: E.music, t, type: 'highpass', f: 6500, a: .012, pan: .35, ...o }); },
  block(t, v = .1, o = {}) { osc(980, .05, v, { bus: E.music, wet: .2, t, pan: -.35, ...o }); osc(1530, .03, v * .5, { bus: E.music, t, pan: -.35 }); },
};

/* ---------- the tunes ---------- */
const tune = s => { let at = 0; const a = []; for (const w of s.trim().split(/\s+/)) { const [n, d] = w.split(':'); if (n !== 'r' && n !== '|') a.push([at, hz(n), +d]); if (n !== '|') at += +d; } return { a, len: at }; };
const chord = s => s.trim().split(/\s+/).map(w => w.split(',').map(hz));
const TOWN_A = tune('A4:1 D5:1 E5:.5 F#5:1.5 E5:.5 D5:.5 B4:1 D5:2 B4:1 D5:.5 E5:.5 G5:1 F#5:1 E5:3 r:1 F#5:1 A5:1 F#5:.5 E5:1.5 E5:.5 F#5:.5 C#5:1 A4:2 B4:1 D5:1 E5:1 C#5:1 D5:3 r:1'), TOWN_B = tune('B5:1.5 A5:.5 G5:1 F#5:1 E5:1 F#5:.5 G5:.5 A5:2 A5:1.5 F#5:.5 E5:1 C#5:1 D5:1 F#5:1 B4:2 G5:1 F#5:.5 E5:.5 D5:1 B4:1 E5:1.5 G5:.5 F#5:1 E5:1 A4:1 C#5:1 E5:1 G5:1 F#5:1 E5:3');
const T_CH = { A: chord('D3,F#3,A3 B2,D3,F#3 G2,B2,D3 A2,C#3,E3 D3,F#3,A3 F#2,A2,C#3 G2,B2,E3 D3,F#3,A3'), B: chord('G2,B2,D3 A2,C#3,E3 F#2,A2,C#3 B2,D3,F#3 G2,B2,D3 E2,G2,B2 A2,C#3,E3 A2,D3,E3') };
const WILD = tune('D5:2 B4:1 A4:3 G4:1 B4:1 E5:1 D5:3 D5:1 G5:1 F#5:1 D5:3 E5:1 D5:1 C5:1 A4:3'), WILD_C = chord('G2,D3,B3 D3,A3,F#4 E2,B2,G3 C3,G3,E4 G2,D3,B3 B2,F#3,D4 C3,G3,E4 D3,A3,F#4');
const CAVE_C = chord('D2,A2,F3 D2,A2,E3 A#1,F2,D3 C2,G2,E3 D2,A2,F3 G1,D2,A#2 A#1,F2,D3 A1,E2,C#3'), CAVE = tune('r:2 D5:1.5 A4:.5 r:4 r:1 F5:1 E5:1 D5:1 C5:3 r:1 r:2 A5:1.5 F5:.5 G5:2 r:2 F5:1 D5:1 A#4:2 A4:4'), BOSS = tune('D4:1.5 F4:.5 A4:2 G4:1 F4:1 E4:2 D4:1.5 F4:.5 A#4:2 A4:1 G4:1 E4:2 F4:1.5 G4:.5 A4:2 D5:1 C5:1 A#4:2 A#4:1 A4:1 G4:1 F4:1 E4:4');
/* each place: beats a minute, beats a bar, bars before it starts again, and what every sixteenth plays */
const at16 = (T, beat, bar0, f) => { for (const [b, h, d] of T.a) if (Math.abs(b - beat - bar0) < .01) f(h, d); };
const SONGS = {
  town: { bpm: 84, beats: 4, bars: 36, step(b, s, t, q, pass) {
    if (b >= 32) { if (s === 0 && b < 34) band.pad(T_CH.A[0].map(f => f * 2), t, q * 4, .022); return; } const part = b % 32 < 16 ? (b % 16 < 8 ? 'A' : 'B') : (b % 16 < 8 ? 'B' : 'A'), T = part === 'A' ? TOWN_A : TOWN_B, i = b % 8, ch = T_CH[part][i], beat = s / 4, second = b >= 16, lead = (h, d) => second ? band.flute(h, t, d * q, .085) : band.koto(h, t, .30);
    at16(T, beat, i * 4, lead); if (second && s % 4 === 0) band.koto(ch[s / 4 % 3] * 2, t, .11, { pan: -.35 }); if (s === 0) { band.bass(ch[0], t, .26, { len: q * 1.5 }); band.pad(ch.map(f => f * 2), t, q * 4, .016); } if (s === 8) band.bass(ch[0] * 1.5 > 140 ? ch[0] : ch[0] * 1.5, t, .17, { len: q });
    const arp = [0, 2, 1, 2, 0, 1, 2, 1]; if (s % 2 === 0) band.kalimba(ch[arp[s / 2]] * 4, t + rnd(0, .012), .035 + (s % 8 ? 0 : .02)); if (s % 4 === 2) band.shake(t, .022); if (s === 0 && b % 2 === 0) band.taiko(t, .16); if (s === 12) band.block(t, .035); } },
  wild: { bpm: 66, beats: 3, bars: 28, step(b, s, t, q, pass) { if (b >= 24) return; const i = b % 8, ch = WILD_C[i]; if (s === 0) { band.pad(ch, t, q * 3, .024); band.bass(ch[0], t, .14, { len: q * 2 }); } if (b >= 8) at16(WILD, s / 4, i * 3, (h, d) => b < 16 ? band.flute(h, t, d * q, .075) : band.kalimba(h, t, .11, { pan: -.1 })); const a = [0, 1, 2, 1, 2, 1]; if (s % 2 === 0 && (b < 8 || s % 4 === 0)) band.koto(ch[a[s / 2]] * 2, t + rnd(0, .02), .09, { pan: .3 }); } },
  kitchen: { bpm: 112, beats: 4, bars: 34, step(b, s, t, q) { if (b >= 32) return; const part = b % 16 < 8 ? 'A' : 'B', T = part === 'A' ? TOWN_A : TOWN_B, i = b % 8, ch = T_CH[part][i], sw = s % 4 === 2 ? q * .08 : 0; at16(T, s / 4, i * 4, h => band.marimba(h, t + sw, .17)); if (s % 8 === 0) band.bass(s ? ch[2] : ch[0], t, .24, { len: q * .8 }); if (s % 8 === 4) for (const f of ch) band.koto(f * 2, t + rnd(0, .012), .06, { pan: -.3 }); if (s % 2 === 0) band.shake(t + sw, s % 4 ? .026 : .014); if (s % 8 === 4) band.block(t, .05); } },
  home: { bpm: 58, beats: 3, bars: 26, step(b, s, t, q) { if (b >= 24) return; const i = b % 8, ch = WILD_C[i]; at16(WILD, s / 4, i * 3, h => { if (b >= 4) band.koto(h, t, .28, { pan: 0 }); }); if (s % 4 === 0) band.kalimba(ch[s / 4 % 3] * 2, t, .055); if (s === 0) band.pad(ch, t, q * 3, .014); } },
  /* the Hollow is quiet until something notices you; heat brings the drums in */
  cave: { bpm: 104, beats: 4, bars: 16, step(b, s, t, q) { const i = b % 16 >> 1, ch = CAVE_C[i], h = heat; if (s === 0 && b % 2 === 0) band.pad(ch.map(f => f * 2), t, q * 8, .030 * (1 - h * .3), { lp: 520 }); if (h < .35) { if (s % 2 === 0) at16(CAVE, (b % 2 * 4 + s / 4) / 2, i * 4 % CAVE.len, f => band.kalimba(f, t, .075, { wet: .8 })); if (s === 0 && b % 4 === 0) band.taiko(t, .20, { wet: .6 }); return; }
    const beat = 'x..x..x.x..x.x.x'[s], v = .22 + h * .18; if (beat === 'x') band.taiko(t, s % 8 ? v * .7 : v); if (s % 4 === 2 || (h > .9 && s % 2)) band.taiko(t, v * .28, { hi: 1, pan: .4 }); if (s % 2 === 0) band.bass(ch[0] * (s % 8 === 6 ? 3 : 2) , t, .17 + h * .06, { len: q * .35 }); if (s % 4 === 0) band.koto(ch[[0, 2, 1, 2][s / 4]] * 4, t, .08 + h * .05, { pan: .3 }); if (s === 4 || s === 12) band.block(t, .05); if (boss) at16(BOSS, s / 4, b % 8 * 4, (f, d) => { band.horn(f, t, d * q, .055); band.horn(f / 2, t, d * q, .045); }); } },
};
let song = null, want = 'town', bar = 0, s16 = 0, nextT = 0, heat = 0, heatGoal = 0, boss = false, timer = 0, rests = 0;
function conduct(until) {
  while (nextT < until) {
    if (s16 === 0 && want !== song) { song = want; bar = 0; if (heatGoal < .35) nextT += .25; } if (!song) return; heat += (heatGoal - heat) * .06; const M = SONGS[song], q = 60 / M.bpm; if (rests > 0) rests--; else M.step(bar, s16, nextT + .02, q);
    nextT += q / 4; if (++s16 >= M.beats * 4) { s16 = 0; bar++; if (bar >= M.bars) { bar = 0; if (song !== 'cave' && song !== 'kitchen') rests = 16 * 6; } }
  }
}
export function startAudio() {
  if (ac) { ac.resume?.(); return; }
  try { ac = new (window.AudioContext || window.webkitAudioContext)(); E = desk(ac); E.out.gain.value = muted ? 0 : .9; airOn(); nextT = ac.currentTime + .6; timer = setInterval(() => { if (muted || ac.state !== 'running') { nextT = Math.max(nextT, ac.currentTime + .1); return; } if (nextT < ac.currentTime) nextT = ac.currentTime + .05; conduct(ac.currentTime + .35); }, 90); } catch { ac = E = null; }
}
export const setMuted = m => { muted = m; if (E) E.out.gain.setTargetAtTime(m ? 0 : .9, now(), .05); };
export const setVolume = v => { Object.assign(vols, v); if (!E) return; E.music.gain.setTargetAtTime(vols.music * MG, now(), .05); E.fx.gain.setTargetAtTime(vols.fx * FG, now(), .05); E.air.gain.setTargetAtTime(vols.fx, now(), .05); };
export const setCave = c => { if (c) want = 'cave'; else { heatGoal = 0; boss = false; } if (E) { E.wet.gain.setTargetAtTime(c ? .35 : 1, now(), .3); E.wetCave.gain.setTargetAtTime(c ? .9 : 0, now(), .3); } };
/* song: which tune fits this place. danger: 0 calm to 1 surrounded */
export function setScene(name, danger = 0, king = false) { if (SONGS[name]) want = name; heatGoal = danger; boss = king; }

/* ---------- the air: loops that fade up and down as you walk ---------- */
let rainV = 0, windV = .2;
function airOn() {
  const loop = (k, b, type, f, q, lfo, depth) => { const s = E.c.createBufferSource(), fl = E.c.createBiquadFilter(), g = E.c.createGain(), w = E.c.createGain(); s.buffer = b; s.loop = true; fl.type = type; fl.frequency.value = f; fl.Q.value = q; g.gain.value = 0; w.gain.value = 1; if (lfo) { const l = E.c.createOscillator(), lg = E.c.createGain(); l.frequency.value = lfo; lg.gain.value = depth; l.connect(lg).connect(w.gain); l.start(); } s.connect(fl).connect(w).connect(g).connect(E.air); s.start(0, Math.random() * 1.5); E.loops[k] = g; };
  loop('wind', E.brown, 'lowpass', 420, .5, .07, .5); loop('leaves', E.white, 'bandpass', 3400, .5, .11, .7); loop('rain', E.white, 'bandpass', 2600, .3); loop('drum', E.brown, 'bandpass', 900, .6); loop('sea', E.brown, 'lowpass', 900, .4, .12, .8); loop('brook', E.white, 'bandpass', 780, 1.1, .6, .25); loop('talk', E.brown, 'bandpass', 420, 1.6, .9, .5); loop('fire', E.brown, 'bandpass', 260, .7, 1.7, .3); loop('deep', E.brown, 'lowpass', 130, .8, .05, .5);
}
const lev = (k, v) => E.loops[k]?.gain.setTargetAtTime(v, now(), .7);
export const setRain = (r, w) => { rainV = r; windV = w; };
let tCrick = 0, tOwl = 9, tDrip = 0, tTick = 0, tMur = 0;
/* a: 0..1 for crowd, trees, sea, brook, fire, plus indoors and cave flags. Called a few times a second. */
export function air(a, dt) {
  if (!live()) return; const inn = a.inside ? .25 : 1, open = a.cave ? 0 : inn; lev('wind', (.10 + windV * .5) * open); lev('leaves', (.006 + windV * .05) * (a.trees || 0) * open); lev('rain', rainV * .17 * open); lev('drum', rainV * (a.inside ? .5 : .22) * (a.cave ? 0 : 1)); lev('sea', (a.sea || 0) * .75 * open); lev('brook', (a.brook || 0) * .10 * open); lev('talk', (a.crowd || 0) * .55 * open); lev('fire', (a.fire || 0) * .5); lev('deep', a.cave ? .9 : 0);
  if (!a.cave && !a.inside && rainV < .3 && (tCrick -= dt) < 0) { tCrick = rnd(.5, 2.2) / (.4 + (a.trees || 0)); const p = rnd(-.8, .8), f = rnd(3900, 4700), v = rnd(.004, .011) * (1 + (a.trees || 0)); for (let i = 0; i < 3; i++) osc(f, .028, v, { w: i * .052, pan: p, bus: E.air, a: .008 }); }
  if (!a.cave && !a.inside && (a.trees || 0) > .4 && (tOwl -= dt) < 0) { tOwl = rnd(14, 34); const p = rnd(-.8, .8); for (const [w, d] of [[0, .22], [.42, .16], [.62, .5]]) osc(392, d, .025, { w, f2: 360, a: .05, pan: p, wet: .9, bus: E.air }); }
  if (a.cave && (tDrip -= dt) < 0) { tDrip = rnd(.7, 4); const f = rnd(900, 1900); osc(f, .09, .028, { f2: f * 1.5, pan: rnd(-.9, .9), wet: 1, bus: E.air }); }
  if ((a.fire || 0) > .05 && (tTick -= dt) < 0) { tTick = rnd(.04, .4); hiss(.012, rnd(.02, .10) * a.fire, { f: rnd(1500, 5000), q: 2, bus: E.air, pan: rnd(-.3, .3) }); }
  if ((a.crowd || 0) > .15 && !a.inside && (tMur -= dt) < 0) { tMur = rnd(.35, 1.6); const f = rnd(190, 420), p = rnd(-.9, .9), n = 1 + Math.random() * 4 | 0; for (let i = 0; i < n; i++) osc(f * rnd(.86, 1.16), .07, .012 * a.crowd, { w: i * .12, type: 'triangle', lp: 900, a: .02, pan: p, wet: .35, bus: E.air }); }
}
export const hear = (x, z, yaw) => { ear.x = x; ear.z = z; ear.yaw = yaw; };
/* run f with its sounds placed at x, z in the world */
export function from(x, z, f, reach = 16) { const dx = x - ear.x, dz = z - ear.z, d = Math.hypot(dx, dz); if (d > reach * 1.6) return; P = { v: 1 / (1 + Math.pow(d / reach * 1.8, 2)), pan: d < .5 ? 0 : (dx * Math.cos(ear.yaw) - dz * Math.sin(ear.yaw)) / d * Math.min(.8, d / 6) }; try { f(); } finally { P = null; } }

/* ---------- effects ---------- */
const up = (ns, gap, v, o = {}) => ns.forEach((n, i) => { osc(hz(n), o.d || .5, v, { w: i * gap, wet: .5, ...o }); osc(hz(n) * 2.99, .08, v * .2, { w: i * gap }); });
const thud = (v, f = 120) => { osc(f, .16, v, { f2: f * .4, sl: .08 }); hiss(.03, v * .5, { type: 'lowpass', f: 900 }); };
export const sfx = {
  /* fighting */
  swing: (k = 0) => { const f = [620, 760, 480][k] || 620; hiss(k === 2 ? .26 : .16, .20, { f: f * rnd(.92, 1.08), f2: f * 3.4, q: 1.4, a: k === 2 ? .07 : .035 }); hiss(.08, .05, { type: 'highpass', f: 5200, w: .05, a: .02 }); },
  hit: (w = .6, crit) => { const r = rnd(.93, 1.08); osc(150 * r, .12 + w * .08, .30 + w * .16, { f2: 46, sl: .07 }); hiss(.05, .22 + w * .12, { type: 'lowpass', f: 2600 * r }); hiss(.02, .20, { type: 'highpass', f: 3000 }); osc(420 * r, .05, .10, { type: 'triangle', f2: 210 }); if (crit) { osc(1760, .35, .07, { wet: .4 }); osc(2637, .3, .05, { w: .02, wet: .4 }); hiss(.12, .10, { type: 'highpass', f: 5000 }); } },
  parry: () => { osc(1320, .4, .10, { wet: .4 }); osc(1987, .35, .08, { wet: .4 }); hiss(.05, .18, { type: 'highpass', f: 3500 }); thud(.18, 180); },
  dash: () => { hiss(.20, .16, { f: 900, f2: 300, q: .9, a: .02 }); hiss(.10, .05, { type: 'highpass', f: 4200, a: .02 }); },
  dodge: () => { osc(880, .5, .07, { f2: 1760, sl: .12, wet: .7 }); osc(1319, .6, .05, { w: .06, wet: .7 }); hiss(.3, .07, { f: 3000, f2: 7000, a: .1 }); },
  hurt: () => { thud(.34, 105); osc(233, .22, .10, { type: 'triangle', f2: 150, lp: 900 }); hiss(.09, .12, { f: 700 }); },
  bolt: () => { hiss(.26, .16, { f: 500, f2: 2600, q: 1.2, a: .03 }); osc(330, .22, .09, { type: 'triangle', f2: 700 }); hiss(.35, .06, { brown: 1, f: 300, w: .03 }); },
  burst: () => { osc(110, .28, .34, { f2: 38 }); hiss(.22, .22, { type: 'lowpass', f: 3200, f2: 500 }); hiss(.4, .05, { type: 'highpass', f: 4000, w: .03 }); },
  wheel: () => { for (const w of [0, .22]) hiss(.24, .20, { w, f: 380, f2: 1900, q: 1.1, a: .08 }); osc(196, .5, .07, { type: 'triangle', f2: 392, wet: .3 }); },
  well: () => { up(['D5', 'A5', 'E6'], .09, .06, { d: 1.4, wet: .9 }); hiss(.9, .05, { f: 1200, f2: 3800, a: .3 }); osc(147, 1.2, .10, { a: .1, wet: .4 }); },
  charge: () => { osc(220, .7, .06, { type: 'triangle', f2: 880, a: .3, wet: .5 }); hiss(.7, .07, { f: 600, f2: 5000, a: .5 }); },
  star: () => { osc(92, .8, .55, { f2: 27, sl: .4 }); hiss(.6, .32, { type: 'lowpass', f: 4200, f2: 200 }); hiss(.10, .22, { type: 'highpass', f: 2500 }); up(['A5', 'E6', 'A6'], .05, .05, { d: 1.2, wet: .9, w: .08 }); },
  slam: () => { osc(84, .5, .44, { f2: 28 }); hiss(.32, .22, { type: 'lowpass', f: 1300, f2: 180 }); for (let i = 0; i < 4; i++) hiss(.03, .07, { w: rnd(.08, .4), f: rnd(700, 1800), q: 3 }); },
  claw: (s = 1) => { hiss(.13, .14, { f: 900 / s, f2: 2600 / s, q: 2, a: .03 }); osc(120 / s + 40, .16, .09, { type: 'sawtooth', lp: 700, f2: 70 }); },
  spit: () => { hiss(.18, .12, { f: 900, f2: 350, a: .02 }); osc(520, .2, .06, { type: 'triangle', f2: 180 }); },
  groan: (s = 1) => { const f = rnd(86, 112) / Math.sqrt(s); osc(f, .7, .07, { type: 'sawtooth', f2: f * .72, lp: 620, lp2: 260, a: .16, vib: 9, vibD: .05, wet: .5, q: 4 }); },
  fall: (s = 1) => { const f = 130 / Math.sqrt(s); osc(f, .4, .10, { type: 'sawtooth', f2: f * .4, lp: 700, lp2: 120, wet: .4 }); hiss(.35, .10, { brown: 1, type: 'lowpass', f: 1200, f2: 200, w: .05 }); osc(660, .5, .035, { w: .12, f2: 1320, wet: .8, a: .08 }); },
  ready: () => { osc(1175, .16, .035); osc(1760, .22, .028, { w: .05 }); }, no: () => { osc(196, .09, .10, { type: 'triangle' }); osc(165, .12, .10, { w: .08, type: 'triangle' }); },
  level: () => { up(['D5', 'F#5', 'A5', 'D6', 'F#6'], .085, .10, { d: 1.1, wet: .7 }); band.taiko(now(), .4, { bus: E?.fx }); osc(147, 1.4, .12, { a: .05 }); hiss(1.1, .04, { type: 'highpass', f: 6000, a: .4 }); },
  /* gathering and trade */
  get: () => { const b = now(); if (!live()) return; osc(784, .16, .10, { wet: .15 }); osc(1175, .26, .09, { w: .06, wet: .25 }); osc(784 * 2.99, .05, .02, { w: 0 }); void b; },
  coin: () => { for (let i = 0; i < 3; i++) { const f = rnd(2300, 2900); osc(f, .12, .035, { w: i * .055 }); osc(f * 1.51, .09, .022, { w: i * .055 }); } osc(1319, .3, .045, { w: .1, wet: .2 }); },
  chop: () => { osc(210 * rnd(.9, 1.1), .08, .26, { f2: 95 }); hiss(.03, .26, { f: 1700, q: 1.2 }); hiss(.10, .06, { w: .04, f: 3200 }); },
  mine: () => { osc(1480 * rnd(.95, 1.05), .16, .07, { wet: .3 }); osc(2230, .1, .05); hiss(.03, .22, { type: 'highpass', f: 2400 }); thud(.16, 160); for (let i = 0; i < 3; i++) hiss(.02, .05, { w: rnd(.06, .25), f: rnd(1200, 2600), q: 4 }); },
  pick: () => { hiss(.09, .10, { type: 'highpass', f: 2600, a: .02 }); osc(300, .05, .06, { f2: 520, w: .05 }); },
  splash: () => { hiss(.30, .20, { f: 1300, f2: 420, q: .7 }); for (let i = 0; i < 5; i++) osc(rnd(500, 1300), .05, .035, { w: rnd(.05, .35), f2: rnd(900, 2000) }); },
  bite: () => { osc(1175, .09, .12); osc(1568, .16, .12, { w: .1 }); hiss(.12, .08, { f: 900 }); },
  shrine: () => { up(['D4', 'A4', 'D5', 'F#5', 'A5', 'D6'], .14, .085, { d: 2.2, wet: 1 }); osc(73.4, 3, .16, { a: .1, wet: .3 }); hiss(2, .03, { type: 'highpass', f: 6500, a: .8 }); },
  stairs: () => { for (let i = 0; i < 5; i++) { osc(110 - i * 8, .08, .16, { w: i * .13, f2: 60 }); hiss(.03, .10, { w: i * .13, f: 1100 - i * 120 }); } osc(98, 1.6, .10, { w: .5, a: .3, wet: 1 }); },
  dig: () => { hiss(.14, .20, { f: 700, f2: 1500, q: .9, a: .02 }); hiss(.12, .10, { w: .13, brown: 1, f: 500 }); thud(.12, 90); },
  chest: () => { osc(180, .35, .06, { type: 'sawtooth', f2: 260, lp: 700, q: 6 }); thud(.2, 130); up(['A4', 'D5', 'F#5', 'A5'], .08, .08, { d: .9, w: .28, wet: .6 }); },
  tile: (i = 0) => { osc(hz(['D4', 'E4', 'F#4', 'A4', 'B4', 'D5', 'E5', 'F#5', 'A5', 'B5', 'D6'][Math.min(10, i)]), .7, .10, { wet: .6 }); thud(.09, 200); }, wrong: () => { osc(147, .4, .12, { type: 'triangle', f2: 98 }); hiss(.15, .08, { f: 400 }); },
  flame: () => { hiss(.7, .20, { brown: 1, type: 'lowpass', f: 1800, f2: 400, a: .06 }); hiss(.5, .07, { f: 2400, a: .08 }); },
  /* the kitchen */
  clink: (v = 1) => { const f = 2300 + Math.random() * 700; osc(f, .14, .035 * v); osc(f * 1.62, .08, .02 * v); }, sizzle: (v = 1) => { hiss(.7, .07 * v, { type: 'highpass', f: 3400, a: .02 }); for (let i = 0; i < 6; i++) hiss(.008, .08 * v, { w: rnd(0, .6), f: rnd(3000, 7000), q: 2 }); }, pat: () => { osc(170, .07, .2, { f2: 90 }); hiss(.04, .08, { f: 600 }); }, plate: () => { osc(1760, .22, .06, { wet: .15 }); osc(2793, .16, .035); hiss(.015, .08, { f: 3000 }); },
  whistle: () => { osc(1180, .9, .04, { f2: 1560, a: .2 }); hiss(.9, .02, { f: 3000, a: .2 }); }, pour: () => { for (let i = 0; i < 9; i++) osc(420 + i * 60 + rnd(0, 90), .06, .045, { w: i * .07, f2: 700 + i * 80 }); hiss(.7, .03, { f: 1400, a: .05 }); }, doorbell: () => { osc(1568, .9, .07, { wet: .3 }); osc(2093, 1.1, .055, { w: .13, wet: .3 }); osc(3136, .3, .02, { w: .13 }); }, sad: () => { osc(330, .25, .09, { type: 'triangle' }); osc(262, .45, .09, { w: .18, type: 'triangle' }); },
  /* the screen */
  tick: () => { osc(1320, .03, .05); hiss(.008, .06, { f: 3000 }); }, open: () => { osc(587, .10, .05, { wet: .1 }); osc(880, .14, .045, { w: .045, wet: .1 }); }, close: () => { osc(740, .08, .04); osc(494, .12, .04, { w: .045 }); },
  /* eggs and companions */
  tap: () => { osc(700 * rnd(.95, 1.05), .05, .14, { f2: 520 }); hiss(.012, .12, { f: 2600 }); }, crack: () => { for (let i = 0; i < 4; i++) hiss(.012, .24, { w: i * rnd(.02, .05), f: rnd(1600, 4200), q: 1.6 }); osc(340, .06, .14, { f2: 180 }); },
  hatch: () => { sfx.crack(); up(['A4', 'D5', 'F#5', 'A5', 'B5', 'D6'], .075, .09, { d: 1.2, w: .15, wet: .7 }); hiss(.9, .05, { type: 'highpass', f: 6000, a: .3, w: .1 }); },
  /* v: how high and how long this kind of creature sounds. mood: happy or asking */
  pet: (v = 1, mood = 1) => { const f = 520 * v; if (mood) { osc(f, .09, .08, { f2: f * 1.45, a: .012 }); osc(f * 1.35, .13, .08, { w: .11, f2: f * 1.9, a: .012 }); osc(f * 2, .08, .02, { w: .11 }); } else osc(f, .2, .07, { f2: f * 1.25, sl: .1, a: .03, vib: 14, vibD: .03 }); },
  step: (g = 'stone', v = 1) => { v *= 1.7; const r = rnd(.88, 1.12), p = rnd(-.12, .12); if (g === 'grass') { hiss(.07, .055 * v, { type: 'highpass', f: 2300 * r, a: .012, pan: p }); hiss(.05, .05 * v, { brown: 1, f: 300, pan: p }); } else if (g === 'wood') { osc(165 * r, .07, .10 * v, { f2: 90, pan: p }); osc(430 * r, .03, .035 * v, { pan: p }); } else if (g === 'sand') hiss(.10, .06 * v, { f: 1100 * r, q: .6, a: .02, pan: p }); else if (g === 'snow') { hiss(.11, .10 * v, { f: 1900 * r, q: 1.8, a: .02, pan: p }); hiss(.05, .05 * v, { f: 3200, w: .04, pan: p }); } else if (g === 'water') { hiss(.13, .08 * v, { f: 900 * r, f2: 1800, pan: p }); osc(500 * r, .05, .02 * v, { f2: 900, w: .04, pan: p }); } else { osc(120 * r, .045, .07 * v, { f2: 70, pan: p }); hiss(.022, .075 * v, { f: 1700 * r, q: 1.3, pan: p, wet: g === 'cave' ? .5 : .06 }); } },
};
export function thunder(delay = 1) { const w = delay; hiss(.25, .14, { w, type: 'lowpass', f: 2600, f2: 300, wet: .8 }); hiss(2.8, .4, { w: w + .1, brown: 1, type: 'lowpass', f: 320, f2: 90, a: .12, wet: .6 }); osc(48, 2, .25, { w: w + .1, f2: 30, a: .1 }); }
export const bell = () => [[98, 7, .3], [196.5, 6, .2], [293, 4.5, .12], [441, 3, .08], [590, 2, .05]].forEach(([f, d, v]) => osc(f, d, v * .4, { wet: .5 }));
export const drum = (hi = 0) => { if (live()) band.taiko(now(), .62, { bus: E.fx, hi }); };
/* neighbours talk in small soft syllables, each at their own pitch */
export const chirp = (p = 1) => { const f = (300 + Math.random() * 130) * p; osc(f, .06, .045, { type: 'triangle', f2: f * rnd(.9, 1.2), lp: 1800, a: .01 }); osc(f * 2.6, .035, .012, { a: .008 }); };
const SC = ['D5', 'E5', 'F#5', 'A5', 'B5', 'D6', 'E6', 'F#6', 'A6', 'B6'];
export const chime = () => up(['D5', 'A5', 'B5', 'F#6'], .11, .06, { d: 1.7, wet: .8 });
export const note = k => { osc(hz(SC[k % SC.length]), 2, .085, { wet: .8 }); osc(hz(SC[k % SC.length]) * 2.76, .5, .02, { wet: .8 }); };
/* something very large, far away, in a good mood */
export const hum = () => { osc(98, 3.4, .16, { f2: 147, sl: 2.2, a: .8, wet: .9 }); osc(196, 3, .05, { f2: 294, sl: 2.2, a: 1, wet: .9 }); osc(165, 3.2, .13, { w: 3.6, f2: 92, sl: 2.4, a: .7, wet: .9 }); };

/* render any of this to samples without a speaker, for checking levels */
export async function render(seconds, f, o = {}) { const keep = [ac, E, nextT, song, want, bar, s16, heat, heatGoal, rests, boss, muted], c = new OfflineAudioContext(2, seconds * 44100, 44100); muted = false; ac = c; E = desk(c); if (o.song) { song = null; want = o.song; bar = o.bar || 0; s16 = 0; nextT = 0; heat = heatGoal = o.heat || 0; boss = !!o.boss; rests = 0; if (o.bar) song = o.song; conduct(seconds - .1); } f?.(); const p = c.startRendering();[ac, E, nextT, song, want, bar, s16, heat, heatGoal, rests, boss, muted] = keep; const b = await p; return [b.getChannelData(0), b.getChannelData(1)]; }

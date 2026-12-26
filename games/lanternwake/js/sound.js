/* The sound desk. Everything the game plays passes through here.
   Effects and the small sounds of places are worked out once, off to the side (an OfflineAudioContext), brought to an even loudness, and from then on only
   played back: one sound is one voice, however many layers it was made of. At most MAX voices ring at once; the quietest gives way.
   Nothing here runs per frame. */
const hyp = (a, b) => Math.sqrt(a * a + b * b);

export const MAX = 24, BAND = 14; /* voices in all, and how many of them the band may hold */
export const rnd = (a, b) => a + Math.random() * (b - a), db = d => Math.pow(10, d / 20);
/* the live desk. E is swapped for another one while something is rendered without a speaker */
export let E = null; export const swap = e => { const o = E; E = e; return o; };
export const now = () => E.c.currentTime, live = () => !!E && !S.muted;
export const S = { muted: false, vol: { music: .8, air: .9, fx: .9 }, sour: 0, still: 0 };
export const ear = { x: 0, z: 0, yaw: 0 };

/* ---------- noise, shared by everything ---------- */
const SR = 44100, NOISE = {};
const fresh = (n, sr = SR, ch = 1) => new AudioBuffer({ length: Math.max(1, n | 0), sampleRate: sr, numberOfChannels: ch });
export const blank = fresh;
export function noise(kind) {
  if (NOISE[kind]) return NOISE[kind]; const n = SR * (kind === 'white' ? 2 : 5) | 0, b = fresh(n), d = b.getChannelData(0); let l = 0;
  for (let i = 0; i < n; i++) d[i] = kind === 'white' ? Math.random() * 2 - 1 : (l = l * .985 + (Math.random() * 2 - 1) * .09); return NOISE[kind] = seam(b, .2);
}
/* the end of a loop is folded over its beginning, so that it has no seam. The fold is cut off the end */
export function seam(b, secs) {
  const f = b.sampleRate * secs | 0, n = b.length - f, o = fresh(n, b.sampleRate, b.numberOfChannels);
  for (let c = 0; c < b.numberOfChannels; c++) { const s = b.getChannelData(c), d = o.getChannelData(c); d.set(s.subarray(0, n)); for (let i = 0; i < f; i++) { const k = i / f; d[i] = s[i] * Math.sqrt(k) + s[n + i] * Math.sqrt(1 - k); } } return o;
}

/* ---------- how loud something seems ----------
   the loudest tenth of a second, with the lowest notes counted for less and the bright ones for more, as an ear (and a laptop) does */
export function loudness(d, sr, win = .1) {
  const a = Math.exp(-2 * Math.PI * 70 / sr), b = Math.exp(-2 * Math.PI * 1700 / sr), n = Math.max(1, sr * win | 0), q = new Float32Array(n); let lp = 0, hp = 0, sum = 0, best = 0;
  for (let i = 0; i < d.length; i++) { lp = lp * a + d[i] * (1 - a); hp = hp * b + d[i] * (1 - b); const h = d[i] - lp * .9 + (d[i] - hp) * .5, e = h * h, k = i % n; sum += e - q[k]; q[k] = e; if (sum > best) best = sum; } return 10 * Math.log10(best / n + 1e-12);
}

/* ---------- layers: what a sound is built from while it is being worked out ---------- */
let T = null; /* the context and output being built into */
/* a pitched layer. w: when it starts, a: rise, hold, d: fall, f2 and sl: where the pitch goes and how fast, vib, lp: a low pass that may move to lp2 */
export function osc(f, d, v, o = {}) {
  const c = T.c, t = T.t + (o.w || 0), n = c.createOscillator(), g = c.createGain(); n.type = o.type || 'sine'; n.frequency.setValueAtTime(f, t); if (o.f2) n.frequency.exponentialRampToValueAtTime(Math.max(18, o.f2), t + (o.sl || d));
  if (o.vib) { const l = c.createOscillator(), lg = c.createGain(); l.frequency.value = o.vib; lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(f * (o.vibD || .006), t + d * .5); l.connect(lg).connect(n.frequency); l.start(t); }
  shape(g, v, t, o.a ?? .004, d, o.hold); let e = n; if (o.lp) { const q = c.createBiquadFilter(); q.type = 'lowpass'; q.Q.value = o.q || .7; q.frequency.setValueAtTime(o.lp, t); if (o.lp2) q.frequency.exponentialRampToValueAtTime(o.lp2, t + d); e = n.connect(q); } e.connect(g); out(g, o); n.start(t);
}
/* a breathy or gritty layer */
export function hiss(d, v, o = {}) {
  const c = T.c, t = T.t + (o.w || 0), n = c.createBufferSource(), q = c.createBiquadFilter(), g = c.createGain(); n.buffer = noise(o.brown ? 'brown' : 'white'); n.loop = true; q.type = o.type || 'bandpass'; q.Q.value = o.q || .8; q.frequency.setValueAtTime(o.f || 1200, t); if (o.f2) q.frequency.exponentialRampToValueAtTime(o.f2, t + d);
  shape(g, v, t, o.a ?? .002, d, o.hold); n.connect(q).connect(g); out(g, o); n.start(t, Math.random() * 1.8);
}
function out(g, o) { if (o.pan && T.wide) { const p = T.c.createStereoPanner(); p.pan.value = o.pan; g.connect(p).connect(T.out); } else g.connect(T.out); }
function shape(g, v, t, a, d, hold = 0) { const p = g.gain; p.setValueAtTime(0, 0); p.setValueAtTime(0, t); p.linearRampToValueAtTime(v, t + a); if (hold) p.setValueAtTime(v, t + a + hold); p.exponentialRampToValueAtTime(Math.max(.00002, v * .008), t + a + hold + d); p.linearRampToValueAtTime(0, t + a + hold + d + .02); }
export const hz = n => { const m = /^([A-G]#?)(\d)$/.exec(n); return 440 * Math.pow(2, ({ C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, 'A#': 10, B: 11 }[m[1]] - 9 + (m[2] - 4) * 12) / 12); };
/* notes one after another; a blow with some weight */
export const up = (ns, gap, v, o = {}) => ns.forEach((n, i) => { osc(hz(n), o.d || .5, v, { ...o, w: (o.w || 0) + i * gap }); osc(hz(n) * 2.99, .08, v * .16, { w: (o.w || 0) + i * gap }); });
export const thud = (v, f = 120, o = {}) => { osc(f, .16, v, { f2: f * .4, sl: .08, ...o }); osc(f * 2.1, .07, v * .35, { f2: f, ...o }); hiss(.03, v * .4, { type: 'lowpass', f: 900, ...o }); };

/* ---------- the book of sounds ---------- */
const BOOK = new Map(), CLIPS = new Map(), DOING = new Map();
/* name, loudness in dB, seconds, how many different takes, how much of the room is heard (0 dry, 1 near, 2 a hall), what it is made of. Extra: air (belongs to places), rate (half rate for dull sounds), few (how many may ring together) */
export function def(name, lv, secs, takes, wet, f, x = {}) { BOOK.set(name, { name, lv, secs, takes, wet, f, few: 3, ...x }); }
export const known = () => [...BOOK.values()];
/* work out one take. Resolves to a clip, which stays */
export function take(name, i = 0) {
  const key = name + '#' + i, have = CLIPS.get(key); if (have) return Promise.resolve(have); if (DOING.has(key)) return DOING.get(key); const R = BOOK.get(name);
  const p = build(R.secs, c => R.f(i, c), 1, SR).then(b => { const k = trim(b, R.lv, R.max); CLIPS.set(key, k); DOING.delete(key); return k; }); DOING.set(key, p); return p;
}
/* f draws its layers into a context without a speaker */
export function build(secs, f, ch = 1, sr = SR) {
  let c; try { c = new OfflineAudioContext(ch, Math.ceil(secs * sr), sr); } catch { c = new OfflineAudioContext(ch, Math.ceil(secs * SR), SR); }
  const hp = c.createBiquadFilter(), lp = c.createBiquadFilter(), l2 = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 38; lp.type = 'lowpass'; lp.frequency.value = Math.min(6000, c.sampleRate * .46); l2.type = 'lowpass'; l2.frequency.value = Math.min(5600, c.sampleRate * .46); lp.Q.value = l2.Q.value = .5; hp.connect(lp).connect(l2).connect(c.destination); if (ch > 1) hp.channelCount = 2;
  const keep = T; T = { c, out: hp, t: .004, wide: ch > 1 }; try { f(c); } finally { T = keep; } return c.startRendering();
}
/* cut the silence off the end, even out the loudness, and make sure both ends are at rest */
function trim(b, lv, max = .8) {
  const d = b.getChannelData(0), sr = b.sampleRate; let pk = 0; for (let i = 0; i < d.length; i++) { const a = Math.abs(d[i]); if (a > pk) pk = a; } let n = d.length; while (n > 64 && Math.abs(d[n - 1]) < pk * .0016) n--; n = Math.min(d.length, n + 64);
  const o = fresh(n, sr), e = o.getChannelData(0), g = Math.min(db(lv - loudness(d, sr)), max / (pk || 1)), end = Math.min(n >> 1, sr * .012 | 0), beg = Math.min(n >> 1, 40); for (let i = 0; i < n; i++) e[i] = d[i] * g * Math.min(1, i / beg, (n - 1 - i) / end); return o;
}
/* all of them, a few at a time, while the player is still reading the title. first: names that should be ready soonest */
export async function prepare(first = [], pause = 12) {
  const l = [...first.map(n => BOOK.get(n)).filter(Boolean), ...[...BOOK.values()].filter(r => !first.includes(r.name) && !r.late)];
  for (let i = 0; i < 6; i++) for (const r of l) if (i < r.takes && !CLIPS.has(r.name + '#' + i)) { await take(r.name, i).catch(() => {}); if (pause) await new Promise(f => setTimeout(f, pause)); }
}

/* ---------- voices ---------- */
const V = [];
/* loops that are sounding on this desk: they count as voices too */
export const holding = n => { if (E) E.held = (E.held || 0) + n; };
export const load = () => { sweep(); const t = E ? now() : 0, loops = E?.held || 0; return { voices: V.filter(v => v.t <= t).length + loops, loops, band: V.filter(v => v.band && v.t <= t).length, waiting: V.filter(v => v.t > t).length }; };
const sweep = () => { const t = E ? now() : 0; for (let i = V.length - 1; i >= 0; i--) if (V[i].end <= t || V[i].e !== E) V.splice(i, 1); };
const weight = (v, t) => t < v.t ? v.v : v.v * Math.pow(Math.max(.02, (v.end - t) / (v.end - v.t)), v.p);
/* is there room for one this loud at time t? The quietest makes way, unless the new one is quieter still */
export function room(v, t, band) {
  sweep(); const loops = E.held || 0; let n = 0, m = 0, low = null, lw = 1e9; for (const q of V) { if (q.t > t + .02 || q.end < t) continue; n++; if (q.band) m++; if (band && !q.band) continue; const w = weight(q, t) * (q.band ? .8 : 1); if (w < lw) { lw = w; low = q; } }
  if (band ? m < BAND && n + loops < MAX - 2 : n + loops < MAX) return true; if (!low || lw >= v) return false; hush1(low, t); return true;
}
/* a second fader is slipped in behind the voice for this, so that whatever its own is doing stays undisturbed and nothing clicks */
function hush1(q, t) { V.splice(V.indexOf(q), 1); try { const k = E.c.createGain(); k.gain.setValueAtTime(1, t); k.gain.setTargetAtTime(0, t, .012); q.o.disconnect(); q.o.connect(k).connect(q.to); q.s.stop(t + .09); q.k = k; } catch { /* it had ended already */ } }
/* s: the source, o: the last node of the voice, to: where it goes, v: loudness as an ear takes it, p: how fast it dies away (0 stays as it is) */
export function voice(s, o, to, t, end, v, p = 1.5, band = false, name = '') { const q = { s, o, to, t, end, v, p, band, name, e: E }; V.push(q); o.connect(to); s.onended = () => { s.disconnect(); o.disconnect(); q.k?.disconnect(); }; }

/* ---------- playing ---------- */
let P = null; const lastAt = new Map(), lastTake = new Map(); /* P: set while something away from the player makes a noise */
/* v: louder or softer, rate: higher or lower, w: seconds from now, pan: side */
export function play(name, o = {}) {
  const R = BOOK.get(name); if (!R || !live()) return; const t = now(), at = t + (o.w || 0), near = P ? P.v : 1, v = (o.v ?? 1) * near; if (v < .025) return;
  const was = lastAt.get(name); if (was && was.e === E && Math.abs(was.t - at) < .022) return; lastAt.set(name, { t: at, e: E }); let i = Math.random() * R.takes | 0; if (R.takes > 1 && i === lastTake.get(name)) i = (i + 1) % R.takes; lastTake.set(name, i);
  const b = CLIPS.get(name + '#' + i) || CLIPS.get(name + '#0'), p = P, eng = E; if (b) return start(R, b, v, at, o, p); take(name, i).then(k => { if (E === eng && live() && now() - at < .2) start(R, k, v, Math.max(now(), at), o, p); });
}
function start(R, b, v, t, o, p) {
  let few = 0; for (const q of V) if (q.name === R.name && q.end > t) few++; const lv = db(R.lv) * v; if (few >= R.few * 2 || !room(lv, t)) return; const c = E.c, s = c.createBufferSource(), g = c.createGain(), n = c.createStereoPanner(), rate = (o.rate || 1) * (R.fix ? 1 : rnd(.965, 1.035));
  s.buffer = b; s.playbackRate.value = rate; g.gain.value = v; n.pan.value = Math.max(-1, Math.min(1, (o.pan || 0) + (p ? p.pan : 0))); s.connect(g).connect(n); s.start(t); voice(s, n, E.way(R.air ? 'air' : 'fx', p && p.v < .45 ? 3 : o.wet ?? R.wet), t, t + b.duration / rate, lv, 1.5, false, R.name);
}
export const hear = (x, z, yaw) => { ear.x = x; ear.z = z; ear.yaw = yaw; };
export const side = (dx, dz) => (dx * Math.cos(ear.yaw) - dz * Math.sin(ear.yaw)) / (hyp(dx, dz) || 1);
/* run f with its sounds placed at x, z in the world. Far things are softer, duller and have more room round them */
export function from(x, z, f, reach = 16) {
  const dx = x - ear.x, dz = z - ear.z, d = hyp(dx, dz); if (d > reach * 1.6) return; const keep = P, edge = Math.min(1, (reach * 1.6 - d) / (reach * .4)); P = { v: edge / (1 + Math.pow(d / reach * 1.8, 2)), pan: d < .5 ? 0 : side(dx, dz) * Math.min(.8, d / 6) }; try { f(); } finally { P = keep; }
}

/* ---------- the desk itself ---------- */
const BASE = { music: .8, air: .9, fx: .9 }, fader = k => Math.pow(Math.max(0, S.vol[k]) / BASE[k], 1.6) * LEVEL[k], LEVEL = { music: .56, air: 1, fx: 1 };
export function desk(c) {
  const g = v => { const n = c.createGain(); n.gain.value = v; return n; }, sr = c.sampleRate, e = { c, ways: {}, loops: {}, strips: {} };
  /* the last stop: a slow hand on loud moments, then a curve that cannot pass -1 dB */
  const inn = e.out = g(S.muted ? 0 : 1), lim = c.createDynamicsCompressor(), post = g(.95), soft = c.createWaveShaper(); lim.threshold.value = -15; lim.knee.value = 10; lim.ratio.value = 4; lim.attack.value = .004; lim.release.value = .20;
  const N = 2049, curve = new Float32Array(N); for (let i = 0; i < N; i++) { const x = i / (N - 1) * 2 - 1, a = Math.abs(x), k = .62, top = .885; curve[i] = Math.sign(x) * (a < k ? a : k + (top - k) * Math.tanh((a - k) / (top - k))); } soft.curve = curve; inn.connect(lim).connect(post).connect(soft).connect(c.destination);
  const hall = (s, dull, pre) => { const b = c.createBuffer(2, sr * s | 0, sr); for (let k = 0; k < 2; k++) { const d = b.getChannelData(k); let l = 0; for (let i = pre * sr | 0; i < d.length; i++) { const t = i / d.length; l += ((Math.random() * 2 - 1) - l) * (1 - dull * Math.min(1, .35 + t)); d[i] = l * Math.pow(1 - t, 3.2); } } const v = c.createConvolver(); v.buffer = b; return v; };
  e.wet = g(1); e.wetCave = g(0); e.small = hall(1.7, .60, .012); e.wet.connect(e.small).connect(inn); e.wetCave.connect(inn); e.send = g(1); e.send.connect(e.wet);
  /* the cave's long echo is only there while the player is */
  let big = null, off = 0; e.cave = on => { const t = c.currentTime; e.wet.gain.setTargetAtTime(on ? .35 : 1, t, .3); e.wetCave.gain.setTargetAtTime(on ? .9 : 0, t, .3); clearTimeout(off); if (on) { big ??= hall(4.2, .74, .03); e.send.connect(big).connect(e.wetCave); } else if (big) off = setTimeout(() => e.send.disconnect(big), 5000); };
  for (const k of ['music', 'air', 'fx']) { const b = e[k] = g(fader(k)), d = e['duck_' + k] = g(1), w = e['wet_' + k] = g(fader(k)); b.connect(d).connect(inn); w.connect(e.send); }
  /* four ways in for each kind: dry, near, a hall, and far off */
  e.way = (k, i) => e.ways[k + i] ??= (() => { const n = g(1), s = g([.03, .18, .6, .55][i]); let q = n; if (i === 3) { q = c.createBiquadFilter(); q.type = 'lowpass'; q.frequency.value = 2400; q.Q.value = .4; n.connect(q); } q.connect(e[k]); q.connect(s).connect(e['wet_' + k]); return n; })();
  return e;
}
export const setVolume = v => { for (const k of ['music', 'air', 'fx']) { const x = +(v[k] ?? (k === 'air' ? v.fx : undefined)); if (x >= 0 && x <= 1) S.vol[k] = x; if (E) for (const n of [E[k], E['wet_' + k]]) n.gain.setTargetAtTime(fader(k), now(), .05); } };
export const setMuted = m => { S.muted = m; if (E) E.out.gain.setTargetAtTime(m ? 0 : 1, now(), .05); };
/* one kind steps back for the others: k music, air or fx, v how far, slow seconds */
export const duck = (k, v, slow = .5) => { if (!E) return; const g = E['duck_' + k].gain, t = now(); g.cancelScheduledValues(t + .001); g.setTargetAtTime(v, t, slow); };
/* a big moment: the band steps back for a little while */
let room0 = 1; export const under = (v, slow) => { room0 = v; duck('music', v, slow); };
export const bow = (secs = 1.5, v = .45) => { if (!live()) return; const g = E.duck_music.gain, t = now(); g.cancelScheduledValues(t + .001); g.setTargetAtTime(room0 * v, t, .05); g.setValueAtTime(room0 * v, t + secs); g.setTargetAtTime(room0, t + secs, .6); };

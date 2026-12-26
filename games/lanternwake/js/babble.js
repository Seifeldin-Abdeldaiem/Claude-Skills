/* How people talk: small soft syllables, no words. Everybody has a pitch, a pace and a colour of voice of their own, worked out from who they are, and speaks
   along with the letters as they appear: the vowels written are the vowels heard, a question goes up at the end, a full stop takes a breath. The steps are
   those of the tune, so that talk and music agree. In a long talk it grows quieter and leaves more out. */
import { def, play, osc, hiss, now, live, rnd } from './sound.js';

const VOW = { a: [760, 1250], e: [500, 1800], i: [340, 2150], o: [500, 900], u: [370, 760] }, HUES = 3;
/* 0 soft and round, 1 bright, 2 a little rough */
for (const v in VOW) for (let h = 0; h < HUES; h++) def(`syl_${v}${h}`, -27, .28, 2, 0, (i, c) => {
  const t = .004, f0 = 220, d = .12, n = c.createOscillator(), g = c.createGain(), out = c.createGain(); n.type = h === 0 ? 'triangle' : 'sawtooth'; n.frequency.setValueAtTime(f0 * (i ? 1.05 : .95), t); n.frequency.exponentialRampToValueAtTime(f0 * (i ? .93 : 1.04), t + d); g.gain.setValueAtTime(0, 0); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + .022); g.gain.setTargetAtTime(0, t + d * .62, .028); n.connect(g); const low = c.createGain(); low.gain.value = h === 0 ? .4 : .25; g.connect(low).connect(out);
  VOW[v].forEach((f, k) => { const b = c.createBiquadFilter(), q = c.createGain(); b.type = 'bandpass'; b.Q.value = 6; b.frequency.setValueAtTime(f * (i ? .8 : .9), t); b.frequency.setTargetAtTime(f, t, .02); q.gain.value = k ? .35 : 1; g.connect(b).connect(q).connect(out); }); const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2900; out.connect(lp).connect(c.destination); n.start(t); n.stop(t + .27);
  if (h === 2) hiss(.09, .05, { f: 900, q: .8, a: .02 }); if (i) hiss(.016, .10, { f: 1500, q: 1 }); else osc(f0, .05, .06, { a: .01 });
}, { few: 3, fix: true, late: true });
const hash = s => { let h = 7; for (let i = 0; i < s.length; i++) h = h * 31 + s.charCodeAt(i) | 0; return h >>> 0; }, STEPS = [-5, -3, 0, 2, 4, 7, 9], WHO = new Map();
const who = (id, p) => { const k = id + p; let w = WHO.get(k); if (w) return w; const h = hash(String(id)); w = { rate: (p < 1 ? Math.pow(p, .55) : p) * Math.pow(2, (h % 7 - 3) / 12), hue: (h >> 3) % HUES, gap: .088 + (h >> 6) % 5 * .012, lively: .5 + (h >> 9) % 5 * .2, ghost: p > 1.45 && p < 1.6 }; WHO.set(k, w); return w; };
let cur = null, said = 0, line = '', last = 0, n = 0, next = 0, step = 2;
/* p: how high this kind of person speaks. By itself: one friendly syllable. With who, the line and how many letters show: speaks along with it */
export function chirp(p = 1, id, text, shown) {
  if (!live()) return; if (typeof p !== 'number' || !(p > 0)) p = 1; if (id === undefined || !text) return play('syl_' + 'aeiou'[Math.random() * 5 | 0] + (Math.random() * HUES | 0), { rate: p * rnd(.9, 1.2) });
  const t = now(), w = who(id, p); if (id !== cur) { cur = id; said = 0; line = ''; } if (text !== line) { line = text; last = n = 0; step = 2 + (Math.random() * 3 | 0); next = 0; } if (t < next || shown <= last) return; const bit = text.slice(last, shown), m = /[aeiouy]/i.exec(bit), stop = /[.!?…,]/.exec(bit); last = shown; if (stop) { next = t + (stop[0] === ',' ? .10 : .20); if (stop[0] !== ',') step = 3; return; } if (!m) return;
  n++; said++; if (n > 14 && n % 3 === 0 || said > 50 && n % 2) return; const end = /[.!?…]/.exec(text.slice(shown)), left = end ? end.index : text.length - shown, ask = end?.[0] === '?', loud = end?.[0] === '!', dots = text.slice(shown, shown + 24).includes('...');
  step += ask && left < 9 ? 1 : left < 7 ? -1 : Math.random() < w.lively * .7 ? (Math.random() < .5 ? 1 : -1) : 0; step = Math.max(0, Math.min(STEPS.length - 1, step)); const v = (loud ? 1.12 : dots ? .72 : .9) * (n > 14 ? .8 : 1) * (said > 50 ? .75 : 1);
  play(`syl_${{ y: 'i' }[m[0].toLowerCase()] || m[0].toLowerCase()}${w.hue}`, { rate: w.rate * Math.pow(2, STEPS[step] * .55 / 12) * (loud ? 1.05 : 1), v, wet: w.ghost ? 2 : 0 }); next = t + w.gap * (dots ? 1.5 : loud ? .9 : 1);
}

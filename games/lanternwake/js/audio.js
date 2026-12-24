/* Synthesised ambience: plucked pentatonic notes, night wind and small effects. */
let rainG, windG, ac, master, muted = false, cave = false, timer;
const SCALE = [220, 261.6, 293.7, 329.6, 392, 440, 523.3, 587.3];

function tone(f, dur, type = 'sine', vol = .2, when = 0, slide = 0) {
  if (!ac || muted) return;
  const t = ac.currentTime + when, o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, f + slide), t + dur);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .012);
  g.gain.exponentialRampToValueAtTime(.001, t + dur);
  o.connect(g).connect(master); o.start(t); o.stop(t + dur + .05);
}
function music() {
  if (ac && !muted) {
    if (cave) { tone(55 + Math.random() * 8, 3.5, 'sine', .22); if (Math.random() < .3) tone(900 + Math.random() * 600, .4, 'sine', .04, Math.random()); }
    else {
      const n = SCALE[Math.random() * SCALE.length | 0];
      tone(n, 1.6, 'triangle', .1); tone(n * 2, .9, 'sine', .03);
      if (Math.random() < .5) tone(SCALE[Math.random() * SCALE.length | 0], 1.4, 'triangle', .07, .35);
      if (Math.random() < .3) tone(110, 3, 'sine', .09);
    }
  }
  timer = setTimeout(music, 900 + Math.random() * 1500);
}
export function startAudio() {
  if (ac) { ac.resume?.(); return; }
  try {
    ac = new (window.AudioContext || window.webkitAudioContext)();
    master = ac.createGain(); master.gain.value = .6; master.connect(ac.destination);
    const buf = ac.createBuffer(1, ac.sampleRate * 3, ac.sampleRate), d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < d.length; i++) { last = last * .985 + (Math.random() * 2 - 1) * .015; d[i] = last; }
    const src = ac.createBufferSource(), g = ac.createGain();
    rainG = ac.createGain(); rainG.gain.value = 0; const rb = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate), rd = rb.getChannelData(0); for (let i = 0; i < rd.length; i++) rd[i] = (Math.random() * 2 - 1) * (.35 + .65 * Math.random()); const rs = ac.createBufferSource(), hp = ac.createBiquadFilter(); rs.buffer = rb; rs.loop = true; hp.type = 'bandpass'; hp.frequency.value = 2600; hp.Q.value = .35; rs.connect(hp).connect(rainG).connect(master); rs.start(); windG = g;
    src.buffer = buf; src.loop = true; g.gain.value = .5; src.connect(g).connect(master); src.start();
    music();
  } catch { ac = null; }
}
export const setMuted = m => { muted = m; if (master) master.gain.value = m ? 0 : .6; };
export const setCave = c => { cave = c; };
export const sfx = {
  swing: () => tone(300, .14, 'sawtooth', .07, 0, -200),
  hit: () => tone(120, .16, 'square', .14, 0, -70),
  hurt: () => tone(200, .3, 'sawtooth', .2, 0, -150),
  get: () => { tone(660, .12, 'triangle', .16); tone(880, .18, 'triangle', .14, .07); },
  coin: () => { tone(988, .1, 'square', .08); tone(1319, .25, 'square', .07, .08); },
  clink: v => { tone(1450 + Math.random() * 120, .12, 'triangle', .05 * v); tone(2900, .06, 'sine', .03 * v); },
  sizzle: (v = 1) => { if (!ac || muted) return; const n = ac.sampleRate * .7 | 0, b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (Math.random() < .3 ? 1 : .35) * (1 - i / n); const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = b; f.type = 'highpass'; f.frequency.value = 3200; g.gain.value = .07 * v; s.connect(f).connect(g).connect(master); s.start(); },
  pat: () => tone(170, .09, 'sine', .22, 0, -70),
  plate: () => { tone(1760, .16, 'sine', .07); tone(2637, .22, 'sine', .04, .02); },
  whistle: () => tone(1180, 1.1, 'sine', .05, 0, 420),
  pour: () => { for (let i = 0; i < 7; i++) tone(520 + i * 70 + Math.random() * 60, .09, 'sine', .05, i * .09); },
  doorbell: () => { tone(1568, .7, 'sine', .08); tone(2093, .9, 'sine', .06, .12); },
  sad: () => { tone(330, .25, 'triangle', .1); tone(262, .4, 'triangle', .1, .18); },
  chop: () => tone(150, .1, 'square', .16, 0, -60),
  splash: () => tone(500, .25, 'sine', .14, 0, -350),
  bite: () => { tone(1200, .1, 'sine', .2); tone(1200, .1, 'sine', .2, .14); },
  shrine: () => [0, 2, 4, 5, 7].forEach((n, i) => tone(SCALE[n] * 2, 1.8, 'triangle', .14, i * .16)),
  stairs: () => [392, 330, 262, 196].forEach((f, i) => tone(f, .3, 'triangle', .14, i * .1)),
};
/* weather and instruments */
export const setRain = (r, w) => { if (!ac) return; rainG.gain.setTargetAtTime(r * .16, ac.currentTime, .6); windG.gain.setTargetAtTime(.4 + w * 1.6, ac.currentTime, .8); };
export function thunder(delay = 1) { if (!ac || muted) return; const t = ac.currentTime + delay, n = ac.sampleRate * 3, b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0); let l = 0; for (let i = 0; i < n; i++) { l = l * .97 + (Math.random() * 2 - 1) * .09; d[i] = l * Math.pow(1 - i / n, 2) * (1 + Math.sin(i * .0011) * .5); } const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = b; g.gain.value = 1.6; s.connect(g).connect(master); s.start(t); }
export const bell = () => [[98, 7, .3], [196.5, 6, .2], [293, 4.5, .12], [441, 3, .08], [590, 2, .05]].forEach(([f, d, v]) => tone(f, d, 'sine', v));
export const drum = (hi = 0) => { tone(hi ? 190 : 92, hi ? .16 : .45, 'sine', .42, 0, hi ? -90 : -52); tone(hi ? 420 : 210, .05, 'triangle', .12); };
export const chirp = (p = 1) => tone((420 + Math.random() * 160) * p, .055, 'triangle', .05, 0, 40);
export const chime = () => [0, 4, 7, 3].forEach((n, i) => tone(SCALE[n] * 2, 1.5, 'sine', .08, i * .12));
export const note = k => tone(SCALE[k % SCALE.length] * (k >= SCALE.length ? 4 : 2), 1.8, 'sine', .1);

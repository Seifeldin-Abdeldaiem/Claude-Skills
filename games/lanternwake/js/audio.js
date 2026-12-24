/* Synthesised ambience: plucked pentatonic notes, night wind and small effects. */
let ac, master, muted = false, cave = false, timer;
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
  chop: () => tone(150, .1, 'square', .16, 0, -60),
  splash: () => tone(500, .25, 'sine', .14, 0, -350),
  bite: () => { tone(1200, .1, 'sine', .2); tone(1200, .1, 'sine', .2, .14); },
  shrine: () => [0, 2, 4, 5, 7].forEach((n, i) => tone(SCALE[n] * 2, 1.8, 'triangle', .14, i * .16)),
  stairs: () => [392, 330, 262, 196].forEach((f, i) => tone(f, .3, 'triangle', .14, i * .1)),
};

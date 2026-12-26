/* Sound, as the rest of the game sees it. All of it is made in code. The desk is in sound.js, the instruments in band.js, the music in score.js, the air of
   places in airs.js, the small sounds in noises.js, talk in babble.js. Nothing is heard, and no AudioContext exists, before the first tap. */
import * as D from './sound.js';
import * as M from './score.js';
import * as A from './airs.js';
import { FIRST } from './noises.js';
export { setVolume, setMuted, hear, from, bow } from './sound.js';
export { setScene, quiet, wrong, lullaby, LULLABY, setHour } from './score.js';
export { air, around, amb, laugh, call, setRain, hush, isHushed, mix, lap, fry } from './airs.js';
export { sfx, thunder, bell, drum, chime, note, hum } from './noises.js';
export { chirp } from './babble.js';

let ac = null, timer = 0, cave = false;
export const load = () => D.load();
export const setCave = c => { cave = !!c; D.E?.cave(cave); if (c) M.setScene('cave'); else { M.score.goal = 0; M.score.boss = false; } };
export function startAudio() {
  if (ac) { if (ac.state !== 'running' && document.visibilityState !== 'hidden') ac.resume?.(); return; }
  try {
    ac = new (window.AudioContext || window.webkitAudioContext)(); D.swap(D.desk(ac)); if (cave) D.E.cave(true); M.score.t = ac.currentTime + 2; M.tuneUp();
    timer = setInterval(() => { if (D.S.muted || ac.state !== 'running') { M.catchUp(ac.currentTime); return; } M.catchUp(ac.currentTime); M.conduct(ac.currentTime + .32); M.warm(); }, 90);
    D.prepare(FIRST, 14).then(() => D.prepare(['a_sparrow', 'a_trill'], 14)).then(() => A.makeBeds(['wind']));
    /* a tab nobody looks at is silent. Coming back needs nothing but coming back (or, where the browser insists, a tap) */
    addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') { D.E.out.gain.setTargetAtTime(0, ac.currentTime, .04); setTimeout(() => document.visibilityState === 'hidden' && ac.suspend(), 250); } else { ac.resume(); D.setMuted(D.S.muted); } });
    for (const e of ['pointerdown', 'keydown']) addEventListener(e, () => startAudio(), { capture: true, passive: true });
  } catch (e) { clearInterval(timer); ac = null; D.swap(null); console.warn('No sound here:', e?.message); }
}
/* the first few are worked out while the title is being read */
if (typeof OfflineAudioContext === 'function' && typeof document !== 'undefined') setTimeout(() => { if (!ac) D.prepare(FIRST, 40).catch(() => {}); }, 2500);

/* render any of this to samples without a speaker, for checking levels. f: what to play. o.song, o.hour, o.heat, o.boss, o.seed, o.form, o.whole: music. o.air: what is around, o.need: sounds wanted ready, o.every: called every .3 s of the piece */
export async function render(seconds, f, o = {}) {
  await M.tuneUp(); if (o.need) for (const n of o.need) await D.take(n); const c = new OfflineAudioContext(2, seconds * 44100, 44100), was = D.swap(D.desk(c)), mute = D.S.muted, keep = { ...M.score }; D.S.muted = false; if (cave || o.cave) D.E.cave(true);
  try {
    if (o.song) { M.reset({ t: o.at ?? .05, fix: o.seed ?? 5, form: o.form, whole: !!o.whole }); M.setHour(o.hour ?? 12); M.setScene(o.song, o.heat || 0, o.boss); M.score.i = 0; if (!o.tail) M.conduct(seconds, true); }
    if (f) await f(c); if (o.every) for (let t = .3; t < seconds; t += .3) c.suspend(Math.round(t * 44100 / 128) * 128 / 44100).then(async () => { await o.every(c.currentTime); c.resume(); });
    const b = await c.startRendering(); return [b.getChannelData(0), b.getChannelData(1)];
  } finally { D.swap(was); D.S.muted = mute; Object.assign(M.score, keep); }
}

/* What the band plays. There is one tune, the island's own: it rises A, D, E, touches F sharp and comes down again. Every region has its own telling of it,
   in its own key, beat and temper, and each hour has its own hands to play it. A piece is written out when it is about to begin (so no two evenings are the
   same), lasts one to two minutes, and is followed by quiet. The people of the island know the old song only as far as its last open note; the end that comes
   home is played once it has been found. Changing place never cuts anything: a closing bar, a breath, then the new piece. */
import { E, S, now, live, db } from './sound.js';
import { note, sample, ready, tuneKit, weigh, order } from './band.js';

/* ---------- writing music down ---------- bars between |, notes as name:beats, r is a rest. Names stand for the steps D E F# A B of a five-note scale, which a region may bend */
const STEP = { D: 0, E: 1, 'F#': 2, A: 3, B: 4 }, SEMI = { C: 0, 'C#': 1, D: 2, Eb: 3, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, Ab: 8, 'G#': 8, A: 9, Bb: 10, 'A#': 10, B: 11 };
const word = w => { const [n, d] = w.split(':'); return [n, +(d || 1)]; };
export const bars = s => s.split('|').map(b => { let at = 0; const l = []; for (const w of b.trim().split(/\s+/)) { const [n, d] = word(w); if (n !== 'r') { const q = /^(.*)(\d)$/.exec(n); l.push([at, (q[2] - 5) * 5 + STEP[q[1]], d]); } at += d; } l.len = at; return l; });
const plain = s => s.split('|').map(b => { let at = 0; const l = []; for (const w of b.trim().split(/\s+/)) { const [n, d] = word(w); if (n !== 'r') { const q = /^(.*)(\d)$/.exec(n); l.push([at, SEMI[q[1]] + (+q[2] + 1) * 12, d]); } at += d; } l.len = at; return l; });
const MODE = { yo: [0, 2, 4, 7, 9], ritsu: [0, 2, 5, 7, 9], min: [0, 3, 5, 7, 10], hira: [0, 2, 3, 7, 8], dark: [0, 1, 5, 7, 8] };
const pitch = (i, mode, key) => 74 + key + 12 * Math.floor(i / 5) + MODE[mode][(i % 5 + 5) % 5];
const KINDS = { '': [0, 4, 7], m: [0, 3, 7], 5: [0, 7, 12], sus: [0, 5, 7], sus2: [0, 2, 7], m7: [0, 3, 7, 10], maj7: [0, 4, 7, 11], add9: [0, 4, 7, 14], m9: [0, 3, 7, 14], 6: [0, 4, 7, 9], '7sus': [0, 5, 7, 10] };
/* a chord as [bass note, the others from low to high round middle C], written as if the tune were in D */
function chord(w, key) { const q = /^([A-G](?:#|b)?)([^/]*)(?:\/(.+))?$/.exec(w), root = SEMI[q[1]], bass = (SEMI[q[3]] ?? root) + key; let b = ((bass - 4) % 12 + 12) % 12 + 40; const up = KINDS[q[2]].map(k => ((root + k + key - 55) % 12 + 12) % 12 + 55).sort((x, y) => x - y); return [b, up]; }
const chords = (s, key) => s.trim().split(/[\s|]+/).map(w => chord(w, key));
const dice = s => { let a = s * 2654435761 >>> 0 || 7; return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };

/* ---------- the old song ---------- People know eight bars of it, and stop one name short of home */
export const LULLABY = 'A4:1 D5:1 E5:2 F#5:1.5 E5:.5 D5:2 B4:1 D5:1 E5:1 D5:1 B4:3 A4:1 A4:1 D5:1 E5:2 F#5:1 A5:1 F#5:2 E5:1 D5:1 B4:1 D5:1 E5:4', ENDING = 'F#5:1.5 E5:.5 D5:4';
const LULL = bars('A4 D5 E5:2 | F#5:1.5 E5:.5 D5:2 | B4 D5 E5 D5 | B4:3 A4 | A4 D5 E5:2 | F#5 A5 F#5:2 | E5 D5 B4 D5 | E5:4'), L_CH = 'D Bm7 G A7sus D F#m7 Gmaj7 A7sus';

/* ---------- one tune, told ten ways ---------- m: beats in a bar, key: semitones above D, a and b: the two halves with their chords, fall: how the last bar comes home */
const T = (o, a, ac, b, bc, home) => ({ mode: 'yo', key: 0, m: 4, rest: [34, 62], ...o, a: bars(a), b: bars(b), ac: chords(ac, o.key || 0), bc: chords(bc, o.key || 0), home: bars(home)[0] });
export const TUNES = {
  /* your own land: the tune itself */
  land: T({ bpm: 72, arp: 'broken' },
    'A4 D5 E5:2 | F#5:1.5 E5:.5 D5:2 | B4 D5 E5 F#5 | E5:3 r | A4 D5 E5 F#5 | A5:1.5 B5:.5 A5 F#5 | E5 F#5:.5 E5:.5 D5 B4 | A4:3 r', 'D Bm7 Gadd9 A7sus D F#m7 Gmaj7 D',
    'B5:1.5 A5:.5 F#5:2 | A5:1.5 F#5:.5 E5:2 | F#5 E5:.5 D5:.5 B4 D5 | E5:3 A4 | B4 D5 F#5:1.5 A5:.5 | B5 A5 F#5 E5 | D5 E5:.5 F#5:.5 A5 F#5 | E5:3 r', 'Gmaj7 D/F# Em7 A7sus Gadd9 Bm7 Em7 A7sus', 'F#5:1.5 E5:.5 D5:2'),
  /* the city: quicker, with a spring in it */
  city: T({ bpm: 90, key: -2, arp: 'roll', drum: 1, rest: [22, 44] },
    'A4:.5 D5:.5 E5 F#5:1.5 E5:.5 | D5 B4:.5 D5:.5 E5:2 | F#5:.5 E5:.5 D5 B4 A4 | B4:.5 D5:.5 E5:3 | A4:.5 D5:.5 E5 F#5 A5 | B5 A5:.5 F#5:.5 E5:2 | D5:.5 E5:.5 F#5 E5:.5 D5:.5 B4 | A4 D5:2 r', 'D Bm7 G A7sus D Gmaj7 Em7 D',
    'B5:1.5 A5:.5 F#5 A5 | E5 F#5:.5 A5:.5 F#5:2 | E5:1.5 D5:.5 B4 D5 | E5 F#5 A4:2 | B4:.5 D5:.5 E5:.5 F#5:.5 A5:2 | B5 D6 B5:.5 A5:.5 F#5 | A5 F#5:.5 E5:.5 D5 F#5 | E5:3 r', 'Gmaj7 D/F# Em7 F#m7 G Bm7 D/F# A7sus', 'F#5 E5:.5 D5:2.5'),
  /* the harbour: a rowing lilt */
  harbour: T({ bpm: 104, m: 3, key: -7, arp: 'lilt', rest: [26, 50], lead: { morning: ['flute', 'reed'], day: ['reed', 'flute'], dusk: ['reed', 'lute'], night: ['reed', 'piano'] } },
    'A4 D5:.5 E5 F#5:.5 | E5 D5:.5 A4:1.5 | B4 D5:.5 E5 F#5:.5 | E5:2.5 r:.5 | F#5 A5:.5 B5 A5:.5 | F#5 E5:.5 D5:1.5 | B4 D5:.5 E5 D5:.5 | A4:2.5 r:.5', 'D Bm G A7sus D F#m7 Gmaj7 D',
    'A5:1.5 B5 A5:.5 | F#5 A5:.5 E5:1.5 | D5 E5:.5 F#5 A5:.5 | B5:2 A5 | D6 B5:.5 A5 F#5:.5 | E5 F#5:.5 D5 B4:.5 | A4:.5 B4:.5 D5:.5 E5 F#5:.5 | E5:2.5 r:.5', 'D/F# A7sus Bm7 G Gmaj7 Em7 D/F# A7sus', 'F#5 E5:.5 D5:1.5'),
  /* the woods: open, unhurried, more air than notes */
  forest: T({ bpm: 66, m: 3, key: -5, mode: 'ritsu', arp: 'still', rest: [48, 90], lead: { morning: ['flute', 'kalimba'], day: ['flute', 'kalimba'], dusk: ['low', 'flute'], night: ['low', 'bell'] } },
    'A4 D5:2 | E5:2 F#5 | E5 D5 B4 | A4:2 r | D5 E5 A5 | F#5:2 E5 | D5 B4:2 | E5:3', 'Dsus Em7 G Dsus Em7 G Em7 Asus',
    'B5:2 A5 | F#5 A5:2 | E5:2 D5 | B4:2 r | A4 B4 D5 | E5 F#5 B5 | A5:3 | E5:2 r', 'G Em7 Cadd9 G Dsus Cadd9 Dsus Asus', 'F#5 E5 D5'),
  /* the shrine hill: grave and slow, all bells and low flute */
  shrine: T({ bpm: 56, key: -3, mode: 'hira', arp: 'slow', bells: 1, rest: [46, 80], lead: { morning: ['flute', 'bell'], day: ['koto', 'low'], dusk: ['low', 'bell'], night: ['bell', 'low'] } },
    'A4:2 D5:2 | E5:3 F#5 | E5:2 D5:2 | B4:3 r | A4 B4 D5:2 | E5:2 A5:2 | F#5:1.5 E5:.5 D5:2 | A4:3 r', 'Dm Asus Bbmaj7 Gm9 Dm F Bbmaj7 Dm',
    'A5:3 B5 | A5:2 F#5:2 | E5:3 D5 | E5:3 r | F#5:2 E5 D5 | B4:3 A4 | B4 D5 E5:2 | E5:3 r', 'F Dm Bbmaj7 Asus Bbmaj7 Gm9 Bbmaj7 Asus', 'F#5:1.5 E5:.5 D5:2'),
  /* the rice village: a skipping song for people with full hands */
  rice: T({ bpm: 98, key: 3, arp: 'skip', drum: .7, swing: .12, rest: [26, 52], lead: { morning: ['flute', 'marimba'], day: ['marimba', 'flute'], dusk: ['koto', 'flute'], night: ['kalimba', 'piano'] } },
    'A4:.5 D5:.5 E5 F#5:.5 E5:.5 D5 | B4:.5 D5:.5 E5 D5:2 | F#5:.5 A5:.5 B5 A5:.5 F#5:.5 E5 | D5:.5 E5:.5 F#5:.5 D5:.5 E5:2 | D5:.5 E5:.5 F#5 E5:.5 D5:.5 A4 | B4 A4:.5 B4:.5 D5:2 | E5:.5 F#5:.5 A5 F#5:.5 E5:.5 D5:.5 B4:.5 | D5 A4:2 r', 'D G D/F# A7sus D G Em7 D',
    'B5 A5:.5 B5:.5 A5 F#5 | A5 F#5:.5 E5:.5 D5:2 | B4:.5 D5:.5 E5:.5 F#5:.5 A5 E5 | F#5 D5 E5:2 | B5 D6:.5 B5:.5 A5:2 | F#5:.5 A5:.5 F#5:.5 E5:.5 D5 B4 | A4 B4:.5 D5:.5 E5 F#5 | E5:3 r', 'G D Em7 A7sus G Bm7 Gadd9 A7sus', 'F#5 E5:.5 D5:2.5'),
  /* the wide country: long breaths */
  plain: T({ bpm: 84, m: 3, key: 0, arp: 'waltz', rest: [44, 80], lead: { morning: ['flute', 'lute'], day: ['koto', 'flute'], dusk: ['hum', 'koto'], night: ['piano', 'flute'] } },
    'A4 D5 E5 | F#5:3 | E5:2 D5 | A4:2 B4 | B4 D5 E5 | F#5:2 A5 | E5:2.5 D5:.5 | E5:2 A4 | D5 E5 F#5 | A5:2.5 F#5:.5 | B5:2 A5 | F#5:2 E5 | E5 D5:2 | B4:2 D5 | A4:3 | r:3', 'D D Bm7 Bm7 Gadd9 D/F# A7sus A7sus Bm7 F#m7 G D/F# Em7 G D D',
    'B5:2 A5 | F#5:1.5 E5:.5 D5 | A5:3 | r F#5 A5 | B5 D6 B5 | A5:2 F#5 | E5:1.5 F#5:1.5 | r:2 E5 | F#5 E5:2 | D5:2 B4 | D5 E5 A5 | F#5:2 A5 | B5 A5 F#5 | E5 D5 B4 | E5:3 | r:3', 'G D/F# D D Gmaj7 D/F# A7sus A7sus Bm7 G Em7 F#m7 Gmaj7 Em7 A7sus A7sus', 'F#5 E5 D5'),
  /* the snow: a small slow waltz on piano and glass */
  snow: T({ bpm: 76, m: 3, key: -4, arp: 'waltz', bells: 1, rest: [42, 76], lead: { morning: ['piano', 'bell'], day: ['piano', 'flute'], dusk: ['piano', 'hum'], night: ['bell', 'piano'] }, comp: 'piano' },
    'A4 D5 E5 | F#5:3 | E5 D5 B4 | D5:3 | A4 D5 F#5 | A5:2 F#5 | E5:1.5 D5:.5 F#5 | E5:3', 'Dadd9 Gmaj7 Em7 Gmaj7 Dadd9 F#m7 Em7 A7sus',
    'B5:2 A5 | F#5:2 D5 | A5:2 E5 | D5:2 B4 | B4 D5 E5 | F#5 A5 B5 | A5:1.5 F#5:.5 D5 | E5:3', 'Gmaj7 Bm7 F#m7 Gmaj7 Em7 Bm7 Gmaj7 A7sus', 'F#5 E5 D5'),
  /* the coast: it comes in and goes out like the water */
  coast: T({ bpm: 88, m: 3, key: 2, arp: 'lilt', rest: [36, 66], lead: { morning: ['lute', 'flute'], day: ['flute', 'lute'], dusk: ['lute', 'reed'], night: ['hum', 'lute'] } },
    'F#5:1.5 E5:1.5 | D5 E5:.5 A4:1.5 | B4:1.5 D5 E5:.5 | F#5:2.5 r:.5 | A5:1.5 B5 A5:.5 | F#5 E5:.5 D5:1.5 | E5 D5:.5 B4 D5:.5 | A4:2.5 r:.5', 'Dadd9 Bm7 Gadd9 D/F# F#m7 Bm7 Em7 D',
    'A4:.5 D5 E5:1.5 | F#5:1.5 A5:1.5 | B5 A5:.5 F#5:1.5 | E5:2.5 r:.5 | D5 E5:.5 F#5 A5:.5 | D6:1.5 B5:1.5 | A5 F#5:.5 E5 D5:.5 | E5:2.5 r:.5', 'D Bm7 Gmaj7 A7sus Bm7 Gmaj7 D/F# A7sus', 'F#5 E5:.5 D5:1.5'),
  /* the marsh: low, reedy, a step to the side of cheerful */
  marsh: T({ bpm: 63, key: -7, mode: 'min', arp: 'slow', rest: [48, 84], lead: { morning: ['flute', 'kalimba'], day: ['low', 'kalimba'], dusk: ['low', 'reed'], night: ['kalimba', 'low'] } },
    'A4 D5:2 E5 | F#5:1.5 E5:.5 D5:2 | B4 A4:3 | r:2 D5 E5 | F#5:2 A5 F#5 | E5:3 D5 | B4:1.5 D5:.5 E5:2 | A4:3 r', 'Dm7 Dm7 Am7 Dm7 F C G Dm7',
    'A5:2 B5 A5 | F#5:3 E5 | D5 E5 F#5:2 | A4:3 r | B4 D5 E5 F#5 | A5:1.5 F#5:.5 E5:2 | D5 B4 D5:2 | E5:3 r', 'F Dm7 G Am7 C F G Am7', 'F#5:1.5 E5:.5 D5:2'),
  /* Lanterns on the water: the song of the evening, and the one people go home humming. Four chords that lean and never quite sit down */
  lantern: T({ bpm: 66, arp: 'cradle', soft: 1, rest: [16, 30], lead: { morning: ['piano', 'flute'], day: ['piano', 'flute'], dusk: ['piano', 'hum'], night: ['piano', 'low'] }, comp: 'lute' },
    'A4:.5 B4:.5 D5:2 E5 | F#5:3 E5 | D5:1.5 E5:.5 B4:2 | A4:3 r | A4:.5 B4:.5 D5:2 F#5 | A5:3 F#5 | E5:1.5 F#5:.5 D5 B4 | D5:3 r', 'Gmaj7 F#m7 Bm7 D Gmaj7 F#m7 Em7 D',
    'B5:2 A5 F#5 | A5:3 E5 | F#5:1.5 E5:.5 D5 E5 | F#5:3 r | B5:2 D6 B5 | A5:2 F#5:2 | E5 F#5:.5 A5:.5 F#5 E5 | E5:3 r', 'Gmaj7 D/F# Em7 Bm7 Gmaj7 D/F# Em7 A7sus', 'F#5:.5 E5:.5 D5:3'),
  /* Nowhere to be: for walking slowly */
  drift: T({ bpm: 74, key: 3, arp: 'cradle', soft: 1, rest: [20, 36], lead: { morning: ['kalimba', 'flute'], day: ['kalimba', 'flute'], dusk: ['koto', 'hum'], night: ['kalimba', 'low'] }, comp: 'piano' },
    'D5 A5:2 F#5 | E5:3 D5 | B4 F#5:2 E5 | D5:3 r | D5 A5:2 B5 | A5:2 F#5:2 | E5 D5:.5 E5:.5 F#5 B4 | A4:3 r', 'D Em7 Gmaj7 Bm7 D F#m7 Em7 Dadd9',
    'D6:1.5 B5:.5 A5:2 | F#5 A5 B5:2 | A5:1.5 F#5:.5 E5:2 | D5 E5 F#5:2 | D6:1.5 B5:.5 A5 F#5 | E5 F#5 A5:2 | B5 A5 F#5 D5 | E5:3 r', 'Gmaj7 D/F# Em7 Bm7 Gmaj7 F#m7 Gmaj7 A7sus', 'F#5 E5:.5 D5:2.5'),
  /* Embers: the last hour, when nobody wants to be the first to go in */
  embers: T({ bpm: 62, m: 3, key: -2, arp: 'waltz', soft: 1, rest: [24, 40], lead: { morning: ['piano', 'flute'], day: ['lute', 'flute'], dusk: ['lute', 'hum'], night: ['piano', 'hum'] }, comp: 'piano' },
    'F#5:2 E5 | D5:2 A4 | B4:1.5 D5:.5 E5 | F#5:3 | A5:2 F#5 | E5:2 D5 | E5:1.5 D5:.5 B4 | D5:3', 'Dadd9 F#m7 Gmaj7 D/F# Bm7 F#m7 Em7 D',
    'B4 D5 F#5 | E5:2 D5 | A4 D5 F#5 | A5:3 | B5:2 A5 | F#5:1.5 E5:.5 D5 | E5 F#5 B4 | E5:3', 'Gmaj7 A7sus D/F# F#m7 Gmaj7 D/F# Em7 A7sus', 'F#5:.5 E5:.5 D5:2'),
};
/* ---------- each hour has its own hands ---------- */
const HANDS = {
  morning: { lead: ['flute', 'piano'], comp: 'lute', pad: .8, bass: .6, drum: 0, pace: .96, busy: .75 }, day: { lead: ['koto', 'flute'], comp: 'lute', pad: .8, bass: 1, drum: 1, pace: 1, busy: 1 },
  dusk: { lead: ['koto', 'hum'], comp: 'piano', pad: 1.1, bass: 1, drum: .7, pace: .94, busy: .85 }, night: { lead: ['piano', 'bell'], comp: 'lute', pad: .9, bass: .7, drum: 0, pace: .88, busy: .6 },
};
export const colourAt = h => h >= 5 && h < 10 ? 'morning' : h >= 10 && h < 17 ? 'day' : h >= 17 && h < 21 ? 'dusk' : 'night';
/* how the chords are broken up: [beat, which note, how loud], a few hands to choose from in each manner */
const ARPS = {
  roll: [[[0, 0, 1], [.5, 2, .6], [1, 1, .7], [1.5, 3, .6], [2, 2, .8], [2.5, 4, .6], [3, 3, .7], [3.5, 1, .5]], [[0, 0, 1], [.5, 1, .6], [1, 2, .8], [2, 3, .8], [2.5, 2, .6], [3, 1, .7], [3.5, 2, .5]], [[.5, 2, .7], [1, 3, .7], [1.5, 1, .6], [2.5, 2, .7], [3, 4, .7], [3.5, 3, .5]]],
  broken: [[[0, 0, 1], [1, 2, .7], [1.5, 1, .6], [2.5, 3, .7], [3, 2, .6]], [[0, 0, 1], [.5, 1, .6], [1, 2, .7], [2, 3, .8], [3, 1, .6]], [[0, 1, .9], [1, 3, .7], [2, 2, .8], [2.5, 1, .6], [3.5, 3, .5]]],
  slow: [[[0, 0, 1], [1, 1, .7], [2, 2, .8], [3, 3, .6]], [[0, 0, 1], [1, 2, .7], [2.5, 1, .6]], [[0, 1, .9], [2, 3, .7], [3, 2, .6]]],
  still: [[[0, 0, 1], [1, 2, .7], [2, 1, .6]], [[0, 1, .9], [1.5, 3, .6]], [[0, 0, 1], [2, 2, .6]]],
  waltz: [[[0, 0, .8], [1, 1, .6], [1, 2, .5], [2, 1, .55], [2, 3, .5]], [[0, 0, .8], [1, 2, .6], [2, 3, .6]], [[1, 1, .6], [1, 3, .5], [2, 2, .6]]],
  lilt: [[[0, 0, 1], [.5, 1, .55], [1, 2, .6], [1.5, 3, .8], [2, 2, .55], [2.5, 1, .55]], [[0, 0, 1], [1, 2, .6], [1.5, 1, .8], [2.5, 3, .55]], [[0, 1, .9], [.5, 2, .55], [1.5, 3, .8], [2, 2, .5]]],
  cradle: [[[0, 0, 1], [.5, 1, .55], [1, 2, .65], [1.5, 3, .7], [2, 4, .6], [2.5, 3, .5], [3, 2, .55], [3.5, 1, .45]], [[0, 0, 1], [.5, 2, .6], [1, 3, .7], [2, 4, .6], [2.5, 3, .5], [3.5, 2, .5]], [[0, 0, 1], [1, 2, .65], [1.5, 3, .65], [2.5, 4, .55], [3, 3, .5]]],
  skip: [[[.5, 1, .8], [.5, 2, .7], [1.5, 2, .7], [1.5, 3, .6], [2.5, 1, .8], [2.5, 3, .6], [3.5, 2, .6]], [[.5, 1, .8], [.5, 3, .6], [1.5, 2, .7], [2.5, 2, .8], [3, 1, .5], [3.5, 3, .6]]],
};
/* how a piece is built: which half, which of the two leads, and what else is playing. p pad, b bass, c chords, d drums, s second voice. - is a stretch without the tune */
const FORMS = [
  [['-', 2, 'c'], ['a', 0, 'cb'], ['b', 0, 'cbpd'], ['-', 2, 'cp'], ['A', 1, 'cbpds'], ['+', 2, 'cp']],
  [['-', 2, 'p'], ['a', 1, 'pc'], ['-', 1, 'cb'], ['b', 0, 'cbpd'], ['A', 0, 'cbps'], ['+', 2, 'c']],
  [['-', 1, 'cp'], ['b', 1, 'cp'], ['a', 0, 'cbpd'], ['-', 2, 'cb'], ['B', 0, 'cbpds'], ['+', 2, 'p']],
];
/* the same line, told again: a long note gets a neighbour, two short ones change places */
function again(l, r) {
  const o = []; l.forEach(([b, i, d], k) => { const q = r(); if (d >= 1.5 && q < .55 && k < l.length - 1) o.push([b, i, d - .5], [b + d - .5, i + (r() < .5 ? 1 : -1), .5]); else if (d >= 1.5 && q < .8) o.push([b, i + 1, .25], [b + .25, i, d - .25]); else if (d === 1 && q < .30) o.push([b, i, .5], [b + .5, l[k + 1] ? Math.round((i + l[k + 1][1]) / 2 + .1) : i + 1, .5]); else o.push([b, i, d]); }); return o;
}
/* write a whole piece out. Gives { bpm, m, bars: [[beat, instrument, note, beats, loudness], ...] } */
export function compose(name, colour, seed, o = {}) {
  const R = TUNES[name], H = HANDS[colour], r = dice(seed), form = FORMS[o.form ?? (r() * FORMS.length | 0)], leads = R.lead?.[colour] || H.lead, comp = R.comp || (leads.includes(H.comp) && H.comp !== 'lute' ? 'lute' : H.comp), out = [], lull = o.whole && name === 'city' && colour === 'night', bpm = R.bpm * H.pace, long = R.m * 60 / bpm;
  for (const [half, k, on] of form) {
    const up = half.toUpperCase(), tune = lull && half === 'A' ? LULL : up === 'A' ? R.a : up === 'B' ? R.b : null, ch = lull && half === 'A' ? chords(L_CH, R.key) : up === 'B' ? R.bc : R.ac, n = tune ? tune.length : k * (R.a.length > 8 || long < 2 ? 2 : 1), last = form.filter(f => f[0].toUpperCase() !== '-' && f[0] !== '+').at(-1), end = last[0] === half && last[1] === k;
    for (let j = 0; j < n; j++) {
      const N = [], fin = half === '+' && j === n - 1, C = fin ? R.ac[0] : ch[j % ch.length], swell = .86 + .14 * Math.sin(Math.PI * (j + .6) / n), add = (b, i, m, d, v) => N.push([b, i, m, d, v]), sw = b => R.swing && b % 1 === .5 ? b + R.swing : b;
      if (tune) {
        let l = tune[j]; if (o.whole && end && j === n - 1) l = R.home; else if (half !== half.toLowerCase() && j !== n - 1 && !(lull && half === 'A')) l = again(l, r); const who = lull && half === 'A' ? 'hum' : leads[k], low = who === 'piano' && colour === 'night' && R.key > -4 ? -12 : who === 'low' && R.key > -6 ? -12 : who === 'bell' && R.key < -2 ? 12 : 0;
        for (const [b, i, d] of l) add(sw(b), who, pitch(i, R.mode, R.key) + low, d * .96, (b === 0 ? .60 : b % 1 ? .48 : .54) * swell);
        if (on.includes('s') && j % 2 === 0 && l.length) { const two = leads[1 - k], t = pitch(l[0][1], R.mode, R.key), c = C[1].map(x => x + (x < t - 16 ? 12 : 0)).filter(x => x < t - 2).at(-1); if (c && !['koto', 'lute'].includes(two)) add(0, two, c, R.m * .9, .26); }
      }
      if (on.includes('c') && !fin) { const l = ARPS[R.arp], hand = l[r() * l.length | 0]; for (const [b, i, v] of hand) { if (r() > H.busy + (b ? 0 : .3)) continue; const c = C[1], m = c[i % c.length] + 12 * (i / c.length | 0); add(sw(b) + (r() - .5) * .02, comp, m, 1.5, .30 * v * (tune ? 1 : 1.2)); } }
      if (fin) { C[1].slice(0, 3).forEach((m, i) => add(i * .5, comp, m, 3, .30)); add(0, 'bass', C[0], R.m, .32); }
      if (on.includes('b')) { add(0, 'bass', C[0], R.m * .8, .44 * H.bass); if (r() < .5 * H.bass && R.m === 4) add(2.5, 'bass', C[0] + 7, 1, .26 * H.bass); }
      if (on.includes('p') && (long > 2 || j % 2 === 0)) { const d = R.m * (long > 2 ? 1 : 2) * .92; add(0, 'pad', C[1][0], d, .26 * H.pad * (R.soft ? 1.25 : 1)); add(0, 'pad', C[1][C[1].length > 3 ? 3 : 2], d, .22 * H.pad * (R.soft ? 1.25 : 1)); }
      if (on.includes('d') && R.drum && H.drum) { const v = R.drum * H.drum; add(0, 'soft', 0, 1, .42 * v); if (j % 2) add(2.5, 'soft', 0, 1, .26 * v); for (const b of j % 4 === 3 ? [1, 3, 3.5] : [1, 3]) add(sw(b), colour === 'dusk' ? 'brush' : 'shake', 0, 1, (b === 3 ? .5 : .38) * v); if (j % 4 === 1) add(3, 'block', 0, 1, .26 * v); }
      if (R.bells && tune && j % 4 === 3) { const c = C[1]; add(R.m - 1.5, 'bell', c.at(-1) + 12, 1, .20); if (r() < .6) add(R.m - 1, 'bell', c[0] + 24, 1, .16); }
      out.push(N.sort((x, y) => x[0] - y[0]));
    }
  }
  return { bpm, m: R.m, bars: out, rest: R.rest.map(x => x * (colour === 'night' ? 1.3 : 1)) };
}

/* ---------- music that listens ---------- written one bar at a time. h: heat or how busy it is, 0 to 1 */
const BOSS = plain('D4:1.5 F4:.5 A4:2 | G4 F4 E4:2 | D4:1.5 F4:.5 Bb4:2 | A4 G4 E4:2 | F4:1.5 G4:.5 A4:2 | D5 C5 Bb4:2 | Bb4 A4 G4 F4 | E4:4 | A4:1.5 Bb4:.5 A4:2 | D5:1.5 C5:.5 A4:2 | Bb4 A4 G4 D4 | F4:2 E4:2 | D4 F4 A4 D5 | Eb5:2 D5:2 | C5 Bb4 A4 G4 | A4:4');
const HOLLOW = chords('Dm Dm Bb Gm Dm F Gm Asus', 0), OST = [[0, 2, 1, 2, 0, 3, 1, 2], [0, 1, 2, 3, 2, 1, 2, 1], [0, 2, 3, 2, 1, 2, 0, 1]], BEATS = ['x..x..x.x..x.x.x', 'x..x..x...x.x.x.', 'x.xx..x.x..x..xx', 'x..x..x.x.x.xxxx'];
const KIT4 = [['city', 'a'], ['rice', 'a'], ['city', 'b'], ['rice', 'b']], K_CH = ['D Bm7 Em7 A7sus D Gmaj7 Em7 D', 'D G D/F# A7sus D G Em7 D', 'Gmaj7 D/F# Em7 F#m7 G Bm7 D/F# A7sus', 'G D Em7 A7sus G Bm7 Gadd9 A7sus'].map(s => chords(s, 0));
const CROOK = plain('D5:.5 F#5:.5 A5:.5 G#5:.5 r:.5 F5:.5 D5:.5 | E5:.5 r:.5 C5:.5 E5:.5 G5:.5 F#5 | D5:.5 F#5:.5 A5:.5 Bb5:.5 r:.5 A5:.5 F5:.5 | E5:1.5 r:.5 A4:.5 C#5:.5 r:.5 | G5:.5 F#5:.5 F5:.5 E5:.5 r:.5 C5 | B4:.5 D5:.5 F5:.5 E5:.5 r:.5 G#4 | A4:.5 r:.5 C#5:.5 E5:.5 G5:.5 Eb5 | D5:1.5 r:2'), CROOK_B = [50, 48, 50, 45, 43, 44, 45, 50];
function groove(i, h, key, swing, N, leadA, leadB) { /* the kitchen and the festivals: rhythm first, and the rest joins as the room fills */
  const q = i % 32 >> 3, j = i % 8, [t, half] = KIT4[q], l = TUNES[t][half][j], C = K_CH[q][j], sw = b => (b * 2) % 2 === 1 ? b + swing : b, add = (b, k, m, d, v) => N.push([sw(b), k, m, d, v]), up = C[1].map(m => m + key), walk = [0, 7, 12, 7], b0 = C[0] + key;
  for (let b = 0; b < 4; b++) if (b % 2 === 0 || h > .3) add(b, 'bass', b0 + walk[(b + j) % 4 * (b ? 1 : 0)], .7, b ? .36 : .46); for (const b of h > .55 ? [0, .5, 1, 1.5, 2, 2.5, 3, 3.5] : [1, 3]) add(b, 'shake', 0, 1, b % 1 ? .34 : .5);
  for (const b of j % 2 ? [.5, 1.5, 3] : [.5, 2.5, 3.5]) for (const m of up.slice(-2)) add(b, 'lute', m, .5, .24 + h * .06); if (h > .12) for (const [b, p, d] of l) add(b, q % 2 ? leadB : leadA, pitch(p, 'yo', key), d, .50 + h * .08);
  if (h > .4) { add(0, 'soft', 0, 1, .42); add(2.5, 'soft', 0, 1, .32); if (j % 2) add(1.5, 'rim', 0, 1, .3); } if (h > .6) for (const [b, p, d] of l) if (d >= 1) add(b, q % 2 ? 'koto' : 'flute', pitch(p, 'yo', key) - (q % 2 ? 12 : 0) + (q % 2 ? 0 : up.length > 3 ? 0 : 0), d, .26); if (h > .75) { for (const b of [1, 3]) add(b, 'block', 0, 1, .4); if (j === 7) for (const b of [2, 2.5, 3, 3.25, 3.5, 3.75]) add(b, 'rim', 0, 1, .28 + b * .06); if (j % 4 === 0) up.slice(0, 3).forEach((m, k) => add(k * .5, 'bell', m + 24, 1, .22)); }
}
export const LIVE = {
  kitchen: { m: 4, bpm: h => 104 + h * 8, bar(i, h, N) { groove(i, h, 0, .10, N, 'marimba', 'lute'); } },
  fest: { m: 4, bpm: () => 106, bar(i, h, N) { groove(i, .8, -2, .12, N, 'flute', 'reed'); for (const b of i % 2 ? [0, 1.5, 2, 3] : [0, 1, 1.5, 3, 3.5]) N.push([b, b % 1 ? 'rim' : 'taiko', 0, 1, b ? .42 : .62]); } },
  /* the Hollow: a low open fifth that breathes, scraps of the old song from far off with their last note missing, a heart. Drums only when something has noticed you */
  cave: { m: 4, bpm: h => 92 + h * 22, bar(i, h, N, boss) {
    const C = HOLLOW[(i >> 1) % 8]; if (h < .35) { if (i % 6 === 0) { N.push([0, 'pad', 38, 11, .52], [1.5, 'pad', 45, 9, .34]); } if (i % 12 === 5) N.push([0, 'bow', i % 24 === 5 ? 75 : 70, 9, .22], [2, 'bow', 69, 8, .18]); if (i % 4 === 2) { const l = LULL[(i / 4 | 0) % 8], n = Math.max(1, l.length - 1); l.slice(0, n).forEach(([b, p]) => N.push([b * 1.5 % 6, 'bell', pitch(p, 'dark', -12), 2, .30])); } if (i % 5 === 3) N.push([0, 'heart', 0, 1, .42], [.7, 'heart', 0, 1, .28]); if (i % 14 === 9) N.push([0, 'low', 57, 5, .24], [5, 'low', 56, 3, .2]); return; }
    const v = .5 + h * .28; [...BEATS[boss ? i % 4 : i % 2 * 1 + (i % 8 > 5 ? 2 : 0)]].forEach((x, s) => { if (x === 'x') N.push([s / 4, 'taiko', 0, 1, s % 8 ? v * .72 : v]); }); for (let b = 0; b < 4; b++) { N.push([b, 'bass', C[0] + (b === 3 ? 7 : 0), .5, .40 + h * .1], [b + .5, 'rim', 0, 1, .22 + h * .1]); if (h > .8) N.push([b + .5, 'bass', C[0] + 12, .3, .26]); }
    const a = OST[(i / 2 | 0) % 3]; for (let e = 0; e < 8; e++) if (h > .55 || e % 2 === 0) N.push([e / 2, 'koto', C[1][a[e] % 3] + (a[e] > 2 ? 24 : 12), .5, .22 + h * .1]); if (i % 4 === 0) N.push([0, 'pad', C[1][0], 14, .3], [0, 'pad', C[1][2], 14, .24]); if (boss && i % 20 < 16) for (const [b, m, d] of BOSS[i % 20]) N.push([b, 'horn', m, d, .52], [b, 'horn', m - 12, d, .36]);
  } },
  /* the Gloamwood: a music box that has been in the damp */
  gloam: { m: 3, bpm: h => h < .35 ? 54 : 100 + h * 18, bar(i, h, N, boss) {
    const lull = LULL[(i >> 1) % 8], half = lull.filter(([b]) => i % 2 ? b >= 2 : b < 2), off = -.32 * Math.sin(i * 1.7), C = [[37, 49, 56], [37, 49, 57], [33, 52, 56], [35, 50, 57]][(i >> 2) % 4];
    if (h < .35) { if (i % 4 === 0) N.push([0, 'pad', C[1], 10, .36], [1, 'pad', C[2], 9, .26]); if (i % 10 < 6) half.forEach(([b, p], k) => { if ((i * 7 + k * 5) % 6) N.push([(b % 2) * 1.4 + (k % 2 ? .12 : 0), 'bell', pitch(p, 'hira', -1) + off, 2, .34]); }); if (i % 7 === 4) N.push([.4, 'knock', 0, 1, .3], [1.15, 'knock', 0, 1, .2]); if (i % 9 === 7) N.push([0, 'low', 61, 4, .3], [4, 'low', 60, 3, .24]); if (i % 16 === 10) N.push([0, 'bow', 80, 5, .16]); return; }
    const v = .5 + h * .28; for (const b of i % 2 ? [0, .75, 1.5, 2.25] : [0, 1.5, 2, 2.5]) N.push([b, 'taiko', 0, 1, b ? v * .7 : v]); for (const b of [.5, 1, 2.5]) N.push([b, 'knock', 0, 1, .28]); for (const b of [0, 1.5]) N.push([b, 'bass', C[0] + 12, .6, .46]); if (i % 4 === 0) N.push([0, 'pad', C[1], 11, .32]); const a = [0, 1, 3, 2, 4, 3]; for (let e = 0; e < 6; e++) if (h > .55 || e % 2 === 0) N.push([e / 2, 'koto', pitch(a[(e + i) % 6] - (i % 4), 'hira', -1), .5, .28]); if (boss) BOSS[(i * 5 + (i >> 4) * 3) % 16].forEach(([b, m, d]) => N.push([b * .75, 'horn', m - 1, d * .75, .48])); else if (i % 8 < 4 && half[0]) N.push([0, 'low', pitch(half[0][1], 'hira', -13), 2.5, .34]);
  } },
  /* Nettle: seven quick steps where there ought to be eight */
  nettle: { m: 3.5, bpm: () => 118, bar(i, h, N) { const k = i % 28, turn = i / 28 | 0; if (k >= 24) return; const j = k % 8, b0 = CROOK_B[j]; for (const b of [0, 1, 2]) N.push([b, 'bass', b0 + (b === 1 ? 7 : b === 2 ? 4 : 0), .35, b ? .32 : .44]); N.push([2.5, 'block', 0, 1, .34], [3, 'rim', 0, 1, .24]); if (k >= 4) { const who = k < 12 ? 'marimba' : k < 20 ? 'reed' : 'kalimba', s = k < 12 ? 0 : k < 20 ? -12 : 5; for (const [b, m, d] of CROOK[(k + 4) % 8]) N.push([b, who, m + s, who === 'reed' ? d * .5 : d, .46 + (turn % 2) * .02]); } if (k % 4 === 3) N.push([3.25, 'shake', 0, 1, .4]); } },
};
export const EAGER = Object.keys(LIVE);

/* ---------- the conductor ---------- looks up a few times a second and hands out the notes of the next moment */
const OLDNAME = { town: 'city', wild: 'plain', home: 'land' }, known = n => TUNES[n] || LIVE[n] ? n : TUNES[OLDNAME[n]] ? OLDNAME[n] : null;
const M = { want: null, since: 0, cur: null, colour: 'day', piece: null, i: 0, Q: [], q: 0, t: 0, t0: 0, beat: 1, len: 0, rest: 0, later: [], heat: 0, even: 1, goal: 0, boss: false, todo: [], seed: 0, whole: false, hold: 0 };
export const score = M;
export function setScene(name, danger = 0, king = false) { const k = name === 'none' ? 'none' : known(name) || M.want; if (k !== M.want) { M.want = k; M.since = E ? now() : 0; } M.goal = danger; M.boss = king; }
export const setHour = h => { M.colour = colourAt(h); };
export const setWhole = w => { M.whole = w; };
/* no music for a while, and then a fresh start */
export const quiet = secs => { M.hold = Math.max(M.hold, secs); };
const keysOf = p => { const s = new Set(); for (const b of p) for (const [, k, m] of b) s.add(k + '/' + m); return [...s].map(x => x.split('/')).filter(([k, m]) => !ready(k, +m)).map(([k, m]) => [k, +m]); };
/* the quiet songs belong to every place. On your own land the evening song comes first; anywhere else every other piece is one of them, and never the same one twice running */
const QUIET = { land: ['lantern', 'land', 'embers', 'lantern', 'drift'], city: ['city', 'lantern', 'city', 'drift'], harbour: ['harbour', 'drift', 'harbour', 'lantern'], rice: ['rice', 'drift'], forest: ['forest', 'embers'], plain: ['plain', 'drift', 'plain', 'lantern'], coast: ['coast', 'lantern', 'coast', 'embers'], snow: ['snow', 'embers'] }, turn = {};
function tell(n, colour) { const l = QUIET[n]; if (!l || M.fix !== undefined || M.whole && n === 'city' && colour === 'night') return n; let k = turn[n] = (turn[n] ?? -1) + 1, p = l[k % l.length]; if (p === M.told && p !== n) p = l[(turn[n] = k + 1) % l.length]; return p; }
function begin(offline) {
  M.cur = M.want; M.i = 0; M.Q = []; M.q = 0; M.piece = null; if (!M.cur || M.cur === 'none') { return; } const L = LIVE[M.cur]; M.heat = L ? M.goal : 0;
  if (L) { const l = []; for (const h of [0, .5, 1]) for (let i = 0; i < 32; i++) { const N = []; L.bar(i, h, N, h > .9); l.push(N); } M.todo = keysOf(l.slice(0, M.goal > .35 ? 96 : 40)); M.later = keysOf(l); } else { M.told = tell(M.cur, M.colour); M.piece = compose(M.told, M.colour, M.seed = M.fix ?? (Math.random() * 1e9 | 0), { whole: M.whole, form: M.form }); M.todo = keysOf(M.piece.bars); M.later = []; }
  /* a thin flute over a bell is quieter than a whole band: every piece is brought to the same loudness, the night a little softer */
  M.even = L ? { fest: .68, cave: .9 }[M.cur] || 1 : Math.max(.5, Math.min(2.2, db((M.colour === 'night' ? -28.5 : -27) - weigh(M.piece.bars, 60 / M.piece.bpm, M.piece.bars.length * M.piece.m * 60 / M.piece.bpm))));
  if (offline) { for (const [k, m] of [...M.todo, ...M.later]) if (m) sample(k, m); M.todo = []; M.later = []; }
}
function bar() { /* what the next bar holds. false: the piece is over */
  const L = LIVE[M.cur], N = []; if (L) { M.heat += (M.goal - M.heat) * (M.goal > M.heat ? .75 : .4); L.bar(M.i, M.heat, N, M.boss); M.len = L.m * 60 / L.bpm(M.heat); M.beat = 60 / L.bpm(M.heat); } else { const p = M.piece; if (M.i >= p.bars.length) return false; N.push(...p.bars[M.i]); M.beat = 60 / p.bpm; M.len = p.m * M.beat; }
  M.i++; M.Q = N.sort((a, b) => a[0] - b[0]); M.q = 0; return true;
}
/* a last chord on the way out, so that nothing stops in mid air */
function close() { const R = TUNES[LIVE[M.cur] ? M.cur : M.told], C = R ? R.ac[0] : null; if (C) { M.Q = [[0, 'bass', C[0], 3, .34], ...C[1].slice(0, 3).map((m, i) => [i * .4, 'lute', m, 3, .30])]; M.q = 0; } }
const span = ([a, b]) => a + Math.random() * (b - a);
/* M.t is where the next bar, or the next bit of silence, begins */
function next(offline) {
  if (M.hold > 0) { const d = Math.min(M.hold, .5); M.hold -= d; M.t += d; M.cur = null; M.rest = 0; return; } const hot = LIVE[M.want] || LIVE[M.cur], calm = M.cur && M.cur !== 'none';
  if (M.want !== M.cur && M.want) {
    if (calm && !hot && M.rest <= 0) { if (M.t - M.since > 5) { M.t0 = M.t; M.t += 2.5; close(); M.cur = null; M.rest = 5 + Math.random() * 4; return; } } else if (hot || M.rest <= 0) { M.rest = 0; begin(offline); M.t += .1; return; } else M.rest = Math.min(M.rest, 8);
  }
  if (M.rest > 0) { M.rest -= .5; M.t += .5; if (M.rest <= 0) begin(offline); return; } if (!M.cur || M.cur === 'none') { M.t += .5; return; } if (M.todo.length) { M.t += .1; return; }
  if (!bar()) { M.rest = span(M.piece.rest); return; } M.t0 = M.t; M.t += M.len;
}
export function conduct(until, offline = false) {
  for (let guard = 0; guard < 9000; guard++) {
    if (M.q < M.Q.length) { const e = M.Q[M.q], t = M.t0 + e[0] * M.beat; if (t >= until) return; M.q++; note(e[1], e[2], Math.max(t + (e[0] ? (Math.random() - .5) * .012 : 0), E.c.currentTime), e[3] * M.beat, e[4] * M.even * (.94 + Math.random() * .12)); } else if (M.t < until) next(offline); else return;
  }
}
/* the clock ran on without us (a sleeping laptop, a hidden tab): pick up from here rather than play everything that was missed */
export const catchUp = t => { if (M.t0 + (M.Q[M.q]?.[0] ?? 0) * M.beat < t - .3 && M.q < M.Q.length) { M.Q = []; M.q = 0; } if (M.t < t) M.t = t + .05; };
/* one more pitch of one more instrument, between frames */
export const warm = () => { const l = M.todo.length ? M.todo : M.later; while (l.length && (!l[0][1] || ready(...l[0]))) l.shift(); if (l[0]) { order(...l[0]); if (l[1]?.[1]) order(...l[1]); } return !!l.length; };
export function reset(o = {}) { Object.assign(M, { want: null, cur: null, piece: null, i: 0, Q: [], q: 0, t: 0, t0: 0, rest: 0, heat: 0, goal: 0, boss: false, todo: [], later: [], hold: 0, fix: undefined, form: undefined, since: -99 }, o); }
reset(); export const tuneUp = tuneKit;

/* the band goes out of tune for a moment and finds its way back */
export function wrong(secs = 6) { const t0 = Date.now(), f = () => { const k = (Date.now() - t0) / 1000 / secs; if (k >= 1) { S.sour = 0; return; } S.sour = -46 * Math.sin(Math.PI * k); setTimeout(f, 220); }; f(); }
/* the old song by itself. o.end: with the name that finishes it. o.voice: hum, koto, flute, glass. o.off: cents out of tune. Gives its length in seconds */
export function lullaby(o = {}) {
  if (!live()) return 0; const q = 60 / (o.bpm || 66), a = []; let at = 0; for (const w of (LULLABY + (o.end ? ' ' + ENDING : '')).split(' ')) { const [n, d] = word(w), k = /^(.*)(\d)$/.exec(n); a.push([at, SEMI[k[1]] + (+k[2] + 1) * 12, d]); at += d; }
  const start = o.from || 0, v = (o.v ?? .13) * 4.2, t0 = now() + .15, who = { koto: 'koto', flute: 'flute', glass: 'bell' }[o.voice] || 'hum'; quiet((at - start) * q + 7); let end = 0; const notes = [], fx = { fx: !!o.dry };
  for (const [b, m, d] of a) { if (b < start || (o.to && b >= o.to)) continue; const t = t0 + (b - start) * q; end = (b - start + d) * q; notes.push([t, who, m + (o.off || 0) / 100 * (b % 3 ? 1 : .5) + (who === 'bell' ? 12 : 0) + 12 * Math.log2(o.oct || 1), d * q, v]); if (o.chords && b % 4 === 0) { const C = chords(L_CH, 0)[(b / 4 | 0) % 8]; notes.push([t, 'pad', C[1][0], q * 4, .28], [t, 'pad', C[1][2], q * 4, .24], [t, 'bass', C[0], q * 3, .36]); } }
  if (o.end && o.chords) for (const m of [50, 57, 66]) notes.push([t0 + end - q * 4, 'pad', m, q * 5, .3]); notes.sort((x, y) => x[0] - y[0]); const eng = E; let i = 0;
  /* handed out a moment ahead, like the rest of the music */
  const more = () => { if (E !== eng || !live()) return; const off = eng.c.startRendering ? 1e9 : now() + .7; while (i < notes.length && notes[i][0] < off) { const [t, k, m, d, w] = notes[i++]; if (t > now() - .1) note(k, m, Math.max(t, now()), d, w, fx); } if (i < notes.length) setTimeout(more, 200); }; more(); return end;
}

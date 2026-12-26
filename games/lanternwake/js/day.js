/* The hour of the day for people: where the neighbours are, who is asleep, and words that fit the light.
   hour runs 0 to 12 from 08:00, two clock hours each: 0 to 5.2 day, sunset, 6.4 to 11.2 night, then dawn. */
import { hyp } from './mb.js';
/* [from hour, place]. null: at home and asleep (Aoi: not to be seen by daylight) */
export const PLAN = {
  haru: [[0, 'smithy'], [2, 'tea'], [2.6, 'smithy'], [6.4, 'tea'], [7.6, 'smithy'], [8.6, null], [11.2, 'gate']],
  sumi: [[0, 'bench'], [2.2, 'tea'], [2.8, 'bench'], [4.4, 'cherry'], [5.4, 'bench'], [7, 'cherry'], [8, 'bench'], [8.8, null], [11.1, 'pond']],
  tome: [[0, 'tea'], [3, 'square'], [3.6, 'tea'], [6.5, 'square'], [7.1, 'tea'], [9, null], [10.9, 'pond'], [11.5, 'tea']],
  kaji: [[0, 'dock'], [2.4, 'harbor'], [3.2, 'dock'], [7, 'harbor'], [8, 'dock'], [10, 'fire'], [11, 'dock']],
  yuzu: [[0, 'square'], [1.2, 'swing'], [2.6, 'tree'], [4, 'square'], [6, 'cherry'], [7, 'light'], [8, null], [11.4, 'swing']],
  ren: [[0, 'falls'], [1.6, 'chimes'], [3, 'stage'], [4.2, 'cherry'], [5, 'stage'], [7, 'cherry'], [8, 'stage'], [9.2, null], [11.3, 'falls']],
  ibo: [[0, 'temple'], [1.5, 'pond'], [3.4, 'temple'], [5, 'bell'], [6, 'temple'], [8, 'pond'], [8.8, null], [10.8, 'bell'], [11.4, 'stairs']],
  mika: [[0, 'farm'], [2.2, 'hamlet'], [2.8, 'farm'], [5, 'swing'], [6, 'farm'], [7, 'hamlet'], [8, 'tea'], [9, null], [10.8, 'farm']],
  toku: [[0, 'gate'], [2.2, 'tea'], [2.9, 'gate'], [7, 'tea'], [7.75, 'gate'], [9.2, 'hollow'], [11, 'gate']],
  nori: [[0, 'quay'], [2, 'square'], [4, 'quay'], [6.4, 'square'], [8, 'tea'], [8.75, null], [11, 'quay']],
  shio: [[0, 'lookout'], [1.6, 'harbor'], [3, 'light'], [6.5, 'harbor'], [7.5, 'light'], [9, 'lookout'], [10.4, 'light']],
  aoi: [[0, null], [6.2, 'grave'], [10.8, null]],
};
export function placeAt(id, h) { const p = PLAN[id]; if (!p) return null; let k = p[0][1]; for (let i = 1; i < p.length; i++) if (h >= p[i][0]) k = p[i][1]; return k; }
/* somebody on the way to bed does not vanish in front of you: they stay as long as you stand there */
export const homeOf = id => PLAN[id].find(p => p[1])[1];
/* needed: the story is waiting for them, and nobody has to wait for morning because of that */
export const upYet = (v, k, pl, needed) => k === null && v.id !== 'aoi' && needed ? homeOf(v.id) : k === null && v.id !== 'aoi' && !v.hidden && v.at && pl && hyp(v.x - pl.x, v.z - pl.z) < 26 ? v.at : k;

/* the same small talk by day. Only for passing remarks: what the stories say is left alone */
const SWAP = [[/\bGood evening\b/g, 'Good $T'], [/\bgood evening\b/g, 'good $T'], [/^Evening([!.])/g, '$C$1'], [/\bEvening\.$/g, '$C.'], [/\bLovely night\b/g, 'Lovely day'], [/\bNice night\b/g, 'Nice day'], [/\bBest night\b/g, 'Best day'], [/\bGood night for it\. They are all good nights for it\b/g, 'Good day for it. They are all good days for it'], [/\bGood night\b/g, 'Good day'], [/\bclear night\b/g, 'clear day'], [/\bCold tonight\b/g, 'Cold today'], [/\btonight\b/g, 'today'], [/\bTonight\b/g, 'Today'], [/\bYou could count every star today\. Shio has\.$/g, 'Not a cloud. Shio is asleep somewhere, waiting for the stars.'], [/^A clear day\. Make a wish.*/g, 'You can see all the way to the edge of the sea today.'], [/^It is always night here!.*/g, 'If you nap in the day you get the night for free. I checked.'], [/^The frogs are loud today\..*/g, 'The frogs are saving their voices. Good sign. Good sign for frogs, anyway.']];
export const byDay = sky => sky.day > .5;
export function fit(text, sky) { if (typeof text !== 'string' || !byDay(sky)) return text; const t = sky.clock < 11 ? 'morning' : sky.clock < 17 ? 'afternoon' : 'evening'; for (const [a, b] of SWAP) text = text.replace(a, b); return text.replace('$T', t).replace('$C', t[0].toUpperCase() + t.slice(1)); }
/* what is on their minds with the sun up */
const LIGHT = ['The lanterns look so small by day. They get their own back.', 'Mind the butterflies. They have right of way.', 'Best light for drying plums.', 'I slept until noon. I regret nothing.', 'The sea was green this morning. Go and look.', 'Everything smells of cut grass.', 'Come back at sundown. The square lights up one lamp at a time.', 'Too bright. I left my hat at home. My hat is a leaf.', 'Is that a dragonfly on you? No, do not move. It likes you.', 'I have done nothing all day and I am exhausted.'];
export const light = (list, sky) => byDay(sky) && Math.random() < .45 ? LIGHT : list;
/* overheard in the street by day */
export const DAYTALK = [['Is it lunch yet?', 'It has been lunch twice.'], ['You have flour on your nose.', 'It is the fashion.'], ['The washing is dry.', 'Quick, before it rains.', 'It heard you.'], ['Hot today.', 'Sit in the shade.', 'You are the shade.'], ['Who is watching the stall?', 'The cat.', 'Which way did the cat go?'], ['I counted nine butterflies.', 'It is one. It is very busy.'], ['Can you see the far shore?', 'I can see my lunch from here.', 'That is a rock.']];
/* a sun for the clock by day */
export const SUN = '<svg viewBox="0 0 32 32"><circle cx="16" cy="16" r="6.4" fill="#ffd25e"/><path d="M16 2.500v4M16 25.500v4M2.500 16h4M25.500 16h4M6.400 6.400l2.900 2.900M22.700 22.700l2.900 2.900M6.400 25.600l2.900-2.900M22.700 9.300l2.900-2.900" stroke="#ffb63c" stroke-width="2.600" stroke-linecap="round" fill="none"/></svg>';
/* the inn: rest a while, until the lamps are lit, or until morning */
export const restRows = sky => { const b = (h, t) => `<button class="big" data-h="${h}">${t}</button>`, d = 5.3 - sky.hour; return b(1, 'Rest two hours') + (d > 1.2 ? b(d.toFixed(2), 'Rest until the lamps are lit') : b(3, 'Rest six hours')) + b(0, 'Sleep until morning'); };

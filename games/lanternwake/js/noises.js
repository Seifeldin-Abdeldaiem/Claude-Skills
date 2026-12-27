/* Every small sound a hand, a foot, a tool or a creature makes. Each is built once from a few layers (see sound.js) and then played back.
   def(name, loudness, seconds, takes, room, layers). Loudness steps: -34 a page or a button, -28 feet, -23 hands, -19 a good blow, -15 something large. */
import { def, play, osc, hiss, up, thud, hz, rnd, bow } from './sound.js';

const clampv = (v, a = 0, b = 1) => v < a ? a : v > b ? b : v;
const UI = -33, STEP = -39, SOFT = -26, MID = -22.5, BLOW = -19, BIG = -15.5;

/* ---------- on foot ---------- seven kinds of ground, four takes each */
const GROUND = {
  stone: r => { osc(165 * r, .05, .5, { f2: 92 }); osc(620 * r, .018, .12); hiss(.020, .34, { f: 1500 * r, q: 1.1 }); hiss(.035, .05, { f: 2600, w: .012 }); },
  grass: r => { hiss(.085, .20, { f: 2300 * r, q: .5, a: .016 }); hiss(.06, .22, { brown: 1, f: 330 }); hiss(.05, .08, { f: 3400 * r, w: .03, a: .012 }); },
  wood: r => { osc(196 * r, .09, .55, { f2: 128 }); osc(412 * r, .05, .20, { f2: 380 }); osc(890 * r, .02, .07); hiss(.02, .12, { f: 900 }); },
  sand: r => { hiss(.11, .22, { f: 1000 * r, q: .5, a: .022 }); hiss(.08, .14, { f: 2100 * r, q: .6, w: .03, a: .02 }); },
  snow: r => { for (let i = 0; i < 5; i++) hiss(.026, .20 + i * .02, { f: (1350 + i * 130) * r, q: 2.2, w: i * .017, a: .006 }); hiss(.06, .16, { brown: 1, f: 380 }); },
  water: r => { hiss(.14, .20, { f: 760 * r, f2: 1700, q: .8, a: .012 }); for (let i = 0; i < 3; i++) osc(rnd(420, 900) * r, .05, .07, { f2: rnd(800, 1500), w: .03 + i * .035 }); hiss(.05, .16, { brown: 1, f: 300 }); },
  cave: r => { osc(150 * r, .06, .5, { f2: 86 }); hiss(.024, .34, { f: 1250 * r, q: 1.3 }); for (let i = 0; i < 2; i++) hiss(.012, .10, { f: rnd(1700, 2600), q: 3, w: rnd(.03, .09) }); },
  soil: r => { hiss(.07, .30, { brown: 1, f: 420 * r }); hiss(.06, .12, { f: 1300 * r, q: .7, a: .012 }); osc(120 * r, .05, .22, { f2: 80 }); },
};
for (const k in GROUND) {
  def('step_' + k, STEP + (k === 'grass' || k === 'sand' ? -1 : 0), .3, 4, k === 'cave' ? 2 : 0, () => GROUND[k](rnd(.90, 1.10)), { few: 4 });
  def('jump_' + k, SOFT - 1, .4, 2, 0, () => { GROUND[k](1.12); hiss(.13, .10, { f: 700, f2: 1500, q: .7, a: .03, w: .015 }); });
  def('land_' + k, MID, .6, 2, k === 'cave' ? 2 : 0, () => { GROUND[k](.80); GROUND[k](.92); osc(150, .13, .55, { f2: 74, sl: .06 }); osc(260, .05, .16, { f2: 170 }); hiss(.10, .12, { f: 560, q: .6, w: .02, a: .015 }); });
}
def('land_heavy', BLOW, .8, 2, 1, () => { osc(138, .22, .8, { f2: 58, sl: .09 }); osc(236, .08, .3, { f2: 150 }); hiss(.16, .35, { type: 'lowpass', f: 1500, f2: 300 }); for (let i = 0; i < 4; i++) hiss(.02, .10, { f: rnd(700, 1800), q: 2.5, w: rnd(.05, .24) }); });
def('cloth', UI - 3, .3, 3, 0, () => { hiss(.10, .2, { f: rnd(1100, 1500), f2: 2300, q: .5, a: .035 }); hiss(.08, .1, { f: 600, q: .6, w: .05, a: .03 }); });
def('slide', SOFT, .5, 2, 0, () => { hiss(.30, .3, { f: 1500, f2: 700, q: .5, a: .03 }); hiss(.24, .25, { brown: 1, f: 420, a: .03 }); });
def('rustle', UI + 1, .5, 4, 0, () => { for (let i = 0; i < 5; i++) hiss(.05, rnd(.1, .3), { f: rnd(1800, 3800), q: .8, w: i * rnd(.03, .055), a: .014 }); });
def('swim', SOFT, .8, 3, 0, () => { hiss(.34, .24, { f: 420, f2: 1100, q: .7, a: .12 }); hiss(.24, .14, { f: 1500, f2: 700, q: .8, w: .22, a: .05 }); for (let i = 0; i < 4; i++) osc(rnd(380, 800), .06, .06, { f2: rnd(800, 1500), w: rnd(.1, .5) }); });
def('plunge', BLOW, 1.1, 2, 1, () => { osc(170, .2, .5, { f2: 70 }); hiss(.5, .5, { f: 900, f2: 340, q: .6 }); hiss(.3, .22, { f: 2300, q: .6, w: .03, a: .02 }); for (let i = 0; i < 9; i++) osc(rnd(380, 1100), .07, .10, { f2: rnd(800, 1800), w: rnd(.10, .8) }); });

/* ---------- things that get kicked, dropped, thrown and rolled ---------- kind: pumpkin, barrel, bucket, ball, fruit, crate, snowball, pot, log, stone */
const THING = {
  pumpkin: () => { osc(172, .12, .7, { f2: 120 }); osc(330, .05, .22); hiss(.03, .2, { f: 700 }); }, barrel: () => { osc(134, .20, .7, { f2: 104 }); osc(268, .11, .3); osc(505, .05, .14); hiss(.02, .2, { f: 1200 }); for (const w of [.09, .15]) osc(290, .03, .1, { w }); },
  bucket: () => { osc(410, .14, .5, { f2: 392 }); osc(1090, .10, .16); osc(1730, .06, .08); hiss(.015, .2, { f: 2200 }); osc(430, .06, .16, { w: .13 }); }, ball: () => { osc(230, .10, .7, { f2: 330, sl: .05 }); osc(460, .05, .14); hiss(.02, .12, { f: 900 }); },
  fruit: () => { osc(290, .06, .6, { f2: 190 }); hiss(.025, .16, { f: 1100 }); }, crate: () => { osc(180, .09, .6, { f2: 150 }); osc(395, .06, .3); osc(720, .03, .14); hiss(.02, .25, { f: 1600 }); osc(360, .03, .16, { w: .07 }); },
  snowball: () => { hiss(.07, .5, { f: 1200, q: .8 }); hiss(.10, .2, { f: 2500, w: .02, a: .01 }); osc(150, .06, .3, { f2: 90 }); }, pot: () => { osc(620, .16, .4); osc(1475, .09, .14); osc(300, .05, .3, { f2: 260 }); hiss(.012, .2, { f: 2600 }); },
  log: () => { osc(210, .10, .7, { f2: 178 }); osc(540, .05, .2); hiss(.02, .2, { f: 900 }); }, stone: () => { osc(480, .05, .4, { f2: 420 }); osc(1290, .03, .16); hiss(.02, .4, { f: 1900, q: 1.4 }); hiss(.012, .2, { f: 2500, q: 2, w: .05 }); },
};
for (const k in THING) def('hit_' + k, MID, .5, 2, 0, THING[k], { few: 4 });
def('kick', MID, .3, 2, 0, () => { osc(190, .07, .6, { f2: 84 }); hiss(.03, .3, { type: 'lowpass', f: 1500 }); hiss(.08, .08, { f: 900, a: .02, w: .01 }); }); def('throw', SOFT, .4, 2, 0, () => hiss(.20, .3, { f: 520, f2: 2100, q: 1.1, a: .06 }));
def('grab', SOFT - 2, .3, 2, 0, () => { hiss(.05, .2, { f: 1100, a: .012 }); osc(230, .06, .3, { f2: 290 }); }); def('put', SOFT, .3, 2, 0, () => { osc(210, .07, .5, { f2: 130 }); hiss(.03, .16, { f: 900 }); });

/* ---------- fighting ---------- */
[620, 760, 480].forEach((f, k) => def('swing' + k, MID - 1, .5, 2, 0, () => { hiss(k === 2 ? .26 : .16, .5, { f: f * rnd(.94, 1.06), f2: f * 3.2, q: 1.3, a: k === 2 ? .07 : .035 }); hiss(.08, .10, { f: 3600, w: .05, a: .02 }); }));
/* the other weapons, step 0 to 2 of the chain: steel, wood and rope, a cracked bell, paper, a string, a chain, water, ice */
const ARM = {
  twins: (b, k) => { for (let i = 0; i < (b ? 3 : 1); i++) { hiss(.09, .4, { w: .03 + i * .09, f: 1400 + i * 300, f2: 4200, q: 1.6, a: .02 }); osc(2600 + k * 220 + i * 200, .13, .04, { w: .05 + i * .09 }); } },
  harpoon: b => { hiss(b ? .20 : .12, .5, { w: b ? .10 : .03, f: 420, f2: 2400, q: 1.8, a: .03 }); osc(170, .10, .3, { w: b ? .12 : .05, f2: 100 }); if (b) for (let i = 0; i < 4; i++) hiss(.03, .14, { w: .30 + i * .045, f: 900 + i * 120, q: 3 }); },
  hammer: b => { hiss(b ? .34 : .26, .4, { f: 260, f2: 900, q: 1.1, a: b ? .16 : .10 }); const w = b ? .35 : .24; for (const [f, d, v] of [[196, 1.3, .3], [311, 1.0, .18], [523, .6, .10], [831, .35, .05]]) osc(f * (b ? .84 : 1), d, v * (b ? 1.3 : .8), { w }); if (b) { osc(120, .4, .7, { w, f2: 50 }); hiss(.3, .4, { w, type: 'lowpass', f: 1200, f2: 180 }); } },
  fan: b => { hiss(b ? .55 : .24, .5, { f: 340, f2: b ? 1500 : 1000, q: .8, a: b ? .20 : .07, w: b ? .10 : 0 }); hiss(.05, .2, { f: 2800, w: b ? .20 : .06 }); if (b) hiss(.8, .18, { w: .25, f: 700, f2: 300, q: 1.2, a: .2 }); },
  bow: b => { const w = b ? .24 : .15; osc(190, .06, .07, { type: 'triangle', f2: 260, a: .04 }); osc(b ? 247 : 294, .22, .3, { w, type: 'triangle', f2: 150, sl: .05 }); hiss(.16, .3, { w: w + .01, f: 1700, f2: 4400, q: 1.4, a: .01 }); hiss(.25, .10, { w: w + .04, f: 2200, a: .04 }); },
  flail: b => { for (const w of b ? [.04, .30] : [0]) { hiss(.28, .4, { w, f: 340, f2: 1500, q: 1.1, a: .10 }); for (let i = 0; i < 5; i++) osc(rnd(1500, 2500), .05, .035, { w: w + i * .035 }); } if (b) osc(150, .3, .35, { w: .46, f2: 70 }); },
  scythe: b => { hiss(b ? .42 : .26, .5, { f: 520, f2: 2300, q: 1.0, a: b ? .13 : .07 }); hiss(b ? .6 : .3, .15, { w: .10, f: 1400, f2: 480, q: .7, a: .06 }); osc(1480, .3, .035, { w: .08 }); if (b) for (let i = 0; i < 5; i++) osc(rnd(500, 1200), .05, .05, { w: .22 + rnd(0, .28), f2: rnd(900, 1900) }); },
  chime: (b, k) => { const w = b ? .20 : .09, f = [1175, 1319, 1568][k]; hiss(.10, .12, { f: 1200, f2: 3400, a: .02 }); osc(f, b ? 1.5 : 1, .2, { w }); osc(f * 2.76, .5, .045, { w }); osc(f * 1.5, b ? 1.2 : .7, .07, { w: w + .03 }); if (b) for (let i = 0; i < 6; i++) hiss(.012, .12, { w: w + .03 + i * .035, f: rnd(2600, 4800), q: 3 }); },
};
for (const id in ARM) for (let k = 0; k < 3; k++) def(`arm_${id}${k}`, MID + (k === 2 ? 1.5 : 0), 2, 1, id === 'chime' || id === 'hammer' ? 2 : 0, () => ARM[id](k === 2, k));
/* a blow has two halves: what it lands on, and what it was struck with */
const HURT = { flesh: [150, 2300], bone: [230, 2900], stone: [118, 1700], ghost: [300, 1200], shell: [260, 3200], jelly: [120, 800], paper: [340, 2500], clay: [205, 2300], bell: [165, 2100] };
for (const [k, [f, h]] of Object.entries(HURT)) for (const [n, w] of [['', .5], ['2', 1]]) def('blow_' + k + n, w > .5 ? BLOW + 1.5 : BLOW - 1, .6, 2, k === 'ghost' ? 2 : 0, () => {
  osc(f, .10 + w * .07, .6, { f2: f * .38, sl: .07 }); osc(f * 2.2, .05, .2, { type: 'triangle', f2: f }); hiss(.045, .40, { type: 'lowpass', f: h }); hiss(.018, .22, { f: 3000, q: .6 });
  if (k === 'bone') for (let i = 0; i < 2 + w * 2; i++) osc(rnd(700, 1300), .03, .16, { w: .02 + i * .028 }); if (k === 'stone') { hiss(.03, .4, { f: 1900, q: 1.2 }); for (let i = 0; i < 4; i++) hiss(.014, .14, { f: rnd(1100, 2400), q: 3, w: rnd(.05, .22) }); } if (k === 'ghost') { osc(520, .3, .2, { f2: 260, a: .02 }); hiss(.3, .16, { f: 1400, f2: 500, a: .03 }); } if (k === 'shell') osc(840, .10, .24, { f2: 790 }); if (k === 'jelly') { osc(300, .16, .3, { f2: 130, w: .02 }); osc(210, .12, .2, { f2: 420, w: .06 }); }
  if (k === 'paper') { hiss(.16, .34, { f: 1500, f2: 700, q: .8, w: .01 }); osc(410, .05, .16, { f2: 330, w: .03 }); } if (k === 'clay') { osc(620, .12, .26, { f2: 600 }); osc(1130, .06, .10, { w: .01 }); osc(560, .05, .12, { w: .07 }); } if (k === 'bell') { osc(392, .55, .30); osc(784 * 1.19, .34, .11); osc(196, .5, .2); }
});
const EDGE = { staff: () => { osc(310, .05, .4, { f2: 270 }); }, twins: () => { osc(2350, .10, .10); hiss(.05, .3, { f: 3200, q: 1.2 }); }, harpoon: () => { hiss(.05, .3, { f: 1300 }); osc(420, .06, .24, { f2: 240 }); }, hammer: () => { osc(208, .5, .4); osc(330, .35, .2); osc(556, .2, .1); }, fan: () => { hiss(.06, .4, { f: 1900, q: .6 }); }, bow: () => { hiss(.03, .4, { f: 2400 }); osc(640, .05, .2, { f2: 480 }); }, flail: () => { for (let i = 0; i < 3; i++) osc(rnd(1300, 2200), .05, .12, { w: i * .02 }); }, scythe: () => { hiss(.10, .3, { f: 2600, f2: 1200 }); osc(1480, .12, .06); }, chime: () => { osc(1175, .4, .2); osc(3240, .15, .05); } };
for (const k in EDGE) def('edge_' + k, MID - 3, .8, 1, 0, EDGE[k]); def('crit', MID - 2, .8, 1, 1, () => { osc(1760, .35, .2); osc(2637, .3, .13, { w: .02 }); osc(880, .2, .1); hiss(.10, .16, { f: 4200, q: .6 }); });
def('parry', BLOW, .8, 2, 1, () => { osc(1320, .4, .24); osc(1987, .35, .18); osc(660, .12, .2); hiss(.05, .4, { f: 3200, q: .7 }); thud(.4, 180); });
def('dash', MID, .4, 2, 0, () => { hiss(.20, .4, { f: 900, f2: 320, q: .9, a: .02 }); hiss(.10, .10, { f: 3200, a: .02 }); });
def('dodge', MID, 1, 1, 2, () => { osc(880, .5, .16, { f2: 1760, sl: .12 }); osc(1319, .6, .12, { w: .06 }); hiss(.3, .10, { f: 2600, f2: 4600, a: .1 }); });
def('hurt', BLOW, .6, 2, 0, () => { thud(.7, 125); osc(233, .22, .24, { type: 'triangle', f2: 150, lp: 900 }); hiss(.09, .26, { f: 700 }); });
def('bolt', MID, .7, 1, 1, () => { hiss(.26, .4, { f: 500, f2: 2600, q: 1.2, a: .03 }); osc(330, .22, .2, { type: 'triangle', f2: 700 }); hiss(.35, .12, { brown: 1, f: 300, w: .03 }); });
def('burst', BLOW + 1, .9, 2, 1, () => { osc(140, .26, .7, { f2: 52 }); hiss(.24, .5, { type: 'lowpass', f: 2800, f2: 460 }); hiss(.4, .08, { f: 3600, w: .03 }); });
def('wheel', MID, .9, 1, 0, () => { for (const w of [0, .22]) hiss(.24, .4, { w, f: 380, f2: 1900, q: 1.1, a: .08 }); osc(196, .5, .14, { type: 'triangle', f2: 392 }); });
def('well', MID, 2, 1, 2, () => { up(['D5', 'A5', 'E6'], .09, .16, { d: 1.2 }); hiss(.9, .08, { f: 1200, f2: 3400, a: .3 }); osc(147, 1.1, .2, { a: .1 }); });
def('charge', MID, 1.3, 1, 1, () => { osc(220, .7, .2, { type: 'triangle', f2: 880, a: .3 }); hiss(.7, .16, { f: 600, f2: 3800, a: .5 }); });
def('star', BIG, 2, 1, 2, () => { osc(120, .8, .8, { f2: 40, sl: .4 }); osc(230, .3, .3, { f2: 90 }); hiss(.6, .5, { type: 'lowpass', f: 3600, f2: 200 }); up(['A5', 'E6', 'A6'], .05, .08, { d: 1.1, w: .08 }); });
def('slam', BIG - .5, 1, 2, 1, () => { osc(124, .45, .8, { f2: 44 }); osc(240, .12, .3, { f2: 110 }); hiss(.32, .45, { type: 'lowpass', f: 1400, f2: 180 }); for (let i = 0; i < 4; i++) hiss(.03, .14, { w: rnd(.08, .4), f: rnd(700, 1800), q: 3 }); });
def('claw', MID, .5, 2, 0, () => { hiss(.13, .4, { f: 850, f2: 2400, q: 1.8, a: .03 }); osc(160, .16, .2, { type: 'sawtooth', lp: 700, f2: 90 }); }); def('spit', MID, .5, 1, 0, () => { hiss(.18, .3, { f: 900, f2: 350, a: .02 }); osc(520, .2, .16, { type: 'triangle', f2: 180 }); });
def('groan', MID - 2, 1.3, 3, 2, () => { const f = rnd(94, 118); osc(f, .7, .3, { type: 'sawtooth', f2: f * .72, lp: 620, lp2: 260, a: .16, vib: 9, vibD: .05, q: 4 }); hiss(.6, .05, { f: 500, a: .2 }); });
def('fall', MID, 1.2, 2, 1, () => { osc(130, .4, .3, { type: 'sawtooth', f2: 54, lp: 700, lp2: 160 }); hiss(.35, .3, { brown: 1, type: 'lowpass', f: 1200, f2: 200, w: .05 }); osc(660, .5, .08, { w: .12, f2: 1320, a: .08 }); });
def('ready', UI, .5, 1, 0, () => { osc(1175, .16, .2); osc(1760, .22, .15, { w: .05 }); }); def('no', SOFT - 2, .4, 1, 0, () => { osc(208, .09, .4, { type: 'triangle' }); osc(175, .12, .4, { w: .08, type: 'triangle' }); });
def('level', BLOW, 2.4, 1, 2, () => { up(['D5', 'F#5', 'A5', 'D6', 'F#6'], .085, .24, { d: 1.0 }); osc(124, .36, .5, { f2: 66, sl: .1 }); osc(147, 1.2, .22, { a: .05 }); hiss(1.1, .04, { f: 4600, a: .4 }); });

/* ---------- gathering and trade ---------- */
def('get', SOFT + 1, .7, 1, 1, () => { osc(784, .16, .3); osc(1175, .28, .26, { w: .06 }); osc(2344, .05, .05); });
[1, 2, 4].forEach((n, j) => def('coin' + j, MID - 2 + j, .9, 2, 0, () => { for (let i = 0; i < 2 + n; i++) { const f = rnd(2000, 2700); osc(f, .12, .14, { w: i * rnd(.045, .06) }); osc(f * 1.51, .08, .08, { w: i * .055 }); osc(f * .5, .03, .06, { w: i * .055 }); } osc(1319, .3, .14, { w: .05 * n + .05 }); }));
def('chop', BLOW, .4, 3, 0, () => { osc(225 * rnd(.92, 1.08), .08, .6, { f2: 110 }); osc(470, .04, .24); hiss(.03, .55, { f: 1600, q: 1.1 }); hiss(.09, .14, { w: .04, f: 2700 }); });
def('timber', BLOW, 1.6, 1, 1, () => { for (let i = 0; i < 6; i++) hiss(.03, .2 + i * .04, { f: rnd(700, 1500), q: 2, w: i * .09 + rnd(0, .03) }); hiss(.5, .2, { f: 1800, f2: 900, w: .4, a: .3 }); osc(130, .3, .7, { w: .9, f2: 60 }); hiss(.4, .4, { w: .9, type: 'lowpass', f: 1500, f2: 300 }); });
def('mine', BLOW, .6, 3, 1, () => { osc(1380 * rnd(.95, 1.05), .16, .22); osc(2110, .1, .13); hiss(.03, .5, { f: 2600, q: .6 }); thud(.4, 170); for (let i = 0; i < 3; i++) hiss(.02, .12, { w: rnd(.06, .25), f: rnd(1200, 2400), q: 4 }); });
def('pick', SOFT, .4, 3, 0, () => { hiss(.09, .24, { f: 2400, q: .6, a: .02 }); osc(300, .05, .3, { f2: 520, w: .05 }); }); def('dig', MID - 1, .6, 3, 0, () => { hiss(.14, .4, { f: 700, f2: 1500, q: .9, a: .02 }); hiss(.12, .3, { w: .13, brown: 1, f: 500 }); thud(.3, 130); });
def('splash', MID - 1, .8, 3, 0, () => { hiss(.30, .5, { f: 1300, f2: 420, q: .7 }); for (let i = 0; i < 6; i++) osc(rnd(500, 1300), .05, .10, { w: rnd(.05, .4), f2: rnd(900, 2000) }); });
def('cast', SOFT, .7, 2, 0, () => { hiss(.22, .3, { f: 700, f2: 2600, q: 1.2, a: .08 }); for (let i = 0; i < 6; i++) hiss(.008, .10, { f: 2200, q: 3, w: .18 + i * .035 }); }); def('reel', SOFT - 2, .6, 2, 0, () => { for (let i = 0; i < 9; i++) hiss(.008, .3, { f: 2000 + i * 60, q: 3, w: i * .05 }); }); def('bite', MID, .6, 1, 0, () => { osc(1175, .09, .3); osc(1568, .16, .3, { w: .1 }); hiss(.12, .2, { f: 900 }); });
def('shrine', BLOW, 3.6, 1, 2, () => { up(['D4', 'A4', 'D5', 'F#5', 'A5', 'D6'], .14, .2, { d: 1.9 }); osc(110, 2.4, .24, { a: .1 }); osc(147, 2.4, .16, { a: .1 }); hiss(2, .03, { f: 4600, a: .8 }); });
def('stairs', MID, 2.4, 1, 2, () => { for (let i = 0; i < 5; i++) { osc(160 - i * 9, .08, .5, { w: i * .13, f2: 90 }); hiss(.03, .3, { w: i * .13, f: 1100 - i * 120 }); } osc(110, 1.5, .24, { w: .5, a: .3 }); osc(165, 1.2, .08, { w: .6, a: .4 }); });
def('chest', MID + 1, 1.8, 1, 1, () => { osc(180, .35, .2, { type: 'sawtooth', f2: 260, lp: 700, q: 5 }); thud(.5, 140); up(['A4', 'D5', 'F#5', 'A5'], .08, .24, { d: .9, w: .28 }); });
['D4', 'E4', 'F#4', 'A4', 'B4', 'D5', 'E5', 'F#5', 'A5', 'B5', 'D6'].forEach((n, i) => def('tile' + i, MID - 1, 1.1, 1, 1, () => { osc(hz(n), .7, .4); osc(hz(n) * 2.76, .12, .06); thud(.16, 200); }));
def('wrong', MID - 1, .7, 1, 0, () => { osc(165, .4, .4, { type: 'triangle', f2: 110 }); hiss(.15, .16, { f: 400 }); }); def('flame', MID, 1, 2, 1, () => { hiss(.7, .5, { brown: 1, type: 'lowpass', f: 1800, f2: 400, a: .06 }); hiss(.5, .16, { f: 2200, a: .08 }); });
def('hammering', MID, .5, 3, 0, () => { osc(330 * rnd(.95, 1.05), .07, .5, { f2: 300 }); osc(1240, .04, .2); hiss(.02, .3, { f: 1800 }); }); def('sawing', SOFT, .6, 2, 0, () => { hiss(.22, .4, { f: 1300, q: 1.4, a: .08 }); hiss(.20, .3, { f: 950, q: 1.4, a: .08, w: .27 }); });

/* ---------- the kitchen ---------- */
def('clink', SOFT - 2, .4, 3, 0, () => { const f = rnd(1900, 2600); osc(f, .14, .3); osc(f * 1.62, .08, .16); osc(f * .5, .02, .1); }); def('sizzle', SOFT, 1.1, 3, 0, () => { hiss(.7, .3, { f: 3100, q: .4, a: .02 }); for (let i = 0; i < 9; i++) hiss(.010, .5, { w: rnd(0, .7), f: rnd(2000, 4600), q: 2 }); });
def('pat', SOFT, .3, 3, 0, () => { osc(190, .07, .6, { f2: 110 }); hiss(.04, .24, { f: 600 }); }); def('plate', SOFT, .5, 3, 0, () => { osc(1560 * rnd(.95, 1.05), .22, .3); osc(2480, .16, .16); osc(780, .03, .2); hiss(.015, .3, { f: 2400 }); });
def('whistle', SOFT - 1, 1.3, 1, 0, () => { osc(1080, .9, .2, { f2: 1400, a: .2, vib: 7, vibD: .012 }); hiss(.9, .10, { f: 2600, a: .2 }); }); def('pour', SOFT, 1, 2, 0, () => { for (let i = 0; i < 12; i++) osc(400 + i * 45 + rnd(0, 110), .06, .16, { w: i * .055, f2: 640 + i * 70 }); hiss(.7, .12, { f: 1300, a: .05 }); });
def('doorbell', MID - 1, 1.6, 1, 1, () => { osc(1175, .8, .3); osc(1568, 1.0, .24, { w: .13 }); osc(3240, .2, .04, { w: .13 }); hiss(.012, .10, { f: 2600 }); }); def('sad', SOFT, .8, 1, 0, () => { osc(330, .25, .3, { type: 'triangle' }); osc(262, .45, .3, { w: .18, type: 'triangle' }); });
def('knife', SOFT, .25, 4, 0, () => { osc(250 * rnd(.92, 1.08), .05, .5, { f2: 190 }); osc(620, .025, .2); hiss(.018, .34, { f: 2300, q: .8 }); hiss(.03, .10, { f: 1200, w: .012 }); }); def('crunch', SOFT, .4, 3, 0, () => { for (let i = 0; i < 4; i++) hiss(.018, .4, { f: rnd(1000, 2400), q: 1.4, w: i * .022 }); osc(200, .05, .3, { f2: 130 }); });
def('steam', SOFT - 2, 1, 2, 0, () => { hiss(.7, .3, { f: 2600, f2: 1500, q: .5, a: .10 }); }); def('bubble', SOFT - 2, .5, 4, 0, () => { for (let i = 0; i < 4; i++) { const f = rnd(210, 420); osc(f, .06, .3, { f2: f * 1.7, w: i * rnd(.05, .10), a: .008 }); } });
def('whisk', SOFT - 2, .7, 2, 0, () => { for (let i = 0; i < 5; i++) { hiss(.06, .3, { f: 1900, q: .9, w: i * .11, a: .02 }); osc(1500, .02, .05, { w: i * .11 }); } }); def('knead', SOFT, .5, 3, 0, () => { osc(160, .12, .5, { f2: 120, a: .02 }); hiss(.12, .3, { brown: 1, f: 500, a: .03 }); hiss(.05, .12, { f: 1200, w: .1, a: .02 }); });
def('fold', SOFT - 3, .4, 3, 0, () => { hiss(.09, .3, { f: 1500, q: .6, a: .03 }); osc(260, .04, .2, { f2: 200, w: .08 }); }); def('right', SOFT - 1, 1, 1, 1, () => { osc(1175, .5, .3); osc(1760, .6, .2, { w: .07 }); }); def('scorch', SOFT, .9, 2, 0, () => { hiss(.6, .4, { f: 2300, f2: 1300, q: .5, a: .03 }); for (let i = 0; i < 8; i++) hiss(.014, .5, { f: rnd(1200, 2600), q: 1.5, w: rnd(0, .5) }); });
def('serve', SOFT + 1, 1, 1, 1, () => { osc(1560, .2, .3); osc(780, .03, .2); osc(1175, .5, .2, { w: .09 }); osc(1480, .5, .16, { w: .17 }); });

/* ---------- the screen and the book ---------- three quiet ones: press, open, close. All paper and wood */
def('tick', UI, .12, 3, 0, () => { osc(520 * rnd(.96, 1.04), .022, .4, { f2: 460 }); osc(1240, .010, .12); hiss(.008, .2, { f: 2100 }); }, { few: 1 }); def('open', UI + 2, .4, 2, 0, () => { hiss(.14, .3, { f: 1300, f2: 2600, q: .5, a: .05 }); hiss(.05, .16, { f: 2300, w: .12, a: .01 }); osc(230, .05, .2, { w: .13, f2: 180 }); }, { few: 1 });
def('close', UI + 1, .4, 2, 0, () => { hiss(.10, .24, { f: 2100, f2: 1000, q: .5, a: .03 }); osc(196, .07, .5, { w: .08, f2: 130 }); hiss(.02, .16, { f: 900, w: .08 }); }, { few: 1 }); def('page', UI + 1, .4, 4, 0, () => { hiss(.16, .3, { f: rnd(1500, 1900), f2: 2900, q: .5, a: .06 }); hiss(.04, .18, { f: 2400, w: .14, a: .008 }); }, { few: 1 });
def('stamp', MID - 2, .5, 1, 0, () => { osc(185, .09, .7, { f2: 118 }); osc(420, .03, .2); hiss(.03, .3, { f: 900 }); hiss(.06, .10, { f: 1800, w: .12, a: .02 }); }); def('ink', UI + 1, .6, 2, 0, () => { for (let i = 0; i < 3; i++) hiss(.09, .3, { f: 1700 + i * 200, q: .7, w: i * .13, a: .03 }); });

/* ---------- doors ---------- */
def('door_slide', SOFT, .7, 2, 0, () => { hiss(.34, .4, { brown: 1, f: 520, q: .7, a: .10 }); hiss(.30, .08, { f: 1500, a: .1 }); osc(210, .07, .4, { w: .40, f2: 140 }); hiss(.02, .3, { w: .40, f: 1100 }); }); def('door_wood', SOFT + 1, .9, 2, 1, () => { osc(240, .34, .12, { type: 'sawtooth', f2: 320, lp: 900, q: 4, a: .08, vib: 19, vibD: .05 }); osc(150, .12, .6, { w: .42, f2: 95 }); osc(390, .04, .2, { w: .42 }); hiss(.03, .3, { w: .42, f: 900 }); });
def('door_gate', MID, 1.3, 1, 1, () => { osc(170, .7, .16, { type: 'sawtooth', f2: 215, lp: 700, q: 5, a: .2, vib: 13, vibD: .05 }); osc(125, .2, .7, { w: .78, f2: 70 }); osc(300, .08, .3, { w: .78 }); hiss(.05, .3, { w: .78, f: 700 }); }); def('noren', UI + 1, .5, 2, 0, () => { hiss(.18, .3, { f: 900, f2: 1700, q: .5, a: .06 }); hiss(.12, .2, { f: 700, w: .15, a: .04 }); });

/* ---------- eggs and companions ---------- */
def('tap', SOFT, .2, 3, 0, () => { osc(700 * rnd(.95, 1.05), .05, .5, { f2: 520 }); hiss(.012, .4, { f: 2300 }); }); def('crack', MID - 1, .4, 2, 0, () => { for (let i = 0; i < 4; i++) hiss(.012, .8, { w: i * rnd(.02, .05), f: rnd(1500, 3400), q: 1.4 }); osc(340, .06, .5, { f2: 180 }); });
def('hatch', MID + 1, 2.2, 1, 2, () => { for (let i = 0; i < 4; i++) hiss(.012, .5, { w: i * .035, f: rnd(1500, 3400), q: 1.4 }); up(['A4', 'D5', 'F#5', 'A5', 'B5', 'D6'], .075, .22, { d: 1.1, w: .15 }); hiss(.9, .05, { f: 4600, a: .3, w: .1 }); }); def('eggwarm', SOFT - 2, 1.4, 1, 1, () => { osc(392, 1, .2, { a: .2, vib: 5, vibD: .01 }); osc(587, .9, .12, { a: .25, w: .1 }); });
def('pet1', SOFT, .5, 2, 0, () => { osc(520, .09, .3, { f2: 754, a: .012 }); osc(702, .13, .3, { w: .11, f2: 980, a: .012 }); osc(1040, .08, .07, { w: .11 }); }); def('pet0', SOFT, .5, 2, 0, () => osc(520, .2, .3, { f2: 650, sl: .1, a: .03, vib: 14, vibD: .03 }));

/* ---------- dogs ---------- a bark is a short push of breath through a throat: a pitch that jumps up and falls, two or three resonances, a rough edge. Three sizes */
const throat = (f0, form, len, rough) => c => {
  const n = c.createOscillator(), g = c.createGain(), out = c.createGain(), t = .004; n.type = 'sawtooth'; n.frequency.setValueAtTime(f0 * .8, t); n.frequency.exponentialRampToValueAtTime(f0 * 1.7, t + len * .28); n.frequency.exponentialRampToValueAtTime(f0 * .85, t + len); g.gain.setValueAtTime(0, 0); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(1, t + len * .10); g.gain.setTargetAtTime(0, t + len * .35, len * .22);
  hiss(len * .5, .5 * rough, { f: form * 1.5, q: .8, a: len * .06 }); for (const [k, q, v] of [[1, 5, 1], [2.2, 7, .6], [3.6, 8, .22]]) { const b = c.createBiquadFilter(); b.type = 'bandpass'; b.frequency.setValueAtTime(form * k * .85, t); b.frequency.linearRampToValueAtTime(form * k * 1.15, t + len * .3); b.frequency.linearRampToValueAtTime(form * k * .8, t + len); b.Q.value = q; const h = c.createGain(); h.gain.value = v; g.connect(b).connect(h).connect(out); } n.connect(g); out.connect(c.destination); n.start(t); n.stop(t + len * 2.4);
};
[[150, 460, .20, .9], [205, 600, .17, .8], [330, 900, .12, .6]].forEach((a, i) => { def('woof' + i, MID + 1 - i, .6, 2, 1, (k, c) => throat(...a)(c)); def('boof' + i, SOFT, .5, 1, 0, (k, c) => throat(a[0] * .8, a[1] * .7, a[2] * .8, .9)(c)); });
def('whine', SOFT - 2, .8, 2, 0, () => { osc(640, .42, .3, { f2: 845, sl: .26, a: .09, vib: 8, vibD: .02 }); osc(1280, .35, .05, { f2: 1690, sl: .26, a: .09 }); }); def('glad', SOFT - 2, .6, 2, 0, () => { osc(320, .34, .3, { f2: 269, type: 'triangle', lp: 1100, a: .06, vib: 11, vibD: .03 }); hiss(.3, .12, { f: 500, a: .06 }); });
def('pant', SOFT - 3, .9, 2, 0, () => { for (let i = 0; i < 4; i++) hiss(.12, i % 2 ? .2 : .3, { w: i * .17, f: i % 2 ? 1500 : 1050, q: 1.1, a: .04 }); }); def('sniff', SOFT - 3, .5, 2, 0, () => { for (let i = 0; i < 3; i++) hiss(.07, .3, { w: i * .13, f: 2100, q: 1.3, a: .02 }); }); def('huff', SOFT - 2, .8, 2, 0, () => hiss(.5, .4, { f: 620, f2: 380, q: .8, a: .12 }));
def('growl', SOFT, 1.2, 2, 0, () => { osc(98, .8, .5, { type: 'sawtooth', lp: 520, vib: 23, vibD: .12, a: .2 }); hiss(.7, .06, { f: 500, a: .2 }); }); def('munch', SOFT - 2, .8, 2, 0, () => { for (let i = 0; i < 4; i++) { hiss(.05, .3, { w: i * .16, f: rnd(700, 1500), q: 1.2 }); osc(190, .05, .2, { w: i * .16, f2: 130 }); } });
def('claws', STEP - 3, .12, 4, 0, () => { for (let i = 0; i < 2; i++) hiss(.009, .5, { w: i * .028, f: rnd(2300, 3300), q: 2 }); }); def('flap', SOFT, .8, 2, 0, () => { for (let i = 0; i < 11; i++) hiss(.03, .5 * Math.sin((i + 1) / 12 * 3.14), { w: i * .052, f: 800, q: 1, a: .008 }); });

/* ---------- the lamplighter's things ---------- a pole set down on stone, a wick catching, a knock from under the floor */
def('pole', SOFT, .4, 2, 1, () => { osc(210, .10, .5, { f2: 140 }); osc(1320, .12, .06, { w: .01 }); hiss(.02, .24, { f: 1500 }); }); def('wick', SOFT, 1.8, 1, 1, () => { hiss(.09, .3, { f: 2800, q: .6, a: .01 }); hiss(.45, .3, { brown: 1, type: 'lowpass', f: 1500, f2: 500, a: .05, w: .06 }); osc(587, 1.2, .16, { w: .12, a: .05 }); osc(880, 1.0, .10, { w: .2, a: .05 }); });
def('snuff', SOFT, 1, 1, 1, () => { hiss(.35, .3, { f: 1900, f2: 500, a: .02 }); osc(294, .5, .14, { f2: 247, type: 'triangle', a: .03 }); }); def('under', MID, .7, 2, 2, () => { osc(104, .24, .7, { f2: 62 }); osc(196, .08, .2, { f2: 140 }); hiss(.05, .2, { type: 'lowpass', f: 420 }); });
def('drop', SOFT - 2, .6, 3, 2, () => { osc(700, .10, .3, { f2: 1250 }); osc(430, .16, .2, { w: .12, f2: 760 }); }); def('sigh', SOFT - 2, 2, 2, 2, () => hiss(1.3, .4, { f: 900, f2: 420, q: 1.1, a: .45 })); def('lamp', SOFT - 1, 1.2, 1, 1, () => { hiss(.05, .2, { f: 2300, a: .01 }); osc(784, .8, .2, { w: .05, a: .03 }); osc(1175, .7, .10, { w: .09, a: .04 }); });
def('spirit', SOFT - 1, 2, 3, 2, () => { const f = rnd(420, 560); osc(f, .9, .3, { f2: f * 1.33, sl: .6, a: .25, vib: 5.5, vibD: .02 }); osc(f * 2, .7, .06, { f2: f * 2.66, sl: .6, a: .3 }); hiss(.9, .06, { f: 1600, a: .3, q: 1.4 }); });

/* ---------- large things ---------- */
def('thunder', BIG, 4.5, 2, 1, () => { hiss(.25, .5, { type: 'lowpass', f: 2200, f2: 300 }); for (const [w, d, f] of [[.05, .9, 500], [.5, 1.3, 340], [1.3, 2, 260]]) hiss(d, .9, { w, brown: 1, type: 'lowpass', f, f2: 120, a: .10 }); osc(90, 1.4, .3, { w: .1, f2: 48, a: .1 }); }, { max: .75 });
def('bell', BLOW, 6, 1, 1, () => [[98, 4.4, .20], [196.5, 5, .4], [294, 4, .26], [441, 2.6, .18], [590, 1.6, .11], [885, .8, .05]].forEach(([f, d, v]) => osc(f, d, v))); def('drum0', BLOW, 1, 2, 1, () => { osc(118, .42, .9, { f2: 62, sl: .1 }); osc(196, .16, .36, { f2: 130, sl: .08 }); osc(300, .06, .15); hiss(.04, .35, { type: 'lowpass', f: 1500 }); }); def('drum1', BLOW - 1, .5, 2, 1, () => { osc(230, .14, .8, { f2: 150 }); osc(520, .04, .25); hiss(.03, .35, { f: 1500 }); });
def('chime', MID - 1, 2.4, 1, 2, () => up(['D5', 'A5', 'B5', 'F#6'], .11, .24, { d: 1.6 })); def('whale', MID, 7.5, 1, 2, () => { osc(110, 3.4, .5, { f2: 165, sl: 2.2, a: .8 }); osc(220, 3, .16, { f2: 330, sl: 2.2, a: 1 }); osc(185, 3.2, .4, { w: 3.6, f2: 104, sl: 2.4, a: .7 }); });
const SC = ['D5', 'E5', 'F#5', 'A5', 'B5', 'D6', 'E6', 'F#6', 'A6', 'B6']; SC.forEach((n, i) => def('note' + i, MID - 1, 2.2, 1, 2, () => { osc(hz(n), 1.8, .3); osc(hz(n) * 2.76, .4, .05); }));
def('firework', MID, 1.8, 3, 1, () => { osc(130, .24, .7, { f2: 60 }); hiss(.18, .4, { type: 'lowpass', f: 1500, f2: 300 }); for (let i = 0; i < 14; i++) hiss(.012, .12, { f: rnd(1800, 3600), q: 2, w: .25 + rnd(0, .9) }); });

/* ================= the names the rest of the game calls ================= */
const at = (k, o = {}) => (v = 1) => play(k, { ...o, v: typeof v === 'number' ? v : 1 }), ground = g => GROUND[g] ? g : 'stone', deep = s => Math.pow(1 / (s || 1), .55); let lastStep = 0;
/* what each kind of foe is made of, for the sound of hitting it */
const STUFF = { walker: 'bone', runner: 'bone', crawler: 'shell', wisp: 'ghost', brute: 'stone', puff: 'jelly', warden: 'shell', king: 'bone', enju: 'flesh', brolly: 'paper', clodkin: 'jelly', briarball: 'flesh', simmerling: 'clay', sourwick: 'paper', wardmoth: 'paper', grumbell: 'bell' };
export const sfx = {
  /* fighting. k: step of the chain */
  swing: (k = 0) => play('swing' + (k % 3 || 0)), arm: (id, k = 0) => play(`arm_${id}${k}`),
  /* w: how hard, 0 to 1. arm: the weapon, what: the foe's kind or what it is made of (flesh, bone, stone, ghost, shell, jelly) */
  hit: (w = .6, crit, arm, what) => { const m = STUFF[what] || (HURT[what] ? what : 'flesh'); play('blow_' + m + (w > .75 ? '2' : ''), { v: .55 + w * .45 }); if (arm) play('edge_' + (EDGE[arm] ? arm : 'staff')); if (crit) play('crit', { w: .02 }); },
  claw: (s = 1) => play('claw', { rate: deep(s) }), groan: (s = 1) => play('groan', { rate: deep(s) * rnd(.92, 1.08) }), fall: (s = 1) => play('fall', { rate: deep(s) }), star: () => { play('star'); bow(1.6); }, level: () => { play('level'); bow(2.2); },
  /* on foot. g: stone grass wood sand snow water cave soil. v: 0.4 a slow walk, 1 a run */
  step: (g = 'stone', v = 1) => { play('step_' + ground(g), { v: Math.min(1.2, .35 + v * .65), rate: .93 + v * .08, pan: (lastStep ^= 1) ? .10 : -.10 }); if (v > .8 && lastStep) play('cloth', { v: .3 }); },
  jump: (g = 'grass', v = 1) => { play('jump_' + ground(g), { v }); play('cloth', { w: .03 }); },
  /* weight: 0 a hop, 1 a fall from a wall, above 1.2 it hurts */
  land: (g = 'grass', weight = .5) => { const w = clampv(weight, 0, 2); play('land_' + ground(g), { v: .35 + Math.min(1, w) * .65, rate: 1.12 - Math.min(1, w) * .18 }); if (w > .9) play('land_heavy', { v: .5 + (w - .9) * .5 }); play('cloth', { w: .02 }); },
  slide: (g = 'grass', v = 1) => play('slide', { v, rate: g === 'snow' ? 1.2 : g === 'sand' ? .9 : 1 }), rustle: at('rustle'), cloth: at('cloth'), swim: at('swim'), wade: (v = 1) => play('step_water', { v: v * 1.6, rate: .85 }), plunge: at('plunge'),
  /* loose things. kind: pumpkin barrel bucket ball fruit crate snowball pot log stone. v: how hard, 0 to 1 */
  kick: (kind = 'ball', v = 1) => { play('kick', { v }); play('hit_' + (THING[kind] ? kind : 'ball'), { v: v * .8, w: .012 }); }, bump: (kind = 'crate', v = 1) => { if (v > .04) play('hit_' + (THING[kind] ? kind : 'crate'), { v: Math.min(1, .15 + v * .85), rate: 1.08 - Math.min(1, v) * .1 }); }, toss: at('throw'), grab: at('grab'), put: at('put'),
  /* trade. n: how many coins, if you know */
  coin: (n = 20) => play('coin' + (n < 12 ? 0 : n < 90 ? 1 : 2)), shrine: () => { play('shrine'); bow(2.6); }, tile: (i = 0) => play('tile' + clampv(i | 0, 0, 10)), stairs: () => { play('stairs'); bow(1.6); },
  hatch: () => { play('hatch'); bow(2); },
  /* the kitchen. sizzle: v how loud. done: 0 raw, 1 just right, more is burning */
  sizzle: (v = 1, done = .5) => { play(done > 1.35 ? 'scorch' : 'sizzle', { v: Math.min(1.2, v), rate: .82 + Math.min(1.2, done) * .32 }); },
  door: (kind = 'slide') => play('door_' + ({ slide: 'slide', wood: 'wood', gate: 'gate' }[kind] || 'slide')),
  /* v: how high and how long this kind of creature sounds. mood: happy or asking */
  pet: (v = 1, mood = 1) => play(mood ? 'pet1' : 'pet0', { rate: clampv(v || 1, .45, 2.2) }),
  /* dogs. v: how high the voice is (0.8 a big one, 1.4 a small one) */
  bark: (v = 1, soft = 0) => play((soft ? 'boof' : 'woof') + (v > 1.2 ? 2 : v < .9 ? 0 : 1), { rate: clampv(v > 1.2 ? v / 1.4 : v < .9 ? v / .8 : v, .7, 1.4) }), whine: (v = 1, glad = 0) => play(glad ? 'glad' : 'whine', { rate: clampv(v, .6, 1.8) }), growl: (v = 1) => play('growl', { rate: clampv(v, .7, 1.5) }), pant: (v = 1) => play('pant', { rate: clampv(v, .8, 1.4) }), sniff: (v = 1) => play('sniff', { rate: clampv(v, .8, 1.4) }), claws: (v = 1) => play('claws', { rate: v > 1.2 ? 1.2 : 1 }), flap: (v = 1) => play('flap', { rate: clampv(v, .8, 1.3) }),
};
/* everything else is one sound with one name, called with how loud (1 if left out) */
for (const k of ['parry', 'dash', 'dodge', 'hurt', 'bolt', 'burst', 'wheel', 'well', 'charge', 'slam', 'spit', 'ready', 'no', 'get', 'chop', 'timber', 'mine', 'pick', 'splash', 'cast', 'reel', 'bite', 'dig', 'chest', 'wrong', 'flame', 'hammering', 'sawing', 'clink', 'pat', 'plate', 'whistle', 'pour', 'doorbell', 'sad', 'knife', 'crunch', 'steam', 'bubble', 'whisk', 'knead', 'fold', 'right', 'scorch', 'serve', 'tick', 'open', 'close', 'page', 'stamp', 'ink', 'noren', 'tap', 'crack', 'eggwarm', 'huff', 'munch', 'pole', 'wick', 'snuff', 'under', 'drop', 'sigh', 'lamp', 'spirit', 'firework']) sfx[k] = at(k);
export const thunder = (delay = 1) => { play('thunder', { w: delay }); }, bell = () => { play('bell'); bow(3.5); }, drum = (hi = 0) => play(hi ? 'drum1' : 'drum0'), chime = () => play('chime'), note = k => play('note' + ((k % SC.length + SC.length) % SC.length)), hum = () => play('whale');
/* ready before anything else: what the first minute needs */
export const FIRST = ['tick', 'open', 'close', 'step_grass', 'step_stone', 'step_wood', 'cloth', 'get', 'coin1', 'jump_grass', 'land_grass', 'chop', 'pick', 'door_slide', 'woof0', 'woof2', 'page'];

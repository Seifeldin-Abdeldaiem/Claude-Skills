/* The mornings after. Three travellers come to the island, one at a time, and can be met. Then a night passes, and in the morning the bell is ringing.
   Everybody comes down to the square and talks about it, and what you say there is remembered. (Spoilers below.)
   Progress is each player's own; the bell is heard by friends who have come as far. Everything here ends when Nettle's story does. */
import * as THREE from 'three';
import { figure } from './chars.js';
import { surf } from './gfx.js';
import { MB, C, L as LAY } from './mb.js';
import { FOLK } from './folk.js';
import { festOf } from './fest.js';
import { hyp } from './mb.js';

/* the open side of the great tree. Everybody has a place: an angle from the tree's side, and how far out. You stand facing the tree */
const SQUARE = [0, -2.7], ME = [0, -5.1], RING = { toku: [0, 2.9], tome: [.52, 2.9], ibo: [-.52, 2.9], haru: [1.05, 2.9], nori: [-1.05, 2.9], enju: [-1.62, 3], mika: [1.50, 3], sumi: [.80, 4.2], ren: [-.80, 4.2], kaji: [-1.36, 4.3], shio: [1.36, 4.3], yuzu: [-2.1, 2.7], ona: [.26, 2.2], nettle: [2.2, 3.3], aoi: [2.0, 5.2] };
const FROM = 1.1, TO = 8.2, LATE = 4.8;
export const mendMourn = S => { const m = S.mourn && typeof S.mourn === 'object' && !Array.isArray(S.mourn) ? S.mourn : {}, arr = v => Array.isArray(v) ? v : [], n = (v, a, b) => Math.max(a, Math.min(b, +v | 0)); S.mourn = { k: n(m.k, 0, 4), on: ['visit', 'call', 'after'].includes(m.on) ? m.on : null, day: n(m.day, 0, 1e6), met: arr(m.met).filter(i => WHO.includes(i)), named: arr(m.named).filter(i => WHO.includes(i)), missed: arr(m.missed).filter(i => i >= 0 && i < 4), seen: arr(m.seen).filter(i => i >= 0 && i < 3), asked: arr(m.asked).filter(i => typeof i === 'string').slice(-60), trust: n(m.trust, -9, 9), kept: m.kept ? 1 : 0, hut: m.hut ? 1 : 0, done: +m.done || 0 }; };
const WHO = ['odo', 'pim', 'ona'];
const LOOK = {
  odo: { seed: 311, o: { kind: 'person', robe: 0x6b6f86, pat: 'stripe', sash: 0x9a5a34, coat: 0x4a4038, coatTrim: 0xb98a4a, hair: 0xe4dfd6, brow: 0xe4dfd6, style: 'thin', face: 'beard', hat: 'straw', hold: 'parasol', skin: 0xe6b996, eyes: 'happy', res: .028 }, n: 'Odo', job: 'Mender of umbrellas', s: 1.08, at: [15.4, 47.4] },
  pim: { seed: 317, o: { kind: 'person', robe: 0xf2c14a, pat: 'blossom', sash: 0xd9507a, hair: 0x6a3a22, style: 'braids', bow: 0xd9507a, freckles: true, scarf: 0xf6e8d0, lash: true, skin: 0xf0c49c, iris: 0x4a7a5a, res: .028 }, n: 'Pim', job: 'Not getting married', s: 1.02, at: [5.6, 4.6] },
  ona: { seed: 331, o: { kind: 'person', robe: 0x54707a, pat: 'plain', sash: 0xd8c8a0, coat: 0x3a4650, coatTrim: 0xd8c8a0, hair: 0x4a3a34, style: 'bun', fringe: 'side', brow: 0x4a3a34, skin: 0xe6b996, mouth: 'flat', res: .028 }, n: 'Ona', job: 'Looking for somebody', s: 1.07, at: [-4.6, .4] },
};
/* where each of them was found */
const FOUND = [[14.4, 47.2], [4.6, 3.6], [-5.6, -.6]];
const SPOTSAY = ['The moss is pressed flat in two places, side by side. Somebody sat with him', 'The quilt is folded into a perfect square. It smells of soap, and a little of almonds', 'A wet ring on the step, the size of a cup. The saucer matches nothing in the tea house'];
const LOOKAT = ['Look at the bank by the chimes', 'Look under the cherry tree', 'Look at the step'];

/* what people say about it when you ask them alone. The kind ones are sorry, the sharp ones have seen something */
const ABOUT = [
  { tome: 'I washed the cup. I always wash the cup, I did not think. ...Perhaps I ought not to have washed the cup.', haru: 'I mended his umbrella. There was nothing wrong with it. I wanted something to do with my hands.', kaji: 'I rowed past the chimes at three. There were two lights on the bank. I thought, how nice, he has company.', ren: 'The chimes did not ring all night. In that wind. As if somebody was sitting very still beside them, listening.', nori: 'He bought pins from me and overpaid. I ran after him with the change. I still have it. I keep moving it from one pocket to the other.', yuzu: 'They said it was a fire drill. There was no fire. I am little. I am not a turnip.', sumi: 'I want to put a lamp there, by the chimes. So it is not a dark place. Is that silly?', toku: 'Old hearts stop. I have said it eleven times today. It gets a little less true each time.', ibo: 'I asked what he was called, and it was so quiet that I could hear the pond. I have not liked us much today.', mika: 'He sat in my field an hour and held an umbrella over a frog. I should have gone out and said something. I had weeding.', shio: 'He is in my book. "Noon boat, one passenger, umbrellas." I wrote down the umbrellas. I did not write down him.', aoi: 'I looked for him, on the way down. Sometimes they come past me. He did not come past me. I hope that is good.' },
  { tome: 'I have counted my cups. None missing. So it was not one of mine. Now, where does a person get a cup from, if not from me?', haru: 'Side by side, toes to the wall. That is not anger. That is somebody tidying up. I do not like how much that frightens me.', kaji: 'I row facing the island now. It is the wrong way round and I keep hitting things. But I can see the lights.', ren: 'Eleven beats, and wrong, and again. I shall play it like that from now on. It is better. It was always better.', nori: 'Everybody wants a bolt for the door. I doubled the price. Then I halved it. Then I gave them away. I do not feel well.', yuzu: 'She let me hold the ribbon. She said I could give it back tomorrow. So I am holding it.', sumi: 'You are not walking home alone, are you? Say no. Say it again.', toku: 'I guard the gate. I have been facing outwards. All this time I have been facing outwards.', ibo: 'Everyone looked at Nettle, all at once, like birds. I have seen a crowd do that before, when I was young. It is never clever.', mika: 'I said it about Nettle. I was looking for somebody to be angry with, and she was nearest and she was loud.', shio: 'I saw a lantern on the lane at four. It stopped under the cherry tree a good while, and then it went home. It did not hurry.', aoi: 'She did not come past me either. Somebody said her name, I think. It makes a sort of handrail.' },
  { tome: 'It was very good tea, you know. By the smell. That is what I keep coming back to. Whoever made it took trouble.', haru: 'I have put a second bolt on the tea house. Then I sat outside it until it got light. Do not tell Tome.', kaji: 'I have been wondering who I would open the door to at four in the morning. It is a short list. Everybody on it is nice.', ren: 'Nettle sings, did you know? Badly. I heard her last night, all night. I do not see how you carry a cup up a hill while you are singing in the square.', nori: 'I said lock her up. I have been wrong about iron, and I was wrong about ferries. I would like very much not to be wrong about this.', yuzu: 'The frog sat on the step and would not move. I think the frog was guarding it.', sumi: 'I make lanterns so that people can see who is coming. And they opened the door because they could see who was coming.', toku: 'Give me something to hold. A cup is a cup. Bring me a thing I can put on a table, and I will not laugh, I swear it.', ibo: 'It does not break anything. It does not shout. It knocks, and it is polite. I think we have been looking for a monster out of good manners.', mika: 'I went and stood by Nettle for a bit. Neither of us said anything. She gave me half a biscuit.', shio: 'Eleven years I have counted lamps. I never once counted who was carrying them.', aoi: 'There is one of you who walks at night and is never frightened. I have noticed that. The living are always a little frightened.' },
];
export const RECAP = ['A mender of umbrellas was found by the glass chimes, sitting up, with an umbrella over his knees. Old hearts stop, said Toku. There was a cup.', 'A young woman was found under the cherry tree with her shoes set side by side. There was a cup. Everybody looked at Nettle.', 'Somebody knocked at the tea house at four in the morning, and left a cup on the step.', 'The bell was rung once for each of them. Nettle had written down all the names.'];
const TITLE = ['The man with the umbrellas', 'Side by side', 'A knock at four', 'One bell each'];

export function initMourning(G) {
  const { S, world, player, people, audio, sfx, sparks, toast, banner, save, hud, sky, dogs } = G, cast = G.witch.cast, N = G.witch.N, E = G.witch.E; mendMourn(S);
  const Z = S.mourn, dist = p => hyp(player.x - p[0], player.z - p[1]), snap = p => world.snap(...p) || p, met = i => Z.met.includes(i), named = i => Z.named.includes(i), once = (l, v) => { if (!l.includes(v)) l.push(v); };
  let V = null, gloom = 0, toll = 0, wait = 4, slow = 0, seen = sky.night, busy = false, things = null, thing = -1;

  /* ---- a visitor: made when they are about to be needed, and only one at a time ---- */
  function guest(id) { if (V?.id === id) return V; if (V) { V.on = false; const i = cast.ACT.indexOf(V); if (i >= 0) cast.ACT.splice(i, 1); V.c.m.removeFromParent(); V.el.remove(); V = null; } if (!id) return null; const l = LOOK[id], p = snap(l.at); V = cast.actor(id, figure({ seed: l.seed, ...l.o }), { n: '', job: l.job }, l.s); cast.ACT.push(V); Object.defineProperty(V.f, 'n', { get: () => met(id) ? l.n : 'A traveller' }); [V.x, V.z] = p; V.ry = V.face = Math.atan2(SQUARE[0] - p[0], SQUARE[1] - p[1]); return V; }
  /* what lies in the middle when people stand round: a cloth, candles, and the one thing they had with them */
  function lay(k) {
    if (thing === k) return; thing = k; if (things) { things.removeFromParent(); things.geometry.dispose(); things = null; } if (k < 0) return; const m = new MB(900 + k), P = LAY.plain;
    m.lathe(0, 0, 0, [[0, 0], [.27, .03], [.31, .24], [.33, .27], [.30, .30], [0, .30]], 14, 0x8a5c38, LAY.wood); m.lathe(0, .29, 0, [[.36, -.08], [.345, 0], [0, .022]], 18, k === 1 ? 0xf2c14a : k === 2 ? 0x54707a : 0xf0e6d2, LAY.cloth);
    const cup = (x, z) => m.lathe(x, .31, z, [[0, .01], [.030, 0], [.046, .055], [.040, .055], [.030, .02], [0, .02]], 12, 0xf4efe4, P);
    if (k === 0) { m.push(-.30, .34, .02, .25, 1, 0, -Math.PI / 2); m.lathe(0, 0, 0, [[0, 0], [.012, .02], [.052, .14], [.040, .40], [.012, .56], [.010, .66]], 10, 0x3f6f8a, LAY.cloth); m.pop(); cup(.12, .16); }
    if (k === 1) { for (const s of [-.055, .055]) m.ball(s, .345, -.02, .038, .034, .085, 0xd9507a, LAY.cloth, { n: 5, seg: 9 }); cup(.18, .14); }
    if (k === 2) cup(0, .02); if (k === 3) for (let i = 0; i < 6; i++) cup(Math.cos(i * 1.047) * .2, Math.sin(i * 1.047) * .2);
    for (let i = 0; i < 9; i++) { const a = i * .698 + .2, r = .62 + (i * 37 % 7) * .05, h = .07 + (i * 53 % 5) * .022; m.lathe(Math.cos(a) * r, 0, Math.sin(a) * r, [[.034, 0], [.034, h], [0, h + .006]], 9, 0xf6ead0, P, { e: .35 }); m.lathe(Math.cos(a) * r, h, Math.sin(a) * r, [[0, 0], [.016, .022], [0, .072]], 7, 0xffc060, P, { e: 5 }); }
    things = new THREE.Mesh(m.geo(), surf('solid', { nocut: true })); const p = snap(SQUARE); things.position.set(p[0], world.groundY(...p), p[1]); things.castShadow = things.receiveShadow = true; world.scene.add(things);
  }

  /* ---- several people talking, one after another ---- */
  const by = id => id === 'nettle' ? N.on ? N : null : id === 'enju' ? E.on ? E : null : V && V.id === id ? V : people.by[id]?.hidden ? null : people.by[id];
  const say = (v, text, opts) => { if (people.cur && people.cur !== v) people.cur.hold = false; v.ry = Math.atan2(player.x - v.x, player.z - v.z); player.ry = Math.atan2(v.x - player.x, v.z - player.z); people.scene(v, text, opts); };
  function tell(lines, then, i = 0) { while (i < lines.length && !by(lines[i][0])) i++; if (i >= lines.length) return then(people.cur || by('toku') || by('tome')); const [id, text, label, fx] = lines[i], v = by(id); fx?.(); say(v, text, [[label || '(Listen)', () => tell(lines, then, i + 1)]]); }
  const stop = () => people.stop(), step = () => { save(); hud(); };
  const everyone = k => { for (const v of people.V) if (!v.hidden && hyp(v.x - SQUARE[0], v.z - SQUARE[1]) < 8) people.react(v, k, 2.6); };

  /* ---- the day before ---- */
  const TALK = {
    odo() {
      const bye = [['Good luck, Odo.', stop]], glad = v => say(v, 'You think so? Fifty-one years of mending things, and I have never once practised saying sorry. I shall do it in the morning. I am always better in the morning.', bye);
      const secret = v => say(v, 'Not a soul! That is what makes it a surprise. ...Do you know, you are the second person to ask me that today. What a kind place this is.', [['She will be glad to see you.', () => glad(v)], ...bye]);
      const where = v => say(v, 'To see my daughter. She thinks I am still cross with her. I have forgotten what about. I am bringing her this one, look, I turned the handle myself. Do not tell anybody. It is a surprise.', [['Does anybody know you are here?', () => secret(v)], ['She will be glad.', () => glad(v)]]);
      if (met('odo')) return say(V, 'Still no rain. I do not take it personally. ...Do you think "I was wrong" is better, or "I have missed you"? I had thought both, but that is a lot for a doorstep.', [['Both.', () => say(V, 'Both. Yes. I will write it on my cuff.', bye)], ['Start with the umbrella.', () => say(V, 'Ha! Yes. Let the umbrella go in first. You are a clever one.', bye)]]);
      say(V, 'Ah. You are not the rain. Good. I have been at this umbrella for an hour, and I should hate to be interrupted by a customer.', [
        ['You mend umbrellas?', () => { once(Z.met, 'odo'); step(); say(V, 'Fifty-one years. Odo, that is me. Other people\'s umbrellas. I have never owned one. It never seemed to be the day for it.', [['Where are you going, Odo?', () => where(V)]]); }],
        ['Who are you waiting for?', () => { once(Z.met, 'odo'); step(); say(V, 'Odo. No, that is who I am. Who am I waiting for? Nobody. I am early. I am eleven years early, or eleven years late, I have never been sure.', [['Where are you going, Odo?', () => where(V)]]); }]]);
    },
    pim() {
      const bye = [['Goodnight, Pim.', stop]], rule = v => say(v, 'I have told you mine. Pim. There. Now you have to remember it. That is how it works, I think. One person has to.', [['Pim. I will.', stop]]);
      const best = v => say(v, 'That is the best part! Nobody in the whole world knows where I am. Is that not wonderful? Say it is wonderful.', [['It is wonderful.', () => say(v, 'It IS. Look at my hands. I am shaking. I think this is what happy is like when you have to carry it yourself.', bye)], ['Somebody ought to know your name, at least.', () => rule(v)]]);
      const next = v => say(v, 'First I am going to sleep in a bed that nobody chose for me. Then I am going to learn the drum. Somebody hit it last night, eleven times, and got it wrong, and did it again! I thought, that is it. That is the place.', [['Will nobody come looking for you?', () => best(v)], ['Be careful after dark.', () => say(v, 'Of what? Look at it. They put out cushions.', [['Somebody ought to know your name, at least.', () => rule(v)], ...bye])]]);
      if (met('pim')) return say(V, 'I have hit the drum. Once. Then I ran away. I am going back tomorrow to hit it twice.', bye); const name = () => { once(Z.met, 'pim'); step(); };
      say(V, 'Do I look like somebody who has run away from a wedding? Be honest. I have been practising looking like somebody who has not.', [
        ['Whose wedding?', () => { name(); say(V, 'Mine! He is perfectly nice. That was the trouble, everybody kept saying it. Nice, nice, nice, like somebody patting a horse. I am Pim. I have two dresses, eleven coins and no plan.', [['What will you do now?', () => next(V)]]); }],
        ['A little. It is the shoes.', () => { name(); say(V, 'The SHOES. I knew it. White shoes! Who runs away in white shoes? Pim does. I am Pim. Take them. No, do not take them, they are the only ones I have.', [['What will you do now?', () => next(V)]]); }]]);
    },
    ona() {
      if (Z.on !== 'visit' && Z.k > 2) return later(); const warn = v => say(v, 'I shall sleep at the tea house and ask everybody in the morning. Somebody must have talked to him. He always finds somebody to talk to. It is me he could not talk to.', [
        ['Bolt your door. Drink nothing you did not pour yourself.', () => { Z.kept = 1; step(); say(v, 'That is a strange thing to say to a person. ...You mean it. You are quite white. All right. I shall pour my own.', [['Promise me.', () => say(v, 'I promise. ...Nobody has made me promise anything since I was nine. That was him. It was about the river.', [['Goodnight, Ona.', stop]])]]); }],
        ['Sleep well, Ona.', stop]]);
      const me = v => { once(Z.met, 'ona'); step(); say(v, 'Ona. I am Ona. He will have told you I was angry. I was not angry. I had the kettle on for him, every birthday, eleven years. I ought to have written that down and sent it.', [['Where will you stay?', () => warn(v)]]); };
      if (met('ona')) return Z.kept ? say(V, 'Bolted. Look. And my own cup, from home. You see, I listen to people. I get it from my mother.', [['Goodnight, Ona.', stop]]) : warn(V);
      const old = v => say(v, 'You have met him! Where is he? ...No. Do not say it yet. Let me put my bag down first. ...All right. Tell me what he said to you. Not the other thing. What he said.', [['He turned the handle himself. The umbrella was for you.', () => me(v)], ['He wanted to say sorry. He was practising.', () => me(v)]]);
      say(V, 'Excuse me. You live here? I am looking for my father. He writes to me every week, always the same four lines, and this week he did not write.', [
        ...(met('odo') ? [['...Is he called Odo?', () => old(V)]] : []), ['What does he look like?', () => say(V, 'Old. Stubborn. He would have had umbrellas with him. ...Why does everybody look at me like that? The smith looked at me like that. He went inside and came out with an umbrella and could not say a word.', [['...What is your name?', () => me(V)]])]]);
    },
  };
  const later = () => say(V, ['I have taken over his round. Bring me your umbrella. I am told it is going to rain eventually.', 'The smith comes by every day with something to mend. He breaks them himself first. I have not said that I know.', 'I said "I was wrong" to the handle this morning. Then I said "I have missed you". He was right, it is a lot for a doorstep.', 'I am only staying until it stops raining. It has not started. I know.'][sky.night % 4], [['Good to see you, Ona.', stop]]);

  /* ---- what is said in the square ---- */
  /* you may say more than one thing; each is said once */
  function choose(v, text, list, end, n = 3) { const open = list.filter(o => !o.used && (!o.if || o.if())); if (!open.length || n < 1) return end(v); say(v, text, [...open.map(o => [o.q, () => { o.used = true; o.fx?.(); tell(o.a, w => choose(w, o.then || '...', list, end, n - 1)); }]), ['(Say nothing more)', () => end(v)]]); }
  const close = (text, label, after) => v => tell([['ibo', text, label]], () => { stop(); after?.(); over(); });
  const drum = () => { const H = [0, .3, .6, .75, 1.05, 1.5, 1.8, 2.1, 2.25, 2.55, 3.2]; for (const t of H) G.after(t + .3, () => audio.drum(0)); };
  const MEET = [
    () => tell([
      ['toku', 'Thank you for coming down. I will say it quickly. A man was found this morning on the harbour road, by the glass chimes. He was sitting up. He had been dead some hours.'],
      ['tome', 'He had an umbrella over his knees, folded, and a cup beside him. He looked comfortable. I want everybody to know that he looked comfortable.'],
      ['haru', 'Was anybody with him?'],
      ['toku', 'Nobody. He came off the noon boat, on his own. He was old. Old hearts stop. That is all it was.'],
      ['enju', 'Poor soul. I gave him something warm last night, it was so cold out. He told me he had nobody. I said to him, you have us.'],
      ['nettle', 'FOUR! That is FOUR now! Will somebody please COUNT!', '(Look at Nettle)'],
      ['nori', 'Not now, Nettle.'],
      ['ibo', 'I shall ring for him at noon. What was he called?'],
      ['toku', '...I did not ask.'],
    ], v => choose(by('ibo') || v, 'Did anybody ask?', [
      { q: 'His name was Odo.', if: () => met('odo'), fx: () => { once(Z.named, 'odo'); everyone('bow'); }, a: [['ibo', 'Odo.'], ['haru', 'Odo.'], ['sumi', 'Odo. ...It is such a small thing to have forgotten to ask.'], ['toku', 'Odo. I will say it at the gate tonight, with the other one. I have room for two.']], then: 'Is there anything else you know about him?' },
      { q: 'He was on his way to see his daughter.', if: () => named('odo'), fx: () => Z.trust++, a: [['tome', 'He never. He had a daughter? Then she is standing at a window somewhere.'], ['enju', 'A daughter? ...How sad. He told me there was nobody at all. People do say such things, when they are tired.'], ['mika', 'I will write to her. Where does she live?', 'He did not say.'], ['mika', 'No. And we did not ask him that either.']] },
      { q: 'Nettle says that is four.', fx: () => Z.trust++, a: [['nori', 'Nettle says the kettle knows what it did.'], ['shio', 'Four, though. It is a number. I do not like it when somebody else has a number.'], ['nettle', 'THANK you.']] },
      { q: 'I never asked him either.', if: () => !met('odo'), a: [['ibo', 'No. Well. Then I shall ring for a man with an umbrella, and hope that it finds him.']] },
    ], close(named('odo') ? 'Odo, then. At noon. ...It is easier to ring for somebody than for something. Go home, all of you, and eat.' : 'Then that is what we know about him, and it is not enough, and it is our own fault. Go home. Eat something.', 'Goodbye, Ibo.'))),
    () => tell([
      ['toku', 'There is another one. ...I have been trying since six o\'clock to find a better way to say it, and there is not one. A young woman. Here. Under the cherry tree.'],
      ['sumi', 'She had ribbons in her hair. Old hearts stop, you said. You SAID that.'],
      ['haru', 'Her shoes were off. Side by side, toes to the wall, neat as a shop. And a quilt over her. Who takes their shoes off to die?'],
      ['tome', 'There was a cup.'],
      ['mika', 'So somebody did it. Somebody sat down with her and did it, and then they tidied up.'],
      ['nori', 'I will say it, since nobody else will. Nettle has been shouting "murderer" for weeks. From before there was a body. How does a person know a thing like that?', '(Everybody looks at Nettle)'],
      ['nettle', 'Because I can COUNT, you turnip!'],
      ['enju', 'Please. She is old and she is frightened. Whatever she has done, I am sure she never meant it. I shall go on taking her a cup, the same as always.'],
      ['kaji', '...Whatever she has done?', '(It is very quiet)'],
    ], v => choose(by('toku') || v, 'Somebody say something. Anything.', [
      { q: 'Her name was Pim.', if: () => met('pim'), fx: () => { once(Z.named, 'pim'); everyone('bow'); }, a: [['ibo', 'Pim.'], ['sumi', 'Pim. She told me my window was the nicest thing she had seen all day. I said thank you. I did not ask her anything.'], ['ren', 'Did she say what she wanted here?', 'She wanted to learn the drum.'], ['ren', '...Give me a moment.', '(Ren goes to the drum. Eleven beats. They go wrong near the end, and Ren plays them again.)', drum]], then: 'Pim. All right. ...What else?' },
      { q: 'Ask Nettle where she was last night.', fx: () => Z.trust += 2, a: [['nettle', 'In the SQUARE! Where I always am! SHOUTING! You could all HEAR me! That is the entire POINT of shouting!'], ['mika', '...She was, though. I had a pillow over my head until five.'], ['haru', 'So did I. ...So she was here, then. All night.'], ['nori', 'She could have... No. No, she could not. I heard her too.']], then: 'Then who?' },
      { q: 'It was not Nettle.', fx: () => Z.trust++, a: [['toku', 'If it was not Nettle, it was one of us. Somebody I say good evening to.'], ['toku', 'I would rather it was her. That is not a thing I am proud of. I am only telling you what it is like in here.']], then: 'I have known everyone here for years.' },
      { q: 'Somebody should keep an eye on Nettle.', fx: () => Z.trust -= 2, a: [['nettle', 'You too. ...Well. I have been wrong about frogs, too, but only once.'], ['nori', 'There. Somebody sensible.'], ['enju', 'I will sit with her, if it helps. I do not mind at all.']], then: 'Is that settled, then?' },
    ], close('Nobody walks alone after dark. Knock at any door. ...I heard myself say that just now. Any door. I do not know any more if it is good advice.', 'Goodbye, Ibo.'))),
    () => tell(Z.kept ? [
      ['toku', 'Nobody is dead. I want to say that first. Nobody is dead.'],
      ['ona', 'Somebody knocked, at about four. When I opened there was nobody there. Only a cup on the step, with the steam still coming off it.'],
      ['ona', 'And a saucer over it. To keep it warm. That is the part I cannot stop thinking about. They kept it warm for me.'],
      ['tome', 'We poured it on the geranium. I have had that geranium for thirty years.'],
      ['haru', 'And?'],
      ['tome', 'I have not got a geranium.', '(Nobody speaks)'],
      ['nori', 'Who is awake at four? Nettle is. Everybody knows it. And everybody knows she brews.'],
      ['enju', 'I am sure she only wanted to help the poor girl sleep.'],
      ['toku', 'I have been asked to put Nettle in the gate hut and lock it. For our sake, or for hers. I said I would ask everybody first. So. I am asking.'],
    ] : [
      ['toku', 'The young woman at the tea house. The one who was going round asking after her father.'],
      ['toku', 'On the step. In her coat. Somebody had knocked, and she had gone to see who it was.'],
      ['tome', 'She asked me for a second pillow. That is the last thing she ever asked for. I said, in a minute, dear.'],
      ['haru', 'There was a cup.'],
      ['sumi', 'There is always a cup.', '(Nobody speaks)'],
      ['nori', 'Who is awake at four? Nettle is. Everybody knows it. And everybody knows she brews.'],
      ['enju', 'She will not have suffered. That is what we must hold on to. It is only like falling asleep.'],
      ['toku', 'I have been asked to put Nettle in the gate hut and lock it. For our sake, or for hers. I said I would ask everybody first. So. I am asking.'],
    ], v => tell([['nori', 'Lock it.'], ['mika', 'I said it last time, and I have been sick about it since. No. ...I do not know. No.'], ['haru', 'I do not lock people up because of a pillow over my head.'], ['tome', 'She has not had a hot meal in two weeks. If there is a stove in that hut, I say yes, and I am ashamed of the reason.']], w => {
      const free = () => { Z.hut = 0; Z.trust++; }, end = x => tell(Z.trust > 0 && !Z.hut ? [['toku', 'Then she stays where she is. In the open, with people round her. And somebody brings me something I can put on a table. Not a feeling. A thing.'], ['nettle', 'I have been SAYING. Go and look where the footprints go!']] : (Z.hut = 1, [['toku', 'Then it is the hut, from dusk until it is light. By day she may stand where she likes. ...I will bring her a chair.'], ['nettle', '...I see.', '(She does not shout. That is the worst of it)']]), () => { stop(); toast(S.witch.at ? 'Toku needs a thing he can hold' : 'Nettle is looking straight at you. Go and talk to her'); over(); });
      choose(by('toku') || w, 'And you? You have been about, at night. You have talked to them. What do you say?', [
        { q: 'Not Nettle. Not without proof.', fx: free, a: [['haru', 'What they said.'], ['ren', 'And me.']], then: 'Anything more?' },
        { q: 'Lock the hut.', fx: () => { Z.hut = 1; Z.trust -= 3; }, a: [['nori', 'Good. Then we can all sleep.'], ['enju', 'I think that is kindest. I will see that she has something warm.']], then: 'Anything more?' },
        { q: 'Who here can make a cup of tea like that?', fx: () => Z.trust++, a: [['tome', 'I can. Forty years. If you want to look at me, look at me.'], ['enju', 'And I. And half the island, on a cold night.'], ['kaji', 'I burn water.'], ['toku', 'It is a good question. It is only that I do not like any of the answers.']], then: 'Anything more?' },
        { q: 'Her name was Ona.', if: () => !Z.kept && met('ona'), fx: () => { once(Z.named, 'ona'); everyone('bow'); }, a: [['ibo', 'Ona.'], ['haru', 'Ona. I gave her his umbrella. I could not say one word to her. I just held it out.'], ['toku', 'Odo and Ona. ...They did find each other, then. I am going to go on thinking that.']], then: 'Anything more?' },
      ], end);
    })),
    /* the last one: the sun is out */
    () => tell([
      ['ibo', 'Today I ring for all of them. One each. I should like to do it properly, so I should like to know what they were called.'],
      ['toku', 'The first three... we never knew they were dead. We waved.', '(Nettle takes a very small notebook out of her hat)'],
      ['nettle', 'Tove. She had the front room, and she sang in the bath. Anselm, who was going to look at a mountain. And Rue, who was nineteen, and told everybody twenty-five.', '(Ibo rings three times)', () => ring(3)],
      ['toku', 'You had their names. All this time.'],
      ['nettle', 'You had my SHOUTING. All this time.'],
      ...rest().flatMap(([id, n, line]) => [[id, line, `(Ibo rings for ${n})`, () => ring(1)]]),
      ['mika', 'What did he say? At the end. Did he say why?'],
    ], v => choose(v, 'You do not have to tell us.', [
      { q: 'That he sent them down to the king, to keep the lamps lit.', a: [['toku', 'Our quiet nights. ...I told people it was because of my gate.'], ['kaji', 'I slept so well this winter.'], ['ibo', 'And did it help him, down there? Did anybody ask HIM?', 'He only wants to know that everyone is home.'], ['ibo', 'Then strangers off a boat were the last thing in the world he needed. Oh, the poor old fools. Both of them.']], then: 'Was that all?' },
      { q: 'That he was the only one who ever asked them anything.', a: [['tome', 'That is not so. I asked. I asked whether they wanted a second pillow.', '(It is quiet for a long time)'], ['tome', '...No. He is right about that. It is the only thing he was ever right about, and I shall never forgive him for it.']], then: 'Was that all?' },
    ], () => tell([
      ['nori', 'Then I propose something. Anybody who gets off a boat gets asked. What are you called, where are you going, and who shall we write to. By whoever is standing nearest. I will pay for the paper.'],
      ['haru', 'Nori is paying?'], ['nori', 'Once. Do not make it strange.'],
      ['shio', 'I will keep the book. I have been counting the wrong thing for eleven years.'],
      ...(V?.id === 'ona' ? [['ona', 'I should like to stay, if there is room. Somebody has to mend the umbrellas.'], ['tome', 'Room nine, dear. It has been aired.']] : []),
      ['nettle', 'Good. GOOD. Now will somebody please bring me some soup.', '(Everybody goes to get the soup)', () => everyone('cheer')],
    ], () => { stop(); Z.done = sky.night; S.coins += 100; S.flags.asked = sky.night; for (const w of people.V) if (S.folk[w.id]?.met) S.folk[w.id].p = Math.min(50, S.folk[w.id].p + 4); audio.lullaby?.({ voice: 'flute', end: 1, chords: 1, v: .12 }); banner('One bell each'); toast('From today, everybody who comes off the boat is asked their name'); over(); }))),
  ];
  const ring = n => { for (let i = 0; i < n; i++) G.after(i * 2.4, () => audio.bell()); };
  const rest = () => [Z.k > 0 && ['ona', 'Odo', 'Odo. He mended umbrellas. He was my father, and he was on his way.'], Z.k > 1 && ['ren', 'Pim', 'Pim. She was going to learn the drum.'], Z.k > 2 && !Z.kept && ['tome', 'Ona', 'Ona. She came to find out what had happened to him. She was the only one of us who did.']].filter(Boolean).map(r => by(r[0]) ? r : ['nettle', r[1], r[2].replace('He was my father, and he was on his way.', 'He was on his way to his daughter. I asked him. I ASK people.')]);

  /* ---- the morning itself ---- */
  function call(k, told) { Z.on = 'call'; Z.day = sky.night; toll = 0; for (const v of people.V) if (hyp(v.x - player.x, v.z - player.z) > 26) v.jump = 1; if (k < 3) { sky.set('mist', 170); audio.quiet(40); } lay(k); if (!told) G.act?.('mo', k); banner(k < 3 ? 'The bell is ringing' : 'A clear morning'); G.after(3, () => toast(k < 3 ? 'It is too early for the bell. Everybody is wanted in the square' : 'Ibo is asking everybody down to the square')); step(); }
  function over(gone) { if (Z.on !== 'call') return; const k = Z.k; if (gone) once(Z.missed, k); Z.on = 'after'; if (closing) closing = false; else { Z.k++; sfx.shrine(); toast('Written in your journal'); } step(); }
  function stand() { const p = snap(ME); player.x = p[0]; player.z = p[1]; player.go = 0; player.ry = player.face = 0; }
  function begin() { stand(); if (Z.k < 3) audio.lullaby?.({ voice: 'flute', v: .07, bpm: 50 }); everyone('bow'); MEET[Z.k](); }

  const due = () => !S.witch.done && S.witch.at < 6;
  function tick() {
    const n = sky.night, h = sky.hour, k = Z.k; if (n !== seen) { seen = n; wait = 4; }
    /* the story is over: one more morning, with everybody's name in it */
    if (S.witch.done && !Z.done) { if (!k) { Z.done = 1; Z.on = null; step(); return; } if (!closing) { Z.on = null; if (n > S.witch.done && h < LATE - .8 && (wait -= .5) < 0) { closing = true; call(3); } } }
    else if (due() && k < 3) {
      if (Z.on !== 'visit' && Z.on !== 'call' && S.intro >= 9 && people.met() >= 3 && n >= 2 && n > Z.day && h >= FROM && h < 5.4 && !festOf(n + 1)) { Z.on = 'visit'; Z.day = n; lay(-1); step(); }
      else if (Z.on === 'visit' && n > Z.day && h < LATE - .8 && (wait -= .5) < 0) call(k);
    }
    if (Z.on === 'call' && (h > LATE || n !== Z.day)) { if (closing) { Z.on = null; closing = false; } else over(true); }
    if (Z.on === 'after' && n !== Z.day) lay(-1);
    /* who is about */
    const id = Z.on === 'visit' && n === Z.day ? WHO[k] : Z.k > 2 && Z.kept ? 'ona' : Z.on === 'call' && k === 2 && Z.kept ? 'ona' : null; if ((V?.id || null) !== id && !(V && dist([V.x, V.z]) < 30 && V.on && Z.on === 'visit')) guest(id);
    if (V) { V.on = !G.level && (Z.on === 'call' && V.id === 'ona' || h >= FROM && h < TO || people.cur === V); if (people.cur !== V && !busyNow()) { const p = Z.on === 'call' ? slot('ona') : snap(LOOK[V.id].at); if (Z.on === 'call' || hyp(V.x - p[0], V.z - p[1]) > .3) [V.x, V.z] = p; } }
  }
  let closing = false; const busyNow = () => !!people.cur;
  if (S.witch.done && !Z.done && Z.on === 'call') Z.on = null;
  /* where everybody stands, and which way they look */
  let late = false; const slots = {}, slot = id => { const r = RING[id]; return r && (slots[id] ??= snap([SQUARE[0] + Math.sin(r[0]) * r[1], SQUARE[1] + Math.cos(r[0]) * r[1]])); };
  people.ring = v => Z.on === 'call' && G.mode !== 'cave' && !v.hidden | v.jump && !(Z.k < 3 && !closing && (v.id === 'yuzu' || v.id === 'shio' && !Z.k)) ? slot(v.id) : null; people.mid = SQUARE;
  G.witch.stand = () => { if (!late || G.level) return; for (const [w, id] of [[N, 'nettle'], [E, 'enju']]) if (w.on && people.cur !== w) { [w.x, w.z] = slot(id); const c = people.cur; w.ry = Math.atan2((c && c !== w ? c.x : SQUARE[0]) - w.x, (c && c !== w ? c.z : SQUARE[1]) - w.z); } };
  const chain = people.call; people.call = (v, p) => Z.on !== 'call' || G.mode === 'cave' || v.id === 'aoi' ? chain ? chain(v, p) : p : v.id === 'yuzu' && Z.k < 3 && !closing ? 'swing' : v.id === 'shio' && Z.k === 0 && !closing ? 'swing' : 'square';

  function update(dt, t, live) {
    if ((slow -= dt) < 0 && dt) { slow = .5; if (live || Z.on === 'call') tick(); }
    const sad = Z.on === 'call' && !closing ? 1 : Z.on === 'after' && Z.day === sky.night && Z.k < 4 && !Z.done ? Math.max(0, Math.min(.75, (5 - sky.hour) * .5)) : 0; gloom += (sad - gloom) * Math.min(1, dt * .5);
    people.still = Z.on === 'call'; if (Z.on === 'call' && !people.cur) { if ((toll -= dt) < 0) { toll = 34; ring(3); } }
    if (Z.on === 'call') late = true; else if (late && dist(SQUARE) > 15) late = false;
    if (things) things.visible = G.mode === 'surface' && dist(SQUARE) < 70;
  }
  function prompt() {
    if (people.cur || G.level || G.mode !== 'surface') return null;
    if (Z.on === 'call' && dist(SQUARE) < 5.5) return ['Join them', closing ? () => { stand(); everyone('bow'); MEET[3](); } : begin];
    if (V?.on && dist([V.x, V.z]) < 2.4 && Z.on !== 'call') return [met(V.id) ? `Talk to ${LOOK[V.id].n}` : 'Talk', () => TALK[V.id]()];
    const k = Z.k - 1; if (Z.on === 'after' && k >= 0 && k < 3 && !S.witch.done && !Z.seen.includes(k) && dist(snap(FOUND[k])) < 2.2) return [LOOKAT[k], () => { once(Z.seen, k); player.em = 'bow'; player.emT = player.emD = 1.2; sfx.wick(); audio.hush?.(6); G.eerie?.pulse(.3, 5); toast(SPOTSAY[k]); step(); }];
    return null;
  }
  const quest = () => Z.on === 'call' ? closing ? ['One bell each', 'Ibo has asked everybody down to the square.'] : ['The bell is ringing', 'Something has happened. Everybody is wanted in the square.'] : Z.on === 'after' && Z.k && !S.witch.done && !Z.seen.includes(Z.k - 1) && Z.day === sky.night ? ['Where it happened', ['By the glass chimes, on the harbour road. Go and look.', 'Under the cherry tree, in the middle of the square. Go and look.', 'On the step of the tea house. Go and look.'][Z.k - 1]] : null;
  const goal = () => Z.on === 'call' ? SQUARE : quest() ? snap(FOUND[Z.k - 1]) : null;

  /* the neighbours, on their own; and the journal */
  const ext0 = people.ext, news0 = people.extNews, story0 = people.story, key = v => `${Z.k - 1}${v.id}`;
  people.ext = v => { const o = ext0?.(v) || [], k = Z.k - 1, l = ABOUT[k]?.[v.id]; if (l && Z.on === 'after' && !S.witch.done && !Z.asked.includes(key(v))) o.push(['<b class="new">About this morning...</b>', () => { once(Z.asked, key(v)); save(); people.back(l); }]); return o.length ? o : null; };
  people.extNews = v => !!news0?.(v);
  people.story = () => { const a = story0?.(); if (!Z.k && !Z.done) return a; const row = (t, d) => `<div class="row"><div class="m">${t}<small>${d}</small></div></div>`, n = Z.done > 1 ? 4 : 3; return { n: a?.n || '', html: `${a?.html || ''}<h3>The mornings</h3>${[...Array(Math.min(3, Z.k)).keys(), ...(n > 3 ? [3] : [])].map(i => { const id = WHO[i], nm = id && (named(id) || id === 'ona' && Z.kept && met(id)); return row(TITLE[i], `${RECAP[i]}${i === 2 ? Z.kept ? ' She had poured her own.' : ' She had gone to see who it was.' : ''}${nm ? ` ${{ odo: 'His name was Odo, and now everybody knows it.', pim: 'Her name was Pim. Ren still plays the wrong eleven beats.', ona: Z.kept ? 'Her name is Ona.' : 'Her name was Ona.' }[id]}` : i < 3 ? ' Nobody asked the name.' : ''}${Z.seen.includes(i) ? ` ${SPOTSAY[i]}.` : ''}`); }).reverse().join('')}` }; };
  if (Z.on === 'call' && Z.k < 3 && !S.witch.done) lay(Z.k);
  return { Z, update, prompt, quest, goal, dots: () => { const g = goal(); return g ? [[g[0], g[1], '#ffd9a0']] : []; }, get gloom() { return gloom; }, get visitor() { return V; }, get urgent() { return Z.on === 'call'; }, met, named,
    heard(k) { if (Z.k === k && k < 3 && due() && Z.on !== 'call' && !(Z.on === 'after' && Z.day === sky.night) && sky.hour < LATE - .8) call(k, true); }, call, begin, LOOK };
}

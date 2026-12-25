/* The Two Hundred and Seventh Lamp: every word and every step of the island's one long story.
   A step: id, ch (chapter), q [title, what to do next], goal [x, z] for the map, dead (street lamps that fail when it begins),
   rest (seconds of ordinary life before it starts), and handlers that get T, the teller (tale.js): menu(T, v) adds lines to a neighbour, prompt(T) offers something to do, update(T, dt), enter(T). */
import { SPOT } from './folk.js';

export const CHAPTERS = ['Two hundred and seven', 'Somebody else', 'The dog knows', 'Room nine', 'The song without an end', 'The well', 'What a name is for', 'A habit many people share', 'The king\'s hand', 'Your turn'];
/* street lamps by where they stand; the order is the order in which they fail */
export const LAMPS = [[2.6, -18], [-2.6, -25], [2.6, -11], [11.8, 7], [-11.8, .6], [-2.6, 25.6], [2.6, 32.8], [26, 2.3], [-18, 2.3]];
/* who lights the lamps? everyone is sure */
export const WHO = {
  haru: 'Sumi. Whoever makes them lights them. That is only sense. ...I have never seen it done, mind.',
  sumi: 'Ibo, I think. Old people are always up. I hear a ladder sometimes, and I roll over.',
  ibo: 'I had always supposed it was Tome. Tome does everything else.',
  tome: 'Toku does it, dear. Toku is standing there anyway.',
  toku: 'Haru. Fire is Haru\'s job. ...Is it not Haru?',
  kaji: 'They come on when I row out. I never asked. You do not ask the tide.',
  mika: 'The town does it. That is what the rice tax is for. Is that not what the rice tax is for?',
  nori: 'There must be a contract. I would love to see it. I would love to have it.',
  ren: 'I thought they came on when I started playing. I have been taking the credit for years.',
  shio: 'I count them. I never wondered who I was counting after.',
  yuzu: 'The tall one! With the stick. You only see them if you are up past bedtime, so you did not hear it from me.',
  aoi: 'I heard somebody counting, down there. All those years. I thought it was the water.',
};
/* who takes which street, once they are asked */
export const TAKE = {
  haru: ['The smithy row. I am up anyway. Do not make a speech about it.', 'the smithy row'], sumi: ['I have made every one of them and never lit one. ...Yes. Yes! Which end do I hold?', 'the workshop side'],
  tome: ['From my door to the well. I shall do it in my slippers.', 'the tea house and the well'], toku: ['The gate, and the road to the Hollow. I walk it every night. I may as well be useful.', 'the Hollow road'],
  kaji: ['The harbour. Fish like a lit dock. ...I like it too.', 'the harbour'], mika: ['The farm road. How many has Kaji got? Then I want one more than Kaji.', 'the farm road'],
  nori: ['What does it pay? ...I was joking. Mostly. Give me the quay.', 'the quay'], shio: ['I will do the lighthouse steps. And I will go on counting. Somebody has to check your work.', 'the lighthouse steps'],
  ibo: ['The temple and the pond. A light is only a habit that many people share. I have said so for years. How nice that somebody listened.', 'the temple'], ren: ['The north lane. I will play while I go, so you will know which one I am at.', 'the north lane'],
  yuzu: ['ALL of them. ...Fine. The short ones.', 'the short ones'], aoi: ['I will do the ones underneath. I know the way.', 'the ones underneath'],
};
export const PAGES = ['<b>No. 1.</b> Square, north post. Leans. Nobody minds.', '<b>No. 34.</b> Smithy. The old smith leaves a stool out for me. We have never spoken about it.', '<b>No. 88.</b> Temple stairs. Murphy\'s mother waits here. Sensible dog.', '<b>No. 140.</b> The lantern maker\'s grandchild waves at this one from the window. Four years old. I wave back.', '<b>No. 206.</b> Tea house. Home. Soup.', '<i>The last page is in a hurry.</i> The shrines went out tonight, all five. I think he is only frightened. I am going down to sit with him. Back for soup.', '<i>Signed</i> M, <i>and then three small strokes, like a tally.</i>'];
const near = (T, x, z, r) => Math.hypot(T.player.x - x, T.player.z - z) < r, at = (T, k) => { const v = T.people.by[k]; return v.hidden ? SPOT[v.f.plan.find(p => p[1])[1]] : [v.x, v.z]; };

export const STEPS = [
  /* ---- 1 ---- */
  { id: 'count', ch: 0, q: ['One too many', 'Shio counts the island\'s lamps every night from the lighthouse, at the south-east end of the harbour. Tonight the number is wrong.'], goal: T => at(T, 'shio'),
    menu: (T, v) => v.id === 'shio' && ['You look worried', () => T.talk(v, 'There are two hundred and six lamps on this island. I have counted them every night for eleven years. Tonight I got two hundred and seven.', [
      ['Count again.', () => T.talk(v, 'I counted three times. Then I locked the door.', [['Which one is new?', () => far(T, v)]])],
      ['Somebody put up a new lamp.', () => T.talk(v, 'That was my first thought. But lamps stay where you put them. This one was walking.', [['Walking where?', () => far(T, v)]])]])] },
  { id: 'lane', ch: 0, q: ['The lane north of the square', 'Shio saw an extra light going up the lane, slowly. One of the lamps there has gone out.'], goal: T => T.lamp(0), dead: [0],
    enter: T => T.calm(), prompt: T => near(T, ...T.lamp(0), 2.3) && ['Feel the dark lamp', () => { T.S.tale.f.wick = 1; T.sfx.snuff(); T.player.ry = T.face(...T.lamp(0)); T.toast('The glass is cold. The wick is still warm'); T.next(); }] },
  { id: 'end', ch: 0, q: ['A warm wick', 'Somebody put this lamp out a minute ago, or tried to light it and could not. Look up the lane.'], goal: () => [0, -33],
    enter: T => { T.audio.hush(16); T.loom(.4, -39.5, 13.5); T.murphy(0, -30); },
    update: (T, dt) => { T.t += dt; if (near(T, 0, -32, 7) || T.t > 75) { T.sfx.pole(); T.next(); } } },
  { id: 'ring', ch: 0, q: ['Nobody there', 'Murphy is wagging at an empty lane. Go and see what Murphy sees.'], goal: T => [T.dogs.by.murphy.x, T.dogs.by.murphy.z], enter: T => T.murphy(0, -30),
    prompt: T => near(T, T.dogs.by.murphy.x, T.dogs.by.murphy.z, 2.2) && ['Look where Murphy is looking', () => { const m = T.dogs.by.murphy; m.happy = 4; T.dogs.voice(m, 'whine', 1); T.toast('A ring of lamp soot on the stone, the size of a pole. Murphy leans on your leg'); T.dogs.rec('murphy').met = true; m.goal = null; T.next(); }] },
  { id: 'relight', ch: 0, q: ['One small thing', 'Light the lamp in the north lane again. You have a flame with you.'], goal: T => T.lamp(0), over: T => !T.isDead(0) },
  /* ---- 2 ---- */
  { id: 'who', ch: 1, q: T => ['Somebody else', `Who lights the lamps? Ask three neighbours (${Math.min(3, T.S.tale.asked.length)}/3).`],
    menu: (T, v) => !T.S.tale.asked.includes(v.id) && ['Who lights the lamps?', () => { T.S.tale.asked.push(v.id); const n = T.S.tale.asked.length; T.save(); T.back(WHO[v.id]); if (n >= 3 && T.S.tale.at === 'who') { T.toast('Everyone is sure it is somebody else'); T.next(T.S.tale.asked.includes('yuzu') ? 'yuzu2' : 'yuzu'); } }] },
  { id: 'yuzu', ch: 1, q: ['Nobody asks Yuzu', 'Everyone is sure it is somebody else. There is one person you have not asked, mostly because of their height.'], goal: T => at(T, 'yuzu'),
    menu: (T, v) => v.id === 'yuzu' && ['Who lights the lamps?', () => { T.S.tale.asked.push('yuzu'); T.talk(v, WHO.yuzu, [['Who is the tall one?', () => T.next('yuzu2', () => knows(T, v))]]); }] },
  { id: 'yuzu2', ch: 1, skip: true },
  /* ---- 3 ---- */
  { id: 'round', ch: 2, q: ['Ask Murphy', 'Murphy goes along with the tall one every night. Find Murphy, the grey-muzzled one with the blue collar, and ask to be shown.'], goal: T => [T.dogs.by.murphy.x, T.dogs.by.murphy.z], dead: [1], rest: 25,
    prompt: T => { const m = T.dogs.by.murphy; return !T.lead && near(T, m.x, m.z, 2.2) && ['Show me, Murphy', () => { T.dogs.rec('murphy').met = true; T.dogs.bark(m, 1, 1); T.follow(m, [[1.4, -10], [-1.4, -17.5], [1.4, -24.5], [-1, -34]], round); }]; } },
  { id: 'thief', ch: 2, q: ['Give that back', 'Something fell in the lane, and Ketchup got there first. He is by the blue hearth in the square, looking innocent.'], goal: T => [T.dogs.by.ketchup.x, T.dogs.by.ketchup.z], enter: T => { const k = T.dogs.by.ketchup; T.dogs.rec('ketchup').met = true; k.loot = 1; T.dogs.order(k, { x: -7.6, z: 12.6, v: k.top, t: 9e9, act: 'lie', keep: true }); },
    update: T => { const k = T.dogs.by.ketchup; if (!k.goal) T.step.enter(T); },
    prompt: T => { const k = T.dogs.by.ketchup, it = ['fish', 'rice', 'herb'].find(i => T.S.inv[i] > 0); return near(T, k.x, k.z, 2.1) && [it ? `Swap it for ${{ fish: 'a fish', rice: 'some rice', herb: 'a herb' }[it]}` : 'Ask very nicely', () => { if (it) T.S.inv[it]--; k.goal = null; k.eat = it ? 1.8 : 0; k.pet = it ? 0 : 2.4; k.happy = 3; T.dogs.voice(k, it ? 'munch' : 'whine', 1); T.toast(it ? 'A fair trade. You get a wet glove' : 'He thinks about it. He gives you a wet glove'); setTimeout(() => T.toast('Two fingers are burnt. A laundry mark inside says 9'), 2800); T.next(); }]; } },
  /* ---- 4 ---- */
  { id: 'nine', ch: 3, q: ['Room nine', 'The glove has a laundry mark from the tea house. Ask Tome whose it is.'], goal: T => at(T, 'tome'),
    menu: (T, v) => v.id === 'tome' && ['Whose glove is this?', () => T.talk(v, 'That is our mark. Nine. But nobody has room nine, dear. I only air the bed on Fridays. ...Why do I air the bed on Fridays?', [
      ['Who slept there?', () => T.talk(v, 'I do not know. I put out a cup for them this morning. I washed it, and I put it out. Look at my hands. Silly thing.', [['May I see the guest book?', () => book(T, v)]])],
      ['May I see the guest book?', () => book(T, v)]])] },
  { id: 'tin', ch: 3, q: ['Ask Heidi', 'Whoever had room nine left a biscuit tin. Heidi took it, and has told nobody. She is the small brown one in charge.'], goal: T => [T.dogs.by.heidi.x, T.dogs.by.heidi.z],
    prompt: T => { const h = T.dogs.by.heidi; if (T.S.tale.f.dug) return near(T, ...T.dig, 2) && ['Dig where Heidi is digging', () => { T.sfx.dig(); T.sparks.burst(...T.dig3(), 0x6a4a30, 26, 2.4, .6, .2, 8); T.dogs.pet(h); setTimeout(() => { T.sfx.chest(); T.read(); }, 500); }]; return !T.lead && near(T, h.x, h.z, 2.1) && ['Where is the tin, Heidi?', () => { T.dogs.rec('heidi').met = true; T.dogs.bark(h, 2); T.follow(h, [T.dig], (T, i, n) => { T.S.tale.f.dug = 1; h.goal && (h.goal.act = 'sniff'); T.dogs.voice(h, 'huff'); void i; void n; }); }]; },
    update: T => { const h = T.dogs.by.heidi; if (T.S.tale.f.dug && !T.lead && !h.goal) T.dogs.order(h, { x: T.dig[0] + .8, z: T.dig[1], v: 3, t: 9e9, act: 'sniff', keep: true }); }, goal2: T => T.S.tale.f.dug && T.dig },
  /* ---- 5 ---- */
  { id: 'tune', ch: 4, q: ['Back for soup', 'A line of music is pencilled inside the lid of the tin. Ren would know it.'], goal: T => at(T, 'ren'), dead: [3, 4], rest: 90,
    menu: (T, v) => v.id === 'ren' && ['Do you know this tune?', () => T.talk(v, 'That is my grandmother\'s. Where did you get this? She sang it every evening with the door open. Shall I?', [['Please.', () => { const s = T.audio.lullaby({ voice: 'flute', v: .15 }); v.em = null; T.talk(v, '*plays it, slowly. It climbs, and turns, and stops.*', [['Is that the end?', () => ended(T, v)], ['It stopped too soon.', () => ended(T, v)]]); void s; }]])] },
  { id: 'chimes', ch: 4, q: ['Try it on the glass', 'The song stops as if somebody was meant to answer. The glass chimes on the harbour road carry a long way.'], goal: () => [14, 48.6],
    prompt: T => near(T, 14, 51, 3.6) && !T.playing && ['Play the song on the chimes', () => { const s = T.audio.lullaby({ voice: 'glass', v: .2 }); T.playing = 1; T.audio.hush(s + 14); T.eerie(.5, s + 9); T.after(s + 1.4, () => { T.sfx.under(); T.after(.62, () => T.sfx.under()); T.after(1.6, () => { T.toast('The frogs have stopped. Two knocks, from under the road'); }); T.after(4.4, () => { T.playing = 0; T.next(); T.warm(); }); }); }] },
  /* ---- 6 ---- */
  { id: 'well', ch: 5, q: ['Two knocks', 'The knocks came from below. The old well in the square goes down further than anyone has rope for.'], goal: () => [5, 18], dead: [5, 6],
    prompt: T => near(T, 5, 18, 2.9) && !T.playing && ['Listen at the well', () => { T.playing = 1; T.player.ry = T.face(5, 18); T.audio.quiet(24); T.audio.hush(18); T.eerie(.6, 14); const w = { x: 5, z: 18, y: T.world.base - .4, s: .9 }, said = [[.8, '...two hundred and four.'], [4, '...two hundred and five.'], [7.2, '...two hundred and six.'], [11, '...']]; said.forEach(([t, l]) => T.after(t, () => { T.sfx.drop(); T.people.say(w, l, 2.9); })); T.after(13, () => { T.playing = 0; T.S.tale.f.heard = 1; T.next(); }); }] },
  { id: 'answer', ch: 5, q: ['Somebody is counting', 'Somebody is counting lamps a long way down, and is stuck on the last one. Lean over the well and answer.'], goal: () => [5, 18],
    prompt: T => near(T, 5, 18, 2.9) && ['Say "Two hundred and seven"', () => { const w = { x: 5, z: 18, y: T.world.base - .4, s: .9 }; T.people.say(T.player, 'Two hundred and seven.', 2.2); T.playing = 1; T.after(3.2, () => { T.sfx.drop(); T.people.say(w, '...Oh.', 2); }); T.after(5.8, () => { T.people.say(w, 'Thank you. I thought I had lost one.', 3.4); }); T.after(9, () => { T.playing = 0; T.next(); T.warm(); }); }] },
  { id: 'below', ch: 5, q: ['Down to the counting', 'The voice comes from the third floor of the Hollow, or deeper. Bring your light.'], goal: () => [76, -73], cave: 3,
    meet: T => T.speak('Mind the step. There is no step, but mind it. Oh, you have a lamp. That one is not mine. So that is two hundred and seven.', [
      ['Who are you?', () => T.speak('I do the lamps. If one goes out, he wakes up, and then he shouts, and then they all go. So I go round. I only came down to sit with him until he settled.', [['How long ago was that?', () => ask(T)]])],
      ['You have been counting.', () => T.speak('It helps him sleep. It used to help me too. There are more of them than there were. Every night a few more. New streets. It is lovely up there now, isn\'t it? I cannot keep up.', [['How long have you been down here?', () => ask(T)]])]]) },
  /* ---- 7 ---- */
  { id: 'kept', ch: 6, q: ['Why Toku stands there', 'The lamplighter has lost their name, and so has everyone else. But everyone remembers Aoi, who was gone for nine years. Ask Toku why.'], goal: T => at(T, 'toku'), rest: 60, dead: [7],
    menu: (T, v) => v.id === 'toku' && ['Why does everyone remember Aoi?', () => T.talk(v, 'Because I say it. Every night, at the gate, out loud. People think I am guarding something. I am only saying a name so it does not wear off.', [
      ['Somebody else went down there.', () => T.talk(v, 'And nobody said theirs? ...Then nobody would know. That is how it keeps people. It does not lock a door. It waits until you are not missed.', [['Then we need the name.', () => toSumi(T, v)]])],
      ['Does it work?', () => T.talk(v, 'I still know the colour of the scarf. Ask anyone about somebody they stopped mentioning, and see how far they get.', [['I need a name nobody says.', () => toSumi(T, v)]])]])] },
  { id: 'supper', ch: 6, q: ['The last two notes', 'Sumi\'s grandmother hummed that song too, on the night the shrines went dark. Ask Sumi what it was for.'], goal: T => at(T, 'sumi'),
    menu: (T, v) => v.id === 'sumi' && ['What was your grandmother\'s song for?', () => T.talk(v, 'It was not a lullaby. Everyone thinks so because she sang it slowly. She sang it out of the door, to call somebody in for supper. The end of it was the name. Two notes. High, and then low.', [
      ['Whose name?', () => { T.next(); T.talk(v, 'I waved at them. From my window. I was four, and there was somebody very tall with a light, and I waved. ...I had forgotten that until now. How did I forget that?', [['We will find it.', T.stop]]); }]])] },
  { id: 'name', ch: 6, q: T => ['Say it out loud', `Go back to the lane where the wick was warm, and call them in for supper.${T.S.tale.f.wrong ? ' Ibo knows old ways of writing a short name.' : ' You have an M, three small strokes, and two notes.'}`], goal: T => T.lamp(0),
    menu: (T, v) => v.id === 'ibo' && ['M, and then three strokes?', () => { T.S.tale.f.strokes = 1; T.back('Three strokes is only the number three. My mother wrote hers with a little fish. Some families had the same word for three and for a child. Mitsu, where I was born.'); }],
    prompt: T => near(T, ...T.lamp(0), 3) && !T.playing && ['Call a name up the lane', () => T.choose('Two notes. High, and then low.', 'A name to call', ['Midori', 'Mika', 'Mitsu', 'Miki'], called)] },
  /* ---- 8 ---- */
  { id: 'bell', ch: 7, q: ['Somebody has to', 'Mitsu can only come up if the lamps are looked after. That is two hundred and six lamps. Ring the evening bell in the temple garden and ask for help.'], goal: () => [-23, -22.5], rest: 40, rung: true },
  { id: 'share', ch: 7, q: T => ['A few lamps each', `Ask the neighbours to take a street (${Math.min(4, T.S.tale.help.length)}/4). They have come to see who rang the bell.`], goal: () => [-23, -20],
    menu: (T, v) => !T.S.tale.help.includes(v.id) && ['Would you take a few lamps?', () => { T.S.tale.help.push(v.id); T.save(); T.react(v, 'clap'); T.back(TAKE[v.id][0]); if (T.S.tale.help.length >= 4) { T.gather = 0; T.next(); } }] },
  { id: 'dusk', ch: 7, q: ['First night on the job', 'Four people, four streets and no ladder. Light the dark lamps with them.'], goal: T => T.firstDead(), over: T => !T.deadCount(), dead: [0, 1, 5] },
  /* ---- 9 ---- */
  { id: 'king', ch: 8, q: ['The one who cannot sleep', 'The lamps are looked after. Now tell him so. The Hollow King sits on every fifth floor. He knows the song, if somebody hums it to him. Or you can fight.'], goal: () => [76, -73], king: true },
  { id: 'come', ch: 8, q: ['Quiet', 'Listen. Somebody is standing by the stairs.'], cave: 1, goal: () => [76, -73],
    meet: T => T.speak(T.S.tale.f.lull ? 'He is asleep. Properly. He has not breathed like that since I came down. You hummed it all the way to the end.' : 'He has gone quiet. You were rough with him. He will not remember, he never does. He only wanted somebody to leave a light on.', [
      ['Who has the lamps tonight?', () => T.speak(`${T.names(T.S.tale.help)}, all out with a light. Then it is really true. I thought he had only dreamed it. ...Has anybody dropped anything?`, [['Come home, Mitsu.', () => home(T)]])], ['Come home, Mitsu.', () => home(T)]]) },
  /* ---- 10 ---- */
  { id: 'soup', ch: 9, q: ['Back for soup', 'Mitsu went up ahead of you. There is a light on in the tea house.'], goal: () => [-6.4, .4], surface: [-6.4, .4],
    meet: T => T.speak(T.S.tale.f.soup ? 'You told me the soup was still warm. It was. Tome says it was not, until about an hour ago, and that I am to thank you for the hurry.' : 'You told me how long it had been, and I nearly did not come up. Then Tome opened the door and said, you are late. As if it was a Tuesday.', [
      ['Room nine is aired.', () => stay(T)], ['There is a boat in the morning.', () => go(T)], ['What would you like to do?', () => T.speak('Nobody has asked me that in a while. I would like to sit down. After that, I do not know. I never saw where the boats go. But I know every lamp here by its cough.', [['Then stay. Room nine is aired.', () => stay(T)], ['Then go and see. We have the lamps.', () => go(T)]])]]) },
  { id: 'shio', ch: 9, q: ['The count', 'Tell Shio that the two hundred and seventh lamp was only somebody working late.'], goal: T => at(T, 'shio'),
    menu: (T, v) => v.id === 'shio' && ['I found your extra lamp', () => T.talk(v, 'So did I. I counted again tonight, with the lamplighter sitting down and the pole against the wall. Two hundred and seven.', [['That cannot be right.', () => T.talk(v, 'It moves. It goes to the smithy, and the harbour, and down the Hollow and up again. It stops when somebody waves at it. It took me a while, because I was looking for a lamp.', [['...Oh.', () => T.finish(v)]])]])] },
];

function far(T, v) { T.next(); T.talk(v, 'Up the lane, north of the square. Slowly, like somebody carrying a full bowl. And after it had passed, one of the others went out. Would you look? I would go, but I am up here. On purpose.', [['I will look.', T.stop]]); }
function knows(T, v) { T.next('round'); T.talk(v, 'They have a big hat and a long stick with a hook and they say the numbers. Murphy goes with them. Every night! Ask Murphy. He is not good at talking, but he is very good at showing.', [['Thank you, Yuzu.', T.stop]]); }
/* Murphy's round: at every lamp he sits, looks up, and is pleased to see somebody */
function round(T, i, n) {
  const m = T.dogs.by.murphy; m.up = 1; m.happy = 2.5; const [x, z] = T.stopAt; T.sparks.burst(x, T.world.groundY(x, z) + 2.4, z, 0xffc070, 12, .8, 1.2, .2, -.4); T.sfx.wick();
  if (i === 1) { T.audio.hush(26); T.eerie(.45, 20); T.after(1.2, () => T.sfx.pole()); T.toast('Murphy is wagging at nobody'); } if (i === 2) { T.after(.9, () => T.sfx.pole()); T.after(2, () => T.people.say({ x: 0, z: -29, s: .9 }, '...eighty-eight...', 2.6)); T.loom(.6, -46, 15); }
  if (i === n - 1) { T.dogs.bark(m, 1, 1); T.after(1.4, () => { const k = T.dogs.by.ketchup; T.dogs.place(k, 2.4, -27); T.dogs.bark(k, 1, 1); T.toast('Something falls in the dark. Ketchup is faster than you are'); m.goal = null; T.next(); }); }
}
function book(T, v) { T.next(); T.talk(v, 'Forty years of names. Here is that week. This one says M, i, and then the ink gives up. Not rubbed out. As if it got tired.', [
  ['Mika?', () => T.talk(v, 'Mika stayed once, when the roof blew off. But Mika writes like a plough. No. Whoever this was left a biscuit tin behind, and Heidi had it out of the window the same night. Nobody has seen it since.', [['Then I will ask Heidi.', T.stop]])],
  ['Did they leave anything?', () => T.talk(v, 'A biscuit tin. Heidi had it out of the window the same night. We have never found it. You could ask her. She will not tell you.', [['She might show me.', T.stop]])]]); }
function ended(T, v) { T.next(); T.talk(v, 'That is all there is. She used to stop there and look at the street, as if it was somebody else\'s turn. Then she would shut the door. I always thought it was a sad way to end a song.', [['Maybe somebody was meant to answer.', () => T.talk(v, 'Then play it somewhere loud. The glass chimes, down the harbour road. You can hear those from anywhere on the island. Under it, probably.', [['I will try.', T.stop]])]]); }
function ask(T) { T.speak('Since the shrines went out. That was a Tuesday. Is it still Tuesday? I left soup on.', [
  ['It has been twenty-six years.', () => { T.S.tale.f.truth = 1; T.speak('Ah. ...Then it will have boiled dry. No, thank you. I would sooner know. It is a long time to be late.', [['What is your name?', () => lost(T)]]); }],
  ['The soup is still warm.', () => { T.S.tale.f.soup = 1; T.speak('Is it? Oh, good. Then I had better not be long. You have a kind face. You are a dreadful liar, I think, but do not stop.', [['What is your name?', () => lost(T)]]); }]]); }
function lost(T) { T.speak('It begins with an M. I had it when I came in. He keeps them, you know. Not from spite. He is so afraid of people leaving without a word. I would go up, but who would do the lamps? And who would I say was calling?', [['I will find out.', () => { T.leaveCave(); T.next(); T.give('ember', 3); T.stop(); }]]); }
function toSumi(T, v) { T.next(); T.talk(v, 'Ask somebody who was a child then. Children see who is in the street. Sumi was one. Sumi remembers that night, everyone has heard about the candle in the paper bag.', [['I will ask Sumi.', T.stop]]); }
function called(T, n) {
  T.people.say(T.player, `${n}!`, 2.2); T.playing = 1; T.player.em = 'wave'; T.player.emT = T.player.emD = 1.9;
  if (n !== 'Mitsu') { T.S.tale.f.wrong = (T.S.tale.f.wrong || 0) + 1; T.after(2.6, () => { T.playing = 0; T.toast({ Mika: 'Far off in the rice, Mika shouts "What?"', Midori: 'Three notes. The song only has room for two', Miki: 'Nothing. But a lamp flickers, as if it was close' }[n]); T.hud(); }); return; }
  const [x, z] = T.lamp(0); T.audio.quiet(60); T.after(2.2, () => { T.sfx.pole(); T.come(x - 1.6, z - 9, x - 1.5, z - 1.3); }); T.after(7.5, () => { T.playing = 0; T.S.tale.f.named = 1; T.speak('Mitsu. Yes. That was it. It is much smaller than I remembered. Would you say it again?', [['Mitsu.', () => { T.audio.lullaby({ voice: 'hum', from: 24, end: 1, chords: 1, v: .15 }); T.next(); T.speak('There. I can hold on to it now. I cannot stop, though. If I put the pole down they go out, and he wakes. There are two hundred and six of them and one of me. That was always the trouble with it.', [['It should not be one of you.', () => { T.stop(); T.away(); }]]); }]]); });
}
function home(T) { T.speak('Mitsu. You say it as if it was easy. ...I can hear rain from here. No, frogs. Go on ahead, I have to fetch my hat. I will be behind you. If I am not, say it again.', [['I will.', () => { T.next(); T.give('lantern', 1); T.stop(); T.leaveCave(); }]]); }
function stay(T) { T.S.tale.f.stay = T.night(); T.next(); T.speak('Then I will stop here. I shall have a chair outside, and tell people they are doing it wrong. Murphy has already picked the spot.', [['Welcome home, Mitsu.', T.stop]]); }
function go(T) { T.S.tale.f.gone = T.night(); T.next(); T.speak(`${T.S.flags.framed ? 'Tome says I may not have the ticket off the wall, and then gave me the money for one.' : T.S.flags.ticket ? 'Tome went for a day and says the far side is damp and wonderful.' : 'Tome has given me a ticket that is forty years old. The boatman says it is still good.'} I will write. I have a great deal of handwriting saved up.`, [['Say hello to the sea.', T.stop]]); }

/* what stays in the journal, chapter by chapter */
export const RECAP = [
  'Shio counted two hundred and seven lamps on an island that has two hundred and six. The extra one was walking. In the north lane you found a dark lamp with a warm wick, and Murphy pleased to see nobody.',
  'Nobody knows who lights the lamps. Everybody is sure it is somebody else. Yuzu has seen them: tall, big hat, long stick.',
  'Murphy showed you the round. Somebody dropped a glove. Ketchup sold it to you.',
  'Tome airs a bed on Fridays and does not know why. The name in the guest book gives up after two letters. Heidi had the biscuit tin.',
  'The song in the lid stops too soon. You played it on the glass, and something under the road knocked twice.',
  'A lamplighter went down to sit with a frightened king, the night the shrines went dark, and has been counting ever since. They have lost their name.',
  'The Hollow keeps whoever is not missed. The end of the song was a name for calling somebody in to supper. You called it up the lane, and Mitsu came.',
  'One person had two hundred and six lamps. Now a few people have a few each.',
  'You told the king that somebody would leave a light on.',
  'Mitsu came up for soup. The two hundred and seventh lamp was yours.',
];
/* Mitsu on the chair outside the tea house */
export const MITSU = ['That one by the well coughs before it catches. Give it a second. It is shy.', 'Haru lights them like somebody nailing down a lid. I have said nothing. I have said nothing twice.', 'I slept until noon. Nobody shouted. I kept waking up to listen to it.', 'Murphy still goes round, you know. He takes Toku now. Somebody has to train them.', 'I counted, out of habit. Yuzu does the short ones on tiptoe.', 'He is quiet tonight. I went and listened at the well. I said goodnight. It seemed only fair.', 'Tome puts out two spoons. I only need the one. I have not mentioned it.', 'Say it once more before you go? ...Thank you. It fits better every time.'];
/* and by post: [nights after leaving, letter] */
export const LETTERS = [[1, 'The boat has eleven lamps and nobody trims them. I have spoken to the captain. The captain has spoken to me. There are now eleven very good lamps.'], [3, 'I have seen the sea with nothing on it. It is a great deal of dark, and none of it wanted anything from me. I slept like a stone.'], [6, 'There is a town here with electric light. It comes on all at once, and nobody gets to say goodnight to it. I would not swap. Please tell Murphy the dogs here are ordinary.'], [10, 'I told a child on the quay that I used to light an island. The child asked who does it now. I said, everyone. I have been smiling about that since Tuesday.']];
/* how the town talks about it, afterwards */
export const AFTER = ['I did four lamps tonight. FOUR. My arms.', 'You do the odd ones, I do the even ones. That was the deal.', 'Mine went out. I blew on it by mistake. Do not tell Shio.', 'I never looked up before. They are all slightly different.', 'Goodnight, lamp. ...What? Everyone does it.'];

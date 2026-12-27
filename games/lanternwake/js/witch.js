/* Nettle, who shouts in the square, and what she is shouting about. (Spoilers below.)
   Progress is each player's own, like the other story. Friends can walk into the last part together and fight side by side. */
import * as THREE from 'three';
import { Crowd } from './chars.js';
import { surf } from './gfx.js';
import { nettleGeo, enjuGeo, cartGeo, cupGeo, woodKit } from './wood.js';
import { FOLK } from './folk.js';
import { ic } from './icons.js';
import { CART } from './places.js';
import { hyp } from './mb.js';

const pick = a => a[Math.random() * a.length | 0];
const SHOUT = ['There is a MURDERER on this island!', 'Three gone! THREE! And you are buying noodles!', 'They did NOT take the early ferry!', 'Count your guests! Count them TWICE!', 'You! Yes, you. Do not walk home alone.', 'The kettle KNOWS what it did!', 'I am not mad! The frog agrees with me!', 'Ask who waved them off! ASK!'];
const PASS = ['Evening, Nettle.', 'She was like this last week, too.', 'Did somebody bring her some soup?', 'Lovely hat, though.', 'Mind the witch, dear.', 'A murderer! Here! Imagine.', 'Yes, yes. A murderer. Of course.'];
/* everyone has an explanation */
const NO = {
  haru: 'A murderer? Here? I lock my hammers up at night, and that is only because of Yuzu.', sumi: 'Oh, poor Nettle. Last spring it was the moon that was following her. Although... no. No, it is silly.',
  tome: 'Three guests left without breakfast, yes. People do, dear. They catch the early ferry. The tea seller waved them off, so kind.', kaji: 'Early ferry? I am out on the water all night. I never see one. ...I am probably asleep.',
  yuzu: 'She gave me a frog and told me to trust the frog. I DO trust the frog. The frog does not like the tea man.', ren: 'She would make a wonderful song. A sad one. I would change the ending so that somebody listens.',
  ibo: 'A worried mind rings like a cracked bell. One should still ask what cracked it. I have not. Perhaps I ought to.', mika: 'Folk go missing in stories. Here they go home. Everybody leaves in the end, I suppose, some of them quicker.',
  toku: 'I have the gate. Nobody has gone out of it in a week who did not come back in. ...Then they took the ferry. Obviously.', nori: 'Murder is terrible for trade, so I have decided against it. Next question.',
  shio: 'The early ferry? I count every boat that passes my light. There is no... hm. I must have missed one. I never miss one.', aoi: 'She is not wrong. I have three new neighbours. They are very quiet, and they still have their coats on.',
};
/* and afterwards, everyone is sorry */
const SORRY = {
  haru: 'I have made her a door bolt. Three of them. I should have listened the first time.', sumi: 'I almost said something. I said "no, it is silly". I think about that a lot.', tome: 'Three breakfasts I put away. I waved at that man every morning. Nettle eats here now, and she does not pay.',
  kaji: 'There never was an early ferry. I KNEW it. I knew it and I went back to sleep.', yuzu: 'The frog KNEW. Nobody asks the frog.', ren: 'I wrote the song. In the end somebody does listen. I did not have to change anything.', ibo: 'Three bells, for three travellers. And one for the rest of us, who had such good explanations.',
  mika: 'I take her a bag of rice on Sundays. She checks it. Then she checks me.', toku: 'I laughed. You stood there with three dead people\'s things in your hands, and I laughed. It will not happen again.', nori: 'He owed me for forty tins. I sold him the tins. I do not sleep very well.',
  shio: 'I had it in my own book. No boat, three nights running. I wrote "must have missed one".', aoi: 'They have taken their coats off now. One of them is teaching me cards. Thank you.',
};
const CLUE = [['an early ferry ticket', 'A ticket for the early ferry. It was never stamped.'], ['a hat and a scarf', 'A straw hat, and a scarf. Somebody packed for a holiday. You put them in your bag quickly and tell nobody the colour.'], ['a tin of tea', 'A tea tin, half full, and one cup. The label says SLEEP WELL. It smells of almonds.']];
const CH = ['The witch in the square', 'Three explanations', 'Things people do not leave behind', 'Somebody who listens', 'The early ferry', 'The heart of the Gloamwood'];
const RECAP = ['An old woman in a pointed hat says there is a murderer on the island. She has been saying it for a week. Nobody is listening.', 'Everyone had a reason why it could not be true. They were good reasons. They were all different.', 'Three travellers left three things in the Gloamwood: a ticket nobody stamped, a hat and scarf, and a tin of tea.', 'Toku laughed. Enju, who sells the tea, did not. Enju knew what colour the scarf was.', 'Nettle was gone. Her cup was still warm. The note said she had taken the early ferry.', 'There was a murderer on the island. Nettle had been right the whole time, about everything, including the frog.'];
export const mendWitch = S => { const w = S.witch && typeof S.witch === 'object' && !Array.isArray(S.witch) ? S.witch : {}, arr = v => Array.isArray(v) ? v : []; S.witch = { at: Math.max(0, Math.min(9, w.at | 0)), asked: arr(w.asked).filter(i => FOLK[i]), clues: [...new Set(arr(w.clues).filter(i => CLUE[i]))], done: +w.done || 0, sorry: arr(w.sorry).filter(i => FOLK[i]) }; };

export function initWitch(G) {
  const { S, world, player, people, audio, sfx, sparks, toast, banner, save, hud, sky } = G; mendWitch(S); const Z = S.witch;
  const dist = (x, z) => hyp(player.x - x, player.z - z), snap = (x, z) => world.snap(x, z) || [x, z], bubs = document.getElementById('bubs');
  const SQ = snap(-2.8, 20.6), cartAt = [CART.x, CART.z], TEA = snap(CART.x - .1, CART.z + 1.15);
  const actor = (id, geo, f, s) => { const el = document.createElement('div'); el.className = 'tag'; bubs.append(el); return { id, geo, f: { look: ['person'], plain: true, ...f }, c: new Crowd(geo, 1, world.scene), x: 0, z: 0, y: 0, ry: 0, face: 0, s, on: false, ph: 0, o: {}, el, arm: 0, em: 0 }; };
  const N = actor('nettle', nettleGeo(), { n: 'Nettle', job: 'Witch' }, 1.1), E = actor('enju', enjuGeo(), { n: 'Enju', job: 'Tea seller' }, 1.16), ACT = [N, E];
  const still = (geo, x, z, ry) => { const m = new THREE.Mesh(geo, surf('solid', { nocut: true })); m.position.set(x, world.groundY(x, z), z); m.rotation.y = ry; m.castShadow = m.receiveShadow = true; world.scene.add(m); return m; };
  const cart = still(cartGeo(), ...cartAt, 0), left = still(cupGeo(), ...SQ, .4); cart.scale.setScalar(.92);
  const say = (v, text, o) => { v.ry = Math.atan2(player.x - v.x, player.z - v.z); player.ry = Math.atan2(v.x - player.x, v.z - player.z); people.scene(v, text, o); }, stop = () => people.stop();
  const step = (n, done) => { if (Z.at >= n && !done) return; const was = Z.at; Z.at = n; if (n > 1 && n !== 2 && n !== was) { sfx.shrine(); toast('Written in your journal'); } save(); hud(); };
  const items = () => Z.clues.length;

  /* ---- what is said ---- */
  function nettle() {
    if (Z.done) return say(N, pick(['You listened. You. Out of all of them. I shall put you in the will. You get the frog.', 'I sell his tea now. I drink the first cup of every pot. In front of them. Slowly.', 'Take care in the Gloamwood. It likes you. I told it to.', 'They say good evening to me now. It is EXHAUSTING.']), [['Good night, Nettle.', stop]]);
    if (Z.at === 0) return say(N, 'You stopped. Nobody stops. Quick, listen, before you decide I am mad. There is a murderer on this island.', [
      ['Go on.', first], ['Have you slept?', () => say(N, 'Not since Tuesday. Would YOU? Listen.', [['I am listening.', first]])], ['You are mad.', () => say(N, 'That is what they said about the frog. And who was right about the frog? Listen!', [['Fine. Listening.', first]])]]);
    if (Z.at === 1) return say(N, `Ask them! Ask three of them where the travellers went. You will get three different answers. (${Math.min(3, Z.asked.length)}/3)`, [['I am asking.', stop]]);
    if (Z.at === 2) return say(N, 'Three people, three stories! That is what a lie sounds like when everybody helps carry it. We need something they can HOLD.', [
      ['Where would I look?', () => say(N, 'The Gloamwood, west, off the forest road. That is where the footprints go. Two people in, one person out. Bring back whatever does not belong to a tree.', [['And if I find something?', () => say(N, 'Then I was right, and I will be so angry, and so relieved. Do not go hungry. And do not drink anything anybody gives you.', [['I will be careful.', () => { step(3); stop(); }]])]])]]);
    if (Z.at === 3) return say(N, `The Gloamwood. Look for what does not belong to a tree. (${items()}/3)`, [['Still looking.', stop]]);
    say(N, Z.at === 4 ? 'A ticket nobody stamped. A hat. A TIN. Take them to Toku at the gate. He has a sword and a very small imagination, but he has a sword.' : 'Did they listen? No. No, look at your face. ...Go and ask the tea seller who bought that tin, then. I will stay here, where there are people.', [['I will.', stop]]);
  }
  const first = () => say(N, 'Three travellers this week. Each one had a room, a bag, and a return ticket. Each one gone by morning. "Oh, they took the early ferry." Every single time!', [
    ['So they took the early ferry.', () => say(N, 'I went down to the harbour to wave. There IS no early ferry.', [['...Oh.', ask]])], ['Who told you that?', () => say(N, 'EVERYBODY told me that. Nobody knows who told THEM. And I went down to look. There is no early ferry.', [['...Oh.', ask]])]]);
  const ask = () => say(N, 'You felt that, did you not? A little cold one, down the back. Good. Now go and ask three of them. See how sure they are.', [['I will ask around.', () => { step(1); stop(); toast('Ask three neighbours about the travellers'); }]]);
  function enju() {
    if (Z.at === 5) return say(E, 'Good evening, friend. You look as if you have been carrying something heavy. Sit. The first cup is always free.', [
      ['Nettle says people are vanishing.', () => say(E, 'Ah, Nettle. She means so well. I take her a cup every night, you know. It is a lonely thing, to be frightened of a place where everybody loves you.', [['I found their things.', tin]])], ['Who bought this tin?', tin]]);
    if (Z.at < 5) return say(E, pick(['Good evening. Jasmine, barley, or something to help you sleep?', 'You are new here! And travelling alone? How brave.', 'Everyone sleeps so well after my tea. I am very proud of that.', 'Such a friendly island. Nobody ever asks where you are going.']), [
      ['Do you know Nettle?', () => say(E, 'The dear old thing with the hat? Do be kind to her. She has nobody, and she does get... ideas. I always take her a cup.', [['That is good of you.', stop]])], ['Have you seen the travellers?', () => say(E, 'The three who left this week? Lovely people. I waved them off myself. The early ferry, you know.', [['Right. The early ferry.', stop]])], ['Not tonight.', stop]]);
    say(E, 'Closed for tonight, I am afraid.', [['Good night.', stop]]);
  }
  const tin = () => say(E, 'One of mine! How careless of them. And that poor straw hat, and the red scarf with it. It is so easy to lose things in the dark, when one is in a hurry for a ferry.', [
    ['I never said the scarf was red.', () => say(E, '...Did you not?', [['No.', () => say(E, 'Then I must have seen it when I waved goodbye. You are tired, friend. You look so tired. Do drink your tea.', [['I am not thirsty.', cold]])]])], ['Thank you. I should go.', cold]]);
  const cold = () => say(E, 'As you like. Do give my love to Nettle. I was just about to take her a cup.', [['(Go. Go now.)', () => { step(6); stop(); E.hold = false; audio.hush(12); G.eerie.pulse(.6, 14); banner('Find Nettle'); }]]);
  function toku(v) { people.scene(v, 'A ticket. A hat. A tin of tea. Friend, this is what we call "lost property". There is a box for it.', [
    ['Three people are missing!', () => people.scene(v, 'Three people went home! On the early ferry! Ha! Forgive me. It is just, she has you doing it now, too.', [['Did YOU see the ferry?', () => people.scene(v, 'I... watch the gate. The tea seller sees them all off. Go and ask Enju. A nicer person you will not meet.', [['I will do that.', () => { step(5); stop(); }]])]])]]); }
  function note() { sfx.open(); G.openPanel('A cup, still warm', '<p>Nettle\'s hat is on the ground. She sleeps in that hat.</p><p>There is a note under the cup, in very neat handwriting:</p><p style="font:500 21px/1.5 var(--kiwi);color:#a8321f">I have taken the early ferry.<br>Do not look for me. N.</p><p>There are two sets of footprints. They go west.</p><button class="big" id="wgo">Go after them</button>', () => document.getElementById('wgo').onclick = () => { G.closePanel(); step(7); toast('The Gloamwood. Follow the candles to the far end'); }); }
  function free() { say(N, 'You came. You CAME. I have been telling him for an hour that somebody would, and I did not believe a word of it myself.', [
    ['You were right. All along.', () => say(N, 'I was, was I not? ...Say it again. Slower.', [['You were right, Nettle.', home]])], ['Are you hurt?', () => say(N, 'He made me tea. I said "after you". He did not care for that. Nobody EVER says "after you".', [['Let us go home.', home]])]]); }
  function home() { stop(); Z.at = 9; Z.done = sky.night || 1; S.coins += 300; N.on = false; save(); G.goSurface(SQ[0] + 1.6, SQ[1] + 1.4); G.after(1.6, () => { audio.lullaby?.({ voice: 'hum', end: 1, chords: 1, v: .10 }); banner('Nettle was right'); sfx.shrine(); toast(`${ic('coin')} +300, collected by people who are very sorry`); for (let i = 0; i < 6; i++) G.after(1 + i * .8, () => world.firework(sparks, player.x - 10 + i * 4, player.z - 14, i % 2 ? 0xb06cff : 0xffc070)); }); G.after(5, () => toast(`${ic('witch')} <b>Nettle's hat</b> is in your wardrobe. She has a spare`)); G.after(9, () => toast('Nettle has had a word with the Gloamwood: you pick one more of everything there')); }

  /* ---- the last part ---- */
  let met = null, talked = false; const foe = () => G.level?.zombies.find(z => z.type === 'enju');
  function clearing(dt) {
    const L = G.level, z = foe(); if (met !== L) { met = L; talked = false; const [x, q] = [L.down.x + 2.6, L.down.z + 1.4]; Object.assign(N, { x, z: q, y: 0, ry: .2, face: .2 }); }
    N.on = !Z.done && Z.at >= 7; if (!z || !z.calm) return; const d = dist(z.x, z.z);
    if (Z.at === 7 && !talked && d < 9.5 && !people.cur) { talked = true; player.inv = Math.max(player.inv, 2); E.x = z.x; E.z = z.z; audio.hush(20);
      const fight = () => { stop(); L.rouse(); sfx.slam(); banner('Enju, the tea seller'); };
      const shoes = S.mourn?.named?.includes('pim') || S.mourn?.met?.includes('pim'), last = () => say(E, 'They were. And in all that time I was the only one on this island who asked them a single question. Do think about that, when you are home in the warm.', [...(shoes ? [['You set her shoes side by side.', () => say(E, 'One does not put somebody to bed in their shoes. ...Pim. Yes. She told me her name, too. I tell them all goodnight by name. Which of you did that?', [['(Raise your lantern)', fight]])]] : []), ['(Raise your lantern)', fight]]);
      const cost = () => say(E, 'I took him some company. Only one. Somebody nobody was waiting for. I always ask first. Who knows that you are here? Who will miss you? And the lamps stayed lit. You are all so proud of your quiet nights. You might have wondered what they cost.', [['They were people.', last]]);
      const why = () => say(E, 'You sleep well here, do you not? Everyone does. It was not always so. There is somebody under the hill who shouts when he is lonely. The autumn I came, the lamps went out street by street, and nobody closed their eyes for a month.', [['What did you do?', cost]]);
      const end = () => say(E, 'Everyone loves me, you see. That is the whole trick. Who would you tell? They would only say you had been listening to Nettle.', [['I believe Nettle.', () => say(E, 'Yes. That is the trouble with you. ...Your tea is getting cold, friend.', [['Why? Why them?', why], ['(Raise your lantern)', fight]])], ['Why did you do it?', why]]);
      say(E, 'You came all this way. In the dark! And I had only just put the kettle on.', [['Where is Nettle?', () => say(E, 'Resting. She was so tired of nobody believing her. They are all so tired, the ones who travel alone. I help them sleep.', [['There is no early ferry.', end]])], ['It was you.', end]]);
    } else if (Z.at !== 7 && d < 6) L.rouse();
  }
  /* called by the main game when he goes down, whoever struck the blow */
  function won(z) { banner('The wood takes him'); toast('Roots close over the lantern, the tray and the knife. Then it is only a wood'); audio.hush(6); sfx.fall(2); sparks.burst(z.x, 1, z.z, 0x8f6bff, 80, 3.4, 1.6, .24, 1); if (Z.at === 7) { Z.at = 8; save(); hud(); } }

  /* ---- things in the wood ---- */
  let clues = [], floor = null;
  function lay(L) { clues = []; if (Z.at !== 3 || L.wild !== 'wood') return; const K = woodKit(), left = [0, 1, 2].filter(i => !Z.clues.includes(i)), at = L.place(left.length, .15, .8); left.forEach((i, n) => { const p = at[n]; if (!p) return; const m = new THREE.Mesh(K.clue[i], surf('solid', { nocut: true })); m.position.set(p.x, 0, p.z); m.scale.setScalar(1.15); m.castShadow = true; m.rotation.y = i * 2; L.scene.add(m); clues.push({ ...p, i, m }); }); }
  function find(c) { clues.splice(clues.indexOf(c), 1); c.m.removeFromParent(); Z.clues.push(c.i); sfx.wick(); audio.hush(7); G.eerie.pulse(.4, 6); toast(CLUE[c.i][1]); player.em = 'bow'; player.emT = player.emD = 1.2; if (items() >= 3) { step(4); G.after(3, () => toast('Three things. Three travellers. Take them to Toku')); } save(); hud(); }

  /* ---- every frame ---- */
  let call = 3, tagT = 0, seen = '';
  function draw(v, dt, t) {
    const home = G.level ? G.level.scene : world.scene; if (v.on && v.c.m.parent !== home) home.add(v.c.m); v.c.begin();
    if (v.on && G.mode !== 'inside' && hyp(v.x - G.camera.position.x, v.z - G.camera.position.z) < 75) {
      if (dist(v.x, v.z) < 7 || people.cur === v) v.ry = Math.atan2(player.x - v.x, player.z - v.z); let a = v.ry - v.face; a = Math.atan2(Math.sin(a), Math.cos(a)); v.face += a * Math.min(1, dt * 5); v.y = G.level ? 0 : world.groundY(v.x, v.z);
      const talk = people.cur === v && people.talking, wild = v === N && !Z.done && !G.level, o = v.o; v.em = Math.max(0, v.em - dt); const loud = v.em > 0 ? 1 : 0; v.arm += ((loud ? 1.9 + Math.sin(t * 9) * .35 : talk ? .5 + Math.sin(t * 3.2) * .3 : v === E ? .32 : .12) - v.arm) * Math.min(1, dt * 7);
      o.yaw = talk ? Math.sin(t * 2.2) * .1 : wild ? Math.sin(t * 1.3) * .5 * Math.max(0, Math.sin(t * .37)) : Math.sin(t * .5) * .12; o.pitch = loud ? -.16 : talk ? Math.sin(t * 3.7) * .06 : Math.sin(t * .8) * .04; o.left = loud ? 1.6 + Math.sin(t * 11) * .4 : v === E ? .5 : talk ? .3 + Math.sin(t * 2.4) * .25 : .06; o.mouth = talk || loud ? .5 + .5 * Math.sin(t * 16) * Math.sin(t * 6.7) : 0;
      v.c.put(v.x, v.y + (loud ? Math.abs(Math.sin(t * 8)) * .07 : 0), v.z, v.face, v.s, t * .3, 0, v.arm, 0, wild ? Math.sin(t * 1.9) * .05 : .02, o);
    } v.c.end();
  }
  let api = {};
  function update(dt, t, live) {
    const L = G.level; if (L !== floor) { floor = L; clues.length = 0; if (L?.wild) lay(L); }
    if (L) { E.on = false; N.on = false; if (L.wild === 'heart') clearing(dt); }
    else { N.on = Z.at < 6 || !!Z.done; E.on = Z.at < 6; if (!people.cur) { [N.x, N.z] = Z.done ? TEA : SQ; [E.x, E.z] = TEA; } api.stand?.(); left.visible = !Z.done && Z.at >= 6 && Z.at < 8; cart.visible = dist(...cartAt) < 70;
      /* she shouts, somebody answers her, nobody stops */
      if (live && N.on && !Z.done && !people.cur && !people.still && dist(N.x, N.z) < 17 && (call -= dt) < 0) { call = 9 + Math.random() * 5; N.em = 1.9; people.say(N, pick(SHOUT), 4); if (dist(N.x, N.z) < 12) audio.from(N.x, N.z, () => sfx.tick(), 14); const p = world.npcs.filter(n => hyp(n.x - N.x, n.z - N.z) < 9 && !n.hold)[0]; if (p) G.after(3.4, () => { if (!people.cur && G.mode === 'surface') { p.hold = 2.6; people.say(p, pick(PASS), 3); } }); } }
    if (people.cur === N || people.cur === E) player.inv = Math.max(player.inv, 1);
    if (dt) for (const v of ACT) draw(v, dt, t);
    for (const v of ACT) { const near = v.on && G.mode === 'surface', k = v.f.n + (want(v) ? '!' : ''); if (near && v.tk !== k) { v.tk = k; v.el.innerHTML = `${want(v) ? '<i>!</i>' : ''}${v.f.n}`; } people.pin(v.el, v.x, v.y + 1.75 * v.s + (v === N ? .62 : .28), v.z, near && live && !people.cur && dist(v.x, v.z) < 13 && !people.busy(v)); }
  }
  const want = v => v !== N && v !== E ? !v.f.n || v.f.n === 'A traveller' : v === N ? [0, 2].includes(Z.at) : Z.at === 5;
  function prompt() {
    if (people.cur) return null; const L = G.level;
    if (L) { if (Z.at === 8 && N.on && dist(N.x, N.z) < 3) return ['Untie Nettle', free]; const c = clues.find(c => dist(c.x, c.z) < 1.9); if (c) return [`Look at ${CLUE[c.i][0]}`, () => find(c)];
      /* the path the footprints took opens at the far end of the wood, for whoever is looking for her */
      if (L.wild === 'wood' && Z.at === 7 && dist(L.down.x, L.down.z) < 2.6) return ['Follow the two sets of footprints', () => G.goDown(700 + G.gloam.tier(true))]; return null; }
    if (G.mode !== 'surface') return null;
    if (N.on && dist(N.x, N.z) < 2.4) return [Z.at || Z.done ? 'Talk to Nettle' : 'Talk', nettle];
    if (E.on && dist(E.x, E.z) < 2.4) return [Z.at === 5 ? 'Ask Enju about the tin' : 'Talk', enju];
    if (left.visible && Z.at === 6 && dist(...SQ) < 2.4) return ['Pick up the cup', note];
    return null;
  }

  /* ---- hooks: a new line for the neighbours, a page in the journal, a marker on the map ---- */
  const ext0 = people.ext, news0 = people.extNews, story0 = people.story, bold = s => `<b class="new">${s}</b>`;
  people.ext = v => { const o = ext0?.(v) || [];
    if (Z.at === 1 && !Z.asked.includes(v.id)) o.push([bold('Where did the three travellers go?'), () => { Z.asked.push(v.id); if (Z.asked.length >= 3) { step(2); toast('Three people, three explanations. Tell Nettle'); } save(); hud(); people.back(NO[v.id]); }]);
    if (Z.at === 4 && v.id === 'toku') o.push([bold('Show him the three things'), () => toku(v)]);
    if (Z.done && !Z.sorry.includes(v.id)) o.push([bold('About Nettle...'), () => { Z.sorry.push(v.id); people.react(v, 'bow'); save(); people.back(SORRY[v.id]); }]); return o.length ? o : null; };
  people.extNews = v => !!news0?.(v) || (Z.at === 4 && v.id === 'toku');
  const chap = () => Z.done ? 6 : [0, 1, 1, 2, 3, 3, 4, 5, 5][Z.at];
  people.story = () => { const a = story0?.(); if (!Z.at) return a; const c = chap(), q = quest(); return { n: a?.n || '', html: `${a?.html || ''}<h3>Nettle ${c}/6</h3>${!Z.done ? `<div class="row"><div class="m">${CH[c] || CH[5]}<small>${q ? q[1] : ''}</small></div></div>` : ''}${RECAP.slice(0, c).map((r, i) => `<div class="row"><div class="m">${CH[i]}<small>${r}</small></div></div>`).reverse().join('')}` }; };
  function quest() {
    if (Z.done || !Z.at) return null; const n = items(); return [null, ['Three explanations', `Ask three neighbours where the travellers went (${Math.min(3, Z.asked.length)}/3).`], ['Tell Nettle', 'Three people, three different stories. Nettle is in the square.'], ['What does not belong to a tree', `Search the Gloamwood, off the forest road in the west, for what the travellers left behind (${n}/3).`], ['Lost property', 'Show the three things to Toku, the gate warden.'], ['Somebody who listens', 'Toku says to ask Enju, the tea seller on the main street. Everybody likes Enju.'], ['Find Nettle', 'Something was wrong with that. Go back to the square. Hurry.'], ['The early ferry', G.level?.wild === 'heart' ? 'There is a lantern in the clearing, and somebody pouring tea.' : G.level?.wild ? 'Two sets of footprints follow the candles to the far end of the wood.' : 'Two sets of footprints go west, into the Gloamwood.'], ['Nettle', 'She is at the back of the clearing. Untie her.']][Z.at]; }
  const toka = () => { const v = people.by.toku; return v.hidden ? null : [v.x, v.z]; };
  function goal() { const L = G.level; if (Z.done) return null; if (L) { if (L.wild === 'wood' && Z.at === 7) return [L.down.x, L.down.z]; if (Z.at === 8) return [N.x, N.z]; if (L.wild === 'wood' && clues.length) { const c = clues.reduce((a, b) => dist(a.x, a.z) < dist(b.x, b.z) ? a : b); return [c.x, c.z]; } return null; } const g = G.W.WOOD; return [null, null, SQ, [g.x, g.z], toka(), TEA, SQ, [g.x, g.z], [g.x, g.z]][Z.at] || null; }
  return api = { cast: { actor, ACT }, stand: null, prompt, update, won, quest, Z, N, E, SQ, TEA, get clues() { return clues; }, step, dots: () => { const g = goal(); return g ? [[g[0], g[1], '#c48bff']] : []; }, blessed: () => !!Z.done, foe };
}

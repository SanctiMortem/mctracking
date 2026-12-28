/**
 * The playing board for combat (docs/design/combat/play.html): one phone that plays the eight scenes and answers to the
 * finger, the same scene at two other sizes, the open questions drawn both ways, where the live lane drifted from the
 * pick, and the list the build is checked against.   node docs/design/combat/src/play.mjs
 */
import fs from 'node:fs';
import { cd, row, bar, phone, kitCss, SEATS } from './kit.mjs';

const read = (f) => fs.readFileSync(new URL(f, import.meta.url), 'utf8');
/** id: [cast key, owner, power, toughness, keywords, pile] */
const CARDS = {
  shaman: ['shaman', 'me', 2, 2, ''], knight: ['knight', 'me', 2, 2, 'first strike'], hellkite: ['hellkite', 'me', 6, 6, 'flying'], atarka: ['atarka', 'me', 6, 4, 'flying trample'],
  tyrant: ['tyrant', 'me', 6, 5, 'trample'], viper: ['viper', 'me', 1, 1, 'deathtouch'], goblin: ['goblin', 'me', 1, 1, '', 7],
  shinobi: ['shinobi', 'ana', 5, 4, 'menace'], goldspanA: ['goldspanA', 'ana', 4, 4, 'flying'], celebrant: ['celebrant', 'ana', 4, 1, ''], strix: ['strix', 'ana', 1, 1, 'flying deathtouch'], a7: ['a7', 'ana', 3, 2, ''], spirit: ['spirit', 'ana', 1, 1, 'flying', 4],
  b1: ['b1', 'beto', 6, 6, ''], b2: ['b2', 'beto', 4, 2, ''], b4: ['b4', 'beto', 3, 3, ''],
  c1: ['c1', 'caro', 4, 4, 'flying'], c2: ['c2', 'caro', 3, 4, 'flying'], c3: ['c3', 'caro', 2, 1, ''],
};
const DEF = Object.fromEntries(Object.entries(CARDS).map(([id, [, own, p, t, kw, n]]) => [id, { own, p, t, kw, n: n ?? 0 }]));
const card = (id, as = id) => `<div class="k" data-id="${as}">${cd({ k: CARDS[id][0], pt: `${CARDS[id][2]}/${CARDS[id][3]}` }, 44)}<u class="pl" style="display:none"></u></div>`;
const LOCK = '<svg viewBox="0 0 10 12" width="8" height="10"><path d="M2.5 5V3.5a2.5 2.5 0 0 1 5 0V5M1.5 5h7v6h-7z" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/></svg>';
const stage = () => `<div class="stg"><div class="rest-op">${row(SEATS.ana.rest[1], 30)}${row(SEATS.ana.rest[0], 30)}</div><div class="rest-me">${row(SEATS.gabo.rest[0], 30)}${row(SEATS.gabo.rest[1], 30)}</div>
<div class="hnd"><span class="cl">Commander</span><span class="hp">Hand · 5 ⌃</span><i class="cb0"></i><i class="hf0"></i></div>
<div class="glow"></div><div class="hl h1"></div><div class="hl h2"></div><div class="grip"></div><div class="lock">${LOCK}</div>
${Object.keys(CARDS).map((id) => card(id)).join('')}${card('goblin', 'goblin@')}<div class="strip"></div></div>`;
const dev = (id, scene, o = {}, size = 'p375', h = 0) => {
  let html = phone({ size, turn: 'gabo', largeRows: [], mineRows: [], small: [], hand: false, noSplit: true, over: stage(), bar: 'dim' });
  if (h) html = html.replace(/height:\d+px/, `height:${h}px`);
  return `<div class="dev" id="${id}" data-scene="${scene}" data-o='${JSON.stringify(o)}'><div class="devw" data-max="${o.max ?? 1}">${html}</div></div>`;
};
/** The mark for "it dies": a small skull (the owner, 2026-12-28: no dagger). Filled is what the app can ship today (Ionicons "skull"); outline is the other weight. */
const SKD = 'M8 1.5c-3.3 0-5.5 2.3-5.5 5.2 0 1.8.8 3.1 2 3.9v2.4c0 .6.4 1 1 1h5c.6 0 1-.4 1-1v-2.4c1.2-.8 2-2.1 2-3.9 0-2.9-2.2-5.2-5.5-5.2z', SKE = 'M5.8 6a1.4 1.4 0 1 0 0 2.8 1.4 1.4 0 0 0 0-2.8zm4.4 0a1.4 1.4 0 1 0 0 2.8 1.4 1.4 0 0 0 0-2.8zM7.3 11.8h1.4L8 10.3z';
const skull = (w, outline = false) => `<svg class="sk" viewBox="0 0 16 16" width="${w}" height="${w}">${outline ? `<path d="${SKD}" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="${SKE}" fill="currentColor"/>` : `<path fill="currentColor" fill-rule="evenodd" d="${SKD}${SKE}"/>`}</svg>`;
const markStrip = (label, alt, o) => `<div><figcaption><b><i class="${alt ? 'alt' : ''}">${label}</i>${o ? 'Outline' : 'Filled'}</b></figcaption><span class="chip">4${skull(13, o)}</span><span class="chip" style="font-size:17px;line-height:22px">4${skull(16, o)}</span><span class="hint">Tap who takes one more · ${skull(12, o)} it dies</span><span class="crd" style="color:#e8ecf4">${cd({ k: 'shinobi', pt: '5/4' }, 44)}${skull(24, o)}</span></div>`;
const B = (s) => bar(`<${s.slice(1)}`);
const BARS = {
  mine: B('<span class="bt pt">End turn</span><span class="bt go au" data-act="combat"><span>Next step<small>to combat</small></span></span>'),
  mine2: B('<span class="bt pt">End turn</span><span class="bt go au"><span>Next step<small>to the end step</small></span></span>'),
  attack: B('<span class="bt f1" data-act="none">No attack</span><span class="bt f1 au" data-act="go">Attack with %N</span>'),
  block: B('<span class="bt f1" data-act="block">No blocks</span><span class="bt f1 au" data-act="block">Block with %N</span>'),
  wait: B('<span class="bt f1 off">Waiting for the others</span>'),
  waitAna: B('<span class="bt f1 off">Waiting for Ana</span>'),
  toBlock: B('<span class="bt pt">End turn</span><span class="bt go au" data-act="toblock"><span>Next step<small>to blockers</small></span></span>'),
  passDmg: B('<span class="bt pt">Pass<br>this turn</span><span class="bt go vi"><span>Pass<small>to combat damage</small></span></span>'),
  pass: B('<span class="bt pt">End turn</span><span class="bt go au" data-act="deal"><span>Next step<small>to combat damage</small></span></span>'),
  divide: B('<span class="bt f1" data-act="again">Start over</span><span class="bt f1 au" data-act="deal">Deal damage</span>'),
  dim: bar('dim'),
};

/** The eight scenes: [id, tab, title, what happens, lasts, what moves, what is drawn again, the budget] */
const SC = [
  ['open', '1 The line opens', 'The turn moves to combat and the line opens',
    'The gold line parts into two hairlines and the light grows between them, upward into the far half. The far half is divided by opponent, top to bottom: each opponent has their own part, with their creatures above and their part of the lane below, and a fine line between one opponent and the next. Their lands fold into a count. Your half does not move. The track on the lane says which step this is and which comes next.',
    '0.32 s', 'The upper hairline, the light, one fade for lands and small boards, and one small picture per opposing creature travelling to its place (17 here). Past 24 opposing creatures they fade in where they stand instead of travelling.',
    'The table once, for the new layout. None of your cards. None of their board cards: the places hold light pictures (art, numbers, pile count), not full cards.',
    '<span class="brk">Needs a line of its own in the budget.</span> “A combat starting: 4 cards” holds for full cards, but the pictures in the places are new: one per opposing creature, once, never again while you choose.'],
  ['attack', '2 Send attackers', 'Drag a creature to the player it attacks',
    'Dragging the card is for attackers. The card itself follows the finger; the opponent’s part under it lights; let go and it settles in that opponent’s part of the lane, with the total above. A pile gives one token per drag, then − + All under it. Drag a card back to your side, or tap it in the lane, and it goes home. “+ All” sends everything that can attack at that player.',
    'The card is under the finger at once; 0.22 s to settle after the drop', 'One card, on the interface thread, while it is dragged. One light behind the player under it.',
    'Per creature sent: its own card and the place’s total. The empty slot it leaves is already there.',
    'Holds: “one creature picked: 3 cards”. Nothing is asked of the engine while the finger moves; which players can be attacked is known when the question arrives.'],
  ['three', '3 Three at once', 'Everything attacks, at three players',
    'Each opponent’s part takes what is sent there. Cards in a full part overlap from the left and keep their size. “Attack with N” declares; the track stays on Attackers until you press “Next step, to blockers”, and then it moves and names who is choosing.',
    '0.22 s per creature; the button is one tap', 'As scene 2. “+ All”: every creature that goes travels together, no stagger.',
    '“+ All” with 14 creatures: each of them once.', 'Holds: 26 for “+ All here” with 14 creatures, the figure of today.'],
  ['defend', '4 You are attacked', 'Wait for the attackers, then draw a line to block',
    'The line opens when Ana’s attackers step begins, and says so: “Attackers · Ana”, “Ana is choosing attackers, you block next”. A try to block now is answered in the lane: not yet, and what comes first. When she declares, her attackers come down into the far row and the track moves to Blockers. To block you draw a line from your creature to an attacker; the card does not follow the finger. When the line lands, your creature steps into the place in front of that attacker, nearest you. A block that is not allowed is refused with one word; menace shows “needs 2”.',
    '0.32 s to open; 0.22 s per block; a refusal word stays 1.1 s; the “not yet” answer 2.4 s', 'The opening as scene 1, plus one card per attacker. While you draw: one line, on the interface thread. Then one card steps in.',
    'Per block: the blocker, the place’s number, the count line. The attackers are not drawn again.',
    'Holds: “one blocker picked: 3 cards”. The engine’s block plan is asked once per change, 3 to 4 ms today.'],
  ['blocked', '5 They block you', 'Their blockers stand beyond your attackers',
    'While she chooses, the track reads “Blockers · Ana” and the button is off: “Waiting for Ana”. When the blocks arrive the lane grows a second row on the far side. Each blocker comes down from its owner’s place to stand beyond the attacker it blocks: yours nearest you, theirs in front of it, the same way round as when you block. Where nobody blocks, the number that gets through stands in the empty place.',
    '0.28 s', 'The upper hairline and the light (the lane grows upward), the remaining pictures in the places shrink a size, one card per blocker.',
    'The lane’s fights once. Your half not at all.',
    '<span class="brk">One drawing of the table when blocks arrive</span> (the far half gives the lane its second row). Today the lane is one height for the whole combat; this costs one layout more per combat.'],
  ['divide', '6 Divide damage', 'The numbers stand on the blockers, the same way round',
    'A number under each blocker, already filled in so that it is legal. Tap who takes one more; it comes from what goes past first, then from whoever has most to spare. A small skull marks what dies. Everything the damage step asks is on the lane at once, with one button.',
    'A tap answers at once', 'Nothing travels.', 'No card. The numbers only (measured on the live lane: 0 cards per tap).', 'Holds.'],
  ['damage', '7 The damage', 'Three ways the damage can land, your pick',
    'Choose one under the phone. 1 The blow: a spark both ways in every fight, then the totals. 2 Totals only: what dies dims with a small mark, one spark per player. 3 The clash: the cards strike each other, the lane closes at once, and the strip says who fell. First strike is a beat of its own in 1 and 2.',
    '1: about 2.0 s · 2: about 1.2 s · 3: about 0.5 s', '1: two sparks per fight and one per player. 2: one spark per player. 3: one nudge per creature in the lane.',
    'The cards the damage hits (6 on the test table), the life totals. The table not at all until the lane closes.',
    'Holds: 8 cards as damage lands. Option 1 has the most moving at once (2 per fight): with 10 blocked attackers that is 20 short lines in one beat.'],
  ['close', '8 The line closes', 'The survivors go home and the line closes',
    'Your attackers go back to their slots, tapped. The opponents’ creatures go back to their boards, the lands return, the two hairlines meet and the handle is back. The strip keeps the result.',
    '0.28 s', 'The upper hairline, the light, one picture per opposing creature, one card per surviving attacker.',
    'The table once.', 'Holds: one drawing of the table at the close, the figure measured on the held lane.'],
];
const note = ([id, , title, what, lasts, moves, draws, budget]) => `<div class="note" data-s="${id}"><h3>${title}</h3><p>${what}</p><dl><dt>Lasts</dt><dd>${lasts}</dd><dt>Moves</dt><dd>${moves}</dd><dt>Drawn again</dt><dd>${draws}</dd><dt>Budget</dt><dd>${budget}</dd></dl></div>`;
const fig = (tag, alt, title, text, d) => `<figure><figcaption><b><i class="${alt ? 'alt' : ''}">${tag}</i>${title}</b><span>${text}</span></figcaption>${d}</figure>`;

/** Where the live lane is not what was picked: [what, the board showed, what was built, why it drifted] */
const DRIFT = [
  ['The opening', 'Direction A is named for it: the gold line parts into two hairlines and the fight stands in the light between them.', 'The lane’s band appears with a short fade and the two boards jump to their new sizes.', 'Growing a band by layout was ruled out for speed, and I never drew the opening as transforms only. It was handed over as “fades in” and nobody held it against the board.'],
  ['Sending attackers', 'Face to face: you send creatures at a person. The blend board showed taps that lift and a tap or a drag onto the person.', 'Tap, then tap; or a drag that draws a gold thread from the creature while the card stays where it is.', 'The thread was A’s gesture for blocks. I reused it for attackers so that “a drag never moves a card” (step 1) stayed simple. The card moving with the finger was drawn and not built.'],
  ['Where the players are', 'Face to face: every opponent side by side in the far half, with only their creatures.', 'Name places as columns inside the band; the opponents’ boards stay as they were above it.', 'My own blend drawing already did this. I read “attackers selection like the C” as the gesture and left C’s layout out, without showing you both.'],
  ['Which way round', 'A drew it by role: when you attack, the blockers stand beyond your attackers; when you block, yours stand on your side.', 'Blockers always under the attacker, so when you attack theirs sit between your attackers and you.', 'One column was built for both roles. The board’s caption said “steps in under the attacker”, which is true only when you block; the build followed the caption.'],
  ['The closing', 'The line closes as it opened.', 'The band is removed at once; for about a fifth of a second the boards are caught half moved.', 'Seen in the real pictures on 28 December and left “for the damage pick”.'],
  ['Your own half', 'Face to face: your half stays where it is.', 'Both boards give room to the band, so your cards move when combat starts.', 'The band was placed between the boards and takes from both.'],
  ['What was built as drawn', 'The lock on the handle, the totals, “+ All here”, the pile’s − + All, the count line, the one-word refusal, dividing by taps.', 'The same.', 'Not drift. These stay.'],
  ['The step you are in', 'The turn label top right names the step; the board did not draw anything more.', 'The same small label. When you are attacked, the lane with the attackers and the empty places appears as soon as attackers are declared, while the game still waits for a pass before blockers: it looks ready for blocks and is not.', 'Nobody drew the waiting moments, so nobody saw that the lane looks the same when you may act and when you may not.'],
  ['How it got through', 'Your rule: nothing visual ships without your pick.', 'Five steps went live. You had picked the direction; you never saw the thread, the fade or the columns before they shipped.', 'The lead and I took the pick of a direction as approval of its details. Hand-overs carried pictures of the build, never beside the board’s frame. No phone was used.'],
];
/** What will be built, by name. */
const BUILD = [
  ['The opening', 'On “attackers” (yours or anybody’s at you), the gold line parts: the lower hairline stays, the upper one rises 104 points in 0.32 s, the light grows between. Transforms and opacity only; the layout changes once, at the start.'],
  ['The lock', 'The handle becomes a small padlock while the line is open: the line cannot be dragged and no card can be rearranged.'],
  ['The parts', 'The far half and the lane are divided by opponent, top to bottom, with a fine gold line between one opponent and the next (1, 2 or 3 equal parts while you choose): name, life, “N lands up”, their creatures as small pictures that travel from their boards, and under them that opponent’s part of the lane, where your attackers at them stand. An attackable planeswalker stands in its owner’s place as a target of its own.'],
  ['Whole table', 'A quiet link top left: shows the boards as usual while held, to read a land or an artifact; the lane stays.'],
  ['Your half', 'Does not move or resize when the line opens. A creature that leaves keeps a faint empty slot.'],
  ['The step track', 'On the upper hairline, all through combat: Attackers › Blockers › Damage (the game’s declare attackers, declare blockers and combat damage steps). The current one is filled gold and carries the name of whoever is choosing when it is not you; the ones behind are dim. Beginning and end of combat have no stop of their own on it.'],
  ['Buttons that say where they lead', '“Next step, to blockers”, “Next step, to combat damage”, “Pass, to combat damage”. When there is nothing for you to do: the button is off and says whom the table waits for (“Waiting for Ana”).'],
  ['Waiting words', 'The strip names who is choosing and what you do next: “Ana is choosing attackers · you block next”, “Ana is choosing her blocks”.'],
  ['The answer at the wrong step', 'A drag or a tap on your creature when it is not your step is answered in the lane for 2.4 s: “Not yet. Ana is still choosing attackers. You block next.” Nothing moves.'],
  ['Card drag', 'For attackers only. In combat a drag from one of your creatures carries the card itself (1.14 times its size, with a shadow). Dropped on a player’s place it settles there in 0.22 s; dropped on your side it goes home. Nothing else can be dragged.'],
  ['Place light', 'The place under the dragged card lights softly; nothing else changes while the finger moves.'],
  ['Place total', 'Above each group: the damage sent there, in gold serif, “at Ana”.'],
  ['+ All', 'Beside each total while you choose: everything that can attack goes at that player.'],
  ['Pile stepper', 'One token per drag. Under the pile in the lane, while it is the last thing touched: − “3 of 7” + All. A pile sent at two players has a pile in each place (the prototype keeps one).'],
  ['Take back', 'Drag it to your side, or tap it in the lane.'],
  ['Tap as a second way', 'Tap lifts a creature (gold hairline, 9 points up); a tap on a player sends everything lifted. For one hand, a screen reader, and many creatures. Drawn as a question below.'],
  ['Attack button', '“No attack” and “Attack with N” in the bottom bar. The engine’s follow-up questions are answered from the lane, as today.'],
  ['The coming row', 'When you are attacked: the attackers at you stand in the far row of the lane, with “At you N” in red above. Attackers at somebody else: small, at the right edge, “at Beto 3”.'],
  ['The blocking line', 'For blocks only: a drag from your creature draws a gold line to the finger; the card stays. The attacker under the tip gets a gold edge. Tap your creature, then the attacker, does the same.'],
  ['Block places', 'In front of each attacker, on your side: an empty place with the number that would get through. When the line lands your blocker steps into it at once; two blockers stand side by side, a little smaller. A tap on it frees it.'],
  ['Refusal word', 'A drop that is not allowed goes home and one word shows under the attacker for 1.1 s (“Flying”). “needs 2” stays under a menace attacker with one blocker.'],
  ['Count line', 'The strip above the buttons: “17 coming · 8 gets through · you would be at 26”.'],
  ['Blockers beyond', 'When you attack and blocks arrive: the lane grows to two rows (68 points more, 0.28 s) and each blocker stands beyond the attacker it blocks. Rule for every seat: yours nearest you, theirs beyond yours. A watcher sees the attacker’s side nearest.'],
  ['Through number', 'In the empty far place of an unblocked attacker: what it deals, with a small arrow.'],
  ['Divide numbers', 'A number under each blocker, with the skull when it has lethal; a dashed “past them” tile for trample. Tap for one more. “Start over” and “Deal damage” in the bar. All of a damage step at once.'],
  ['The mark for “it dies”', 'A small skull, never a dagger: beside a blocker’s number when it has lethal (same height and colour as the number), in the hint (“skull, it dies”), and on a creature that fell while the lane holds. Read aloud as “it dies”.'],
  ['The damage moment', 'The one you pick in scene 7, in this layout.'],
  ['The closing', 'The reverse of the opening, 0.28 s; survivors go home tapped, the dead are gone, the strip keeps the sentence.'],
  ['Small phone (375 × 667)', 'Everything at 0.84 of its size; the hand keeps its row. With two rows in the lane the pictures in the places shrink to about 15 points, too small to read: “Whole table” is how you read them then. Drawn below.'],
  ['iPad', 'The same layout at 1.7 times; drawn below. Phones stay upright.'],
  ['Less motion', 'With the system’s “reduce motion” on: nothing travels; the same states fade in 0.12 s.'],
  ['Limits, said now', 'More than 24 opposing creatures: they fade into the places instead of travelling. A place too full: cards overlap, then the place slides sideways. Four or more opponents: the places slide sideways as one row (not drawn).'],
];

const page = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Combat: the line opens, face to face</title><meta name="claude:search" content="A design board for combat on a card game table app. A phone-sized prototype plays eight scenes: the line between the two boards opens, creatures are dragged to the player they attack, blocks, dividing damage, the damage moment and the closing. It answers to touch, shows two other screen sizes, open questions drawn both ways, and a list of what will be built. Dark navy and gold.">
<style>${kitCss()}
${read('play.css')}</style></head><body><main>
<h1>Combat: the line opens, face to face</h1>
<p class="lede">This is the design to approve, playing. The line opens as in A. The lane is divided by opponent, each with their own part in front of you, as in “Face to face”. To attack you drag the card itself to an opponent; to block you draw a line from your creature to the attacker. Yours are always nearest you, theirs beyond. The lane always says which step of combat this is and which comes next.</p>
<p class="dimw">Nothing here is built. The phone below plays each scene by itself, and it answers to your finger: drag your creatures to attack, draw lines to block, tap the buttons. What you approve here is what gets built, scene by scene, and each scene comes back to you as a pair: this frame beside the real screen.</p>
<div id="tabs">${SC.map((s, i) => `<button data-s="${s[0]}"${i ? '' : ' class="on"'}>${s[1]}</button>`).join('')}</div>
<div class="player">
<div><div id="main">${dev('d-main', 'open')}</div>
<div class="ctl"><button id="replay">Play again</button><button id="slow">Slow motion, 4 times slower</button></div>
<div id="opts"><button data-o="1">1 The blow</button><button data-o="2" class="on">2 Totals only</button><button data-o="3">3 The clash</button></div></div>
<div>${SC.map(note).join('')}</div>
</div>

<h2>Other sizes</h2>
<p>The same design on the small phone and on an iPad. Each plays when you press its button.</p>
<div class="pair">
${fig('375 × 667', 0, 'Small phone: they block you', 'The tightest moment: two rows in the lane.', dev('d-667', 'blocked', {}, 'p375', 667) + '<div class="ctl"><button data-play="d-667">Play</button></div>')}
${fig('iPad', 0, 'iPad upright: send attackers', 'The same layout, larger cards.', dev('d-ipad', 'attack', { max: 0.5 }, 'ipadP') + '<div class="ctl"><button data-play="d-ipad">Play</button></div>')}
</div>

<h2>What each player sees while another chooses</h2>
<p>The same lane on every phone, with the step on it and who it waits for.</p>
<div class="pair">
${fig('Defender', 0, 'Ana is still choosing attackers', 'Nothing to block yet, and the lane says so. Try to drag one of your creatures in scene 4.', dev('w-1', 'waitDef', { max: 0.62 }))}
${fig('Attacker', 0, 'Ana is choosing her blocks', 'Your attackers stand in her part; the button is off until she declares.', dev('w-2', 'waitAtk', { max: 0.62 }))}
${fig('Watching', 0, 'Ana attacks Beto', 'The fight stands in the part of whoever is attacked: the attackers nearest you, the blockers beyond.', dev('w-3', 'watch', { max: 0.62 }))}
</div>

<h2>Where I was not sure what you meant</h2>
<p>For each, the first picture is what the phone above does. The second is the other reading. Point at the one you want.</p>
<h3>A. Where do the opponents’ boards go while the line is open?</h3>
<div class="pair">
${fig('In the prototype', 0, 'They turn into the places', 'Only their creatures, side by side; lands fold into a count; “Whole table” shows the rest.', dev('v-a1', 'sentStill', { max: 0.62 }))}
${fig('The other way', 1, 'The boards stay, the lane has names', 'What is live today: the large board and the small ones stay above, smaller; the lane has a named place per player.', dev('v-a2', 'sentStill', { max: 0.62, doors: false }))}
</div>
<h3>B. One, two or three opponents</h3>
<div class="pair">
${fig('In the prototype', 0, 'One opponent', 'One place, the whole width.', dev('v-b1', 'sentStill', { max: 0.5, opp: ['ana'] }))}
${fig('In the prototype', 0, 'Two', 'Halves.', dev('v-b2', 'sentStill', { max: 0.5, opp: ['ana', 'beto'] }))}
${fig('In the prototype', 0, 'Three', 'Thirds.', dev('v-b3', 'sentStill', { max: 0.5, opp: ['ana', 'beto', 'caro'] }))}
${fig('The other way', 1, 'Three, one wide', 'The player you were looking at gets half; the others share the rest.', dev('v-b4', 'sentStill', { max: 0.5, wide: 0 }))}
</div>
<h3>C. When does your blocker stand in the lane?</h3>
<div class="pair">
${fig('In the prototype', 0, 'At once, when the line lands', 'Your creature steps in front of the attacker it blocks; the count updates.', dev('v-d1', 'blockStill', { max: 0.62 }))}
${fig('The other way', 1, 'Only at combat damage', 'While you choose, your creatures stay home and the lines stay drawn; they step into the lane when damage is dealt.', dev('v-d2', 'blockStill', { max: 0.62, late: true }))}
<figure><figcaption><b><i class="alt">The other way</i>Drag the card to block</b><span>The same gesture as for attackers: the card follows the finger into the place. It ends in the same picture as the first one here. You said the line is for blocks, so this is not what the prototype does.</span></figcaption></figure>
</div>
<h3>D. Does a tap still work beside the drag?</h3>
<div class="pair">
${fig('In the prototype', 0, 'Yes: tap lifts, a tap on a player sends', 'The drag is the main way. Taps stay for one hand, for a screen reader, and for sending many at once. Try it above in scene 2.', dev('v-c1', 'lifted', { max: 0.62 }))}
<figure><figcaption><b><i class="alt">The other way</i>Drag only</b><span>A tap on your creature only opens the card to read, in combat as everywhere else. “+ All” stays. Simpler, but there is then no way to attack without dragging.</span></figcaption></figure>
</div>

<h3>E. The mark for “it dies”</h3>
<p>No dagger. A small skull, in the colour of the number it stands beside: next to a blocker’s number when it has lethal, in the hint, and on a creature that fell. Each is shown at the two sizes it is used at. The prototype uses the filled one.</p>
<div class="marks">${markStrip('In the prototype', 0, false)}${markStrip('The other way', 1, true)}</div>

<h2>Where the live lane is not what you picked</h2>
<p>You picked A, “the line opens”, with attackers chosen as in C, “face to face”. This is where what went live differs, and why.</p>
<div class="tw"><table><tr><th></th><th>The board showed</th><th>What was built</th><th>Why it drifted</th></tr>${DRIFT.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</table></div>

<h2>What will be built</h2>
<p>Each part has a name. The build is checked against this list line by line, and against the scenes above frame by frame.</p>
<ol class="build">${BUILD.map(([n, t]) => `<li><b>${n}.</b> ${t}</li>`).join('')}</ol>

<h2>What this board cannot tell you</h2>
<ul class="plain">
<li>It is a web page drawn to look like the table, not the app. The speeds are the ones proposed; the costs are counted from the design and from today’s measured figures, and get measured again at each hand-over.</li>
<li>Two scenes need something the performance budget does not have yet: the pictures in the places (scene 1) and one more drawing of the table when blocks arrive (scene 5).</li>
<li>Not drawn: a planeswalker as a target, four or more opponents, a pile sent at two players, Spanish, what a watcher sees.</li>
<li>Nothing was tried on a real phone.</li>
</ul>
</main><script>${read('play-run.js').replace('__DEF__', JSON.stringify(DEF)).replace('__BARS__', JSON.stringify(BARS)).replace('__SK__', JSON.stringify(skull(13)))}</script></body></html>`;
fs.writeFileSync(new URL('../play.html', import.meta.url), page);
console.log('wrote play.html', (page.length / 1024).toFixed(0), 'KB');

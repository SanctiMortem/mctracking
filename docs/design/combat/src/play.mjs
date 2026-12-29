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
  spell: ['tempest', 'me', null, null, ''],
  c1: ['c1', 'caro', 4, 4, 'flying'], c2: ['c2', 'caro', 3, 4, 'flying'], c3: ['c3', 'caro', 2, 1, ''],
};
const DEF = Object.fromEntries(Object.entries(CARDS).map(([id, [, own, p, t, kw, n]]) => [id, { own, p, t, kw, n: n ?? 0 }]));
const card = (id, as = id) => `<div class="k" data-id="${as}">${cd(CARDS[id][2] === null ? { k: CARDS[id][0] } : { k: CARDS[id][0], pt: `${CARDS[id][2]}/${CARDS[id][3]}` }, 44)}<u class="pl" style="display:none"></u></div>`;
const LOCK = '<svg viewBox="0 0 10 12" width="8" height="10"><path d="M2.5 5V3.5a2.5 2.5 0 0 1 5 0V5M1.5 5h7v6h-7z" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/></svg>';
const stage = () => `<div class="stg"><div class="rest-op">${row(SEATS.ana.rest[1], 30)}${row(SEATS.ana.rest[0], 30)}</div><div class="rest-me">${row(SEATS.gabo.rest[0], 30)}${row(SEATS.gabo.rest[1], 30)}</div>
<div class="hnd"><span class="cl">Commander</span><span class="hp">Hand · 5 ⌃</span><i class="cb0"></i><i class="hf0"></i></div>
<div class="glow"></div><div class="hl h1"></div><div class="hl h2"></div><div class="grip"></div><div class="lock">${LOCK}</div>
${Object.keys(CARDS).map((id) => card(id)).join('')}${card('goblin', 'goblin@')}${card('goblin', 'goblin@2')}<div class="strip"></div></div>`;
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
  // (The pile's count takes the whole bar, the two square buttons too: full-size targets for a thumb.)
  pile: '<span class="bt pb" data-act="pm">−</span><span class="bt f1 pc" data-act="pd"><span>%P<small>%W</small></span></span><span class="bt pb" data-act="pp">+</span><span class="bt pb" data-act="pa">All</span><span class="bt au pg" data-act="go">Attack<br>with %N</span>',
  wait: B('<span class="bt f1 off">Waiting for the others</span>'),
  waitAna: B('<span class="bt f1 off">Waiting for Ana</span>'),
  toBlock: B('<span class="bt pt">End turn</span><span class="bt go au" data-act="toblock"><span>Next step<small>to blockers</small></span></span>'),
  passDmg: B('<span class="bt pt">Pass<br>this turn</span><span class="bt go vi"><span>Pass<small>to combat damage</small></span></span>'),
  pass: B('<span class="bt pt">End turn</span><span class="bt go au" data-act="deal"><span>Next step<small>to combat damage</small></span></span>'),
  divide: B('<span class="bt f1" data-act="again">Start over</span><span class="bt f1 au" data-act="deal">Deal damage</span>'),
  passPlain: B('<span class="bt pt">Pass<br>this turn</span><span class="bt go vi" data-act="showpass"><span>Pass</span></span>'),
  dim: bar('dim'),
};

/** The eight scenes: [id, tab, title, what happens, lasts, what moves, what is drawn again, the budget] */
const SC = [
  ['open', '1 The line opens', 'The turn moves to combat and the line opens',
    'The gold line parts into two hairlines and the light grows between them, upward into the far half. The far half is divided by opponent, top to bottom: each opponent has their own part, with their creatures above and their part of the lane below, and a fine line between one opponent and the next. Their lands fold into a count. Your half does not move. The track on the lane says which step this is and which comes next.',
    '0.96 s, your pick (three times slower than first drawn)', 'The upper hairline, the light, one fade for lands and small boards, and one small picture per opposing creature travelling to its place (17 here). Past 24 opposing creatures they fade in where they stand instead of travelling.',
    'The table once, for the new layout. None of your cards. None of their board cards: the places hold light pictures (art, numbers, pile count), not full cards.',
    '<span class="brk">Needs a line of its own in the budget.</span> “A combat starting: 4 cards” holds for full cards, but the pictures in the places are new: one per opposing creature, once, never again while you choose.'],
  ['attack', '2 Send attackers', 'Drag a creature to the player it attacks',
    'Dragging the card is for attackers. The card itself follows the finger; the opponent’s part under it lights; let go and it settles in that opponent’s part of the lane, with the total above. A pile is dragged like any card and sends one token; its count then opens in the bottom bar at full button size: − “3 of 7” + All. Dragged at a second player, the pile makes a pile of its own there. Drag a card back to your side, or tap it in the lane, and it goes home (a tap on a pile in the lane opens its count again). “+ All” sends everything that can attack at that player.',
    'The card is under the finger at once; 0.28 s to settle after the drop', 'One card, on the interface thread, while it is dragged. One light behind the player under it.',
    'Per creature sent: its own card and the place’s total. The empty slot it leaves is already there.',
    'Holds: “one creature picked: 3 cards”. Nothing is asked of the engine while the finger moves; which players can be attacked is known when the question arrives.'],
  ['three', '3 Three at once', 'Everything attacks, at three players',
    'Each opponent’s part takes what is sent there. Cards in a full part overlap from the left and keep their size. “Attack with N” declares; the track stays on Attackers until you press “Next step, to blockers”, and then it moves and names who is choosing.',
    '0.28 s per creature; the button is one tap', 'As scene 2. “+ All”: every creature that goes travels together, no stagger.',
    '“+ All” with 14 creatures: each of them once.', 'Holds: 26 for “+ All here” with 14 creatures, the figure of today.'],
  ['defend', '4 You are attacked', 'Wait for the attackers, then draw a line to block',
    'The line opens when Ana’s attackers step begins, and says so: “Attackers · Ana”, “Ana is choosing attackers, you block next”. A try to block now is answered in the lane: not yet, and what comes first. When the attack is declared, the attackers come down into the far row and the track moves to Blockers. To block you draw a line from your creature to an attacker; the card does not follow the finger. When the line lands, your creature steps into the place in front of that attacker, nearest you. A block that is not allowed is refused with one word; menace shows “needs 2”.',
    '0.96 s to open; 0.28 s per block; a refusal word stays 1.1 s; the “not yet” answer 2.4 s', 'The opening as scene 1, plus one card per attacker. While you draw: one line, on the interface thread. Then one card steps in.',
    'Per block: the blocker, the place’s number, the count line. The attackers are not drawn again.',
    'Holds: “one blocker picked: 3 cards”. The engine’s block plan is asked once per change, 3 to 4 ms today.'],
  ['blocked', '5 They block you', 'Their blockers stand beyond your attackers',
    'While Ana chooses, the track reads “Blockers · Ana” and the button is off: “Waiting for Ana”. When the blocks arrive the lane grows a second row on the far side. Each blocker comes down from its owner’s place to stand beyond the attacker it blocks: yours nearest you, theirs in front of it, the same way round as when you block. Where nobody blocks, the number that gets through stands in the empty place.',
    '0.28 s', 'The upper hairline and the light (the lane grows upward), the remaining pictures in the places shrink a size, one card per blocker.',
    'The lane’s fights once. Your half not at all.',
    '<span class="brk">One drawing of the table when blocks arrive</span> (the far half gives the lane its second row). Today the lane is one height for the whole combat; this costs one layout more per combat.'],
  ['divide', '6 Divide damage', 'The numbers stand on the blockers, the same way round',
    'A number under each blocker, already filled in so that it is legal. Tap who takes one more; it comes from what goes past first, then from whoever has most to spare. A small skull marks what dies. Everything the damage step asks is on the lane at once, with one button.',
    'A tap answers at once', 'Nothing travels.', 'No card. The numbers only (measured on the live lane: 0 cards per tap).', 'Holds.'],
  ['damage', '7 The damage', 'The blow: the lane holds while the damage lands',
    'Your pick, 1 The blow, redrawn so it can be built within the budget: first strike is a beat of its own; then one line per fight, from the attacker to what blocks it, and one per player hit, all in the same beat; what dies dims with the skull; the lives change; the lane holds a moment and closes. The other two stay under the phone to compare.',
    'Drawn: about 2.0 s with a first-strike beat, 1.4 s without. At the speed you asked for (1.5 times slower): about 3.0 s and 2.1 s', 'At most 8 lines in a beat, each a ready-made view that only stretches and fades (no line is worked out while it moves). A fight past the eighth gets no line: its dead only dim. With 12 blocked attackers: 8 lines, 4 fights that only dim. Plus one fade per dying creature in the lane.',
    'The cards the damage hits (6 on the test table), the life totals. The table not at all until the lane closes.',
    'Holds: 8 cards as damage lands, and no card is drawn again until the lane closes (the dimming is on the lane’s own holder of the card, not the card). The cost of the longer hold is time: for those 3 seconds every tap must still work, and a tap ends the moment at once.'],
  ['close', '8 The line closes', 'The survivors go home and the line closes',
    'Your attackers go back to their slots, tapped. The opponents’ creatures go back to their boards, the lands return, the two hairlines meet and the handle is back. The strip keeps the result.',
    'Drawn at 0.3 s. You asked for about three times slower: 0.9 s is preselected', 'The upper hairline, the light, one picture per opposing creature, one card per surviving attacker.',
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
/** The times, as constants: [what, drawn, to build, his words] */
const TIMES = [
  ['The line opens: hairline and light', '0.32 s', '0.96 s', '“the line opens 3x speed is good”'],
  ['The line opens: pictures and cards travelling', '0.28 s', '0.84 s', ''],
  ['A card settles after a drop; a blocker steps in', '0.28 s', '0.28 s', '“Sending attackers is great”'],
  ['The lane grows a row (blocks arrive)', '0.32 s line, 0.28 s cards', 'the same', 'not mentioned'],
  ['Blocks and damage arriving together', 'not drawn', 'the blockers step in first (the lane grows a row), a 0.35 s pause, then the blow', ''],
  ['The blow: first-strike beat', '0.8 s', '1.2 s', '“The blow.. but a bit slower”'],
  ['The blow: a line, from start to gone', '0.43 s', '0.65 s', ''],
  ['The blow: the dead dim, lives change', '0.33 s after the lines start', '0.5 s after', ''],
  ['The blow: the hold before closing', '0.9 s', '1.35 s', ''],
  ['The line closes: hairline and light', '0.32 s', '0.96 s', '“the 4 times is perfect speed maybe 3 times slower”'],
  ['The line closes: cards going home', '0.28 s', '0.84 s', ''],
  ['Anything fading in or out', '0.2 s', '0.2 s (opening and closing 0.6)', ''],
  ['A refusal word', '1.1 s', '1.1 s', ''],
  ['The answer at the wrong step', '2.4 s', '2.4 s', ''],
  ['The curve', 'fast start, soft landing (cubic-bezier .2, .8, .2, 1) for everything that travels; fades are even', 'the same', ''],
];
/** A lock placement: the gold line with its handle, a row of your cards, and the mark, locked and open. where: 'h' handle, 'c' corner, 'b' bar. */
const PAD = (open) => `<svg viewBox="0 0 10 12" width="10" height="12"><path d="${open ? 'M2.5 5V3.5a2.5 2.5 0 0 1 4.6-1.300' : 'M2.5 5V3.5a2.5 2.5 0 0 1 5 0V5'}M1.5 5h7v6h-7z" fill="none" stroke="currentColor" stroke-width="1.300" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
const lockOne = (where, open) => `<div class="lk ${where} ${open ? 'op' : ''}"><span class="lkt">${open ? 'Open: cards move' : 'Locked: the camera moves'}</span><div class="lkl"><i>${where === 'h' ? PAD(open) : ''}</i>${where === 'c' ? `<u>${PAD(open)}</u>` : ''}</div><div class="lkc">${row(SEATS.gabo.creatures[0].slice(0, 6), 30)}</div>${where === 'b' ? `<div class="lkb"><span class="bt sq">•••</span><span class="bt sq lkq">${PAD(open)}</span><span class="bt f1">Next step</span></div>` : ''}</div>`;
const lockFig = (n, title, text, where) => `<figure><figcaption><b><i class="${n === '1' ? '' : 'alt'}">${n === '1' ? 'My pick' : 'Or'}</i>${title}</b><span>${text}</span></figcaption><div class="lkp">${lockOne(where, false)}${lockOne(where, true)}</div></figure>`;
/** A full part of the lane, drawn three ways (question J): ten attackers in 125 points. how: 'now' | 'a' | 'b' | 'c'. */
const FULL = [['shaman', '2/2'], ['knight', '2/2'], ['hellkite', '6/6'], ['atarka', '6/4'], ['tyrant', '14/1'], ['viper', '1/1'], ['shaman', '2/2'], ['knight', '3/3'], ['viper', '1/1'], ['hellkite', '6/6']];
function fullPart(how) {
  const list = how === 'c' ? FULL.slice(0, 5) : FULL, n = list.length, step = n > 1 ? Math.min(45, (125 - 8 - 40) / (n - 1)) : 0;
  const cards = list.map(([k, pt], i) => {
    const last = i === n - 1, [p, t] = pt.split('/');
    const plate = last || how === 'now' ? '' : how === 'a' ? `<span class="fp-a"><b>${p}</b><b>${t}</b></span>` : how === 'b' || how === 'c' ? `<span class="fp-b">${pt}</span>` : '';
    return `<span class="fp-c" style="left:${(4 + i * step).toFixed(1)}px;z-index:${i + 1}">${cd({ k, pt: last || how === 'now' ? pt : undefined }, 40)}${plate}</span>`;
  }).join('');
  return `<div class="fp"><div class="fp-t"><b>${how === 'c' ? 27 : 43}</b><span>at Ana</span></div>${cards}${how === 'c' ? '<span class="fp-more">+5</span>' : ''}</div>`;
}
const shot = (f) => `data:image/jpeg;base64,${fs.readFileSync(new URL(`../shots/marks/${f}.jpg`, import.meta.url)).toString('base64')}`;
const markFig = (tag, alt, title, text, f) => `<figure><figcaption><b><i class="${alt ? 'alt' : ''}">${tag}</i>${title}</b><span>${text}</span></figcaption><img class="mk" src="${shot(f)}" alt="${title}" width="240" height="300"></figure>`;
/** A card with its number box, for the damaged-numbers question: tone '' | 'lo' | 'hi'; pt may hold <em class="dm"> for a damaged digit; label: the small words above the box. */
const ptCard = (k, pt, tone = '', label = '', note = '') => `<span class="dc ${tone}">${cd({ k, pt }, 64)}${label ? `<u class="dl">${label}</u>` : ''}<small>${note}</small></span>`;
const dmgFig = (tag, alt, title, text, cards) => `<figure><figcaption><b><i class="${alt ? 'alt' : ''}">${tag}</i>${title}</b><span>${text}</span></figcaption><div class="dcs">${cards}</div></figure>`;
/** A target card on the dim table, for question L: how: 'now' | 'edge' | 'glow' | 'both'. */
const harmCard = (how) => `<div class="hm ${how}"><div class="hm-w"><b>Ana’s Unsummon</b> will return your <b>Tyrant</b> to your hand</div><span class="hm-c">${cd({ k: 'tyrant', pt: '6/5' }, 84)}</span></div>`;
const harmFig = (tag, alt, title, text, how) => `<figure><figcaption><b><i class="${alt ? 'alt' : ''}">${tag}</i>${title}</b><span>${text}</span></figcaption>${harmCard(how)}</figure>`;
const showShot = (f) => `data:image/jpeg;base64,${fs.readFileSync(new URL(`../shots/show/${f}.jpg`, import.meta.url)).toString('base64')}`;
const realFig = (tag, title, text, f) => `<figure><figcaption><b><i class="alt">${tag}</i>${title}</b><span>${text}</span></figcaption><img class="sh" src="${showShot(f)}" alt="${title}"></figure>`;
const fullFig = (tag, alt, title, text, how) => `<figure><figcaption><b><i class="${alt ? 'alt' : ''}">${tag}</i>${title}</b><span>${text}</span></figcaption><div class="fp-z">${fullPart(how)}</div></figure>`;
/** What will be built, by name. */
const BUILD = [
  ['The opening', 'On “attackers” (yours or anybody’s at you), the gold line parts: the lower hairline stays, the upper one rises 114 points in 0.96 s, the light grows between. Transforms and opacity only; the layout changes once, at the start.'],
  ['The lock', 'The handle becomes a small padlock while the line is open: the line cannot be dragged and no card can be rearranged.'],
  ['The parts', 'The far half and the lane are divided by opponent, top to bottom, with a fine gold line between one opponent and the next (1, 2 or 3 equal parts while you choose): name, life, “N lands up”, their creatures as small pictures that travel from their boards, and under them that opponent’s part of the lane, where your attackers at them stand. An attackable planeswalker stands in its owner’s place as a target of its own.'],
  ['More than fit: +N', 'With two rows in the lane a phone has room for one row of small pictures in each part. As many are shown as fit with at least half of each visible, in the board’s own order; the rest are counted at the end of the row (“+3”). “Whole table” shows them all. Your half gives no more room for this. (Not drawn in the prototype.)'],
  ['One side wide: going in', 'While you are the attacker, with nothing lifted, a tap anywhere on an opponent’s side above the lane (the name, an empty spot or one of their pictures) makes that side take the whole width in 0.28 s (the usual curve): their creatures are drawn 38 points wide, smaller if they must to fit, and travel to their places; the other opponents’ pictures fade out in 0.2 s. To read a card from the overview you hold it; once a side is wide, a tap on a picture opens that card. A tap on a side has three meanings, in this order: with creatures lifted, it sends them there; with nothing lifted in the overview, it widens that side; with that side already wide, it opens the card under the finger.'],
  ['One side wide: the names along the top', 'One row under the turn label: “All”, then each opponent in seat order. Each is a pill 22 points high (the touch area 44): the name, the life in grey, and in gold what is sent at that player so far. The wide one has a gold edge and a gold name. A tap on a name goes into that player (0.28 s); “All” goes back to the overview. Long names are cut at 8 letters.'],
  ['One side wide: attacking from inside', 'A creature dropped anywhere above the gold line goes at the wide player; lifted creatures go there on a tap in the side; “+ All” means that player. To attack somebody else: tap their name, then drag; creatures you had lifted stay lifted across names. A card dragged onto another name still goes at the wide player. The lane holds only the attackers at the wide player, each with its own room (40 points wide, 6 apart, centred). Past nine in a row the cards shrink so that none covers another, down to 26 points wide (thirteen fit on a phone); only beyond that do they overlap. Attackers at the others are out of sight and counted beside those names.'],
  ['One side wide: when the game moves on', 'Declaring the attack leaves it wide, and the names stay tappable. Blocks arriving bring the overview back, in the same motion as the lane growing its row, because blocks at another player would otherwise be out of sight; you may tap a side again to read it. Before the first blow the overview comes back (up to 0.28 s before the blow), and so it does when damage has to be divided at a player who is not the wide one. “Whole table” folds it; turned off, the lane comes back as it was, wide. If the wide player leaves the game: the overview. It lasts for this combat on this phone: a screen opened in the middle of a combat, and the next combat, start with the overview.'],
  ['One side wide: where it is not', 'Not while you are attacked and not for a watcher: a tap there does what it does today. With one opponent there is nothing to widen and no row of names. Small phone: the same, at 0.84. iPad: the same at 1.7 times. An attackable planeswalker stays a picture and a target of its own; what is sent at it counts in its owner’s amount.'],
  ['Whole table', 'A quiet link top left, a toggle. On: the lane folds to a strip of 28 points that keeps only the step track, the opponents’ half takes the room back and shows the boards as usual (one large, the others as strips; a tap on a strip makes that player large), and whoever is fighting stands at home with a thin gold edge. Off: the lane returns as it was (0.28 s). Lifting a card brings it back by itself (0.2 s, so the parts are in place before the finger arrives); damage arriving brings it back first and then plays. Your half and the gold line do not move.'],
  ['Your half', 'On the board it does not move at all. In the app the gold line may glide down once, as the line opens, to make room for two rows (about 50 points on the larger phone); after that it stays still for the whole combat, blocks and damage included. Does not resize. A creature that leaves keeps a faint empty slot.'],
  ['The step track', 'On the upper hairline, all through combat: Attackers › Blockers › Damage (the game’s declare attackers, declare blockers and combat damage steps). The current one is filled gold and carries the name of whoever is choosing when it is not you; the ones behind are dim. Beginning and end of combat have no stop of their own on it.'],
  ['Buttons that say where they lead', '“Next step, to blockers”, “Next step, to combat damage”, “Pass, to combat damage”. When there is nothing for you to do: the button is off and says whom the table waits for (“Waiting for Ana”).'],
  ['Waiting words', 'The strip names who is choosing and what you do next: “Ana is choosing attackers · you block next”, “Ana is choosing blocks”.'],
  ['The answer at the wrong step', 'A drag on your creature when it is not your step is answered in the lane for 2.4 s (a tap still opens the card to read, as everywhere; the prototype has no card to open, so there a tap answers too): “Not yet. Ana is still choosing attackers. You block next.” Nothing moves.'],
  ['Card drag', 'For attackers only. In combat a drag from one of your creatures carries the card itself (1.14 times its size, with a shadow). Dropped on a player’s part it settles there in 0.28 s; dropped on your side it goes home. Nothing else can be dragged.'],
  ['Place light', 'The place under the dragged card lights softly; nothing else changes while the finger moves.'],
  ['Place total', 'Above each group: the damage sent there, in gold serif, “at Ana”.'],
  ['+ All', 'Beside each total while you choose: everything that can attack goes at that player.'],
  ['The pile’s count, in the bottom bar', 'A pile is dragged as one card and sends one token. While that pile is the last thing touched, the bottom bar gives way to its count at full button size (52 points wide each): −, “3 of 7 · Goblins at Ana”, +, All, and the Attack button. A tap on the count puts the bar back. A pile dragged at a second player makes a pile of its own in that part, with its own count; carried onto the first, the two join.'],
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
  ['Damaged numbers', 'A creature with damage marked shows what is left of its toughness, and its number box turns red: a 3/3 that took 2 reads “3/1” on red. This replaces the small “2 dmg” label and is drawn wherever a creature’s numbers are (board, lane, small boards, the list). One rule a player can learn: a red box means it is weaker than printed right now, by damage or by a lasting change; damage heals at the end of the turn and the numbers go back by themselves. A pumped creature that took damage shows its pumped numbers less the damage, on red (“5/3”). A creature that cannot be destroyed never reads below 0. Whatever will die shows the skull. The amount is worked out as the game judges a lethal hit (damage marked this turn against current toughness). Before a damage spell lands the sentence says what it will do; the numbers change when the damage lands. In combat the lane may show the result beforehand, since the game already knows it.'],
  ['The mark for “it dies”', 'A small skull, never a dagger: beside a blocker’s number when it has lethal (same height and colour as the number), in the hint (“skull, it dies”), and on a creature that fell while the lane holds. Read aloud as “it dies”.'],
  ['The damage moment: the blow', 'First strike as a beat of its own. Then, in one beat: one line per fight from the attacker to its blocker and one per player hit, at most 8 lines, each a ready-made view that stretches and fades; the dead dim to 42% with the skull; lives change; the lane holds, then closes. Past 8 fights the rest only dim. No card is drawn again until the close, nothing is worked out per frame, any tap ends it at once.'],
  ['The show: “Show what happens”', 'One place for the spell: centred, its foot 56 points above the gold line, or 44 above the lane when a combat is open (never higher than 44 from the top); 96 points wide, rounded like a card, a fine gold edge, a soft shadow. It comes from its caster (an opponent’s box at the top, or your hand) in 0.42 s and goes back the same way. A dim (62%) over everything except the spell, the card it is about and the words, both while the game waits for you and while it resolves; it fades in 0.36 s. The card it is about is lit where it really stands (in the lane during a combat), 1.2 times its size. The words sit on a plate 9 points under the spell, never on cards. The result: a line from the spell to the card (0.43 s), then what happened (the skull and 42% for a death, red numbers for damage, the card travelling to its owner’s hand for a bounce), held 1.1 s. Your rows hold still until the spell has gone. No blur. Tells the same moments as today. Less motion: nothing travels, the same states fade in 0.12 s. Any tap ends it at once.'],
  ['The mark for harm that is not death', 'On the card the show is about, when it will be bounced, exiled, tapped or damaged without dying: the light behind it in the danger red instead of purple, and a fine red edge (1 point, about half strength). Purple for anything that is not harm. The skull for what will die.'],
  ['The board lock', 'On the gold line’s handle, outside combat too. Locked (how every game starts): a drag never moves a card; one finger moves the camera, two zoom; taps work. A tap on the handle opens it for this game: cards can be moved as today; a tap locks again. Dragging the handle still moves the line. In a combat of yours it is closed whatever its state, and a tap says “Held during combat”. The next game starts locked again.'],
  ['The closing', 'The reverse of the opening: the hairline and light in 0.96 s, cards in 0.84 s. Your attackers walk home and turn to tapped on the way (the turn takes 0.6 s and starts with the walk); a vigilance attacker and your blockers walk home without turning. If one of yours died, your row takes its new places as the close begins: survivors walk straight to them and the cards that were not fighting glide there in the same 0.84 s, so nothing is left to change at the end. If you had moved or zoomed your own view, the view is left alone. The dead are gone; the strip keeps the sentence.'],
  ['Small phone (375 × 667)', 'Everything at 0.84 of its size; the hand keeps its row. With two rows in the lane the pictures in the places shrink to about 15 points, too small to read: “Whole table” is how you read them then. Drawn below.'],
  ['iPad', 'The same layout at 1.7 times; drawn below. In a combat the gold line stands at about 55% of the height, and nothing in an opponent’s part is drawn under 22 points (the builder found my first iPad drawing let them shrink to 11 with two rows). Phones stay upright.'],
  ['Less motion', 'With the system’s “reduce motion” on: nothing travels; the same states fade in 0.12 s.'],
  ['Limits, said now', 'More than 24 opposing creatures: they fade into the places instead of travelling. A place too full: cards overlap, then the place slides sideways. Four or more opponents: the places slide sideways as one row (not drawn).'],
];

const page = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Combat: the line opens, face to face</title><meta name="claude:search" content="A design board for combat on a card game table app. A phone-sized prototype plays eight scenes: the line between the two boards opens, creatures are dragged to the player they attack, blocks, dividing damage, the damage moment and the closing. It answers to touch, shows two other screen sizes, open questions drawn both ways, and a list of what will be built. Dark navy and gold.">
<style>${kitCss()}
${read('play.css')}</style></head><body><main>
<h1>Combat: the line opens, face to face</h1>
<p class="lede">This is the design to approve, playing. The line opens as in A. The lane is divided by opponent, each with their own part in front of you, as in “Face to face”. To attack you drag the card itself to an opponent; to block you draw a line from your creature to the attacker. Yours are always nearest you, theirs beyond. The lane always says which step of combat this is and which comes next.</p>
<p class="dimw">Nothing here is built. The phone below plays each scene by itself, and it answers to your finger: drag your creatures to attack, draw lines to block, tap the buttons. What you approve here is what gets built, scene by scene, and each scene comes back to you as a pair: this frame beside the real screen.</p>
<div class="still"><b>Nothing is open for you now</b><a href="#show">N · decided: “Show what happens” as a story, as it plays below.</a><a href="#harm">L · decided: a card about to be hurt gets the red light and a fine, subtle red edge.</a><span>Decided earlier: the opening at 0.96 s · the close three times slower · the blow, a bit slower · the filled skull · a pile sends one token and its count opens in the bottom bar · the board lock on the gold line’s handle, every game starting locked · “Whole table” folds the lane while you look · after a fight in which one of yours died, your cards close the gap while they walk home · a tap on one opponent’s side makes it take the whole width · a damaged creature’s numbers show what is left, on a red box (“3/1”) · no red diamond.</span></div>
<div id="tabs">${SC.map((s, i) => `<button data-s="${s[0]}"${i ? '' : ' class="on"'}>${s[1]}</button>`).join('')}</div>
<div class="player">
<div><div id="main">${dev('d-main', 'open')}</div>
<div class="ctl"><button id="replay">Play again</button><button id="slow">Slow motion, 4 times slower</button></div>
<div id="opts"><button data-o="1" class="on">1 The blow · your pick</button><button data-o="2">2 Totals only</button><button data-o="3">3 The clash</button></div>
<div id="speed"><div data-k="open" style="display:none"><span>Opening</span><button data-f="1">as drawn, 0.32 s</button><button data-f="2">2× slower, 0.64 s</button><button data-f="3" class="on">3× slower, 0.96 s · your pick</button></div>
<div data-k="close" style="display:none"><span>Closing</span><button data-f="1">as drawn, 0.3 s</button><button data-f="2">2× slower, 0.6 s</button><button data-f="3" class="on">3× slower, 0.9 s</button></div>
<div data-k="blow" style="display:none"><span>The blow</span><button data-f="1">as drawn, 2.0 s</button><button data-f="1.5" class="on">1.5× slower, 3.0 s</button><button data-f="2">2× slower, 4.0 s</button></div></div></div>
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
${fig('Attacker', 0, 'Ana is choosing blocks', 'Your attackers stand in Ana’s part; the button is off until blocks are declared.', dev('w-2', 'waitAtk', { max: 0.62 }))}
${fig('Watching', 0, 'Ana attacks Beto', 'The fight stands in the part of whoever is attacked: the attackers nearest you, the blockers beyond.', dev('w-3', 'watch', { max: 0.62 }))}
</div>

<h2 id="questions">Where I was not sure what you meant</h2>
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
${fig('To decide later', 1, 'Three, one wide', 'The player you were looking at (or whoever is choosing blockers) gets half; the others share the rest. You liked it and left it open: the design stays with equal parts until you say.', dev('v-b4', 'sentStill', { max: 0.5, wide: 0 }))}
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

<h3 id="pile">F. What does a drag of a pile send? <i class="done">decided: one token, then the count in the bar</i></h3>
<div class="pair">
${fig('In the prototype', 0, 'One token; the bar opens at “1 of 7”', 'The count sits in the bottom bar at full button size: −, the count, +, All. Tap the count to put the bar back; the Attack button stays.', dev('v-f1', 'pileStill', { max: 0.62 }))}
${fig('The other way', 1, 'The whole pile; the bar opens at “7 of 7”', 'Faster when you mean everything, one more tap each time you do not.', dev('v-f2', 'pileStill', { max: 0.62, pileAll: true }))}
</div>
<h3 id="lock">G. A lock on your board, outside combat <i class="done">decided: on the handle, every game starts locked</i></h3>
<p>New, and not part of combat: locked, a drag never moves a card; one finger moves the camera, two zoom, taps work as always. Open, cards can be moved as today. Three places it could live, each shown locked and open. Nothing of this is built until you pick.</p>
<div class="locks">
${lockFig('1', 'On the gold line’s handle · your pick', 'Where the combat padlock already sits. Tap the handle to lock or open; dragging it still moves the line. One mark for both reasons: in a combat of yours it is closed and a tap says “Held during combat”.', 'h')}
${lockFig('2', 'At the corner of your board', 'A small chip at the right end of the line, over your board, under the thumb of a right hand. The handle stays as it is; in combat both show closed.', 'c')}
${lockFig('3', 'In the bottom bar', 'A square button beside “•••”. The largest target, but it takes room from the bar and is far from the cards.', 'b')}
</div>
<p>You picked 1, on the gold line’s handle, to try, and every game starts locked. I read that as: opening it lasts for that game only, and the next game starts locked again. Say so if you would rather it remembered your last choice.</p>
<h3 id="whole">H. “Whole table” in the middle of a fight <i class="done">decided: the lane folds</i></h3>
<p>Found on the real screen: with two rows in the lane, “Whole table” draws the large board’s cards only 9.5 points wide. You can tell them apart by colour, but you cannot read them, and they are poor targets for a tap. So it answers “which creatures” and not “what do they say”.</p>
<div class="pair">
${fig('Your pick', 0, 'The lane folds while you look', 'The lane folds down to its step track; the board gets the room back (about 3.6 times as much on the larger phone, cards up to roughly three times as wide). Whoever is fighting stands at home with a gold edge. Tap “Whole table” again and the lane returns as it was. Lifting a card or damage arriving brings it back by itself. Your half does not move. Try it: tap “Whole table” in scene 5 above.', dev('v-h1', 'wholeStill', { max: 0.62 }))}
<figure><figcaption><b><i class="alt">As built today</i>The lane stays, the board is small</b><span>The fight stays in view while you look, but the cards on the board are 9.5 points wide on the larger phone: readable only by pinching in, or one tap at a time.</span></figcaption></figure>
</div>
<h3 id="repack">I. After a fight in which one of yours died: when do your cards close the gap? <i class="done">decided: during the walk home</i></h3>
<p>Found on the real screen. Today the survivors walk home to their old places, and one frame later your whole row re-packs to close the gap the dead left: a jump (about 25 points on the larger phone, about 87 on the small one, where two rows become one). The first drawing of this board never closed the gap at all, so closing it as a motion is new to you. Play each, at real speed and slowed.</p>
<div class="pair">
${fig('What you have now', 1, 'The jump at the end', 'Survivors walk home to their old places; just after they arrive the row closes its gap in one step. This is the app today (with the turn you asked for).', dev('v-i0', 'closeDead', { max: 0.62, repack: 'late' }) + '<div class="ctl"><button data-play="v-i0">Play</button><button data-play="v-i0" data-slow="1">Slow motion</button></div>')}
${fig('Your pick', 0, 'The gap closes during the walk home', 'As the line closes, each survivor walks straight to its new place, and the cards that were not fighting glide to theirs in the same 0.84 s. One motion, nothing left at the end. On the small phone your view re-zooms in step when two rows become one.', dev('v-i1', 'closeDead', { max: 0.62 }) + '<div class="ctl"><button data-play="v-i1">Play</button><button data-play="v-i1" data-slow="1">Slow motion</button></div>')}
${fig('As first drawn', 1, 'The gaps stay', 'Survivors keep their old places and the dead leave empty ones. Nothing jumps, but your row has holes until something else re-packs it.', dev('v-i2', 'closeDead', { max: 0.62, repack: false }) + '<div class="ctl"><button data-play="v-i2">Play</button><button data-play="v-i2" data-slow="1">Slow motion</button></div>')}
</div>
<p><b>What the proposed one costs</b>, as the builder reads the code (an estimate, not measured): your table is drawn once at the start of the close instead of twice, so one drawing fewer than today; no card is drawn again; at most 22 cards glide, by moving only, on one clock. The risk is medium and sits in one place: where two rows become one, your view has to re-zoom in step with the cards, or it wobbles. That case is filmed first. If you had moved or zoomed your own view, it is left alone and only the cards glide.</p>
<p><b>My recommendation:</b> the proposed one. The jump lands on the moment you are watching, and one motion reads as the fight ending; the gaps staying would be honest to the first drawing but leaves your row looking broken.</p>
<h3 id="show">N. “Show what happens”: a story, not a card on top <i class="done">decided: as proposed, with the dim</i></h3>
<p>Your words: the highlights are not well shaped, land in places that feel random, should have a sense of where the card pops up from, the background should step back, and with the combat lane up it feels on top of the fight instead of telling what happened. I had the real screen filmed first. You were right on every point, and two things are plain mistakes.</p>
<div class="pair">
${realFig('Today, the real screen', 'The stop', 'The spell pops up in the top left corner, 58 points wide, square, coming from nowhere. The words lie on the opponent’s cards with nothing behind them.', 'today-stop')}
${realFig('Today, the real screen', 'With the lane open', 'The same spell now sits in the middle, larger, covering the track and the total. The card that died is marked down in your rows, not in the lane where it stood.', 'today-lane-result')}
</div>
<ul class="plain">
<li><b>Nothing travels.</b> The large card appears in place and vanishes in place. It never comes from a hand or a player and never goes anywhere.</li>
<li><b>One spell, two places and two sizes:</b> the corner at 58 points while the game waits for you, then the middle at 76 points when it resolves.</li>
<li><b>The table steps back only half the time:</b> a light dim while it waits; nothing at all when it resolves, so the card just lies on the cards under it.</li>
<li><b>Shape:</b> square corners, no edge, no shadow.</li>
<li><b>Mistake 1, with the lane open:</b> the card being aimed at glows at its empty place in your rows while the real one stands in the lane.</li>
<li><b>Mistake 2, with the lane open:</b> when a blocker dies, its ghost and the number are drawn at the wrong column, over one of your own creatures.</li>
<li><b>The table moves under it:</b> your rows re-pack and the line above the buttons slides while the large card is still up.</li>
<li><b>It only tells spells that remove something or hit a player.</b> A creature cast, a creature landing, damage that does not kill, and a fight between two other players show nothing.</li>
</ul>
<h3>Decided: it plays</h3>
<div class="pair">
${fig('Your pick', 0, 'A spell at one of your creatures', 'The spell comes down from its player to ONE place, always the same, at one size. The table dims behind it. Your creature is lit where it stands, in red because it is harm. The words sit on a plate under the spell. You pass; a line strikes; the skull; the spell goes back the way it came and the table returns.', dev('v-n1', 'show', { max: 0.8 }) + '<div class="ctl"><button data-play="v-n1">Play</button><button data-play="v-n1" data-slow="1">Slow motion</button></div>')}
${fig('Your pick', 0, 'The same, with the lane open', 'Nothing changes except where things are: the creature is lit in the lane, where it is fighting, and the spell stands above the lane instead of on the fight.', dev('v-n2', 'showLane', { max: 0.8 }) + '<div class="ctl"><button data-play="v-n2">Play</button><button data-play="v-n2" data-slow="1">Slow motion</button></div>')}
${fig('Not picked', 1, 'With the table blurred as well', 'The same, and the table behind is blurred a little as well as dimmed. Set aside for its cost, below.', dev('v-n3', 'show', { max: 0.62, blur: true }) + '<div class="ctl"><button data-play="v-n3">Play</button></div>')}
</div>
<p><b>What it will be, part by part.</b> One place: centred, just above the gold line (above the lane when it is open), 96 points wide, rounded like a card, a fine gold edge and a soft shadow. Where from: an opponent’s spell comes down from that opponent’s box at the top and goes back up; your own comes up from your hand and goes back down (0.42 s each way, as it plays above). The table: a dim over everything except the spell, the cards it is about and the words, both while it waits and while it resolves. The card it is about: lit where it really stands, a little larger, for harm the red light and a fine, subtle red edge (your pick in question L), the usual purple for anything else. The words: on a small plate under the spell, never on cards. The result: a line from the spell to the card, then what happened to it (the skull, the red numbers, or the card travelling to its owner’s hand for a bounce). Your rows hold still until it is over.</p>
<p><b>Cost.</b> The dim is one extra layer that only fades: cheap. Four things move at most (the spell, the lit card, the line, the plate), by moving and fading only, nothing looping. A real blur of the whole table is different: the phone has to re-blur the table for every frame anything under it moves, and it is not built into the app today (it would need a new native part, so a new build from the store, not an update). I have not measured it. So it is the dim without the blur; and if the dim’s fade ever stutters on an old phone, the fallback is the same dim switched on and off with no fade.</p>
<p><b>Your answer:</b> “agree with the proposed design”. The two smaller things you left to me, decided so: <b>the spell is 96 points wide</b>, one size everywhere. It is there to say which spell and whose, not to be read; at about 160 it would cover the lane on a small phone, which is the fault you pointed at. <b>It tells the same moments it tells today</b> (a spell aimed at something of yours, something removed, a hit on a player), now told properly. Telling more (a creature cast, damage that does not kill, a fight between two others) would add stops to every turn, so it is a separate step for later, with its own drawings.</p>
<h3 id="dmg">M. A damaged creature shows it in its own numbers <i class="done">decided: the whole box red</i></h3>
<p>Your words: “a 3/3 card receives 2 dmg … show it as 3/1 on red … Simple”. One snag found in the code: a red number box already means “smaller than printed”. A 3/3 with a −1/−1 counter is “2/2” on red today, and that lasts; damage is gone at the end of the turn. If damage used the same red box, the two could not be told apart. Three cards each: a 3/3 that took 2; a 3/3 with a −1/−1 counter; a 3/3 pumped to 5/5 that took 2.</p>
<div class="pair">
${dmgFig('Not picked', 1, 'Only the toughness turns red', '“3/1”, the 1 in red. The box keeps its own meaning (grey as printed, red smaller, green larger). One line to learn: a red digit is damage and heals at the end of the turn; a coloured box is a changed size.', ptCard('shaman', '3/<em class="dm">1</em>', '', '', 'took 2') + ptCard('knight', '2/2', 'lo', '', '−1/−1 counter') + ptCard('tyrant', '5/<em class="dm">3</em>', 'hi', '', 'pumped, took 2'))}
${dmgFig('Your pick', 0, 'The whole box red', '“3/1” on red. Simplest to draw, but the damaged 3/3 and the 3/3 with a counter look the same kind of thing, and a pumped creature loses its green.', ptCard('shaman', '3/1', 'lo', '', 'took 2') + ptCard('knight', '2/2', 'lo', '', '−1/−1 counter') + ptCard('tyrant', '5/3', 'lo', '', 'pumped, took 2'))}
${dmgFig('Today', 1, 'The numbers stay, a small label says it', '“3/3” with “2 dmg” above. Only on the board; the lane, the small boards and the show draw nothing.', ptCard('shaman', '3/3', '', '2 dmg', 'took 2') + ptCard('knight', '2/2', 'lo', '', '−1/−1 counter') + ptCard('tyrant', '5/5', 'hi', '2 dmg', 'pumped, took 2'))}
</div>
<p><b>My recommendation:</b> the proposed one, and everywhere a creature’s numbers are drawn (board, lane, small boards), replacing the “2 dmg” label. Two rules that come with it: a creature that cannot be destroyed never reads below 0 (“3/0”); and a creature that will die shows the skull, whatever its numbers. One honest limit: at the stop <i>before</i> a damage spell the game cannot yet tell the result for every spell (X, prevention, doubling), so there the sentence keeps saying it (“will deal 3 damage to your Bear”) and the numbers change when the damage lands. Combat is different: the game already knows, so the lane can show it.</p>
<h3 id="harm">L. “Show what happens”: a mark on a card that is about to be hurt but will not die <i class="done">damage: its own numbers (question M)</i> <i class="done">other harm: decided, red light and a subtle red edge</i></h3>
<p>These are the real screen, not drawings. The show stops before a spell that targets one of your cards and says what will happen. A card that will die now carries the skull, as you asked. The old dagger also sat on cards that would only be hurt (damage, a bounce, exile, a tap); a skull there would be untrue. So what goes on those?</p>
<div class="pair">
${markFig('As it will ship now', 0, 'No mark', 'The words above, the purple glow and the raised card say which one. Nothing new to learn.', 'real-e02973c5-mark-none')}
${markFig('Or', 1, 'A small red diamond', 'Built and set aside. 15 points, the app’s danger colour. It says “this one is the target” at a glance, but it is one more sign to learn.', 'real-402778ea-mark-diamond')}
${markFig('For comparison', 1, 'The skull, when it will die', 'Decided. “Destroy” and “sacrifice” before they happen, and every death.', 'real-e02973c5-mark-skull')}
</div>
<p>Your answer: “yes a mark but not a red diamond.. just something else.. like a highlight or something”. So here is the highlight itself doing the marking, drawn (these four are drawings, not the real screen). Today the card about to be touched is raised with a soft purple light behind it, whatever is about to happen to it.</p>
<div class="pair">
${harmFig('Today', 1, 'Purple light, the same for everything', 'It says “this card”, not “this card is in trouble”.', 'now')}
${harmFig('Not picked', 1, 'The light turns red when it is harm', 'The same soft light behind the card, in the danger red, for a bounce, an exile, a tap or damage it will survive. Purple stays for everything else (a pump, a counter added, a card chosen). Nothing new on the card.', 'glow')}
${harmFig('Not picked', 1, 'A thin red edge', 'The card keeps its purple light and gets a fine red line around it, like the gold edge of a creature that is fighting.', 'edge')}
${harmFig('Your pick', 0, 'Both, the edge kept subtle', 'Red light and a fine red edge: one point, at about half strength, as you asked (“subtly red edge please”). Redrawn here with the quieter edge.', 'both')}
</div>
<p><b>Your answer:</b> “Both (subtly red edge please)”. So a card about to be bounced, exiled, tapped, or damaged without dying gets the red light behind it and a fine red edge, one point wide at about half strength. Purple stays for everything that is not harm; the skull stays for what will die. It costs nothing extra to draw: the light is already there and only changes colour, and the edge is one line on a card that is already raised. It is part of the show in question N and is built with it.</p>
<h3 id="wide">K. Your idea: tap one opponent’s side and it takes the whole width <i class="done">decided: build it as it plays</i></h3>
<p>Your words: “tap on one of the sides (like on the players battlefield) and it enlarges to cover the whole length of the screen, so you can have an overview of all, or go into each”. Drawn as I read it; it plays, and you can use it: tap an opponent’s side.</p>
<div class="pair">
${fig('Your idea, playing', 0, 'Overview, then into one, then into another, then back', 'Thirteen attackers at Ana are crowded in her third. A tap on her side makes it the whole width: her creatures larger, every attacker with room and its numbers. The others wait as names along the top with what is sent at them; a tap on a name goes into that one, “All” goes back.', dev('v-k1', 'wide', { max: 0.8 }) + '<div class="ctl"><button data-play="v-k1">Play</button><button data-play="v-k1" data-slow="1">Slow motion</button></div>')}
${fig('Inside one', 0, 'Ana’s side, wide', 'While it is wide, a creature dragged anywhere above the line goes at Ana; to attack somebody else you tap their name first.', dev('v-k2', 'wideStill', { max: 0.62 }))}
</div>
<p><b>What I was not sure of</b>, each drawn the way the prototype does it:</p>
<ul class="plain">
<li><b>How you get back and across.</b> Names along the top (“All · Ana · Beto · Caro”), the wide one in gold, each with what is sent at it. The other reading: swipe sideways between players, with no names.</li>
<li><b>Sending at somebody else while one side is wide.</b> Tap their name, then drag. The other reading: drag the card up onto a name.</li>
<li><b>Does it work when you are attacked?</b> The prototype only does it while you attack. When you block, the whole lane is already yours.</li>
<li><b>“One wide”</b>, which you left open: this replaces it. Equal thirds are the overview; a tap makes one wide.</li>
</ul>
<p><b>Cost</b>, counted from the design, not measured: the same kind of motion as the line opening (pictures and cards travel by moving only, 0.28 s), one drawing of the table per tap, and the attackers in that side drawn once as they spread. If you like it, the four drawings below (question J) are no longer needed.</p>
<h3 id="full">J. Ten attackers at one player: how do you read their numbers? <i class="done">set aside for your idea above</i></h3>
<p>Found on the real screen. An opponent’s part of the lane is 125 points wide while you choose and a card is 40, so with many attackers each card covers the bottom right corner of the one before, where the numbers are. With ten, only the front card can be read. Drawn at twice the size, ten attackers at Ana, one of them a 14/1.</p>
<div class="pair">
${fullFig('As it is now', 1, 'Only the front card reads', 'What is live today.', 'now')}
${fullFig('Proposed', 0, 'A covered card carries its numbers at its left edge', 'Power above toughness in a narrow plate; the front card keeps “6/6”. Every card stays in sight, at its size, with its own tap to take it back. The numbers are small (9 points).', 'a')}
${fullFig('Or', 1, 'The usual “3/3”, moved to the left edge', 'Easier to read, but it needs 22 points a card: fine with four or five, covered again beyond that.', 'b')}
${fullFig('Or', 1, 'Five in sight, the rest counted', 'Always readable, but five attackers you sent are out of sight and cannot be tapped to take them back.', 'c')}
</div>
<p><b>My recommendation:</b> the proposed one, always the same shape whenever a card is covered. Its cost, as the builder reads the code: nothing moves and nothing new is drawn at rest; a card is drawn again only when it becomes covered or uncovered. The widths are worked out from the letter size, not measured on a screen.</p>
<h3>E. The mark for “it dies” <i class="done">decided: filled</i></h3>
<p>No dagger. A small skull, in the colour of the number it stands beside: next to a blocker’s number when it has lethal, in the hint, and on a creature that fell. Each is shown at the two sizes it is used at. The prototype uses the filled one.</p>
<div class="marks">${markStrip('In the prototype', 0, false)}${markStrip('The other way', 1, true)}</div>

<h2>Where the live lane is not what you picked</h2>
<p>You picked A, “the line opens”, with attackers chosen as in C, “face to face”. This is where what went live differs, and why.</p>
<div class="tw"><table><tr><th></th><th>The board showed</th><th>What was built</th><th>Why it drifted</th></tr>${DRIFT.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</table></div>

<h2>What will be built</h2>
<p>Each part has a name. The build is checked against this list line by line, and against the scenes above frame by frame.</p>
<ol class="build">${BUILD.map(([n, t]) => `<li><b>${n}.</b> ${t}</li>`).join('')}</ol>
<h3>The times, as one table</h3>
<p>The values preselected beside the phone, from what you said. Change one there and tell me; this table is what gets built.</p>
<div class="tw"><table><tr><th></th><th>Drawn</th><th>To build</th><th>Your words</th></tr>${TIMES.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join('')}</tr>`).join('')}</table></div>
<p class="dimw">The cost of longer times is not drawing, it is waiting: nothing may block a tap while these play. A tap during the opening, the blow or the close ends the motion at once and does what it was for.</p>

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

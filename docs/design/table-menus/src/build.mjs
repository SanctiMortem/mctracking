/**
 * Writes ../board.html: the virtual table's menus after the council of 2026-12-28 (today's map, the proposed map, ten
 * changes before and after, what is left alone, words, cost). node docs/design/table-menus/src/build.mjs
 * The phone and the sheet are the kits of docs/design/table-recap and docs/design/report-wrong.
 */
import fs from 'node:fs';
import { phone } from '../../table-recap/src/table.mjs';
import { action, kitCss, scene, sheet } from '../../report-wrong/src/kit.mjs';

const ph = (modal) => phone({ ...scene('en'), cls: 'up' }).replace(/<\/div>\s*$/, `<div class="mod">${modal}</div></div>`);
const mv = (l, h = '') => action(l, h, 'mv');
const cut = (l, h = '') => action(l, h, 'cut');
const nw = (l, h = '') => action(l, h, 'nw');
const a = action;
const gap = '<div class="gp"></div>';
const head = (t) => `<div class="hdg">${t}</div>`;
const chips = (label, names, cls = '') => `<div class="chs ${cls}"><span>${label}</span>${names.map((n) => `<i>${n}</i>`).join('')}</div>`;
const fig = ([cap, modal, note = '']) => `<figure><figcaption><b>${cap}</b>${note ? `<span>${note}</span>` : ''}</figcaption><div class="zm">${ph(modal)}</div></figure>`;
/** A strip of the screen drawn as boxes (not the real pixels): `cells` = [label, class] */
const strip = (cap, cells, note = '') => `<figure class="sfig"><figcaption><b>${cap}</b>${note ? `<span>${note}</span>` : ''}</figcaption><div class="stp">${cells.map(([l, c = '']) => `<i class="${c}">${l}</i>`).join('')}</div></figure>`;
const flow = (cap, steps, n) => `<figure class="sfig"><figcaption><b>${cap}</b><span>${n}</span></figcaption><div class="flw">${steps.map((s) => `<i>${s}</i>`).join('<u>›</u>')}</div></figure>`;

// ── The ten changes ──
const CHANGES = [
  {
    id: 'c1', title: 'The game menu: 15 rows to 10, and it stops scrolling',
    why: 'For a host with the rules engine on, “•••” has 15 rows and the last seven are off the screen: Concede, End the game and Leave among them. After: what you use in a game on top, two small sheets for settings and for repairs, the ways out together at the end. With the engine off, “Untap all” and “Create a token” stay on top, because then they are how you play.',
    taps: 'Game log, Stack, dice, report, concede, leave: 2 taps as now. Untap all, Discard at random, animations, recap: 2 → 3. Token, many creatures, engine off: one more tap each. The list view stays on top (someone who cannot see the cards must not hunt for it).',
    figs: [
      fig(['Today · 15 rows', sheet('More', '', [mv('Untap all'), mv('Create a token…'), mv('Modify creatures…', 'many at once'), a('Stack and history'), a('Show the board as a list'), mv('Board show: off', 'no arrows or highlights'), mv('Recap when I come back'), a('Roll a die or flip a coin…'), a('Game log'), a('This was wrong'), mv('Discard at random'), mv('Switch the rules engine off', 'play on by hand'), a('Concede…', 'you lose this game'), a('End the game…', 'pick the winner'), a('Leave the table', 'you can come back')].join('')), 'the sheet scrolls; the last rows are cut here as on a phone']),
      fig(['After · 10 rows', sheet('Game menu', '', [a('Game log'), a('The stack', 'what is on it, what resolved'), a('Roll a die or flip a coin…'), a('Show the board as a list'), nw('Animations and recap ›', 'only what stops me · recap on'), nw('Fix the game by hand ›', 'tokens, untap, discard, rules off'), a('Report a rules mistake', 'only you see it'), gap, a('Concede…', 'you lose this game'), a('End the game…', 'pick the winner'), a('Leave the table', 'you can come back')].join(''))]),
      fig(['New · Fix the game by hand', sheet('Fix the game by hand', 'When the game got something wrong, or cannot read a card', [a('Create a token…'), a('Change many creatures at once…', 'size, counters, abilities'), a('Untap all'), a('Discard at random'), a('Switch the rules engine off', 'play on by hand')].join(''))]),
      fig(['New · Animations and recap', sheet('Animations and recap', '', [a('Animations', 'Only what stops me'), a('Recap when I come back', 'On')].join(''))]),
    ],
  },
  {
    id: 'c2', title: 'A card: one place to fix it',
    why: 'Today the repairs for one card live in two sheets. “More” has move, face down, transform, copy, phase, attach. “By hand…” has counters, control, marks, becomes a copy. Both are one tap from the card, and a wrong guess means starting over. For a creature with no ability, the first row of “More” is “Put a trigger on the stack”, in gold, as if it were the thing to press. After: one sheet, “Fix this card…”, with everything in it and nothing gold. The card’s panel goes from Tap · Counters · More · By hand… to Tap · Counters · Fix this card…; “More” shows only when the card has more abilities than fit, or is a pile of tokens. With the engine off nothing changes: those rows are how you play.',
    taps: 'Every repair stays 3 taps from the table (card, Fix this card…, the row). Moving a card: 3 as now. The panel has one button fewer.',
    figs: [
      fig(['Today · “More” on your creature', sheet('Hoarding Dragon', '', [a('Put a trigger on the stack', '', 'pri'), cut('Tap', 'also on the card'), cut('Counters', 'also on the card'), mv('Turn face down'), mv('Make a copy'), mv('Phase out'), mv('Attach to a card…'), cut('By hand…', 'also on the card'), chips('Move to', ['Hand', 'Graveyard', 'Exile', 'Library top', 'Library bottom'], 'mvc')].join('')), '8 rows and 5 chips; and a second sheet, “By hand…”, with 26 more']),
      fig(['After · Fix this card…', sheet('Fix: Hoarding Dragon', 'When the game got it wrong', [chips('Move to', ['Hand', 'Graveyard', 'Exile', 'Library top', 'Library bottom']), head('Its state'), chips('', ['Tap', 'Turn face down', 'Transform', 'Phase out', 'Attach…']), head('Counters'), chips('', ['+1/+1  − +', '−1/−1  − +', 'shield', 'stun', 'other…']), head('Whose it is'), chips('', ['Mine until end of turn', 'Mine for good', 'To Ana']), head('What it is'), chips('', ['Create a token copy', 'Turn into a copy of…', 'Marks ›', 'Goaded, exerted… ›']), a('Add a missed trigger or ability…')].join('')), 'one sheet, in the order a repair is needed; nothing gold']),
      strip('The card’s panel, today', [['Activate', 'gd'], ['Tap'], ['Counters'], ['More', 'x'], ['By hand…', 'x']]),
      strip('The card’s panel, after', [['Activate', 'gd'], ['Tap'], ['Counters'], ['Fix this card…', 'n']], '“More” comes back only for a card with more abilities, or a pile of tokens'),
    ],
  },
  {
    id: 'c3', title: 'The pass sheet: the same options, in three groups',
    why: 'Nothing is merged: each option does something different. What changes is the order and the length. Today the nine or ten options come in the order they were built, each with a hint of up to four lines, and the sheet scrolls. After: “Just once” on top (the two holds you reach for in a hurry), then “Every time” (the standing choices, the table’s default first), then “Questions”. Only the chosen row shows its hint (a screen reader still hears every hint). Two near-twins get words that tell them apart.',
    taps: 'Every option: 2 taps, as now. No scrolling to reach one.',
    figs: [
      fig(['Today · 10 options', sheet('When the game passes for you', '', [a('Pass until something targets me', 'the table’s default: you stop when a spell or ability aims at you or yours'), a('Pass everything, even aimed at me', 'few stops; you give up your answers'), a('Hold next priority (once)', 'one stop, then back to your choice'), a('Hold when I could answer', 'stops where a card or ability of yours could be used'), a('Hold every priority', 'always stops'), a('Stop when I could respond', 'stops on opponents’ spells and abilities'), a('Hold before the turn ends', 'Once · Always'), a('When nothing in my hand fits', 'Always ask me · Skip what I can’t do')].join('')), 'long hints on every row; it scrolls']),
      fig(['After · the same 10, grouped', sheet('When the game passes for you', '', [head('Just once'), a('Hold next priority'), chips('Hold before the turn ends', ['Once', 'Always']), head('Every time'), a('Pass until something targets me', 'you stop when a spell or ability aims at you or yours', 'sel'), a('Hold in any step if I could answer'), a('Stop for their spells if I could respond'), a('Hold every priority'), a('Pass everything, even aimed at me'), head('Questions'), chips('When nothing in my hand fits', ['Always ask me', 'Skip what I can’t do'])].join('')), 'hint only under the chosen row']),
    ],
  },
  {
    id: 'c4', title: 'The pass setting stays during a combat',
    why: 'On phones narrower than 430 points, which is most phones, the pass setting leaves the bar while the combat lane is open. That is the moment a careful player wants “Hold next priority”. After: it stays, as its icon alone, whenever you are not the one choosing attackers or blocks.',
    taps: 'Hold once during a combat: not possible today on a narrow phone → 2 taps.',
    figs: [
      strip('Bar during a combat, today (under 430 wide)', [['Zones'], ['•••'], ['Mana'], ['Waiting for Ana', 'w']], 'no pass setting'),
      strip('After', [['Zones'], ['•••'], ['Mana'], ['Waiting for Ana', 'w'], ['⚡', 'n']], 'the setting, icon only'),
    ],
  },
  {
    id: 'c5', title: 'Casting pays at once when there is nothing to choose',
    why: 'Every spell opens the pay sheet, and nearly always only to press “Tap 3 and cast” on what the game already picked. After: when there is no choice to make (no X, no kicker, no modes, one way to cast, nothing sacrificed, and the lands picked are all you could pick from or all alike) Cast taps them and casts. Anything with a choice opens the sheet as today. Undo takes it back, mana included.',
    taps: 'A plain spell: 3 taps → 2, several times a turn. This is the largest saving on the board for what is done every turn.',
    figs: [
      flow('Today', ['lift the card', 'Cast', 'Tap 3 and cast'], '3 taps, a sheet each time'),
      flow('After, nothing to choose', ['lift the card', 'Cast'], '2 taps, no sheet'),
      flow('After, something to choose', ['lift the card', 'Cast', 'choose, then Tap 3 and cast'], 'as today'),
    ],
  },
  {
    id: 'c6', title: 'A lifted hand card: words, and no bin beside Cast',
    why: 'Beside Cast sit two icons with no words: “⋮” and a bin. The bin discards the card at once, with no question, and to a new player it looks like “put it back”. With the engine on, discarding by hand is a repair. After: “More” in words; with the engine on, Discard is the first row of that menu; with the engine off the bin stays, with its word.',
    taps: 'Discard by hand with the engine on: 2 → 3. Cast and More: unchanged.',
    figs: [
      strip('Today', [['Zones'], ['Cast', 'gd big'], ['⋮'], ['🗑', 'x']]),
      strip('After, engine on', [['Zones'], ['Cast', 'gd big'], ['More', 'n']], 'Discard is the first row of More'),
      strip('After, engine off', [['Zones'], ['Play', 'gd big'], ['More', 'n'], ['Discard', 'n']]),
    ],
  },
  {
    id: 'c7', title: 'The library sheet: looking first, nothing gold but casting',
    why: 'The library’s gold button is “Draw 1”, although the game draws for you: someone who opens it out of curiosity draws an extra card, and Undo cannot make them unsee it. After, with the engine on: what you may do by the rules on top, the by-hand rows under a heading, none of them gold. With the engine off the sheet stays as it is.',
    taps: 'Every row: 3 taps, as now.',
    figs: [
      fig(['Today', sheet('Library · 70', '', [a('Draw 1', '', 'pri'), a('Draw…'), a('Look at the top…', 'scry, surveil'), a('Search', 'tutor'), a('Shuffle'), a('Mill…'), a('Exile the top card…'), a('Play with the top card revealed')].join(''))]),
      fig(['After, engine on', sheet('Library · 70', '', [a('Search', 'find a card'), a('Look at the top…', 'scry, surveil'), head('By hand, when the game missed it'), a('Draw 1'), a('Draw…'), a('Shuffle'), a('Mill…'), a('Exile the top card…'), a('Play with the top card revealed')].join(''))]),
    ],
  },
  {
    id: 'c8', title: '“Stack ›” on the event line from one item',
    why: 'The line under the table offers “Stack ›” only with two or more items. With one wrong item on the stack, taking it off or changing its target goes through “•••”. After: “Stack ›” shows whenever the stack is not empty; “Log ›” is back as soon as it is empty and is always in the game menu.',
    taps: 'Remove or retarget a lone stack item: 3 taps → 2.',
    figs: [
      strip('Event line, one item, today', [['Ana casts Cut Down, at your Atarka', 'w'], ['Log ›']]),
      strip('After', [['Ana casts Cut Down, at your Atarka', 'w'], ['Stack 1 ›', 'n']]),
    ],
  },
  {
    id: 'c9', title: 'A player’s sheet: the fix first, the double out',
    why: 'In an opponent’s sheet “By hand…” (their life, poison, commander tax and 30 more) sits below two rows needed less: “Look at their board”, which one tap on their box already does, and “Exile the top card…”. And “Reveal my hand”, which is not a repair, is the last of 37 controls in your own by-hand sheet. After: “Fix this player…” first; “Look at their board” gone; “Reveal my hand” on your own life sheet.',
    taps: 'Their life by hand: 4 taps as now, but the row is first. Reveal my hand: 3 taps at the bottom of a long sheet → 2.',
    figs: [
      fig(['Today · an opponent', sheet('Ana', 'Life 31 · 6 cards', [cut('Look at their board', 'a tap on their box does it'), a('Exile the top card of Ana’s library'), mv('By hand…'), a('Commander damage dealt to Ana', '− 0 +')].join(''))]),
      fig(['After', sheet('Ana', 'Life 31 · 6 cards', [nw('Fix this player…', 'life, poison, counters, turns'), a('Commander damage dealt to Ana', '− 0 +'), a('Exile the top card of Ana’s library')].join(''))]),
      fig(['After · your own sheet', sheet('Life and poison', '', [chips('Life', ['−5', '−1', '+1', '+5']), chips('Poison', ['−1', '+1']), a('Counters and effects…'), nw('Reveal my hand', 'everyone sees it'), a('Fix this player…')].join(''))]),
    ],
  },
  {
    id: 'c10', title: 'Tablets: nearer the thumbs',
    why: 'Three things read from the code, none seen on a tablet. In landscape the piles, “•••” and Mana are stacked from the top of the left rail, the far corner, while the bottom of that rail is empty. Upright, lifting a hand card hides End turn, the pass setting, “•••” and Mana as on a small phone, though the bar is 800 points wide. And in landscape “Attack with n” is drawn twice. After: the rail fills from the bottom, Mana lowest; on a tablet a lifted card hides nothing; one “Attack with n”.',
    taps: 'End turn with a card lifted, tablet upright: 2 → 1. The rest: the same taps, a shorter reach.',
    figs: [
      `<figure class="sfig"><figcaption><b>Landscape, today</b><span>the rail fills from the top</span></figcaption><div class="tab"><div class="rail"><i>Library</i><i>Graveyard</i><i>Exile</i><i>•••</i><i>Mana</i></div><div class="bd">the table</div><div class="col"><i class="w">players, life, undo</i><i class="gd">Next step</i></div></div></figure>`,
      `<figure class="sfig"><figcaption><b>Landscape, after</b><span>from the bottom, Mana by the thumb</span></figcaption><div class="tab"><div class="rail dn"><i>Exile</i><i>Graveyard</i><i>Library</i><i>•••</i><i class="n">Mana</i></div><div class="bd">the table</div><div class="col"><i class="w">players, life, undo</i><i class="gd">Next step</i></div></div></figure>`,
    ],
  },
];

// ── The map: where things live, by taps from the idle table. f: e every turn, s some games, r repair, o once or settings. to: taps after (when it changes) ──
const MAP = [
  ['Next step / Pass / Resolve', 'e', 1], ['End turn (asks when you could still act)', 'e', 1], ['Pass this turn', 'e', 1], ['Tap a land for mana', 'e', 1], ['Read a card', 'e', 1],
  ['Open the hand, lift a card', 'e', 1], ['Tap a player’s box: their board', 'e', 1], ['Both boards whole (crosshair)', 'e', 1], ['The event line: what just happened', 'e', 1], ['Don’t attack / Attack with n', 'e', 1],
  ['Undo', 's', 1], ['Answer', 's', 1], ['All n', 's', 1], ['Pass setting (opens its sheet)', 's', 1], ['Zones', 's', 1], ['Stack n › (two or more items)', 's', 1], ['Log ›', 's', 1], ['Padlock on the gold line', 's', 1], ['Whole table (lane)', 's', 1], ['+ All (lane)', 's', 1], ['Hold a card: tap it or pick its ability', 's', 1], ['Your badges', 's', 1],
  ['Your life', 'r', 1], ['Hold the line: report', 'r', 1],
  ['Cast / Play a lifted card', 'e', 2], ['A card’s main ability (panel)', 'e', 2], ['The large card', 'e', 2], ['Send a lifted attacker (tap a player)', 'e', 2],
  ['A pile: library, graveyard, exile', 's', 2], ['Pass sheet: 9 or 10 options', 's', 2], ['Mana sheet: a source', 's', 2], ['Panel: Tap · Counters · More', 's', 2], ['Their graveyard, exile (rail)', 's', 2], ['A player’s details', 's', 2], ['••• Stack and history', 's', 2], ['••• Game log', 's', 2],
  ['••• dice · list view', 'o', 2], ['••• board show · recap', 'o', 2, 3], ['••• Leave · End the game', 'o', 2],
  ['Panel: By hand…', 'r', 2], ['Bin on a lifted card (discards at once)', 'r', 2, 3], ['••• Untap all · Discard at random', 'r', 2, 3], ['••• This was wrong', 'r', 2], ['Your life and poison ±', 'r', 2],
  ['Pay: Tap n and cast', 'e', 3, 2],
  ['Card menu: more abilities, token piles', 's', 3], ['Library: look, search', 's', 3], ['Reveal my hand (last of 37)', 's', 3, 2],
  ['••• Concede · New game', 'o', 3],
  ['Card menu: move, face down, copy, phase, attach (8 rows, 5 chips)', 'r', 3], ['By hand, a card: 26 to 34 controls', 'r', 3], ['By hand, yourself: 37 controls', 'r', 3], ['••• Create a token · Modify creatures', 'r', 3, 4], ['••• Switch the rules engine off', 'r', 3, 4], ['Library: draw, shuffle, mill, exile top', 'r', 3], ['Stack: remove, reorder (one item)', 'r', 3, 2], ['An opponent: by hand, exile top, commander damage', 'r', 3],
  ['Zone browser: flashback, escape, read', 's', 4], ['Reveal one hand card', 's', 4],
  ['By hand, an opponent: 35 controls (their life)', 'r', 4], ['Let me play it…', 'r', 4], ['Stack item: change targets or controller', 'r', 4], ['Report: share', 'o', 4],
];
const FREQ = { e: 'every turn', s: 'some games', o: 'once, or a setting', r: 'repair by hand' };
const col = (n, after) => { const here = MAP.filter(([, , t, to]) => (after ? to ?? t : t) === n || (n === 4 && (after ? to ?? t : t) > 4));
  return `<div class="mc"><h4>${n === 4 ? '4 taps or more' : `${n} tap${n > 1 ? 's' : ''}`}<span>${here.length}</span></h4>${['e', 's', 'o', 'r'].flatMap((f) => here.filter((m) => m[1] === f).map(([name, , t, to]) => `<i class="f-${f} ${after && to ? 'chg' : ''} ${!after && to ? 'will' : ''}">${name}${after && to ? `<s>was ${t}</s>` : ''}</i>`)).join('')}</div>`; };
const map = (after) => `<div class="map" tabindex="0" role="group" aria-label="${after ? 'Proposed' : 'Today'}: controls by taps, scroll sideways">${[1, 2, 3, 4].map((n) => col(n, after)).join('')}</div>`;

const WORDS = [
  ['Whole table (while the lane is folded)', 'Back to the fight', 'The same words fold it and bring it back; only the colour differs'],
  ['I’ll do it by hand', 'Pause the rules, I’ll do it by hand', 'It stops the whole engine until “Turn on”, not one step'],
  ['This was wrong', 'Report a rules mistake', 'Says what happens next'],
  ['By hand… (three sheets)', 'Fix this card… · Fix this player… · Change targets or controller…', 'Three different sheets share one name'],
  ['More (the ••• sheet’s title)', 'Game menu', 'The card’s button has the same word'],
  ['Stack and history', 'The stack', 'The sheet it opens is titled “The stack”'],
  ['Put onto the battlefield · Put it there without casting · To battlefield · Move to › Battlefield', 'Battlefield, without casting', 'One act, four names'],
  ['Make a copy · Becomes a copy of…', 'Create a token copy · Turn this into a copy of…', 'They do opposite things'],
  ['Put a trigger on the stack', 'Add a missed trigger or ability…', 'Says when to use it'],
  ['Just tap', 'Tap only, no ability', 'Why “just”?'],
  ['Pay for me', 'Back to the suggested lands', 'It does not pay: it puts the game’s picks back'],
  ['See card (on a “to do by hand” note)', 'Open its menu', 'It opens the card’s actions, not the card'],
  ['Start over (dividing damage)', 'The game’s split', 'It returns to the engine’s division, not to zero'],
  ['Recap when I come back / No recap when I come back', 'Recap when I come back: on / off', 'It says what a tap will do; its neighbour says what is on now'],
  ['Ask me (pass button) · Always ask me (in its sheet)', 'If I can respond · Always ask me', 'Two different settings that read as one'],
  ['Hold when I could answer · Stop when I could respond', 'Hold in any step if I could answer · Stop for their spells if I could respond', 'Near-twins today; they stop at different moments'],
  ['Drag your attackers · Draw your blocks', 'Tap or drag your attackers · Tap yours, then the attacker', 'Tapping works too, and nobody is told'],
  ['Look at the hidden card · Look at the card under it', 'Look at the hidden card', 'One act, two names'],
  ['Grave · Graveyard', 'Graveyard', 'Two names for one zone'],
  ['Hints “scry, surveil”, “tutor”, “morph, manifest”, “foretell”', 'the same, from the word files', 'English fixed in the code: they never appear in Spanish'],
  ['Labs: “Virtual table… no rules engine. Nothing is saved or shared yet” · “Rules engine: solo games on this device”', 'text that matches the app', 'Both are out of date'],
];

const page = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Table menus: the council's map and ten changes</title>
<meta name="claude:search" content="A proposal board for the menus of a phone card-game table. It maps every control by how many taps it takes today and after the proposal, then shows ten changes before and after at phone size: a shorter game menu, one repair sheet per card, a grouped pass sheet, paying at once, and smaller ones. It lists what is left alone, labels to reword, and the cost in drawing.">
<style>
:root{color-scheme:dark;--page:#0a0d12;--ink:#e8ecf4;--ink2:#b6c7e8;--dim:#8a95a8;--rule:#2c3544;--gold:#e9c400;--serif:NS,Georgia,serif;--sans:WS,system-ui,sans-serif}
${kitCss()}
*{box-sizing:border-box}
html{background:var(--page)}body{margin:0;background:var(--page);color:var(--ink);font:400 16px/1.5 var(--sans);-webkit-text-size-adjust:100%}
.pg{max-width:1180px;margin:0 auto;padding:22px 14px 72px}
h1,h2,h3,h4{font-family:var(--serif);margin:0;text-wrap:balance}h1{font-size:28px;line-height:1.2}h2{font-size:23px;line-height:1.25}h3{font-size:18px;line-height:1.3}
p{margin:0;max-width:70ch}.lead{color:var(--ink2);margin-top:10px}
section{padding-top:42px}
.say{margin-top:12px;border-left:2px solid var(--gold);padding:2px 0 2px 14px;color:var(--ink2)}.say b{color:var(--ink)}
.bar{position:sticky;top:0;z-index:99;display:flex;flex-wrap:wrap;gap:6px;align-items:center;padding:8px 0;margin-top:16px;background:var(--page);border-bottom:1px solid var(--rule)}
.bar button{font:600 13.5px var(--sans);min-height:40px;padding:0 12px;border-radius:8px;border:1px solid #3a4554;background:#1c222e;color:var(--ink);cursor:pointer}
.bar button[aria-pressed="true"]{border-color:var(--gold);color:var(--gold)}button:focus-visible,a:focus-visible,.rowp:focus-visible,.map:focus-visible{outline:2px solid var(--gold);outline-offset:2px}
.jump{display:flex;flex-wrap:wrap;gap:6px 16px;margin-top:12px}.jump a{color:var(--ink2);font-weight:600;font-size:15px;text-decoration:none;border-bottom:1px solid var(--rule)}
.key{display:flex;flex-wrap:wrap;gap:6px 18px;margin-top:12px;color:var(--ink2);font-size:14.5px}.key i{display:inline-block;width:14px;height:14px;border-radius:3px;margin-right:7px;vertical-align:-2px}
.k-e{background:#e9c400}.k-s{background:#5b8bc4}.k-o{background:#5d6b80}.k-r{background:#8a4a58}.k-mv{background:#3d5a80}.k-cut{background:#7a3440}.k-nw{background:#6b5600}
.map{display:flex;gap:10px;overflow-x:auto;margin:14px -4px 0;padding:4px}.mc{flex:1 0 230px;background:#10141a;border:1px solid var(--rule);border-radius:10px;padding:10px;display:flex;flex-direction:column;gap:5px}
.mc h4{font-size:15px;display:flex;justify-content:space-between;margin-bottom:4px}.mc h4 span{font:500 13px var(--sans);color:var(--dim)}
.mc i{font-style:normal;font-size:13px;line-height:17px;padding:5px 8px;border-radius:6px;background:#1c222e;border-left:3px solid #5d6b80;color:var(--ink2)}
.mc i.f-e{border-left-color:#e9c400;color:var(--ink)}.mc i.f-s{border-left-color:#5b8bc4}.mc i.f-r{border-left-color:#8a4a58;color:var(--dim)}
.mc i.chg{outline:1.5px solid var(--gold);background:#2a2610;color:var(--ink)}.mc i.will{outline:1px dashed #6b7890}.mc i s{text-decoration:none;float:right;color:var(--gold);font-size:12px;margin-left:8px}
.chg-h{margin-top:30px;padding-top:20px;border-top:1px solid var(--rule)}.chg-h header{display:flex;gap:12px;align-items:flex-start}.tag{flex:none;font:700 15px/30px var(--serif);min-width:38px;text-align:center;border:1px solid #3a4554;border-radius:6px;color:var(--ink2)}
.chg-h p{color:var(--ink2);margin-top:6px}.chg-h .tp{color:var(--ink);font-size:15px}.chg-h .tp b{color:var(--gold);font-weight:600}
.rowp{display:flex;gap:20px;overflow-x:auto;padding:16px 4px 12px;margin:0 -4px;align-items:flex-start}
figure{flex:none;margin:0;width:300px}figcaption{min-height:44px;margin-bottom:8px}figcaption b{display:block;font:600 15px/20px var(--sans)}figcaption span{display:block;color:var(--dim);font-size:13px;line-height:17px}
.zm{width:300px;height:650px}.zm .ph{zoom:.8}
.ph .sa.mv{box-shadow:inset 3px 0 0 #5b8bc4}.ph .sa.cut{box-shadow:inset 3px 0 0 var(--r);opacity:.75}.ph .sa.cut b{text-decoration:line-through;color:var(--mu)}.ph .sa.nw{box-shadow:inset 3px 0 0 var(--g)}.ph .sa.sel{box-shadow:inset 0 0 0 1.5px var(--g)}
.ph .sa.pri{background:var(--g)}.ph .gp{height:6px}.ph .hdg{font:500 12px/16px WS,sans-serif;color:var(--mu);margin-top:4px;letter-spacing:.02em}
.ph .chs{display:flex;flex-wrap:wrap;gap:6px;align-items:center}.ph .chs span{font-size:13px;color:var(--mu);margin-right:4px}.ph .chs span:empty{display:none}.ph .chs i{font-style:normal;font-size:13px;padding:7px 10px;border-radius:14px;background:var(--el);color:var(--tx)}.ph .chs.mvc i{box-shadow:inset 0 -2px 0 #5b8bc4}
.sfig{width:340px}.sfig figcaption{min-height:0}
.stp{display:flex;gap:6px;background:#10141a;border:1px solid var(--rule);border-radius:10px;padding:8px}.stp i,.tab i{font-style:normal;font:500 13px/16px var(--sans);min-height:44px;min-width:44px;padding:0 10px;border-radius:8px;background:#242c3a;color:var(--ink);display:flex;align-items:center;justify-content:center;text-align:center}
.stp i.gd,.tab i.gd{background:var(--gold);color:#10141a}.stp i.big{flex:1}.stp i.w,.tab i.w{flex:1;background:none;color:var(--ink2);justify-content:flex-start;text-align:left;padding:0 4px}.stp i.x{outline:1.5px solid #c2586a;color:#e7a3ae}.stp i.n,.tab i.n{outline:1.5px solid var(--gold);color:var(--gold)}
.flw{display:flex;flex-wrap:wrap;gap:6px;align-items:center;background:#10141a;border:1px solid var(--rule);border-radius:10px;padding:10px}.flw i{font-style:normal;font:500 13px/16px var(--sans);padding:9px 10px;border-radius:8px;background:#242c3a}.flw u{text-decoration:none;color:var(--dim)}
.tab{display:flex;gap:6px;height:210px;background:#10141a;border:1px solid var(--rule);border-radius:10px;padding:8px}.tab .rail{display:flex;flex-direction:column;gap:5px;width:78px}.tab .rail.dn{justify-content:flex-end}.tab .rail i{min-height:30px;font-size:11.5px;padding:0 4px}.tab .bd{flex:1;border:1px dashed var(--rule);border-radius:8px;display:flex;align-items:center;justify-content:center;color:var(--dim);font-size:13px}.tab .col{width:92px;display:flex;flex-direction:column;justify-content:space-between}.tab .col i{font-size:11.5px;min-height:34px}
.tw{overflow-x:auto;margin-top:14px}table{border-collapse:collapse;font-size:14.5px;min-width:660px}th,td{text-align:left;vertical-align:top;padding:8px 14px 8px 0;border-bottom:1px solid var(--rule)}th{color:var(--dim);font-weight:600}td{color:var(--ink2)}td:first-child{color:var(--ink);font-weight:600}
ul.pl{margin:10px 0 0;padding-left:20px;color:var(--ink2)}ul.pl li{margin-top:7px;max-width:70ch}ul.pl b{color:var(--ink)}
footer{margin-top:52px;color:var(--dim);font-size:14px;border-top:1px solid var(--rule);padding-top:16px}footer p+p{margin-top:6px}
</style></head>
<body><div class="pg">
<h1>The table’s menus: a map, and ten changes</h1>
<p class="lead">You asked for a council to make the table’s menus and submenus more efficient, now that so much has been added. Two readers counted every control from today’s code. Five more each read that count as one kind of player: someone in their first game, a regular who wants speed, a rules-careful player, someone on an iPad, and accessibility. This is what came out. Nothing here is in the app.</p>
<p class="say"><b>How to answer:</b> the numbers you want, for example “all”, or “1 2 3 5, not 6”. Each change stands alone. The words at the end can go in without any of them.</p>
<div class="bar"><button type="button" id="th1" aria-pressed="true">Justice of the Light</button><button type="button" id="th2" aria-pressed="false">Dragonfire Hoard</button></div>
<nav class="jump"><a href="#map">The map</a>${CHANGES.map((c, i) => `<a href="#${c.id}">${i + 1}</a>`).join('')}<a href="#parts">The build list</a><a href="#alone">Left alone</a><a href="#words">Words</a><a href="#broken">Looks broken</a><a href="#cost">Cost</a></nav>

<section id="map"><h2>The map: how many taps to reach each thing</h2>
<p class="lead">Counted from the table with nothing open, on a phone held upright, rules engine on. One line is one control or one group of like controls (a by-hand sheet is one line, with its count). The full lists, with the place in the code for each, are in <code>docs/design/table-menus/stock-now-A-bars.md</code> and <code>stock-now-B-cards.md</code>: about 300 controls.</p>
<div class="key"><span><i class="k-e"></i>every turn</span><span><i class="k-s"></i>some games</span><span><i class="k-o"></i>once, or a setting</span><span><i class="k-r"></i>repair by hand</span></div>
<p class="say"><b>What the map says.</b> What you do every turn is already one or two taps away, with one exception: paying for a spell is the third tap, every time. The clutter is elsewhere: repairs sit beside everyday rows at two and three taps (the game menu, a card’s “More”, the library), so everyday things are harder to find than they are far. “How often” is our judgement of a real game; the app keeps no count of what gets pressed.</p>
<h3 style="margin-top:22px">Today</h3><p class="lead">Dashed: it moves in the proposal.</p>
${map(false)}
<h3 style="margin-top:26px">Proposed</h3><p class="lead">Gold outline: it moved, with where it was.</p>
${map(true)}
</section>

<section id="changes"><h2>The ten changes</h2>
<div class="key"><span><i class="k-mv"></i>moves behind one row</span><span><i class="k-cut"></i>removed here (it exists one tap earlier)</span><span><i class="k-nw"></i>new or renamed</span></div>
<p class="lead">The phones show the sheet over a table from an earlier board; the table behind is only there for scale. The small strips are drawings of a bar, not the real pixels.</p>
${CHANGES.map((c, i) => `<article class="chg-h" id="${c.id}"><header><span class="tag">${i + 1}</span><div><h3>${c.title}</h3><p>${c.why}</p><p class="tp"><b>Taps:</b> ${c.taps}</p></div></header>
<div class="rowp" tabindex="0" role="group" aria-label="${c.title}: before and after, scroll sideways">${c.figs.join('')}</div></article>`).join('\n')}
</section>

<section id="parts"><h2>What gets built, and in what order</h2>
<p class="lead">You said yes to the map. This is the list the builder works from, smallest and safest first. For each one the designer checks the real screen against the picture above before it goes to the lead. The full list of rows, words in both languages and what each tap does is in <code>docs/design/table-menus/BUILD_CONTRACT.md</code>.</p>
<div class="tw"><table><tr><th>Order</th><th>Change</th><th>What is built</th><th>Stays exactly as it is</th></tr>
<tr><td>1</td><td>7 · Library sheet</td><td>Search and Look at the top first; a heading “By hand, when the game missed it”; Draw 1, Draw…, Shuffle, Mill…, Exile the top…, Play revealed under it; nothing gold except casting from the top</td><td>what each row does; the sheet with the engine off</td></tr>
<tr><td>2</td><td>1 · Game menu</td><td>title “Game menu”; rows: Game log, The stack, dice, list view, Animations and recap ›, Fix the game by hand ›, Report a rules mistake, then New game, Concede…, End the game…, Leave. Two small sheets behind the two › rows</td><td>every row’s action and question; the whole menu with the engine off</td></tr>
<tr><td>3</td><td>9 · A player’s sheet</td><td>“Fix this player…” first; “Look at their board” out; “Reveal my hand” on your own life sheet</td><td>zones, commander, badges, commander damage</td></tr>
<tr><td>4</td><td>6 · Lifted hand card</td><td>“More” in words; engine on: no bin, Discard is the first row of More; engine off: “Discard” in words</td><td>Cast / Play, dragging, the grey button that says why</td></tr>
<tr><td>5</td><td>8 · Stack ›</td><td>shows from one item on the stack</td><td>Log › when the stack is empty</td></tr>
<tr><td>6</td><td>3 · Pass sheet</td><td>three headings (Just once, Every time, Questions), the order on the picture, a hint only under the chosen standing choice</td><td>all ten options and what each does</td></tr>
<tr><td>7</td><td>4 · Pass setting in combat</td><td>stays on narrow phones as its icon while you are not the one choosing</td><td>the pick buttons while you choose</td></tr>
<tr><td>8</td><td>5 · Pay at once</td><td>Cast pays with the game’s own pick and casts, when there is no X, no extra cost, one way to cast, no floating mana, and the pick is the only sensible one; one Undo takes it all back</td><td>the pay sheet whenever there is anything to choose; abilities</td></tr>
<tr><td>9</td><td>2 · Fix this card</td><td>one sheet with Move to, Its state, Counters, Whose it is, What it is, Put a trigger; the panel shows Tap · Counters · Fix this card…; More only when it holds something</td><td>every repair’s effect; everything with the engine off</td></tr>
<tr><td>10</td><td>10 · Tablets</td><td>the rail filled from the bottom; a lifted card hides nothing; one “Attack with n”</td><td>phones</td></tr>
</table></div>
<p class="say"><b>One thing you did not answer:</b> whether “End your turn?” should ask less. It stays as it is, on my recommendation, until you say otherwise.</p>
</section>

<section id="alone"><h2>Left alone, on purpose</h2>
<ul class="pl">
<li><b>The pass options themselves.</b> All ten stay, none merged: each does something different. Change 3 only orders and shortens the sheet.</li>
<li><b>The combat lane and its gestures.</b> You approved those on the combat board and other sessions are building them. Two ideas from the council are passed to them as notes, not proposed here: with only one player to attack, a tap could send the creature (3 taps → 2); and a tap on a player’s box could send the lifted creatures, so nobody has to drag.</li>
<li><b>“End your turn?”</b> The regular wants it asked less; the new player needs it. It already stays quiet when you have nothing left to do. <b>Doubt D1:</b> ask only when a land is unplayed or a creature could still attack (most turns 2 taps → 1). I would leave it.</li>
<li><b>Undo, top right.</b> Two readers wanted it nearer the thumb; you chose its place, and it is the one button that makes a new player dare to press.</li>
<li><b>The padlock, locked at the start.</b> It stops cards being moved by accident. It could use words the first time (“Tap to move your cards”); that is a hint, not a menu.</li>
<li><b>The doubles that earn their place:</b> “Stack ›” and “Log ›” on the event line beside the game menu’s rows; a second tap on a land to take the mana back, beside Undo; the Move to chips and “Attach to a card…” beside dragging (they are the only way without a drag); holding the event line to report, beside the menu row.</li>
<li><b>Every by-hand tool.</b> Nothing that gets a wrong or stuck game going again is removed, and none is more than one tap further than today.</li>
<li><b>With the rules engine off</b> the menus stay as they are: there the “repair” rows are how you play.</li>
<li><b>Bigger tablet ideas</b> (sheets opening at the side instead of over the middle, the big card capped in width, the opponent’s zones always shown): worth a board of their own once someone has held an iPad with this in landscape.</li>
</ul>
</section>

<section id="words"><h2>Words that are wrong or mislead: safe now</h2>
<p class="lead">No design decision in these, only English and Spanish text. They can go in with the next update whatever you pick above; the lead decides.</p>
<div class="tw"><table><tr><th>Today</th><th>Proposed</th><th>Why</th></tr>
${WORDS.map(([x, y, z]) => `<tr><td>${x}</td><td>${y}</td><td>${z}</td></tr>`).join('')}
</table></div>
</section>

<section id="broken"><h2>Looks broken: found on the way</h2>
<p class="lead">Read from the code by the readers, not tried on a phone. These are for the lead to check and fix, not for you to choose.</p>
<ul class="pl">
<li><b>Attacking from the list view.</b> With “Show the board as a list” on, the combat lane counts as open but is not drawn: a tap lifts a creature and there is no player to send it to. Dividing damage has the same gap. Blocking works.</li>
<li><b>A creature you took control of.</b> Its panel shows only “By hand…”, and that sheet hides Move and Tap for it, so it cannot be moved by hand without giving control back first.</li>
<li><b>“Coming up”</b> cannot be reached from the list view.</li>
<li><b>Cards in the hand have no spoken name</b> for a screen reader.</li>
<li><b>The padlock</b> does one thing for a tap and another for a screen reader’s activate.</li>
<li><b>Landscape:</b> “Attack with n” is drawn twice.</li>
<li><b>Code no screen reaches:</b> an old bottom bar kept alive by five tests, a sheet in the opponents’ strip, eleven unused words.</li>
</ul>
</section>

<section id="cost"><h2>What it costs the phone</h2>
<p class="lead">Against <code>docs/PERFORMANCE.md</code>. Every number below is an estimate from reading the code; each is measured when built (<code>SHOW=1 npx jest table/tableRenders</code>). Nothing here adds anything drawn as the game goes on.</p>
<div class="tw"><table><tr><th>Change</th><th>Event in the budget</th><th>Today (3 / 4 players)</th><th>Expected</th></tr>
<tr><td>1 · Game menu</td><td>the menu opened</td><td>307 / 316 components, limit 317 / 326</td><td>5 fewer rows, about 20 to 30 fewer components: near 280 / 290. The two new sheets cost nothing until opened.</td></tr>
<tr><td>2 · Fix this card</td><td>a card opened to read</td><td>204 / 213, limit 214 / 223</td><td>one button fewer on the panel, about 4 fewer. The merged sheet is drawn only when opened; it is longer than either of today’s two.</td></tr>
<tr><td>3 · Pass sheet</td><td>none (a sheet)</td><td>not measured</td><td>about 8 hint lines fewer when it opens</td></tr>
<tr><td>4 · Pass setting in combat</td><td>a combat starting</td><td>cards drawn: 2</td><td>one small button kept on the bar; no card drawn for it</td></tr>
<tr><td>5 · Pay at once</td><td>a spell cast</td><td>244 / 266, after a pay sheet was opened and closed</td><td>the pay sheet is not drawn at all for a plain spell: one whole sheet less per spell</td></tr>
<tr><td>6 to 9</td><td>sheets and one line</td><td></td><td>the same or one row fewer; “Stack ›” swaps a word on a line that is already drawn</td></tr>
<tr><td>10 · Tablets</td><td>none</td><td></td><td>positions only; the lifted-card bar keeps 4 small buttons it used to hide</td></tr>
</table></div>
</section>

<section id="how"><h2>How this was made, and what was not checked</h2>
<ul class="pl">
<li><b>Two readers</b> listed every control from the code as it is on develop today, against the list of 27 December: where it lives, when it shows, how many taps, its double. The “•••” menu has the same 19 rows as then; the pass sheet gained two options; the combat lane added 18 kinds of button and 6 gestures; nothing was removed except “Use this art”.</li>
<li><b>Five readers</b>, one lens each, proposed cuts, moves and merges. Where two or more agreed it is on this board; where they disagreed I say what I took. Their readings are in <code>docs/design/table-menus/council/</code>.</li>
<li><b>Not checked:</b> nobody ran the app or held a phone. Tap counts are from the code. “Below the fold” is counted in rows, not measured. How often each thing is used is a judgement. The iPad points assume the store build turns sideways on an iPad, which the code does not settle.</li>
<li><b>The earlier menus board</b> (27 December) proposed changes 1 and 2 in an earlier form; this one replaces it.</li>
</ul>
</section>
<footer><p>Card names, players and numbers on the phones are invented.</p></footer>
</div>
<script>
const set = (two) => { document.body.classList.toggle('th2', two); document.getElementById('th1').setAttribute('aria-pressed', String(!two)); document.getElementById('th2').setAttribute('aria-pressed', String(two)); };
document.getElementById('th1').addEventListener('click', () => set(false));
document.getElementById('th2').addEventListener('click', () => set(true));
</script></body></html>`;
fs.writeFileSync(new URL('../board.html', import.meta.url), page);
console.log('board.html', (page.length / 1e6).toFixed(2), 'MB');

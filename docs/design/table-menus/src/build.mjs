/** Writes ../board.html: the virtual table's menus, before and after the proposed clean-up. node docs/design/table-menus/src/build.mjs */
import fs from 'node:fs';
import { phone } from '../../table-recap/src/table.mjs';
import { action, kitCss, scene, sheet } from '../../report-wrong/src/kit.mjs';

const ph = (modal, cls = '') => phone({ ...scene('en'), cls: `up ${cls}` }).replace(/<\/div>\s*$/, `<div class="mod">${modal}</div></div>`);
const gone = (label, hint = '') => action(label, hint, 'cut');
const moved = (label, hint = '') => action(label, hint, 'mv');
const fresh = (label, hint = '') => action(label, hint, 'nw');
const gap = '<div class="gp"></div>';
const chips = (names) => `<div class="chs"><span>Move to</span>${names.map((n) => `<i>${n}</i>`).join('')}</div>`;

const PAIRS = [
  {
    id: 'menu', title: 'The ••• menu', why: 'Fifteen rows today at a table game with the rules engine on; the sheet has to be scrolled. Nine after: what you use in a game on top, the tools for fixing things by hand behind one row, the three ways out together at the end.',
    before: ['Today · 15 rows (it scrolls)', sheet('More', '', [
      moved('Untap all'), moved('Create a token…'), moved('Modify creatures…', 'many at once'), action('Stack and history', 'what is on it, what resolved'),
      moved('Show the board as a list', 'names in rows, easier to read'), moved('Board show: off', 'no arrows or highlights'), moved('Recap when I come back', 'on'),
      action('Roll a die or flip a coin…'), action('Game log'), action('This was wrong'), moved('Discard at random'),
      moved('Switch the rules engine off', 'play on by hand'), action('Concede…', 'you lose this game'), action('End the game…', 'pick the winner'), action('Leave the table', 'you can come back'),
    ].join(''))],
    after: ['After · 9 rows', sheet('Game menu', '', [
      action('Game log'), action('Stack and history', 'what is on it, what resolved'), action('Roll a die or flip a coin…'),
      fresh('View and animations ›', 'list view · animations · recap'), fresh('Fix by hand ›', 'tokens, untap, discard, engine off'), action('Report a rules mistake', 'only you see it'),
      gap, action('Give up…', 'you lose this game'), action('End for everyone…', 'pick the winner'), action('Leave', 'you can come back'),
    ].join(''))],
    extra: [['New · View and animations', sheet('View and animations', '', [action('Board as a list', 'Off'), action('Animations', 'Only what stops me'), action('Recap when I come back', 'On')].join(''))],
      ['New · Fix by hand', sheet('Fix by hand', 'When the game got something wrong, or cannot read a card', [action('Create a token…'), action('Change many creatures at once…', 'size, counters, abilities'), action('Untap all'), action('Discard at random'), action('Switch the rules engine off', 'play on by hand')].join(''))]],
  },
  {
    id: 'card', title: 'A card’s menu', why: 'Your creature on the battlefield, engine on. Today the rows the game plays by itself (tap, face down, copy, phase, attach) sit beside the ones you really use. After: what the card can do, its counters, where to move it, and one row that opens every by-hand tool for that card, two taps from the card.',
    before: ['Today · 9 rows and the chips', sheet('Hoarding Dragon', 'Your creature', [
      action('Activate: put a counter', 'the game plays it', 'pri'), moved('Tap'), action('Counters'), moved('Turn face down'), moved('Make a copy'), moved('Phase out'), moved('Attach to a card…'),
      gone('Look at the card under it', 'also on the big card'), action('By hand…'), chips(['Hand', 'Graveyard', 'Exile', 'Library top', 'Library bottom']),
    ].join(''))],
    after: ['After · 3 rows and the chips', sheet('Hoarding Dragon', 'Your creature', [
      action('Activate: put a counter', 'the game plays it', 'pri'), action('Counters'), fresh('Fix this card by hand ›', 'tap, face down, copy, control, marks…'), chips(['Hand', 'Graveyard', 'Exile', 'Library top', 'Library bottom']),
    ].join(''))],
    extra: [['Fix this card by hand (it exists today, with more in it)', sheet('Fix this card', 'Hoarding Dragon', [
      action('Tap / Untap'), action('Turn face down'), action('Create a token copy'), action('Phase out'), action('Attach to a card…'), action('Control', 'mine until end of turn · for good · to a player'),
      action('Marks', 'colour, type, name, number…'), action('Turn into a copy of…'), action('Put a trigger on the stack'),
    ].join(''))]],
  },
  {
    id: 'pass', title: 'When the game passes for you', why: 'Two rows that do almost the same thing (“Hold when I could answer”, “Stop when I could respond”) become one, with one wording.',
    before: ['Today · 7 rows', sheet('When the game passes for you', '', [
      action('Pass until something targets me', '✓'), action('Pass everything, even aimed at me'), action('Hold next priority', 'once'), gone('Hold when I could answer', 'near twin of the row below'),
      action('Hold every priority'), action('Stop when I could respond'), action('Hold before the turn ends', 'Once · Always'),
    ].join(''))],
    after: ['After · 6 rows', sheet('When the game passes for you', '', [
      action('Pass until something targets me', '✓'), action('Pass everything, even aimed at me'), action('Stop next time', 'once'), action('Stop when I could respond'),
      action('Stop every time'), action('Stop before the turn ends', 'Once · Always'),
    ].join(''))],
    extra: [],
  },
];

const fig = ([cap, modal]) => `<figure><figcaption><b>${cap}</b></figcaption><div class="zm">${ph(modal)}</div></figure>`;
const REC = fs.readFileSync(new URL('./rec.html', import.meta.url), 'utf8');
const page = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Table menus: before and after</title>
<meta name="claude:search" content="A proposal board for cleaning the menus of a phone card-game table. Each menu is shown before and after at phone size: the main menu from fifteen rows to nine, a card's menu from nine rows to three, and the pass options with a duplicate merged. It lists what is safe to remove, what is tucked behind one entry, and what stays.">
<style>
:root{color-scheme:dark;--page:#0a0d12;--ink:#e8ecf4;--ink2:#b6c7e8;--dim:#8a95a8;--rule:#2c3544;--gold:#e9c400;--serif:NS,Georgia,serif;--sans:WS,system-ui,sans-serif}
${kitCss()}
html{background:var(--page)}body{margin:0;background:var(--page);color:var(--ink);font:400 16px/1.5 var(--sans)}
.pg{max-width:1180px;margin:0 auto;padding:28px 20px 72px}
h1,h2,h3{font-family:var(--serif);margin:0;text-wrap:balance}h1{font-size:32px;line-height:1.2}h2{font-size:26px;line-height:1.25}h3{font-size:19px}
p{margin:0;max-width:68ch}.lead{color:var(--ink2);margin-top:10px}
.bar{position:sticky;top:0;z-index:99;display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center;padding:10px 0;margin-top:18px;background:var(--page);border-bottom:1px solid var(--rule)}
.bar span{color:var(--dim);font-size:14px}.bar button{font:600 14px var(--sans);min-height:40px;padding:0 14px;border-radius:8px;border:1px solid #3a4554;background:#1c222e;color:var(--ink);cursor:pointer}
.bar button[aria-pressed="true"]{border-color:var(--gold);color:var(--gold)}.bar button:focus-visible,.rowp:focus-visible{outline:2px solid var(--gold);outline-offset:2px}
section{padding-top:44px}
.key{display:flex;flex-wrap:wrap;gap:8px 22px;margin-top:14px;color:var(--ink2);font-size:15px}.key i{display:inline-block;width:14px;height:14px;border-radius:3px;margin-right:8px;vertical-align:-2px}
.k-mv{background:#3d5a80}.k-cut{background:#7a3440}.k-nw{background:#6b5600}
.rowp{display:flex;gap:22px;overflow-x:auto;padding:18px 8px 16px;margin:0 -8px}
figure{flex:none;margin:0;width:300px}figcaption{min-height:44px;margin-bottom:8px}figcaption b{display:block;font:600 15px/20px var(--sans)}
.zm{width:300px;height:650px}.zm .ph{zoom:.8}
.ph .sa.mv{box-shadow:inset 3px 0 0 #5b8bc4}.ph .sa.mv b{color:var(--t2)}
.ph .sa.cut{box-shadow:inset 3px 0 0 var(--r);opacity:.75}.ph .sa.cut b{text-decoration:line-through;color:var(--mu)}
.ph .sa.nw{box-shadow:inset 3px 0 0 var(--g)}
.ph .gp{height:6px}
.ph .chs{display:flex;flex-wrap:wrap;gap:6px;align-items:center;padding-top:4px}.ph .chs span{font-size:13px;color:var(--mu);margin-right:4px}.ph .chs i{font-style:normal;font-size:13px;padding:7px 10px;border-radius:14px;background:var(--el);color:var(--tx)}
.rec{margin-top:36px;border-left:2px solid var(--gold);padding:4px 0 4px 18px}.rec p{color:var(--ink2);margin-top:6px}
.note{margin-top:14px;color:var(--ink2)}.note li{margin-top:6px;max-width:68ch}.note ul{margin:8px 0 0;padding-left:20px}
.tw{overflow-x:auto;margin-top:14px}table{border-collapse:collapse;font-size:15px;min-width:640px}th,td{text-align:left;vertical-align:top;padding:8px 14px 8px 0;border-bottom:1px solid var(--rule)}th{color:var(--dim);font-weight:600}td{color:var(--ink2)}td:first-child{color:var(--ink);font-weight:600}
footer{margin-top:56px;color:var(--dim);font-size:14px;border-top:1px solid var(--rule);padding-top:16px}
</style></head>
<body><div class="pg">
<h1>The table’s menus, before and after</h1>
<p class="lead">A proposal for your pick: what to cut, what to tuck behind one row, and what to rename, in the three menus you meet most at the virtual table. Nothing here is in the app, and nothing that gets a stuck game going again is removed.</p>
<div class="bar"><span>Colours</span><button type="button" id="th1" aria-pressed="true">Justice of the Light</button><button type="button" id="th2" aria-pressed="false">Dragonfire Hoard</button></div>
<div class="key"><span><i class="k-mv"></i>moves behind one row</span><span><i class="k-cut"></i>removed (it exists elsewhere)</span><span><i class="k-nw"></i>new row that gathers them</span></div>
${PAIRS.map((p) => `<section id="${p.id}"><h2>${p.title}</h2><p class="lead">${p.why}</p>
<div class="rowp" tabindex="0" role="group" aria-label="${p.title}: before and after, scroll sideways">${[p.before, p.after, ...p.extra].map(fig).join('')}</div></section>`).join('\n')}
${REC}
<footer><p>The full stock list (173 controls, with where each lives in the code, when it was added and what tests name it) is in docs/design/table-menus/STOCK.md.</p></footer>
</div>
<script>
const set = (two) => { document.body.classList.toggle('th2', two); document.getElementById('th1').setAttribute('aria-pressed', String(!two)); document.getElementById('th2').setAttribute('aria-pressed', String(two)); };
document.getElementById('th1').addEventListener('click', () => set(false));
document.getElementById('th2').addEventListener('click', () => set(true));
</script></body></html>`;
fs.writeFileSync(new URL('../board.html', import.meta.url), page);
console.log('board.html', (page.length / 1e6).toFixed(2), 'MB');

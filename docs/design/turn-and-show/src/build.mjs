/** Writes ../board.html: every option in src/opt-*.mjs on the same table, playing. node docs/design/turn-and-show/src/build.mjs */
import fs from 'node:fs';
import { allOptions, CASES, CASE_NAMES, kitCss, kitJs, phoneOf } from './kit.mjs';
import { NAMES, ORDER, PICK, WHY } from './words.mjs';

const all = (await allOptions()).map((o) => ({ ...o, name: NAMES[o.id] ?? o.name }));
const byId = new Map(all.map((o) => [o.id, o]));
const opts = ORDER.flatMap((id) => (byId.has(id) ? [byId.get(id)] : []));
const letter = new Map(['turn', 'show'].flatMap((p) => opts.filter((o) => o.piece === p).map((o, i) => [o.id, `${p === 'turn' ? 'T' : 'S'}${i + 1}`])));
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');

const option = (o) => `<article class="opt" id="${letter.get(o.id).toLowerCase()}">
<header><span class="tag">${letter.get(o.id)}</span><div><h3>${esc(o.name)}${PICK[o.piece] === o.id ? '<em class="pick">My pick</em>' : ''}</h3><p>${esc(o.idea)}</p>${WHY[o.id] ? `<p class="weak"><b>Weak spot:</b> ${esc(WHY[o.id])}</p>` : ''}</div></header>
<div class="rowp">${CASES[o.piece].map((k) => `<figure><figcaption><b>${CASE_NAMES[k][0]}</b><span>${CASE_NAMES[k][1]}</span></figcaption><div class="zm">${phoneOf(o, k)}</div></figure>`).join('')}</div>
</article>`;

const piece = (p, title, lead, rec) => `<section id="${p}"><h2>${title}</h2><p class="lead">${lead}</p>
<nav class="jump">${opts.filter((o) => o.piece === p).map((o) => `<a href="#${letter.get(o.id).toLowerCase()}">${letter.get(o.id)} · ${esc(o.name)}</a>`).join('')}</nav>
${opts.filter((o) => o.piece === p).map(option).join('\n')}
<aside class="rec"><h3>What I would pick</h3><p>${rec}</p></aside></section>`;

const page = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Your turn and live show designs</title>
<meta name="claude:search" content="A design board for a phone card-game table. It shows several quiet ways to signal that your turn has begun, and several ways for the board to show what a spell is about to do and to sum up a turn. Each option plays as an animation on a phone mock-up in two colour themes, for picking one.">
<style>
/* One dark page, the app's own navy and gold; the options are the subject, the page stays out of their way. */
:root{color-scheme:dark;--page:#0a0d12;--ink:#e8ecf4;--ink2:#b6c7e8;--dim:#8a95a8;--rule:#2c3544;--gold:#e9c400;--serif:NS,Georgia,serif;--sans:WS,system-ui,sans-serif}
${kitCss()}
html{background:var(--page)}body{margin:0;background:var(--page);color:var(--ink);font:400 16px/1.5 var(--sans)}
.pg{max-width:1180px;margin:0 auto;padding:28px 20px 72px}
h1,h2,h3{font-family:var(--serif);margin:0;text-wrap:balance}h1{font-size:32px;line-height:1.2}h2{font-size:26px;line-height:1.25;margin-top:8px}h3{font-size:19px;line-height:1.3}
p{margin:0;max-width:68ch}.lead{color:var(--ink2);margin-top:10px}
.bar{position:sticky;top:0;z-index:99;display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center;padding:10px 0;margin-top:18px;background:var(--page);border-bottom:1px solid var(--rule)}
.bar span{color:var(--dim);font-size:14px}.bar button{font:600 14px var(--sans);min-height:40px;padding:0 14px;border-radius:8px;border:1px solid #3a4554;background:#1c222e;color:var(--ink);cursor:pointer}
.bar button[aria-pressed="true"]{border-color:var(--gold);color:var(--gold)}.bar button:focus-visible,.jump a:focus-visible{outline:2px solid var(--gold);outline-offset:2px}
section{padding-top:44px}
.jump{display:flex;flex-wrap:wrap;gap:6px 18px;margin-top:14px}.jump a{color:var(--ink2);font-weight:600;font-size:15px;text-decoration:none;border-bottom:1px solid var(--rule)}.jump a:hover{color:var(--gold)}
.opt{margin-top:34px;padding-top:22px;border-top:1px solid var(--rule)}
.opt header{display:flex;gap:14px;align-items:flex-start}.tag{flex:none;font:700 15px/30px var(--serif);min-width:38px;text-align:center;border:1px solid #3a4554;border-radius:6px;color:var(--ink2)}
.opt header p{color:var(--ink2);margin-top:4px}.opt .weak{color:var(--dim);font-size:15px}.weak b{font-weight:600}
.pick{font:600 12px/20px var(--sans);font-style:normal;color:var(--gold);border:1px solid var(--gold);border-radius:10px;padding:0 8px;margin-left:10px;vertical-align:3px;white-space:nowrap}
.rowp{display:flex;gap:22px;overflow-x:auto;padding:18px 8px 16px;margin:0 -8px}
figure{flex:none;margin:0;width:300px}figcaption{height:58px;margin-bottom:8px}figcaption b{display:block;font:600 15px/20px var(--sans)}figcaption span{display:block;color:var(--dim);font-size:13.5px;line-height:18px}
.zm{width:300px;height:650px}.zm .ph{zoom:.8}
.rec{margin-top:36px;border-left:2px solid var(--gold);padding:4px 0 4px 18px}.rec p{color:var(--ink2);margin-top:6px}
footer{margin-top:56px;color:var(--dim);font-size:14px;border-top:1px solid var(--rule);padding-top:16px}footer p+p{margin-top:6px}
${opts.map((o) => o.css ?? '').join('\n')}
</style></head>
<body><div class="pg">
<h1>Your turn, and showing what happens</h1>
<p class="lead">Designs to pick from, on the table as the app draws it today. Nothing here is in the app. Every phone plays by itself and starts again every few seconds.</p>
<div class="bar"><span>Colours</span><button type="button" id="th1" aria-pressed="true">Justice of the Light</button><button type="button" id="th2" aria-pressed="false">Dragonfire Hoard</button><button type="button" id="again">Play all again</button></div>
${piece('turn', 'It is your turn', 'Four quiet ways to say your turn has begun. Each shows the moment it begins, what stays for the rest of your turn, and the different, smaller cue for when the game waits for you in someone else\'s turn. The gold turn label and the gold button are in the app already.', WHY.turn)}
${piece('show', 'Showing what happens', 'Three directions for the board to show what a spell is about to do before you pass, and to sum up a turn you passed. The same three moments in each: a spell aimed at your card, a board wipe you could answer, and the recap after "Pass this turn". The line at the bottom is the app\'s own and does not change.', WHY.show)}
<footer><p>The rule the live show follows, whichever look is picked: the board shows what the game stops you for, before it happens; everything that goes by without you is summed up once when the turn ends.</p><p>Card pictures are cut from the app's own screens. Phones are drawn at four fifths of their real size. In the second colour theme the picture of the hand keeps a navy patch behind it: that is the cut-out, not part of any design.</p></footer>
</div>
<script>${kitJs(opts)}
const set = (two) => { document.body.classList.toggle('th2', two); document.getElementById('th1').setAttribute('aria-pressed', String(!two)); document.getElementById('th2').setAttribute('aria-pressed', String(two)); };
document.getElementById('th1').addEventListener('click', () => set(false));
document.getElementById('th2').addEventListener('click', () => set(true));
document.getElementById('again').addEventListener('click', () => window.__replay && window.__replay());
</script></body></html>`;
fs.writeFileSync(new URL('../board.html', import.meta.url), page);
console.log('board.html', (page.length / 1e6).toFixed(2), 'MB,', opts.map((o) => `${letter.get(o.id)}=${o.id}`).join(' '));

/** Writes ../board.html: every option in src/opt-*.mjs on the same moment. node docs/design/stats-look/src/build.mjs */
import fs from 'node:fs';
import { allOptions, CASES, CASE_NAMES, kitCss, kitJs, phoneOf } from './kit.mjs';
import { ORDER, PICK, WEAK } from './words.mjs';

const all = await allOptions();
const byId = new Map(all.map((o) => [o.id, o]));
const opts = ORDER.flatMap((id) => (byId.has(id) ? [byId.get(id)] : []));
const letter = new Map(opts.map((o, i) => [o.id, `L${i + 1}`]));
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');

const option = (o) => `<article class="opt" id="${letter.get(o.id).toLowerCase()}">
<header><span class="tag">${letter.get(o.id)}</span><div><h3>${esc(o.name)}${PICK === o.id ? '<em class="pick">Your pick, decks first</em>' : ''}</h3><p>${esc(o.idea)}</p>
<p class="facts"><b>Reuses:</b> ${esc(o.reuses ?? '')}</p><p class="facts"><b>To build:</b> ${esc(o.cost ?? '')}</p><p class="weak"><b>Weak spot:</b> ${esc(WEAK[o.id] ?? '')}</p></div></header>
<div class="rowp" tabindex="0" role="group" aria-label="${esc(o.name)}: five phones, scroll sideways">${CASES.map((k) => `<figure><figcaption><b>${CASE_NAMES[k][0]}</b><span>${CASE_NAMES[k][1]}</span></figcaption><div class="zm">${phoneOf(o, k)}</div></figure>`).join('')}</div>
</article>`;

const REC = fs.readFileSync(new URL('./rec.html', import.meta.url), 'utf8');

const page = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Stats page: new look designs</title>
<meta name="claude:search" content="A design board for a phone app that tracks card games among friends. Three arrangements of its statistics page in the app's new navy and gold style: one ranked list with three lenses, a page that reads like a summary, and a page that starts from where you stand. Each shows the page, a drill-down, a new player, a long list and Spanish.">
<style>
:root{color-scheme:dark;--page:#0a0d12;--ink:#e8ecf4;--ink2:#b6c7e8;--dim:#8a95a8;--rule:#2c3544;--gold:#e9c400;--serif:NS,Georgia,serif;--sans:WS,system-ui,sans-serif}
${kitCss()}
html{background:var(--page)}body{margin:0;background:var(--page);color:var(--ink);font:400 16px/1.5 var(--sans)}
.pg{max-width:1180px;margin:0 auto;padding:28px 20px 72px}
h1,h2,h3{font-family:var(--serif);margin:0;text-wrap:balance}h1{font-size:32px;line-height:1.2}h2{font-size:26px;line-height:1.25;margin-top:8px}h3{font-size:19px;line-height:1.3}
p{margin:0;max-width:68ch}.lead{color:var(--ink2);margin-top:10px}
.bar{position:sticky;top:0;z-index:99;display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center;padding:10px 0;margin-top:18px;background:var(--page);border-bottom:1px solid var(--rule)}
.bar span{color:var(--dim);font-size:14px}.bar button{font:600 14px var(--sans);min-height:40px;padding:0 14px;border-radius:8px;border:1px solid #3a4554;background:#1c222e;color:var(--ink);cursor:pointer}
.bar button[aria-pressed="true"]{border-color:var(--gold);color:var(--gold)}.bar button:focus-visible,.jump a:focus-visible,.rowp:focus-visible{outline:2px solid var(--gold);outline-offset:2px}
section{padding-top:44px}
.jump{display:flex;flex-wrap:wrap;gap:6px 18px;margin-top:14px}.jump a{color:var(--ink2);font-weight:600;font-size:15px;text-decoration:none;border-bottom:1px solid var(--rule)}.jump a:hover{color:var(--gold)}
.opt{margin-top:34px;padding-top:22px;border-top:1px solid var(--rule)}
.opt header{display:flex;gap:14px;align-items:flex-start}.tag{flex:none;font:700 15px/30px var(--serif);min-width:38px;text-align:center;border:1px solid #3a4554;border-radius:6px;color:var(--ink2)}
.opt header p{color:var(--ink2);margin-top:4px}.opt .facts,.opt .weak{color:var(--dim);font-size:15px}.facts b,.weak b{font-weight:600;color:var(--ink2)}
.pick{font:600 12px/20px var(--sans);font-style:normal;color:var(--gold);border:1px solid var(--gold);border-radius:10px;padding:0 8px;margin-left:10px;vertical-align:3px;white-space:nowrap}
.rowp{display:flex;gap:22px;overflow-x:auto;padding:18px 8px 16px;margin:0 -8px}
figure{flex:none;margin:0;width:300px}figcaption{height:58px;margin-bottom:8px}figcaption b{display:block;font:600 15px/20px var(--sans)}figcaption span{display:block;color:var(--dim);font-size:13.5px;line-height:18px}
.zm{width:300px;height:650px}.zm .ph{zoom:.8}
.rec{margin-top:36px;border-left:2px solid var(--gold);padding:4px 0 4px 18px}.rec p{color:var(--ink2);margin-top:6px}
.note{margin-top:14px;color:var(--ink2)}.note li{margin-top:6px;max-width:68ch}.note ul{margin:8px 0 0;padding-left:20px}
.tw{overflow-x:auto;margin-top:14px}table{border-collapse:collapse;font-size:15px;min-width:640px}th,td{text-align:left;vertical-align:top;padding:8px 14px 8px 0;border-bottom:1px solid var(--rule)}th{color:var(--dim);font-weight:600}td{color:var(--ink2)}td:first-child{color:var(--ink);font-weight:600;white-space:nowrap}
footer{margin-top:56px;color:var(--dim);font-size:14px;border-top:1px solid var(--rule);padding-top:16px}footer p+p{margin-top:6px}
${opts.map((o) => o.css ?? '').join('\n')}
</style></head>
<body><div class="pg">
<h1>The Stats page as a leaderboard</h1>
<p class="lead">Round two. Today’s idea kept (a podium, rankings, highlights) and made newer and brighter, with graphs and “Did you know” facts between the stats. Three takes on it, all using only numbers the app already has, for an invented pod of nine players and 37 decks. Nothing here is in the app.</p>
<div class="bar"><span>Colours</span><button type="button" id="th1" aria-pressed="true">Justice of the Light</button><button type="button" id="th2" aria-pressed="false">Dragonfire Hoard</button></div>
<section id="options"><h2>Three leaderboards</h2>
<p class="lead">Each row of phones reads left to right: the page as it opens, the same page further down, one player or deck, someone new with three matches, a long list, and the page in Spanish. Scroll a row sideways to see all six.</p>
<nav class="jump">${opts.map((o) => `<a href="#${letter.get(o.id).toLowerCase()}">${letter.get(o.id)} · ${esc(o.name)}</a>`).join('')}</nav>
${opts.map(option).join('\n')}
</section>
${REC}
<footer><p>Names and numbers are invented, in the shapes the app has. Commander pictures stand in for the real art.</p></footer>
</div>
<script>${kitJs(opts)}
const set = (two) => { document.body.classList.toggle('th2', two); document.getElementById('th1').setAttribute('aria-pressed', String(!two)); document.getElementById('th2').setAttribute('aria-pressed', String(two)); };
document.getElementById('th1').addEventListener('click', () => set(false));
document.getElementById('th2').addEventListener('click', () => set(true));
</script></body></html>`;
fs.writeFileSync(new URL('../board.html', import.meta.url), page);
console.log('board.html', (page.length / 1e6).toFixed(2), 'MB,', opts.map((o) => `${letter.get(o.id)}=${o.id}`).join(' '));

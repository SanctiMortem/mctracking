/** Writes ../board.html: today's combat and every direction in src/opt-*.mjs on the same table, playing. node docs/design/combat/src/build.mjs */
import fs from 'node:fs';
import { allOptions, deviceOf, kitCss, kitJs, SIZES } from './kit.mjs';
import { BEAT_PICK, BEAT_REC, CRITIC, LETTER, LOCK, NOT, OPEN, ORDER, PICK, REC } from './words.mjs';

const all = await allOptions();
const byId = new Map(all.map((o) => [o.id, o]));
const today = byId.get('today');
const opts = ORDER.flatMap((id) => (byId.has(id) ? [byId.get(id)] : []));
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;');
const img = (f) => `data:image/jpeg;base64,${fs.readFileSync(new URL(`../before/${f}`, import.meta.url)).toString('base64')}`;

const NAMES = {
  atk: ['Choosing attackers', 'your turn: 12 creature spots, two piles, into Ana and Beto'], ask: ['Dividing the damage', 'Atarka into two blockers, with trample'], dmg: ['The damage, in two beats', 'first strike, then the rest'],
  blk: ['You are attacked', 'a block, a refused block, a double block'], blk2: ['Changing your mind, piles', 'taps only, no dragging'], cast: ['An instant during combat', 'the pass button, the stack and your hand'],
  'four-gabo': ['Your phone', 'you attacked; Ana is choosing'], 'four-ana': ['Ana’s phone', 'she is choosing her blockers'], 'four-beto': ['Beto’s phone', 'he blocks next'], 'four-caro': ['Caro’s phone', 'not in this combat'],
  lock: ['The lock', 'what a drag does now'], small: ['Small phone, in Spanish', '320 × 568'], padP: ['iPad, upright', ''], padL: ['iPad, on its side', ''],
};
const ROWS = [['You attack', ['atk', 'ask', 'dmg']], ['You are attacked', ['blk', 'blk2', 'cast']], ['Four players, the same moment on each phone', ['four-gabo', 'four-ana', 'four-beto', 'four-caro']], ['The lock, and a small phone in Spanish', ['lock', 'small']], ['On an iPad', ['padP', 'padL']]];

const blend = byId.get('blend');
Object.assign(NAMES, { lone: ['One attacker, one opponent', 'the slim lane'], many: ['Everything attacks three people', 'what slides, what stays readable'], 'side-atk': ['On its side: choosing attackers', 'the lane stands upright between the boards'], 'side-blk': ['On its side: you are attacked', ''], 'side-dmg': ['On its side: the damage', ''] });
const BROWS = [['Choosing attackers: lift, then send at a person', ['atk', 'lone', 'many'], null], ['Blocking and damage, in the lane', ['blk', 'dmg'], null], ['A small phone in Spanish, and an iPad on its side', ['small', 'padL'], null]];
const beats = ['beathold', 'beattotals', 'beatyours'].flatMap((id) => (byId.has(id) ? [byId.get(id)] : []));
Object.assign(NAMES, { beat: ['You attacked: the damage', 'first strike, then the rest'], hit: ['You were attacked: the damage', ''] });
const fig = (o, id, z) => {
  const sc = o.scenes[id]; if (!sc) return '';
  const S = SIZES[sc.size ?? 'p375'], zoom = z ?? S.zoom;
  return `<figure style="width:${Math.round(S.w * zoom)}px"><figcaption><b>${NAMES[id]?.[0] ?? id}</b><span>${NAMES[id]?.[1] ?? ''}${sc.still ? '' : `${NAMES[id]?.[1] ? ' · ' : ''}plays`}</span></figcaption><div class="zm" style="zoom:${zoom};--z:${zoom}">${deviceOf(o, id)}</div></figure>`;
};
const notes = (o) => {
  const n = o.notes ?? {}, c = CRITIC[o.id];
  const dl = [['Where it fits on a full board', n.full], ['What a drag means', n.drag], ['Without dragging', n.taps], ['Someone watching', n.watch]].filter(([, v]) => v).map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('');
  return `<div class="nt"><div class="facts"><div><dt>Cost to build</dt><dd>${esc(n.cost)}</dd></div><div><dt>Needs from the rules engine</dt><dd>${esc(n.needs)}</dd></div><div><dt>Main risk</dt><dd>${esc(n.risk)}</dd></div></div>
<dl class="more">${dl}</dl>${n.lock?.length ? `<div class="lk"><h4>Its lock</h4><ul>${n.lock.map((l) => `<li>${esc(l)}</li>`).join('')}</ul></div>` : ''}
${c ? `<div class="cr"><h4>What the critic found, playing thirteen combats against it</h4><ul>${c.map((l) => `<li>${l}</li>`).join('')}</ul></div>` : ''}</div>`;
};
const option = (o) => `<section class="opt" id="${o.id}"><header><span class="tag">${LETTER[o.id] ?? ''}</span><div><h2>${esc(o.name)}${PICK === o.id ? '<em class="pick">My pick</em>' : ''}</h2><p>${esc(o.idea)}</p></div></header>
${ROWS.map(([title, ids], i) => `<h3 class="rt">${title}</h3><div class="rowp">${ids.map((id) => fig(o, id, i === 2 ? 0.62 : undefined)).join('')}</div>`).join('')}
${notes(o)}</section>`;

const WRONG = [
  'A tap on an attacker on the board does nothing while you choose blockers: only its small copy in the bar works.',
  'A tap that slips moves the card instead, and everybody sees your board rearranged.',
  'Nothing joins a blocker to its attacker but a badge of very small words.',
  'Twelve attackers into two players take fifteen taps; seven of them on one pile.',
  'The first opponent is chosen for you, so quick taps attack them.',
  'Menace and “must block” are refused only after you confirm, in a red paragraph.',
  'While you choose blockers you do not see how much is coming or what would get through.',
  'Dividing damage is a sheet over the board. First strike looks like nothing. The result is a box of words.',
];

const page = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Combat on the virtual table: three directions</title>
<meta name="claude:search" content="A design board for a phone card-game table: how combat works today and three directions for declaring attackers, declaring blockers and showing damage, each animated on the same combats on phone and iPad mock-ups, with the cost, the risks, a lock on rearranging cards during combat, and a recommendation.">
<style>
:root{color-scheme:dark;--page:#0a0d12;--ink:#e8ecf4;--ink2:#b6c7e8;--dim:#8a95a8;--rule:#2c3544;--gold:#e9c400;--serif:NS,Georgia,serif;--sans:WS,system-ui,sans-serif}
${kitCss()}
html{background:var(--page)}body{margin:0;background:var(--page);color:var(--ink);font:400 16px/1.5 var(--sans)}
.pg{max-width:1320px;margin:0 auto;padding:28px 20px 72px}
h1,h2,h3,h4{font-family:var(--serif);margin:0;text-wrap:balance}h1{font-size:32px;line-height:1.2}h2{font-size:26px;line-height:1.25}h3{font-size:19px;line-height:1.3}h4{font:600 15px/20px var(--sans);color:var(--ink)}
p{margin:0;max-width:72ch}.lead{color:var(--ink2);margin-top:10px}
.bar0{position:sticky;top:0;z-index:99;display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center;padding:10px 0;margin-top:18px;background:var(--page);border-bottom:1px solid var(--rule)}
.bar0 span{color:var(--dim);font-size:14px}.bar0 button,.bar0 a{font:600 14px var(--sans);min-height:40px;padding:0 14px;border-radius:8px;border:1px solid #3a4554;background:#1c222e;color:var(--ink);cursor:pointer;text-decoration:none;display:inline-flex;align-items:center}
.bar0 button[aria-pressed="true"]{border-color:var(--gold);color:var(--gold)}.bar0 button:focus-visible,.bar0 a:focus-visible{outline:2px solid var(--gold);outline-offset:2px}.bar0 .sep{flex:1}
section{padding-top:48px}
.opt header,.sec header{display:flex;gap:14px;align-items:flex-start}.tag{flex:none;font:700 17px/34px var(--serif);min-width:40px;text-align:center;border:1px solid #3a4554;border-radius:6px;color:var(--ink2)}
.opt header p,.sec header p{color:var(--ink2);margin-top:6px}
.pick{font:600 12px/20px var(--sans);font-style:normal;color:var(--gold);border:1px solid var(--gold);border-radius:10px;padding:0 8px;margin-left:10px;vertical-align:4px;white-space:nowrap}
.rt{margin-top:30px;font:600 15px/20px var(--sans);color:var(--dim);letter-spacing:.02em;text-transform:none;border-top:1px solid var(--rule);padding-top:14px}
.rowp{display:flex;gap:26px;overflow-x:auto;padding:14px 8px 10px;margin:0 -8px;align-items:flex-start}
figure{flex:none;margin:0}figcaption{height:62px;margin-bottom:8px;overflow:hidden}figcaption b{display:block;font:600 15px/20px var(--sans)}figcaption span{display:block;color:var(--dim);font-size:13.5px;line-height:18px}
.zm .dv .cap{height:calc(76px / var(--z));margin-top:calc(8px / var(--z));font:400 calc(13.5px / var(--z))/calc(18.5px / var(--z)) var(--sans)}
.side{flex:none;width:300px;padding-top:70px}
.shot{display:block;border-radius:14px;border:1px solid #3a4554}
.wr{margin-top:22px;display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:8px 28px;padding:0;list-style:none;counter-reset:w}.wr li{counter-increment:w;color:var(--ink2);padding-left:30px;position:relative;font-size:15px}.wr li:before{content:counter(w);position:absolute;left:0;top:1px;width:21px;height:21px;border:1px solid #3a4554;border-radius:50%;font:600 12px/20px var(--sans);text-align:center;color:var(--dim)}
.nt{margin-top:22px;border-top:1px solid var(--rule);padding-top:18px}
.facts{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:14px 28px}.more{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:12px 28px;margin:16px 0 0}
dt{font:600 13px/18px var(--sans);color:var(--dim)}dd{margin:2px 0 0;color:var(--ink2);font-size:15px}
.lk,.cr{margin-top:18px}.lk ul,.cr ul,.plain{margin:6px 0 0;padding-left:20px;color:var(--ink2);font-size:15px}.lk li,.cr li,.plain li{margin-top:3px;max-width:80ch}
.cr{border-left:2px solid #3a4554;padding-left:16px}
table{border-collapse:collapse;margin-top:16px;font-size:15px;width:100%}th,td{text-align:left;vertical-align:top;padding:9px 14px 9px 0;border-top:1px solid var(--rule);color:var(--ink2)}th{font:600 13px/18px var(--sans);color:var(--dim)}td:first-child,th:first-child{color:var(--ink);font-weight:600;white-space:nowrap}
.tw{overflow-x:auto}
.rec{margin-top:20px;border-left:2px solid var(--gold);padding:4px 0 4px 18px}.rec p{color:var(--ink2);margin-top:6px}
footer{margin-top:56px;color:var(--dim);font-size:14px;border-top:1px solid var(--rule);padding-top:16px}footer p+p{margin-top:6px}
${today.css}
${blend?.css ?? ''}
${beats.map((o) => o.css ?? '').join('\n')}
${opts.map((o) => o.css ?? '').join('\n')}
</style></head>
<body><div class="pg">
<h1>Combat on the virtual table</h1>
<p class="lead"><b>28 December:</b> the lane you picked is in the app (attackers sent at a person, blockers under their attacker, the drag line). The first section below is new and waits for your pick: the damage moment. The rest of this page is the board you picked from. </p><p class="lead">How attacking, blocking and damage work today, and three different ways they could work. Every direction is drawn on the same two combats, on the real table, and plays by itself; the words under each phone say what the finger is doing. Nothing here is in the app: pick one, or parts of several.</p>
<div class="bar0"><span>Go to</span>${beats.length ? '<a href="#beat">New: the damage</a>' : ''}${blend ? '<a href="#blend">Your pick, drawn</a>' : ''}<a href="#today">Today</a>${opts.map((o) => `<a href="#${o.id}">${LETTER[o.id]} · ${esc(o.name)}</a>`).join('')}<a href="#compare">Side by side</a><a href="#pick">What I would pick</a><span class="sep"></span><button type="button" id="th1" aria-pressed="true">Justice of the Light</button><button type="button" id="th2" aria-pressed="false">Dragonfire Hoard</button><button type="button" id="again">Play again</button></div>

${beats.length ? `<section class="sec" id="beat"><header><span class="tag">New</span><div><h2>The damage, on the lane<em class="pick">For your pick</em></h2><p>The lane is in the app now. One thing is not designed yet: what it does at the moment damage is dealt. Today it simply closes, so you never see the fight resolve. Three options, each on the same two moments, playing by itself. Each says how long it takes and what it costs the phone. None of them blocks a tap: you can always act while it plays.</p></div></header>
${beats.map((o, i) => `<h3 class="rt">${i + 1} · ${esc(o.name)}${BEAT_PICK === o.id ? ' <em class="pick">I would pick this</em>' : ''}</h3><p class="lead" style="margin-top:6px">${esc(o.idea)}</p>
<div class="rowp">${['beat', 'hit'].map((id) => fig(o, id)).join('')}<div class="side"><dl class="more" style="grid-template-columns:1fr;margin-top:0"><div><dt>How long</dt><dd>${esc(o.notes?.time)}</dd></div><div><dt>What it costs the phone</dt><dd>${esc(o.notes?.perf)}</dd></div><div><dt>Cost to build</dt><dd>${esc(o.notes?.cost)}</dd></div><div><dt>Main risk</dt><dd>${esc(o.notes?.risk)}</dd></div></dl></div></div>`).join('')}
<aside class="rec"><h3>What I would pick</h3><p>${BEAT_REC}</p></aside></section>

` : ''}${blend ? `<section class="opt" id="blend"><header><span class="tag">A+C</span><div><h2>${esc(blend.name)}<em class="pick">Your pick, drawn</em></h2><p>${esc(blend.idea)}</p></div></header>
${BROWS.map(([title, ids, z]) => `${title ? `<h3 class="rt">${title}</h3>` : ''}<div class="rowp">${ids.map((id) => fig(blend, id, id === 'small' ? undefined : z ?? undefined)).join('')}</div>`).join('')}
${notes(blend)}</section>` : ''}

<section class="sec" id="today"><header><span class="tag">0</span><div><h2>Today</h2><p>Three pictures of the app as it is (taken on 25 December), then the same flow redrawn on this board’s cards so it can be compared with the directions below.</p></div></header>
<h3 class="rt">The app as it is</h3>
<div class="rowp"><figure style="width:300px"><figcaption><b>Choosing attackers</b><span>four players</span></figcaption><img class="shot" width="300" alt="The app today: choosing attackers. A bar above the buttons asks which creatures attack, with a chip for each opponent." src="${img('attack-4p-375x812.jpg')}"></figure>
<figure style="width:300px"><figcaption><b>Choosing blockers</b><span>four players</span></figcaption><img class="shot" width="300" alt="The app today: choosing blockers. The attackers are small copies in a bar above the buttons." src="${img('block-4p-375x812.jpg')}"></figure>
<figure style="width:300px"><figcaption><b>Choosing blockers</b><span>two players</span></figcaption><img class="shot" width="300" alt="The app today: choosing blockers in a two-player game." src="${img('block-2p-375x812.jpg')}"></figure>
<figure style="width:256px"><figcaption><b>Choosing attackers</b><span>small phone</span></figcaption><img class="shot" width="256" alt="The app today on a small phone: choosing attackers." src="${img('attack-4p-320x568.jpg')}"></figure></div>
<h3 class="rt">The same, step by step</h3>
<div class="rowp">${['atk', 'blk', 'ask', 'dmg'].map((id) => fig(today, id)).join('')}</div>
<h3 class="rt">What is wrong with it</h3>
<ol class="wr">${WRONG.map((w) => `<li>${w}</li>`).join('')}</ol>
</section>

${''}${opts.map(option).join('\n')}

<section class="sec" id="compare"><header><span class="tag">≡</span><div><h2>Side by side</h2></div></header>
<div class="tw"><table><tr><th></th>${opts.map((o) => `<th>${LETTER[o.id]} · ${esc(o.name)}</th>`).join('')}</tr>
${[['Cost to build', 'cost'], ['Needs from the rules engine', 'needs'], ['Main risk', 'risk'], ['A full board', 'full'], ['A drag means', 'drag'], ['Without dragging', 'taps'], ['Someone watching', 'watch']].map(([t, k]) => `<tr><td>${t}</td>${opts.map((o) => `<td>${esc(o.notes?.[k])}</td>`).join('')}</tr>`).join('')}
</table></div>
${LOCK.length ? `<h3 class="rt">The lock I would build, whichever direction you pick</h3><ul class="plain">${LOCK.map((l) => `<li>${l}</li>`).join('')}</ul>` : ''}
${OPEN.length ? `<h3 class="rt">Not drawn in any of the three (to settle while building)</h3><ul class="plain">${OPEN.map((l) => `<li>${l}</li>`).join('')}</ul>` : ''}
</section>

<section class="sec" id="pick"><header><span class="tag">★</span><div><h2>What I would pick</h2></div></header>
<aside class="rec"><p>${REC}</p></aside>
${NOT.length ? `<h3 class="rt">What I would not build</h3><ul class="plain">${NOT.map((l) => `<li>${l}</li>`).join('')}</ul>` : ''}
</section>
<footer><p>The same in every direction: damage is the spark arrow you picked; the order of blockers is never asked (the rules no longer have it); what you are choosing stays on your phone until you confirm; card names stay in English. Defenders block one after the other, as the rules say, unless a direction says otherwise.</p><p>Card pictures stand in for the real ones. The iPad is drawn with the phone’s top row and bottom bar; the real tablet keeps its side rails. With “reduce motion” on, each phone shows its last frame.</p></footer>
</div>
<script>${kitJs([today, ...beats, ...(blend ? [blend] : []), ...opts])}
const set = (two) => { document.body.classList.toggle('th2', two); document.getElementById('th1').setAttribute('aria-pressed', String(!two)); document.getElementById('th2').setAttribute('aria-pressed', String(two)); };
document.getElementById('th1').addEventListener('click', () => set(false));
document.getElementById('th2').addEventListener('click', () => set(true));
document.getElementById('again').addEventListener('click', () => window.__replay && window.__replay());
</script></body></html>`;
fs.writeFileSync(new URL('../board.html', import.meta.url), page);
console.log('board.html', (page.length / 1e6).toFixed(2), 'MB,', opts.map((o) => `${LETTER[o.id]}=${o.id}`).join(' '));

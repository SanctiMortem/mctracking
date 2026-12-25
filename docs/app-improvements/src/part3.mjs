/**
 * Draws ../16-one-style.png and ../17-ipad.png: node part3.mjs <folder with today's screenshots> <node_modules/puppeteer-core>
 * Today's pictures are the real screens; the proposals are drawings.
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const [shots, pptr] = process.argv.slice(2);
const root = path.resolve(import.meta.dirname, '../../..');
const url = (p) => pathToFileURL(fs.realpathSync(path.join(root, 'node_modules', p))).href;
const VI = '@expo/vector-icons/build/vendor/react-native-vector-icons';
const F = JSON.parse(fs.readFileSync(path.join(root, 'node_modules', VI, 'glyphmaps/Feather.json')));
const M = JSON.parse(fs.readFileSync(path.join(root, 'node_modules', VI, 'glyphmaps/MaterialCommunityIcons.json')));
const f = (n, c = '') => `<span class="f ${c}">&#${F[n]};</span>`;
const m = (n, c = '') => `<span class="m ${c}">&#${M[n] ?? M['help']};</span>`;
const shot = (n, w, h, y = 0) => `<div class="shot" style="width:${w}px;height:${h}px"><img src="data:image/png;base64,${fs.readFileSync(path.join(shots, n + '.png')).toString('base64')}" style="width:${w}px;margin-top:-${y}px"></div>`;

const css = `
@font-face{font-family:NS;font-weight:600;src:url(${url('@expo-google-fonts/noto-serif/600SemiBold/NotoSerif_600SemiBold.ttf')})}
@font-face{font-family:NI;src:url(${url('@expo-google-fonts/noto-serif/700Bold_Italic/NotoSerif_700Bold_Italic.ttf')})}
@font-face{font-family:WS;font-weight:400;src:url(${url('@expo-google-fonts/work-sans/400Regular/WorkSans_400Regular.ttf')})}
@font-face{font-family:WS;font-weight:500 700;src:url(${url('@expo-google-fonts/work-sans/500Medium/WorkSans_500Medium.ttf')})}
@font-face{font-family:FE;src:url(${url(VI + '/Fonts/Feather.ttf')})}
@font-face{font-family:MC;src:url(${url(VI + '/Fonts/MaterialCommunityIcons.ttf')})}
*{box-sizing:border-box;margin:0}body{background:#05070a;color:#e8ecf4;font:400 15px WS;padding:36px;width:max-content}
.f{font-family:FE;line-height:1}.m{font-family:MC;line-height:1}
h1{font:600 30px NS}h2{font:600 21px NS;margin:34px 0 4px}p{color:#b6c7e8;margin-bottom:14px;max-width:1100px}
.row{display:flex;gap:18px;align-items:flex-start}.cap{font-size:13px;color:#8a95a8;margin-top:8px}.cap b{color:#e9c400;font-weight:500}
.shot{overflow:hidden;border:1px solid #2c3544;border-radius:10px}.shot img{display:block}
.ph{width:300px;height:190px;border:1px solid #2c3544;border-radius:10px;background:#10141a;overflow:hidden}
.hd{display:flex;align-items:center;gap:12px;height:56px;padding:0 16px;border-bottom:1px solid #1c222e}.hd .f{font-size:21px}
.hd .t{font:600 20px NS;flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.hd.big{height:78px}.hd.big .t{font:26px NI}.eb{font:500 10px WS;letter-spacing:2px;color:#e9c400;display:block}
.act{background:#e9c400;color:#10141a;font:600 14px NS;border-radius:6px;padding:7px 12px}
.bd{padding:14px 16px;display:grid;gap:9px}.ln{height:44px;background:#1c222e;border-radius:6px}
.btn{height:48px;border-radius:6px;display:flex;align-items:center;justify-content:center;gap:9px;padding:0 20px;font:600 16px NS}.gold{background:#e9c400;color:#10141a}.line{border:1px solid #46526a;font:500 15px WS}.red{border:1px solid #7b3440;color:#f07a87;font:500 15px WS}
table{border-spacing:0}td,th{padding:9px 22px 9px 0;text-align:left;font-weight:400;border-bottom:1px solid #1c222e}th{color:#8a95a8;font-size:13px}td .m,td .f{font-size:23px;color:#e9c400}td.old{font-size:20px}
.pad{width:768px;height:576px;border:1px solid #2c3544;border-radius:14px;background:#10141a;overflow:hidden;display:flex;flex-direction:column;font-size:13px}
.pad .hd{height:46px;flex:none}.pad .hd .t{font-size:17px}.col{padding:14px;display:flex;flex-direction:column;gap:9px;min-width:0}.cols{display:flex;flex:1;min-height:0}
.sec{font:600 13px NS;color:#b6c7e8}.card{background:#1c222e;border-radius:7px;padding:10px 12px;display:flex;align-items:center;gap:10px}.on{outline:1px solid #e9c400;background:#24220f}
.av{width:30px;height:30px;border-radius:30px;background:#3d3706;color:#e9c400;display:grid;place-items:center;font:600 13px NS;flex:none}.g{flex:1;min-width:0}.g b{font-weight:500;display:block}.g i{font-style:normal;color:#8a95a8;font-size:12px}.n{font:600 16px NS;color:#e9c400}
.art{width:34px;height:42px;border-radius:4px;flex:none}`;

const phone = (head, body = '<div class="ln"></div><div class="ln"></div>') => `<div><div class="ph">${head}<div class="bd">${body}</div></div>`;
const ICONS = [
  ['Close', '✕ typed, ✕ in a circle, × drawn', f('x')], ['Back', '‹ typed, two sizes of arrow', f('arrow-left')], ['More', '⋯ typed, ••• drawn', f('more-horizontal')],
  ['Undo', '↩ typed', f('corner-up-left')], ['Play again', '↻ typed', f('rotate-cw')], ['Log', '📋 emoji', f('list')], ['Edit', '✎ typed, the word “Edit”', f('edit-2')],
  ['Dead', '☠ typed', m('skull-outline')], ['Poison', '☣ typed', m('biohazard')], ['Commander damage', '⚔ typed', m('sword-cross')], ['Came back', '👻 emoji', m('ghost-outline')],
  ['Winner', '🏆 emoji, 👑 emoji', m('trophy-outline')], ['Account / guest', '👤 🎭 emoji', m('account-outline') + ' ' + m('account-question-outline')],
];
const half = (a) => `<table><tr><th>Meaning</th><th>Today</th><th>Proposed</th></tr>${a.map(([n, o, i]) => `<tr><td>${n}</td><td class="old">${o}</td><td>${i}</td></tr>`).join('')}</table>`;

const one = `<h1>One header, one main button, one set of icons</h1>
<h2>Today: five headers</h2><p>The same thing, a title and a way back, is drawn five ways.</p>
<div class="row">
${[['h1', '<b>1.</b> Decks, Players, History'], ['h2', '<b>2.</b> Stats, Top decks, Leaderboards'], ['h3', '<b>3.</b> Deck, player and commander pages, match story'], ['h7', '<b>4.</b> Settings, Pods, Commanders, pod page'], ['h11', '<b>5.</b> New match, casual match']].map(([n, c]) => `<div>${shot(n, 300, 190)}<div class="cap">${c}</div></div>`).join('')}
</div>
<h2>A. Quiet (my pick)</h2><p>One line everywhere: title on the left, in the same letter. An arrow if you came from somewhere, an ✕ if it opened on top. The action, if any, on the right.</p>
<div class="row">
${phone(`<div class="hd"><span class="t">Decks</span><span class="act">New</span></div>`)}<div class="cap">Tabs</div></div>
${phone(`<div class="hd"><span class="t">Stats</span></div>`)}<div class="cap">Stats</div></div>
${phone(`<div class="hd">${f('arrow-left')}<span class="t">Counters &amp; Dread</span>${f('more-horizontal')}</div>`)}<div class="cap">Deck, player, commander, match</div></div>
${phone(`<div class="hd">${f('arrow-left')}<span class="t">Settings</span></div>`)}<div class="cap">Settings, pods</div></div>
${phone(`<div class="hd">${f('x')}<span class="t">New match</span></div>`)}<div class="cap">New match</div></div>
</div>
<h2>B. Storybook</h2><p>The slanted title from Stats on all five tabs. Inner pages use the quiet line. More character, one line less of content on each tab.</p>
<div class="row">
${phone(`<div class="hd big"><span class="t"><span class="eb">YOUR ARSENAL</span>Decks</span><span class="act">New</span></div>`, '<div class="ln"></div>')}<div class="cap">Decks</div></div>
${phone(`<div class="hd big"><span class="t"><span class="eb">THE HALL</span>Stats</span></div>`, '<div class="ln"></div>')}<div class="cap">Stats</div></div>
${phone(`<div class="hd big"><span class="t"><span class="eb">THE CHRONICLE</span>History</span></div>`, '<div class="ln"></div>')}<div class="cap">History</div></div>
${phone(`<div class="hd">${f('arrow-left')}<span class="t">Counters &amp; Dread</span>${f('more-horizontal')}</div>`)}<div class="cap">Inner pages, as in A</div></div>
</div>
<h2>Buttons, in both</h2><p>One gold button per screen: the thing you came to do. Everything else is outlined. Red only for what cannot be undone.</p>
<div class="row"><div class="btn gold" style="width:300px">Start match</div><div class="btn line">${f('rotate-cw')} Play again</div><div class="btn line">Cancel</div><div class="btn red">Delete pod</div></div>
<h2>Icons, in both</h2><p>Typed symbols and emoji change from phone to phone. Drawn icons look the same everywhere, and they come with a package the app already uses.</p>
<div class="row" style="gap:70px">${half(ICONS.slice(0, 7))}${half(ICONS.slice(7))}</div>`;

const P = [['M', 'Marco', 'Sliver Overlord'], ['A', 'Ana', 'Edgar Markov'], ['D', 'Diego', 'Henzie "Toolbox" Torre'], ['S', 'Sofía', 'Atla Palani, Nest Tender']];
const av = (l) => `<span class="av">${l}</span>`;
const art = (h) => `<span class="art" style="background:linear-gradient(160deg,hsl(${h} 45% 45%),hsl(${h} 40% 16%))"></span>`;
const D = [['Goblin Party', 'Krenko, Mob Boss', '66.7%', 8], ['Counters & Dread', "Atraxa, Praetors' Voice", '55.6%', 150], ['Lands of Light', 'Galadriel, Light of Valinor', '50%', 50], ['Vampire Rush', 'Edgar Markov', '40%', 350], ['Graveyard Shift', 'Meren of Clan Nel Toth', '33.3%', 270], ['Hive Mind', 'Sliver Overlord', '27.3%', 90], ['Drake Haven', 'Talrand, Sky Summoner', '12.5%', 210], ['Blitz Engine', 'Henzie "Toolbox" Torre', '11.1%', 20]];
const line = (pts, c, w = 2) => `<polyline fill="none" stroke="${c}" stroke-width="${w}" points="${pts}"/>`;
const chart = `<svg viewBox="0 0 400 250" style="width:100%"><g stroke="#2c3544">${[20, 85, 150, 215].map((y) => `<line x1="0" x2="400" y1="${y}" y2="${y}"/>`).join('')}</g>${line('0,20 110,20 110,48 190,48 190,96 280,96 280,112 400,112', '#8a95a8')}${line('0,20 90,20 90,70 170,70 170,140 250,140 250,176 400,176', '#5d6880')}${line('0,20 120,20 120,60 200,60 200,150 260,150 260,120 330,120 330,152 400,152', '#e9c400', 3)}${line('0,20 80,20 80,90 210,90 210,170 300,170 300,228', '#b6c7e8')}</svg>`;
const pair = (n, now, next, why) => `<h2>${n}</h2><p>${why}</p><div class="row"><div>${shot(now, 768, 576)}<div class="cap">Today</div></div><div>${next}<div class="cap"><b>Proposed</b></div></div></div>`;
const pad = (head, cols) => `<div class="pad"><div class="hd">${head}</div><div class="cols">${cols}</div></div>`;

const ipad = `<h1>iPad layout</h1><p>On an iPad these screens are a phone screen pulled wide: long empty rows, and you scroll for things that would fit. Proposed: two columns when the screen is wide. Phones, and an iPad held upright, change little.</p>
${pair('Setting up a match', 'j5', pad(`${f('x')}<span class="t">New match</span>`, `
<div class="col" style="width:300px;border-right:1px solid #1c222e"><span class="sec">Who is playing?</span>${P.map(([l, n]) => `<div class="card on">${av(l)}<span class="g"><b>${n}</b></span>${f('check')}</div>`).join('')}<div class="card">${av('T')}<span class="g"><b>Tomás</b><i>Guest</i></span></div><div class="card" style="color:#b6c7e8">${f('plus')} Add a guest</div></div>
<div class="col" style="flex:1"><span class="sec">Decks</span>${P.map(([, n, c], i) => `<div class="card">${art([90, 350, 20, 150][i])}<span class="g"><b>${n}</b><i>${c}</i></span>${f('chevron-right')}</div>`).join('')}<span class="sec" style="margin-top:8px">Starting life 40 · Turn timers on</span><span style="flex:1"></span><div class="btn gold">Start match</div></div>`), 'Players on the left, their decks on the right. Everything fits without scrolling.')}
${pair('The story of a match', 'j1', pad(`${f('arrow-left')}<span class="t">Ana won</span>`, `
<div class="col" style="flex:1.25;border-right:1px solid #1c222e"><span class="sec">How the game went</span>${chart}<div class="card on">${f('chevron-left')}<span class="g"><b>61 min</b><i>Sofía is out, the first to fall, at −4 life.</i></span>${f('chevron-right')}</div><span class="sec">Recap</span><span style="color:#b6c7e8;line-height:1.5">Diego came out swinging and the table took it personally. Sofía hatched one dragon too many and became the next target.</span></div>
<div class="col" style="flex:1"><span class="sec">Players</span>${[['A', 'Ana', 'Edgar Markov', '9'], ['M', 'Marco', 'Sliver Overlord', '17'], ['D', 'Diego', 'Henzie "Toolbox" Torre', '8'], ['S', 'Sofía', 'Atla Palani, Nest Tender', '−4']].map(([l, n, c, v], i) => `<div class="card ${i ? '' : 'on'}">${av(l)}<span class="g"><b>${n}</b><i>${c}</i></span><span class="n">${v}</span></div>`).join('')}<div class="card" style="color:#b6c7e8">${f('list')} Full log</div></div>`), 'The life chart stays in view while you go through players or the log.')}
${pair('Stats lists', 'j3', pad(`${f('arrow-left')}<span class="t">Top decks</span>`, `
<div class="col" style="width:330px;border-right:1px solid #1c222e">${D.map(([n, c, w, h], i) => `<div class="card ${i === 1 ? 'on' : ''}" style="padding:6px 10px">${art(h)}<span class="g"><b>${n}</b><i>${c}</i></span><span class="n">${w}</span></div>`).join('')}</div>
<div class="col" style="flex:1"><div class="row" style="align-items:center;gap:14px"><span class="art" style="width:120px;height:88px;background:linear-gradient(160deg,hsl(150 45% 45%),hsl(150 40% 16%))"></span><span class="g"><b style="font:600 20px NS">Counters &amp; Dread</b><i>Atraxa, Praetors' Voice · 9 matches, 5 won</i></span></div><span class="sec">How this deck wins</span>${[['Infect', 60], ['Combat', 25], ['Commander damage', 15]].map(([n, v]) => `<div>${n}<div style="height:6px;border-radius:3px;margin-top:5px;background:linear-gradient(90deg,#e9c400 ${v}%,#1c222e ${v}%)"></div></div>`).join('')}<span class="sec" style="margin-top:6px">Last games</span>${['You won · Yesterday', 'Ana won · Dec 18', 'You won · Dec 11'].map((x) => `<div class="card">${x}</div>`).join('')}</div>`), 'Tap a deck and its page opens beside the list. The same for players and commanders.')}`;

const puppeteer = (await import(pathToFileURL(path.resolve(pptr, 'lib/puppeteer/puppeteer-core.js')).href)).default;
const b = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', args: ['--allow-file-access-from-files'] });
for (const [name, html, w] of [['16-one-style', one, 1650], ['17-ipad', ipad, 1630]]) {
  const file = path.join(shots, `${name}.html`);
  fs.writeFileSync(file, `<!doctype html><meta charset="utf-8"><style>${css}</style><body>${html}`);
  const p = await b.newPage();
  await p.setViewport({ width: w, height: 1000 });
  await p.goto(pathToFileURL(file).href);
  await p.evaluate(() => document.fonts.ready);
  await p.screenshot({ path: path.join(import.meta.dirname, '..', `${name}.png`), fullPage: true });
}
await b.close();

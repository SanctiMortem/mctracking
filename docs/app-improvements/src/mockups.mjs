/**
 * Mock-ups for docs/APP_IMPROVEMENTS.md. Not app code, nothing imports it.
 * Writes one HTML page holding every proposed screen as a 390x844 "phone".
 *   node mockups.mjs <out.html> <node_modules> <series.json>
 * Colours and fonts are the default theme's (styles/themes/justiceOfTheLight.ts),
 * except text.muted, drawn in the proposed readable value.
 */
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
const [, , OUT, NM, SERIES] = process.argv;
const url = (p) => pathToFileURL(NM + '/' + p).href;
const glyphs = JSON.parse(fs.readFileSync(NM + '/@expo/vector-icons/build/vendor/react-native-vector-icons/glyphmaps/Ionicons.json'));
const ion = (n, s = 20, c = 'inherit') => `<i class="ion" style="font-size:${s}px;color:${c}">&#${glyphs[n]};</i>`;

// Stand-in commander art: abstract, no real card art in the repo.
const PAL = { W: ['#d9cfa6', '#8a7a45'], U: ['#2f6ea8', '#0f2b4d'], B: ['#5a4668', '#17121f'], R: ['#b9502f', '#4a140f'], G: ['#4d8a55', '#12331d'] };
let uid = 0;
const art = (cols, seed = 3) => {
  const [a, b] = PAL[cols[0]], [d, e] = PAL[cols[cols.length - 1]], g = 'g' + uid++, r = (k, m) => (seed * 7919 * (k + 3)) % m;
  return `<svg class="art" viewBox="0 0 626 457" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="${g}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset=".55" stop-color="${b}"/><stop offset="1" stop-color="${d}"/></linearGradient><radialGradient id="${g}r"><stop offset="0" stop-color="#fff3c4" stop-opacity=".85"/><stop offset="1" stop-color="${a}" stop-opacity="0"/></radialGradient></defs><rect width="626" height="457" fill="url(#${g})"/><circle cx="${r(1, 626)}" cy="${r(2, 200)}" r="190" fill="url(#${g}r)"/><path d="M0 ${300 + r(3, 60)} L${r(4, 200)} ${200 + r(5, 80)} L${220 + r(6, 80)} 330 L${360 + r(7, 90)} ${170 + r(8, 70)} L626 ${300 + r(9, 50)} V457 H0Z" fill="${e}" opacity=".8"/><path d="M0 400 L150 ${330 + r(2, 40)} L330 410 L480 350 L626 400 V457 H0Z" fill="#0b0d12" opacity=".7"/><path d="M${270 + r(5, 80)} 380 l38 -150 l22 -34 l22 34 l38 150z" fill="#0b0d12" opacity=".85"/></svg>`;
};
const P = {
  Marco: { life: 20, cmd: 'Atraxa', full: "Atraxa, Praetors' Voice", cols: ['W', 'U', 'B', 'G'], seed: 3, cd: 6 },
  Ana: { life: 12, cmd: 'Meren', full: 'Meren of Clan Nel Toth', cols: ['B', 'G'], seed: 5, cd: 7 },
  Diego: { life: 9, cmd: 'Talrand', full: 'Talrand, Sky Summoner', cols: ['U'], seed: 8, cd: 12 },
  'Sofía': { life: 7, cmd: 'Yuriko', full: "Yuriko, the Tiger's Shadow", cols: ['U', 'B'], seed: 11, cd: 4 },
};
const lifeCol = (n) => (n <= 0 ? '#e0646f' : n <= 4 ? '#d96070' : n <= 9 ? '#d4a020' : n <= 20 ? '#e9c400' : '#CFFFD8');
const mana = (cs) => `<span class="mana">${cs.map((c) => `<b class="m${c}">${c}</b>`).join('')}</span>`;
const phone = (id, body, cls = '') => `<section class="phone ${cls}" id="${id}"><div class="sb"><span>9:41</span><span>${ion('cellular', 13)} ${ion('wifi', 13)} ${ion('battery-half', 17)}</span></div>${body}</section>`;
const tabs = (on = 0) => `<nav class="tabs">${[['home', 'Home'], ['people-outline', 'Players'], ['library-outline', 'Decks'], ['time-outline', 'History'], ['stats-chart-outline', 'Stats']].map(([i, l], k) => `<span class="${k === on ? 'on' : ''}">${ion(i === 'time-outline' && on === 3 ? 'time' : i === 'home' && on !== 0 ? 'home-outline' : i, 23)}<em>${l}</em></span>`).join('')}</nav>`;
const av = (n, s = 32) => `<span class="av" style="width:${s}px;height:${s}px;font-size:${s * 0.42}px">${n[0]}</span>`;
const gameRow = (who, you, deck, sub, cols, seed) => `<div class="game"><div class="gthumb">${art(cols, seed)}</div><div class="gx"><div class="gt ${you ? 'you' : ''}">${who} <span>${deck}</span></div><div class="gs">${sub}</div></div>${ion('chevron-forward', 16, '#8a95a8')}</div>`;

/* ───────────── HOME ───────────── */
const homeA = phone('home-a', `
<header class="h"><div class="ht">Thursday Night ${ion('chevron-down', 16, '#8a95a8')}</div>${ion('settings-outline', 21, '#b6c7e8')}</header>
<main>
 <div class="live"><div class="livehead"><span class="dot"></span>Playing now <em>47 min · turn 7</em></div>
  <div class="quad">${Object.entries(P).map(([n, p]) => `<div>${art(p.cols, p.seed)}<u></u><b style="color:${lifeCol(p.life)}">${p.life}</b><s>${n}</s></div>`).join('')}</div>
  <div class="btn gold">Back to the game</div></div>
 <div class="two"><div class="btn line">${ion('add', 18)} New match</div><div class="btn line">${ion('flash-outline', 16)} Just count life</div></div>
 <div class="sec">Tonight so far</div>
 <div class="score">${[['Ana', 2], ['Diego', 1], ['Marco', 0], ['Sofía', 0]].map(([n, w]) => `<div>${av(n, 38)}<b>${w}</b><s>${n}</s></div>`).join('')}</div>
 <div class="sec">Last games <a>All 26</a></div>
 ${gameRow('Ana won', 0, 'Vampire Rush', '9:20 pm · 71 min · combat', ['W', 'B', 'R'], 4)}
 ${gameRow('Diego won', 0, 'Blitz Engine', '8:05 pm · 58 min · combo', ['B', 'R', 'G'], 9)}
</main>${tabs(0)}`);

const seat = (n, extra = '') => { const p = P[n]; return `<div class="seat">${art(p.cols, p.seed)}<u></u><div class="sn">${n}${n === 'Marco' ? ' <small>you</small>' : ''}</div><div class="sc">${p.cmd}</div><div class="chg">Change deck</div>${extra}</div>`; };
const homeB = phone('home-b', `
<header class="h"><div class="ht">Thursday Night ${ion('chevron-down', 16, '#8a95a8')}</div>${ion('settings-outline', 21, '#b6c7e8')}</header>
<main class="tbl">
 <div class="hint">Same table as last time. Tap a seat to change it.</div>
 <div class="seats">${seat('Marco')}${seat('Ana')}${seat('Diego')}${seat('Sofía')}<div class="go"><b>Start</b><span>40 life</span></div></div>
 <div class="optrow"><span>${ion('heart-outline', 15)} 40</span><span>${ion('timer-outline', 15)} Timers on</span><span>${ion('grid-outline', 14)} Seats</span><span>${ion('person-add-outline', 14)} Player</span></div>
 <div class="resume"><span class="dot"></span><div><b>Ana’s table is playing</b><s>Office Pod · 12 min</s></div><span class="btn small">Open</span></div>
</main>${tabs(0)}`);

const homeC = phone('home-c', `
<header class="h"><div class="ht">Home <span class="chip">Thursday Night ▾</span></div>${ion('settings-outline', 21, '#b6c7e8')}</header>
<main>
 <div class="resume gold"><span class="dot"></span><div><b>Match in progress</b><s>Marco 20 · Ana 12 · Diego 9 · Sofía 7</s></div><span class="btn small gold">Resume</span></div>
 <div class="btn gold big">New Match</div>
 <div class="two"><div class="btn line">Casual match</div><div class="btn line">My pods</div></div>
 <div class="mystat"><div class="ring">46%</div><div><b>12 wins in 26 games</b><s>Most played: Hive Mind</s></div>${ion('chevron-forward', 16, '#8a95a8')}</div>
 <div class="sec">Recent matches <a>All 26</a></div>
 ${gameRow('Ana won', 0, 'Vampire Rush', 'Yesterday · 71 min · combat', ['W', 'B', 'R'], 4)}
 ${gameRow('You won', 1, 'Hive Mind', '20 Dec · 38 min · infect', ['W', 'U', 'R', 'G'], 7)}
 ${gameRow('You won', 1, 'Hive Mind', '18 Dec · 64 min · commander damage', ['W', 'U', 'R', 'G'], 7)}
</main>${tabs(0)}`);

/* ───────────── TRACKER ───────────── */
const frame = (n, rot, o = {}) => { const p = { ...P[n], ...o }; const w = o.w ?? 394, h = o.h ?? 193;
  return `<div class="cell ${o.active ? 'act' : ''}"><div class="fr" style="width:${w}px;height:${h}px;transform:translate(-50%,-50%) rotate(${rot}deg)">${art(p.cols, p.seed)}<u></u>
  <div class="fn">${n}${o.active ? '<small>playing</small>' : ''}</div>
  <div class="fl" style="color:${lifeCol(p.life)};${o.big ? `font-size:${o.big}px` : ''}"><i>−</i>${p.life}<i>+</i></div>
  <div class="ff"><span>⚔ ${p.cd}<em>/21</em></span><span>☣ 0</span><span class="sk">☠</span></div>${o.extra ?? ''}</div></div>`; };
const trackA = phone('tracker-a', `<div class="grid full mid2">${frame('Marco', 90)}${frame('Ana', 270, { active: 1 })}${frame('Diego', 90)}${frame('Sofía', 270)}
 <div class="hub"><div class="sat">${ion('arrow-undo', 21)}</div><div class="core"><small>Turn 7</small><b>Pass</b><span>02:14</span></div><div class="sat">${ion('ellipsis-horizontal', 21)}</div></div>
</div>`, 'dark');
const trackB = phone('tracker-b', `<div class="grid full">${frame('Marco', 90)}${frame('Ana', 270)}${frame('Diego', 90, { active: 1 })}${frame('Sofía', 270)}
 <svg class="arrow" viewBox="0 0 390 797"><defs><marker id="ah" markerWidth="7" markerHeight="7" refX="4" refY="3.5" orient="auto"><path d="M0 0 L7 3.5 L0 7Z" fill="#e9c400"/></marker></defs><path d="M100 610 C 130 460 200 380 278 250" stroke="#e9c400" stroke-width="9" fill="none" stroke-linecap="round" marker-end="url(#ah)"/><circle cx="100" cy="612" r="17" fill="none" stroke="#e9c400" stroke-width="4"/></svg>
 <div class="pad"><div class="padt"><b>Diego hits Ana</b><span>12 → <b>5</b></span></div><div class="nums">${[1, 2, 3, 4, 5, 6, 7, 8, 9, '10+'].map((n) => `<span class="${n === 7 ? 'on' : ''}">${n}</span>`).join('')}</div><div class="padb"><span class="tog on">⚔ With Talrand <em>7 → 14/21</em></span><span class="btn gold">Hit for 7</span></div></div>
</div>`, 'dark');
const oppo = (n) => { const p = P[n]; return `<div class="op ${n === 'Ana' ? 'act' : ''}">${art(p.cols, p.seed)}<u></u><b style="color:${lifeCol(p.life)}">${p.life}</b><s>${n}</s><em>${p.cmd} has hit you: ${{ Ana: 0, Diego: 6, 'Sofía': 0 }[n]}/21</em></div>`; };
const trackC = phone('tracker-c', `<div class="mine"><div class="mh"><span>${ion('close', 22)}</span><span>47:12 · Turn 7</span><span>${ion('ellipsis-horizontal', 22)}</span></div>
 <div class="ops">${oppo('Ana')}${oppo('Diego')}${oppo('Sofía')}</div><div class="hint c">Tap someone when their commander hits you</div>
 <div class="me">${art(P.Marco.cols, 3)}<u></u><div class="men">Marco <small>you</small></div><div class="mel"><i>−</i><b style="color:${lifeCol(20)}">20</b><i>+</i></div>
 <div class="mef"><span>−5</span><span>−10</span><span>☣ 0</span><span>+5</span></div></div>
 <div class="mb"><div class="btn line">${ion('arrow-undo', 17)} Undo: Marco −4</div><div class="btn line dim">Ana is playing</div></div></div>`, 'dark');

/* ───────────── TRUST ───────────── */
const bar = (l, r) => `<div class="tb">${l}${r}</div>`;
const trust = phone('trust-a', `<div class="th"><span class="x">${ion('close', 20)}</span><span class="tm">47:12</span><span class="wait">${ion('cloud-offline-outline', 15)} 3 not saved yet</span><span class="btn small line">Close</span></div>
<div class="grid mid">${frame('Marco', 90, { w: 326 })}${frame('Ana', 270, { w: 326, active: 1, extra: '<div class="delta">−7</div>' })}${frame('Diego', 90, { w: 326 })}${frame('Sofía', 270, { w: 326 })}</div>
<div class="note">No signal. Keep playing: everything is kept on this phone and sent when the signal is back.</div>
<div class="tb"><div class="btn line wide">${ion('arrow-undo', 17)} Undo: Ana −7</div><div class="btn line">Log</div><div class="btn line">Seats</div></div>`, 'dark');

/* ───────────── COMMANDER DAMAGE ───────────── */
const cdWrap = (id, panel) => phone(id, `<div class="podl"><div class="pc p1">${frame('Ana', 180, { w: 382, h: 190 })}</div><div class="pm">${frame('Sofía', 90, { w: 376, h: 193 })}${frame('Diego', 270, { w: 376, h: 193 })}</div><div class="pc p2">${panel}</div></div>`, 'dark');
const cdRow = (c, t, hit) => `<div class="cdr"><div class="cdn"><b>${c}</b><s>${t + hit} / 21</s></div><span class="sq">−</span><b class="cdv ${hit ? 'hit' : ''}">${hit ? '+' + hit : 0}</b><span class="sq">+</span></div>`;
const cmdA = cdWrap('cmd-a', `<div class="cdp">${cdRow('Meren', 0, 0)}${cdRow('Talrand', 6, 7)}${cdRow('Yuriko', 0, 0)}<div class="cdf"><span>Also takes life: 20 → <b>13</b></span><span class="btn gold small">Done</span></div></div>`);
const tile = (n, t, hit) => { const p = P[n]; return `<div class="tile ${hit ? 'on' : ''}">${art(p.cols, p.seed)}<u></u><s>${p.cmd}</s><b>${hit ? '+' + hit : t}</b><em>${t + hit} / 21</em></div>`; };
const cmdB = cdWrap('cmd-b', `<div class="cdp"><div class="tiles">${tile('Ana', 0, 0)}${tile('Diego', 6, 7)}${tile('Sofía', 0, 0)}</div><div class="cdf"><span>Tap to add, hold for five</span><span class="btn line small">−1</span><span class="btn gold small">Take 7 · life 13</span></div></div>`);

/* ───────────── SETUP ───────────── */
const sr = (i, n, c, cols, sug) => `<div class="srow"><b class="si">${i}</b><div class="f"><label>Player</label><span class="${n ? '' : 'ph'}">${n || 'Name'}</span></div><div class="f w"><label>Commander</label><span class="${c ? '' : 'ph'}">${c || 'Type a commander'}</span>${cols ? mana(cols) : ''}</div></div>${sug ?? ''}`;
const setupA = phone('setup-a', `<header class="h"><span>${ion('close', 23)}</span><div class="ht s">New match</div><span class="chip">Thursday Night ▾</span></header>
<main><div class="same">${ion('refresh', 18, '#e9c400')}<div><b>Same table as last time</b><s>The same four players and decks</s></div><span class="btn small gold">Use</span></div>
 <div class="sec">Who is playing</div>
 ${sr(1, 'Marco', 'Atraxa', P.Marco.cols)}${sr(2, 'Ana', 'Meren', P.Ana.cols)}${sr(3, 'Luis', 'Kren|', null, `<div class="sug"><div>${mana(['R'])} Krenko, Mob Boss <s>yours</s></div><div>${mana(['R'])} Krenko, Tin Street… <s>new</s></div></div>`)}${sr(4, '', '')}
 <div class="sec">Options</div><div class="opt"><span>40 life</span><span>Turn timers on</span><span>Two by two</span>${ion('chevron-down', 16, '#8a95a8')}</div>
</main><div class="foot"><div class="btn off big">Pick a commander for Luis</div></div>`);

/* ───────────── FINISH ───────────── */
const finishA = phone('finish-a', `<div class="under"><div class="grid mid">${frame('Marco', 90, { w: 326, life: 0 })}${frame('Ana', 270, { w: 326, life: 9 })}${frame('Diego', 90, { w: 326, life: 0 })}${frame('Sofía', 270, { w: 326, life: 0 })}</div></div>
<div class="sheet"><div class="grab"></div><div class="wq">Ana won?</div><div class="ws">Last one standing after 71 min</div>
<div class="wrow">${['Marco', 'Ana', 'Diego', 'Sofía'].map((n) => `<div class="${n === 'Ana' ? 'on' : ''}">${av(n, 46)}<s>${n}</s></div>`).join('')}</div>
<div class="sec">How? <a class="mut">optional</a></div><div class="chips">${['Combat', 'Commander', 'Combo', 'Poison', 'Mill', 'Concede'].map((c, i) => `<span class="">${c}</span>`).join('')}</div>
<div class="btn gold big">Save: Ana won</div><div class="lnk"><span>It was a draw</span><span>Don’t save this game</span></div></div>`);
const finishB = phone('finish-b', `<header class="h"><span>${ion('close', 23)}</span><div class="ht s">Game 4</div><span>${ion('share-outline', 22)}</span></header>
<main><div class="win">${art(['W', 'B', 'R'], 4)}<u></u><div><small>Winner</small><b>Ana</b><s>Vampire Rush · combat · 71 min</s></div></div>
 <div class="sec">Tonight</div><div class="score">${[['Ana', 3], ['Diego', 1], ['Marco', 0], ['Sofía', 0]].map(([n, w]) => `<div>${av(n, 38)}<b>${w}</b><s>${n}</s></div>`).join('')}</div>
 <div class="sec">Next game</div>
 <div class="next">${[['Marco', 'Hive Mind'], ['Ana', 'Vampire Rush'], ['Diego', 'Blitz Engine'], ['Sofía', 'Egg Hunt']].map(([n, d]) => `<div>${av(n, 26)}<b>${n}</b><span>${d}</span><a>Change</a></div>`).join('')}</div>
</main><div class="foot"><div class="btn gold big">Play again</div><div class="lnk"><span>Game details</span><span>Wrong result?</span><span>Done for tonight</span></div></div>`);
const finishC = phone('finish-c', `<main class="card"><div class="nc"><div class="ncart">${art(['W', 'B', 'R'], 4)}<u></u><small>Thursday Night · 24 Dec</small><b>Ana’s night</b></div>
 <div class="ncs">${[['Ana', 3], ['Diego', 1], ['Marco', 0], ['Sofía', 0]].map(([n, w]) => `<div><s>${n}</s><i style="width:${w * 58}px"></i><b>${w}</b></div>`).join('')}</div>
 <div class="ncf"><div><b>4</b><s>games</s></div><div><b>4 h 11</b><s>at the table</s></div><div><b>14</b><s>biggest hit, Henzie on Ana</s></div></div></div>
 <div class="btn gold big">Share</div><div class="lnk"><span>Back home</span></div></main>`);

/* ───────────── MATCH STORY ───────────── */
const S = JSON.parse(fs.readFileSync(SERIES)); // { series: {name: [[min, life]]}, dead: {name: min}, winner, end }
function chart(W, H) {
  const L = 26, R = 62, T = 10, B = 22, max = Math.ceil(Math.max(...Object.values(S.series).flat().map((p) => p[1])) / 10) * 10;
  const x = (m) => L + (m / S.end) * (W - L - R), y = (v) => T + (1 - Math.max(v, 0) / max) * (H - T - B);
  let o = '';
  for (let v = 0; v <= max; v += 20) o += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="#2c3544"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end" class="ax">${v}</text>`;
  for (const m of [0, 30, 60]) if (m <= S.end) o += `<text x="${x(m)}" y="${H - 4}" text-anchor="middle" class="ax">${m} min</text>`;
  const ends = [];
  for (const [n, pts] of Object.entries(S.series).sort(([a]) => (a === S.winner ? 1 : -1))) {
    const w = n === S.winner, last = S.dead[n] ?? S.end; let d = `M${x(0)} ${y(40)}`;
    for (const [m, v] of pts.slice(1)) d += ` H${x(m).toFixed(1)} V${y(v).toFixed(1)}`;
    d += ` H${x(last).toFixed(1)}`; const v = pts.at(-1)[1];
    o += `<path d="${d}" fill="none" stroke="#161b24" stroke-width="${w ? 6 : 5}"/><path d="${d}" fill="none" stroke="${w ? '#e9c400' : '#7f8ea6'}" stroke-width="${w ? 3 : 2}" stroke-linejoin="round"/>`;
    if (S.dead[n]) o += `<circle cx="${x(last)}" cy="${y(v)}" r="9" fill="#161b24" stroke="#7f8ea6" stroke-width="2"/><text x="${x(last)}" y="${y(v) + 4}" text-anchor="middle" class="sk2">☠</text><text x="${x(last) + 14}" y="${y(v) + 4}" class="nm">${n}</text>`;
    else { o += `<circle cx="${x(last)}" cy="${y(v)}" r="4.5" fill="${w ? '#e9c400' : '#7f8ea6'}" stroke="#161b24" stroke-width="2"/>`; ends.push([n, v, w]); }
  }
  ends.sort((a, b) => b[1] - a[1]); let py = -99;
  for (const [n, v, w] of ends) { const yy = Math.max(y(v) + 4, py + 15); py = yy; o += `<text x="${W - R + 9}" y="${yy}" class="nm ${w ? 'w' : ''}">${n} ${v}</text>`; }
  return `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${o}</svg>`;
}
const story = phone('story-a', `<header class="h"><span>${ion('chevron-back', 23)}</span><div class="ht s">Ana won</div><span>${ion('ellipsis-horizontal', 22)}</span></header>
<main><div class="submeta">Yesterday · 71 min · combat · Thursday Night</div>
 <div class="cardx"><div class="ct">How the game went</div><div class="cs">Life totals over time. Tap a point for details.</div>${chart(334, 246)}</div>
 <div class="moment"><s>${S.moment.at} min</s><div>${S.moment.html}</div></div>
 <div class="seg"><span class="on">Players</span><span>Recap</span><span>Full log</span></div>
 ${[['Ana', 'Vampire Rush', 9, 1], ['Marco', 'Hive Mind', 17], ['Diego', 'Blitz Engine', 8], ['Sofía', 'Egg Hunt', '−4']].map(([n, d, l, w]) => `<div class="prow">${av(n, 30)}<b>${n}</b><span>${d}</span><em class="${w ? 'w' : ''}">${w ? 'won · ' : ''}${l}</em></div>`).join('')}
</main>`);

/* ───────────── POD ───────────── */
const pod = phone('pod-a', `<header class="h"><span>${ion('chevron-back', 23)}</span><div class="ht s">Thursday Night</div><span>${ion('ellipsis-horizontal', 22)}</span></header>
<main><div class="mem">${['Marco', 'Ana', 'Diego', 'Sofía'].map((n) => `<div>${av(n, 44)}<s>${n === 'Marco' ? 'You' : n}</s></div>`).join('')}<div class="inv"><span class="av add">${ion('add', 22)}</span><s>Invite</s></div></div>
 <div class="btn gold big">Start a match</div>
 <div class="sec">This month <a>All stats</a></div>
 <div class="tab">${[['Ana', 5, 9, 'Vampire Rush'], ['Marco', 2, 9, 'Hive Mind'], ['Diego', 2, 8, 'Blitz Engine'], ['Sofía', 0, 6, 'Egg Hunt']].map(([n, w, g, d], i) => `<div><i>${i + 1}</i>${av(n, 28)}<b>${n}<s>${d}</s></b><em>${w}<small> of ${g}</small></em></div>`).join('')}</div>
 <div class="sec">Last night <a>All games</a></div>
 ${gameRow('Ana won', 0, 'Vampire Rush', '71 min · combat', ['W', 'B', 'R'], 4)}${gameRow('Diego won', 0, 'Blitz Engine', '58 min · combo', ['B', 'R', 'G'], 9)}
</main>`);

/* ───────────── HISTORY ───────────── */
const night = (t, s, rows) => `<div class="nh"><b>${t}</b><s>${s}</s></div>${rows}`;
const history = phone('history-a', `<header class="h big"><div class="ht l">History</div>${ion('search', 21, '#b6c7e8')}</header>
<div class="fchips"><span class="on">All</span><span>I won</span><span>This month</span><span>Thursday Night</span><span>More</span></div>
<main class="tight">${night('Yesterday', 'Thursday Night · 1 game', gameRow('Ana won', 0, 'Vampire Rush', '71 min · combat · with Diego, Sofía', ['W', 'B', 'R'], 4))}
${night('Sun 20 Dec', 'Personal · 1 game', gameRow('You won', 1, 'Hive Mind', '38 min · infect · with Ana, Tomás', ['W', 'U', 'R', 'G'], 7))}
${night('Fri 18 Dec', 'Thursday Night · 3 games · Ana 2, you 1', gameRow('You won', 1, 'Hive Mind', 'Game 3 · 64 min · commander damage', ['W', 'U', 'R', 'G'], 7) + gameRow('Ana won', 0, 'Lands of Light', 'Game 2 · 77 min · combo', ['W', 'U', 'G'], 6) + gameRow('Ana won', 0, 'Vampire Rush', 'Game 1 · 52 min · combo', ['W', 'B', 'R'], 4))}
</main>${tabs(3)}`);

const css = fs.readFileSync(new URL('./mockups.css', import.meta.url), 'utf8')
  .replaceAll('%NS%', url('@expo-google-fonts/noto-serif')).replaceAll('%WS%', url('@expo-google-fonts/work-sans')).replaceAll('%ION%', url('@expo/vector-icons/build/vendor/react-native-vector-icons/Fonts/Ionicons.ttf'));
fs.writeFileSync(OUT, `<!doctype html><meta charset="utf-8"><style>${css}</style>${[homeA, homeB, homeC, trackA, trackB, trackC, trust, cmdA, cmdB, setupA, finishA, finishB, finishC, story, pod, history].join('\n')}`);

/**
 * Stats, arrangement "the scoreboard": the page as the league table and stat graphics of a sports broadcast, in the app's
 * navy and gold. A bright gold band with the pod's three big numbers; THE TABLE (every player a row: rank or medal, avatar,
 * a glowing win-rate bar, wins–matches, an up/down marker for wins vs expected; gold, silver and bronze rows on top); "did
 * you know" facts as lower-third captions between the blocks (a strip swiped by hand, never turning alone); a dot plot of
 * matches played against win rate; the deck table with art and the deck's colours as its bar; commanders as art cards;
 * Leaderboards and Matchup as two tiles. The drill-down is a broadcast profile card.
 */
import { art, avatar, COMMANDERS, DECKS, HIGHLIGHTS as H, MORE_DECKS, NEWBIE, PLAYER, PLAYERS, podTitle, ring } from './kit.mjs';

const POD = 'Thursday Pod';
const MANA = { W: '#f5f0d0', U: '#3a7bd5', B: '#6b6b7e', R: '#d4380d', G: '#2d7d2d' };
const ALL_DECKS = DECKS.length + MORE_DECKS;
const RANKED = PLAYERS.filter((p) => !p.unranked);
const UNRANKED = PLAYERS.filter((p) => p.unranked);
const byPct = (a, b) => b.pct - a.pct || b.m - a.m;
const DECKS_RANKED = DECKS.filter((d) => !d.unranked).sort(byPct);
const DECKS_UNRANKED = DECKS.filter((d) => d.unranked);
const CMDS = [...COMMANDERS].sort(byPct);
const signed = (v, lang = 'en') => `${v < 0 ? '−' : '+'}${Math.abs(v).toFixed(1).replace('.', lang === 'es' ? ',' : '.')}`;
/** "61 h 20 m" with its units small, for a big number. */
const dur = (s) => s.replace(/ ?([hms])\b/g, '<small>$1</small>');
const tri = (up) => `<svg class="${up ? '' : 'dn'}" width="8" height="7" viewBox="0 0 8 7"><path d="M4 0l4 7H0z"/></svg>`;

const W = {
  en: {
    band: [[H.total_matches, 'matches'], [dur(H.play_time), 'played'], [ALL_DECKS, 'decks']],
    table: 'The table', by: 'ranked by win rate', cols: ['#', 'Player', 'Win %', 'W–M', 'vs exp.'],
    legend: 'W–M: wins–matches · vs exp.: wins above or below expected',
    unranked: (n) => `Unranked · fewer than ${n} matches`,
    dyk: 'Did you know',
    hit: `${H.biggest_hit[0]} landed the pod's biggest single hit`,
  },
  es: {
    band: [[H.total_matches, 'partidas'], [dur(H.play_time), 'de juego'], [ALL_DECKS, 'mazos']],
    table: 'La tabla', by: 'por % de victorias', cols: ['#', 'Jugador', '% vict.', 'V–P', 'vs esp.'],
    legend: 'V–P: victorias–partidas · vs esp.: victorias frente a lo esperado',
    unranked: (n) => `Sin clasificar · menos de ${n} partidas`,
    dyk: '¿Sabías que…?',
    hit: `${H.biggest_hit[0]} dio el golpe más fuerte del pod`,
  },
};

// ── Parts ──
/** The gold band: three big numbers. */
const band = (cells) => `<div class="lb-band">${cells.map(([n, l]) => `<div><b>${n}</b><span>${l}</span></div>`).join('')}</div>`;
/** A panel's title strip: a gold tick, the title, and a caption or a gold link on the right. */
const head = (title, right = '', link = false) => `<div class="lb-pt"><b>${title}</b>${right ? (link ? `<a>${right} ›</a>` : `<span>${right}</span>`) : ''}</div>`;
/** A "did you know" lower third: the number on a gold slab, one line, its place among the 14; the next one peeks in (swiped by hand). */
const dyk = (label, n, num, line) => `<div class="lb-dyk"><div class="lb-l3"><b>${num}</b><div><em>${label}</em><span>${line}</span></div><i>${n}/14</i></div><div class="lb-l3 nx"><b>&nbsp;</b></div></div>`;
const medal = (i) => (i < 3 ? `<span class="lb-rk md">${i + 1}</span>` : `<span class="lb-rk">${i + 1}</span>`);
const vs = (v, lang) => `<span class="lb-vs ${v < 0 ? 'neg' : ''}">${tri(v >= 0)}${signed(v, lang).slice(1)}</span>`;
/** The win-rate bar: full width is 50%. */
const bar = (pct, inner = '') => `<span class="lb-bar"><i style="width:${Math.min(100, pct * 2)}%">${inner}</i></span>`;

const playerRow = (p, i, lang) => `<div class="lb-r m${i + 1}">${medal(i)}${avatar(p.name, 26)}<div class="lb-nm"><b>${p.name}</b>${bar(p.pct)}</div><b class="lb-pc">${p.pct}%</b><span class="lb-wm">${p.w}–${p.m}</span>${vs(p.vs, lang)}</div>`;
/** THE TABLE: every ranked player, then the unranked on one line. */
const table = (t, lang) => `<div class="lb-pan">${head(t.table, t.by)}
  <div class="lb-ch">${t.cols.map((c) => `<i>${c}</i>`).join('')}</div>
  ${RANKED.map((p, i) => playerRow(p, i, lang)).join('')}
  <div class="lb-un"><span>${t.unranked(3)}</span>${UNRANKED.map((p) => `<b>${p.name}</b> ${p.w}–${p.m}`).join(', ')}</div>
  <div class="lb-lg">${t.legend}</div></div>`;

/** A deck's row: art, name, owner and commander, the win-rate bar in the deck's own colours, the rate and "6 of 12". */
const deckRow = (d, i, un = false) => `<div class="lb-d ${un ? 'lb-unr' : `m${i + 1}`}">${un ? '<span class="lb-rk">–</span>' : medal(i)}${art(d.art, 44, 36)}<div class="lb-nm"><b>${d.name}</b><em>${d.owner} · ${d.cmd}</em>${bar(d.pct, [...d.colors].map((c) => `<u style="background:${MANA[c]}"></u>`).join(''))}</div><div class="lb-pc2"><b>${d.pct}%</b><small>${d.w} of ${d.m}</small></div></div>`;

/** The dot plot: matches played across, win rate up; each dot a player's initial. */
const plot = () => {
  const x = (m) => 30 + m * 11.1, y = (p) => 94 - p * 1.35;
  const grid = [0, 20, 40, 60].map((p) => `<line x1="30" x2="312" y1="${y(p)}" y2="${y(p)}"/><text x="24" y="${y(p) + 3.5}" text-anchor="end">${p}%</text>`).join('');
  const ticks = [10, 15, 20, 25].map((m) => `<text x="${x(m)}" y="110" text-anchor="middle">${m}</text>`).join('') + `<text x="30" y="110">matches →</text><text x="34" y="${y(60) - 4}">↑ win rate</text>`;
  const dots = [...PLAYERS].reverse().map((p) => { const lead = p === PLAYERS[0]; const cls = p.unranked ? 'nr' : lead ? 'ld' : p.vs < 0 ? 'neg' : 'pos'; return `<g class="${cls}"><circle cx="${x(p.m).toFixed(1)}" cy="${y(p.pct)}" r="10"/><text x="${x(p.m).toFixed(1)}" y="${y(p.pct) + 3.7}" text-anchor="middle">${p.name[0]}</text></g>`; }).join('');
  return `<div class="lb-pan lb-plot">${head('Who plays, who wins')}
  <svg viewBox="0 0 319 114" width="319" height="114">${grid}${ticks}${dots}</svg>
  <div class="lb-key"><span><i class="ld"></i>leader</span><span><i class="pos"></i>above expected</span><span><i class="neg"></i>below expected</span><span><i class="nr"></i>unranked</span></div></div>`;
};

/** Commanders: three art cards, the rate and the name over the art. */
const cmdCards = () => `<div class="lb-pan">${head('Commanders', `All ${COMMANDERS.length}`, true)}<div class="lb-cc">${CMDS.slice(0, 3).map((c, i) => `<div class="lb-c m${i + 1}">${art(c.art, 104, 62)}<span class="lb-rk md">${i + 1}</span><div><b>${c.pct}%</b><span>${c.name}</span></div></div>`).join('')}</div></div>`;

const ICON = {
  boards: '<svg width="22" height="22" viewBox="0 0 22 22"><rect x="8" y="3" width="6" height="16" rx="1"/><rect x="1" y="9" width="6" height="10" rx="1" opacity=".7"/><rect x="15" y="12" width="6" height="7" rx="1" opacity=".5"/></svg>',
  matchup: '<svg width="22" height="22" viewBox="0 0 22 22"><circle cx="6.500" cy="11" r="5.500"/><circle cx="15.500" cy="11" r="5.500" opacity=".5"/></svg>',
};
/** Leaderboards and Matchup: the two "more stats" tiles. */
const tiles = () => `<div class="lb-tl"><div class="t1">${ICON.boards}<div><b>Leaderboards</b><span>17 boards</span></div><em>›</em></div><div class="t2">${ICON.matchup}<div><b>Matchup</b><span>Head-to-head</span></div><em>›</em></div></div>`;

// ── The six phones ──
const landing = (lang) => { const t = W[lang]; return { title: `Stats ${podTitle(POD)}`, body: `${band(t.band)}${table(t, lang)}${dyk(t.dyk, 7, H.biggest_hit[1], t.hit)}` }; };

const more = () => ({
  title: `Stats ${podTitle(POD)}`,
  body: `${plot()}
  ${dyk('Did you know', 9, H.life_lost[1], `life lost by ${H.life_lost[0]}, more than anyone in the pod`)}
  <div class="lb-pan">${head('Deck table', `All ${ALL_DECKS}`, true)}${DECKS_RANKED.slice(0, 3).map((d, i) => deckRow(d, i)).join('')}</div>
  ${cmdCards()}
  ${tiles()}`,
});

const P = PLAYER;
const meter = (pct, cls = '') => `<span class="lb-bar ${cls}"><i style="width:${pct}%"></i></span>`;
const cell = (label, value, extra = '') => `<div><b>${value}</b><span>${label}</span>${extra}</div>`;
const drill = () => {
  const max = Math.max(...P.wins.map((w) => w[1]));
  return {
    title: P.name, back: true,
    body: `<div class="lb-pro">
    <div class="lb-pro-l">
      <div class="lb-who">${avatar(P.name, 44)}<div><b>No. 1 of ${RANKED.length}</b><span>${POD}</span></div></div>
      <div class="lb-rec"><div class="w"><b>${P.w}</b><span>wins</span></div><div class="l"><b>${P.l}</b><span>losses</span></div><div class="d"><b>${P.d}</b><span>draw</span></div></div>
      <div class="lb-wld"><i class="w" style="flex:${P.w}"></i><i class="l" style="flex:${P.l}"></i><i class="d" style="flex:${P.d}"></i></div>
    </div>
    ${ring(P.pct, 104, 'win rate')}
  </div>
  <div class="lb-grid">
    ${cell('matches', P.m)}
    ${cell('wins vs expected', `<span class="lb-vs">${tri(true)}${signed(P.vs)}</span>`)}
    ${cell('average place', P.placement.average.toFixed(1))}
    ${cell('top-two finishes', `${P.placement.top2}%`, meter(P.placement.top2, 'ok'))}
    ${cell('first one out', `${P.placement.firstOut}%`, meter(P.placement.firstOut, 'bad'))}
    ${cell('average turn', dur(P.avgTurn))}
  </div>
  <div class="lb-pan">${head(`How ${P.name} wins`, `${P.w} wins`)}<div class="lb-how">${P.wins.map(([k, n]) => `<div><span>${k}</span><span class="lb-bar"><i style="width:${(n / max) * 100}%"></i></span><b>${n}</b></div>`).join('')}</div></div>
  <div class="lb-pan">${head('Decks played')}${P.decks.map(([name, m, pct, a], i) => `<div class="lb-d m${i + 1}">${medal(i)}${art(a, 44, 36)}<div class="lb-nm"><b>${name}</b><em>${m} matches</em>${bar(pct)}</div><div class="lb-pc2"><b>${pct}%</b></div></div>`).join('')}</div>
  <div class="lb-car">${P.career.map(([k, v, s]) => `<div><b>${v.replace(/ ([hm])\b/g, '<small>$1</small>')}</b><span>${k}</span>${s ? `<i>${s}</i>` : ''}</div>`).join('')}</div>`,
  };
};

const N = NEWBIE;
const empty = () => ({
  title: 'Stats',
  body: `${band([[N.m, 'matches'], [N.w, 'win'], [`${N.pct}%`, 'win rate']])}
  <div class="lb-pan">${head('The table', 'ranked by win rate')}
    <div class="lb-r"><span class="lb-rk">–</span>${avatar(N.name, 26)}<div class="lb-nm"><b>${N.name}</b>${bar(N.pct)}</div><b class="lb-pc">${N.pct}%</b><span class="lb-wm">${N.w}–${N.m}</span><span class="lb-vs"></span></div>
    <div class="lb-gh"><span class="lb-rk">2</span><i></i><u></u></div>
    <div class="lb-gh"><span class="lb-rk">3</span><i></i><u style="width:70px"></u></div>
    <div class="lb-say">Only you on the table so far. Play in a pod and your friends line up here, ranked by win rate.</div>
  </div>
  <div class="lb-pan">${head('Deck table', `ranked after ${N.need.deck} matches`)}
    <div class="lb-d un2"><span class="lb-rk">–</span>${art(N.deck[3], 44, 36)}<div class="lb-nm"><b>${N.deck[0]}</b><em>${N.deck[1]} of ${N.need.deck} matches · ${N.need.deck - N.deck[1]} to go</em><span class="lb-seg">${Array.from({ length: N.need.deck }, (_, i) => `<i class="${i < N.deck[1] ? 'on' : ''}"></i>`).join('')}</span></div><div class="lb-pc2"><b>${N.deck[2]}%</b><small>${N.w} of ${N.deck[1]}</small></div></div>
  </div>
  <div class="lb-pan">${head('Still to come')}
    <div class="lb-soon"><b>Did you know</b><span>Biggest hit, longest match and 12 more facts, as your pod plays</span></div>
    <div class="lb-soon"><b>Who plays, who wins</b><span>The chart fills in with every ranked player</span></div>
  </div>
  ${tiles()}`,
});

const long = () => ({
  title: 'Deck table', back: true,
  body: `<div class="lb-sub">${ALL_DECKS} decks · ${POD} · ranked by win rate</div>
  <div class="lb-pan">${DECKS_RANKED.map((d, i) => deckRow(d, i)).join('')}
    <div class="lb-un"><span>Unranked · fewer than 5 matches</span>${DECKS_UNRANKED.length + MORE_DECKS} decks</div>
    ${DECKS_UNRANKED.map((d) => deckRow(d, 0, true)).join('')}
    <div class="lb-lg">and ${MORE_DECKS} more</div>
  </div>`,
});

export default [{
  id: 'l-board', name: 'The scoreboard',
  idea: 'The page is the league table of a sports broadcast: a gold band with the pod\'s three big numbers, then every player on one table with a medal, a glowing win-rate bar (the bars would grow when the page opens), wins–matches and an up or down arrow for wins vs expected. "Did you know" facts sit between the blocks like the captions at the bottom of a broadcast, swiped by hand, and further down come a chart of who plays a lot against who wins a lot, the deck table with art and each deck\'s colours as its bar, commanders as art cards, and two tiles for Leaderboards and Matchup.',
  reuses: 'the player avatar, the commander art thumbnail, the win-rate ring, the pod title with its chevron, the theme colours and both fonts; the table rows, bars, medals, gold band, captions, chart and tiles are new',
  cost: 'large: a new table row, bar, medal, band, caption strip and one drawn chart, though every number is already loaded by today\'s page',
  css: `
.o-l-board{--m1:var(--g);--m2:#c9d1de;--m3:#d98f55;--bl:#4f9dff}
.o-l-board .lb-band{display:flex;border-radius:6px;overflow:hidden;position:relative;color:var(--on);background:linear-gradient(100deg,var(--g) 0%,color-mix(in srgb,var(--g) 70%,#fff) 48%,var(--g) 100%);box-shadow:0 0 22px color-mix(in srgb,var(--g) 28%,transparent)}
.o-l-board .lb-band:after{content:'';position:absolute;inset:0 0 0 62%;background:repeating-linear-gradient(115deg,transparent 0 9px,rgba(0,0,0,.07) 9px 18px);pointer-events:none}
.o-l-board .lb-band>div{flex:1;padding:9px 0 9px 14px;position:relative;z-index:1;min-width:0}.o-l-board .lb-band>div:nth-child(2){flex:1.35}
.o-l-board .lb-band>div+div:before{content:'';position:absolute;left:0;top:10px;bottom:10px;width:1.500px;background:var(--on);opacity:.28;transform:skewX(-14deg)}
.o-l-board .lb-band b{display:block;font:700 28px/30px NS,serif;white-space:nowrap}.o-l-board .lb-band b small{font:600 13px/1 WS,sans-serif;margin:0 5px 0 2px}.o-l-board .lb-band span{display:block;font:600 12px/15px WS,sans-serif;opacity:.78}
.o-l-board .lb-pan{background:var(--sf);border-radius:6px;overflow:hidden}
.o-l-board .lb-pt{display:flex;align-items:center;justify-content:space-between;gap:10px;height:34px;padding:0 10px 0 0;background:linear-gradient(90deg,color-mix(in srgb,var(--g) 14%,var(--el)),var(--el) 60%)}
.o-l-board .lb-pt b{font:700 15px/20px NS,serif;color:var(--tx);white-space:nowrap;display:flex;align-items:center;gap:9px}.o-l-board .lb-pt b:before{content:'';width:12px;height:34px;background:var(--g);clip-path:polygon(0 0,100% 0,45% 100%,0 100%)}
.o-l-board .lb-pt span{font-size:11.500px;color:var(--mu);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.o-l-board .lb-pt a{font:600 13px/18px WS,sans-serif;color:var(--g);white-space:nowrap}
.o-l-board .lb-ch,.o-l-board .lb-r{display:grid;grid-template-columns:20px 26px minmax(0,1fr) 44px 38px 46px;column-gap:8px;align-items:center;padding:0 10px}
.o-l-board .lb-ch{height:22px;border-bottom:1px solid var(--bd)}.o-l-board .lb-ch i{font:600 10.500px/22px WS,sans-serif;font-style:normal;color:var(--mu);white-space:nowrap}.o-l-board .lb-ch i:nth-child(1){text-align:center}.o-l-board .lb-ch i:nth-child(2){grid-column:2/4}.o-l-board .lb-ch i:nth-child(n+3){text-align:right}
.o-l-board .lb-r{height:44px;border-top:1px solid var(--bd);--c:var(--bl)}.o-l-board .lb-ch+.lb-r,.o-l-board .lb-pt+.lb-r,.o-l-board .lb-pt+.lb-d,.o-l-board .lb-pan>.lb-d:first-child{border-top:0}
.o-l-board .lb-r.m1,.o-l-board .lb-d.m1,.o-l-board .lb-c.m1{--c:var(--m1)}.o-l-board .lb-r.m2,.o-l-board .lb-d.m2,.o-l-board .lb-c.m2{--c:var(--m2)}.o-l-board .lb-r.m3,.o-l-board .lb-d.m3,.o-l-board .lb-c.m3{--c:var(--m3)}
.o-l-board .lb-r.m1,.o-l-board .lb-r.m2,.o-l-board .lb-r.m3,.o-l-board .lb-d.m1,.o-l-board .lb-d.m2,.o-l-board .lb-d.m3{background:linear-gradient(90deg,color-mix(in srgb,var(--c) 22%,transparent),color-mix(in srgb,var(--c) 4%,transparent) 70%);box-shadow:inset 3px 0 0 var(--c)}
.o-l-board .lb-rk{width:20px;text-align:center;font:600 14px/20px NS,serif;color:var(--mu);flex:none}
.o-l-board .lb-rk.md{height:20px;border-radius:50%;color:#1a1408;font-weight:700;font-size:12px;background:radial-gradient(circle at 35% 30%,color-mix(in srgb,var(--c) 55%,#fff),var(--c) 70%);box-shadow:0 0 8px color-mix(in srgb,var(--c) 55%,transparent)}
.o-l-board .lb-nm{min-width:0;flex:1}.o-l-board .lb-nm>b{display:block;font:600 14px/18px WS,sans-serif;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.o-l-board .lb-nm>em{display:block;font-style:normal;font-size:11.500px;line-height:14px;color:var(--mu);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.o-l-board .lb-bar{display:block;height:6px;border-radius:3px;background:var(--el);margin-top:4px}.o-l-board .lb-bar i{display:flex;height:100%;border-radius:3px;overflow:hidden;background:linear-gradient(90deg,color-mix(in srgb,var(--c) 55%,transparent),var(--c));box-shadow:0 0 9px color-mix(in srgb,var(--c) 75%,transparent)}
.o-l-board .lb-bar u{flex:1;text-decoration:none}.o-l-board .lb-d .lb-bar i{box-shadow:0 0 7px color-mix(in srgb,var(--c) 45%,transparent)}
.o-l-board .lb-pc{font:700 18px/22px NS,serif;text-align:right}.o-l-board .m1 .lb-pc,.o-l-board .m1 .lb-pc2 b{color:var(--g)}
.o-l-board .lb-wm{font:500 13px/18px WS,sans-serif;color:var(--t2);text-align:right;white-space:nowrap}
.o-l-board .lb-vs{font:600 12.500px/18px WS,sans-serif;color:var(--ok);text-align:right;white-space:nowrap;display:inline-flex;align-items:center;justify-content:flex-end;gap:4px}.o-l-board .lb-vs svg{fill:currentColor;flex:none}.o-l-board .lb-vs svg.dn{transform:rotate(180deg)}.o-l-board .lb-vs.neg{color:var(--r)}
.o-l-board .lb-un{display:flex;align-items:center;gap:6px;min-height:32px;padding:0 10px;border-top:1px solid var(--bd);background:color-mix(in srgb,var(--bg) 45%,var(--sf));font-size:12px;color:var(--t2);white-space:nowrap}.o-l-board .lb-un span{flex:1;color:var(--mu);font-weight:600;overflow:hidden;text-overflow:ellipsis}.o-l-board .lb-un b{font-weight:600;color:var(--tx)}
.o-l-board .lb-lg{padding:4px 10px 6px;border-top:1px solid var(--bd);font-size:10.500px;line-height:14px;color:var(--mu);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
/* did you know: the lower third */
.o-l-board .lb-dyk{display:flex;gap:8px;overflow:hidden;margin-right:-16px}
.o-l-board .lb-l3{flex:none;width:321px;height:52px;display:flex;align-items:center;border-radius:6px;overflow:hidden;background:linear-gradient(90deg,var(--el),var(--sf));position:relative}
.o-l-board .lb-l3>b{flex:none;min-width:74px;height:100%;padding:0 22px 0 12px;display:flex;align-items:center;justify-content:center;font:700 26px/1 NS,serif;color:var(--on);background:linear-gradient(100deg,var(--g),color-mix(in srgb,var(--g) 72%,#fff));clip-path:polygon(0 0,100% 0,calc(100% - 14px) 100%,0 100%)}
.o-l-board .lb-l3>div{flex:1;min-width:0;padding:0 34px 0 6px}.o-l-board .lb-l3 em{display:block;font:700 11px/14px WS,sans-serif;font-style:normal;color:var(--g)}.o-l-board .lb-l3 span{display:block;font:500 13px/16px WS,sans-serif;color:var(--tx);overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
.o-l-board .lb-l3>i{position:absolute;right:8px;top:6px;font:600 10.500px/14px WS,sans-serif;font-style:normal;color:var(--mu)}
.o-l-board .lb-l3.nx{width:60px}.o-l-board .lb-l3.nx>b{min-width:60px;opacity:.75}
/* the dot plot */
.o-l-board .lb-plot svg{display:block;margin:6px 12px 0}.o-l-board .lb-plot line{stroke:var(--bd2);stroke-width:1;stroke-dasharray:2 3;opacity:.7}.o-l-board .lb-plot text{font:500 10px WS,sans-serif;fill:var(--mu)}
.o-l-board .lb-plot g circle{fill:var(--el);stroke-width:2}.o-l-board .lb-plot g text{font:700 10.500px WS,sans-serif;fill:var(--tx)}
.o-l-board .lb-plot g.pos circle{stroke:var(--ok);filter:drop-shadow(0 0 4px color-mix(in srgb,var(--ok) 60%,transparent))}.o-l-board .lb-plot g.neg circle{stroke:var(--r);filter:drop-shadow(0 0 4px color-mix(in srgb,var(--r) 60%,transparent))}
.o-l-board .lb-plot g.ld circle{fill:var(--g);stroke:var(--g);filter:drop-shadow(0 0 7px color-mix(in srgb,var(--g) 80%,transparent))}.o-l-board .lb-plot g.ld text{fill:var(--on)}
.o-l-board .lb-plot g.nr circle{stroke:var(--mu);stroke-dasharray:3 3}.o-l-board .lb-plot g.nr text{fill:var(--mu)}
.o-l-board .lb-key{display:flex;gap:10px;padding:2px 12px 9px;font-size:10.500px;line-height:14px;color:var(--mu);white-space:nowrap}.o-l-board .lb-key span{display:flex;align-items:center;gap:4px}
.o-l-board .lb-key i{width:8px;height:8px;border-radius:50%;border:2px solid var(--ok);box-sizing:border-box}.o-l-board .lb-key i.neg{border-color:var(--r)}.o-l-board .lb-key i.ld{background:var(--g);border-color:var(--g)}.o-l-board .lb-key i.nr{border:1.500px dashed var(--mu)}
/* deck rows */
.o-l-board .lb-d{display:flex;align-items:center;gap:8px;height:48px;padding:0 10px;border-top:1px solid var(--bd);--c:var(--bl)}
.o-l-board .lb-d .lb-bar{height:5px;margin-top:3px}.o-l-board .lb-d .lb-nm>b{line-height:17px}
.o-l-board .lb-pc2{flex:none;text-align:right;min-width:48px}.o-l-board .lb-pc2 b{display:block;font:700 18px/21px NS,serif}.o-l-board .lb-pc2 small{display:block;font-size:11.500px;line-height:14px;color:var(--mu);white-space:nowrap}
.o-l-board .lb-d.lb-unr{opacity:.62}.o-l-board .lb-d.lb-unr .lb-bar i{box-shadow:none}
.o-l-board .lb-sub{font-size:12.500px;line-height:16px;color:var(--mu)}
/* commander cards */
.o-l-board .lb-cc{display:flex;gap:8px;padding:7px 8px}.o-l-board .lb-c{flex:1;min-width:0;height:62px;position:relative;border-radius:5px;overflow:hidden;box-shadow:inset 0 0 0 1.500px var(--c)}
.o-l-board .lb-c .ar{position:absolute;inset:0;width:100%!important;height:100%!important;border-radius:0}.o-l-board .lb-c .ar .cd{width:125%}
.o-l-board .lb-c:after{content:'';position:absolute;inset:0;border-radius:5px;box-shadow:inset 0 0 0 1.500px var(--c);pointer-events:none}
.o-l-board .lb-c .lb-rk{position:absolute;left:5px;top:5px;z-index:2}
.o-l-board .lb-c>div{position:absolute;inset:auto 0 0;padding:14px 6px 4px;background:linear-gradient(180deg,transparent,rgba(6,8,12,.92) 55%);z-index:1}.o-l-board .lb-c>div b{display:block;font:700 17px/18px NS,serif;color:#fff;text-align:right;margin-top:-16px}.o-l-board .lb-c.m1>div b{color:var(--g)}.o-l-board .lb-c>div span{display:block;font:500 10.500px/13px WS,sans-serif;color:#e6e9f0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
/* tiles */
.o-l-board .lb-tl{display:flex;gap:8px}.o-l-board .lb-tl>div{flex:1;min-width:0;height:52px;display:flex;align-items:center;gap:9px;padding:0 8px 0 11px;border-radius:6px;background:linear-gradient(120deg,color-mix(in srgb,var(--g) 26%,var(--sf)),var(--sf) 75%);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--g) 40%,transparent)}
.o-l-board .lb-tl>.t2{background:linear-gradient(120deg,color-mix(in srgb,var(--bl) 26%,var(--sf)),var(--sf) 75%);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--bl) 40%,transparent)}
.o-l-board .lb-tl svg{flex:none;fill:var(--g)}.o-l-board .lb-tl .t2 svg{fill:var(--bl)}.o-l-board .lb-tl>div>div{flex:1;min-width:0}.o-l-board .lb-tl b{display:block;font:700 14px/18px NS,serif;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.o-l-board .lb-tl span{display:block;font-size:11.500px;line-height:14px;color:var(--mu);white-space:nowrap}.o-l-board .lb-tl em{font-style:normal;font-size:20px;color:var(--mu)}
/* the profile card */
.o-l-board .lb-pro{display:flex;align-items:center;gap:12px;padding:12px 16px 12px 12px;border-radius:6px;position:relative;overflow:hidden;background:linear-gradient(115deg,color-mix(in srgb,var(--g) 30%,var(--sf)) 0%,var(--sf) 62%);box-shadow:inset 0 0 0 1px var(--gc),inset 0 3px 0 var(--g)}
.o-l-board .lb-pro:after{content:'';position:absolute;inset:0 0 0 70%;background:repeating-linear-gradient(115deg,transparent 0 9px,color-mix(in srgb,var(--g) 7%,transparent) 9px 18px)}
.o-l-board .lb-pro-l{flex:1;min-width:0;position:relative;z-index:1}.o-l-board .lb-pro .rg{z-index:1;filter:drop-shadow(0 0 8px color-mix(in srgb,var(--g) 55%,transparent))}.o-l-board .lb-pro .rg b{font-size:26px;line-height:30px;color:var(--g)}
.o-l-board .lb-who{display:flex;align-items:center;gap:10px}.o-l-board .lb-who .av{background:var(--g);color:var(--on)}.o-l-board .lb-who b{display:block;font:700 15px/19px NS,serif;color:var(--g)}.o-l-board .lb-who>div span{display:block;font-size:12px;line-height:15px;color:var(--t2)}
.o-l-board .lb-rec{display:flex;gap:18px;margin-top:10px}.o-l-board .lb-rec b{display:block;font:700 30px/32px NS,serif}.o-l-board .lb-rec span{display:block;font:600 11.500px/14px WS,sans-serif;color:var(--mu)}.o-l-board .lb-rec .w b{color:var(--ok)}.o-l-board .lb-rec .l b{color:var(--r)}.o-l-board .lb-rec .d b{color:var(--t2)}
.o-l-board .lb-wld{display:flex;gap:2px;height:6px;margin-top:8px;border-radius:3px;overflow:hidden}.o-l-board .lb-wld i{display:block}.o-l-board .lb-wld .w{background:var(--ok);box-shadow:0 0 8px var(--ok)}.o-l-board .lb-wld .l{background:var(--r)}.o-l-board .lb-wld .d{background:var(--mu)}
.o-l-board .lb-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:1px;background:var(--bd);border-radius:6px;overflow:hidden}
.o-l-board .lb-grid>div{background:var(--sf);padding:8px 10px 9px;min-height:62px;box-sizing:border-box;min-width:0}.o-l-board .lb-grid b{display:block;font:700 20px/24px NS,serif}.o-l-board .lb-grid b small{font:600 11px/1 WS,sans-serif;margin:0 4px 0 1px;color:var(--t2)}.o-l-board .lb-grid>div>span{display:block;white-space:nowrap;font-size:11px;line-height:14px;color:var(--mu)}
.o-l-board .lb-grid .lb-vs{font:700 20px/24px NS,serif;gap:6px}.o-l-board .lb-grid .lb-vs svg{width:11px;height:10px}
.o-l-board .lb-grid .lb-bar{height:4px;margin-top:5px}.o-l-board .lb-bar.ok{--c:var(--ok)}.o-l-board .lb-bar.bad{--c:var(--r)}
.o-l-board .lb-how{padding:8px 10px 10px;display:flex;flex-direction:column;gap:7px;--c:var(--g)}.o-l-board .lb-how>div{display:flex;align-items:center;gap:10px}.o-l-board .lb-how>div>span:first-child{width:132px;flex:none;font-size:13px;line-height:17px;color:var(--t2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.o-l-board .lb-how .lb-bar{flex:1;height:9px;border-radius:5px;margin:0}.o-l-board .lb-how .lb-bar i{border-radius:5px}.o-l-board .lb-how b{width:14px;text-align:right;font:700 15px/17px NS,serif}
.o-l-board .lb-car{display:grid;grid-template-columns:1fr 1fr 1fr 1.28fr;gap:1px;background:var(--bd);border-radius:6px;overflow:hidden}.o-l-board .lb-car>div{background:var(--sf);padding:7px 6px 7px 8px;min-width:0}.o-l-board .lb-car b{display:block;font:700 16px/20px NS,serif;white-space:nowrap}.o-l-board .lb-car b small{font:600 10.500px/1 WS,sans-serif;margin:0 3px 0 1px;color:var(--t2)}.o-l-board .lb-car span{display:block;font-size:10.500px;line-height:14px;color:var(--mu);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.o-l-board .lb-car i{display:block;font-style:normal;font-size:10.500px;line-height:13px;color:var(--t2)}
/* someone new */
.o-l-board .lb-gh{display:flex;align-items:center;gap:8px;height:36px;padding:0 10px;border-top:1px dashed var(--bd2);opacity:.55}.o-l-board .lb-gh i{width:26px;height:26px;border-radius:50%;border:1.500px dashed var(--mu);box-sizing:border-box}.o-l-board .lb-gh u{width:96px;height:8px;border-radius:4px;background:var(--el)}
.o-l-board .lb-say{margin:0;padding:8px 10px 10px;border-top:1px solid var(--bd);font-size:13px;line-height:18px;color:var(--t2)}
.o-l-board .lb-d.un2{height:60px}.o-l-board .lb-seg{display:flex;gap:3px;margin-top:5px}.o-l-board .lb-seg i{flex:1;height:5px;border-radius:3px;background:var(--el)}.o-l-board .lb-seg i.on{background:var(--g);box-shadow:0 0 7px color-mix(in srgb,var(--g) 60%,transparent)}
.o-l-board .lb-soon{padding:8px 10px 9px;border-top:1px solid var(--bd)}.o-l-board .lb-pt+.lb-soon{border-top:0}.o-l-board .lb-soon b{display:block;font:600 14px/18px WS,sans-serif}.o-l-board .lb-soon span{display:block;font-size:12.500px;line-height:16px;color:var(--mu)}
`,
  cases: { landing, more, drill, empty, long, es: landing },
}];

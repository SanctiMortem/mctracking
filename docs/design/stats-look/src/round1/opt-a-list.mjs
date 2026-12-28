/**
 * Stats, arrangement "one list, three lenses": the page IS the standings. Under the title and the pod, one quiet line of
 * headline numbers; then segmented tabs (Players · Decks · Commanders) that switch ONE ranked list which fills the screen.
 * The long list is the same list scrolled (the tabs stay at the top). After the list: three highlights as a calm block with a
 * link to all 14, then Leaderboards and Matchup as two plain rows. The drill-down is the same idea one level in: the record
 * first, then the lists.
 */
import { art, avatar, DECK, DECKS, group, HIGHLIGHTS, mana, MORE_DECKS, NEWBIE, PLAYERS, podTitle, ring, row, sectionHead, tabs } from './kit.mjs';

const T = {
  en: {
    pod: 'Thursday Pod', lenses: ['Players', 'Decks', 'Commanders'],
    head: [[HIGHLIGHTS.total_matches, 'matches'], [HIGHLIGHTS.play_time, 'played'], [HIGHLIGHTS.avg_turn, 'average turn']],
    by: 'Ranked by win %', all: (n) => `All ${n}`,
    rec: (w, m) => `${w} ${w === 1 ? 'win' : 'wins'} in ${m} matches`,
    unP: 'Unranked · fewer than 3 matches', unD: 'Unranked · fewer than 5 matches',
    hi: 'Highlights',
    facts: [['Biggest hit', 'damage in one blow'], ['Most life gained', ''], ['Longest match', 'From first turn to last']],
    boards: ['Leaderboards', '17 boards'], matchup: ['Matchup', 'Two players, head to head'],
  },
  es: {
    pod: 'Thursday Pod', lenses: ['Jugadores', 'Mazos', 'Comandantes'],
    head: [[HIGHLIGHTS.total_matches, 'partidas'], [HIGHLIGHTS.play_time, 'de juego'], [HIGHLIGHTS.avg_turn, 'turno promedio']],
    by: 'Por % de victorias', all: (n) => `Ver los ${n}`,
    rec: (w, m) => `${w} ${w === 1 ? 'victoria' : 'victorias'} en ${m} partidas`,
    unP: 'Sin clasificar · menos de 3 partidas', unD: 'Sin clasificar · menos de 5 partidas',
    hi: 'Destacados',
    facts: [['Golpe más fuerte', 'daño de un solo golpe'], ['Más vida ganada', ''], ['Partida más larga', 'Del primer turno al último']],
    boards: ['Clasificaciones', '17 tablas'], matchup: ['Duelo', 'Dos jugadores, frente a frente'],
  },
};

/** The headline numbers, the app's number style: 20px serif over a small muted label, three across on one line. */
const headline = (items) => `<div class="sl-hl">${items.map(([n, l]) => `<span><b>${n}</b>${l}</span>`).join('')}</div>`;
const label = (left, right = '') => `<div class="sl-lbl"><span>${left}</span>${right ? `<span>${right}</span>` : ''}</div>`;
const lead = (rank, pic) => `<span class="sl-ld"><span class="sl-rk">${rank}</span>${pic}</span>`;
const chev = '<span class="sl-ch">›</span>';

const rankedP = PLAYERS.filter((p) => !p.unranked);
const unrankedP = PLAYERS.filter((p) => p.unranked);
const byPct = (a, b) => b.pct - a.pct || b.m - a.m;
const rankedD = DECKS.filter((d) => !d.unranked).sort(byPct);
const unrankedD = DECKS.filter((d) => d.unranked);

const playerRow = (t) => (p, i) => row(lead(p.unranked ? '' : i + 1, avatar(p.name)), p.name, t.rec(p.w, p.m), `${p.pct}%`, p.unranked ? 'sl-un' : i === 0 ? 'top' : '');
const deckRow = (t, from = 0) => (d, i) => row(lead(d.unranked ? '' : from + i + 1, art(d.art)), d.name, `${mana(d.colors, 8)} ${d.owner} · ${d.w} of ${d.m} won`, `${d.pct}%`, d.unranked ? 'sl-un' : from + i === 0 ? 'top' : '');

const links = (t) => group(
  row('', t.boards[0], t.boards[1], chev, 'sl-lk') +
  row('', t.matchup[0], t.matchup[1], chev, 'sl-lk'),
);
const highlights = (t) => {
  const h = HIGHLIGHTS, f = t.facts;
  return `${sectionHead(t.hi, t.all(14))}
${group(
    row('', f[0][0], `${h.biggest_hit[0]} · ${f[0][1]}`, h.biggest_hit[1], 'sl-fx') +
    row('', f[1][0], h.most_healed[0], h.most_healed[1], 'sl-fx') +
    row('', f[2][0], f[2][1], h.longest_match, 'sl-fx'),
  )}`;
};
const TOP = 5;

/** The page as it opens: the numbers, the lenses, the top five (the link opens the whole list in place), then the highlights. */
const landing = (lang) => {
  const t = T[lang];
  return {
    title: `Stats ${podTitle(t.pod)}`,
    body: `${headline(t.head)}
${tabs(t.lenses, 0)}
${sectionHead(t.by, t.all(PLAYERS.length))}
${group(rankedP.slice(0, TOP).map(playerRow(t)).join(''))}
${highlights(t)}
${links(t)}`,
  };
};

/** Scrolled: the lenses stay at the top; the end of the top five, the highlights, the two rows. */
const more = () => {
  const t = T.en;
  return {
    title: `Stats ${podTitle(t.pod)}`,
    body: `${tabs(t.lenses, 0)}
${group(rankedP.slice(2, TOP).map((p, i) => playerRow(t)(p, i + 2)).join(''))}
${highlights(t)}
${links(t)}`,
  };
};

const drill = () => {
  const d = DECK, pic = (name) => art(DECKS.find((x) => x.name === name)?.art ?? 'atarka'), own = (name) => DECKS.find((x) => x.name === name)?.owner ?? '';
  const hue = { blue: 'U', black: 'B', red: 'R', white: 'W', green: 'G' };
  return {
    back: true,
    title: d.name,
    body: `<div class="sl-meta">${art('atarka')}<div><b>${d.cmd}</b><span>${mana(d.colors)} ${d.owner}’s deck</span></div></div>
<div class="hero sl-rec">${ring(d.pct, 84, 'win %')}<div>
  <div class="sl-big"><b class="num">${d.w}</b> wins in <b class="num">${d.m}</b> matches</div>
  <div>1st of ${rankedD.length} ranked decks</div>
  <div class="cap">${d.wins.map(([w, n]) => `${n} by ${w.toLowerCase()}`).join('<br>')}</div>
</div></div>
${sectionHead('Best against', 'won–lost')}
${group(d.best.map(([n, r]) => row(pic(n), n, own(n), r)).join(''))}
${sectionHead('Worst against', 'won–lost')}
${group(d.worst.map(([n, r]) => row(pic(n), n, own(n), r)).join(''))}
${sectionHead('Against colours', 'win %')}
${group(d.colours.map(([c, p, m]) => row(`<span class="sl-dot">${mana(hue[c.split(' ')[1]], 14)}</span>`, c[0].toUpperCase() + c.slice(1), `${m} matches`, `${p}%`)).join(''))}`,
  };
};

/** Someone new, no pod: nothing is ranked, so no lenses and no ranking: the record, the one deck, one sentence. */
const empty = () => {
  const n = NEWBIE;
  return {
    title: 'Stats',
    body: `${headline([[n.m, 'matches'], [n.w, 'win'], [`${n.pct}%`, 'win %']])}
${sectionHead('Your deck')}
${group(row(art(n.deck[3]), n.deck[0], `Ranked at ${n.need.deck} matches: ${n.need.deck - n.deck[1]} to go`, `${n.deck[1]} of ${n.need.deck}<small>played</small>`, 'sl-un sl-wr'))}
<div class="sl-say">Standings, highlights and leaderboards appear here when you play in a pod. Players are ranked from ${n.need.player} matches against others, decks from ${n.need.deck}.</div>`,
  };
};

const long = () => {
  const t = T.en;
  return {
    title: `Stats ${podTitle(t.pod)}`,
    body: `${tabs(t.lenses, 1)}
${group(rankedD.slice(2).map(deckRow(t, 2)).join(''))}
${label(t.unD, `${unrankedD.length + MORE_DECKS} decks`)}
${group(unrankedD.map(deckRow(t)).join(''))}
<div class="sl-say">and ${MORE_DECKS} more</div>`,
  };
};

export default [{
  id: 's-list',
  name: 'One list, three lenses',
  idea: 'The Stats page is the standings: one line of numbers, then three tabs (Players, Decks, Commanders) that switch a single ranked list. It opens on the top five with a link to the whole list in place, so the highlights and the Leaderboards and Matchup rows sit just below; tap any row for its record.',
  reuses: 'The pod name by the title as on Home, the segmented tabs, the grouped list rows with avatars and commander art, section titles with a gold link, the win-rate ring and the hero card (only on a deck or player page).',
  cost: 'small: every part exists already and the page loads the same data; the work is removing the carousel and podium and keeping the tabs pinned while scrolling',
  css: `
.o-s-list .sl-hl{display:flex;gap:12px;padding:0 2px}
.o-s-list .sl-hl span{flex:1;min-width:0;display:flex;flex-direction:column;font-size:12px;line-height:16px;color:var(--mu);white-space:nowrap}
.o-s-list .sl-hl b{font:600 20px/24px NS,serif;color:var(--tx)}
.o-s-list .sl-lbl{display:flex;justify-content:space-between;gap:12px;padding:0 12px 0 2px;font-size:12px;line-height:16px;color:var(--mu);white-space:nowrap;margin-bottom:-4px}
.o-s-list .sl-ld{flex:none;display:inline-flex;align-items:center;gap:10px}
.o-s-list .sl-rk{width:12px;text-align:center;font:500 13px/18px WS,sans-serif;color:var(--mu)}
.o-s-list .rw2 .rt span.mna{display:inline-flex;margin-right:3px}
.o-s-list .rw2.sl-un .rr{color:var(--mu)}
.o-s-list .rw2.sl-wr .rt span{white-space:normal}
.o-s-list .rw2.sl-wr .rr{font-size:15px;line-height:20px}
.o-s-list .sl-ch{font:400 22px/24px WS,sans-serif;color:var(--mu)}
.o-s-list .sl-say{padding:0 2px;font-size:13px;line-height:19px;color:var(--t2)}
.o-s-list .sl-meta{display:flex;align-items:center;gap:12px;min-width:0}
.o-s-list .sl-meta>div{min-width:0}
.o-s-list .sl-meta b{display:block;font:500 15px/20px WS,sans-serif;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.o-s-list .sl-meta>div>span{display:block;font-size:13px;line-height:17px;color:var(--mu)}
.o-s-list .sl-rec{display:flex;align-items:center;gap:16px}
.o-s-list .sl-rec>div{min-width:0;display:flex;flex-direction:column;gap:4px;font-size:13px;line-height:18px;color:var(--t2)}
.o-s-list .sl-rec .sl-big{color:var(--mu)}
.o-s-list .sl-rec .sl-big b{color:var(--tx)}
.o-s-list.c-drill .shd a{color:var(--mu);font-size:12px;padding-right:12px}
.o-s-list .sl-dot{flex:none;width:50px;display:inline-flex;justify-content:center}
`,
  cases: { landing, more, drill, empty, long, es: landing },
}];

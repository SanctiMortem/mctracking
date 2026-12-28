/**
 * Stats, arrangement "where you stand": the page starts from the person holding the phone. One hero card says your place in
 * the pod (taken from the players ranking the page already loads), then the standings as a compact ladder where your row is
 * quietly marked, then your decks before the pod's best, three highlights with a link to the rest, and two rows out to
 * Leaderboards and Matchup. The viewer is Dani. For someone new one plain line stands where the hero would be.
 */
import { art, avatar, COMMANDERS, DECK, DECKS, group, HIGHLIGHTS, mana, MORE_DECKS, NEWBIE, PLAYERS, podTitle, ring, row, sectionHead, tabs } from './kit.mjs';

const ME = 'Dani';
const POD = 'Thursday Pod';
const ranked = PLAYERS.filter((p) => !p.unranked);
const unrankedPlayers = PLAYERS.filter((p) => p.unranked);
const me = ranked.find((p) => p.name === ME);
const myRank = ranked.indexOf(me) + 1;
const rankedDecks = DECKS.filter((d) => !d.unranked).sort((a, b) => b.pct - a.pct);
const myDecks = rankedDecks.filter((d) => d.owner === ME);
const allDecks = DECKS.length + MORE_DECKS;
const sign = (n) => (n > 0 ? `+${n.toFixed(1)}` : n < 0 ? `−${Math.abs(n).toFixed(1)}` : '0.0');

const W = {
  en: {
    ord: (n) => `${n}${['th', 'st', 'nd', 'rd'][n % 10 > 3 || (n > 10 && n < 14) ? 0 : n % 10]}`,
    you: 'You', of: (n) => `of ${n} ranked players`, often: 'most played:', rate: 'win rate',
    matches: 'matches', wins: 'wins', vs: 'wins vs expected',
    standings: 'Standings', by: 'by win rate', allPlayers: (n) => `All ${n} players`,
    m: (n) => `${n} matches`, yourDecks: 'Your decks', place: 'place in the pod',
  },
  es: {
    ord: (n) => `${n}.º`,
    you: 'Tú', of: (n) => `de ${n} jugadores clasificados`, often: 'más jugado:', rate: 'victorias',
    matches: 'partidas', wins: 'victorias', vs: 'victorias vs. lo esperado',
    standings: 'Clasificación', by: 'por % de victorias', allPlayers: (n) => `Los ${n} jugadores`,
    m: (n) => `${n} partidas`, yourDecks: 'Tus mazos', place: 'lugar en el pod',
  },
};

const youTag = (t) => ` <em class="yo">${t.you}</em>`;
const chev = '<i class="cv">›</i>';
const rk = (n) => `<span class="rk">${n}</span>`;
const stat = (n, label) => `<div><b>${n}</b><span class="cap">${label}</span></div>`;

/** The hero: your place in the pod, with the ring. */
const hero = (t) => `<div class="hero">
<div class="h-top"><div class="h-l"><div class="h-who">${avatar(ME, 28)}<span>${ME}</span></div>
<div class="h-pl"><b class="num">${t.ord(myRank)}</b><span>${t.of(ranked.length)}</span></div>
<div class="cap h-of">${t.often} ${me.often}</div></div>${ring(me.pct, 84, t.rate)}</div>
<div class="h-st">${stat(me.m, t.matches)}${stat(me.w, t.wins)}${stat(sign(me.vs), t.vs)}</div></div>`;

/** A compact ladder row (44 high): rank, avatar, name, matches, win %. */
const rung = (p, i, t) => row(`${rk(i + 1)}${avatar(p.name, 28)}`, `${p.name}${p.name === ME ? youTag(t) : ''}`, t.m(p.m), `${p.pct}%`, `${i === 0 ? 'top' : ''} ${p.name === ME ? 'mine' : ''}`);

const deckRow = (d, t, lead = '') => {
  const pos = rankedDecks.indexOf(d);
  return row(`${lead}${rk(pos + 1)}${art(d.art)}`, d.name, d.cmd, `${d.pct}%<small>${t.m(d.m)}</small>`);
};

const landing = (lang) => {
  const t = W[lang];
  return {
    title: `Stats ${podTitle(POD)}`,
    body: `${hero(t)}
${sectionHead(`${t.standings} <span class="by">${t.by}</span>`, t.allPlayers(PLAYERS.length))}
<div class="ld">${group(ranked.slice(0, 5).map((p, i) => rung(p, i, t)).join(''))}</div>
${sectionHead(`${t.yourDecks} <span class="by">${t.place}</span>`)}
${group(myDecks.map((d) => deckRow(d, t)).join(''))}`,
  };
};

const H = HIGHLIGHTS;

const more = () => {
  const t = W.en;
  return {
    title: `Stats ${podTitle(POD)}`,
    body: `${sectionHead(`The pod’s best <span class="by">${t.by}</span>`, `All ${allDecks} decks`)}
${tabs(['Decks', 'Commanders'], 0)}
${group(rankedDecks.slice(0, 3).map((d, i) => row(`${rk(i + 1)}${art(d.art)}`, `${d.name}${d.owner === ME ? youTag(t) : ''}`, `${mana(d.colors)} ${d.owner} · ${t.m(d.m)}`, `${d.pct}%`, `${i === 0 ? 'top' : ''} ${d.owner === ME ? 'mine' : ''}`)).join(''))}
${sectionHead('Highlights', 'All 14')}
${group(`${row('', 'Biggest hit', H.biggest_hit[0], H.biggest_hit[1])}${row('', 'Biggest life swing', H.biggest_swing[0], H.biggest_swing[1])}${row('', 'Longest match', '', H.longest_match)}`)}
<div class="go">${group(`${row('', 'Leaderboards', '17 boards across the pod', chev)}${row('', 'Matchup', 'Head to head', chev)}`)}</div>`,
  };
};

/** The drill-down: one deck, the record first, then lists. */
const drill = () => {
  const d = DECK;
  const mine = (name) => DECKS.find((x) => x.name === name)?.owner === ME;
  const vsRow = ([name, rec]) => { const o = DECKS.find((x) => x.name === name); return row(art(o.art, 36, 30), name, mine(name) ? 'Your deck' : o.owner, rec); };
  return {
    back: true,
    title: d.name,
    body: `<div class="yl">${art('atarka')}<div><b>${d.w} wins in ${d.m} matches · ${d.pct}%</b><span class="cap">${mana(d.colors)} ${d.cmd} · ${d.owner} · 1st in the pod</span></div></div>
${sectionHead('How it wins <span class="by">wins</span>')}
<div class="ld">${group(d.wins.map(([how, n]) => row('', how, '', n)).join(''))}</div>
${sectionHead('Best against <span class="by">wins–losses</span>')}
<div class="ld">${group(d.best.map(vsRow).join(''))}</div>
${sectionHead('Hardest against <span class="by">wins–losses</span>')}
<div class="ld">${group(d.worst.map(vsRow).join(''))}</div>
${sectionHead('By colour <span class="by">win rate</span>')}
<div class="ld">${group(d.colours.map(([c, pct, m]) => row('', c[0].toUpperCase() + c.slice(1), '', `<span class="mt">${m} matches</span>${pct}%`)).join(''))}</div>`,
  };
};

/** Someone new: one line of record, one of what starts when, one of what is still to come. */
const empty = () => {
  const n = NEWBIE;
  const left = n.need.deck - n.deck[1];
  return {
    title: 'Stats',
    body: `<div class="yl"><div><b>${n.m} matches played · ${n.w} win · ${n.pct}%</b><span class="say">Rankings start when you play in a pod: ${n.need.player} matches for a player, ${n.need.deck} for a deck.</span></div></div>
${sectionHead('Your decks')}
${group(row(art(n.deck[3]), n.deck[0], `${left} more matches to be ranked`, `${n.deck[2]}%`))}
<div class="say end">Still to come: your place among your friends, the pod’s best decks and the highlights. They appear here once you play in a pod.</div>`,
  };
};

/** The long list: all 9 players, one line for you, then the ladder, then Unranked apart). */
const long = () => {
  const t = W.en;
  const full = (p, i) => row(`${i === null ? rk('–') : rk(i + 1)}${avatar(p.name)}`, `${p.name}${p.name === ME ? youTag(t) : ''}`, t.m(p.m), `${p.pct}%<small>${sign(p.vs)} ${t.vs}</small>`, `${i === 0 ? 'top' : ''} ${p.name === ME ? 'mine' : ''} ${i === null ? 'nr' : ''}`);
  return {
    back: true,
    title: `Standings ${podTitle(POD)}`,
    body: `<div class="yl"><div><b>${t.ord(myRank)} ${t.of(ranked.length)} · ${me.pct}%</b></div></div>
${sectionHead(`Ranked <span class="by">${t.by}</span>`)}
${group(ranked.map(full).join(''))}
${sectionHead('Unranked <span class="by">fewer than 3 matches</span>')}
${group(unrankedPlayers.map((p) => full(p, null)).join(''))}`,
  };
};

void COMMANDERS;

export default [{
  id: 's-you',
  name: 'Where you stand',
  idea: 'The page opens on you: one card with your place in the pod, your win rate and your record, and under it the standings with your row quietly marked. Your own decks come before the pod’s best, then three highlights and the two ways out; the card is on this page only, and someone new reads one plain line in its place.',
  reuses: 'the hero card, the win-rate ring, grouped lists, section titles with a gold link, the segmented tabs (Decks / Commanders), avatars and art thumbnails; the pod is chosen by the title as on Home. No new data: your place is read from the players ranking already loaded.',
  cost: 'medium: every part exists, but the page must find the viewer in the ranking and needs a second, compact row height',
  css: `
/* the hero: who, place, ring; then three numbers */
.o-s-you .h-top{display:flex;align-items:center;gap:12px}
.o-s-you .h-l{flex:1;min-width:0}
.o-s-you .h-who{display:flex;align-items:center;gap:8px;font:500 15px/20px WS,sans-serif;color:var(--t2)}
.o-s-you .h-who span:last-child{min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.o-s-you .h-pl{display:flex;align-items:baseline;gap:8px;margin-top:8px}
.o-s-you .h-pl span{font-size:13px;line-height:18px;color:var(--t2);min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.o-s-you .h-of{margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.o-s-you .h-st{display:flex;gap:12px;margin-top:12px;padding-top:10px;border-top:1px solid var(--bd)}
.o-s-you .h-st div{flex:1 1 0;min-width:0}.o-s-you .h-st div:last-child{flex:2 1 0}
.o-s-you .h-st.eq div:last-child{flex:1 1 0}
.o-s-you .h-st b{display:block;font:600 20px/24px NS,serif}
.o-s-you .h-st .cap{display:block}
/* the ring is not the leader's: track colour, a plain arc */
.o-s-you .rg circle:nth-child(2){stroke:var(--tx)}
/* off the landing: one borderless line where the hero was */
.o-s-you .yl{display:flex;align-items:flex-start;gap:12px;min-height:44px}
.o-s-you .yl div{flex:1;min-width:0}
.o-s-you .yl b{display:block;font:600 17px/24px NS,serif}
.o-s-you .yl .cap{display:block;margin-top:2px}
.o-s-you .say{display:block;font-size:13px;line-height:19px;color:var(--t2);margin-top:4px}
.o-s-you .say.end{margin-top:8px;color:var(--mu)}
/* section title's quiet second half: what the number is */
.o-s-you .shd .by{font:400 12px/16px WS,sans-serif;color:var(--mu);margin-left:6px}
/* the ladder: compact rows */
.o-s-you .ld .rw2{min-height:48px;padding:4px 12px;box-sizing:border-box}
.o-s-you .grp .rw2{box-sizing:border-box}
.o-s-you .rk{flex:none;width:14px;text-align:center;font:600 13px/18px NS,serif;color:var(--mu)}
.o-s-you .rw2 .rk{margin-right:-2px}
.o-s-you .rw2 .mt{font:400 12px/16px WS,sans-serif;color:var(--mu);margin-right:12px;vertical-align:2px}
.o-s-you .rw2 .rr{min-width:44px}
.o-s-you .rw2 .rt span .mna{display:inline-flex;margin-right:3px}
/* your row: a short mark at the edge and the word, nothing boxed */
.o-s-you .rw2.mine{position:relative}
.o-s-you .rw2.mine::before{content:'';position:absolute;left:0;top:12px;bottom:12px;width:2px;border-radius:1px;background:var(--t2)}
.o-s-you .rw2.mine .rt b{font-weight:600}
.o-s-you .yo{font:400 12px/16px WS,sans-serif;color:var(--mu);margin-left:4px}
.o-s-you .rw2.nr .rr{color:var(--mu)}
/* rows that lead elsewhere */
.o-s-you .go .rw2{min-height:52px}
.o-s-you .cv{font:400 20px/24px WS,sans-serif;font-style:normal;color:var(--mu)}
.o-s-you .go{margin-top:4px}
`,
  cases: { landing, more, drill, empty, long, es: () => landing('es') },
}];

/**
 * Stats, arrangement "the pod, read like a page": the page opens with one serif sentence made only of numbers the app has,
 * then the top three players and the top three decks in the app's grouped list, each with an "All" link to the full list on
 * its own screen; Leaderboards and Matchup as two quiet links straight after; then the top commanders and the highlights as
 * a plain two-column list of small facts. One gold number on the page: the leading player's.
 */
import { art, avatar, COMMANDERS, DECK, DECKS, group, HIGHLIGHTS as H, mana, MORE_DECKS, NEWBIE, PLAYERS, podTitle, ring, row, sectionHead, tabs } from './kit.mjs';

const POD = 'Thursday Pod';
const ALL_DECKS = DECKS.length + MORE_DECKS;
const signed = (v, lang) => `${v < 0 ? '−' : '+'}${Math.abs(v).toFixed(1).replace('.', lang === 'es' ? ',' : '.')}`;

const W = {
  en: {
    lede: `<b>${H.total_matches} matches.</b> <b>${PLAYERS[0].name}</b> leads at <b>${PLAYERS[0].pct}%</b>, ahead of <b>${PLAYERS[1].name}</b> at <b>${PLAYERS[1].pct}%</b>.`,
    under: `${H.play_time} played · ${PLAYERS.length} players · ${ALL_DECKS} decks`,
    players: 'Players', decks: 'Decks', commanders: 'Commanders', all: (n) => `All ${n}`,
    pSub: (p) => `${signed(p.vs, 'en')} wins vs expected`, of: (w, m) => `${w} of ${m}`,
    cSub: (c) => `${c.m} matches`,
    boards: ['Leaderboards', '17 boards'], matchup: ['Matchup', 'Head-to-head'],
  },
  es: {
    lede: `<b>${H.total_matches} partidas.</b> <b>${PLAYERS[0].name}</b> va primera con <b>${PLAYERS[0].pct}%</b>, <b>${PLAYERS[1].name}</b> segundo con <b>${PLAYERS[1].pct}%</b>.`,
    under: `${H.play_time} de juego · ${PLAYERS.length} jugadores · ${ALL_DECKS} mazos`,
    players: 'Jugadores', decks: 'Mazos', commanders: 'Comandantes', all: (n) => `Los ${n}`,
    pSub: (p) => `${signed(p.vs, 'es')} victorias vs. lo esperado`, of: (w, m) => `${w} de ${m}`,
    cSub: (c) => `${c.m} partidas`,
    boards: ['Clasificaciones', '17 tablas'], matchup: ['Enfrentamiento', 'Cara a cara'],
  },
};

/** The number on the right: the win rate, and under it the wins out of the matches. */
const rate = (t, x) => `${x.pct}%<small>${t.of(x.w, x.m)}</small>`;
/** A section of the page: its title with the "All" link, then the app's grouped list. */
const section = (title, link, rows) => `<section class="pg-sec">${sectionHead(title, link)}${group(rows)}</section>`;
/** Gold is for one number on the page: the leading player's. */
const playersTop = (t) => section(t.players, t.all(PLAYERS.length), PLAYERS.slice(0, 3).map((p, i) => row(avatar(p.name), p.name, t.pSub(p), rate(t, p), i === 0 ? 'top' : '')).join(''));
const decksTop = (t) => section(t.decks, t.all(ALL_DECKS), DECKS.slice(0, 3).map((d) => row(art(d.art), d.name, `${mana(d.colors)} ${d.owner}`, rate(t, d))).join(''));
const commandersTop = (t) => section(t.commanders, t.all(COMMANDERS.length), COMMANDERS.slice(0, 3).map((c) => row(art(c.art), c.name, `${mana(c.colors)} ${t.cSub(c)}`, `${c.pct}%`)).join(''));

/** A small fact: the label above, the value below. */
const fact = (label, value, unit = '') => `<div><span class="cap">${label}</span><div class="pg-v"><b>${value}</b>${unit ? ` <i>${unit}</i>` : ''}</div></div>`;
const link = (title, sub) => `<div class="pg-go"><div><b>${title}</b><span>${sub}</span></div><em>›</em></div>`;
/** Leaderboards and Matchup: two quiet links side by side, straight after Players and Decks. */
const ways = (t) => `<div class="pg-two">${link(...t.boards)}${link(...t.matchup)}</div>`;

const landing = (lang) => {
  const t = W[lang];
  return {
    title: `Stats ${podTitle(POD)}`,
    body: `<div class="pg-top"><div class="pg-lede">${t.lede}</div><span class="cap">${t.under}</span></div>${playersTop(t)}${decksTop(t)}${ways(t)}${commandersTop(t)}`,
  };
};

const more = () => ({
  title: `Stats ${podTitle(POD)}`,
  body: `${ways(W.en)}${commandersTop(W.en)}
<section class="pg-sec">${sectionHead('Highlights', 'All 14')}<div class="pg-fx">
${fact('Most active', H.most_active[0], `${H.most_active[1]} matches`)}
${fact('Biggest hit', H.biggest_hit[0], `${H.biggest_hit[1]} damage`)}
${fact('Biggest swing', H.biggest_swing[0], `${H.biggest_swing[1]} life`)}
${fact('Most healed', H.most_healed[0], `${H.most_healed[1]} life`)}
${fact('Longest match', H.longest_match)}
${fact('Average turn', H.avg_turn)}
${fact('Wins by combo', H.combo_wins)}
${fact('Longest losing streak', H.loss_streak[0], `${H.loss_streak[1]} in a row`)}
</div></section>`,
});

const vsList = (label, list) => `<div><span class="cap">${label}</span>${list.map(([n, r]) => `<div class="pg-r"><span>${n}</span><b>${r}</b></div>`).join('')}</div>`;
const drill = () => ({
  back: true,
  title: DECK.name,
  body: `<div class="pg-by">${art('atarka')}<div><b>${DECK.cmd}</b><span>${mana(DECK.colors)} ${DECK.owner}’s deck</span></div></div>
<div class="hero pg-rec">${ring(DECK.pct, 84, 'win rate')}<div><div class="pg-lede"><b>${DECK.w} wins</b> in <b>${DECK.m} matches.</b></div><span class="cap">${DECK.wins.map(([how, n]) => `${n} by ${how.toLowerCase()}`).join(', ')}</span></div></div>
<section class="pg-sec">${sectionHead('Against other decks')}<div class="pg-vs">${vsList('Best against', DECK.best)}${vsList('Hardest against', DECK.worst)}</div></section>
<section class="pg-sec">${sectionHead('Against colours')}<div class="pg-fx pg-3">${DECK.colours.map(([c, p, m]) => fact(c[8].toUpperCase() + c.slice(9), `${p}%`, `${m} matches`)).join('')}</div></section>
<div class="pg-end">${link(DECK.owner, 'The deck’s owner')}${link('Matchup', 'This deck against another')}</div>`,
});

const empty = () => ({
  title: 'Stats',
  body: `<div class="pg-top"><div class="pg-lede"><b>${NEWBIE.m} matches.</b> <b>${NEWBIE.w} win</b> so far.</div></div>
<section class="pg-sec">${sectionHead('Players')}${group(row(avatar(NEWBIE.name), NEWBIE.name, '', rate(W.en, NEWBIE)))}</section>
<section class="pg-sec">${sectionHead('Decks')}${group(row(art(NEWBIE.deck[3]), NEWBIE.deck[0], '', rate(W.en, { pct: NEWBIE.deck[2], w: NEWBIE.w, m: NEWBIE.deck[1] })))}</section>
<section class="pg-sec">${sectionHead('Still to come')}<div class="pg-say pg-solo">Rankings start when you play in a pod: ${NEWBIE.need.player} matches for a player, ${NEWBIE.need.deck} for a deck.</div><div class="pg-say">Commanders, highlights and leaderboards fill in as you record matches.</div></section>`,
});

const n = (i) => `<i class="pg-n">${i}</i>`;
const deckRow = (d, i) => row(`${d.unranked ? n('') : n(i + 1)}${art(d.art)}`, d.name, `${mana(d.colors)} ${d.owner}`, rate(W.en, d), d.unranked ? 'pg-un' : i === 0 ? 'top' : '');
/** Ranked decks in the ranking's order: win %, then matches. */
const RANKED = DECKS.filter((d) => !d.unranked).sort((a, b) => b.pct - a.pct || b.m - a.m);
const long = () => ({
  back: true,
  title: `Rankings ${podTitle(POD)}`,
  body: `${tabs(['Players', 'Decks', 'Commanders'], 1)}
${group(RANKED.map(deckRow).join(''))}
<section class="pg-sec">${sectionHead('Unranked · fewer than 5 matches')}${group(DECKS.filter((d) => d.unranked).map(deckRow).join(''))}</section>
<div class="pg-say">and ${MORE_DECKS} more</div>`,
});

export default [{
  id: 's-page',
  name: 'Read like a page',
  idea: 'The page opens with one sentence that says who is ahead, then shows only the top three players, decks and commanders, each with an “All” link to the full list on its own screen. Leaderboards and Matchup are two quiet links straight after the decks, and the highlights are a plain two-column list of small facts, so the page reads top to bottom like a summary.',
  reuses: 'the pod chooser by the title, the section titles with their gold link, the grouped list and its rows with avatars, art thumbnails, mana dots and the serif number, the segmented tabs (on the “All” screen), the win-rate ring and the one hero card (on a deck’s page)',
  cost: 'medium: no new data and no new parts, but the page is re-laid from scratch and the full list becomes a new screen with three tabs',
  css: `
/* the opening sentence: serif, names and numbers in full text colour, the joining words quieter */
.o-s-page .pg-top{padding:2px 0 0}
.o-s-page .pg-lede{margin:0;font:400 21px/30px NS,serif;color:var(--t2);text-wrap:pretty}
.o-s-page .pg-lede b{font-weight:600;color:var(--tx)}
.o-s-page .pg-top .cap{display:block;margin-top:8px}
/* a section: title, then open rows with hairlines and no container */
.o-s-page .pg-sec{display:flex;flex-direction:column;gap:12px}
.o-s-page .rw2 .rt span .mna{display:inline-flex;margin-right:3px;vertical-align:1px}
/* small facts, two to a line: label above, value below */
.o-s-page .pg-fx{display:grid;grid-template-columns:1fr 1fr;column-gap:20px;border-top:1px solid var(--bd)}
.o-s-page .pg-fx.pg-3{grid-template-columns:1fr 1fr 1fr}
.o-s-page .pg-fx>div{min-width:0;padding:9px 0 9px;border-bottom:1px solid var(--bd)}
.o-s-page .pg-fx .pg-v{margin:2px 0 0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font:400 13px/22px WS,sans-serif;color:var(--mu)}
.o-s-page .pg-fx .pg-v b{font:600 16px/22px NS,serif;color:var(--tx)}
.o-s-page .pg-fx .pg-v i{font-style:normal}
.o-s-page .pg-fx.pg-3 .pg-v i{display:block;font-size:12px;line-height:16px}
/* the two quiet links: side by side on the Stats page, one under the other on a deck's page */
.o-s-page .pg-two{display:grid;grid-template-columns:1fr 1fr;column-gap:20px;padding:0 12px}
.o-s-page .pg-two .pg-go{border-bottom:0}
.o-s-page .pg-two .pg-go>div{display:block}
.o-s-page .pg-two .pg-go b,.o-s-page .pg-two .pg-go span{display:block}
.o-s-page .pg-end{margin-top:8px}
.o-s-page .pg-go{display:flex;align-items:center;gap:12px;min-height:56px;border-bottom:1px solid var(--bd)}
.o-s-page .pg-go:last-child{border-bottom:0}
.o-s-page .pg-go>div{flex:1;min-width:0;display:flex;align-items:baseline;gap:10px}
.o-s-page .pg-go b{font:600 16px/22px NS,serif;color:var(--tx)}
.o-s-page .pg-go span{font-size:13px;color:var(--mu);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.o-s-page .pg-go em{font-style:normal;font-size:20px;line-height:22px;color:var(--mu)}
/* one plain sentence */
.o-s-page .pg-say{margin:-2px 0 0;font-size:13px;line-height:18px;color:var(--mu)}
.o-s-page .pg-say.pg-solo{margin-top:-6px}
/* a deck's page */
.o-s-page .pg-by{display:flex;align-items:center;gap:12px}
.o-s-page .pg-by b{display:block;font:500 15px/20px WS,sans-serif}
.o-s-page .pg-by span{display:block;font-size:13px;line-height:18px;color:var(--mu)}
.o-s-page .pg-by .mna{display:inline-flex;margin-right:3px;vertical-align:1px}
.o-s-page .pg-rec{display:flex;align-items:center;gap:16px}
.o-s-page .pg-rec .pg-lede{font-size:20px;line-height:27px}
.o-s-page .pg-rec .cap{display:block;margin-top:6px}
.o-s-page .pg-vs{display:grid;grid-template-columns:1fr 1fr;column-gap:20px;border-top:1px solid var(--bd);padding-top:9px}
.o-s-page .pg-vs>div{min-width:0}
.o-s-page .pg-vs .pg-r{display:flex;align-items:center;gap:8px;margin:0;min-height:44px}
.o-s-page .pg-vs .pg-r span{flex:1;min-width:0;font-size:14px;line-height:20px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.o-s-page .pg-vs .pg-r b{font:600 15px/20px NS,serif;color:var(--t2)}
/* the full list */
.o-s-page .pg-n{flex:none;width:14px;text-align:center;font:600 13px/18px NS,serif;font-style:normal;color:var(--mu)}
.o-s-page .rw2.pg-un .rr{color:var(--mu)}
.o-s-page.c-long .pg-say{text-align:center}
`,
  cases: { landing, more, drill, empty, long, es: landing },
}];

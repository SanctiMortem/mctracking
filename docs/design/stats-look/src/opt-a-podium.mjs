/**
 * Stats, round two, "The podium, reborn": today's page (a podium, then the standings) turned into a show. A hero podium of
 * the top three on gold, silver and bronze blocks with the commander's art and the crown on first; one switch turns it into
 * Players / Decks / Commanders. Under it the ladder from 4th down, each row filled as far as its win rate. "Did you know"
 * facts sit between the sections (one banner, then a strip swiped by hand). Then the graphs (the race of win rates, wins vs
 * expected above and below a line) and two bold tiles for Leaderboards and Matchup. A deck opens like a trophy card.
 * Every number is one the app has (kit.mjs).
 */
import { art, avatar, DECK, DECKS, goldButton, HIGHLIGHTS as H, mana, MORE_DECKS, NEWBIE, PLAYERS, podTitle, ring, sectionHead, tabs } from './kit.mjs';

const POD = 'Thursday Pod';
const ALL_DECKS = DECKS.length + MORE_DECKS;
const RANKED_P = PLAYERS.filter((p) => !p.unranked);
const RANKED_D = DECKS.filter((d) => !d.unranked).sort((a, b) => b.pct - a.pct || b.m - a.m);
const signed = (v, lang = 'en') => `${v < 0 ? '−' : '+'}${Math.abs(v).toFixed(1).replace('.', lang === 'es' ? ',' : '.')}`;

const W = {
  en: {
    tabs: ['Decks', 'Players', 'Commanders'],
    head: [[H.total_matches, 'matches'], [H.play_time, 'played'], [PLAYERS.length, 'players'], [ALL_DECKS, 'decks']],
    won: (w, m) => `${w} of ${m} won`, of: (w, m) => `${w} of ${m}`,
    fact: [`${H.biggest_hit[1]}`, `<b>${H.biggest_hit[0]}</b> dealt it in a single hit. Nobody has hit harder.`], dyk: 'Did you know',
    ladder: 'The chase', all: (n) => `All ${n}`,
    sub: (p) => `${signed(p.vs)} wins vs expected`,
  },
  es: {
    tabs: ['Mazos', 'Jugadores', 'Comandantes'],
    head: [[H.total_matches, 'partidas'], [H.play_time, 'de juego'], [PLAYERS.length, 'jugadores'], [ALL_DECKS, 'mazos']],
    won: (w, m) => `${w} de ${m} ganadas`, of: (w, m) => `${w} de ${m}`,
    fact: [`${H.biggest_hit[1]}`, `<b>${H.biggest_hit[0]}</b> lo hizo de un solo golpe. Nadie ha pegado más fuerte.`], dyk: '¿Sabías que…?',
    ladder: 'La persecución', all: (n) => `Los ${n}`,
    sub: (p) => `${signed(p.vs, 'es')} victorias vs. lo esperado`,
  },
};

// ── small drawn icons ──
const CROWN = '<svg class="pd-crown" width="34" height="22" viewBox="0 0 34 22"><path d="M3 19 1 5l8.500 6L17 1l7.500 10L33 5l-2 14z" fill="var(--g)" stroke="var(--gc)" stroke-width="1"/><circle cx="17" cy="14" r="2" fill="var(--on)" opacity=".55"/></svg>';
const TROPHY = '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.800" stroke-linejoin="round" stroke-linecap="round"><path d="M7 4h10v5a5 5 0 0 1-10 0zM7 6H3.500c0 3 1.500 4.500 4 5M17 6h3.500c0 3-1.500 4.500-4 5M12 14v4M8 20h8"/></svg>';
const SWORDS = '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.800" stroke-linejoin="round" stroke-linecap="round"><path d="M4 3h3l10 11-2.500 2.500L4 6zM20 3h-3L7 14l2.500 2.500L20 6zM5 15l4 4M19 15l-4 4M4 20l2.500-2.500M20 20l-2.500-2.500"/></svg>';
const CHEV = '<em class="pd-go">›</em>';

/** The headline numbers: four in a row, the number in serif. */
const headline = (t) => `<div class="pd-head">${t.head.map(([n, l]) => `<div><b>${n}</b><span>${l}</span></div>`).join('')}</div>`;

/** One step of the podium. place 1, 2 or 3; who: avatar html or ''; */
const step = (place, { artKey, who = '', name, sub, pct, record }) => `<div class="pd-st pd-${place}">${place === 1 ? CROWN : ''}
<div class="pd-art">${art(artKey, place === 1 ? 104 : 86, place === 1 ? 80 : 62)}${who}<i class="pd-medal">${place}</i></div>
<b class="pd-name">${name}</b><span class="pd-sub">${sub}</span>
<div class="pd-block"><b>${pct}%</b><span>${record}</span></div></div>`;
/** The podium: second, first, third, as on a real one. */
const podium = (three) => `<div class="pd-pod"><div class="pd-glow"></div>${step(2, three[1])}${step(1, three[0])}${step(3, three[2])}</div>`;
const deckStep = (t) => (d) => ({ artKey: d.art, name: d.name, sub: `${mana(d.colors, 8)} ${d.owner}`, pct: d.pct, record: t.won(d.w, d.m) });

/** A "Did you know" banner between two sections: one big number, one sentence. */
const banner = (t) => `<div class="pd-ban"><b class="pd-big">${t.fact[0]}</b><div><span class="pd-eye">${t.dyk}</span><div class="pd-p">${t.fact[1]}</div></div></div>`;

/** A ladder row: the rank, who, the win rate, and the row itself filled as far as the win rate. */
const rung = (n, lead, name, sub, pct, record, cls = '') => `<div class="pd-rung ${cls}" style="--p:${pct}%"><i class="pd-n">${n}</i>${lead}<div class="pd-t"><b>${name}</b><span>${sub}</span></div><div class="pd-pct">${pct}%<small>${record}</small></div></div>`;
const playerRung = (t) => (p, i) => rung(p.unranked ? '–' : i + 1, avatar(p.name, 34), p.name, t.sub(p), p.pct, t.of(p.w, p.m), p.unranked ? 'pd-un' : `pd-r${i + 1}`);
const deckRung = (t) => (d, i) => rung(d.unranked ? '–' : i + 1, art(d.art, 44, 38), d.name, `${mana(d.colors, 8)} ${d.owner} · ${d.cmd}`, d.pct, t.of(d.w, d.m), d.unranked ? 'pd-un' : `pd-r${i + 1}`);

const landing = (lang) => {
  const t = W[lang];
  return {
    title: `Stats ${podTitle(POD)}`,
    body: `${headline(t)}${tabs(t.tabs, 0)}${podium(RANKED_D.slice(0, 3).map(deckStep(t)))}${banner(t)}
<section class="pd-sec">${sectionHead(t.ladder, t.all(ALL_DECKS))}<div class="pd-lad">${RANKED_D.map(deckRung(t)).slice(3).join('')}</div></section>`,
  };
};

// ── Further down: the facts strip, the graphs, the two tiles ──
const FACTS = [
  [H.life_lost[1], 'var(--r)', `life lost by <b>${H.life_lost[0]}</b>. More than anyone.`],
  [H.loss_streak[1], '#3a7bd5', `losses in a row for <b>${H.loss_streak[0]}</b>: the pod’s longest streak.`],
  [H.most_healed[1], 'var(--ok)', `life gained by <b>${H.most_healed[0]}</b>, the pod’s healer.`],
  [H.biggest_swing[1], 'var(--g)', `life in one swing, by <b>${H.biggest_swing[0]}</b>.`],
  [H.combo_wins, '#3a7bd5', 'matches ended by a combo.'],
];
const factCard = ([n, c, s]) => `<div class="pd-fc" style="--c:${c}"><b>${n}</b><div class="pd-p">${s}</div></div>`;
const strip = () => `<div class="pd-strip">${FACTS.map(factCard).join('')}</div>`;

const MAXPCT = 50;
/** The race: one bar for each of the top eight ranked decks, longest first, on a 0–50% scale. */
const race = () => `<div class="pd-card"><div class="pd-ct"><b>The race</b><span>decks’ win rate, scale 0–${MAXPCT}%</span></div>
${RANKED_D.slice(0, 8).map((p, i) => `<div class="pd-rc pd-r${i + 1}"><span>${p.name}</span><div><i style="width:${(p.pct / MAXPCT) * 100}%"></i></div><b>${p.pct}%</b></div>`).join('')}</div>`;
/** Wins vs expected: a column per player, above the line in green, below it in red. 13px a win. */
const PX = 10;
const versus = () => `<div class="pd-card"><div class="pd-ct"><b>Wins vs expected</b><span>green: more wins than expected</span></div>
<div class="pd-vs">${RANKED_P.map((p) => `<div class="${p.vs < 0 ? 'dn' : 'up'}"><div class="a">${p.vs >= 0 ? `<s>${signed(p.vs)}</s><i style="height:${Math.max(2, p.vs * PX)}px"></i>` : ''}</div><div class="b">${p.vs < 0 ? `<i style="height:${Math.max(2, -p.vs * PX)}px"></i><s>${signed(p.vs)}</s>` : ''}</div><span>${p.name}</span></div>`).join('')}</div></div>`;
/** The players, second: the top five as a row of medallions. */
const five = () => `<div class="pd-card pd-five">${RANKED_P.slice(0, 5).map((p, i) => `<div class="pd-r${i + 1}"><span class="pd-fa">${avatar(p.name, 30)}<i>${i + 1}</i></span><span>${p.name}</span><b>${p.pct}%</b></div>`).join('')}</div>`;
const tile = (cls, icon, title, sub) => `<div class="pd-tile ${cls}">${icon}<b>${title}</b><span>${sub}</span></div>`;
const tiles = () => `<div class="pd-tiles">${tile('pd-lb', TROPHY, 'Leaderboards', '17 boards to top')}${tile('pd-mu', SWORDS, 'Matchup', 'Head-to-head')}</div>`;

const more = () => ({
  title: `Stats ${podTitle(POD)}`,
  body: `<section class="pd-sec">${sectionHead('Did you know', 'All 14')}${strip()}</section>${race()}<section class="pd-sec">${sectionHead('Players', `All ${PLAYERS.length}`)}${five()}${versus()}</section>${tiles()}`,
});

// ── A deck, opened like a trophy card ──
const MANA_OF = { blue: '#3a7bd5', black: '#6b6b7e', red: '#d4380d', white: '#f5f0d0', green: '#2d7d2d' };
const MAXWIN = Math.max(...DECK.wins.map(([, n]) => n));
const split = (rec) => { const [w, l] = rec.split('–').map(Number); return `<i class="pd-split"><u style="flex:${w}"></u><u class="l" style="flex:${l}"></u></i>`; };
const vsList = (label, list, cls) => `<div class="${cls}"><span class="cap">${label}</span>${list.map(([n, r]) => `<div class="pd-vr"><span>${n}</span><b>${r}</b>${split(r)}</div>`).join('')}</div>`;
const drill = () => ({
  back: true,
  title: DECK.name,
  body: `<div class="pd-trophy"><div class="pd-glow"></div>
<div class="pd-tt"><div class="pd-art pd-1">${art('atarka', 116, 96)}<i class="pd-medal">1</i></div>
<div class="pd-tw"><span class="pd-chip">No. 1 of ${ALL_DECKS} decks</span><b>${DECK.cmd}</b><span class="pd-by">${mana(DECK.colors)} ${DECK.owner}’s deck</span></div></div>
<div class="pd-rec">${ring(DECK.pct, 84, 'win rate')}<div><div class="pd-recn"><b>${DECK.w}</b> wins <i>in</i> <b>${DECK.m}</b> matches</div>
<div class="pd-wl"><u style="flex:${DECK.w}"></u><u class="l" style="flex:${DECK.m - DECK.w}"></u></div></div></div></div>
<section class="pd-sec">${sectionHead('How it wins')}<div class="pd-card pd-how">${DECK.wins.map(([how, n]) => `<div class="pd-hw"><span>${how}</span><div><i style="width:${(n / MAXWIN) * 100}%"></i></div><b>${n}</b></div>`).join('')}</div></section>
<section class="pd-sec">${sectionHead('Against each colour')}<div class="pd-card pd-cols"><div class="pd-mid" style="bottom:${45 + DECK.pct}px"><span>its usual ${DECK.pct}%</span></div>
${DECK.colours.map(([c, p, m]) => { const k = c.replace('against ', ''); return `<div><i style="height:${p}px;background:${MANA_OF[k]}"><s>${p}%</s></i><b>vs ${k}</b><span>${m} matches</span></div>`; }).join('')}</div></section>
<section class="pd-sec">${sectionHead('Against other decks', 'Matchup')}<div class="pd-card pd-two">${vsList('Best against', DECK.best, 'g')}${vsList('Hardest against', DECK.worst, 'b')}</div></section>`,
});

// ── Someone new ──
const dots = (have, need) => `<i class="pd-dots">${Array.from({ length: need }, (_, i) => `<u class="${i < have ? 'on' : ''}"></u>`).join('')}</i>`;
const ghost = (n, h) => `<div class="pd-gs" style="height:${h}px"><b>${n}</b></div>`;
const empty = () => ({
  title: 'Stats',
  body: `<div class="pd-trophy pd-you"><div class="pd-glow"></div><div class="pd-rec">${ring(NEWBIE.pct, 84, 'win rate')}<div><div class="pd-recn"><b>${NEWBIE.w}</b> win <i>in</i> <b>${NEWBIE.m}</b> matches</div>
<div class="pd-wl"><u style="flex:${NEWBIE.w}"></u><u class="l" style="flex:${NEWBIE.m - NEWBIE.w}"></u></div><span class="cap">Your record so far</span></div></div></div>
<section class="pd-sec">${sectionHead('On the way to a ranking')}<div class="pd-card pd-way">
<div class="pd-wr">${art(NEWBIE.deck[3], 44, 38)}<div class="pd-t"><b>${NEWBIE.deck[0]}</b><span>${NEWBIE.deck[1]} of ${NEWBIE.need.deck} matches: ${NEWBIE.need.deck - NEWBIE.deck[1]} more to be ranked</span></div>${dots(NEWBIE.deck[1], NEWBIE.need.deck)}</div>
<div class="pd-wr">${avatar(NEWBIE.name, 38)}<div class="pd-t"><b>${NEWBIE.name}</b><span>${NEWBIE.m} of ${NEWBIE.need.player} matches: ready to be ranked in a pod</span></div>${dots(NEWBIE.m, NEWBIE.need.player)}</div></div></section>
<section class="pd-sec">${sectionHead('The podium')}<div class="pd-ghost"><div class="pd-gp">${ghost(2, 48)}${ghost(1, 68)}${ghost(3, 36)}</div>
<div class="pd-p">Your deck is ranked after ${NEWBIE.need.deck} matches: ${NEWBIE.need.deck - NEWBIE.deck[1]} to go. The best three decks of a pod stand here.</div>${goldButton('Start a pod')}</div></section>
<div class="pd-say">Still to come as you record matches: the Did you know facts, the graphs and the leaderboards.</div>`,
});

// ── A long list: the decks, all the way to 37 ──
const long = () => ({
  back: true,
  title: `Decks ${podTitle(POD)}`,
  body: `${tabs(W.en.tabs, 0)}<div class="pd-lad">${RANKED_D.map(deckRung(W.en)).join('')}</div>
<section class="pd-sec">${sectionHead('Unranked · fewer than 5 matches', `${DECKS.filter((d) => d.unranked).length + MORE_DECKS} decks`)}<div class="pd-lad">${DECKS.filter((d) => d.unranked).map(deckRung(W.en)).join('')}</div></section>
<div class="pd-say">and ${MORE_DECKS} more</div>`,
});

export default [{
  id: 'l-podium',
  name: 'The podium, reborn',
  idea: 'The page is about decks first. It opens on a big podium of the three best decks on gold, silver and bronze blocks, each with its commander’s art, its owner and its colours, the crown on the best deck; a switch turns the podium into Decks, Players or Commanders. Below it the chase of decks from 4th place down, each row filled as far as its win rate, with “Did you know” facts between the sections, then the race of the decks as a graph, then the players (the top five and their wins vs expected above and below a line) and two bold tiles for Leaderboards and Matchup. In motion the blocks would rise and the percentages count up once, on opening.',
  reuses: 'the pod chooser by the title, the segmented switch, section titles with their gold link, avatars, commander art, mana dots, the win-rate ring, the gold button; the podium, the filled rows, the fact cards, the two graphs and the tiles are new drawings made of plain boxes',
  cost: 'medium: no new data (every graph is drawn from the rankings and highlights already loaded), but the podium, the filled ladder rows, the fact strip and two charts are new parts, and a deck’s page is re-laid',
  css: `
.o-l-podium{--au1:#ffe27a;--au2:var(--g);--ag1:#eef2f8;--ag2:#8f9bb0;--cu1:#f0b483;--cu2:#a35f2e;--ink:#12151b}
.o-l-podium .tbs .on{background:var(--g);color:var(--on);font-weight:600}
.o-l-podium .pd-sec{display:flex;flex-direction:column;gap:12px}
.o-l-podium .shd{margin-top:-6px}
/* headline numbers */
.o-l-podium .pd-head{display:flex;background:var(--sf);border-radius:6px;padding:6px 0}
.o-l-podium .pd-head>div{flex:1;min-width:0;text-align:center;border-left:1px solid var(--bd)}
.o-l-podium .pd-head>div:first-child{border-left:0}
.o-l-podium .pd-head>div:nth-child(2){flex:1.5}
.o-l-podium .pd-head b{display:block;font:600 17px/22px NS,serif;white-space:nowrap}
.o-l-podium .pd-head span{display:block;font-size:11px;line-height:13px;color:var(--mu)}
/* the podium */
.o-l-podium .pd-pod{position:relative;display:flex;align-items:flex-end;gap:6px;padding:10px 8px 0;border-radius:8px;overflow:hidden;background:linear-gradient(180deg,color-mix(in srgb,var(--g) 9%,var(--sf)),var(--sf) 70%);border:1px solid color-mix(in srgb,var(--g) 30%,transparent)}
.o-l-podium .pd-glow{position:absolute;inset:-40px 0 auto;height:220px;background:radial-gradient(closest-side,color-mix(in srgb,var(--g) 34%,transparent),transparent);pointer-events:none}
.o-l-podium .pd-st{position:relative;flex:1;min-width:0;display:flex;flex-direction:column;align-items:center;text-align:center}
.o-l-podium .pd-st.pd-1{flex:1.18}
.o-l-podium .pd-crown{display:block;margin-bottom:3px;filter:drop-shadow(0 2px 6px color-mix(in srgb,var(--g) 60%,transparent))}
.o-l-podium .pd-art{position:relative;line-height:0;border-radius:8px;padding:2px;background:linear-gradient(160deg,var(--m1),var(--m2))}
.o-l-podium .pd-art .ar{border-radius:6px;display:block}
.o-l-podium .pd-1{--m1:var(--au1);--m2:var(--au2)}.o-l-podium .pd-2{--m1:var(--ag1);--m2:var(--ag2)}.o-l-podium .pd-3{--m1:var(--cu1);--m2:var(--cu2)}
.o-l-podium .pd-1 .pd-art{box-shadow:0 0 22px color-mix(in srgb,var(--g) 45%,transparent)}
.o-l-podium .pd-art .av{position:absolute;left:-7px;bottom:-7px;border:2px solid var(--sf);background:var(--el);color:var(--tx)}
.o-l-podium .pd-medal{position:absolute;right:-7px;top:-7px;width:22px;height:22px;border-radius:50%;background:linear-gradient(160deg,var(--m1),var(--m2));color:var(--ink);font:700 12px/22px NS,serif;font-style:normal;text-align:center;box-shadow:0 0 0 2px var(--sf)}
.o-l-podium .pd-name{display:block;max-width:100%;margin-top:9px;font:600 14px/17px WS,sans-serif;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;text-wrap:balance}
.o-l-podium .pd-sub .mna{margin-right:2px}
.o-l-podium .pd-sub{display:block;max-width:100%;font-size:11px;line-height:14px;color:var(--mu);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.o-l-podium .pd-block{align-self:stretch;margin-top:7px;border-radius:6px 6px 0 0;background:linear-gradient(180deg,var(--m1),var(--m2));color:var(--ink);display:flex;flex-direction:column;align-items:center;padding-top:7px;box-shadow:inset 0 2px 0 #ffffff66}
.o-l-podium .pd-block b{font:700 26px/30px NS,serif}
.o-l-podium .pd-block span{font:500 11px/14px WS,sans-serif;opacity:.8;white-space:nowrap}
.o-l-podium .pd-1 .pd-block{height:92px}.o-l-podium .pd-1 .pd-block b{font-size:36px;line-height:40px}
.o-l-podium .pd-2 .pd-block{height:68px}
.o-l-podium .pd-3 .pd-block{height:54px}.o-l-podium .pd-3 .pd-block b{font-size:22px;line-height:25px}.o-l-podium .pd-3 .pd-block{padding-top:5px}
/* did you know: a banner between sections */
.o-l-podium .pd-ban{display:flex;align-items:center;gap:12px;min-height:52px;padding:6px 12px;border-radius:6px;background:linear-gradient(100deg,color-mix(in srgb,#d4380d 30%,var(--sf)),var(--sf) 62%);border-left:3px solid #d4380d}
.o-l-podium .pd-big{font:700 30px/34px NS,serif;color:var(--tx)}
.o-l-podium .pd-ban>div{flex:1;min-width:0}
.o-l-podium .pd-eye{display:block;font:600 11px/14px WS,sans-serif;color:var(--g)}
.o-l-podium .pd-ban .pd-p{margin:0;font-size:12.5px;line-height:16px;color:var(--t2)}.o-l-podium .pd-ban .pd-p b{color:var(--tx);font-weight:600}
/* the ladder */
.o-l-podium .pd-lad{border-radius:6px;overflow:hidden;background:var(--sf)}
.o-l-podium .pd-rung{--c:#3a7bd5;position:relative;display:flex;align-items:center;gap:10px;min-height:54px;padding:6px 12px 6px 8px;border-top:1px solid var(--bd)}
.o-l-podium .pd-rung:first-child{border-top:0}
.o-l-podium .pd-rung::before{content:'';position:absolute;inset:0 auto 0 0;width:var(--p);background:linear-gradient(90deg,color-mix(in srgb,var(--c) 6%,transparent),color-mix(in srgb,var(--c) 30%,transparent));border-right:2px solid var(--c)}
.o-l-podium .pd-rung>*{position:relative}
.o-l-podium .pd-rung.pd-r1{--c:var(--g)}.o-l-podium .pd-rung.pd-r2{--c:#b9c3d4}.o-l-podium .pd-rung.pd-r3{--c:#d98f55}
.o-l-podium .pd-n{flex:none;width:20px;text-align:center;font:700 15px/20px NS,serif;font-style:normal;color:var(--t2)}
.o-l-podium .pd-r1 .pd-n,.o-l-podium .pd-r2 .pd-n,.o-l-podium .pd-r3 .pd-n{width:20px;height:20px;border-radius:50%;font-size:12px;color:var(--ink);background:linear-gradient(160deg,var(--m1),var(--m2))}
.o-l-podium .pd-r1{--m1:var(--au1);--m2:var(--au2)}.o-l-podium .pd-r2{--m1:var(--ag1);--m2:var(--ag2)}.o-l-podium .pd-r3{--m1:var(--cu1);--m2:var(--cu2)}
.o-l-podium .pd-t{flex:1;min-width:0}
.o-l-podium .pd-t b{display:block;font:500 15px/20px WS,sans-serif;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.o-l-podium .pd-t>span{display:block;font-size:12px;line-height:16px;color:var(--t2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.o-l-podium .pd-t .mna{margin-right:2px;vertical-align:0}
.o-l-podium .pd-pct{flex:none;text-align:right;font:600 20px/23px NS,serif}
.o-l-podium .pd-pct small{display:block;font:400 11px/14px WS,sans-serif;color:var(--mu)}
.o-l-podium .pd-r1 .pd-pct{color:var(--g)}
.o-l-podium .pd-rung.pd-un::before{background:repeating-linear-gradient(135deg,transparent 0 5px,color-mix(in srgb,var(--mu) 16%,transparent) 5px 7px);border-right:1px dashed var(--mu)}
.o-l-podium .pd-un .pd-pct,.o-l-podium .pd-un .pd-n{color:var(--mu)}.o-l-podium .pd-un .ar{opacity:.6}
.o-l-podium .pd-say{margin:0;text-align:center;font-size:13px;line-height:18px;color:var(--mu)}
/* did you know: the strip you swipe */
.o-l-podium .pd-strip{display:flex;gap:8px;margin-right:-16px;overflow:hidden}
.o-l-podium .pd-fc{flex:none;width:140px;height:88px;box-sizing:border-box;padding:6px 11px;border-radius:8px;background:linear-gradient(165deg,color-mix(in srgb,var(--c) 26%,var(--sf)),var(--sf) 75%);border-top:3px solid var(--c)}
.o-l-podium .pd-fc b{display:block;font:700 24px/26px NS,serif;color:var(--tx)}
.o-l-podium .pd-fc .pd-p{margin:3px 0 0;font-size:12px;line-height:15px;color:var(--t2)}.o-l-podium .pd-fc .pd-p b{display:inline;font:600 12px/15px WS,sans-serif}
/* graph cards */
.o-l-podium .pd-card{background:var(--sf);border-radius:6px;padding:10px 12px}
.o-l-podium .pd-ct{display:flex;align-items:baseline;justify-content:space-between;gap:8px;margin-bottom:6px}
.o-l-podium .pd-ct b{flex:none;font:600 15px/20px NS,serif;white-space:nowrap}.o-l-podium .pd-ct span{min-width:0;font-size:11px;line-height:14px;color:var(--mu);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.o-l-podium .pd-rc{--c1:#6fa5f0;--c2:#3a7bd5;display:flex;align-items:center;gap:8px;height:15px}
.o-l-podium .pd-rc span{flex:none;width:104px;font-size:12px;line-height:16px;color:var(--t2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.o-l-podium .pd-rc>div{flex:1;height:11px;border-radius:3px;background:var(--el)}
.o-l-podium .pd-rc i{display:block;height:100%;border-radius:3px;background:linear-gradient(90deg,var(--c2),var(--c1))}
.o-l-podium .pd-rc b{flex:none;width:34px;text-align:right;font:600 13px/16px NS,serif}
.o-l-podium .pd-rc.pd-r1{--c1:var(--au1);--c2:var(--au2)}.o-l-podium .pd-rc.pd-r2{--c1:var(--ag1);--c2:var(--ag2)}.o-l-podium .pd-rc.pd-r3{--c1:var(--cu1);--c2:var(--cu2)}
.o-l-podium .pd-rc.pd-r1 b{color:var(--g)}
.o-l-podium .pd-vs{display:flex;gap:4px}
.o-l-podium .pd-vs>div{flex:1;min-width:0;text-align:center}
.o-l-podium .pd-vs .a{height:50px;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;border-bottom:1px solid var(--t2)}
.o-l-podium .pd-vs .b{height:28px;display:flex;flex-direction:column;align-items:center}
.o-l-podium .pd-vs i{display:block;width:20px}
.o-l-podium .pd-vs .up i{background:linear-gradient(180deg,color-mix(in srgb,var(--ok) 100%,white),var(--ok));border-radius:3px 3px 0 0;background:var(--ok)}
.o-l-podium .pd-vs .dn i{background:var(--r);border-radius:0 0 3px 3px}
.o-l-podium .pd-vs s{text-decoration:none;font:600 11px/14px NS,serif}
.o-l-podium .pd-vs .up s{color:var(--ok)}.o-l-podium .pd-vs .dn s{color:var(--r)}
.o-l-podium .pd-vs span{display:block;font-size:10px;line-height:13px;color:var(--mu);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
/* the players, second */
.o-l-podium.c-more .shd{min-height:30px}
.o-l-podium.c-more .pd-sec{gap:8px}
.o-l-podium.c-more .pd-card{padding:8px 12px}
.o-l-podium .pd-five{display:flex;gap:4px}
.o-l-podium .pd-five>div{flex:1;min-width:0;text-align:center}
.o-l-podium .pd-fa{position:relative;display:inline-block;line-height:0}
.o-l-podium .pd-fa i{position:absolute;right:-6px;top:-3px;width:16px;height:16px;border-radius:50%;background:var(--el);color:var(--t2);font:700 10px/16px NS,serif;font-style:normal;text-align:center;box-shadow:0 0 0 2px var(--sf)}
.o-l-podium .pd-five .pd-r1 .pd-fa i,.o-l-podium .pd-five .pd-r2 .pd-fa i,.o-l-podium .pd-five .pd-r3 .pd-fa i{background:linear-gradient(160deg,var(--m1),var(--m2));color:var(--ink)}
.o-l-podium .pd-five>div>span:not(.pd-fa){display:block;margin-top:2px;font-size:12px;line-height:15px;color:var(--t2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.o-l-podium .pd-five b{display:block;font:600 15px/18px NS,serif}
.o-l-podium .pd-five .pd-r1 b{color:var(--g)}
/* the two tiles */
.o-l-podium .pd-tiles{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.o-l-podium .pd-tile{position:relative;min-height:60px;box-sizing:border-box;border-radius:8px;padding:10px 12px;color:var(--ink);overflow:hidden}
.o-l-podium .pd-tile svg{float:left;margin:7px 9px 0 0}
.o-l-podium .pd-tile b{display:block;font:700 15px/21px NS,serif;margin-top:2px}
.o-l-podium .pd-tile span{display:block;font:500 12px/15px WS,sans-serif;opacity:.8}
.o-l-podium .pd-lb{background:linear-gradient(140deg,var(--au1),var(--au2))}
.o-l-podium .pd-mu{background:linear-gradient(140deg,#7db0f5,#3a7bd5 55%,#d4380d 140%);color:#fff}
.o-l-podium .pd-go{position:absolute;right:10px;top:8px;font:400 22px/22px WS,sans-serif;font-style:normal;opacity:.7}
/* the trophy card */
.o-l-podium .pd-trophy{position:relative;overflow:hidden;border-radius:8px;padding:14px;border:1px solid color-mix(in srgb,var(--g) 55%,transparent);background:linear-gradient(180deg,color-mix(in srgb,var(--g) 12%,var(--sf)),var(--sf) 75%)}
.o-l-podium .pd-trophy>*:not(.pd-glow){position:relative}
.o-l-podium .pd-tt{display:flex;align-items:center;gap:16px}
.o-l-podium .pd-tw{flex:1;min-width:0}
.o-l-podium .pd-tw>b{display:block;margin-top:7px;font:600 17px/22px NS,serif;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.o-l-podium .pd-by{display:block;margin-top:2px;font-size:13px;line-height:18px;color:var(--t2)}
.o-l-podium .pd-chip{display:inline-block;padding:2px 9px;border-radius:10px;background:linear-gradient(140deg,var(--au1),var(--au2));color:var(--ink);font:600 12px/17px WS,sans-serif;white-space:nowrap}
.o-l-podium .pd-rec{display:flex;align-items:center;gap:16px;margin-top:14px}
.o-l-podium .pd-you .pd-rec{margin-top:0}
.o-l-podium .pd-rec>div{flex:1;min-width:0}
.o-l-podium .pd-rec .rg b{color:var(--g)}
.o-l-podium .pd-recn{font:400 14px/30px WS,sans-serif;color:var(--t2);white-space:nowrap}
.o-l-podium .pd-recn b{font:700 28px/30px NS,serif;color:var(--tx)}.o-l-podium .pd-recn i{font-style:normal}
.o-l-podium .pd-wl{display:flex;gap:2px;height:8px;margin:6px 0 5px}
.o-l-podium .pd-wl u,.o-l-podium .pd-split u{display:block;border-radius:2px;background:var(--ok)}
.o-l-podium .pd-wl u.l,.o-l-podium .pd-split u.l{background:var(--r);opacity:.75}
/* how it wins */
.o-l-podium .pd-hw{display:flex;align-items:center;gap:10px;height:26px}
.o-l-podium .pd-hw span{flex:none;width:128px;font-size:13px;line-height:18px;color:var(--t2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.o-l-podium .pd-hw>div{flex:1;height:14px;border-radius:3px;background:var(--el)}
.o-l-podium .pd-hw i{display:block;height:100%;border-radius:3px;background:linear-gradient(90deg,var(--au2),var(--au1))}
.o-l-podium .pd-hw b{flex:none;width:16px;text-align:right;font:600 16px/20px NS,serif}
/* against each colour */
.o-l-podium .pd-cols{position:relative;display:flex;align-items:flex-end;justify-content:space-around;gap:12px;height:148px;box-sizing:border-box;padding-bottom:10px}
.o-l-podium .pd-cols>div:not(.pd-mid){flex:1;display:flex;flex-direction:column;align-items:center}
.o-l-podium .pd-cols s{display:block;text-align:center;text-decoration:none;font:700 18px/26px NS,serif;color:#fff;text-shadow:0 1px 2px #0008}
.o-l-podium .pd-cols i{display:block;width:54px;border-radius:4px 4px 0 0;margin-top:2px;box-shadow:inset 0 2px 0 #ffffff40}
.o-l-podium .pd-cols b{display:block;align-self:stretch;text-align:center;border-top:1px solid var(--bd2);padding-top:4px;font:500 13px/16px WS,sans-serif}
.o-l-podium .pd-cols span{font-size:11px;line-height:14px;color:var(--mu)}
.o-l-podium .pd-mid{position:absolute;left:12px;right:12px;border-top:1px dashed var(--g);height:0}
.o-l-podium .pd-mid span{position:absolute;right:0;top:-15px;font-size:10.5px;line-height:13px;color:var(--g)}
/* against other decks */
.o-l-podium .pd-two{display:grid;grid-template-columns:1fr 1fr;column-gap:18px}
.o-l-podium .pd-two>div{min-width:0}
.o-l-podium .pd-vr{display:flex;flex-wrap:wrap;align-items:baseline;column-gap:8px;padding:5px 0 6px}
.o-l-podium .pd-vr span{flex:1;min-width:0;font-size:13.5px;line-height:18px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.o-l-podium .pd-vr b{font:600 14px/18px NS,serif}
.o-l-podium .pd-split{flex:none;width:100%;display:flex;gap:2px;height:4px;margin-top:3px}
/* someone new */
.o-l-podium .pd-way{padding:2px 12px}
.o-l-podium .pd-wr{display:flex;align-items:center;gap:12px;min-height:58px;border-top:1px solid var(--bd)}
.o-l-podium .pd-wr:first-child{border-top:0}
.o-l-podium .pd-wr .pd-t>span{white-space:normal;color:var(--mu)}
.o-l-podium .pd-dots{flex:none;display:flex;gap:3px}
.o-l-podium .pd-dots u{display:block;width:9px;height:18px;border-radius:2px;background:var(--el)}
.o-l-podium .pd-dots u.on{background:var(--g)}
.o-l-podium .pd-ghost{border-radius:8px;border:1px dashed var(--bd2);padding:14px 14px 14px}
.o-l-podium .pd-gp{display:flex;align-items:flex-end;justify-content:center;gap:6px}
.o-l-podium .pd-gs{width:76px;border-radius:6px 6px 0 0;border:1px dashed var(--mu);border-bottom:0;display:flex;justify-content:center;padding-top:6px;box-sizing:border-box}
.o-l-podium .pd-gs b{font:700 20px/24px NS,serif;color:var(--mu)}
.o-l-podium .pd-ghost .pd-p{margin:0 0 12px;padding-top:10px;border-top:1px solid var(--bd2);font-size:13px;line-height:18px;color:var(--t2);text-align:center}
`,
  cases: { landing, more, drill, empty, long, es: landing },
}];

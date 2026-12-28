/**
 * Stats, round two, "The trophy room": the pod's hall of fame. The page opens on the champion (commander art, laurel, a big
 * win rate) with 2nd and 3rd as two smaller cards under it; the highlights are AWARDS, medals handed to players, and the
 * ones that belong to nobody are "Did you know" lines between the sections. Then the ladder (medals for the top three, a
 * bar per row), a shelf of deck cards, and wins vs expected as bars left and right of a line. Leaderboards and Matchup are
 * two bright tiles. A player's page is a collectible card: art, record, ring, their awards, how they win as a donut.
 * Only numbers the kit has.
 */
import { art, avatar, card, DECKS, HIGHLIGHTS as H, mana, MORE_DECKS, NEWBIE, PLAYER, PLAYERS, podTitle, ring, sectionHead } from './kit.mjs';

const POD = 'Thursday Pod';
const ALL_DECKS = DECKS.length + MORE_DECKS;
const M = { W: '#f5f0d0', U: '#3a7bd5', B: '#6b6b7e', R: '#d4380d', G: '#2d7d2d' };
const num = (v, lang) => String(v).replace('.', lang === 'es' ? ',' : '.');
const signed = (v, lang) => `${v < 0 ? '−' : '+'}${num(Math.abs(v).toFixed(1), lang)}`;
const RANKED = PLAYERS.filter((p) => !p.unranked);
const RDECKS = DECKS.filter((d) => !d.unranked).sort((a, b) => b.pct - a.pct || b.m - a.m);
const coloursOf = (cmd) => DECKS.find((d) => d.cmd === cmd)?.colors ?? '';

// ── Drawn parts ──
const ICON = {
  sword: '<path d="M19.500 4.500 9 15M19.500 4.500h-4.200M19.500 4.500v4.200M6 13l5 5M5 19l3.200-3.200"/>',
  seat: '<path d="M7 4v9h10V4M7 13v7M17 13v7M7 8.500h10"/>',
  shield: '<path d="M12 3.500 19 6v5.500c0 4.500-3 7.300-7 9-4-1.700-7-4.500-7-9V6z"/>',
  bolt: '<path d="M13 3 5.500 13.500H11L10 21l8-11h-5.500z"/>',
  heart: '<path d="M12 20S3.500 14.800 3.500 9A4.300 4.300 0 0 1 12 7a4.300 4.300 0 0 1 8.500 2C20.500 14.800 12 20 12 20zM12.500 8l-2 3.500h3l-2 3.500"/>',
  snow: '<path d="M12 3v18M4.200 7.500l15.600 9M19.800 7.500l-15.600 9M9.500 4.500 12 7l2.500-2.500M9.500 19.500 12 17l2.500 2.500"/>',
  crown: '<path d="M4.500 17.500V8l4 4 3.500-6.500L15.500 12l4-4v9.500z"/>',
  boards: '<path d="M4 20v-7h5v7M9.500 20V6h5v14M15 20v-10h5v10"/>',
  duel: '<path d="M5 5l11 11M5 5h4M5 5v4M19 5 8 16M19 5h-4M19 5v4M6 15l3 3M18 15l-3 3M5 19l2-2M19 19l-2-2"/>',
};
const icon = (k, size = 20) => `<svg class="tr-ic" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICON[k]}</svg>`;
/** An award's medal: two ribbon tails in the award's colour and a disc with its sign. `locked`: not awarded yet (an outline). */
const medal = (k, col, w = 34, locked = false) => `<svg class="tr-md" width="${w}" height="${Math.round(w * 1.18)}" viewBox="0 0 44 52">${locked
  ? `<path d="M14 1h6l3 13M30 1h-6l-3 13" fill="none" stroke="var(--bd2)" stroke-width="1.500"/><circle cx="22" cy="32" r="16.500" fill="none" stroke="var(--bd2)" stroke-width="1.500" stroke-dasharray="3 3"/>`
  : `<path d="M12 0h8l4 17h-8z" fill="${col}" opacity=".7"/><path d="M32 0h-8l-4 17h8z" fill="${col}"/><circle cx="22" cy="32" r="18" fill="${col}"/><circle cx="22" cy="32" r="14" fill="#0000004d" stroke="#ffffff73" stroke-width="1"/><path d="M9.500 24a14 14 0 0 1 12-6" fill="none" stroke="#ffffffb0" stroke-width="1.500" stroke-linecap="round"/>`}<g transform="translate(12 22) scale(.83)" fill="none" stroke="${locked ? 'var(--bd2)' : '#fff'}" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round">${ICON[k]}</g></svg>`;
/** The place on the ladder: a gold, silver or bronze disc for the top three, a plain number after. */
const place = (i) => `<i class="tr-rk ${i < 3 ? `tr-m${i + 1}` : ''}">${i + 1}</i>`;
/** A laurel wreath: two branches of leaves around the champion's number. */
const laurel = (size) => {
  const leaves = [];
  for (let i = 0; i < 9; i++) {
    const a = 104 + i * 17.5, rad = (a * Math.PI) / 180, s = 0.72 + 0.34 * Math.sin((i / 8) * Math.PI);
    for (const [r, tilt] of [[50, 34], [42, -30]]) {
      const x = 60 + r * Math.cos(rad), y = 60 + r * Math.sin(rad);
      leaves.push(`<ellipse cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" rx="${(8.5 * s).toFixed(1)}" ry="${(3.4 * s).toFixed(1)}" transform="rotate(${(a + 90 + tilt).toFixed(0)} ${x.toFixed(1)} ${y.toFixed(1)})"/>`);
    }
  }
  const branch = `<path d="M52 105A46 46 0 0 1 44 17" fill="none" stroke="var(--g)" stroke-width="1.500" opacity=".7"/>${leaves.join('')}`;
  return `<svg class="tr-lw" width="${size}" height="${size}" viewBox="0 0 120 120" fill="var(--g)"><g>${branch}</g><g transform="translate(120 0) scale(-1 1)">${branch}</g></svg>`;
};
/** Commander art as a card's backdrop (the kit's stand-in picture, enlarged: the app has the sharp art crop). */
const backdrop = (key, w, h, shift = 0.35) => {
  const cw = w / 0.8, ch = cw * 1.41, top = ch * 0.12 + Math.max(0, ch * 0.43 - h) * shift;
  return `<span class="tr-bg"><i style="margin:${(-top).toFixed(0)}px 0 0 ${(-(cw - w) / 2).toFixed(0)}px">${card(key, Math.round(cw))}</i></span>`;
};
const bar = (pct, cls = '') => `<span class="tr-bar ${cls}"><i style="width:${pct}%"></i></span>`;
const chip = (text, tone = 'ok') => `<span class="tr-chip tr-${tone}">${text}</span>`;

// ── Words ──
const W = {
  en: {
    champ: 'Champion', rate: 'win rate', winsIn: (w, m) => `${w} wins in ${m} matches`, winsOf: (w, m) => `${w} wins of ${m}`, of: (w, m) => `${w} of ${m}`,
    vs: (v) => `${signed(v, 'en')} wins vs expected`, awards: 'Awards', all: (n) => `All ${n}`, dyk: 'Did you know?',
    boards: ['Leaderboards', '17 more boards'], matchup: ['Matchup', 'Head to head'],
    tabs: ['Players', 'Decks', 'Commanders'], topDecks: 'Top decks', vsHead: 'Wins vs expected', vsHint: 'right: above expected',
    unit: { hit: 'in one blow', seat: 'matches', wall: 'life gained', swing: 'life in one turn', bag: 'life lost', cold: 'losses in a row' },
    name: { hit: 'Heaviest hitter', seat: 'Iron seat', wall: 'The wall', swing: 'Wild swing', bag: 'Punching bag', cold: 'Cold spell' },
    facts: [
      `<b>${H.play_time}</b> played in <b>${H.total_matches}</b> matches`,
      `<b>${H.combo_wins}</b> wins came by combo, <b>${H.infect_wins}</b> by infect`,
      `Games turn violent on turn <b>${H.aggression_turn}</b>, on average`,
      `The longest match ran <b>${H.longest_match}</b>`,
      `An average turn takes <b>${H.avg_turn}</b>`,
    ],
  },
  es: {
    champ: 'En la cima', rate: 'de victorias', winsIn: (w, m) => `${w} victorias en ${m} partidas`, winsOf: (w, m) => `${w} victorias de ${m}`, of: (w, m) => `${w} de ${m}`,
    vs: (v) => `${signed(v, 'es')} victorias vs. lo esperado`, awards: 'Premios', all: (n) => `Los ${n}`, dyk: '¿Sabías que?',
    boards: ['Clasificaciones', '17 tablas más'], matchup: ['Enfrentamiento', 'Cara a cara'],
    tabs: ['Jugadores', 'Mazos', 'Comandantes'], topDecks: 'Mejores mazos', vsHead: 'Victorias vs. lo esperado', vsHint: '',
    unit: { hit: 'de un golpe', seat: 'partidas', wall: 'de vida curada', swing: 'vida en un turno', bag: 'de vida perdida', cold: 'derrotas al hilo' },
    name: { hit: 'Mayor golpe', seat: 'Nunca falta', wall: 'La muralla', swing: 'El vuelco', bag: 'Saco de golpes', cold: 'Mala racha' },
    facts: [`<b>${H.play_time}</b> en la mesa, <b>${H.total_matches}</b> partidas`],
  },
};

/** The highlights that name a player, as awards: [key, sign, colour, the highlight]. The other seven are the "Did you know" lines. */
const AWARDS = [
  ['hit', 'sword', M.R, H.biggest_hit], ['seat', 'seat', M.U, H.most_active], ['wall', 'shield', M.G, H.most_healed],
  ['swing', 'bolt', 'var(--g)', H.biggest_swing], ['bag', 'heart', M.B, H.life_lost], ['cold', 'snow', M.W, H.loss_streak],
];

// ── Sections ──
/** The champion: art, a laurel around the win rate, the name and the record. */
const champion = (t, lang) => {
  const p = PLAYERS[0];
  return `<div class="tr-champ">${backdrop(p.art, 343, 150)}<div class="tr-lau">${laurel(124)}<b>${p.pct}%</b><s>${t.rate}</s></div>
<div class="tr-who"><span class="tr-tag">${icon('crown', 15)}${t.champ}</span><h2>${p.name}</h2><p>${t.winsIn(p.w, p.m)}</p>${chip(t.vs(p.vs))}<p class="tr-cmd">${mana(coloursOf(p.often))}<span>${p.often}</span></p></div></div>`;
};
/** 2nd and 3rd: two smaller cards under the champion. */
const runner = (t, p, i) => `<div class="tr-run tr-r${i + 1}">${backdrop(p.art, 166, 72, 0.2)}<div class="tr-rl">${place(i)}<b>${p.name}</b><em>${p.pct}%</em></div>${bar((p.pct / PLAYERS[0].pct) * 100, `tr-b${i + 1}`)}<span>${t.winsOf(p.w, p.m)}</span></div>`;
const podium = (t, lang) => `${champion(t, lang)}<div class="tr-two">${runner(t, PLAYERS[1], 1)}${runner(t, PLAYERS[2], 2)}</div>`;
/** A "Did you know" line: one of the pod's facts, between two sections. */
const fact = (t, i) => `<div class="tr-dyk"><em>${t.dyk}</em><span>${t.facts[i]}</span></div>`;
const award = (t, [k, sign, col, [who, value]]) => `<div class="tr-aw" style="--c:${col}"><div class="tr-at">${medal(sign, col)}<b>${value}</b></div><strong>${t.name[k]}</strong><span class="tr-an">${who}</span><span>${t.unit[k]}</span></div>`;
const awards = (t) => `<section class="tr-sec">${sectionHead(t.awards, t.all(14))}<div class="tr-grid">${AWARDS.map((a) => award(t, a)).join('')}</div></section>`;
const tile = (cls, sign, [title, sub]) => `<div class="tr-go ${cls}">${icon(sign, 22)}<div><b>${title}</b><span>${sub}</span></div></div>`;
const ways = (t) => `<div class="tr-two">${tile('tr-gb', 'boards', t.boards)}${tile('tr-gm', 'duel', t.matchup)}</div>`;

/** The ladder's own tabs, with the way to the full list on the right. */
const pills = (t, link = '') => `<div class="tr-pl">${t.tabs.map((n, i) => `<span class="${i === 0 ? 'on' : ''}">${n}</span>`).join('')}${link ? `<a>${link}</a>` : ''}</div>`;
/** A rung of the ladder: place, avatar, name over a bar (the win rate against the leader's), the win rate and the wins of the matches. */
const rung = (t, p, i) => `<div class="tr-rung ${p.unranked ? 'tr-un' : ''}">${p.unranked ? '<i class="tr-rk">–</i>' : place(i)}${avatar(p.name, 30)}<div class="tr-rn"><b>${p.name}</b>${bar((p.pct / PLAYERS[0].pct) * 100, p.unranked ? 'tr-b0' : i < 3 ? `tr-b${i + 1}` : '')}</div><div class="tr-rp"><b>${p.pct}%</b><span>${t.of(p.w, p.m)}</span></div></div>`;
const ladder = (t, list) => `<div class="tr-lad">${list.map((p, i) => rung(t, p, i)).join('')}</div>`;

/** A deck as a small art card on a shelf: place, art, name, owner and colours, win rate and the wins–losses split. */
const deckCard = (d, i) => `<div class="tr-dk"><div class="tr-da">${art(d.art, 124, 44)}${i === null ? '' : place(i)}</div><b>${d.name}</b><span>${mana(d.colors, 8)} ${d.owner}</span><div class="tr-dn"><em>${d.pct}%</em><span class="tr-split"><i style="flex:${d.w}"></i><u style="flex:${d.m - d.w}"></u></span><s>${d.w}–${d.m - d.w}</s></div></div>`;
const shelf = (t) => `<section class="tr-sec">${sectionHead(t.topDecks, t.all(ALL_DECKS))}<div class="tr-shelf">${RDECKS.slice(0, 4).map(deckCard).join('')}</div></section>`;

/** Wins vs expected: a bar to the right of the middle line (above a fair share) or to the left (below). */
const vsChart = (t, lang) => {
  const max = Math.max(...RANKED.map((p) => Math.abs(p.vs)));
  return `<section class="tr-sec"><div class="shd"><b>${t.vsHead}</b><span class="cap">${t.vsHint}</span></div><div class="tr-vs">${RANKED.map((p) => `<div class="tr-vr"><span>${p.name}</span><div><i class="${p.vs < 0 ? 'tr-neg' : ''}" style="width:${((Math.abs(p.vs) / max) * 50).toFixed(1)}%"></i></div><b class="${p.vs < 0 ? 'tr-neg' : ''}">${signed(p.vs, lang)}</b></div>`).join('')}</div></section>`;
};

// ── Phones ──
const landing = (lang) => {
  const t = W[lang];
  return { title: `Stats ${podTitle(POD)}`, body: `${podium(t, lang)}${fact(t, 0)}${awards(t)}${ways(t)}` };
};

const more = () => {
  const t = W.en;
  return {
    title: `Stats ${podTitle(POD)}`,
    body: `<section class="tr-sec tr-tight">${pills(t, t.all(PLAYERS.length))}${ladder(t, PLAYERS.slice(0, 4))}</section>${fact(t, 1)}${shelf(t)}${vsChart(t, 'en')}`,
  };
};

/** How the wins came, as a donut. */
const donut = (parts, cols) => {
  const total = parts.reduce((s, [, n]) => s + n, 0), r = 33, c = 2 * Math.PI * r;
  let at = 0;
  const arcs = parts.map(([, n], i) => { const len = (n / total) * c, o = `<circle cx="46" cy="46" r="${r}" fill="none" stroke="${cols[i]}" stroke-width="13" stroke-dasharray="${(len - 2).toFixed(1)} ${c.toFixed(1)}" stroke-dashoffset="${(-at).toFixed(1)}" transform="rotate(-90 46 46)"/>`; at += len; return o; }).join('');
  return `<span class="tr-dn2"><svg width="92" height="92" viewBox="0 0 92 92">${arcs}</svg><b>${total}</b><s>wins</s></span>`;
};
const drill = () => {
  const p = PLAYER, cols = [M.R, 'var(--g)', M.U, M.B];
  const mine = [['crown', 'var(--g)', 'Champion', `${p.pct}% win rate`], ['bolt', 'var(--g)', 'Wild swing', `${H.biggest_swing[1]} life in a turn`]];
  return {
    back: true,
    title: p.name,
    body: `<div class="tr-cc">${backdrop('atarka', 341, 74, 0.3)}<div class="tr-cb">${place(0)}<span>1st of ${RANKED.length} in ${POD}</span></div>
<div class="tr-rec"><div><div class="tr-wld"><b>${p.w}</b><i>–</i><b>${p.l}</b><i>–</i><b>${p.d}</b></div><span class="cap">wins – losses – draws · ${p.m} matches</span>${chip(W.en.vs(p.vs))}</div>${ring(p.pct, 84, 'win rate')}</div></div>
<section class="tr-sec">${sectionHead('Awards held')}<div class="tr-two">${mine.map(([s, c, n, v]) => `<div class="tr-mine">${medal(s, c, 30)}<div><b>${n}</b><span>${v}</span></div></div>`).join('')}</div></section>
<section class="tr-sec">${sectionHead(`How ${p.name} wins`)}<div class="tr-how">${donut(p.wins, cols)}<div>${p.wins.map(([how, n], i) => `<div class="tr-hr"><i style="background:${cols[i]}"></i><span>${how}</span><b>${n}</b></div>`).join('')}</div></div></section>
<section class="tr-sec">${sectionHead('Where the games end')}<div class="tr-pls">
<div><b>${p.placement.average}</b><span class="tr-trk"><i style="left:${((p.placement.average - 1) / 3) * 100}%"></i></span><span class="cap">average place, 1 to 4</span></div>
<div><b>${p.placement.top2}%</b>${bar(p.placement.top2, 'tr-bok')}<span class="cap">in the top two</span></div>
<div><b>${p.placement.firstOut}%</b>${bar(p.placement.firstOut, 'tr-bno')}<span class="cap">first one out</span></div></div></section>
<section class="tr-sec">${sectionHead('Decks', `All ${p.decks.length}`)}<div class="tr-shelf tr-fit">${p.decks.map(([n, m, pct, a]) => `<div class="tr-dk"><div class="tr-da">${art(a, 109, 46)}</div><b>${n}</b><div class="tr-dn"><em>${pct}%</em><s>${m} matches</s></div></div>`).join('')}</div></section>`,
  };
};

const empty = () => {
  const t = W.en, [dn, dm, dp, da] = NEWBIE.deck;
  return {
    title: 'Stats',
    body: `<div class="tr-you">${avatar(NEWBIE.name, 52)}<div><h2>${NEWBIE.name}</h2><p>${NEWBIE.w} win in ${NEWBIE.m} matches</p></div>${ring(NEWBIE.pct, 76, 'win rate')}</div>
<section class="tr-sec">${sectionHead('On the way to the ladder')}<div class="tr-prog">${art(da)}<div><b>${dn}</b><span class="tr-pips">${Array.from({ length: NEWBIE.need.deck }, (_, i) => `<i class="${i < dm ? 'on' : ''}"></i>`).join('')}</span><span class="cap">${dm} of ${NEWBIE.need.deck} matches to be ranked · ${dp}% so far</span></div></div>
<p class="tr-say">The podium and the ladder start when you play in a pod: ${NEWBIE.need.player} matches for a player, ${NEWBIE.need.deck} for a deck.</p></section>
<section class="tr-sec">${sectionHead('Awards still to be won')}<div class="tr-grid tr-lock">${AWARDS.map(([k, sign]) => `<div class="tr-aw">${medal(sign, '', 30, true)}<strong>${t.name[k]}</strong></div>`).join('')}</div>
<p class="tr-say">Awards are handed out among the players of a pod, as matches are recorded.</p></section>
${ways(t)}`,
  };
};

const long = () => {
  const t = W.en, most = Math.max(...PLAYERS.map((p) => p.m));
  return {
    back: true,
    title: `Ladder ${podTitle(POD)}`,
    body: `<section class="tr-sec tr-tight">${pills(t)}${ladder(t, RANKED)}</section>
<section class="tr-sec">${sectionHead(`Unranked · fewer than ${NEWBIE.need.player} matches`)}${ladder(t, PLAYERS.filter((p) => p.unranked))}</section>
${fact(t, 3)}
<section class="tr-sec">${sectionHead('Matches played')}<div class="tr-cols">${PLAYERS.map((p) => `<div><b>${p.m}</b><i style="height:${Math.round((p.m / most) * 34)}px"></i>${avatar(p.name, 20)}</div>`).join('')}</div></section>`,
  };
};

export default [{
  id: 'l-trophy',
  name: 'The trophy room',
  idea: 'The page is the pod’s hall of fame: the champion on a big card with their commander’s art, a laurel and a large win rate, second and third just under, then the highlights handed out as medals to the players who earned them, with the pod’s other facts as “Did you know” lines between the sections. Further down the ranking is a ladder with a bar on every row, the best decks stand on a shelf of art cards, and wins vs expected is a chart of bars left and right of a line; a player’s page is a collectible card with their record, their awards and how they win.',
  reuses: 'the pod chooser by the title, the section titles with their gold link, avatars, art thumbnails, mana dots, the win-rate ring; the champion card, medals, ladder rows, deck cards, tiles and charts are new parts drawn for this page',
  cost: 'large: no new data, but the champion card, the medals, the ladder row, the deck card and three small charts are all new parts, in two themes and two languages',
  css: `
.o-l-trophy{--au:var(--g);--ag:#cdd6e4;--br:#d9915a}
.o-l-trophy .tr-sec{display:flex;flex-direction:column;gap:12px}
.o-l-trophy .tr-sec.tr-tight{gap:4px}
.o-l-trophy .tr-ic{flex:none;display:block}
.o-l-trophy .tr-md{flex:none;display:block}
/* art behind a card */
.o-l-trophy .tr-bg{position:absolute;inset:0;overflow:hidden}
.o-l-trophy .tr-bg .cd{filter:blur(3px) saturate(1.25)}
.o-l-trophy .tr-bg>i{display:block}
/* the champion */
.o-l-trophy .tr-champ{position:relative;height:150px;border-radius:12px;overflow:hidden;border:1px solid color-mix(in srgb,var(--g) 75%,transparent);background:var(--sf);display:flex;align-items:center;gap:6px;padding:0 14px 0 8px;box-shadow:0 0 0 3px color-mix(in srgb,var(--g) 12%,transparent)}
.o-l-trophy .tr-champ:after{content:"";position:absolute;inset:0;background:radial-gradient(circle at 70px 75px,color-mix(in srgb,var(--g) 26%,transparent),transparent 92px),linear-gradient(100deg,var(--bg) 8%,color-mix(in srgb,var(--bg) 82%,transparent) 46%,color-mix(in srgb,var(--bg) 58%,transparent))}
.o-l-trophy .tr-champ>div{position:relative;z-index:1}
.o-l-trophy .tr-lau{flex:none;width:124px;height:124px;display:flex;flex-direction:column;align-items:center;justify-content:center}
.o-l-trophy .tr-lw{position:absolute;inset:0}
.o-l-trophy .tr-lau b{font:700 34px/38px NS,serif;color:var(--g);margin-top:-2px}
.o-l-trophy .tr-lau s{font-size:11px;line-height:14px;color:var(--t2)}
.o-l-trophy .tr-who{flex:1;min-width:0}
.o-l-trophy .tr-tag{display:flex;align-items:center;gap:5px;font:600 12px/16px WS,sans-serif;color:var(--g)}
.o-l-trophy .tr-who h2{font:700 27px/32px NS,serif;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.o-l-trophy .tr-who p{font-size:13px;line-height:18px;color:var(--tx);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.o-l-trophy .tr-cmd{display:flex;align-items:center;gap:6px;margin-top:7px!important;color:var(--t2)!important}
.o-l-trophy .tr-cmd span:last-child{min-width:0;overflow:hidden;text-overflow:ellipsis}
.o-l-trophy .tr-chip{display:inline-block;max-width:100%;margin-top:6px;padding:2px 8px;border-radius:10px;font:600 12px/16px WS,sans-serif;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;vertical-align:top}
.o-l-trophy .tr-chip.tr-ok{color:var(--ok);background:color-mix(in srgb,var(--ok) 18%,transparent)}
/* second and third */
.o-l-trophy .tr-two{display:grid;grid-template-columns:1fr 1fr;gap:10px}
.o-l-trophy .tr-run{position:relative;height:72px;min-width:0;border-radius:10px;overflow:hidden;background:var(--sf);padding:9px 10px 0;border-top:3px solid var(--ag)}
.o-l-trophy .tr-run.tr-r3{border-top-color:var(--br)}
.o-l-trophy .tr-run .tr-bg{opacity:.5}
.o-l-trophy .tr-run:after{content:"";position:absolute;inset:0;background:linear-gradient(90deg,var(--sf) 20%,color-mix(in srgb,var(--sf) 72%,transparent))}
.o-l-trophy .tr-run>*:not(.tr-bg){position:relative;z-index:1}
.o-l-trophy .tr-rl{display:flex;align-items:center;gap:7px}
.o-l-trophy .tr-rl b{flex:1;min-width:0;font:600 15px/20px WS,sans-serif;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.o-l-trophy .tr-rl em{font:700 20px/24px NS,serif}
.o-l-trophy .tr-run .tr-bar{margin:6px 0 4px}
.o-l-trophy .tr-run>span:last-child{display:block;font-size:12px;line-height:14px;color:var(--t2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
/* places: gold, silver, bronze discs */
.o-l-trophy .tr-rk{flex:none;width:22px;height:22px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;font:700 12px/1 NS,serif;color:var(--mu)}
.o-l-trophy .tr-m1,.o-l-trophy .tr-m2,.o-l-trophy .tr-m3{color:#191307;box-shadow:inset 0 0 0 2px #ffffff59,0 1px 0 #0006}
.o-l-trophy .tr-m1{background:linear-gradient(145deg,color-mix(in srgb,var(--au) 70%,#fff),var(--au) 55%,color-mix(in srgb,var(--au) 70%,#000))}
.o-l-trophy .tr-m2{background:linear-gradient(145deg,#fff,var(--ag) 55%,#8d98aa)}
.o-l-trophy .tr-m3{background:linear-gradient(145deg,#f3c39c,var(--br) 55%,#96582c)}
/* bars */
.o-l-trophy .tr-bar{display:block;height:5px;border-radius:3px;background:var(--el);overflow:hidden}
.o-l-trophy .tr-bar i{display:block;height:100%;border-radius:3px;background:color-mix(in srgb,var(--t2) 55%,transparent)}
.o-l-trophy .tr-b1 i{background:linear-gradient(90deg,color-mix(in srgb,var(--au) 60%,transparent),var(--au))}
.o-l-trophy .tr-b2 i{background:var(--ag)}
.o-l-trophy .tr-b3 i{background:var(--br)}
.o-l-trophy .tr-b0 i{background:none;border:1px dashed var(--mu)}
.o-l-trophy .tr-bok i{background:var(--ok)}
.o-l-trophy .tr-bno i{background:var(--r)}
/* did you know */
.o-l-trophy .tr-dyk{display:flex;align-items:baseline;gap:8px;min-height:36px;padding:7px 12px 7px 10px;border-radius:8px;border-left:3px solid var(--g);background:color-mix(in srgb,var(--g) 9%,transparent)}
.o-l-trophy .tr-dyk em{flex:none;font:600 11px/22px WS,sans-serif;color:var(--g)}
.o-l-trophy .tr-dyk span{flex:1;min-width:0;font-size:13px;line-height:22px;color:var(--t2)}
.o-l-trophy .tr-dyk b{font:700 16px/22px NS,serif;color:var(--tx)}
/* awards */
.o-l-trophy .tr-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
.o-l-trophy .tr-aw{min-width:0;height:100px;padding:7px 8px 0;border-radius:10px;background:linear-gradient(170deg,color-mix(in srgb,var(--c) 30%,var(--sf)),var(--sf) 62%);box-shadow:inset 0 1px 0 color-mix(in srgb,var(--c) 55%,transparent)}
.o-l-trophy .tr-at{display:flex;align-items:center;gap:7px;margin-bottom:3px}
.o-l-trophy .tr-at b{font:700 24px/28px NS,serif}
.o-l-trophy .tr-aw strong{display:block;font:600 12px/15px WS,sans-serif;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.o-l-trophy .tr-aw span{display:block;font-size:11px;line-height:14px;color:var(--mu);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.o-l-trophy .tr-aw .tr-an{font-size:12.500px;line-height:16px;color:var(--t2)}
.o-l-trophy .tr-lock .tr-aw{height:74px;background:none;box-shadow:inset 0 0 0 1px var(--bd);display:flex;flex-direction:column;align-items:center;gap:5px;padding-top:9px}
.o-l-trophy .tr-lock strong{font-weight:500;color:var(--mu);max-width:100%}
/* Leaderboards and Matchup */
.o-l-trophy .tr-go{display:flex;align-items:center;gap:8px;height:50px;min-width:0;padding:0 8px 0 10px;border-radius:10px}
.o-l-trophy .tr-gb{background:linear-gradient(120deg,color-mix(in srgb,var(--g) 34%,var(--sf)),color-mix(in srgb,var(--g) 10%,var(--sf)));color:var(--g)}
.o-l-trophy .tr-gm{background:linear-gradient(120deg,color-mix(in srgb,${M.U} 48%,var(--sf)) 0 49%,color-mix(in srgb,${M.R} 44%,var(--sf)) 51%);color:#fff}
.o-l-trophy .tr-go>div{flex:1;min-width:0}
.o-l-trophy .tr-go b{display:block;font:700 13.500px/18px NS,serif;color:var(--tx);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.o-l-trophy .tr-go span{display:block;font-size:12px;line-height:15px;color:var(--t2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
/* the ladder */
.o-l-trophy .tr-pl{display:flex;align-items:center;gap:6px;min-height:44px}
.o-l-trophy .tr-pl span{padding:0 12px;border-radius:15px;font:500 13px/30px WS,sans-serif;color:var(--mu);box-shadow:inset 0 0 0 1px var(--bd2)}
.o-l-trophy .tr-pl .on{background:var(--g);color:var(--on);font-weight:600;box-shadow:none}
.o-l-trophy .tr-pl a{margin-left:auto;font:500 13px/18px WS,sans-serif;color:var(--g)}
.o-l-trophy .tr-lad{background:var(--sf);border-radius:10px;overflow:hidden}
.o-l-trophy .tr-rung{display:flex;align-items:center;gap:9px;height:44px;padding:0 12px 0 10px;border-top:1px solid var(--bd)}
.o-l-trophy .tr-rung:first-child{border-top:0;background:linear-gradient(90deg,color-mix(in srgb,var(--g) 14%,transparent),transparent 70%)}
.o-l-trophy .tr-rn{flex:1;min-width:0}
.o-l-trophy .tr-rn b{display:block;font:500 15px/19px WS,sans-serif;margin-bottom:4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.o-l-trophy .tr-rp{flex:none;width:58px;text-align:right}
.o-l-trophy .tr-rp b{display:block;font:700 18px/21px NS,serif}
.o-l-trophy .tr-rung:first-child .tr-rp b{color:var(--g)}
.o-l-trophy .tr-rp span{display:block;font-size:11px;line-height:13px;color:var(--mu)}
.o-l-trophy .tr-un,.o-l-trophy .tr-un:first-child{background:none}
.o-l-trophy .tr-un .tr-rn b,.o-l-trophy .tr-un .tr-rp b,.o-l-trophy .tr-un:first-child .tr-rp b{color:var(--mu)}
.o-l-trophy .tr-un .av{opacity:.6}
/* the shelf of decks */
.o-l-trophy .tr-shelf{display:flex;gap:8px;margin-right:-16px;overflow:hidden}
.o-l-trophy .tr-shelf.tr-fit{margin-right:0}
.o-l-trophy .tr-dk{flex:none;width:124px;border-radius:10px;overflow:hidden;background:var(--sf);padding-bottom:7px}
.o-l-trophy .tr-fit .tr-dk{flex:1;width:auto;min-width:0}
.o-l-trophy .tr-da{position:relative;height:44px;overflow:hidden;margin-bottom:5px}
.o-l-trophy .tr-fit .tr-da{height:46px}
.o-l-trophy .tr-da .ar{display:block;border-radius:0}
.o-l-trophy .tr-da .tr-rk{position:absolute;left:6px;top:6px;background-color:var(--bg);color:var(--t2);box-shadow:inset 0 0 0 2px #ffffff59,0 0 0 2px var(--bg)}
.o-l-trophy .tr-dk>b{display:block;padding:0 7px;font:600 12.500px/16px WS,sans-serif;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.o-l-trophy .tr-dk>span{display:block;padding:0 8px;font-size:12px;line-height:15px;color:var(--mu);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.o-l-trophy .tr-dn{display:flex;align-items:center;gap:6px;padding:3px 8px 0}
.o-l-trophy .tr-dn em{font:700 16px/20px NS,serif}
.o-l-trophy .tr-dk:first-child .tr-dn em{color:var(--g)}
.o-l-trophy .tr-fit .tr-dk:first-child .tr-dn em{color:var(--tx)}
.o-l-trophy .tr-dn s{font-size:11px;line-height:14px;color:var(--mu);white-space:nowrap}
.o-l-trophy .tr-split{flex:1;display:flex;gap:1px;height:5px;border-radius:3px;overflow:hidden}
.o-l-trophy .tr-split i{background:var(--ok)}
.o-l-trophy .tr-split u{background:var(--el)}
/* wins vs expected */
.o-l-trophy .tr-vs{background:var(--sf);border-radius:10px;padding:9px 12px}
.o-l-trophy .tr-vr{display:flex;align-items:center;gap:8px;height:12px}
.o-l-trophy .tr-vr span{flex:none;width:54px;font-size:11px;line-height:13px;color:var(--t2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.o-l-trophy .tr-vr div{position:relative;flex:1;height:12px;border-left:0;background:linear-gradient(var(--bd2),var(--bd2)) 50% 0/1px 100% no-repeat}
.o-l-trophy .tr-vr div i{position:absolute;left:50%;top:2.500px;height:7px;border-radius:0 3px 3px 0;background:var(--ok)}
.o-l-trophy .tr-vr div i.tr-neg{left:auto;right:50%;border-radius:3px 0 0 3px;background:var(--r)}
.o-l-trophy .tr-vr b{flex:none;width:30px;text-align:right;font:600 11px/13px WS,sans-serif;color:var(--ok)}
.o-l-trophy .tr-vr b.tr-neg{color:var(--r)}
.o-l-trophy .shd .cap{text-align:right;white-space:nowrap}
/* a player's collectible card */
.o-l-trophy .tr-cc{position:relative;border-radius:12px;overflow:hidden;border:1px solid color-mix(in srgb,var(--g) 75%,transparent);background:var(--sf);box-shadow:0 0 0 3px color-mix(in srgb,var(--g) 12%,transparent)}
.o-l-trophy .tr-cc .tr-bg{inset:0 0 auto;height:74px}
.o-l-trophy .tr-cc .tr-bg:after{content:"";position:absolute;inset:0;background:linear-gradient(180deg,transparent 30%,var(--sf))}
.o-l-trophy .tr-cb{position:relative;display:flex;align-items:center;gap:7px;height:74px;padding:38px 12px 0}
.o-l-trophy .tr-cb span{font:600 13px/18px WS,sans-serif;color:var(--tx);text-shadow:0 1px 3px #000}
.o-l-trophy .tr-rec{position:relative;display:flex;align-items:center;gap:12px;padding:6px 14px 14px}
.o-l-trophy .tr-rec>div{flex:1;min-width:0}
.o-l-trophy .tr-wld{display:flex;align-items:baseline;gap:5px;font:700 34px/40px NS,serif}
.o-l-trophy .tr-wld b:first-child{color:var(--g)}
.o-l-trophy .tr-wld i{color:var(--mu);font-size:22px}
.o-l-trophy .tr-rec .cap{display:block}
.o-l-trophy .tr-mine{display:flex;align-items:center;gap:9px;min-height:52px;min-width:0;padding:6px 10px;border-radius:10px;background:linear-gradient(170deg,color-mix(in srgb,var(--g) 22%,var(--sf)),var(--sf) 70%)}
.o-l-trophy .tr-mine div{min-width:0}
.o-l-trophy .tr-mine b{display:block;font:600 13px/17px WS,sans-serif}
.o-l-trophy .tr-mine span{display:block;font-size:12px;line-height:15px;color:var(--t2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.o-l-trophy .tr-how{display:flex;align-items:center;gap:16px;background:var(--sf);border-radius:10px;padding:10px 14px 10px 12px}
.o-l-trophy .tr-dn2{position:relative;flex:none;width:92px;height:92px;display:flex;flex-direction:column;align-items:center;justify-content:center}
.o-l-trophy .tr-dn2 svg{position:absolute;inset:0}
.o-l-trophy .tr-dn2 b{font:700 22px/24px NS,serif}
.o-l-trophy .tr-dn2 s{font-size:11px;line-height:13px;color:var(--mu)}
.o-l-trophy .tr-how>div{flex:1;min-width:0}
.o-l-trophy .tr-hr{display:flex;align-items:center;gap:8px;height:23px}
.o-l-trophy .tr-hr i{flex:none;width:10px;height:10px;border-radius:3px}
.o-l-trophy .tr-hr span{flex:1;min-width:0;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.o-l-trophy .tr-hr b{font:700 15px/20px NS,serif}
.o-l-trophy .tr-pls{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
.o-l-trophy .tr-pls>div{min-width:0;background:var(--sf);border-radius:10px;padding:8px 10px 9px}
.o-l-trophy .tr-pls b{display:block;font:700 20px/24px NS,serif;margin-bottom:5px}
.o-l-trophy .tr-pls .cap{display:block;margin-top:6px;font-size:11px;line-height:14px}
.o-l-trophy .tr-trk{position:relative;display:block;height:5px;border-radius:3px;background:linear-gradient(90deg,var(--ok),var(--el) 60%,var(--r))}
.o-l-trophy .tr-trk i{position:absolute;top:-3px;width:11px;height:11px;margin-left:-5px;border-radius:50%;background:var(--tx);box-shadow:0 0 0 2px var(--sf)}
/* someone new */
.o-l-trophy .tr-you{display:flex;align-items:center;gap:14px;padding:12px 14px;border-radius:12px;background:var(--sf);border:1px solid var(--bd2)}
.o-l-trophy .tr-you>div{flex:1;min-width:0}
.o-l-trophy .tr-you h2{font:700 24px/30px NS,serif}
.o-l-trophy .tr-you p{font-size:13px;line-height:18px;color:var(--t2)}
.o-l-trophy .tr-prog{display:flex;align-items:center;gap:12px;background:var(--sf);border-radius:10px;padding:10px 12px}
.o-l-trophy .tr-prog>div{flex:1;min-width:0}
.o-l-trophy .tr-prog b{display:block;font:500 15px/20px WS,sans-serif}
.o-l-trophy .tr-pips{display:flex;gap:4px;margin:5px 0}
.o-l-trophy .tr-pips i{flex:1;height:6px;border-radius:3px;background:var(--el)}
.o-l-trophy .tr-pips i.on{background:var(--g)}
.o-l-trophy .tr-say{font-size:13px;line-height:18px;color:var(--mu);margin-top:-4px}
/* matches played, as columns */
.o-l-trophy .tr-cols{display:flex;align-items:flex-end;gap:6px;background:var(--sf);border-radius:10px;padding:8px 10px 7px}
.o-l-trophy .tr-cols>div{flex:1;min-width:0;text-align:center}
.o-l-trophy .tr-cols b{display:block;font:600 11px/14px WS,sans-serif;color:var(--t2)}
.o-l-trophy .tr-cols i{display:block;margin:2px 3px 3px;border-radius:3px 3px 0 0;background:linear-gradient(180deg,#6aa2ee,${M.U})}
.o-l-trophy .tr-cols .av{background:var(--el)}
`,
  cases: { landing, more, drill, empty, long, es: landing },
}];

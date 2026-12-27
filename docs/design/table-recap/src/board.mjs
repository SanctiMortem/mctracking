/** Writes ../board.html: three directions, five situations each, in the app's look, playing. node docs/design/table-recap/src/board.mjs */
import fs from 'node:fs';
import { card, phone } from './table.mjs';
import { css } from './css.mjs';

const on = (f, cls = 'on') => `data-on="${f}"`;
const dies = (n, f = '1') => [n, `liv" data-on="${f}`];
const glow = (n, f, x) => [n, `gl" data-on="${f}"${x ? ` data-x="${x}` : ' data-z="'}`];
const T = (l) => (en, es) => (l === 'en' ? en : es);
const LANDS = [['badlands', 'choked', 'cata', 'aisle'], ['mountain', 'summit', 'tower', 'bluffs', 'arena'], ['ring', 'signet', 'greaves', 'mirror']];
const MYLANDS = ['l0', 'l1', 'l2', 'l3', 'l4', 'l5', 'l6'], MYROCKS = ['oath', 'myring', 'mysignet', 'mygreaves', 'amulet'];
const d = (who, n) => `<span class="d ${n[0] === '−' ? (who === 'You' || who === 'Tú' ? 'u' : '') : 'p'}">${who} ${n}</span>`;
const deltas = (l, o) => `<div class="dl">${['you', 'ana', 'beto', 'caro'].filter((k) => o[k]).map((k) => d({ you: T(l)('You', 'Tú'), ana: 'Ana', beto: 'Beto', caro: 'Caro' }[k], o[k])).join('')}</div>`;
const tap = (f, x, y) => `<span class="tapdot" ${on(f)} style="left:${x}px;top:${y}px"></span>`;
const casts = (t, who) => t(`${who} casts it`, `La lanza ${who}`);

// ─── The game, the same for the three directions ─────────────────────────────
/** S1 */ const DROP = { artist: { you: '−5', ana: '−4', caro: '+9' }, cut: { you: '−3', ana: '−3', beto: '+3', caro: '−3' } };
/** S2: turn 6 → turn 10 */ const LONG = [['you', 30, 22, 'lost', 'Dragon Tempest', 'tempest'], ['ana', 33, 25, 'new', 'Goldspan Dragon', 'goldspanA'], ['beto', 43, 43, 'new', 'Grave Titan', 'giant'], ['caro', 46, 34, 'new', 'Suture Priest', 'priest']];
/** S4: turn 6 → your turn 9 */ const ASK = [['you', 30, 26, '', '', ''], ['ana', 33, 33, '', '', ''], ['beto', 43, 41, 'new', 'Grave Titan', 'giant'], ['caro', 46, 46, 'new', 'Suture Priest', 'priest']];
const nm = (t, k) => ({ you: t('You', 'Tú'), ana: 'Ana', beto: 'Beto', caro: 'Caro' })[k];
const chg = (t, r) => (r[3] === 'lost' ? `${t('lost', 'perdiste')} ${r[4]}` : r[3] === 'new' ? `${t('new:', 'nuevo:')} ${r[4]}` : t('nothing new', 'nada nuevo'));
const lf = (r) => (r[1] === r[2] ? `<span class="lf">${r[1]}</span>` : `<span class="lf ${r[2] < r[1] ? 'dn' : ''}">${r[1]} → ${r[2]}</span>`);

const S = {
  // One ordinary trigger, while you watch.
  one: (l, w, x) => { const t = T(l); return {
    w, lang: l, who: 'ana', bar: 'dim', label: t("Ana's turn 6 · Main 1", 'Turno 6 de Ana · Principal 1'), name: 'Ana',
    life: { you: 38, ana: `<span class="swp" ${on('1')}>40</span><span class="swp" ${on('2,3')}>39</span>`, beto: 40, caro: 40 },
    large: [...LANDS, ['shinobi', 'goldspanA', dies('celebrant', '2,3')]],
    small: [{ name: 'Beto', shield: 3, cards: ['b2', 'b3', 'cutthroat'] }, { name: 'Caro', shield: 2, cards: ['artist', glow('priest', '2')], tag: x.tagCaro }],
    mine: [['shaman', 'atarka', 'tyrant'], ['tempest', ...MYROCKS], MYLANDS],
    lines: [{ title: 'Combat Celebrant', detail: `${casts(t, 'Ana')}`, card: 'celebrant', on: '1' }, { title: 'Combat Celebrant', detail: t('Resolved', 'Resuelto'), card: 'celebrant', on: '2' }], lineOn: '1,2', ...x }; },
  // The board wipe.
  wipe: (l, w, x) => { const t = T(l), sw = (a, b) => `<span class="swp" ${on('1')}>${a}</span><span class="swp" ${on('2,3,4,5')}>${b}</span>`; return {
    w, lang: l, who: 'ana', bar: 'dim', label: t("Ana's turn 6 · Main 1", 'Turno 6 de Ana · Principal 1'), name: 'Ana',
    life: { you: sw(38, 30), ana: sw(40, 33), beto: sw(40, 43), caro: sw(40, 46) },
    large: [...LANDS, [dies('shinobi'), dies('celebrant')]],
    small: [{ name: 'Beto', shield: sw(3, 0), cards: [dies('b2'), dies('b3'), dies('cutthroat')], tag: x.tagBeto }, { name: 'Caro', shield: sw(1, 0), cards: [dies('artist')], tag: x.tagCaro }],
    mine: [[dies('shaman'), dies('atarka'), dies('tyrant')], ['tempest', ...MYROCKS], MYLANDS],
    lines: [{ title: 'Damnation', detail: casts(t, 'Ana'), card: 'damnation', on: '1' }, { title: 'Damnation', detail: t('Resolved', 'Resuelto'), card: 'damnation', on: '2' }], lineOn: '1,2', ...x }; },
  // Back after 20 minutes, Ana's turn 10.
  long: (l, w, x) => { const t = T(l); return {
    w, lang: l, who: 'ana', bar: 'dim', label: t("Ana's turn 10 · Main 1", 'Turno 10 de Ana · Principal 1'), name: 'Ana', life: { you: 22, ana: 25, beto: 43, caro: 34 },
    large: [...LANDS, ['goldspanA']], small: [{ name: 'Beto', shield: 1, cards: ['giant'] }, { name: 'Caro', shield: 1, cards: ['priest'] }], mine: [MYROCKS, MYLANDS], ...x }; },
  // Back after 30 seconds, still Ana's turn 6.
  short: (l, w, x) => { const t = T(l); return {
    w, lang: l, who: 'ana', bar: 'dim', label: t("Ana's turn 6 · Main 2", 'Turno 6 de Ana · Principal 2'), name: 'Ana', life: { you: 38, ana: 39, beto: 36, caro: 40 },
    large: [...LANDS, ['shinobi', x.gold ?? ['goldspanA', 'tapped'], x.cel ?? 'celebrant']],
    small: [{ name: 'Beto', shield: 3, cards: ['b2', 'b3', 'cutthroat'] }, { name: 'Caro', shield: 2, cards: ['artist', x.pr ?? 'priest'], tag: x.tagCaro }],
    mine: [['shaman', 'atarka', 'tyrant'], ['tempest', ...MYROCKS], MYLANDS], ...x }; },
  // Back, your turn 9, a question waiting.
  ask: (l, w, x) => { const t = T(l); return {
    w, lang: l, who: '', meAct: true, bar: 'answer', yours: true, label: t('Your turn 9 · Upkeep', 'Tu turno 9 · Mantenimiento'), name: 'Ana', life: { you: 26, ana: 33, beto: 41, caro: 46 },
    large: [...LANDS], small: [{ name: 'Beto', shield: 1, cards: ['giant'] }, { name: 'Caro', shield: 1, cards: ['priest'] }], mine: [['tempest', ...MYROCKS, 'court'], MYLANDS],
    lines: [{ tone: 'act', title: t('Court of Ire: choose a target', 'Court of Ire: elige un objetivo'), detail: t('Tap Answer to choose', 'Toca Elegir para decidir'), on: '1,2,3,4,5' }], lineOn: '1,2,3,4,5',
    tab: `<span class="tabb">${t('Recap', 'Resumen')}</span>`, ...x }; },
};

// ─── A: the drop card ────────────────────────────────────────────────────────
const dc = (l, f, pic, title, who, ds, bad) => `<div class="dc ${bad ? 'bad' : ''}" ${on(f)}>${card(pic, l.w === 320 ? 34 : 40)}<div class="x"><b class="n">${title}</b><div class="who">${who}</div>${ds}</div></div>`;
const grid = (t, rows) => `<div class="gr">${rows.map((r) => `<b>${nm(t, r[0])}</b>${lf(r)}<span class="ds">${r[4] ? chg(t, r) : ''}</span>`).join('')}</div>`;
const recapA = (t, f, title, sub, rows, foot, q) => `<div class="dc rc" ${on(f)}><div class="ti">${title}<em>${sub}</em></div>${grid(t, rows)}<div class="ft ${q ? 'vq' : ''}">${foot}</div></div>`;
const shortA = (l, t, f) => `<div class="dc rc" ${on(f)}><div class="ti">${t('While you were away', 'Mientras no estabas')}<em>30 s</em></div>
<div class="rl">${card('celebrant', 18)}<span>${t('Ana cast Combat Celebrant', 'Ana lanzó Combat Celebrant')}</span></div>
<div class="rl">${card('priest', 18)}<span>Suture Priest (Caro) ${d('Ana', '−1')}</span></div>
<div class="rl">${card('goldspanA', 18)}<span>${t('Ana attacked Beto', 'Ana atacó a Beto')} ${d('Beto', '−4')}</span></div></div>`;
const A = {
  one: (l, w) => { const t = T(l); return S.one(l, w, { over: dc({ w }, '2', 'priest', 'Suture Priest', t("Caro's trigger", 'Se disparó · Caro'), deltas(l, { ana: '−1' })) }); },
  wipe: (l, w) => { const t = T(l); return S.wipe(l, w, { over: dc({ w }, '2', 'damnation', 'Damnation', t('Ana · 9 creatures died, 3 of them yours', 'Ana · murieron 9 criaturas, 3 tuyas'), '', true)
    + dc({ w }, '3', 'artist', 'Blood Artist ×9', 'Caro', deltas(l, DROP.artist), true) + dc({ w }, '4', 'cutthroat', 'Zulaport Cutthroat ×3', 'Beto', deltas(l, DROP.cut), true) }); },
  long: (l, w) => { const t = T(l); return S.long(l, w, { over: recapA(t, '2', t('While you were away', 'Mientras no estabas'), t('4 turns', '4 turnos'), LONG, t('Nothing waits for you', 'Nada te espera')) + tap('3', 120, 120) }); },
  short: (l, w) => { const t = T(l); return S.short(l, w, { over: shortA(l, t, '2') }); },
  ask: (l, w) => { const t = T(l); return S.ask(l, w, { over: tap('2', 90, 22) + recapA(t, '3', t('While you were away', 'Mientras no estabas'), t('3 turns', '3 turnos'), ASK, t('Waiting for you: choose a target', 'Te espera: elige un objetivo'), true) + tap('4', 120, 110) }); },
};
// ─── B: the running story ────────────────────────────────────────────────────
const mo = (f, nw, html) => `<div class="mo" ${on(f)} data-nw="${nw}">${html}</div>`;
const bp = (f, inner) => `<div class="bp" ${on(f)}>${inner}</div>`;
const longB = (t, rows, title, foot, q) => `<div class="ti">${title}</div><div style="font-size:12.5px;line-height:18px;margin-top:4px;color:var(--t2)">${rows.map((r) => (r[1] === r[2] ? '' : `<span style="white-space:nowrap"><b style="color:var(--tx)">${nm(t, r[0])}</b> ${r[1]} → ${r[2]}</span>`)).filter(Boolean).join(' · ')}${rows.filter((r) => r[3] === 'lost').map((r) => `<br>${t('You lost:', 'Perdiste:')} ${r[4]}`).join('')}${rows.some((r) => r[3] === 'new') ? `<br>${t('New:', 'Nuevo:')} ${rows.filter((r) => r[3] === 'new').map((r) => `${r[4]} (${nm(t, r[0])})`).join(', ')}` : ''}</div><div class="ft ${q ? 'vq' : ''}">${foot}</div>`;
const B = {
  one: (l, w) => { const t = T(l); return S.one(l, w, { over: bp('1,2', mo('1,2', '1', t('Your turn 5 ended', 'Terminó tu turno 5')) + mo('2', '2', `<b>Suture Priest</b> (Caro)${deltas(l, { ana: '−1' })}`)) }); },
  wipe: (l, w) => { const t = T(l); return S.wipe(l, w, { over: bp('2,3,4', mo('2,3,4', '2', `<b>Damnation</b> (Ana)<br>${t('9 creatures died, 3 yours', 'murieron 9 criaturas, 3 tuyas')}`) + mo('3,4', '3', `<b>Blood Artist ×9</b> (Caro)${deltas(l, DROP.artist)}`) + mo('4', '4', `<b>Zulaport Cutthroat ×3</b> (Beto)${deltas(l, DROP.cut)}`)) }); },
  long: (l, w) => { const t = T(l); return S.long(l, w, { over: bp('2', longB(t, LONG, t('20 min away · 4 turns', '20 min fuera · 4 turnos'), t('Nothing waits for you', 'Nada te espera'))) + tap('3', 120, 110) }); },
  short: (l, w) => { const t = T(l); return S.short(l, w, { over: bp('2', mo('2', '', t('<b>Ana</b> cast Combat Celebrant', '<b>Ana</b> lanzó Combat Celebrant')) + mo('2', '', `<b>Suture Priest</b> (Caro) ${d('Ana', '−1')}`) + mo('2', '2', `<b>Ana</b> ${t('attacked Beto', 'atacó a Beto')} ${d('Beto', '−4')}`)) }); },
  ask: (l, w) => { const t = T(l); return S.ask(l, w, { over: tap('2', 90, 22) + bp('3', longB(t, ASK, t('20 min away · 3 turns', '20 min fuera · 3 turnos'), t('Your turn. Choose a target.', 'Tu turno. Elige un objetivo.'), true)) + tap('4', 120, 100) }); },
};
// ─── C: on the players and the cards ─────────────────────────────────────────
const mk = (f, big, why) => `<div class="mk ${big[0] === '−' ? 'lo' : big[0] === '+' ? 'up2' : ''}" ${on(f)}>${big}<span>${why}</span></div>`;
const st = (f, x) => `<div class="st" ${on(f)}>${x}</div>`;
const skull = (n) => `☠ ${n}`;
const boardC = (t, w, f, title, rows, foot, q) => `<div class="sb" ${on(f)}><div class="ti">${title}</div>${rows.map((r) => `<div class="sr"><b>${nm(t, r[0])}</b>${lf(r)}<span class="ds">${chg(t, r)}</span>${r[5] ? card(r[5], 24) : ''}</div>`).join('')}<div class="ft ${q ? 'vq' : ''}">${foot}</div></div>`;
const C = {
  one: (l, w) => S.one(l, w, { chips: { ana: mk('2', '−1', 'Suture Priest') } }),
  wipe: (l, w) => S.wipe(l, w, { chips: {
    you: mk('2', skull(3), 'Damnation') + mk('3', '−5', 'Blood Artist') + mk('4', '−3', 'Zulaport Cutthroat'), ana: mk('2', skull(2), 'Damnation') + mk('3', '−4', 'Blood Artist') + mk('4', '−3', 'Zulaport Cutthroat'),
    beto: mk('2', skull(3), 'Damnation') + mk('4', '+3', 'Zulaport Cutthroat'), caro: mk('2', skull(1), 'Damnation') + mk('3', '+9', 'Blood Artist') + mk('4', '−3', 'Zulaport Cutthroat') },
    tagCaro: st('3', 'Blood Artist ×9'), tagBeto: st('4', 'Zulaport Cutthroat ×3') }),
  long: (l, w) => { const t = T(l); return S.long(l, w, { over: boardC(t, w, '2', t('4 turns while you were away', '4 turnos mientras no estabas'), LONG, t("Ana's turn 10 · nothing waits for you", 'Turno 10 de Ana · nada te espera')) + tap('3', 180, 130) }); },
  short: (l, w) => S.short(l, w, { cel: glow('celebrant', '2'), pr: glow('priest', '3'), gold: ['goldspanA', 'tapped gl" data-on="4'], chips: { ana: mk('2', T(l)('New', 'Nuevo'), 'Combat Celebrant') + mk('3', '−1', 'Suture Priest'), beto: mk('4', '−4', 'Goldspan Dragon') } }),
  ask: (l, w) => { const t = T(l); return S.ask(l, w, { over: tap('2', 90, 22) + boardC(t, w, '3', t('3 turns while you were away', '3 turnos mientras no estabas'), ASK, t('Your turn 9 · choose a target', 'Tu turno 9 · elige un objetivo'), true) + tap('4', 180, 120) }); },
};

// ─── What each step shows (ms, words) ────────────────────────────────────────
const TITLES = {
  one: ['One trigger', 'You are watching. The everyday case.'], wipe: ['Board wipe', 'You are watching. 9 creatures die and 12 triggers go off at once.'],
  long: ['Back after 20 minutes', 'You left on turn 6. It is now Ana’s turn 10.'], short: ['Back after 30 seconds', 'Same turn. Three things happened.'], ask: ['Back, and it is your turn', 'A question is already waiting for you.'],
};
const open = [900, 'You open the table.'], cast1 = [2200, 'Ana casts Combat Celebrant. The bottom line says so, as today.'], castW = [2200, 'Ana casts Damnation. The bottom line says so, as today.'];
const askSteps = (what) => [[3600, 'Nothing opens by itself. The question stays on the bottom line, and a small “Recap” button waits at the top.'], [900, 'You may tap Recap…'], [5200, what], [900, 'One tap closes it.'], [1200, 'The question never moved.']];
const longSteps = (what) => [open, [6500, what], [1000, 'One tap closes it. It also goes by itself after 12 seconds.'], [1200, 'The table, as it is now.']];
const DIRS = [
  { id: 'A', name: 'The drop card', set: A, pick: 'We recommend this one',
    text: 'A card drops in at the top, says one thing, and goes: picture, name, and who gained or lost life. When you come back, the same card tells you what you missed.',
    cost: 'Medium. One session.', risk: 'For a few seconds it covers the top of the other player’s board, which is mostly their lands. The recap covers more, until you tap it.',
    steps: { one: [cast1, [2800, 'Suture Priest triggers. It lights up on Caro’s board, and one card says what it did.'], [1300, 'The card fades. Nothing stays behind.']],
      wipe: [castW, [2600, 'First card: what the spell did. Nine deaths, one card.'], [2600, 'Second card: nine Blood Artist triggers, added up.'], [2600, 'Third card: three Zulaport Cutthroat triggers. Twelve triggers, two cards.'], [1200, 'Done, about 8 seconds in all.']],
      long: longSteps('A summary, not a replay: each player’s life then and now, what you lost, what is new.'), short: [open, [5200, 'The last three things on one card. It goes by itself.'], [1200, 'The table, as it is now.']],
      ask: askSteps('…and the same summary opens, away from the question.') } },
  { id: 'B', name: 'The running story', set: B,
    text: 'A small panel keeps the last three things that happened, newest at the bottom. You can look up late and still catch up.',
    cost: 'Medium. One session.', risk: 'It stays on the screen longer than the card, and it can feel like a second log above the line you already like.',
    steps: { one: [[2200, 'Ana casts Combat Celebrant. The panel still shows the last thing that happened.'], [2800, 'Suture Priest triggers. It joins the list, and its card lights up on Caro’s board.'], [1300, 'With nothing new, the panel folds away.']],
      wipe: [castW, [1500, 'What the spell did.'], [1500, 'Nine Blood Artist triggers, as one entry.'], [4500, 'Three Zulaport Cutthroat triggers, as one entry. All three stay readable together.'], [1200, 'With nothing new, the panel folds away.']],
      long: longSteps('The panel opens as a short summary in words.'), short: [open, [5200, 'The last three things, in order.'], [1200, 'It folds away.']], ask: askSteps('…and the summary opens, away from the question.') } },
  { id: 'C', name: 'On the players', set: C,
    text: 'No popup. The number lands on the player it happened to, and the card that caused it lights up. When you come back, a scoreboard shows then and now.',
    cost: 'Large. Two sessions.', risk: 'In a big moment you must look at four places at once. On a small phone the last player’s box is cut off, so part of it is lost.',
    steps: { one: [cast1, [2800, 'Suture Priest lights up on Caro’s board, and Ana’s box says −1.'], [1300, 'The mark fades.']],
      wipe: [castW, [2300, 'Each player’s box shows how many creatures they lost.'], [2300, 'Then what Blood Artist did. It is dead, so a gold tag on Caro’s board names it.'], [2300, 'Then Zulaport Cutthroat, with its tag on Beto’s board.'], [1200, 'The marks fade.']],
      long: longSteps('A scoreboard across the top: a row per player, with pictures of what changed.'), short: [open, [1900, 'Ana’s new creature lights up.'], [1900, 'Suture Priest lights up, and Ana’s box says −1.'], [1900, 'Goldspan Dragon lights up, and Beto’s box says −4.'], [1200, 'The marks fade.']],
      ask: askSteps('…and the scoreboard opens, away from the question.') } },
];
const STILL = { one: 2, wipe: 3, long: 2, short: 2, ask: 1 };
const fig = (D, k, l, w, id) => { const st = D.steps[k]; return `<figure class="fig f${w}" id="${id}" data-steps='${JSON.stringify(st).replaceAll("'", '&#39;')}' data-still="${D.id === 'B' && k === 'wipe' ? 4 : D.id === 'C' && k === 'short' ? 3 : STILL[k]}"><h3>${TITLES[k][0]}</h3><p class="wh">${TITLES[k][1]}</p>${phone(D.set[k](l, w))}<figcaption class="cap"></figcaption><div class="dots">${st.map((_, i) => `<button aria-label="Step ${i + 1}"></button>`).join('')}</div></figure>`; };
const dir = (D) => `<section id="${D.id}"><div class="dh"><div><h2>${D.id}. ${D.name}${D.pick ? `<span class="pick">${D.pick}</span>` : ''}</h2><p class="ds">${D.text}</p></div><div class="facts"><b>To build</b><span>${D.cost}</span><b>Main risk</b><span>${D.risk}</span></div></div>
${['en', 'es'].map((l) => `<div class="rowp ${l}-only">${Object.keys(TITLES).map((k) => fig(D, k, l, 375, `${D.id}-${k}-${l}`)).join('')}</div>`).join('')}
<div class="sub">${D.id} on a small phone, in Spanish</div><div class="rowp">${['wipe', 'long', 'ask'].map((k) => fig(D, k, 'es', 320, `${D.id}-${k}-small`)).join('')}</div></section>`;

const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Table recap directions</title><meta name="claude:search" content="Design board with three ways to show what happened on a virtual Commander card table: a card that drops in, a running story, and numbers on the players. Phone mock-ups that play, in English and Spanish, with the cost and risk of each and a recommendation."><style>${css('table.css', 'board.css')}</style></head><body><div class="pg">
<h1>What happened? Three ways to show it on the table</h1>
<p class="lead">All three play the same game, so you can compare them. The bottom line is the one you have today, unchanged. Pick a letter; you can also mix, for example “A, but with C’s scoreboard”.</p>
<div class="bar"><a href="#A">A. Drop card</a><a href="#B">B. Running story</a><a href="#C">C. On the players</a><a href="#all">Same in all three</a><span class="r"><button id="lang">En español</button><button id="play">Pause</button></span></div>
<div class="rec"><p><b>What we recommend: A.</b> It is the only one that tells you what happened, why, and who paid for it in one place, one thing at a time. It borrows C’s glow on the card that triggered. It leaves the screen empty when nothing is going on.</p><p>We would not build a second log, a replay of everything you missed, arrows flying across the table, or sounds.</p></div>
${DIRS.map(dir).join('')}
<section id="all"><h2>The same in all three</h2>
<div class="sw"><div><div class="sub">Two parts, two switches in the ••• menu</div><div class="men"><div><span>Show what happens<small>The live popup, while you watch. Off until you turn it on; the phone remembers.</small></span><i></i></div><div><span>Recap when I come back<small>On from the start.</small></span><i class="y"></i></div></div></div>
<div class="tw"><div class="sub">How it behaves</div><table>
<tr><th>You have a question or are being attacked</th><td>Nothing opens. Only the small Recap button is there.</td></tr>
<tr><th>You have priority to answer</th><td>The popup waits. Pass is never covered or delayed.</td></tr>
<tr><th>The same card triggers many times</th><td>One card with ×N and the life added up, however many.</td></tr>
<tr><th>Lands, taps, steps</th><td>Never shown. Only triggers, deaths, life and combat.</td></tr>
<tr><th>The bottom line already says it</th><td>The popup doesn’t announce it. It only says what came of it.</td></tr>
<tr><th>Somebody undoes</th><td>The popup goes at once.</td></tr>
<tr><th>Hidden cards</th><td>Only what your seat may see. A face-down card is “a face-down card”.</td></tr>
<tr><th>Reduced motion on the phone</th><td>It fades and doesn’t slide.</td></tr></table></div></div></section>
<footer><p>Mock-ups, not the app. The cards come from the app’s own screenshots. Blood Artist, Zulaport Cutthroat, Damnation, Grave Titan and Court of Ire had no picture at hand, so they are drawn as plain tiles.</p><p>The dots under each phone step through it by hand.</p></footer></div>
<script>
const q=new URLSearchParams(location.hash.slice(1).includes('=')?location.hash.slice(1):'');let playing=!q.has('still')&&!matchMedia('(prefers-reduced-motion:reduce)').matches;
const figs=[...document.querySelectorAll('.fig')].map(el=>({el,steps:JSON.parse(el.dataset.steps),els:[...el.querySelectorAll('[data-on]')],tb:el.querySelector('.tb'),cap:el.querySelector('.cap'),dots:[...el.querySelectorAll('.dots button')],n:0,t:0}));
function show(f,n){f.n=n;for(const e of f.els){e.classList.toggle('on',e.dataset.on.split(',').includes(String(n)));if(e.dataset.nw)e.classList.toggle('nw',+e.dataset.nw===n)}
if(f.tb.dataset.up)f.tb.classList.toggle('up',f.tb.dataset.up.split(',').includes(String(n)));f.cap.textContent=f.steps[n-1][1];f.dots.forEach((d,i)=>d.classList.toggle('now',i===n-1));clearTimeout(f.t);if(playing)f.t=setTimeout(()=>show(f,n%f.steps.length+1),f.steps[n-1][0])}
const lab=()=>{document.getElementById('play').textContent=playing?'Pause':'Play'};
figs.forEach(f=>{f.dots.forEach((d,i)=>d.onclick=()=>{playing=false;lab();figs.forEach(g=>clearTimeout(g.t));show(f,i+1)});show(f,playing?1:Math.min(f.steps.length,+(q.get('step')||f.el.dataset.still)))});lab();
document.getElementById('play').onclick=()=>{playing=!playing;lab();figs.forEach(f=>{clearTimeout(f.t);if(playing)show(f,f.n)})};
const L=document.getElementById('lang');const setL=es=>{document.body.classList.toggle('les',es);L.textContent=es?'In English':'En español'};L.onclick=()=>setL(!document.body.classList.contains('les'));if(q.get('lang')==='es')setL(true);
if(q.has('only'))document.querySelectorAll('.pg>*').forEach(e=>{if(e.id!==q.get('only'))e.style.display='none'});
</script></body></html>`;
fs.writeFileSync(new URL('../board.html', import.meta.url), html);
console.log(Math.round(html.length / 1024), 'KB');

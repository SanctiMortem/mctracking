/** Writes ../board.html: four directions, five situations each, in the app's look, playing. node docs/design/table-recap/src/board.mjs */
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
/** S2: turn 6 → turn 10 */ const LONG = [['you', 30, 24, 'lost', 'Dragon Tempest', 'tempest'], ['ana', 33, 30, 'new', 'Goldspan Dragon', 'goldspanA'], ['beto', 43, 41, 'new', 'Grave Titan', 'giant'], ['caro', 46, 52, 'new', 'Suture Priest', 'priest']];
/** S4: turn 6 → your turn 9 */ const ASK = [['you', 30, 28, 'lost', 'Dragon Tempest', 'tempest'], ['ana', 33, 31, '', '', ''], ['beto', 43, 41, 'new', 'Grave Titan', 'giant'], ['caro', 46, 52, 'new', 'Suture Priest', 'priest']];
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
    w, lang: l, who: 'ana', bar: 'dim', label: t("Ana's turn 10 · Main 2", 'Turno 10 de Ana · Principal 2'), name: 'Ana', life: { you: 24, ana: 30, beto: 41, caro: 52 },
    large: [...LANDS, [['goldspanA', 'tapped']]], small: [{ name: 'Beto', shield: 1, cards: ['giant'] }, { name: 'Caro', shield: 1, cards: ['priest'] }], mine: [MYROCKS, MYLANDS], ...x }; },
  // Back after 30 seconds, still Ana's turn 6.
  short: (l, w, x) => { const t = T(l); return {
    w, lang: l, who: 'ana', bar: 'dim', label: t("Ana's turn 6 · Main 2", 'Turno 6 de Ana · Principal 2'), name: 'Ana', life: { you: 38, ana: 39, beto: 36, caro: 40 },
    large: [...LANDS, ['shinobi', x.gold ?? ['goldspanA', 'tapped'], x.cel ?? 'celebrant']],
    small: [{ name: 'Beto', shield: 3, cards: ['b2', 'b3', 'cutthroat'] }, { name: 'Caro', shield: 2, cards: ['artist', x.pr ?? 'priest'], tag: x.tagCaro }],
    mine: [['shaman', 'atarka', 'tyrant'], ['tempest', ...MYROCKS], MYLANDS], ...x }; },
  // Back, your turn 9, a question waiting.
  ask: (l, w, x) => { const t = T(l); return {
    w, lang: l, who: '', meAct: true, bar: 'answer', yours: true, label: t('Your turn 9 · Upkeep', 'Tu turno 9 · Mantenimiento'), name: 'Ana', life: { you: 28, ana: 31, beto: 41, caro: 52 },
    large: [...LANDS], small: [{ name: 'Beto', shield: 1, cards: ['giant'] }, { name: 'Caro', shield: 1, cards: ['priest'] }], mine: [[...MYROCKS, 'court'], MYLANDS],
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

// ─── D: the board acts it out ────────────────────────────────────────────────
/** A card with states by step: liv (there), hot (did it), bad (hit, dying), ghost (gone, still triggers), atk (attacks), up (attacks upwards). */
const fx = (n, states, x) => [n, `fx" ${x ? `data-x="${x}" ` : ''}data-fx="${states}`];
const seq = (...p) => p.map(([v, f]) => `<span class="swp" ${on(f)}>${v}</span>`).join('');
const say = (f, who, what, ds = '', skip = '') => `<div class="say" ${on(f)}><span><b>${who}</b> ${what}</span>${ds}${skip ? `<em>${skip}</em>` : ''}</div>`;
const spell = (f, n, side) => `<div class="cast ${side}" ${on(f)}>${card(n, 76)}</div>`;
const dimmer = (f) => `<div class="dimr" ${on(f)}></div>`;
const frameR = (f) => `<div class="rpl" ${on(f)}></div>`;
/** on, from, to, what the number says; tone r hurts, g gains, y does something to it. */
const ar = (o, from, to, n, tone = 'r') => ({ on: o, from, to, n, tone });
const all = (n) => Array.from({ length: n }, (_, i) => i + 1).join(',');
const DRAIN = (f, src, o) => Object.entries(o).map(([k, n]) => ar(f, src, `p:${k}`, n, n[0] === '+' ? 'g' : 'r'));
/** What happened while you were away, on the board you left. From step a; up to Goldspan Dragon when full. */
const story = (l, w, a, full, x) => { const t = T(l), s = (i) => a + i, from = (i, to) => Array.from({ length: to - s(i) + 1 }, (_, j) => s(i) + j).join(','), end = x.end, skip = t('Skip', 'Saltar');
  const pre = a > 1 ? Array.from({ length: a - 1 }, (_, j) => j + 1).join(',') + ',' : '', post = `,${end}`;
  const span = (i, j) => Array.from({ length: j - i + 1 }, (_, k) => s(i) + k).join(',');
  const last = full ? 6 : 4, tn = (n, who, en, es) => t(`${who} turn ${n}${en}`, `Turno ${n} de ${es}`);
  const lb = (n, who) => t(`${who}'s turn ${n}`, `Turno ${n} de ${who}`);
  const now = x.now;
  return {
    whoF: { ana: full ? `${s(0)},${span(5, 6)}${post}` : `${s(0)}`, beto: `${s(1)}`, caro: span(2, 4) }, who: '',
    label: seq(...(pre ? [[now, pre.slice(0, -1)]] : []), [lb(6, 'Ana'), `${s(0)}`], [lb(7, 'Beto'), `${s(1)}`], [lb(8, 'Caro'), span(2, 4)], ...(full ? [[lb(10, 'Ana'), span(5, 6)]] : []), [now, `${end}`]),
    life: {
      you: seq(...(full ? [[30, span(0, 2)], [28, span(3, 5)], [24, `${s(6)}${post}`]] : [[30, span(0, 2)], [28, `${pre}${span(3, 4)}${post}`]])),
      ana: seq(...(full ? [[33, span(0, 2)], [31, span(3, 4)], [30, `${span(5, 6)}${post}`]] : [[33, span(0, 2)], [31, `${pre}${span(3, 4)}${post}`]])),
      beto: seq([43, span(0, 2)], [41, `${pre}${span(3, last)}${post}`]), caro: seq([46, span(0, 2)], [52, `${pre}${span(3, last)}${post}`]) },
    large: full ? [...LANDS, [fx('goldspanA', `liv:${span(5, 6)}${post};hot:${s(5)};atk:${s(6)};tapd:${end}`)]] : LANDS,
    small: [{ name: 'Beto', shield: seq([0, `${s(0)}`], [1, `${pre}${span(1, last)}${post}`]), cards: [fx('giant', `liv:${pre}${span(1, last)}${post};hot:${s(1)}`)] },
      { name: 'Caro', shield: seq([0, span(0, 3)], [1, `${pre}${span(4, last)}${post}`]), cards: [fx('priest', `liv:${pre}${span(4, last)}${post};hot:${s(4)}${full ? `,${s(5)}` : ''}`)] }],
    mine: [[fx('tempest', `liv:${span(0, 2)};bad:${s(2)};out:${pre}${span(3, last)}${post}`), ...MYROCKS, ...(full ? [] : ['court'])], MYLANDS],
    over: dimmer(span(1, last)) + frameR(span(0, last))
      + say(`${s(0)}`, t('You left here', 'Te fuiste aquí'), t('· turn 6', '· turno 6'), '', skip)
      + say(`${s(1)}`, 'Beto', t('casts Grave Titan', 'lanza Grave Titan'), '', skip)
      + say(`${s(2)}`, 'Vindicate', t('destroys Dragon Tempest', 'destruye Dragon Tempest'), '', skip)
      + say(`${s(3)}`, 'Exsanguinate', t('takes 2 from each', 'quita 2 a cada uno'), '', skip)
      + say(`${s(4)}`, 'Caro', t('casts Suture Priest', 'lanza Suture Priest'), '', skip)
      + (full ? say(`${s(5)}`, 'Suture Priest', t('(Caro) triggers', '(Caro) se dispara'), '', skip) + say(`${s(6)}`, 'Goldspan Dragon', t('attacks you', 'te ataca'), '', skip) : '')
      + spell(`${s(2)}`, 'vindicate', 'caro') + spell(`${s(3)}`, 'exsang', 'caro') + (x.over ?? ''),
    chips: x.chips,
    arr: [ar(`${s(2)}`, 'cast', 'k:tempest', '', 'r'), ...DRAIN(`${s(3)}`, 'cast', { you: '−2', ana: '−2', beto: '−2', caro: '+6' }),
      ...(full ? [ar(`${s(5)}`, 'k:priest', 'p:ana', '−1'), ar(`${s(6)}`, 'k:goldspanA', 'p:you', '−4')] : [])] }; };
const then = (f, r) => (r[1] === r[2] ? '' : `<div class="mk ${r[2] < r[1] ? 'lo' : 'up2'}" ${on(f)}>${r[2] < r[1] ? '−' : '+'}${Math.abs(r[2] - r[1])}<span>${r[1]} → ${r[2]}</span></div>`);
const ends = (f, rows) => Object.fromEntries(rows.map((r) => [r[0], then(f, r)]));
const ACT = {
  one: (l, w) => { const t = T(l); return S.one(l, w, {
    large: [...LANDS, ['shinobi', 'goldspanA', fx('celebrant', 'liv:2,3')]], small: [{ name: 'Beto', shield: 3, cards: ['b2', 'b3', 'cutthroat'] }, { name: 'Caro', shield: 2, cards: ['artist', fx('priest', 'liv:1,2,3;hot:2')] }],
    over: dimmer('2') + say('2', 'Suture Priest', t('(Caro) triggers', '(Caro) se dispara')), arr: [ar('2', 'k:priest', 'p:ana', '−1')] }); },
  wipe: (l, w) => { const t = T(l), k = (n) => fx(n, 'liv:1,2;bad:2'); const seqL = (a, b, c, e) => seq([a, '1,2'], [b, '3'], [c, e]); return S.wipe(l, w, {
    life: { you: seqL(38, 33, 30, '4,5'), ana: seqL(40, 36, 33, '4,5'), beto: seqL(40, 40, 43, '4,5'), caro: seqL(40, 49, 46, '4,5') },
    large: [...LANDS, [k('shinobi'), k('celebrant')]],
    small: [{ name: 'Beto', shield: seq([3, '1,2'], [0, '3,4,5']), cards: [k('b2'), k('b3'), fx('cutthroat', 'liv:1,2,4;bad:2;ghost:4', '×3')] }, { name: 'Caro', shield: seq([1, '1,2'], [0, '3,4,5']), cards: [fx('artist', 'liv:1,2,3;bad:2;ghost:3', '×9')] }],
    mine: [[k('shaman'), k('atarka'), k('tyrant')], ['tempest', ...MYROCKS], MYLANDS],
    over: dimmer('2,3,4') + `<i class="wave" ${on('2')}></i>` + spell('2', 'damnation', 'ana') + say('2', 'Damnation', t('kills 9 creatures', 'mata 9 criaturas')) + say('3', 'Blood Artist ×9', t('drains you and Ana', 'les quita a ti y a Ana')) + say('4', 'Zulaport Cutthroat ×3', t('drains the rest', 'quita al resto')),
    arr: [...DRAIN('3', 'k:artist', DROP.artist), ...DRAIN('4', 'k:cutthroat', DROP.cut)] }); },
  long: (l, w) => { const t = T(l); return S.long(l, w, story(l, w, 1, true, { end: 8, now: t("Ana's turn 10 · Main 2", 'Turno 10 de Ana · Principal 2'), chips: ends('8', LONG), over: say('8', t('Now.', 'Ahora.'), t('Nothing waits for you', 'Nada te espera')) })); },
  short: (l, w) => { const t = T(l); return S.short(l, w, {
    life: { you: 38, ana: seq([40, '1'], [39, '2,3,4']), beto: seq([40, '1,2'], [36, '3,4']), caro: 40 },
    large: [...LANDS, ['shinobi', fx('goldspanA', 'liv:1,2,3,4;atk:3;tapd:4'), fx('celebrant', 'liv:2,3,4;hot:2')]], small: [{ name: 'Beto', shield: 3, cards: ['b2', 'b3', 'cutthroat'] }, { name: 'Caro', shield: 2, cards: ['artist', fx('priest', 'liv:1,2,3,4;hot:2')] }],
    over: frameR('1,2,3') + dimmer('2,3') + say('1', t('30 seconds ago', 'Hace 30 segundos'), '', '', t('Skip', 'Saltar')) + say('2', 'Suture Priest', t('(Caro) triggers', '(Caro) se dispara'), '', t('Skip', 'Saltar')) + say('3', 'Goldspan Dragon', t('attacks Beto', 'ataca a Beto'), '', t('Skip', 'Saltar')),
    arr: [ar('2', 'k:priest', 'p:ana', '−1'), ar('3', 'k:goldspanA', 'p:beto', '−4')] }); },
  ask: (l, w) => { const t = T(l), x = story(l, w, 3, false, { end: 8, now: t('Your turn 9 · Upkeep', 'Tu turno 9 · Mantenimiento'), chips: ends('8', ASK), over: tap('2', 90, 22) }); return S.ask(l, w, { ...x, who: '',
    tab: `<span class="tabb hid" data-on="1,2,8">${t('Recap', 'Resumen')}</span>`, yours: false, yF: '1,2,8',
    lines: [{ tone: 'act', title: t('Court of Ire: choose a target', 'Court of Ire: elige un objetivo'), detail: t('Tap Answer to choose', 'Toca Elegir para decidir'), on: all(8) }], lineOn: all(8) }); },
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
  { id: 'D', name: 'The board acts it out', set: ACT, pick: 'Drawn after your note',
    text: 'The card that did it lifts up, arrows go to whoever it hit, and the number lands there. Creatures die where they stood. When you come back, the board starts as you left it and plays the moments that mattered.',
    cost: 'Large. Two sessions for watching live and short absences. One more, with a small server change, for the replay after a long absence.', risk: 'It takes time: about 2 seconds per moment, up to 15 after a long absence. During a replay the board shows the past, so it wears a gold frame, and one tap jumps to now.',
    steps: { one: [cast1, [2600, 'The table dims. Suture Priest lifts up, an arrow goes to Ana, and −1 lands on her box.'.replace('her box', 'that box')], [1300, 'Back to normal. Nothing stays behind.']],
      wipe: [castW, [2600, 'Damnation shows large over Ana’s board, and the nine creatures die where they stood.'], [2600, 'Blood Artist comes back as a ghost, ×9: red arrows to who loses life, green to who gains.'], [2600, 'Then Zulaport Cutthroat, ×3, the same way.'], [1300, 'Done, about 8 seconds in all.']],
      long: [[1500, 'The board as you left it, in a gold frame. Tap anywhere to skip.'], [1900, 'Turn 7. Beto’s Grave Titan arrives.'], [2300, 'Turn 8. Caro’s Vindicate destroys your Dragon Tempest.'], [2400, 'Still turn 8. Caro’s Exsanguinate takes 2 from everybody else, and Caro gains 6.'], [1700, 'Caro’s Suture Priest arrives.'], [2300, 'Turn 10. Ana’s Goldspan Dragon arrives, and Suture Priest takes 1 from Ana.'], [2300, 'Goldspan Dragon attacks you for 4.'], [3200, 'Now. The frame goes, and each box says what changed in total.']],
      short: [[1300, 'The board as it was 30 seconds ago.'], [2400, 'Combat Celebrant arrives, and Suture Priest takes 1 from Ana.'], [2400, 'Goldspan Dragon attacks Beto for 4.'], [1500, 'Now. The gold frame is gone.']],
      ask: [[3200, 'Nothing plays by itself. The question stays, and a small “Recap” button waits at the top.'], [900, 'You may tap Recap…'], [1400, '…and the replay starts where you left. The question stays on the bottom line all the time.'], [1900, 'Turn 7. Beto’s Grave Titan arrives.'], [2300, 'Turn 8. Vindicate destroys your Dragon Tempest.'], [2400, 'Exsanguinate takes 2 from everybody else.'], [1700, 'Suture Priest arrives.'], [3000, 'Now, with your question still waiting.']] } },
  { id: 'A', name: 'The drop card', set: A,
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
const STILLD = { one: 2, wipe: 3, long: 4, short: 2, ask: 1 };
const STILL = { one: 2, wipe: 3, long: 2, short: 2, ask: 1 };
const fig = (D, k, l, w, id) => { const st = D.steps[k]; const sc = D.set[k](l, w); return `<figure class="fig f${w}" id="${id}" data-arr='${JSON.stringify(sc.arr ?? [])}' data-steps='${JSON.stringify(st).replaceAll("'", '&#39;')}' data-still="${D.id === 'D' ? STILLD[k] : D.id === 'B' && k === 'wipe' ? 4 : D.id === 'C' && k === 'short' ? 3 : STILL[k]}"><h3>${TITLES[k][0]}</h3><p class="wh">${TITLES[k][1]}</p>${phone(sc)}<figcaption class="cap"></figcaption><div class="dots">${st.map((_, i) => `<button aria-label="Step ${i + 1}"></button>`).join('')}</div></figure>`; };
const dir = (D) => `<section id="${D.id}"><div class="dh"><div><h2>${D.id}. ${D.name}${D.pick ? `<span class="pick">${D.pick}</span>` : ''}</h2><p class="ds">${D.text}</p></div><div class="facts"><b>To build</b><span>${D.cost}</span><b>Main risk</b><span>${D.risk}</span></div></div>
${['en', 'es'].map((l) => `<div class="rowp ${l}-only">${Object.keys(TITLES).map((k) => fig(D, k, l, 375, `${D.id}-${k}-${l}`)).join('')}</div>`).join('')}
<div class="sub">${D.id} on a small phone, in Spanish</div><div class="rowp">${['wipe', 'long', 'ask'].map((k) => fig(D, k, 'es', 320, `${D.id}-${k}-small`)).join('')}</div></section>`;

const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Table recap directions</title><meta name="claude:search" content="Design board with four ways to show what happened on a virtual Commander card table: the board acting it out with arrows, a card that drops in, a running story, and numbers on the players. Phone mock-ups that play, in English and Spanish, with the cost and risk of each."><style>${css('table.css', 'board.css')}</style></head><body><div class="pg">
<h1>What happened? The board shows you</h1>
<p class="lead">D is new, drawn after you said you like C with arrows, highlights and a recreation on the board. The first three are below it, to compare. The bottom line is the one you have today, unchanged.</p>
<div class="bar"><a href="#D">D. The board acts it out</a><a href="#A">A. Drop card</a><a href="#B">B. Running story</a><a href="#C">C. On the players</a><a href="#all">Same in all of them</a><span class="r"><button id="lang">En español</button><button id="play">Pause</button></span></div>
<div class="rec"><p><b>What the arrows mean.</b> Red: loses life or is destroyed. Green: gains life. Gold ring: the card that did it. Dashed card: it already died, but its trigger still counts.</p><p><b>What keeps it calm.</b> One moment at a time, the same trigger many times is one moment with ×N, and one line in the middle says it in words. After a long absence it plays the six moments that mattered most, not everything.</p></div>
${DIRS.map(dir).join('')}
<section id="all"><h2>The same in all of them</h2>
<div class="sw"><div><div class="sub">Two parts, two switches in the ••• menu</div><div class="men"><div><span>Show what happens<small>While you watch. Off until you turn it on; the phone remembers.</small></span><i></i></div><div><span>Recap when I come back<small>On from the start.</small></span><i class="y"></i></div></div></div>
<div class="tw"><div class="sub">How it behaves</div><table>
<tr><th>You have a question or are being attacked</th><td>Nothing opens. Only the small Recap button is there.</td></tr>
<tr><th>You have priority to answer</th><td>It waits. Pass is never covered or delayed.</td></tr>
<tr><th>The same card triggers many times</th><td>Shown once, with ×N and the life added up, however many.</td></tr>
<tr><th>Lands, taps, steps</th><td>Never shown. Only triggers, deaths, life and combat.</td></tr>
<tr><th>The bottom line already says it</th><td>It isn’t announced twice. Only what came of it is shown.</td></tr>
<tr><th>Somebody undoes</th><td>It stops at once.</td></tr>
<tr><th>Hidden cards</th><td>Only what your seat may see. A face-down card is “a face-down card”.</td></tr>
<tr><th>Reduced motion on the phone</th><td>It fades. Nothing slides, and arrows appear already drawn.</td></tr></table></div></div></section>
<footer><p>Mock-ups, not the app. The cards come from the app’s own screenshots. Blood Artist, Zulaport Cutthroat, Damnation, Grave Titan, Vindicate, Exsanguinate and Court of Ire had no picture at hand, so they are drawn as plain tiles.</p><p>The dots under each phone step through it by hand.</p></footer></div>
<script>
const q=new URLSearchParams(location.hash.slice(1).includes('=')?location.hash.slice(1):'');let playing=!q.has('still')&&!matchMedia('(prefers-reduced-motion:reduce)').matches;
const figs=[...document.querySelectorAll('.fig')].map(el=>({el,steps:JSON.parse(el.dataset.steps),els:[...el.querySelectorAll('[data-on]')],tb:el.querySelector('.tb'),ph:el.querySelector('.ph'),arr:JSON.parse(el.dataset.arr),fx:[...el.querySelectorAll('[data-fx]')].map(e=>[e,e.dataset.fx.split(';').map(x=>{const [c,v]=x.split(':');return [c,v.split(',')]})]),cap:el.querySelector('.cap'),dots:[...el.querySelectorAll('.dots button')],n:0,t:0}));
function arrows(f,n){const ph=f.ph;ph.querySelectorAll('.arw,.num').forEach(e=>e.remove());ph.querySelectorAll('.hitr,.hitg').forEach(e=>e.classList.remove('hitr','hitg'));
const list=f.arr.filter(a=>a.on.split(',').includes(String(n)));if(!list.length)return;const R=ph.getBoundingClientRect(),W=ph.offsetWidth,small=W<340;
const box=e=>{const r=e.getBoundingClientRect();return{l:r.left-R.left,t:r.top-R.top,w:r.width,h:r.height,x:r.left-R.left+r.width/2,y:r.top-R.top+r.height/2}};
const find=k=>{const [a,b]=k.split(':');if(a==='cast')return [...ph.querySelectorAll('.cast')].find(e=>e.dataset.on.split(',').includes(String(n)));if(a==='k')return ph.querySelector('.lg [data-k="'+b+'"],.sd [data-k="'+b+'"],.mn [data-k="'+b+'"]');if(b==='you')return ph.querySelector('.me');return small&&b==='caro'?ph.querySelector('.sm[data-s=caro]'):ph.querySelector('.ch[data-c='+b+']')};
const NS='http://www.w3.org/2000/svg',svg=document.createElementNS(NS,'svg');svg.setAttribute('class','arw');ph.append(svg);
list.forEach((a,i)=>{const F=find(a.from),E=find(a.to),s=box(F),e=box(E),pl=a.to[0]==='p',inS=E.classList.contains('sm'),wait=i*90;
if(pl)E.classList.add(a.tone==='g'?'hitg':'hitr');let ex=e.x,ey=pl?e.t+e.h+13:e.y,nx=e.x,ny=e.t+e.h;if(inS){nx=e.x+6;ny=e.t+e.h-26;ex=nx-24;ey=ny}
const own=inS&&(E.contains(F)||a.from==='cast'&&a.tone==='g');
if(!own){const dx=ex-s.x,dy=ey-s.y,L=Math.hypot(dx,dy)||1,bend=Math.min(34,L*.16)*(dx>=0?-1:1);const cx=(s.x+ex)/2-dy/L*bend,cy=(s.y+ey)/2+dx/L*bend;
const a2=Math.atan2(ey-cy,ex-cx),tip=0,tx=ex-Math.cos(a2)*tip,ty=ey-Math.sin(a2)*tip,bx=tx-Math.cos(a2)*11,by=ty-Math.sin(a2)*11;
const p='M'+s.x+' '+s.y+'Q'+cx+' '+cy+' '+bx+' '+by,h='M'+tx+' '+ty+'L'+(bx-Math.sin(a2)*8-Math.cos(a2)*4)+' '+(by+Math.cos(a2)*8-Math.sin(a2)*4)+'L'+(bx+Math.sin(a2)*8-Math.cos(a2)*4)+' '+(by-Math.cos(a2)*8-Math.sin(a2)*4)+'Z';
for(const [d,c] of [[p,'sh'],[p,'ln2 '+a.tone],[h,'hd2 '+a.tone]]){const q=document.createElementNS(NS,'path');q.setAttribute('d',d);q.setAttribute('class',c);q.setAttribute('pathLength','1');q.style.animationDelay=(wait+(c[0]==='h'?330:0))+'ms';svg.append(q)}}
if(a.n){const b=document.createElement('div');b.className='num '+a.tone;b.textContent=a.n;b.style.left=nx+'px';b.style.top=ny+'px';b.style.animationDelay=wait+380+'ms';ph.append(b)}})}
function show(f,n){f.n=n;for(const e of f.els){e.classList.toggle('on',e.dataset.on.split(',').includes(String(n)));if(e.dataset.nw)e.classList.toggle('nw',+e.dataset.nw===n)}
for(const [e,m] of f.fx)for(const [c,v] of m)e.classList.toggle(c,v.includes(String(n)));arrows(f,n);\nif(f.tb.dataset.up)f.tb.classList.toggle('up',f.tb.dataset.up.split(',').includes(String(n)));f.cap.textContent=f.steps[n-1][1];f.dots.forEach((d,i)=>d.classList.toggle('now',i===n-1));clearTimeout(f.t);if(playing)f.t=setTimeout(()=>show(f,n%f.steps.length+1),f.steps[n-1][0])}
const lab=()=>{document.getElementById('play').textContent=playing?'Pause':'Play'};
figs.forEach(f=>{f.dots.forEach((d,i)=>d.onclick=()=>{playing=false;lab();figs.forEach(g=>clearTimeout(g.t));show(f,i+1)});show(f,playing?1:Math.min(f.steps.length,+(q.get('step')||f.el.dataset.still)))});lab();
document.getElementById('play').onclick=()=>{playing=!playing;lab();figs.forEach(f=>{clearTimeout(f.t);if(playing)show(f,f.n)})};
const L=document.getElementById('lang');const setL=es=>{document.body.classList.toggle('les',es);L.textContent=es?'In English':'En español'};L.onclick=()=>setL(!document.body.classList.contains('les'));if(q.get('lang')==='es')setL(true);
if(q.has('only'))document.querySelectorAll('.pg>*').forEach(e=>{if(e.id!==q.get('only'))e.style.display='none'});
</script></body></html>`;
fs.writeFileSync(new URL('../board.html', import.meta.url), html);
console.log(Math.round(html.length / 1024), 'KB');

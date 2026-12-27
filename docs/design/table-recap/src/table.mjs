/** The table as the app draws it today, for the mock-ups: cards cut from the app's own screenshots, the rest redrawn. */
const A = { x5: [41, 134, 227, 321, 413], x4: [88, 182, 275, 368] };
const M = [94, 177, 260, 343, 426, 509, 592], P = [137, 220, 303, 386, 469, 552], L = [11, 94, 177, 260, 343, 426, 509];
const at = (sheet, x, y, w, h) => ({ sheet, x, y, w, h });
export const C = {
  // Ana
  badlands: at('t', A.x4[0], 250, 71, 103), choked: at('t', A.x4[1], 250, 71, 103), cata: at('t', A.x4[2], 250, 71, 103), aisle: at('t', A.x4[3], 250, 71, 103),
  mountain: at('t', A.x5[0], 364, 73, 104), summit: at('t', A.x5[1], 364, 73, 104), tower: at('t', A.x5[2], 364, 73, 104), bluffs: at('t', A.x5[3], 364, 73, 104), arena: at('t', A.x5[4], 364, 73, 104),
  ring: at('t', A.x4[0], 484, 72, 104), signet: at('t', A.x4[1], 484, 72, 104), greaves: at('t', A.x4[2], 484, 72, 104), mirror: at('t', A.x4[3], 484, 72, 104),
  shinobi: at('t', A.x5[0], 603, 74, 104), goldspanA: at('t', A.x5[1], 603, 74, 104), celebrant: at('t', A.x5[3], 603, 74, 104), strix: at('t', A.x5[4], 603, 74, 104), infiltrator: at('t', A.x5[3], 717, 74, 104),
  // you
  shaman: at('t', M[0], 905, 66, 93), hierarch: at('t', M[1], 905, 66, 93), hoarder: at('t', M[2], 905, 66, 93), goldspan: at('t', M[3], 905, 66, 93), atarka: at('t', M[4], 905, 66, 93), tyrant: at('t', M[5], 905, 66, 93), lathliss: at('t', M[6], 905, 66, 93),
  tempest: at('t', P[0], 1012, 65, 92), oath: at('t', P[1], 1012, 65, 92), myring: at('t', P[2], 1012, 65, 92), mysignet: at('t', P[3], 1012, 65, 92), mygreaves: at('t', P[4], 1012, 65, 92), amulet: at('t', P[5], 1012, 65, 92),
  priest: at('t', 21, 1397, 59, 82),
  l0: at('t', L[0], 1119, 65, 92), l1: at('t', L[1], 1119, 65, 92), l2: at('t', L[2], 1119, 65, 92), l3: at('t', L[3], 1119, 65, 92), l4: at('t', L[4], 1119, 65, 92), l5: at('t', L[5], 1119, 65, 92), l6: at('t', L[6], 1119, 65, 92),
  // Beto, Caro: the little pictures of the small boards
  b1: at('t', 540, 272, 54, 61), b2: at('t', 600, 272, 54, 61), b3: at('t', 660, 272, 54, 61), b4: at('t', 540, 338, 54, 61), b5: at('t', 600, 338, 54, 61),
  c1: at('t', 540, 580, 54, 61), c2: at('t', 600, 580, 54, 61), c3: at('t', 660, 580, 54, 61), c4: at('t', 540, 646, 54, 61),
};
const SHEET = { t: [750, 1624] };
/** Cards with no picture in the screenshots: a plain drawn tile. */
const DRAWN = {
  artist: ['#4a1220', '#c23b4e', '<path d="M20 9c6 9 9 13 9 18a9 9 0 0 1-18 0c0-5 3-9 9-18z" fill="#ff9aa6"/>', '0/1'],
  cutthroat: ['#1d2430', '#59677f', '<path d="M10 32 29 11l2 2-17 21z M9 30l6 6" stroke="#dfe8f7" stroke-width="2" fill="#dfe8f7"/>', '1/1'],
  damnation: ['#15101f', '#6a4fa3', '<circle cx="20" cy="22" r="9" fill="none" stroke="#d9c8ff" stroke-width="2.5"/><path d="M20 5v8M20 31v8M3 22h8M29 22h8M8 10l6 6M32 10l-6 6M8 34l6-6M32 34l-6-6" stroke="#d9c8ff" stroke-width="2"/>', ''],
  bolt: ['#3a1510', '#d2572f', '<path d="M23 5 10 25h9l-3 15 14-21h-9z" fill="#ffd27a"/>', ''],
  court: ['#3a1510', '#b5562a', '<path d="M8 30V14l6 6 6-12 6 12 6-6v16z" fill="#ffd27a"/>', ''],
  vindicate: ['#2a2418', '#a08a52', '<path d="M20 3l3.500 5v19h-7V8zM10 27h20v3.500H10zM18 30.500h4V38h-4z" fill="#fff3cf" transform="rotate(35 20 21)"/>', ''],
  exsang: ['#2a0c14', '#8f1f35', '<path d="M11 8c4 6 6 9 6 12a6 6 0 0 1-12 0c0-3 2-6 6-12zM28 16c5 7 7 11 7 14a7 7 0 0 1-14 0c0-3 2-7 7-14z" fill="#ff9aa6"/>', ''],
  giant: ['#17301d', '#4d8a55', '<path d="M8 38 20 10l12 28z" fill="#bfe6b8"/>', '6/6'],
};
export function card(name, w, cls = '') {
  const c = C[name];
  if (!c) {
    const [a, b, g, pt] = DRAWN[name];
    return `<i data-k="${name}" class="cd dr ${cls}" style="width:${w}px;height:${Math.round(w * 1.4)}px;background:linear-gradient(160deg,${b},${a})"><svg viewBox="0 0 40 56">${g}<path d="M4 42h32M4 47h24" stroke="#fff" stroke-opacity=".35" stroke-width="2"/></svg>${pt && w > 24 ? `<b>${pt}</b>` : ''}</i>`;
  }
  const k = w / c.w, [sw, sh] = SHEET[c.sheet];
  return `<i data-k="${name}" class="cd ${cls}" style="width:${w}px;height:${(c.h * k).toFixed(1)}px;background-image:var(--${c.sheet});background-size:${(sw * k).toFixed(1)}px ${(sh * k).toFixed(1)}px;background-position:${(-c.x * k).toFixed(1)}px ${(-c.y * k).toFixed(1)}px"></i>`;
}
export const row = (names, w, gap) => `<div class="rw" style="gap:${gap}px">${names.map((n) => (Array.isArray(n) ? card(n[0], w, n[1]) : card(n, w))).join('')}</div>`;
const I = {
  heart: '<svg width="15" height="14" viewBox="0 0 24 22"><path d="M12 20S2 14 2 7.5A5 5 0 0 1 12 5a5 5 0 0 1 10 2.500C22 14 12 20 12 20z" fill="none" stroke="#e9c400" stroke-width="2.4"/></svg>',
  undo: '<svg width="20" height="20" viewBox="0 0 24 24"><path d="M4 4v6h6M4.500 10a8.500 8.500 0 1 1-1 5" fill="none" stroke="#e8ecf4" stroke-width="2.200" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  shield: '<svg width="9" height="11" viewBox="0 0 20 24"><path d="M10 2 18 5v7c0 5-4 8-8 10-4-2-8-5-8-10V5z" fill="none" stroke="#b6c7e8" stroke-width="2.200"/></svg>',
  bolt: '<svg width="13" height="14" viewBox="0 0 24 24"><path d="M13 3 5 14h6l-1 7 8-11h-6z" fill="none" stroke="#e8ecf4" stroke-width="2.200" stroke-linejoin="round"/></svg>',
  cross: '<svg width="20" height="20" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8.500" fill="none" stroke="#e8ecf4" stroke-width="2.200"/><path d="M12 3.500v5M12 15.500v5M3.500 12h5M15.500 12h5" stroke="#e8ecf4" stroke-width="2.200"/></svg>',
};
export const ICON = I;
const W = {
  en: { cards: 'cards', turn: 'turn', act: 'to act', lands: 'lands', hand: 'Hand', cmd: 'Commander', passTurn: 'Pass<br>this turn', pass: 'Pass', ask: 'Ask me', end: 'End turn', next: 'Next step', nextTo: 'to combat', log: 'Log ›', answer: 'Answer', undo: 'Undo' },
  es: { cards: 'cartas', turn: 'turno', act: 'decide', lands: 'tierras', hand: 'Mano', cmd: 'Comandante', passTurn: 'Pasar<br>turno', pass: 'Pasar', ask: 'Avísame', end: 'Fin de<br>turno', next: 'Avanzar', nextTo: 'a combate', log: 'Registro ›', answer: 'Elegir', undo: 'Deshacer' },
};
/** The event line exactly as EventLine.tsx draws it (58 points, 30 point card, 14/12 point words, one button). */
export const line = (l, lang) => `<div class="ln ${l.tone ?? ''}"${l.on ? ` data-on="${l.on}"` : ''}>${l.card ? card(l.card, 30) : ''}<div class="lw"><b>${l.title}</b><span>${l.detail}</span></div><em>${l.button ?? W[lang].log}</em></div>`;
/**
 * o: { w: 375|320, lang, life: {you,ana,beto,caro}, hands, who: 'ana'… whose turn, acting, label, yours, large: rows of the large board, name, small: [{name, cards, shield, lands}], mine: rows, line, bar, over: html over the table, chips: html per chip, mode }
 */
export function phone(o) {
  const t = W[o.lang], big = o.w === 375, h = big ? 812 : 568;
  const chip = (id, name) => `<div class="ch ${o.who === id ? 'on' : ''} ${o.acting === id ? 'ac' : ''}" data-c="${id}"${o.whoF?.[id] ? ` data-fx="on:${o.whoF[id]}"` : ''}><div><b>${name}</b><strong>${o.life[id]}</strong></div><div><s>${o.hands?.[id] ?? 6}${o.whoF?.[id] ? `<span class="cA"> ${t.cards}</span><span class="cB"> c…</span>` : o.who === id || o.acting === id ? ' c…' : ` ${t.cards}`}</s>${o.acting === id ? `<u class="v">${t.act}</u>` : o.who === id ? `<u>${t.turn}</u>` : o.whoF?.[id] ? `<u class="swp" data-on="${o.whoF[id]}">${t.turn}</u>` : ''}</div>${o.chips?.[id] ?? ''}</div>`;
  const small = (s) => `<div class="sm" data-s="${s.name.toLowerCase()}">${s.tag ?? ''}<div class="sh"><b>${s.name}</b><span>${I.shield} ${s.shield}</span></div><div class="sc">${s.cards.map((c) => (Array.isArray(c) ? card(c[0], big ? 27 : 23, `tn ${c[1]}`) : card(c, big ? 27 : 23, 'tn'))).join('')}</div><span class="la">${s.lands ?? '9/9'} ${t.lands}</span></div>`;
  const bar = o.bar === 'answer'
    ? `<span class="bt sq lib"><q></q><sup>70</sup></span><span class="bt sq">•••</span><span class="bt go vio">${t.answer}</span>`
    : o.bar === 'mine'
      ? `<span class="bt sq lib"><q></q><sup>70</sup></span><span class="bt sq">•••</span>${big ? '<span class="bt mana">Mana</span>' : ''}<span class="bt pt">${t.end}</span><span class="bt go gold"><span>${t.next}<small>${t.nextTo}</small></span></span><span class="bt am">${I.bolt}${t.ask}</span>`
      : `<span class="bt sq lib"><q></q><sup>70</sup></span><span class="bt sq">•••</span>${big ? '<span class="bt mana">Mana</span>' : ''}<span class="bt pt">${t.passTurn}</span><span class="bt go ${o.bar === 'pass' ? 'vio' : 'dim'}">${t.pass}</span><span class="bt am">${I.bolt}${t.ask}</span>`;
  const cw = big ? 37 : 25, mw = big ? 33 : 21;
  return `<div class="ph w${o.w} ${o.cls ?? ''}" style="width:${o.w}px;height:${h}px">
<div class="hd">${chip('ana', 'Ana')}${chip('beto', 'Beto')}${chip('caro', 'Caro')}<div class="me ${o.meAct ? 'v' : ''}">${I.heart}<strong>${o.life.you}</strong>${o.chips?.you ?? ''}</div><div class="un">${I.undo}<span>${t.undo}</span></div></div>
<div class="tb"${o.lineOn ? ` data-up="${o.lineOn}"` : ''}>
<div class="nm">${o.name} <em>›</em></div>${o.tab ?? ''}<div class="tl ${o.yours ? 'y' : ''}"${o.yF ? ` data-fx="y:${o.yF}"` : ''}>${o.label}</div>
<div class="lg">${o.large.map((r) => row(r, cw, big ? 10 : 5)).join('')}</div>
<div class="sd">${o.small.map(small).join('')}</div>
<div class="sp"><i></i></div>
<div class="mn">${o.mine.map((r) => row(r, mw, big ? 9 : 5)).join('')}</div>
<div class="hr"><span class="cl">${t.cmd}</span><span class="hp">${t.hand} · 6 ⌃</span><i class="cb"></i><i class="hf"></i></div>
<div class="rb"><span>+</span><span>−</span><span>${I.cross}</span></div>
${o.over ?? ''}
${(o.lines ?? (o.line ? [o.line] : [])).map((l) => line(l, o.lang)).join('')}
</div><div class="br">${bar}</div></div>`;
}

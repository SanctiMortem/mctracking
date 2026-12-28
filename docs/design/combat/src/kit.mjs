/**
 * The combat design board's kit (docs/design/combat): the table as the app draws it, for any of the four seats and
 * four device sizes, the fixed cast of creatures, and the page script (boxes, layers, the spark arrow, a finger, timelines).
 * A direction is one module, src/opt-*.mjs (see BRIEF.md).
 */
import fs from 'node:fs';
import { C as BASE, ICON } from '../../table-recap/src/table.mjs';
import { css as inlined } from '../../table-recap/src/css.mjs';

const X5 = [41, 134, 227, 321, 413];
const at = (x, y, w, h) => ({ x, y, w, h });
const C = { ...BASE, mustatk: at(X5[2], 603, 74, 104), a6: at(X5[0], 717, 74, 104), a7: at(X5[1], 717, 74, 104), a8: at(X5[2], 717, 74, 104), a10: at(X5[4], 717, 74, 104) };
const SHEET = [750, 1624];
/** Drawn cards (tokens and the three extra creatures): [dark, light, glyph]. */
const DRAWN = {
  goblin: ['#3a1510', '#c2552f', '<path d="M8 20c0-8 5-13 12-13s12 5 12 13c0 6-5 10-12 10S8 26 8 20z" fill="#ffd27a"/><path d="M6 14l-4-6 8 3zM34 14l4-6-8 3z" fill="#ffd27a"/><circle cx="15" cy="19" r="2" fill="#3a1510"/><circle cx="25" cy="19" r="2" fill="#3a1510"/>'],
  dragon: ['#3a2a08', '#c79a1e', '<path d="M5 30c4-14 10-20 15-22 5 2 11 8 15 22-5-4-9-5-15-5s-10 1-15 5z" fill="#fff3cf"/><path d="M20 8v17" stroke="#3a2a08" stroke-width="2"/>'],
  spirit: ['#1c2a3d', '#7fa2d6', '<path d="M20 6c7 0 11 5 11 12v14l-4-3-3.500 3-3.500-3-3.500 3-3.500-3-4 3V18c0-7 4-12 11-12z" fill="#eef4ff"/><circle cx="16" cy="17" r="2" fill="#1c2a3d"/><circle cx="24" cy="17" r="2" fill="#1c2a3d"/>'],
  knight: ['#2a2a30', '#9aa0b4', '<path d="M20 5l11 4v9c0 8-5 13-11 16-6-3-11-8-11-16V9z" fill="#f2f4fa"/><path d="M20 10v19M14 17h12" stroke="#2a2a30" stroke-width="2.500"/>'],
  viper: ['#10301c', '#3f9a5c', '<path d="M9 30c0-6 14-4 14-10s-10-3-10-9c0-4 5-6 10-5" fill="none" stroke="#c9f5d2" stroke-width="4" stroke-linecap="round"/><circle cx="26" cy="7" r="2.500" fill="#c9f5d2"/>'],
};
/** The cast: who each card is, for the briefs and the words on the board. Keys are the data-k of the cards. */
export const CAST = {
  // You (Gabo)
  shaman: { name: 'Dragonspeaker Shaman', pt: '2/2' }, mystic: { name: 'Elvish Mystic', pt: '0/1', src: 'hierarch' }, hellkite: { name: 'Hellkite', pt: '6/6', kw: 'flying', src: 'hoarder' },
  goldspan: { name: 'Goldspan Dragon', pt: '4/4', kw: 'flying' }, atarka: { name: 'Atarka', pt: '6/4', kw: 'flying, trample' }, tyrant: { name: 'Tyrant', pt: '6/5', kw: 'trample' },
  lathliss: { name: 'Lathliss, Dragon Queen', pt: '6/6', kw: 'flying' }, knight: { name: 'Knight of Dawn', pt: '2/2', kw: 'first strike, lifelink', draw: 'knight' },
  viper: { name: 'Pit Viper', pt: '1/1', kw: 'deathtouch', draw: 'viper' }, goblin: { name: 'Goblin', pt: '1/1', draw: 'goblin', token: true }, dragon: { name: 'Dragon', pt: '5/5', kw: 'flying', draw: 'dragon', token: true },
  // Ana
  shinobi: { name: 'Fallen Shinobi', pt: '5/4', kw: 'menace' }, goldspanA: { name: 'Goldspan Dragon', pt: '4/4', kw: 'flying' }, mustatk: { name: 'Flamewake Phoenix', pt: '2/2', kw: 'flying' },
  celebrant: { name: 'Combat Celebrant', pt: '4/1' }, strix: { name: 'Baleful Strix', pt: '1/1', kw: 'flying, deathtouch' }, a6: { name: 'Changeling Outcast', pt: '1/1' }, a7: { name: 'Mist-Syndicate Naga', pt: '3/2' },
  a8: { name: 'Ingenious Infiltrator', pt: '1/1' }, infiltrator: { name: 'Prosperous Thief', pt: '2/3' }, a10: { name: 'Nashi, Moon Sage’s Scion', pt: '3/2' }, spirit: { name: 'Spirit', pt: '1/1', kw: 'flying', draw: 'spirit', token: true },
  // Beto, Caro (pictures cut from the small boards)
  b1: { name: 'Etali', pt: '6/6', art: true }, b2: { name: 'Fireblade Charger', pt: '4/2', art: true }, b3: { name: 'Ember Beast', pt: '4/1', art: true }, b4: { name: 'Raptor', pt: '3/3', art: true }, b5: { name: 'Scout', pt: '2/1', art: true },
  c1: { name: 'Angel', pt: '4/4', kw: 'flying', art: true }, c2: { name: 'Sphinx', pt: '3/4', kw: 'flying', art: true }, c3: { name: 'Fox', pt: '2/1', art: true }, c4: { name: 'Griffin', pt: '2/3', kw: 'flying', art: true },
};
const LANDS = ['l0', 'l1', 'l2', 'l3', 'l4', 'l5', 'l6'];
/** Each seat's board, rows from the split line outward as the owner sees them (creatures nearest the middle). */
export const SEATS = {
  gabo: { name: 'Gabo', life: 34, hand: 5, shield: 12,
    creatures: [['shaman', 'mystic', 'hellkite', 'goldspan', 'atarka', 'tyrant', 'lathliss'], ['knight', 'viper', { k: 'goblin', n: 10 }, { k: 'dragon', n: 3 }]],
    rest: [['tempest', 'oath', 'myring', 'mysignet', 'mygreaves', 'amulet'], LANDS] },
  ana: { name: 'Ana', life: 31, hand: 4, shield: 9,
    creatures: [['shinobi', 'goldspanA', 'mustatk', 'celebrant', 'strix'], ['a6', 'a7', 'a8', 'infiltrator', 'a10', { k: 'spirit', n: 4 }]],
    rest: [['ring', 'signet', 'greaves', 'mirror'], ['mountain', 'summit', 'tower', 'bluffs', 'arena', 'badlands']] },
  beto: { name: 'Beto', life: 40, hand: 6, shield: 5, creatures: [['b1', 'b2', 'b3', 'b4', 'b5']], rest: [['myring', 'mysignet'], LANDS] },
  caro: { name: 'Caro', life: 27, hand: 3, shield: 4, creatures: [['c1', 'c2', 'c3', 'c4']], rest: [['amulet', 'oath'], LANDS.slice(0, 6)] },
};
export const ORDER = ['gabo', 'ana', 'beto', 'caro'];
/** Device sizes: w × h in points, card widths for the large board, your board and the small boards, and the zoom on the board page. */
export const SIZES = {
  p375: { w: 375, h: 812, cw: 30, mw: 33, tw: 27, opp: 292, zoom: 0.8 },
  p320: { w: 320, h: 568, cw: 19, mw: 23, tw: 23, opp: 190, zoom: 0.8, cls: 'w320' },
  ipadP: { w: 768, h: 1024, cw: 52, mw: 58, tw: 40, opp: 400, zoom: 0.45 },
  land: { w: 844, h: 390, cw: 24, mw: 26, tw: 22, opp: 0, zoom: 0.8, land: true },
  ipadL: { w: 1024, h: 768, cw: 38, mw: 46, tw: 36, opp: 300, zoom: 0.45 },
};

/**
 * One card. spec: 'atarka' or { k, id, n, cls, pt, style }: k the cast key, id its data-k when it differs (two of a
 * kind), n a pile's count, cls extra classes ('tp' = tapped), pt to override the P/T shown (drawn cards and tokens).
 */
export function cd(spec, w, cls = '') {
  const s = typeof spec === 'string' ? { k: spec } : spec;
  const who = CAST[s.k] ?? {}, id = s.id ?? s.k, h = Math.round(w * 1.4);
  const extra = `${s.n > 1 ? `<u class="pl">×${s.n}</u>` : ''}${s.html ?? ''}`;
  const klass = `cd ${cls} ${s.cls ?? ''}`, st = s.style ?? '';
  if (who.draw) {
    const [a, b, g] = DRAWN[who.draw];
    return `<i data-k="${id}" class="${klass} dr" style="width:${w}px;height:${h}px;background:linear-gradient(160deg,${b},${a});${st}"><svg viewBox="0 0 40 56" width="${w}" height="${h}">${g}<path d="M4 42h32M4 47h22" stroke="#fff" stroke-opacity=".35" stroke-width="2"/></svg>${w > 20 ? `<b class="pt">${s.pt ?? who.pt}</b>` : ''}${extra}</i>`;
  }
  const c = C[who.src ?? s.k];
  if (!c) throw new Error(`no card ${s.k}`);
  if (who.art) {
    const k = (w - 2) / c.w;
    return `<i data-k="${id}" class="${klass} art" style="width:${w}px;height:${h}px;${st}"><q style="background-size:${(SHEET[0] * k).toFixed(1)}px ${(SHEET[1] * k).toFixed(1)}px;background-position:${(-c.x * k).toFixed(1)}px ${(-c.y * k).toFixed(1)}px"></q>${w > 20 ? `<b class="pt">${s.pt ?? who.pt}</b>` : ''}${extra}</i>`;
  }
  const k = w / c.w;
  return `<i data-k="${id}" class="${klass}" style="width:${w}px;height:${(c.h * k).toFixed(1)}px;background-image:var(--t);background-size:${(SHEET[0] * k).toFixed(1)}px ${(SHEET[1] * k).toFixed(1)}px;background-position:${(-c.x * k).toFixed(1)}px ${(-c.y * k).toFixed(1)}px;${st}">${s.pt ? `<b class="pt">${s.pt}</b>` : ''}${extra}</i>`;
}
export const row = (specs, w, gap = 8, cls = '') => `<div class="rw ${cls}" style="gap:${gap}px">${specs.map((s) => cd(s, w)).join('')}</div>`;
const keyOf = (s) => (typeof s === 'string' ? s : s.id ?? s.k);

const WORDS = {
  en: { cards: 'cards', turn: 'turn', act: 'to act', lands: 'lands', hand: 'Hand', cmd: 'Commander', passTurn: 'Pass<br>this turn', pass: 'Pass', ask: 'Ask me', end: 'End turn', next: 'Next step', log: 'Log ›', undo: 'Undo', you: 'You', out: 'out' },
  es: { cards: 'cartas', turn: 'turno', act: 'decide', lands: 'tierras', hand: 'Mano', cmd: 'Comandante', passTurn: 'Pasar<br>turno', pass: 'Pasar', ask: 'Avísame', end: 'Fin de<br>turno', next: 'Avanzar', log: 'Registro ›', undo: 'Deshacer', you: 'Tú', out: 'fuera' },
};
/** The event line as EventLine.tsx draws it. l: { title, detail, card, tone: 'act' (violet) | 'atk' (red) | '', button } */
export const line = (l, lang = 'en') => `<div class="ln ${l.tone ?? ''}">${l.card ? cd(l.card, 30) : ''}<div class="lw"><b>${l.title}</b><span>${l.detail ?? ''}</span></div>${l.button === false ? '' : `<em>${l.button ?? WORDS[lang].log}</em>`}</div>`;
/**
 * The bottom bar. kind: 'mine' (your turn: End turn + gold Next step), 'pass' (violet Pass: the table waits for you),
 * 'dim' (nothing to do), or your own html of .bt buttons after the two square ones (give a string starting with '<').
 */
export function bar(kind, lang = 'en', sub = '') {
  const t = WORDS[lang], sq = '<span class="bt sq lib"><q></q><sup>70</sup></span><span class="bt sq">•••</span>';
  if (kind?.startsWith('<')) return sq + kind;
  if (kind === 'mine') return `${sq}<span class="bt mana">Mana</span><span class="bt pt">${t.end}</span><span class="bt go gold"><span>${t.next}<small>${sub}</small></span></span><span class="bt am">${ICON.bolt}${t.ask}</span>`;
  return `${sq}<span class="bt mana">Mana</span><span class="bt pt">${t.passTurn}</span><span class="bt go ${kind === 'pass' ? 'vio' : 'dim'}">${t.pass}</span><span class="bt am">${ICON.bolt}${t.ask}</span>`;
}

/**
 * One device. o:
 *   size 'p375' | 'p320' | 'ipadP' | 'ipadL' | 'land' (a phone on its side, 844 × 390: your board left, theirs right, `mid` stands upright between them; small boards only if you pass `small`);  lang 'en' | 'es';  viewer 'gabo' | 'ana' | 'beto' | 'caro' (whose phone);
 *   large: the seat drawn large (default: the first other seat);  small: the seats drawn as small boards (default: the rest; [] for none);
 *   turn: whose turn (gold chip);  acting: who the table waits for (violet chip);  label: the turn label's words;
 *   life: { seat: n } overrides;  out: [seats knocked out];
 *   opp: height of the opponents' part in points;  cw / mw: card widths (large board / yours);
 *   largeRows / mineRows: rows of card specs to draw instead of the seat's own (to leave a card out, mark it, reorder);
 *   mark: { cardKey: 'classes' } added to that card wherever it is drawn;
 *   mid: html between the two boards (after the gold line; midBefore: true puts it above the line);  noSplit: no gold line;
 *   hand: false to take the hand row away;  strip: html above the bottom bar, inside the table (a pick bar, a combat strip);
 *   line: an event line { title, detail, card, tone, button };  bar: see bar();  barSub: small words under "Next step";
 *   over: html laid over the whole table (absolute, your own classes);  cls: classes on the device.
 */
export function phone(o) {
  const S = SIZES[o.size ?? 'p375'], lang = o.lang ?? 'en', t = WORDS[lang], me = o.viewer ?? 'gabo';
  const others = ORDER.filter((s) => s !== me);
  const large = o.large ?? others[0], small = o.small ?? others.filter((s) => s !== large && !(o.out ?? []).includes(s));
  const life = (s) => o.life?.[s] ?? SEATS[s].life;
  const mk = (spec) => { const k = keyOf(spec), m = o.mark?.[k]; return m ? { ...(typeof spec === 'string' ? { k: spec } : spec), cls: `${typeof spec === 'string' ? '' : spec.cls ?? ''} ${m}` } : spec; };
  const rows = (s, mine) => (mine ? [...SEATS[s].creatures, ...SEATS[s].rest] : [...SEATS[s].rest].reverse().concat([...SEATS[s].creatures].reverse()));
  const chip = (s) => `<div class="ch ${o.turn === s ? 'on' : ''} ${o.acting === s ? 'ac' : ''} ${(o.out ?? []).includes(s) ? 'out' : ''}" data-c="${s}"><div><b>${SEATS[s].name}</b><strong>${life(s)}</strong></div><div><s>${SEATS[s].hand}${o.turn === s || o.acting === s ? ' c…' : ` ${t.cards}`}</s>${(o.out ?? []).includes(s) ? `<u>${t.out}</u>` : o.acting === s ? `<u class="v">${t.act}</u>` : o.turn === s ? `<u>${t.turn}</u>` : ''}</div></div>`;
  const sm = (s) => `<div class="sm" data-s="${s}"><div class="sh"><b>${SEATS[s].name}</b><span>${ICON.shield} ${SEATS[s].shield}</span></div><div class="sc">${(o.smallCards?.[s] ?? SEATS[s].creatures.flat()).slice(0, 8).map((c) => cd(mk(c), S.tw, 'tn')).join('')}</div><span class="la">9/9 ${t.lands}</span></div>`;
  const cw = o.cw ?? S.cw, mw = o.mw ?? S.mw, gap = S.w > 500 ? 12 : S.w < 350 ? 5 : 8;
  const lr = (o.largeRows ?? rows(large, false)).map((r) => row(r.map(mk), cw, gap)).join('');
  const mr = (o.mineRows ?? rows(me, true)).map((r) => row(r.map(mk), mw, gap)).join('');
  const mid = o.mid ? `<div class="mid">${o.mid}</div>` : '';
  const split = o.noSplit ? '' : '<div class="spl"><i></i></div>';
  if (S.land) {
    // A phone on its side: your board on the left with the hand, theirs on the right, the gold line upright between them
    // (mid stands beside it), the players and the buttons in a column on the right, three square buttons on the left.
    const btn = (o.bar ?? 'dim').startsWith('<') ? o.bar : o.bar === 'mine' ? `<span class="bt pt">${t.end}</span><span class="bt go gold"><span>${t.next}<small>${o.barSub ?? ''}</small></span></span>` : `<span class="bt pt">${t.passTurn}</span><span class="bt go ${o.bar === 'pass' ? 'vio' : 'dim'}">${t.pass}</span>`;
    const splitV = o.noSplit ? '' : '<div class="splv"><i></i></div>';
    return `<div class="ph cbt land ${o.cls ?? ''}" data-me="${me}" style="width:${S.w}px;height:${S.h}px">
<div class="rl"><span class="bt sq lib"><q></q><sup>70</sup></span><span class="bt sq">•••</span><span class="bt sq mn0">Mana</span></div>
<div class="t2 ${o.line ? 'hasln' : ''}"><div class="bds">
<div class="myc"><div class="my">${mr}</div>${o.hand === false ? '' : `<div class="hnd"><span class="cl">${t.cmd}</span><span class="hp">${t.hand} · ${SEATS[me].hand} ⌃</span><i class="cb0"></i><i class="hf0"></i></div>`}</div>
${o.midBefore ? splitV + mid : mid + splitV}
<div class="op ${small.length && o.small ? '' : 'solo'}"><div class="nm">${SEATS[large].name} <em>›</em></div><div class="tl ${o.turn === me ? 'y' : ''}">${o.label ?? ''}</div><div class="lgb" data-s="${large}">${lr}</div>${small.length && o.small ? `<div class="sdb">${small.map(sm).join('')}</div>` : ''}</div>
</div>${o.strip ? `<div class="stp">${o.strip}</div>` : ''}${o.over ?? ''}${o.line ? line(o.line, lang) : ''}</div>
<div class="rr"><div class="hd">${others.map(chip).join('')}<div class="me ${o.acting === me ? 'v' : ''}">${ICON.heart}<strong>${life(me)}</strong></div></div><div class="brv">${btn}</div></div></div>`;
  }
  return `<div class="ph cbt ${S.cls ?? ''} ${o.cls ?? ''}" data-me="${me}" style="width:${S.w}px;height:${S.h}px">
<div class="hd">${others.map(chip).join('')}<div class="me ${o.acting === me ? 'v' : ''}">${ICON.heart}<strong>${life(me)}</strong></div><div class="un">${ICON.undo}<span>${t.undo}</span></div></div>
<div class="t2 ${o.line ? 'hasln' : ''}">
<div class="op ${small.length ? '' : 'solo'}" style="height:${o.opp ?? S.opp}px"><div class="nm">${SEATS[large].name} <em>›</em></div><div class="tl ${o.turn === me ? 'y' : ''}">${o.label ?? ''}</div>
<div class="lgb" data-s="${large}">${lr}</div>${small.length ? `<div class="sdb">${small.map(sm).join('')}</div>` : ''}</div>
${o.midBefore ? mid + split : split + mid}
<div class="my">${mr}</div>
${o.hand === false ? '' : `<div class="hnd"><span class="cl">${t.cmd}</span><span class="hp">${t.hand} · ${SEATS[me].hand} ⌃</span><i class="cb0"></i><i class="hf0"></i></div>`}
${o.strip ? `<div class="stp">${o.strip}</div>` : ''}
${o.over ?? ''}
${o.line ? line(o.line, lang) : ''}
</div><div class="br">${bar(o.bar ?? 'dim', lang, o.barSub ?? '')}</div></div>`;
}

/** One device of one direction, with its caption line under it. */
export function deviceOf(opt, id) {
  const sc = opt.scenes[id];
  if (!sc) return '';
  const S = SIZES[sc.size ?? 'p375'];
  return `<div class="dv o-${opt.id} s-${id}${sc.still ? ' rest play' : ''}" data-opt="${opt.id}" data-scene="${id}" data-loop="${sc.loop ?? 12000}" style="width:${S.w}px">${phone(sc)}<div class="cap"></div></div>`;
}

export const kitCss = () => `${inlined('table.css', '../../combat/src/kit.css')}
.ch.out{opacity:.45}`;

const fn = (f) => { if (!f) return 'null'; const s = f.toString(); return /^(async\s+)?(function|\(|[\w$]+\s*=>)/.test(s) ? s : `function ${s}`; };

/** The script every page carries: runs each direction's mount() on its devices, and replays them. */
export const kitJs = (opts) => `
const OPTS = {${opts.map((o) => `${JSON.stringify(o.id)}: { mount: ${fn(o.mount)} }`).join(',\n')}};
const CAST = ${JSON.stringify(CAST)};
let UID = 0;
const helper = (dv) => {
  const ph = dv.querySelector('.ph'), NS = 'http://www.w3.org/2000/svg';
  const zoom = () => ph.getBoundingClientRect().width / ph.offsetWidth;
  const sheet = document.createElement('style'); document.head.appendChild(sheet);
  /** A thing's box in points of the device: { x, y, w, h, cx, cy }. A selector, or an element. */
  const box = (sel) => { const e = typeof sel === 'string' ? ph.querySelector(sel) : sel; if (!e) return null; const z = zoom(), a = e.getBoundingClientRect(), b = ph.getBoundingClientRect(); const r = { x: (a.left - b.left) / z, y: (a.top - b.top) / z, w: a.width / z, h: a.height / z }; return { ...r, cx: r.x + r.w / 2, cy: r.y + r.h / 2 }; };
  /** A card's element by its key; a pile is one card. */
  const card = (k) => ph.querySelector('.cd[data-k="' + k + '"]');
  /** Where something is: a card key, 'me' (your life box), 'p:ana' (a player's chip in the top row), 's:beto' (a small board), or a selector starting with '.' or '#'. */
  const end = (k) => box(k === 'me' ? '.hd .me' : k.startsWith('p:') ? '.ch[data-c="' + k.slice(2) + '"]' : k.startsWith('s:') ? '.sm[data-s="' + k.slice(2) + '"]' : /^[.#\\[]/.test(k) ? k : '.cd[data-k="' + k + '"]');
  /** A layer over the whole device, in its points: a div, or an svg (true). z: its z-index (default 30). */
  const layer = (svg, z) => { const e = svg ? document.createElementNS(NS, 'svg') : document.createElement('div'); if (svg) { e.setAttribute('width', ph.offsetWidth); e.setAttribute('height', ph.offsetHeight); e.style.overflow = 'visible'; } e.style.cssText += ';position:absolute;left:0;top:0;width:' + ph.offsetWidth + 'px;height:' + ph.offsetHeight + 'px;pointer-events:none;z-index:' + (z ?? 30); ph.appendChild(e); return e; };
  /**
   * A timeline for one element: frames [{ t: ms, s: 'opacity:0;transform:…' }, …] become keyframes that play with the
   * device and hold their last frame. The first frame also holds before its time. ease: a timing function per segment.
   */
  const keys = (el, frames, ease) => {
    if (!el || !frames.length) return; const id = 'k' + (++UID), total = Math.max(1, frames[frames.length - 1].t);
    el.setAttribute('data-a', id);
    const kf = frames.map((f) => (f.t / total * 100).toFixed(3) + '%{' + f.s + (ease ? ';animation-timing-function:' + ease : '') + '}').join('');
    sheet.textContent += '@keyframes ' + id + '{' + (frames[0].t > 0 ? '0%{' + frames[0].s + '}' : '') + kf + '}.play [data-a="' + id + '"]{animation:' + id + ' ' + total + 'ms linear both}';
  };
  /** The same for something that simply appears at t and (optionally) goes at until: opacity only. */
  const show = (el, t, until) => keys(el, [{ t: Math.max(0, t - 1), s: 'opacity:0' }, { t: t + 180, s: 'opacity:1' }].concat(until ? [{ t: until, s: 'opacity:1' }, { t: until + 220, s: 'opacity:0' }] : []));
  /** How far a card must travel to sit centred on a point or another thing: { dx, dy } in points. */
  const delta = (k, to) => { const a = end(k), b = typeof to === 'string' ? end(to) : to; return { dx: (b.cx ?? b.x) - a.cx, dy: (b.cy ?? b.y) - a.cy }; };
  /**
   * The finger. pts: [{ t, at: key | { x, y }, dx, dy, down }]: where it is at each time; down: true while it touches
   * (a tap is a down point and an up point 150 ms later at the same place; a drag is down points that move).
   */
  const finger = (pts) => {
    const f = document.createElement('div'); f.className = 'fgr'; ph.appendChild(f);
    const P = pts.map((p) => { const b = typeof p.at === 'string' ? end(p.at) : p.at; return { t: p.t, x: (b.cx ?? b.x) + (p.dx ?? 0), y: (b.cy ?? b.y) + (p.dy ?? 0), down: !!p.down }; });
    const fr = [{ t: Math.max(0, P[0].t - 250), s: 'opacity:0;transform:translate(' + P[0].x + 'px,' + (P[0].y + 14) + 'px) scale(1.25)' }];
    for (const p of P) fr.push({ t: p.t, s: 'opacity:' + (p.down ? 1 : .5) + ';transform:translate(' + p.x + 'px,' + p.y + 'px) scale(' + (p.down ? .82 : 1.15) + ')' });
    const l = P[P.length - 1]; fr.push({ t: l.t + 300, s: 'opacity:0;transform:translate(' + l.x + 'px,' + (l.y + 10) + 'px) scale(1.25)' });
    keys(f, fr, 'cubic-bezier(.4,0,.2,1)'); return f;
  };
  /** A tap, as finger points: h.finger([...h.tap(600, 'atarka'), ...h.tap(1500, 'p:ana')]). */
  const tap = (t, at, dx, dy) => [{ t: t - 220, at, dx, dy }, { t, at, dx, dy, down: true }, { t: t + 150, at, dx, dy }];
  /** The words under the device, one after the other: [{ t, text }]. Number them yourself ("1", "2"…) with <b>. */
  const say = (steps) => { const cap = dv.querySelector('.cap'); steps.forEach((s, i) => { const e = document.createElement('span'); e.innerHTML = s.text; cap.appendChild(e); const until = steps[i + 1] ? steps[i + 1].t - 150 : null; keys(e, [{ t: Math.max(0, s.t - 1), s: 'opacity:0' }, { t: s.t + 160, s: 'opacity:1' }].concat(until ? [{ t: until, s: 'opacity:1' }, { t: until + 150, s: 'opacity:0' }] : [])); }); };
  /**
   * The spark arrow the owner picked, for damage. hits: [{ from, to, n, lethal, heal }] (from / to as in end()); t0: when
   * the first leaves (ms); step: ms between them (330); hold: ms they stay after the last lands (2500). Returns when the last lands.
   * heal: a life gain (lifelink): the number is "+n" in green and nothing dies.
   */
  const spark = (hits, o) => {
    o = o || {}; const t0 = o.t0 || 0, STEP = o.step ?? 330, FLY = 560, r1 = (v) => Math.round(v * 10) / 10, uid = 'sk' + (++UID);
    const lay = layer(false, 40); lay.classList.add('sk-lay', 'sk-out'); const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('width', ph.offsetWidth); svg.setAttribute('height', ph.offsetHeight); lay.appendChild(svg);
    const edge = (b, p, pad) => { const dx = p.x - b.cx, dy = p.y - b.cy; const t = Math.min(Math.abs(dx) > .01 ? (b.w / 2 + pad) / Math.abs(dx) : 1e9, Math.abs(dy) > .01 ? (b.h / 2 + pad) / Math.abs(dy) : 1e9); return { x: b.cx + dx * t, y: b.cy + dy * t }; };
    let html = '', last = 0;
    hits.forEach((hit, i) => {
      const A = end(hit.from), B = end(hit.to); if (!A || !B) return;
      const toPlayer = hit.to === 'me' || hit.to.startsWith('p:'), both = hits.some((x) => x.from === hit.to && x.to === hit.from);
      const dx = B.cx - A.cx, dy = B.cy - A.cy, dist = Math.hypot(dx, dy) || 1, bow = Math.max(10, Math.min(34, dist * (both ? .2 : .13))), nx = dy / dist, ny = -dx / dist;
      const c = { x: (A.cx + B.cx) / 2 + nx * bow, y: (A.cy + B.cy) / 2 + ny * bow }; if (toPlayer) c.y = Math.max(c.y, B.y + B.h + 14);
      const E = toPlayer ? { x: Math.max(B.x + 13, Math.min(B.x + B.w - 13, B.cx + (c.x - B.cx) * .25)), y: B.y + B.h + 4 } : edge(B, c, 3), S = edge(A, c, 3);
      const tl = Math.hypot(E.x - c.x, E.y - c.y) || 1, tx = (E.x - c.x) / tl, ty = (E.y - c.y) / tl, ang = Math.atan2(ty, tx) * 180 / Math.PI;
      const d = 'M' + r1(S.x) + ' ' + r1(S.y) + 'Q' + r1(c.x) + ' ' + r1(c.y) + ' ' + r1(E.x) + ' ' + r1(E.y), t = t0 + i * STEP, land = t + FLY - 60; last = Math.max(last, land);
      const dl = (ms) => 'style="animation-delay:' + ms + 'ms"', g = uid + '-' + i, rr = Math.min(hit.lethal ? 7 : 5.5, B.w * .23);
      const R = { x: E.x + tx * (toPlayer ? 0 : rr + .5), y: E.y + ty * (toPlayer ? 0 : rr + .5) };
      let px = -ty, py = tx; if (px * nx + py * ny < 0) { px = -px; py = -py; }
      const N = toPlayer ? { x: E.x + (tx > 0 ? 11 : -11), y: B.y + B.h + 10 } : { x: E.x - tx * 8 + px * 11, y: E.y - ty * 8 + py * 11 };
      html += '<defs><linearGradient id="' + g + '" gradientUnits="userSpaceOnUse" x1="' + r1(S.x) + '" y1="' + r1(S.y) + '" x2="' + r1(E.x) + '" y2="' + r1(E.y) + '"><stop offset="0" style="stop-color:var(--sk);stop-opacity:.34"/><stop offset=".55" style="stop-color:var(--sk);stop-opacity:.72"/><stop offset="1" style="stop-color:var(--sk);stop-opacity:1"/></linearGradient></defs>'
        + '<path class="sk-un" pathLength="1" d="' + d + '" ' + dl(t) + '/><path class="sk-tr" pathLength="1" d="' + d + '" stroke="url(#' + g + ')" ' + dl(t) + '/>'
        + '<circle class="sk-st" cx="' + r1(S.x) + '" cy="' + r1(S.y) + '" r="1.1" ' + dl(t) + '/>'
        + '<path class="sk-hd" d="M-4.2 -2.6L0 0L-4.2 2.6" transform="translate(' + r1(E.x) + ' ' + r1(E.y) + ') rotate(' + r1(ang) + ')" ' + dl(land) + '/>'
        + '<circle class="sk-rg' + (hit.lethal ? ' dead' : '') + (hit.heal ? ' heal' : '') + '" cx="' + r1(R.x) + '" cy="' + r1(R.y) + '" r="' + rr + '" ' + dl(land) + '/>'
        + (hit.lethal ? '<path class="sk-dg" d="M0 -4.2V4.4M-2.3 -1.5H2.3" transform="translate(' + r1(R.x) + ' ' + r1(R.y) + ')" ' + dl(land + 180) + '/>' : '')
        + '<text class="sk-n' + (hit.heal ? ' heal' : hit.lethal || toPlayer ? '' : ' soft') + '" x="' + r1(N.x) + '" y="' + r1(N.y) + '" ' + dl(land + 60) + '>' + (hit.heal ? '+' : '') + hit.n + '</text>'
        + '<path class="sk-tl" pathLength="1" d="' + d + '" ' + dl(t) + '/><path class="sk-ha" pathLength="1" d="' + d + '" ' + dl(t) + '/><path class="sk-sp" pathLength="1" d="' + d + '" ' + dl(t) + '/>';
    });
    svg.innerHTML = html; lay.style.animationDelay = (last + (o.hold ?? 2500)) + 'ms'; return last;
  };
  /** A number that changes (a life total): the element's text becomes to at time t. */
  const swap = (el, to, t) => { if (!el) return; const a = document.createElement('span'), b = document.createElement('span'); a.textContent = el.textContent; b.textContent = to; b.style.cssText = 'position:absolute;left:0;right:0;text-align:center'; el.textContent = ''; el.style.position = 'relative'; el.appendChild(b); el.appendChild(a); keys(a, [{ t: t, s: 'opacity:1' }, { t: t + 200, s: 'opacity:0' }]); keys(b, [{ t: t, s: 'opacity:0' }, { t: t + 200, s: 'opacity:1' }]); };
  /** A player's life total element: 'me' or a seat. */
  const lifeOf = (s) => ph.querySelector(s === 'me' ? '.hd .me strong' : '.ch[data-c="' + s + '"] strong');
  return { dv, ph, box, card, end, layer, keys, show, delta, finger, tap, say, spark, swap, lifeOf, scene: dv.dataset.scene, cast: CAST, el: (html) => { const d = document.createElement('div'); d.innerHTML = html; return d.firstElementChild; } };
};
const play = (dv) => { if (dv.classList.contains('rest')) return; dv.classList.remove('play'); void dv.offsetWidth; dv.classList.add('play'); };
const start = () => {
  for (const dv of document.querySelectorAll('.dv[data-opt]')) {
    const o = OPTS[dv.dataset.opt];
    try { o.mount && o.mount(dv.dataset.scene, helper(dv)); } catch (e) { console.error(dv.dataset.opt, dv.dataset.scene, e && e.stack || e); }
    // A device plays while it is on screen (a board of fifty would otherwise all run at once), from its start each time it comes into view.
    if (dv.classList.contains('rest')) continue;
    let seen = !window.IntersectionObserver;
    if (window.IntersectionObserver) new IntersectionObserver((es) => { const on = es[0].isIntersecting; if (on && !seen && !window.__still) play(dv); seen = on; }, { threshold: 0.15 }).observe(dv);
    if (seen || window.__still !== undefined) play(dv);
    setInterval(() => { if (!document.hidden && !window.__still && seen) play(dv); }, Number(dv.dataset.loop));
  }
  window.__replay = () => document.querySelectorAll('.dv[data-opt]').forEach(play);
  window.__ready = true;
};
(document.fonts ? document.fonts.ready : Promise.resolve()).then(() => setTimeout(start, 60));
`;

/** Every direction module in this folder, in file order. */
export async function allOptions(only) {
  const dir = new URL('.', import.meta.url);
  const files = fs.readdirSync(dir).filter((f) => /^opt-.*\.mjs$/.test(f) && (!only || only.includes(f))).sort();
  const out = [];
  for (const f of files) out.push({ ...(await import(new URL(`${f}?${Date.now()}`, dir))).default, file: f });
  return out;
}

/** A bare page of some scenes of one direction, unzoomed: what a designer looks at while working (shot.mjs takes its pictures). */
export function previewPage(opt, ids, theme = '') {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>preview</title><style>${kitCss()}
body{margin:0;background:#07090c;color:#b6c7e8;font:14px WS,sans-serif}.r{display:inline-flex;gap:18px;padding:14px;align-items:flex-start}.c{flex:none}.c p{margin:0 0 8px;height:18px}
${opt.css ?? ''}</style></head><body class="${theme}">
<div class="r" id="r">${ids.map((k) => `<div class="c"><p>${opt.id} · ${k}</p>${deviceOf(opt, k)}</div>`).join('')}</div>
<script>${kitJs([opt])}</script></body></html>`;
}

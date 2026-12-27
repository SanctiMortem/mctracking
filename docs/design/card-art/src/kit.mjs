/**
 * The design board's kit (docs/design/card-art): the table as the app draws it (../../table-recap/src/table.mjs), the one
 * moment every option is shown on, the app's own sheet and rows, and the page around them. An option is one module,
 * src/opt-*.mjs (see BRIEF.md).
 */
import fs from 'node:fs';
import { card, phone } from '../../table-recap/src/table.mjs';
import { kitCss as tableCss } from '../../turn-and-show/src/kit.mjs';

export { card };
const LANDS = [['badlands', 'choked', 'cata', 'aisle'], ['mountain', 'summit', 'tower', 'bluffs', 'arena'], ['ring', 'signet', 'greaves', 'mirror']];
const MINE_AFTER = [['shaman', 'hoarder', ['atarka', 'gone'], 'tyrant', 'lathliss'], ['tempest', 'oath', 'myring', 'mysignet', 'mygreaves', 'amulet'], ['l0', 'l1', 'l2', 'l3', 'l4', 'l5', 'l6']];
const SMALL = [{ name: 'Beto', shield: 3, cards: ['b1', 'b2', 'b3', 'cutthroat'] }, { name: 'Caro', shield: 2, cards: ['c1', 'c2', 'artist'] }];
const base = { w: 375, life: { you: 34, ana: 31, beto: 40, caro: 27 }, name: 'Ana', large: [...LANDS, ['shinobi', 'goldspanA', 'celebrant', 'strix']], small: SMALL, mine: MINE_AFTER, who: 'ana', bar: 'dim', cls: 'up' };

/**
 * The moment (the fault the owner really met): in Ana's turn Beto's spell "destroy target creature with mana value 2 or less"
 * has just destroyed your Atarka, World Render (mana value 7). The board is as it is right after: Atarka is gone (still in the
 * page, class "gone", hidden), the game has moved on and waits for nobody.
 */
export const WORDS = {
  en: { label: "Ana's turn 6 · Main 2", title: 'Atarka, World Render', detail: 'destroyed by Beto’s Smother · to your graveyard' },
  es: { label: 'Turno 6 de Ana · Principal 2', title: 'Atarka, World Render', detail: 'destruida por Smother de Beto · a tu cementerio' },
};
export const LOG = {
  en: [['T6', 'Atarka, World Render is destroyed (Smother) and goes to your graveyard'], ['T6', 'Beto casts Smother → Atarka, World Render'], ['T6', 'Ana plays Choked Estuary'], ['T6', 'Ana draws a card'], ['T5', 'You attack Caro with Balefire Dragon: 6 damage'], ['T5', 'You cast Lathliss, Dragon Queen'], ['T4', 'Caro gains 2 life (Blood Artist)']],
  es: [['T6', 'Atarka, World Render es destruida (Smother) y va a tu cementerio'], ['T6', 'Beto lanza Smother → Atarka, World Render'], ['T6', 'Ana juega Choked Estuary'], ['T6', 'Ana roba una carta'], ['T5', 'Atacas a Caro con Balefire Dragon: 6 de daño'], ['T5', 'Lanzas Lathliss, Dragon Queen'], ['T4', 'Caro gana 2 vidas (Blood Artist)']],
};
export const scene = (lang) => ({ ...base, lang, label: WORDS[lang].label, line: { title: WORDS[lang].title, detail: WORDS[lang].detail, card: 'atarka' } });

/** The five phones of every option, left to right. `es` is the `pick` step in Spanish. */
export const CASES = ['where', 'pick', 'scope', 'token', 'es'];
export const CASE_NAMES = {
  where: ['1 · Where you choose', 'how you reach it for a card of your deck'],
  pick: ['2 · The picker', 'the printings of one card; the current one marked'],
  scope: ['3 · After picking', 'for which copies and decks; back to the default'],
  token: ['4 · A token', 'the first time one is made at the table'],
  es: ['In Spanish', 'step 2 again'],
};

/**
 * A whole app screen over the phone (not the table): the deck's page. `rows`: its body's HTML. For a case's `modal`.
 * It is drawn as the app's deck page is: a back arrow, the deck's name as a serif title, then the body.
 */
export const screen = (title, sub, rows) => `<div class="scr"><div class="scr-h"><i>‹</i><div><b>${title}</b>${sub ? `<span>${sub}</span>` : ''}</div></div><div class="scr-b">${rows}</div></div>`;
/** A row of the deck's card list as the app draws it: count, name, mana cost as plain text. cls 'on' = the pressed one. */
export const deckRow = (n, name, cost = '', cls = '') => `<div class="dk ${cls}"><s>${n}</s><b>${name}</b><span>${cost}</span></div>`;
/** The deck list used in the scenes (Sol Ring is the card whose art is being chosen). */
export const DECK = [[1, 'Atarka, World Render', '5RG'], [1, 'Sol Ring', '1'], [1, 'Arcane Signet', '2'], [1, 'Balefire Dragon', '5RR'], [1, 'Lathliss, Dragon Queen', '4RR'], [1, 'Hoarding Dragon', '3RR'], [1, 'Dragon Tempest', '1R'], [9, 'Mountain', ''], [8, 'Forest', '']];
/**
 * The printings to choose from (stand-ins: the kit has no real alternate art, so each is one of the kit's card pictures;
 * draw them with card(p.pic, width)). `kind`: '' | 'Borderless' | 'Showcase' | 'Retro frame'. `now`: the one in use.
 */
export const PRINTS = [
  { pic: 'ring', set: 'C21', name: 'Commander 2021', year: 2021, kind: '', now: true },
  { pic: 'myring', set: 'LTC', name: 'Tales of Middle-earth', year: 2023, kind: 'Borderless' },
  { pic: 'signet', set: 'CMM', name: 'Commander Masters', year: 2023, kind: '' },
  { pic: 'mysignet', set: 'SLD', name: 'Secret Lair', year: 2022, kind: 'Showcase' },
  { pic: 'mirror', set: '2XM', name: 'Double Masters', year: 2020, kind: 'Borderless' },
  { pic: 'greaves', set: 'KLD', name: 'Kaladesh Inventions', year: 2016, kind: 'Showcase' },
  { pic: 'mygreaves', set: 'C13', name: 'Commander 2013', year: 2013, kind: '' },
  { pic: 'amulet', set: '30A', name: '30th Anniversary', year: 2022, kind: 'Retro frame' },
  { pic: 'tower', set: 'LEA', name: 'Alpha', year: 1993, kind: '' },
];
/** Token art to choose from (stand-ins again): for a 5/5 Dragon token made at the table. `plain`: no picture, name and size only. */
export const TOKENS = [{ pic: 'tyrant', set: 'TDM', year: 2025 }, { pic: 'lathliss', set: 'M19', year: 2018 }, { pic: 'hoarder', set: 'DTK', year: 2015 }, { pic: 'goldspan', set: 'KHM', year: 2021 }];

/** The app's own sheet (components/table/Sheet.tsx), for a case's `modal`: `rows` is the body's HTML. */
export const sheet = (title, sub, rows, cls = '') => `<div class="scrim"></div><div class="sht ${cls}"><div class="sh-h"><div><b>${title}</b>${sub ? `<span>${sub}</span>` : ''}</div><i>✕</i></div><div class="sh-b">${rows}</div></div>`;
/** A menu row as SheetAction draws it: a label, a muted hint to its right (wraps under when long). cls: 'pri' (the gold one) */
export const action = (label, hint = '', cls = '') => `<div class="sa ${cls}"><b>${label}</b>${hint ? `<span>${hint}</span>` : ''}</div>`;
/** Log rows as the log sheet draws them. `extra(i)` → HTML put at the right end of row i; `cls(i)` → a class for row i. */
export const logRows = (lang, extra = () => '', cls = () => '') => LOG[lang].map(([t, s], i) => `<div class="lr ${cls(i)}" data-i="${i}"><s>${t}</s><p>${s}</p>${extra(i)}</div>`).join('');
/** The ••• menu as it is today (the rows that matter), to add an entry to. */
export const menuRows = (lang) => (lang === 'es'
  ? [action('Registro', '212 líneas'), action('Mostrar lo que pasa', 'Apagado'), action('Resumen al volver', 'Encendido'), action('Tirar un dado'), action('Vista de lista')]
  : [action('Log', '212 lines'), action('Show what happens', 'Off'), action('Recap when I come back', 'On'), action('Roll a die'), action('List view')]).join('');

/** One phone of one option. */
export function phoneOf(opt, kase) {
  const lang = kase === 'es' ? 'es' : 'en';
  const add = typeof opt.cases?.[kase] === 'function' ? opt.cases[kase](lang) : (opt.cases?.[kase] ?? {});
  const s = scene(lang);
  const html = phone({ ...s, ...add, cls: `${s.cls} ${add.cls ?? ''} o-${opt.id} c-${kase}` }).replace('<div class="ph ', `<div data-opt="${opt.id}" data-case="${kase}" class="ph `);
  return add.modal ? html.replace(/<\/div>\s*$/, `<div class="mod">${add.modal}</div></div>`) : html;
}

export const kitCss = () => `${tableCss()}
/* the app's sheet, rows and small parts */
.ph{position:relative;overflow:hidden}
.ph .mod{position:absolute;inset:0;z-index:60;display:flex;flex-direction:column;justify-content:flex-end;font-family:WS,sans-serif}
.ph .scrim{position:absolute;inset:0;background:rgba(0,0,0,.55)}
.ph .sht{position:relative;max-height:88%;background:var(--sf);border:1px solid var(--bd);border-bottom:0;border-radius:16px 16px 0 0;display:flex;flex-direction:column;overflow:hidden}
.ph .sh-h{display:flex;align-items:center;justify-content:space-between;padding:14px 16px 8px;border-bottom:1px solid var(--bd)}
.ph .sh-h b{display:block;font:600 17px/22px NS,serif;color:var(--tx)}.ph .sh-h span{display:block;font-size:13px;line-height:17px;color:var(--mu);margin-top:2px}
.ph .sh-h i{font-style:normal;font-size:18px;color:var(--mu);width:32px;text-align:right}
.ph .sh-b{padding:16px;display:flex;flex-direction:column;gap:8px;overflow:hidden}
.ph .sa{min-height:46px;box-sizing:border-box;padding:6px 14px;border-radius:8px;background:var(--el);display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;column-gap:12px}
.ph .sa b{font:500 15px/20px WS,sans-serif;color:var(--tx)}.ph .sa span{font-size:13px;line-height:17px;color:var(--mu)}
.ph .sa.pri{background:var(--g)}.ph .sa.pri b,.ph .sa.pri span{color:var(--bg)}
.ph .scr{position:absolute;inset:0;background:var(--bg);display:flex;flex-direction:column}
.ph .scr-h{display:flex;align-items:center;gap:10px;padding:54px 16px 12px;border-bottom:1px solid var(--bd)}.ph .scr-h i{font-style:normal;font-size:26px;line-height:26px;color:var(--t2);width:20px}
.ph .scr-h b{display:block;font:600 20px/26px NS,serif;color:var(--tx)}.ph .scr-h span{display:block;font-size:13px;color:var(--mu)}
.ph .scr-b{padding:12px 16px;display:flex;flex-direction:column;overflow:hidden;flex:1}
.ph .dk{display:flex;align-items:center;gap:10px;min-height:44px;border-bottom:1px solid var(--bd)}.ph .dk s{text-decoration:none;width:18px;color:var(--mu);font-size:13px}.ph .dk b{flex:1;font:500 15px/20px WS,sans-serif;color:var(--tx)}.ph .dk span{font-size:12px;color:var(--mu)}.ph .dk.on{background:var(--el);margin:0 -16px;padding:0 16px}
.ph .lr{display:flex;gap:10px;padding:6px 0;border-bottom:1px solid var(--bd);align-items:flex-start}
.ph .lr s{text-decoration:none;font-size:13px;line-height:19px;color:var(--mu);width:30px;flex:none}.ph .lr p{margin:0;font-size:14px;line-height:19px;color:var(--tx);flex:1}
`;

const fn = (f) => { if (!f) return 'null'; const s = f.toString(); return /^(async\s+)?(function|\(|[\w$]+\s*=>)/.test(s) ? s : `function ${s}`; };
/** The script every page carries: runs each option's mount() on its phones (to draw with real positions). */
export const kitJs = (opts) => `
const OPTS = {${opts.map((o) => `${JSON.stringify(o.id)}: { mount: ${fn(o.mount)} }`).join(',\n')}};
const helper = (ph) => {
  const tb = ph.querySelector('.tb');
  const zoom = () => ph.getBoundingClientRect().width / ph.offsetWidth;
  /** A thing's box in points of the table (.tb), or of the whole phone with whole=true: {x, y, w, h, cx, cy}. */
  const box = (sel, whole) => { const e = typeof sel === 'string' ? ph.querySelector(sel) : sel; if (!e) return null; const z = zoom(), a = e.getBoundingClientRect(), b = (whole ? ph : tb).getBoundingClientRect(); const r = { x: (a.left - b.left) / z, y: (a.top - b.top) / z, w: a.width / z, h: a.height / z }; r.cx = r.x + r.w / 2; r.cy = r.y + r.h / 2; return r; };
  /** A layer to draw in: over the table (above the cards, under the bottom line), or with whole=true over the whole phone (above a sheet). */
  const layer = (whole) => { const e = document.createElement('div'); e.setAttribute('class', 'lay'); e.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:' + (whole ? 70 : 20); (whole ? ph : tb).appendChild(e); return e; };
  return { ph, tb, box, layer, card: (k) => ph.querySelector('.cd[data-k="' + k + '"]') };
};
const start = () => {
  for (const ph of document.querySelectorAll('.ph[data-opt]')) { try { const o = OPTS[ph.dataset.opt]; o.mount && o.mount(ph, ph.dataset.case, helper(ph)); } catch (e) { console.error(ph.dataset.opt, ph.dataset.case, e); } }
  window.__ready = true;
};
(document.fonts ? document.fonts.ready : Promise.resolve()).then(() => setTimeout(start, 60));
`;

export async function allOptions(only) {
  const dir = new URL('.', import.meta.url);
  const files = fs.readdirSync(dir).filter((f) => /^opt-.*\.mjs$/.test(f) && (!only || only.includes(f))).sort();
  const out = [];
  for (const f of files) for (const o of (await import(new URL(`${f}?${Date.now()}`, dir))).default) out.push({ ...o, file: f });
  return out;
}

/** A bare page of one file's options: what a designer looks at while working (shot.mjs takes its picture). */
export function previewPage(opts, theme = '') {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>preview</title><style>${kitCss()}
body{margin:0;background:#07090c;color:#b6c7e8;font:14px WS,sans-serif}.r{display:flex;gap:18px;padding:14px}.c{flex:none}.c p{margin:0 0 8px;height:18px}
${opts.map((o) => o.css ?? '').join('\n')}</style></head><body class="${theme}">
${opts.map((o) => `<div class="r" id="r-${o.id}">${CASES.map((k) => `<div class="c"><p>${o.id} · ${k}</p>${phoneOf(o, k)}</div>`).join('')}</div>`).join('')}
<script>${kitJs(opts)}</script></body></html>`;
}

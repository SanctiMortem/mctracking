/**
 * The design board's kit (docs/design/arrows): the table as the app draws it (../../table-recap/src/table.mjs),
 * the scenes every option is shown on, and the page around them. An option is one module, src/opt-*.mjs (see BRIEF.md).
 */
import fs from 'node:fs';
import { card, phone } from '../../table-recap/src/table.mjs';
import { css as inlined } from '../../table-recap/src/css.mjs';

export { card };
const LANDS = [['badlands', 'choked', 'cata', 'aisle'], ['mountain', 'summit', 'tower', 'bluffs', 'arena'], ['ring', 'signet', 'greaves', 'mirror']];
const MINE = [['shaman', 'hoarder', 'atarka', 'tyrant', 'lathliss'], ['tempest', 'oath', 'myring', 'mysignet', 'mygreaves', 'amulet'], ['l0', 'l1', 'l2', 'l3', 'l4', 'l5', 'l6']];
const SMALL = [{ name: 'Beto', shield: 3, cards: ['b1', 'b2', 'b3', 'cutthroat'] }, { name: 'Caro', shield: 2, cards: ['c1', 'c2', 'artist'] }];
const base = { w: 375, lang: 'en', life: { you: 34, ana: 31, beto: 40, caro: 27 }, name: 'Ana', large: [...LANDS, ['shinobi', 'goldspanA', 'celebrant', 'strix']], small: SMALL, mine: MINE };

/**
 * The scenes: four moments of combat and damage. Every option is drawn on these, unchanged except for what it adds.
 * Each scene's `hits` says who hits what, for how much: an option reads them in mount() (`h.hits`) and draws them.
 *   from / to: a card's data-k, or a player: 'you' (your life box, top right), 'ana' | 'beto' | 'caro' (their box in the top row),
 *   or 'spell' (the spell's small card: the option draws it; by: who cast it). n: damage. lethal: the creature hit dies of it.
 */
export const SCENES = {
  /** Ana's turn, combat damage: her Goldspan Dragon, unblocked, hits you for 4. */
  one: { ...base, who: 'ana', label: "Ana's turn 6 · Combat damage", bar: 'dim', cls: 'up', line: { title: 'Goldspan Dragon', detail: 'Ana attacks you · 4 damage', card: 'goldspanA' },
    hits: [{ from: 'goldspanA', to: 'you', n: 4 }] },
  /** Your turn, combat damage: Atarka hits Beto for 6, Balefire Dragon hits Caro for 6, Hoarding Dragon was blocked by Beto's creature b2 (it deals 4 to it: lethal; takes 2 back). */
  three: { ...base, who: null, yours: true, label: 'Your turn 7 · Combat damage', bar: 'mine', cls: 'up', line: { title: 'Combat damage', detail: 'Beto takes 6 · Caro takes 6 · 1 blocked', card: 'atarka' },
    hits: [{ from: 'atarka', to: 'beto', n: 6 }, { from: 'tyrant', to: 'caro', n: 6 }, { from: 'hoarder', to: 'b2', n: 4, lethal: true }, { from: 'b2', to: 'hoarder', n: 2 }] },
  /** Your turn, combat damage: your Lathliss was blocked by Ana's Celebrant; they trade damage: 6 to the Celebrant (lethal), 3 back to Lathliss (it lives). */
  trade: { ...base, who: null, yours: true, label: 'Your turn 7 · Combat damage', bar: 'mine', cls: 'up', line: { title: 'Lathliss, Dragon Queen', detail: 'blocked by Ana · deals 6, takes 3', card: 'lathliss' },
    hits: [{ from: 'lathliss', to: 'celebrant', n: 6, lethal: true }, { from: 'celebrant', to: 'lathliss', n: 3 }] },
  /** Ana's turn: Beto's spell (the small card 'bolt') deals 3 to your Fanatic of Xenagos ('shaman': lethal) and 3 to you. */
  spell: { ...base, who: 'ana', label: "Ana's turn 6 · Main 2", bar: 'dim', cls: 'up', line: { title: 'Searing Blaze', detail: 'Beto · 3 to Fanatic of Xenagos, 3 to you', card: 'bolt' },
    hits: [{ from: 'spell', by: 'beto', card: 'bolt', to: 'shaman', n: 3, lethal: true }, { from: 'spell', by: 'beto', card: 'bolt', to: 'you', n: 3 }] },
};
export const CASES = { arrow: ['one', 'three', 'trade', 'spell'] };
export const CASE_NAMES = {
  one: ['One attacker hits you', 'creature to player'], three: ['Three attackers, two players, one blocked', 'several at once'],
  trade: ['A blocked creature trades damage', 'both ways; one dies, one lives'], spell: ['A spell hits a creature and you', 'spell to creature and to player'],
};

/** One phone of one option. `kase`: a key of CASE_NAMES. */
export function phoneOf(opt, kase) {
  const scene = kase;
  const add = opt.cases?.[kase] ?? {};
  const s = SCENES[scene];
  return phone({ ...s, ...add, cls: `${s.cls ?? ''} ${add.cls ?? ''} o-${opt.id} c-${kase}${kase === 'rest' ? ' rest play' : ''}` })
    .replace('<div class="ph ', `<div data-opt="${opt.id}" data-case="${kase}" data-hits='${JSON.stringify(s.hits)}' class="ph `);
}

export const kitCss = () => `${inlined('table.css')}
/* the kit */
.th2{--bg:#121110;--bg2:#181615;--sf:#201d1a;--el:#2b2622;--tx:#f5efe6;--t2:#d9cbb8;--mu:#a3937c;--g:#ffb224;--v:#bd93ff;--r:#ff7480;--bd:#3d3426;--bd2:#6b5a3e}
.ph .cd.gone{visibility:hidden}
.ph .dim{background:color-mix(in srgb,var(--g) 30%,var(--bg));color:color-mix(in srgb,var(--g) 55%,var(--bg));border-color:transparent}
/* "What stays": the same animation, held at its end. */
.ph.rest *,.ph.rest *::before,.ph.rest *::after,.ph.rest,.ph.rest::before,.ph.rest::after{animation-delay:-600s!important;animation-play-state:paused!important;transition:none!important}
@media (prefers-reduced-motion:reduce){.ph *,.ph *::before,.ph *::after{animation-delay:-600s!important;animation-play-state:paused!important}}
/* With reduced motion the arrows stay as their end state for their time, then go: the wrapper that fades them out (class ending in -out) is not frozen at its end. */
@media (prefers-reduced-motion:reduce){.ph [class$="-out"]{animation-delay:0s!important;animation-play-state:running!important}}
`;

/** A function's source as a value (a method written short, `mount(ph) {…}`, needs the word in front). */
const fn = (f) => { if (!f) return 'null'; const s = f.toString(); return /^(async\s+)?(function|\(|[\w$]+\s*=>)/.test(s) ? s : `function ${s}`; };

/** The script every page carries: runs each option's mount() on its phones, and replays them. */
export const kitJs = (opts) => `
const OPTS = {${opts.map((o) => `${JSON.stringify(o.id)}: { loop: ${o.loop ?? 7000}, mount: ${fn(o.mount)} }`).join(',\n')}};
const helper = (ph) => {
  const tb = ph.querySelector('.tb');
  const zoom = () => ph.getBoundingClientRect().width / ph.offsetWidth;
  /** A thing's box in points of the table (.tb), whatever the page's zoom: {x, y, w, h, cx, cy}. */
  const box = (sel) => { const e = typeof sel === 'string' ? ph.querySelector(sel) : sel; if (!e) return null; const z = zoom(), a = e.getBoundingClientRect(), b = tb.getBoundingClientRect(); const r = { x: (a.left - b.left) / z, y: (a.top - b.top) / z, w: a.width / z, h: a.height / z }; return { ...r, cx: r.x + r.w / 2, cy: r.y + r.h / 2 }; };
  /** A layer for the option to draw in, with the table's place and size (so its points are the table's), lying over the whole phone: a line may run up into the top row (negative y). A div, or an svg. */
  const layer = (svg) => { const e = svg ? document.createElementNS('http://www.w3.org/2000/svg', 'svg') : document.createElement('div'); e.setAttribute('class', 'lay'); if (svg) { e.style.overflow = 'visible'; e.setAttribute('width', tb.clientWidth); e.setAttribute('height', tb.clientHeight); } e.style.cssText = 'position:absolute;left:0;top:' + tb.offsetTop + 'px;width:' + tb.clientWidth + 'px;height:' + tb.clientHeight + 'px;pointer-events:none;z-index:24;overflow:visible'; ph.appendChild(e); return e; };
  /** Where a hit starts or ends: a card by its data-k, or a player ('you' = your life box, else their box in the top row), as a box in points of the table (.tb). Boxes in the top row have a negative y: the svg layer shows them (overflow visible). */
  const end = (k) => box(k === 'you' ? '.me' : ['ana', 'beto', 'caro'].includes(k) ? '.ch[data-c="' + k + '"]' : '.cd[data-k="' + k + '"]');
  return { ph, tb, box, layer, end, hits: JSON.parse(ph.dataset.hits || '[]'), card: (k) => ph.querySelector('.cd[data-k="' + k + '"]') };
};
const play = (ph) => { if (ph.classList.contains('rest')) return; ph.classList.remove('play'); void ph.offsetWidth; ph.classList.add('play'); };
const start = () => {
  for (const ph of document.querySelectorAll('.ph[data-opt]')) {
    const o = OPTS[ph.dataset.opt];
    try { o.mount && o.mount(ph, ph.dataset.case, helper(ph)); } catch (e) { console.error(ph.dataset.opt, ph.dataset.case, e); }
    play(ph);
    if (!ph.classList.contains('rest')) setInterval(() => { if (!document.hidden && !window.__still) play(ph); }, o.loop);
  }
  window.__replay = () => document.querySelectorAll('.ph[data-opt]').forEach(play);
  window.__ready = true;
};
(document.fonts ? document.fonts.ready : Promise.resolve()).then(() => setTimeout(start, 60));
`;

/** Every option module in this folder, by piece, in file order. */
export async function allOptions(only) {
  const dir = new URL('.', import.meta.url);
  const files = fs.readdirSync(dir).filter((f) => /^opt-.*\.mjs$/.test(f) && (!only || only.includes(f))).sort();
  const out = [];
  for (const f of files) for (const o of (await import(new URL(`${f}?${Date.now()}`, dir))).default) out.push({ ...o, file: f });
  return out;
}

/** A bare page of one file's options: what a designer looks at while working (shot.mjs takes its pictures). */
export function previewPage(opts, theme = '') {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>preview</title><style>${kitCss()}
body{margin:0;background:#07090c;color:#b6c7e8;font:14px WS,sans-serif}.r{display:flex;gap:18px;padding:14px}.c{flex:none}.c p{margin:0 0 8px;height:18px}
${opts.map((o) => o.css ?? '').join('\n')}</style></head><body class="${theme}">
${opts.map((o) => `<div class="r" id="r-${o.id}">${CASES[o.piece].map((k) => `<div class="c"><p>${o.id} · ${k}</p>${phoneOf(o, k)}</div>`).join('')}</div>`).join('')}
<script>${kitJs(opts)}</script></body></html>`;
}

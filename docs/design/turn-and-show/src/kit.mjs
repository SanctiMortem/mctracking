/**
 * The design board's kit (docs/design/turn-and-show): the table as the app draws it (../../table-recap/src/table.mjs),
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

/** The scenes. Every option is drawn on these, unchanged except for what the option itself adds. */
export const SCENES = {
  // ── "Your turn" ──
  /** Your turn has just begun (the app already makes the turn label and the Next step button gold). */
  begin: { ...base, who: null, yours: true, label: 'Your turn 7 · Main 1', bar: 'mine' },
  /** Ana's turn; the game waits for you: Beto's Vindicate is aimed at your Atarka. (The app already makes your life box, the line and Pass violet.) */
  waiting: { ...base, who: 'ana', label: "Ana's turn 6 · Main 2", bar: 'pass', meAct: true, cls: 'up', line: { tone: 'act', title: 'Vindicate', detail: 'Beto casts it → Atarka, World Render · answer or pass', card: 'vindicate' } },
  // ── The live show ──
  /** A stop: Beto's Vindicate ("Destroy target permanent") is aimed at your Atarka, World Render. Your pass setting: until something targets me. */
  aimed: { ...base, who: 'ana', label: "Ana's turn 6 · Main 2", bar: 'pass', meAct: true, cls: 'up', line: { tone: 'act', title: 'Vindicate', detail: 'Beto casts it → Atarka, World Render · answer or pass', card: 'vindicate' } },
  /** A stop: Ana casts Damnation ("Destroy all creatures"). Nothing is aimed at you; the game stopped because your setting is "Hold when I could answer". */
  could: { ...base, who: 'ana', label: "Ana's turn 6 · Main 2", bar: 'pass', meAct: true, cls: 'up', line: { tone: 'act', title: 'Damnation', detail: 'Ana casts it · answer or pass', card: 'damnation' } },
  /**
   * The end of Ana's turn, which you passed whole ("Pass this turn"): Beto's turn has just begun and the board is as Ana's turn left it.
   * What happened in it: Damnation destroyed every creature (yours: Fanatic of Xenagos 'shaman', Hoarding Dragon 'hoarder', Atarka 'atarka',
   * Balefire 'tyrant', Lathliss 'lathliss'; Ana's four; Beto's four; Caro's three), then Caro's Blood Artist drained: you 34→29, Ana 31→27, Beto 40→36, Caro 27→39.
   * The scene draws the board AFTER it; the creatures that died are still in the page (class "gone" on them: the kit hides them) so an option can show where they stood.
   */
  recap: {
    ...base, who: 'beto', label: "Beto's turn 7 · Upkeep", bar: 'dim', cls: 'up', life: { you: 29, ana: 27, beto: 36, caro: 39 },
    large: [...LANDS, [['shinobi', 'gone'], ['goldspanA', 'gone'], ['celebrant', 'gone'], ['strix', 'gone']]],
    small: [{ name: 'Beto', shield: 0, cards: [['b1', 'gone'], ['b2', 'gone'], ['b3', 'gone'], ['cutthroat', 'gone']] }, { name: 'Caro', shield: 0, cards: [['c1', 'gone'], ['c2', 'gone'], ['artist', 'gone']] }],
    mine: [[['shaman', 'gone'], ['hoarder', 'gone'], ['atarka', 'gone'], ['tyrant', 'gone'], ['lathliss', 'gone']], MINE[1], MINE[2]],
    line: { title: 'Upkeep', detail: "Beto's turn 7", card: null },
  },
};
export const CASES = { turn: ['begin', 'rest', 'waiting'], show: ['aimed', 'could', 'recap'] };
export const CASE_NAMES = {
  begin: ['Your turn begins', 'plays once'], rest: ['What stays', 'for as long as it is your turn'], waiting: ['The game waits for you', "in someone else's turn: a different, smaller cue"],
  aimed: ['A spell aimed at your card', 'your setting: until something targets me'], could: ['A board wipe, nothing aimed at you', 'your setting: hold when I could answer'], recap: ['The turn you passed, summed up', 'after "Pass this turn"'],
};

/** One phone of one option. `kase`: a key of CASE_NAMES. */
export function phoneOf(opt, kase) {
  const scene = kase === 'rest' ? 'begin' : kase;
  const add = (opt.cases?.[kase] ?? (kase === 'rest' ? opt.cases?.begin : null)) ?? {};
  const s = SCENES[scene];
  return phone({ ...s, ...add, cls: `${s.cls ?? ''} ${add.cls ?? ''} o-${opt.id} c-${kase}${kase === 'rest' ? ' rest play' : ''}` })
    .replace('<div class="ph ', `<div data-opt="${opt.id}" data-case="${kase}" class="ph `);
}

export const kitCss = () => `${inlined('table.css')}
/* the kit */
.th2{--bg:#121110;--bg2:#181615;--sf:#201d1a;--el:#2b2622;--tx:#f5efe6;--t2:#d9cbb8;--mu:#a3937c;--g:#ffb224;--v:#bd93ff;--r:#ff7480;--bd:#3d3426;--bd2:#6b5a3e}
.ph .cd.gone{visibility:hidden}
.ph .dim{background:color-mix(in srgb,var(--g) 30%,var(--bg));color:color-mix(in srgb,var(--g) 55%,var(--bg));border-color:transparent}
/* "What stays": the same animation, held at its end. */
.ph.rest *,.ph.rest *::before,.ph.rest *::after,.ph.rest,.ph.rest::before,.ph.rest::after{animation-delay:-600s!important;animation-play-state:paused!important;transition:none!important}
@media (prefers-reduced-motion:reduce){.ph *,.ph *::before,.ph *::after{animation-delay:-600s!important;animation-play-state:paused!important}}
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
  /** A layer over the table for the option to draw in (above the cards, under the bottom line): a div, or an svg with the table's size. */
  const layer = (svg) => { const e = svg ? document.createElementNS('http://www.w3.org/2000/svg', 'svg') : document.createElement('div'); e.setAttribute('class', 'lay'); if (svg) { e.setAttribute('width', tb.clientWidth); e.setAttribute('height', tb.clientHeight); } e.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none;z-index:24;overflow:visible'; tb.appendChild(e); return e; };
  return { ph, tb, box, layer, card: (k) => ph.querySelector('.cd[data-k="' + k + '"]') };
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

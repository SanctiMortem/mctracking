/**
 * The design board's kit (docs/design/stats-look): a phone showing a screen of the main app in its new style (Home, the pod
 * page, History as built: research in the shared note stats-look-research.md), the parts of that style as helpers, and an
 * invented pod's numbers of the right size. An option is one module, src/opt-*.mjs (see BRIEF.md).
 */
import fs from 'node:fs';
import { card } from '../../table-recap/src/table.mjs';
import { css as inlined } from '../../table-recap/src/css.mjs';

export { card };

// ── Invented data (no real player): a pod of 9 with 37 decks, this month. Shapes are the app's own. ──
/** v2 rankings, players: min 3 matches to be ranked. vs = wins vs expected (wins − Σ 1/pod size). */
export const PLAYERS = [
  { name: 'Marisol', m: 21, w: 9, pct: 43, vs: 3.6, often: 'Atarka, World Render', art: 'atarka' },
  { name: 'Iker', m: 18, w: 7, pct: 39, vs: 2.4, often: 'Lathliss, Dragon Queen', art: 'lathliss' },
  { name: 'Dani', m: 23, w: 7, pct: 30, vs: 1.1, often: 'Goldspan Dragon', art: 'goldspan' },
  { name: 'Renata', m: 14, w: 4, pct: 29, vs: 0.4, often: 'Balefire Dragon', art: 'tyrant' },
  { name: 'Tomás', m: 19, w: 5, pct: 26, vs: 0.1, often: 'Hoarding Dragon', art: 'hoarder' },
  { name: 'Octavio', m: 12, w: 3, pct: 25, vs: -0.1, often: 'Fanatic of Xenagos', art: 'shaman' },
  { name: 'Lucía', m: 16, w: 3, pct: 19, vs: -1.2, often: 'Shinobi', art: 'shinobi' },
  { name: 'Bruno', m: 9, w: 1, pct: 11, vs: -1.4, often: 'Strix', art: 'strix' },
  { name: 'Ximena', m: 2, w: 1, pct: 50, vs: 0.5, often: 'Celebrant', art: 'celebrant', unranked: true },
];
/** v2 rankings, decks: min 5 matches. colors: W U B R G letters. 37 in all: the first 12 are named, `MORE_DECKS` says how many follow. */
export const DECKS = [
  { name: 'Dragons of Tarkir', cmd: 'Atarka, World Render', owner: 'Marisol', colors: 'RG', m: 12, w: 6, pct: 50, art: 'atarka' },
  { name: 'Queen of Embers', cmd: 'Lathliss, Dragon Queen', owner: 'Iker', colors: 'R', m: 10, w: 4, pct: 40, art: 'lathliss' },
  { name: 'Treasure Storm', cmd: 'Goldspan Dragon', owner: 'Dani', colors: 'R', m: 11, w: 4, pct: 36, art: 'goldspan' },
  { name: 'Slow Burn', cmd: 'Balefire Dragon', owner: 'Renata', colors: 'BR', m: 9, w: 3, pct: 33, art: 'tyrant' },
  { name: 'The Hoard', cmd: 'Hoarding Dragon', owner: 'Tomás', colors: 'UR', m: 8, w: 2, pct: 25, art: 'hoarder' },
  { name: 'Night Shift', cmd: 'Shinobi', owner: 'Lucía', colors: 'UB', m: 7, w: 2, pct: 29, art: 'shinobi' },
  { name: 'Party Tricks', cmd: 'Celebrant', owner: 'Dani', colors: 'WG', m: 6, w: 2, pct: 33, art: 'celebrant' },
  { name: 'Owl Post', cmd: 'Strix', owner: 'Bruno', colors: 'WUB', m: 6, w: 1, pct: 17, art: 'strix' },
  { name: 'Satyr Rush', cmd: 'Fanatic of Xenagos', owner: 'Octavio', colors: 'RG', m: 5, w: 1, pct: 20, art: 'shaman' },
  { name: 'Five-Colour Soup', cmd: 'Atarka, World Render', owner: 'Tomás', colors: 'WUBRG', m: 4, w: 1, pct: 25, art: 'atarka', unranked: true },
  { name: 'Mono-Red Again', cmd: 'Lathliss, Dragon Queen', owner: 'Bruno', colors: 'R', m: 3, w: 0, pct: 0, art: 'lathliss', unranked: true },
  { name: 'Untitled 3', cmd: 'Goldspan Dragon', owner: 'Ximena', colors: 'R', m: 2, w: 1, pct: 50, art: 'goldspan', unranked: true },
];
export const MORE_DECKS = 25;
export const COMMANDERS = DECKS.slice(0, 5).map((d) => ({ name: d.cmd, m: d.m + 3, pct: d.pct - 2, art: d.art, colors: d.colors }));
/** Pod highlights (v1 /api/stats/pod-highlights): the 14 values the app has today. */
export const HIGHLIGHTS = {
  total_matches: 34, most_active: ['Dani', 23], top_winner: ['Marisol', 43], play_time: '61 h 20 m', infect_wins: 2, combo_wins: 5,
  biggest_hit: ['Iker', 31], most_healed: ['Renata', 148], life_lost: ['Bruno', 512], biggest_swing: ['Marisol', 44],
  longest_match: '3 h 12 m', aggression_turn: 5.4, avg_turn: '2 m 48 s', loss_streak: ['Bruno', 6],
};
/** One player's page (v1 player stats + v2 extras). */
export const PLAYER = {
  name: 'Marisol', m: 21, w: 9, l: 11, d: 1, pct: 43, vs: 3.6, avgTurn: '2 m 31 s', longestTurn: '11 m 04 s',
  placement: { average: 2.1, top2: 62, firstOut: 14 },
  wins: [['Combat damage', 5], ['Commander damage', 2], ['Combo', 1], ['Concession', 1]],
  career: [['Going first', '50%', '4 of 8'], ['4 players', '44%', '7 of 16'], ['Fastest win', 'turn 7', ''], ['Longest game', '3 h 12 m', '']],
  decks: [['Dragons of Tarkir', 12, 50, 'atarka'], ['Five-Colour Soup', 5, 40, 'atarka'], ['Night Shift (borrowed)', 4, 25, 'shinobi']],
};
/** One deck's page (v1 deck stats + v2 colours). */
export const DECK = {
  name: 'Dragons of Tarkir', cmd: 'Atarka, World Render', owner: 'Marisol', colors: 'RG', m: 12, w: 6, pct: 50,
  wins: [['Combat damage', 4], ['Commander damage', 2]],
  best: [['Owl Post', '3–0'], ['The Hoard', '2–0'], ['Night Shift', '2–1']], worst: [['Queen of Embers', '0–3'], ['Treasure Storm', '1–2']],
  colours: [['against blue', 67, 6], ['against black', 50, 4], ['against red', 33, 9]],
};
/** Someone new: 3 matches, 1 win, one deck, no pod. Nothing is ranked yet (players need 3 matches, decks 5). */
export const NEWBIE = { name: 'You', m: 3, w: 1, pct: 33, deck: ['Untitled 1', 3, 33, 'hoarder'], need: { player: 3, deck: 5 } };

export const CASES = ['landing', 'more', 'drill', 'empty', 'long', 'es'];
export const CASE_NAMES = {
  landing: ['1 · The Stats page', 'what you see first: this month in your pod'],
  more: ['2 · Further down', 'the same page, scrolled'],
  drill: ['3 · One player or one deck', 'looking up a record before a game'],
  empty: ['4 · Someone new', 'three matches, almost no data'],
  long: ['5 · A long list', '9 players, 37 decks'],
  es: ['In Spanish', 'the Stats page again'],
};

// ── The new style's parts, as the redesigned screens build them ──
const MANA = { W: '#f5f0d0', U: '#3a7bd5', B: '#6b6b7e', R: '#d4380d', G: '#2d7d2d', C: '#9ca3af' };
/** Mana identity as small dots (components/ui/ManaIdentityRow). */
export const mana = (colors, size = 10) => `<span class="mna">${[...colors].map((c) => `<i style="width:${size}px;height:${size}px;background:${MANA[c]}"></i>`).join('')}</span>`;
/** A commander's art thumbnail, 50×42 as the new screens use it (a stand-in picture from the kit). */
export const art = (key, w = 50, h = 42) => `<span class="ar" style="width:${w}px;height:${h}px">${card(key, Math.round(w * 1.25))}</span>`;
/** A player's round avatar with their initial (components/pod/PlayerAvatar). */
export const avatar = (name, size = 36) => `<span class="av" style="width:${size}px;height:${size}px;font-size:${Math.round(size * 0.42)}px">${name[0]}</span>`;
/** Section title, with an optional link on the right (components/home/SectionHead): 15px serif, sentence case. */
export const sectionHead = (title, link = '') => `<div class="shd"><b>${title}</b>${link ? `<a>${link}</a>` : ''}</div>`;
/** A grouped list (surface, radius 6, hairlines between rows of 56): pass rows made with row(). */
export const group = (rows) => `<div class="grp">${rows}</div>`;
/** A row of a grouped list: lead (avatar/art/rank html), title, sub line, right-hand html (a number). cls 'top': the leader (gold number). */
export const row = (lead, title, sub = '', right = '', cls = '') => `<div class="rw2 ${cls}">${lead}<div class="rt"><b>${title}</b>${sub ? `<span>${sub}</span>` : ''}</div>${right ? `<div class="rr">${right}</div>` : ''}</div>`;
/** The win-rate ring (components/ui/CircularWinRate). */
export const ring = (pct, size = 84, label = '') => { const r = size / 2 - 5, c = 2 * Math.PI * r; return `<span class="rg" style="width:${size}px;height:${size}px"><svg viewBox="0 0 ${size} ${size}"><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--el)" stroke-width="5"/><circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="var(--g)" stroke-width="5" stroke-linecap="round" stroke-dasharray="${(c * pct) / 100} ${c}" transform="rotate(-90 ${size / 2} ${size / 2})"/></svg><b>${pct}%</b>${label ? `<s>${label}</s>` : ''}</span>`; };
/** The pod filter as Home has it: a title with a chevron (it opens a sheet). */
export const podTitle = (name) => `<span class="pod">${name}<i>⌄</i></span>`;
/** Segmented tabs (surface track, raised active tab, 44 high). */
export const tabs = (names, on = 0) => `<div class="tbs">${names.map((n, i) => `<span class="${i === on ? 'on' : ''}">${n}</span>`).join('')}</div>`;
/** The gold button: one per screen. */
export const goldButton = (label) => `<div class="gb">${label}</div>`;

const TABS = { en: ['Home', 'Decks', 'History', 'Players', 'Stats'], es: ['Inicio', 'Mazos', 'Historial', 'Jugadores', 'Stats'] };
/**
 * One phone. `body`: the screen's HTML (it scrolls: what does not fit is cut at the tab bar, as on a phone).
 * `title`: the screen title's HTML (24px serif; pass podTitle() beside it if the option wants). `back`: a drill-down (a back arrow, no tab bar).
 */
export function screenOf({ title, body, back = false, lang = 'en', cls = '' }) {
  return `<div class="ph app ${cls}" style="width:375px;height:812px"><div class="sb"></div><div class="hdr">${back ? '<i class="bk">‹</i>' : ''}<h1>${title}</h1></div><div class="bd ${back ? 'nb' : ''}">${body}</div>${back ? '' : `<div class="tbar">${TABS[lang].map((t, i) => `<span class="${i === 4 ? 'on' : ''}"><i></i>${t}</span>`).join('')}</div>`}</div>`;
}

/** One phone of one option: the case is a function (lang) => { title, body, back? } or such an object. */
export function phoneOf(opt, kase) {
  const lang = kase === 'es' ? 'es' : 'en';
  const c = opt.cases?.[kase];
  const s = typeof c === 'function' ? c(lang) : c ?? { title: kase, body: '' };
  return screenOf({ ...s, lang, cls: `o-${opt.id} c-${kase}` }).replace('<div class="ph ', `<div data-opt="${opt.id}" data-case="${kase}" class="ph `);
}

export const kitCss = () => `${inlined('table.css')}
.th2{--bg:#121110;--bg2:#181615;--sf:#201d1a;--el:#2b2622;--tx:#f5efe6;--t2:#d9cbb8;--mu:#9c9085;--g:#ffb224;--gc:#7a2e12;--on:#1a1206;--r:#ff7480;--ok:#62bd82;--bd:#6b5a3e66;--bd2:#6b5a3e}
:root{--gc:#6b5600;--on:#10141a;--ok:#4a9e6a;--bd:#3a455460;--bd2:#3a4554}
/* a screen of the main app, new style */
.ph.app{background:var(--bg);font:400 13px/18px WS,sans-serif;color:var(--tx)}
.app .sb{height:47px}
.app .hdr{display:flex;align-items:center;gap:8px;padding:6px 16px 8px;min-height:44px}.app .hdr h1{font:700 24px/30px NS,serif;margin:0;display:flex;align-items:baseline;gap:10px;flex:1;min-width:0}.app .hdr .bk{font-style:normal;font-size:28px;line-height:30px;color:var(--t2);width:18px}
.app .bd{position:absolute;inset:105px 0 83px;overflow:hidden;padding:0 16px;display:flex;flex-direction:column;gap:12px}.app .bd.nb{bottom:0}.app .bd>*{flex:none}
.app .tbar{position:absolute;inset:auto 0 0;height:83px;background:var(--sf);border-top:1px solid var(--bd);display:flex;padding:8px 6px 0}.app .tbar span{flex:1;text-align:center;font-size:10.5px;color:var(--mu)}.app .tbar span i{display:block;width:22px;height:22px;margin:0 auto 3px;border-radius:6px;border:1.500px solid currentColor;opacity:.7}.app .tbar .on{color:var(--g)}
.app .pod{font:600 15px/20px NS,serif;color:var(--t2);white-space:nowrap}.app .pod i{font-style:normal;margin-left:4px;color:var(--mu)}
.app .shd{display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:44px;margin-bottom:-8px}.app .shd b{font:600 15px/20px NS,serif;color:var(--t2)}.app .shd a{font:500 13px/18px WS,sans-serif;color:var(--g)}
.app .grp{background:var(--sf);border-radius:6px;overflow:hidden}
.app .rw2{display:flex;align-items:center;gap:12px;min-height:56px;padding:7px 12px;border-top:1px solid var(--bd)}.app .rw2:first-child{border-top:0}
.app .rw2 .rt{flex:1;min-width:0}.app .rw2 .rt b{display:block;font:500 15px/20px WS,sans-serif;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.app .rw2 .rt span{display:block;font-size:13px;line-height:17px;color:var(--mu);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.app .rw2 .rr{font:600 20px/24px NS,serif;color:var(--tx);text-align:right;white-space:nowrap}.app .rw2.top .rr{color:var(--g)}.app .rw2 .rr small{display:block;font:400 12px/15px WS,sans-serif;color:var(--mu)}
.app .av{flex:none;border-radius:50%;background:var(--el);color:var(--t2);display:inline-flex;align-items:center;justify-content:center;font-family:NS,serif;font-weight:600}
.app .ar{flex:none;display:inline-block;border-radius:4px;overflow:hidden;background:var(--el)}.app .ar .cd{display:block;margin:-18% 0 0 -10%}
.app .mna{display:inline-flex;gap:3px;vertical-align:middle}.app .mna i{border-radius:50%;display:inline-block}
.app .rg{position:relative;display:inline-flex;flex-direction:column;align-items:center;justify-content:center;flex:none}.app .rg svg{position:absolute;inset:0}.app .rg b{font:600 20px/24px NS,serif}.app .rg s{text-decoration:none;font-size:11px;line-height:13px;color:var(--mu)}
.app .tbs{display:flex;background:var(--sf);border-radius:6px;padding:3px;gap:3px}.app .tbs span{flex:1;min-height:38px;display:flex;align-items:center;justify-content:center;border-radius:4px;font:500 13px/18px WS,sans-serif;color:var(--mu)}.app .tbs .on{background:var(--el);color:var(--tx)}
.app .gb{min-height:46px;border-radius:4px;background:var(--g);color:var(--on);display:flex;align-items:center;justify-content:center;font:600 15px/20px WS,sans-serif}
.app .hero{border:1px solid var(--gc);background:color-mix(in srgb,var(--g) 5%,transparent);border-radius:6px;padding:14px}
.app .num{font:600 24px/28px NS,serif}.app .cap{font-size:12px;line-height:16px;color:var(--mu)}
`;

const fn = (f) => { if (!f) return 'null'; const s = f.toString(); return /^(async\s+)?(function|\(|[\w$]+\s*=>)/.test(s) ? s : `function ${s}`; };
export const kitJs = (opts) => `
const OPTS = {${opts.map((o) => `${JSON.stringify(o.id)}: { mount: ${fn(o.mount)} }`).join(',\n')}};
const start = () => { for (const ph of document.querySelectorAll('.ph[data-opt]')) { try { const o = OPTS[ph.dataset.opt]; o.mount && o.mount(ph, ph.dataset.case); } catch (e) { console.error(ph.dataset.opt, ph.dataset.case, e); } } window.__ready = true; };
(document.fonts ? document.fonts.ready : Promise.resolve()).then(() => setTimeout(start, 60));
`;

export async function allOptions(only) {
  const dir = new URL('.', import.meta.url);
  const files = fs.readdirSync(dir).filter((f) => /^opt-.*\.mjs$/.test(f) && (!only || only.includes(f))).sort();
  const out = [];
  for (const f of files) for (const o of (await import(new URL(`${f}?${Date.now()}`, dir))).default) out.push({ ...o, file: f });
  return out;
}

export function previewPage(opts, theme = '') {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>preview</title><style>${kitCss()}
body{margin:0;background:#07090c;color:#b6c7e8;font:14px WS,sans-serif}.r{display:flex;gap:18px;padding:14px}.c{flex:none}.c p{margin:0 0 8px;height:18px}
${opts.map((o) => o.css ?? '').join('\n')}</style></head><body class="${theme}">
${opts.map((o) => `<div class="r" id="r-${o.id}">${CASES.map((k) => `<div class="c"><p>${o.id} · ${k}</p>${phoneOf(o, k)}</div>`).join('')}</div>`).join('')}
<script>${kitJs(opts)}</script></body></html>`;
}

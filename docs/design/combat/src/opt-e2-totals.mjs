/**
 * The damage moment, option 2: totals only. No arrow per creature: what dies dims with a small mark, one spark per player, and the lane closes.
 * The lane is drawn as the app builds it (CombatLane.tsx): names and totals on top, attackers, and under each its blockers or a faint tile with what gets through.
 */
import { cd, CAST, SEATS } from './kit.mjs';

/** A card with its power/toughness shown. */
const P = (k, more = {}) => ({ k, ...(CAST[k].draw || CAST[k].art ? {} : { pt: CAST[k].pt }), ...more });
/** A seat's rows. dead: an empty place that goes when the lane closes; away: { card: 'tp' | '' } stands in the lane and comes home (tapped) when it closes; as: other specs for a pile. */
const rowsOf = (seat, { dead = [], away = {}, as = {}, up = false }) => {
  const cr = SEATS[seat].creatures.map((r) => r.flatMap((s) => {
    const k = s.k ?? s;
    if (as[k]) return as[k];
    if (dead.includes(k)) return { k, id: `h-${k}`, cls: 'gone' };
    if (k in away) return P(k, { id: `h-${k}`, cls: `${away[k]} hid` });
    return P(k, s.n ? { n: s.n } : {});
  }));
  return up ? [SEATS[seat].rest.flat(), ...cr.reverse()] : [...cr, ...SEATS[seat].rest];
};
const LOCK = '<svg class="hk" viewBox="0 0 10 12" width="9" height="11"><path d="M2.500 5V3.500a2.500 2.500 0 0 1 5 0V5M1.500 5h7v6h-7z" fill="none" stroke="currentColor" stroke-width="1.200" stroke-linejoin="round"/></svg><s class="hb"></s>';
/** groups: [{ to, name, n, you, cols: [{ a, b, th, over }] }]: a an attacker, b its blockers, th what gets through, over what tramples past its blockers. */
const lane = (groups, aw = 38, bw = 27) => `<div class="lv"><div class="lv-bg"></div><div class="lv-tp"></div><div class="lv-in">${groups.map((g) => `<div class="lv-g" data-g="${g.to}"><div class="lv-l ${g.you ? 'you' : ''}"><b>${g.name}</b><em>${g.n}</em></div><div class="lv-r">${g.cols.map((c) => `<div class="lv-c" data-f="${c.a.id ?? c.a.k}"><div class="lv-a">${cd(c.a, aw)}</div><div class="lv-b">${c.b ? c.b.map((b) => cd(b, bw)).join('') : `<u class="lv-th" style="width:${bw}px;height:${Math.round(bw * 1.4)}px">${c.th}</u>`}</div>${c.over ? `<u class="lv-ov">+${c.over}</u>` : ''}</div>`).join('')}</div></div>`).join('')}</div><div class="lv-ft"><i>${LOCK}</i></div></div>`;

const ME = { size: 'p375', viewer: 'gabo', large: 'ana', noSplit: true, opp: 174, mw: 30, loop: 7500 };
const beat = { ...ME, turn: 'gabo', label: 'Your turn 7 · Blockers', bar: 'mine', barSub: '', line: { title: 'You attack Ana and Beto', detail: '18 gets through to Ana, 5 to Beto', card: { k: 'atarka', id: 'ln' } },
  largeRows: rowsOf('ana', { dead: ['goldspanA', 'strix', 'a6', 'a8'], up: true }), smallCards: { beto: ['b1', 'b2', 'b4'] },
  mineRows: rowsOf('gabo', { dead: ['atarka'], away: { hellkite: 'tp', tyrant: 'tp', lathliss: 'tp', knight: 'tp' }, as: { goblin: [P('goblin', { id: 'h-goblin', n: 3 }), P('goblin', { id: 'h-goblin5', n: 5, cls: 'tp hid' })] } }),
  mid: lane([
    { to: 'ana', name: 'At Ana', n: 18, cols: [{ a: P('atarka'), b: [P('goldspanA'), P('strix')], over: 1 }, { a: P('lathliss'), th: 6 }, { a: P('hellkite'), th: 6 }, { a: P('goblin', { id: 'goblin5', n: 5 }), th: 5 }, { a: P('goblin', { id: 'goblin2', n: 2 }), b: [P('a6'), P('a8')] }] },
    { to: 'beto', name: 'At Beto', n: 5, cols: [{ a: P('tyrant'), b: [P('b3')], over: 5 }, { a: P('knight'), b: [P('b5')] }] }]) };
const hit = { ...ME, turn: 'ana', label: 'Ana’s turn 7 · Blockers', bar: 'dim', line: { title: 'Ana attacks you', detail: 'You take 6 (34 → 28)', card: { k: 'shinobi', id: 'ln', pt: '5/4' } },
  largeRows: rowsOf('ana', { dead: ['shinobi', 'celebrant'], away: { goldspanA: 'tp', a7: 'tp', a10: 'tp' }, as: { spirit: [P('spirit', { id: 'h-spirit2', n: 2, cls: 'tp hid' })] }, up: true }),
  mineRows: rowsOf('gabo', { dead: ['mystic', 'viper'], away: { hellkite: '' }, as: { dragon: [P('dragon', { id: 'h-dragon', html: '<u class="pl bk">×3</u>' })] } }),
  mid: lane([
    { to: 'me', name: 'At you', n: 6, you: true, cols: [{ a: P('shinobi'), b: [P('mystic'), P('hellkite')] }, { a: P('goldspanA'), th: 4 }, { a: P('celebrant'), b: [P('viper')] }, { a: P('spirit', { n: 2 }), b: [P('dragon', { n: 2 })] }, { a: P('spirit', { id: 'spirit2', n: 2 }), th: 2 }] },
    { to: 'beto', name: 'At Beto', n: 6, cols: [{ a: P('a7'), th: 3 }, { a: P('a10'), th: 3 }] }]) };

export default {
  id: 'beattotals', name: 'Totals only',
  idea: 'No arrows between creatures. What dies goes dim with a small dagger, all at once; each total leaves the lane in one spark to that player’s life, and the lane closes.',
  notes: {
    cost: 'small to medium: the lane stays one second longer with the finished fight; the dimming, the dagger and the arrow to a player exist already.',
    time: '1.2 s from damage to lane closed; 1.6 s with first strike. When blocks and damage arrive together, the lane first shows the blocks for 0.6 s (add that).',
    perf: 'Worst moment (Combat 1): 2 arrows (about 5 moving pieces each), 7 creatures dimming and 7 daggers appearing on one shared clock: about 24 moving pieces. Cards redrawn by React: none until the lane closes, then both boards once, as today. Only the arrow lines (one per attacked player, at most 3) would run per frame in JS as the app draws them today; the rest is opacity on the native side.',
    risk: 'It says who died, not who killed whom: a deathtouch kill (Strix on Atarka) looks like any other. One second is short if you were looking elsewhere; the event line keeps the words.',
    blocks: 'Everything. The lane takes no touches while it plays; the buttons, your hand, mana and every card on the boards answer at once. The first touch, or a new question from the game, jumps to the result and closes the lane, and that same touch still counts.',
    still: 'Reduced motion: the marks and totals are simply there, nothing flies; the finished lane stands still for a second, then goes.',
  },
  css: `
.o-beattotals .cd .pt{width:auto;margin:0;border-radius:3px 0 2px 0}
.o-beattotals .cd.dr{overflow:visible}.o-beattotals .cd.dr svg{border-radius:2px}.o-beattotals .cd.tp .pl{transform:rotate(-90deg)}
.o-beattotals .cd.gone{background:none!important;border:1px dashed var(--bd2);opacity:.55}.o-beattotals .cd.gone>*{display:none}
.o-beattotals .cd.hid,.o-beattotals .cd .bk{opacity:0}
.o-beattotals .lv-kp{position:absolute;border:1px dashed var(--bd2);border-radius:2px;opacity:.55}
.o-beattotals .op{overflow:visible}.o-beattotals .lgb{justify-content:flex-end;bottom:9px}.o-beattotals .lgb .rw:first-child{zoom:.52;opacity:.75}
.o-beattotals .sm .cd .pt{right:auto;left:0;border-radius:0 3px 0 2px}.o-beattotals .sm{min-height:0!important;padding:3px 6px 5px!important;height:auto!important}
.o-beattotals .sm .la{display:none}.o-beattotals .sm .sc{flex-wrap:nowrap;gap:0;margin-top:2px;overflow:hidden}.o-beattotals .sm .cd.tn{margin-right:-11px;box-shadow:-1px 0 0 var(--sf)}
.o-beattotals .lv{position:relative;height:144px}
.o-beattotals .lv-bg{position:absolute;inset:0;background:var(--bg)}
.o-beattotals .lv-tp{position:absolute;left:0;right:0;top:0;height:1px;background:var(--g)}
.o-beattotals .lv-ft{position:absolute;left:0;right:0;bottom:0;height:2px;background:var(--g);z-index:5}
.o-beattotals .lv-ft i{position:absolute;left:50%;top:-8px;width:44px;height:18px;margin-left:-22px;border-radius:9px;background:var(--g);color:var(--bg)}
.o-beattotals .lv-ft .hk{position:absolute;left:17.500px;top:3px}.o-beattotals .lv-ft .hb{position:absolute;left:14px;right:14px;top:6px;height:6px;border:solid var(--bg);border-width:2px 0;opacity:0}
.o-beattotals .lv-in{position:relative;display:flex;justify-content:center;gap:14px;padding:4px 6px 0}
.o-beattotals .lv-l{height:21px;display:flex;gap:6px;align-items:baseline;white-space:nowrap}
.o-beattotals .lv-l b{font:600 12.500px/21px NS;color:var(--t2)}.o-beattotals .lv-l.you b{color:var(--g)}.o-beattotals .lv-l em{font:400 16px/21px NS;color:var(--tx);transform-origin:50% 60%}
.o-beattotals .lv-r{display:flex;gap:6px;align-items:flex-start}
.o-beattotals .lv-c{position:relative;display:flex;flex-direction:column;align-items:center;gap:4px}
.o-beattotals .lv-a,.o-beattotals .lv-b{position:relative}.o-beattotals .lv-b{display:flex;gap:2px}
.o-beattotals .lv-a .cd .pt{font:400 11px/14px NS;padding:0 3px;border-radius:4px 0 2px 0}
.o-beattotals .lv-th{display:block;border:1px solid var(--bd);border-radius:3px;text-align:center;font:400 16px/36px NS;color:var(--tx)}
.o-beattotals .lv-ov{position:absolute;left:0;right:0;top:100%;text-align:center;font:400 11px/14px NS;color:var(--t2)}
.o-beattotals .lw span{display:block;white-space:nowrap}.o-beattotals .lw i,.o-beattotals .tl i{font-style:normal}
.o-beattotals .lv-dg{position:absolute;width:18px;height:18px;margin:-9px 0 0 -9px;opacity:0}.o-beattotals .lv-dg svg{display:block}
.o-beattotals .lv-fl{position:absolute;transform:translate(-50%,-50%);font:600 14px/16px NS;color:var(--r);text-shadow:0 0 3px var(--bg),0 0 3px var(--bg);white-space:nowrap}.o-beattotals .lv-fl.up{color:var(--ok)}
`,
  scenes: { beat, hit },
  mount(scene, h) {
    const $ = (s) => h.ph.querySelector(s), all = (s) => [...h.ph.querySelectorAll(s)], EASE = 'cubic-bezier(.4,0,.2,1)', D = 2200, beat = scene === 'beat';
    const over = h.layer(false, 42), under = h.layer(false, 1);
    /** Words that change in their place: [[t, html], …]. */
    const words = (el, list) => {
      const size = document.createElement('i'); size.style.visibility = 'hidden'; size.innerHTML = list.reduce((a, b) => (b[1].length > a.length ? b[1] : a), ''); el.textContent = ''; el.style.position = el.classList.contains('tl') ? 'absolute' : 'relative'; el.appendChild(size);
      list.forEach(([t, w], i) => { const s = document.createElement('i'), n = list[i + 1], f = i ? [{ t: t + 40, s: 'opacity:0' }, { t: t + 160, s: 'opacity:1' }] : [{ t: 0, s: 'opacity:1' }, { t: 1, s: 'opacity:1' }]; s.innerHTML = w; s.style.cssText = 'position:absolute;left:0;right:0;top:0;' + (el.classList.contains('tl') ? 'text-align:center' : ''); el.appendChild(s); if (n) f.push({ t: n[0], s: 'opacity:1' }, { t: n[0] + 50, s: 'opacity:0' }); h.keys(s, f); });
    };
    /** A creature that dies goes dim where it stands. */
    const die = (ks, t) => ks.forEach((k) => h.keys(h.card(k), [{ t, s: 'opacity:1' }, { t: t + 180, s: 'opacity:.3' }]));
    /** The app's own small dagger on a creature that died, until the lane closes. */
    const mark = (ks, t, until) => ks.forEach((k) => { const b = h.end(k), e = h.el('<div class="lv-dg"><svg width="18" height="18" viewBox="0 0 16 16"><g style="fill:var(--bg);stroke:var(--bg);stroke-width:2.600;stroke-linejoin:round"><circle cx="8" cy="1.900" r="1.250"/><rect x="7.250" y="2.400" width="1.500" height="3"/><rect x="3.700" y="4.800" width="8.600" height="2" rx="1"/><path d="M6.300 6.600h3.400L8 15.200z"/></g><g style="fill:var(--r)"><circle cx="8" cy="1.900" r="1.250"/><rect x="7.250" y="2.400" width="1.500" height="3"/><rect x="3.700" y="4.800" width="8.600" height="2" rx="1"/><path d="M6.300 6.600h3.400L8 15.200z"/></g></svg></div>'); e.style.left = b.cx + 'px'; e.style.top = b.cy + 'px'; over.appendChild(e); h.keys(e, [{ t, s: 'opacity:0;transform:scale(1.5)' }, { t: t + 180, s: 'opacity:1;transform:none' }, { t: until, s: 'opacity:1;transform:none' }, { t: until + 140, s: 'opacity:0;transform:none' }], 'ease-out'); });
    // the empty places of the creatures that come home
    const homes = all('.cd.hid'), kept = homes.map((c) => { const b = h.box(c), tp = c.classList.contains('tp'), w = tp ? b.h / .86 : b.w, hh = tp ? b.w / .86 : b.h, e = document.createElement('div'), o = document.createElement('div'); e.className = 'lv-kp'; e.style.cssText = 'left:' + (b.cx - w / 2) + 'px;top:' + (b.cy - hh / 2) + 'px;width:' + w + 'px;height:' + hh + 'px'; o.appendChild(e); under.appendChild(o); return o; });
    /** The lane closes into the gold line, 240 ms: what stood in it fades, the two edges meet, the boards come together. */
    const close = (C) => {
      const half = h.end('.lv').h / 2, to = (e, a, b, t = C, d = 240) => h.keys(e, [{ t, s: a }, { t: t + d, s: b }], EASE), y = (v) => 'transform:translateY(' + v + 'px)';
      to($('.lv-in'), 'opacity:1', 'opacity:0', C, 140); to($('.lv-bg'), 'opacity:1', 'opacity:0'); to($('.lv-tp'), y(0), y(half)); to($('.lv-ft'), y(0), y(-half));
      to($('.lgb'), y(0), y(half - 12)); to($('.my'), y(0), y(-half + 10)); to($('.hk'), 'opacity:1', 'opacity:0'); to($('.hb'), 'opacity:0', 'opacity:1');
      kept.forEach((e) => to(e, 'opacity:1', 'opacity:0', C, 100)); all('.cd.gone').forEach((e) => to(e, 'opacity:.55', 'opacity:0', C, 100)); homes.forEach((e) => to(e, 'opacity:0', 'opacity:1', C + 80, 160)); all('.bk').forEach((e) => to(e, 'opacity:0', 'opacity:1', C + 80, 160));
      words($('.tl'), beat ? [[0, 'Your turn 7 · Blockers'], [D, 'Your turn 7 · Damage'], [C, 'Your turn 7 · Main 2']] : [[0, 'Ana’s turn 7 · Blockers'], [D, 'Ana’s turn 7 · Damage'], [C, 'Ana’s turn 7 · Main 2']]);
    };
    /** The event line: its two lines of words. */
    const event = (list) => { words($('.ln .lw b'), list.map((l) => [l[0], l[1]])); words($('.ln .lw span'), list.map((l) => [l[0], l[2]])); };
    const RED = (w) => '<i style="color:var(--r)">' + w + '</i>', tot = (s) => '.lv-g[data-g="' + s + '"] .lv-l em';
    const BEFORE = beat ? [0, 'You attack Ana and Beto', '18 gets through to Ana, 5 to Beto'] : [0, RED('Ana attacks you'), 'You take 6 (34 → 28)'];
    const AFTER = beat ? ['Last combat · you attacked', '18 to Ana, 5 to Beto · you lost 3'] : ['Last combat · Ana attacked you', '6 to you · life 28 · you lost 2'];
    const DEAD = beat ? ['atarka', 'goldspanA', 'strix', 'goblin2', 'a6', 'a8', 'b3'] : ['shinobi', 'mystic', 'celebrant', 'viper', 'spirit'];

    // B: when everybody else hits; C: when the lane starts to close
    const B = beat ? D + 400 : D, C = B + 960;
    if (beat) { die(['b5'], D); mark(['b5'], D, C); h.swap(h.lifeOf('me'), '36', h.spark([{ from: 'knight', to: 'me', n: 2, heal: true }], { t0: D, hold: 350 })); }
    die(DEAD, B); mark(DEAD, B, C);
    const go = beat ? ['ana', 'beto'] : ['me', 'beto'], last = h.spark(beat ? [{ from: tot('ana'), to: 'p:ana', n: 18 }, { from: tot('beto'), to: 'p:beto', n: 5 }] : [{ from: tot('me'), to: 'me', n: 6 }, { from: tot('beto'), to: 'p:beto', n: 6 }], { t0: B, step: 0, hold: 5000 });
    // the sparks to the players leave with the lane
    h.keys(all('.sk-lay').pop().querySelector('svg'), [{ t: C, s: 'opacity:1' }, { t: C + 220, s: 'opacity:0' }]);
    // the total swells a little as it leaves
    go.forEach((s) => h.keys($(tot(s)), [{ t: B - 60, s: 'transform:none' }, { t: B + 80, s: 'transform:scale(1.22)' }, { t: B + 320, s: 'transform:none' }], EASE));
    if (beat) { h.swap(h.lifeOf('ana'), '13', last); h.swap(h.lifeOf('beto'), '35', last); } else { h.swap(h.lifeOf('me'), '28', last); h.swap(h.lifeOf('beto'), '34', last); }
    close(C);
    event(beat ? [BEFORE, [D, 'First strike', 'Knight of Dawn kills Scout; you gain 2'], [B + 100, ...AFTER]] : [BEFORE, [B + 100, ...AFTER]]);
    h.say(beat ? [{ t: 0, text: '<b>1</b>The blocks, standing still. Then the damage.' }, { t: D - 100, text: '<b>2</b>First strike: Scout is marked first, you gain 2. A moment later, all the others that die.' }, { t: B + 500, text: '<b>3</b>One spark per player: 18 to Ana, 5 to Beto.' }, { t: C + 300, text: '<b>4</b>The lane closed 1.6 s after the damage. The words stay in the line below.' }]
      : [{ t: 0, text: '<b>1</b>Your blocks, standing still. Then the damage.' }, { t: D - 100, text: '<b>2</b>What dies is marked at once; 6 flies to your life, 34 to 28. Beto did not block: 6.' }, { t: C + 300, text: '<b>3</b>The lane closed 1.2 s after the damage. The words stay in the line below.' }]);
  },
};

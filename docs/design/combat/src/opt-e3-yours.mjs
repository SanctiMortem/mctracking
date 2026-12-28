/**
 * The damage moment, option 3: the clash. The cards themselves strike, the lane closes at once, and the fallen stay in the event line.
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

const ME = { size: 'p375', viewer: 'gabo', large: 'ana', noSplit: true, opp: 174, mw: 30, loop: 8000 };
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
  id: 'beatyours', name: 'The clash, and the fallen',
  idea: 'No arrows: the cards themselves strike. Attackers and blockers bump once, what dies is marked, and the lane closes at once. The result moves to the line at the bottom: one serif sentence and the cards that fell, for as long as you want to read it.',
  notes: {
    cost: 'medium: the bump is small; the event line needs a new face (a sentence and small cards), and the game must hand it who fell on each side.',
    time: '0.8 s from damage to lane closed; 1.3 s with first strike. When blocks and damage arrive together, the lane first shows the blocks for 0.6 s (add that). The result stays in the line until the next thing happens.',
    perf: 'Worst moment (Combat 1): 6 attackers and 3 sets of blockers move a few points, 7 creatures dim, 7 daggers appear, 2 numbers: about 25 moving pieces, only transform and opacity, all on the native side. Nothing runs per frame in JS. Cards redrawn by React: 8 small pictures appear once in the line; both boards once at the close, as today.',
    risk: 'The lane is gone fast: the story is told after, not during. The small cards are to recognise, not to read (a tap on the line would open the log). Past about nine different fallen cards the line needs a “+3”. It leaves out the spark arrow you picked for damage.',
    blocks: 'Everything. The lane takes no touches while it plays; the buttons, your hand, mana and every card on the boards answer at once. The first touch, or a new question from the game, jumps to the result and closes the lane, and that same touch still counts.',
    still: 'Reduced motion: no bump. The marks are there, the lane goes after the same time, and the line says the whole result.',
  },
  css: `
.o-beatyours .cd .pt{width:auto;margin:0;border-radius:3px 0 2px 0}
.o-beatyours .cd.dr{overflow:visible}.o-beatyours .cd.dr svg{border-radius:2px}.o-beatyours .cd.tp .pl{transform:rotate(-90deg)}
.o-beatyours .cd.gone{background:none!important;border:1px dashed var(--bd2);opacity:.55}.o-beatyours .cd.gone>*{display:none}
.o-beatyours .cd.hid,.o-beatyours .cd .bk{opacity:0}
.o-beatyours .lv-kp{position:absolute;border:1px dashed var(--bd2);border-radius:2px;opacity:.55}
.o-beatyours .op{overflow:visible}.o-beatyours .lgb{justify-content:flex-end;bottom:9px}.o-beatyours .lgb .rw:first-child{zoom:.52;opacity:.75}
.o-beatyours .sm .cd .pt{right:auto;left:0;border-radius:0 3px 0 2px}.o-beatyours .sm{min-height:0!important;padding:3px 6px 5px!important;height:auto!important}
.o-beatyours .sm .la{display:none}.o-beatyours .sm .sc{flex-wrap:nowrap;gap:0;margin-top:2px;overflow:hidden}.o-beatyours .sm .cd.tn{margin-right:-11px;box-shadow:-1px 0 0 var(--sf)}
.o-beatyours .lv{position:relative;height:144px}
.o-beatyours .lv-bg{position:absolute;inset:0;background:var(--bg)}
.o-beatyours .lv-tp{position:absolute;left:0;right:0;top:0;height:1px;background:var(--g)}
.o-beatyours .lv-ft{position:absolute;left:0;right:0;bottom:0;height:2px;background:var(--g);z-index:5}
.o-beatyours .lv-ft i{position:absolute;left:50%;top:-8px;width:44px;height:18px;margin-left:-22px;border-radius:9px;background:var(--g);color:var(--bg)}
.o-beatyours .lv-ft .hk{position:absolute;left:17.500px;top:3px}.o-beatyours .lv-ft .hb{position:absolute;left:14px;right:14px;top:6px;height:6px;border:solid var(--bg);border-width:2px 0;opacity:0}
.o-beatyours .lv-in{position:relative;display:flex;justify-content:center;gap:14px;padding:4px 6px 0}
.o-beatyours .lv-l{height:21px;display:flex;gap:6px;align-items:baseline;white-space:nowrap}
.o-beatyours .lv-l b{font:600 12.500px/21px NS;color:var(--t2)}.o-beatyours .lv-l.you b{color:var(--g)}.o-beatyours .lv-l em{font:400 16px/21px NS;color:var(--tx);transform-origin:50% 60%}
.o-beatyours .lv-r{display:flex;gap:6px;align-items:flex-start}
.o-beatyours .lv-c{position:relative;display:flex;flex-direction:column;align-items:center;gap:4px}
.o-beatyours .lv-a,.o-beatyours .lv-b{position:relative}.o-beatyours .lv-b{display:flex;gap:2px}
.o-beatyours .lv-a .cd .pt{font:400 11px/14px NS;padding:0 3px;border-radius:4px 0 2px 0}
.o-beatyours .lv-th{display:block;border:1px solid var(--bd);border-radius:3px;text-align:center;font:400 16px/36px NS;color:var(--tx)}
.o-beatyours .lv-ov{position:absolute;left:0;right:0;top:100%;text-align:center;font:400 11px/14px NS;color:var(--t2)}
.o-beatyours .lw span{display:block;white-space:nowrap}.o-beatyours .lw i,.o-beatyours .tl i{font-style:normal}
.o-beatyours .lv-dg{position:absolute;width:18px;height:18px;margin:-9px 0 0 -9px;opacity:0}.o-beatyours .lv-dg svg{display:block}
.o-beatyours .lv-fl{position:absolute;transform:translate(-50%,-50%);font:600 14px/16px NS;color:var(--r);text-shadow:0 0 3px var(--bg),0 0 3px var(--bg);white-space:nowrap}.o-beatyours .lv-fl.up{color:var(--ok)}
.o-beatyours .fl{position:absolute;left:0;right:78px;bottom:0;height:56px;background:var(--sf);z-index:32;padding:5px 0 0 12px;opacity:0;overflow:hidden}
.o-beatyours .fl>b{display:block;font:400 15px/20px NS;color:var(--tx);white-space:nowrap}.o-beatyours .fl>div{display:flex;gap:3px;align-items:center;margin-top:2px}
.o-beatyours .fl span{font:400 11.500px/24px WS;color:var(--t2);margin-right:3px;white-space:nowrap}.o-beatyours .fl span+*{margin-left:0}.o-beatyours .fl .cd+span{margin-left:9px}
.o-beatyours .fl .cd .pt{display:none}.o-beatyours .fl .cd .pl{font-size:19px;line-height:23px;border-radius:12px;padding:0 5px;top:-6px;right:-7px}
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
    const B = beat ? D + 480 : D, C = B + 560, HIT = 110;
    /** One blow: the attacker drops onto its blockers and they meet it; with nobody in the way it leans towards whom it attacks. */
    const strike = (c, t) => {
      const blocked = !!c.querySelector('.lv-b .cd'), y = (v) => 'transform:translateY(' + v + 'px)', bump = (e, v) => h.keys(e, [{ t: t - 70, s: y(0) }, { t: t, s: y(-v * .35) }, { t: t + HIT, s: y(v) }, { t: t + HIT + 190, s: y(0) }], 'cubic-bezier(.3,0,.3,1)');
      bump(c.querySelector('.lv-a'), blocked ? 9 : beat ? -4 : 9); if (blocked) bump(c.querySelector('.lv-b'), -6);
    };
    all('.lv-c').forEach((c) => strike(c, c.dataset.f === 'knight' ? D : B));
    if (beat) { die(['b5'], D + HIT); mark(['b5'], D + HIT + 120, C); }
    die(DEAD, B + HIT); mark(DEAD, B + HIT + 120, C);
    /** The number under a player's life, as the app floats it today. */
    const float = (to, n, t, up) => { const b = h.end(to), e = h.el('<div class="lv-fl ' + (up ? 'up' : '') + '">' + n + '</div>'), o = document.createElement('div'); e.style.left = (b.cx + b.w / 2 - 17) + 'px'; e.style.top = (b.y + b.h + (to === 'me' ? 13 : 17)) + 'px'; o.appendChild(e); over.appendChild(o); h.keys(o, [{ t, s: 'opacity:0;transform:translateY(5px)' }, { t: t + 160, s: 'opacity:1;transform:none' }, { t: t + 1500, s: 'opacity:1;transform:none' }, { t: t + 1800, s: 'opacity:0;transform:none' }], 'ease-out'); };
    const life = (s, to, n, t, up) => { h.swap(h.lifeOf(s), to, t); float(s === 'me' ? 'me' : 'p:' + s, n, t, up); };
    if (beat) { life('me', '36', '+2', D + HIT, true); life('ana', '13', '−18', B + HIT); life('beto', '35', '−5', B + HIT); } else { life('me', '28', '−6', B + HIT); life('beto', '34', '−6', B + HIT); }
    close(C);
    // the result: a sentence and the fallen, in the event line
    const small = (k, n) => { const c = h.card(k).cloneNode(true), b = h.card(k), z = 17 / b.offsetWidth; c.removeAttribute('data-a'); c.setAttribute('data-k', 'fl-' + k); c.style.zoom = z; return c; };
    const f = h.el('<div class="fl"><b>' + (beat ? 'Ana takes 18, Beto 5. You gain 2.' : 'You take 6, and so does Beto.') + '</b><div></div></div>'), r = f.lastElementChild, side = (w, ks) => { r.appendChild(h.el('<span>' + w + '</span>')); ks.forEach((k) => r.appendChild(small(k))); };
    if (beat) { side('You lost', ['atarka', 'goblin2']); side('They lost', ['goldspanA', 'strix', 'a6', 'a8', 'b3', 'b5']); } else { side('You lost', ['mystic', 'viper']); side('Ana lost', ['shinobi', 'celebrant', 'spirit']); }
    $('.t2').appendChild(f); h.keys(f, [{ t: B + HIT, s: 'opacity:0' }, { t: B + HIT + 200, s: 'opacity:1' }]);
    event([BEFORE, [B + HIT, '', '']]);
    h.say(beat ? [{ t: 0, text: '<b>1</b>The blocks, standing still. Then the damage.' }, { t: D - 100, text: '<b>2</b>First strike: the Knight alone hits, Scout falls, you gain 2. Then all the others, one bump.' }, { t: C + 100, text: '<b>3</b>The lane closed 1.3 s after the damage. The table is yours again.' }, { t: C + 2000, text: '<b>4</b>The line keeps the result until something else happens: the totals and who fell.' }]
      : [{ t: 0, text: '<b>1</b>Your blocks, standing still. Then the damage.' }, { t: D - 100, text: '<b>2</b>One bump: what dies is marked, your life goes from 34 to 28. Beto did not block: 6.' }, { t: C + 100, text: '<b>3</b>The lane closed 0.8 s after the damage. Hellkite and the Dragons step back.' }, { t: C + 2000, text: '<b>4</b>The line keeps the result: you lost Mystic and Viper; Ana lost four creatures.' }]);
  },
};

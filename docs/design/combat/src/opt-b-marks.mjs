/**
 * Direction B, "Marks and threads": no card changes place in combat. Attackers wear a small mark that says whom they
 * attack, blockers are joined to attackers by hairline threads on the board, and one line above the buttons keeps count.
 */
import { ICON } from '../../table-recap/src/table.mjs';

const LANDS = ['l0', 'l1', 'l2', 'l3', 'l4', 'l5', 'l6'];
const MY_REST = ['tempest', 'oath', 'myring', 'mysignet', 'mygreaves', 'amulet', ...LANDS];
const ANA_REST = ['ring', 'signet', 'greaves', 'mirror', 'mountain', 'summit', 'tower', 'bluffs', 'arena', 'badlands'];
const all = (cls, ...lists) => Object.fromEntries(lists.flat().map((k) => [k, cls]));
const LOCK = '<svg class="mk-lk" viewBox="0 0 12 14" width="14" height="16"><rect x="1.500" y="6" width="9" height="6.500" rx="1.500"/><path d="M3.500 6V4a2.500 2.500 0 0 1 5 0v2"/></svg>';
/** The combat strip: one line. l / r: fixed words, or empty for mount() to fill. thin: nothing to tap in it. */
const strip = ({ l = '', r = '', thin, lock, pre = '' } = {}) => `${pre}<div class="mk-st ${thin ? 'thin' : 'q'}">${lock ? LOCK : ''}<div class="mk-l mk-q">${l ? `<span>${l}</span>` : ''}</div><div class="mk-r mk-q">${r ? `<span>${r}</span>` : ''}</div></div>`;
const btns = (no, go = '') => `<span class="bt w2 mk-no">${no}</span><span class="bt go mk-go mk-q">${go}</span>`;
const b = (n) => `<b>${n}</b>`;

/** Combat 1 once attackers are declared: whose cards are lit, for the three other seats and for damage. */
const HOME1 = ['shaman', 'mystic', 'goldspan', 'viper', 'dragon'];
const TAPPED1 = ['atarka', 'lathliss', 'hellkite', 'tyrant', 'knight'];
/** Combat 2: Ana's attackers lean (tapped); what is not in the fight is dimmed. */
const MARK2 = { ...all('dm', MY_REST, ANA_REST, ['mustatk', 'strix', 'a6', 'a8', 'infiltrator']), ...all('tp', ['shinobi', 'goldspanA', 'celebrant', 'spirit']), ...all('tp dm', ['a7', 'a10']) };
const blkBase = { viewer: 'gabo', large: 'ana', cw: 36, turn: 'ana', acting: 'gabo', label: "Ana's turn 7 · Blockers", mark: MARK2, strip: strip({ lock: true }), bar: btns("Don't<br>block") };

export default {
  id: 'marks', name: 'Marks and threads',
  idea: 'Your cards stay where you put them. An attacker gets a small mark with the name of whom it attacks; you block by joining your creature to the attacker with a fine gold thread, and one line keeps count of what gets through.',
  notes: {
    cost: 'medium: marks, threads and the one-line strip are new drawing on the board; it replaces the tall bar and the damage sheet, and no new zone is built',
    needs: 'The reason a block is refused at the moment of the gesture, not after the confirm; what each attacker would still deal with the blocks chosen so far; and all the damage divisions of one beat asked together, so one button answers them. Defenders still block one after the other, as today.',
    risk: 'Distance. The view frames the attackers, about a third larger than usual, and tapped cards lean instead of lying sideways; any that slip out wait at the edge, but this never reads as clearly as cards lined up face to face. Threads from a back row also cross the cards in front.',
    lock: [
      'When the board is locked: for the players in this combat only. The attacker from the attack question, each attacked player from the moment they are attacked, both until combat ends.',
      'What still works: one finger on empty table moves the view, two fingers zoom. While a question is open, holding a card opens it to read; once it is answered, a hold is mana and abilities again, and you may cast.',
      'How you know: a small lock at the left of the combat line, there the whole time. A card you try to move stays and says “Held”.',
      'When it is free: your main phases, other players’ turns, and a combat you are not in.',
      'Other times: any other question (choose a target, pay a cost) holds your cards in the same way until you answer it. A spell on the stack outside combat does not.',
    ],
    drag: 'In a combat you are in, a drag from your creature never moves it: attacking, it draws to a player; attacked, it draws a block thread, even before your turn to block. Once confirmed it only says “Held”. Outside combat it moves the card. From empty table it always moves the view.',
    taps: 'Attack: tap a player’s box or board to aim, then tap creatures. Tap a chosen attacker to take it back; a pile adds one per tap, “−” takes one back. Block: tap your creature to pick it up (its threads stay), then an attacker. It joins that attacker too if it may block more than one, moves there if not; a pile sends one more per tap. To take it off, tap its attacker again, or press “Take off” in the line (always the button for a pile).',
    watch: 'The same names and threads, with no lock and no question; the line says who attacks whom and who is choosing.',
    full: 'On the board itself, plus one 44-point line above the buttons. Lands and rocks dim, nothing is covered; only on the smallest phone does the hand fold to its tab while you choose. There the line drops its words and keeps numbers and names. Names are cut to four letters; if two would read the same, the seat number is added, and each player also has a colour.',
  },
  css: `
.o-marks .cd.dm{opacity:.36}
.o-marks .cd.dm.lt{opacity:.62}
.o-marks .cd.dr{overflow:visible}
.o-marks .cd .pt{width:auto;margin:0}
.o-marks .cd .pl{left:-5px;right:auto;top:auto;bottom:-5px}
.o-marks .cd.tp{transform:rotate(7deg)}
.o-marks .pc-ana,.o-marks .ch[data-c=ana] b,.o-marks .sm[data-s=ana] .sh b,.o-marks .op:has(.lgb[data-s=ana]) .nm{--pc:color-mix(in srgb,var(--v) 38%,var(--t2));color:var(--pc)}
.o-marks .pc-beto,.o-marks .ch[data-c=beto] b,.o-marks .sm[data-s=beto] .sh b,.o-marks .op:has(.lgb[data-s=beto]) .nm{--pc:color-mix(in srgb,var(--ok) 80%,var(--bg));color:var(--pc)}
.o-marks .pc-caro,.o-marks .ch[data-c=caro] b,.o-marks .sm[data-s=caro] .sh b,.o-marks .op:has(.lgb[data-s=caro]) .nm{--pc:color-mix(in srgb,var(--r) 45%,var(--tx));color:var(--pc)}
.o-marks .mk-q{position:relative}
.o-marks .mk-q>span{position:absolute;inset:0;display:flex;align-items:center;white-space:nowrap}
.o-marks .hd strong.mk-q>span,.o-marks .mk-cn>span{justify-content:center}
.o-marks .mk-st{display:flex;align-items:center;gap:8px;height:44px;padding:0 10px;background:var(--bg2);border-top:1px solid color-mix(in srgb,var(--g) 60%,transparent);font:400 13px/16px WS;color:var(--t2)}
.o-marks .mk-st.thin{height:28px;border-top-color:var(--bd2);font-size:12.5px}
.o-marks .mk-st b{font:400 18px/20px NS;color:var(--tx);margin:0 5px 0 0}
.o-marks .mk-st b+b,.o-marks .mk-st .sp0{margin-left:0}
.o-marks .mk-st.thin b{font-size:15px}
.o-marks .mk-st b.g{color:var(--g)}
.o-marks .mk-st .dt{color:var(--mu);margin:0 6px}
.o-marks .mk-st .se{font:400 15px/20px NS;color:var(--tx)}
.o-marks .mk-lk{flex:none;fill:none;stroke:var(--g);stroke-width:1.1;opacity:.85}
.o-marks .mk-l{flex:1;height:100%}.o-marks .mk-r{width:112px;height:100%}
.o-marks .mk-r>span{justify-content:flex-end;gap:6px}
.o-marks .mk-r em{height:30px;min-width:36px;padding:0 11px;border:1px solid var(--bd2);border-radius:15px;font:600 12.5px/28px WS;color:var(--tx);text-align:center}
.o-marks .mk-r .nd{color:var(--g);font-weight:600;font-size:12.5px}
.o-marks .bt.mk-go{overflow:hidden;flex:1.5;border-color:var(--bd2);font-size:14px;line-height:16px}
.o-marks .mk-go>span{justify-content:center;background:var(--g);color:var(--bg);font-weight:700}
.o-marks .mk-go>span:has(.no){background:#4b4320;color:#a89a54}
.o-marks .bt.mk-no{background:transparent;color:var(--t2)}
.o-marks .mk-rg{position:absolute}
.o-marks .mk-rg>i{position:absolute;inset:0;border:1px solid var(--g);border-radius:4px;box-shadow:0 0 7px color-mix(in srgb,var(--g) 38%,transparent)}
.o-marks .mk-rg.can>i{border-color:color-mix(in srgb,var(--g) 38%,transparent);box-shadow:none}
.o-marks .mk-rg.pk>i{border-color:color-mix(in srgb,var(--g) 60%,var(--tx));box-shadow:0 0 0 2px color-mix(in srgb,var(--g) 24%,transparent),0 0 14px color-mix(in srgb,var(--g) 60%,transparent)}
.o-marks .mk-rg.bd>i{border-radius:9px;box-shadow:inset 0 0 12px color-mix(in srgb,var(--g) 13%,transparent);opacity:.75}
.o-marks .mk-tg{position:absolute;height:15px;min-width:15px}
.o-marks .mk-tg>i{display:block;height:15px;min-width:15px;padding:0 3px;border-radius:8px;border:1px solid var(--g);background:var(--bg);color:var(--g);font:700 9px/13px NS;text-align:center;white-space:nowrap}
.o-marks .mk-tg.quiet>i{border-color:var(--bd2);color:var(--t2)}
.o-marks .mk-tg.hit>i{border-color:color-mix(in srgb,var(--r) 55%,var(--bg));color:var(--r);font-size:10.5px}
.o-marks .mk-tg.div>i{height:22px;min-width:22px;border-radius:11px;font:400 14px/20px NS;color:var(--tx)}
.o-marks .mk-tg.div.pl0>i{height:20px;padding:0 6px;font:600 11px/18px WS}
.o-marks .mk-tg.dead>i{border-color:color-mix(in srgb,var(--r) 45%,var(--bg));color:var(--r)}
.o-marks .mk-tg.who>i{border-color:var(--pc);color:var(--pc);font:600 10.5px/13px WS;padding:0 4px}
.o-marks .mk-tg.who.quiet>i{border-color:var(--bd2);opacity:.85}
.o-marks .mk-tg.pow>i{border:0;border-radius:3px;background:var(--sf);color:var(--tx);font:400 10.5px/15px NS;padding:0 3px}
.o-marks .mk-tg.pow.foe>i{font-size:12px}
.o-marks .mk-aim{position:absolute;transform:translate(-50%,-50%);height:16px;border-radius:8px;background:var(--g);color:var(--bg);font:700 10.5px/16px WS;padding:0 8px;white-space:nowrap}
.o-marks .mk-go small{display:block;font:600 10.5px/12px WS}
.o-marks.s-small .mk-st{gap:6px;padding:0 8px;font-size:12px}.o-marks.s-small .mk-st b{font-size:16px;margin-right:3px}.o-marks.s-small .mk-st .dt{margin:0 4px}.o-marks.s-small .mk-r{width:98px}.o-marks.s-small .mk-r em{padding:0 9px;min-width:32px}
.o-marks.s-small .mk-tg.who>i{font-size:9.5px;padding:0 2px}
.o-marks .ch .mk-cn{position:absolute;left:4px;right:4px;bottom:11px;height:16px;background:var(--bg);font:600 10.5px/16px WS;color:var(--g);z-index:1}
.o-marks .ch .mk-cn.hurt{color:var(--r);font:700 13px/16px NS}
.o-marks .mk-wd{position:absolute;transform:translate(-50%,-50%);white-space:nowrap;padding:0 8px;height:20px;border-radius:10px;background:var(--bg);border:1px solid color-mix(in srgb,var(--r) 50%,var(--bg));color:var(--tx);font:600 11px/18px WS}
.o-marks .mk-wd.calm{border-color:var(--bd2);color:var(--t2)}
.o-marks .mk-wd.good{border-color:var(--bd2);color:var(--ok)}
.o-marks .mk-pip{position:absolute;left:0;height:28px;padding:0 9px 0 6px;border:1px solid var(--g);border-left:0;border-radius:0 14px 14px 0;background:var(--bg);color:var(--r);font:400 14px/26px NS}
.o-marks .mk-pip u{color:var(--g);margin-right:4px}
.o-marks .mk-th{fill:none;stroke-linecap:round}
.o-marks .mk-th .un{stroke:var(--bg);stroke-width:3.4;stroke-opacity:.6;width:auto;padding:0}
.o-marks .mk-th .ln0{stroke:color-mix(in srgb,var(--g) 82%,var(--tx));stroke-width:1.1}
.o-marks .mk-th.dash .ln0{stroke-dasharray:3 4}
.o-marks .mk-th.soft{opacity:.5}
.o-marks .mk-th circle{fill:var(--bg);stroke:color-mix(in srgb,var(--g) 82%,var(--tx));stroke-width:1.1}
.o-marks .mk-th text{font:700 10px/1 NS;fill:var(--g);stroke:none;text-anchor:middle;dominant-baseline:central}
.o-marks.s-small .sdb{top:37px;gap:4px}.o-marks.s-small .sm .la{display:none}.o-marks.s-small .sdb .sm{padding-bottom:4px}
.o-marks.s-small .my{justify-content:flex-start;gap:5px;padding-top:11px}
.o-marks .mk-hand{position:absolute;right:8px;top:-21px;height:19px;border:1px solid var(--bd2);background:var(--sf);border-radius:10px;color:var(--t2);font:500 11px/17px WS;padding:0 9px}
`,
  scenes: {
    atk: { viewer: 'gabo', large: 'ana', cw: 36, turn: 'gabo', label: 'Your turn 7 · Attackers', mark: all('dm', MY_REST, ANA_REST), strip: strip({ lock: true }), bar: btns("Don't<br>attack"), loop: 14000 },
    blk: { ...blkBase, loop: 14500 },
    blk2: { ...blkBase, loop: 13000 },
    ask: { viewer: 'gabo', large: 'ana', cw: 36, turn: 'gabo', acting: 'gabo', label: 'Your turn 7 · Damage', life: { gabo: 36 }, smallCards: { beto: ['b1', 'b2', 'b3', 'b4'] },
      mark: { ...all('dm', MY_REST, ANA_REST, HOME1, ['shinobi', 'mustatk', 'celebrant', 'a6', 'a7', 'a8', 'infiltrator', 'a10', 'spirit', 'goblin']), ...all('tp', ['atarka', 'tyrant']), ...all('tp dm', ['lathliss', 'hellkite', 'knight']) },
      strip: strip({ lock: true, l: `<span class="se">Who takes how much?</span>`, r: 'Filled in for you' }), bar: btns('Reset'), loop: 11000 },
    dmg: { viewer: 'gabo', large: 'ana', cw: 36, turn: 'gabo', label: 'Your turn 7 · Damage',
      mark: { ...all('dm', MY_REST, ANA_REST, HOME1, ['shinobi', 'mustatk', 'celebrant', 'a7', 'infiltrator', 'a10', 'spirit', 'b1', 'b2', 'b4', 'c1', 'c2', 'c3', 'c4']), ...all('tp', TAPPED1) },
      strip: strip({ lock: true }), bar: `<span class="bt mana">Mana</span><span class="bt pt">End turn</span><span class="bt go mk-go mk-q"></span><span class="bt am">${ICON.bolt}Ask me</span>`, loop: 15500 },
    'four-gabo': { viewer: 'gabo', large: 'ana', cw: 36, turn: 'gabo', acting: 'ana', label: 'Your turn 7 · Blockers', still: true,
      mark: { ...all('dm lt', MY_REST, ANA_REST, HOME1), ...all('tp', TAPPED1) },
      strip: strip({ thin: true, lock: true, l: `<span class="se">Ana is choosing blockers</span>`, r: 'then Beto' }) },
    'four-ana': { viewer: 'ana', large: 'gabo', cw: 30, turn: 'gabo', acting: 'ana', label: "Gabo's turn 7 · Blockers", still: true,
      mark: { ...all('dm', MY_REST, ANA_REST, HOME1), ...all('tp', ['atarka', 'lathliss', 'hellkite']), ...all('tp dm', ['tyrant', 'knight']) },
      strip: strip({ lock: true, l: `${b(25)}coming<span class="dt">·</span>${b(18)}gets through` }), bar: btns("Don't<br>block", '<span>Block with 4</span>') },
    'four-beto': { viewer: 'beto', large: 'gabo', cw: 30, turn: 'gabo', acting: 'ana', label: "Gabo's turn 7 · Blockers", still: true,
      mark: { ...all('dm', MY_REST, HOME1, ['goblin']), ...all('tp', ['tyrant', 'knight']), ...all('tp dm', ['atarka', 'lathliss', 'hellkite']) },
      strip: strip({ lock: true, l: `${b(8)}coming<span class="dt">·</span>${b(7)}gets through`, r: 'Ana first, then you' }), bar: btns("Don't<br>block", '<span><span class="no">Your turn is next</span></span>') },
    'four-caro': { viewer: 'caro', large: 'gabo', cw: 30, turn: 'gabo', acting: 'ana', label: "Gabo's turn 7 · Blockers", still: true,
      mark: { ...all('dm lt', [...LANDS, 'tempest', 'myring', 'mysignet', 'mygreaves'], HOME1), ...all('tp', TAPPED1) },
      strip: strip({ thin: true, l: `<span class="se">Gabo attacks Ana and Beto</span>`, r: 'Ana chooses' }) },
    lock: { ...blkBase, loop: 14500 },
    cast: { viewer: 'gabo', large: 'ana', cw: 36, turn: 'ana', acting: 'gabo', label: "Ana's turn 7 · Blockers", mw: 30, still: true,
      mark: { ...all('dm lt', ANA_REST, ['mustatk', 'strix', 'a6', 'a8', 'infiltrator']), ...all('tp', ['shinobi', 'goldspanA', 'celebrant', 'spirit']), ...all('tp dm', ['a7', 'a10']) },
      strip: strip({ thin: true, lock: true, l: `${b(17)}coming<span class="dt">·</span>${b(6)}gets through` }), bar: 'pass',
      line: { title: 'Murder → Hellkite', detail: 'Ana casts it. You may answer before it happens.', tone: 'act', button: 'Stack · 1' } },
    small: { size: 'p320', lang: 'es', viewer: 'gabo', large: 'ana', turn: 'gabo', label: 'Tu turno 7 · Atacantes', hand: false, opp: 200, mw: 23, still: true, mark: all('dm', MY_REST, ANA_REST),
      strip: strip({ lock: true, pre: '<div class="mk-hand">Mano · 5 ⌃</div>', l: `${b(25)}<u class="pc-ana">Ana</u><span class="dt">·</span>${b(8)}<u class="pc-beto">Beto</u><span class="dt">·</span>${b(0)}<u class="pc-caro">Caro</u>`, r: '<em>−</em><em>Todos</em>' }), bar: btns('No<br>atacar', '<span>Atacar con 12</span>') },
    padP: { size: 'ipadP', viewer: 'gabo', large: 'ana', turn: 'gabo', label: 'Your turn 7 · Attackers', mw: 54, still: true, mark: all('dm', MY_REST, ANA_REST),
      strip: strip({ lock: true, l: `${b(25)}at Ana<span class="dt">·</span>${b(8)}at Beto`, r: '<em>All</em>' }), bar: btns("Don't attack", '<span>Attack with 12</span>') },
    padL: { size: 'ipadL', cw: 40, viewer: 'gabo', large: 'ana', turn: 'ana', acting: 'gabo', label: "Ana's turn 7 · Blockers", still: true, mark: MARK2,
      mineRows: [['shaman', 'mystic', 'hellkite', 'goldspan', 'atarka', 'tyrant', 'lathliss', 'knight', 'viper', { k: 'goblin', n: 10 }, { k: 'dragon', n: 3 }], MY_REST],
      strip: strip({ lock: true, l: `${b(17)}coming<span class="dt">·</span>${b(6)}gets through` }), bar: btns("Don't block", '<span>Block with 5</span>') },
  },

  mount(scene, h) {
    const NS = 'http://www.w3.org/2000/svg', EASE = 'cubic-bezier(.4,0,.2,1)', DOT = '<span class="dt">·</span>';
    const svg = h.layer(true, 30), far = h.layer(false, 31), near = h.layer(false, 32);
    const q = (s) => h.ph.querySelector(s), r1 = (v) => Math.round(v * 10) / 10;
    /** Visible from a to z (either may be missing: from the start / to the end). */
    const vis = (el, a, z, fade = 160) => {
      if (a == null && z == null) return el;
      const f = a == null ? [{ t: 0, s: 'opacity:1' }] : [{ t: Math.max(0, a - 1), s: 'opacity:0' }, { t: a + fade, s: 'opacity:1' }];
      if (z != null) f.push({ t: Math.max(z, (a ?? 0) + fade + 1), s: 'opacity:1' }, { t: Math.max(z, (a ?? 0) + fade + 1) + fade, s: 'opacity:0' });
      h.keys(el, f); return el;
    };
    /** Words that change in one place: [[t, html], …]; the first is there from the start. */
    const seq = (box, steps) => { box.classList.add('mk-q'); steps.forEach(([t, html], i) => { const e = document.createElement('span'); e.innerHTML = html; box.appendChild(e); vis(e, i ? t : null, steps[i + 1]?.[0], 90); }); };
    const left = (s) => seq(q('.mk-l'), s), right = (s) => seq(q('.mk-r'), s), go = (s) => seq(q('.mk-go'), s);
    const life = (who, first, steps) => { const e = h.lifeOf(who); e.innerHTML = `<span style="position:static;visibility:hidden">${first}</span>`; seq(e, [[0, first], ...steps]); };
    const coming = (seat, steps, cls = '') => { const e = h.el(`<div class="mk-cn ${cls}"></div>`); q(`.ch[data-c="${seat}"]`).appendChild(e); steps.forEach(([t, html]) => { const x = document.createElement('span'); x.innerHTML = html; x.style.background = 'var(--bg)'; e.classList.add('mk-q'); e.appendChild(x); vis(x, t || null, null, 90); }); vis(e, steps[0][0] || null, null, 90); e.style.position = 'absolute'; };
    /** A card's own box, before it leans or grows; anything else as measured. */
    const LEAN = 'rotate(7deg)';
    const geo = (k) => { const p = h.end(k), e = /^(me$|[ps]:|[.#])/.test(k) ? null : h.card(k); if (!e) return p; const w = e.offsetWidth, ht = e.offsetHeight; return { cx: p.cx, cy: p.cy, w, h: ht, x: p.cx - w / 2, y: p.cy - ht / 2, lean: e.classList.contains('tp') }; };
    /** The fine edge on a card in the fight. turn: when the card taps (turns where it stands). */
    const ring = (k, { a, z, cls = '', turn, lay = near, pad = 1 } = {}) => {
      const p = geo(k), e = h.el(`<div class="mk-rg ${cls}" style="left:${p.x - pad}px;top:${p.y - pad}px;width:${p.w + pad * 2}px;height:${p.h + pad * 2}px"><i ${p.lean ? `style="transform:${LEAN}"` : ''}></i></div>`);
      lay.appendChild(e); vis(e, a, z); if (turn) h.keys(e.firstChild, [{ t: turn, s: 'transform:none' }, { t: turn + 260, s: `transform:${LEAN}` }]); return e;
    };
    /** A small mark on a card's top left corner. steps: [[t, words | null], …]; t 0 or null = from the start. */
    const tag = (k, steps, { cls = '', turn, lay = near, at } = {}) => {
      const p = geo(k);
      steps.forEach(([t, text], i) => {
        if (text == null) return;
        const e = h.el(`<div class="mk-tg ${cls}"><i>${text}</i></div>`); lay.appendChild(e);
        const w = e.offsetWidth, x = at === 'pt' ? p.x + p.w - w + 2 : at ? p.cx - w / 2 + (at === 't' && p.lean ? 3 : 0) : p.x - 3, y = at === 'c' ? p.cy - 11 : at === 'b' ? p.y + p.h - 9 : at === 'pt' ? p.y + p.h - 13 : p.y - 9;
        e.style.left = `${x}px`; e.style.top = `${y}px`; vis(e, t || null, steps[i + 1]?.[0], 90);
        if (turn) h.keys(e.firstChild, [{ t: turn, s: 'transform:none' }, { t: turn + 260, s: 'transform:translate(3px,0)' }]);
      });
    };
    /** Whom a creature attacks: that player's colour and short name (never an initial). n: how many of a pile. */
    const who = (k, seat, steps = [[0, '']], o = {}) => tag(k, steps.map(([t, n]) => [t, n == null ? null : `${h.cast ? seat[0].toUpperCase() + seat.slice(1) : ''}${n ? ` ×${n}` : ''}`]), { ...o, at: 't', cls: `who pc-${seat} ${o.cls ?? ''}` });
    /** Power and toughness, large enough to choose by. */
    const pow = (keys, cls = '', lay) => keys.forEach((k) => tag(k, [[0, h.cast[k].pt]], { cls: `pow ${cls}`, at: 'pt', lay: lay ?? near }));
    /** One or two words beside a card. */
    const word = (k, text, a, z, cls = '', dy = 0) => { const p = h.end(k), e = h.el(`<div class="mk-wd ${cls}" style="left:${p.cx}px;top:${p.y - 13 + dy}px">${text}</div>`); near.appendChild(e); return vis(e, a, z, 120); };
    /**
     * A block thread: a hairline with a small open ring at each end (no arrow head, no number: it is never damage).
     * a: starts to grow, b: arrives (with the finger), back: springs back, z: goes; dash: not a whole block yet; n: how many of a pile.
     */
    const thread = (from, to, { a, b, back, z, dash, soft, n } = {}) => {
      const A = geo(from), B = geo(to), dx = B.cx - A.cx, dy = B.cy - A.cy, d = Math.hypot(dx, dy) || 1, bow = Math.min(9, d * .05);
      const c = { x: (A.cx + B.cx) / 2 + dy / d * bow, y: (A.cy + B.cy) / 2 - dx / d * bow };
      const edge = (R) => { const ex = c.x - R.cx, ey = c.y - R.cy, t = Math.min(Math.abs(ex) > .01 ? (R.w / 2 + 2) / Math.abs(ex) : 9, Math.abs(ey) > .01 ? (R.h / 2 + 2) / Math.abs(ey) : 9, 1); return { x: R.cx + ex * t, y: R.cy + ey * t }; };
      const S = edge(A), E = edge(B), path = `M${r1(S.x)} ${r1(S.y)}Q${r1(c.x)} ${r1(c.y)} ${r1(E.x)} ${r1(E.y)}`;
      const g = document.createElementNS(NS, 'g'); g.setAttribute('class', `mk-th ${dash ? 'dash' : ''} ${soft ? 'soft' : ''}`); svg.appendChild(g);
      const grow = b != null, pl = grow ? 'pathLength="1" style="stroke-dasharray:1"' : '';
      const mx = (S.x + 2 * c.x + E.x) / 4, my = (S.y + 2 * c.y + E.y) / 4;
      g.innerHTML = `<path class="un" d="${path}" ${pl}/><path class="ln0" d="${path}" ${pl}/><circle cx="${r1(S.x)}" cy="${r1(S.y)}" r="2"/><circle class="e" cx="${r1(E.x)}" cy="${r1(E.y)}" r="2.6"/>`;
      (n ?? []).forEach(([t, text], i) => { const m = document.createElementNS(NS, 'g'); m.innerHTML = `<circle cx="${r1(mx)}" cy="${r1(my)}" r="7.500"/><text x="${r1(mx)}" y="${r1(my)}">${text}</text>`; g.appendChild(m); vis(m, t || null, n[i + 1]?.[0], 90); });
      const end = back ?? z;
      if (grow) {
        for (const p of g.querySelectorAll('path')) h.keys(p, [{ t: a, s: 'stroke-dashoffset:1' }, { t: b, s: 'stroke-dashoffset:0' }].concat(back != null ? [{ t: back, s: 'stroke-dashoffset:0' }, { t: back + 300, s: 'stroke-dashoffset:1' }] : []), EASE);
        vis(g.querySelector('.e'), b, back, 90); vis(g, a, back != null ? back + 260 : z);
      } else vis(g, a, end);
      return g;
    };
    /** The question is answered: the "Don't" button goes; the lock stays until combat ends. */
    const sent = (t) => { h.keys(q('.mk-no'), [{ t, s: 'opacity:1' }, { t: t + 200, s: 'opacity:.3' }]); };
    const drag = (t, d, from, to) => [{ t: t - 250, at: from }, { t, at: from, down: true }, { t: t + d, at: to, down: true }, { t: t + d + 160, at: to }];
    const sum = (inn, thru) => `<b>${inn}</b>coming${DOT}<b>${thru}</b>gets through`;
    /** What a picked creature cannot do goes dark: each card has one timeline, so every pause is given at once. */
    const shade = (k, spans) => h.keys(h.card(k), spans.flatMap(([a, z]) => [{ t: a, s: 'opacity:1' }, { t: a + 150, s: 'opacity:.4' }, { t: z, s: 'opacity:.4' }, { t: z + 200, s: 'opacity:1' }]));
    const aims = (on, text = 'Aim') => Object.entries(on).forEach(([seat, [a, z]]) => { const p = h.end('p:' + seat), e = h.el(`<div class="mk-aim" style="left:${p.cx}px;top:${p.y + p.h}px">${text}</div>`); near.appendChild(e); vis(e, a, z); });
    const boardEdge = (sel, a, z) => ring(sel, { a, z, cls: 'bd', pad: sel === '.op' ? -3 : 1 });

    const creatures = ['shaman', 'mystic', 'hellkite', 'goldspan', 'atarka', 'tyrant', 'lathliss', 'knight', 'viper', 'goblin', 'dragon'];
    const attack1 = { atarka: 'ana', lathliss: 'ana', hellkite: 'ana', goblin: 'ana', tyrant: 'beto', knight: 'beto' };

    if (scene === 'atk') {
      const TURN = 11000, gob = [2500, 2830, 3160, 3490, 3820, 4150, 4480], at = { atarka: 700, lathliss: 1300, hellkite: 1900, goblin: 2500, tyrant: 6700, knight: 9200 };
      creatures.forEach((k) => ring(k, { cls: 'can', z: at[k] ?? TURN }));
      for (const k of ['atarka', 'lathliss', 'hellkite', 'tyrant', 'knight']) {
        ring(k, { a: at[k], turn: TURN }); who(k, attack1[k], [[at[k], '']], { turn: TURN });
        h.keys(h.card(k), [{ t: TURN, s: 'transform:none' }, { t: TURN + 260, s: `transform:${LEAN}` }]);
      }
      ring('goblin', { a: 2500 }); who('goblin', 'ana', gob.map((t, i) => [t, i + 1]));
      // the thread of the drag, and a short flash of the same hairline for each tap: it shows where the creature is going
      for (const [k, to] of [['atarka', 'p:ana'], ['lathliss', 'p:ana'], ['hellkite', 'p:ana'], ['goblin', 'p:ana'], ['knight', 'p:beto']]) thread(k, to, { a: at[k], b: at[k] + 260, z: at[k] + 480 });
      thread('tyrant', 's:beto', { a: 5800, b: 6700, z: 7300 });
      aims({ ana: [null, 8300], beto: [8300, 11000] }); boardEdge('.op', null, 8300); boardEdge('s:beto', 6500, 7100); boardEdge('s:beto', 8300, 11000);
      coming('ana', [[700, '6 coming'], [1300, '12 coming'], [1900, '18 coming'], ...gob.map((t, i) => [t, `${19 + i} coming`])]);
      coming('beto', [[6700, '6 coming'], [9200, '8 coming']]);
      left([[0, 'Attacking&nbsp;<span class="se">Ana</span>'], [700, '<b>6</b>at Ana'], [1300, '<b>12</b>at Ana'], [1900, '<b>18</b>at Ana'], ...gob.map((t, i) => [t, `<b>${19 + i}</b>at Ana${DOT}Goblins ${i + 1} of 10`]), [6700, `<b>25</b>at Ana${DOT}<b>6</b>at Beto`], [9200, `<b>25</b>at Ana${DOT}<b>8</b>at Beto`], [TURN, `<span class="se">Ana is choosing blockers</span>`]]);
      right([[0, '<em>All</em>'], [2500, '<em>−</em><em>All 10</em>'], [5800, '<em>All</em>'], [TURN, 'then Beto']]);
      go([[0, '<span class="no">Attack</span>'], [700, 'Attack with 1'], [1300, 'Attack with 2'], [1900, 'Attack with 3'], ...gob.map((t, i) => [t, `Attack with ${4 + i}`]), [6700, 'Attack with 11'], [9200, 'Attack with 12'], [TURN, '<span class="no">Attack sent</span>']]);
      sent(TURN);
      h.finger([...h.tap(700, 'atarka'), ...h.tap(1300, 'lathliss'), ...h.tap(1900, 'hellkite'), ...gob.flatMap((t) => [{ t, at: 'goblin', down: true }, { t: t + 130, at: 'goblin' }]), ...drag(5800, 900, 'tyrant', 's:beto'), ...h.tap(8300, 'p:beto'), ...h.tap(9200, 'knight'), ...h.tap(10700, '.mk-go')]);
      h.say([{ t: 0, text: '<b>1</b> You are aiming at Ana. Tap a creature: it gets her name, in her colour.' }, { t: 2400, text: '<b>2</b> A pile sends one more with each tap. “All 10” is in the line below.' }, { t: 5500, text: '<b>3</b> Or drag: Tyrant onto Beto’s board. It stays in its place, marked Beto.' }, { t: 7900, text: '<b>4</b> The tap way: tap Beto’s box to aim there, then Knight of Dawn.' }, { t: 10300, text: '<b>5</b> Confirm. The attackers lean where they stand: tapped, but still easy to read.' }]);
    }

    /** Combat 2: the attackers lit where they stand, their damage in red until somebody blocks them. */
    const attackers2 = (hits, lay) => { for (const k of ['shinobi', 'goldspanA', 'celebrant', 'spirit']) { ring(k, { lay }); tag(k, hits[k], { cls: 'hit', lay }); } for (const k of ['a7', 'a10']) who(k, 'beto', undefined, { cls: 'quiet', lay }); pow(['shinobi', 'goldspanA', 'celebrant', 'spirit'], 'foe', lay); pow(creatures.filter((k) => k !== 'goblin' && k !== 'dragon')); };
    const mine2 = (joined) => creatures.forEach((k) => { if (joined[k] !== 0) ring(k, { cls: 'can', z: joined[k] }); });

    if (scene === 'blk') {
      attackers2({ shinobi: [[0, 5], [11000, null]], goldspanA: [[0, 4]], celebrant: [[0, 4], [3100, null]], spirit: [[0, 4]] });
      mine2({ viper: 2200, shaman: 7600, hellkite: 10100 });
      ring('viper', { a: 2200 }); ring('viper', { a: 2200, z: 3100, cls: 'pk' }); thread('viper', 'celebrant', { a: 2200, b: 3100 });
      ring('tyrant', { a: 4800, z: 6000, cls: 'pk' }); thread('tyrant', 'goldspanA', { a: 4800, b: 5700, back: 5800 }); word('goldspanA', 'Flying', 5700, 7300);
      ring('shaman', { a: 7600 }); ring('shaman', { a: 7600, z: 8400, cls: 'pk' }); thread('shaman', 'shinobi', { a: 7600, b: 8400, z: 8450 }); thread('shaman', 'shinobi', { a: 8450, z: 11000, dash: true }); thread('shaman', 'shinobi', { a: 11000 });
      ring('hellkite', { a: 10100 }); ring('hellkite', { a: 10100, z: 11000, cls: 'pk' }); thread('hellkite', 'shinobi', { a: 10100, b: 11000 });
      shade('goldspanA', [[2200, 3100], [7600, 8400]]); shade('spirit', [[2200, 3100], [4800, 6000], [7600, 8400]]);
      left([[0, sum(17, 17)], [3100, sum(17, 13)], [11000, sum(17, 8)]]);
      right([[0, ''], [8400, '<span class="nd">Shinobi needs 2</span>'], [11000, '']]);
      go([[0, '<span class="no">Block</span>'], [3100, 'Block with 1'], [8400, '<span class="no">Block</span>'], [11000, 'Block with 3']]);
      h.finger([...drag(2200, 900, 'viper', 'celebrant'), ...drag(4800, 900, 'tyrant', 'goldspanA'), ...drag(7600, 800, 'shaman', 'shinobi'), ...drag(10100, 900, 'hellkite', 'shinobi')]);
      h.say([{ t: 0, text: '<b>1</b> 17 is coming. Ana’s attackers are lit and upright enough to read, damage in red.' }, { t: 2000, text: '<b>2</b> Drag Pit Viper to Celebrant. A thread joins them, and the red 4 goes out.' }, { t: 4500, text: '<b>3</b> Tyrant can’t block the Dragon. One word says why; the thread springs back.' }, { t: 7400, text: '<b>4</b> Shaman on Shinobi: a broken thread, because Shinobi needs two blockers.' }, { t: 9800, text: '<b>5</b> Add Hellkite. Both threads close, and now 8 gets through.' }]);
    }

    if (scene === 'blk2') {
      attackers2({ shinobi: [[0, null], [1800, 5], [4000, null]], goldspanA: [[0, 4]], celebrant: [], spirit: [[0, 4], [6500, 3], [7300, 2]] });
      mine2({ viper: 0, hellkite: 0, shaman: 0, mystic: 3200, dragon: 5700 }); ring('shaman', { a: 1800, cls: 'can' });
      ring('viper'); thread('viper', 'celebrant'); ring('hellkite');
      thread('hellkite', 'shinobi', { z: 1800 }); thread('hellkite', 'shinobi', { a: 1800, z: 4000, dash: true }); thread('hellkite', 'shinobi', { a: 4000 });
      ring('shaman', { z: 1800 }); ring('shaman', { a: 900, z: 1800, cls: 'pk' }); thread('shaman', 'shinobi', { z: 1800 });
      ring('mystic', { a: 3200, z: 4000, cls: 'pk' }); ring('mystic', { a: 4000 }); thread('mystic', 'shinobi', { a: 4000, b: 4300 });
      ring('dragon', { a: 5700, z: 8600, cls: 'pk' }); ring('dragon', { a: 6500 }); thread('dragon', 'spirit', { a: 6500, b: 6800, n: [[6700, 1], [7300, 2]] });
      left([[0, sum(17, 8)], [1800, sum(17, 13)], [4000, sum(17, 8)], [6500, sum(17, 7)], [7300, sum(17, 6)]]);
      right([[0, ''], [900, '<em>Take off</em>'], [1800, '<span class="nd">Shinobi needs 2</span>'], [4000, ''], [6500, '<em>Take 1 off</em>'], [9700, 'Blocks sent']]);
      go([[0, 'Block with 3'], [1800, '<span class="no">Block</span>'], [4000, 'Block with 3'], [6500, 'Block with 4'], [7300, 'Block with 5'], [9700, '<span class="no">Waiting</span>']]);
      sent(9700);
      h.finger([...h.tap(900, 'shaman'), ...h.tap(1800, 'shinobi'), ...h.tap(3200, 'mystic'), ...h.tap(4000, 'shinobi'), ...h.tap(5700, 'dragon'), ...h.tap(6500, 'spirit'), ...h.tap(7300, 'spirit'), ...h.tap(9500, '.mk-go')]);
      h.say([{ t: 0, text: '<b>1</b> Tap Shaman to pick it up; tap its attacker again and it comes off.' }, { t: 2800, text: '<b>2</b> Tap Elvish Mystic, then tap Shinobi on Ana’s board. No drag needed.' }, { t: 5400, text: '<b>3</b> Tap your Dragons, then the Spirits twice: two block. “Take 1 off” undoes one.' }, { t: 9100, text: '<b>4</b> 6 still gets through: the Dragon’s 4 and two Spirits. Confirm.' }]);
    }

    if (scene === 'ask') {
      for (const k of ['atarka', 'tyrant', 'goldspanA', 'strix']) ring(k);
      ring('b3', { pad: 1 });
      thread('goldspanA', 'atarka'); thread('strix', 'atarka'); thread('b3', 'tyrant'); 
      tag('goldspanA', [[0, 4], [3000, 5], [5800, 4]], { cls: 'div', at: 'c' }); tag('strix', [[0, 1]], { cls: 'div', at: 'c' }); tag('b3', [[0, 1]], { cls: 'div', at: 'c' });
      tag('p:ana', [[0, 'Atarka 1'], [3000, 'Atarka 0'], [5800, 'Atarka 1']], { cls: 'div pl0', at: 'b' }); tag('p:beto', [[0, 'Tyrant 5']], { cls: 'div pl0', at: 'b' });
      go([[0, 'Deal damage']]);
      h.finger([...h.tap(3000, 'goldspanA'), ...h.tap(5800, 'p:ana'), ...h.tap(8400, '.mk-go')]);
      h.say([{ t: 0, text: '<b>1</b> Already filled in: enough to kill each blocker, the rest to Ana and to Beto.' }, { t: 2700, text: '<b>2</b> To change it, tap who should get one more: the Dragon 5, Ana 0.' }, { t: 5500, text: '<b>3</b> Tap Ana to give it back. Every answer you can reach is a legal one.' }, { t: 8100, text: '<b>4</b> One button deals it all. If you agree, that is the only tap.' }]);
    }

    if (scene === 'dmg') {
      const END = 11600, ends = { atarka: 5700, goldspanA: 5700, strix: 5700, a6: 7600, a8: 7600, b3: 8700, b5: 2100 };
      for (const k of ['atarka', 'lathliss', 'hellkite', 'tyrant', 'knight', 'goblin', 'goldspanA', 'strix', 'a6', 'a8']) ring(k, { z: ends[k] });
      // one fight at a time: its threads show, its sparks cross, both go before the next
      for (const [x, y, a, z] of [['goldspanA', 'atarka', 3300, 4300], ['strix', 'atarka', 3300, 4300], ['a6', 'goblin', 5800, 6300], ['a8', 'goblin', 5800, 6300], ['b3', 'tyrant', 7500, 8000]]) thread(x, y, { a, z });
      thread('b5', 'knight', { z: 800 });
      for (const [k, t] of Object.entries(ends)) { h.keys(h.card(k), [{ t, s: 'opacity:1' }, { t: t + 500, s: 'opacity:.22' }]); tag(k, [[END, '†']], { cls: 'dead', at: 'c' }); }
      who('goblin', 'ana', [[0, 7], [END, null]]); for (const k of ['atarka', 'lathliss', 'hellkite', 'tyrant', 'knight']) who(k, attack1[k], [[0, ''], [ends[k] ?? END, null]]); tag('goblin', [[END, '† 2']], { cls: 'dead' });
      const pl = h.card('goblin').querySelector('.pl'); h.swap(pl, '×8', END); pl.style.position = 'absolute';
      // beat one
      h.spark([{ from: 'knight', to: 'b5', n: 2, lethal: true }], { t0: 900, hold: 1500 });
      h.spark([{ from: 'knight', to: 'me', n: 2, heal: true }], { t0: 1700, hold: 1200 });
      word('knight', 'Lifelink', 1700, 3300, 'good', 72); life('me', 34, [[2250, 36]]);
      // beat two: creatures against creatures, then the players, one number at a time
      h.spark([{ from: 'atarka', to: 'goldspanA', n: 4, lethal: true }, { from: 'goldspanA', to: 'atarka', n: 4 }, { from: 'atarka', to: 'strix', n: 1, lethal: true }, { from: 'strix', to: 'atarka', n: 1, lethal: true }], { t0: 4100, step: 260, hold: 400 });
      h.spark([{ from: 'goblin', to: 'a6', n: 1, lethal: true }, { from: 'a6', to: 'goblin', n: 1 }, { from: 'goblin', to: 'a8', n: 1, lethal: true }, { from: 'a8', to: 'goblin', n: 1 }], { t0: 6100, step: 220, hold: 300 });
      h.spark([{ from: 'tyrant', to: 'b3', n: 1, lethal: true }, { from: 'b3', to: 'tyrant', n: 4 }], { t0: 7800, step: 240, hold: 300 });
      word('atarka', 'Deathtouch', 5300, 6500, '', 74);
      [['lathliss', 'p:ana', 6], ['hellkite', 'p:ana', 6], ['goblin', 'p:ana', 5], ['atarka', 'p:ana', 1], ['tyrant', 'p:beto', 5]].forEach(([from, to, n], i) => h.spark([{ from, to, n }], { t0: 9000 + i * 440, hold: i === 4 ? 500 : 60 }));
      h.keys(q('.br .mana'), [{ t: END, s: 'opacity:.35' }, { t: END + 200, s: 'opacity:1' }]); h.keys(q('.br .pt'), [{ t: END, s: 'opacity:.35' }, { t: END + 200, s: 'opacity:1' }]);
      go([[0, '<span class="no">First strike</span>'], [3300, '<span class="no">Damage</span>'], [END, '<span>Next step<small>to main 2</small></span>']]);
      life('ana', 31, [[9500, 25], [9940, 19], [10380, 14], [10820, 13]]); life('beto', 40, [[11260, 35]]);
      coming('ana', [[END, '−18']], 'hurt'); coming('beto', [[END, '−5']], 'hurt');
      left([[0, '<span class="se">First strike</span>'], [3300, '<span class="se">Everyone else</span>'], [8900, '<span class="se">What gets through</span>'], [END, `Ana&nbsp;<b>13</b>${DOT}Beto&nbsp;<b>35</b>${DOT}you&nbsp;<b>36</b>`]]);
      right([[0, 'first of two'], [3300, 'second of two'], [END, '']]);
      h.say([{ t: 0, text: '<b>1</b> First strike: Knight of Dawn kills Scout before it hits back. You gain 2.' }, { t: 3300, text: '<b>2</b> Then everyone else, one fight at a time. The Strix has deathtouch: 1 kills Atarka.' }, { t: 8800, text: '<b>3</b> What nobody blocked reaches the players, one hit at a time: 18 to Ana, 5 to Beto.' }, { t: 11600, text: '<b>4</b> The dead are marked, then leave together. Only now does “Next step” light up.' }]);
    }

    if (scene === 'four-gabo' || scene === 'four-caro' || scene === 'padP' || scene === 'small') {
      for (const [k, m] of Object.entries(attack1)) { ring(k); who(k, m, [[0, k === 'goblin' ? 7 : '']]); }
      const es = scene === 'small'; coming('ana', [[0, es ? 'llegan 25' : '25 coming']]); coming('beto', [[0, es ? 'llegan 8' : '8 coming']]);
    }
    if (scene === 'four-gabo') h.say([{ t: 0, text: 'Gabo, attacking. Locked until combat ends; Ana’s blocks appear once confirmed.' }]);
    if (scene === 'four-caro') h.say([{ t: 0, text: 'Caro, watching. Not attacked, so no lock: Caro’s own cards still move.' }]);
    if (scene === 'four-ana') {
      for (const k of ['atarka', 'lathliss', 'hellkite', 'goblin', 'goldspanA', 'strix', 'a6', 'a8']) ring(k);
      for (const k of ['shinobi', 'mustatk', 'celebrant', 'a7', 'infiltrator', 'a10', 'spirit']) ring(k, { cls: 'can' });
      tag('atarka', [[0, 1]], { cls: 'hit' }); tag('lathliss', [[0, 6]], { cls: 'hit' }); tag('hellkite', [[0, 6]], { cls: 'hit' }); tag('goblin', [[0, 5]], { cls: 'hit' });
      who('tyrant', 'beto', undefined, { cls: 'quiet' }); who('knight', 'beto', undefined, { cls: 'quiet' });
      { const g = geo('goblin'), e = h.el(`<div class="mk-tg" style="left:${g.x + 14}px;top:${g.y - 9}px"><i style="font:600 10.5px/13px WS;padding:0 5px">7 of 10</i></div>`); near.appendChild(e); }
      pow(['atarka', 'lathliss', 'hellkite'], 'foe');
      thread('goldspanA', 'atarka'); thread('strix', 'atarka'); thread('a6', 'goblin'); thread('a8', 'goblin');
      h.say([{ t: 0, text: 'Ana, choosing. Seven of the ten Goblins attack; two are blocked, so 5 still counts.' }]);
    }
    if (scene === 'four-beto') {
      for (const k of ['tyrant', 'knight', 'b3']) ring(k);
      for (const k of ['b1', 'b2', 'b4', 'b5']) ring(k, { cls: 'can' });
      tag('tyrant', [[0, 5]], { cls: 'hit' }); tag('knight', [[0, 2]], { cls: 'hit' });
      for (const k of ['atarka', 'lathliss', 'hellkite', 'goblin']) who(k, 'ana', [[0, k === 'goblin' ? 7 : '']], { cls: 'quiet' }); pow(['tyrant', 'knight'], 'foe');
      thread('b3', 'tyrant');
      h.say([{ t: 0, text: 'Beto, next. Locked since the attack: a drag already means block. Beto confirms after Ana.' }]);
    }

    if (scene === 'lock') {
      // Ana's board and its marks slide together: the view moves, the cards do not
      const row = h.end('strix'), start = { x: row.x + row.w + 16, y: row.cy }, sh = h.end('shinobi'), PAN = -(sh.x + sh.w + 8);
      const pan = [{ t: 4300, s: 'transform:none' }, { t: 5200, s: `transform:translateX(${PAN}px)` }, { t: 7500, s: `transform:translateX(${PAN}px)` }, { t: 8000, s: 'transform:none' }];
      attackers2({ shinobi: [[0, 5]], goldspanA: [[0, 4]], celebrant: [[0, 4], [10300, null]], spirit: [[0, 4]] }, far);
      h.keys(far, pan, EASE); h.keys(q('.lgb'), pan, EASE);
      const pip = h.el(`<div class="mk-pip" style="top:${sh.cy - 14}px"><u>‹</u>5</div>`); near.appendChild(pip); vis(pip, 5100, 7550);
      mine2({ viper: 9400 }); ring('viper', { a: 9400 }); ring('viper', { a: 9400, z: 10300, cls: 'pk' }); thread('viper', 'celebrant', { a: 9400, b: 10300 });
      word('oath', 'Held', 1500, 3200, 'calm', 13 + geo('oath').h / 2);
      left([[0, sum(17, 17)], [10300, sum(17, 13)]]); right([[0, '']]); go([[0, '<span class="no">Block</span>'], [10300, 'Block with 1']]);
      const o = h.end('oath');
      h.finger([{ t: 1000, at: 'oath' }, { t: 1200, at: 'oath', down: true }, { t: 2000, at: { x: o.cx + 64, y: o.cy + 22 }, down: true }, { t: 2150, at: { x: o.cx + 64, y: o.cy + 22 } }, { t: 4050, at: start }, { t: 4300, at: start, down: true }, { t: 5200, at: { x: start.x + PAN, y: start.y }, down: true }, { t: 5350, at: { x: start.x + PAN, y: start.y } }, ...h.tap(7400, { x: 16, y: sh.cy }), ...drag(9400, 900, 'viper', 'celebrant')]);
      h.say([{ t: 0, text: '<b>1</b> The small lock below: you are attacked, so your cards stay. The dragged one says “Held”.' }, { t: 3800, text: '<b>2</b> Empty table still moves the view. Shinobi slips out; its 5 waits at the edge.' }, { t: 6900, text: '<b>3</b> Tap the 5 and the view goes back to it.' }, { t: 9000, text: '<b>4</b> A drag from a creature now means one thing: block.' }, { t: 11800, text: '<b>5</b> It stays so until combat ends, even after you confirm. Then the lock goes.' }]);
    }

    /** The end of combat 2's blocks, for the still scenes. */
    const done2 = (soft) => {
      attackers2({ shinobi: [], goldspanA: [[0, 4]], celebrant: [], spirit: [[0, 2]] });
      for (const k of ['viper', 'hellkite', 'mystic', 'dragon']) ring(k);
      thread('viper', 'celebrant', { soft }); thread('hellkite', 'shinobi', { soft }); thread('mystic', 'shinobi', { soft }); thread('dragon', 'spirit', { soft, n: [[0, 2]] });
    };
    if (scene === 'cast') { done2(); h.say([{ t: 0, text: 'Blocks are in; you may answer. The line thins to make room for the spell, your hand and Pass.' }]); }
    if (scene === 'padL') { done2(); for (const k of ['shaman', 'goldspan', 'atarka', 'tyrant', 'lathliss', 'knight', 'goblin']) ring(k, { cls: 'can' }); h.say([{ t: 0, text: 'iPad, blocking: the same marks and threads, with more air. 6 gets through.' }]); }
    if (scene === 'padP') { creatures.forEach((k) => { if (!attack1[k]) ring(k, { cls: 'can' }); }); aims({ beto: [null, null] }); boardEdge('s:beto'); h.say([{ t: 0, text: 'iPad, attacking: aiming at Beto now; what goes at Ana keeps her name.' }]); }
    if (scene === 'small') {
      creatures.forEach((k) => { if (!attack1[k]) ring(k, { cls: 'can' }); }); aims({ ana: [null, null] }, 'Apunta');
      h.say([{ t: 0, text: 'The smallest phone, in Spanish: three opponents, “−” and “All” fit on one line.' }]);
    }
  },
};

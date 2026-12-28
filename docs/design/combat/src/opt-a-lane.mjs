/**
 * Direction A, "the line opens": the gold line between the boards parts into two hairlines, and the attackers stand in
 * the light between them, grouped by whom they attack. A block is a gold thread drawn to an attacker; the blocker then steps
 * into the lane, facing it.
 */
import { cd, row, bar, CAST, SEATS } from './kit.mjs';

const LOCK = '<svg class="lv-lk" viewBox="0 0 10 12" width="9" height="11"><path d="M2.500 5V3.500a2.500 2.500 0 0 1 5 0V5M1.500 5h7v6h-7z" fill="none" stroke="currentColor" stroke-width="1.200" stroke-linejoin="round"/></svg>';
/** A card with its power/toughness shown: in combat every creature shows its numbers. */
const P = (k, more = {}) => ({ k, ...(CAST[k].draw || CAST[k].art ? {} : { pt: CAST[k].pt }), ...more });

/**
 * A seat's rows while combat is on. gone: cards standing in the lane (their place is kept, empty); left: { pile: how many
 * stayed }; hid, tap: cards (and how many of a pile) that come home tapped later; one: lands and artifacts as one row.
 */
function rowsOf(seat, { gone = [], left = {}, hid = [], one = false, up = false, tap = {} } = {}) {
  const S = SEATS[seat];
  const cr = S.creatures.map((r) => r.flatMap((s) => {
    const k = s.k ?? s;
    if (tap[k]) return [P(k, { n: left[k], id: `h-${k}` }), P(k, { n: tap[k], id: `h-${k}${tap[k]}`, cls: 'tp hid' })];
    if (left[k]) return P(k, { n: left[k], id: `h-${k}` });
    if (gone.includes(k)) return { k, id: `h-${k}`, cls: 'gone' };
    if (hid.includes(k)) return P(k, { id: `h-${k}`, cls: 'tp hid' });
    return P(k, s.n ? { n: s.n } : {});
  }));
  const rest = one ? [S.rest.flat()] : S.rest;
  return up ? [...rest, ...[...cr].reverse()] : [...cr, ...rest];
}

/**
 * The lane. groups: [{ to, name, n, cls, aw, bw, gap, cols: [{ a, b, th, top, cls, aw, bw }] }]: a the attacker, b its blockers,
 * th what it would deal to you. dir 'up': the defender is above (you attack); 'down': the attackers face you.
 */
const lane = (groups, { h = 96, dir = 'up', cls = '' } = {}) => `<div class="lv ${dir} ${cls}" style="height:${h}px"><div class="lv-gl"></div>${groups.map((g) => `<div class="lv-g ${g.cls ?? ''}" data-g="${g.to}"><s class="lv-t"></s><div class="lv-l"><b>${g.name}</b><em>${g.n ?? ''}</em></div><div class="lv-r" style="gap:${g.gap ?? 6}px">${g.cols.map((c) => {
  const A = `<div class="lv-a">${cd(c.a, c.aw ?? g.aw)}${c.th ? `<u class="lv-th">↓<span>${c.th}</span></u>` : ''}</div>`;
  const B = c.b ? `<div class="lv-b">${c.b.map((b) => cd(b, c.bw ?? g.bw)).join('')}</div>` : '';
  return `<div class="lv-c ${c.cls ?? ''}">${c.top ?? ''}${dir === 'up' ? B + A : A + B}</div>`;
}).join('')}</div><s class="lv-u"></s></div>`).join('')}</div>`;

const strip = (title, sub, pill = '') => `<div class="lv-s"><div><b class="lv-s1">${title}</b><span class="lv-s2">${sub}</span></div>${pill}</div>`;
const btns = (no, go, on = true) => `<span class="bt w2 gh">${no}</span><span class="bt go ${on ? 'gold' : 'dim'} lv-go"><span class="lv-gt">${go}</span></span>`;

const ATK = ['atarka', 'lathliss', 'hellkite', 'tyrant', 'knight'], ANA = ['shinobi', 'goldspanA', 'celebrant', 'spirit', 'a7', 'a10'];
const L = (k, more) => P(k, { id: `L-${k}`, cls: 'slot', ...more });
const gob = (n, id = 'goblin') => ({ k: 'goblin', id, n });

/** Combat 1 in the lane before blocks. */
const combat1 = (aw, gap = 6) => [
  { to: 'ana', name: 'Ana', n: 25, aw, gap, cols: [...['atarka', 'lathliss', 'hellkite'].map((k) => ({ a: P(k) })), { a: gob(7) }] },
  { to: 'beto', name: 'Beto', n: 8, aw, gap, cols: ['tyrant', 'knight'].map((k) => ({ a: P(k) })) }];
/**
 * Combat 2 as Gabo sees it: what comes at him large, what goes at Beto small. live: the blockers' places are empty slots that mount
 * fills; otherwise the blocks are made. split: the Spirits stand as two piles, the blocked ones and those that get by.
 */
const combat2 = ({ aw = 40, bw = 30, sw = 22, gap = 7, n = 6, you = 'At you', live = false, split = true, hk = '' } = {}) => {
  const B = (k, m) => (live ? L(k, m) : P(k, m));
  return [
    { to: 'me', name: you, n, aw, bw, cls: 'near', gap, cols: [
      { a: P('shinobi'), th: live && 5, b: [B(live ? 'shaman' : 'mystic'), live ? L('hellkite') : P('hellkite', { cls: hk })] }, { a: P('goldspanA'), th: 4 }, { a: P('celebrant'), th: live && 4, b: [B('viper')] },
      { a: P('spirit', { n: live ? 4 : 2 }), th: live && 4, b: [live ? L('dragon', { n: 2 }) : { k: 'dragon', id: 'L-dragon', n: 2 }] }, ...(split ? [{ a: P('spirit', { id: 'spirit2', n: 2 }), th: 2 }] : [])] },
    { to: 'beto', name: 'Beto', n: 6, aw: sw, cls: 'far', gap: 4, cols: [{ a: P('a7') }, { a: P('a10') }] }];
};
/** Combat 1 after blocks: the blockers stand in the lane, facing the attacker they block. */
/** Where an unblocked attacker's damage leaves the lane, right above it. */
const X = (k, c = '') => `<i class="lv-x ${c}" data-x="${k}"></i>`;
const ranks1 = () => [
  { to: 'ana', name: 'Ana', n: 18, aw: 36, bw: 26, gap: 6, cols: [
    { a: P('atarka'), b: [P('goldspanA'), P('strix')], top: X('atarka', 'over') }, { a: P('lathliss'), top: X('lathliss') }, { a: P('hellkite'), top: X('hellkite') }, { a: gob(5, 'goblin5'), top: X('goblin5') }, { a: gob(2, 'goblin2'), b: [P('a6'), P('a8')] }] },
  { to: 'beto', name: 'Beto', n: 5, aw: 36, bw: 26, gap: 6, cols: [{ a: P('tyrant'), b: ['b3'], top: X('tyrant', 'over') }, { a: P('knight'), b: ['b5'] }] },
];

/** The lane's height on the 375 phone, the same from the attack to the damage, so no card jumps. */
const H = 150;
const ME = { viewer: 'gabo', large: 'ana', noSplit: true, opp: 174, mw: 30 };
const mineAtk = rowsOf('gabo', { gone: ATK, left: { goblin: 3 } });
const anaAtk = rowsOf('ana', { gone: ANA, one: true, up: true });
const mineBlk = rowsOf('gabo', { gone: ['hellkite', 'mystic', 'viper'], left: { dragon: 1 } });
const anaHome = rowsOf('ana', { one: true, up: true });
const gaboFar = rowsOf('gabo', { gone: ATK, left: { goblin: 3 }, one: true, up: true });
const lab = (t) => `${t}${LOCK}`;

export default {
  id: 'lane', name: 'The line opens',
  idea: 'The gold line between the boards opens into a quiet band of light, and the attackers walk into it, each group under the name of whom it attacks. To block, draw a gold thread from your creature to the attacker: it steps into the lane and faces it. When combat ends the line closes.',
  notes: {
    cost: 'large: the lane, the threads and the lock are new, and combat gets its own layout; the questions to the engine stay the same.',
    needs: 'For each creature, whom it may attack or block and the short reason why not, while you choose (it already knows). New: a “still gets through” number that follows your unconfirmed blocks. Defenders still confirm in turn order; planning ahead stays on your phone. Damage: all the divisions of one damage beat on one screen; with first strike or double strike it can be asked once per beat. Two piles in the lane when only some of a pile are blocked.',
    risk: 'More than about eight different attackers no longer fit side by side at this size: they shrink, then the lane slides sideways. Other boards get smaller while the lane is open. While you drag, the thread from your second row passes over your first.',
    lock: [
      'When the board is locked: the attacker’s, from the question “who attacks?”; each attacked player’s, from the attack. Both until combat ends. If nobody attacks, nothing locks.',
      'Who is never locked: anyone not in this combat, a player not attacked or knocked out. They may still move their own cards.',
      'What still works: moving and zooming the view, and holding a card to read it, always. Once a choice is confirmed and you may act: tapping for mana, instants and abilities, as on any other step.',
      'How you know: the gold line is open and a small padlock stands next to the step, and what you cannot use now is dimmed.',
      'When it is free: your main phases and the other players’ turns, except a combat you are in. The line closes, the padlock goes.',
      'Other times: also locked while a question asks you to pick cards on the board, so a tap that slips never moves a card. Something on the stack does not lock it.',
    ],
    drag: 'Choosing attackers: up into the lane = attack. Choosing blockers: a thread to an attacker = block. Down out of the lane = take it back. Rest of combat: nothing, the card springs back. Outside combat: move the card. On empty table, always: move the view.',
    taps: 'At home, a tap sends: attackers one per tap (or “All”); blockers with a second tap on the attacker, one more per tap. In the lane, a tap on your own card takes one back, always; for the pile you are sending there is also “−”.',
    watch: 'The same lane, slimmer, with every group equal, no question and no padlock. Blockers step in when a defender confirms.',
    full: 'The lane is 150 points high in place of the line and keeps that height from the attack to the damage: the empty half is where the blockers will stand. Other boards fold lands and artifacts into one low row; your rows and hand stay. A small fight (two players, up to three creatures that can attack) opens a slim lane of about 70 points instead: no names, attacker and blocker side by side, same height to the end.',
  },
  css: `
.o-lane .cd .pt{width:auto;margin:0;border-radius:3px 0 2px 0}
.o-lane .cd.dr{overflow:visible}.o-lane .cd.dr svg{border-radius:2px}
.o-lane .cd.gone{background:none!important;border:1px dashed var(--bd2);opacity:.55}.o-lane .cd.gone>*{display:none}
.o-lane .cd.slot,.o-lane .cd.hid{opacity:0}
.o-lane .op{overflow:visible}
.o-lane .lgb{justify-content:flex-end;bottom:9px}
.o-lane .lgb .rw:first-child{zoom:.52;opacity:.75}
.o-lane .one .my .rw:last-child{zoom:.62}
.o-lane .sm .cd .pt{right:auto;left:0;border-radius:0 3px 0 2px}
.o-lane .sm{min-height:0!important;padding:3px 6px 5px!important;height:auto!important}
.o-lane .sm .la{display:none}.o-lane .sm .sc{flex-wrap:nowrap;gap:0;margin-top:2px;overflow:hidden}
.o-lane .sm .cd.tn{margin-right:-11px;box-shadow:-1px 0 0 var(--sf)}.o-lane .sm[data-s="ana"] .cd.tn{margin-right:-18px}
.o-lane .tl{display:flex;align-items:center;gap:6px}.o-lane .lv-lk{flex:none}
.o-lane .quiet .my .rw:nth-child(n+3){opacity:.45}
.o-lane .lv{position:relative;display:flex;justify-content:center;gap:12px;padding:0 8px}
.o-lane .lv-gl{position:absolute;inset:0;background:radial-gradient(ellipse 62% 60% at 50% 50%,color-mix(in srgb,var(--g) 15%,transparent),transparent)}
.o-lane .lv-g{position:relative;min-width:46px;padding:0 5px;display:flex;flex-direction:column}
.o-lane .wide .lv-g{min-width:96px}
.o-lane .lv-t,.o-lane .lv-u{position:absolute;left:0;right:0;height:1px;background:linear-gradient(90deg,transparent,var(--g) 18%,var(--g) 82%,transparent);opacity:.6}
.o-lane .lv-t{top:0}.o-lane .lv-u{bottom:0}
.o-lane .lv-l{height:20px;flex:none;display:flex;gap:6px;justify-content:center;align-items:center;white-space:nowrap;color:var(--t2)}
.o-lane .lv-l b{font:600 11.5px/20px WS}.o-lane .lv-l em{font:400 14px/20px NS;color:var(--tx);text-align:center}
.o-lane .near .lv-l b{color:var(--g)}
.o-lane .far .lv-t,.o-lane .far .lv-u{opacity:.28}.o-lane .far .lv-r{opacity:.6}
.o-lane .cd.tp .pl{transform:rotate(-90deg)}
.o-lane .lv-pls{display:flex;gap:6px}
.o-lane .lv-r{flex:1;display:flex;justify-content:center;align-items:flex-start;padding-top:2px}
.o-lane .up.two .lv-r{align-items:flex-end;padding-bottom:7px}
.o-lane .lv-c{display:flex;flex-direction:column;align-items:center}
.o-lane .lv-a{position:relative}.o-lane .lv-b{display:flex;gap:2px}
.o-lane .up .lv-b{margin-bottom:24px}.o-lane .down .lv-b{margin-top:16px}
.o-lane .lv-b .cd.art{overflow:visible}
.o-lane .up.dm .lv-b{margin-bottom:34px}.o-lane .dm .lv-c{position:relative}
.o-lane .lv-x{display:block;width:16px;height:6px;margin-bottom:48px}.o-lane .lv-x.over{position:absolute;margin:0;top:-9px;left:50%;margin-left:-8px}.o-lane .lv-x[data-x=tyrant]{margin-left:12px}
.o-lane .lv-a .cd .pt{font:400 11px/14px NS;padding:0 3px}
.o-lane .lv-a .cd .pl{font-size:10.5px;line-height:15px}
.o-lane .lv-th{position:absolute;left:0;right:0;top:100%;text-align:center;font:400 12px/17px NS;color:color-mix(in srgb,var(--r) 75%,var(--tx))}
.o-lane .sh .lv-th{left:26px;right:-8px}
.o-lane .lv-th span{display:inline-block}
.o-lane .lv-s{height:50px;padding:0 12px;display:flex;align-items:center;gap:8px}
.o-lane .lv-s>div:first-child{flex:1;min-width:0}
.o-lane .lv-s1{display:block;font:400 16px/21px NS;color:var(--tx);white-space:nowrap}.o-lane .lv-s2{display:block;font:400 12px/16px WS;color:var(--t2);white-space:nowrap}
.o-lane .lv-p{height:44px;min-width:44px;padding:0 14px;border-radius:22px;border:1px solid var(--bd2);font:600 12.5px/42px WS;color:var(--tx);text-align:center;white-space:nowrap}
.o-lane .lv-go{position:relative}.o-lane .lv-gt{display:block;width:100%}
.o-lane .lv-w{position:absolute;transform:translate(-50%,0);font:400 13px/16px NS;white-space:nowrap;color:color-mix(in srgb,var(--r) 70%,var(--tx));text-shadow:0 0 4px var(--bg),0 0 4px var(--bg),0 0 2px var(--bg)}
.o-lane .lv-w.gd{color:var(--g)}
.o-lane .lv-kp{position:absolute;border:1px dashed var(--bd2);border-radius:2px;opacity:.55}
.o-lane .th-u{fill:none;stroke:var(--bg);stroke-width:3.5;stroke-opacity:.6;stroke-linecap:round}
.o-lane .th-p{fill:none;stroke:var(--g);stroke-width:1.15;stroke-linecap:round}
.o-lane .th-k{fill:var(--bg);stroke:var(--g);stroke-width:1.15}
.o-lane .lv-d{position:absolute;left:-6px;right:-6px;top:calc(100% + 1px);text-align:center;font:400 16px/19px NS;color:var(--tx)}
.o-lane .lv-d small{font-size:12px;color:var(--r)}
.o-lane .askl .lv-c{position:relative}.o-lane .askl .ty{margin-right:36px}
.o-lane .lv-on{position:absolute;left:100%;top:0;width:68px;height:46px;padding-left:7px;font:600 11px/16px WS;color:var(--t2);white-space:nowrap}.o-lane .lv-on em{display:block;font:400 17px/21px NS;color:var(--tx);width:16px;text-align:center}
.o-lane .cd.plan{outline:1px dashed var(--g);outline-offset:1px}
.o-lane .lv-tg{box-shadow:0 0 0 1px var(--v),0 0 9px color-mix(in srgb,var(--v) 60%,transparent)}
.o-lane .lv-b0{position:absolute;left:104px;right:8px;top:6px;display:flex;gap:4px;background:var(--bg2)}
.o-lane .lv-z{position:absolute;left:0;right:0;height:2px;background:var(--g);z-index:3}.o-lane .lv-z i{position:absolute;left:50%;top:-8px;margin-left:-22px;width:44px;height:18px;border-radius:9px;background:var(--g)}
.o-lane .lv-z i:after{content:"";position:absolute;left:14px;right:14px;top:6px;height:6px;border:solid var(--bg);border-width:2px 0}
.o-lane .w320 .lv-s1{font-size:14.5px}.o-lane .w320 .lv-s2{font-size:11.5px}.o-lane .w320 .lv-s{height:44px}
.o-lane .w320 .lgb .rw:first-child{display:none}.o-lane .w320 .sm{padding:2px 6px 3px!important}.o-lane .w320 .sdb{gap:4px}.o-lane .w320 .sm .sc{zoom:.62;margin-top:1px}.o-lane .w320 .sm .cd.tn{margin-right:3px!important}.o-lane .w320 .sm .pt{display:none}
.o-lane .w320 .my{padding:4px 0;gap:6px}.o-lane .w320 .hnd{height:24px}.o-lane .w320 .hnd .cb0,.o-lane .w320 .hnd .hf0{display:none}
.o-lane.s-padP .sdb,.o-lane.s-padL .sdb{width:190px}.o-lane.s-padP .lgb,.o-lane.s-padL .lgb{right:200px}
.o-lane.s-padP .sm .cd.tn,.o-lane.s-padL .sm .cd.tn{margin-right:-5px;height:46px!important}
.o-lane.s-padP .lv,.o-lane.s-padL .lv{gap:24px}
.o-lane.s-padP .lv-l b,.o-lane.s-padL .lv-l b{font-size:14px}.o-lane.s-padP .lv-l em,.o-lane.s-padL .lv-l em{font-size:18px}
.o-lane.s-padP .lv-a .cd .pt,.o-lane.s-padL .lv-a .cd .pt{font-size:14px;line-height:18px}
`,
  scenes: {
    atk: { ...ME, turn: 'gabo', label: lab('Your turn 7 · Attackers'), cls: 'quiet', largeRows: anaHome, mineRows: rowsOf('gabo'),
      mid: lane([
        { to: 'ana', name: 'Ana', aw: 40, cols: ['atarka', 'lathliss', 'hellkite'].map((k) => ({ a: L(k) })).concat({ a: { k: 'goblin', id: 'L-goblin', n: 7, cls: 'slot' } }) },
        { to: 'beto', name: 'Beto', aw: 40, cols: [{ a: L('tyrant') }, { a: L('knight') }] }, { to: 'caro', name: 'Caro', aw: 40, cols: [] }], { h: H, cls: 'two' }),
      strip: strip('Who attacks?', 'Drag up into the light, or tap', '<div class="lv-pls"><em class="lv-p lv-mn">−</em><em class="lv-p al">All</em></div>'), bar: btns('No attack', 'Attack', true), loop: 14500 },
    blk: { ...ME, turn: 'ana', acting: 'gabo', label: lab("Ana's turn 7 · Blockers"), cls: 'quiet', largeRows: anaAtk, mineRows: rowsOf('gabo'),
      mid: lane(combat2({ live: true, split: false, n: 17 }), { h: H, dir: 'down' }), strip: strip('17 coming at you', 'Life 34 → 17'), bar: btns('No blocks', 'Block', true), loop: 13500 },
    blk2: { ...ME, turn: 'ana', acting: 'gabo', label: lab("Ana's turn 7 · Blockers"), cls: 'quiet', largeRows: anaAtk, mineRows: rowsOf('gabo'),
      mid: lane(combat2({ live: true, n: 8 }), { h: H, dir: 'down' }), strip: strip('8 gets through', 'Life 34 → 26'), bar: btns('No blocks', 'Block', true), loop: 12500 },
    ask: { ...ME, turn: 'gabo', acting: 'gabo', life: { gabo: 36 }, label: lab('Your turn 7 · Damage'), cls: 'quiet', mineRows: mineAtk,
      largeRows: rowsOf('ana', { gone: ['goldspanA', 'strix', 'a6', 'a8'], one: true, up: true }), smallCards: { beto: ['b1', 'b2', 'b4'] },
      mid: lane([
        { to: 'ana', name: 'Ana', n: 18, aw: 24, bw: 18, gap: 5, cols: [
          { a: P('atarka'), aw: 36, bw: 34, b: [P('goldspanA', { html: '<u class="lv-d"></u>' }), P('strix', { html: '<u class="lv-d">1 <small>†</small></u>' })], top: '<span class="lv-on" data-on="ana">on to Ana<em></em></span>' },
          { a: P('lathliss'), cls: 'sml' }, { a: P('hellkite'), cls: 'sml' }, { a: gob(5, 'goblin5'), cls: 'sml' }, { a: gob(2, 'goblin2'), b: ['a6', 'a8'], cls: 'sml' }] },
        { to: 'beto', name: 'Beto', n: 5, aw: 24, bw: 18, gap: 5, cols: [
          { a: P('tyrant'), aw: 36, bw: 34, cls: 'ty', b: [{ k: 'b3', html: '<u class="lv-d">1 <small>†</small></u>' }], top: '<span class="lv-on" data-on="beto">on to Beto<em>5</em></span>' }, { a: P('knight'), cls: 'sml' }] }], { h: H, cls: 'two askl' }),
      strip: strip('Atarka 6, Tyrant 6', 'Tap who should get one more · † it dies'), bar: '<span class="bt go gold lv-go"><span class="lv-gt">Deal damage</span></span>', loop: 11500 },
    dmg: { ...ME, turn: 'gabo', label: lab('Your turn 7 · Damage'),
      mineRows: rowsOf('gabo', { hid: ATK, left: { goblin: 3 }, tap: { goblin: 5 } }), largeRows: rowsOf('ana', { gone: ['goldspanA', 'strix', 'a6', 'a8'], one: true, up: true }),
      smallCards: { beto: ['b1', 'b2', 'b4'] }, mid: lane(ranks1(), { h: H, cls: 'two dm' }),
      line: { title: '<span class="d1">First strike</span>', detail: '<span class="d2">Knight of Dawn hits before the others</span>', button: 'Log ›' }, bar: 'dim', loop: 14500 },
    'four-gabo': { ...ME, still: true, turn: 'gabo', acting: 'ana', label: lab('Your turn 7 · Blockers'), largeRows: anaHome, mineRows: mineAtk, mid: lane(combat1(40), { h: H, cls: 'two' }),
      line: { title: 'Ana is choosing blockers', detail: 'Then Beto. Nothing to do yet.', tone: 'act' }, bar: 'dim' },
    'four-ana': { ...ME, viewer: 'ana', large: 'gabo', still: true, turn: 'gabo', acting: 'ana', label: lab("Gabo's turn 7 · Blockers"), cls: 'quiet', largeRows: gaboFar, mineRows: rowsOf('ana', { gone: ['goldspanA', 'strix', 'a6', 'a8'] }),
      mid: lane([{ to: 'ana', name: 'At you', n: 18, aw: 36, bw: 28, cls: 'near', cols: [{ a: P('atarka'), th: 1, b: [P('goldspanA'), P('strix')] }, { a: P('lathliss'), th: 6 }, { a: P('hellkite'), th: 6 }, { a: gob(2, 'goblin2'), b: [P('a6'), P('a8')] }, { a: gob(5, 'goblin5'), th: 5 }] },
        { to: 'beto', name: 'Beto', n: 8, aw: 20, cls: 'far', gap: 4, cols: [{ a: P('tyrant') }, { a: P('knight') }] }], { h: H, dir: 'down' }), strip: strip('18 gets through', 'Life 31 → 13'), bar: btns('No blocks', 'Block with 4') },
    'four-beto': { ...ME, viewer: 'beto', large: 'gabo', still: true, turn: 'gabo', acting: 'ana', label: lab("Gabo's turn 7 · Blockers"), cls: 'quiet', largeRows: gaboFar, mineRows: rowsOf('beto', { gone: ['b3'] }),
      mid: lane([{ ...combat1(24, 4)[0], cls: 'far' }, { to: 'beto', name: 'At you', n: 7, aw: 40, bw: 30, cls: 'near', gap: 10, cols: [{ a: P('tyrant'), th: 5, cls: 'sh', b: [{ k: 'b3', cls: 'plan' }] }, { a: P('knight'), th: 2 }] }], { h: H, dir: 'down' }), strip: strip('7 would get through', 'Your plan: life 40 → 33. Ana blocks first.'), bar: btns('No blocks', 'After Ana', false) },
    'four-caro': { ...ME, viewer: 'caro', large: 'gabo', still: true, turn: 'gabo', acting: 'ana', label: "Gabo's turn 7 · Blockers", largeRows: gaboFar, mineRows: rowsOf('caro'),
      mid: lane(combat1(34), { h: 80 }), line: { title: 'Ana is choosing blockers', detail: 'Nobody attacks you: your cards are free' }, bar: 'dim' },
    lock: { ...ME, turn: 'gabo', label: `<span class="k1">Your turn 7</span>${LOCK}`, largeRows: anaHome, mineRows: rowsOf('gabo'),
      mid: lane([{ to: 'ana', name: 'Ana', aw: 40, cols: [{ a: L('atarka') }] }, { to: 'beto', name: 'Beto', aw: 40, cols: [] }, { to: 'caro', name: 'Caro', aw: 40, cols: [] }], { h: H, cls: 'wide two' }),
      strip: strip('Who attacks?', 'Drag up into the light, or tap', '<em class="lv-p">All</em>'),
      bar: `${btns('No attack', 'Attack with 1')}<div class="lv-b0">${bar('mine', 'en', 'to combat').replace(/^.*?•••<\/span>/, '')}</div>`, loop: 14000 },
    cast: { ...ME, still: true, turn: 'ana', acting: 'gabo', label: lab("Ana's turn 7 · Blocks are set"), largeRows: anaAtk, mineRows: mineBlk,
      mid: lane(combat2({ you: 'Gets through to you', hk: 'lv-tg' }), { h: H, dir: 'down' }),
      line: { title: 'Ana: Go for the Throat', detail: 'On your Hellkite. Pass and it happens.', tone: 'act', button: 'Stack 1 ›' }, bar: 'pass' },
    small: { ...ME, size: 'p320', lang: 'es', still: true, turn: 'ana', acting: 'gabo', label: lab('Turno 7 de Ana · Bloqueos'), cls: 'quiet one', opp: 120, cw: 23, mw: 26, largeRows: anaAtk, mineRows: rowsOf('gabo', { gone: ['hellkite', 'mystic', 'viper'], left: { dragon: 1 }, one: true }),
      mid: lane(combat2({ you: 'A ti', aw: 32, bw: 24, sw: 18, gap: 5 }), { h: 122, dir: 'down' }), strip: strip('Pasan 6 de 17', 'Vida 34 → 28'), bar: btns('No<br>bloquear', 'Bloquear<br>con 5') },
    padP: { ...ME, size: 'ipadP', still: true, turn: 'gabo', label: lab('Your turn 7 · Attackers'), cls: 'quiet', opp: 262, mw: 46, largeRows: anaHome, mineRows: mineAtk,
      mid: lane([...combat1(66, 12), { to: 'caro', name: 'Caro', aw: 66, cols: [] }], { h: 196, cls: 'two' }), strip: strip('Who attacks?', 'Drag up into the light, or tap', '<em class="lv-p">All</em>'), bar: btns('No attack', 'Attack with 12') },
    padL: { ...ME, size: 'ipadL', still: true, turn: 'ana', acting: 'gabo', label: lab("Ana's turn 7 · Blockers"), cls: 'quiet', opp: 172, cw: 34, mw: 35, largeRows: anaAtk, mineRows: rowsOf('gabo', { gone: ['hellkite', 'mystic', 'viper'], left: { dragon: 1 }, one: true }),
      mid: lane(combat2({ aw: 44, bw: 34, sw: 32, gap: 22 }), { h: 150, dir: 'down' }), strip: strip('6 gets through', 'Life 34 → 28'), bar: btns('No blocks', 'Block with 5') },
  },
  mount(scene, h) {
    const $ = (s) => h.ph.querySelector(s), EASE = 'cubic-bezier(.4,0,.2,1)', NS = 'http://www.w3.org/2000/svg', r1 = (v) => Math.round(v * 10) / 10;
    /** Words that change, one after the other: [[t, html], …]; the first is there from the start. */
    const words = (el, list) => {
      if (!el) return; const abs = getComputedStyle(el).position === 'absolute'; el.textContent = ''; if (!abs) el.style.position = 'relative';
      const size = document.createElement('span'); size.style.visibility = 'hidden'; size.innerHTML = list.reduce((a, b) => (b[1].length > a.length ? b[1] : a), ''); el.appendChild(size);
      const left = getComputedStyle(el).textAlign !== 'center';
      list.forEach(([t, w], i) => {
        const s = document.createElement('span'); s.innerHTML = w; s.style.cssText = 'position:absolute;top:50%;left:0;right:0;margin-top:0;white-space:nowrap;text-align:' + (left ? 'left' : 'center'); el.appendChild(s);
        const box = 'transform:translateY(-50%);opacity:', n = list[i + 1], f = [];
        if (i) f.push({ t: t - 1, s: box + 0 }); f.push({ t: i ? t + 60 : 0, s: box + 1 }); if (n) f.push({ t: n[0] - 1, s: box + 1 }, { t: n[0] + 60, s: box + 0 }); else f.push({ t: t + 100, s: box + 1 });
        h.keys(s, f);
      });
    };
    /** One element, on during some spans of time: [[from, to], …]. */
    const spans = (el, list, off, on, d = 160) => { const f = [{ t: 0, s: off }]; list.forEach(([a, b]) => { f.push({ t: a, s: off }, { t: a + d, s: on }); if (b) f.push({ t: b, s: on }, { t: b + d, s: off }); }); h.keys(el, f); };
    /**
     * Your creature between home and its place in the lane. list: [[t, 'lift' | 'lane' | 'home'], …]; start: where it is at 0.
     */
    const step = (k, slot, list, start = 'home') => {
      const d = h.delta(k, slot), sc = h.end(slot).w / h.end(k).w, no = 'box-shadow:0 0 0 0 transparent';
      const st = { home: 'transform:translate(0px,0px) scale(1);' + no, lift: 'transform:translate(0px,-4px) scale(1);box-shadow:0 0 0 1px var(--g),0 0 10px color-mix(in srgb,var(--g) 45%,transparent)', lane: 'transform:translate(' + d.dx + 'px,' + d.dy + 'px) scale(' + sc + ');' + no };
      const f = [{ t: 0, s: st[start] }, { t: 10, s: st[start] }]; let at = start;
      list.forEach(([t, w]) => { f.push({ t, s: st[at] }, { t: t + (w === 'lane' || at === 'lane' ? 340 : 150), s: st[w] }); at = w; }); h.keys(h.card(k), f, EASE);
    };
    const dim = (k, list) => spans(h.card(k), list, 'opacity:1', 'opacity:.35');
    const go = (list) => { words($('.lv-gt'), list.map(([t, w]) => [t, w])); h.keys($('.lv-go'), list.flatMap(([t, , on], i) => { const s = on ? 'background:var(--g);color:var(--bg);border-color:var(--g)' : 'background:var(--el);color:var(--mu);border-color:var(--bd2)'; const p = list[i - 1]; return p ? [{ t: t - 1, s: p[2] ? 'background:var(--g);color:var(--bg);border-color:var(--g)' : 'background:var(--el);color:var(--mu);border-color:var(--bd2)' }, { t: t + 80, s }] : [{ t: 0, s }]; })); };
    let svg = null;
    const mk = (n, a, inner) => { const e = document.createElementNS(NS, n); for (const k in a) e.setAttribute(k, a[k]); if (inner) e.textContent = inner; svg.appendChild(e); return e; };
    /**
     * The block thread, alive only while you draw it: a gold hairline from your creature to the attacker. back: it did not catch and
     * falls back; otherwise it goes as the creature steps into the lane.
     */
    const thread = (from, to, { at, dur, back }) => {
      svg = svg || h.layer(true, 26); const A = h.end(from), B = h.end(to), S = { x: A.cx, y: A.y - 2 }, E = { x: B.cx, y: B.y + B.h + 2 };
      const bow = Math.max(-16, Math.min(16, (E.x - S.x) * .14)), d = 'M' + r1(S.x) + ' ' + r1(S.y) + 'Q' + r1((S.x + E.x) / 2 - bow) + ' ' + r1((S.y + E.y) / 2) + ' ' + r1(E.x) + ' ' + r1(E.y), off = at + dur + (back ? 120 : 60);
      ['th-u', 'th-p'].forEach((c) => h.keys(mk('path', { class: c, d, pathLength: 1, 'stroke-dasharray': '1 2' }), [{ t: at - 1, s: 'opacity:0;stroke-dashoffset:1' }, { t: at, s: 'opacity:1;stroke-dashoffset:1' }, { t: at + dur, s: 'opacity:1;stroke-dashoffset:0' }, { t: off, s: 'opacity:1;stroke-dashoffset:0' }, { t: off + 300, s: back ? 'opacity:.7;stroke-dashoffset:.94' : 'opacity:0;stroke-dashoffset:0' }, { t: off + 380, s: 'opacity:0;stroke-dashoffset:' + (back ? 1 : 0) }], EASE));
      h.show(mk('circle', { class: 'th-k', cx: S.x, cy: S.y, r: 2.3 }), at, off);
    };
    /** What is left of a thread once the two face each other: a gold tick between them. */
    const tick = (b, a, o = {}) => {
      svg = svg || h.layer(true, 26); const B = h.end(b), A = h.end(a), up = A.cy < B.cy, x = Math.max(A.x + 5, Math.min(A.x + A.w - 5, B.cx));
      const p = mk('path', { class: 'th-p', d: 'M' + r1(B.cx) + ' ' + r1(up ? B.y - 2 : B.y + B.h + 2 + (o.pad ?? 0)) + 'L' + r1(x) + ' ' + r1(up ? A.y + A.h + 2 : A.y - 2) }); if (o.plan) p.setAttribute('stroke-dasharray', '2.5 2.5');
      if (o.at != null) h.show(p, o.at, o.off); else if (o.off) h.keys(p, [{ t: 0, s: 'opacity:1' }, { t: o.off, s: 'opacity:1' }, { t: o.off + 200, s: 'opacity:0' }]);
    };
    const links = (o) => all('.lv-c').forEach((c) => { const a = c.querySelector('.lv-a .cd'); c.querySelectorAll('.lv-b .cd').forEach((b) => tick(b.dataset.k, a.dataset.k, o)); });
    const over = h.layer(false, 28);
    /** One or two words under (or over) a thing. */
    const word = (k, text, t, until, dy = 1, cls = '', dx = 0) => { const b = h.end(k), e = h.el('<span class="lv-w ' + cls + '">' + text + '</span>'); e.style.left = (b.cx + dx) + 'px'; e.style.top = (b.y + b.h + dy) + 'px'; over.appendChild(e); h.show(e, t, until); return e; };
    const keepL = h.layer(false, 1);
    /** The empty place a creature left in its row. */
    const keep = (k, t, until) => { const b = h.end(k), e = document.createElement('div'), up = b.h > b.w, w = up ? b.w : b.h / .86, hh = up ? b.h : b.w / .86; const o = document.createElement('div'); e.className = 'lv-kp'; e.style.cssText = 'left:' + (b.cx - w / 2) + 'px;top:' + (b.cy - hh / 2) + 'px;width:' + w + 'px;height:' + hh + 'px'; o.appendChild(e); keepL.appendChild(o); h.show(o, t, until); };
    const all = (s) => [...h.ph.querySelectorAll(s)];
    /** The gold line opens into the lane at t (dir 1), or the lane closes into the line (dir -1). Returns how far each board moves. */
    const hinge = (t, dir, D = 700) => {
      const ln = h.end('.lv'), half = ln.h / 2, up = half - 14, dn = half - 16, mix = (el, open, shut) => { const a = dir > 0 ? shut : open, b = dir > 0 ? open : shut; h.keys(el, [{ t: 0, s: a }, { t, s: a }, { t: t + D, s: b }], EASE); };
      all('.lv-t').forEach((e) => mix(e, 'transform:none;opacity:.6', 'transform:translateY(' + half + 'px);opacity:0')); all('.lv-u').forEach((e) => mix(e, 'transform:none;opacity:.6', 'transform:translateY(' + -half + 'px);opacity:0'));
      all('.lv-l,.lv-gl').forEach((e) => mix(e, 'opacity:1', 'opacity:0'));
      mix($('.lgb'), 'transform:none', 'transform:translateY(' + up + 'px)'); mix($('.my'), 'transform:none', 'transform:translateY(' + -dn + 'px)');
      const z = h.el('<div class="lv-z"><i></i></div>'); z.style.top = (ln.cy - 1) + 'px'; h.layer(false, 3).appendChild(z); mix(z, 'opacity:0', 'opacity:1');
      return { up, dn };
    };

    if (scene === 'atk') {
      const S = (k) => 'L-' + k, sc = h.end('L-atarka').w / h.end('atarka').w;
      all('.lv-t').forEach((e) => h.keys(e, [{ t: 0, s: 'transform:translateY(75px);opacity:1' }, { t: 600, s: 'transform:none;opacity:.6' }], EASE)); all('.lv-u').forEach((e) => h.keys(e, [{ t: 0, s: 'transform:translateY(-75px);opacity:1' }, { t: 600, s: 'transform:none;opacity:.6' }], EASE));
      h.keys($('.lv-gl'), [{ t: 0, s: 'opacity:0' }, { t: 700, s: 'opacity:1' }]);
      const fly = (k, a, b) => { const d = h.delta(k, S(k)); keep(k, a + 60); h.keys(h.card(k), [{ t: a, s: 'transform:none' }, { t: b, s: 'transform:translate(' + d.dx + 'px,' + d.dy + 'px) scale(' + sc + ')' }], EASE); };
      const taps = [4100, 4370, 4640, 4910, 5180, 5450, 5720, 5990], BACK = 6650;
      const from = h.end('goblin'), to = h.end(S('goblin'));
      taps.forEach((t) => { const g = h.card('goblin').cloneNode(true); g.removeAttribute('data-k'); g.querySelector('.pl').remove(); g.style.cssText += ';position:absolute;left:' + from.x + 'px;top:' + from.y + 'px'; over.appendChild(g); h.keys(g, [{ t: t - 1, s: 'opacity:0;transform:none' }, { t, s: 'opacity:1;transform:none' }, { t: t + 260, s: 'opacity:1;transform:translate(' + (to.cx - from.cx) + 'px,' + (to.cy - from.cy) + 'px) scale(' + sc + ')' }, { t: t + 300, s: 'opacity:0;transform:translate(' + (to.cx - from.cx) + 'px,' + (to.cy - from.cy) + 'px) scale(' + sc + ')' }], EASE); });
      h.keys(h.card(S('goblin')), [{ t: 4350, s: 'opacity:0' }, { t: 4370, s: 'opacity:1' }]);
      words(h.card(S('goblin')).querySelector('.pl'), [...taps.map((t, i) => [i ? t + 250 : 0, '×' + (i + 1)]), [BACK, '×7']]);
      words(h.card('goblin').querySelector('.pl'), [[0, '×10'], ...taps.map((t, i) => [t, '×' + (9 - i)]), [BACK + 200, '×3']]);
      fly('atarka', 1100, 1900); fly('lathliss', 2600, 2920); fly('hellkite', 3300, 3620); fly('tyrant', 7300, 8100); fly('knight', 9700, 10020);
      words($('[data-g="ana"] em'), [[0, ''], [1900, '6'], [2920, '12'], [3620, '18'], ...taps.map((t, i) => [t + 250, String(19 + i)]), [BACK, '25']]);
      words($('[data-g="beto"] em'), [[0, ''], [8100, '6'], [10020, '8']]);
      const lit = 'color:var(--g)', un = 'color:var(--t2)';
      h.keys($('[data-g="ana"] .lv-l b'), [{ t: 0, s: lit }, { t: 8900, s: lit }, { t: 8960, s: un }]); h.keys($('[data-g="beto"] .lv-l b'), [{ t: 0, s: un }, { t: 8900, s: un }, { t: 8960, s: lit }]);
      words($('.lv-s1'), [[0, 'Who attacks?'], [4100, 'Goblins'], [7200, 'Who attacks?'], [11500, 'The attack is on']]);
      words($('.lv-s2'), [[0, 'Drag up into the light, or tap'], ...taps.map((t, i) => [t + 10, (i + 1) + ' of 10 attack']), [BACK, '7 of 10 attack'], [7210, 'Drag up into the light, or tap'], [11510, 'Ana blocks first, then Beto']]);
      h.show($('.lv-mn'), 4100, 7000); words($('.al'), [[0, 'All'], [4100, 'All 10'], [7200, 'All']]);
      go([[0, 'Attack', 0], [1900, 'Attack with 1', 1], [2920, 'Attack with 2', 1], [3620, 'Attack with 3', 1], ...taps.map((t, i) => [t + 250, 'Attack with ' + (4 + i), 1]), [BACK, 'Attack with 10', 1], [8100, 'Attack with 11', 1], [10020, 'Attack with 12', 1], [11500, 'Sent', 0]]);
      h.finger([{ t: 850, at: 'atarka' }, { t: 1100, at: 'atarka', down: true }, { t: 1900, at: S('atarka'), down: true }, { t: 2050, at: S('atarka') }, ...h.tap(2600, 'lathliss'), ...h.tap(3300, 'hellkite'), ...taps.flatMap((t) => [{ t: t - 90, at: 'goblin' }, { t, at: 'goblin', down: true }, { t: t + 110, at: 'goblin' }]), ...h.tap(BACK, '.lv-mn'),
        { t: 7100, at: 'tyrant' }, { t: 7300, at: 'tyrant', down: true }, { t: 8100, at: S('tyrant'), down: true }, { t: 8250, at: S('tyrant') }, ...h.tap(8900, '[data-g="beto"] .lv-l'), ...h.tap(9700, 'knight'), ...h.tap(11400, '.lv-go')]);
      h.say([{ t: 0, text: '<b>1</b>The gold line opens. Drag Atarka up into the light, under Ana’s name.' }, { t: 2350, text: '<b>2</b>Or just tap: Lathliss and Hellkite walk up to Ana, whose name is lit.' }, { t: 3950, text: '<b>3</b>The pile sends one Goblin per tap. One too many: “−” takes it back.' }, { t: 6950, text: '<b>4</b>Drag Tyrant under Beto. Or tap his name, then the Knight.' }, { t: 11100, text: '<b>5</b>Changed your mind? A tap on a card in the lane sends it home. Then attack.' }]);
    }

    const hits = (list) => { // what still gets through, everywhere it is written: [[t, n], …]
      words($('.near .lv-l em'), list.map(([t, n]) => [t, String(n)]));
    };
    const drag = (a, b, t, d, o = {}) => [{ t: t - 220, at: a }, { t, at: a, down: true, dy: -h.end(a).h / 2 }, { t: t + d, at: b, down: true, dx: o.dx, dy: h.end(b).h / 2 - 2 }, { t: t + d + 160, at: b, dx: o.dx, dy: h.end(b).h / 2 - 2 }];
    const thOf = (k) => h.card(k).parentElement.querySelector('.lv-th');
    const gone = (k, t, until, back) => h.keys(thOf(k), [{ t: 0, s: 'opacity:1' }, { t, s: 'opacity:1' }, { t: t + 150, s: 'opacity:0' }].concat(until ? [{ t: until, s: 'opacity:0' }, { t: until + 150, s: 'opacity:1' }] : []).concat(back ? [{ t: back, s: 'opacity:1' }, { t: back + 150, s: 'opacity:0' }] : []));
    if (scene === 'blk') {
      all('.lv-c').forEach((c, i) => h.keys(c, [{ t: 100 + i * 70, s: 'opacity:0;transform:translateY(-34px)' }, { t: 560 + i * 70, s: 'opacity:1;transform:none' }], EASE));
      thread('viper', 'celebrant', { at: 1800, dur: 700 }); gone('celebrant', 2500); step('viper', 'L-viper', [[1750, 'lift'], [2550, 'lane']]); keep('viper', 2700); tick('L-viper', 'celebrant', { at: 2850 });
      thread('tyrant', 'goldspanA', { at: 4300, dur: 700, back: true }); word('goldspanA', 'Flying', 5000, 6500, 1); gone('goldspanA', 4950, 6700); step('tyrant', 'L-viper', [[4250, 'lift'], [5400, 'home']]);
      thread('shaman', 'shinobi', { at: 7100, dur: 600 }); gone('shinobi', 7700); step('shaman', 'L-shaman', [[7050, 'lift'], [7750, 'lane']]); keep('shaman', 7900); tick('L-shaman', 'shinobi', { at: 8050 }); word('L-hellkite', '1 of 2', 8050, 9600, -30, 'gd');
      thread('hellkite', 'shinobi', { at: 8900, dur: 700 }); step('hellkite', 'L-hellkite', [[8850, 'lift'], [9650, 'lane']]); keep('hellkite', 9800); tick('L-hellkite', 'shinobi', { at: 9950 });
      dim('goldspanA', [[1800, 2500], [4300, 5400], [7100, 7700]]); dim('spirit', [[1800, 2500], [4300, 5400], [7100, 7700]]);
      hits([[0, 17], [2500, 13], [9600, 8]]);
      words($('.lv-s1'), [[0, '17 coming at you'], [2500, '13 gets through'], [9600, '8 gets through']]); words($('.lv-s2'), [[0, 'Life 34 → 17'], [2500, 'Life 34 → 21'], [7750, 'Shinobi has menace: one more blocker'], [9600, 'Life 34 → 26']]);
      go([[0, 'Block', 0], [2500, 'Block with 1', 1], [7700, 'One more', 0], [9600, 'Block with 3', 1]]);
      h.finger([...drag('viper', 'celebrant', 1800, 700), ...drag('tyrant', 'goldspanA', 4300, 700), ...drag('shaman', 'shinobi', 7100, 600), ...drag('hellkite', 'shinobi', 8900, 700)]);
      h.say([{ t: 0, text: '<b>1</b>17 is coming at you. What goes at Beto stands apart, smaller.' }, { t: 1500, text: '<b>2</b>Draw a thread from Pit Viper up to Celebrant. It catches, and he steps in.' }, { t: 4000, text: '<b>3</b>Tyrant on the Dragon: the thread falls back. One word says why.' }, { t: 6800, text: '<b>4</b>Shinobi has menace: with Shaman alone it says “1 of 2”.' }, { t: 8700, text: '<b>5</b>Hellkite makes two. Now 8 gets through.' }]);
    }
    if (scene === 'blk2') {
      const T1 = 6000, T3 = 6800, OK = 9200;
      step('viper', 'L-viper', [], 'lane'); step('hellkite', 'L-hellkite', [], 'lane'); step('shaman', 'L-shaman', [[1200, 'home']], 'lane'); step('mystic', 'L-shaman', [[2900, 'lift'], [3750, 'lane']]);
      keep('viper', 0); keep('hellkite', 0); keep('shaman', 0, 1300); keep('mystic', 3900);
      tick('L-viper', 'celebrant'); tick('L-hellkite', 'shinobi'); tick('L-shaman', 'shinobi', { off: 1150 }); tick('L-shaman', 'shinobi', { at: 4050 });
      thOf('celebrant').style.opacity = 0; thOf('shinobi').style.opacity = 0; word('L-shaman', '1 of 2', 1500, 3700, -30, 'gd');
      // the Dragons step in one per tap; the Spirits part into those blocked and those that get by
      const from = h.end('dragon'), to = h.end('L-dragon');
      [T1, T3].forEach((t) => { const g = h.card('dragon').cloneNode(true); g.removeAttribute('data-k'); g.querySelector('.pl').remove(); g.style.cssText += ';position:absolute;left:' + from.x + 'px;top:' + from.y + 'px'; over.appendChild(g); const m = 'transform:translate(' + (to.cx - from.cx) + 'px,' + (to.cy - from.cy) + 'px)'; h.keys(g, [{ t: t - 1, s: 'opacity:0;transform:translate(0px,0px)' }, { t, s: 'opacity:1;transform:translate(0px,0px)' }, { t: t + 320, s: 'opacity:1;' + m }, { t: t + 360, s: 'opacity:0;' + m }], EASE); });
      h.keys(h.card('L-dragon'), [{ t: T1 + 310, s: 'opacity:0' }, { t: T1 + 330, s: 'opacity:1' }]); words(h.card('L-dragon').querySelector('.pl'), [[0, '×1'], [T3 + 320, '×2']]); tick('L-dragon', 'spirit', { at: T1 + 350 });
      words(h.card('dragon').querySelector('.pl'), [[0, '×3'], [T1, '×2'], [T3, '×1']]); spans(h.card('dragon'), [[5200, 7800]], 'transform:none;box-shadow:0 0 0 0 transparent', 'transform:translateY(-4px);box-shadow:0 0 0 1px var(--g)');
      const d = h.delta('spirit2', 'spirit'); h.keys(h.card('spirit2'), [{ t: T1, s: 'opacity:0;transform:translate(' + d.dx + 'px,0px)' }, { t: T1 + 20, s: 'opacity:1;transform:translate(' + d.dx + 'px,0px)' }, { t: T1 + 340, s: 'opacity:1;transform:none' }], EASE);
      words(h.card('spirit').querySelector('.pl'), [[0, '×4'], [T1 + 100, '×1'], [T3 + 100, '×2']]); words(h.card('spirit2').querySelector('.pl'), [[0, '×3'], [T3 + 100, '×2']]);
      gone('spirit', T1); h.show(thOf('spirit2'), T1 + 300); words(thOf('spirit2').querySelector('span'), [[0, '3'], [T3 + 100, '2']]);
      dim('goldspanA', [[2900, 3700]]); dim('spirit', [[2900, 3700]]);
      hits([[0, 8], [1300, 13], [4000, 8], [T1 + 300, 7], [T3 + 300, 6]]);
      words($('.lv-s1'), [[0, '8 gets through'], [1300, '13 gets through'], [4000, '8 gets through'], [T1 + 300, '7 gets through'], [T3 + 300, '6 gets through'], [OK + 100, 'Your blocks are set']]);
      words($('.lv-s2'), [[0, 'Life 34 → 26'], [1300, 'Shinobi has menace: one more blocker'], [4000, 'Life 34 → 26'], [T1 + 300, 'Life 34 → 27'], [T3 + 300, 'Life 34 → 28'], [OK + 100, '6 gets through: life 34 → 28']]);
      go([[0, 'Block with 3', 1], [1300, 'One more', 0], [4000, 'Block with 3', 1], [T1 + 300, 'Block with 4', 1], [T3 + 300, 'Block with 5', 1], [OK + 100, 'Set', 0]]);
      h.finger([...h.tap(1150, 'L-shaman'), ...h.tap(2900, 'mystic'), ...h.tap(3700, 'shinobi'), ...h.tap(5200, 'dragon'), ...h.tap(T1, 'spirit'), ...h.tap(T3, 'spirit'), ...h.tap(OK, '.lv-go')]);
      h.say([{ t: 0, text: '<b>1</b>Taps only. A tap on your card in the lane sends it home: Shaman goes.' }, { t: 2600, text: '<b>2</b>Tap Elvish Mystic, then Shinobi: two blockers again.' }, { t: 4900, text: '<b>3</b>Tap the Dragons, then the Spirits twice. Two are blocked, two get by.' }, { t: 8400, text: '<b>4</b>6 still gets through: the Dragon’s 4 and two Spirits. Confirm.' }]);
    }
    if (scene === 'ask') {
      all('.sml').forEach((c) => { c.style.opacity = .5; });
      ['goldspanA', 'strix'].forEach((k) => tick(k, 'atarka', { pad: 17 })); tick('b3', 'tyrant', { pad: 17 }); ['a6', 'a8'].forEach((k) => tick(k, 'goblin2'));
      words(h.card('goldspanA').querySelector('.lv-d'), [[0, '4 <small>†</small>'], [3000, '5 <small>†</small>'], [5900, '4 <small>†</small>']]);
      words($('[data-on="ana"] em'), [[0, '1'], [3000, '0'], [5900, '1']]); words($('[data-g="ana"] .lv-l em'), [[0, '18'], [3000, '17'], [5900, '18']]);
      spans(h.card('goldspanA'), [[2950, 3500]], 'box-shadow:0 0 0 0 transparent', 'box-shadow:0 0 0 1px var(--g)');
      h.finger([...h.tap(3000, 'goldspanA'), ...h.tap(5900, '[data-on="ana"]'), ...h.tap(8900, '.lv-go')]);
      go([[0, 'Deal damage', 1], [9000, 'Dealt', 0]]);
      h.say([{ t: 0, text: '<b>1</b>Only what is yours to choose is asked, on the cards, already filled in.' }, { t: 2700, text: '<b>2</b>Tap Goldspan: one more for it. It comes off what goes on to Ana.' }, { t: 5500, text: '<b>3</b>Tap “on to Ana”: it goes back. No minus buttons, no sheet.' }, { t: 8400, text: '<b>4</b>One button per damage beat. First strike came before: Scout is gone, you have 36.' }]);
    }
    if (scene === 'dmg') {
      links({ off: 500 }); const T2 = 3900, C = 11000, H = (from, to, n, x) => ({ from, to, n, ...x });
      h.spark([H('knight', 'b5', 2, { lethal: true }), H('knight', 'me', 2, { heal: true })], { t0: 900, step: 500, hold: 1500 });
      const two = [H('atarka', 'goldspanA', 4, { lethal: true }), H('atarka', 'strix', 1, { lethal: true }), H('tyrant', 'b3', 1, { lethal: true }), H('goblin2', 'a6', 1, { lethal: true }), H('goblin2', 'a8', 1, { lethal: true })];
      const back = [H('goldspanA', 'atarka', 4), H('strix', 'atarka', 1, { lethal: true }), H('b3', 'tyrant', 4), H('a6', 'goblin2', 1), H('a8', 'goblin2', 1, { lethal: true })];
      const thru = [['atarka', 1], ['lathliss', 6], ['hellkite', 6], ['goblin5', 5], ['tyrant', 5]].map(([k, n]) => H(k, '.lv-x[data-x="' + k + '"]', n));
      h.spark(two, { t0: T2, step: 110, hold: 1500 }); h.spark(back, { t0: T2 + 1700, step: 110, hold: 1500 }); h.spark(thru, { t0: T2 + 3400, step: 110, hold: 2000 });
      const last = h.spark([H('[data-g="ana"] .lv-l em', 'p:ana', 18), H('[data-g="beto"] .lv-l em', 'p:beto', 5)], { t0: T2 + 4600, step: 250, hold: 1300 });
      h.swap(h.lifeOf('me'), '36', 1950); h.swap(h.lifeOf('ana'), '13', last); h.swap(h.lifeOf('beto'), '35', last);
      // the first beat: only the two that strike first stay in the light
      all('.lv-c').forEach((c) => { if (!c.querySelector('[data-k="knight"]')) h.keys(c, [{ t: 0, s: 'opacity:1' }, { t: 500, s: 'opacity:.32' }, { t: 3300, s: 'opacity:.32' }, { t: 3700, s: 'opacity:1' }]); });
      const m = hinge(C, -1, 800);
      const die = (k, t) => h.keys(h.card(k), [{ t, s: 'opacity:1;filter:grayscale(0)' }, { t: t + 400, s: 'opacity:.42;filter:grayscale(1)' }, { t: C - 500, s: 'opacity:.42;filter:grayscale(1)' }, { t: C, s: 'opacity:0;filter:grayscale(1)' }]);
      die('b5', 1500); ['goldspanA', 'strix', 'b3', 'a6', 'a8', 'atarka', 'goblin2'].forEach((k) => die(k, T2 + 3100));
      [['lathliss'], ['hellkite'], ['tyrant'], ['knight'], ['goblin5']].forEach(([k]) => { const d = h.delta(k, 'h-' + k), x = 'transform:translate(' + d.dx + 'px,' + (d.dy - m.dn) + 'px) '; h.keys(h.card(k), [{ t: C, s: 'opacity:1;transform:none' }, { t: C + 650, s: 'opacity:1;' + x + 'rotate(90deg) scale(.72)' }, { t: C + 750, s: 'opacity:0;' + x + 'rotate(90deg) scale(.72)' }], EASE); h.keys(h.card('h-' + k), [{ t: C + 640, s: 'opacity:0' }, { t: C + 680, s: 'opacity:1' }]); if (k !== 'goblin5') keep('h-' + k, 0, C - 300); });
      keep('h-atarka', 0, C - 300);
      all('.lgb .gone').forEach((e) => h.keys(e, [{ t: C - 300, s: 'opacity:.55' }, { t: C, s: 'opacity:0' }]));
      h.keys($('.tl .lv-lk'), [{ t: C, s: 'opacity:1' }, { t: C + 600, s: 'opacity:0' }]);
      words($('.d1'), [[0, 'First strike'], [T2 - 200, 'Everyone else'], [C - 700, 'Combat is over']]); words($('.d2'), [[0, 'Knight of Dawn hits first; you gain 2'], [T2 - 190, 'Strix has deathtouch: 1 kills Atarka'], [T2 + 3500, 'Ana takes 18 · Beto takes 5'], [C - 690, 'You lost Atarka and 2 Goblins']]);
      h.say([{ t: 0, text: '<b>1</b>First strike: only the Knight and Scout stay lit. Scout dies, you gain 2.' }, { t: T2 - 200, text: '<b>2</b>Then the rest: short arrows between those that face each other.' }, { t: T2 + 3300, text: '<b>3</b>What gets through adds up and goes out once: 18 to Ana, 5 to Beto.' }, { t: C - 600, text: '<b>4</b>The fallen leave; the rest go home tapped, the 5 Goblins as their own pile.' }]);
    }
    if (scene === 'lock') {
      const O = 4300, m = hinge(O, 1, 700), S = 'L-atarka', a = h.end('dragon'), v = h.end('viper'), sh = -m.dn, d = h.delta('atarka', S), sc = h.end(S).w / h.end('atarka').w;
      h.keys(h.card('dragon'), [{ t: 1000, s: 'transform:none' }, { t: 1800, s: 'transform:translate(58px,3px)' }], EASE);
      all('.my .rw:nth-child(n+3)').forEach((r) => h.keys(r, [{ t: O, s: 'opacity:1' }, { t: O + 500, s: 'opacity:.45' }]));
      h.keys(h.card('viper'), [{ t: 6500, s: 'transform:none' }, { t: 7200, s: 'transform:translate(-62px,8px)' }, { t: 7350, s: 'transform:translate(-62px,8px)' }, { t: 7650, s: 'transform:none' }], EASE);
      const w = word('viper', 'Locked in combat', 7400, 9200, 1, 'gd');
      keep('atarka', 10060); h.keys(h.card('atarka'), [{ t: 10000, s: 'transform:none' }, { t: 10800, s: 'transform:translate(' + d.dx + 'px,' + d.dy + 'px) scale(' + sc + ')' }], EASE);
      words($('[data-g="ana"] em'), [[0, ''], [10800, '6']]); h.keys($('.lv-s'), [{ t: O, s: 'opacity:0' }, { t: O + 500, s: 'opacity:1' }]);
      h.keys($('.tl .lv-lk'), [{ t: O, s: 'opacity:0;transform:scale(1)' }, { t: O + 400, s: 'opacity:1;transform:scale(1)' }, { t: 7300, s: 'opacity:1;transform:scale(1)' }, { t: 7500, s: 'opacity:1;transform:scale(1.6)' }, { t: 7900, s: 'opacity:1;transform:scale(1)' }]);
      words($('.k1'), [[0, 'Your turn 7 · Main 1'], [O + 100, 'Your turn 7 · Attackers']]); h.keys($('.lv-b0'), [{ t: O, s: 'opacity:1' }, { t: O + 200, s: 'opacity:0' }]);
      go([[0, 'Attack', 0], [10800, 'Attack with 1', 1]]);
      h.finger([{ t: 750, at: { x: a.cx, y: a.cy + sh } }, { t: 1000, at: { x: a.cx, y: a.cy + sh }, down: true }, { t: 1800, at: { x: a.cx + 58, y: a.cy + sh + 3 }, down: true }, { t: 1950, at: { x: a.cx + 58, y: a.cy + sh + 3 } }, ...h.tap(O - 100, '.lv-b0 .go'),
        { t: 6250, at: 'viper' }, { t: 6500, at: 'viper', down: true }, { t: 7200, at: { x: v.cx - 62, y: v.cy + 8 }, down: true }, { t: 7350, at: { x: v.cx - 62, y: v.cy + 8 } }, { t: 9750, at: 'atarka' }, { t: 10000, at: 'atarka', down: true }, { t: 10800, at: S, down: true }, { t: 10950, at: S }]);
      h.say([{ t: 0, text: '<b>1</b>Main phase: the line is closed, the board is free. A drag moves a card.' }, { t: 3600, text: '<b>2</b>Combat: the line opens, a padlock appears. Only players in this combat are locked.' }, { t: 6000, text: '<b>3</b>Now a drag to the side moves nothing: the card goes back.' }, { t: 9400, text: '<b>4</b>A drag up means one thing: attack. Caro, if not attacked, stays free.' }]);
    }
    if (scene === 'small' || scene === 'padL') { links(); h.say([{ t: 0, text: scene === 'small' ? 'Smallest phone: your hand folds to its tab on purpose (tap to open it).' : 'Landscape: the same blocks, with your lands and artifacts in one row.' }]); }
    if (scene === 'padP') { $('[data-g="beto"] .lv-l b').style.color = 'var(--g)'; h.say([{ t: 0, text: 'On a tablet the lane has room for larger cards. Beto’s name is lit: the next tap goes at him.' }]); }
    if (scene === 'cast') { links(); h.say([{ t: 0, text: 'You may act: blockers stand in the lane; stack, Pass and hand keep their room.' }]); }
    if (scene === 'four-gabo') h.say([{ t: 0, text: '<b>Gabo</b>Your attack stands in the lane. Ana is choosing; Beto is next.' }]);
    if (scene === 'four-ana') { links(); h.say([{ t: 0, text: '<b>Ana</b>Her blockers stand under what they block. Only she sees them until she confirms.' }]); }
    if (scene === 'four-beto') { links({ plan: true }); h.say([{ t: 0, text: '<b>Beto</b>He may plan while Ana blocks: dashed, and the numbers follow his plan.' }]); }
    if (scene === 'four-caro') h.say([{ t: 0, text: '<b>Caro</b>Not in this combat: a slim lane, no padlock; she may still move her cards.' }]);
  },
};

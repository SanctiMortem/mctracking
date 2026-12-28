/**
 * Direction D, the owner's pick: A's lane (the gold line opens, blockers step in under their attacker) with C's way of
 * choosing attackers (each opponent has a place in the lane, and creatures are sent AT A PERSON). On a phone held on its
 * side the same lane makes a quarter turn: what was the top edge (theirs) is the right edge, the bottom (yours) the left.
 */
import { cd, CAST, SEATS } from './kit.mjs';

const LOCK = '<svg viewBox="0 0 10 12" width="8" height="10"><path d="M2.500 5V3.500a2.500 2.500 0 0 1 5 0V5M1.500 5h7v6h-7z" fill="none" stroke="currentColor" stroke-width="1.300" stroke-linejoin="round"/></svg>';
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

/** A planeswalker as its own small place beside its player (not in the fixed cast: Caro is given one to show where it stands). */
const walker = (w) => `<i data-k="pw" class="cd dr lv-pw" style="width:${w}px;height:${Math.round(w * 1.4)}px"><svg viewBox="0 0 40 56" width="${w}" height="${Math.round(w * 1.4)}"><circle cx="20" cy="15" r="6" fill="#efe6ff"/><path d="M8 38c1-10 5-15 12-15s11 5 12 15z" fill="#efe6ff"/></svg><b>4</b></i>`;

/**
 * The lane. groups: [{ to, name, n, al, w, cls, aw, bw, gap, pw, cols: [{ a, b, th, top, cls }] }]: a person's place: al the words under
 * the name ("+ All here"), a an attacker, b its blockers, th the damage that would get through, pw a planeswalker's place beside
 * it (its card width). dir 'up': the defender is above (you attack); 'down': the attackers face you. side: the lane stands upright, that wide.
 */
const lane = (groups, { h = 96, dir = 'up', cls = '', side = 0 } = {}) => `<div class="lv ${dir} ${cls}" style="${side ? `width:${side}px;height:100%` : `height:${h}px`}"><div class="lv-gl"></div>${groups.map((g) => {
  const place = `<div class="lv-g ${g.cls ?? ''}" data-g="${g.to}"${g.w && !side ? ` style="width:${g.w}px"` : ''}><i class="lv-gw"></i><s class="lv-t"></s><div class="lv-l"><b>${g.name}</b><em>${g.n ?? ''}</em></div>${g.al == null ? '' : `<div class="lv-al">${g.al}</div>`}<div class="lv-r" style="gap:${g.gap ?? 6}px">${g.cols.map((c) => {
    const A = `<div class="lv-a">${cd(c.a, c.aw ?? g.aw)}${c.th ? `<u class="lv-th"><span>${c.th}</span></u>` : ''}</div>`;
    const B = c.b ? `<div class="lv-b">${c.b.map((b) => cd(b, c.bw ?? g.bw)).join('')}</div>` : '';
    return `<div class="lv-c ${c.cls ?? ''}">${c.top ?? ''}${dir === 'up' ? B + A : A + B}</div>`;
  }).join('')}</div><s class="lv-u"></s></div>`;
  return g.pw ? `<div class="lv-2">${place}<div class="lv-g lv-wk" data-g="pw"><i class="lv-gw"></i><s class="lv-t"></s><div class="lv-al">${g.pwAl ?? '+'}</div>${walker(g.pw)}<s class="lv-u"></s></div></div>` : place;
}).join('')}<i class="lv-h">${LOCK}</i></div>`;

const STEP = '<div class="lv-st"><i data-b="less">−</i><b>1</b><i data-b="more">+</i><i data-b="all">All</i></div>';
const strip = (title, sub, right = '') => `<div class="lv-s"><div class="lv-sw"><b class="lv-s1">${title}</b><span class="lv-s2">${sub}</span></div>${right}</div>`;
const btns = (no, go, on = true) => `<span class="bt w2 gh">${no}</span><span class="bt go ${on ? 'gold' : 'dim'} lv-go"><span class="lv-gt">${go}</span></span>`;
const one = (go, on = true) => `<span class="bt go ${on ? 'gold' : 'dim'} lv-go"><span class="lv-gt">${go}</span></span>`;
/** On its side the words stand above the buttons, in the right column. */
const col = (title, sub, buttons, right = '') => `<div class="lv-cw">${strip(title, sub, right)}</div>${buttons}`;

const ATK = ['atarka', 'lathliss', 'hellkite', 'tyrant', 'knight'], ANA = ['shinobi', 'goldspanA', 'celebrant', 'spirit', 'a7', 'a10'];
const L = (k, more) => P(k, { id: `L-${k}`, cls: 'slot', ...more });
const gob = (n, id = 'goblin') => ({ k: 'goblin', id, n });

/** Choosing attackers, combat 1. live: the places are empty slots that mount fills. w: the width of each person's place. */
const choose = ({ aw = 36, gap = 4, live = false, al = '+ All here', pw = 28, pwAl, w = [], n = [25, 8] } = {}) => {
  const A = (k, m) => ({ a: live ? L(k, m) : P(k, m) });
  return [
    { to: 'ana', name: 'Ana', n: n[0], al, aw, gap, w: w[0], cols: [...['atarka', 'lathliss', 'hellkite'].map((k) => A(k)), A('goblin', { n: 7 })] },
    { to: 'beto', name: 'Beto', n: n[1], al, aw, gap, w: w[1], cols: ['tyrant', 'knight'].map((k) => A(k)) },
    { to: 'caro', name: 'Caro', n: '', al, aw, gap, w: w[2], pw, pwAl, cols: [] }];
};
/** Everything goes: twelve cards in the lane (the Goblins are split between two people). */
const all12 = () => [
  { to: 'ana', name: 'Ana', n: 29, al: '2 more ›', w: 126, aw: 36, gap: 3, cls: 'slide', cols: [{ a: P('atarka') }, { a: P('lathliss') }, { a: gob(7) }, { a: P('hellkite') }, { a: P('goldspan') }] },
  { to: 'beto', name: 'Beto', n: 11, al: '2 more ›', w: 90, aw: 36, gap: 3, cls: 'slide', cols: ['tyrant', 'knight', 'viper', 'shaman'].map((k) => ({ a: P(k) })) },
  { to: 'caro', name: 'Caro', n: 18, al: '1 more ›', w: 88, aw: 36, gap: 3, cls: 'slide', pw: 28, pwAl: '', cols: [{ a: P('dragon', { n: 3 }) }, { a: gob(3, 'goblin3') }, { a: P('mystic') }] }];
/**
 * Combat 2 as Gabo sees it: what comes at him large, what goes at Beto small. live: the blockers' places are empty slots that mount
 * fills; otherwise the blocks are made. split: the Spirits stand as two piles, the blocked ones and those that get by.
 */
const combat2 = ({ aw = 40, bw = 30, sw = 22, gap = 7, n = 6, live = false, split = true } = {}) => {
  const B = (k, m) => (live ? L(k, m) : P(k, m));
  return [
    { to: 'me', name: 'At you', n, aw, bw, cls: 'near', gap, cols: [
      { a: P('shinobi'), th: live && 5, b: [B(live ? 'shaman' : 'mystic'), B('hellkite')] }, { a: P('goldspanA'), th: 4 }, { a: P('celebrant'), th: live && 4, b: [B('viper')] },
      { a: P('spirit', { n: live ? 4 : 2 }), th: live && 4, ...(live ? {} : { b: [{ k: 'dragon', id: 'L-dragon', n: 2 }] }) }, ...(split ? [{ a: P('spirit', { id: 'spirit2', n: 2 }), th: 2 }] : [])] },
    { to: 'beto', name: 'Beto', n: 6, aw: sw, cls: 'far', gap: 4, cols: [{ a: P('a7') }, { a: P('a10') }] }];
};
/** Where an unblocked attacker's damage leaves the lane, right in front of it. */
const X = (k, c = '') => `<i class="lv-x ${c}" data-x="${k}"></i>`;
/** Combat 1 after blocks: the blockers stand in the lane, facing the attacker they block; dv: how its damage is divided. */
const ranks1 = (aw = 36, bw = 24) => {
  const dv = (n) => ({ html: `<u class="lv-d">${n}<small>†</small></u>` });
  return [
    { to: 'ana', name: 'Ana', n: 18, aw, bw, gap: 6, cols: [
      { a: P('atarka'), b: [P('goldspanA', dv(4)), P('strix', dv(1))], top: X('atarka', 'over') }, { a: P('lathliss'), top: X('lathliss') }, { a: P('hellkite'), top: X('hellkite') }, { a: gob(5, 'goblin5'), top: X('goblin5') }, { a: gob(2, 'goblin2'), b: [P('a6'), P('a8')] }] },
    { to: 'beto', name: 'Beto', n: 5, aw, bw, gap: 6, cols: [{ a: P('tyrant'), b: [{ k: 'b3', ...dv(1) }], top: X('tyrant', 'over') }, { a: P('knight'), b: ['b5'] }] }];
};

/** The lane's height on the 375 phone, the same from the attack to the damage, so no card jumps; its width on its side. */
const H = 150, W = 180;
const ME = { viewer: 'gabo', large: 'ana', noSplit: true, opp: 174, mw: 30 };
const SIDE = { ...ME, size: 'land', small: ['beto', 'caro'], opp: undefined, cw: 30, mw: 28 };
const mineAtk = rowsOf('gabo', { gone: ATK, left: { goblin: 3 } });
const anaAtk = rowsOf('ana', { gone: ANA, one: true, up: true });
const anaHome = rowsOf('ana', { one: true, up: true });
const mineBlk = rowsOf('gabo', { gone: ['hellkite', 'mystic', 'viper'], left: { dragon: 1 } });
const DMG = { turn: 'gabo', label: 'Your turn 7 · Damage', mineRows: rowsOf('gabo', { hid: ATK, left: { goblin: 3 }, tap: { goblin: 5 } }), largeRows: rowsOf('ana', { gone: ['goldspanA', 'strix', 'a6', 'a8'], one: true, up: true }), smallCards: { beto: ['b1', 'b2', 'b4'] }, loop: 15500 };
const Q = ['Who attacks, and whom?', 'Tap to lift, then tap a person'];

export default {
  id: 'blend', name: 'The line opens, sent at a person',
  idea: 'The gold line between the boards opens, and each opponent has a place in it with their name. Lift your creatures with taps and send them together at a person; to block, your creature steps in under the attacker. Turn the phone on its side and the same lane stands upright between the two boards.',
  notes: {
    cost: 'large: the lane, the places, the lock and the turned layout are new; the questions to the engine stay the same.',
    needs: 'For each creature, whom it may attack or block and the short reason why not, while you choose (it already knows). A “gets through” number that follows your unconfirmed blocks. Damage: all the divisions of one damage beat asked together (engine change). On its side: the table must draw a board’s rows as columns, for your eyes only.',
    risk: 'Three opponents and a planeswalker only just fit across an upright phone, so past four attackers at one person that place slides sideways and you do not see them all at once. With more than one opponent a creature costs two touches (lift, person) unless you lift several together. On its side cards are smaller than upright and there are more of them to a column.',
    lock: [
      'When the board is locked: the attacker’s, from choosing attackers; each attacked player’s, from the attack. Both until combat ends. If nobody attacks, nothing locks.',
      'Who is never locked: anyone not in this combat, a player not attacked or knocked out. They may still move their own cards.',
      'What still works: moving and zooming the view, and holding a card to read it, always. Once a choice is confirmed and you may act: mana, instants and abilities, as on any other step.',
      'How you know: a small padlock on the handle of the open gold line. It goes when the line closes.',
      'When it is free: your main phases and the other players’ turns, except a combat you are in.',
      'Other times: also locked while a question asks you to pick cards on the board, so a tap that slips never moves a card. Something on the stack does not lock it.',
    ],
    drag: 'Choosing attackers: onto a person = send this creature there, and everything lifted goes with it. Choosing blockers: a thread to an attacker = block. Rest of combat: nothing, the card springs back. Outside combat: move the card. On empty table, always: move the view.',
    taps: 'A tap lifts, a second tap puts it down; a tap on a person’s place sends everything lifted. With one opponent the first tap sends. A pile lifts one per tap, with −, + and All. “+ All here” sends whoever is left. A tap on a creature in the lane brings it home. Blocking: tap your creature, then the attacker.',
    watch: 'The same lane, slimmer, every person’s place equal, no question and no padlock. Blockers step in when a defender confirms.',
    full: 'The lane is 150 points high and keeps that height from the attack to the damage. Other boards fold lands and artifacts into one low row; your rows and hand stay. More attackers than fit: that person’s place slides sideways, cards never shrink. One opponent and up to three creatures that can attack: one slim row of 74 points, attacker and blocker side by side.',
    side: 'The lane stands upright, 180 points wide of the 662 between the side columns; each board keeps 240. The rows turn into columns, creatures nearest the lane (always on its side, not only in combat, so nothing jumps). What gives way is the empty felt and the other boards’ lands and artifacts (one low column). The words move above the buttons on the right. More than seven attackers: a person’s place slides up and down.',
  },
  css: `
.o-blend .cd .pt{width:auto;margin:0;border-radius:3px 0 2px 0}
.o-blend .cd.dr{overflow:visible}.o-blend .cd.dr svg{border-radius:2px}
.o-blend .cd.gone{background:none!important;border:1px dashed var(--bd2);opacity:.55}.o-blend .cd.gone>*{display:none}
.o-blend .cd.slot,.o-blend .cd.hid{opacity:0}
.o-blend .op{overflow:visible}
.o-blend .lgb{justify-content:flex-end;bottom:9px}
.o-blend .lgb .rw:first-child{zoom:.52;opacity:.75}
.o-blend .one .my .rw:last-child{zoom:.62}
.o-blend .sm .cd .pt{right:auto;left:0;border-radius:0 3px 0 2px}
.o-blend .sm{min-height:0!important;padding:3px 6px 5px!important;height:auto!important}
.o-blend .sm .la{display:none}.o-blend .sm .sc{flex-wrap:nowrap;gap:0;margin-top:2px;overflow:hidden}
.o-blend .sm .cd.tn{margin-right:-11px;box-shadow:-1px 0 0 var(--sf)}
.o-blend .quiet .my .rw:nth-child(n+3){opacity:.45}
.o-blend .lv{position:relative;display:flex;justify-content:center;gap:12px;padding:0 6px}.o-blend .lv.tight{gap:9px}
.o-blend .lv-gl{position:absolute;inset:0;background:radial-gradient(ellipse 62% 60% at 50% 50%,color-mix(in srgb,var(--g) 13%,transparent),transparent)}
.o-blend .lv-2{display:flex;gap:9px}
.o-blend .lv-g{position:relative;min-width:46px;display:flex;flex-direction:column;flex:none}
.o-blend .lv-gw{position:absolute;inset:0;background:radial-gradient(ellipse 52% 52% at 50% 50%,color-mix(in srgb,var(--g) 22%,transparent),transparent);opacity:0}
.o-blend .lv-t,.o-blend .lv-u{position:absolute;left:0;right:0;height:1px;background:linear-gradient(90deg,transparent,var(--g) 14%,var(--g) 86%,transparent);opacity:.6}
.o-blend .lv-t{top:0}.o-blend .lv-u{bottom:0}
.o-blend .lv-h{position:absolute;left:50%;bottom:-8px;width:30px;height:16px;margin-left:-15px;border-radius:8px;background:var(--bg2);border:1px solid var(--g);color:var(--g);display:flex;align-items:center;justify-content:center;z-index:5}.o-blend .lv-h svg{display:block}
.o-blend .lv-l{position:relative;height:22px;flex:none;display:flex;gap:5px;justify-content:center;align-items:center;white-space:nowrap;color:var(--t2)}
.o-blend .lv-l b{font:600 12px/22px WS}.o-blend .lv-l em{font:400 16px/22px NS;color:var(--tx);text-align:center}.o-blend .lv-l em:empty{display:none}
.o-blend .lv-al{position:relative;height:16px;flex:none;text-align:center;font:600 11px/16px WS;color:var(--g);white-space:nowrap}
.o-blend .slide .lv-al{color:var(--t2);font-weight:400}
.o-blend .slide .lv-r{justify-content:flex-start!important;overflow:hidden;-webkit-mask:linear-gradient(90deg,#000 90%,transparent);mask:linear-gradient(90deg,#000 90%,transparent)}.o-blend .slide .lv-c{flex:none}.o-blend .slide .lv-c .pl{right:0}
.o-blend .lv-wk{align-items:center;min-width:32px}.o-blend .lv-wk .lv-al{margin-top:22px;min-height:16px}
.o-blend .lv-pw{background:linear-gradient(160deg,#7c62b8,#241a3c);margin-top:auto;margin-bottom:11px}.o-blend .lv-pw b{position:absolute;left:50%;right:auto;bottom:-5px;transform:translateX(-50%);width:18px;padding:0;background:var(--bg);border:1px solid var(--bd2);border-radius:3px 3px 8px 8px;font:400 11px/13px NS;color:var(--tx);text-align:center}
.o-blend .near .lv-l b{color:var(--g)}
.o-blend .far .lv-t,.o-blend .far .lv-u{opacity:.28}.o-blend .far .lv-r{opacity:.6}
.o-blend .cd.tp .pl{transform:rotate(-90deg)}
.o-blend .lv-r{flex:1;min-height:0;display:flex;justify-content:center;align-items:flex-start;padding-top:2px}
.o-blend .up .lv-r{align-items:flex-end;padding-bottom:9px}
.o-blend .lv-c{position:relative;display:flex;flex-direction:column;align-items:center}
.o-blend .lv-a{position:relative}.o-blend .lv-b{position:relative;display:flex;gap:2px;z-index:1}
.o-blend .up .lv-b{margin-bottom:32px}.o-blend .down .lv-b{margin-top:8px}
.o-blend .lv-b .cd.art{overflow:visible}
.o-blend .lv-x{display:block;width:16px;height:6px;margin-bottom:48px}.o-blend .lv-x.over{position:absolute;margin:0;top:-9px;left:50%;margin-left:-8px}.o-blend .lv-x[data-x=tyrant]{margin-left:12px}
.o-blend .lv-a .cd .pt{font:400 11px/14px NS;padding:0 3px}
.o-blend .lv-a .cd .pl{font-size:10.5px;line-height:15px}
.o-blend .lv-th{position:absolute;left:50%;width:34px;margin-left:-17px;top:calc(100% + 7px);height:42px;border-radius:3px;background:linear-gradient(color-mix(in srgb,var(--t2) 15%,transparent),transparent);text-align:center;text-decoration:none;font:400 18px/36px NS;color:color-mix(in srgb,var(--r) 55%,var(--tx))}
.o-blend .lv-d{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);min-width:20px;height:18px;padding:0 3px;border-radius:9px;background:var(--bg);border:1px solid var(--g);font:400 12.5px/16px NS;color:var(--tx);text-align:center;white-space:nowrap;text-decoration:none;opacity:0;z-index:3}.o-blend .lv-d small{font-size:10px;color:var(--r);margin-left:1px}
.o-blend .lv-n{position:absolute;left:50%;top:50%;margin:-11px 0 0 -11px;width:22px;height:22px;border-radius:11px;background:var(--bg);border:1px solid var(--g);color:var(--tx);font:400 14px/20px NS;text-align:center;text-decoration:none;opacity:0;z-index:3}
.o-blend .lv-s{position:relative;height:50px;padding:0 6px 0 12px;display:flex;align-items:center;gap:6px}
.o-blend .lv-sw{flex:1;min-width:0}
.o-blend .lv-s1{display:block;font:400 16px/21px NS;color:var(--tx);white-space:nowrap}.o-blend .lv-s2{display:block;font:400 12px/16px WS;color:var(--t2);white-space:nowrap}
.o-blend .lv-st{display:flex;align-items:center;flex:none;opacity:0}.o-blend .lv-st i{width:44px;height:44px;text-align:center;font:400 21px/43px WS;color:var(--t2)}.o-blend .lv-st i[data-b=all]{font:600 13px/44px WS;color:var(--g)}.o-blend .lv-st b{width:22px;text-align:center;font:400 20px/44px NS;color:var(--tx)}
.o-blend .lv-go{position:relative}.o-blend .lv-gt{display:block;width:100%}
.o-blend .lv-w{position:absolute;transform:translate(-50%,0);font:400 13px/16px NS;white-space:nowrap;text-align:center;color:var(--tx);text-shadow:0 0 4px var(--bg),0 0 4px var(--bg),0 0 2px var(--bg)}
.o-blend .lv-w.gd{color:var(--g)}
.o-blend .lv-bk{position:absolute;transform:translate(-50%,-50%);text-align:center;font:400 10.5px/13px WS;color:var(--mu)}.o-blend .lv-bk svg{display:block;margin:0 auto 1px}
.o-blend .lv-kp{position:absolute;border:1px dashed var(--bd2);border-radius:2px;opacity:.55}
.o-blend .th-u{fill:none;stroke:var(--bg);stroke-width:3.5;stroke-opacity:.6;stroke-linecap:round}
.o-blend .th-p{fill:none;stroke:var(--g);stroke-width:1.15;stroke-linecap:round}
.o-blend .th-k{fill:var(--bg);stroke:var(--g);stroke-width:1.15}
.o-blend .lv-z{position:absolute;left:0;right:0;height:2px;background:var(--g);z-index:3}.o-blend .lv-z i{position:absolute;left:50%;top:-8px;margin-left:-22px;width:44px;height:18px;border-radius:9px;background:var(--g)}
.o-blend .lv-z i:after{content:"";position:absolute;left:14px;right:14px;top:6px;height:6px;border:solid var(--bg);border-width:2px 0}
.o-blend.s-lone .ch[data-c=beto],.o-blend.s-lone .ch[data-c=caro]{display:none}
.o-blend .slim .lv-g{width:100%;flex-direction:row;align-items:center}.o-blend .slim .lv-l{position:absolute;left:22px;top:0;bottom:0;height:auto}.o-blend .slim .lv-l b{font-size:13px}.o-blend .slim .lv-l em{font-size:21px}
.o-blend .w320 .lv{padding:0 4px;gap:6px}.o-blend .w320 .lv-2{gap:5px}.o-blend .w320 .lv-al{font-size:10px}.o-blend .w320 .lv-g{min-width:38px}
.o-blend .w320 .lv-s1{font-size:14.5px}.o-blend .w320 .lv-s2{font-size:11.5px}.o-blend .w320 .lv-s{height:44px}
.o-blend .w320 .lgb .rw:first-child{display:none}.o-blend .w320 .sm{padding:2px 6px 3px!important}.o-blend .w320 .sdb{gap:4px}.o-blend .w320 .sm .sc{zoom:.62;margin-top:1px}.o-blend .w320 .sm .cd.tn{margin-right:3px!important}.o-blend .w320 .sm .pt{display:none}
.o-blend .w320 .my{padding:8px 0 4px;gap:6px}.o-blend .w320 .hnd{height:24px}.o-blend .w320 .hnd .cb0,.o-blend .w320 .hnd .hf0{display:none}
.o-blend.s-padL .sdb{width:190px}.o-blend.s-padL .lgb{right:200px}
.o-blend.s-padL .sm .cd.tn{margin-right:-5px;height:38px!important}.o-blend.s-padL .sdb{gap:4px}
.o-blend.s-padL .lv{gap:34px}.o-blend.s-padL .lv-2{gap:20px}.o-blend.s-padL .lv-g{min-width:100px}.o-blend.s-padL .lv-wk{min-width:60px}
.o-blend.s-padL .lv-l{height:27px}.o-blend.s-padL .lv-l b{font-size:15px}.o-blend.s-padL .lv-l em{font-size:22px}.o-blend.s-padL .lv-al{font-size:13px;height:20px;line-height:20px}.o-blend.s-padL .lv-wk .lv-al{margin-top:27px}
.o-blend.s-padL .lv-a .cd .pt{font-size:14px;line-height:18px}
.o-blend .land .my .rw,.o-blend .land .lgb .rw{flex-direction:column;gap:5px!important}
.o-blend .land .myc{position:relative;z-index:2}
.o-blend .land .myc .my{flex-direction:row-reverse;justify-content:flex-start;padding:6px 18px 6px 0;gap:11px}
.o-blend .land .op .lgb{flex-direction:row-reverse;justify-content:flex-end;left:0;right:112px;padding-left:16px;gap:9px}
.o-blend .land .lgb .rw:first-child{gap:7px!important}
.o-blend .land .lv{flex-direction:column;gap:10px;padding:6px 6px 6px 11px;box-sizing:border-box}
.o-blend .land .lv-gl{background:radial-gradient(ellipse 60% 62% at 50% 50%,color-mix(in srgb,var(--g) 13%,transparent),transparent)}
.o-blend .land .lv-g{flex-direction:row-reverse;align-items:center;min-width:0}
.o-blend .land .lv-t,.o-blend .land .lv-u{top:0;bottom:0;height:auto;width:1px;background:linear-gradient(transparent,var(--g) 14%,var(--g) 86%,transparent)}
.o-blend .land .lv-t{left:auto;right:-6px}.o-blend .land .lv-u{right:auto;left:-11px}
.o-blend .land .lv-h{left:-8px;bottom:auto;top:50%;margin:-15px 0 0;width:16px;height:30px}
.o-blend .land .lv-l{width:42px;height:auto;flex-direction:column;gap:0}.o-blend .land .lv-l b{line-height:17px}.o-blend .land .lv-l em{font-size:18px}
.o-blend .land .lv-al{width:66px;height:44px;line-height:44px}
.o-blend .land .lv-r{flex-direction:column;justify-content:center;padding:0}.o-blend .land .up .lv-r{align-items:flex-start}.o-blend .land .down .lv-r{align-items:flex-end}
.o-blend .land .far .lv-r{flex-direction:row;justify-content:flex-end}
.o-blend .land .lv-c{flex-direction:row-reverse}
.o-blend .land .up .lv-b{margin:0 0 0 32px}.o-blend .land .down .lv-b{margin:0 8px 0 0}
.o-blend .land .lv-x{width:6px;height:16px;margin:0 0 0 48px}.o-blend .land .lv-x.over{left:auto;right:-10px;top:50%;margin:-8px 0 0}
.o-blend .land .lv-th{left:auto;right:calc(100% + 8px);top:0;margin:0;width:32px;height:100%;background:linear-gradient(270deg,color-mix(in srgb,var(--t2) 15%,transparent),transparent);display:flex;align-items:center;justify-content:center}
.o-blend .land .lv-2{flex-direction:row-reverse;gap:0;justify-content:space-between}
.o-blend .land .lv-2>.lv-g:first-child{min-height:44px}.o-blend .land .lv-2>.lv-g:first-child .lv-r{display:none}
.o-blend .land .lv-wk{flex-direction:column;min-width:44px}.o-blend .land .lv-wk .lv-al{margin:0;width:auto;height:15px;line-height:14px;min-height:0}.o-blend .land .lv-pw{margin:0 0 5px}
.o-blend .land .lv-cw{position:relative;height:88px}
.o-blend .land .lv-s{display:block;height:88px;padding:0 2px}.o-blend .land .lv-s1{font-size:14px;line-height:17px;height:34px;white-space:normal}.o-blend .land .lv-s2{font-size:11.5px;line-height:15px;height:45px;margin-top:5px;white-space:normal}
.o-blend .land .lv-st{position:absolute;left:0;right:0;top:0;flex-wrap:wrap}.o-blend .land .lv-st i{width:41px}.o-blend .land .lv-st i[data-b=all]{width:104px}
.o-blend .land .lv-go{font-size:13px}.o-blend .land .hnd .hp{left:86px}.o-blend .land .hnd .hf0{left:80px;top:17px;transform:scale(.72)}.o-blend .land .lv-wk .lv-t,.o-blend .land .lv-2>.lv-g:first-child .lv-u{display:none}
.o-blend .land .lv-z{left:auto;right:auto;top:0;bottom:0;height:auto;width:2px}.o-blend .land .lv-z i{left:-8px;top:50%;margin:-22px 0 0;width:18px;height:44px}.o-blend .land .lv-z i:after{left:6px;right:auto;width:6px;top:14px;bottom:14px;height:auto;border-width:0 2px}
`,
  scenes: {
    atk: { ...ME, turn: 'gabo', label: 'Your turn 7 · Attackers', cls: 'quiet', largeRows: anaHome, mineRows: rowsOf('gabo'),
      mid: lane(choose({ live: true }), { h: H }), strip: strip(...Q, STEP), bar: btns('No attack', 'Attack'), loop: 14500 },
    lone: { ...ME, small: [], turn: 'gabo', label: 'Your turn 5 · Attackers', cls: 'quiet', opp: 222, cw: 34, mw: 34, loop: 8000,
      largeRows: [['ring', 'signet', 'mountain', 'summit', 'tower', 'bluffs'], [P('a7'), P('infiltrator'), P('strix')]], mineRows: [[P('shaman'), P('mystic'), P('atarka')], ['myring', 'mysignet'], ['l0', 'l1', 'l2', 'l3', 'l4']],
      mid: lane([{ to: 'ana', name: 'Ana', n: 6, aw: 40, cols: [{ a: L('atarka') }] }], { h: 74, cls: 'slim' }), strip: strip('Who attacks?', 'One opponent: a tap sends'), bar: btns('No attack', 'Attack') },
    many: { ...ME, still: true, turn: 'gabo', label: 'Your turn 7 · Attackers', cls: 'quiet', largeRows: anaHome, mineRows: rowsOf('gabo', { gone: SEATS.gabo.creatures.flat().map((s) => s.k ?? s) }),
      mid: lane(all12(), { h: H, cls: 'tight' }), strip: strip('22 attack', '29 at Ana · 11 at Beto · 18 at Caro'), bar: btns('No attack', 'Attack with 22') },
    blk: { ...ME, turn: 'ana', acting: 'gabo', label: 'Ana’s turn 7 · Blockers', cls: 'quiet', largeRows: anaAtk, mineRows: rowsOf('gabo'),
      mid: lane(combat2({ live: true, split: false, n: 17 }), { h: H, dir: 'down' }), strip: strip('17 coming at you', 'Life 34 → 17'), bar: btns('No blocks', 'Block'), loop: 13500 },
    dmg: { ...ME, ...DMG, mid: lane(ranks1(), { h: H, cls: 'dm' }), strip: strip('First strike', 'Knight of Dawn hits before the others'), bar: one('Deal damage', false) },
    'side-atk': { ...SIDE, turn: 'gabo', label: 'Your turn 7 · Attackers', cls: 'quiet', largeRows: anaHome, mineRows: rowsOf('gabo'),
      mid: lane(choose({ live: true, aw: 32, gap: 3 }), { side: W }), bar: col(...Q, btns('No attack', 'Attack'), STEP), loop: 14500 },
    'side-blk': { ...SIDE, still: true, turn: 'ana', acting: 'gabo', label: 'Ana’s turn 7 · Blockers', cls: 'quiet', largeRows: anaAtk, mineRows: mineBlk,
      mid: lane(combat2({ aw: 36, bw: 28, gap: 4 }), { side: W, dir: 'down' }), bar: col('6 gets through', 'Of 17 coming<br>Life 34 → 28', btns('No blocks', 'Block with 5')) },
    'side-dmg': { ...SIDE, ...DMG, mid: lane(ranks1(32, 24).map((g) => ({ ...g, gap: 3 })), { side: W, cls: 'dm' }), bar: col('First strike', 'Knight of Dawn hits before the others', one('Deal damage', false)) },
    small: { ...ME, size: 'p320', lang: 'es', still: true, turn: 'gabo', label: 'Tu turno 7 · Atacantes', cls: 'quiet one', opp: 120, cw: 23, mw: 26, largeRows: anaHome, mineRows: rowsOf('gabo', { gone: ATK, left: { goblin: 3 }, one: true }),
      mid: lane(choose({ aw: 28, gap: 3, al: '+ Todos', pw: 24 }), { h: 118 }), strip: strip('Atacan 12', '25 a Ana · 8 a Beto'), bar: btns('No<br>atacar', 'Atacar<br>con 12') },
    padL: { ...ME, size: 'ipadL', still: true, turn: 'gabo', label: 'Your turn 7 · Attackers', cls: 'quiet', opp: 172, cw: 34, mw: 35, largeRows: anaHome, mineRows: rowsOf('gabo', { gone: ATK, left: { goblin: 3 }, one: true }),
      mid: lane(choose({ aw: 56, gap: 10, pw: 44 }), { h: 150 }), strip: strip('12 attack', '25 at Ana · 8 at Beto'), bar: btns('No attack', 'Attack with 12') },
  },
  mount(scene, h) {
    const $ = (s) => h.ph.querySelector(s), all = (s) => [...h.ph.querySelectorAll(s)], EASE = 'cubic-bezier(.4,0,.2,1)', NS = 'http://www.w3.org/2000/svg', r1 = (v) => Math.round(v * 10) / 10;
    const side = h.ph.classList.contains('land');
    /** Words that change, one after the other: [[t, html], …]; the first is there from the start. */
    const words = (el, list) => {
      if (!el) return; const cs = getComputedStyle(el), abs = cs.position === 'absolute', wrap = cs.whiteSpace === 'normal' && side && /lv-s[12]/.test(el.className); el.textContent = ''; if (!abs) el.style.position = 'relative';
      const size = document.createElement('span'); size.style.visibility = 'hidden'; size.innerHTML = list.reduce((a, b) => (b[1].length > a.length ? b[1] : a), ''); el.appendChild(size);
      const left = cs.textAlign !== 'center';
      list.forEach(([t, w], i) => {
        const s = document.createElement('span'); s.innerHTML = w; s.style.cssText = 'position:absolute;top:' + (wrap ? 0 : '50%') + ';left:0;right:0;margin-top:0;white-space:' + (wrap ? 'normal' : 'nowrap') + ';text-align:' + (left ? 'left' : 'center'); el.appendChild(s);
        const box = (wrap ? '' : 'transform:translateY(-50%);') + 'opacity:', n = list[i + 1], f = [];
        if (i) f.push({ t: t - 1, s: box + 0 }); f.push({ t: i ? t + 60 : 0, s: box + 1 }); if (n) f.push({ t: n[0] - 1, s: box + 1 }, { t: n[0] + 60, s: box + 0 }); else f.push({ t: t + 100, s: box + 1 });
        h.keys(s, f);
      });
    };
    /** One element, on during some spans of time: [[from, to], …]. */
    const spans = (el, list, off, on, d = 160) => { const f = [{ t: 0, s: off }]; list.forEach(([a, b]) => { f.push({ t: a, s: off }, { t: a + d, s: on }); if (b) f.push({ t: b, s: on }, { t: b + d, s: off }); }); h.keys(el, f); };
    const GOLD = 'background:var(--g);color:var(--bg);border-color:var(--g)', OFF = 'background:var(--el);color:var(--mu);border-color:var(--bd2)';
    const go = (list) => { words($('.lv-gt'), list.map(([t, w]) => [t, w])); h.keys($('.lv-go'), list.flatMap(([t, , on], i) => { const s = on ? GOLD : OFF, p = list[i - 1]; return p ? [{ t: t - 1, s: p[2] ? GOLD : OFF }, { t: t + 80, s }] : [{ t: 0, s }]; })); };
    const EDGE = 'box-shadow:0 0 0 1px var(--g),0 0 12px color-mix(in srgb,var(--g) 45%,transparent)', NONE = 'box-shadow:0 0 0 0 transparent';
    const over = h.layer(false, 28), keepL = h.layer(false, 1);
    /** One or two words under (or over) a thing. */
    const word = (k, text, t, until, dy = 1, cls = '') => { const b = h.end(k), e = h.el('<span class="lv-w ' + cls + '">' + text + '</span>'); e.style.left = b.cx + 'px'; e.style.top = (b.y + b.h + dy) + 'px'; over.appendChild(e); h.show(e, t, until); return e; };
    /** The empty place a creature left in its row. */
    const keep = (k, t, until) => { const b = h.end(k), e = document.createElement('div'), up = b.h > b.w, w = up ? b.w : b.h / .86, hh = up ? b.h : b.w / .86; const o = document.createElement('div'); e.className = 'lv-kp'; e.style.cssText = 'left:' + (b.cx - w / 2) + 'px;top:' + (b.cy - hh / 2) + 'px;width:' + w + 'px;height:' + hh + 'px'; o.appendChild(e); keepL.appendChild(o); h.show(o, t, until); };
    const lane = h.end('.lv'), half = (side ? lane.w : lane.h) / 2, mv = (v) => (side ? 'translateX(' + -v + 'px)' : 'translateY(' + v + 'px)');
    /** The gold line opens into the lane at the start of the scene. */
    const open = () => {
      all('.lv-t').forEach((e) => h.keys(e, [{ t: 0, s: 'transform:' + mv(half) + ';opacity:1' }, { t: 600, s: 'transform:none;opacity:.6' }], EASE)); all('.lv-u').forEach((e) => h.keys(e, [{ t: 0, s: 'transform:' + mv(-half) + ';opacity:1' }, { t: 600, s: 'transform:none;opacity:.6' }], EASE));
      h.keys($('.lv-gl'), [{ t: 0, s: 'opacity:0' }, { t: 700, s: 'opacity:1' }]); h.keys($('.lv-h'), [{ t: 0, s: 'opacity:0;transform:' + mv(-half) }, { t: 600, s: 'opacity:1;transform:none' }], EASE);
    };
    /** The lane closes into the line at t. Returns how far your board moves: { x, y }. */
    const close = (t, D = 700) => {
      const up = half - 14, dn = half - 16, mix = (el, a, b) => h.keys(el, [{ t: 0, s: a }, { t, s: a }, { t: t + D, s: b }], EASE);
      all('.lv-t').forEach((e) => mix(e, 'transform:none;opacity:.6', 'transform:' + mv(half) + ';opacity:0')); all('.lv-u').forEach((e) => mix(e, 'transform:none;opacity:.6', 'transform:' + mv(-half) + ';opacity:0'));
      all('.lv-l,.lv-gl').forEach((e) => mix(e, 'opacity:1', 'opacity:0')); mix($('.lv-h'), 'opacity:1;transform:none', 'opacity:0;transform:' + mv(-half));
      mix($('.lgb'), 'transform:none', 'transform:' + mv(up)); mix($('.my'), 'transform:none', 'transform:' + mv(-dn));
      const z = h.el('<div class="lv-z"><i></i></div>'); if (side) z.style.left = (lane.cx - 1) + 'px'; else z.style.top = (lane.cy - 1) + 'px'; h.layer(false, 3).appendChild(z); mix(z, 'opacity:0', 'opacity:1');
      return side ? { x: dn, y: 0 } : { x: 0, y: -dn };
    };

    const S = (k) => 'L-' + k;
    /** Lifted, not yet sent: a little towards the lane, with a gold edge. */
    const UP = side ? 'translate(6px,0px) scale(1)' : 'translate(0px,-6px) scale(1)';
    /** Your creature: lifted at tl (or not), leaves at t0 and stands in its place in the lane at t1. */
    const send = (k, tl, t0, t1) => {
      const d = h.delta(k, S(k)), sc = h.end(S(k)).w / h.end(k).w, flat = 'transform:translate(0px,0px) scale(1);' + NONE, up = 'transform:' + UP + ';' + EDGE, f = [{ t: 0, s: flat }];
      if (tl != null) f.push({ t: tl, s: flat }, { t: tl + 140, s: up }, { t: t0, s: up }); else f.push({ t: t0, s: flat }, { t: t0 + 60, s: 'transform:translate(0px,0px) scale(1);' + EDGE });
      f.push({ t: t1, s: 'transform:translate(' + d.dx + 'px,' + d.dy + 'px) scale(' + sc + ');' + NONE }); h.card(k).style.zIndex = 6; h.keys(h.card(k), f, EASE); keep(k, t0 + 80);
    };

    if (scene === 'atk' || scene === 'side-atk') {
      open(); const G = (s) => '[data-g="' + s + '"]', T = { a: 900, l: 1350, h: 1800, ana: 2700, gob: 4000, all: 4600, m: [5100, 5450, 5800], ana2: 6500, kn: 7700, ty: 8500, beto: 9350, ok: 11400 };
      send('atarka', T.a, T.ana, T.ana + 500); send('lathliss', T.l, T.ana + 60, T.ana + 560); send('hellkite', T.h, T.ana + 120, T.ana + 620);
      send('knight', T.kn, T.ty + 120, T.beto + 60); send('tyrant', null, T.ty, T.beto);
      // the pile: it lifts, says how many go, and that many leave together
      const g = h.card('goblin'), d = h.delta('goblin', S('goblin')), sc = h.end(S('goblin')).w / h.end('goblin').w, back = 'transform:translate(' + -d.dx + 'px,' + -d.dy + 'px) scale(' + 1 / sc + ')';
      h.keys(g, [{ t: 0, s: 'transform:translate(0px,0px) scale(1);' + NONE }, { t: T.gob, s: 'transform:translate(0px,0px) scale(1);' + NONE }, { t: T.gob + 140, s: 'transform:' + UP + ';' + EDGE }, { t: T.ana2, s: 'transform:' + UP + ';' + EDGE }, { t: T.ana2 + 160, s: 'transform:translate(0px,0px) scale(1);' + NONE }], EASE);
      h.keys(h.card(S('goblin')), [{ t: T.ana2 - 1, s: 'opacity:0;' + back }, { t: T.ana2, s: 'opacity:1;' + back }, { t: T.ana2 + 520, s: 'opacity:1;transform:translate(0px,0px) scale(1)' }], EASE);
      words(g.querySelector('.pl'), [[0, '×10'], [T.ana2, '×3']]);
      const count = [[T.gob, 1], [T.all, 10], [T.m[0], 9], [T.m[1], 8], [T.m[2], 7]], n = h.el('<u class="lv-n"></u>'); g.appendChild(n); words(n, [[0, '1'], ...count.slice(1).map(([t, c]) => [t, String(c)])]); spans(n, [[T.gob, T.ana2 - 100]], 'opacity:0', 'opacity:1');
      spans($('.lv-st'), [[T.gob, T.ana2]], 'opacity:0', 'opacity:1'); words($('.lv-st b'), [[0, '1'], ...count.slice(1).map(([t, c]) => [t, String(c)])]);
      // every person's place says what a tap on it would do
      const sendW = [[T.a, 1], [T.l, 2], [T.h, 3], [T.ana + 60, 0], ...count, [T.ana2 + 60, 0], [T.kn, 1], [T.ty, 2], [T.beto + 60, 0]];
      ['ana', 'beto', 'caro'].forEach((s) => words($(G(s) + ' .lv-al'), [[0, '+ All here'], ...sendW.map(([t, c]) => [t, c ? 'Send ' + c : '+ All here'])]));
      words($(G('pw') + ' .lv-al'), [[0, '+'], ...sendW.map(([t, c]) => [t, c ? 'Send' : '+'])]);
      ['ana', 'beto', 'caro', 'pw'].forEach((s) => spans($(G(s) + ' .lv-gw'), [[T.a, T.ana], [T.gob, T.ana2], [T.kn, T.beto]], 'opacity:0', 'opacity:1'));
      words($(G('ana') + ' em'), [[0, ''], [T.ana + 560, '18'], [T.ana2 + 500, '25']]); words($(G('beto') + ' em'), [[0, ''], [T.beto, '8']]);
      const q = 'Tap to lift, then tap a person', p = 'Tap a person, or drag there';
      words($('.lv-s1'), [[0, 'Who attacks, and whom?'], [T.a, '1 lifted'], [T.l, '2 lifted'], [T.h, '3 lifted'], [T.ana + 560, '3 attack'], [T.gob, side ? '' : 'Goblins'], [T.ana2 + 500, '10 attack'], [T.kn, '1 lifted'], [T.ty, '2 lifted'], [T.beto, '12 attack']]);
      words($('.lv-s2'), [[0, q], [T.a, p], [T.ana + 560, '18 at Ana'], [T.gob, side ? '' : 'How many of the 10 go?'], [T.ana2 + 500, '25 at Ana'], [T.kn, p], [T.beto, side ? '25 at Ana<br>8 at Beto' : '25 at Ana · 8 at Beto']]);
      go([[0, 'Attack', 0], [T.ana + 560, 'Attack with 3', 1], [T.ana2 + 500, 'Attack with 10', 1], [T.beto, 'Attack with 12', 1]]);
      const here = (s) => G(s) + ' .lv-al';
      h.finger([...h.tap(T.a, 'atarka'), ...h.tap(T.l, 'lathliss'), ...h.tap(T.h, 'hellkite'), ...h.tap(T.ana, here('ana')), ...h.tap(T.gob, 'goblin'), ...h.tap(T.all, '[data-b="all"]'), ...T.m.flatMap((t) => h.tap(t, '[data-b="less"]')), ...h.tap(T.ana2, here('ana')), ...h.tap(T.kn, 'knight'),
        { t: T.ty - 200, at: 'tyrant' }, { t: T.ty, at: 'tyrant', down: true }, { t: T.beto, at: S('tyrant'), down: true }, { t: T.beto + 150, at: S('tyrant') }, ...h.tap(T.ok, '.lv-go')]);
      h.say([{ t: 0, text: '<b>1</b>Tap three creatures: a gold edge, not sent yet. Each person’s place says “Send 3”.' }, { t: 2550, text: '<b>2</b>One tap on Ana’s place and all three go. 18 at Ana.' }, { t: 3850, text: '<b>3</b>The pile: tap it, All, then − three times: seven. Tap Ana again: 25.' }, { t: 7450, text: '<b>4</b>Lift the Knight, then drag Tyrant onto Beto: both go. 8 at Beto.' }, { t: 10400, text: '<b>5</b>A tap on a card in the lane brings it home. Attack with 12.' }]);
    }

    if (scene === 'lone') {
      open(); send('atarka', null, 1700, 2200); const E = 4300;
      words($('.lv-l em'), [[0, ''], [2200, '6']]); words($('.lv-s1'), [[0, 'Who attacks?'], [2200, '1 attacks'], [E, 'The attack is on']]); words($('.lv-s2'), [[0, 'One opponent: a tap sends'], [2200, '6 at Ana'], [E, 'Ana may block']]);
      go([[0, 'Attack', 0], [2200, 'Attack with 1', 1], [E, 'Sent', 0]]);
      h.finger([...h.tap(1700, 'atarka'), ...h.tap(E, '.lv-go')]);
      h.say([{ t: 0, text: '<b>1</b>One opponent, a small fight: the line opens into one slim row.' }, { t: 1500, text: '<b>2</b>One tap and Atarka is on its way to Ana. No second tap.' }, { t: 3900, text: '<b>3</b>Attack. Two touches in all; a blocker would step in beside it.' }]);
    }
    if (scene === 'many') h.say([{ t: 0, text: 'Everything attacks. Each place slides sideways on its own; cards and totals keep their size.' }]);

    let svg = null;
    /** The block thread, alive only while the finger draws it. back: it did not catch and falls back. */
    const thread = (from, to, { at, dur, back }) => {
      svg = svg || h.layer(true, 26); const mk = (n, a) => { const e = document.createElementNS(NS, n); for (const k in a) e.setAttribute(k, a[k]); svg.appendChild(e); return e; };
      const A = h.end(from), B = h.end(to), Q = { x: A.cx, y: A.y - 2 }, E = { x: B.cx, y: B.y + B.h + 2 };
      const bow = Math.max(-16, Math.min(16, (E.x - Q.x) * .14)), d = 'M' + r1(Q.x) + ' ' + r1(Q.y) + 'Q' + r1((Q.x + E.x) / 2 - bow) + ' ' + r1((Q.y + E.y) / 2) + ' ' + r1(E.x) + ' ' + r1(E.y), off = at + dur + (back ? 120 : 60);
      ['th-u', 'th-p'].forEach((c) => h.keys(mk('path', { class: c, d, pathLength: 1, 'stroke-dasharray': '1 2' }), [{ t: at - 1, s: 'opacity:0;stroke-dashoffset:1' }, { t: at, s: 'opacity:1;stroke-dashoffset:1' }, { t: at + dur, s: 'opacity:1;stroke-dashoffset:0' }, { t: off, s: 'opacity:1;stroke-dashoffset:0' }, { t: off + 300, s: back ? 'opacity:.7;stroke-dashoffset:.94' : 'opacity:0;stroke-dashoffset:0' }, { t: off + 380, s: 'opacity:0;stroke-dashoffset:' + (back ? 1 : 0) }], EASE));
      h.show(mk('circle', { class: 'th-k', cx: Q.x, cy: Q.y, r: 2.3 }), at, off);
    };
    if (scene === 'blk') {
      const step = (k, slot, list) => {
        const d = h.delta(k, slot), sc = h.end(slot).w / h.end(k).w, st = { home: 'transform:translate(0px,0px) scale(1);' + NONE, lift: 'transform:translate(0px,-4px) scale(1);' + EDGE, lane: 'transform:translate(' + d.dx + 'px,' + d.dy + 'px) scale(' + sc + ');' + NONE };
        const f = [{ t: 0, s: st.home }]; let at = 'home'; list.forEach(([t, w]) => { f.push({ t, s: st[at] }, { t: t + (w === 'lane' ? 340 : 150), s: st[w] }); at = w; }); h.keys(h.card(k), f, EASE);
      };
      const dim = (k, list) => spans(h.card(k), list, 'opacity:1', 'opacity:.35'), drag = (a, b, t, d) => [{ t: t - 220, at: a }, { t, at: a, down: true, dy: -h.end(a).h / 2 }, { t: t + d, at: b, down: true, dy: h.end(b).h / 2 - 2 }, { t: t + d + 160, at: b, dy: h.end(b).h / 2 - 2 }];
      const gone = (k, t, until) => h.keys(h.card(k).parentElement.querySelector('.lv-th'), [{ t: 0, s: 'opacity:1' }, { t, s: 'opacity:1' }, { t: t + 150, s: 'opacity:0' }].concat(until ? [{ t: until, s: 'opacity:0' }, { t: until + 150, s: 'opacity:1' }] : []));
      all('.lv-c').forEach((c, i) => h.keys(c, [{ t: 100 + i * 70, s: 'opacity:0;transform:translateY(-34px)' }, { t: 560 + i * 70, s: 'opacity:1;transform:none' }], EASE));
      thread('viper', 'celebrant', { at: 1800, dur: 700 }); gone('celebrant', 2500); step('viper', 'L-viper', [[1750, 'lift'], [2550, 'lane']]); keep('viper', 2700);
      thread('tyrant', 'goldspanA', { at: 4300, dur: 700, back: true }); word('goldspanA', 'Flying', 5000, 6500, 16); gone('goldspanA', 4900, 6700); step('tyrant', 'L-viper', [[4250, 'lift'], [5400, 'home']]);
      thread('shaman', 'shinobi', { at: 7100, dur: 600 }); gone('shinobi', 7700); step('shaman', 'L-shaman', [[7050, 'lift'], [7750, 'lane']]); keep('shaman', 7900); word('L-hellkite', '1<br>more', 8050, 9500, -38, 'gd');
      thread('hellkite', 'shinobi', { at: 8900, dur: 700 }); step('hellkite', 'L-hellkite', [[8850, 'lift'], [9650, 'lane']]); keep('hellkite', 9800);
      dim('goldspanA', [[1800, 2500], [4300, 5400], [7100, 7700]]); dim('spirit', [[1800, 2500], [4300, 5400], [7100, 7700]]);
      words($('.near .lv-l em'), [[0, '17'], [2500, '13'], [9600, '8']]);
      words($('.lv-s1'), [[0, '17 coming at you'], [2500, '13 gets through'], [9600, '8 gets through']]); words($('.lv-s2'), [[0, 'Life 34 → 17'], [2500, 'Life 34 → 21'], [7750, 'Shinobi has menace: one more blocker'], [9600, 'Life 34 → 26']]);
      go([[0, 'Block', 0], [2500, 'Block with 1', 1], [7700, 'One more', 0], [9600, 'Block with 3', 1]]);
      h.finger([...drag('viper', 'celebrant', 1800, 700), ...drag('tyrant', 'goldspanA', 4300, 700), ...drag('shaman', 'shinobi', 7100, 600), ...drag('hellkite', 'shinobi', 8900, 700)]);
      h.say([{ t: 0, text: '<b>1</b>17 is coming at you. The empty place under each attacker says what would get through.' }, { t: 1500, text: '<b>2</b>Draw a thread from Pit Viper to Celebrant: it steps in under the attacker.' }, { t: 4000, text: '<b>3</b>Tyrant on the Dragon: the thread falls back. One word says why.' }, { t: 6800, text: '<b>4</b>Shinobi has menace. With Shaman alone the place says “1 more”.' }, { t: 8700, text: '<b>5</b>Hellkite makes two. Now 8 gets through.' }]);
    }

    if (scene === 'dmg' || scene === 'side-dmg') {
      const ASK = 3000, OK = 4500, T2 = 4900, C = 12000, H = (from, to, n, x) => ({ from, to, n, ...x }), who = (s) => (side ? (s === 'me' ? '.hd .me' : '.ch[data-c="' + s + '"]') : s === 'me' ? 'me' : 'p:' + s);
      h.spark([H('knight', 'b5', 2, { lethal: true }), H('knight', who('me'), 2, { heal: true })], { t0: 900, step: 500, hold: 700 });
      const two = [H('atarka', 'goldspanA', 4, { lethal: true }), H('atarka', 'strix', 1, { lethal: true }), H('tyrant', 'b3', 1, { lethal: true }), H('goblin2', 'a6', 1, { lethal: true }), H('goblin2', 'a8', 1, { lethal: true })];
      const back = [H('goldspanA', 'atarka', 4), H('strix', 'atarka', 1, { lethal: true }), H('b3', 'tyrant', 4), H('a6', 'goblin2', 1), H('a8', 'goblin2', 1, { lethal: true })];
      const thru = [['atarka', 1], ['lathliss', 6], ['hellkite', 6], ['goblin5', 5], ['tyrant', 5]].map(([k, n]) => H(k, '.lv-x[data-x="' + k + '"]', n));
      h.spark(two, { t0: T2, step: 110, hold: 1300 }); h.spark(back, { t0: T2 + 1700, step: 110, hold: 1300 }); h.spark(thru, { t0: T2 + 3400, step: 110, hold: 1900 });
      const last = h.spark([H('[data-g="ana"] .lv-l em', who('ana'), 18), H('[data-g="beto"] .lv-l em', who('beto'), 5)], { t0: T2 + 4600, step: 250, hold: 1300 });
      h.swap(h.lifeOf('me'), '36', 1950); h.swap(h.lifeOf('ana'), '13', last); h.swap(h.lifeOf('beto'), '35', last);
      // the first beat: only the two that strike first stay in the light
      all('.lv-c').forEach((c) => { if (!c.querySelector('[data-k="knight"]')) h.keys(c, [{ t: 0, s: 'opacity:1' }, { t: 500, s: 'opacity:.32' }, { t: ASK - 400, s: 'opacity:.32' }, { t: ASK, s: 'opacity:1' }]); });
      all('.lv-d').forEach((e) => spans(e, [[ASK, T2 - 150]], 'opacity:0', 'opacity:1'));
      const m = close(C, 800);
      const die = (k, t) => h.keys(h.card(k), [{ t, s: 'opacity:1;filter:grayscale(0)' }, { t: t + 400, s: 'opacity:.42;filter:grayscale(1)' }, { t: C - 500, s: 'opacity:.42;filter:grayscale(1)' }, { t: C, s: 'opacity:0;filter:grayscale(1)' }]);
      ['goldspanA', 'strix', 'b3', 'a6', 'a8', 'atarka', 'goblin2'].forEach((k) => die(k, T2 + 3100));
      // Scout is gone after the first beat: its place stays "blocked", so nobody thinks the Knight gets through
      h.keys(h.card('b5'), [{ t: 2100, s: 'opacity:1;filter:grayscale(0)' }, { t: 2600, s: 'opacity:0;filter:grayscale(1)' }]);
      const sb = h.end('b5'), bk = h.el('<span class="lv-bk"><svg width="13" height="15" viewBox="0 0 16 18"><path d="M8 1l6 2.500v5c0 4-2.500 6.500-6 8-3.500-1.500-6-4-6-8v-5z" fill="none" stroke="currentColor"/></svg>blocked</span>'); bk.style.left = sb.cx + 'px'; bk.style.top = sb.cy + 'px'; over.appendChild(bk); h.show(bk, 2600, C - 400);
      ['lathliss', 'hellkite', 'tyrant', 'knight', 'goblin5'].forEach((k) => { const d = h.delta(k, 'h-' + k), sc = h.card('h-' + k).offsetWidth / h.card(k).offsetWidth * .86, x = 'transform:translate(' + (d.dx + m.x) + 'px,' + (d.dy + m.y) + 'px) rotate(90deg) scale(' + sc + ')'; h.keys(h.card(k), [{ t: C, s: 'opacity:1;transform:none' }, { t: C + 650, s: 'opacity:1;' + x }, { t: C + 750, s: 'opacity:0;' + x }], EASE); h.keys(h.card('h-' + k), [{ t: C + 640, s: 'opacity:0' }, { t: C + 680, s: 'opacity:1' }]); if (k !== 'goblin5') keep('h-' + k, 0, C - 300); });
      keep('h-atarka', 0, C - 300);
      all('.lgb .gone').forEach((e) => h.keys(e, [{ t: C - 300, s: 'opacity:.55' }, { t: C, s: 'opacity:0' }]));
      words($('.lv-s1'), [[0, 'First strike'], [ASK, 'Atarka 6, Tyrant 6'], [T2, 'Everyone else'], [C - 700, 'Combat is over']]);
      words($('.lv-s2'), [[0, side ? 'Knight hits first<br>You gain 2' : 'Knight of Dawn hits first; you gain 2'], [ASK, side ? '1 goes on to Ana, 5 to Beto' : '1 goes on to Ana, 5 to Beto · tap to change'], [T2, 'Strix has deathtouch: 1 kills Atarka'], [T2 + 3400, side ? 'Ana takes 18<br>Beto takes 5' : 'Ana takes 18 · Beto takes 5'], [C - 690, 'You lost Atarka and 2 Goblins']]);
      go([[0, 'Deal damage', 0], [ASK, 'Deal damage', 1], [T2, 'Dealing', 0], [C - 600, 'Next step', 1]]); h.finger(h.tap(OK, '.lv-go'));
      h.say([{ t: 0, text: '<b>1</b>First strike: only the Knight and Scout stay lit. Scout dies, you gain 2.' }, { t: ASK - 200, text: '<b>2</b>What is yours to divide is asked once, on the lane, already filled in († it dies).' }, { t: T2 - 100, text: '<b>3</b>Then the rest: short arrows between those that face each other.' }, { t: T2 + 3300, text: '<b>4</b>What gets through goes out once: 18 to Ana, 5 to Beto.' }, { t: C - 500, text: '<b>5</b>The fallen leave, the rest go home tapped, and the line closes.' }]);
    }

    if (scene === 'side-blk') h.say([{ t: 0, text: 'On its side: attackers stand on the right of the lane, your blockers step in on their left. The number beside an attacker nobody blocks is what gets through: 4 and 2.' }]);
    if (scene === 'small') h.say([{ t: 0, text: 'Smallest phone, in Spanish: all three people fit. Your hand is folded.' }]);
    if (scene === 'padL') h.say([{ t: 0, text: 'A tablet on its side is tall enough to keep the boards one above the other: the lane lies flat, with larger cards.' }]);
  },
};

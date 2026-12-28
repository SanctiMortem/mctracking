/**
 * "Face to face": in combat the far half of the table turns into the fight. Attacking: every opponent stands side by
 * side with only their creatures, and you send creatures AT A PERSON. Defending: each attacker stands large with an
 * empty place under it, and you fill the place by dropping (or tapping) a creature onto the attacker. Your half stays put.
 */
import { cd, CAST, SEATS } from './kit.mjs';

/** A card spec with its P/T shown (the fight is read by its numbers). */
const p = (k, o = {}) => ({ k, ...(CAST[k].draw ? {} : { pt: CAST[k].pt }), ...o });
const F = (k, n, o = {}) => p(k, { id: `f-${k}`, n, ...o }); // an attacker's copy in the fight
const B = (k, n, o = {}) => p(k, { id: `b-${k}`, n, ...o }); // a blocker's copy in the fight
const EN = { see: 'Whole table', all: 'All here', up: 'lands up', of: 'of', none: 'Not attacked' };
const ES = { ...EN, all: 'Todos aquí', up: 'sin girar', at: 'a', pw: 'o su planeswalker', see: 'Ver la mesa' };
EN.at = 'at'; EN.pw = 'or the planeswalker';
/** A planeswalker as a place to attack (not in the fixed cast: Caro is given one here to show where it stands). */
const walker = (s, w) => `<i data-k="pw-${s}" class="cd dr fr-pw" style="width:${w}px;height:${Math.round(w * 1.4)}px"><svg viewBox="0 0 40 56" width="${w}" height="${Math.round(w * 1.4)}"><circle cx="20" cy="15" r="6" fill="#efe6ff"/><path d="M8 38c1-10 5-15 12-15s11 5 12 15z" fill="#efe6ff"/></svg><b>4</b></i>`;
const see = (t = EN.see) => `<div class="fr-see"><span>${t}</span></div>`;

/** The attacker's view (and a watcher's): one place per opponent. d: { s, up, fan: [specs], total, act, home, note } */
const doors = (list, o = {}) => {
  const t = o.t ?? EN, w = o.w ?? 24, fw = o.fw ?? 32, lap = o.lap ?? -7;
  return `<div class="fr-f fr-doors" style="height:${o.h ?? 292}px">${see(t.see)}${list.map((d) => {
    const cs = SEATS[d.s].creatures.flat().map((c) => (typeof c === 'string' ? p(c) : c)).map((c) => (d.ghost?.includes(c.k) ? { ...c, cls: 'gh0' } : d.left?.[c.k] ? { ...c, n: d.left[c.k] } : c));
    const n = d.fan?.length ?? 0;
    return `<div class="fr-door" data-door="${d.s}" style="flex:${d.flex ?? 1}"><i class="fr-glow"></i><div class="fr-dn"><b>${SEATS[d.s].name}</b><span>${d.up} ${t.up}</span></div>
<div class="fr-cs">${cs.map((c) => cd({ ...c, id: `d-${c.k}` }, w)).join('')}</div>
<div class="fr-at"><div class="fr-more">${d.more ?? ''}</div><div class="fr-num"><b>${d.total ?? ''}</b><span>${d.total ? `${t.at} ${SEATS[d.s].name}` : d.pw === true ? t.pw : d.pw ?? ''}</span></div><div class="fr-fan">${(d.fan ?? []).map((c, i) => { const m = i - (n - 1) / 2; return `<span style="margin-left:${i ? lap : 0}px;top:${(Math.abs(m) * Math.abs(m) * 1.2).toFixed(1)}px">${cd({ ...c, style: `transform:rotate(${(m * 3).toFixed(1)}deg)` }, fw)}</span>`; }).join('')}${d.pw && !n ? walker(d.s, fw) : ''}</div><div class="fr-act">${d.act ?? ''}</div></div></div>`;
  }).join('')}</div>`;
};

/** The defender's view: attackers above, your places below. col: { k, n, kw, no, seat: [[specs sharing one spot]…], thr, need } */
const duel = (cols, o = {}) => {
  const aw = o.aw ?? 70, bw = o.bw ?? 44;
  return `<div class="fr-f fr-duel ${o.cls ?? ''}" style="height:${o.h ?? 292}px">${see(o.see)}<div class="fr-cols" style="gap:${o.gap ?? 14}px">${cols.map((c) => `<div class="fr-col ${c.cls ?? ''}" data-col="${c.k}"><em class="fr-kw">${c.kw ?? ''}</em><div class="fr-a">${cd(F(c.k, c.n), aw)}<em class="fr-no">${c.no ?? ''}</em></div>
<div class="fr-seat" style="height:${Math.round(bw * 1.4) + 6}px;min-width:${aw}px"><b class="fr-thr">${c.thr ?? ''}</b>${c.held ? '<div class="fr-ok"><svg width="16" height="18" viewBox="0 0 16 18"><path d="M8 1l6 2.500v5c0 4-2.500 6.500-6 8-3.500-1.500-6-4-6-8v-5z" fill="none" stroke="currentColor"/></svg>blocked</div>' : ''}${(c.seat ?? []).map((spot, i) => `<span class="fr-spot" style="margin-left:${i ? -2 : 0}px">${spot.map((b) => cd(b, bw)).join('')}</span>`).join('')}</div><em class="fr-need">${c.need ?? ''}</em></div>`).join('')}</div>
${o.foot ? `<div class="fr-foot">${o.foot.cards.map((k) => cd({ k, id: `e-${k}` }, 14)).join('')}<span>${o.foot.text}</span>${o.foot.up ? `<span class="fr-up">Lands up: ${o.foot.up}</span>` : ''}</div>` : ''}</div>`;
};

/** The words above the buttons: one number in serif, one line, and room on the right for a pile's − n +. */
const strip = (num, title, sub, right = '') => `<div class="fr-st"><b class="fr-big">${num}</b><div class="fr-w"><strong>${title}</strong><span>${sub}</span></div>${right}</div>`;
const btns = (a, b, dim) => `<span class="bt w2 fr-no2">${a}</span><span class="bt go ${dim ? 'dim' : 'gold'} fr-go"><span>${b}</span></span>`;
const step = '<div class="fr-step"><i data-b="less">−</i><b>1</b><i data-b="more">+</i><i data-b="all">All</i></div>';
const gone = (...ks) => Object.fromEntries(ks.map((k) => [k, 'gh0']));

const C2 = (o = {}) => [
  { k: 'shinobi', kw: 'menace', thr: 5, need: '1 more', ...o.shinobi }, { k: 'goldspanA', kw: 'flying', no: 'Flying', thr: 4, ...o.goldspanA },
  { k: 'celebrant', thr: 4, ...o.celebrant }, { k: 'spirit', n: 4, kw: 'flying', no: 'Flying', thr: 4, ...o.spirit }];
const FOOT = { cards: ['a7', 'a10'], text: 'Naga and Nashi go at Beto', up: 'Ana 3 · Beto 7 · Caro 6' };
const fanAna = () => [F('atarka'), F('lathliss'), F('hellkite'), F('goblin', 7)], fanBeto = () => [F('tyrant'), F('knight')];
const SENT = gone('atarka', 'lathliss', 'hellkite', 'tyrant', 'knight');
const mine = (n = 3) => [SEATS.gabo.creatures[0], ['knight', 'viper', { k: 'goblin', n }, { k: 'dragon', n: 3 }], ...SEATS.gabo.rest];
const base = { viewer: 'gabo', large: 'ana', small: [], largeRows: [] };

/** Combat 1 seen by the attacker after blocks: theirs above, yours below, one group per opponent. */
const clash = () => `<div class="fr-f fr-clash" style="height:292px">${see()}<div class="fr-groups">
<div class="fr-g"><h5>Ana</h5><div class="fr-cols" style="gap:9px">${[
    [[B('goldspanA'), B('strix')], [F('atarka')]], [[B('a6'), B('a8')], [F('goblin', 2, { id: 'f-g2' })]], [[], [F('lathliss'), F('hellkite'), F('goblin', 5)]],
  ].map(([t, b]) => `<div class="fr-pair"><div class="fr-top">${t.map((c, i) => `<span style="margin-left:${i ? -7 : 0}px">${cd(c, 36)}</span>`).join('') || '<em>no blocker</em>'}</div><div class="fr-bot">${b.map((c, i) => `<span style="margin-left:${i ? -13 : 0}px">${cd(c, 42)}</span>`).join('')}</div></div>`).join('')}</div></div>
<i class="fr-sep"></i><div class="fr-g"><h5>Beto</h5><div class="fr-cols" style="gap:7px">${[['b3', 'tyrant'], ['b5', 'knight']].map(([t, b]) => `<div class="fr-pair"><div class="fr-top">${cd(B(t), 36)}</div><div class="fr-bot">${cd(F(b), 42)}</div></div>`).join('')}</div></div></div></div>`;

const ask = () => {
  const to = (key, inner, n, lethal) => `<div class="fr-to" data-to="${key}">${inner}<b class="fr-n"><span>${n}</span></b><em>${lethal ?? ''}</em></div>`;
  const pl = (s) => `<div class="fr-pl">${SEATS[s].name}</div>`;
  return `<div class="fr-f fr-ask" style="height:292px">${see()}<div class="fr-groups">
<div class="fr-g"><div class="fr-tos">${to('goldspanA', cd(B('goldspanA'), 46), 4, 'lethal 4')}${to('strix', cd(B('strix'), 46), 1, 'lethal 1')}${to('ana', pl('ana'), 1, 'tramples')}</div>${cd(F('atarka'), 50)}<h5>Atarka deals 6</h5></div>
<i class="fr-sep"></i><div class="fr-g"><div class="fr-tos">${to('b3', cd(B('b3'), 46), 1, 'lethal 1')}${to('beto', pl('beto'), 5, 'tramples')}</div>${cd(F('tyrant'), 50)}<h5>Tyrant deals 6</h5></div></div>
<div class="fr-foot">${['lathliss', 'hellkite', 'goblin'].map((k) => cd({ k, id: `e-${k}` }, 14)).join('')}<span>No blocker: 17 goes straight to Ana</span></div></div>`;
};

export default {
  id: 'free', name: 'Face to face',
  idea: 'When combat starts, the far half of the table becomes the fight, and your half stays where it was. Attacking, you send creatures at a person; defending, each attacker stands large with an empty place under it, and you drop a creature on it to block.',
  notes: {
    cost: 'large: a new combat view for the far half (three layouts: send, block, damage). Your own half, the bar and the spark arrow are reused',
    needs: 'Damage: ask for all of an attacking player’s divisions in one go (today one attacker at a time). For the greyed-out words, the reason each attacker refuses a creature must reach the phone before the drop. Nothing else: defenders still answer one after the other; planning early stays on your own phone.',
    risk: 'While the fight is open the opponents’ artifacts and enchantments are hidden, and lands are only a count of how many are up. Creatures and planeswalkers stay (Caro’s is added here to show it). “Whole table” brings the rest back, but it is one tap. More than six different attackers slide sideways. On the 320 phone three opponents only just fit: cards shrink to 20 points, your hand folds and your lands sit below the edge; a fourth row of creatures would slide.',
    lock: [
      'When the board is locked: from “declare attackers” to the end of combat, for the attacker and everyone attacked. Anyone not attacking and not attacked is never held, whoever’s turn it is.',
      'What still works: pinch and pan on your half, hold a card to read it, and whenever you may act (not while you choose attackers or blockers), mana, instants and abilities as always.',
      'How you know: the handle on the gold line turns into a small lock. Try to move a card and it stays, the lock lights up, and the line above the buttons says why.',
      'When it is free: your main phases, other players’ turns outside a fight you are in, and any time you are only watching.',
      'Other times: also held while the table waits for your answer to a question (a target, a choice). Something on the stack alone does not lock it.',
    ],
    drag: 'Choosing attackers: send this creature at that person. Choosing blockers: block that attacker. The rest of combat: nothing moves. Outside combat: move the card, as today. On empty table: always the camera.',
    taps: 'With one opponent, a tap on the creature sends it, nothing else to tap. With more: tap your creature (it lifts), then tap the person or the attacker. Tap it in the fight to bring it home. A pile lifts one per tap, with − + and All. During the question, hold a card to read it.',
    watch: 'The same side-by-side view, with each group of attackers under the person it goes at; their own cards still move, and “Whole table” leaves the fight at any time.',
    full: 'It takes exactly the far half, so nothing of yours is covered and the hand stays (it folds to a button only on the smallest phone). What gives way: the opponents’ lands, artifacts and enchantments, and the small boards. One opponent and few attackers: a slim fight, one row at the gold line, and their board stays as it is. A creature blocking two attackers: the two stand side by side and its one card lies across both places. A blocker that dies leaves a faint “blocked” mark, never an empty place.',
  },
  css: `
.o-free .cd .pt{width:auto;margin:0;z-index:1}.o-free .cd.dr{overflow:visible}
.o-free .fr-fan>span:not(:last-child) .pt,.o-free .fr-top>span:not(:last-child) .pt{right:7px}.o-free .fr-bot>span:not(:last-child) .pt{right:13px}.o-free.s-padP .fr-fan>span:not(:last-child) .pt{right:11px}
.o-free .cd.gh0{opacity:.2}
.o-free .op .nm{display:none}.o-free.s-lock .op .nm{display:block}
.o-free .lk .spl i,.o-free.s-lock .spl>i{width:30px;margin-left:-15px;background:var(--bg2);border:1px solid var(--g)}
.o-free .lk .spl i:after{left:9px;top:2.5px;right:auto;width:10px;height:11px;border:0;background:var(--g);-webkit-mask:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 11'%3E%3Cpath d='M1 5h8v5.500H1z'/%3E%3Cpath d='M2.700 5V3.300a2.300 2.300 0 0 1 4.600 0V5' fill='none' stroke='%23000' stroke-width='1.100'/%3E%3C/svg%3E") center/contain no-repeat;mask:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 11'%3E%3Cpath d='M1 5h8v5.500H1z'/%3E%3Cpath d='M2.700 5V3.300a2.300 2.300 0 0 1 4.600 0V5' fill='none' stroke='%23000' stroke-width='1.100'/%3E%3C/svg%3E") center/contain no-repeat}
.o-free .fr-f{position:absolute;left:0;right:0;top:0;padding:40px 6px 8px}
.o-free .fr-see{position:absolute;left:0;top:0;height:44px;padding:0 12px;font:500 12px/43px WS;color:var(--t2)}.o-free .fr-see span{border-bottom:1px solid var(--bd2);padding-bottom:2px}
.o-free .fr-doors{display:flex}
.o-free .fr-door{position:relative;min-width:0;display:flex;flex-direction:column;padding:0 4px}
.o-free .fr-door+.fr-door:before{content:"";position:absolute;left:0;top:4px;bottom:8px;width:1px;background:linear-gradient(transparent,var(--bd2) 30%,var(--bd2) 70%,transparent)}
.o-free .fr-glow{position:absolute;left:3px;right:3px;bottom:-8px;height:96px;background:radial-gradient(ellipse 60% 100% at 50% 100%,color-mix(in srgb,var(--g) 26%,transparent),transparent);opacity:0}
.o-free .fr-dn{display:flex;align-items:baseline;gap:6px;justify-content:center;height:22px;white-space:nowrap}.o-free .fr-dn b{font:700 13px/18px NS}.o-free .fr-dn span{font-size:10.5px;color:var(--mu)}
.o-free .fr-cs{display:flex;flex-wrap:wrap;gap:4px;justify-content:center;align-content:flex-start}
.o-free .fr-at{position:relative;margin-top:auto}
.o-free .fr-num{height:26px;display:flex;align-items:center;justify-content:center;white-space:nowrap}.o-free .fr-num b{font:400 21px/26px NS;color:var(--tx)}.o-free .fr-num>span{font-size:11px;color:var(--t2);margin-left:4px}
.o-free .fr-more{height:16px;text-align:center;font:600 12px/16px WS;color:var(--g);white-space:nowrap}.o-free .fr-more .m{color:var(--mu);font-weight:400}
.o-free .fr-pw{background:linear-gradient(160deg,#7c62b8,#241a3c)}.o-free .fr-pw b{position:absolute;left:50%;right:auto;bottom:-5px;transform:translateX(-50%);width:20px;padding:0;background:var(--bg);border:1px solid var(--bd2);border-radius:3px 3px 9px 9px;font:400 12px/15px NS;color:var(--tx);text-align:center}
.o-free .fr-ok{position:absolute;left:0;right:0;top:20px;display:flex;flex-direction:column;align-items:center;gap:3px;font:400 11px/13px WS;color:var(--mu)}.o-free .fr-ok svg{display:block}.o-free .fr-held .fr-seat:before{display:none}
.o-free .fr-foot span.fr-up{flex-basis:100%;text-align:center;margin:0}.o-free.s-padL .fr-foot span.fr-up{flex-basis:auto;margin-left:18px}
.o-free .fr-fan{display:flex;justify-content:center;height:52px}.o-free .fr-fan>span{position:relative}
.o-free .fr-act{position:absolute;left:0;right:0;bottom:4px;height:44px;text-align:center;font:600 12px/44px WS;color:var(--g)}
.o-free .fr-act.q{color:var(--mu);font-weight:400}.o-free .fr-act .v{color:var(--v)}.o-free .fr-act .m{color:var(--mu);font-weight:400}
.o-free .fr-duel{display:flex;flex-direction:column;align-items:center}
.o-free .fr-cols{display:flex;justify-content:center;align-items:flex-start}
.o-free .fr-col{position:relative;display:flex;flex-direction:column;align-items:center}
.o-free .fr-kw{height:16px;font:400 11px/14px WS;color:var(--mu)}
.o-free .fr-a{position:relative}.o-free .fr-a .cd .pt,.o-free .fr-tos .cd .pt,.o-free .fr-ask .cd .pt{font-size:12px;line-height:15px;padding:0 4px}
.o-free .fr-no{position:absolute;left:-6px;right:-6px;top:50%;margin-top:-10px;text-align:center;font:600 12px/20px WS;color:var(--tx);text-shadow:0 0 4px var(--bg),0 0 8px var(--bg),0 0 2px var(--bg);opacity:0;z-index:2}
.o-free .fr-seat{position:relative;margin-top:-6px;display:flex;justify-content:center;align-items:flex-end}
.o-free .fr-seat:before{content:"";position:absolute;left:4px;right:4px;top:6px;bottom:0;background:linear-gradient(color-mix(in srgb,var(--t2) 13%,transparent),transparent);border-radius:3px}
.o-free .fr-thr{position:absolute;left:0;right:0;top:22px;text-align:center;font:400 22px/28px NS;color:var(--tx)}
.o-free .fr-spot{position:relative;display:grid;z-index:1}.o-free .fr-spot>*{grid-area:1/1}
.o-free .fr-need{height:18px;font:600 11px/18px WS;color:var(--g);opacity:0}.o-free .fr-need.on{opacity:1}
.o-free .fr-foot{position:absolute;left:0;right:0;bottom:9px;display:flex;flex-wrap:wrap;gap:3px 4px;align-items:center;justify-content:center;font-size:11.5px;color:var(--mu)}.o-free .fr-foot span{margin-left:4px}.o-free .fr-foot .pt{display:none}
.o-free .fr-dim .fr-a .cd,.o-free .fr-dim .fr-seat{opacity:.32}.o-free .fr-dim .fr-no{opacity:1}
.o-free .fr-sel .fr-a .cd{box-shadow:0 0 0 1px var(--g),0 0 14px color-mix(in srgb,var(--g) 40%,transparent)}
.o-free .fr-st{height:54px;display:flex;align-items:center;gap:10px;padding:0 10px 0 14px;background:linear-gradient(var(--bg2),var(--sf));border-top:1px solid var(--bd)}
.o-free .fr-big{font:400 28px/34px NS;color:var(--tx);min-width:18px;text-align:center}.o-free .fr-big:empty{display:none}
.o-free .fr-w{flex:1;min-width:0;position:relative}.o-free .fr-w strong{display:block;font:400 14px/19px NS;color:var(--tx);white-space:nowrap}.o-free .fr-w>span{font-size:11.5px;line-height:15px;color:var(--t2)}.o-free .fr-w>span{display:block;white-space:nowrap}
.o-free .fr-step{display:flex;align-items:center;flex:none;opacity:0}.o-free .fr-step i{width:44px;height:44px;text-align:center;font:400 20px/43px WS;color:var(--t2)}.o-free .fr-step i[data-b=all]{font:600 13px/44px WS;color:var(--g);width:40px}.o-free .fr-step b{width:22px;text-align:center;font:400 20px/44px NS}
.o-free .fr-fold{flex:none;height:44px;border:1px solid var(--bd2);border-radius:22px;padding:0 10px;font:500 11.5px/42px WS;color:var(--t2)}
.o-free .fr-sq{display:inline-grid;justify-items:center}.o-free .fr-sq>*{grid-area:1/1}
.o-free .fr-w .fr-sq{justify-items:start}
.o-free .fr-groups{display:flex;justify-content:center;align-items:stretch;gap:9px}
.o-free .fr-g{display:flex;flex-direction:column;align-items:center}.o-free .fr-g h5{font:700 13px/20px NS;color:var(--t2)}
.o-free .fr-sep{width:1px;background:linear-gradient(transparent,var(--bd2) 25%,var(--bd2) 75%,transparent)}
.o-free .fr-clash .fr-g{padding-top:16px;gap:12px}.o-free .fr-top{display:flex;justify-content:center;align-items:flex-end;height:52px}.o-free .fr-top em{font-size:11px;color:var(--mu);line-height:14px}.o-free .fr-bot{display:flex;justify-content:center;margin-top:40px}
.o-free .fr-ask .fr-g{gap:5px;padding-top:2px}.o-free .fr-tos{display:flex;gap:8px;align-items:flex-end}
.o-free .fr-to{position:relative;display:flex;flex-direction:column;align-items:center;width:52px}.o-free .fr-to .fr-n{margin-top:3px;z-index:2;width:28px;height:28px;border-radius:14px;background:var(--bg);border:1px solid var(--bd2);text-align:center;font:400 17px/26px NS}.o-free .fr-to em{font-size:10.5px;line-height:16px;color:var(--mu);white-space:nowrap}
.o-free .fr-pl{width:46px;height:46px;border-radius:23px;border:1px solid var(--bd2);background:radial-gradient(circle at 50% 35%,var(--el),var(--bg2));text-align:center;font:700 13px/44px NS}
.o-free .fr-dead{position:absolute;left:50%;top:50%;width:12px;height:16px;margin:-8px 0 0 -6px;opacity:0;z-index:3}.o-free .fr-dead path{fill:none;stroke:var(--r);stroke-width:1.2;stroke-linecap:round}
.o-free .fr-cnt{position:absolute;left:50%;top:50%;margin:-10px 0 0 -10px;width:20px;height:20px;border-radius:10px;background:var(--bg);border:1px solid var(--g);color:var(--tx);font:400 13px/18px NS;text-align:center;opacity:0;z-index:3}
.o-free .fr-free{position:absolute;width:44px;height:18px;border-radius:9px;background:var(--g)}.o-free .fr-free:after{content:"";position:absolute;left:14px;right:14px;top:6px;height:6px;border:solid var(--bg);border-width:2px 0}
.o-free .fr-halo{position:absolute;width:52px;height:40px;border-radius:20px;background:radial-gradient(closest-side,color-mix(in srgb,var(--g) 60%,transparent),transparent)}
.o-free .fr-hit{box-shadow:0 0 0 1px var(--r),0 0 12px color-mix(in srgb,var(--r) 45%,transparent)}
.o-free .w320 .fr-f{padding-top:39px}.o-free .w320 .fr-st{padding:0 8px;gap:8px}.o-free .w320 .fr-foot{bottom:5px;font-size:11px}.o-free .w320 .fr-kw,.o-free .w320 .fr-need{height:14px;line-height:13px}.o-free .w320 .fr-dn{height:20px;gap:4px}.o-free .w320 .fr-dn span{font-size:9.5px}.o-free .w320 .fr-cs{gap:3px}.o-free .w320 .fr-more{height:14px;font-size:11px;line-height:14px}.o-free .w320 .fr-num{height:24px}.o-free .w320 .fr-num b{font-size:18px}.o-free .w320 .fr-num>span{font-size:10px;margin-left:3px}.o-free .w320 .fr-fan{height:40px}.o-free.s-padP .fr-more{height:24px;font-size:15px;line-height:24px}.o-free .w320 .fr-thr{top:12px;font-size:19px}.o-free .w320 .fr-see{padding:0 8px;height:38px;line-height:37px;font-size:11.5px}.o-free .w320 .tl{padding:0 8px;font-size:11px}
.o-free.s-padP .fr-see,.o-free.s-padL .fr-see{font-size:15px;padding:0 16px}.o-free.s-padP .fr-dn,.o-free.s-padL .fr-dn{height:32px}.o-free.s-padP .fr-dn b{font-size:19px;line-height:26px}.o-free.s-padP .fr-dn span{font-size:14px}.o-free.s-padP .fr-num{height:42px}.o-free.s-padP .fr-num b{font-size:32px;line-height:40px}.o-free.s-padP .fr-num>span,.o-free.s-padP .fr-act{font-size:15px}.o-free.s-padP .fr-fan{height:92px}.o-free.s-padP .fr-act{bottom:18px}.o-free.s-padP .fr-cs{gap:7px}
.o-free.s-padP .fr-w strong,.o-free.s-padL .fr-w strong{font-size:19px;line-height:24px}.o-free.s-padP .fr-w span,.o-free.s-padL .fr-w>span{font-size:14px;line-height:18px}.o-free.s-padL .fr-kw,.o-free.s-padL .fr-need,.o-free.s-padL .fr-foot{font-size:14px}.o-free.s-padL .fr-f .cd .pt{font-size:15px;line-height:19px;padding:0 6px}.o-free .w320 .fr-go{font-size:13px;line-height:15px}.o-free.s-padL .fr-thr{font-size:30px;top:34px}
`,
  scenes: {
    atk: { ...base, cls: 'lk', turn: 'gabo', label: 'Your turn 7 · Attackers', loop: 13500, mineRows: mine(10),
      over: doors([{ s: 'ana', up: 6, fan: fanAna(), total: 25 }, { s: 'beto', up: 7, fan: fanBeto(), total: 8 }, { s: 'caro', up: 6, more: EN.all, pw: true }]),
      strip: strip('', 'Who attacks, and whom?', 'Drag, or tap one and then a person', step), bar: btns('Don’t<br>attack', 'Attack') },
    blk: { ...base, cls: 'lk', turn: 'ana', acting: 'gabo', label: 'Ana’s turn 7 · Blockers', loop: 13000,
      over: duel(C2({ celebrant: { seat: [[B('viper')]] }, shinobi: { seat: [[B('shaman')], [B('hellkite')]] } }), { foot: FOOT }),
      strip: strip('8', 'gets through', 'of 17 · you’d be at 26'), bar: btns('No<br>blocks', 'Block') },
    blk2: { ...base, cls: 'lk', turn: 'ana', acting: 'gabo', label: 'Ana’s turn 7 · Blockers', loop: 12500, mark: gone('viper', 'hellkite'),
      over: duel(C2({ celebrant: { seat: [[B('viper')]], thr: '' }, shinobi: { seat: [[B('shaman'), B('mystic')], [B('hellkite')]] }, spirit: { seat: [[B('dragon', 2)]] } }), { foot: FOOT }),
      strip: strip('6', 'gets through', 'of 17 · you’d be at 28'), bar: btns('No<br>blocks', 'Block') },
    ask: { ...base, cls: 'lk', turn: 'gabo', acting: 'gabo', label: 'Your turn 7 · Damage', life: { gabo: 36 }, loop: 11500, mineRows: mine(), mark: SENT,
      over: ask(), strip: strip('', 'Already divided for you', 'First strike is over: Scout is gone, you gained 2'), bar: btns('Start<br>over', 'Deal damage') },
    dmg: { ...base, cls: 'lk', turn: 'gabo', label: 'Your turn 7 · Damage', loop: 11500, mineRows: mine(), mark: SENT,
      over: clash(), strip: strip('', 'First strike', 'Knight of Dawn hits before the rest'), bar: 'mine', barSub: 'to main 2' },
    'four-gabo': { ...base, cls: 'lk', turn: 'gabo', acting: 'ana', label: 'Your turn 7 · Blockers', still: true, mineRows: mine(), mark: SENT,
      over: doors([{ s: 'ana', up: 6, fan: fanAna(), total: 25 }, { s: 'beto', up: 7, fan: fanBeto(), total: 8 }, { s: 'caro', up: 6, more: `<span class="m">${EN.none}</span>`, pw: 'nor the planeswalker' }]),
      strip: strip('', 'Ana is choosing blockers', 'Then Beto. You see their blocks when they confirm'), bar: 'dim' },
    'four-ana': { ...base, viewer: 'ana', large: 'gabo', cls: 'lk', turn: 'gabo', acting: 'ana', label: 'Gabo’s turn 7 · Blockers', still: true, mark: gone('goldspanA', 'strix', 'a6', 'a8'),
      over: duel([{ k: 'atarka', kw: 'flying, trample', seat: [[B('goldspanA')], [B('strix')]], need: '1 tramples', cls: 'nd' }, { k: 'lathliss', kw: 'flying', thr: 6 }, { k: 'hellkite', kw: 'flying', thr: 6 }, { k: 'goblin', n: 7, seat: [[B('a6')], [B('a8')]], need: '5 get by', cls: 'nd' }], { foot: { cards: ['tyrant', 'knight'], text: 'Tyrant and Knight of Dawn go at Beto', up: 'Gabo 7 · Beto 7 · Caro 6' } }),
      strip: strip('18', 'gets through', 'of 25 · you’d be at 13'), bar: btns('No<br>blocks', 'Block') },
    'four-beto': { ...base, viewer: 'beto', large: 'gabo', cls: 'lk', turn: 'gabo', acting: 'ana', label: 'Gabo’s turn 7 · Blockers', still: true, mark: gone('b3'), mw: 40,
      over: duel([{ k: 'tyrant', kw: 'trample', seat: [[B('b3')]], need: '5 trample', cls: 'nd' }, { k: 'knight', kw: 'first strike', thr: 2 }], { aw: 74, bw: 48, gap: 34, foot: { cards: ['atarka', 'lathliss', 'hellkite', 'goblin'], text: 'Ten more go at Ana', up: 'Gabo 7 · Ana 6 · Caro 6' } }),
      strip: strip('7', 'gets through, as planned', 'Ana chooses first. Plan now, confirm next'), bar: btns('No<br>blocks', 'After Ana', true) },
    'four-caro': { ...base, viewer: 'caro', large: 'gabo', turn: 'gabo', acting: 'ana', label: 'Gabo’s turn 7 · Blockers', still: true, mw: 40,
      over: doors([{ s: 'gabo', up: 7, ghost: ['atarka', 'lathliss', 'hellkite', 'tyrant', 'knight'], left: { goblin: 3 }, act: '<span class="m">Attacking</span>' }, { s: 'ana', up: 6, fan: fanAna(), total: 25 }, { s: 'beto', up: 7, fan: fanBeto(), total: 8 }]),
      strip: strip('', 'You are not in this fight', 'Your cards still move as you like'), bar: 'dim' },
    lock: { viewer: 'gabo', large: 'ana', opp: 292, cw: 28, cls: 'lk', turn: 'ana', acting: 'gabo', label: 'Ana’s turn 7 · Blockers', loop: 14500, mark: { shinobi: 'tp', goldspanA: 'tp', celebrant: 'tp', spirit: 'tp', a7: 'tp', a10: 'tp' },
      over: duel(C2({ celebrant: { seat: [[B('tyrant')]] } }), { foot: FOOT }), strip: strip('', 'Your cards are held', 'Only for players in this fight'), bar: btns('No<br>blocks', 'Block') },
    cast: { ...base, cls: 'lk', turn: 'ana', acting: 'gabo', label: 'Ana’s turn 7 · After blocks', still: true, mineRows: [SEATS.gabo.creatures[0], ['knight', 'goblin', 'dragon'].map((k) => (k === 'goblin' ? { k, n: 10 } : k)), ...SEATS.gabo.rest], mark: gone('hellkite', 'mystic'),
      over: duel(C2({ celebrant: { held: true, thr: '', cls: 'fr-held' }, shinobi: { seat: [[B('mystic')], [B('hellkite', 1, { cls: 'fr-hit' })]], thr: '' }, spirit: { seat: [[B('dragon', 2)]], thr: '', need: '2 get by', cls: 'nd' } }), { foot: FOOT }),
      line: { tone: 'act', title: 'Ana casts Snuff Out', detail: 'It destroyed your Pit Viper. Now Hellkite. Answer, or pass.', button: 'Stack 1 ›' }, bar: 'pass' },
    small: { ...base, size: 'p320', lang: 'es', opp: 238, cls: 'lk', turn: 'gabo', label: 'Tu turno 7 · Atacantes', still: true, hand: false, mark: SENT, mineRows: mine().slice(0, 3),
      over: doors([{ s: 'ana', up: 6, fan: fanAna(), total: 25, more: '+ Todos aquí' }, { s: 'beto', up: 7, fan: fanBeto(), total: 8, more: '+ Todos aquí' }, { s: 'caro', up: 6, more: ES.all, pw: true }], { h: 238, w: 20, fw: 26, lap: -5, t: ES }),
      strip: strip('12', 'atacan', '25 a Ana · 8 a Beto', '<div class="fr-fold">Mano · 5 ⌃</div>'), bar: btns('No<br>atacar', 'Atacar<br>con 12') },
    padP: { ...base, size: 'ipadP', mw: 44, opp: 440, cls: 'lk', turn: 'gabo', label: 'Your turn 7 · Attackers', still: true, mineRows: mine(), mark: SENT,
      over: doors([{ s: 'ana', up: 6, fan: fanAna(), total: 25, flex: 1.35, more: '+ All here' }, { s: 'beto', up: 7, fan: fanBeto(), total: 8, more: '+ All here' }, { s: 'caro', up: 6, more: EN.all, pw: true }], { h: 440, w: 44, fw: 60, lap: -10 }),
      strip: strip('12', 'attackers', 'Tap one in the fight to bring it home'), bar: btns('Don’t attack', 'Attack with 12') },
    padL: { ...base, size: 'ipadL', opp: 316, mw: 40, hand: true, cls: 'lk', turn: 'ana', acting: 'gabo', label: 'Ana’s turn 7 · Blockers', still: true, mineRows: [SEATS.gabo.creatures.flat().map((k) => (k.k === 'dragon' ? { k: 'dragon' } : k)), SEATS.gabo.rest.flat()], mark: gone('viper', 'hellkite', 'mystic'),
      over: duel(C2({ celebrant: { seat: [[B('viper')]], thr: '' }, shinobi: { seat: [[B('mystic')], [B('hellkite')]], thr: '' }, spirit: { seat: [[B('dragon', 2)]], thr: '', need: '2 get by', cls: 'nd' } }), { h: 316, aw: 84, bw: 64, gap: 44, foot: FOOT }),
      strip: strip('6', 'gets through', 'of 17 · you’d be at 28'), bar: btns('No blocks', 'Block') },
  },
  mount(scene, h) {
    const $ = (s) => h.ph.querySelector(s), E = 'cubic-bezier(.4,0,.2,1)';
    h.ph.querySelectorAll('.nd .fr-need').forEach((e) => e.classList.add('on'));
    if (['four-gabo', 'four-ana', 'four-beto', 'four-caro', 'cast', 'small', 'padP', 'padL'].includes(scene)) {
      const words = {
        'four-gabo': '<b>Gabo</b> attacks. Each group stands under the person it goes at. The attacker’s cards are held.',
        'four-ana': '<b>Ana</b> chooses now: two creatures on Atarka, two on the Goblins. 18 of 25 still gets through.',
        'four-beto': '<b>Beto</b> is next. Beto can already plan, on that phone only; it is sent when the turn comes.',
        'four-caro': '<b>Caro</b> is only watching: who goes at whom is plain, and Caro’s own cards still move.',
        cast: 'Pit Viper was killed after blocking: Celebrant stays “blocked” and deals you nothing.',
        small: 'Smallest phone, attacking. The hand folds, and your lands slide just below.',
        padP: 'A tablet, choosing attackers: the same view with more air. “All here” sends whoever is left.',
        padL: 'A tablet on its side, choosing blockers. All your creatures stay in one row under the fight.',
      };
      h.say([{ t: 0, text: words[scene] }]); return;
    }
    /** Words that change: list [[t, html], …]; the last stays. */
    const seq = (el, list) => {
      if (!el) return; el.innerHTML = ''; const g = document.createElement('span'); g.className = 'fr-sq'; el.appendChild(g);
      list.forEach(([t, w], i) => { const s = document.createElement('span'); s.innerHTML = w; g.appendChild(s); const n = list[i + 1]; h.keys(s, [{ t: Math.max(0, t - 1), s: `opacity:${t ? 0 : 1}` }, { t: t + 140, s: 'opacity:1' }].concat(n ? [{ t: n[0], s: 'opacity:1' }, { t: n[0] + 120, s: 'opacity:0' }] : [])); });
    };
    /** Something on during some spans of time: [[from, to], …]. on / off: css. */
    const spans = (el, list, on, off) => h.keys(el, list.flatMap(([a, b]) => [{ t: a, s: off }, { t: a + 160, s: on }].concat(b ? [{ t: b, s: on }, { t: b + 160, s: off }] : [])));
    /** A copy in the fight arrives from its place at home. via: extra points [{ t, dx, dy }] are not needed: one straight trip. */
    const fly = (home, copy, t0, t1, lift) => {
      const el = h.card(copy), hm = h.card(home), d = h.delta(copy, home), s = hm.offsetWidth / el.offsetWidth, rest = el.style.transform || '';
      const from = `translate(${d.dx}px,${d.dy - (lift ? 7 : 0)}px) scale(${s}) ${rest ? 'rotate(0deg)' : ''}`;
      h.keys(el, [{ t: Math.max(0, t0 - 2), s: `opacity:0;transform:${from}` }, { t: t0, s: `opacity:1;transform:${from}` }, { t: t1, s: `opacity:1;transform:translate(0px,0px) scale(1) ${rest}` }], E);
    };
    /** Your card at home: lifts at tl (or not at all), leaves its place faint at tg. */
    const home = (k, tl, tg, back) => {
      const el = h.card(k), up = 'transform:translateY(-7px);box-shadow:0 0 0 1px var(--g),0 6px 14px rgba(0,0,0,.5);opacity:1', flat = 'transform:none;box-shadow:0 0 0 0 transparent;';
      const f = [{ t: 0, s: `${flat}opacity:1` }];
      if (tl != null) f.push({ t: tl, s: `${flat}opacity:1` }, { t: tl + 140, s: up }, { t: tg - 1, s: up }); else f.push({ t: tg - 1, s: `${flat}opacity:1` });
      f.push({ t: tg, s: `${flat}opacity:${back === 'stay' ? 1 : .2}` }); if (typeof back === 'number') f.push({ t: back - 1, s: `${flat}opacity:.2` }, { t: back, s: `${flat}opacity:1` });
      h.keys(el, f);
    };
    const drag = (t0, t1, a, b) => [{ t: t0 - 220, at: a }, { t: t0, at: a, down: true }, { t: t1, at: b, down: true }, { t: t1 + 140, at: b }];
    const big = $('.fr-big'), title = $('.fr-w strong'), sub = $('.fr-w>span'), go = $('.fr-go');
    const col = (k) => $(`[data-col="${k}"]`);
    /** While you hold a creature that cannot block fliers, those attackers fade and say why. */
    const refuse = (ks, list) => ks.forEach((k) => { spans(col(k).querySelector('.fr-a .cd'), list, 'opacity:.3', 'opacity:1'); spans(col(k).querySelector('.fr-no'), list, 'opacity:1', 'opacity:0'); });

    if (scene === 'atk') {
      const door = (s) => `[data-door="${s}"]`, act = (s) => $(`${door(s)} .fr-act`), glow = (s) => $(`${door(s)} .fr-glow`);
      home('atarka', 700, 2400); home('lathliss', 1250, 2400); home('hellkite', 1800, 2400); fly('hellkite', 'f-hellkite', 2400, 3200, true); fly('atarka', 'f-atarka', 2400, 3300, true); fly('lathliss', 'f-lathliss', 2400, 3260, true);
      home('goblin', 4200, 6700, 'stay'); fly('goblin', 'f-goblin', 6700, 7200, true);
      seq(h.card('goblin').querySelector('.pl'), [[0, '×10'], [6700, '×3']]);
      home('tyrant', null, 8000); fly('tyrant', 'f-tyrant', 8000, 8750); home('knight', 9400, 10000); fly('knight', 'f-knight', 10000, 10450, true);
      const n = (s, list, w) => { seq($(`${door(s)} .fr-num b`), list); h.show($(`${door(s)} .fr-num>span`), list[1][0]); };
      n('ana', [[0, ''], [3200, '18'], [7100, '25']]); n('beto', [[0, ''], [8700, '6'], [10400, '8']]);
      const lifted = [[700, '1'], [1250, '2'], [1800, '3']];
      seq(act('ana'), [[0, 'All here'], ...lifted.map(([t, k]) => [t, `Send ${k}`]), [2500, '']]);
      const more = (s) => $(`${door(s)} .fr-more`); const rest = [[4200, 'Send 1'], [4900, 'Send 10'], [5400, 'Send 9'], [5750, 'Send 8'], [6100, 'Send 7'], [6700, 'All here']];
      seq(act('beto'), [[0, 'All here'], ...lifted.map(([t, k]) => [t, `Send ${k}`]), [3200, 'All here'], ...rest, [8100, '']]);
      seq(more('ana'), [[0, ''], [3300, '+ All here'], ...rest.map(([t, w]) => [t, `+ ${w}`]), [9400, '+ Send 1'], [10000, '+ All here']]); seq(more('beto'), [[0, ''], [8700, '+ All here'], [9400, '+ Send 1'], [10000, '+ All here']]);
      seq(more('caro'), [[0, 'All here'], ...lifted.map(([t, k]) => [t, `Send ${k}`]), [3200, 'All here'], ...rest, [9400, 'Send 1'], [10000, 'All here']]);
      const held = [[700, 3200], [4200, 6700], [8000, 8750], [9400, 10000]];
      for (const s of ['ana', 'beto', 'caro']) spans(glow(s), held, 'opacity:1', 'opacity:0');
      spans($('.fr-step'), [[4200, 6700]], 'opacity:1', 'opacity:0'); seq($('.fr-step b'), [[0, '1'], [4900, '10'], [5400, '9'], [5750, '8'], [6100, '7']]);
      seq(title, [[0, 'Who attacks, and whom?'], [3200, '3 attack'], [4200, 'Goblins'], [6900, '10 attack'], [8700, '11 attack'], [10400, '12 attack']]);
      seq(sub, [[0, 'Drag, or tap one and then a person'], [3200, '18 at Ana'], [4200, 'How many go?'], [6900, '25 at Ana'], [8700, '25 at Ana · 6 at Beto'], [10400, '25 at Ana · 8 at Beto']]);
      seq(go.firstElementChild, [[0, 'Attack'], [3200, 'Attack with 3'], [6900, 'Attack with 10'], [8700, 'Attack with 11'], [10400, 'Attack with 12']]);
      h.keys(go, [{ t: 3200, s: 'background:#4b4320;color:#8b7f45' }, { t: 3340, s: 'background:var(--g);color:var(--bg)' }]);
      h.finger([...h.tap(700, 'atarka'), ...h.tap(1250, 'lathliss'), ...h.tap(1800, 'hellkite'), ...drag(2400, 3200, 'hellkite', 'f-hellkite'), ...h.tap(4200, 'goblin'), ...h.tap(4900, '[data-b="all"]'), ...h.tap(5400, '[data-b="less"]'), ...h.tap(5750, '[data-b="less"]'), ...h.tap(6100, '[data-b="less"]'), ...h.tap(6700, `${door('ana')} .fr-at`), ...drag(8000, 8750, 'tyrant', 'f-tyrant'), ...h.tap(9400, 'knight'), ...h.tap(10000, `${door('beto')} .fr-at`), ...h.tap(11600, '.fr-go')]);
      h.say([{ t: 0, text: '<b>1</b> Three opponents, side by side. Tap to lift creatures; drag one to Ana and all go.' }, { t: 4000, text: '<b>2</b> The pile: tap it, All, then − three times. Seven Goblins. Now tap Ana.' }, { t: 7700, text: '<b>3</b> Drag Tyrant straight to Beto. Or tap Knight, then tap Beto: the same thing.' }, { t: 11000, text: '<b>4</b> Each group stands under its target. Caro’s planeswalker is a target too. Attack with 12.' }]);
    }

    if (scene === 'blk') {
      home('viper', null, 900); fly('viper', 'b-viper', 900, 1700);
      home('shaman', null, 5000); fly('shaman', 'b-shaman', 5000, 5800); home('hellkite', null, 7000); fly('hellkite', 'b-hellkite', 7000, 7800);
      // Tyrant tries a flier, and is sent back
      home('tyrant', null, 2800, 4100);
      const L = h.layer(false, 32), c = h.card('tyrant').cloneNode(true), a = h.end('tyrant'), d = h.delta('tyrant', 'f-goldspanA'); c.setAttribute('data-k', 't-tyrant'); c.style.position = 'absolute'; c.style.left = `${a.x}px`; c.style.top = `${a.y}px`; c.style.animation = ''; L.appendChild(c);
      h.keys(c, [{ t: 2798, s: 'opacity:0;transform:none' }, { t: 2800, s: 'opacity:1;transform:none' }, { t: 3600, s: `opacity:1;transform:translate(${d.dx}px,${d.dy + 34}px) scale(1.3)` }, { t: 3750, s: `opacity:1;transform:translate(${d.dx}px,${d.dy + 34}px) scale(1.3)` }, { t: 4100, s: 'opacity:1;transform:none' }, { t: 4102, s: 'opacity:0;transform:none' }], E);
      refuse(['goldspanA', 'spirit'], [[900, 1700], [2800, 4300], [5000, 5800]]);
      seq(col('celebrant').querySelector('.fr-thr'), [[0, '4'], [1600, '']]); seq(col('shinobi').querySelector('.fr-thr'), [[0, '5'], [5600, '']]);
      spans(col('shinobi').querySelector('.fr-need'), [[5800, 7700]], 'opacity:1', 'opacity:0');
      seq(big, [[0, '17'], [1700, '13'], [7800, '8']]); seq(title, [[0, 'gets through']]);
      seq(sub, [[0, 'of 17 · you’d be at 17'], [1700, 'of 17 · you’d be at 21'], [7800, 'of 17 · you’d be at 26']]);
      seq(go.firstElementChild, [[0, 'Block'], [5800, 'Needs 1 more'], [7800, 'Block']]);
      h.keys(go, [{ t: 0, s: 'background:#4b4320;color:#8b7f45' }, { t: 1700, s: 'background:#4b4320;color:#8b7f45' }, { t: 1840, s: 'background:var(--g);color:var(--bg)' }, { t: 5800, s: 'background:var(--g);color:var(--bg)' }, { t: 5940, s: 'background:#4b4320;color:#8b7f45' }, { t: 7800, s: 'background:#4b4320;color:#8b7f45' }, { t: 7940, s: 'background:var(--g);color:var(--bg)' }]);
      const g = h.end('f-goldspanA');
      h.finger([...drag(900, 1700, 'viper', 'b-viper'), ...drag(2800, 3600, 'tyrant', { x: g.cx, y: g.cy + 34 }), ...drag(5000, 5800, 'shaman', 'b-shaman'), ...drag(7000, 7800, 'hellkite', 'b-hellkite')]);
      h.say([{ t: 0, text: '<b>1</b> What comes at you stands large, with its damage. Drop Pit Viper on Celebrant.' }, { t: 2600, text: '<b>2</b> Pick up Tyrant and the fliers fade and say why. Drop it there anyway: it goes home.' }, { t: 4800, text: '<b>3</b> Shaman on Shinobi: “1 more”, for menace.' }, { t: 6700, text: '<b>4</b> Hellkite joins, and Shinobi is blocked. 8 of the 17 still gets through.' }]);
    }

    if (scene === 'blk2') {
      // Shaman goes home, Mystic takes its place
      const sh = h.card('b-shaman'), d = h.delta('b-shaman', 'shaman'), s = h.card('shaman').offsetWidth / sh.offsetWidth;
      h.keys(sh, [{ t: 0, s: 'opacity:1;transform:none' }, { t: 1000, s: 'opacity:1;transform:none' }, { t: 1500, s: `opacity:1;transform:translate(${d.dx}px,${d.dy}px) scale(${s})` }, { t: 1502, s: `opacity:0;transform:translate(${d.dx}px,${d.dy}px) scale(${s})` }], E);
      h.keys(h.card('shaman'), [{ t: 0, s: 'opacity:.2' }, { t: 1499, s: 'opacity:.2' }, { t: 1500, s: 'opacity:1' }]);
      home('mystic', 2500, 3400); fly('mystic', 'b-mystic', 3400, 3850, true);
      home('dragon', 5000, 6500, 'stay'); fly('dragon', 'b-dragon', 6500, 6950, true);
      spans(h.card('dragon').querySelector('.pl'), [[6500]], 'opacity:0', 'opacity:1');
      const cnt = h.el('<u class="fr-cnt"></u>'); h.card('dragon').appendChild(cnt); seq(cnt, [[5000, '1'], [5600, '2']]); spans(cnt, [[5000, 6400]], 'opacity:1', 'opacity:0');
      refuse(['goldspanA', 'spirit'], [[2500, 3400]]);
      spans(col('shinobi').querySelector('.fr-need'), [[1100, 3750]], 'opacity:1', 'opacity:0'); col('shinobi').querySelector('.fr-thr').textContent = '';
      seq(col('spirit').querySelector('.fr-thr'), [[0, '4'], [6700, '']]); const sn = col('spirit').querySelector('.fr-need'); sn.textContent = '2 get by'; h.show(sn, 6950);
      seq(big, [[0, '8'], [1100, '13'], [3850, '8'], [6950, '6']]); seq(title, [[0, 'gets through'], [8600, 'Your blocks are set']]);
      seq(sub, [[0, 'of 17 · you’d be at 26'], [1100, 'of 17 · you’d be at 21'], [3850, 'of 17 · you’d be at 26'], [6950, 'of 17 · you’d be at 28'], [8600, '6 gets through · you’d be at 28']]);
      seq(go.firstElementChild, [[0, 'Block'], [1100, 'Needs 1 more'], [3850, 'Block'], [8600, 'Sent']]);
      const on = 'background:var(--g);color:var(--bg)', off = 'background:#4b4320;color:#8b7f45';
      h.keys(go, [{ t: 0, s: on }, { t: 1100, s: on }, { t: 1240, s: off }, { t: 3850, s: off }, { t: 3990, s: on }, { t: 8600, s: on }, { t: 8740, s: off }]);
      h.finger([...h.tap(1000, 'b-shaman'), ...h.tap(2500, 'mystic'), ...h.tap(3400, 'f-shinobi'), ...h.tap(5000, 'dragon'), ...h.tap(5600, 'dragon'), ...h.tap(6500, 'f-spirit'), ...h.tap(8500, '.fr-go')]);
      h.say([{ t: 0, text: '<b>5</b> Taps only. Tap Shaman where it stands and it goes home; Shinobi needs one more again.' }, { t: 2300, text: '<b>6</b> Tap Elvish Mystic, then Shinobi: it takes the empty place.' }, { t: 4700, text: '<b>7</b> A pile: two taps lift two Dragons. Tap the Spirits: two are blocked, two get by.' }, { t: 7600, text: '<b>8</b> 6 gets through and you’d be at 28. Block: it is sent.' }]);
    }

    if (scene === 'ask') {
      const n = (k) => $(`[data-to="${k}"] .fr-n`), to = (k) => `[data-to="${k}"]`;
      seq(n('strix'), [[0, '1'], [2600, '2'], [4700, '1']]); seq(n('ana'), [[0, '1'], [2600, '0'], [4700, '1']]);
      seq($(`${to('ana')} em`), [[0, 'tramples'], [6700, '<span style="color:var(--g)">lethal first</span>'], [8300, 'tramples']]);
      seq(sub, [[0, 'First strike is over: Scout is gone, you gained 2'], [2600, 'Atarka: 4, 2 and none to Ana'], [4700, 'Atarka: 4, 1 and 1 to Ana']]);
      h.finger([...h.tap(2600, 'b-strix'), ...h.tap(4700, `${to('ana')} .fr-pl`), ...h.tap(6700, `${to('ana')} .fr-pl`), ...h.tap(9200, '.fr-go')]);
      h.say([{ t: 0, text: '<b>1</b> First strike is over: Scout is gone, you are at 36. The rest is asked once, already divided.' }, { t: 2400, text: '<b>2</b> Tap the Strix: one more goes to it, taken from Ana. Tap Ana: it goes back.' }, { t: 6500, text: '<b>3</b> Tap Ana again: “lethal first”. The blockers must get enough to die first.' }, { t: 8900, text: '<b>4</b> Deal damage: Atarka and Tyrant are settled in the same tap.' }]);
    }

    if (scene === 'dmg') {
      const die = (k, t) => { const c = h.card(k), m = h.el('<i class="fr-dead"><svg width="12" height="16" viewBox="0 0 12 16"><path d="M6 1V15M2 5H10"/></svg></i>'); h.keys(c, [{ t, s: 'opacity:1' }, { t: t + 500, s: 'opacity:.3' }]); c.parentNode.style.position = 'relative'; const a = h.box(c), l = h.layer(false, 33); m.style.left = `${a.cx}px`; m.style.top = `${a.cy}px`; l.appendChild(m); h.show(m, t + 300); };
      const e1 = h.spark([{ from: 'f-knight', to: 'b-b5', n: 2, lethal: true }, { from: 'f-knight', to: 'me', n: 2, heal: true }], { t0: 800, step: 450, hold: 900 });
      die('b-b5', 2300); h.swap(h.lifeOf('me'), '36', e1);
      // the second beat: every fight at once; then the group nobody blocked, as one blow
      const T = 3300, a0 = h.spark([{ from: 'f-atarka', to: 'b-goldspanA', n: 4, lethal: true }, { from: 'f-atarka', to: 'b-strix', n: 1, lethal: true }, { from: 'f-atarka', to: 'p:ana', n: 1 }], { t0: T, step: 90, hold: 450 });
      h.spark([{ from: 'f-g2', to: 'b-a6', n: 1, lethal: true }, { from: 'f-g2', to: 'b-a8', n: 1, lethal: true }], { t0: T, step: 90, hold: 540 });
      const t1 = h.spark([{ from: 'f-tyrant', to: 'b-b3', n: 1, lethal: true }, { from: 'f-tyrant', to: 'p:beto', n: 5 }], { t0: T, step: 90, hold: 540 });
      const a = h.spark([{ from: 'b-goldspanA', to: 'f-atarka', n: 4, lethal: true }, { from: 'b-strix', to: 'f-atarka', n: 1, lethal: true }], { t0: a0 + 350, step: 90, hold: 700 });
      h.spark([{ from: 'b-a6', to: 'f-g2', n: 1, lethal: true }, { from: 'b-a8', to: 'f-g2', n: 1, lethal: true }], { t0: a0 + 350, step: 90, hold: 700 });
      h.spark([{ from: 'b-b3', to: 'f-tyrant', n: 4 }], { t0: a0 + 350, hold: 790 });
      ['b-goldspanA', 'b-strix', 'f-atarka', 'b-a6', 'b-a8', 'f-g2', 'b-b3'].forEach((k) => die(k, a + 500));
      const d = h.spark([{ from: 'f-hellkite', to: 'p:ana', n: 17 }], { t0: a + 900, hold: 1100 });
      seq(h.lifeOf('ana'), [[0, '31'], [a0, '30'], [d, '13']]); seq(h.lifeOf('beto'), [[0, '40'], [t1, '35']]);
      seq(title, [[0, 'First strike'], [3300, 'Everyone else'], [d + 900, 'Ana 13 · Beto 35 · you 36']]);
      seq(sub, [[0, 'Knight of Dawn hits before the rest'], [3300, 'Every fight at once'], [d + 900, 'You lose Atarka and 2 Goblins; they lose 6']]);
      const next = $('.br .go'); h.keys(next, [{ t: d + 900, s: 'opacity:.3' }, { t: d + 1100, s: 'opacity:1' }]);
      h.say([{ t: 0, text: '<b>1</b> First strike, a beat of its own: Knight kills Scout before it can hit back, and you gain 2.' }, { t: 3300, text: '<b>2</b> Then every fight at once. Strix’s deathtouch kills Atarka; 1 goes on to Ana, 5 to Beto.' }, { t: a + 500, text: '<b>3</b> The group nobody blocked hits as one: 17 to Ana, who is at 13.' }, { t: d + 900, text: '<b>4</b> The fallen stay faint for a moment, so you can still read the fight. Then the table returns.' }]);
    }

    if (scene === 'lock') {
      const under = ['.op .nm', '.op .lgb', '.op .sdb'].map($), fight = $('.fr-f'), seeT = $('.fr-see'), hand = h.box('.spl i');
      const L = h.layer(false, 4), T = h.layer(false, 34);
      const halo = h.el('<i class="fr-halo"></i>'); halo.style.left = `${hand.cx - 26}px`; halo.style.top = `${hand.cy - 20}px`; L.appendChild(halo); spans(halo, [[1000, 2400]], 'opacity:1', 'opacity:0');
      const free = h.el('<i class="fr-free"></i>'); free.style.left = `${hand.cx - 22}px`; free.style.top = `${hand.cy - 9}px`; L.appendChild(free); h.show(free, 9700);
      // the fight steps out and the whole table in, twice: for a look, and when combat ends
      const V = [[3700, 5700], [9700]]; under.forEach((e) => spans(e, V, 'opacity:1', 'opacity:0'));
      h.ph.querySelectorAll('.fr-cols,.fr-foot').forEach((e) => spans(e, V, 'opacity:0', 'opacity:1')); spans(seeT, [[3700, 5700], [9700]], 'opacity:0', 'opacity:1');
      const back = h.el('<div class="fr-see"><span>Back to the fight</span></div>'); fight.appendChild(back); spans(back, [[3700, 5700]], 'opacity:1', 'opacity:0');
      h.keys(under[0], [{ t: 0, s: 'opacity:0' }, { t: 9700, s: 'opacity:0' }, { t: 9860, s: 'opacity:1' }]);
      // a land will not move
      h.keys(h.card('l3'), [{ t: 900, s: 'transform:none' }, { t: 1150, s: 'transform:translate(5px,-3px)' }, { t: 1700, s: 'transform:translate(5px,-3px)' }, { t: 1850, s: 'transform:none' }], E);
      const l3 = h.end('l3'), l6 = h.end('l6');
      home('tyrant', null, 7000, 9700); fly('tyrant', 'b-tyrant', 7000, 7800); refuse(['goldspanA', 'spirit'], [[7000, 7800]]);
      seq(col('celebrant').querySelector('.fr-thr'), [[0, '4'], [7700, '']]);
      const dx = 22, dy = -(l6.h + 7); h.keys(h.card('l6'), [{ t: 10800, s: 'transform:none' }, { t: 11600, s: `transform:translate(${dx}px,${dy}px)` }], E);
      seq(title, [[0, 'Your cards are held'], [1000, 'Held until combat ends'], [3700, 'Just looking'], [5700, 'Your cards are held'], [9700, 'Your cards are free']]);
      seq(sub, [[0, 'Only for players in this fight'], [1000, 'A drag now means block, never move'], [3700, 'The fight waits where you left it'], [5700, 'In a fight, a drag means block'], [9700, 'A drag moves a card again']]);
      seq($('.op .tl'), [[0, 'Ana’s turn 7 · Blockers'], [9700, 'Ana’s turn 7 · Main phase 2']]);
      const off = 'background:#4b4320;color:#8b7f45', on = 'background:var(--g);color:var(--bg)'; h.keys($('.fr-go'), [{ t: 0, s: off }, { t: 7800, s: off }, { t: 7940, s: on }, { t: 9700, s: on }, { t: 9860, s: off }]);
      seq($('.fr-go>span'), [[0, 'Block'], [9700, 'Pass']]); seq($('.fr-no2'), [[0, 'No<br>blocks'], [9700, 'Pass<br>this turn']]);
      h.finger([...drag(900, 1700, 'l3', { x: l3.cx + 46, y: l3.cy - 40 }), ...h.tap(3600, '.fr-see'), ...h.tap(5600, '.fr-see'), ...drag(7000, 7800, 'tyrant', 'b-tyrant'), ...drag(10800, 11600, 'l6', { x: l6.cx + dx, y: l6.cy + dy })]);
      h.say([{ t: 0, text: '<b>1</b> You are in this fight, so your cards are held: a land won’t move, and the lock lights up.' }, { t: 3300, text: '<b>2</b> “Whole table” shows everything in one tap, and back. (Caro, not attacked, is never held.)' }, { t: 6700, text: '<b>3</b> In a fight a drag means one thing: this creature blocks that one.' }, { t: 9500, text: '<b>4</b> Combat ends: the lock opens, the table returns, and a drag moves a card again.' }]);
    }
  },
};

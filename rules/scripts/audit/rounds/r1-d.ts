// @ts-nocheck: a transcript script, run with tsx
import { Stage, play } from '../stage';
import { predefinedTokenDef } from '../../../engine/tokens';
import { altCosts } from '../../../engine/altCosts';
import { parseCost } from '../../../engine/mana';
import { autoPayment } from '../../../engine/manaSources';

/** One 'advance' with only what it asks answered: nothing on the stack is resolved. */
const step = (s: Stage, until: string) => { s.act({ kind: 'advance', seat: s.t.activeSeat, until: until as never }, `goes to ${until}`); s.replies(); return s; };
/** Pass until the top item has left the stack; what is asked afterwards is left open. */
const one = (s: Stage) => {
  const top = s.snap?.stack.items.at(-1)?.id;
  if (!top) { s.note('(nothing on the stack to resolve)'); return s; }
  for (let i = 0; top && i < 40 && !s.crashed && !s.snap?.stuck; i++) {
    if (!s.snap?.stack.items.some((x) => x.id === top)) break;
    if (s.snap.pending) { s.reply(); continue; }
    if (s.snap.stack.priority == null || !s.act({ kind: 'pass', seat: s.snap.stack.priority }, 'pass')) break;
  }
  return s;
};
const hand = (s: Stage, seat = 0) => s.note(`${s.t.players[seat].name} hand: ${s.t.players[seat].zones.hand.map((i) => s.name(i)).join(', ') || 'empty'}`);
const chars = (s: Stage, iid: string) => s.note(`${s.name(iid)} chars: ${JSON.stringify(s.chars(iid))}`);
const zone = (s: Stage, seat: number, z: string) => s.note(`${s.t.players[seat].name} ${z}: ${s.t.players[seat].zones[z].map((i) => s.name(i)).join(', ') || 'empty'}`);
const mana = (s: Stage, when: string) => s.note(`unspent mana ${when}: pool ${JSON.stringify(s.snap?.pool?.['0'] ?? {})}; tied ${JSON.stringify(s.snap?.tied?.['0'] ?? [])}`);
const on = (s: Stage, name: string, seat = 0) => s.find(name, seat as never, 'battlefield');
const commander = (s: Stage, name: string, seat = 0) => { const i = on(s, name, seat); s.t = { ...s.t, cards: { ...s.t.cards, [i]: { ...s.t.cards[i], commander: true } } }; s.note(`setup: ${name} marked as a commander`); return i; };
const attach = (s: Stage, what: string, to: string, seat = 0) => s.setup({ type: 'attach', seat: seat as never, iid: what, to });
const counters = (s: Stage, iid: string, kind: string, delta: number, seat = 0) => s.setup({ type: 'counter', seat: seat as never, iid, kind, delta });
const tokens = (s: Stage, name: string, count: number, seat = 0) => s.setup({ type: 'token_create', seat: seat as never, def: predefinedTokenDef(name)!, count });
const pays = (s: Stage, cost: string, seat = 0) => { const got = autoPayment({ table: s.t, overlay: s.snap!.overlay }, s.behaviourOf, seat as never, parseCost(cost), { pool: s.snap!.pool?.[String(seat)], tied: s.snap!.tied?.[String(seat)] }); s.note(`the pay sheet proposes for ${cost}: ${got ? got.map((g) => `${s.name(g.iid)} #${g.index} ${g.color ?? ''}`).join(', ') || 'floating mana' : 'nothing'}`); return got; };
const blockQ = /block with which/i;
const offered = (s: Stage, name: string, seat = 0) => s.note(`alternative costs offered for ${name}: ${JSON.stringify(altCosts({ table: s.t, overlay: s.snap!.overlay }, s.behaviourOf, seat as never, s.findAny(name, seat as never)).map((a) => [a.alt, a.label, a.mana]))}`);
const damage = (s: Stage) => s.note(`marked damage: ${JSON.stringify(Object.entries((s.snap?.overlay as any)?.damage ?? {}).map(([i, n]) => [s.name(i), i, n]))}`);
const poison = (s: Stage) => s.note(`poison: ${JSON.stringify(s.t.players.map((p) => [p.name, p.life, (p as any).poison ?? (p as any).counters]))}`);

play({
  'R1-083': () => {
    const s = new Stage('R1-083', [{ battlefield: ['Yedora, Grave Gardener', 'Spore Frog'], hand: ['Guildless Commons'] }, {}, {}]);
    commander(s, 'Yedora, Grave Gardener');
    const frog = on(s, 'Spore Frog');
    s.will(/Yedora|face down/i, true);
    s.use(frog, 0); s.show('Frog sacrificed, triggers'); one(s); s.show("Yedora's trigger resolved"); one(s); s.show('prevention resolved');
    s.note(`Frog zone ${s.zoneOf(frog)}, faceDown ${s.t.cards[frog].faceDown}`);
    if (s.zoneOf(frog) === 'battlefield') chars(s, frog);
    const got = pays(s, '{G}');
    const src = got?.find((g) => g.iid === frog);
    s.note('tapping the face-down Frog for mana');
    s.act({ kind: 'activate', seat: 0, iid: frog, index: src?.index ?? 0, color: 'G', pay: { sources: [] } as never }, 'taps the face-down Frog for mana'); s.replies(); mana(s, 'after tapping'); s.show('mana kept');
    s.will(/Guildless|return/i, [frog]);
    s.land('Guildless Commons'); s.show("Commons played, trigger"); one(s); s.show('Commons trigger resolved'); hand(s); chars(s, frog); mana(s, 'after the trigger');
    s.put(frog, 0, {}, { pay: [] }); s.settle(); s.show('Spore Frog cast again'); mana(s, 'after the cast');
    s.attack(['Yedora, Grave Gardener']); s.to('main2'); s.show('after damage');
  },
  'R1-084': () => {
    const s = new Stage('R1-084', [{ battlefield: ['The Earth Crystal', 'Lab Bear', ...Array(9).fill('Forest')], hand: ['Solid Ground'] }, {}]);
    const fs = s.all('Forest'), land = fs[0], bear = on(s, 'Lab Bear');
    s.note(`Solid Ground cost: ${JSON.stringify(s.cost(s.find('Solid Ground', 0, 'hand'), 0)?.lines)}; "the land" is the first Forest ${land}`);
    s.will(/target for Solid Ground/i, [land]);
    s.will(/which.*first|apply first|order|replacement/i, /Solid Ground/, 0, true);
    s.put('Solid Ground', 0, {}, { pay: ['Forest', 'Forest', 'Forest'] }); one(s); s.show("Solid Ground in, trigger"); one(s); s.show('earthbend resolved'); chars(s, land);
    const c = on(s, 'The Earth Crystal');
    s.abilities(c);
    s.will(/target.*Earth Crystal|Earth Crystal.*target/i, [land, bear]); s.will(/divide/i, { divide: [1, 1] });
    s.use(c, 2, 0, { pay: Array(6).fill('Forest') }); s.show('Crystal ability activated'); one(s); s.show('Crystal ability resolved'); chars(s, land); chars(s, bear);
    s.note('does the animated land still tap for mana: untap it by hand and ask the pay sheet');
    s.setup({ type: 'tap', seat: 0, iids: [land], tapped: false }); pays(s, '{G}'); s.abilities(land);
  },
  'R1-085': () => {
    const s = new Stage('R1-085', [{ battlefield: ['Magda, Brazen Outlaw', 'Mountain', 'Mountain'], library: ['Forest', 'Forest', 'Reckoner Bankbuster'] }, {}]);
    tokens(s, 'Treasure', 4);
    s.will(blockQ, [], 1, true);
    s.attack(['Magda, Brazen Outlaw']); s.show("Magda attacks, trigger"); one(s); s.show('trigger resolved');
    s.abilities('Magda, Brazen Outlaw'); 
    const ts = () => s.t.players[0].zones.battlefield.filter((i) => s.name(i) === 'Treasure');
    s.will(/sacrifice/i, (q) => (q.kind === 'choose_objects' ? q.among.slice(0, 5) : true) as never);
    s.will(/search/i, ['Reckoner Bankbuster']);
    s.use('Magda, Brazen Outlaw', 2); s.show('Magda ability on the stack'); mana(s, 'after the sacrifice'); one(s); s.show('search resolved');
    const b = s.all('Reckoner Bankbuster')[0];
    if (b) { chars(s, b); s.abilities(b); s.use(b, 1, 0, { pay: ['Mountain', 'Mountain'] }); s.show('draw ability on the stack'); one(s); s.show('draw resolved'); hand(s); }
    s.to('main2'); s.show('damage');
  },
  'R1-086': () => {
    const s = new Stage('R1-086', [{ battlefield: ['Shiny Impetus', 'Mountain', 'Mountain', 'Plains'], hand: ['Take the Bait'] }, { battlefield: ['Lab Bear', 'Lab Dragon'] }]);
    const bear = on(s, 'Lab Bear', 1), dragon = on(s, 'Lab Dragon', 1);
    attach(s, on(s, 'Shiny Impetus'), bear);
    s.note('setup: the line starts on Opp turn; going there through your turn');
    s.to('next_turn'); s.show("Opp's turn");
    s.will(blockQ, [], 0, true);
    step(s, 'beginning_of_combat');
    s.attack([[bear, 0], [dragon, 0]]); s.show("attack, Impetus trigger"); one(s); s.show('trigger resolved'); s.note(`step ${s.t.step}`);
    s.act({ kind: 'hold', seat: 0 }, 'holds priority');
    if (s.snap?.stack.priority === 1) s.act({ kind: 'pass', seat: 1 }, 'pass');
    s.put('Take the Bait', 0, {}, { pay: ['Mountain', 'Mountain', 'Plains', 'Treasure:W'] }); s.show('Take the Bait cast'); one(s); s.show('Take the Bait resolved (the engine runs on through combat by itself once the stack is empty)');
    s.note(`first combat is over; step ${s.t.step}; You at ${s.t.players[0].life}; question: ${s.question?.text ?? 'none'}`);
    s.note('Opp tries to attack with nobody'); s.reply([]); s.show('after trying nobody');
    s.note('Opp tries to attack with the Bear only'); if (/attack You with which/i.test(s.question?.text ?? '')) s.reply([bear]); else s.note('the attack question is not open any more');
    s.show('after trying the Bear only');
    s.note('Opp attacks with both'); if (/attack You with which/i.test(s.question?.text ?? '')) s.reply([bear, dragon]); else s.note('the attack question is not open any more');
    s.show('second attack'); if (s.snap?.stack.items.length) one(s); s.show('second Impetus trigger resolved'); s.to('end'); s.show('end of turn: end step');
  },
  'R1-087': () => {
    const s = new Stage('R1-087', [{ battlefield: ['Captain Howler, Sea Scourge', ...Array(6).fill('Island')], hand: ['Variable Chaser // Arc of Fortune', 'Island', 'Mountain'] }, { hand: ['Forest', 'Forest', 'Forest'] }]);
    s.will(blockQ, [], 1, true);
    s.put('Variable Chaser // Arc of Fortune', 0, {}, { pay: ['Island', 'Island', 'Island'] }); s.settle(); s.show('Chaser in'); zone(s, 0, 'exile');
    const ch = s.t.players[0].zones.battlefield.find((i) => s.name(i).startsWith('Variable Chaser'));
    s.will(/Arc of Fortune.*discard|discard.*draw/i, true, 0); s.will(/Arc of Fortune.*discard|discard.*draw/i, false, 1);
    s.will(/target for Captain Howler/i, ['Captain Howler, Sea Scourge']);
    s.note('the copy of Arc of Fortune is cast through the prepared Chaser on the battlefield');
    s.put(ch, 0, {}, { pay: ['Island', 'Island', 'Island'] });
    s.show('Arc cast'); one(s); s.show('prowess resolved'); chars(s, ch); one(s); s.show('Arc resolved'); hand(s); hand(s, 1);
    one(s); s.show("Howler's trigger resolved"); chars(s, on(s, 'Captain Howler, Sea Scourge'));
    s.note('trying to cast Arc again'); s.act({ kind: 'cast', seat: 0, iid: ch, pay: { self: true } }, 'tries to cast Arc of Fortune again from the Chaser'); s.replies();
    zone(s, 0, 'exile');
    s.attack(['Captain Howler, Sea Scourge']); s.show('combat'); s.to('main2'); s.show('after combat'); hand(s); zone(s, 0, 'exile'); zone(s, 0, 'graveyard');
  },
  'R1-088': () => {
    const s = new Stage('R1-088', [{ battlefield: ['Restless Vinestalk', ...Array(4).fill('Forest'), ...Array(4).fill('Island'), 'Lab Bear', 'Rancor'], hand: ["Estrid's Invocation"] }, {}]);
    const bear = on(s, 'Lab Bear'), v = on(s, 'Restless Vinestalk'), r = on(s, 'Rancor');
    attach(s, r, bear);
    s.will(blockQ, [], 1, true);
    s.abilities(v);
    s.use(v, 2, 0, { pay: ['Forest', 'Island', 'Forest', 'Forest', 'Forest'] }); s.settle(); s.show('animated'); chars(s, v);
    s.will(/cop(y|ies)/i, ['Rancor']); s.will(/enchant|attach/i, ['Restless Vinestalk']);
    s.put("Estrid's Invocation", 0, {}, { pay: ['Island', 'Island', 'Island'] }); s.settle(); s.show('Invocation resolved'); chars(s, v); chars(s, bear);
    s.will(/target for Restless Vinestalk/i, ['Lab Bear']);
    s.attack([v, bear]); s.show('attack trigger'); one(s); s.show('trigger resolved'); chars(s, v); chars(s, bear);
    s.to('main2'); s.show('damage');
    s.to('end'); s.show('end step');
    s.to('next_turn'); s.show('after cleanup'); hand(s); zone(s, 0, 'graveyard');
  },
  'R1-089': () => {
    const s = new Stage('R1-089', [{ battlefield: ['Weathered Sentinels', 'Lab Bear', ...Array(6).fill('Forest')], hand: ['Towering Titan'] }, { battlefield: ['Lab Bear'] }]);
    const sen = on(s, 'Weathered Sentinels'), mine = on(s, 'Lab Bear'), theirs = on(s, 'Lab Bear', 1);
    s.will(blockQ, [], 0, true); s.will(blockQ, [], 1, true);
    s.note('setup: the line starts on Opp turn; going there through your turn (Sentinels do not attack)');
    s.to('next_turn'); s.show("Opp's turn");
    step(s, 'beginning_of_combat'); s.attack([[theirs, 0]]); s.to('main2'); s.show('Opp attacked');
    s.to('next_turn'); s.show('your turn'); hand(s);
    s.attack([sen]); s.show("Sentinels attack, trigger"); one(s); s.show('trigger resolved'); chars(s, sen);
    s.to('main2'); s.show('damage');
    s.put('Towering Titan', 0, {}, { pay: Array(6).fill('Forest') }); s.settle(); s.show('Titan in');
    const tt = s.all('Towering Titan')[0]; if (tt) { chars(s, tt); s.abilities(tt);
      s.note('trying to sacrifice the Lab Bear (the Bear is named for any sacrifice question)');
      s.will(/sacrifice/i, [mine]);
      s.use(tt, 1); s.show('after activating'); 
      s.note('activating a second time with the Lab Bear as the only other creature');
      s.use(tt, 1); if (s.snap?.pending) s.act({ kind: 'cancel', seat: 0 }, 'cancel'); s.show('after the second activation attempt');
      one(s); s.show('ability resolved'); chars(s, tt); chars(s, theirs); if (s.zoneOf(mine) === 'battlefield') chars(s, mine);
    }
  },
  'R1-090': () => {
    const s = new Stage('R1-090', [{ battlefield: ['Archon of Cruelty'] }, { battlefield: ['Rampant Rejuvenator', 'Rancor', 'Lab Elf'], hand: ['Swamp'] }]);
    const rr = on(s, 'Rampant Rejuvenator', 1);
    counters(s, rr, '+1/+1', 2, 1); attach(s, on(s, 'Rancor', 1), rr, 1); chars(s, rr);
    s.will(blockQ, [], 1, true); s.will(/target for Archon/i, ['p1']);
    s.will(/sacrifice/i, ['Rampant Rejuvenator']);
    s.will(/order your triggers/i, (q) => (q.kind === 'order_items' ? [...q.items].sort((a, b) => Number(/Rejuvenator|search|basic/i.test(a.label)) - Number(/Rejuvenator|search|basic/i.test(b.label))).map((i) => i.id) : []) as never, 1);
    s.will(/discard/i, ['Swamp']); s.will(/search/i, ['Forest', 'Forest', 'Forest', 'Forest'], 1);
    s.attack(['Archon of Cruelty']); s.show("Archon trigger"); one(s); s.show('Archon trigger resolved'); zone(s, 1, 'hand'); zone(s, 1, 'graveyard');
    s.replies(); s.show("Opp's triggers on the stack"); one(s); s.show('top resolved'); one(s); s.show('next resolved'); zone(s, 1, 'hand');
    s.to('main2'); s.show('damage'); zone(s, 1, 'hand'); hand(s);
  },
  'R1-091': () => {
    const s = new Stage('R1-091', [{ battlefield: [...Array(5).fill('Mountain'), ...Array(3).fill('Forest'), 'Lab Bear', 'Lab Elf'], hand: ['Rain of Riches', 'Horizon Explorer'], library: ['Mountain', 'Rampant Growth'] }, {}, {}]);
    s.will(blockQ, [], 1, true); s.will(blockQ, [], 2, true);
    s.put('Rain of Riches', 0, {}, { pay: Array(5).fill('Mountain') }); s.settle(); s.show('Rain resolved, Treasures');
    s.will(/cast Rampant Growth/i, ['Rampant Growth']); s.will(/search/i, ['Forest']);
    s.put('Horizon Explorer', 0, {}, { pay: ['Treasure:G', 'Forest', 'Forest'] }); s.show('Explorer cast, cascade'); one(s); s.show('cascade resolved'); one(s); s.show('Rampant Growth resolved'); one(s); s.show('Explorer resolved');
    s.note(`library bottom 3: ${s.t.players[0].zones.library.slice(-3).map((i) => s.name(i)).join(', ')}`);
    s.act({ kind: 'hold', seat: 0, mode: 'all' }, 'holds priority');
    s.attack([['Lab Bear', 1], ['Lab Elf', 2]]); s.show("attack, Explorer's triggers");
    for (let i = 0; i < 2 && s.snap?.stack.items.length; i++) { one(s); s.show(`after trigger ${i + 1}`); }
    s.note(`step ${s.t.step}`);
    const l = s.all('Lander')[0];
    if (l) { s.abilities(l); s.will(/search/i, ['Forest']); s.use(l, 0, 0, { pay: ['Treasure', 'Forest'] }); s.show('Lander activated'); one(s); s.show('Lander resolved'); } else s.note('no Lander');
    s.act({ kind: 'hold', seat: 0, on: false }, 'stops holding');
    s.to('main2'); s.show('after damage');
  },
  'R1-092': () => {
    const s = new Stage('R1-092', [{ battlefield: ['Gisela, Blade of Goldnight', 'Lab Bear', ...Array(5).fill('Mountain')], hand: ['Blasphemous Act'] }, { battlefield: ['Lab Bear', 'Lab Dragon'] }]);
    counters(s, on(s, 'Lab Bear'), '+1/+1', 5); counters(s, on(s, 'Lab Bear', 1), '+1/+1', 14, 1);
    s.note(`Act cost: ${JSON.stringify(s.cost(s.find('Blasphemous Act', 0, 'hand'), 0)?.lines)}`); s.show('before');
    s.will(/appl|which.*first|order/i, (q) => 0, undefined, true);
    s.put('Blasphemous Act', 0, {}, { pay: Array(5).fill('Mountain') }); s.settle(); s.show('after the Act');
    const b = s.all('Lab Bear')[0]; if (b) { chars(s, b); s.note(`marked damage by card id (yours is ${b}): ${JSON.stringify((s.snap?.overlay as any)?.damage ?? (s.snap?.overlay as any)?.marked ?? Object.keys(s.snap?.overlay ?? {}))}`); }
  },
  'R1-093': () => {
    // (Rewritten 2026-12-28: the script leaned on the "Deal combat damage" button, which the game no longer has, to stop here. You keep holding after you pass, so the table stops once Ambusher is there.)
    const s = new Stage('R1-093', [{ battlefield: ['Packsong Pup', ...Array(4).fill('Forest')], hand: ['Nightpack Ambusher'] }, { battlefield: ['Lab Bear'] }]);
    const pup = on(s, 'Packsong Pup'), bear = on(s, 'Lab Bear', 1);
    s.note('setup: the line starts on Opp turn; going there through your turn');
    s.to('next_turn'); s.show("Opp's turn");
    s.will(blockQ, [pup], 0); s.will(/blocks which attacker/i, /Lab Bear/, 0);
    step(s, 'beginning_of_combat');
    s.stays(0);
    s.attack([[bear, 0]]);
    for (let i = 0; i < 6 && !(s.t.step === 'declare_blockers' && s.snap?.stack.priority === 0); i++) { if (s.snap?.pending) s.reply(); else if (s.snap?.stack.priority != null) s.act({ kind: 'pass', seat: s.snap.stack.priority }, 'pass'); else step(s, 'declare_blockers'); }
    s.show('after blocks');
    s.put('Nightpack Ambusher', 0, {}, { pay: Array(4).fill('Forest') }); s.show('Ambusher cast'); one(s); s.show('Ambusher resolved'); chars(s, pup); const am = s.all('Nightpack Ambusher')[0]; if (am) chars(s, am);
    s.act({ kind: 'hold', seat: 0, on: false }, 'stops holding');
    s.to('main2'); s.show('after damage and triggers');
    s.to('end'); s.show("Opp's end step");
    s.will(/attack/i, []);
    s.to('next_turn'); s.show('your turn'); s.land('Forest'); step(s, 'end'); s.show("your end step, Ambusher's trigger"); one(s); s.show('trigger resolved'); const w = s.all('Wolf')[0]; if (w) chars(s, w);
  },
  'R1-094': () => {
    const s = new Stage('R1-094', [{ battlefield: ['Impact Tremors', 'Torbran, Thane of Red Fell', ...Array(5).fill('Mountain')], hand: ['Burn Down the House'] }, { battlefield: ['Lab Bear'] }]);
    s.will(/order your triggers/i, (q) => (q.kind === 'order_items' ? q.items.map((i) => i.id) : []) as never, 0, true);
    s.will(/Burn Down the House/i, /Devil|token/i);
    s.put('Burn Down the House', 0, {}, { pay: Array(5).fill('Mountain') }); s.show('cast'); one(s); s.show('Burn resolved, Tremors triggers'); 
    for (let i = 0; i < 3 && s.snap?.stack.items.length; i++) { one(s); s.show(`after Tremors ${i + 1}`); }
    s.will(blockQ, ['Lab Bear'], 1); s.will(/blocks which attacker/i, /Devil/, 1); s.will(/target for Devil/i, ['p1']);
    s.attack(['Devil', 'Devil', 'Devil']); s.show('combat'); 
    if (s.snap?.stack.items.length) { one(s); s.show("after the dead Devil's trigger"); }
    s.to('main2'); s.show('after combat');
  },
  'R1-095': () => {
    const s = new Stage('R1-095', [{ battlefield: ['Inferno Titan', ...Array(3).fill('Mountain')] }, { battlefield: ['Combustible Gearhulk', 'Lab Elf'] }]);
    const t = on(s, 'Inferno Titan'), g = on(s, 'Combustible Gearhulk', 1), e = on(s, 'Lab Elf', 1);
    s.will(/target for Inferno Titan/i, [g, e]); s.will(/divide/i, (q) => (q.kind === 'divide' ? q.parts.map((p) => (/Gearhulk/.test(p.label) ? 2 : 1)) : 0) as never);
    s.will(blockQ, [g], 1); s.will(/blocks which attacker/i, /Titan/, 1);
    s.attack([t]); s.show('attack trigger'); one(s); s.show('trigger resolved'); s.note(`Gearhulk damage: ${JSON.stringify(s.chars(g))}`);
    s.act({ kind: 'hold', seat: 0, mode: 'all' }, 'holds priority');
    for (let i = 0; i < 6 && !(s.t.step === 'declare_blockers' && s.snap?.stack.priority === 0); i++) { if (s.snap?.pending) s.reply(); else if (s.snap?.stack.priority != null) s.act({ kind: 'pass', seat: s.snap.stack.priority }, 'pass'); else step(s, 'declare_blockers'); }
    s.show('after blocks');
    s.abilities(t);
    for (let i = 0; i < 3; i++) { s.use(t, 0, 0, { pay: ['Mountain'] }); }
    s.show('three pumps on the stack'); one(s); one(s); one(s); s.show('pumps resolved'); chars(s, t);
    s.act({ kind: 'hold', seat: 0, on: false }, 'stops holding');
    s.to('main2'); s.show('after damage'); s.note(`marked damage: ${JSON.stringify((s.snap?.overlay as any)?.damage ?? (s.snap?.overlay as any)?.marked ?? Object.keys(s.snap?.overlay ?? {}))}`);
  },
  'R1-096': () => {
    const s = new Stage('R1-096', [{ battlefield: ['Tempestra, Dame of Games', 'Tireless Tracker', 'Mountain', 'Mountain', 'Forest', 'Forest'], hand: ['Forest'] }, {}]);
    tokens(s, 'Clue', 1);
    s.will(blockQ, [], 1, true); s.will(/order your triggers/i, (q) => (q.kind === 'order_items' ? q.items.map((i) => i.id) : []) as never, 0, true);
    const tp = on(s, 'Tempestra, Dame of Games'), tr = on(s, 'Tireless Tracker');
    s.abilities(tp); s.will(/target for Tempestra/i, [tr]); s.will(/sacrifice/i, ['Clue']);
    s.use(tp, 0, 0, { pay: ['Mountain', 'Mountain', 'Forest'] }); if (!s.snap?.stack.items.length) s.use(tp, 1, 0, { pay: ['Mountain', 'Mountain', 'Forest'] });
    s.show('Tempestra activated'); one(s); s.show('top resolved'); chars(s, tr); one(s); s.show('next resolved'); s.settle();
    const tok = s.all('Tireless Tracker').find((i) => i !== tr); if (tok) chars(s, tok);
    s.land('Forest'); s.show('land, landfall'); s.settle(); s.show('landfall resolved');
    const clue = s.all('Clue')[0];
    s.will(/sacrifice/i, ['Clue']); s.use(clue, 0, 0, { pay: ['Forest', 'Forest'] }); s.show('Clue sacrificed'); s.settle(); s.show('all resolved'); chars(s, tr); if (tok) chars(s, tok); hand(s);
    if (tok) s.attack([tok]); s.to('main2'); s.show('after combat');
    s.to('end'); s.show('end step'); s.settle(); s.show('end step resolved');
  },
  'R1-097': () => {
    const s = new Stage('R1-097', [{ battlefield: ['Thermopod', 'Spiteful Prankster', 'Lab Elf', 'Lab Bear', 'Skullclamp', 'Mountain'] }, {}]);
    const th = on(s, 'Thermopod'), pr = on(s, 'Spiteful Prankster'), elf = on(s, 'Lab Elf'), bear = on(s, 'Lab Bear'), sk = on(s, 'Skullclamp');
    s.will(/order your triggers/i, (q) => (q.kind === 'order_items' ? q.items.map((i) => i.id) : []) as never, 0, true);
    s.will(/target for Spiteful/i, ['p1'], 0, true); s.will(/target for Skullclamp/i, [elf]);
    s.abilities(sk); s.abilities(th);
    s.use(sk, 2, 0, { pay: ['Mountain'] }); s.show('equip on the stack'); s.settle(); s.show('Elf equipped, dies, triggers resolved'); hand(s);
    s.will(/sacrifice/i, [bear]);
    s.use(th, 1, 0, { pay: 'self' }); s.show('Bear sacrificed'); mana(s, 'after the sacrifice'); s.settle(); s.show('Prankster trigger resolved'); mana(s, 'after trigger');
    s.will(/target for Skullclamp/i, [pr]);
    s.use(sk, 2, 0); s.show('equip Prankster'); mana(s, 'after paying the equip'); s.settle(); s.show('equipped'); chars(s, pr);
    s.will(/sacrifice/i, [pr]);
    s.use(th, 1, 0, { pay: 'self' }); s.show('Prankster sacrificed'); s.settle(); s.show('Skullclamp resolved'); hand(s); mana(s, 'now');
    pays(s, '{S}'); s.use(th, 0, 0, { pay: [] }); s.show('snow ability'); mana(s, 'right after paying {S}'); s.settle(); s.show('end'); chars(s, th); mana(s, 'at the end');
  },
  'R1-098': () => {
    const s = new Stage('R1-098', [{ battlefield: ['Kitt Kanto, Mayhem Diva', 'Lab Bear', 'Lab Dragon', 'Forest', 'Forest', 'Plains', 'Plains'], hand: ['Triumph of the Hordes', 'Flawless Maneuver'] }, { battlefield: ['Lab Dragon'] }, {}]);
    commander(s, 'Kitt Kanto, Mayhem Diva');
    const bear = on(s, 'Lab Bear'), drag = on(s, 'Lab Dragon'), od = on(s, 'Lab Dragon', 1), kitt = on(s, 'Kitt Kanto, Mayhem Diva');
    s.put('Triumph of the Hordes', 0, {}, { pay: ['Forest', 'Forest', 'Plains', 'Plains'] }); s.settle(); s.show('Triumph resolved'); chars(s, bear); chars(s, drag); chars(s, kitt);
    s.will(/Kitt/i, false); s.will(/tap/i, []);
    step(s, 'beginning_of_combat'); s.show('Kitt trigger'); one(s); s.show('Kitt resolved');
    s.act({ kind: 'hold', seat: 0, mode: 'all' }, 'holds priority');
    s.will(blockQ, [od], 1); s.will(/blocks which attacker/i, /Lab Bear/, 1); s.will(blockQ, [], 2);
    s.attack([[bear, 1], [drag, 2]]);
    for (let i = 0; i < 8 && !(s.t.step === 'declare_blockers' && s.snap?.stack.priority === 0); i++) { if (s.snap?.pending) s.reply(); else if (s.snap?.stack.priority != null) s.act({ kind: 'pass', seat: s.snap.stack.priority }, 'pass'); else step(s, 'declare_blockers'); }
    s.show('after blocks'); offered(s, 'Flawless Maneuver');
    s.put('Flawless Maneuver', 0, { alt: 'other' }, { pay: [] });
    s.show('Maneuver cast'); one(s); s.show('Maneuver resolved');
    s.act({ kind: 'hold', seat: 0, on: false }, 'stops holding');
    s.to('main2'); s.show('after damage'); damage(s); poison(s); s.note(`Opp Dragon: ${JSON.stringify(s.t.cards[od])}`); s.note(`your Bear: ${JSON.stringify(s.t.cards[bear])}`);
    s.to('next_turn'); s.show('after the turn'); chars(s, od);
  },
  'R1-099': () => {
    const s = new Stage('R1-099', [{ battlefield: ['Captain Kirk, Boldly Going', 'Lab Bear', ...Array(5).fill('Forest')], hand: ['Starfleet Communicator'], library: ['Forest', 'Forest', 'Forest', 'Island'] }, {}]);
    const kirk = on(s, 'Captain Kirk, Boldly Going'), bear = on(s, 'Lab Bear');
    s.will(blockQ, [], 1, true);
    s.put('Starfleet Communicator', 0, {}, { pay: Array(3).fill('Forest') }); s.show('cast'); one(s); s.show('copy trigger resolved'); one(s); s.show('copy resolved'); one(s); s.show('card resolved');
    const [c1, c2] = s.all('Starfleet Communicator'); if (c1) s.abilities(c1);
    const equipIx = (c: string) => s.behaviourOf(s.t.cards[c].defId)!.faces[0].abilities.findIndex((a: any) => JSON.stringify(a).includes('"equip"'));
    s.will(/target for Starfleet/i, [kirk]); s.use(c1, equipIx(c1), 0, { pay: ['Forest'] }); s.settle();
    s.will(/target for Starfleet/i, [bear]); s.use(c2, equipIx(c2), 0, { pay: ['Forest'] }); s.settle(); s.show('equipped');
    s.will(/order your triggers/i, (q) => (q.kind === 'order_items' ? [...q.items].sort((a, b) => Number(/search/i.test(a.label)) - Number(/search/i.test(b.label))).map((i) => i.id) : []) as never, 0, true);
    s.will(/search where/i, /^Library and/); s.will(/search your/i, ['Island']); s.will(/put .*land|land card/i, ['Island']); s.will(/put .*land|land card/i, ['Forest']);
    s.attack([kirk, bear]); s.show('three triggers'); 
    for (let i = 0; i < 3 && s.snap?.stack.items.length; i++) { one(s); s.show(`after trigger ${i + 1}`); hand(s); }
    s.to('main2'); s.show('after damage'); hand(s); s.note('check after the facts: is the land play of the turn still unused? Playing the Forest that is in hand'); s.land('Forest'); s.show('after trying the land play');
  },
  'R1-100': () => {
    const s = new Stage('R1-100', [{ battlefield: ['Galadriel, Light of Valinor', 'Lab Bear', 'Plains', 'Plains'], hand: ['Raise the Alarm', 'Inspiring Call'] }, { battlefield: ['Lab Dragon'] }, {}]);
    s.will(/Galadriel/i, /counter/i); s.will(/Galadriel/i, /\{G\}|mana/i); s.will(blockQ, ['Lab Dragon'], 1); s.will(/blocks which attacker/i, /Lab Bear/, 1); s.will(blockQ, [], 2, true);
    s.will(/order your triggers/i, (q) => (q.kind === 'order_items' ? q.items.map((i) => i.id) : []) as never, 0, true);
    s.put('Raise the Alarm', 0, {}, { pay: ['Plains', 'Plains'] }); s.show('cast'); one(s); s.show('tokens in, Galadriel triggers'); one(s); s.show('upper trigger resolved'); mana(s, 'now'); one(s); s.show('lower trigger resolved'); mana(s, 'now');
    pays(s, '{2}{G}');
    s.put('Inspiring Call', 0, {}, { pay: [] }); s.show('Call cast'); one(s); s.show('Call resolved'); hand(s); mana(s, 'now');
    s.attack(['Lab Bear']); s.to('main2'); s.show('after damage'); damage(s);
  },
  'R1-101': () => {
    const s = new Stage('R1-101', [{ battlefield: ['Inferno Titan', 'Lab Dragon', ...Array(8).fill('Mountain')], hand: ['Extinguisher Battleship'] }, { battlefield: ['Lab Relic', 'Lab Dragon'] }]);
    const t = on(s, 'Inferno Titan'), md = on(s, 'Lab Dragon'), od = on(s, 'Lab Dragon', 1), relic = on(s, 'Lab Relic', 1);
    s.will(blockQ, [], 1, true); s.will(/target for Extinguisher/i, [relic]);
    s.put('Extinguisher Battleship', 0, {}, { pay: Array(8).fill('Mountain') }); s.show('cast'); one(s); s.show('Battleship resolved, trigger'); one(s); s.show('trigger resolved'); damage(s);
    const sh = s.all('Extinguisher Battleship')[0]; chars(s, sh); s.abilities(sh);
    const ix = s.behaviourOf(s.t.cards[sh].defId)!.faces[0].abilities.findIndex((a: any) => a.kind === 'activated' && JSON.stringify(a).includes('station'));
    s.will(/tap/i, [md]); s.use(sh, ix < 0 ? 0 : ix); s.show('station activated'); one(s); s.show('station resolved'); chars(s, sh);
    step(s, 'beginning_of_combat');
    s.note('trying to attack with the Battleship'); s.act({ kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: sh, defender: 1 }] }, 'attacks with the Battleship'); s.show('after trying'); 
    s.will(/target for Inferno Titan/i, [od, 'p1']); s.will(/divide/i, (q) => (q.kind === 'divide' ? q.parts.map((p) => (/Dragon/.test(p.label) ? 1 : 2)) : 0) as never);
    if (/attack Opp with which|attack with which/i.test(s.question?.text ?? '')) { s.note(`the attack question offers the above; answering Inferno Titan`); s.reply([t]); } else s.attack([t]);
    s.show('Titan attacks, trigger'); one(s); s.show('trigger resolved'); s.to('main2'); s.show('after damage');
  },
  'R1-102': () => {
    const s = new Stage('R1-102', [{ battlefield: ['Vorinclex, Monstrous Raider', 'Thermopod', ...Array(4).fill('Forest'), 'Swamp', 'Swamp'], hand: ['Rancor'], command: ['Skullbriar, the Walking Grave'] }, {}]);
    s.will(blockQ, [], 1, true); s.will(/command zone/i, true, 0, true);
    s.put('Skullbriar, the Walking Grave', 0, {}, { pay: ['Swamp', 'Forest'] }); s.settle(); s.show('Skullbriar in');
    const sk = () => s.all('Skullbriar, the Walking Grave')[0];
    s.will(/target for Rancor/i, ['Skullbriar, the Walking Grave']);
    s.put('Rancor', 0, {}, { pay: ['Forest'] }); s.settle(); s.show('Rancor on'); chars(s, sk());
    const id = sk(), vo = on(s, 'Vorinclex, Monstrous Raider');
    s.attack([id, vo]); s.show('combat'); s.to('main2'); s.show('after combat'); chars(s, id);
    s.will(/sacrifice/i, [id]);
    s.use('Thermopod', 1, 0, { pay: 'self' }); s.show('sacrificed'); s.settle(); s.show('Rancor trigger resolved'); hand(s); mana(s, 'now'); zone(s, 0, 'command'); s.note(`Skullbriar card: ${JSON.stringify(s.t.cards[id])}`);
    s.note(`Skullbriar cost now: ${JSON.stringify(s.cost(id, 0)?.lines)}`);
    s.put(id, 0, {}, { pay: ['Swamp', 'Forest', 'Forest'] }); s.settle(); s.show('cast again'); chars(s, id); mana(s, 'after');
  },
  'R1-103': () => {
    const s = new Stage('R1-103', [{ battlefield: ['Hearthhull, the Worldseed', 'Tannuk, Memorial Ensign', 'Iridescent Vinelasher', 'Forest', 'Forest'], hand: ['Forest'] }, {}, {}]);
    const h = on(s, 'Hearthhull, the Worldseed'), ta = on(s, 'Tannuk, Memorial Ensign');
    counters(s, h, 'charge', 6); s.abilities(h);
    s.will(blockQ, [], 1, true); s.will(blockQ, [], 2, true); s.will(/order your triggers/i, (q) => (q.kind === 'order_items' ? q.items.map((i) => i.id) : []) as never, 0, true);
    s.will(/target for Iridescent|Vinelasher: which opponent/i, ['p1'], 0, true);
    const ab = s.behaviourOf(s.t.cards[h].defId)!.faces[0].abilities;
    const st = ab.findIndex((a: any) => a.kind === 'activated' && JSON.stringify(a).includes('station')), dr = ab.findIndex((a: any) => a.kind === 'activated' && JSON.stringify(a).includes('"draw"'));
    s.will(/tap/i, [ta]); s.use(h, st < 0 ? 0 : st); s.show('station'); one(s); s.show('station resolved'); chars(s, h);
    s.attack([[h, 2]]); s.show('attack'); s.to('main2'); s.show('after combat'); chars(s, h);
    const land = on(s, 'Forest'); s.will(/sacrifice/i, [land]);
    s.use(h, dr, 0, { pay: ['Forest'] }); s.note(`cost paid with ${land}`); s.show('draw ability and trigger'); one(s); s.show('top resolved'); one(s); s.show('next resolved'); hand(s);
    for (let n = 1; n <= 2; n++) { s.land('Forest'); s.show(`land ${n}, triggers`); one(s); s.show('one resolved'); one(s); s.show('both resolved'); s.settle(); hand(s); }
    s.note('trying a third land'); s.land('Forest'); s.show('end');
  },
  'R1-104': () => {
    const s = new Stage('R1-104', [{ battlefield: ['Grim Hireling', 'Exalted Sunborn', 'Lab Bear', 'Swamp'] }, { battlefield: ['Lab Dragon'] }, {}, {}]);
    const hi = on(s, 'Grim Hireling'), su = on(s, 'Exalted Sunborn'), bear = on(s, 'Lab Bear'), od = on(s, 'Lab Dragon', 1);
    for (const n of [1, 2, 3]) s.will(blockQ, [], n, true);
    s.will(/order your triggers/i, (q) => (q.kind === 'order_items' ? q.items.map((i) => i.id) : []) as never, 0, true);
    s.act({ kind: 'hold', seat: 0, mode: 'all' }, 'holds priority, to stay in combat'); s.attack([[su, 1], [hi, 2], [bear, 3]]); for (let i = 0; i < 12 && s.t.step !== 'combat_damage'; i++) { if (s.snap?.pending) s.reply(); else if (s.snap?.stack.priority != null) s.act({ kind: 'pass', seat: s.snap.stack.priority }, 'pass'); else step(s, 'combat_damage'); } s.show('combat'); s.note(`step ${s.t.step}`);
    for (let i = 0; i < 2 && s.snap?.stack.items.length; i++) { one(s); s.show(`after trigger ${i + 1}`); }
    s.abilities(hi);
    s.note('CHANGED: the third trigger is still on the stack when the activation is tried: the engine leaves combat by itself as the last one resolves');
    s.note('trying to activate during combat'); s.note(`step ${s.t.step}`);
    const ix = s.behaviourOf(s.t.cards[hi].defId)!.faces[0].abilities.findIndex((a: any) => a.kind === 'activated');
    s.will(/how many|value of X|choose X|X for/i, 5, 0, true); s.will(/sacrifice/i, Array(5).fill('Treasure'), 0, true); s.will(/target for Grim Hireling/i, [od], 0, true);
    if (s.t.step !== 'main2') { s.use(hi, ix, 0, { x: 5, pay: ['Swamp'] }); s.show('after the combat attempt'); }
    one(s); s.show('after trigger 3');
    s.act({ kind: 'hold', seat: 0, on: false }, 'stops holding');
    s.to('main2'); s.show('main phase 2');
    if (s.zoneOf(od) === 'battlefield' && !s.snap?.stack.items.length) { s.use(hi, ix, 0, { x: 5, pay: ['Swamp'] }); s.show('activated'); one(s); s.show('resolved'); }
    s.settle(); s.show('end');
  },
  'R1-104b': () => {
    const s = new Stage('R1-104b', [{ battlefield: ['Grim Hireling', 'Swamp'] }, { battlefield: ['Lab Dragon'] }]);
    s.note('probe for R1-104: the same activation with five Treasures, without and with X handed in');
    tokens(s, 'Treasure', 5);
    const hi = on(s, 'Grim Hireling'), od = on(s, 'Lab Dragon', 1);
    s.will(/choose X/i, 5); s.will(/sacrifice/i, ['Treasure'], 0, true); s.will(/target for Grim Hireling/i, [od], 0, true);
    s.use(hi, 1, 0, { pay: ['Swamp'] }); s.show('activated without X'); s.settle(); s.show('resolved'); chars(s, od);
  },
  'R1-105': () => {
    const s = new Stage('R1-105', [{ battlefield: ['Inti, Seneschal of the Sun', 'Lab Bear', 'Island', 'Mountain'], hand: ['Careful Study', 'Forest', 'Forest'], library: ['Island', 'Mountain', 'Mountain', 'Magda, Brazen Outlaw'] }, { battlefield: ['Lab Elf'] }]);
    const inti = on(s, 'Inti, Seneschal of the Sun'), bear = on(s, 'Lab Bear'), elf = on(s, 'Lab Elf', 1);
    s.will(/discard/i, ['Forest', 'Forest']); s.will(/order your triggers/i, (q) => (q.kind === 'order_items' ? q.items.map((i) => i.id) : []) as never, 0, true);
    s.put('Careful Study', 0, {}, { pay: ['Island'] }); one(s); s.show('Study resolved, Inti trigger'); one(s); s.show('trigger resolved'); hand(s); zone(s, 0, 'exile');
    const m = s.t.players[0].zones.exile.find((i) => s.name(i) === 'Mountain');
    if (m) s.act({ kind: 'play_land', seat: 0, iid: m }, 'plays Mountain from exile'); else s.note('no Mountain in exile'); s.replies(); s.show('after the land');
    s.will(/discard 1 card\?/i, true); s.will(/discard a card/i, ['Island']); s.will(/target for Inti/i, [bear], 0, true); 
    s.will(blockQ, [elf], 1); s.will(/blocks which attacker/i, /Lab Bear/, 1);
    s.will(/assign|divide|damage/i, (q) => (q.kind === 'divide' ? q.parts.map((p) => (/Lab Elf/.test(p.label) ? 1 : 2)) : 0) as never);
    s.attack([inti, bear]); s.show("attack, Inti's trigger"); one(s); s.show('attack trigger resolved'); hand(s); one(s); s.show('next'); one(s); s.show('next'); chars(s, bear); zone(s, 0, 'exile');
    s.to('main2'); s.show('main phase 2'); hand(s);
    const mg = s.t.players[0].zones.exile.find((i) => s.name(i) === 'Magda, Brazen Outlaw');
    if (mg) s.put(mg, 0, {}, { pay: ['Mountain', 'Mountain'] }); else s.note('Magda is not in exile'); s.settle(); s.show('end');
  },
  'R1-106': () => {
    const s = new Stage('R1-106', [{ battlefield: ['Dream Trawler', 'Lab Elf', 'Plains', 'Plains'], hand: ['Duty Beyond Death'] }, { battlefield: ['Lab Dragon', 'Rancor'] }]);
    const tr = on(s, 'Dream Trawler'), elf = on(s, 'Lab Elf'), od = on(s, 'Lab Dragon', 1);
    attach(s, on(s, 'Rancor', 1), od, 1); chars(s, od);
    s.will(/order your triggers/i, (q) => (q.kind === 'order_items' ? q.items.map((i) => i.id) : []) as never, 0, true);
    s.act({ kind: 'hold', seat: 0, mode: 'all' }, 'holds priority');
    s.attack([tr]); s.show("attack trigger"); one(s); s.show('draw resolved, draw trigger'); one(s); s.show('second trigger resolved'); chars(s, tr);
    s.will(blockQ, [od], 1);
    for (let i = 0; i < 8 && !(s.t.step === 'declare_blockers' && s.snap?.stack.priority === 0 && !s.snap.pending); i++) { if (s.snap?.pending) s.reply(); else if (s.snap?.stack.priority != null) s.act({ kind: 'pass', seat: s.snap.stack.priority }, 'pass'); else step(s, 'declare_blockers'); }
    s.show('after blocks');
    s.will(/sacrifice/i, [elf]);
    s.put('Duty Beyond Death', 0, {}, { pay: ['Plains', 'Plains'] }); s.show('Duty cast (Elf already gone?)'); one(s); s.show('Duty resolved'); chars(s, tr);
    s.act({ kind: 'hold', seat: 0, on: false }, 'stops holding');
    s.to('main2'); s.show('after damage'); damage(s); hand(s, 1); zone(s, 1, 'graveyard');
  },
  'R1-107': () => {
    const s = new Stage('R1-107', [{ battlefield: ['Tyvar the Bellicose', 'Elvish Archdruid', 'Lab Elf', 'Yavimaya, Cradle of Growth', 'Mutavault', 'Swamp'] }, { battlefield: ['Island'] }]);
    commander(s, 'Tyvar the Bellicose');
    const tv = on(s, 'Tyvar the Bellicose'), ad = on(s, 'Elvish Archdruid'), le = on(s, 'Lab Elf'), mv = on(s, 'Mutavault'), sw = on(s, 'Swamp');
    const oi = on(s, 'Island', 1); chars(s, sw); chars(s, oi); s.abilities(mv);
    s.will(/which mana/i, /G/, 0, true);
    // the ability that makes {G}, as the pay sheet numbers it with nothing floating and only this land to use
    const green = (iid: string) => autoPayment({ table: s.t, overlay: s.snap!.overlay }, s.behaviourOf, 0, parseCost('{G}'), {}, { exclude: s.t.players[0].zones.battlefield.filter((x) => x !== iid) })?.find((g) => g.iid === iid);
    const g1 = green(sw); s.note(`Swamp's {G} ability: ${JSON.stringify(g1)}`);
    s.note('tapping the Swamp for {G}'); s.use(sw, g1?.index ?? 0, 0, { color: 'G', pay: [] }); mana(s, 'from the Swamp');
    const ix = s.behaviourOf(s.t.cards[mv].defId)!.faces[0].abilities.findIndex((a: any) => a.kind === 'activated' && !a.isManaAbility);
    s.use(mv, ix, 0, { pay: [] }); s.show('animation on the stack'); one(s); s.show('animated'); chars(s, mv); chars(s, tv); chars(s, le); chars(s, ad);
    s.use(ad, s.behaviourOf(s.t.cards[ad].defId)!.faces[0].abilities.findIndex((a: any) => a.isManaAbility), 0, { pay: [] }); s.show("Archdruid tapped, Tyvar's trigger"); mana(s, 'from Archdruid'); one(s); s.show('trigger resolved'); chars(s, ad);
    s.note('tapping Mutavault for {G}'); const g2 = green(mv); s.note(`Mutavault's {G} ability: ${JSON.stringify(g2)}`);
    s.use(mv, g2?.index ?? 0, 0, { color: 'G', pay: [] }); s.show('Mutavault tapped for mana'); mana(s, 'now'); one(s); s.show('its trigger resolved'); chars(s, mv);
    s.to('next_turn'); s.show("next turn"); chars(s, mv);
  },
  'R1-108': () => {
    // (Rewritten 2026-12-28: the script leaned on the "Deal combat damage" button, which the game no longer has, to stop here. You keep holding after you pass, so the table stops once Mother has resolved.)
    const s = new Stage('R1-108', [{ battlefield: ['Mother of Runes', 'Lab Bear', 'Shiny Impetus'] }, { battlefield: ['Lab Dragon'] }]);
    const mo = on(s, 'Mother of Runes'), bear = on(s, 'Lab Bear'), od = on(s, 'Lab Dragon', 1);
    attach(s, on(s, 'Shiny Impetus'), bear); chars(s, bear);
    s.will(blockQ, [od], 1);
    s.stays(0);
    s.attack([bear]); s.show('Impetus trigger'); one(s); s.show('trigger resolved');
    for (let i = 0; i < 8 && !(s.t.step === 'declare_blockers' && s.snap?.stack.priority === 0 && !s.snap.pending); i++) { if (s.snap?.pending) s.reply(); else if (s.snap?.stack.priority != null) s.act({ kind: 'pass', seat: s.snap.stack.priority }, 'pass'); else step(s, 'declare_blockers'); }
    s.show('after blocks');
    s.will(/target for Mother/i, [bear]); s.will(/colou?r/i, /red|\{R\}|^R$/i);
    s.use(mo, 0, 0, { pay: [] }); s.show('Mother activated'); one(s); s.show('Mother resolved'); chars(s, bear);
    s.act({ kind: 'hold', seat: 0, on: false }, 'stops holding');
    s.to('main2'); s.show('after damage'); damage(s); chars(s, bear);
  },
  'R1-109': () => {
    // (Rewritten 2026-12-28: the script leaned on the "Deal combat damage" button, which the game no longer has, to stop here. You keep holding after you pass, so the table stops once Cankerbloom has resolved.)
    const s = new Stage('R1-109', [{ battlefield: ['Lab Bear', 'Shiny Impetus', 'Mountain'], hand: ['Legion Leadership // Legion Stronghold'] }, { battlefield: ['Lab Dragon', 'Cankerbloom', 'Forest'] }]);
    const bear = on(s, 'Lab Bear'), od = on(s, 'Lab Dragon', 1), cb = on(s, 'Cankerbloom', 1), imp = on(s, 'Shiny Impetus');
    attach(s, imp, bear); chars(s, bear);
    s.will(blockQ, [od], 1);
    s.stays(0);
    s.attack([bear]); s.show('Impetus trigger'); one(s); s.show('trigger resolved');
    for (let i = 0; i < 8 && !(s.t.step === 'declare_blockers' && s.snap?.stack.priority === 0 && !s.snap.pending); i++) { if (s.snap?.pending) s.reply(); else if (s.snap?.stack.priority != null) s.act({ kind: 'pass', seat: s.snap.stack.priority }, 'pass'); else step(s, 'declare_blockers'); }
    s.show('after blocks');
    s.will(/target for Legion/i, [bear]);
    s.put('Legion Leadership // Legion Stronghold', 0, {}, { pay: ['Mountain', 'Treasure:W'] }); s.show('Leadership cast'); one(s); s.show('Leadership resolved'); chars(s, bear);
    if (s.snap?.stack.priority === 0) s.act({ kind: 'pass', seat: 0 }, 'pass');
    s.will(/mode|choose 1 for Cankerbloom/i, /enchantment/i, 1); s.will(/target for Cankerbloom/i, [imp], 1);
    s.use(cb, 0, 1, { pay: ['Forest'] }); s.show('Cankerbloom activated'); one(s); s.show('resolved'); chars(s, bear);
    s.act({ kind: 'hold', seat: 0, on: false }, 'stops holding');
    s.to('main2'); s.show('after damage'); damage(s);
  },
  'R1-110': () => {
    const s = new Stage('R1-110', [{ battlefield: ['Fynn, the Fangbearer', 'Cankerbloom', 'Forest', 'Forest', 'Forest'], hand: ['Blooming Stinger'] }, {}]);
    commander(s, 'Fynn, the Fangbearer');
    const fy = on(s, 'Fynn, the Fangbearer'), cb = on(s, 'Cankerbloom');
    s.will(blockQ, [], 1, true); s.will(/order your triggers/i, (q) => (q.kind === 'order_items' ? q.items.map((i) => i.id) : []) as never, 0, true);
    s.will(/target for Blooming/i, [cb]);
    s.put('Blooming Stinger', 0, {}, { pay: ['Forest', 'Forest'] }); one(s); s.show("Stinger in, trigger"); one(s); s.show('trigger resolved'); chars(s, cb);
    s.attack([fy, cb]); s.show('combat'); s.settle(); s.to('main2'); s.show('after combat'); poison(s);
    s.abilities(cb);
    s.will(/choose 1 for Cankerbloom/i, /proliferate/i); s.will(/proliferate/i, ['p1']);
    s.use(cb, 0, 0, { pay: ['Forest'] }); s.show('Cankerbloom activated'); one(s); s.show('resolved'); poison(s);
  },
});

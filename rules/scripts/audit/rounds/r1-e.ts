// @ts-nocheck: a transcript script, run with tsx
import { Stage, play } from '../stage';
import { altCosts } from '../../../engine/altCosts';

/** One 'advance' with only what it asks answered: nothing on the stack is resolved. */
const step = (s, until) => { s.act({ kind: 'advance', seat: s.t.activeSeat, until }, `goes to ${until}`); s.replies(); return s; };
/** Pass until the top item has left the stack; what is asked afterwards is left open. */
const one = (s) => {
  const top = s.snap?.stack.items.at(-1)?.id;
  for (let i = 0; top && i < 40 && !s.crashed && !s.snap?.stuck; i++) {
    if (!s.snap?.stack.items.some((x) => x.id === top)) break;
    if (s.snap.pending) { s.reply(); continue; }
    if (s.snap.stack.priority == null || !s.act({ kind: 'pass', seat: s.snap.stack.priority }, 'pass')) break;
  }
  return s;
};
/** Go on to the damage (and past it), stopping where something is put on the stack. Never goes round to a later turn's combat. */
const dmg = (s) => { s.replies(); for (let i = 0; i < 3 && !s.snap?.stack.items.length && ['beginning_of_combat', 'declare_attackers', 'declare_blockers'].includes(s.t.step); i++) step(s, 'main2'); return s; };
const sameOrder = (q) => (q.kind === 'order_items' ? q.items.map((i) => i.id) : []);
const hand = (s, seat = 0) => s.note(`${s.t.players[seat].name} hand: ${s.t.players[seat].zones.hand.map((i) => s.name(i)).join(', ') || 'empty'}`);
const chars = (s, iid) => s.note(`${s.name(iid)} chars: ${JSON.stringify(s.chars(iid))}`);
const offered = (s, iid, seat = 0) => s.note(`alternative costs offered for ${s.name(iid)}: ${JSON.stringify(altCosts({ table: s.t, overlay: s.snap.overlay }, s.behaviourOf, seat, iid).map((a) => `${a.alt} ${a.label}`))}`);
const hold = (s, seat = 0) => s.act({ kind: 'hold', seat }, 'raises a hand (holds priority)');
const where = (s) => s.note(`now: turn ${s.t.turn} ${s.t.step}, active ${s.t.players[s.t.activeSeat].name}, priority ${s.snap?.stack.priority ?? '-'}`);
const divideBy = (map) => (q) => (q.kind === 'divide' ? q.parts.map((p) => { const k = Object.keys(map).find((n) => p.label.includes(n)); return k ? map[k] : 0; }) : 0);
const mark = (s, name, seat = 0) => { const i = s.find(name, seat, 'battlefield'); s.t = { ...s.t, cards: { ...s.t.cards, [i]: { ...s.t.cards[i], commander: true } } }; s.note(`setup: ${name} marked as a commander`); };
const counters = (s, iid, kind, delta, seat = 0) => s.setup({ type: 'counter', seat, iid, kind, delta });
/** No attack of yours unless the script declares it (questions asked while going on). */
const stayHome = (s, seat = 0) => s.will(/attack.*with which creatures/i, [], seat, true);

/** The engine's one-option "Deal combat damage" confirmation. */
const S = (...a) => { const s = new Stage(...a); s.will(/^Combat damage/, 'Deal combat damage', undefined, true); return s; };

play({
  'R1-111': () => {
    const s = S('R1-111', [{ battlefield: ['Pathbreaker Ibex', 'Lab Dragon', 'Mountain', 'Plains'], hand: ['Boros Charm'] }, { battlefield: ['Lab Bear'] }]);
    const x = s.find('Pathbreaker Ibex', 0, 'battlefield');
    s.will(/block with which/i, ['Lab Bear'], 1);
    s.will(/choose .*Boros Charm|Boros Charm.*(mode|choose)/i, /double strike/i);
    s.will(/target.*Boros Charm|Boros Charm.*target/i, ['Pathbreaker Ibex']);
    s.will(/damage/i, divideBy({ 'Lab Bear': 2, Opp: 6 }));
    s.attack([x]); s.show('attack trigger on the stack'); s.resolveTop(); s.show('trigger resolved');
    hold(s); s.block([['Lab Bear', x]]); s.show('declare blockers step, Bear blocks'); where(s);
    s.put('Boros Charm', 0, {}, { pay: ['Mountain', 'Plains'] }); s.show('Charm on the stack'); s.settle(); where(s); chars(s, x);
    if (s.t.step === 'declare_blockers') step(s, 'combat_damage');
    s.show('after the combat damage steps');
  },
  'R1-112': () => {
    const s = S('R1-112', [
      { battlefield: ["Smuggler's Copter", 'Lab Elf', 'Lab Bear', 'Plains', 'Plains', 'Plains'], hand: ['Unidentified Hovership'], library: ['Forest'] },
      { battlefield: ['RMS Titanic', 'Lab Dragon'] },
      { battlefield: ['Lab Dragon'], library: ['Elvish Warmaster', 'Forest'] }]);
    const cd = s.find('Lab Dragon', 2, 'battlefield'), od = s.find('Lab Dragon', 1, 'battlefield');
    stayHome(s);
    s.will(/Unidentified Hovership/i, [cd]);
    s.put('Unidentified Hovership', 0, {}, { pay: ['Plains', 'Plains', 'Plains'] }); s.settle(); s.show('Hovership in, trigger resolved');
    s.to('next_turn'); s.show("Opp's turn 4"); where(s);
    const t = s.find('RMS Titanic', 1, 'battlefield'), h = s.find('Unidentified Hovership', 0, 'battlefield'), c = s.find("Smuggler's Copter", 0, 'battlefield');
    s.will(/crew.*RMS|RMS.*crew/i, [od], 1);
    s.use(t, 4, 1); s.settle(); s.show('Titanic crewed'); chars(s, t);
    s.attack([t], 0); hold(s, 0); s.show('Titanic attacks You'); where(s);
    if (s.snap?.stack.priority === 1) s.act({ kind: 'pass', seat: 1 }, 'pass');
    where(s);
    s.will(/crew.*Hovership|Hovership.*crew/i, ['Lab Elf'], 0);
    s.use(h, 4, 0); hold(s, 0); s.settle(); where(s);
    if (s.snap?.stack.priority === 1) s.act({ kind: 'pass', seat: 1 }, 'pass');
    s.will(/crew.*Copter|Copter.*crew/i, ['Lab Bear'], 0);
    s.use(c, 3, 0); s.settle(); s.show('both Vehicles crewed'); chars(s, h); chars(s, c); where(s);
    s.will(/block with which/i, ['Unidentified Hovership', "Smuggler's Copter"], 0);
    s.will(/blocks which attacker/i, /Titanic/, 0, true);
    s.will(/draw 1 card\?/i, true, 0);
    s.will(/discard/i, ['Forest'], 0);
    s.will(/damage/i, divideBy({ Copter: 3, Hovership: 2, You: 2 }), 1);
    s.will(/manifest|dread/i, ['Elvish Warmaster'], 2);
    step(s, 'declare_blockers'); s.show('blocks declared, Copter trigger'); where(s);
    one(s); s.show('Copter trigger resolved'); hand(s);
    step(s, 'combat_damage'); s.show('damage, triggers on the stack'); hand(s);
    s.settle(); s.show('end'); hand(s);
    const cara = s.t.players[2].zones; s.note(`Cara face-down card: ${cara.battlefield.filter((i) => s.t.cards[i].faceDown).map((i) => s.name(i)).join(', ')}`);
    for (const i of cara.battlefield) if (s.t.cards[i].faceDown) chars(s, i);
  },
  'R1-113': () => {
    const s = S('R1-113', [{ battlefield: ['Goro-Goro and Satoru', 'Lab Bear', 'Island', 'Island'], hand: ["Sakashima's Student"] }, { battlefield: ['Lab Dragon'] }]);
    const od = s.find('Lab Dragon', 1, 'battlefield'), b = s.find('Lab Bear', 0, 'battlefield'), st = s.find("Sakashima's Student", 0, 'hand');
    counters(s, od, '+1/+1', 2, 1);
    s.show('before');
    s.note('trying ninjutsu in main phase 1, before any attack'); s.use(st, 0, 0, { pay: ['Island', 'Island'], zone: 'hand', hold: true });
    if (s.snap?.pending) { s.act({ kind: 'cancel', seat: 0 }, 'cancel'); }
    s.will(/block with which/i, [], 1, true);
    s.will(/ninjutsu/i, [b]);
    s.will(/copy/i, [od]);
    s.attack([b]); hold(s, 0); s.block([]); s.show('declare blockers, no blocks'); where(s);
    s.use(st, 0, 0, { pay: ['Island', 'Island'], zone: 'hand' }); s.show('ninjutsu activated'); hand(s);
    one(s); s.replies(); s.show('ninjutsu resolved'); chars(s, st);
    step(s, 'combat_damage'); s.show('combat damage'); s.settle(); s.show('triggers resolved'); hand(s);
    const d = s.t.players[0].zones.battlefield.filter((i) => /Dragon Spirit/.test(s.name(i))); for (const i of d) chars(s, i);
  },
  'R1-114': () => {
    const s = S('R1-114', [{ battlefield: ['Lab Bear', ...Array(4).fill('Forest'), 'Island', 'Mountain'], hand: ['Shardless Agent', 'Violent Outburst'], library: ['Forest', 'Birds of Paradise', 'Necklace of Girion', 'Elvish Warmaster'] }, {}]);
    s.will(/order your triggers/i, (q) => (q.kind === 'order_items' ? q.items.map((i) => i.id) : []), 0, true);
    s.will(/cast Birds of Paradise/i, ['Birds of Paradise']); s.will(/cast Elvish Warmaster/i, ['Elvish Warmaster']);
    s.put('Shardless Agent', 0, {}, { pay: ['Island', 'Forest', 'Forest'] }); s.show('Agent cast, cascade on the stack'); where(s);
    s.put('Violent Outburst', 0, {}, { pay: ['Mountain', 'Forest', 'Forest'] }); s.show('Outburst cast'); where(s);
    for (let i = 0; i < 8 && (s.snap?.stack.items.length || s.snap?.pending); i++) { one(s); s.show(`after resolution ${i + 1}`); }
    for (const n of ['Lab Bear', 'Birds of Paradise', 'Elvish Warmaster', 'Shardless Agent']) if (s.all(n).length) chars(s, s.all(n)[0]);
    s.note(`library bottom four: ${s.t.players[0].zones.library.slice(-4).map((i) => s.name(i)).join(', ')}; top: ${s.t.players[0].zones.library.slice(0, 3).map((i) => s.name(i)).join(', ')}`);
  },
  'R1-115': () => {
    const s = S('R1-115', [{ battlefield: ["Mirari's Wake", 'Lab Elf', ...Array(4).fill('Forest')], hand: ["Wren's Run Packmaster"] }, { battlefield: ['Plains'], hand: ['Swords to Plowshares'] }]);
    const elf = s.find('Lab Elf', 0, 'battlefield'), pm = s.find("Wren's Run Packmaster", 0, 'hand');
    s.will(/champion|Packmaster/i, [elf]);
    s.put(pm, 0, {}, { pay: ['Forest', 'Forest'] }); s.show('Packmaster cast'); one(s); s.show('on the battlefield, champion trigger');
    s.settle(); s.show('champion resolved');
    s.use(pm, 1, 0, { pay: ['Forest', 'Forest'] }); s.show('Wolf ability activated'); s.settle(); s.show('Wolf made');
    const w = s.t.players[0].zones.battlefield.find((i) => s.name(i) === 'Wolf');
    chars(s, pm); if (w) chars(s, w);
    s.will(/target for Swords/i, [pm]);
    hold(s, 1); s.act({ kind: 'pass', seat: 0 }, 'pass');
    s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] }); s.show('Swords cast'); one(s); s.show('Swords resolved, leave trigger'); s.settle(); s.show('end');
    chars(s, elf); if (w) chars(s, w);
    s.note('trying to attack with Lab Elf'); s.attack([elf]); s.show('after the attack attempt');
  },
  'R1-116': () => {
    const s = S('R1-116', [{ battlefield: ['Call the Spirit Dragons', 'Atarka, World Render', 'Lab Dragon'] }, { battlefield: ['Blast-Furnace Hellkite'] }]);
    const a = s.find('Atarka, World Render', 0, 'battlefield'), d = s.find('Lab Dragon', 0, 'battlefield'), h = s.find('Blast-Furnace Hellkite', 1, 'battlefield');
    s.t = { ...s.t, turn: 2, activeSeat: 1, step: 'main2' }; s.note('setup: started in Opp\'s turn 2 so that the engine itself enters your turn 3 upkeep');
    stayHome(s); s.will(/attack.*with which creatures/i, [], 1, true);
    s.will(/red/i, [a]); s.will(/green/i, [a]);
    s.will(/order your triggers/i, (q) => (q.kind === 'order_items' ? q.items.map((i) => i.id) : []), 0, true);
    s.will(/block with which/i, [h], 1); s.will(/blocks which attacker/i, /Lab Dragon/, 1);
    s.to('next_turn'); s.show('your turn 3, after the upkeep trigger'); chars(s, a); where(s);
    s.rules = s.rules.filter((r) => !/attack\.\*with which/.test(String(r.when)));
    s.attack([a, d]); s.show("attack, Atarka's triggers"); one(s); s.show('first trigger resolved'); one(s); s.show('second trigger resolved'); chars(s, a); chars(s, d);
    s.replies(); where(s); if (s.t.step === 'declare_blockers') step(s, 'combat_damage');
    s.show('after damage'); if (s.zoneOf(d) === 'battlefield') chars(s, d);
  },
  'R1-117': () => {
    const s = S('R1-117', [{ battlefield: ['Suture Priest', 'Viscera Seer', 'Swiftfoot Boots', ...Array(4).fill('Swamp')], hand: ['Hunted Bonebrute'] }, { battlefield: ['Plains'], hand: ['Swords to Plowshares'] }]);
    s.will(/order your triggers/i, (q) => (q.kind === 'order_items' ? q.items.map((i) => i.id) : []), 0, true);
    s.will(/target.*Bonebrute|Bonebrute.*target|Bonebrute.*opponent/i, ['p1']);
    s.will(/Suture Priest/i, true, 0, true);
    s.will(/block with which/i, [], 1, true);
    s.put('Hunted Bonebrute', 0, {}, { pay: ['Swamp', 'Swamp', 'Swamp'] }); one(s); s.show('Bonebrute in, triggers on the stack'); s.settle(); s.show('triggers resolved');
    const b = s.find('Hunted Bonebrute', 0, 'battlefield');
    s.will(/target for Swiftfoot/i, [b]);
    s.use('Swiftfoot Boots', 1, 0, { pay: ['Swamp'] }); s.settle(); s.show('Boots equipped'); chars(s, b);
    hold(s, 1); s.act({ kind: 'pass', seat: 0 }, 'pass');
    s.note('Opp tries Swords on Bonebrute: the targets offered are listed; Bonebrute is picked if it is there, else the cast is taken back'); s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'], hold: true });
    if (s.question?.kind === 'choose_objects' && s.question.among.includes(b)) s.reply([b]); s.show('after the Swords attempt');
    if (s.snap?.pending) s.act({ kind: 'cancel', seat: 1 }, 'cancel');
    s.attack([b]); dmg(s); s.settle(); s.show('after damage');
    s.to('main2'); s.will(/sacrifice/i, [b]); s.will(/scry/i, (q) => ({ top: q.cards, away: [] }));
    s.use('Viscera Seer', 0, 0, { pay: 'self' }); s.show('Bonebrute sacrificed'); s.settle(); s.show('end'); chars(s, s.find('Viscera Seer', 0, 'battlefield'));
    s.note(`Boots attached to: ${s.t.cards[s.find('Swiftfoot Boots', 0, 'battlefield')].attachedTo ?? 'nothing'}`);
  },
  'R1-118': () => {
    const s = S('R1-118', [{ battlefield: ["Innkeeper's Talent", 'Skullbriar, the Walking Grave', ...Array(6).fill('Forest')], hand: ['Snakeskin Veil'] }, { battlefield: ['Plains', 'Plains'], hand: ['Swords to Plowshares'] }]);
    const t = s.find("Innkeeper's Talent", 0, 'battlefield'), k = s.find('Skullbriar, the Walking Grave', 0, 'battlefield');
    s.note('trying level 3 while level 1'); s.use(t, 3, 0, { pay: ['Forest', 'Forest', 'Forest', 'Forest'] }); if (s.snap?.pending) s.act({ kind: 'cancel', seat: 0 }, 'cancel'); s.show('after the level 3 attempt');
    s.use(t, 1, 0, { pay: ['Forest'] }); s.show('level 2 on the stack'); s.settle();
    s.use(t, 3, 0, { pay: Array(4).fill('Forest') }); s.show('level 3 on the stack'); s.settle(); s.show('level 3');
    s.will(/target for Innkeeper|Innkeeper.*target/i, [k]);
    step(s, 'beginning_of_combat'); s.show('Talent trigger'); s.settle(); s.show('counters on Skullbriar'); chars(s, k);
    s.will(/target for Swords/i, [k]); s.will(/target for Snakeskin/i, [k]);
    s.will(/pay \{1\}|ward/i, true, 1); s.will(/block with which/i, [], 1, true);
    s.attack([k]); where(s);
    hold(s, 1); if (s.snap?.stack.priority === 0) s.act({ kind: 'pass', seat: 0 }, 'pass');
    s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] }); s.show('Swords cast, ward');
    one(s); s.show('ward trigger resolved'); where(s);
    if (s.snap?.stack.priority === 1) s.act({ kind: 'pass', seat: 1 }, 'pass');
    s.put('Snakeskin Veil', 0, {}, { pay: ['Forest'] }); s.show('Veil cast');
    one(s); s.show('Veil resolved'); one(s); s.show('Swords resolved'); chars(s, k);
    s.replies(); if (s.t.step !== 'combat_damage') step(s, 'combat_damage'); s.show('combat damage'); s.settle(); s.show('end'); chars(s, k);
  },
  'R1-119': () => {
    const s = S('R1-119', [{ battlefield: ['Dwynen, Gilt-Leaf Daen', 'Elvish Warmaster', ...Array(3).fill('Forest')], hand: ['Patchwork Banner', 'Llanowar Elves'] }, { battlefield: ['Plains'], hand: ['Swords to Plowshares'] }]);
    const d = s.find('Dwynen, Gilt-Leaf Daen', 0, 'battlefield'), w = s.find('Elvish Warmaster', 0, 'battlefield');
    s.will(/creature type|Patchwork Banner/i, /^Elf$/);
    s.will(/block with which/i, [], 1, true);
    s.put('Patchwork Banner', 0, {}, { pay: ['Forest', 'Forest', 'Forest'] }); s.settle(); s.show('Banner in');
    s.put('Llanowar Elves', 0, {}, { pay: ['Patchwork Banner:G'] }); one(s); s.show('Llanowar Elves in, Warmaster trigger'); s.settle(); s.show('Warmaster trigger resolved');
    const l = s.find('Llanowar Elves', 0, 'battlefield'); const tk = s.t.players[0].zones.battlefield.find((i) => /Elf Warrior/.test(s.name(i)));
    for (const i of [d, w, l, tk]) if (i) chars(s, i);
    s.will(/target for Swords/i, [w]);
    s.attack([d, w]); s.show("attack, Dwynen's trigger");
    hold(s, 1); if (s.snap?.stack.priority === 0) s.act({ kind: 'pass', seat: 0 }, 'pass');
    s.put('Swords to Plowshares', 1, {}, { pay: ['Plains'] }); one(s); s.show('Swords resolved'); one(s); s.show("Dwynen's trigger resolved");
    s.replies(); if (s.t.step === 'declare_attackers' || s.t.step === 'declare_blockers') step(s, 'combat_damage'); s.settle(); s.show('after damage');
  },
  'R1-120': () => {
    // (Rewritten 2026-12-28: the script leaned on the "Deal combat damage" button, which the game no longer has, to stop here. You hold every priority until the Veil has resolved.)
    const s = S('R1-120', [{ battlefield: ['Ohran Frostfang', 'Necklace of Girion', 'Lab Bear', 'Lab Elf'], hand: ['Forest', 'Snakeskin Veil'] }, { battlefield: ['Lab Dragon'] }]);
    const b = s.find('Lab Bear', 0, 'battlefield'), e = s.find('Lab Elf', 0, 'battlefield');
    s.will(/Necklace of Girion/i, [b]); s.will(/Necklace of Girion/i, [e]);
    s.will(/target for Snakeskin/i, [b]);
    s.will(/order your triggers/i, (q) => (q.kind === 'order_items' ? q.items.map((i) => i.id) : []), 0, true);
    s.will(/block with which/i, ['Lab Dragon'], 1); s.will(/blocks which attacker/i, /Lab Bear/, 1);
    s.land('Forest'); s.settle(); s.show('Forest played, Necklace trigger resolved'); chars(s, b);
    const before = s.t.players[0].zones.hand.length;
    s.attack([b, e]); s.stays(0); step(s, 'declare_blockers'); s.show('blocked'); where(s);
    s.put('Snakeskin Veil', 0, {}, { pay: ['Necklace of Girion'] }); s.show('Veil cast, Necklace trigger'); one(s); s.show('Necklace trigger resolved'); one(s); s.show('Veil resolved'); chars(s, b); chars(s, e);
    s.replies(); s.toDamage(); s.act({ kind: 'hold', seat: 0, on: false }, 'lowers the hand'); s.show('combat damage'); hand(s); s.settle(); s.show('end'); hand(s);
    s.note(`hand size before the attack ${before}, now ${s.t.players[0].zones.hand.length}`);
  },
  'R1-121': () => {
    const s = S('R1-121', [{ battlefield: ['Mossborn Hydra', 'Icetill Explorer'], hand: ['Forest'], library: ['Mountain', 'Forest'] }, { battlefield: ['Lab Bear'] }]);
    const h = s.find('Mossborn Hydra', 0, 'battlefield');
    counters(s, h, '+1/+1', 1);
    s.will(/order your triggers/i, ['Icetill Explorer', 'Mossborn Hydra'], 0, true);
    s.will(/block with which/i, ['Lab Bear'], 1);
    s.will(/damage/i, divideBy({ 'Lab Bear': 2, Opp: 2 }));
    s.land('Forest'); s.show('Forest played, triggers'); one(s); s.show('first resolved'); one(s); s.show('second resolved'); chars(s, h);
    const gy = (n) => s.t.players[0].zones.graveyard.find((i) => s.name(i) === n);
    if (gy('Mountain')) s.act({ kind: 'play_land', seat: 0, iid: gy('Mountain') }, 'plays Mountain from the graveyard'); else s.note('no Mountain in the graveyard');
    s.replies(); s.show('Mountain played, triggers'); one(s); s.show('first resolved'); one(s); s.show('second resolved'); chars(s, h);
    s.note('trying a third land, the milled Forest');
    if (gy('Forest')) s.act({ kind: 'play_land', seat: 0, iid: gy('Forest') }, 'plays Forest from the graveyard'); else s.note('no Forest in the graveyard');
    s.replies(); s.show('after the third land attempt');
    s.attack([h]); dmg(s); s.settle(); s.show('after damage'); chars(s, h);
  },
  'R1-122': () => {
    const s = S('R1-122', [{ battlefield: ['Goreclaw, Terror of Qal Sisma', 'Lab Elf', ...Array(3).fill('Forest')], hand: ['Beorn the Fierce'] }, { battlefield: ['Lab Bear'] }]);
    const g = s.find('Goreclaw, Terror of Qal Sisma', 0, 'battlefield'), e = s.find('Lab Elf', 0, 'battlefield'), b = s.find('Beorn the Fierce', 0, 'hand');
    s.will(/target for Beorn|Beorn.*target/i, [e]);
    s.will(/block with which/i, ['Lab Bear'], 1); s.will(/blocks which attacker/i, /Goreclaw/, 1);
    s.will(/damage/i, (q) => (q.kind === 'divide' ? q.parts.map((p) => (p.label.includes('Lab Bear') ? 2 : q.total - 2)) : 0));
    s.note(`cost of Beorn: ${JSON.stringify(s.cost(b, 0)?.lines)}`);
    s.put(b, 0, {}, { pay: ['Forest', 'Forest', 'Forest'] }); s.settle(); s.show('Beorn in');
    s.will(/attack.*with which creatures/i, [g, e], 0);
    step(s, 'beginning_of_combat'); s.show("Beorn's trigger"); one(s); s.show('resolved'); chars(s, g); chars(s, e); chars(s, b); hand(s);
    s.replies(); s.show("Goreclaw's trigger"); one(s); s.show('resolved'); chars(s, g); chars(s, e); chars(s, b);
    dmg(s); s.settle(); s.show('after damage');
  },
  'R1-123': () => {
    const s = S('R1-123', [{ battlefield: ['Skirk Alarmist'], hand: ['Printlifter Ooze'] }, { battlefield: ['Tree of Redemption'] }]);
    const a = s.find('Skirk Alarmist', 0, 'battlefield'), o = s.find('Printlifter Ooze', 0, 'hand');
    stayHome(s);
    s.note('CHANGED (setup): the Ooze is cast face down on turn 3 (mana by hand) and the line is played on your turn 5, so that it can attack');
    s.put(o, 0, { faceDown: 'disguise' }, { pay: 'self' }); s.settle(); s.show('face down on the battlefield'); chars(s, o);
    s.to('next_turn'); s.to('next_turn'); s.show('your turn 5');
    s.rules = s.rules.filter((r) => !/attack\.\*with which/.test(String(r.when)));
    s.will(/target for Skirk Alarmist|Skirk Alarmist.*target/i, [o]);
    s.will(/block with which/i, ['Tree of Redemption'], 1); s.will(/blocks which attacker/i, /./, 1);
    s.attack([o]); hold(s, 0); step(s, 'declare_blockers'); s.show('blocked'); where(s);
    s.use(a, 1, 0, { pay: 'self' }); s.show('Alarmist activated'); one(s); s.show('turned face up, Ooze trigger'); one(s); s.show('Ooze trigger resolved'); chars(s, o);
    for (const i of s.t.players[0].zones.battlefield) if (s.t.cards[i].token || s.name(i) === 'Ooze') chars(s, i);
    s.replies(); if (s.t.step === 'declare_blockers') step(s, 'combat_damage'); s.show('combat damage');
    step(s, 'end'); s.show('end step'); s.settle(); s.show('end step resolved');
  },
  'R1-124': () => {
    const s = S('R1-124', [{ battlefield: ['Blinding Angel', 'Windreader Sphinx'] }, { battlefield: ['Lab Dragon'] }]);
    const a = s.find('Blinding Angel', 0, 'battlefield'), x = s.find('Windreader Sphinx', 0, 'battlefield'), d = s.find('Lab Dragon', 1, 'battlefield');
    s.will(/order your triggers/i, (q) => (q.kind === 'order_items' ? q.items.map((i) => i.id) : []), 0, true);
    s.will(/Windreader Sphinx/i, true, 0, true);
    s.will(/block with which/i, [], 1, true); s.will(/block with which/i, [], 0, true);
    s.attack([a, x]); s.show('attack, Sphinx triggers'); one(s); one(s); s.show('both resolved'); hand(s);
    s.replies(); if (s.t.step === 'declare_attackers' || s.t.step === 'declare_blockers') step(s, 'combat_damage'); s.show('damage, Angel trigger'); s.settle(); s.show('resolved');
    stayHome(s, 0); s.will(/attack.*with which creatures/i, [], 1, true);
    s.to('next_turn'); s.show("Opp's turn 4, main 1");
    s.note('Opp tries to go to combat with Lab Dragon'); s.attack([d], 0); s.show('after the attempt'); where(s);
    s.to('next_turn'); s.show('your turn 5');
    s.to('next_turn'); s.show("Opp's turn 6");
    s.rules = s.rules.filter((r) => !/attack\.\*with which/.test(String(r.when)));
    s.attack([d], 0); s.show('turn 6 attack'); s.settle(); hand(s); s.replies(); if (s.t.step === 'declare_attackers' || s.t.step === 'declare_blockers') step(s, 'combat_damage'); s.settle(); s.show('turn 6 damage');
  },
  'R1-125': () => {
    // (Rewritten 2026-12-28: the script leaned on the "Deal combat damage" button, which the game no longer has, to stop here. You hold every priority until the exchange has resolved.)
    const s = S('R1-125', [{ battlefield: ['Arcades, the Strategist', 'Tree of Redemption', 'Island', 'Island'], hand: ['Riptide Turtle'] }, { battlefield: ['Kogla and Yidaro', 'Lab Bear'] }, {}, {}]);
    const tree = s.find('Tree of Redemption', 0, 'battlefield'), k = s.find('Kogla and Yidaro', 1, 'battlefield'), b = s.find('Lab Bear', 1, 'battlefield'), tu = s.find('Riptide Turtle', 0, 'hand');
    mark(s, 'Arcades, the Strategist');
    stayHome(s);
    s.to('next_turn'); s.show("Opp's turn 4"); where(s);
    s.attack([k, b], 0); hold(s, 0); if (s.snap?.stack.priority === 1) s.act({ kind: 'pass', seat: 1 }, 'pass'); s.show('attacked'); where(s);
    s.put(tu, 0, {}, { pay: ['Island', 'Island'] }); one(s); s.show('Turtle resolved, Arcades trigger'); one(s); s.show('trigger resolved'); hand(s);
    s.will(/block with which/i, ['Tree of Redemption', 'Riptide Turtle'], 0);
    s.will(/Tree of Redemption blocks which/i, /Kogla/, 0); s.will(/Riptide Turtle blocks which/i, /Lab Bear/, 0);
    step(s, 'declare_blockers'); s.show('blocked'); where(s);
    s.stays(0); if (s.snap?.stack.priority === 1) s.act({ kind: 'pass', seat: 1 }, 'pass');
    s.use(tree, 1, 0, { pay: 'self' }); s.show('exchange activated'); one(s); s.show('exchange resolved'); chars(s, tree);
    s.act({ kind: 'hold', seat: 0, on: false }, 'lowers the hand'); dmg(s); s.settle(); s.show('after damage');
  },
  'R1-126': () => {
    const s = S('R1-126', [{ battlefield: ['Galadriel, Light of Valinor', 'Birds of Paradise', 'Forest', 'Forest'], hand: ['Elvish Warmaster', 'Snakeskin Veil'] }, { battlefield: ['Lab Dragon'] }, {}]);
    const g = s.find('Galadriel, Light of Valinor', 0, 'battlefield'), bi = s.find('Birds of Paradise', 0, 'battlefield'), d = s.find('Lab Dragon', 1, 'battlefield');
    mark(s, 'Galadriel, Light of Valinor');
    s.will(/Galadriel/i, /counter/i);
    s.put('Elvish Warmaster', 0, {}, { pay: ['Forest', 'Forest'] }); one(s); s.show('Warmaster in, Galadriel trigger'); s.settle(); s.show('counters'); hand(s);
    s.attack([g], 2); dmg(s); s.settle(); s.show('after your attack');
    s.will(/attack.*with which creatures/i, [], 1); 
    s.to('next_turn'); s.show("Opp's turn 4"); where(s);
    s.will(/block with which/i, [bi], 0); s.will(/target for Snakeskin/i, [bi]);
    s.attack([d], 0); step(s, 'declare_blockers'); s.show('blocked'); where(s);
    if (s.snap?.stack.priority === 1) { hold(s, 0); s.act({ kind: 'pass', seat: 1 }, 'pass'); }
    s.put('Snakeskin Veil', 0, {}, { pay: ['Birds of Paradise:G'] }); s.show('Veil cast'); one(s); s.show('Veil resolved'); chars(s, bi);
    dmg(s); s.settle(); s.show('after damage'); s.note(`Lab Dragon damage marked: ${JSON.stringify(s.snap?.overlay?.damage ?? 'no damage field')}`);
  },
  'R1-127': () => {
    const s = S('R1-127', [{ battlefield: ['Summon: Bahamut', 'Tuvasa the Sunlit', ...Array(7).fill('Plains')], hand: ["Emeria's Call // Emeria, Shattered Skyclave"] }, { battlefield: ['Blast-Furnace Hellkite'] }]);
    const bah = s.find('Summon: Bahamut', 0, 'battlefield'), h = s.find('Blast-Furnace Hellkite', 1, 'battlefield');
    counters(s, bah, 'lore', 3);
    s.will(/block with which/i, [h], 1); s.will(/blocks which attacker/i, /Bahamut/, 1);
    s.note('the card: a spell face (cast, half/face 0) and a land face');
    s.put("Emeria's Call // Emeria, Shattered Skyclave", 0, {}, { pay: Array(7).fill('Plains') }); s.settle(); s.show('Call resolved');
    chars(s, bah); chars(s, s.find('Tuvasa the Sunlit', 0, 'battlefield')); for (const i of s.t.players[0].zones.battlefield) if (/Angel/.test(s.name(i))) chars(s, i);
    s.attack([bah]); dmg(s); s.settle(); s.show('after combat'); 
    s.will(/attack.*with which creatures/i, [], 1); s.will(/block with which/i, [], 0, true); stayHome(s);
    s.to('next_turn'); s.show("Opp's turn 4"); s.to('main2'); s.show("Opp's main 2");
    step(s, 'next_turn'); where(s); s.show('your turn 5: chapter on the stack?');
    s.settle(); s.show('chapter resolved');
  },
  'R1-128': () => {
    const s = S('R1-128', [{ battlefield: ['Toph, Hardheaded Teacher', 'Aggressive Mining', 'Skittering Precursor', 'Forest', 'Mountain'], hand: ['Snakeskin Veil', 'Forest'] }, { battlefield: ['Lab Bear'] }]);
    const m = s.find('Mountain', 0, 'battlefield'), p = s.find('Skittering Precursor', 0, 'battlefield'), ag = s.find('Aggressive Mining', 0, 'battlefield'), ob = s.find('Lab Bear', 1, 'battlefield');
    s.note('trying to play the Forest'); s.land('Forest');
    s.will(/target for Snakeskin/i, [p]); s.will(/Toph/i, [m]);
    s.will(/order your triggers/i, sameOrder, 0, true);
    s.put('Snakeskin Veil', 0, {}, { pay: ['Forest'] }); s.show('Veil cast, Toph trigger'); one(s); s.show("Toph's trigger resolved"); chars(s, m); one(s); s.show('Veil resolved'); chars(s, p);
    s.attack([m, p]); s.show('attack'); s.settle();
    s.note('Opp tries to block the Precursor with Lab Bear'); s.block([[ob, p]]); s.show('after the attempt');
    s.note('Opp blocks the Mountain instead'); s.block([[ob, m]]); s.show('blocked'); where(s);
    s.will(/sacrifice/i, [m]);
    hold(s, 0); if (s.snap?.stack.priority === 1) s.act({ kind: 'pass', seat: 1 }, 'pass');
    s.use(ag, 1, 0, { pay: 'self' }); s.show('Mining activated'); hand(s);
    for (let i = 0; i < 4 && s.snap?.stack.items.length; i++) { one(s); s.show(`after resolution ${i + 1}`); hand(s); }
    s.note('trying to activate Aggressive Mining again'); s.use(ag, 1, 0, { pay: 'self' }); if (s.snap?.pending) s.act({ kind: 'cancel', seat: 0 }, 'cancel');
    dmg(s); s.settle(); s.show('after damage');
  },
  'R1-129': () => {
    const s = S('R1-129', [{ battlefield: ['Bumi, Unleashed', 'Lab Bear', 'Mountain', 'Mountain', 'Forest', 'Forest'], hand: ['Toph, Greatest Earthbender'] }, {}, {}]);
    const bumi = s.find('Bumi, Unleashed', 0, 'battlefield'), bear = s.find('Lab Bear', 0, 'battlefield'), m = s.find('Mountain', 0, 'battlefield');
    s.will(/Toph/i, [m], 0, true);
    s.put('Toph, Greatest Earthbender', 0, {}, { pay: ['Mountain', 'Mountain', 'Forest', 'Forest'] }); one(s); s.show('Toph in, trigger'); s.settle(); s.show('earthbent'); chars(s, m);
    s.attack([bumi]); s.show('Bumi attacks'); 
    step(s, 'main2'); s.show("Bumi's trigger on the stack"); where(s);
    one(s); s.show("after Bumi's trigger"); where(s); chars(s, m); chars(s, bumi);
    for (let i = 0; i < 3 && !s.question && !/declare_attackers|main2/.test(s.t.step); i++) step(s, 'declare_attackers');
    s.note('trying to attack with Lab Bear in the next combat');
    if (/with which creatures/i.test(s.question?.text ?? '')) { s.reply({ raw: [bear] }); s.show('after trying Lab Bear'); } else s.attack([bear]);
    s.note('attacking Cara with the Mountain alone');
    s.will(/attacks whom|attack whom/i, /Cara/);
    if (/with which creatures/i.test(s.question?.text ?? '')) s.reply([m]); else s.attack([[m, 2]]);
    s.show('second attack'); dmg(s); s.settle(); s.show('after the second combat'); where(s);
  },
  'R1-130': () => {
    const s = S('R1-130', [{ battlefield: ['Generous Plunderer', 'Zookeeper Mechan', 'Overlord of the Balemurk', ...Array(6).fill('Mountain')], library: ['Forest', 'Soul of Windgrace', 'Vaultborn Tyrant', 'Forest', 'Forest'] }, { battlefield: ['Lab Relic'] }, { battlefield: ['Lab Relic', 'Lab Relic'] }]);
    const pl = s.find('Generous Plunderer', 0, 'battlefield'), me = s.find('Zookeeper Mechan', 0, 'battlefield'), ov = s.find('Overlord of the Balemurk', 0, 'battlefield');
    s.t = { ...s.t, turn: 2, activeSeat: 2, step: 'main2' }; s.note("setup: started in Cara's turn 2 so that the engine itself enters your turn 3 upkeep");
    s.will(/Generous Plunderer.*\?/i, true); s.will(/Generous Plunderer/i, ['p1']);
    s.to('next_turn'); s.show('your turn, after upkeep'); hand(s); where(s);
    s.will(/target for Zookeeper/i, [pl]);
    s.use(me, 1, 0, { pay: [...Array(6).fill('Mountain'), 'Zookeeper Mechan'] }); s.show('Mechan ability'); s.settle(); s.show('pumped'); chars(s, pl);
    s.will(/order your triggers/i, ['Overlord', 'Plunderer']);
    s.will(/Balemurk.*\?/i, true, 0, true); s.will(/Balemurk/i, ['Vaultborn Tyrant']);
    s.attack([pl, [ov, 2]]); s.show('attack triggers'); one(s); s.show("Plunderer's trigger resolved"); one(s); s.show("Overlord's trigger resolved"); hand(s);
    dmg(s); s.settle(); s.show('after damage');
  },
  'R1-131': () => {
    const s = S('R1-131', [{ battlefield: ['Captain Howler, Sea Scourge', "Smuggler's Copter", 'Lab Elf', 'Lab Bear', 'Island'], hand: ['Wonder'], library: ['Forest'] }, { battlefield: ['Lab Bear'] }]);
    const h = s.find('Captain Howler, Sea Scourge', 0, 'battlefield'), c = s.find("Smuggler's Copter", 0, 'battlefield'), e = s.find('Lab Elf', 0, 'battlefield'), b = s.find('Lab Bear', 0, 'battlefield'), ob = s.find('Lab Bear', 1, 'battlefield');
    mark(s, 'Captain Howler, Sea Scourge');
    s.will(/crew/i, [e]);
    s.use(c, 3, 0); s.settle(); s.show('Copter crewed');
    s.will(/draw 1 card\?/i, true); s.will(/discard/i, ['Wonder']); s.will(/target for Captain Howler|Howler.*target/i, [b]);
    s.will(/order your triggers/i, sameOrder, 0, true);
    s.attack([h, b, c]); s.show('attack, Copter trigger'); one(s); s.show("Copter trigger resolved, Howler's trigger"); hand(s); one(s); s.show("Howler's trigger resolved"); for (const i of [h, b, c]) chars(s, i);
    s.note("Opp tries to block your Lab Bear with its Lab Bear");
    if (/block with which/i.test(s.question?.text ?? '')) { s.note('the block question is open; its choices are above'); s.act({ kind: 'answer', seat: 1, answer: [ob] }, 'answers: Lab Bear as a blocker'); if (/which attacker/i.test(s.question?.text ?? '')) s.reply(/Lab Bear/); s.show('after the attempt'); if (/block with which/i.test(s.question?.text ?? '')) s.reply([]); }
    else { s.block([[ob, b]]); s.show('after the attempt'); s.note('no block'); s.block([]); }
    dmg(s); s.show('damage'); s.settle(); s.show('end'); hand(s);
  },
  'R1-132': () => {
    const s = S('R1-132', [{ battlefield: ['Kitt Kanto, Mayhem Diva', 'Drumbellower', 'Birds of Paradise'] }, { battlefield: ['Lab Bear'] }, {}]);
    const k = s.find('Kitt Kanto, Mayhem Diva', 0, 'battlefield'), dr = s.find('Drumbellower', 0, 'battlefield'), bi = s.find('Birds of Paradise', 0, 'battlefield'), ob = s.find('Lab Bear', 1, 'battlefield');
    mark(s, 'Kitt Kanto, Mayhem Diva');
    s.will(/Mayhem Diva — tap 2 untapped/i, true, 0, true); s.will(/choose 2 untapped/i, [dr, bi], 0, true);
    s.will(/target for Kitt/i, [k]); s.will(/block with which/i, [], 1, true); s.will(/attack.*with which creatures/i, [k], 0); s.will(/attacks whom/i, /Opp/, 0);
    step(s, 'beginning_of_combat'); s.show('Kitt trigger on your turn'); one(s); s.show('resolved'); chars(s, k);
    s.replies(); dmg(s); s.settle(); s.show('after your attack');
    s.will(/target for Kitt/i, [ob]); s.will(/block with which/i, [], 2, true);
    step(s, 'next_turn'); where(s); s.show("Opp's turn, after your untap");
    for (let i = 0; i < 4 && s.t.step !== 'beginning_of_combat' && !s.snap?.stack.items.length; i++) step(s, 'beginning_of_combat');
    s.show("Kitt trigger on Opp's turn"); where(s);
    one(s); one(s); s.show('both Kitt triggers resolved'); chars(s, ob); where(s);
    const open = () => /with which creatures/i.test(s.question?.text ?? '');
    const declare = (label, attackers) => s.act({ kind: 'advance', seat: 1, until: 'declare_attackers', attackers }, label);
    s.note('Opp tries to attack You with Lab Bear (the attack is handed in as a declaration)'); declare('declares Lab Bear attacking You', [{ iid: ob, defender: 0 }]); s.show('after trying to attack You');
    s.note('Opp tries to attack nobody');
    if (open()) s.reply([]); else declare('declares no attackers', []);
    s.show('after trying to attack nobody'); where(s);
    s.note('Opp attacks Cara');
    s.will(/whom/i, /Cara/);
    if (open()) s.reply([ob]); else if (s.t.step === 'beginning_of_combat') declare('declares Lab Bear attacking Cara', [{ iid: ob, defender: 2 }]);
    s.replies(); s.show('attacking Cara'); dmg(s); s.settle(); s.show('after damage');
    step(s, 'next_turn'); where(s); s.show("Cara's turn");
  },
  'R1-133': () => {
    const s = S('R1-133', [{ battlefield: ['Kaalia of the Vast', 'Thought Vessel', ...Array(7).fill('Mountain')], hand: ['Angel of Despair', 'Blast-Furnace Hellkite'] }, { battlefield: ['Lab Dragon'] }]);
    const k = s.find('Kaalia of the Vast', 0, 'battlefield'), a = s.find('Angel of Despair', 0, 'hand'), h = s.find('Blast-Furnace Hellkite', 0, 'hand'), d = s.find('Lab Dragon', 1, 'battlefield'), tv = s.find('Thought Vessel', 0, 'battlefield');
    mark(s, 'Kaalia of the Vast');
    s.will(/Kaalia.*\?.*$/i, (q) => (q.kind === 'may' ? true : q.kind === 'choose_objects' ? [a] : true));
    s.will(/Kaalia/i, [a]); s.will(/target for Angel of Despair|Angel of Despair.*(target|destroy)/i, [d]);
    s.will(/block with which/i, [], 1, true); s.will(/offering|sacrifice/i, [tv]);
    s.attack([k]); s.show("Kaalia's trigger"); one(s); s.show('Angel in, its trigger'); one(s); s.show('Dragon destroyed?'); chars(s, s.find('Angel of Despair', 0)); where(s);
    offered(s, h);
    s.put(h, 0, { alt: 'offering' }, { pay: Array(7).fill('Mountain') }); s.show('Hellkite cast'); one(s); s.show('Hellkite resolved');
    for (const i of [k, a, h]) if (s.zoneOf(i) === 'battlefield') chars(s, i);
    dmg(s); s.settle(); s.show('after damage');
  },
  'R1-134': () => {
    const s = S('R1-134', [{ battlefield: ['Vaultborn Tyrant', 'Mountain', 'Mountain', ...Array(4).fill('Forest')], hand: ['Kogla and Yidaro'] }, { battlefield: ['Angel of Despair', 'Lab Dragon'] }, {}]);
    const t = s.find('Vaultborn Tyrant', 0, 'battlefield'), k = s.find('Kogla and Yidaro', 0, 'hand');
    s.will(/order your triggers/i, sameOrder, 0, true);
    s.will(/Kogla and Yidaro/i, /trample/i);
    s.will(/block with which/i, ['Angel of Despair', 'Lab Dragon'], 1); s.will(/blocks which attacker/i, /Vaultborn/, 1, true);
    s.will(/damage/i, divideBy({ 'Angel of Despair': 5, 'Lab Dragon': 1 }));
    s.put(k, 0, {}, { pay: ['Mountain', 'Mountain', ...Array(4).fill('Forest')] }); one(s); s.show('Kogla in, triggers'); s.settle(); s.show('resolved'); chars(s, k); hand(s);
    s.attack([t, k]); s.show('attack'); dmg(s); s.show('damage, death trigger');
    s.settle(); s.show('end'); hand(s); for (const i of s.t.players[0].zones.battlefield) if (/Tyrant/.test(s.name(i))) chars(s, i);
  },
  'R1-135': () => {
    const s = S('R1-135', [{ battlefield: ['Winding Constrictor', 'Daring Fiendbonder', 'Skullbriar, the Walking Grave', 'Swamp', 'Swamp'] }, { battlefield: ['Lab Bear'] }]);
    const w = s.find('Winding Constrictor', 0, 'battlefield'), f = s.find('Daring Fiendbonder', 0, 'battlefield'), k = s.find('Skullbriar, the Walking Grave', 0, 'battlefield');
    mark(s, 'Skullbriar, the Walking Grave');
    s.will(/block with which/i, ['Lab Bear'], 1); s.will(/blocks which attacker/i, /Fiendbonder/, 1);
    s.note('trying to attack with Skullbriar alone'); s.attack([k]); s.show('after that attempt');
    if (/with which creatures/i.test(s.question?.text ?? '')) s.reply([k, f]); else if (!['declare_attackers', 'declare_blockers'].includes(s.t.step)) s.attack([k, f]);
    s.show('attack'); dmg(s); s.show('damage'); s.settle(); s.show('trigger resolved'); chars(s, k);
    s.to('main2'); s.show('main phase 2');
    s.will(/target for Daring/i, [k]);
    s.use('Daring Fiendbonder', 2, 0, { zone: 'graveyard', pay: ['Swamp', 'Swamp'] }); s.show('activated'); s.settle(); s.show('resolved'); chars(s, k);
  },
  'R1-136': () => {
    const s = S('R1-136', [{ battlefield: ['Hunted Bonebrute', 'Thought Vessel', 'Swamp', 'Swamp'], hand: ['Hunted Horror', ...Array(8).fill('Forest')] }, { }]);
    const b = s.find('Hunted Bonebrute', 0, 'battlefield');
    s.will(/Hunted Horror/i, ['p1']);
    s.put('Hunted Horror', 0, {}, { pay: ['Swamp', 'Swamp'] }); one(s); s.show('Horror in, trigger'); s.settle(); s.show('Centaurs made');
    for (const i of s.t.players[1].zones.battlefield) chars(s, i);
    s.will(/block with which/i, (q) => (q.kind === 'choose_objects' ? q.among : []), 1); s.will(/blocks which attacker/i, /Bonebrute/, 1, true);
    s.will(/damage/i, (q) => (q.kind === 'divide' ? q.parts.map((p) => (/Centaur/.test(p.label) ? 3 : 0)) : 0));
    s.attack([b]); dmg(s); s.show('damage, death trigger'); s.settle(); s.show('after'); s.to('main2');
    stayHome(s); s.will(/attack.*with which creatures/i, [], 1, true); s.will(/discard/i, ['Forest']);
    s.note('playing no land, ending the turn'); s.to('next_turn'); s.show("Opp's turn"); hand(s);
  },
  'R1-137': () => {
    const s = S('R1-137', [{ battlefield: ['Six', 'Soul of Windgrace', 'Swamp', 'Swamp'], library: ['Forest', 'Mountain', 'Thought Vessel'] }, { graveyard: ['Island'] }]);
    const six = s.find('Six', 0, 'battlefield'), so = s.find('Soul of Windgrace', 0, 'battlefield');
    mark(s, 'Six');
    s.will(/order your triggers/i, ['Soul of Windgrace', 'Six ']);
    s.will(/Six\b.*(hand|land|\?)/i, (q, st) => (q.kind === 'may' ? true : [st.t.players[0].zones.graveyard.concat(st.t.players[0].zones.library).find((i) => st.name(i) === 'Forest')]), 0, true);
    s.will(/Soul of Windgrace/i, (q, st) => (q.kind === 'may' ? true : [st.t.players[1].zones.graveyard.find((i) => st.name(i) === 'Island')]), 0, true);
    s.will(/block with which/i, [], 1, true);
    s.attack([six, so]); s.show('attack triggers'); one(s); s.show("first resolved (Six's)"); hand(s); one(s); s.show("second resolved (Soul's)");
    dmg(s); s.settle(); s.show('after damage'); s.to('main2');
    s.will(/discard/i, ['Forest']);
    const v = s.t.players[0].zones.graveyard.find((i) => s.name(i) === 'Thought Vessel');
    if (v) { offered(s, v); s.put(v, 0, { alt: 'retrace' }, { from: 'graveyard', pay: ['Swamp', 'Swamp'] }); s.show('Vessel cast'); s.settle(); s.show('resolved'); } else s.note('Thought Vessel is not in the graveyard');
  },
});

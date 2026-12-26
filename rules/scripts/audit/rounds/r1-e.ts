// @ts-nocheck: a transcript script, run with tsx
import { Stage, play } from '../stage';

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
const hand = (s, seat = 0) => s.note(`${s.t.players[seat].name} hand: ${s.t.players[seat].zones.hand.map((i) => s.name(i)).join(', ') || 'empty'}`);
const chars = (s, iid) => s.note(`${s.name(iid)} chars: ${JSON.stringify(s.chars(iid))}`);
const hold = (s, seat = 0) => s.act({ kind: 'hold', seat }, 'raises a hand (holds priority)');
const where = (s) => s.note(`now: turn ${s.t.turn} ${s.t.step}, active ${s.t.players[s.t.activeSeat].name}, priority ${s.snap?.stack.priority ?? '-'}`);
const divideBy = (map) => (q) => (q.kind === 'divide' ? q.parts.map((p) => { const k = Object.keys(map).find((n) => p.label.includes(n)); return k ? map[k] : 0; }) : 0);
const mark = (s, name, seat = 0) => { const i = s.find(name, seat, 'battlefield'); s.t = { ...s.t, cards: { ...s.t.cards, [i]: { ...s.t.cards[i], commander: true } } }; s.note(`setup: ${name} marked as a commander`); };
const counters = (s, iid, kind, delta, seat = 0) => s.setup({ type: 'counter', seat, iid, kind, delta });
/** No attack of yours unless the script declares it (questions asked while going on). */
const stayHome = (s, seat = 0) => s.will(/attack.*with which creatures/i, [], seat, true);

play({
  'R1-111': () => {
    const s = new Stage('R1-111', [{ battlefield: ['Pathbreaker Ibex', 'Lab Dragon', 'Mountain', 'Plains'], hand: ['Boros Charm'] }, { battlefield: ['Lab Bear'] }]);
    const x = s.find('Pathbreaker Ibex', 0, 'battlefield');
    s.will(/block with which/i, ['Lab Bear'], 1);
    s.will(/choose .*Boros Charm|Boros Charm.*(mode|choose)/i, /double strike/i);
    s.will(/target.*Boros Charm|Boros Charm.*target/i, ['Pathbreaker Ibex']);
    s.will(/damage/i, divideBy({ 'Lab Bear': 2, Opp: 6 }));
    s.will(/combat damage/i, 'Deal combat damage');
    s.attack([x]); s.show('attack trigger on the stack'); s.resolveTop(); s.show('trigger resolved');
    hold(s); s.block([['Lab Bear', x]]); s.show('declare blockers step, Bear blocks'); where(s);
    s.put('Boros Charm', 0, {}, { pay: ['Mountain', 'Plains'] }); s.show('Charm on the stack'); s.settle(); where(s); chars(s, x);
    if (s.t.step === 'declare_blockers') step(s, 'combat_damage');
    s.show('after the combat damage steps');
  },
  'R1-112': () => {
    const s = new Stage('R1-112', [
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
    const s = new Stage('R1-113', [{ battlefield: ['Goro-Goro and Satoru', 'Lab Bear', 'Island', 'Island'], hand: ["Sakashima's Student"] }, { battlefield: ['Lab Dragon'] }]);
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
    const s = new Stage('R1-114', [{ battlefield: ['Lab Bear', ...Array(4).fill('Forest'), 'Island', 'Mountain'], hand: ['Shardless Agent', 'Violent Outburst'], library: ['Forest', 'Birds of Paradise', 'Necklace of Girion', 'Elvish Warmaster'] }, {}]);
    s.will(/order your triggers/i, (q) => (q.kind === 'order_items' ? q.items.map((i) => i.id) : []), 0, true);
    s.will(/cast Birds of Paradise/i, ['Birds of Paradise']); s.will(/cast Elvish Warmaster/i, ['Elvish Warmaster']);
    s.put('Shardless Agent', 0, {}, { pay: ['Island', 'Forest', 'Forest'] }); s.show('Agent cast, cascade on the stack'); where(s);
    s.put('Violent Outburst', 0, {}, { pay: ['Mountain', 'Forest', 'Forest'] }); s.show('Outburst cast'); where(s);
    for (let i = 0; i < 8 && (s.snap?.stack.items.length || s.snap?.pending); i++) { one(s); s.show(`after resolution ${i + 1}`); }
    for (const n of ['Lab Bear', 'Birds of Paradise', 'Elvish Warmaster', 'Shardless Agent']) if (s.all(n).length) chars(s, s.all(n)[0]);
    s.note(`library bottom four: ${s.t.players[0].zones.library.slice(-4).map((i) => s.name(i)).join(', ')}; top: ${s.t.players[0].zones.library.slice(0, 3).map((i) => s.name(i)).join(', ')}`);
  },
  'R1-115': () => {
    const s = new Stage('R1-115', [{ battlefield: ["Mirari's Wake", 'Lab Elf', ...Array(4).fill('Forest')], hand: ["Wren's Run Packmaster"] }, { battlefield: ['Plains'], hand: ['Swords to Plowshares'] }]);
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
    const s = new Stage('R1-116', [{ battlefield: ['Call the Spirit Dragons', 'Atarka, World Render', 'Lab Dragon'] }, { battlefield: ['Blast-Furnace Hellkite'] }]);
    const a = s.find('Atarka, World Render', 0, 'battlefield'), d = s.find('Lab Dragon', 0, 'battlefield'), h = s.find('Blast-Furnace Hellkite', 1, 'battlefield');
    s.t = { ...s.t, turn: 2, activeSeat: 1, step: 'main2' }; s.note('setup: started in Opp\'s turn 2 so that the engine itself enters your turn 3 upkeep');
    stayHome(s); s.will(/attack.*with which creatures/i, [], 1, true);
    s.will(/red/i, [a]); s.will(/green/i, [a]);
    s.will(/order your triggers/i, (q) => (q.kind === 'order_items' ? q.items.map((i) => i.id) : []), 0, true);
    s.will(/block with which/i, [h], 1); s.will(/blocks which attacker/i, /Lab Dragon/, 1);
    s.to('next_turn'); s.show('your turn 3, after the upkeep trigger'); chars(s, a); where(s);
    s.rules = s.rules.filter((r) => !/attack\.\*with which/.test(String(r.when)));
    s.attack([a, d]); s.show("attack, Atarka's triggers"); one(s); s.show('first trigger resolved'); one(s); s.show('second trigger resolved'); chars(s, a); chars(s, d);
    s.block([[h, d]]); s.show('blocked'); where(s);
    if (s.t.step === 'declare_blockers') step(s, 'combat_damage');
    s.settle(); s.show('after damage'); if (s.zoneOf(d) === 'battlefield') chars(s, d);
  },
});

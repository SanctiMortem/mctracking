// @ts-nocheck: a transcript script, run with tsx
import { Stage, play } from '../stage';

/** Pass until the top item has left the stack; what is asked afterwards is left open. */
const one = (s: Stage) => {
  const top = s.snap?.stack.items.at(-1)?.id;
  for (let i = 0; top && i < 40 && !s.crashed && !s.snap?.stuck; i++) {
    if (!s.snap?.stack.items.some((x) => x.id === top)) break;
    if (s.snap.pending) { s.reply(); continue; }
    if (s.snap.stack.priority == null || !s.act({ kind: 'pass', seat: s.snap.stack.priority }, 'pass')) break;
  }
  return s;
};
/** One 'advance' with only what it asks answered. */
const step = (s: Stage, until: string) => { s.act({ kind: 'advance', seat: s.t.activeSeat, until: until as never }, `goes to ${until}`); s.replies(); return s; };
const hand = (s: Stage, seat = 0) => s.note(`${s.t.players[seat].name} hand (${s.t.players[seat].zones.hand.length}): ${s.t.players[seat].zones.hand.map((i) => s.name(i)).join(', ') || 'empty'}`);
const chars = (s: Stage, iid: string) => s.note(`${s.name(iid)} chars: ${JSON.stringify(s.chars(iid))}`);
const lib = (s: Stage, seat = 0, n = 6) => s.note(`${s.t.players[seat].name} library top: ${s.t.players[seat].zones.library.slice(0, n).map((i) => s.name(i)).join(', ')} ... (${s.t.players[seat].zones.library.length} cards); bottom 4: ${s.t.players[seat].zones.library.slice(-4).map((i) => s.name(i)).join(', ')}`);
const bf = (s: Stage, name: string, seat = 0) => s.find(name, seat, 'battlefield');
const commander = (s: Stage, iid: string) => { s.t = { ...s.t, cards: { ...s.t.cards, [iid]: { ...s.t.cards[iid], commander: true } } }; s.note(`setup: ${s.name(iid)} marked as the commander`); };

const dmg = (s: Stage) => s.note(`damage marked: ${Object.entries(s.snap?.overlay.damage ?? {}).filter(([, n]) => n).map(([i, n]) => `${s.name(i)} ${n}`).join(', ') || 'none'}`);

play({
  'R1-166': () => {
    const s = new Stage('R1-166', [{ battlefield: ['Surly Badgersaur', 'Mountain', 'Mountain'], hand: ['Thrill of Possibility', 'Lab Relic'] }, {}, { battlefield: ['Lab Bear'] }, {}]);
    s.will(/discard/i, ['Lab Relic']); s.will(/Badgersaur/i, ['Lab Bear']);
    s.put('Thrill of Possibility', 0, {}, { pay: ['Mountain', 'Mountain'] }); s.show("Thrill cast, Badgersaur's trigger on the stack"); hand(s);
    one(s); s.show('trigger resolved, Thrill still on the stack'); hand(s); dmg(s); chars(s, bf(s, 'Surly Badgersaur'));
    s.settle(); s.show('Thrill resolved'); hand(s);
  },
  'R1-167': () => {
    const s = new Stage('R1-167', [{ battlefield: ['Vito, Thorn of the Dusk Rose', 'Blood Artist', 'Lab Bear', ...Array(5).fill('Swamp')] }, { battlefield: ['Lab Bear'] }]);
    s.will(/block with which/i, ['Lab Bear'], 1, true); s.will(/blocks which attacker/i, /Lab Bear/, 1, true);
    s.will(/Blood Artist/i, ['p1'], 0, true); s.will(/Vito/i, ['p1'], 0, true);
    s.will(/order your triggers/i, (q: any) => { const l = q.items; return [...l.filter((i: any) => /Blood Artist/.test(i.label)), ...l.filter((i: any) => !/Blood Artist/.test(i.label))].map((i: any) => i.id); }, 0, true);
    s.use('Vito, Thorn of the Dusk Rose', 1, 0, { pay: Array(5).fill('Swamp') }); s.settle(); s.show('lifelink granted');
    s.attack(['Vito, Thorn of the Dusk Rose', 'Lab Bear']); s.block([['Lab Bear', 'Lab Bear']]); s.show('blocks');
    if (s.t.step !== 'combat_damage' && !s.snap?.stack.items.length) step(s, 'combat_damage');
    s.show('combat damage dealt, triggers'); s.settle(); s.show('stack empty');
  },
  'R1-168': () => {
    const s = new Stage('R1-168', [{ battlefield: ['Lab Bear', ...Array(5).fill('Forest')], hand: ['Inscription of Abundance'] }, { battlefield: ['Surly Badgersaur'] }]);
    s.will(/which player/i, ['p0']); s.will(/counters on/i, ['Lab Bear']); s.will(/fights/i, ['Lab Bear']); s.will(/fights/i, ['Surly Badgersaur']);
    s.note(`cost kicked: ${JSON.stringify(s.cost(s.find('Inscription of Abundance'), 0, { kicked: 1 })?.lines)}`);
    s.put('Inscription of Abundance', 0, { kicked: 1 }, { modes: [0, 1, 2], pay: Array(5).fill('Forest') }); s.show('on the stack');
    s.settle(); s.show('resolved'); dmg(s); if (s.zoneOf(s.find('Lab Bear')) === 'battlefield') chars(s, bf(s, 'Lab Bear'));
  },
  'R1-169': () => {
    const s = new Stage('R1-169', [{ battlefield: ['Mountain', 'Mountain', 'Mountain'], hand: ['Frantic Scapegoat', 'Thrill of Possibility', 'Lab Relic'] }, { battlefield: ['Island'], hand: ['Swan Song'] }]);
    s.put('Frantic Scapegoat', 0, {}, { pay: ['Mountain'] }); s.settle(); s.show('Scapegoat and its enters trigger resolved'); chars(s, bf(s, 'Frantic Scapegoat'));
    s.will(/discard/i, ['Lab Relic']); s.will(/target.*Swan Song|Swan Song.*target/i, ['Thrill of Possibility'], 1);
    s.will(/suspect/i, true);
    s.put('Thrill of Possibility', 0, {}, { pay: ['Mountain', 'Mountain'] }); s.show('Thrill on the stack');
    s.pass(); s.put('Swan Song', 1, {}, { pay: ['Island'] }); s.show('Swan Song on the stack');
    one(s); s.show("Swan Song resolved, Scapegoat's trigger"); hand(s);
    s.settle(); s.show('end'); hand(s);
    s.note('Scapegoat and Bird:'); chars(s, bf(s, 'Frantic Scapegoat'));
    for (const i of s.t.players[0].zones.battlefield) if (/Bird/.test(s.name(i))) chars(s, i);
  },
  'R1-170': () => {
    const s = new Stage('R1-170', [{ battlefield: ['Lab Bear', 'Plains', 'Swamp', 'Swamp'], hand: ['Anguished Unmaking'] }, { battlefield: ['Blood Artist', 'Forest', 'Forest'], hand: ['Inscription of Abundance'] }]);
    s.will(/Anguished Unmaking/i, ['Blood Artist'], 0);
    s.will(/kick/i, false, 1); s.will(/fights/i, ['Blood Artist'], 1); s.will(/fights/i, ['Lab Bear'], 1);
    s.will(/Blood Artist/i, ['p0'], 1);
    s.put('Anguished Unmaking', 0, {}, { pay: ['Plains', 'Swamp', 'Swamp'] }); s.show('Unmaking on the stack');
    s.pass(); s.put('Inscription of Abundance', 1, {}, { modes: [2], pay: ['Forest', 'Forest'] }); s.show('Inscription on the stack');
    one(s); s.show("Inscription resolved, Blood Artist's trigger"); dmg(s);
    one(s); s.show('Blood Artist trigger resolved');
    s.settle(); s.show('Unmaking done');
  },
  'R1-171': () => {
    const s = new Stage('R1-171', [{ battlefield: ['Ambush Commander', 'Quirion Ranger', 'Forest', 'Forest', 'Forest'] }, {}]);
    const [A, B, C] = s.all('Forest');
    s.note(`A=${A} B=${B} C=${C}`); chars(s, B);
    s.act({ kind: 'activate', seat: 0, iid: A, index: 0 } as never, 'taps Forest A for mana'); s.replies();
    s.act({ kind: 'activate', seat: 0, iid: B, index: 0 } as never, 'taps Forest B for mana'); s.replies(); s.show('A and B tapped');
    s.will(/return|Forest/i, [A]); s.will(/Quirion Ranger/i, [B]);
    s.use('Quirion Ranger', 0, 0, { pay: 'self' }); s.show('Ranger ability on the stack'); s.settle(); s.show('resolved');
    s.act({ kind: 'activate', seat: 0, iid: B, index: 0 } as never, 'taps Forest B again'); s.replies(); s.show('three floating');
    s.will(/sacrifice|Elf/i, (q: any) => { s.note(`sacrifice offered: ${q.among?.map((i: string) => s.name(i) + ' ' + i).join(', ')}`); return [B]; });
    s.will(/Ambush Commander/i, ['Ambush Commander']);
    s.use('Ambush Commander', 1, 0, { pay: [] }); s.show('Commander ability on the stack'); s.settle(); s.show('resolved'); chars(s, bf(s, 'Ambush Commander'));
    s.note('second Quirion Ranger activation, returning Forest C'); s.will(/return|Forest/i, [C]); s.will(/Quirion Ranger/i, [bf(s, 'Quirion Ranger')]);
    s.use('Quirion Ranger', 0, 0, { pay: 'self' }); s.show('after second activation attempt'); s.settle(); hand(s);
    s.land('Forest'); s.settle(); s.show('Forest A played');
    const a = s.t.players[0].zones.battlefield.find((i) => s.name(i) === 'Forest' && !s.t.cards[i].tapped && i !== C) ?? A;
    s.note(`Forest just played: ${a}`); chars(s, a);
    s.act({ kind: 'activate', seat: 0, iid: a, index: 0 } as never, 'taps the just played Forest for mana'); s.replies(); s.show('end');
  },
  'R1-172': () => {
    const s = new Stage('R1-172', [{ battlefield: ['Mindslaver', 'Swamp', 'Swamp', 'Swamp', 'Swamp'] }, { battlefield: ['Toph, Earthbending Master', 'Lab Bear', 'Forest', 'Forest'], hand: ['Forest'] }, {}, {}]);
    s.will(/Mindslaver/i, ['p1']);
    s.use('Mindslaver', 0, 0, { pay: Array(4).fill('Swamp') }); s.show('Mindslaver on the stack'); s.settle(); s.show('Mindslaver resolved');
    s.to('next_turn'); s.show("Opp's turn");
    s.note('You try to make Opp play the Forest (action by seat 0 on Opp card)');
    const f = s.t.players[1].zones.hand.find((i) => s.name(i) === 'Forest');
    const ok = s.act({ kind: 'play_land', seat: 0, iid: f! }, "You play Opp's Forest for Opp");
    if (!ok) { s.note('CHANGED: refused for seat 0; Opp seat makes the play itself from here'); s.act({ kind: 'play_land', seat: 1, iid: f! }, "Opp plays Forest"); }
    s.replies(); s.show('Forest played, landfall'); s.settle(); s.show('landfall resolved');
    s.will(/Toph|earthbend/i, (q: any) => { s.note(`earthbend targets offered: ${q.among?.map((i: string) => s.name(i) + '(' + s.t.players[s.t.cards[i].controller].name + ')').join(', ')}`); return [q.among.find((i: string) => s.name(i) === 'Forest' && s.t.cards[i].controller === 1)]; });
    s.will(/block with which/i, [], 2, true);
    s.attack([['Lab Bear', 2]]); s.show('attack, Toph trigger'); one(s); s.show('earthbend resolved');
    for (const i of s.t.players[1].zones.battlefield) if (s.name(i) === 'Forest' && Object.values(s.t.cards[i].counters).some(Boolean)) chars(s, i);
    s.replies(); if (s.t.step !== 'combat_damage' && s.t.step !== 'main2') step(s, 'combat_damage'); s.show('damage');
    s.to('next_turn'); s.show("Opp's turn over");
  },
});

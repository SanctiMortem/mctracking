import { Probe } from '../probe';
import { charsFor } from '../../../engine/characteristics';
// Kodama of the West Tree: a modified Skullbriar has trample; its combat damage to a player triggers the basic-land search.
const p = new Probe([{ battlefield: ['Kodama of the West Tree', 'Skullbriar, the Walking Grave'], library: ['Forest', 'Swamp'] }, { battlefield: ['Grizzly Bears'] }], ['Ana', 'Gabo']);
const sk = p.field(0, 'Skullbriar, the Walking Grave');
p.act(0, { kind: 'manual', seat: 0, events: [{ type: 'counter', seat: 0, iid: sk, kind: '+1/+1', delta: 2 } as any] });
const ch = charsFor({ table: p.state, overlay: (p.snap as any).overlay }, p.catalog.behaviourOf)(sk);
console.log('Skullbriar', p.state.cards[sk].counters, ch?.power, ch?.toughness, 'keywords', (ch as any)?.keywords);
p.lines = [];
for (let i = 0; i < 6 && !p.ask(); i++) p.act(p.snap.stack.priority!, { kind: 'pass', seat: p.snap.stack.priority! });
p.answer([sk]);
// Gabo blocks with Bears (2/2) -> 1 should trample over.
if (p.ask()?.seat === 1) p.answer([p.field(1, 'Grizzly Bears')]);
console.log(p.log()); p.lines = [];
for (let k = 0; k < 4 && p.ask(); k++) { console.log('Q', JSON.stringify(p.ask())); p.answer(0); }
console.log(p.log()); p.lines = [];
console.log('stack', p.stack());
p.passAll(); console.log(p.log()); p.lines = [];
for (let k = 0; k < 3 && p.ask(); k++) { console.log('Q', JSON.stringify(p.ask())); const q: any = p.ask(); p.answer(q.kind === 'choose_objects' ? q.among.slice(0, 1) : 0); p.passAll(); }
console.log(p.log());
console.log('Gabo life', p.state.players[1].life, 'bf', p.state.players[0].zones.battlefield.map((i) => p.name(i)), 'counters', p.state.cards[sk].counters);
// Variant: unblocked modified Skullbriar -> Kodama's trigger (search basic land) should go on the stack with Skullbriar's.
{
  const q = new Probe([{ battlefield: ['Kodama of the West Tree', 'Skullbriar, the Walking Grave'], library: ['Forest', 'Swamp'] }, {}], ['Ana', 'Gabo']);
  const s = q.field(0, 'Skullbriar, the Walking Grave');
  q.act(0, { kind: 'manual', seat: 0, events: [{ type: 'counter', seat: 0, iid: s, kind: '+1/+1', delta: 2 } as any] });
  q.lines = [];
  for (let i = 0; i < 6 && !q.ask(); i++) q.act(q.snap.stack.priority!, { kind: 'pass', seat: q.snap.stack.priority! });
  q.answer([s]);
  console.log('--- unblocked ---\n' + q.log(), '\nstack', q.stack()); q.lines = [];
  q.passAll(); console.log(q.log());
  console.log('lands', q.state.players[0].zones.battlefield.map((i) => q.name(i)));
}

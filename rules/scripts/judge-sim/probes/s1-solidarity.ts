import { Probe } from '../probe';
// Solidarity of Heroes (strive): any number of targets, {1}{G} more per extra target; double +1/+1 counters on each (122.?, 702.? strive 601.2f).
const p = new Probe([{ hand: ['Solidarity of Heroes'], battlefield: ['Skullbriar, the Walking Grave', 'Kodama of the West Tree', 'Forest', 'Forest', 'Forest', 'Forest'] }, {}], ['Ana', 'Gabo']);
const sk = p.field(0, 'Skullbriar, the Walking Grave'); const ko = p.field(0, 'Kodama of the West Tree');
p.act(0, { kind: 'manual', seat: 0, events: [{ type: 'counter', seat: 0, iid: sk, kind: '+1/+1', delta: 3 }, { type: 'counter', seat: 0, iid: ko, kind: '+1/+1', delta: 1 }] as any });
p.lines = [];
p.act(0, { kind: 'cast', seat: 0, iid: p.hand(0, 'Solidarity of Heroes') });
while (p.ask()) { const q: any = p.ask(); console.log('Q', JSON.stringify(q)); p.answer(q.kind === 'choose_objects' ? [sk, ko] : 0); }
console.log('stack', p.stack());
p.passAll();
console.log(p.log(), '\nSkullbriar (expect 6)', p.state.cards[sk].counters, 'Kodama (expect 2)', p.state.cards[ko].counters);

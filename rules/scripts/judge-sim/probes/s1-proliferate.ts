import { Probe } from '../probe';
// Evolution Sage landfall proliferate (701.34a): you choose any number of permanents/players with counters; each gets one more of each kind.
const p = new Probe([{ hand: ['Forest'], battlefield: ['Evolution Sage', 'Skullbriar, the Walking Grave'] }, { battlefield: ['Grizzly Bears'] }], ['Ana', 'Gabo']);
const sk = p.field(0, 'Skullbriar, the Walking Grave'); const gb = p.field(1, 'Grizzly Bears');
const show = (l: string) => console.log(l, 'Skullbriar', p.state.cards[sk].counters, 'Bears', p.state.cards[gb].counters, 'ask', JSON.stringify(p.ask()));
p.act(0, { kind: 'manual', seat: 0, events: [{ type: 'counter', seat: 0, iid: sk, kind: '+1/+1', delta: 1 }] as any });
p.act(1, { kind: 'manual', seat: 1, events: [{ type: 'counter', seat: 1, iid: gb, kind: '+1/+1', delta: 1 }] as any });
show('after manual');
p.act(0, { kind: 'play_land', seat: 0, iid: p.hand(0, 'Forest') });
show('after land');
console.log('stack', p.stack());
for (let k = 0; k < 4 && p.snap.stack.items.length; k++) {
  if (p.ask()) { const q: any = p.ask(); p.answer(q.kind === 'choose_objects' ? [sk] : 0); show('answered'); continue; }
  p.act(p.snap.stack.priority!, { kind: 'pass', seat: p.snap.stack.priority! }); show('pass');
}
console.log(p.log());

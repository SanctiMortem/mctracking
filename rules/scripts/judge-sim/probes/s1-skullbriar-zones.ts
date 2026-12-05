import { Probe } from '../probe';
// Skullbriar (commander) with counters is destroyed, goes to graveyard, then command zone, then is recast.
// Oracle: counters remain as it moves to any zone other than hand/library. CR 903.9a (704.6d) commander choice.
const p = new Probe([{ hand: ['Casualties of War'], battlefield: ['Swamp', 'Swamp', 'Swamp', 'Forest', 'Forest', 'Forest', 'Forest', 'Swamp'], commander: 'Skullbriar, the Walking Grave' }, {}], ['Ana', 'Gabo']);
const sk = p.find(0, 'Skullbriar, the Walking Grave', 'command');
p.act(0, { kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [sk], to: 'battlefield' } as any, { type: 'counter', seat: 0, iid: sk, kind: '+1/+1', delta: 3 } as any] });
p.lines = [];
p.act(0, { kind: 'cast', seat: 0, iid: p.hand(0, 'Casualties of War') });
for (let k = 0; k < 6 && p.ask(); k++) {
  const q: any = p.ask(); console.log('Q', q.kind, q.text, q.options ?? q.among?.map((i: string) => p.name(i)), q.min, q.max);
  if (q.kind === 'choose_modes') p.answer([q.options[1]]);
  else if (q.kind === 'choose_objects') p.answer([sk]);
  else p.answer(0);
}
console.log(p.log()); p.lines = [];
p.passAll();
console.log(p.log()); p.lines = [];
const where = () => Object.entries(p.state.players[0].zones).find(([, l]) => l.includes(sk))?.[0];
console.log('Skullbriar in', where(), 'counters', p.state.cards[sk]?.counters, 'ask', JSON.stringify(p.ask()));
// Move it to the command zone by hand, as the phone would (704.6d is only a note).
p.act(0, { kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [sk], to: 'command' } as any] });
console.log('Skullbriar in', where(), 'counters', p.state.cards[sk]?.counters);
console.log(p.log()); p.lines = [];
// Recast from the command zone (lands untapped by hand first).
p.act(0, { kind: 'manual', seat: 0, events: [{ type: 'untap', seat: 0, iids: p.state.players[0].zones.battlefield } as any] });
p.lines = [];
const r = p.act(0, { kind: 'cast', seat: 0, iid: sk });
console.log('cast refused?', r, 'stack', p.stack());
while (p.ask()) { console.log('Q', JSON.stringify(p.ask())); p.answer(0); }
p.passAll();
console.log(p.log());
console.log('Skullbriar in', where(), 'counters', p.state.cards[sk]?.counters);

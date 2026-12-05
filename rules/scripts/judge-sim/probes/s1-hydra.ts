import { Probe } from '../probe';
// Benevolent Hydra: +1 on +1/+1 counters put on ANOTHER creature you control; its tap ability targets ANOTHER creature (115.1, "another").
const p = new Probe([{ battlefield: ['Benevolent Hydra', 'Skullbriar, the Walking Grave'] }, {}], ['Ana', 'Gabo']);
const sk = p.field(0, 'Skullbriar, the Walking Grave'); const hy = p.field(0, 'Benevolent Hydra');
p.act(0, { kind: 'manual', seat: 0, events: [{ type: 'counter', seat: 0, iid: hy, kind: '+1/+1', delta: 2 } as any] });
console.log('Hydra after +2 by hand (expect 2, no self-boost)', p.state.cards[hy].counters);
for (let i = 0; i < 6 && !p.ask(); i++) p.act(p.snap.stack.priority!, { kind: 'pass', seat: p.snap.stack.priority! });
p.answer([sk]); p.passAll();
console.log('Skullbriar after trigger (expect 2)', p.state.cards[sk].counters);
p.lines = [];
const idx = p.behaviour('Benevolent Hydra')!.faces[0].abilities.findIndex((a: any) => a.kind === 'activated');
p.act(0, { kind: 'activate', seat: 0, iid: hy, index: idx });
while (p.ask()) { const q: any = p.ask(); console.log('Q', q.text, q.among?.map((i: string) => p.name(i)), '(Hydra itself should not be offered)'); p.answer([sk]); }
p.passAll();
console.log(p.log(), '\nHydra', p.state.cards[hy].counters, 'Skullbriar (expect 4)', p.state.cards[sk].counters);

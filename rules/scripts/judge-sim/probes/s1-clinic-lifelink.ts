import { Probe } from '../probe';
import { charsFor } from '../../../engine/characteristics';
// Witch's Clinic: {2},{T}: target commander gains lifelink until end of turn. Then Skullbriar hits: Ana should gain life (702.15b).
const p = new Probe([{ battlefield: ["Witch's Clinic", 'Forest', 'Forest'], commander: 'Skullbriar, the Walking Grave' }, {}], ['Ana', 'Gabo']);
const sk = p.find(0, 'Skullbriar, the Walking Grave', 'command');
p.act(0, { kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [sk], to: 'battlefield' } as any, { type: 'counter', seat: 0, iid: sk, kind: '+1/+1', delta: 2 } as any] });
p.lines = [];
const clinic = p.field(0, "Witch's Clinic");
const r = p.act(0, { kind: 'activate', seat: 0, iid: clinic, index: 1 });
console.log('refused?', r);
while (p.ask()) { const q: any = p.ask(); console.log('Q', q.text, q.among?.map((i: string) => p.name(i))); p.answer(q.kind === 'choose_objects' ? [q.among.includes(sk) ? sk : q.among[0]] : 0); }
p.passAll();
const ch: any = charsFor({ table: p.state, overlay: (p.snap as any).overlay }, p.catalog.behaviourOf)(sk);
console.log(p.log(), '\nkeywords now', ch?.keywords); p.lines = [];
for (let i = 0; i < 6 && !p.ask(); i++) p.act(p.snap.stack.priority!, { kind: 'pass', seat: p.snap.stack.priority! });
p.answer([sk]);
p.passAll();
console.log(p.log());
console.log('Ana life', p.state.players[0].life, 'Gabo life', p.state.players[1].life);

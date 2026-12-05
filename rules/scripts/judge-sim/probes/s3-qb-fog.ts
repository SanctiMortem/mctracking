import { Probe } from '../probe';
import { untilAsked, show, life, q, lands } from './s3-util';
// Questing Beast: "Combat damage that would be dealt by creatures you control can't be prevented." Defender casts Fog
// in the declare blockers step (unblocked). Damage should still be dealt.
const p = new Probe([{ battlefield: ['Questing Beast', 'Forest'] }, { battlefield: ['Forest', 'Grizzly Bears'], hand: ['Fog'] }]);
untilAsked(p); p.answer([p.field(0, 'Questing Beast')]);
console.log(q(p));
if (p.ask()?.seat === 1) p.answer([]);
show(p, 'attacked, no blocks'); console.log('step', p.state.step, 'priority', p.snap.stack.priority);
// pass seat 0 until Ana has priority in declare_blockers
for (let i = 0; i < 4 && !(p.snap.stack.priority === 1); i++) { const pr = p.snap.stack.priority; if (pr === null) break; p.act(pr, { kind: 'pass', seat: pr }); }
console.log('step', p.state.step, 'priority', p.snap.stack.priority);
p.act(1, { kind: 'cast', seat: 1, iid: p.hand(1, 'Fog'), pay: lands(p, 1, 1) }); p.passAll(); show(p, 'Fog');
for (let i = 0; i < 6; i++) { if (p.ask()) { const x = p.ask() as any; console.log(q(p)); p.answer(x.kind === 'divide' ? x.preset : 0); continue; } const pr = p.snap.stack.priority; if (pr === null || p.state.step === 'main2') break; p.act(pr, { kind: 'pass', seat: pr }); }
show(p, 'after damage'); console.log(life(p));

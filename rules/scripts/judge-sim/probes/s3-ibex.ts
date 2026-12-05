import { Probe } from '../probe';
import { show, q, untilAsked, life } from './s3-util';
// Pathbreaker Ibex attack trigger: creatures you control gain trample and +X/+X (X = greatest power). What does the phone log say?
const p = new Probe([{ battlefield: ['Pathbreaker Ibex', 'Hill Giant'] }, { battlefield: ['Wall of Wood'] }]);
untilAsked(p); p.answer([p.field(0, 'Pathbreaker Ibex'), p.field(0, 'Hill Giant')]);
show(p, 'attack'); console.log(q(p), p.stack());
for (let i = 0; i < 6 && !p.ask(); i++) { const pr = p.snap.stack.priority; if (pr === null) break; p.act(pr, { kind: 'pass', seat: pr }); }
show(p, 'trigger resolves'); console.log(q(p));
if (p.ask()?.seat === 1) { p.answer([p.field(1, 'Wall of Wood')]); while (p.ask()?.kind === 'choose_option' && p.ask()!.seat === 1) p.answer(1); }
show(p, 'blocks'); console.log(q(p));
const x = p.ask() as any; if (x) p.answer(x.kind === 'divide' ? x.preset : 0);
for (let i = 0; i < 6 && !p.ask() && p.state.step !== 'main2'; i++) { const pr = p.snap.stack.priority; if (pr === null) break; p.act(pr, { kind: 'pass', seat: pr }); }
show(p, 'damage'); console.log(life(p));

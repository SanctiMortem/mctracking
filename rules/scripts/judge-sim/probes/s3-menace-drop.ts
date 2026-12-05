import { Probe } from '../probe';
import { show, q, untilAsked, life } from './s3-util';
// Dani (seat 1) blocks a menace attacker with one creature three times (record #946-#972). 509.1b: illegal block declaration.
// After the third try the engine drops that block: is the defender told? Does the attacker then deal its damage to her?
const p = new Probe([{ battlefield: ['Goblin Heelcutter' === '' ? '' : 'Boggart Brute'] }, { battlefield: ['Grizzly Bears', 'Llanowar Elves'] }], ['Cara', 'Dani', 'Gabo', 'Ana']);
untilAsked(p); p.answer([p.field(0, 'Boggart Brute')]);
for (let k = 0; k < 3; k++) { console.log(q(p)); p.answer([p.field(1, 'Grizzly Bears')]); }
show(p, 'three single blocks on menace');
for (let i = 0; i < 6; i++) { if (p.ask()) { const x = p.ask() as any; console.log(q(p)); p.answer(x.kind === 'divide' ? x.preset : 0); continue; } const pr = p.snap.stack.priority; if (pr === null || p.state.step === 'main2') break; p.act(pr, { kind: 'pass', seat: pr }); }
show(p, 'damage'); console.log(life(p));
console.log('Dani view notes:', JSON.stringify((p.view(1) as any).rules?.recent ?? null));

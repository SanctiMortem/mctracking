import { Probe } from '../probe';
import { untilAsked, show, life, q } from './s3-util';
// Saryth: other tapped creatures you control have deathtouch -> an attacking (tapped) trampler needs only 1 per blocker (702.19c).
const p = new Probe([{ battlefield: ['Beorn the Fierce', 'Forest', "Saryth, the Viper's Fang"] }, { battlefield: ['Grizzly Bears', 'Wall of Wood'] }]);
untilAsked(p); p.answer([p.field(0, 'Beorn the Fierce')]); untilAsked(p);
p.answer([p.field(0, 'Beorn the Fierce')]);
p.answer([p.field(1, 'Grizzly Bears'), p.field(1, 'Wall of Wood')]);
show(p, 'blocks'); console.log('priority', p.snap.stack.priority, 'step', p.state.step, q(p));
for (let i = 0; i < 6 && !p.ask(); i++) { const pr = p.snap.stack.priority; if (pr === null) break; p.act(pr, { kind: 'pass', seat: pr }); }
show(p, 'passed'); console.log(q(p));
const x = p.ask() as any;
if (x?.kind === 'divide') { p.answer([1, 1, 4]); show(p, 'answered [1,1,4]'); console.log(q(p)); }
for (let i = 0; i < 4 && !p.ask(); i++) { const pr = p.snap.stack.priority; if (pr === null) break; p.act(pr, { kind: 'pass', seat: pr }); }
show(p, 'end'); console.log(life(p));

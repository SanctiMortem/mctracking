import { Probe } from '../probe';
import { show, q, lands, untilAsked } from './s3-util';
// Triumph of the Hordes: until end of turn +1/+1, trample, infect. Unblocked damage to a player = poison counters (702.90b);
// to a blocker = -1/-1 counters (702.90c). 10 poison loses (704.5c). Trample over a blocker with infect.
const p = new Probe([{ battlefield: ['Forest', 'Forest', 'Forest', 'Forest', 'Hill Giant', 'Grizzly Bears'], hand: ['Triumph of the Hordes'] }, { battlefield: ['Wall of Wood'] }]);
p.act(0, { kind: 'cast', seat: 0, iid: p.hand(0, 'Triumph of the Hordes'), pay: lands(p, 0, 4) }); p.passAll(); show(p, 'Triumph resolves');
const giant = p.field(0, 'Hill Giant');
console.log('view text for Hill Giant (what the phone shows):', JSON.stringify((p.view(0) as any).rules?.chars?.[giant] ?? (p.snap as any).overlay?.until ?? null).slice(0, 400));
untilAsked(p); p.answer([giant, p.field(0, 'Grizzly Bears')]);
if (p.ask()?.seat === 1) { p.answer([p.field(1, 'Wall of Wood')]); while (p.ask()?.kind === 'choose_option' && p.ask()!.seat === 1) p.answer(1); }
show(p, 'attack, Wall of Wood blocks'); console.log(q(p));
for (let i = 0; i < 8; i++) { if (p.ask()) { const x = p.ask() as any; console.log(q(p)); p.answer(x.kind === 'divide' ? x.preset : 0); continue; } const pr = p.snap.stack.priority; if (pr === null || p.state.step === 'main2') break; p.act(pr, { kind: 'pass', seat: pr }); }
show(p, 'damage');
const ana = p.state.players[1] as any;
console.log('Ana life', ana.life, 'poison', ana.poison ?? ana.counters ?? null, 'Wall', JSON.stringify(p.state.cards[p.state.players[1].zones.battlefield.find((i) => p.name(i).startsWith('Wall')) ?? ''] ?? 'gone'));

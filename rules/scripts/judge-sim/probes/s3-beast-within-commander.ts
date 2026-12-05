import { Probe } from '../probe';
import { show, q, lands, untilAsked } from './s3-util';
// Beast Within on an opponent's commander on the battlefield: commander dies; its owner may put it in the command zone (903.9a/704.6d);
// its controller gets a 3/3 Beast. Ana's commander is cast from the command zone first.
const p = new Probe([{ battlefield: ['Forest', 'Forest', 'Forest'], hand: ['Beast Within'] }, { commander: 'Beorn the Fierce', battlefield: ['Forest', 'Forest', 'Forest', 'Forest', 'Forest'] }]);
// Move to Ana's turn to cast her commander
p.passAll(); for (let i = 0; i < 40 && !(p.state.activeSeat === 1 && p.state.step === 'main1'); i++) { if (p.ask()) { const x = p.ask() as any; p.answer(x.kind === 'choose_objects' ? [] : 0); continue; } const pr = p.snap.stack.priority; if (pr === null) break; p.act(pr, { kind: 'pass', seat: pr }); }
const cmd = p.find(1, 'Beorn the Fierce', 'command');
const r = p.act(1, { kind: 'cast', seat: 1, iid: cmd, pay: lands(p, 1, 5) }); p.passAll(); show(p, 'Ana casts her commander'); console.log('refused?', r);
const beorn = p.field(1, 'Beorn the Fierce');
// Gabo casts Beast Within on it (instant, Ana's main phase: Gabo needs priority; Ana passes)
p.act(1, { kind: 'pass', seat: 1 });
const r2 = p.act(0, { kind: 'cast', seat: 0, iid: p.hand(0, 'Beast Within'), pay: lands(p, 0, 3) }); console.log('cast refused?', r2, q(p));
if (p.ask()) p.answer([beorn]);
p.passAll(); show(p, 'Beast Within resolved'); console.log(q(p));
for (const s of [0, 1]) console.log(p.state.players[s].name, 'bf', p.state.players[s].zones.battlefield.map((i) => p.name(i)).filter((n) => !n.startsWith('Forest')), 'gy', p.state.players[s].zones.graveyard.map((i) => p.name(i)), 'cmd', p.state.players[s].zones.command.map((i) => p.name(i)));

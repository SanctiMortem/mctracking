import { Probe } from '../probe';
// Untimely Malfunction mode 3: "One or two target creatures can't block this turn" — cast in my main phase on Ana's two creatures, then attack.
const p = new Probe([{ hand: ['Untimely Malfunction'], battlefield: ['Mountain', 'Mountain', 'Gingerbrute'] }, { battlefield: ['Grizzly Bears', 'Serra Angel'] }]);
p.act(0, { kind: 'cast', seat: 0, iid: p.hand(0, 'Untimely Malfunction') });
p.answer(['2']);
const q = p.ask() as any; console.log('Q', q?.text, 'min', q?.min, 'max', q?.max, q?.among?.map((i: string) => p.name(i)));
if (q) p.answer([p.field(1, 'Grizzly Bears'), p.field(1, 'Serra Angel')].slice(0, q.max));
console.log(p.log(), p.stack()); p.lines = [];
p.passAll(); console.log(p.log()); p.lines = [];
for (let i = 0; i < 6 && !p.ask(); i++) p.act(p.snap.stack.priority!, { kind: 'pass', seat: p.snap.stack.priority! });
p.answer([p.field(0, 'Gingerbrute')]);
console.log(p.log(), 'Ana life', p.state.players[1].life);

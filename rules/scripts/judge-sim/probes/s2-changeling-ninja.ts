import { Probe } from '../probe';
// Ingenious Infiltrator: "a Ninja you control deals combat damage" — Changeling Outcast is every creature type (702.73a), so a Ninja.
const p = new Probe([{ battlefield: ['Ingenious Infiltrator', 'Changeling Outcast'] }, {}]);
for (let i = 0; i < 6 && !p.ask(); i++) p.act(p.snap.stack.priority!, { kind: 'pass', seat: p.snap.stack.priority! });
console.log(p.log()); p.lines = [];
p.answer([p.field(0, 'Ingenious Infiltrator'), p.field(0, 'Changeling Outcast')]);
console.log(p.log()); p.lines = [];
console.log('stack', p.stack());
const h = p.state.players[0].zones.hand.length;
p.passAll(); p.passAll(); console.log(p.log());
console.log('cards drawn (expect 2):', p.state.players[0].zones.hand.length - h);

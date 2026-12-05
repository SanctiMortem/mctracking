import { Probe } from '../probe';
// Ninjutsu (702.49): after blockers are declared, return an unblocked attacker to hand, put the Ninja onto the battlefield tapped and attacking.
const p = new Probe([{ battlefield: ['Changeling Outcast', 'Island', 'Swamp'], hand: ['Ingenious Infiltrator'] }, { battlefield: ['Grizzly Bears'] }]);
for (let i = 0; i < 6 && !p.ask(); i++) p.act(p.snap.stack.priority!, { kind: 'pass', seat: p.snap.stack.priority! });
p.answer([p.field(0, 'Changeling Outcast')]);
console.log(p.log()); p.lines = [];
console.log('step', p.state.step, 'priority', p.snap.stack.priority, 'ask', p.ask()?.text);
const b = p.behaviour('Ingenious Infiltrator')!;
const idx = b.faces[0].abilities.findIndex((a) => a.kind === 'keyword' && a.name === 'ninjutsu');
console.log('ninjutsu index', idx);
// Try during declare attackers / blockers if we have priority
const r = p.act(0, { kind: 'activate', seat: 0, iid: p.hand(0, 'Ingenious Infiltrator'), index: idx });
console.log('activate ->', r); console.log(p.log()); p.lines = [];
console.log('Infiltrator zone:', Object.entries(p.state.players[0].zones).find(([, l]) => l.includes(p.state.players[0].zones.hand[0] ?? '-'))?.[0], 'hand', p.state.players[0].zones.hand.map((i) => p.name(i)));
console.log('life Ana', p.state.players[1].life, 'step', p.state.step);

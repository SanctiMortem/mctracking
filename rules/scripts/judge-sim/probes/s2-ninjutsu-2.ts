import { Probe } from '../probe';
// Ninjutsu with a blockable attacker the defender chooses not to block: is there a priority window in declare blockers, and does ninjutsu work?
const p = new Probe([{ battlefield: ['Gingerbrute', 'Island', 'Swamp'], hand: ['Ingenious Infiltrator'] }, { battlefield: ['Grizzly Bears'] }]);
for (let i = 0; i < 6 && !p.ask(); i++) p.act(p.snap.stack.priority!, { kind: 'pass', seat: p.snap.stack.priority! });
p.answer([p.field(0, 'Gingerbrute')]);
console.log(p.log()); p.lines = [];
p.answer([]); // Ana: no blocks
console.log(p.log()); p.lines = [];
console.log('step', p.state.step, 'priority', p.snap.stack.priority, 'ask', p.ask()?.text);
const r = p.act(0, { kind: 'activate', seat: 0, iid: p.hand(0, 'Ingenious Infiltrator'), index: 0 });
console.log('activate ninjutsu ->', r, p.log());

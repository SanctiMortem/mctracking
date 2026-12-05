import { Probe } from '../probe';
// Kaalia attacks Ana with an Angel and a Dragon in hand. Are we asked which card, and does it attack Ana?
const p = new Probe([
  { battlefield: ['Kaalia of the Vast', 'Plains'], hand: ['Avacyn, Angel of Hope', 'Balefire Dragon', 'Swords to Plowshares'], commander: 'Kaalia of the Vast' },
  { battlefield: ['Grizzly Bears'] }, {}, {},
]);
for (let i = 0; i < 12 && !p.ask(); i++) p.act(p.snap.stack.priority!, { kind: 'pass', seat: p.snap.stack.priority! });
console.log(p.log()); p.lines = [];
p.answer([p.field(0, 'Kaalia of the Vast')]);
console.log(p.log()); p.lines = [];
// If asked whom, choose Ana (index 0)
let q = p.ask(); let n = 0;
while (q && n++ < 8) {
  console.log('Q:', JSON.stringify(q));
  if (q.kind === 'choose_option') p.answer(0);
  else if (q.kind === 'choose_objects') p.answer(q.among.slice(0, Math.max(q.min, 1)));
  else if ((q as any).kind === 'yes_no' || (q as any).kind === 'confirm') p.answer(true);
  else p.answer(true);
  console.log(p.log()); p.lines = [];
  if (p.snap.stack.items.length && !p.ask()) { console.log('stack', p.stack()); p.passAll(); console.log(p.log()); p.lines = []; }
  q = p.ask();
}
p.passAll(); console.log(p.log());
const av = p.state.players[0].zones.battlefield.filter((i) => p.name(i).startsWith('Avacyn') || p.name(i).startsWith('Balefire'));
console.log('ANGEL/DRAGON on field:', av.map((i) => p.name(i) + ' tapped=' + p.state.cards[i].tapped));
console.log('lives', p.state.players.map((x) => x.life), 'step', p.state.step);
console.log('combat', JSON.stringify((p.snap as any).combat ?? (p.state as any).combat));

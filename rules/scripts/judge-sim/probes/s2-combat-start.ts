import { Probe } from '../probe';
const names = (p: Probe, s: number) => p.state.players[s].zones.battlefield.map((i) => `${p.name(i)}${p.state.cards[i].tapped ? '(T)' : ''}`);
// Beginning of combat on my turn, commander on the battlefield: Urabrask's Forge (oil + X/1 Horror, trample haste) and
// Loyal Apprentice (lieutenant: Thopter with flying that gains haste). Both tokens should be offered as attackers.
const p = new Probe([{ battlefield: ["Urabrask's Forge", 'Loyal Apprentice'], commander: 'Goro-Goro and Satoru' }, { battlefield: ['Grizzly Bears'] }]);
const cmd = p.find(0, 'Goro-Goro and Satoru', 'command');
p.act(0, { kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [cmd], to: 'battlefield' }] } as any);
p.lines = [];
for (let i = 0; i < 10 && !(p.ask()?.text ?? '').includes('attack'); i++) { if (p.ask()) { console.log(' Q', p.ask()!.text); p.answer((p.ask() as any).items ? (p.ask() as any).items.map((x: any) => x.id) : 0); continue; } p.act(p.snap.stack.priority!, { kind: 'pass', seat: p.snap.stack.priority! }); }
console.log(p.log()); p.lines = [];
console.log('Gabo bf', names(p, 0));
console.log('attack question among:', (p.ask() as any)?.among?.map((i: string) => p.name(i)));
// Thopter keywords as the engine sees them
const thop = p.state.players[0].zones.battlefield.find((i) => p.name(i).startsWith('Thopter'));
if (thop) console.log('Thopter def', JSON.stringify(p.state.defs[p.state.cards[thop].defId]));
// Two turns later: the Thopter attacks alone; can Grizzly Bears (no flying/reach) block it?
p.answer([]); p.lines = [];
for (let i = 0; i < 80; i++) {
  const q = p.ask() as any;
  if (q) {
    if (q.seat === 0 && /attack/.test(q.text) && p.state.turn > 3) break;
    if (q.kind === 'order_items') p.answer(q.items.map((x: any) => x.id)); else if (q.kind === 'choose_objects') p.answer(q.min ? q.among.slice(0, q.min) : []); else p.answer(0);
    continue;
  }
  p.act(p.snap.stack.priority!, { kind: 'pass', seat: p.snap.stack.priority! });
}
console.log('turn', p.state.turn, 'attack among', (p.ask() as any)?.among?.map((i: string) => p.name(i)));
const t = p.state.players[0].zones.battlefield.find((i) => p.name(i).startsWith('Thopter'))!;
p.lines = [];
p.answer([t]);
console.log(p.log());

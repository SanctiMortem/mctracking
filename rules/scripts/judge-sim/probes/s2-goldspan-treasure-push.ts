import { Probe } from '../probe';
const names = (p: Probe, s: number, z: 'battlefield' | 'graveyard' | 'hand' = 'battlefield') => p.state.players[s].zones[z].map((i) => p.name(i));
// Goldspan Dragon attacks -> Treasure (attack trigger). Then: Treasure sacrificed for mana through the pay path (Goldspan: 2 mana of one colour),
// which also turns on Fatal Push's revolt (a permanent left the battlefield under your control) -> Push kills a mana value 4 creature.
const p = new Probe([{ battlefield: ['Goldspan Dragon'], hand: ['Fatal Push'] }, { battlefield: ['Serra Angel', 'Phyrexian Rager'] }]);
for (let i = 0; i < 6 && !p.ask(); i++) p.act(p.snap.stack.priority!, { kind: 'pass', seat: p.snap.stack.priority! });
p.answer([p.field(0, 'Goldspan Dragon')]);
console.log(p.log()); p.lines = [];
if (p.ask()) { console.log('blocks?', p.ask()!.text); p.answer([]); }
p.passAll(); console.log(p.log()); p.lines = [];
console.log('Gabo bf', names(p, 0), 'Ana life', p.state.players[1].life, 'step', p.state.step);
const tre = p.state.players[0].zones.battlefield.find((i) => p.name(i).startsWith('Treasure'));
if (tre) {
  const tb = p.catalog; void tb;
  // Which ability index does the Treasure have? Try 0 (its own), and see what mana it gave.
  const r = p.act(0, { kind: 'cast', seat: 0, iid: p.hand(0, 'Fatal Push'), pay: { sources: [{ iid: tre, index: 0 }] } });
  console.log('cast Push ->', r, p.log(), 'pool', JSON.stringify(p.snap.pool)); p.lines = [];
  const q = p.ask() as any; console.log('Push among', q?.among?.map((i: string) => p.name(i)));
  if (q) p.answer([p.field(1, 'Serra Angel')]);
  p.passAll(); console.log(p.log());
  console.log('Ana bf (Serra Angel MV4 should be gone via revolt)', names(p, 1), 'pool', JSON.stringify(p.snap.pool));
}

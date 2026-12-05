import { Probe } from '../probe';
const names = (p: Probe, s: number, z: 'battlefield' | 'graveyard' | 'hand' | 'exile' = 'battlefield') => p.state.players[s].zones[z].map((i) => p.name(i));
const tapped = (p: Probe, s: number) => p.state.players[s].zones.battlefield.filter((i) => p.state.cards[i].tapped).map((i) => p.name(i));
// A: Gabo bolts Ana; Ana (commander Goro-Goro on battlefield) casts Fierce Guardianship. Is the free cast offered? Countered to graveyard?
{
  const p = new Probe([{ hand: ['Lightning Bolt'], battlefield: ['Mountain'] }, { hand: ['Fierce Guardianship'], battlefield: ['Island', 'Island', 'Island'], commander: 'Goro-Goro and Satoru' }]);
  const cmd = p.find(1, 'Goro-Goro and Satoru', 'command');
  p.act(1, { kind: 'manual', seat: 1, events: [{ type: 'move', seat: 1, iids: [cmd], to: 'battlefield' }] } as any);
  console.log('[A] Goro on bf:', names(p, 1)); p.lines = [];
  p.act(0, { kind: 'cast', seat: 0, iid: p.hand(0, 'Lightning Bolt') });
  console.log(p.log()); p.lines = [];
  if (p.ask()) p.answer(['p1']);
  console.log(p.log(), p.stack()); p.lines = [];
  p.act(0, { kind: 'pass', seat: 0 });
  const bolt = p.snap.stack.items[0];
  p.act(1, { kind: 'cast', seat: 1, iid: p.hand(1, 'Fierce Guardianship') });
  console.log(p.log()); p.lines = [];
  if (p.ask()) { console.log(' among', (p.ask() as any).among); p.answer([(p.ask() as any).among.find((x: string) => x.includes(bolt.id)) ?? (p.ask() as any).among[0]]); }
  console.log(p.log(), p.stack()); p.lines = [];
  console.log('[A] Ana lands tapped (want none: free cast):', tapped(p, 1), 'pool', JSON.stringify(p.snap.pool));
  p.passAll(); console.log(p.log());
  console.log('[A] Ana life', p.state.players[1].life, 'Gabo gy', names(p, 0, 'graveyard'), 'Ana gy', names(p, 1, 'graveyard'));
}
// B: Gabo casts Vandalblast on Ana's Sol Ring; Ana answers with Swan Song. Bird for Gabo?
{
  const p = new Probe([{ hand: ['Vandalblast'], battlefield: ['Mountain'] }, { hand: ['Swan Song'], battlefield: ['Island', 'Sol Ring'] }]);
  p.act(0, { kind: 'cast', seat: 0, iid: p.hand(0, 'Vandalblast') });
  if (p.ask()) { console.log('[B] Vandalblast among', (p.ask() as any).among.map((i: string) => p.name(i))); p.answer([p.field(1, 'Sol Ring')]); }
  p.lines = [];
  p.act(0, { kind: 'pass', seat: 0 });
  p.act(1, { kind: 'cast', seat: 1, iid: p.hand(1, 'Swan Song') });
  if (p.ask()) { console.log('[B] Swan Song among', (p.ask() as any).among); p.answer([(p.ask() as any).among[0]]); }
  console.log(p.log(), p.stack()); p.lines = [];
  p.passAll(); console.log(p.log());
  console.log('[B] Gabo bf', names(p, 0), 'Ana bf', names(p, 1), 'Gabo gy', names(p, 0, 'graveyard'));
}
// C: Fierce Guardianship on a creature spell: should not be a legal target.
{
  const p = new Probe([{ hand: ['Grizzly Bears'], battlefield: ['Forest', 'Forest'] }, { hand: ['Fierce Guardianship'], battlefield: ['Island', 'Island', 'Island'] }]);
  p.act(0, { kind: 'cast', seat: 0, iid: p.hand(0, 'Grizzly Bears') });
  p.act(0, { kind: 'pass', seat: 0 }); p.lines = [];
  const r = p.act(1, { kind: 'cast', seat: 1, iid: p.hand(1, 'Fierce Guardianship') });
  console.log('[C] refusal', r, p.log(), 'ask', JSON.stringify(p.ask()));
}

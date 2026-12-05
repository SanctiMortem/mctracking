import { Probe } from '../probe';
const names = (p: Probe, s: number) => p.state.players[s].zones.battlefield.map((i) => p.name(i));
// Fatal Push revolt with a NONTOKEN permanent leaving first (Mind Stone sacrificed), then Push on mana value 3 (Phyrexian Rager).
// Control: Push on Grizzly Bears (MV 2) with no revolt.
{
  const p = new Probe([{ hand: ['Fatal Push'] }, { battlefield: ['Grizzly Bears'] }]);
  p.act(0, { kind: 'cast', seat: 0, iid: p.hand(0, 'Fatal Push') }); p.answer([p.field(1, 'Grizzly Bears')]); p.passAll();
  console.log('[control MV2] Ana bf', names(p, 1));
}
{
  const p = new Probe([{ hand: ['Fatal Push'], battlefield: ['Mind Stone', 'Swamp'] }, { battlefield: ['Phyrexian Rager'] }]);
  const b = p.behaviour('Mind Stone')!; console.log('Mind Stone abilities', b.faces[0].abilities.map((a) => a.kind));
  const idx = b.faces[0].abilities.findIndex((a) => a.kind === 'activated' && !a.isManaAbility);
  p.act(0, { kind: 'activate', seat: 0, iid: p.field(0, 'Mind Stone'), index: idx });
  p.passAll(); console.log(p.log()); p.lines = [];
  console.log('Gabo bf', names(p, 0));
  p.act(0, { kind: 'cast', seat: 0, iid: p.hand(0, 'Fatal Push') }); p.answer([p.field(1, 'Phyrexian Rager')]); p.passAll();
  console.log(p.log());
  console.log('[revolt MV3] Ana bf (Rager should be gone)', names(p, 1));
}
// Goldspan: which mana abilities does a Treasure have while Goldspan is out, and what does each add?
for (const index of [0, 1]) {
  const p = new Probe([{ battlefield: ['Goldspan Dragon'] }, {}]);
  // make a Treasure by attacking
  for (let i = 0; i < 6 && !p.ask(); i++) p.act(p.snap.stack.priority!, { kind: 'pass', seat: p.snap.stack.priority! });
  p.answer([p.field(0, 'Goldspan Dragon')]); p.act(0, { kind: 'pass', seat: 0 }); p.act(1, { kind: 'pass', seat: 1 }); console.log(p.log(), p.stack(), p.state.step); p.lines = [];
  const tre = p.field(0, 'Treasure');
  const r = p.act(0, { kind: 'activate', seat: 0, iid: tre, index });
  if (p.ask()) { console.log(' ask', p.ask()!.text, JSON.stringify((p.ask() as any).options)); p.answer(0); }
  console.log(`[Treasure index ${index}]`, r, p.log(), 'pool', JSON.stringify(p.snap.pool));
}
// Treasure sacrificed for mana BEFORE casting Push (separate step), then Push on Serra Angel (MV 4).
{
  const p = new Probe([{ battlefield: ['Goldspan Dragon'], hand: ['Fatal Push'] }, { battlefield: ['Serra Angel'] }]);
  for (let i = 0; i < 6 && !p.ask(); i++) p.act(p.snap.stack.priority!, { kind: 'pass', seat: p.snap.stack.priority! });
  p.answer([p.field(0, 'Goldspan Dragon')]); p.act(0, { kind: 'pass', seat: 0 }); p.act(1, { kind: 'pass', seat: 1 }); console.log(p.log(), p.stack()); p.lines = [];
  p.act(0, { kind: 'activate', seat: 0, iid: p.field(0, 'Treasure'), index: 0 });
  if (p.ask()) p.answer(0);
  console.log('[sac first]', p.log(), JSON.stringify(p.snap.pool)); p.lines = [];
  p.act(0, { kind: 'cast', seat: 0, iid: p.hand(0, 'Fatal Push') }); if (p.ask()) p.answer([p.field(1, 'Serra Angel')]);
  p.act(0, { kind: 'pass', seat: 0 }); p.act(1, { kind: 'pass', seat: 1 });
  console.log(p.log(), 'Ana bf (Angel should be gone)', names(p, 1));
}

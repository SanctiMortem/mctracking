import { Probe } from '../probe';
import { charsFor } from '../../../engine/characteristics';
// (a) Rancor attached by hand to Skullbriar: +2/+0 and trample; destroyed -> returns to owner's hand (603.6c leaves-the-battlefield trigger).
// (b) Vraska Joins Up ETB: deathtouch counter on each creature you control; Skullbriar (legendary) hits a player -> draw.
// (c) Duskfang Mentor's {1}{B},{T}: +1/+1 on each creature with lifelink — does a lifelink counter count?
{
  const p = new Probe([{ hand: ['Casualties of War'], battlefield: ['Skullbriar, the Walking Grave', 'Rancor'] }, {}], ['Ana', 'Gabo']);
  const sk = p.field(0, 'Skullbriar, the Walking Grave'); const rc = p.field(0, 'Rancor');
  p.act(0, { kind: 'manual', seat: 0, events: [{ type: 'attach', seat: 0, iid: rc, to: sk } as any] });
  const ch: any = charsFor({ table: p.state, overlay: (p.snap as any).overlay }, p.catalog.behaviourOf)(sk);
  console.log('attachedTo', p.state.cards[rc].attachedTo, 'Skullbriar P/T', ch?.power, ch?.toughness, ch?.keywords);
  p.lines = [];
  p.act(0, { kind: 'cast', seat: 0, iid: p.hand(0, 'Casualties of War') });
  p.answer([2]);
  while (p.ask()) p.answer([rc]);
  p.passAll();
  console.log(p.log(), '\nstack', p.stack()); p.passAll();
  console.log(p.log());
  console.log('Rancor zone', Object.entries(p.state.players[0].zones).find(([, l]) => l.includes(rc))?.[0]);
}
{
  const p = new Probe([{ hand: ['Vraska Joins Up'], battlefield: ['Skullbriar, the Walking Grave', 'Duskfang Mentor', 'Swamp', 'Forest', 'Swamp', 'Swamp'] }, { battlefield: ['Craw Wurm'] }], ['Ana', 'Gabo']);
  const sk = p.field(0, 'Skullbriar, the Walking Grave');
  p.act(0, { kind: 'cast', seat: 0, iid: p.hand(0, 'Vraska Joins Up') });
  p.passAll(); p.passAll();
  console.log('--- Vraska ---\n' + p.log(), 'counters', p.state.cards[sk].counters); p.lines = [];
  // Give Skullbriar a lifelink counter by hand, then Duskfang Mentor's ability.
  p.act(0, { kind: 'manual', seat: 0, events: [{ type: 'counter', seat: 0, iid: sk, kind: 'lifelink', delta: 1 } as any] });
  const dm = p.field(0, 'Duskfang Mentor');
  const idx = p.behaviour('Duskfang Mentor')!.faces[0].abilities.findIndex((a: any) => a.kind === 'activated');
  p.act(0, { kind: 'activate', seat: 0, iid: dm, index: idx }); p.passAll();
  console.log(p.log(), 'Skullbriar counters after Mentor', p.state.cards[sk].counters); p.lines = [];
  const hand0 = p.state.players[0].zones.hand.length;
  for (let i = 0; i < 6 && !p.ask(); i++) p.act(p.snap.stack.priority!, { kind: 'pass', seat: p.snap.stack.priority! });
  p.answer([sk]);
  if (p.ask()?.seat === 1) p.answer([]);
  console.log(p.log(), '\nstack', p.stack()); p.lines = [];
  p.passAll(); while (p.ask()) { console.log('Q', JSON.stringify(p.ask())); p.answer(0 as any); p.passAll(); }
  console.log(p.log(), '\ndrew', p.state.players[0].zones.hand.length - hand0, 'Ana life', p.state.players[0].life);
}

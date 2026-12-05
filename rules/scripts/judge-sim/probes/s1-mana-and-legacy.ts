import { Probe } from '../probe';
// (a) Is mana required? Casualties of War with no lands at all (601.2g-h).
// (b) Life's Legacy: additional cost "sacrifice a creature" (601.2b, 601.2h); draws = sacrificed creature's power (608.2h LKI).
{
  const p = new Probe([{ hand: ['Casualties of War'] }, { battlefield: ['Grizzly Bears'] }], ['Ana', 'Gabo']);
  const r = p.act(0, { kind: 'cast', seat: 0, iid: p.hand(0, 'Casualties of War') });
  console.log('--- no lands --- refused?', r, p.log(), 'stack', p.stack());
}
for (const bf of [['Forest', 'Forest'], ['Forest', 'Forest', 'Craw Wurm', 'Grizzly Bears']]) {
  const p = new Probe([{ hand: ["Life's Legacy"], battlefield: bf }, {}], ['Ana', 'Gabo']);
  const hand0 = p.state.players[0].zones.hand.length;
  const r = p.act(0, { kind: 'cast', seat: 0, iid: p.hand(0, "Life's Legacy") });
  for (let k = 0; k < 4 && p.ask(); k++) { const q: any = p.ask(); console.log('Q', q.kind, q.text, q.among?.map((i: string) => p.name(i))); p.answer(q.kind === 'choose_objects' ? [q.among.find((i: string) => p.name(i).startsWith('Craw')) ?? q.among[0]] : 0); }
  p.passAll();
  console.log(`--- Life's Legacy with ${bf.join(', ')} --- refused?`, r, '\n' + p.log());
  console.log('cards drawn', p.state.players[0].zones.hand.length - hand0 + 1, 'bf', p.state.players[0].zones.battlefield.map((i) => p.name(i)));
}

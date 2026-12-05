import { Probe } from '../probe';
const names = (p: Probe, s: number, z: 'battlefield' | 'hand' | 'graveyard' = 'battlefield') => p.state.players[s].zones[z].map((i) => p.name(i));
const tapped = (p: Probe, s: number) => p.state.players[s].zones.battlefield.filter((i) => p.state.cards[i].tapped).map((i) => p.name(i));
const opp = { battlefield: ['Grizzly Bears', 'Sol Ring', 'Forest', 'Shivan Dragon'] };
const lands7 = ['Island', 'Island', 'Island', 'Island', 'Island', 'Island', 'Island'];
// Cyclonic Rift (normal): targets = nonland permanents I don't control
{
  const p = new Probe([{ hand: ['Cyclonic Rift'], battlefield: ['Island', 'Island', 'Gingerbrute'] }, opp]);
  p.act(0, { kind: 'cast', seat: 0, iid: p.hand(0, 'Cyclonic Rift') });
  console.log('[Rift] among', (p.ask() as any)?.among.map((i: string) => p.name(i)));
  p.answer([p.field(1, 'Shivan Dragon')]); p.passAll(); console.log(p.log());
  console.log(' Ana bf', names(p, 1), 'Ana hand', names(p, 1, 'hand'));
}
// Cyclonic Rift overload (info.alt as the phone could send it): no target, bounce EACH nonland permanent opponents control; cost {6}{U}.
{
  const p = new Probe([{ hand: ['Cyclonic Rift'], battlefield: [...lands7, 'Gingerbrute'] }, opp]);
  const isl = p.state.players[0].zones.battlefield.filter((i) => p.name(i).startsWith('Island'));
  p.act(0, { kind: 'cast', seat: 0, iid: p.hand(0, 'Cyclonic Rift'), info: { alt: 'overload' }, pay: { sources: isl.map((iid) => ({ iid, index: 0 })) } });
  console.log('[Rift overload] ask:', p.ask()?.text, (p.ask() as any)?.among?.map((i: string) => p.name(i)));
  if (p.ask()) p.answer([p.field(1, 'Grizzly Bears')]);
  p.passAll(); console.log(p.log());
  console.log(' Gabo bf', names(p, 0), 'Ana bf', names(p, 1), 'pool', JSON.stringify(p.snap.pool));
}
// Vandalblast overload
{
  const p = new Probe([{ hand: ['Vandalblast'], battlefield: ['Mountain', 'Mountain', 'Mountain', 'Mountain', 'Mountain', 'Mind Stone'] }, { battlefield: ['Sol Ring', 'Arcane Signet'] }]);
  p.act(0, { kind: 'cast', seat: 0, iid: p.hand(0, 'Vandalblast'), info: { alt: 'overload' } });
  console.log('[Vandalblast overload] ask:', p.ask()?.text);
  if (p.ask()) p.answer([(p.ask() as any).among[0]]);
  p.passAll();
  console.log(' Gabo bf', names(p, 0), 'Ana bf', names(p, 1));
}
// Crux of Fate: the mode choice
{
  const p = new Probe([{ hand: ['Crux of Fate'], battlefield: ['Goldspan Dragon', 'Gingerbrute'] }, { battlefield: ['Shivan Dragon', 'Grizzly Bears'] }]);
  p.act(0, { kind: 'cast', seat: 0, iid: p.hand(0, 'Crux of Fate') });
  const q = p.ask() as any; console.log('[Crux] Q', q?.kind, q?.text, JSON.stringify(q?.options));
  if (q) p.answer(['1']);
  p.passAll(); console.log(p.log());
  console.log(' Gabo bf', names(p, 0), 'Ana bf', names(p, 1));
}
// Untimely Malfunction mode 2: change the target of Ana's Lightning Bolt (aimed at my Gingerbrute) to her own Grizzly Bears
{
  const p = new Probe([{ hand: ['Lightning Bolt'], battlefield: ['Mountain', 'Grizzly Bears'] }, { hand: ['Untimely Malfunction'], battlefield: ['Mountain', 'Mountain', 'Gingerbrute'] }]);
  p.act(0, { kind: 'cast', seat: 0, iid: p.hand(0, 'Lightning Bolt') }); p.answer([p.field(1, 'Gingerbrute')]);
  p.act(0, { kind: 'pass', seat: 0 }); p.lines = [];
  p.act(1, { kind: 'cast', seat: 1, iid: p.hand(1, 'Untimely Malfunction') });
  let q = p.ask() as any; console.log('[Malfunction] Q', q?.kind, q?.text, JSON.stringify(q?.options));
  if (q) p.answer(['1']);
  q = p.ask() as any; console.log(' then', q?.text, q?.among, p.log());
  p.lines = [];
  // mode 3: one or two target creatures can't block
  const p2 = new Probe([{ battlefield: ['Gingerbrute'] }, { hand: ['Untimely Malfunction'], battlefield: ['Mountain', 'Mountain', 'Grizzly Bears', 'Serra Angel'] }]);
  p2.act(0, { kind: 'pass', seat: 0 });
  p2.act(1, { kind: 'cast', seat: 1, iid: p2.hand(1, 'Untimely Malfunction') });
  p2.answer(['2']); const q2 = p2.ask() as any; console.log(' [mode 3] Q', q2?.text, q2?.min, q2?.max, q2?.among?.map((i: string) => p2.name(i)));
}

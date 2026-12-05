import { Probe } from '../probe';
import { show, q, lands } from './s3-util';
// Natural Order: additional cost "sacrifice a green creature" (601.2b/h) then search a green creature onto the battlefield.
// Green Sun's Zenith: X, search green creature with MV <= X, then GSZ shuffles itself into the library.
{
  const p = new Probe([{ battlefield: ['Forest', 'Forest', 'Forest', 'Forest', 'Llanowar Elves', 'Hill Giant'], hand: ['Natural Order'], library: ['Gigantic Big Bear', 'Craterhoof Behemoth', 'Grizzly Bears'] }, {}]);
  const r = p.act(0, { kind: 'cast', seat: 0, iid: p.hand(0, 'Natural Order'), pay: lands(p, 0, 4) }); show(p, 'cast Natural Order'); console.log('refused?', r, q(p));
  console.log('sac offered', (p.ask() as any)?.among?.map((i: string) => p.name(i)));
  if (p.ask()) p.answer([p.field(0, 'Llanowar Elves')]); show(p, 'sacrificed'); console.log(q(p));
  p.passAll(); show(p, 'resolve'); console.log(q(p), 'among', (p.ask() as any)?.among?.map((i: string) => p.name(i)));
  if (p.ask()) p.answer([p.find(0, 'Gigantic Big Bear', 'library')]); show(p, 'searched'); console.log('bf', p.state.players[0].zones.battlefield.map((i) => p.name(i)).filter((n) => !n.startsWith('Forest')));
}
{
  // Natural Order with no green creature to sacrifice: should be uncastable (601.2b / 118.? cost can't be paid)
  const p = new Probe([{ battlefield: ['Forest', 'Forest', 'Forest', 'Forest', 'Hill Giant'], hand: ['Natural Order'] }, {}]);
  const r = p.act(0, { kind: 'cast', seat: 0, iid: p.hand(0, 'Natural Order'), pay: lands(p, 0, 4) }); show(p, 'Natural Order with only a red creature'); console.log('refused?', r, q(p));
}
{
  const p = new Probe([{ battlefield: ['Forest', 'Forest', 'Forest'], hand: ["Green Sun's Zenith"], library: ['Gigantic Big Bear', 'Grizzly Bears', 'Llanowar Elves', 'Hill Giant'] }, {}]);
  const r = p.act(0, { kind: 'cast', seat: 0, iid: p.hand(0, "Green Sun's Zenith"), pay: lands(p, 0, 3) }); show(p, 'cast GSZ'); console.log('refused?', r, q(p));
  if (p.ask()?.kind === 'number') p.answer(2); show(p, 'X=2'); console.log(q(p));
  p.passAll(); show(p, 'resolve'); console.log(q(p), 'among', (p.ask() as any)?.among?.map((i: string) => p.name(i)));
  if (p.ask()) p.answer([(p.ask() as any).among[0]]); show(p, 'searched');
  console.log('bf', p.state.players[0].zones.battlefield.map((i) => p.name(i)).filter((n) => !n.startsWith('Forest')), 'GSZ in library?', p.state.players[0].zones.library.some((i) => p.name(i).startsWith('Green Sun')), 'gy', p.state.players[0].zones.graveyard.map((i) => p.name(i)));
}

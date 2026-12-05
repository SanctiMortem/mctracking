import { Probe } from '../probe';
import { untilAsked, show, life, q, lands } from './s3-util';
// Fight: Khalni Ambush (MDFC instant), Kogla ETB (up to one), Ayula's modal trigger. Target filters you / don't control.
{
  const p = new Probe([{ battlefield: ['Grizzly Bears', 'Forest', 'Forest', 'Forest'], hand: ['Khalni Ambush // Khalni Territory'] }, { battlefield: ['Hill Giant'] }]);
  const r = p.act(0, { kind: 'cast', seat: 0, iid: p.hand(0, 'Khalni Ambush // Khalni Territory'), pay: lands(p, 0, 3) });
  show(p, 'Khalni Ambush cast'); console.log(q(p), (p.ask() as any)?.among?.map((i: string) => p.name(i)));
  if (p.ask()) p.answer([p.field(0, 'Grizzly Bears')]); show(p, 'first target'); console.log((p.ask() as any)?.among?.map((i: string) => p.name(i)));
  if (p.ask()) p.answer([p.field(1, 'Hill Giant')]); p.passAll(); show(p, 'resolved');
  console.log('hill giant damage', (p.state.cards[p.field(1, 'Hill Giant')] as any)?.damage ?? JSON.stringify((p.snap as any).damage ?? null));
  // Play the back face as a land
  const q2 = new Probe([{ hand: ['Khalni Ambush // Khalni Territory'] }, {}]);
  q2.act(0, { kind: 'play_land', seat: 0, iid: q2.hand(0, 'Khalni Ambush // Khalni Territory') }); show(q2, 'play Khalni Territory as land');
  const land = q2.state.players[0].zones.battlefield[0]; console.log('land on bf:', land && q2.name(land), 'tapped', land && q2.state.cards[land].tapped, 'face', land && q2.state.cards[land].faceIndex);
}
{
  const p = new Probe([{ battlefield: ['Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest'], hand: ['Kogla, the Titan Ape'] }, { battlefield: ['Hill Giant'] }]);
  p.act(0, { kind: 'cast', seat: 0, iid: p.hand(0, 'Kogla, the Titan Ape'), pay: lands(p, 0, 6) }); p.passAll(); show(p, 'Kogla resolves'); console.log(q(p), (p.ask() as any)?.among?.map((i: string) => p.name(i)));
  if (p.ask()) p.answer([p.field(1, 'Hill Giant')]); p.passAll(); show(p, 'Kogla fight'); console.log(q(p));
}
{
  const p = new Probe([{ battlefield: ['Ayula, Queen Among Bears', 'Forest', 'Forest'], hand: ['Grizzly Bears'] }, { battlefield: ['Llanowar Elves'] }]);
  p.act(0, { kind: 'cast', seat: 0, iid: p.hand(0, 'Grizzly Bears'), pay: lands(p, 0, 2) }); p.passAll(); show(p, 'Bear enters'); console.log(q(p));
  if (p.ask()?.kind === 'choose_modes') { p.answer([(p.ask() as any).options[1]]); show(p, 'chose fight mode'); console.log(q(p), (p.ask() as any)?.among?.map((i: string) => p.name(i))); }
  if (p.ask()) { p.answer([p.field(0, 'Grizzly Bears')]); show(p, 'bear target'); console.log(q(p), (p.ask() as any)?.among?.map((i: string) => p.name(i))); }
  if (p.ask()) { p.answer([p.field(1, 'Llanowar Elves')]); }
  p.passAll(); show(p, 'Ayula fight resolved');
}

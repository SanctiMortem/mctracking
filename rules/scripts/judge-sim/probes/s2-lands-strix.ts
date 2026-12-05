import { Probe } from '../probe';
const tap = (p: Probe, iid: string) => (p.state.cards[iid].tapped ? 'TAPPED' : 'untapped');
// Foreboding Ruins: reveal a Swamp or Mountain card from hand, else tapped. (a) Swamp in hand, (b) no Swamp/Mountain in hand but answer "yes".
for (const hand of [['Foreboding Ruins', 'Swamp'], ['Foreboding Ruins', 'Island']]) {
  const p = new Probe([{ hand }, {}]);
  const r = p.hand(0, 'Foreboding Ruins');
  p.act(0, { kind: 'play_land', seat: 0, iid: r });
  const q = p.ask() as any; console.log(`[Ruins, hand ${hand[1]}] Q`, q?.kind, q?.text, q?.costs ?? '', q?.among ?? '');
  if (q) p.answer(q.kind === 'pay' ? true : q.kind === 'choose_objects' ? q.among.slice(0, 1) : 0);
  console.log(p.log().split('\n').map((l) => '   ' + l).join('\n'));
  console.log('  ->', tap(p, r), 'Ana phone saw:', JSON.stringify((p.view(1).rules as any)?.recent ?? []));
}
// Watery Grave: pay 2 life or tapped
for (const pay of [true, false]) {
  const p = new Probe([{ hand: ['Watery Grave'] }, {}]);
  const g = p.hand(0, 'Watery Grave');
  p.act(0, { kind: 'play_land', seat: 0, iid: g });
  const q = p.ask() as any; console.log(`[Watery Grave pay=${pay}] Q`, q?.kind, q?.text);
  if (q) p.answer(pay);
  console.log('  ->', tap(p, g), 'life', p.state.players[0].life);
}
// Baleful Strix blocks Shivan Dragon (flying, 5/5): Strix can block a flyer and deathtouch kills it.
{
  const p = new Probe([{ battlefield: ['Shivan Dragon'] }, { battlefield: ['Baleful Strix'] }]);
  for (let i = 0; i < 6 && !p.ask(); i++) p.act(p.snap.stack.priority!, { kind: 'pass', seat: p.snap.stack.priority! });
  p.answer([p.field(0, 'Shivan Dragon')]);
  const q = p.ask() as any; console.log('[Strix] block Q', q?.text, q?.among?.map((i: string) => p.name(i)));
  if (q) p.answer([p.field(1, 'Baleful Strix')]);
  console.log('  pending', JSON.stringify(p.snap.pending), 'Q', p.ask()?.seat, p.ask()?.text);
  if (p.ask()) p.answer(0);
  p.passAll();
  console.log(p.log());
  console.log(' Gabo bf', p.state.players[0].zones.battlefield.map((i) => p.name(i)), 'Ana bf', p.state.players[1].zones.battlefield.map((i) => p.name(i)));
}

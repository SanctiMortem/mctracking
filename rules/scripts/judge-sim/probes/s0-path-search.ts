import { Probe } from '../probe';
// Path to Exile on an opponent's creature: the creature's controller searches THEIR library for a BASIC land (may decline).
for (const pick of ['first', 'nonbasic', 'none'] as const) {
  const p = new Probe([{ hand: ['Path to Exile'], battlefield: ['Plains'] }, { battlefield: ['Grizzly Bears'], library: ['Temple of Malady', 'Command Tower', 'Forest'] }, {}, {}]);
  const g = p.field(1, 'Grizzly Bears');
  p.act(0, { kind: 'cast', seat: 0, iid: p.hand(0, 'Path to Exile') });
  if (p.ask()) p.answer([g]);
  p.passAll(); 
  if ((p.ask() as any)?.kind === 'may') p.answer(true);
  const q = p.ask() as any;
  console.log(`\n=== pick ${pick}`); console.log(p.log()); p.lines = [];
  if (q) {
    const names = q.among.map((i: string) => p.name(i));
    console.log('offered includes nonbasic?', names.filter((n: string) => !/^(Forest|Swamp|Island|Mountain|Plains)\[/.test(n)), 'min', q.min, 'max', q.max);
    const choice = pick === 'none' ? [] : pick === 'nonbasic' ? q.among.filter((i: string) => p.name(i).startsWith('Temple')) : [q.among[0]];
    const r = p.answer(choice);
    console.log('answer', choice.map((i: string) => p.name(i)), '->', r ?? 'ok'); console.log(p.log());
  }
  p.passAll();
  console.log('Ana bf', p.state.players[1].zones.battlefield.map((i) => p.name(i) + (p.state.cards[i].tapped ? '(T)' : '')), 'Gabo bf', p.state.players[0].zones.battlefield.map((i) => p.name(i)));
}

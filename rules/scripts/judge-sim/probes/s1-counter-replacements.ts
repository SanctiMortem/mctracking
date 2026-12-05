import { Probe } from '../probe';
// Skullbriar's +1/+1 trigger under: nothing, Hardened Scales, Winding Constrictor, both. CR 614/616, 122.6.
for (const extra of [[], ['Hardened Scales'], ['Winding Constrictor'], ['Hardened Scales', 'Winding Constrictor'], ['Hardened Scales', 'Hardened Scales']]) {
  const p = new Probe([{ battlefield: [...extra, 'Skullbriar, the Walking Grave'] }, {}], ['Ana', 'Gabo']);
  const sk = p.field(0, 'Skullbriar, the Walking Grave');
  for (let i = 0; i < 6 && !p.ask(); i++) p.act(p.snap.stack.priority!, { kind: 'pass', seat: p.snap.stack.priority! });
  p.answer([sk]);
  p.passAll();
  const notes = p.lines.filter((l) => /counter|\+1\/\+1|order|replac/i.test(l));
  console.log(JSON.stringify(extra), '→', p.state.cards[sk].counters, notes);
}

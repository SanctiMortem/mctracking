import { Probe } from '../probe';
// Cascade (702.85) with real Oracle text at a four-seat table: Bloodbraid Elf cascades into Shardless Agent,
// which cascades again; Call Forth the Tempest has two instances. The rest go to the bottom (random), not the graveyard.
for (const spell of ['Bloodbraid Elf', 'Call Forth the Tempest']) {
  const p = new Probe([{ hand: [spell], battlefield: ['Mountain', 'Mountain', 'Forest', 'Forest', 'Island', 'Island', 'Mountain'], library: ['Shardless Agent', 'Colossal Dreadmaw', 'Llanowar Elves', 'Lightning Bolt'] }, {}, {}, {}]);
  console.log(`\n=== ${spell}`);
  console.log('library top', p.state.players[0].zones.library.slice(0, 6).map((i) => p.name(i)));
  p.act(0, { kind: 'cast', seat: 0, iid: p.hand(0, spell), pay: { self: true } } as never);
  console.log('stack', p.stack());
  for (let k = 0; k < 12; k++) {
    p.passAll();
    const q = p.ask() as any;
    if (!q) break;
    console.log('asked:', q.kind, q.text);
    p.answer(q.kind === 'choose_objects' ? q.among.slice(0, 1) : q.kind === 'may' ? true : q.kind === 'choose_option' ? 0 : []);
    console.log('stack', p.stack());
  }
  console.log(p.log());
  const me = p.state.players[0].zones;
  console.log('graveyard', me.graveyard.map((i) => p.name(i)), 'exile', me.exile.map((i) => p.name(i)), 'library bottom 6', me.library.slice(-6).map((i) => p.name(i)), 'battlefield', me.battlefield.map((i) => p.name(i)));
}

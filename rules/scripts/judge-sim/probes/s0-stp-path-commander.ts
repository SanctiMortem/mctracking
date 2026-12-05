import { Probe } from '../probe';
function run(spell: string) {
  const p = new Probe([{ hand: [spell], battlefield: ['Plains'] }, { battlefield: ['Skullbriar, the Walking Grave', 'Forest'], commander: 'Skullbriar, the Walking Grave', library: ['Forest', 'Swamp'] }, {}, {}]);
  const sk = p.field(1, 'Skullbriar, the Walking Grave');
  console.log(`\n=== ${spell} on Ana's Skullbriar (is commander? ${JSON.stringify((p.state.players[1] as any).commanders ?? (p.state as any).players[1].commander)})`);
  console.log('power', JSON.stringify(p.state.cards[sk]));
  p.act(0, { kind: 'cast', seat: 0, iid: p.hand(0, spell), targets: { target: [sk] } as any });
  console.log(p.log()); p.lines = [];
  for (let i = 0; i < 6; i++) {
    const q = p.ask();
    if (q) { console.log('Q', JSON.stringify(q)); if (q.kind === 'choose_objects') p.answer(q.among.slice(0, Math.max(1, q.min))); else if (q.kind === 'choose_option') p.answer(0); else p.answer(true); console.log(p.log()); p.lines = []; continue; }
    if (!p.snap.stack.items.length) break;
    console.log('stack', p.stack());
    p.passAll(); console.log(p.log()); p.lines = [];
  }
  const z = p.state.players[1].zones;
  console.log('Ana life', p.state.players[1].life, 'exile', z.exile.map((i) => p.name(i)), 'command', z.command.map((i) => p.name(i)), 'bf', z.battlefield.map((i) => p.name(i) + (p.state.cards[i].tapped ? '(T)' : '')));
  console.log('Gabo bf', p.state.players[0].zones.battlefield.map((i) => p.name(i)));
}
run('Swords to Plowshares');
run('Path to Exile');

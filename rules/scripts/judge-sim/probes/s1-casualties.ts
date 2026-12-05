import { Probe } from '../probe';
// Casualties of War: choose one or more modes (700.2, 601.2b-c); each mode has its own target.
const board = (): any[] => [
  { hand: ['Casualties of War'], battlefield: ['Swamp', 'Swamp', 'Swamp', 'Forest', 'Forest', 'Forest', 'Rancor'] },
  { battlefield: ['Sol Ring', 'Grizzly Bears', 'Command Tower', 'Oblivion Ring', 'Liliana of the Veil'] },
];
const run = (modes: unknown, label: string) => {
  const p = new Probe(board(), ['Ana', 'Gabo']);
  p.act(0, { kind: 'cast', seat: 0, iid: p.hand(0, 'Casualties of War') });
  let first = true;
  for (let k = 0; k < 10 && p.ask(); k++) {
    const q: any = p.ask();
    if (q.kind === 'choose_modes' && first) { first = false; p.answer(modes as any); continue; }
    if (q.kind === 'choose_objects') { const opp = q.among.filter((i: string) => p.state.cards[i]?.controller === 1); p.answer([opp[0] ?? q.among[0]]); continue; }
    p.answer(0);
  }
  console.log(`--- ${label} ---\n` + p.log()); p.lines = [];
  console.log('stack', p.stack());
  p.passAll();
  console.log(p.log());
  console.log('Gabo bf', p.state.players[1].zones.battlefield.map((i) => p.name(i)), 'Gabo gy', p.state.players[1].zones.graveyard.map((i) => p.name(i)));
};
run([], 'zero modes (should be refused: min 1)');
run([0, 1, 2, 3, 4], 'all five modes');

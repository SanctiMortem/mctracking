import { Probe } from '../probe';
// Necroblossom Snarl: may reveal a Swamp/Forest from hand as it enters, else tapped (614.1c/614.12). Bojuka Bog: enters tapped; ETB exile target player's graveyard (603.3d target).
for (const hand of [['Necroblossom Snarl', 'Forest'], ['Necroblossom Snarl', 'Island']]) {
  const p = new Probe([{ hand }, {}], ['Ana', 'Gabo']);
  const snarl = p.hand(0, 'Necroblossom Snarl');
  p.act(0, { kind: 'play_land', seat: 0, iid: snarl });
  for (let k = 0; k < 3 && p.ask(); k++) { const q: any = p.ask(); console.log('Q', JSON.stringify(q)); p.answer(q.kind === 'choose_objects' ? q.among.slice(0, 1) : q.kind === 'pay' ? true : 0); }
  console.log(`--- Snarl with ${hand[1]} in hand ---\n` + p.log(), '\ntapped?', p.state.cards[snarl].tapped);
}
{
  const p = new Probe([{ hand: ['Bojuka Bog'], graveyard: ['Grizzly Bears'] }, { graveyard: ['Craw Wurm', 'Sol Ring'] }, { graveyard: ['Llanowar Elves'] }], ['Ana', 'Gabo', 'Cara']);
  const bog = p.hand(0, 'Bojuka Bog');
  p.act(0, { kind: 'play_land', seat: 0, iid: bog });
  for (let k = 0; k < 3 && p.ask(); k++) { const q: any = p.ask(); console.log('Q', JSON.stringify(q)); p.answer(q.kind === 'choose_objects' ? [q.among.find((x: string) => x === 'p2') ?? q.among[0]] : 0); }
  console.log('stack', p.stack());
  p.passAll();
  console.log('--- Bojuka Bog ---\n' + p.log(), '\ntapped?', p.state.cards[bog].tapped, 'gy sizes', p.state.players.map((x) => x.zones.graveyard.length), 'exile', p.state.players.map((x) => x.zones.exile.length));
}

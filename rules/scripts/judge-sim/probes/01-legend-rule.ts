import { Probe } from '../probe';
// Two copies of a legendary creature under one controller: 704.5j, its controller chooses one, the rest go to the graveyard.
const p = new Probe([{ hand: ['Llanowar Elves'], battlefield: ['Gisela, the Broken Blade', 'Forest'], library: ['Gisela, the Broken Blade'] }, {}]);
// The second copy is put onto the battlefield by hand (as a copy effect would): the engine settles what follows.
const lib = p.find(0, 'Gisela, the Broken Blade', 'library');
p.act(0, { kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [lib], to: 'battlefield' }] });
console.log(p.log());
console.log('Giselas on battlefield:', p.state.players[0].zones.battlefield.filter((i) => p.name(i).startsWith('Gisela')).length, 'asked:', p.ask()?.text);

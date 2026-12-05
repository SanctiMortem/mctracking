import { Probe } from '../probe';
// Equip via keyword
const p = new Probe([{ battlefield: ['Lightning Greaves', 'Grizzly Bears', 'Forest'], hand: ['Rancor'] }, { battlefield: ['Llanowar Elves'] }]);
const g = p.field(0, 'Lightning Greaves');
const b = p.behaviour('Lightning Greaves')!;
const idx = b.faces[0].abilities.findIndex((a) => a.kind === 'keyword' && a.name === 'equip');
console.log('equip index', idx);
p.act(0, { kind: 'activate', seat: 0, iid: g, index: idx });
console.log(p.log()); p.lines = [];
p.act(0, { kind: 'cast', seat: 0, iid: p.hand(0, 'Rancor') });
console.log(p.log(), p.stack()); p.lines = [];
p.passAll(); console.log(p.log(), 'attached', p.state.cards[p.find(0,'Rancor')]?.attachedTo);

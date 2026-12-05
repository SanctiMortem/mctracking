import { Probe } from '../probe';
import { show, q, lands } from './s3-util';
// Ayula's modal trigger: are the modes described? Then the fight mode: targets "Bear you control" and "creature you don't control".
const p = new Probe([{ battlefield: ['Ayula, Queen Among Bears', 'Forest', 'Forest'], hand: ['Grizzly Bears'] }, { battlefield: ['Llanowar Elves', 'Grizzly Bears'] }]);
p.act(0, { kind: 'cast', seat: 0, iid: p.hand(0, 'Grizzly Bears'), pay: lands(p, 0, 2) }); p.passAll(); show(p, 'Bear enters'); console.log(q(p));
p.answer(['1']); show(p, 'chose mode index 1 (fight)'); console.log(q(p), (p.ask() as any)?.among?.map((i: string) => p.name(i)));
if (p.ask()) { p.answer([p.field(0, 'Grizzly Bears')]); show(p, 'bear target'); console.log(q(p), (p.ask() as any)?.among?.map((i: string) => p.name(i))); }
if (p.ask()) { p.answer([p.field(1, 'Llanowar Elves')]); }
console.log(p.stack()); p.passAll(); show(p, 'Ayula fight resolved');

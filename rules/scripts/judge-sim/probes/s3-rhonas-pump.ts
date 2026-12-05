import { Probe } from '../probe';
import { untilAsked, show, life, q, lands } from './s3-util';
// Rhonas's {2}{G}: another target creature gets +2/+0 and trample. Targets offered? Then the 4-power Bears lets Rhonas attack.
const p = new Probe([{ battlefield: ['Rhonas the Indomitable', 'Grizzly Bears', 'Forest', 'Forest', 'Forest'] }, { battlefield: ['Wall of Wood'] }]);
const b = p.behaviour('Rhonas the Indomitable')!; const idx = b.faces[0].abilities.findIndex((a) => a.kind === 'activated');
p.act(0, { kind: 'activate', seat: 0, iid: p.field(0, 'Rhonas the Indomitable'), index: idx, pay: lands(p, 0, 3) });
console.log('targets offered:', (p.ask() as any)?.among?.map((i: string) => p.name(i)));
p.answer([p.field(0, 'Grizzly Bears')]); p.passAll(); show(p, 'pump resolved');
console.log('stack', p.stack());
untilAsked(p); console.log(q(p));
p.answer([p.field(0, 'Grizzly Bears'), p.field(0, 'Rhonas the Indomitable')]);
if (p.ask()?.seat === 1) p.answer([p.field(1, 'Wall of Wood')]);
while (p.ask()?.kind === 'choose_option' && p.ask()!.seat === 1) p.answer(0);
show(p, 'attack + Wall of Wood blocks'); console.log(q(p));

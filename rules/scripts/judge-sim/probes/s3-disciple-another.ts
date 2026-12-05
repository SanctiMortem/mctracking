import { Probe } from '../probe';
import { show, q, lands, life } from './s3-util';
// Disciple of Freyalise ETB: "you may sacrifice another creature" — Disciple itself must not be offered.
const p = new Probe([{ battlefield: ['Grizzly Bears', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest'], hand: ['Disciple of Freyalise // Garden of Freyalise'] }, {}]);
p.act(0, { kind: 'cast', seat: 0, iid: p.hand(0, 'Disciple of Freyalise // Garden of Freyalise'), pay: lands(p, 0, 6) }); p.passAll(); show(p, 'Disciple resolves'); console.log(q(p));
if (p.ask()?.kind === 'may') p.answer(true);
console.log('offered:', (p.ask() as any)?.among?.map((i: string) => p.name(i)));
p.answer([p.find(0, 'Disciple of Freyalise // Garden of Freyalise')]); show(p, 'sacrificed Disciple itself'); console.log(life(p), 'hand', p.state.players[0].zones.hand.length);

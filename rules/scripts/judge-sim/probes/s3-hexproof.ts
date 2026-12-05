import { Probe } from '../probe';
import { show, q, lands } from './s3-util';
// Hexproof (702.11): Ana's Murder must not be able to target Dani's Gigantic Big Bear (printed hexproof),
// a creature made hexproof by Saryth (other untapped creatures), or anything after Heroic Intervention resolved.
const p = new Probe([{ battlefield: ['Swamp', 'Swamp', 'Swamp'], hand: ['Murder'] }, { battlefield: ['Gigantic Big Bear', "Saryth, the Viper's Fang", 'Grizzly Bears'] }], ['Ana', 'Dani', 'Cara', 'Gabo']);
p.act(0, { kind: 'cast', seat: 0, iid: p.hand(0, 'Murder'), pay: lands(p, 0, 3, 'Swamp') });
console.log('targets offered', (p.ask() as any)?.among?.map((i: string) => p.name(i)));
const r = p.answer([p.field(1, 'Gigantic Big Bear')]); show(p, 'targeted Gigantic Big Bear'); console.log('refused?', r, p.stack());
p.passAll(); show(p, 'resolved'); console.log('Dani bf', p.state.players[1].zones.battlefield.map((i) => p.name(i)));

import { Probe } from '../probe';
import { show, q, lands } from './s3-util';
// Ana (active) casts Wrath of God; Dani (seat 1 here) responds with Heroic Intervention: her permanents survive (indestructible).
// Also a hexproof check: Ana then tries to target Dani's creature with a spell (Murder) the same turn.
const p = new Probe([{ battlefield: ['Plains', 'Plains', 'Plains', 'Plains', 'Swamp', 'Swamp', 'Swamp', 'Grizzly Bears'], hand: ['Wrath of God', 'Murder'] }, { battlefield: ['Beorn the Fierce', 'Forest', 'Forest'], hand: ['Heroic Intervention'] }], ['Ana', 'Dani', 'Cara', 'Gabo']);
const r = p.act(0, { kind: 'cast', seat: 0, iid: p.hand(0, 'Wrath of God'), pay: lands(p, 0, 4, 'Plains') }); console.log('wrath refused?', r);
p.act(0, { kind: 'pass', seat: 0 }); console.log('priority', p.snap.stack.priority);
const r2 = p.act(1, { kind: 'cast', seat: 1, iid: p.hand(1, 'Heroic Intervention'), pay: lands(p, 1, 2) }); console.log('HI refused?', r2, p.stack());
p.passAll(); show(p, 'HI resolves'); console.log(p.stack());
p.passAll(); show(p, 'Wrath resolves');
console.log('Dani bf', p.state.players[1].zones.battlefield.map((i) => p.name(i)), 'Ana bf', p.state.players[0].zones.battlefield.map((i) => p.name(i)).filter((n) => !/Plains|Swamp/.test(n)));
const r3 = p.act(0, { kind: 'cast', seat: 0, iid: p.hand(0, 'Murder'), pay: lands(p, 0, 3, 'Swamp') }); show(p, 'Murder'); console.log('refused?', r3, 'targets offered', (p.ask() as any)?.among?.map((i: string) => p.name(i)));

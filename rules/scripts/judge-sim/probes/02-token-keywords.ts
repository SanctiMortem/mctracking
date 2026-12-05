import { charsFor } from '../../../engine/characteristics';
import { Probe } from '../probe';
// Swan Song counters Lightning Bolt; Bolt's controller gets a 2/2 Bird token with flying. Does the token exist, and fly?
const p = new Probe([{ hand: ['Lightning Bolt'], battlefield: ['Mountain'] }, { hand: ['Swan Song'], battlefield: ['Island'] }]);
p.act(0, { kind: 'cast', seat: 0, iid: p.hand(0, 'Lightning Bolt'), pay: { sources: [{ iid: p.field(0, 'Mountain'), index: 0 }] } });
if (p.ask()) p.answer(['p1']);
p.act(0, { kind: 'pass', seat: 0 });
p.act(1, { kind: 'cast', seat: 1, iid: p.hand(1, 'Swan Song'), pay: { sources: [{ iid: p.field(1, 'Island'), index: 0 }] } });
console.log('stack', p.stack(), 'ask', p.ask()?.text);
if (p.ask()) p.answer(p.ask()!.kind === 'choose_objects' ? [(p.ask() as { among: string[] }).among[0]] : 0);
p.passAll();
console.log(p.log());
const all = p.state.players.flatMap((pl) => pl.zones.battlefield).filter((i) => p.state.cards[i].isToken);
const chars = charsFor({ table: p.state, overlay: p.snap.overlay }, p.catalog.behaviourOf);
for (const t of all) console.log('token', p.name(t), 'keywords', chars(t)?.keywords, 'def text', p.state.defs[p.state.cards[t].defId].oracleText);
console.log('life', p.state.players.map((x) => x.life), 'bolt in', p.state.players[0].zones.graveyard.map((i) => p.name(i)));

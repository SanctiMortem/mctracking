import { Probe } from '../probe';
import { charsFor } from '../../../engine/characteristics';
// Gift of the Viper (deathtouch + reach + +1/+1 counters, untap) and Unexpected Fangs (lifelink counter) on Skullbriar.
// CR 122.1b: a keyword counter gives the permanent that keyword. 702.2b deathtouch, 702.15b lifelink.
const p = new Probe([{ hand: ['Gift of the Viper', 'Unexpected Fangs'], battlefield: ['Skullbriar, the Walking Grave', 'Forest', 'Swamp', 'Swamp'] }, { battlefield: ['Craw Wurm'] }], ['Ana', 'Gabo']);
const sk = p.field(0, 'Skullbriar, the Walking Grave');
const ch = () => charsFor({ table: p.state, overlay: (p.snap as any).overlay }, p.catalog.behaviourOf)(sk) as any;
p.act(0, { kind: 'cast', seat: 0, iid: p.hand(0, 'Gift of the Viper') });
if (p.ask()) p.answer([sk]);
p.passAll();
p.act(0, { kind: 'cast', seat: 0, iid: p.hand(0, 'Unexpected Fangs') });
if (p.ask()) p.answer([sk]);
p.passAll();
console.log(p.log()); p.lines = [];
console.log('Skullbriar counters', p.state.cards[sk].counters, 'P/T', ch()?.power, ch()?.toughness, 'keywords', ch()?.keywords);
for (let i = 0; i < 6 && !p.ask(); i++) p.act(p.snap.stack.priority!, { kind: 'pass', seat: p.snap.stack.priority! });
p.answer([sk]);
if (p.ask()?.seat === 1) p.answer([p.field(1, 'Craw Wurm')]);
console.log(p.log()); p.lines = [];
while (p.ask()) { console.log('Q', JSON.stringify(p.ask())); p.answer(0); }
p.passAll();
console.log(p.log());
console.log('Craw Wurm on bf?', p.state.players[1].zones.battlefield.map((i) => p.name(i)), 'Ana life', p.state.players[0].life, 'Skullbriar zone', Object.entries(p.state.players[0].zones).find(([, l]) => l.includes(sk))?.[0]);

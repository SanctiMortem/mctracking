import { Probe } from '../probe';
import { charsFor } from '../../../engine/characteristics';
// Skullbriar's combat-damage trigger with Hardened Scales + Winding Constrictor; Kodama trample + land search.
const p = new Probe([
  { battlefield: ['Hardened Scales', 'Winding Constrictor', 'Kodama of the West Tree', 'Forest', 'Swamp'], library: ['Forest', 'Swamp'], commander: 'Skullbriar, the Walking Grave' },
  {}, ], ['Ana', 'Gabo']);
const chars = () => charsFor({ table: p.state, overlay: (p.snap as any).overlay }, p.catalog.behaviourOf);
// Put Skullbriar on the battlefield by hand (from command zone), not summoning sick matters not (haste).
const sk = p.find(0, 'Skullbriar, the Walking Grave', 'command');
p.act(0, { kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [sk], to: 'battlefield' } as any] });
console.log(p.log()); p.lines = [];
const c0 = chars()(sk);
console.log('before: counters', p.state.cards[sk].counters, 'P/T', c0?.power, c0?.toughness, 'kw', (c0 as any)?.keywords);
for (let i = 0; i < 6 && !p.ask(); i++) p.act(p.snap.stack.priority!, { kind: 'pass', seat: p.snap.stack.priority! });
console.log(p.log()); p.lines = [];
p.answer([sk]);
console.log(p.log()); p.lines = [];
console.log('stack', p.stack());
p.passAll();
console.log(p.log()); p.lines = [];
const c1 = chars()(sk);
console.log('after combat: counters', p.state.cards[sk].counters, 'P/T', c1?.power, c1?.toughness, 'kw', (c1 as any)?.keywords, 'opp life', p.state.players[1].life);
console.log('lands on bf', p.state.players[0].zones.battlefield.map((i) => p.name(i)));
// Second combat-ish: next turn attack again with a modified Skullbriar -> Kodama should trigger.

import { Probe } from '../probe';
import { charsFor } from '../../../engine/characteristics';
// Gabo casts Murder on Skullbriar; Ana responds with Snakeskin Veil (+1/+1 counter, hexproof until EOT).
// CR 702.11b hexproof, 608.2b: Murder's only target is now illegal -> it doesn't resolve.
const p = new Probe([
  { hand: ['Murder'], battlefield: ['Swamp', 'Swamp', 'Swamp'] },
  { hand: ['Snakeskin Veil'], battlefield: ['Skullbriar, the Walking Grave', 'Forest'] },
], ['Gabo', 'Ana']);
const sk = p.field(1, 'Skullbriar, the Walking Grave');
p.act(0, { kind: 'cast', seat: 0, iid: p.hand(0, 'Murder') });
if (p.ask()) p.answer([sk]);
console.log(p.log(), '\nstack', p.stack(), 'priority', p.snap.stack.priority); p.lines = [];
p.act(0, { kind: 'pass', seat: 0 });
const r = p.act(1, { kind: 'cast', seat: 1, iid: p.hand(1, 'Snakeskin Veil') });
if (p.ask()) { console.log('Q', JSON.stringify(p.ask())); p.answer([sk]); }
console.log('veil refused?', r, p.log(), '\nstack', p.stack()); p.lines = [];
// Resolve Snakeskin Veil only.
p.act(p.snap.stack.priority!, { kind: 'pass', seat: p.snap.stack.priority! });
p.act(p.snap.stack.priority!, { kind: 'pass', seat: p.snap.stack.priority! });
const ch: any = charsFor({ table: p.state, overlay: (p.snap as any).overlay }, p.catalog.behaviourOf)(sk);
console.log(p.log(), '\nafter Veil: counters', p.state.cards[sk].counters, 'keywords', ch?.keywords, 'overlay grants', JSON.stringify((p.snap as any).overlay).slice(0, 400)); p.lines = [];
p.passAll();
console.log(p.log());
console.log('Skullbriar zone', Object.entries(p.state.players[1].zones).find(([, l]) => l.includes(sk))?.[0]);

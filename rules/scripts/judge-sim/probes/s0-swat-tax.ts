import { Probe } from '../probe';
import { spellCost } from '../../../engine/costs';
// Kaalia from the command zone (tax 0), then Ana Swords it in response-free window; Gabo answers with Deflecting Swat
// (free: Gabo controls a commander) and redirects Swords to Ana's Grizzly Bears. Then Kaalia back to command zone, recast: tax 2.
const p = new Probe([
  { hand: ['Deflecting Swat'], battlefield: ['Plains', 'Mountain', 'Swamp', 'Plains'], commander: 'Kaalia of the Vast' },
  { hand: ['Swords to Plowshares'], battlefield: ['Plains', 'Grizzly Bears'] }, {}, {},
]);
const kaalia = p.find(0, 'Kaalia of the Vast', 'command');
const view = () => ({ table: p.state, overlay: (p.snap as any).overlay });
console.log('cost before 1st cast', spellCost(view() as any, (id: string) => (p.catalog as any).behaviourOf?.(id) ?? null, 0, kaalia)?.lines);
p.act(0, { kind: 'cast', seat: 0, iid: kaalia });
p.passAll(); console.log(p.log()); p.lines = [];
console.log('Kaalia on bf?', p.state.players[0].zones.battlefield.map((i) => p.name(i)));
// Ana gets priority in Gabo's main phase only after Gabo passes; pass Gabo, then Ana casts Swords on Kaalia.
p.act(0, { kind: 'pass', seat: 0 });
const r = p.act(1, { kind: 'cast', seat: 1, iid: p.hand(1, 'Swords to Plowshares') });
console.log('Ana cast swords:', r ?? 'ok'); if (p.ask()) p.answer([kaalia]);
console.log(p.log()); p.lines = []; console.log('stack', p.stack(), 'priority', p.snap.stack.priority);
// Gabo: Swat, free
while (p.snap.stack.priority !== 0) p.act(p.snap.stack.priority!, { kind: 'pass', seat: p.snap.stack.priority! });
const swat = p.hand(0, 'Deflecting Swat');
console.log('swat cost shown to phone', spellCost(view() as any, (id: string) => (p.catalog as any).behaviourOf?.(id) ?? null, 0, swat)?.lines);
const r2 = p.act(0, { kind: 'cast', seat: 0, iid: swat });
console.log('Swat cast (no info):', r2 ?? 'ok');
console.log(p.log()); p.lines = [];
let n = 0; while (p.ask() && n++ < 6) { const q = p.ask() as any; console.log('Q', q.kind, q.text, q.among?.map((i: string) => p.name(i)) ?? q.options);
  if (q.kind === 'choose_objects') { const b = q.among.find((i: string) => p.name(i).startsWith('Grizzly')); p.answer(b ? [b] : [q.among.find((i: string) => !p.name(i).startsWith('Deflecting')) ?? q.among[0]]); }
  else if (q.kind === 'choose_option') p.answer(0); else p.answer(true);
  console.log(p.log()); p.lines = []; }
console.log('stack', p.stack());
p.passAll(20); n = 0;
while (p.ask() && n++ < 6) { const q = p.ask() as any; console.log('Q', q.kind, q.text, q.among?.map((i: string) => p.name(i)) ?? q.options);
  if (q.kind === 'choose_objects') { const b = q.among.find((i: string) => p.name(i).startsWith('Grizzly')); p.answer(b ? [b] : [q.among[0]]); } else if (q.kind === 'choose_option') p.answer(0); else p.answer(true);
  p.passAll(20); }
console.log(p.log()); p.lines = [];
console.log('Gabo bf', p.state.players[0].zones.battlefield.map((i) => p.name(i)), 'Ana bf', p.state.players[1].zones.battlefield.map((i) => p.name(i)), 'lives', p.state.players.map((x) => x.life));
console.log('pool', JSON.stringify((p.snap as any).pool), 'Swat cast info', JSON.stringify(((p.snap as any).stack.history ?? []).map((h: any) => [h.item.source.name, h.item.cast])));
// Commander tax: put Kaalia back to command zone by hand, recast.
const k = p.state.cards[kaalia] ? kaalia : null;
const where = (['battlefield', 'exile', 'graveyard', 'command'] as const).find((z) => p.state.players[0].zones[z].includes(kaalia));
console.log('Kaalia zone', where, 'commanderCasts', JSON.stringify(p.state.players[0].commanderCasts));
if (where !== 'command') p.act(0, { kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [kaalia], to: 'command' } as any] });
console.log('cost 2nd cast', spellCost(view() as any, (id: string) => (p.catalog as any).behaviourOf?.(id) ?? null, 0, kaalia)?.lines);
p.lines = []; p.act(0, { kind: 'cast', seat: 0, iid: kaalia }); console.log(p.log());
console.log('stack cast info', JSON.stringify(p.snap.stack.items.map((i) => i.cast)));

import { Probe } from '../probe';
import { spellCost } from '../../../engine/costs';
// 1) Command Beacon: {T}, sacrifice: commander from command zone to hand; then cast from hand counts for tax (903.8).
{
  const p = new Probe([{ battlefield: ['Command Beacon'], commander: 'Kaalia of the Vast' }, {}]);
  const k = p.find(0, 'Kaalia of the Vast', 'command');
  const r = p.act(0, { kind: 'activate', seat: 0, iid: p.field(0, 'Command Beacon'), index: 1 });
  console.log('[Beacon] activate', r ?? 'ok'); for (let i = 0; i < 3 && p.ask(); i++) { const q = p.ask() as any; console.log('Q', q.kind, q.text); p.answer(q.among ? [q.among[0]] : true); }
  p.passAll(); if (p.ask()) p.answer(false); console.log(p.log());
  console.log(' hand', p.state.players[0].zones.hand.map((i) => p.name(i)), 'k', k, 'Beacon in gy?', p.state.players[0].zones.graveyard.map((i) => p.name(i)));
}
// 2) Sephara costs {1} less per OTHER flyer you control; other flyers have lifelink.
{
  const p = new Probe([{ hand: ["Sephara, Sky's Blade"], battlefield: ['Serra Angel', 'Kaalia of the Vast', 'Grizzly Bears'] }, {}]);
  const s = p.hand(0, "Sephara, Sky's Blade");
  const view = { table: p.state, overlay: (p.snap as any).overlay };
  console.log('[Sephara] cost with 2 flyers', spellCost(view as any, (id: string) => (p.catalog as any).behaviourOf?.(id) ?? null, 0, s)?.lines);
}
{
  const p = new Probe([{ battlefield: ["Sephara, Sky's Blade", 'Serra Angel'] }, {}]);
  const serra = p.field(0, 'Serra Angel');
  for (let i = 0; i < 12 && !p.ask(); i++) p.act(p.snap.stack.priority!, { kind: 'pass', seat: p.snap.stack.priority! });
  p.lines = []; p.answer([serra]); p.passAll(); console.log('[Sephara lifelink]', p.log());
  console.log(' lives', p.state.players.map((x) => x.life), 'serra tapped', p.state.cards[serra].tapped);
}

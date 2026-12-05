import { Probe } from '../probe';
// Lightning Bolt "any target" (115.4: creature, player, planeswalker, battle). Who is offered? Then bolt the opponent's face, then a creature.
for (const pick of ['player', 'creature'] as const) {
  const p = new Probe([{ hand: ['Lightning Bolt'], battlefield: ['Mountain', 'Grizzly Bears'] }, { battlefield: ['Baleful Strix'] }]);
  p.act(0, { kind: 'cast', seat: 0, iid: p.hand(0, 'Lightning Bolt') });
  const q = p.ask() as any;
  console.log(`[${pick}] raw among`, JSON.stringify(q?.among), q?.text);
  const want = pick === 'player' ? q.among.find((x: string) => /^p\d|seat|1$/.test(x) && !p.state.cards[x]) : p.field(1, 'Baleful Strix');
  console.log(' answering', want);
  if (want) p.answer([want]);
  p.lines = [];
  p.passAll(); console.log(p.log());
  console.log(` Ana life ${p.state.players[1].life}, Ana bf`, p.state.players[1].zones.battlefield.map((i) => p.name(i)));
}

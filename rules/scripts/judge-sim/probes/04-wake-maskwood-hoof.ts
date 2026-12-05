/**
 * Gabo's round of 2026-12-05, at a 4-player table through the table server's path (TableEngine +
 * rules plug + bundled records): Mirari's Wake (extra mana, no stack), Maskwood Nexus + Voja (every
 * creature an Elf and a Wolf), Craterhoof Behemoth (+X/+X, X counted once).
 *   npx tsx rules/scripts/judge-sim/probes/04-wake-maskwood-hoof.ts
 */
import { charsFor } from '../../../engine/characteristics';
import { Probe } from '../probe';

let failed = 0;
const check = (what: string, want: unknown, got: unknown) => {
  const ok = JSON.stringify(want) === JSON.stringify(got);
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'} ${what}${ok ? '' : `: wanted ${JSON.stringify(want)}, got ${JSON.stringify(got)}`}`);
};

// 3. Mirari's Wake: a Forest tapped for mana makes {G}{G}, at once; one Forest pays Grizzly Bears.
{
  const p = new Probe([{ hand: ['Grizzly Bears'], battlefield: ["Mirari's Wake", 'Forest'] }, {}, {}, {}]);
  const forest = p.field(0, 'Forest');
  p.act(0, { kind: 'activate', seat: 0, iid: forest, index: 0 });
  check("Mirari's Wake: Forest makes G G, nothing on the stack", [{ G: 2 }, 0], [p.snap.pool?.['0'], p.snap.stack.items.length]);
  const refused = p.act(0, { kind: 'cast', seat: 0, iid: p.hand(0, 'Grizzly Bears') });
  check('Grizzly Bears cast from that pool', [null, ['Grizzly Bears']], [refused, p.snap.stack.items.map((i) => i.source.name)]);
  p.passAll();
  const chars = charsFor({ table: p.state, overlay: p.snap.overlay }, p.catalog.behaviourOf);
  const bear = chars(p.field(0, 'Grizzly Bears'));
  // Its Oracle text is "Creatures you control get +1/+1." (no trample).
  check("Mirari's Wake: the Bear is 3/3", [3, 3], [bear?.power, bear?.toughness]);
}

// 4. Maskwood Nexus + Voja: three creatures, all Elves and Wolves: 3 counters each, 3 cards.
{
  const p = new Probe([{ battlefield: ['Maskwood Nexus', 'Voja, Jaws of the Conclave', 'Grizzly Bears', 'Llanowar Elves'] }, {}, {}, {}]);
  const voja = p.field(0, 'Voja, Jaws of the Conclave');
  const hand = p.state.players[0].zones.hand.length;
  p.act(0, { kind: 'advance', seat: 0, until: 'declare_attackers', attackers: [{ iid: voja, defender: 1 }] });
  for (let k = 0; k < 6 && p.ask(); k++) p.answer(p.ask()!.kind === 'choose_objects' ? [] : 0);
  p.passAll(20);
  const counters = ['Voja, Jaws of the Conclave', 'Grizzly Bears', 'Llanowar Elves'].map((n) => p.state.cards[p.field(0, n)].counters['+1/+1'] ?? 0);
  check('Maskwood + Voja: 3 counters on each, 3 cards drawn', [[3, 3, 3], 3], [counters, p.state.players[0].zones.hand.length - hand]);
}

// 5. Craterhoof: five creatures + the Hoof = 6: +6/+6 and trample until end of turn.
{
  const p = new Probe([{ hand: ['Craterhoof Behemoth'], battlefield: ['Grizzly Bears', 'Grizzly Bears', 'Llanowar Elves', 'Llanowar Elves', 'Grizzly Bears'] }, {}, {}, {}]);
  p.act(0, { kind: 'cast', seat: 0, iid: p.hand(0, 'Craterhoof Behemoth'), pay: { self: true } });
  p.passAll(20);
  p.passAll(20);
  const chars = charsFor({ table: p.state, overlay: p.snap.overlay }, p.catalog.behaviourOf);
  const bear = chars(p.field(0, 'Grizzly Bears')), hoof = chars(p.field(0, 'Craterhoof Behemoth'));
  check('Craterhoof: a Bear is 8/8 with trample; the Hoof 11/11', [8, true, 11], [bear?.power, bear?.keywords.includes('trample'), hoof?.power]);
}

if (failed) { console.log(`${failed} FAILED`); process.exitCode = 1; } else console.log('ALL PASS');

/**
 * Scion of the Ur-Dragon in combat, with the Dragons deck's own council records by name (Gabo's playtest of
 * 2026-12-22; the card text is not in the test, only names and printed power/toughness):
 *   - after blocks, becoming an infect Dragon: the hit gives poison (702.90b) AND counts as commander damage
 *     (903.10a: combat damage dealt by a commander; being the commander isn't a copiable value, 903.3 / 707.2);
 *   - counters stay on it through the copy effect (707.2: only copiable values change);
 *   - a keyword given by another effect (Atarka's double strike) stays through a copy effect (layer 1 vs layer 6,
 *     613.1a / 613.1f), the table stops between the first-strike and the regular damage step for the attacker's
 *     controller (510.4), and there it can become another Dragon whose combat-damage trigger then fires;
 *   - the copied Dragon's combat-damage trigger is its own (Old Gnawbone's Treasures).
 */
import { apply } from '@/game';
import type { CardBehaviour } from '@/rules/behaviour/types';
import { charsFor } from '@/rules/engine/characteristics';
import { LiveTable, type CardSpec } from './liveTable';

const RECORDS = require('@/rules/data/records.json') as Record<string, { name: string; faces: CardBehaviour['faces'] }>;
const rec = (name: string) => ({ name, faces: Object.values(RECORDS).find((r) => r.name === name)!.faces }) as CardBehaviour;
const SCION = 'Scion of the Ur-Dragon';
const SKITH = 'Skithiryx, the Blight Dragon';
const NAMES = [SCION, SKITH, 'Balefire Dragon', 'Old Gnawbone', 'Atarka, World Render'];

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  [SCION]: ['Legendary Creature — Dragon Avatar', '', ['4', '4']],
  [SKITH]: ['Legendary Creature — Phyrexian Dragon Skeleton', '', ['4', '4']],
  'Balefire Dragon': ['Creature — Dragon', '', ['6', '6']],
  'Old Gnawbone': ['Legendary Creature — Dragon', '', ['7', '7']],
  'Atarka, World Render': ['Legendary Creature — Dragon', '', ['6', '4']],
  'Gray Ox': ['Creature — Ox', '', ['2', '4']],
};

function table(onField: string[] = []) {
  const g = new LiveTable(CARDS, [[SCION, SKITH, 'Balefire Dragon', 'Old Gnawbone', ...onField], ['Gray Ox']], Object.fromEntries(NAMES.map((n) => [n, rec(n)])));
  g.put(0, SCION, ...onField).put(1, 'Gray Ox');
  g.t = apply(g.t, { type: 'move', seat: 0, iids: [g.hand(SKITH), g.hand('Balefire Dragon'), g.hand('Old Gnawbone')], to: 'library', where: 'top' });
  const scion = g.field(SCION)[0];
  g.t = { ...g.t, cards: { ...g.t.cards, [scion]: { ...g.t.cards[scion], commander: true } } };
  g.start = g.t;
  g.act({ kind: 'start', flow: 'auto' });
  return { g, scion };
}
const chars = (g: LiveTable, iid: string) => charsFor({ table: g.t, overlay: g.snap.overlay }, g.behaviourOf)(iid)!;
const become = (g: LiveTable, scion: string, name: string) => {
  const index = g.behaviourOf(g.t.cards[scion].defId)!.faces[0].abilities.findIndex((a) => a.kind === 'activated');
  g.act({ kind: 'activate', seat: 0, iid: scion, index, pay: { self: true } });
  g.act({ kind: 'pass', seat: 0 });
  const q = g.question as { kind: string; among: string[] };
  expect(q.kind).toBe('search');
  g.act({ kind: 'answer', seat: 0, answer: [q.among.find((i) => g.t.defs[g.t.cards[i].defId].name === name)!] });
  expect(g.t.defs[g.t.cards[scion].copyOf!].name).toBe(name);
};
const attack = (g: LiveTable, scion: string) => g.act({ kind: 'advance', seat: 0, until: 'declare_blockers', attackers: [{ iid: scion, defender: 1 }], blockers: [] });
const cmdr = (g: LiveTable) => Object.values(g.t.players[1].commanderDamage ?? {}).reduce((n, x) => n + x, 0);
const finish = (g: LiveTable) => {
  for (let k = 0; k < 20 && g.t.step !== 'main2'; k++) {
    if (g.snap.pending) { const q = g.question as { kind: string }; g.act({ kind: 'answer', seat: g.snap.pending.seat, answer: q.kind === 'roll' ? 10 : (null as never) }); continue; }
    g.act({ kind: 'pass', seat: g.snap.stack.priority! });
  }
};

it('unblocked, becomes an infect Dragon after blocks: poison and commander damage, no life lost', () => {
  const { g, scion } = table();
  attack(g, scion);
  expect(g.snap.stack.priority).toBe(0); // a stop after blocks: Scion's ability could be used
  become(g, scion, SKITH);
  expect(chars(g, scion).keywords).toEqual(expect.arrayContaining(['infect']));
  expect(g.t.cards[scion].commander).toBe(true);
  finish(g);
  expect(g.t.players[1].poison).toBe(4);
  expect(g.t.players[1].life).toBe(40);
  expect(cmdr(g)).toBe(4);
});

it('a +1/+1 counter stays on it through the copy', () => {
  const { g, scion } = table();
  g.t = apply(g.t, { type: 'counter', seat: 0, iid: scion, kind: '+1/+1', delta: 1 });
  become(g, scion, 'Balefire Dragon');
  expect(chars(g, scion)).toMatchObject({ power: 7, toughness: 7 });
  expect(g.t.cards[scion].counters['+1/+1']).toBe(1);
});

it("Atarka's double strike stays through the copy; between the two damage steps it becomes Balefire Dragon, whose trigger fires", () => {
  const { g, scion } = table(['Atarka, World Render']);
  attack(g, scion);
  expect(chars(g, scion).keywords).toEqual(expect.arrayContaining(['double strike']));
  // Blocks are done; stay Scion for the first-strike damage.
  g.act({ kind: 'pass', seat: 0 });
  expect(g.t.step).toBe('combat_damage');
  expect(g.snap.stack.priority).toBe(0); // 510.4: a stop between the two damage steps
  expect(cmdr(g)).toBe(4);
  become(g, scion, 'Balefire Dragon');
  expect(chars(g, scion).keywords).toEqual(expect.arrayContaining(['double strike']));
  finish(g);
  expect(cmdr(g)).toBe(10);
  expect(g.t.players[1].life).toBe(30);
  // Balefire's trigger: 6 damage to each creature that player controls.
  expect(g.field('Gray Ox', 1)).toHaveLength(0);
});

it("the copied Dragon's own combat-damage trigger: Old Gnawbone makes that many Treasures", () => {
  const { g, scion } = table();
  attack(g, scion);
  become(g, scion, 'Old Gnawbone');
  finish(g);
  expect(g.t.players[0].zones.battlefield.filter((i) => g.t.defs[g.t.cards[i].defId].name === 'Treasure')).toHaveLength(7);
  expect(cmdr(g)).toBe(7);
});

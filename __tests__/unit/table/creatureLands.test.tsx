/** Lands that are creatures now (earthbend, Life and Limb), and tapped ones, are told apart wherever lands are piled, listed or paid with (Gabo, 2026-12-24). */
jest.mock('@expo/vector-icons', () => ({ Feather: () => null }));

import { apply } from '@/game';
import { layoutTable } from '@/components/table/tableLayout';
import { boardRows } from '@/components/table/BoardList';
import { causeChip, creatureNow, creatureWords, stateWords } from '@/components/table/creatureNow';
import { arrangeField } from '@/components/table/fieldLayout';
import { permanentStatus } from '@/components/table/playerStatus';
import { payGroups, tappedLands } from '@/components/table/RulesPanel';
import type { CardBehaviour } from '@/rules/behaviour/types';
import RECORDS from '@/rules/data/records.json';
import { parseCost } from '@/rules/engine/mana';
import { autoPayment, strictSources } from '@/rules/engine/manaSources';
import { LiveTable, type CardSpec } from '../rules/liveTable';

const LIMB = Object.values(RECORDS as unknown as Record<string, CardBehaviour>).find((r) => r.name === 'Life and Limb')!;
const QUAKE = { oracleId: 'Quake', name: 'Quake', source: 'council', version: 1, schema: 1, faces: [{ name: 'Quake', abilities: [{ kind: 'spell', effects: [{ kind: 'keyword_action', name: 'earthbend', param: '4', rule: '701.66' }] }] }] } as unknown as CardBehaviour;
const CARDS: Record<string, CardSpec> = { Forest: ['Basic Land — Forest', '({T}: Add {G}.)'], 'Life and Limb': ['Enchantment', ''], Quake: ['Sorcery', ''], Hoard: ['Artifact — Treasure', ''] };
// {T}, sacrifice this: add {G}.
const HOARD = { oracleId: 'Hoard', name: 'Hoard', source: 'council', version: 1, schema: 1, faces: [{ name: 'Hoard', abilities: [{ kind: 'activated', isManaAbility: true, costs: [{ kind: 'tap' }, { kind: 'sacrifice', what: { quantifier: 'this' } }], effects: [{ kind: 'add_mana', produces: ['{G}'] }] }] }] } as unknown as CardBehaviour;

function table(limb = false) {
  const g = new LiveTable(CARDS, [['Quake', 'Forest', 'Forest', 'Forest', 'Life and Limb'], ['Forest', 'Forest']], { Quake: QUAKE, 'Life and Limb': LIMB });
  g.put(0, 'Forest', 'Forest', 'Forest').put(1, 'Forest', 'Forest');
  if (limb) g.put(0, 'Life and Limb');
  return g.act({ kind: 'start' });
}
function earthbend(g: LiveTable) {
  const land = g.field('Forest')[0];
  g.act({ kind: 'cast', seat: 0, iid: g.hand('Quake'), pay: { self: true } });
  for (let i = 0; i < 40; i++) {
    const s = g.snap;
    if (s.pending) g.act({ kind: 'answer', seat: s.pending.seat, answer: (g.question!.kind === 'choose_objects' ? [land] : true) as never });
    else if (s.stack.items.length) g.act({ kind: 'pass', seat: s.stack.priority ?? 0 });
    else break;
  }
  return land;
}
const engineOf = (g: LiveTable) => ({ overlay: g.snap.overlay, behaviourOf: g.behaviourOf });
const piles = (g: LiveTable, seat = 0) => {
  const mat = layoutTable([0, 1], 0).mats.find((m) => m.seat === seat)!;
  return arrangeField(g.t, mat, undefined, true, engineOf(g)).lines.flatMap((l) => l.slots.map((s) => s.ids));
};

it('an earthbent Forest is its own card beside the pile, and its own row, with its size', () => {
  const g = table();
  const land = earthbend(g);
  expect(piles(g).find((ids) => ids.includes(land))).toEqual([land]);
  expect(piles(g).some((ids) => ids.length === 2)).toBe(true);
  const e = engineOf(g);
  const rows = boardRows(g.t, 0, { creatureFor: (i) => creatureNow(g.t, i, e) }).filter((r) => r.name === 'Forest');
  expect(rows.map((r) => r.ids.length).sort()).toEqual([1, 2]);
  expect(creatureWords(creatureNow(g.t, land, e)!)).toMatch(/^creature 4\/4/);
});

it('paying: plain lands first, the creature-land apart and last; tapped lands are named', () => {
  const g = table();
  const land = earthbend(g);
  const [a, b] = g.field('Forest').filter((i) => i !== land);
  const src = (iid: string) => ({ iid, index: 0, makes: { G: 1 }, rank: 0 }) as never;
  const groups = payGroups(g.t, [src(land), src(a), src(b)], engineOf(g));
  expect(groups.map((x) => [x.sources.length, !!x.alive])).toEqual([[2, false], [1, true]]);
  g.t = apply(g.t, { type: 'tap', seat: 0, iids: [a], tapped: true } as never);
  expect([...tappedLands(g.t, engineOf(g))]).toEqual([['Forest', 1]]);
  expect(stateWords(g.t, a, engineOf(g))).toBe('tapped');
  expect(stateWords(g.t, b, engineOf(g))).toBe('');
});

it('one order: the list goes as the mana is picked for you (plain, small creature-lands, a Treasure, the one worth keeping)', () => {
  const g = new LiveTable(CARDS, [['Forest', 'Forest', 'Hoard', 'Life and Limb'], ['Forest']], { 'Life and Limb': LIMB, Hoard: HOARD });
  g.put(0, 'Forest', 'Forest', 'Hoard', 'Life and Limb').act({ kind: 'start' });
  const [dear, small] = g.field('Forest'), hoard = g.field('Hoard')[0];
  g.t = apply(g.t, { type: 'counter', seat: 0, iid: dear, kind: '+1/+1', delta: 1 } as never);
  const view = { table: g.t, overlay: g.snap.overlay };
  const groups = payGroups(g.t, strictSources(view, g.behaviourOf, 0), engineOf(g));
  expect(groups.map((x) => x.sources.map((s) => s.iid))).toEqual([[small], [hoard], [dear]]);
  expect(groups.map((x) => [!!x.alive, !!x.gone])).toEqual([[true, false], [false, true], [true, false]]);
  // What is suggested for a cost of 1, 2 and 3 is always the top of that list.
  const listed = groups.flatMap((x) => x.sources.map((s) => s.iid));
  for (const n of [1, 2, 3]) expect(autoPayment(view, g.behaviourOf, 0, parseCost('{G}'.repeat(n)), {})!.map((s) => s.iid).sort()).toEqual(listed.slice(0, n).sort());
});

it("Life and Limb names itself on the other player's Forests, and says whose it is", () => {
  const g = table(true);
  const theirs = g.field('Forest', 1)[0];
  const chip = causeChip(g.t, theirs, engineOf(g))!;
  expect(chip.name).toBe('1/1 creature: Life and Limb (yours)');
  expect(chip.short).toBe('Creature: Life and Limb');
  expect(causeChip(g.t, g.field('Forest')[0], engineOf(g))!.name).toBe('1/1 creature: Life and Limb');
  expect(piles(g, 1).some((ids) => ids.length === 2)).toBe(true);
});

it('a plain land has no chip and no words', () => {
  const g = table();
  expect(causeChip(g.t, g.field('Forest')[0], engineOf(g))).toBeNull();
  expect(creatureNow(g.t, g.field('Forest')[0], engineOf(g))).toBeNull();
});

it('control for a while: whose it is comes first, and only while another player has it', () => {
  const g = table();
  const iid = g.field('Forest')[0];
  const eff = { kind: 'control', iid, controller: 1, until: 'end_of_turn', by: 1, turn: 1, source: null };
  const withEffect = (controller: number) => {
    const rules = g.t.rules as { overlay: { effects: unknown[] } };
    return { ...g.t, cards: { ...g.t.cards, [iid]: { ...g.t.cards[iid], controller } }, rules: { ...rules, overlay: { ...rules.overlay, effects: [eff] } } } as typeof g.t;
  };
  expect(permanentStatus(withEffect(1), iid).map((s) => s.name)).toContain("Ana's for now");
  expect(permanentStatus(withEffect(0), iid).map((s) => s.name).join()).not.toMatch(/for now/);
});

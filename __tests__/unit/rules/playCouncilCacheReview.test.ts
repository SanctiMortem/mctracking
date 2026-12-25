/**
 * Review of PC-16 (2026-12-24): work kept for one moment never depends on which table the engine picked up last, and
 * isn't kept for every table the undo holds. Made-up cards.
 */
import { charsFor } from '@/rules/engine/characteristics';
import { fitsObject, rememberedTable, rememberTable } from '@/rules/engine/objects';
import { activeStatics, liveStatics } from '@/rules/engine/statics';
import { oncePerMoment } from '@/rules/engine/viewCache';
import { emptyOverlay } from '@/rules/state/overlay';
import type { CardBehaviour } from '@/rules/behaviour/types';
import type { TableState } from '@/game/types';
import { LiveTable, type CardSpec } from './liveTable';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  'Meadow Sprite': ['Creature — Faerie', 'Whenever a land you control enters, you gain 1 life.', ['1', '1']],
  'Kin Banner': ['Enchantment', ''],
};

describe('two tables, or two moments of one, never read each other', () => {
  const banner = { oracleId: 'k', name: 'Kin Banner', source: 'council', version: 1, schema: 1, faces: [{ name: 'Kin Banner', abilities: [
    { kind: 'static', condition: { kind: 'controls', who: 'you', atLeast: 1, what: { quantifier: 'a', types: ['creature'], ofChosen: 'creature_type' } }, effect: { kind: 'pump_all', what: { quantifier: 'each', types: ['creature'], controller: 'you' }, power: 1, toughness: 1 } },
  ] }] } as unknown as CardBehaviour;
  function two() {
    const g = new LiveTable(CARDS, [['Meadow Sprite', 'Kin Banner'], []]);
    g.put(0, 'Meadow Sprite', 'Kin Banner');
    const kin = g.field('Kin Banner')[0], sprite = g.field('Meadow Sprite')[0];
    const chose = (type: string): TableState => ({ ...g.t, cards: { ...g.t.cards, [kin]: { ...g.t.cards[kin], chosen: { creature_type: type } } } });
    const of = (id: string) => (g.t.defs[id]?.name === 'Kin Banner' ? banner : g.behaviourOf(id));
    return { kin, sprite, faeries: chose('Faerie'), goats: chose('Goat'), of };
  }

  test('static abilities asked for by themselves are worked out about their own table, whichever came last', () => {
    const { faeries, goats, of, sprite } = two();
    const overlay = emptyOverlay();
    rememberTable(goats);
    expect(activeStatics({ table: faeries, overlay }, of)).toHaveLength(1);
    expect(charsFor({ table: faeries, overlay }, of)(sprite)?.power).toBe(2);
    rememberTable(faeries);
    expect(activeStatics({ table: goats, overlay }, of)).toHaveLength(0);
    expect(charsFor({ table: goats, overlay }, of)(sprite)?.power).toBe(1);
  });

  test('characteristics already worked out still make theirs the table that filters read', () => {
    const { faeries, goats, of, sprite, kin } = two();
    const overlay = emptyOverlay();
    const mine = () => { const o = charsFor({ table: faeries, overlay }, of)(sprite)!; return fitsObject({ quantifier: 'a', ofChosen: 'creature_type' }, o, { controller: 0, sourceIid: kin }); };
    expect(mine()).toBe(true);
    charsFor({ table: goats, overlay }, of);
    expect(mine()).toBe(true);
  });

  test('the statics that count now: worked out again when what takes them away comes or goes, and theirs is the table filters read', () => {
    const { faeries, goats, of, sprite, kin } = two();
    const overlay = emptyOverlay();
    const lost = { ...overlay, effects: [{ kind: 'grant', iid: kin, keywords: [], removeAll: true, until: 'permanent', by: 1, turn: 1, seq: 9 }] } as unknown as typeof overlay;
    for (let n = 0; n < 2; n++) for (const doubts of [false, true]) {
      expect(liveStatics({ table: faeries, overlay }, of, doubts)).toHaveLength(1);
      expect(liveStatics({ table: faeries, overlay: lost }, of, doubts)).toHaveLength(0);
      expect(liveStatics({ table: goats, overlay }, of, doubts)).toHaveLength(0);
      liveStatics({ table: faeries, overlay }, of, doubts);
      expect(fitsObject({ quantifier: 'a', ofChosen: 'creature_type' }, charsFor({ table: faeries, overlay }, of)(sprite)!, { controller: 0, sourceIid: kin })).toBe(true);
    }
    // Asked again when another table came last, it is the remembered one once more.
    liveStatics({ table: goats, overlay }, of);
    liveStatics({ table: faeries, overlay }, of);
    expect(rememberedTable()).toBe(faeries);
  });
});

test('answers are kept for the tables used last, not for every table the undo still holds', () => {
  let done = 0;
  const work = oncePerMoment(() => ++done);
  const none = () => null;
  const tables = Array.from({ length: 40 }, () => ({}) as TableState);
  const overlay = emptyOverlay();
  const at = (t: TableState) => work({ table: t, overlay }, none);
  const first = at(tables[0]);
  // One used all along stays …
  for (const t of tables.slice(1)) { at(t); expect(at(tables[0])).toBe(first); }
  // … one long out of use is worked out again.
  const n = done;
  at(tables[1]);
  expect(done).toBe(n + 1);
});

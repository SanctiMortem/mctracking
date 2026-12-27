/**
 * Paying mana (601.2g-h): the chosen sources tap first (their mana floats), then the cost is paid
 * from the pool colour by colour; leftover mana keeps floating until the step ends.
 */
import { parseCost, payFromPool, suggestSources } from '@/rules/engine/mana';
import { LiveTable, type CardSpec } from './liveTable';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)', undefined, 0],
  Island: ['Basic Land — Island', '({T}: Add {U}.)', undefined, 0],
  'Treasure Pair': ['Sorcery', 'Create two Treasure tokens.', undefined, 0, '{0}'],
  'Big Beast': ['Creature — Beast', '', ['4', '4'], 4, '{2}{G}{G}'],
};

describe('paying mana', () => {
  it('a 4-drop with 2 floating and lands: tap two Forests, the pool pays {2}{G}{G}', () => {
    const g = new LiveTable(CARDS, [['Treasure Pair', 'Big Beast', 'Forest', 'Forest', 'Forest']]).put(0, 'Forest', 'Forest', 'Forest').act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Treasure Pair') }).act({ kind: 'pass', seat: 0 });
    g.act({ kind: 'activate_many', seat: 0, iids: g.field('Treasure'), index: 0 }).act({ kind: 'answer', seat: 0, answer: [0, 0, 1, 0, 1] });
    expect(g.snap.pool?.['0']).toEqual({ B: 1, G: 1 });
    const [f1, f2, f3] = g.field('Forest');
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Big Beast'), pay: { sources: [{ iid: f1, index: 0 }, { iid: f2, index: 0 }] } });
    expect(g.stackNames()).toEqual(['Big Beast']);
    expect([g.t.cards[f1].tapped, g.t.cards[f2].tapped, g.t.cards[f3].tapped]).toEqual([true, true, false]);
    expect(g.snap.pool?.['0'] ?? {}).toEqual({});
    expect(g.snap.notes.join(' ')).not.toMatch(/doesn't cover/);
  });

  it("'I paid it myself' takes nothing from the pool", () => {
    const g = new LiveTable(CARDS, [['Big Beast', 'Forest']]).put(0, 'Forest').act({ kind: 'start' });
    g.act({ kind: 'activate', seat: 0, iid: g.field('Forest')[0], index: 0 });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Big Beast'), pay: { self: true } });
    expect(g.snap.pool?.['0']).toEqual({ G: 1 });
  });

  it('colour-aware: green can\'t pay blue; "any" can; generic takes what is left', () => {
    expect(payFromPool({ G: 2 }, parseCost('{1}{U}'))).toBeNull();
    expect(payFromPool({ G: 1, any: 1 }, parseCost('{1}{U}'))).toEqual({});
    expect(payFromPool({ G: 3, any: 1 }, parseCost('{2}{G}'))).toEqual({ any: 1 });
    expect(payFromPool({ W: 1 }, parseCost('{G/W}'))).toEqual({});
  });

  it('auto-pay picks the right colours and lands before Treasures', () => {
    const forest = { iid: 'f', index: 0, makes: { G: 1 }, rank: 0 };
    const island = { iid: 'i', index: 0, makes: { U: 1 }, rank: 0 };
    const treasure = { iid: 't', index: 0, makes: { any: 1 }, rank: 2 };
    expect(suggestSources({}, parseCost('{1}{U}'), [treasure, forest, island])?.map((s) => s.iid).sort()).toEqual(['f', 'i']);
    expect(suggestSources({}, parseCost('{U}{U}'), [forest, island, treasure])?.map((s) => s.iid).sort()).toEqual(['i', 't']);
    expect(suggestSources({ any: 2 }, parseCost('{2}'), [forest])).toEqual([]);
    expect(suggestSources({}, parseCost('{3}'), [forest])).toBeNull();
  });
});

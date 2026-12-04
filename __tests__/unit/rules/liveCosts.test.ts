/**
 * Item 12: a spell on the stack is public (its card reaches every phone); the pay total counts the
 * reductions and taxes the engine knows, with the arithmetic; paying less is allowed and noted.
 */
import { viewFor } from '@/game/view';
import { spellCost } from '@/rules/engine/costs';
import { LiveTable, type CardSpec } from './liveTable';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)', undefined, 0],
  'Electro Lite': ['Creature — Goblin', 'Instant and sorcery spells you cast cost {1} less to cast.', ['2', '2'], 2, '{R}{R}'],
  Bolt3: ['Instant', 'Bolt3 deals 3 damage to any target.', undefined, 3, '{2}{R}'],
  Heal: ['Instant', 'You gain 5 life.', undefined, 2, '{1}{W}'],
};

describe('spells on the stack, costs and discounts', () => {
  it("an opponent's spell cast from their hidden hand: every phone gets its card while it's on the stack", () => {
    const g = new LiveTable(CARDS, [[], ['Heal']]);
    g.t = { ...g.t, activeSeat: 1 };
    g.act({ kind: 'start' });
    const heal = g.hand('Heal', 1);
    expect(viewFor(g.t, 0).cards[heal]).toBeUndefined(); // in her hand: hidden
    g.act({ kind: 'cast', seat: 1, iid: heal, pay: { self: true } });
    const v = viewFor(g.t, 0);
    expect(v.cards[heal]?.defId).toBe('Heal');
    expect(v.defs.Heal?.name).toBe('Heal');
    expect(v.players[1].zones.hand).not.toContain(heal); // the hand still shows a placeholder
  });

  it('the total: {2}{R} − 1 (Electro Lite) = 2', () => {
    const g = new LiveTable(CARDS, [['Electro Lite', 'Bolt3', 'Forest', 'Forest']]).put(0, 'Electro Lite').act({ kind: 'start' });
    const c = spellCost({ table: g.t, overlay: g.snap.overlay }, g.behaviourOf, 0, g.hand('Bolt3'))!;
    expect(c.total).toBe(2);
    expect(c.lines).toEqual(['{2}{R}', '− 1 (Electro Lite)', '= 2']);
  });

  it("paying less than the engine's total is allowed after a confirm, and noted for everyone", () => {
    const g = new LiveTable(CARDS, [['Bolt3', 'Forest']]).put(0, 'Forest').act({ kind: 'start' });
    g.act({ kind: 'activate', seat: 0, iid: g.field('Forest')[0], index: 0 });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Bolt3'), targets: { t0: [{ seat: -1 }] }, pay: { short: { paid: 1, expected: 3 } } });
    expect(g.stackNames()).toEqual(['Bolt3']);
    expect(g.snap.pool?.['0'] ?? {}).toEqual({});
    expect(g.snap.notes.join(' ')).toMatch(/Bolt3: cast for 1 \(engine expected 3\)/);
  });
});

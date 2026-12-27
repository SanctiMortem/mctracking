/**
 * The floating mana pool (106.4) and "Activate ×N": five Treasures tap and sacrifice for five mana,
 * a spell spends it, the next step empties what's left. The pool is a helper, not a gate.
 */
import { manaCostValue, manaFromEffects, spendPool } from '@/rules/engine/mana';
import { LiveTable, type CardSpec } from './liveTable';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)', undefined, 0],
  'Treasure Hoard': ['Sorcery', 'Create five Treasure tokens.', undefined, 1],
  'Big Thing': ['Creature — Beast', '', ['4', '4'], 4],
  'Huge Thing': ['Creature — Beast', '', ['9', '9'], 9],
};

describe('the floating mana pool', () => {
  it('Activate ×5 on Treasures: tapped and sacrificed, five mana; a 4-drop spends 4; the next step empties it', () => {
    const g = new LiveTable(CARDS, [['Treasure Hoard', 'Big Thing']]).act({ kind: 'start' });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Treasure Hoard') }).act({ kind: 'pass', seat: 0 });
    const treasures = g.field('Treasure');
    expect(treasures).toHaveLength(5);
    g.act({ kind: 'activate_many', seat: 0, iids: treasures, index: 0 });
    // 106.1b: their colours are one question for the pile, not one each.
    expect(g.question).toMatchObject({ kind: 'divide', total: 5, parts: [{ label: '{W}' }, { label: '{U}' }, { label: '{B}' }, { label: '{R}' }, { label: '{G}' }] });
    g.act({ kind: 'answer', seat: 0, answer: [0, 0, 0, 3, 2] });
    expect(g.field('Treasure')).toHaveLength(0);
    expect(g.snap.pool?.['0']).toEqual({ R: 3, G: 2 });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Big Thing') });
    expect(g.question).toMatchObject({ kind: 'choose_option' }); // which one stays
    g.act({ kind: 'answer', seat: 0, answer: 0 });
    expect(Object.values(g.snap.pool?.['0'] ?? {}).reduce((x, y) => x + y, 0)).toBe(1);
    g.act({ kind: 'pass', seat: 0 }); // resolves
    g.act({ kind: 'pass', seat: 0 }); // → beginning of combat
    expect(g.snap.pool?.['0'] ?? {}).toEqual({});
  });

  it("a spell the pool can't cover still goes on the stack (the player's word), and the mana that was there is spent on it (601.2h, PC-63)", () => {
    const g = new LiveTable(CARDS, [['Huge Thing', 'Forest']]).put(0, 'Forest').act({ kind: 'start' });
    g.act({ kind: 'activate', seat: 0, iid: g.field('Forest')[0], index: 0 });
    expect(g.snap.pool?.['0']).toEqual({ G: 1 });
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Huge Thing') });
    expect(g.stackNames()).toEqual(['Huge Thing']);
    expect(g.snap.pool?.['0'] ?? {}).toEqual({});
  });

  it('helpers', () => {
    expect(manaCostValue('{2}{G}{G}')).toBe(4);
    expect(manaCostValue('{X}{R}', 3)).toBe(4);
    expect(manaFromEffects([{ kind: 'add_mana', produces: ['{G}', '{G}'] } as never])).toEqual({ G: 2 });
    expect(manaFromEffects([{ kind: 'add_mana', produces: [], choice: 'any_color' } as never])).toEqual({ any: 1 });
    expect(spendPool({ G: 1, any: 2 }, 2)).toEqual({ any: 1 });
    expect(spendPool({ G: 1 }, 2)).toBeNull();
  });
});

/**
 * A source that makes one of several colours (a dual land): the colour chosen on the pay sheet is
 * the mana it makes (106.4), so a {G}{G} cost paid with Forest + the dual as green is covered, and
 * as black it isn't. With no colour chosen it floats as "any", as before.
 */
import { manaOptions } from '@/rules/engine/mana';
import { LiveTable, type CardSpec } from './liveTable';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Grove: ['Land', '{T}: Add {B} or {G}.'],
  Tower: ['Land', '{T}: Add one mana of any color.'],
  Beast: ['Creature — Beast', '', ['4', '4'], 2, '{G}{G}'],
};

const setup = () => new LiveTable(CARDS, [['Beast', 'Forest', 'Grove'], []]).put(0, 'Forest', 'Grove').act({ kind: 'start' });

describe('a dual land paid as a chosen colour', () => {
  it('the options are read from its mana ability', () => {
    const g = setup();
    const grove = g.behaviourOf('Grove')!.faces[0].abilities.find((a) => a.kind === 'activated')!;
    const tower = new LiveTable(CARDS, [['Tower']]).behaviourOf('Tower')!.faces[0].abilities.find((a) => a.kind === 'activated')!;
    expect(grove.kind === 'activated' && manaOptions(grove.effects)).toEqual(['B', 'G']);
    expect(tower.kind === 'activated' && manaOptions(tower.effects)).toEqual(['W', 'U', 'B', 'R', 'G']);
  });

  it('as green: {G}{G} is paid from the pool', () => {
    const g = setup();
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Beast'), pay: { sources: [{ iid: g.field('Forest')[0], index: 0 }, { iid: g.field('Grove')[0], index: 0, color: 'G' }] } });
    expect(g.stackNames()).toEqual(['Beast']);
    expect(g.snap.notes.join(' ')).not.toMatch(/doesn't cover/);
    expect(g.snap.pool?.['0'] ?? {}).toEqual({});
  });

  it("as black: it doesn't cover {G}{G}: the green is spent on it (PC-63), and the black floats", () => {
    const g = setup();
    g.act({ kind: 'cast', seat: 0, iid: g.hand('Beast'), pay: { sources: [{ iid: g.field('Forest')[0], index: 0 }, { iid: g.field('Grove')[0], index: 0, color: 'B' }] } });
    expect(g.snap.notes.join(' ')).toMatch(/doesn't cover/);
    expect(g.snap.pool?.['0']).toEqual({ B: 1 });
  });
});

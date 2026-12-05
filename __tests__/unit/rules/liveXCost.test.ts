/**
 * {X} in a permanent spell's cost (107.3, 601.2b): X is chosen as it's cast, the cost counts it,
 * and "this creature enters with X +1/+1 counters" uses the X chosen (Benevolent Hydra).
 */
import { LiveTable, type CardSpec } from './liveTable';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Hydra: ['Creature — Hydra', 'This creature enters with X +1/+1 counters on it.', ['0', '0'], 1, '{X}{G}'],
};

it('X is asked for a creature spell; it enters with X counters; the pool pays X + {G}', () => {
  const g = new LiveTable(CARDS, [['Hydra', 'Forest', 'Forest', 'Forest'], []]).put(0, 'Forest', 'Forest', 'Forest').act({ kind: 'start' });
  const forests = g.field('Forest');
  g.act({ kind: 'cast', seat: 0, iid: g.hand('Hydra'), pay: { sources: forests.map((iid) => ({ iid, index: 0 })) } });
  expect(g.question).toMatchObject({ kind: 'number', seat: 0 });
  g.act({ kind: 'answer', seat: 0, answer: 2 });
  expect(g.snap.notes.join(' ')).not.toMatch(/doesn't cover/);
  expect(g.snap.pool?.['0'] ?? {}).toEqual({});
  while (g.snap.stack.items.length) g.act({ kind: 'pass', seat: g.snap.stack.priority! });
  expect(g.t.cards[g.field('Hydra')[0]].counters['+1/+1']).toBe(2);
});

it('X given with the cast (the pay sheet): not asked again', () => {
  const g = new LiveTable(CARDS, [['Hydra', 'Forest', 'Forest'], []]).put(0, 'Forest', 'Forest').act({ kind: 'start' });
  g.act({ kind: 'cast', seat: 0, iid: g.hand('Hydra'), info: { x: 1 }, pay: { sources: g.field('Forest').map((iid) => ({ iid, index: 0 })) } });
  expect(g.question).toBeUndefined();
  while (g.snap.stack.items.length) g.act({ kind: 'pass', seat: g.snap.stack.priority! });
  expect(g.t.cards[g.field('Hydra')[0]].counters['+1/+1']).toBe(1);
});

/**
 * Found by the stability games (4-8031): a spell with replicate paid was countered by ward before its replicate trigger
 * resolved, the trigger had "nothing to copy", and that error came back as a refusal: nobody could pass ever again.
 * Made-up cards.
 */
import { BASE, LiveTable, rec, type CardSpec } from './newDecksHelpers';
import type { CardBehaviour } from '@/rules/behaviour/types';
import * as resolve from '@/rules/stack/resolve';

const CARDS: Record<string, CardSpec> = {
  ...BASE,
  Echo: ['Instant', '', undefined, 1, '{R}'],
  Hush: ['Instant', '', undefined, 0, '{0}'],
};
const RECORDS: Record<string, CardBehaviour> = {
  Echo: rec('Echo', [{ kind: 'keyword', name: 'replicate', param: '{1}' }, { kind: 'spell', effects: [{ kind: 'lose_life', who: 'each_opponent', amount: 3 }] }] as never),
  Hush: rec('Hush', [{ kind: 'spell', effects: [{ kind: 'counter_spell', what: { quantifier: 'target', noun: 'spell' } }] }] as never),
};
const passes = (g: LiveTable) => { for (let i = 0; i < 12 && g.snap.stack.items.length && !g.snap.stuck; i++) g.act({ kind: 'pass', seat: g.snap.stack.priority! }); };

test('the copies of a replicated spell are made though the spell was countered first (702.56a, 608.2h)', () => {
  const g = new LiveTable(CARDS, [['Echo', 'Mountain', 'Mountain', 'Mountain'], ['Hush']], RECORDS).put(0, 'Mountain', 'Mountain', 'Mountain');
  g.act({ kind: 'start' });
  g.act({ kind: 'cast', seat: 0, iid: g.hand('Echo'), info: { replicated: 2 }, pay: { self: true } });
  const spell = g.snap.stack.items.find((i) => i.kind === 'spell')!;
  expect(g.snap.stack.items).toHaveLength(2);
  g.act({ kind: 'pass', seat: 0 });
  g.act({ kind: 'cast', seat: 1, iid: g.hand('Hush', 1), targets: { t0: [{ stackId: spell.id }] }, pay: { self: true } });
  passes(g);
  expect(g.snap.stuck).toBeUndefined();
  expect(g.snap.stack.history.find((h) => h.item.id === spell.id)).toMatchObject({ outcome: 'countered' });
  expect(g.t.players[1].life).toBe(40 - 2 * 3);
});

test('an error of the engine as something resolves stops it, and the player goes on past it', () => {
  const g = new LiveTable(CARDS, [['Echo'], []], RECORDS).act({ kind: 'start' });
  g.act({ kind: 'cast', seat: 0, iid: g.hand('Echo'), info: { replicated: 0 }, pay: { self: true } });
  const real = resolve.resolveItem;
  const spy = jest.spyOn(resolve, 'resolveItem').mockImplementation(() => { throw new Error('a slip'); });
  try {
    passes(g);
    expect(g.snap.stuck?.what).toBe('resolving Echo');
    g.act({ kind: 'resume', seat: 0 });
    passes(g);
    expect(g.snap.stuck).toBeTruthy();
    // The second time that item is left to the players, and the game goes on.
    g.act({ kind: 'resume', seat: 0 });
    expect(g.snap.stuck).toBeUndefined();
    expect(g.snap.stack.items).toHaveLength(0);
    expect(g.refusal({ kind: 'pass', seat: g.snap.stack.priority! })).toBeNull();
  } finally { spy.mockImplementation(real); spy.mockRestore(); }
});

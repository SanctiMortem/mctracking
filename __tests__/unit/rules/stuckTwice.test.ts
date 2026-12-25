/**
 * "Try again" after getting stuck twice on the same thing leaves it to the players (rules/engine/live.ts resumeStep).
 * It must not show, lose or duplicate a card, nor be a way out of a spell at a table game.
 */
import { snapshotOf, type RulesSnapshot } from '@/rules/engine/live';
import { viewFor } from '@/game/view';
import { LiveTable, type CardSpec } from './liveTable';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', ''],
  Masked: ['Creature — Beast', 'Morph {2}', ['4', '4'], 5, '{3}{G}{G}'],
  Edict: ['Sorcery', 'Each opponent sacrifices a creature.', undefined, 1, '{B}'],
  Bear: ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'],
  Ox: ['Creature — Ox', '', ['2', '4'], 2, '{1}{G}'],
};
/** As after a second time stuck on the top item. */
const stuckAgain = (L: LiveTable) => {
  const s = snapshotOf(L.t)!;
  const snap: RulesSnapshot = { ...s, stuck: { what: 'a test', action: 'pass', on: s.stack.items[s.stack.items.length - 1].id, again: true } };
  L.t = { ...L.t, rules: snap as never };
};
const zonesOf = (L: LiveTable, iid: string) => L.t.players.flatMap((p) => Object.entries(p.zones).filter(([, l]) => l.includes(iid)).map(([z]) => `${p.seat}:${z}`));

it('a creature cast face down stays face down: the other seat still can\'t read it (708.4)', () => {
  const L = new LiveTable(CARDS, [['Masked'], []]);
  L.act({ kind: 'start' });
  const m = L.hand('Masked');
  L.act({ kind: 'cast', seat: 0, iid: m, info: { faceDown: 'morph' }, pay: { self: true } });
  expect(L.snap.stack.items).toHaveLength(1);
  stuckAgain(L);
  L.act({ kind: 'resume', seat: 1 });
  expect(zonesOf(L, m)).toEqual(['0:battlefield']);
  expect(L.t.cards[m].faceDown).toBe(true);
  expect(viewFor(L.t, 1).cards[m].defId).toBe('hidden');
  expect(L.snap.recent!.join(' ')).not.toMatch(/Masked/);
});

it('a spell the players dealt with by hand while the engine was stopped stays where they put it', () => {
  const L = new LiveTable(CARDS, [['Bear'], []]);
  L.act({ kind: 'start' });
  const b = L.hand('Bear');
  L.act({ kind: 'cast', seat: 0, iid: b, pay: { self: true } });
  stuckAgain(L);
  L.act({ kind: 'manual', seat: 0, events: [{ type: 'move', seat: 0, iids: [b], to: 'exile' }] });
  L.act({ kind: 'resume', seat: 0 });
  expect(zonesOf(L, b)).toEqual(['0:exile']);
  expect(L.snap.stack.items).toHaveLength(0);
});

it('at a table game, skipping the question of an opponent\'s spell twice doesn\'t make the spell go away; on one phone it does', () => {
  for (const table of [true, false]) {
    const L = new LiveTable(CARDS, [['Edict'], ['Bear', 'Ox']]);
    L.put(1, 'Bear', 'Ox');
    L.t = { ...L.t, ...(table ? { hiddenIds: true } : {}) };
    L.act({ kind: 'start' });
    L.act({ kind: 'cast', seat: 0, iid: L.hand('Edict'), pay: { self: true } });
    L.act({ kind: 'pass', seat: 0 }).act({ kind: 'pass', seat: 1 });
    for (let n = 0; n < 2; n++) {
      expect(L.snap.pending).toMatchObject({ kind: 'resolve', seat: 1 });
      L.act({ kind: 'cancel', seat: 1 }).act({ kind: 'resume', seat: 1 });
      if (L.snap.stack.items.length) L.act({ kind: 'pass', seat: L.snap.stack.priority! });
      if (L.snap.stack.items.length && !L.snap.pending) L.act({ kind: 'pass', seat: L.snap.stack.priority! });
    }
    expect(L.snap.stack.items).toHaveLength(table ? 1 : 0);
  }
});

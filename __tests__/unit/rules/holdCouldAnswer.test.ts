/**
 * "Hold when I could answer" (Gabo, 2026-12-26; AUTO_PASS_DESIGN §9.2): the game stops for a player at a priority only
 * when they could do something with it other than pass, their mana counted. Seat 0 (Gabo) plays, seat 1 (Ana) holds.
 * Made-up cards.
 */
import { snapshotOf } from '@/rules/engine/live';
import { LiveTable, type CardSpec } from './liveTable';

const CARDS: Record<string, CardSpec> = {
  Forest: ['Basic Land — Forest', '({T}: Add {G}.)'],
  Heal: ['Instant', 'You gain 5 life.', undefined, 0, '{0}'],
  Zap: ['Instant', 'Zap deals 3 damage to any target.', undefined, 0, '{0}'],
  Sprout: ['Instant', 'You gain 1 life.', undefined, 1, '{G}'],
  Ripple: ['Instant', 'You gain 1 life.', undefined, 1, '{U}'],
  Growth: ['Instant', 'Target creature gets +1/+1 until end of turn.', undefined, 1, '{G}'],
  Echo: ['Instant', 'You gain 1 life.\nFlashback {G}', undefined, 3, '{3}'],
  Study: ['Sorcery', 'You gain 1 life.', undefined, 1, '{G}'],
  Bear: ['Creature — Bear', '', ['2', '2'], 2, '{1}{G}'],
  Lurker: ['Creature — Cat', 'Flash', ['2', '2'], 1, '{G}'],
  Elf: ['Creature — Elf', '{T}: Add {G}.', ['1', '1'], 1, '{G}'],
  Archer: ['Creature — Elf', '{T}: Archer deals 1 damage to any target.', ['1', '1'], 1, '{G}'],
  Well: ['Artifact', '{2}: You gain 1 life.', undefined, 1, '{1}'],
};
/** Ana holds when she could answer, with these cards in hand and on the table; Gabo has cast Heal and passed. */
function table(hand: string[], field: string[], after?: (g: LiveTable) => void) {
  const g = new LiveTable(CARDS, [['Heal', 'Heal', 'Zap'], [...hand, ...field]]).put(1, ...field).act({ kind: 'start', flow: 'auto' });
  g.act({ kind: 'hold', seat: 1, mode: 'could' });
  after?.(g);
  return g;
}
const tapAll = (g: LiveTable) => { for (const p of g.field('Forest', 1)) g.t = { ...g.t, cards: { ...g.t.cards, [p]: { ...g.t.cards[p], tapped: true } } }; };
const cast = (g: LiveTable, name = 'Heal', targets?: object) => { g.act({ kind: 'cast', seat: 0, iid: g.hand(name), pay: { self: true }, ...(targets ? { targets } : {}) } as never); g.act({ kind: 'pass', seat: 0 }); return g; };
const stops = (g: LiveTable) => g.snap.stack.priority === 1 && g.snap.stack.items.length === 1;

it.each<[string, string[], string[], boolean]>([
  ['nothing to do (a sorcery and a creature in hand, a land)', ['Study', 'Bear'], ['Forest', 'Forest'], false],
  ['an instant and the mana for it', ['Sprout'], ['Forest'], true],
  ['an instant without the mana', ['Sprout'], [], false],
  ['an instant and mana of another colour', ['Ripple'], ['Forest'], false],
  ['an instant paid by a creature that makes mana', ['Sprout'], ['Elf'], true],
  ['an instant with nothing to aim at', ['Growth'], ['Forest'], false],
  ['the same with a creature on the table', ['Growth'], ['Forest', 'Bear'], true],
  ['a creature with flash', ['Lurker'], ['Forest'], true],
  ['an ability with no mana to pay', [], ['Archer'], true],
  ['an ability whose mana she has', [], ['Well', 'Forest', 'Forest'], true],
  ['an ability she has too little mana for', [], ['Well', 'Forest'], false],
  ['mana abilities alone', [], ['Elf', 'Forest'], false],
])('%s', (_what, hand, field, yes) => {
  expect(stops(cast(table(hand, field)))).toBe(yes);
});

it('tapped out: the same instant is no answer any more', () => {
  expect(stops(cast(table(['Sprout'], ['Forest'], tapAll)))).toBe(false);
});

it('a card in her graveyard with flashback counts, with the mana for the flashback', () => {
  const bury = (g: LiveTable) => g.act({ kind: 'manual', seat: 1, events: [{ type: 'move', seat: 1, iids: [g.hand('Echo', 1)], to: 'graveyard' }] });
  expect(stops(cast(table(['Echo'], ['Forest'], bury)))).toBe(true);
  expect(stops(cast(table(['Echo'], [], bury)))).toBe(false);
});

it('stays on: after her own pass it stops again at the next one, and only her choice ends it', () => {
  const g = table(['Sprout'], ['Forest']);
  cast(g);
  g.act({ kind: 'pass', seat: 1 });
  expect(g.snap.stack.items).toHaveLength(0);
  expect(g.snap.holdCould).toEqual([1]);
  expect(stops(cast(g))).toBe(true);
  g.act({ kind: 'pass', seat: 1 });
  // An empty stack too: every step of his turn where she gets priority.
  g.act({ kind: 'pass', seat: 0 });
  expect([g.t.step, g.snap.stack.priority]).toEqual(['main1', 1]);
  g.act({ kind: 'hold', seat: 1, on: false });
  expect(g.snap.holdCould).toBeUndefined();
});

it('one hold at a time: each choice takes the place of the one before', () => {
  const g = table([], []);
  g.act({ kind: 'hold', seat: 1, mode: 'all' });
  expect([g.snap.holds, g.snap.holdCould, g.snap.holdAll]).toEqual([undefined, undefined, [1]]);
  g.act({ kind: 'hold', seat: 1, mode: 'could' });
  expect([g.snap.holds, g.snap.holdCould, g.snap.holdAll]).toEqual([undefined, [1], undefined]);
  g.act({ kind: 'hold', seat: 1, mode: 'next' });
  expect([g.snap.holds, g.snap.holdCould, g.snap.holdAll]).toEqual([[1], undefined, undefined]);
});

it('aimed at her with nothing to answer: it stops all the same, as without the hold', () => {
  expect(stops(cast(table([], []), 'Zap', { t0: [{ seat: 1 }] }))).toBe(true);
});

it('against the computer\'s default ("Stop when I could respond", which counts no mana) the hold decides', () => {
  const respond = (g: LiveTable) => g.act({ kind: 'pass_level', seat: 1, level: 'respond' });
  expect(stops(cast(table(['Sprout'], [], respond)))).toBe(false);
  expect(stops(cast(table(['Sprout'], [], (g) => { respond(g); g.act({ kind: 'hold', seat: 1, on: false }); })))).toBe(true);
});

it('her own End turn goes past it, and it counts again on the next turn', () => {
  const g = new LiveTable(CARDS, [['Sprout', 'Forest'], []]).put(0, 'Forest').act({ kind: 'start', flow: 'auto' });
  g.act({ kind: 'hold', seat: 0, mode: 'could' });
  g.act({ kind: 'advance', seat: 0, until: 'next_turn' });
  expect([g.t.activeSeat, g.snap.stack.priority]).toEqual([1, 0]);
  expect(g.snap.holdCould).toEqual([0]);
});

it('everybody holding when they could answer: passes move the game on, turn after turn', () => {
  const g = new LiveTable(CARDS, [['Sprout', 'Forest'], ['Sprout', 'Forest'], ['Bear']]).put(0, 'Forest').put(1, 'Forest').act({ kind: 'start', flow: 'auto' });
  for (const seat of [0, 1, 2]) g.act({ kind: 'hold', seat, mode: 'could' });
  const turn = g.t.turn;
  const stopped = new Set<number>();
  for (let i = 0; i < 300 && g.t.turn < turn + 4; i++) {
    if (g.snap.pending) { g.act({ kind: 'answer', seat: g.snap.pending.seat, answer: [] }); continue; }
    const seat = g.snap.stack.priority!;
    if (seat !== g.t.activeSeat) stopped.add(seat);
    g.act({ kind: 'pass', seat });
  }
  expect(g.t.turn).toBe(turn + 4);
  expect([...stopped].sort()).toEqual([0, 1]); // seat 2 has nothing but a creature
  expect(snapshotOf(g.t)!.holdCould).toEqual([0, 1, 2]);
});

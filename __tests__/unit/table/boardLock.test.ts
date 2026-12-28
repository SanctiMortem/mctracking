/**
 * The board is held (a drag never moves a card) for the players of a combat and while this phone picks on the board
 * (Gabo, 2026-12-27, docs/design/combat step 1), against the real engine. (The handle of the gold line saying so: splitTable.test.)
 */
import { boardLocked, inCombat } from '@/components/table/boardLock';
import { SLIP_PX, MOVE_PX } from '@/components/table/dragIntent';
import { LiveTable, type CardSpec } from '../rules/liveTable';

const creature: CardSpec = ['Creature — Bear', '', ['2', '2']];
const CARDS: Record<string, CardSpec> = { Forest: ['Basic Land — Forest', ''], Oak: creature, Ash: creature, Elm: creature };
const none = { picking: false, asked: false };

/** Three players; Ana (seat 1) attacks Gabo (seat 0) with Ash; Caro (seat 2) is not in it. Gabo's block question is open. */
function attacked() {
  const g = new LiveTable(CARDS, [['Oak'], ['Ash'], ['Elm']]).put(0, 'Oak').put(1, 'Ash').put(2, 'Elm');
  g.act({ kind: 'start' }).act({ kind: 'advance', seat: 0, until: 'next_turn' });
  for (let i = 0; i < 40 && !(g.t.activeSeat === 1 && g.snap.pending); i++) { const q = g.snap.pending; if (q) g.act({ kind: 'answer', seat: q.seat, answer: [] }); else g.act({ kind: 'pass', seat: g.snap.stack.priority! }); }
  return g;
}

it('nobody is held before a combat; picking or a board question holds this phone', () => {
  const g = attacked(); // Ana is being asked for her attackers: no combat on the table yet
  expect(g.snap.overlay.combat?.attackers.length ?? 0).toBe(0);
  for (const seat of [0, 2]) expect(boardLocked(g.t, seat, none)).toBe(false);
  expect(boardLocked(g.t, 1, { picking: true, asked: false })).toBe(true);
  expect(boardLocked(g.t, 0, { picking: false, asked: true })).toBe(true);
});

it('in a combat: who attacks and who is attacked are held, a third player is not; it ends with the combat', () => {
  const g = attacked();
  g.act({ kind: 'answer', seat: 1, answer: g.field('Ash', 1) });
  for (let i = 0; i < 10 && !g.snap.overlay.combat?.attackers.length; i++) { const q = g.snap.pending; if (q) g.act({ kind: 'answer', seat: q.seat, answer: q.seat === 1 ? 0 : [] }); else g.act({ kind: 'pass', seat: g.snap.stack.priority! }); }
  const combat = g.snap.overlay.combat!;
  expect(combat.attackers.length).toBe(1);
  const defender = combat.attackers[0].defender;
  const third = [0, 2].find((s) => s !== defender)!;
  expect(inCombat(g.t, 1)).toBe(true);
  expect(inCombat(g.t, defender)).toBe(true);
  expect(inCombat(g.t, third)).toBe(false);
  expect(boardLocked(g.t, third, none)).toBe(false);
  // To the end of the turn: no combat is left on the table, nobody is held.
  for (let i = 0; i < 60 && g.snap.overlay.combat; i++) { const q = g.snap.pending; if (q) g.act({ kind: 'answer', seat: q.seat, answer: [] }); else g.act({ kind: 'pass', seat: g.snap.stack.priority! }); }
  expect(g.snap.overlay.combat ?? null).toBeNull();
  for (const seat of [0, 1, 2]) expect(inCombat(g.t, seat)).toBe(false);
});

it('a card that cannot be dragged forgives a slip larger than the drag distance', () => {
  expect(SLIP_PX).toBeGreaterThan(MOVE_PX);
});

/**
 * The two table highlights, as one system with the waiting indicators: whose turn it is (gold, the
 * turn colour) and who holds priority or owes an action — a pass, an answer, blockers (violet).
 */
import type { SeatId, TableState } from '@/game';
import { snapshotOf } from '@/rules/engine/live';

export function turnMarks(state: TableState): { turn: SeatId | null; acting: SeatId | null } {
  const turn = state.phase === 'playing' ? state.activeSeat : null;
  const snap = snapshotOf(state);
  const acting = snap ? snap.pending?.seat ?? snap.stack.priority ?? null : null;
  return { turn, acting: acting !== null && state.players[acting] ? acting : null };
}

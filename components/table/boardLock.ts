/**
 * When a drag on a card must not move it. A game starts locked, and the padlock on the gold line's handle opens it for this
 * game (Gabo, 2026-12-28; GoldfishTable keeps it, only where there is that handle). And whatever it says (Gabo, 2026-12-27, docs/design/combat): for the players of a combat (who
 * attacks and whoever is attacked) from the choice of attackers until the combat ends, and while a question asks
 * this phone to pick cards on the board. Then a touch on a card is a pick or a read, and a finger that slips never
 * rearranges the battlefield for everybody. Nothing else is taken away: the view still moves, a card still opens,
 * a hold still taps it, the hand still casts. Pure; the table reads it (GoldfishTable) and shows it (SplitPanes).
 */
import type { SeatId, TableState } from '@/game';

import { combatOf } from './combatMarks';

/** This seat is in the combat on the table: it attacks, or it (or its planeswalker) is attacked. */
export function inCombat(state: TableState, seat: SeatId): boolean {
  const combat = combatOf(state);
  if (!combat || state.players[seat]?.lost) return false;
  return combat.attackingSeat === seat || combat.attackers.some((a) => a.defender === seat || state.cards[a.iid]?.controller === seat);
}

/**
 * `picking`: attackers or blockers are being chosen on this phone (the combat has no attackers yet while they are).
 * `asked`: a question's choices are ringed on the board.
 */
export function boardLocked(state: TableState, seat: SeatId, now: { picking: boolean; asked: boolean }): boolean {
  return now.picking || now.asked || inCombat(state, seat);
}

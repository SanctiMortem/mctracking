/**
 * The cards of a player's hand that are spells on the stack now. The engine moves a card out of the hand only as its
 * spell resolves, so until then it is drawn in both places: in the hand it says "on the stack".
 */
import type { SeatId, TableState } from '@/game';
import { snapshotOf } from '@/rules/engine/live';

const NONE: ReadonlySet<string> = new Set();

export function castFromHand(state: TableState, seat: SeatId): ReadonlySet<string> {
  const items = snapshotOf(state)?.stack?.items;
  if (!items?.length) return NONE;
  const hand = state.players[seat]?.zones.hand ?? [];
  // (A copy names the card it was copied from: that card isn't on the stack for it.)
  const ids = items.flatMap((i) => (i.kind === 'spell' && !i.copy && i.source.iid && hand.includes(i.source.iid) ? [i.source.iid] : []));
  return ids.length ? new Set(ids) : NONE;
}

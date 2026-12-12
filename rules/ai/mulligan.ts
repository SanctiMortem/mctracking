/**
 * The computer's opening hand (103.5, Commander's free first mulligan 103.5c): keep a hand of 2 to
 * 5 lands; otherwise take a mulligan, at most twice. Cards put on the bottom after a mulligan:
 * the extra lands when it has more than three, else the most expensive spells.
 */
import { mulliganEvent } from '@/game/actions';
import type { SeatId, TableEvent, TableState } from '@/game/types';
import type { Rng } from './types';

const isLand = (state: TableState, iid: string) => /\bLand\b/.test((state.defs[state.cards[iid]?.defId]?.typeLine ?? '').split(' — ')[0]);

export const MAX_MULLIGANS = 2;

/** Is this opening hand a keep? */
export function keepable(state: TableState, seat: SeatId): boolean {
  const p = state.players[seat];
  const lands = p.zones.hand.filter((i) => isLand(state, i)).length;
  return p.mulligans >= MAX_MULLIGANS || (lands >= 2 && lands <= 5);
}

/** The cards to put on the bottom (`toBottom` of them). */
export function bottomPicks(state: TableState, seat: SeatId): string[] {
  const p = state.players[seat];
  const lands = p.zones.hand.filter((i) => isLand(state, i));
  const spells = p.zones.hand.filter((i) => !isLand(state, i)).sort((a, b) => (state.defs[state.cards[b].defId]?.manaValue ?? 0) - (state.defs[state.cards[a].defId]?.manaValue ?? 0));
  const out: string[] = [];
  while (out.length < p.toBottom) {
    const landsLeft = lands.filter((l) => !out.includes(l));
    const spellsLeft = spells.filter((s) => !out.includes(s));
    const next = landsLeft.length > 3 || !spellsLeft.length ? landsLeft[landsLeft.length - 1] : spellsLeft[0];
    if (!next) break;
    out.push(next);
  }
  return out;
}

/** The computer's next mulligan-phase events, or null when it has nothing left to do there. */
export function mulliganStep(state: TableState, seat: SeatId, rng?: Rng): { events: TableEvent[]; text: string } | null {
  if (state.phase !== 'mulligan') return null;
  const p = state.players[seat];
  if (!p || p.lost) return null;
  if (!p.kept) {
    if (keepable(state, seat)) return { events: [{ type: 'keep', seat }], text: `${p.name} keeps ${p.zones.hand.length - p.toBottom > 0 ? 'the hand' : 'nothing'}` };
    return { events: [mulliganEvent(state, seat, rng)], text: `${p.name} takes a mulligan` };
  }
  if (p.toBottom > 0) {
    const iids = bottomPicks(state, seat);
    if (!iids.length) return null;
    return { events: [{ type: 'move', seat, iids, to: 'library', where: 'bottom' }], text: `${p.name} puts ${iids.length} card${iids.length === 1 ? '' : 's'} on the bottom` };
  }
  return null;
}

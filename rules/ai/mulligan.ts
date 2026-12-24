/**
 * The computer's opening hand (103.5, Commander's free first mulligan 103.5c): keep a hand of 2 to
 * 5 lands; otherwise take a mulligan, at most twice. Cards put on the bottom after a mulligan:
 * the extra lands when it has more than three, else the most expensive spells.
 */
import { mulliganEvent } from '@/game/actions';
import type { SeatId, TableEvent, TableState } from '@/game/types';
import type { Rng } from './types';
import { normName, type GamePlan } from './plan';
import { landFaces } from './player';

/** A card it can play as a land: a land, or a modal double-faced card with a land face (a transforming one's back doesn't count). */
const isLand = (state: TableState, iid: string) => landFaces(state, iid).length > 0;

export const MAX_MULLIGANS = 2;

/**
 * Is this opening hand a keep? With a plan (Smart AI): its land range, and a hand holding one of the cards it
 * wants is kept one land either side of that range.
 */
export function keepable(state: TableState, seat: SeatId, plan?: GamePlan | null): boolean {
  const p = state.players[seat];
  const lands = p.zones.hand.filter((i) => isLand(state, i)).length;
  if (p.mulligans >= MAX_MULLIGANS) return true;
  if (!plan) return lands >= 2 && lands <= 5;
  const { minLands, maxLands, wants } = plan.mulligan;
  if (lands >= minLands && lands <= maxLands) return true;
  const wanted = new Set(wants.map(normName));
  const hasKey = p.zones.hand.some((i) => wanted.has(normName(state.defs[state.cards[i]?.defId]?.name ?? '')));
  return hasKey && lands >= Math.max(1, minLands - 1) && lands <= maxLands + 1;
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
export function mulliganStep(state: TableState, seat: SeatId, rng?: Rng, plan?: GamePlan | null): { events: TableEvent[]; text: string } | null {
  if (state.phase !== 'mulligan') return null;
  const p = state.players[seat];
  if (!p || p.lost) return null;
  if (!p.kept) {
    if (keepable(state, seat, plan)) return { events: [{ type: 'keep', seat }], text: `${p.name} keeps ${p.zones.hand.length - p.toBottom > 0 ? 'the hand' : 'nothing'}` };
    return { events: [mulliganEvent(state, seat, rng)], text: `${p.name} takes a mulligan` };
  }
  if (p.toBottom > 0) {
    const iids = bottomPicks(state, seat);
    if (!iids.length) return null;
    return { events: [{ type: 'move', seat, iids, to: 'library', where: 'bottom' }], text: `${p.name} puts ${iids.length} card${iids.length === 1 ? '' : 's'} on the bottom` };
  }
  return null;
}

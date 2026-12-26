/**
 * Combat requirements on the card itself (508.1d, 509.1c): a creature that must attack each combat
 * (Kardur, Doomscourge; "attacks each combat if able"; an Aura that goads it), must block, or must be
 * blocked ("all creatures able to block it do so") gets a chip on the board, with the card that says
 * so. Goad by an effect already has its own chip (playerStatus.ts). Pure; worked out once per table
 * state, since every permanent on the board asks.
 */
import type { SeatId, TableState } from '@/game';
import { combatDuties, type CombatDuty } from '@/rules/engine/combat';

import type { TypeChip } from './cardIcons';
import type { PtEngine } from './pt';
import { tw } from './words';

const cache = new WeakMap<object, WeakMap<object, Map<string, CombatDuty[]>>>();

function dutiesOf(state: TableState, engine: PtEngine): Map<string, CombatDuty[]> {
  const byOverlay = cache.get(state) ?? new WeakMap<object, Map<string, CombatDuty[]>>();
  cache.set(state, byOverlay);
  let m = byOverlay.get(engine.overlay);
  if (!m) {
    try { m = combatDuties({ table: state, overlay: engine.overlay }, engine.behaviourOf); } catch { m = new Map(); }
    byOverlay.set(engine.overlay, m);
  }
  return m;
}

const seatWord = (state: TableState, seat: SeatId, viewer: SeatId) => (seat === viewer ? tw('status.you') : state.players[seat]?.name ?? tw('status.aPlayer'));

/** The chip's words for one requirement. */
export function dutyName(state: TableState, d: CombatDuty, viewer: SeatId): string {
  switch (d.kind) {
    case 'goaded': return tw('duty.goaded');
    case 'block': return tw('duty.block');
    case 'be_blocked': return tw('duty.beBlocked');
    case 'be_blocked_all': return tw('duty.beBlockedAll');
    case 'attack':
      if (d.whom === 'you') return d.controller === viewer ? tw('duty.attackYou') : tw('duty.attackSeat', { name: seatWord(state, d.controller, viewer) });
      if (d.whom === 'opponent') return d.controller === viewer ? tw('duty.attackYourOpponent') : tw('duty.attackOpponentOf', { name: seatWord(state, d.controller, viewer) });
      if (typeof d.whom === 'object') return d.whom.seat === viewer ? tw('duty.attackYou') : tw('duty.attackSeat', { name: seatWord(state, d.whom.seat, viewer) });
      if (d.whom === 'opponent_most_life') return tw('duty.attackMostLife');
      return tw('duty.attack');
  }
}

/** Chips for a creature bound by a combat requirement (none without the rules engine). */
export function dutyChips(state: TableState, iid: string, engine?: PtEngine, viewer: SeatId = 0): TypeChip[] {
  if (!engine || !state.cards[iid]) return [];
  return (dutiesOf(state, engine).get(iid) ?? []).map((d) => ({ name: dutyName(state, d, viewer), source: tw('duty.because', { name: d.source }) }));
}

/**
 * Who can move the game on now, and with what. Every position a table can be in must have an answer (the tests walk
 * seeded games and ask at each step); null is a dead end: the table waits on something that can never come.
 * Pure: the engine's own answer to the action, nothing applied.
 */
import { apply } from '@/game/core';
import type { SeatId, TableEvent, TableState } from '@/game/types';
import { rulesStep, snapshotOf, type RulesAction } from './live';
import type { BehaviourOf } from './run';
import { defaultAnswer } from './sandbox';

export type WayForward =
  | { by: 'over' }
  /** Moves by hand: a hand to keep or cards to put back, the turn passed on with the engine off. */
  | { by: 'hand'; seat: SeatId; events: TableEvent[] }
  | { by: 'engine'; seat: SeatId; action: RulesAction };

export function wayForward(state: TableState, behaviourOf: BehaviourOf): WayForward | null {
  const live = state.players.filter((p) => !p.lost);
  if (!live.length || (state.players.length > 1 && live.length <= 1)) return { by: 'over' };
  const byHand = (seat: SeatId, events: TableEvent[]): WayForward | null => {
    try { events.reduce(apply, state); return { by: 'hand', seat, events }; } catch { return null; }
  };
  if (state.phase === 'mulligan') {
    const p = live.find((x) => !x.kept || x.toBottom > 0);
    if (!p) return null;
    return byHand(p.seat, p.kept ? [{ type: 'move', seat: p.seat, iids: p.zones.hand.slice(0, p.toBottom), to: 'library', where: 'bottom' }] : [{ type: 'keep', seat: p.seat }]);
  }
  const s = snapshotOf(state);
  if (!s) {
    const next = live[(live.findIndex((p) => p.seat === state.activeSeat) + 1) % live.length];
    return byHand(state.activeSeat, [{ type: 'next_turn', seat: next.seat }]);
  }
  const takes = (seat: SeatId, actions: RulesAction[]): WayForward | null => {
    if (state.players[seat]?.lost) return null;
    for (const action of actions) {
      try {
        const r = rulesStep(state, action, behaviourOf);
        if (r.error || !r.events.length) continue;
        r.events.reduce(apply, state);
        return { by: 'engine', seat, action };
      } catch { /* the next one */ }
    }
    return null;
  };
  if (s.stuck) return takes(live[0].seat, [{ kind: 'resume', seat: live[0].seat }]);
  if (s.pending) {
    const seat = s.pending.seat;
    const q = s.private[String(seat)]?.question;
    return takes(seat, [...(q ? [{ kind: 'answer', seat, answer: defaultAnswer(q) } as RulesAction] : []), { kind: 'cancel', seat }]);
  }
  if (s.stack.priority !== null) return takes(s.stack.priority, [{ kind: 'pass', seat: s.stack.priority }]);
  return takes(state.activeSeat, [{ kind: 'advance', seat: state.activeSeat, until: 'next_turn' }]);
}

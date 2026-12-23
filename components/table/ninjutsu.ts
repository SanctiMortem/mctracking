/**
 * Ninjutsu on the phone (702.49a, Goro-Goro playtest 2026-12-22): which of your cards could swap in right now. A
 * Ninja's plain Cast waits for a main phase, so in combat its card in hand looks dead; the moment ninjutsu is legal
 * (your unblocked attacker, after blocks, you have priority) this says so above the hand, and the lifted card's main
 * button is Ninjutsu. Pure: reads the table and the engine's timing rules only (your own hand and command zone).
 */
import type { SeatId, TableState } from '@/game/types';
import type { BehaviourOf } from '@/rules/engine/run';
import type { RulesSnapshot } from '@/rules/engine/live';
import { timingProblem } from '@/rules/engine/timing';

export interface NinjutsuReady {
  iid: string;
  /** The ability's index on the card's face 0. */
  index: number;
  cost: string;
  from: 'hand' | 'command';
}

/** Your cards whose ninjutsu (or commander ninjutsu) can be activated right now. */
export function ninjutsuReady(state: TableState, snap: Pick<RulesSnapshot, 'overlay' | 'stack' | 'pending' | 'cleanupAgain'> | null, behaviourOf: BehaviourOf, seat: SeatId): NinjutsuReady[] {
  const me = state.players[seat];
  if (!snap || !me || snap.pending || snap.stack.priority !== seat) return [];
  const combat = snap.overlay.combat;
  if (!combat?.attackers.some((a) => !a.blocked && state.cards[a.iid]?.controller === seat)) return [];
  const out: NinjutsuReady[] = [];
  for (const from of ['hand', 'command'] as const) {
    for (const iid of me.zones[from]) {
      const c = state.cards[iid];
      if (!c || c.faceDown) continue;
      const abilities = behaviourOf(c.copyOf ?? c.defId)?.faces[0]?.abilities ?? [];
      abilities.forEach((a, index) => {
        if (a.kind !== 'activated' || a.keyword !== 'ninjutsu' || (a.zone ?? 'hand') !== from) return;
        if (timingProblem({ table: state, overlay: snap.overlay }, { stack: snap.stack, pending: snap.pending, cleanupAgain: snap.cleanupAgain }, behaviourOf, seat, iid, { kind: 'activate', index, face: 0 })) return;
        out.push({ iid, index, from, cost: a.costs.flatMap((x) => (x.kind === 'mana' ? [x.mana] : [])).join('') });
      });
    }
  }
  return out;
}

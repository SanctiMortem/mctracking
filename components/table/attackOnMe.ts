/**
 * "Computer attacks you: Nether Traitor, Bear · 5 damage" (UX-03). An attack used to show only as "Your
 * priority" with whose turn it was; the line above the buttons says it in words while you can still answer it.
 */
import type { TableState } from '@/game';
import { charsFor } from '@/rules/engine/characteristics';
import type { BehaviourOf } from '@/rules/engine/run';

import { cardName, combatOf } from './combatMarks';
import { tw } from './words';

const SEAT = 0;
const NAMES = 3;

/** Attackers aimed at this phone's player (or their planeswalkers) before damage; null: none. */
export function attackOnMe(state: TableState, behaviourOf?: BehaviourOf): { title: string; detail: string; iids: string[] } | null {
  const combat = combatOf(state);
  if (!combat || combat.attackingSeat === SEAT || (state.step !== 'declare_attackers' && state.step !== 'declare_blockers')) return null;
  const mine = combat.attackers.filter((a) => state.cards[a.iid] && (a.defender === SEAT || (a.planeswalker && state.cards[a.planeswalker]?.controller === SEAT)));
  if (!mine.length) return null;
  const chars = behaviourOf ? charsFor({ table: state, overlay: (state.rules as unknown as { overlay: Parameters<typeof charsFor>[0]['overlay'] }).overlay }, behaviourOf) : null;
  const n = mine.reduce((sum, a) => sum + Math.max(0, chars?.(a.iid)?.power ?? 0), 0);
  const names = mine.slice(0, NAMES).map((a) => cardName(state, a.iid)).join(', ');
  const more = mine.length - NAMES;
  // (Several names can run past the line: the damage comes first, so it is never what gets cut.)
  return {
    iids: mine.map((a) => a.iid),
    title: tw('bar.attacked', { name: state.players[combat.attackingSeat]?.name ?? '' }),
    detail: more > 0 ? tw('bar.attackedMore', { names, more, n }) : tw(mine.length > 1 ? 'bar.attackedSeveral' : 'bar.attackedBy', { names, n }),
  };
}

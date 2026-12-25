/**
 * "Computer attacks you: Nether Traitor, Bear · 5 damage" (UX-03). An attack used to show only as "Your
 * priority" with whose turn it was; the bar now says it in words while you can still answer it.
 */
import type { TableState } from '@/game';
import type { BehaviourOf } from '@/rules/engine/run';

import { snapshotOf } from '@/rules/engine/live';

import { cardName, combatOf } from './combatMarks';
import { forecast } from './combatTable';
import { tw } from './words';

const SEAT = 0;
const NAMES = 3;

/** Attackers aimed at this phone's player (or their planeswalkers) before damage; null: none. */
export function attackOnMe(state: TableState, behaviourOf?: BehaviourOf): { title: string; detail: string } | null {
  const combat = combatOf(state);
  if (!combat || combat.attackingSeat === SEAT || (state.step !== 'declare_attackers' && state.step !== 'declare_blockers')) return null;
  const mine = combat.attackers.filter((a) => state.cards[a.iid] && (a.defender === SEAT || (a.planeswalker && state.cards[a.planeswalker]?.controller === SEAT)));
  if (!mine.length) return null;
  // As the engine would deal it now: double strike, prevention, and once blocks are declared what gets past them.
  const overlay = snapshotOf(state)?.overlay;
  const coming = behaviourOf && overlay ? forecast(state, overlay, behaviourOf) : null;
  const walkers = new Set(mine.map((a) => a.planeswalker));
  const n = (coming?.lines ?? []).reduce((sum, l) => sum + (('seat' in l.to ? l.to.seat === SEAT : walkers.has(l.to.iid)) ? l.amount : 0), 0);
  const names = mine.slice(0, NAMES).map((a) => cardName(state, a.iid)).join(', ');
  const more = mine.length - NAMES;
  const kills = coming?.lethal.has(SEAT) ? ` · ${tw('sp.lethal')}` : '';
  return {
    title: tw('bar.attacked', { name: state.players[combat.attackingSeat]?.name ?? '' }),
    detail: (more > 0 ? tw('bar.attackedMore', { names, more, n }) : tw('bar.attackedBy', { names, n })) + kills,
  };
}

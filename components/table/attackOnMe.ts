/**
 * "Computer attacks you: Nether Traitor, Bear · 5 damage" (UX-03). An attack used to show only as "Your
 * priority" with whose turn it was; the line above the buttons says it in words while you can still answer it.
 */
import { attackedSeat } from '@/rules/engine/battles';
import type { TableState } from '@/game';
import type { BehaviourOf } from '@/rules/engine/run';

import { charsFor } from '@/rules/engine/characteristics';
import { snapshotOf } from '@/rules/engine/live';

import { cardName, combatOf } from './combatMarks';
import { forecast } from './combatTable';
import { tw } from './words';

const SEAT = 0;
const NAMES = 3;

/** Attackers aimed at this phone's player (or their planeswalkers) before damage; null: none. */
export function attackOnMe(state: TableState, behaviourOf?: BehaviourOf): { title: string; detail: string; /** The attackers named, each a card to open. */ named: { iid: string; name: string }[]; /** How much gets to you, and whether it kills you. */ amount: string; /** Nothing reaches you or your planeswalkers. */ none: boolean; /** " and 2 more", past the names. */ more: string } | null {
  const combat = combatOf(state);
  if (!combat || combat.attackingSeat === SEAT || (state.step !== 'declare_attackers' && state.step !== 'declare_blockers')) return null;
  const mine = combat.attackers.filter((a) => state.cards[a.iid] && (a.defender === SEAT || (a.planeswalker && !a.lost && attackedSeat(state, a.planeswalker) === SEAT)));
  if (!mine.length) return null;
  // As the engine would deal it now: double strike, prevention, and once blocks are declared what gets past them.
  const overlay = snapshotOf(state)?.overlay;
  const coming = behaviourOf && overlay ? forecast(state, overlay, behaviourOf) : null;
  const walkers = new Set(mine.map((a) => a.planeswalker));
  const chars = behaviourOf && overlay ? charsFor({ table: state, overlay }, behaviourOf) : null;
  // Infect deals its damage to a player as poison counters (702.90b): counted there, not as damage.
  // (It can't always be worked out: then the power of the unblocked ones, never "0 damage".)
  const n = !coming ? mine.reduce((sum, a) => sum + (a.blocked ? 0 : Math.max(0, chars?.(a.iid)?.power ?? 0)), 0) : coming.lines.reduce((sum, l) => sum + (('seat' in l.to ? l.to.seat === SEAT && !chars?.(l.source)?.keywords.includes('infect') : walkers.has(l.to.iid)) ? l.amount : 0), 0);
  const poison = Math.max(0, (coming?.after[SEAT]?.poison ?? 0) - (state.players[SEAT]?.poison ?? 0));
  const amount = [n || !poison ? tw('sq.damage', { n }) : '', poison ? tw('sq.poison', { n: poison }) : ''].filter(Boolean).join(', ');
  const named = mine.slice(0, NAMES).map((a) => ({ iid: a.iid, name: cardName(state, a.iid) }));
  const more = mine.length - NAMES;
  const kills = coming?.lethal.has(SEAT) ? ` · ${tw('sp.lethal')}` : '';
  const names = named.map((x) => x.name).join(', ');
  const rest = more > 0 ? ` ${tw('sq.andMore', { more })}` : '';
  return {
    title: tw('bar.attacked', { name: state.players[combat.attackingSeat]?.name ?? '' }),
    // (Several names can run past the line: the damage comes first, so it is never what gets cut.)
    detail: mine.length > 1 ? `${amount}${kills} · ${names}${rest}` : `${names} · ${amount}${kills}`,
    named, amount: amount + kills, none: !n && !poison, more: rest,
  };
}

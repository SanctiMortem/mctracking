/**
 * "You choose which creatures attack / block this turn and how those creatures block" (Master
 * Warcraft, Odric): for a while, one player makes the attack or block declarations for everyone.
 * The declarations themselves stay under the rules (508.1, 509.1): the chooser can't make a tapped
 * creature attack, and requirements such as goad still apply.
 *
 * Kept on the rules overlay as a player effect whose rule is `choose_combat`; the newest one wins
 * (two such effects: the last to resolve chooses).
 */
import type { SeatId } from '@/game/types';
import type { RulesOverlay } from '../state/overlay';

export function combatChooser(overlay: RulesOverlay, what: 'attackers' | 'blockers'): SeatId | undefined {
  let best: { seq: number; seat: SeatId } | undefined;
  for (const e of overlay.playerEffects ?? []) {
    if (e.rule?.kind !== 'choose_combat' || !e.rule[what]) continue;
    if (!best || e.seq > best.seq) best = { seq: e.seq, seat: e.seat };
  }
  return best?.seat;
}

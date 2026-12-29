/** The turn's steps in the app's language, and where "Next step" goes from each (untap and cleanup are never stopped in). */
import { STEPS, type Step, type TableState } from '@/game';

import { needsSecondDamageStep } from '@/rules/engine/combat';
import type { RulesOverlay } from '@/rules/state/overlay';

import { tw } from './words';

export const stepName = (step: Step) => tw(`step.${step}`);

/** The step Next step moves to; null: the turn ends. */
export function stepAfter(step: Step, now?: { table: TableState; overlay: RulesOverlay }): Step | null {
  // (After the first-strike damage comes the ordinary one, in the same step of the turn: 510.4.)
  if (step === 'combat_damage' && now && needsSecondDamageStep(now)) return step;
  return STEPS.slice(STEPS.indexOf(step) + 1).find((s) => s !== 'cleanup' && s !== 'untap') ?? null;
}

/** The last damage of the combat on the table is dealt: its creatures may still be attacking, but nothing more is coming (510.3, 511.1). */
export function damageDone(now: { table: TableState; overlay: RulesOverlay }): boolean {
  return (now.overlay.combat?.damageSteps ?? 0) > 0 && !needsSecondDamageStep(now);
}

/** The few words under "Next step": "to combat", "deal damage", "end the turn". `mine`: attacked, before blocks, what the pass brings this phone. */
export function nextStepSub(step: Step | null | undefined, now?: { table: TableState; overlay: RulesOverlay }, mine?: 'yours' | 'none' | 'other'): string | undefined {
  if (!step) return undefined;
  if (mine === 'yours' || mine === 'none') return tw(mine === 'yours' ? 'nextSub.yourBlocks' : 'nextSub.noBlocks');
  const to = stepAfter(step, now);
  return tw(`nextSub.${to ?? 'turn'}`);
}

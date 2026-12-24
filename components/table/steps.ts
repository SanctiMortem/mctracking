/** The turn's steps in the app's language, and where "Next step" goes from each (untap and cleanup are never stopped in). */
import { STEPS, type Step } from '@/game';

import { tw } from './words';

export const stepName = (step: Step) => tw(`step.${step}`);

/** The step Next step moves to; null: the turn ends. */
export function stepAfter(step: Step): Step | null {
  return STEPS.slice(STEPS.indexOf(step) + 1).find((s) => s !== 'cleanup' && s !== 'untap') ?? null;
}

/** The few words under "Next step": "to combat", "deal damage", "end the turn". */
export function nextStepSub(step: Step | null | undefined): string | undefined {
  if (!step) return undefined;
  const to = stepAfter(step);
  return tw(`nextSub.${to ?? 'turn'}`);
}

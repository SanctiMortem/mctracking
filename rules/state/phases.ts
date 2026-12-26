/**
 * The additional phases still to come this turn (500.8), as one list, the next one first. An effect puts what it makes
 * right after the phase going on, so before what earlier effects made after that same phase: at the front. A phase that is
 * skipped (614.10) is the first of its kind in the list, and the turn goes on with what follows it. When the list is
 * empty the turn goes on where it had got to (`afterExtras`).
 *
 * `extraCombats`, `extraCombatFrom` and `extraCombatOnly` say the same for the screens (how many combats, whose, who may
 * attack in them) and are always worked out from the list, never counted apart.
 */
import type { CombatOnly, RulesOverlay } from './overlay';

export interface ExtraPhase {
  phase: 'combat' | 'main';
  /** Only these can attack in that combat phase (508.1c). */
  only?: CombatOnly;
  /** The card that made it, by name. */
  source?: string;
}

/** What is still to come, next first (a game saved before the list existed only counted the combats). */
export function phasesToCome(o: RulesOverlay | undefined): ExtraPhase[] {
  if (!o) return [];
  if (o.extraPhases) return o.extraPhases;
  const paired = (o as { extraCombatsAfterMain?: number }).extraCombatsAfterMain ?? 0;
  if (!o.extraCombats && !paired) return [];
  return [
    ...Array.from({ length: o.extraCombats ?? 0 }, (_, k): ExtraPhase => { const only = o.extraCombatOnly?.[k]; return { phase: 'combat', ...(only ? { only } : {}), ...(o.extraCombatFrom?.[k] ? { source: o.extraCombatFrom[k] } : {}) }; }),
    ...Array.from({ length: paired }, (): ExtraPhase[] => [{ phase: 'combat' }, { phase: 'main' }]).flat(),
  ];
}

export function withPhases(o: RulesOverlay, list: ExtraPhase[]): RulesOverlay {
  const combats = list.filter((p) => p.phase === 'combat');
  const from = combats.flatMap((p) => (p.source ? [p.source] : [])), only = combats.map((p) => p.only ?? null);
  return {
    ...o, extraPhases: list, extraCombats: combats.length,
    ...(from.length || o.extraCombatFrom ? { extraCombatFrom: from } : {}),
    ...(only.some(Boolean) || o.extraCombatOnly ? { extraCombatOnly: only } : {}),
  };
}

/** By hand: one additional combat fewer, with the main phase that came with it. */
export function withoutCombat(list: ExtraPhase[]): ExtraPhase[] {
  const k = list.findIndex((p) => p.phase === 'combat');
  return k < 0 ? list : [...list.slice(0, k), ...list.slice(list[k + 1]?.phase === 'main' ? k + 2 : k + 1)];
}

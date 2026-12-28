/**
 * The damage moment on the combat lane (docs/design/combat step 6c), the part every option shares: what the last
 * combat was, read from what the engine keeps of it, so the lane can stay for a moment after the damage instead of
 * closing with it. Since the one-button "Deal combat damage" question went, blocks and damage arrive together
 * whenever nobody could respond: without this the attacker never sees who blocked what.
 *
 * Pure. Nothing here decides the rules or the look: the fights are `lastCombat.fought` (every attacker as it stood
 * when it was first about to deal damage, with its blockers, dead or alive since), the amounts are `lastCombat.dealt`.
 */
import type { TableState } from '@/game';
import type { CombatState, DealtLine, RulesOverlay } from '@/rules/state/overlay';

/** One combat damage step as it was dealt. */
export interface Beat { step: number; firstStrike: boolean; lines: DealtLine[] }

export interface LastFight {
  /** This very combat: a new one has another key. */
  key: string;
  /** The combat as the lane draws one: the attackers as they fought, each with its blockers. */
  combat: CombatState;
  /** The damage steps, in order: the first-strike one (if any), then the regular one. */
  beats: Beat[];
  /** What each attacker dealt to whom it attacked (a player, a planeswalker): the number that stood under it, or in its group's total, when blocks were declared. */
  through: Record<string, number>;
}

/** The combat that has just ended with damage dealt; null: none, or nothing was dealt in it. */
export function readLastFight(state: TableState, overlay: RulesOverlay | undefined): LastFight | null {
  const last = overlay?.lastCombat;
  if (!last?.dealt?.length) return null;
  const fought = last.fought ?? last.attackers;
  if (!fought.length) return null;
  // The blockers as they stood: from the attackers' own lists (what is left of `blockers` lacks the dead).
  const blockers: Record<string, string[]> = {};
  for (const a of fought) for (const b of a.blockedBy) blockers[b] = [...(blockers[b] ?? []), a.iid];
  const steps = [...new Set(last.dealt.map((l) => l.step))].sort((x, y) => x - y);
  const beats = steps.map((step) => { const lines = last.dealt!.filter((l) => l.step === step); return { step, firstStrike: lines.some((l) => l.firstStrike), lines }; });
  const through: Record<string, number> = Object.fromEntries(fought.map((a) => [a.iid, 0]));
  for (const l of last.dealt) if (l.source in through && (l.kind === 'unblocked' || l.kind === 'trample')) through[l.source] += l.amount;
  const sum = last.dealt.reduce((n, l) => n + l.amount, 0);
  return {
    key: `${state.turn}|${last.attackingSeat}|${fought.map((a) => a.iid).join()}|${last.dealt.length}|${sum}`,
    combat: { ...last, attackers: fought, blockers }, beats, through,
  };
}

/** The moment's parts, in order. `blocks`: only when this phone had not seen the blocks before the damage came. */
export type BeatPhase = 'blocks' | 'first' | 'rest';

export function beatPhases(fight: LastFight, seen: { blocks: boolean; first: boolean }): BeatPhase[] {
  const first = fight.beats.some((b) => b.firstStrike) && fight.beats.length > 1;
  return [...(seen.blocks ? [] : ['blocks' as const]), ...(first && !seen.first ? ['first' as const] : []), 'rest'];
}

/** How long each part holds, in ms. The option Gabo picks sets its own; these are the plain hold of the shared part. */
export const BEAT_MS: Record<BeatPhase, number> = { blocks: 600, first: 400, rest: 600 };

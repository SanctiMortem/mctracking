/**
 * R-D6 + Gabo's choice (PRIVACY_REQUIREMENTS §5): when an account is deleted, recaps of pod
 * matches stay with the pod, but that person's quotes are removed and their name shows as
 * "Former player". Pure, so the account-deletion route and the test share it.
 *
 * What counts as "their quote":
 *  - an annotation's evidence quote when the annotated life change was caused by their seat
 *    (the cause is usually the speaker: "I attack Alex for 5");
 *  - the evidence line of a speaker entry the analysis mapped to them.
 * Their name in the headline, narrative, key moments, rules debates, speaker list and roast is
 * replaced with "Former player". Re-running on an already scrubbed recap changes nothing.
 */
import type { NarrationRulesDebate, NarrationSpeaker } from '@/db/schema';

export const FORMER_PLAYER = 'Former player';

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Replace the whole name (not inside another word), any case. */
export function replaceName(text: string, name: string): string {
  const trimmed = name.trim();
  if (!trimmed || trimmed === FORMER_PLAYER) return text;
  const re = new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRegExp(trimmed)}(?=$|[^\\p{L}\\p{N}])`, 'giu');
  return text.replace(re, (_m, before: string) => `${before}${FORMER_PLAYER}`);
}

export interface NarrationText {
  headline: string;
  narrative: string;
  keyMoments: string[];
  rulesDebates: NarrationRulesDebate[];
  speakers: NarrationSpeaker[];
}

export function scrubNarration(n: NarrationText, name: string): NarrationText {
  const r = (s: string) => replaceName(s, name);
  const isThem = (p: string | null) => !!p && p.trim().toLowerCase() === name.trim().toLowerCase();
  return {
    headline: r(n.headline),
    narrative: r(n.narrative),
    keyMoments: n.keyMoments.map(r),
    rulesDebates: n.rulesDebates.map((d) => ({ question: r(d.question), outcome: r(d.outcome) })),
    speakers: n.speakers.map((s) =>
      isThem(s.player) ? { ...s, player: FORMER_PLAYER, evidence: '' } : { ...s, evidence: r(s.evidence) },
    ),
  };
}

export function narrationChanged(a: NarrationText, b: NarrationText): boolean {
  return JSON.stringify(a) !== JSON.stringify(b);
}

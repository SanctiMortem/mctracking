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
import type { NarrationRulesDebate, NarrationSpeaker, RulesRuling } from '@/db/schema';
import { mapDebateText } from '@/services/rulesCheck/types';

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
    rulesDebates: n.rulesDebates.map((d) => mapDebateText(d, r)),
    speakers: n.speakers.map((s) =>
      isThem(s.player) ? { ...s, player: FORMER_PLAYER, evidence: '' } : { ...s, evidence: r(s.evidence) },
    ),
  };
}

export function narrationChanged(a: NarrationText, b: NarrationText): boolean {
  return JSON.stringify(a) !== JSON.stringify(b);
}

/**
 * R-D6 for "what happened" (narration_plays) and the fixes (narration_corrections): a player who
 * deleted their account shows as "Former player" in the lines, and the quotes in their voice go.
 * `voices` = speaker labels that were theirs. Pure; returns the same array when nothing changed.
 */
export function scrubPlays(plays: unknown[], name: string, voices: Set<string>): unknown[] {
  const lower = name.trim().toLowerCase();
  const swap = (v: unknown) => (typeof v === 'string' && v.trim().toLowerCase() === lower ? FORMER_PLAYER : v);
  let changed = false;
  const out = plays.map((p) => {
    if (!p || typeof p !== 'object') return p;
    const play = p as Record<string, unknown>;
    const next: Record<string, unknown> = {
      ...play,
      actor: swap(play.actor),
      result_owner: swap(play.result_owner),
      target_players: Array.isArray(play.target_players) ? play.target_players.map(swap) : play.target_players,
      candidates: Array.isArray(play.candidates) ? play.candidates.map(swap) : play.candidates,
      holders: Array.isArray(play.holders) ? play.holders.map(swap) : play.holders,
      ...(play.quote && (voices.has(String(play.speaker)) || swap(play.actor) === FORMER_PLAYER) ? { quote: null } : {}),
    };
    if (JSON.stringify(next) !== JSON.stringify(play)) changed = true;
    return next;
  });
  return changed ? out : plays;
}

/** A fix's patch with the name swapped (actor, result_owner, player, source_player, target_players). */
export function scrubPatch(patch: Record<string, unknown>, name: string): Record<string, unknown> {
  const lower = name.trim().toLowerCase();
  const swap = (v: unknown) => (typeof v === 'string' && v.trim().toLowerCase() === lower ? FORMER_PLAYER : v);
  const out: Record<string, unknown> = { ...patch };
  for (const k of ['actor', 'result_owner', 'player', 'source_player']) if (k in out) out[k] = swap(out[k]);
  // Words a player or the rewrite wrote: a recap part, or a card described by hand.
  for (const k of ['text', 'card', 'target_card', 'source_card', 'question', 'argued', 'outcome']) if (typeof out[k] === 'string') out[k] = replaceName(out[k] as string, name);
  if (out.ruling) out.ruling = mapDebateText({ question: '', outcome: '', ruling: out.ruling as RulesRuling }, (s) => replaceName(s, name)).ruling;
  if (Array.isArray(out.target_players)) out.target_players = out.target_players.map(swap);
  return out;
}

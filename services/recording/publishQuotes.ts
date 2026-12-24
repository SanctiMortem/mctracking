/**
 * R-A6 (PRIVACY_REQUIREMENTS §3.7, R2): a published recap keeps quotes only of account players who
 * approved it. Guests, unmapped speakers and players who did not approve lose their quotes before
 * the recap goes to the pod; their game facts stay (who did what), only their words go.
 *
 * Where quotes live (the analysis prompt keeps them there): the evidence quote of each annotated
 * life change, and the evidence line of each speaker. The narrative, key moments and rules debates
 * are written without quotation (prompt rule); as a safety net, a quoted span of four or more words
 * in them is replaced by "[…]" at publish. Pure, so it is unit tested; narration.ts applies it.
 */
import type { NarrationRulesDebate, NarrationSpeaker } from '@/db/schema';
import { mapDebateText } from '@/services/rulesCheck/types';

export interface PublishInput {
  /** Participation ids of account players who approved. */
  approvedParticipationIds: Set<string>;
  /** Their player names, as the analysis wrote them in `speakers[].player`. */
  approvedNames: Set<string>;
  annotations: { id: string; sourceParticipationId: string | null; evidenceQuote: string | null }[];
  headline: string;
  narrative: string;
  keyMoments: string[];
  rulesDebates: NarrationRulesDebate[];
  speakers: NarrationSpeaker[];
}

export interface PublishOutput {
  /** Annotations whose quote must be removed. */
  clearQuoteIds: string[];
  headline: string;
  narrative: string;
  keyMoments: string[];
  rulesDebates: NarrationRulesDebate[];
  speakers: NarrationSpeaker[];
}

const norm = (s: string) => s.trim().toLowerCase();

/** "…he said "I attack you with everything" and…" → "…he said […] and…". Short spans stay (card names, words). */
export function dropLongQuotes(text: string): string {
  return text.replace(/(["“«])([^"”»]+)(["”»])/g, (m, _o, inner: string) =>
    inner.trim().split(/\s+/).length >= 4 ? '[…]' : m,
  );
}

export function quotesForPublish(i: PublishInput): PublishOutput {
  const names = new Set([...i.approvedNames].map(norm));
  return {
    clearQuoteIds: i.annotations
      .filter((a) => a.evidenceQuote && !(a.sourceParticipationId && i.approvedParticipationIds.has(a.sourceParticipationId)))
      .map((a) => a.id),
    headline: dropLongQuotes(i.headline),
    narrative: dropLongQuotes(i.narrative),
    keyMoments: i.keyMoments.map(dropLongQuotes),
    rulesDebates: i.rulesDebates.map((d) => mapDebateText(d, dropLongQuotes)),
    speakers: i.speakers.map((s) => (s.player && names.has(norm(s.player)) ? s : { ...s, evidence: '' })),
  };
}

/**
 * The same rule for the "what happened" lines (narration_plays): a quote stays only when its voice
 * belongs to an account player who approved. The voice is the speaker label, as the analysis mapped
 * it with the players' fixes on top (`speakerMap`). Facts stay. Returns the plays to store and how many
 * quotes went.
 */
export function playQuotesForPublish(
  plays: unknown[],
  speakerMap: Map<string, string | null>,
  approvedNames: Set<string>,
): { plays: unknown[]; cleared: number } {
  const names = new Set([...approvedNames].map(norm));
  let cleared = 0;
  const out = plays.map((p) => {
    const play = p as { speaker?: unknown; quote?: unknown } | null;
    if (!play || typeof play !== 'object' || !play.quote) return p;
    const who = typeof play.speaker === 'string' ? speakerMap.get(play.speaker) : null;
    if (who && names.has(norm(who))) return p;
    cleared++;
    return { ...play, quote: null };
  });
  return { plays: out, cleared };
}

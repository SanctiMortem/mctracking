/**
 * R-D9 / R-D10 (PRIVACY_REQUIREMENTS §3.4, R2): deletion on request, for support.
 *
 *  - `deletePersonLines`: anyone (with or without an account) asks About Agency to delete what they
 *    said in one match. Removes their utterances from the transcript (while it still exists), their
 *    evidence quotes and speaker evidence from the recap. Game facts stay (the roast never quotes, R-A7).
 *  - `deleteMatchRecording`: a child under 16 was recorded. Deletes that match's whole transcript,
 *    recap, annotations, flags, approvals, roast, reports and recording rows. The match log itself
 *    (life totals, winner) is game data, not the recording, and stays.
 *
 * Run by support with scripts/support/recording-deletion.ts (procedure in docs/SUPPORT_DELETION.md),
 * never from the app: there is no route, so no new way in. Every step is a single statement or a
 * re-runnable sequence (Neon HTTP has no transactions); running it twice changes nothing more.
 * Logs ids and counts only, never text (R-S3).
 */
import { and, eq, inArray } from 'drizzle-orm';

import {
  matchEventAnnotations,
  matchNarrations,
  matchRecordings,
  matchRoasts,
  matchTranscripts,
  narrationApprovals,
  narrationFlags,
  participations,
  players,
  recapReports,
  recordingSegments,
  type NarrationSpeaker,
  type TranscriptUtterance,
} from '@/db/schema';
import { db } from '@/services/db';
import { deletePlaysForMatch, rawPlays, setRawPlays } from '@/services/recording/playsStore';

/** Pure: the transcript without the given speakers' lines. */
export function withoutSpeakers(utterances: TranscriptUtterance[], labels: Set<string>): TranscriptUtterance[] {
  return utterances.filter((u) => !labels.has(u.speaker));
}

/** Pure: speaker labels that belong to the person (given labels, plus labels mapped to their name). */
export function labelsOf(speakers: NarrationSpeaker[], who: { labels: string[]; playerName: string | null }): Set<string> {
  const out = new Set(who.labels);
  const name = who.playerName?.trim().toLowerCase();
  if (name) for (const s of speakers) if (s.player?.trim().toLowerCase() === name) out.add(s.label);
  return out;
}

export interface PersonRequest {
  matchId: string;
  /** Their seat in the match, if they played with a player entry (account or guest player). */
  participationId?: string;
  /** Diarized speaker labels ("r1a2b3c4:0"), when support identified them from the transcript or recap. */
  speakerLabels?: string[];
}

export interface PersonResult {
  utterancesRemoved: number;
  quotesRemoved: number;
  speakerEntriesCleared: number;
}

export async function deletePersonLines(req: PersonRequest): Promise<PersonResult> {
  let playerName: string | null = null;
  if (req.participationId) {
    const [seat] = await db
      .select({ name: players.name })
      .from(participations)
      .innerJoin(players, eq(participations.playerId, players.id))
      .where(and(eq(participations.id, req.participationId), eq(participations.matchId, req.matchId)))
      .limit(1);
    if (!seat) throw new Error('That participation is not in that match');
    playerName = seat.name;
  }
  const [narration] = await db.select().from(matchNarrations).where(eq(matchNarrations.matchId, req.matchId)).limit(1);
  const labels = labelsOf(narration?.speakers ?? [], { labels: req.speakerLabels ?? [], playerName });
  if (labels.size === 0 && !req.participationId) throw new Error('Give a participation id or speaker labels');

  // 1. Transcript (only while the review is open; afterwards it is already gone).
  let utterancesRemoved = 0;
  if (labels.size > 0) {
    const rows = await db.select().from(matchTranscripts).where(eq(matchTranscripts.matchId, req.matchId));
    for (const row of rows) {
      const kept = withoutSpeakers(row.utterances, labels);
      if (kept.length === row.utterances.length) continue;
      utterancesRemoved += row.utterances.length - kept.length;
      await db.update(matchTranscripts).set({ utterances: kept }).where(eq(matchTranscripts.id, row.id));
    }
  }

  // 2. Evidence quotes of life changes their seat caused.
  let quotesRemoved = 0;
  if (req.participationId) {
    const hit = await db
      .update(matchEventAnnotations)
      .set({ evidenceQuote: null })
      .where(and(eq(matchEventAnnotations.matchId, req.matchId), eq(matchEventAnnotations.sourceParticipationId, req.participationId)))
      .returning({ id: matchEventAnnotations.id });
    quotesRemoved = hit.length;
  }

  // 2b. Quotes of the "what happened" lines in their voice.
  if (labels.size > 0) {
    const raw = await rawPlays(req.matchId);
    let hit = 0;
    const kept = raw.map((p) => {
      const play = p as { speaker?: unknown; quote?: unknown } | null;
      if (!play || typeof play !== 'object' || !play.quote || !labels.has(String(play.speaker))) return p;
      hit++;
      return { ...play, quote: null };
    });
    if (hit > 0) {
      quotesRemoved += hit;
      await setRawPlays(req.matchId, kept);
    }
  }

  // 3. Speaker evidence lines.
  let speakerEntriesCleared = 0;
  if (narration && labels.size > 0) {
    const speakers = narration.speakers.map((s) => {
      if (!labels.has(s.label) || s.evidence === '') return s;
      speakerEntriesCleared++;
      return { ...s, evidence: '' };
    });
    if (speakerEntriesCleared > 0) {
      await db.update(matchNarrations).set({ speakers }).where(eq(matchNarrations.id, narration.id));
    }
  }
  console.warn('[support] person lines deleted', req.matchId, { utterancesRemoved, quotesRemoved, speakerEntriesCleared });
  return { utterancesRemoved, quotesRemoved, speakerEntriesCleared };
}

/** R-D10: everything recorded about one match, children before parents. Re-runnable. */
export async function deleteMatchRecording(matchId: string): Promise<void> {
  const recs = await db.select({ id: matchRecordings.id }).from(matchRecordings).where(eq(matchRecordings.matchId, matchId));
  const ids = recs.map((r) => r.id);
  await db.delete(matchTranscripts).where(eq(matchTranscripts.matchId, matchId));
  if (ids.length > 0) await db.delete(recordingSegments).where(inArray(recordingSegments.recordingId, ids));
  await db.delete(matchRecordings).where(eq(matchRecordings.matchId, matchId));
  await db.delete(matchEventAnnotations).where(eq(matchEventAnnotations.matchId, matchId));
  await deletePlaysForMatch(matchId);
  await db.delete(narrationFlags).where(eq(narrationFlags.matchId, matchId));
  await db.delete(narrationApprovals).where(eq(narrationApprovals.matchId, matchId));
  await db.delete(matchRoasts).where(eq(matchRoasts.matchId, matchId));
  await db.delete(recapReports).where(eq(recapReports.matchId, matchId));
  await db.delete(matchNarrations).where(eq(matchNarrations.matchId, matchId));
  console.warn('[support] match recording and recap deleted', matchId);
}

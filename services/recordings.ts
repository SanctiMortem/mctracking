/**
 * M2 — server side of match recording: recording rows, segment times, the TEMPORARY transcript, the
 * input the recording phone needs for the analysis, and saving the recap the phone wrote.
 *
 * What this server may hold (ADR-009, docs/planning/07_ARCHITECTURE.md):
 *  - recording metadata: who, when consent was tapped, status, segment start/end times;
 *  - the transcript TEXT, only until the review is finished (D1), at most 10 days after the match;
 *  - the recap, annotations with their short evidence quotes, flags, approvals, roast (kept, D2).
 * What it never receives: audio, API keys. No route here accepts anything but JSON.
 *
 * Who may do what:
 *  - start a recording: a player seated in the match, or its creator (the same people who review);
 *  - write segments / transcripts / the recap: only the player who owns that recording;
 *  - read the transcript: only players who recorded this match (they run the analysis);
 *  - read recording status: anyone who can view the match ("Recap in progress").
 *
 * Logging: ids and status codes only. Never transcript text, quotes or keys (R-S3).
 * Neon HTTP has no transactions: every write is one statement or a re-runnable sequence.
 */
import { and, eq, gt, inArray, lt, ne, sql } from 'drizzle-orm';

import {
  type NarrationRulesDebate,
  type NarrationSpeaker,
  type TranscriptUtterance,
  matchEventAnnotations,
  matchEvents,
  matchNarrations,
  matchRecordings,
  matchRoasts,
  matchTranscripts,
  matches,
  narrationApprovals,
  narrationFlags,
  participations,
  players,
  recordingSegments,
} from '@/db/schema';
import { db } from '@/services/db';
import { canViewMatch } from '@/services/matches';
import { MAX_PLAYS } from '@/services/recording/plays';
import { savePlays } from '@/services/recording/playsStore';
import { mergeUtterances, transcriptDeleteAfter } from '@/services/recording/transcriptRules';
import { sanitizeRuling } from '@/services/rulesCheck/types';

export const RECORDING_STATUSES = ['recording', 'handed_off', 'transcribing', 'analyzing', 'draft', 'failed', 'cancelled'] as const;
export type RecordingStatus = (typeof RECORDING_STATUSES)[number];

type Match = typeof matches.$inferSelect;

export type Denied = { notFound: true } | { forbidden: true } | { invalid: string };

async function loadMatch(userId: string, matchId: string): Promise<{ match: Match; seated: boolean } | null> {
  const [match] = await db.select().from(matches).where(eq(matches.id, matchId)).limit(1);
  if (!match || !(await canViewMatch(userId, match, matchId))) return null;
  const seat = await db
    .select({ id: participations.id })
    .from(participations)
    .innerJoin(players, eq(participations.playerId, players.id))
    .where(and(eq(participations.matchId, matchId), eq(players.accountUserId, userId)))
    .limit(1);
  return { match, seated: match.createdBy === userId || seat.length > 0 };
}

async function ownRecording(userId: string, matchId: string, recordingId: string) {
  const [rec] = await db
    .select()
    .from(matchRecordings)
    .where(and(eq(matchRecordings.id, recordingId), eq(matchRecordings.matchId, matchId)))
    .limit(1);
  return rec && rec.userId === userId ? rec : null;
}

// ─── Recordings ──────────────────────────────────────────────────────────────

export async function createRecording(
  userId: string,
  matchId: string,
  consentedAt: Date,
): Promise<{ data: { id: string } } | Denied> {
  const access = await loadMatch(userId, matchId);
  if (!access) return { notFound: true };
  if (!access.seated) return { forbidden: true };
  if (access.match.status !== 'in_progress') return { invalid: 'match is not in progress' };
  const [row] = await db
    .insert(matchRecordings)
    .values({ matchId, userId, consentedAt, status: 'recording' })
    .returning({ id: matchRecordings.id });
  // REC-006: only one phone records a match. Any other recording still running for it has been
  // handed off: that phone sees the status on its next check, stops, and keeps its files for upload.
  await db
    .update(matchRecordings)
    .set({ status: 'handed_off', updatedAt: new Date() })
    .where(and(eq(matchRecordings.matchId, matchId), eq(matchRecordings.status, 'recording'), ne(matchRecordings.id, row.id)));
  return { data: { id: row.id } };
}

export type SegmentInput = { index: number; started_at: string; ended_at: string | null };

export async function updateRecording(
  userId: string,
  matchId: string,
  recordingId: string,
  input: { status?: RecordingStatus; segments?: SegmentInput[] },
): Promise<{ data: { id: string; status: string } } | Denied> {
  const rec = await ownRecording(userId, matchId, recordingId);
  if (!rec) return { notFound: true };

  for (const s of input.segments ?? []) {
    const startedAt = new Date(s.started_at);
    const endedAt = s.ended_at ? new Date(s.ended_at) : null;
    if (!Number.isInteger(s.index) || s.index < 0 || Number.isNaN(startedAt.getTime())) {
      return { invalid: 'bad segment' };
    }
    await db
      .insert(recordingSegments)
      .values({ recordingId, segmentIndex: s.index, startedAt, endedAt })
      .onConflictDoUpdate({
        target: [recordingSegments.recordingId, recordingSegments.segmentIndex],
        set: { startedAt, endedAt },
      });
  }

  const status = input.status ?? rec.status;
  if (input.status) {
    await db
      .update(matchRecordings)
      .set({ status, updatedAt: new Date() })
      .where(eq(matchRecordings.id, recordingId));
  }
  if (status === 'cancelled') {
    // "Stop and delete" / abandoned match: nothing of it may stay.
    await db.delete(matchTranscripts).where(eq(matchTranscripts.recordingId, recordingId));
  }
  return { data: { id: recordingId, status } };
}

export type RecordingSummary = { id: string; status: string; mine: boolean; created_at: string };

export async function listRecordings(userId: string, matchId: string): Promise<{ data: RecordingSummary[] } | Denied> {
  const access = await loadMatch(userId, matchId);
  if (!access) return { notFound: true };
  const rows = await db.select().from(matchRecordings).where(eq(matchRecordings.matchId, matchId));
  return {
    data: rows.map((r) => ({
      id: r.id,
      status: r.status,
      mine: r.userId === userId,
      created_at: r.createdAt.toISOString(),
    })),
  };
}

// ─── Transcripts (temporary) ─────────────────────────────────────────────────

/** Deletes every transcript past its hard cap. Cheap; called on reads and by the daily cron. */
export async function purgeExpiredTranscripts(now = new Date()): Promise<void> {
  await db.delete(matchTranscripts).where(lt(matchTranscripts.deleteAfter, now));
}

/** The review is over (published, or the 10-day cap): the transcript goes. */
export async function deleteMatchTranscripts(matchId: string): Promise<void> {
  await db.delete(matchTranscripts).where(eq(matchTranscripts.matchId, matchId));
}

/** The recording's text is still on the server. False too on a server from before migration 0020. */
export async function hasMatchTranscript(matchId: string): Promise<boolean> {
  try {
    const rows = await db
      .select({ id: matchTranscripts.id })
      .from(matchTranscripts)
      .where(eq(matchTranscripts.matchId, matchId))
      .limit(1);
    return rows.length > 0;
  } catch {
    return false;
  }
}

export async function saveTranscript(
  userId: string,
  matchId: string,
  recordingId: string,
  segmentIndex: number,
  utterances: TranscriptUtterance[],
): Promise<{ data: { stored: true } } | Denied> {
  const rec = await ownRecording(userId, matchId, recordingId);
  if (!rec) return { notFound: true };
  if (rec.status === 'cancelled') return { invalid: 'recording was cancelled' };
  const [match] = await db.select({ endedAt: matches.endedAt }).from(matches).where(eq(matches.id, matchId)).limit(1);
  // Once the recap is published the review is over: a late segment is not stored.
  const [narration] = await db
    .select({ status: matchNarrations.status })
    .from(matchNarrations)
    .where(eq(matchNarrations.matchId, matchId))
    .limit(1);
  if (narration?.status === 'published') return { invalid: 'the recap is already published' };

  const deleteAfter = transcriptDeleteAfter(match?.endedAt ?? null, new Date());
  await db
    .insert(matchTranscripts)
    .values({ matchId, recordingId, segmentIndex, utterances, deleteAfter })
    .onConflictDoUpdate({
      target: [matchTranscripts.recordingId, matchTranscripts.segmentIndex],
      set: { utterances, deleteAfter },
    });
  return { data: { stored: true } };
}

export async function getMatchTranscript(
  userId: string,
  matchId: string,
): Promise<{ data: { utterances: TranscriptUtterance[]; segments: number } } | Denied> {
  const access = await loadMatch(userId, matchId);
  if (!access) return { notFound: true };
  const mine = await db
    .select({ id: matchRecordings.id })
    .from(matchRecordings)
    .where(and(eq(matchRecordings.matchId, matchId), eq(matchRecordings.userId, userId)))
    .limit(1);
  if (mine.length === 0) return { forbidden: true };

  await purgeExpiredTranscripts();
  const rows = await db
    .select({ utterances: matchTranscripts.utterances })
    .from(matchTranscripts)
    .where(eq(matchTranscripts.matchId, matchId));
  return { data: { utterances: mergeUtterances(rows), segments: rows.length } };
}

/** The transcript for the server's own check of a fix (services/recording/grounding.ts). Never returned whole. */
export async function transcriptForCheck(matchId: string): Promise<TranscriptUtterance[]> {
  try {
    const rows = await db
      .select({ utterances: matchTranscripts.utterances })
      .from(matchTranscripts)
      .where(and(eq(matchTranscripts.matchId, matchId), gt(matchTranscripts.deleteAfter, new Date())));
    return mergeUtterances(rows);
  } catch {
    return []; // No transcript table (migration 0020).
  }
}

/** The recording player may delete the transcript at any time (and does, after publish). */
export async function deleteTranscriptAsOwner(userId: string, matchId: string): Promise<{ data: { deleted: true } } | Denied> {
  const mine = await db
    .select({ id: matchRecordings.id })
    .from(matchRecordings)
    .where(and(eq(matchRecordings.matchId, matchId), eq(matchRecordings.userId, userId)));
  if (mine.length === 0) return { notFound: true };
  await db.delete(matchTranscripts).where(
    inArray(
      matchTranscripts.recordingId,
      mine.map((m) => m.id),
    ),
  );
  return { data: { deleted: true } };
}

// ─── What the analysis needs (the match log, decks, decklists) ───────────────

export interface RecapInput {
  match: { id: string; createdAt: string; endedAt: string | null; status: string };
  result: { winner: string | null; winCondition: string | null; isDraw: boolean } | null;
  players: {
    participationId: string;
    player: string;
    deck: string;
    commanders: string[];
    colors: string[];
    decklist: string[];
  }[];
  events: {
    id: string;
    at: string;
    type: string;
    player: string;
    delta: number;
    sourceCommander: string | null;
  }[];
}

export async function getRecapInput(userId: string, matchId: string): Promise<{ data: RecapInput } | Denied> {
  const access = await loadMatch(userId, matchId);
  if (!access) return { notFound: true };
  const mine = await db
    .select({ id: matchRecordings.id })
    .from(matchRecordings)
    .where(and(eq(matchRecordings.matchId, matchId), eq(matchRecordings.userId, userId)))
    .limit(1);
  // Any player of the match fixes its recap, and the fix is checked against the decks.
  if (mine.length === 0 && !access.seated) return { forbidden: true };

  const m = access.match;
  const parts = (
    await db.execute(sql`
      select pa.id as participation_id, p.name as player, d.name as deck,
             c1.name as commander1, c2.name as commander2,
             c1.color_identity as colors1, c2.color_identity as colors2,
             coalesce(pa.deck_version_id,
               (select v.id from deck_versions v where v.deck_id = d.id order by v.version_number desc limit 1)
             ) as version_id
        from participations pa
        join players p on p.id = pa.player_id
        join decks d on d.id = pa.deck_id
        join commanders c1 on c1.id = d.commander_id
        left join commanders c2 on c2.id = d.commander_id_2
       where pa.match_id = ${matchId}
       order by pa.created_at`)
  ).rows as Record<string, any>[];

  const versionIds = parts.map((p) => p.version_id).filter(Boolean) as string[];
  const cardsByVersion = new Map<string, string[]>();
  if (versionIds.length > 0) {
    const cardRows = (
      await db.execute(sql`
        select dc.deck_version_id as version_id, coalesce(c.name, dc.raw_name) as name
          from deck_cards dc left join cards c on c.id = dc.card_id
         where dc.deck_version_id in (${sql.join(versionIds.map((v) => sql`${v}`), sql`, `)})`)
    ).rows as Record<string, any>[];
    for (const r of cardRows) cardsByVersion.set(r.version_id, [...(cardsByVersion.get(r.version_id) ?? []), r.name]);
  }

  const playerByParticipation = new Map(parts.map((p) => [p.participation_id as string, p.player as string]));
  const eventRows = (
    await db.execute(sql`
      select e.id, e.created_at, e.event_type, e.participation_id, e.delta, c.name as source_commander
        from match_events e
        left join commanders c on c.id = e.commander_id_source
       where e.match_id = ${matchId} and not e.is_undone
       order by e.created_at, e.id`)
  ).rows as Record<string, any>[];

  const [res] = (
    await db.execute(sql`
      select r.win_condition, r.is_draw, p.name as winner
        from match_results r
        left join participations pa on pa.id = r.winner_participation_id
        left join players p on p.id = pa.player_id
       where r.match_id = ${matchId}`)
  ).rows as Record<string, any>[];

  return {
    data: {
      match: {
        id: m.id,
        createdAt: m.createdAt.toISOString(),
        endedAt: m.endedAt ? m.endedAt.toISOString() : null,
        status: m.status,
      },
      result: res ? { winner: res.winner ?? null, winCondition: res.win_condition ?? null, isDraw: !!res.is_draw } : null,
      players: parts.map((p) => ({
        participationId: p.participation_id,
        player: p.player,
        deck: p.deck,
        commanders: [p.commander1, p.commander2].filter(Boolean),
        colors: [...new Set([...(p.colors1 ?? []), ...(p.colors2 ?? [])])],
        decklist: p.version_id ? (cardsByVersion.get(p.version_id) ?? []) : [],
      })),
      events: eventRows.map((e) => ({
        id: e.id,
        at: new Date(e.created_at).toISOString(),
        type: e.event_type,
        player: playerByParticipation.get(e.participation_id) ?? 'unknown',
        delta: e.delta,
        sourceCommander: e.source_commander ?? null,
      })),
    },
  };
}

// ─── Saving the recap the phone wrote ────────────────────────────────────────

export interface RecapPayload {
  model: string | null;
  headline: string;
  narrative: string;
  key_moments: string[];
  rules_debates: NarrationRulesDebate[];
  speakers: NarrationSpeaker[];
  annotations: {
    event_id: string;
    source_player: string | null;
    source_card: string | null;
    damage_type: string;
    confidence: number;
    evidence_quote: string | null;
  }[];
  /** "What happened" (services/recording/plays.ts). Cleaned against the seats when saved. Absent from older phones. */
  plays?: unknown[];
}

const DAMAGE_TYPES = new Set(['combat', 'commander', 'spell', 'ability', 'lifegain', 'other']);
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');

/** Validates and trims what the phone sends. Pure; exported for tests. */
export function parseRecapPayload(body: unknown): RecapPayload | string {
  if (!body || typeof body !== 'object') return 'body must be an object';
  const b = body as Record<string, unknown>;
  const headline = str(b.headline, 300).trim();
  const narrative = str(b.narrative, 6000).trim();
  if (!headline || !narrative) return 'headline and narrative are required';
  const arr = (v: unknown) => (Array.isArray(v) ? v : []);
  return {
    model: typeof b.model === 'string' ? b.model.slice(0, 80) : null,
    headline,
    narrative,
    key_moments: arr(b.key_moments).map((k) => str(k, 400)).filter(Boolean).slice(0, 12),
    rules_debates: arr(b.rules_debates)
      .map((d: any): NarrationRulesDebate => {
        const argued = str(d?.argued, 800).trim();
        const ruling = sanitizeRuling(d?.ruling);
        return {
          question: str(d?.question, 400),
          outcome: str(d?.outcome, 600),
          ...(argued ? { argued } : {}),
          ...(ruling ? { ruling } : {}),
        };
      })
      .filter((d) => d.question && d.outcome)
      .slice(0, 12),
    speakers: arr(b.speakers)
      .map((s: any) => ({
        label: str(s?.label, 40),
        player: typeof s?.player === 'string' ? s.player.slice(0, 80) : null,
        confidence: typeof s?.confidence === 'number' ? Math.max(0, Math.min(1, s.confidence)) : 0,
        evidence: str(s?.evidence, 300),
      }))
      .filter((s) => s.label)
      .slice(0, 16),
    annotations: arr(b.annotations)
      .map((a: any) => ({
        event_id: str(a?.event_id, 64),
        source_player: typeof a?.source_player === 'string' ? a.source_player.slice(0, 80) : null,
        source_card: typeof a?.source_card === 'string' ? a.source_card.slice(0, 200) : null,
        damage_type: str(a?.damage_type, 20),
        confidence: typeof a?.confidence === 'number' ? Math.max(0, Math.min(1, a.confidence)) : 0,
        evidence_quote: typeof a?.evidence_quote === 'string' && a.evidence_quote.trim() ? a.evidence_quote.slice(0, 300) : null,
      }))
      .filter((a) => a.event_id && DAMAGE_TYPES.has(a.damage_type))
      .slice(0, 2000),
    plays: arr(b.plays).slice(0, MAX_PLAYS),
  };
}

/**
 * Stores the draft recap and its annotations. Replaces any earlier draft: flags point at parts by
 * position, approvals are for the exact text and the roast was written from it, so they all go.
 */
export async function saveRecapFromPhone(
  userId: string,
  matchId: string,
  payload: RecapPayload,
): Promise<{ data: { saved: true } } | Denied> {
  const mine = await db
    .select({ id: matchRecordings.id })
    .from(matchRecordings)
    .where(and(eq(matchRecordings.matchId, matchId), eq(matchRecordings.userId, userId)));
  if (mine.length === 0) return { notFound: true };
  const [existing] = await db
    .select({ status: matchNarrations.status })
    .from(matchNarrations)
    .where(eq(matchNarrations.matchId, matchId))
    .limit(1);
  if (existing?.status === 'published') return { invalid: 'the recap is already published' };

  const eventRows = await db
    .select({ id: matchEvents.id })
    .from(matchEvents)
    .where(eq(matchEvents.matchId, matchId));
  const known = new Set(eventRows.map((e) => e.id));
  const seats = await db
    .select({ participationId: participations.id, name: players.name })
    .from(participations)
    .innerJoin(players, eq(participations.playerId, players.id))
    .where(eq(participations.matchId, matchId));
  const byName = new Map(seats.map((s) => [s.name.toLowerCase(), s.participationId]));

  for (const table of [matchRoasts, narrationApprovals, narrationFlags, matchEventAnnotations] as const) {
    await db.delete(table).where(eq(table.matchId, matchId));
  }
  for (const a of payload.annotations) {
    if (!known.has(a.event_id)) continue;
    await db
      .insert(matchEventAnnotations)
      .values({
        matchId,
        eventId: a.event_id,
        sourceParticipationId: a.source_player ? (byName.get(a.source_player.toLowerCase()) ?? null) : null,
        sourceCard: a.source_card,
        damageType: a.damage_type,
        confidence: a.confidence,
        evidenceQuote: a.evidence_quote,
      })
      .onConflictDoNothing();
  }
  const values = {
    status: 'draft',
    model: payload.model,
    headline: payload.headline,
    narrative: payload.narrative,
    keyMoments: payload.key_moments,
    rulesDebates: payload.rules_debates,
    speakers: payload.speakers,
    createdBy: userId,
    updatedAt: new Date(),
  };
  await db
    .insert(matchNarrations)
    .values({ matchId, ...values })
    .onConflictDoUpdate({ target: matchNarrations.matchId, set: values });
  // "What happened": the original plays (never edited after this) and a fresh start for fixes.
  await savePlays(matchId, payload.plays ?? [], seats.map((s) => s.name));
  await db
    .update(matchRecordings)
    .set({ status: 'draft', updatedAt: new Date() })
    .where(and(eq(matchRecordings.matchId, matchId), eq(matchRecordings.userId, userId)));
  return { data: { saved: true } };
}

// ─── Account deletion (for services/account.ts, owned by the settings session) ──

/**
 * Removes recording rows that would otherwise survive an account deletion or block it with foreign
 * keys. Call BEFORE deleting matches: `matchIds` = the matches being hard-deleted; plus everything
 * the user recorded anywhere. Sequential, re-runnable (no transactions on Neon HTTP).
 */
export async function deleteRecordingRows(userId: string, matchIds: string[]): Promise<void> {
  const own = await db.select({ id: matchRecordings.id }).from(matchRecordings).where(eq(matchRecordings.userId, userId));
  const ofMatches =
    matchIds.length > 0
      ? await db.select({ id: matchRecordings.id }).from(matchRecordings).where(inArray(matchRecordings.matchId, matchIds))
      : [];
  const ids = [...new Set([...own, ...ofMatches].map((r) => r.id))];
  if (ids.length === 0) return;
  await db.delete(matchTranscripts).where(inArray(matchTranscripts.recordingId, ids));
  await db.delete(recordingSegments).where(inArray(recordingSegments.recordingId, ids));
  await db.delete(matchRecordings).where(inArray(matchRecordings.id, ids));
}

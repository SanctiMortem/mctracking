/**
 * LABS — AI match narration: the recap, the per-event causes, and the review
 * around them (flag a part, approve the draft, roast the match).
 *
 * Visibility follows the match: a draft is for the people who can open the
 * match and took part in it or created it; a published narration is for
 * anyone who can view the match (pod members included).
 *
 * Review rules:
 *  - A flagged part is left out of every read, for everyone, at once.
 *  - Flagging clears the flagger's own approval and deletes the roast, so a
 *    hidden moment cannot live on inside it.
 *  - The draft publishes when every account player seated in the match has
 *    approved it.
 *
 * Neon HTTP has no transactions: every write here is a single statement or
 * a sequence that is safe to repeat.
 *
 * ANL-006, RCP-001, RCP-003, RCP-005 (experimental)
 */
import { and, eq, inArray, sql } from 'drizzle-orm';

import {
  matchEventAnnotations,
  matchNarrations,
  matchRoasts,
  matches,
  narrationApprovals,
  narrationFlags,
  participations,
  recapReports,
  players,
} from '@/db/schema';
import type { NarrationRulesDebate, NarrationSpeaker } from '@/db/schema';
import { db } from '@/services/db';
import { canViewMatch } from '@/services/matches';
import { deleteMatchTranscripts, hasMatchTranscript, purgeExpiredTranscripts } from '@/services/recordings';
import {
  type ShownPlay,
  applyCorrections,
  parseCorrections,
  textEdits,
} from '@/services/recording/plays';
import {
  deleteTextEdits,
  insertCorrections,
  loadPlays,
  rawPlays,
  saveDerivedPlays,
  setRawPlays,
  undoLastCorrection,
} from '@/services/recording/playsStore';
import { playQuotesForPublish, quotesForPublish } from '@/services/recording/publishQuotes';
import { applyRulings } from '@/services/rulesCheck/types';
import { canPublishEarly, isReviewFinished, publishEarlyFrom } from '@/services/recording/transcriptRules';

export type NarrationAnnotation = {
  event_id: string;
  /** Name of the player who caused it, when identified. */
  source_player: string | null;
  source_card: string | null;
  damage_type: string;
  confidence: number;
  evidence_quote: string | null;
};

export type FlagKind = 'paragraph' | 'moment' | 'debate' | 'event' | 'play';
export const FLAG_KINDS: readonly FlagKind[] = ['paragraph', 'moment', 'debate', 'event', 'play'];

export type RoastLength = 'short' | 'long';

export type NarrationRoast = {
  length: RoastLength;
  content: string;
  model: string | null;
  created_at: string;
};

/** One paragraph or key moment. `original` = what the AI wrote, when a player's fix changed it. */
export type RecapPart = { id: string; text: string; original?: string; edited_by?: string | null };

export type Narration = {
  status: 'draft' | 'published';
  model: string | null;
  headline: string;
  /** Visible paragraphs joined — kept for app versions that predate `paragraphs`. */
  narrative: string;
  key_moments: string[];
  rules_debates: NarrationRulesDebate[];
  speakers: NarrationSpeaker[];
  created_at: string;
  annotations: NarrationAnnotation[];

  // ── Review (RCP-003). Ids are the keys to flag a part with. ──
  paragraphs: RecapPart[];
  moments: RecapPart[];
  debates: ({ id: string } & NarrationRulesDebate)[];
  /** Parts hidden by anyone. */
  hidden_count: number;
  /** Parts the caller hid, so they can bring them back. */
  my_flags: { kind: FlagKind; key: string }[];
  /** Caller sat in the match (or created it): may flag, approve and unflag. */
  can_review: boolean;
  /** One entry per account player seated in the match. */
  approvals: { player: string; approved: boolean }[];
  i_approved: boolean;
  /**
   * M2: the caller wrote this draft (the recording player) and may publish it without waiting for
   * every approval, from `publish_from` on (24 h after the draft was saved). Null for anyone else
   * and once published.
   */
  publish_from: string | null;
  can_publish: boolean;
  roast: NarrationRoast | null;

  // ── What happened + fixes (docs/ROAST_ACCURACY_DEC24.md). Absent on servers before this change. ──
  /** The plays, with every player's fixes laid over the analysis' original. Hidden lines left out. */
  plays?: ShownPlay[];
  /** Migration 0022 is applied: lines can be fixed. */
  corrections_available?: boolean;
  /** How many fixes were made, by anyone. */
  corrections_count?: number;
  /** When the newest fix was made (the roast is older → "written before the fixes"). */
  corrected_at?: string | null;
  /** The caller has a fix they can undo. */
  can_undo_correction?: boolean;
  /** The newest change a player made to the recap text ("edited by Gabo"). Null = as the AI wrote it. */
  edited?: { by: string | null; at: string } | null;
  headline_original?: string;
  /** The recording's text is no longer on the server, so nothing more can be looked up in it. */
  transcript_gone?: boolean;
  /** The caller's own name at the table ("I" in what they write). */
  me?: string | null;
};

export type GetNarrationResult = { data: Narration | null } | { notFound: true };

export type NarrationWriteResult =
  | { data: Narration }
  | { notFound: true }
  | { forbidden: true }
  | { invalid: string };

const splitParagraphs = (narrative: string) =>
  narrative
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);

type Flag = { kind: string; key: string; createdBy: string };

/**
 * The parts of a stored narration that nobody has flagged, each with the id
 * to flag it by. Pure, so it can be checked without a database.
 */
export function visibleParts(
  stored: { narrative: string; keyMoments: string[]; rulesDebates: NarrationRulesDebate[] },
  flags: Pick<Flag, 'kind' | 'key'>[],
  edits: Map<string, { text: string; by: string | null }> = new Map(),
) {
  const hidden = new Set(flags.map((f) => `${f.kind}:${f.key}`));
  const keep = (kind: FlagKind, i: number) => !hidden.has(`${kind}:${i}`);
  /** The players' text over the AI's, in the same place, so hiding by position still points at it. */
  const part = (kind: 'paragraph' | 'moment', original: string, i: number): RecapPart => {
    const edit = edits.get(`${kind}:${i}`);
    return edit ? { id: String(i), text: edit.text, original, edited_by: edit.by } : { id: String(i), text: original };
  };
  return {
    paragraphs: splitParagraphs(stored.narrative)
      .map((text, i) => part('paragraph', text, i))
      .filter((p) => p.text && keep('paragraph', Number(p.id))),
    moments: stored.keyMoments
      .map((text, i) => part('moment', text, i))
      .filter((m) => m.text && keep('moment', Number(m.id))),
    debates: stored.rulesDebates
      .map((d, i) => ({ id: String(i), ...d }))
      .filter((d) => keep('debate', Number(d.id))),
    isEventHidden: (eventId: string) => hidden.has(`event:${eventId}`),
  };
}

/** Account players seated in the match: the people who review a draft. */
async function seatedAccounts(matchId: string): Promise<{ userId: string; name: string }[]> {
  const rows = await db
    .select({ userId: players.accountUserId, name: players.name })
    .from(participations)
    .innerJoin(players, eq(participations.playerId, players.id))
    .where(eq(participations.matchId, matchId));
  const seen = new Set<string>();
  const out: { userId: string; name: string }[] = [];
  for (const r of rows) {
    if (!r.userId || seen.has(r.userId)) continue;
    seen.add(r.userId);
    out.push({ userId: r.userId, name: r.name });
  }
  return out;
}

/**
 * The review is finished: publish, then delete the transcript (D1). Order matters with no
 * transactions: publish first, so a failed delete is retried by the next read / the daily cron and
 * never leaves an unpublished draft without its transcript.
 */
/**
 * R-A6: before a recap goes to the pod, keep quotes only of account players who approved it.
 * Re-runnable (a second pass finds nothing to remove), so a failure before the status update is
 * fixed by the next publish attempt.
 */
async function scrubQuotesForPublish(matchId: string): Promise<void> {
  const [narration] = await db.select().from(matchNarrations).where(eq(matchNarrations.matchId, matchId)).limit(1);
  if (!narration || narration.status === 'published') return;
  const approvals = await db
    .select({ userId: narrationApprovals.userId })
    .from(narrationApprovals)
    .where(eq(narrationApprovals.matchId, matchId));
  const approvedUsers = new Set(approvals.map((a) => a.userId));
  const seats = await db
    .select({ id: participations.id, userId: players.accountUserId, name: players.name })
    .from(participations)
    .innerJoin(players, eq(participations.playerId, players.id))
    .where(eq(participations.matchId, matchId));
  const approvedSeats = seats.filter((s) => s.userId && approvedUsers.has(s.userId));
  const annotations = await db
    .select({
      id: matchEventAnnotations.id,
      sourceParticipationId: matchEventAnnotations.sourceParticipationId,
      evidenceQuote: matchEventAnnotations.evidenceQuote,
    })
    .from(matchEventAnnotations)
    .where(eq(matchEventAnnotations.matchId, matchId));
  const out = quotesForPublish({
    approvedParticipationIds: new Set(approvedSeats.map((s) => s.id)),
    approvedNames: new Set(approvedSeats.map((s) => s.name)),
    annotations,
    headline: narration.headline,
    narrative: narration.narrative,
    keyMoments: narration.keyMoments,
    rulesDebates: narration.rulesDebates,
    speakers: narration.speakers,
  });
  if (out.clearQuoteIds.length > 0) {
    await db
      .update(matchEventAnnotations)
      .set({ evidenceQuote: null })
      .where(inArray(matchEventAnnotations.id, out.clearQuoteIds));
  }
  // The "what happened" quotes, by the voice (with the players' voice fixes).
  const raw = await rawPlays(matchId);
  if (raw.length > 0) {
    const stored = await loadPlays(matchId, seats.map((s) => s.name));
    const { speakerMap } = applyCorrections({ plays: [], speakers: narration.speakers, annotations: [] }, stored.corrections);
    const scrubbed = playQuotesForPublish(raw, speakerMap, new Set(approvedSeats.map((s) => s.name)));
    if (scrubbed.cleared > 0) await setRawPlays(matchId, scrubbed.plays);
  }
  // Text only; updatedAt is left alone (it measures how long the draft was visible).
  await db
    .update(matchNarrations)
    .set({
      headline: out.headline,
      narrative: out.narrative,
      keyMoments: out.keyMoments,
      rulesDebates: out.rulesDebates,
      speakers: out.speakers,
    })
    .where(eq(matchNarrations.matchId, matchId));
}

async function publishAndForget(matchId: string): Promise<void> {
  await scrubQuotesForPublish(matchId);
  await db
    .update(matchNarrations)
    .set({ status: 'published', updatedAt: new Date() })
    .where(eq(matchNarrations.matchId, matchId));
  try {
    await deleteMatchTranscripts(matchId);
    await purgeExpiredTranscripts();
  } catch {
    // Server older than migration 0020 (no transcript table) or a transient failure: the cron retries.
    console.warn('[narration] transcript delete failed', matchId);
  }
}

type Access =
  | { notFound: true }
  | { narration: typeof matchNarrations.$inferSelect | null; canReview: boolean; seats: { userId: string; name: string }[] };

/** Match + narration + what the caller may do. `narration` is null when none is visible to them. */
async function loadAccess(userId: string, matchId: string): Promise<Access> {
  const [match] = await db.select().from(matches).where(eq(matches.id, matchId)).limit(1);
  // Same answer for "no such match" and "not yours" — do not leak existence.
  if (!match || !(await canViewMatch(userId, match, matchId))) return { notFound: true };

  const seats = await seatedAccounts(matchId);
  const canReview = match.createdBy === userId || seats.some((s) => s.userId === userId);

  let [narration] = await db
    .select()
    .from(matchNarrations)
    .where(eq(matchNarrations.matchId, matchId))
    .limit(1);
  // M2 hard cap (RCP-004, D1): 10 days after the match the draft publishes as it stands, flagged
  // parts left out as on every read, and the transcript is deleted.
  if (narration && narration.status !== 'published') {
    const due = isReviewFinished({ seatedUserIds: [], approvedUserIds: [], matchEndedAt: match.endedAt, now: new Date() });
    if (due.finished) {
      await publishAndForget(matchId);
      narration = { ...narration, status: 'published' };
    }
  }
  // Draft: only the match creator and account players who sat in the match.
  const visible = narration && (narration.status === 'published' || canReview) ? narration : null;
  return { narration: visible, canReview, seats };
}

async function buildNarration(
  userId: string,
  matchId: string,
  access: Exclude<Access, { notFound: true }>,
): Promise<Narration | null> {
  const narration = access.narration;
  if (!narration) return null;

  const [rows, flags, approvals, roastRows] = await Promise.all([
    db
      .select({
        eventId: matchEventAnnotations.eventId,
        sourceCard: matchEventAnnotations.sourceCard,
        damageType: matchEventAnnotations.damageType,
        confidence: matchEventAnnotations.confidence,
        evidenceQuote: matchEventAnnotations.evidenceQuote,
        sourcePlayer: players.name,
      })
      .from(matchEventAnnotations)
      .leftJoin(participations, eq(matchEventAnnotations.sourceParticipationId, participations.id))
      .leftJoin(players, eq(participations.playerId, players.id))
      .where(eq(matchEventAnnotations.matchId, matchId)),
    db
      .select({ kind: narrationFlags.kind, key: narrationFlags.key, createdBy: narrationFlags.createdBy })
      .from(narrationFlags)
      .where(eq(narrationFlags.matchId, matchId)),
    db
      .select({ userId: narrationApprovals.userId })
      .from(narrationApprovals)
      .where(eq(narrationApprovals.matchId, matchId)),
    db.select().from(matchRoasts).where(eq(matchRoasts.matchId, matchId)).limit(1),
  ]);

  const approved = new Set(approvals.map((a) => a.userId));
  const roast = roastRows[0];
  const seatNames = await seatNamesOf(matchId);
  const [stored, transcriptThere] = await Promise.all([loadPlays(matchId, seatNames), hasMatchTranscript(matchId)]);
  // Phones get the names of who fixed what, never account ids. Null = someone no longer in the match.
  const nameOf = new Map(access.seats.map((s) => [s.userId, s.name]));
  const named = stored.corrections.map((c) => ({ ...c, created_by: nameOf.get(c.created_by) ?? '' }));
  const edits = textEdits(named);
  const parts = visibleParts(narration, flags, edits);
  const headline = edits.get('headline');
  const lastEdit = [...edits.values()].sort((a, b) => a.at.localeCompare(b.at)).at(-1);
  const original = rows.map((r) => ({
    event_id: r.eventId,
    source_player: r.sourcePlayer ?? null,
    source_card: r.sourceCard,
    damage_type: r.damageType,
    confidence: r.confidence,
    evidence_quote: r.evidenceQuote,
  }));
  const overlay = applyCorrections({ plays: stored.plays, speakers: narration.speakers, annotations: original }, named);
  const hiddenPlay = new Set(flags.filter((f) => f.kind === 'play').map((f) => f.key));
  const lastFix = stored.corrections.at(-1)?.created_at ?? null;

  return {
    status: narration.status === 'published' ? 'published' : 'draft',
    model: narration.model,
    headline: headline?.text ?? narration.headline,
    ...(headline ? { headline_original: narration.headline } : {}),
    narrative: parts.paragraphs.map((p) => p.text).join('\n\n'),
    key_moments: parts.moments.map((m) => m.text),
    rules_debates: parts.debates.map((d) => ({ question: d.question, outcome: d.outcome })),
    speakers: narration.speakers.map((sp) => ({ ...sp, player: overlay.speakerMap.get(sp.label) ?? sp.player })),
    created_at: narration.createdAt.toISOString(),
    annotations: overlay.annotations.filter((a) => !parts.isEventHidden(a.event_id)),
    paragraphs: parts.paragraphs,
    moments: parts.moments,
    debates: parts.debates,
    hidden_count: flags.length,
    my_flags: flags
      .filter((f) => f.createdBy === userId)
      .map((f) => ({ kind: f.kind as FlagKind, key: f.key })),
    can_review: access.canReview,
    approvals: access.seats.map((s) => ({ player: s.name, approved: approved.has(s.userId) })),
    i_approved: approved.has(userId),
    ...publishFields(userId, narration),
    roast: roast
      ? {
          length: roast.length === 'long' ? 'long' : 'short',
          content: roast.content,
          model: roast.model,
          created_at: roast.createdAt.toISOString(),
        }
      : null,
    plays: overlay.plays.filter((p) => !hiddenPlay.has(p.id)),
    corrections_available: stored.available,
    corrections_count: stored.corrections.length,
    corrected_at: lastFix,
    edited: lastEdit ? { by: lastEdit.by || null, at: lastEdit.at } : null,
    transcript_gone: !transcriptThere,
    me: nameOf.get(userId) ?? null,
    can_undo_correction: access.canReview && stored.corrections.some((c) => c.created_by === userId),
  };
}

async function seatNamesOf(matchId: string): Promise<string[]> {
  const rows = await db
    .select({ name: players.name })
    .from(participations)
    .innerJoin(players, eq(participations.playerId, players.id))
    .where(eq(participations.matchId, matchId));
  return rows.map((r) => r.name);
}

export async function getNarration(userId: string, matchId: string): Promise<GetNarrationResult> {
  const access = await loadAccess(userId, matchId);
  if ('notFound' in access) return { notFound: true };
  return { data: await buildNarration(userId, matchId, access) };
}

/** Shared tail of every write: re-read and return what the caller now sees. */
async function fresh(userId: string, matchId: string): Promise<NarrationWriteResult> {
  const access = await loadAccess(userId, matchId);
  if ('notFound' in access) return { notFound: true };
  const data = await buildNarration(userId, matchId, access);
  return data ? { data } : { notFound: true };
}

/** Hide a part for everyone. Clears the caller's approval and deletes the roast. */
export async function flagNarrationPart(
  userId: string,
  matchId: string,
  kind: FlagKind,
  key: string,
): Promise<NarrationWriteResult> {
  const access = await loadAccess(userId, matchId);
  if ('notFound' in access || !access.narration) return { notFound: true };
  if (!access.canReview) return { forbidden: true };

  await db.insert(narrationFlags).values({ matchId, kind, key, createdBy: userId }).onConflictDoNothing();
  await db
    .delete(narrationApprovals)
    .where(and(eq(narrationApprovals.matchId, matchId), eq(narrationApprovals.userId, userId)));
  await db.delete(matchRoasts).where(eq(matchRoasts.matchId, matchId));
  return fresh(userId, matchId);
}

/** Bring back the parts the caller hid (only their own). */
export async function unflagMyNarrationParts(userId: string, matchId: string): Promise<NarrationWriteResult> {
  const access = await loadAccess(userId, matchId);
  if ('notFound' in access || !access.narration) return { notFound: true };
  if (!access.canReview) return { forbidden: true };

  await db
    .delete(narrationFlags)
    .where(and(eq(narrationFlags.matchId, matchId), eq(narrationFlags.createdBy, userId)));
  return fresh(userId, matchId);
}

function publishFields(userId: string, n: typeof matchNarrations.$inferSelect) {
  if (n.status === 'published' || n.createdBy !== userId) return { publish_from: null, can_publish: false };
  const draftSince = n.updatedAt ?? n.createdAt;
  return {
    publish_from: publishEarlyFrom(draftSince).toISOString(),
    can_publish: canPublishEarly({ isRecorder: true, draftSince, now: new Date() }),
  };
}

/**
 * M2: the player who recorded (wrote the draft) publishes it after it has been visible for 24 h,
 * with the flagged parts left out as always; then the transcript is deleted (review finished).
 */
export async function publishNarrationEarly(userId: string, matchId: string): Promise<NarrationWriteResult> {
  const access = await loadAccess(userId, matchId);
  if ('notFound' in access || !access.narration) return { notFound: true };
  const n = access.narration;
  if (n.status === 'published') return fresh(userId, matchId);
  if (n.createdBy !== userId) return { forbidden: true };
  if (!canPublishEarly({ isRecorder: true, draftSince: n.updatedAt ?? n.createdAt, now: new Date() })) {
    return { invalid: 'The draft can be published 24 hours after it was shared' };
  }
  await publishAndForget(matchId);
  return fresh(userId, matchId);
}

/** Approve (or take back approval of) the draft; publishes once everyone seated has approved. */
export async function setNarrationApproval(
  userId: string,
  matchId: string,
  approved: boolean,
): Promise<NarrationWriteResult> {
  const access = await loadAccess(userId, matchId);
  if ('notFound' in access || !access.narration) return { notFound: true };
  // Only account players seated in the match approve; a creator who did not play has no vote.
  if (!access.seats.some((s) => s.userId === userId)) return { forbidden: true };

  if (approved) {
    await db.insert(narrationApprovals).values({ matchId, userId }).onConflictDoNothing();
    const rows = await db
      .select({ userId: narrationApprovals.userId })
      .from(narrationApprovals)
      .where(eq(narrationApprovals.matchId, matchId));
    const have = new Set(rows.map((r) => r.userId));
    if (access.seats.every((s) => have.has(s.userId))) {
      await publishAndForget(matchId);
    }
  } else {
    await db
      .delete(narrationApprovals)
      .where(and(eq(narrationApprovals.matchId, matchId), eq(narrationApprovals.userId, userId)));
  }
  return fresh(userId, matchId);
}

const MAX_ROAST_CHARS = 8000;

/** Store the roast a phone just wrote. Anyone who can see the narration may roast it. */
export async function saveRoast(
  userId: string,
  matchId: string,
  input: { length: RoastLength; content: string; model: string | null },
): Promise<NarrationWriteResult> {
  const content = input.content.trim();
  if (!content) return { invalid: 'content is empty' };
  if (content.length > MAX_ROAST_CHARS) return { invalid: `content is over ${MAX_ROAST_CHARS} characters` };

  const access = await loadAccess(userId, matchId);
  if ('notFound' in access || !access.narration) return { notFound: true };

  await db
    .insert(matchRoasts)
    .values({ matchId, length: input.length, content, model: input.model, createdBy: userId })
    .onConflictDoUpdate({
      target: matchRoasts.matchId,
      set: { length: input.length, content, model: input.model, createdBy: userId, createdAt: new Date() },
    });
  return fresh(userId, matchId);
}

/** Delete the roast: the match's players, or whoever wrote it. */
export async function deleteRoast(userId: string, matchId: string): Promise<NarrationWriteResult> {
  const access = await loadAccess(userId, matchId);
  if ('notFound' in access || !access.narration) return { notFound: true };

  const [roast] = await db.select().from(matchRoasts).where(eq(matchRoasts.matchId, matchId)).limit(1);
  if (roast) {
    if (!access.canReview && roast.createdBy !== userId) return { forbidden: true };
    await db.delete(matchRoasts).where(eq(matchRoasts.matchId, matchId));
  }
  return fresh(userId, matchId);
}

export const REPORT_KINDS = ['recap', 'roast', ...FLAG_KINDS] as const;
export type ReportKind = (typeof REPORT_KINDS)[number];

/**
 * M2 (R-A4): report AI output to the developer. Anyone who can see the recap may report it. Only the
 * part's kind and key are stored, never its text; the log line names ids only.
 */
export async function reportNarrationPart(
  userId: string,
  matchId: string,
  kind: ReportKind,
  key: string,
): Promise<NarrationWriteResult> {
  const access = await loadAccess(userId, matchId);
  if ('notFound' in access || !access.narration) return { notFound: true };
  await db.insert(recapReports).values({ matchId, kind, key, userId });
  console.warn('[narration] recap reported', matchId, kind, key);
  return fresh(userId, matchId);
}

// ─── Fixes to "what happened" and the log causes (docs/ROAST_ACCURACY_DEC24.md) ──

export type CorrectionResult = NarrationWriteResult | { unavailable: true };

/**
 * A player of the match fixes a fact: a line's player or card, a deleted or added line, a voice,
 * a log cause, a part of the recap text. Stored as an overlay; nothing of the original is changed.
 * `body` may be one correction or a list (one tap: "this was Faisan" + "that voice is Faisan", or a
 * whole stack told in words + the recap parts it changes); one undo takes the whole tap back.
 *
 * Works on a published recap too, which stays published and says who edited it. On a draft, new
 * recap text starts the approvals again: they were for the old words.
 */
export async function correctNarration(userId: string, matchId: string, body: unknown): Promise<CorrectionResult> {
  const access = await loadAccess(userId, matchId);
  if ('notFound' in access || !access.narration) return { notFound: true };
  if (!access.canReview) return { forbidden: true };

  const seatNames = await seatNamesOf(matchId);
  const stored = await loadPlays(matchId, seatNames);
  if (!stored.available) return { unavailable: true };
  const shown = applyCorrections({ plays: stored.plays, speakers: access.narration.speakers, annotations: [] }, stored.corrections);
  const logRows = (await db.execute(sql`select id from match_events where match_id = ${matchId}`)).rows as { id: string }[];
  const flags = await db
    .select({ kind: narrationFlags.kind, key: narrationFlags.key })
    .from(narrationFlags)
    .where(eq(narrationFlags.matchId, matchId));
  const parts = visibleParts(access.narration, flags);
  const clean = parseCorrections(body, seatNames, {
    playIds: new Set(shown.plays.map((p) => p.id)),
    eventIds: new Set(logRows.map((e) => String(e.id))),
    partIds: new Set(['headline', ...parts.paragraphs.map((p) => `paragraph:${p.id}`), ...parts.moments.map((m) => `moment:${m.id}`)]),
  });
  if (typeof clean === 'string') return { invalid: clean };
  if (!(await insertCorrections(matchId, userId, clean))) return { unavailable: true };
  await restartApprovals(access.narration, clean.map((c) => c.kind));
  return fresh(userId, matchId);
}

/** New (or restored) recap text on a draft: everyone approves the words they now see. */
async function restartApprovals(n: typeof matchNarrations.$inferSelect, kinds: string[]): Promise<void> {
  if (n.status === 'published' || !kinds.includes('text')) return;
  await db.delete(narrationApprovals).where(eq(narrationApprovals.matchId, n.matchId));
}

/**
 * "Break the recap into lines": a phone read the plays out of the stored recap text, for a recap
 * from before the app kept them. Only when there are none; the players' own lines stay.
 */
export async function saveLinesFromRecap(userId: string, matchId: string, body: unknown): Promise<CorrectionResult> {
  const access = await loadAccess(userId, matchId);
  if ('notFound' in access || !access.narration) return { notFound: true };
  if (!access.canReview) return { forbidden: true };
  if (!Array.isArray(body) || body.length === 0) return { invalid: 'plays are required' };
  const saved = await saveDerivedPlays(matchId, body, await seatNamesOf(matchId));
  if (saved === 'off') return { unavailable: true };
  // 'exists': another phone was first. Its lines are what everyone sees.
  return fresh(userId, matchId);
}

/**
 * What the rules say about the debates, checked on a phone (services/labs/rulesCheck.ts). Each ruling
 * names the question it answers, so one written for an older draft is ignored. On a draft the
 * approvals start again (they were for a text without it); the roast goes, it argued without it.
 */
export async function saveRulings(userId: string, matchId: string, body: unknown): Promise<NarrationWriteResult> {
  const access = await loadAccess(userId, matchId);
  if ('notFound' in access || !access.narration) return { notFound: true };
  if (!access.canReview) return { forbidden: true };
  const rulesDebates = applyRulings(access.narration.rulesDebates, body);
  if (!rulesDebates) return { invalid: 'no ruling matches a debate of this recap' };
  if (access.narration.status !== 'published') {
    await db.delete(narrationApprovals).where(eq(narrationApprovals.matchId, matchId));
  }
  await db.delete(matchRoasts).where(eq(matchRoasts.matchId, matchId));
  // updatedAt is left alone (it measures how long the draft was visible).
  await db.update(matchNarrations).set({ rulesDebates }).where(eq(matchNarrations.matchId, matchId));
  return fresh(userId, matchId);
}

/** "Undo my last fix". */
export async function undoNarrationCorrection(userId: string, matchId: string): Promise<CorrectionResult> {
  const access = await loadAccess(userId, matchId);
  if ('notFound' in access || !access.narration) return { notFound: true };
  if (!access.canReview) return { forbidden: true };
  await restartApprovals(access.narration, await undoLastCorrection(matchId, userId));
  return fresh(userId, matchId);
}

/**
 * The recap text rewritten on a phone from the corrected facts (services/labs/recapRewrite.ts).
 * Only app versions from before the text fixes ('text' corrections) send this; draft only, since it
 * replaces the original. The paragraph / moment flags pointed at the old text by position, approvals were for
 * the old text and the roast was written from it, so they go — as when a new draft is saved.
 * The rewrite was given only the visible parts, so a hidden part does not come back.
 */
export async function rewriteNarrationText(
  userId: string,
  matchId: string,
  input: { headline: string; narrative: string; key_moments: string[] },
): Promise<NarrationWriteResult> {
  const headline = input.headline.trim().slice(0, 300);
  const narrative = input.narrative.trim().slice(0, 6000);
  if (!headline || !narrative) return { invalid: 'headline and narrative are required' };
  const access = await loadAccess(userId, matchId);
  if ('notFound' in access || !access.narration) return { notFound: true };
  if (!access.canReview) return { forbidden: true };
  if (access.narration.status === 'published') return { invalid: 'the recap is already published' };

  await db
    .delete(narrationFlags)
    .where(and(eq(narrationFlags.matchId, matchId), inArray(narrationFlags.kind, ['paragraph', 'moment'])));
  await db.delete(narrationApprovals).where(eq(narrationApprovals.matchId, matchId));
  await db.delete(matchRoasts).where(eq(matchRoasts.matchId, matchId));
  await deleteTextEdits(matchId);
  await db
    .update(matchNarrations)
    .set({
      headline,
      narrative,
      keyMoments: input.key_moments.map((k) => String(k).slice(0, 400)).filter(Boolean).slice(0, 12),
    })
    .where(eq(matchNarrations.matchId, matchId));
  return fresh(userId, matchId);
}

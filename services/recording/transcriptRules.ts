/**
 * M2 — rules for the temporary transcript, shared by the server and the phone. Pure: no database,
 * no network, so every rule is unit-tested (__tests__/unit/services/recording/transcriptRules.test.ts).
 *
 * Lifecycle (Gabo's decision D1, docs/planning/M2/PRIVACY_REQUIREMENTS.md):
 *  - the transcript exists only until the review is finished: when the recap is published (every
 *    account player approved), the transcript rows are deleted;
 *  - hard cap: 10 days after the match ended, whether or not anybody reviewed. At that moment the
 *    draft also publishes as it stands, with every flagged part left out (RCP-004).
 *  - or earlier, when the player who recorded taps Publish after the draft has been visible to
 *    everyone for at least 24 hours (Gabo's choice, PRIVACY_REQUIREMENTS §5): one absent player
 *    can't hold the transcript for 10 days, but nobody publishes before the others could look;
 *  - evidence quotes attached to the recap (annotations, speaker evidence) are kept with the recap.
 */
import type { TranscriptUtterance } from '@/db/schema';

export const TRANSCRIPT_MAX_DAYS = 10;
const DAY_MS = 24 * 60 * 60 * 1000;

/** When a transcript must be gone at the latest: match end (or now, if still running) + 10 days. */
export function transcriptDeleteAfter(matchEndedAt: Date | null, now: Date): Date {
  const base = matchEndedAt ?? now;
  return new Date(base.getTime() + TRANSCRIPT_MAX_DAYS * DAY_MS);
}

export function isTranscriptExpired(deleteAfter: Date, now: Date): boolean {
  return deleteAfter.getTime() <= now.getTime();
}

/** A draft can be published by the player who recorded it this long after it became visible. */
export const PUBLISH_EARLY_AFTER_MS = DAY_MS;

/** When the recording player may tap Publish: 24 h after the draft was saved (draftSince). */
export function publishEarlyFrom(draftSince: Date): Date {
  return new Date(draftSince.getTime() + PUBLISH_EARLY_AFTER_MS);
}

export function canPublishEarly(input: { isRecorder: boolean; draftSince: Date; now: Date }): boolean {
  return input.isRecorder && input.now.getTime() >= publishEarlyFrom(input.draftSince).getTime();
}

/**
 * Whether the review of a draft recap is over, which is the moment the transcript goes.
 * Over when every seated account player approved, or when the 10-day cap has passed.
 */
export function isReviewFinished(input: {
  seatedUserIds: string[];
  approvedUserIds: string[];
  matchEndedAt: Date | null;
  now: Date;
}): { finished: boolean; reason: 'approved' | 'deadline' | null } {
  const approved = new Set(input.approvedUserIds);
  if (input.seatedUserIds.length > 0 && input.seatedUserIds.every((u) => approved.has(u))) {
    return { finished: true, reason: 'approved' };
  }
  if (input.matchEndedAt && isTranscriptExpired(transcriptDeleteAfter(input.matchEndedAt, input.now), input.now)) {
    return { finished: true, reason: 'deadline' };
  }
  return { finished: false, reason: null };
}

/** "r1a2b3c4:0" — Deepgram's speaker numbers only mean something inside one recording (TRN-002). */
export function namespaceSpeaker(recordingId: string, speaker: number): string {
  return `r${recordingId.replace(/-/g, '').slice(0, 8)}:${speaker}`;
}

export const MAX_UTTERANCES_PER_SEGMENT = 4000;
export const MAX_UTTERANCE_CHARS = 2000;

/** Validates what a phone sends for one segment. Returns the clean list or a reason. */
export function validateUtterances(input: unknown): TranscriptUtterance[] | string {
  if (!Array.isArray(input)) return 'utterances must be an array';
  if (input.length > MAX_UTTERANCES_PER_SEGMENT) return `at most ${MAX_UTTERANCES_PER_SEGMENT} utterances`;
  const out: TranscriptUtterance[] = [];
  for (const u of input) {
    if (!u || typeof u !== 'object') return 'each utterance must be an object';
    const { start, end, speaker, text } = u as Record<string, unknown>;
    if (typeof start !== 'number' || typeof end !== 'number' || !Number.isFinite(start) || !Number.isFinite(end)) {
      return 'start and end must be numbers';
    }
    if (end < start) return 'end must not be before start';
    if (typeof speaker !== 'string' || speaker.length > 40) return 'speaker must be a short string';
    if (typeof text !== 'string' || text.length > MAX_UTTERANCE_CHARS) return 'text must be a string';
    out.push({ start, end, speaker, text });
  }
  return out;
}

/** All segments of all recordings of a match, as one timeline (TRN-002). */
export function mergeUtterances(segments: { utterances: TranscriptUtterance[] }[]): TranscriptUtterance[] {
  return segments.flatMap((s) => s.utterances).sort((a, b) => a.start - b.start || a.end - b.end);
}

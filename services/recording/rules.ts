/**
 * M2 — the rules for audio on the phone, as pure functions (unit-tested in
 * __tests__/unit/services/recording/rules.test.ts). The recorder, the pipeline and the launch sweep
 * only carry them out.
 *
 *  - Audio is cut into local files of about 5 minutes (REC-004). A file is only cut while the app is
 *    in the foreground: starting a new microphone capture from the background is not allowed on
 *    Android 14+ (foreground-service while-in-use rule), so with the screen locked the current file
 *    simply keeps going until the app is opened again.
 *  - A file is deleted as soon as Deepgram returned its transcript (R-D1), before the text is even
 *    sent to our server: the text is kept locally until it is stored, then that copy goes too.
 *  - Cancelling ("Stop and delete", abandoned match) deletes every file of that recording at once.
 *  - Anything left on the phone 72 hours after the recording started is deleted without asking
 *    (Gabo's decision D3), checked on every app start and before every pipeline run.
 *  - Sign-out and account deletion delete everything (`purgeRecordingData`).
 */

export const SEGMENT_MS = 5 * 60_000;
export const LEFTOVER_MAX_MS = 72 * 60 * 60_000;
/** A pause longer than this asks "Still OK with everyone?" before resuming. */
export const LONG_PAUSE_MS = 10 * 60_000;

/**
 * A tick in "Record this match?" (match setup) is used to start recording only this long after it
 * (the server accepts consented_at within 10 minutes); older, the popup is shown again.
 */
export const CONSENT_MAX_AGE_MS = 8 * 60_000;

/** Pure: may a recording start on a tick made at `consentedAt`? */
export function consentStillFresh(consentedAt: number | null | undefined, now = Date.now()): boolean {
  return typeof consentedAt === 'number' && Number.isFinite(consentedAt) && consentedAt <= now + 60_000 && now - consentedAt <= CONSENT_MAX_AGE_MS;
}

export type SegmentState =
  /** being written by the recorder */
  | 'recording'
  /** file closed, waiting for Deepgram */
  | 'closed'
  /** Deepgram answered: audio deleted, text kept locally until our server stores it */
  | 'transcribed'
  /** text stored on the server, local text deleted: nothing of it is left on the phone */
  | 'stored'
  /** the file could not be read (cut off by a crash, empty): deleted, skipped */
  | 'unusable';

export interface LocalSegment {
  index: number;
  /** wall-clock ms */
  startedAt: number;
  endedAt: number | null;
  state: SegmentState;
  attempts: number;
  /** wall-clock ms before which the pipeline does not retry this segment */
  nextAttemptAt: number;
}

export type RecordingState = 'recording' | 'paused' | 'stopped' | 'analyzed';

export interface LocalRecording {
  /** the server's match_recordings id */
  id: string;
  matchId: string;
  /** Clerk user who recorded (sign-out purges everything anyway) */
  userId: string;
  createdAt: number;
  consentedAt: number;
  state: RecordingState;
  segments: LocalSegment[];
  /** last pipeline error to show, as a code (never provider text with content) */
  lastError: PipelineError | null;
}

export type PipelineError = 'key_deepgram' | 'key_anthropic' | 'network' | 'server' | 'analysis';

/** Time to cut the current file. Never in the background (see the header). */
export function shouldRotate(segmentStartedAt: number, now: number, appActive: boolean): boolean {
  return appActive && now - segmentStartedAt >= SEGMENT_MS;
}

/** 30 s, 1 min, 2 min, … capped at 30 min. */
export function retryDelayMs(attempts: number): number {
  return Math.min(30_000 * 2 ** Math.max(0, attempts), 30 * 60_000);
}

export function afterFailure(seg: LocalSegment, now: number): LocalSegment {
  const attempts = seg.attempts + 1;
  return { ...seg, attempts, nextAttemptAt: now + retryDelayMs(attempts - 1) };
}

/** Segments the pipeline should send to Deepgram now. `force` (Retry button) ignores the backoff. */
export function segmentsToTranscribe(rec: LocalRecording, now: number, force = false): LocalSegment[] {
  if (rec.state !== 'stopped') return [];
  return rec.segments.filter((s) => s.state === 'closed' && (force || s.nextAttemptAt <= now));
}

export function segmentsToUpload(rec: LocalRecording): LocalSegment[] {
  return rec.segments.filter((s) => s.state === 'transcribed');
}

/** Every segment is either on the server or known unusable: ready for the analysis. */
export function readyForAnalysis(rec: LocalRecording): boolean {
  return (
    rec.state === 'stopped' &&
    rec.segments.length > 0 &&
    rec.segments.every((s) => s.state === 'stored' || s.state === 'unusable') &&
    rec.segments.some((s) => s.state === 'stored')
  );
}

/** Nothing of it is left on the phone and nothing more will happen to it. */
export function isFinished(rec: LocalRecording): boolean {
  if (rec.state === 'analyzed') return true;
  return rec.state === 'stopped' && rec.segments.every((s) => s.state === 'unusable');
}

/** The files a segment may have on disk in each state. */
export function filesOf(seg: LocalSegment): { audio: boolean; text: boolean } {
  return { audio: seg.state === 'recording' || seg.state === 'closed', text: seg.state === 'transcribed' };
}

export interface DeletionPlan {
  /** recordings to drop entirely: every file and the manifest entry */
  drop: { id: string; reason: 'expired' | 'finished' }[];
}

/**
 * What the launch sweep and the pipeline delete. Pure.
 * `activeId` is the recording the recorder is writing right now (never dropped as expired: the
 * 72-hour clock is for leftovers, and a live recording is ended by the match long before).
 */
export function deletionPlan(recordings: LocalRecording[], now: number, activeId: string | null): DeletionPlan {
  const drop: DeletionPlan['drop'] = [];
  for (const r of recordings) {
    if (r.id === activeId) continue;
    if (isFinished(r)) drop.push({ id: r.id, reason: 'finished' });
    else if (now - r.createdAt >= LEFTOVER_MAX_MS) drop.push({ id: r.id, reason: 'expired' });
  }
  return { drop };
}

/**
 * After the app was killed mid-recording: the open segment is closed at its last known time and the
 * recording counts as stopped. A new recording needs the table's consent again (R-C5).
 */
export function closeDangling(rec: LocalRecording, activeId: string | null, now: number): LocalRecording {
  if (rec.id === activeId || (rec.state !== 'recording' && rec.state !== 'paused')) return rec;
  return {
    ...rec,
    state: 'stopped',
    segments: rec.segments.map((s) => (s.state === 'recording' ? { ...s, state: 'closed', endedAt: s.endedAt ?? now } : s)),
  };
}

/** Leftovers to offer "Transcribe now / Delete" for on launch (REC-007). */
export function leftovers(recordings: LocalRecording[], activeId: string | null): LocalRecording[] {
  return recordings.filter((r) => r.id !== activeId && r.state === 'stopped' && !isFinished(r));
}

/** Total recorded time, pauses excluded. */
export function recordedMs(rec: LocalRecording, now: number): number {
  return rec.segments.reduce((sum, s) => sum + Math.max(0, (s.endedAt ?? now) - s.startedAt), 0);
}

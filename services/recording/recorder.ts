/**
 * M2 — the match recorder (REC-004, REC-005). One per app, independent of any screen, so closing a
 * sheet or the log never stops it.
 *
 * - Starts only from `start()`, which the "tell your table" screen calls after the deliberate tap.
 * - AAC mono, 16 kHz, 32 kbps (~14 MB an hour). A new local file about every 5 minutes, cut only
 *   while the app is in the foreground (services/recording/rules.ts explains why).
 * - Keeps recording with the screen locked: iOS background audio, Android microphone foreground
 *   service (expo-audio shows its notification for as long as a file is being written).
 * - Pause closes the current file; nothing is captured until Resume opens a new one.
 * - A call or another app taking the microphone ends the current file; the indicator then shows
 *   Paused and the player resumes by tapping it.
 * - Segment start/end times (never audio) are reported to our server as each file closes.
 *
 * Nothing here logs audio paths' contents, transcript text or keys.
 */
import { AppState, type AppStateStatus, Platform } from 'react-native';

import { apiFetch } from '@/services/api';
import { audioModule, nativeAudio } from '@/services/recording/native';
import { type LocalRecording, type LocalSegment, shouldRotate } from '@/services/recording/rules';
import { adoptAudio, deleteFile, dropRecording, getRecording, prepareRecordingDir, putRecording } from '@/services/recording/store';

export type RecorderPhase = 'idle' | 'starting' | 'recording' | 'paused' | 'stopping';

export interface RecorderSnapshot {
  phase: RecorderPhase;
  matchId: string | null;
  recordingId: string | null;
  /** wall-clock ms the current file started (recording only) */
  segmentStartedAt: number | null;
  /** recorded time in closed files */
  closedMs: number;
  /** wall-clock ms the pause started (paused only) */
  pausedAt: number | null;
  /** the microphone was taken away (call, another app), not a tap on Pause */
  interrupted: boolean;
  /** REC-006: another phone started recording this match, so this one stopped (files kept) */
  handedOffMatchId: string | null;
}

type TokenGetter = () => Promise<string | null | undefined>;

const IDLE: RecorderSnapshot = {
  phase: 'idle',
  matchId: null,
  recordingId: null,
  segmentStartedAt: null,
  closedMs: 0,
  pausedAt: null,
  interrupted: false,
  handedOffMatchId: null,
};

/** Options as expo-audio's native recorder takes them (already flattened per platform). */
function recordingOptions() {
  const common = { extension: '.m4a', sampleRate: 16000, numberOfChannels: 1, bitRate: 32000, isMeteringEnabled: false };
  if (Platform.OS === 'ios') {
    // 'aac ' = IOSOutputFormat.MPEG4AAC; 64 = AudioQuality.MEDIUM (plenty for speech at 16 kHz mono)
    return { ...common, outputFormat: 'aac ', audioQuality: 64 };
  }
  return { ...common, outputFormat: 'mpeg4', audioEncoder: 'aac' };
}

let snapshot: RecorderSnapshot = IDLE;
const listeners = new Set<(s: RecorderSnapshot) => void>();
let native: any = null;
let segmentIndex = 0;
let getToken: TokenGetter | null = null;
let tick: ReturnType<typeof setInterval> | null = null;
let appStateSub: { remove: () => void } | null = null;
let appActive = AppState.currentState === 'active';
let ops: Promise<unknown> = Promise.resolve();

function emit(next: Partial<RecorderSnapshot>) {
  snapshot = { ...snapshot, ...next };
  for (const l of listeners) l(snapshot);
}

export function getRecorderSnapshot(): RecorderSnapshot {
  return snapshot;
}

export function subscribeRecorder(listener: (s: RecorderSnapshot) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The recording being written right now, if any (the launch sweep and pipeline leave it alone). */
export const activeRecordingId = () => (snapshot.phase === 'idle' ? null : snapshot.recordingId);

/** One operation at a time: a double tap never opens two files. */
function serial<T>(fn: () => Promise<T>): Promise<T> {
  const next = ops.then(fn, fn);
  ops = next.catch(() => undefined);
  return next;
}

async function authed<T>(path: string, method: 'GET' | 'POST' | 'PATCH', body?: unknown): Promise<T> {
  const token = (await getToken?.()) ?? undefined;
  return apiFetch<T>(path, method, body, token);
}

function segmentsForServer(rec: LocalRecording) {
  return rec.segments.map((s) => ({
    index: s.index,
    started_at: new Date(s.startedAt).toISOString(),
    ended_at: s.endedAt ? new Date(s.endedAt).toISOString() : null,
  }));
}

/** Best effort: the pipeline sends the full list again before transcribing. */
async function reportSegments(rec: LocalRecording | null, status?: string) {
  if (!rec) return;
  try {
    await authed(`/api/matches/${rec.matchId}/recordings`, 'PATCH', {
      recording_id: rec.id,
      ...(status ? { status } : {}),
      segments: segmentsForServer(rec),
    });
  } catch {
    console.warn('[recorder] segment report failed', rec.id);
  }
}

async function openSegment(recordingId: string): Promise<void> {
  const Native = nativeAudio();
  if (!Native) throw new Error('unsupported');
  const index = segmentIndex++;
  native = new Native.AudioRecorder(recordingOptions());
  await native.prepareToRecordAsync();
  native.record();
  const startedAt = Date.now();
  const seg: LocalSegment = { index, startedAt, endedAt: null, state: 'recording', attempts: 0, nextAttemptAt: 0 };
  await putRecording(recordingId, (prev) => (prev ? { ...prev, state: 'recording', segments: [...prev.segments, seg] } : prev));
  emit({ phase: 'recording', segmentStartedAt: startedAt, pausedAt: null, interrupted: false });
}

/** Stops the current file and moves it into our folder. `keep = false` deletes it instead. */
async function closeSegment(recordingId: string, keep: boolean): Promise<LocalRecording | null> {
  const rec = native;
  native = null;
  const endedAt = Date.now();
  let uri: string | null = null;
  if (rec) {
    try {
      await rec.stop();
      uri = rec.uri ?? null;
    } catch {
      uri = rec.uri ?? null;
    }
    try {
      rec.release?.();
    } catch {
      // already released
    }
  }
  const current = await getRecording(recordingId);
  const open = current?.segments.find((s) => s.state === 'recording');
  if (!open) {
    if (uri) await deleteFile(uri).catch(() => undefined);
    return current;
  }
  let state: LocalSegment['state'] = 'closed';
  if (!uri || !keep) {
    state = 'unusable';
    if (uri) await deleteFile(uri).catch(() => undefined);
  } else {
    try {
      await adoptAudio(uri, recordingId, open.index);
    } catch {
      state = 'unusable';
      await deleteFile(uri).catch(() => undefined);
    }
  }
  const closedMs = snapshot.closedMs + (endedAt - open.startedAt);
  emit({ closedMs, segmentStartedAt: null });
  return putRecording(recordingId, (prev) =>
    prev
      ? {
          ...prev,
          segments: prev.segments.map((s) => (s.index === open.index ? { ...s, endedAt, state } : s)),
        }
      : prev,
  );
}

async function setRecordingMode(on: boolean) {
  const audio = audioModule();
  if (!audio) return;
  await audio.setAudioModeAsync(
    on
      ? {
          // iOS refuses allowsRecording / shouldPlayInBackground unless playsInSilentMode is true
          // (expo-audio validateAudioMode); without it every start failed as "microphone".
          playsInSilentMode: true,
          allowsRecording: true,
          allowsBackgroundRecording: true,
          shouldPlayInBackground: true,
          interruptionMode: 'doNotMix',
        }
      : { allowsRecording: false, allowsBackgroundRecording: false, shouldPlayInBackground: false },
  );
}

const HANDOFF_CHECK_MS = 30_000;
let lastHandOffCheck = 0;

/**
 * REC-006: is this phone still the one recording the match? The server marks a recording
 * `handed_off` when another phone starts one for the same match. Runs outside the operation queue
 * so a slow network never delays a file cut.
 */
export async function checkHandOff(force = false): Promise<void> {
  const id = snapshot.recordingId;
  const matchId = snapshot.matchId;
  if (!id || !matchId || (snapshot.phase !== 'recording' && snapshot.phase !== 'paused')) return;
  if (!force && Date.now() - lastHandOffCheck < HANDOFF_CHECK_MS) return;
  lastHandOffCheck = Date.now();
  try {
    const res = await authed<{ data: { id: string; status: string }[] }>(`/api/matches/${matchId}/recordings`, 'GET');
    const mine = res.data.find((r) => r.id === id);
    if (mine && mine.status === 'handed_off' && snapshot.recordingId === id) {
      await stopRecording();
      emit({ handedOffMatchId: matchId });
    }
  } catch {
    // offline: check again next time
  }
}

function startWatching() {
  stopWatching();
  lastHandOffCheck = Date.now();
  tick = setInterval(() => {
    void serial(onTick);
    void checkHandOff();
  }, 2000);
  appStateSub = AppState.addEventListener('change', (s: AppStateStatus) => {
    appActive = s === 'active';
    if (appActive) void serial(onTick); // a cut deferred while locked happens now
  });
}

function stopWatching() {
  if (tick) clearInterval(tick);
  tick = null;
  appStateSub?.remove();
  appStateSub = null;
}

async function onTick(): Promise<void> {
  const id = snapshot.recordingId;
  if (snapshot.phase !== 'recording' || !id || !native) return;
  let isRecording = true;
  try {
    isRecording = !!native.getStatus?.().isRecording;
  } catch {
    isRecording = false;
  }
  if (!isRecording) {
    // Interrupted: close what we have, show Paused; the player resumes with a tap.
    const rec = await closeSegment(id, true);
    await putRecording(id, (prev) => (prev ? { ...prev, state: 'paused' } : prev));
    emit({ phase: 'paused', pausedAt: Date.now(), interrupted: true });
    void reportSegments(rec);
    return;
  }
  if (snapshot.segmentStartedAt && shouldRotate(snapshot.segmentStartedAt, Date.now(), appActive)) {
    const rec = await closeSegment(id, true);
    void reportSegments(rec);
    await openSegment(id);
  }
}

// ─── Public API ──────────────────────────────────────────────────────────────

/**
 * `step` says where a failed start stopped and `detail` carries the native / HTTP error text (never
 * audio, transcript text or keys), so a failure on a real phone can be diagnosed from the screen.
 */
export type StartResult =
  | { ok: true }
  | {
      ok: false;
      reason: 'busy' | 'unsupported' | 'server' | 'microphone';
      step?: 'server' | 'files' | 'audio_mode' | 'open';
      detail?: string;
    };

function errorText(e: unknown): string {
  const err = e as { code?: unknown; status?: unknown; message?: unknown } | null;
  const parts = [err?.code, err?.status, err?.message ?? (typeof e === 'string' ? e : null)]
    .filter((x) => x !== undefined && x !== null && x !== '')
    .map(String);
  return (parts.join(' · ') || 'unknown error').slice(0, 300);
}

/**
 * Starts recording a match: creates the server row (consent time), then opens the first file.
 * Call only after the "Record this match?" box was ticked (R-C4) and permissions are granted.
 * `consentedAt` is when the box was ticked (default now); the server accepts it within 10 minutes.
 */
export function startRecording(input: {
  matchId: string;
  userId: string;
  getToken: TokenGetter;
  consentedAt?: number;
}): Promise<StartResult> {
  return serial(async () => {
    if (snapshot.phase !== 'idle') return { ok: false, reason: 'busy' } as const;
    if (!nativeAudio()) return { ok: false, reason: 'unsupported' } as const;
    getToken = input.getToken;
    emit({ ...IDLE, phase: 'starting', matchId: input.matchId, handedOffMatchId: null });
    const consentedAt = input.consentedAt ?? Date.now();
    let id: string;
    try {
      const res = await authed<{ data: { id: string } }>(`/api/matches/${input.matchId}/recordings`, 'POST', {
        consented_at: new Date(consentedAt).toISOString(),
      });
      id = res.data.id;
    } catch (e) {
      console.warn('[recorder] start failed at server:', errorText(e));
      emit(IDLE);
      return { ok: false, reason: 'server', step: 'server', detail: errorText(e) } as const;
    }
    let step: 'files' | 'audio_mode' | 'open' = 'files';
    try {
      await prepareRecordingDir(id);
      await putRecording(id, () => ({
        id,
        matchId: input.matchId,
        userId: input.userId,
        createdAt: consentedAt,
        consentedAt,
        state: 'recording',
        segments: [],
        lastError: null,
      }));
      segmentIndex = 0;
      emit({ recordingId: id });
      step = 'audio_mode';
      await setRecordingMode(true);
      step = 'open';
      await openSegment(id);
    } catch (e) {
      const detail = errorText(e);
      console.warn(`[recorder] start failed at ${step}:`, detail);
      // Nothing usable was captured: undo everything, server row included.
      try {
        native?.release?.();
      } catch {
        // already released
      }
      native = null;
      await dropRecording(id).catch(() => undefined);
      await authed(`/api/matches/${input.matchId}/recordings`, 'PATCH', { recording_id: id, status: 'cancelled' }).catch(
        () => undefined,
      );
      await setRecordingMode(false).catch(() => undefined);
      emit(IDLE);
      return { ok: false, reason: 'microphone', step, detail } as const;
    }
    startWatching();
    return { ok: true } as const;
  });
}

export function pauseRecording(): Promise<void> {
  return serial(async () => {
    const id = snapshot.recordingId;
    if (snapshot.phase !== 'recording' || !id) return;
    const rec = await closeSegment(id, true);
    await putRecording(id, (prev) => (prev ? { ...prev, state: 'paused' } : prev));
    emit({ phase: 'paused', pausedAt: Date.now(), interrupted: false });
    void reportSegments(rec);
  });
}

export function resumeRecording(): Promise<boolean> {
  return serial(async () => {
    const id = snapshot.recordingId;
    if (snapshot.phase !== 'paused' || !id) return false;
    try {
      await setRecordingMode(true);
      await openSegment(id);
      return true;
    } catch (e) {
      console.warn('[recorder] resume failed:', errorText(e));
      native = null;
      return false;
    }
  });
}

/** Ends the recording and keeps its files for transcription. */
export function stopRecording(): Promise<void> {
  return serial(async () => {
    const id = snapshot.recordingId;
    if (snapshot.phase === 'idle' || !id) return;
    emit({ phase: 'stopping' });
    stopWatching();
    await closeSegment(id, true);
    const rec = await putRecording(id, (prev) => (prev ? { ...prev, state: 'stopped' } : prev));
    await setRecordingMode(false).catch(() => undefined);
    emit(IDLE);
    void reportSegments(rec);
  });
}

/** "Stop and delete" / abandoned match: every file of this recording is deleted now. */
export function cancelRecording(opts: { tellServer?: boolean } = {}): Promise<void> {
  return serial(async () => {
    const id = snapshot.recordingId;
    const matchId = snapshot.matchId;
    if (snapshot.phase === 'idle' || !id) return;
    stopWatching();
    await closeSegment(id, false);
    await dropRecording(id);
    await setRecordingMode(false).catch(() => undefined);
    emit(IDLE);
    if (opts.tellServer !== false && matchId) {
      await authed(`/api/matches/${matchId}/recordings`, 'PATCH', { recording_id: id, status: 'cancelled' }).catch(
        () => undefined,
      );
    }
  });
}

/** The match this phone is recording ended (completed): stop and keep. Abandoned: stop and delete. */
export async function endRecordingForMatch(matchId: string, how: 'completed' | 'abandoned'): Promise<void> {
  if (snapshot.matchId !== matchId || snapshot.phase === 'idle') return;
  if (how === 'abandoned') await cancelRecording();
  else await stopRecording();
}

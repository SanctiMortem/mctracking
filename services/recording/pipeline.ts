/**
 * M2 — from "match ended" to "draft ready" on the recording phone (TRN-001, TRN-002, ANL-004).
 *
 * Steps, each resumable and never paid for twice once its result is stored:
 *  1. Report segment times; status → transcribing.
 *  2. Each audio file → Deepgram with the player's key. On success the text is written locally, the
 *     AUDIO IS DELETED at once (R-D1), the text is sent to our server, then the local text goes too.
 *     Network / rate-limit / server errors back off and retry; a rejected key stops and asks for a
 *     new key; a file Deepgram cannot read is deleted and skipped.
 *  3. When every segment is on the server: status → analyzing; transcript + match log → Claude with
 *     the player's key; the draft recap is stored; nothing of the recording is left on the phone.
 *
 * Errors are reported as codes (`PipelineError`), never with provider text or content.
 */
import i18n from 'i18next';

import type { TranscriptUtterance } from '@/db/schema';
import { apiFetch } from '@/services/api';
import { getAiKey } from '@/services/labs/aiKeys';
import type { RecapInput } from '@/services/recordings';
import { type Play, applyCorrections } from '@/services/recording/plays';
import { checkContext } from '@/services/labs/rulesCheck';
import { runRulesCheck } from '@/services/labs/rulesCheckRun';
import { runAnalysis } from '@/services/recording/analysis';
import { buildKeyterms, transcribeSegment, type Uploader } from '@/services/recording/deepgram';
import { fileSystemModule } from '@/services/recording/native';
import { activeRecordingId } from '@/services/recording/recorder';
import {
  type LocalRecording,
  type PipelineError,
  afterFailure,
  deletionPlan,
  readyForAnalysis,
  segmentsToTranscribe,
  segmentsToUpload,
} from '@/services/recording/rules';
import {
  audioPath,
  deleteAudio,
  deleteText,
  dropRecording,
  listRecordings,
  putRecording,
  readText,
  writeText,
} from '@/services/recording/store';

type TokenGetter = () => Promise<string | null | undefined>;

export type PipelineStep = 'transcribing' | 'analyzing' | 'done' | 'waiting' | 'error';

export interface PipelineProgress {
  step: PipelineStep;
  segmentsDone: number;
  segmentsTotal: number;
  error: PipelineError | null;
}

const running = new Map<string, Promise<PipelineProgress>>();
const progressListeners = new Set<(matchId: string, p: PipelineProgress) => void>();

export function subscribePipeline(fn: (matchId: string, p: PipelineProgress) => void): () => void {
  progressListeners.add(fn);
  return () => progressListeners.delete(fn);
}

function report(matchId: string, p: PipelineProgress) {
  for (const l of progressListeners) l(matchId, p);
}

export function progressOf(rec: LocalRecording | null): PipelineProgress {
  if (!rec) return { step: 'done', segmentsDone: 0, segmentsTotal: 0, error: null };
  const total = rec.segments.length;
  const done = rec.segments.filter((s) => s.state === 'stored' || s.state === 'unusable').length;
  if (rec.lastError) return { step: 'error', segmentsDone: done, segmentsTotal: total, error: rec.lastError };
  if (rec.state === 'analyzed') return { step: 'done', segmentsDone: done, segmentsTotal: total, error: null };
  if (readyForAnalysis(rec)) return { step: 'analyzing', segmentsDone: done, segmentsTotal: total, error: null };
  return { step: 'transcribing', segmentsDone: done, segmentsTotal: total, error: null };
}

/** expo-file-system's binary upload: streams the file from disk, the body never passes through JS. */
const upload: Uploader = async (url, fileUri, headers) => {
  const fs = fileSystemModule();
  if (!fs) throw new Error('unsupported');
  const res = await fs.uploadAsync(url, fileUri, {
    httpMethod: 'POST',
    uploadType: fs.FileSystemUploadType.BINARY_CONTENT,
    headers,
  });
  return { status: res.status, body: res.body };
};

const setError = (id: string, error: PipelineError | null) =>
  putRecording(id, (prev) => (prev ? { ...prev, lastError: error } : prev));

/** Applies the deletion rules (72 h, finished) to everything stored; returns what is left. */
export async function sweepLocal(now = Date.now()): Promise<LocalRecording[]> {
  const all = await listRecordings();
  const plan = deletionPlan(all, now, activeRecordingId());
  for (const d of plan.drop) await dropRecording(d.id);
  const gone = new Set(plan.drop.map((d) => d.id));
  return all.filter((r) => !gone.has(r.id));
}

export async function localRecordingsForMatch(matchId: string): Promise<LocalRecording[]> {
  return (await listRecordings()).filter((r) => r.matchId === matchId);
}

/** Abandoned match or "Delete audio": every local file for the match goes, and the server is told. */
export async function deleteLocalForMatch(matchId: string, getToken?: TokenGetter): Promise<void> {
  for (const rec of await localRecordingsForMatch(matchId)) {
    if (rec.id === activeRecordingId()) continue;
    await dropRecording(rec.id);
    if (getToken) {
      const token = (await getToken()) ?? undefined;
      await apiFetch(`/api/matches/${matchId}/recordings`, 'PATCH', { recording_id: rec.id, status: 'cancelled' }, token).catch(
        () => undefined,
      );
    }
  }
}

async function processOne(rec0: LocalRecording, getToken: TokenGetter, force: boolean): Promise<PipelineProgress> {
  const id = rec0.id;
  const matchId = rec0.matchId;
  const token = async () => (await getToken()) ?? undefined;
  let rec: LocalRecording | null = await setError(id, null);
  if (!rec) return progressOf(null);
  report(matchId, progressOf(rec));

  // 1. Segment times + status (idempotent).
  try {
    await apiFetch(
      `/api/matches/${matchId}/recordings`,
      'PATCH',
      {
        recording_id: id,
        status: 'transcribing',
        segments: rec.segments.map((s) => ({
          index: s.index,
          started_at: new Date(s.startedAt).toISOString(),
          ended_at: s.endedAt ? new Date(s.endedAt).toISOString() : null,
        })),
      },
      await token(),
    );
  } catch (e) {
    const status = (e as { status?: number }).status;
    // 404: the server forgot this recording (cancelled elsewhere): nothing may stay here.
    if (status === 404) {
      await dropRecording(id);
      return progressOf(null);
    }
    rec = await setError(id, 'network');
    return progressOf(rec);
  }

  // Keyterms need the decks; the same input feeds the analysis.
  let input: RecapInput;
  try {
    input = (await apiFetch<{ data: RecapInput }>(`/api/matches/${matchId}/recap-input`, 'GET', undefined, await token())).data;
  } catch {
    rec = await setError(id, 'network');
    return progressOf(rec);
  }

  // 2a. Text already transcribed but not yet stored on the server.
  for (const seg of segmentsToUpload(rec)) {
    const ok = await storeText(rec, seg.index, await token());
    if (!ok) return progressOf(await setError(id, 'server'));
  }

  // 2b. Audio → Deepgram.
  rec = (await listRecordings()).find((r) => r.id === id) ?? null;
  if (!rec) return progressOf(null);
  const todo = segmentsToTranscribe(rec, Date.now(), force);
  if (todo.length > 0) {
    const key = await getAiKey('deepgram');
    if (!key) return progressOf(await setError(id, 'key_deepgram'));
    const keyterms = buildKeyterms(input.players);
    for (const seg of todo) {
      const result = await transcribeSegment({
        fileUri: audioPath(id, seg.index),
        key,
        keyterms,
        segmentStartedAtMs: seg.startedAt,
        recordingId: id,
        upload,
      });
      if (result.ok) {
        await writeText(id, seg.index, result.utterances);
        await deleteAudio(id, seg.index); // R-D1: the audio is gone the moment its text exists
        rec = await putRecording(id, (prev) =>
          prev ? { ...prev, segments: prev.segments.map((s) => (s.index === seg.index ? { ...s, state: 'transcribed' } : s)) } : prev,
        );
        if (!rec) return progressOf(null);
        report(matchId, progressOf(rec));
        const ok = await storeText(rec, seg.index, await token());
        if (!ok) return progressOf(await setError(id, 'server'));
      } else if (result.kind === 'unusable') {
        await deleteAudio(id, seg.index);
        rec = await putRecording(id, (prev) =>
          prev ? { ...prev, segments: prev.segments.map((s) => (s.index === seg.index ? { ...s, state: 'unusable' } : s)) } : prev,
        );
      } else {
        rec = await putRecording(id, (prev) =>
          prev ? { ...prev, segments: prev.segments.map((s) => (s.index === seg.index ? afterFailure(s, Date.now()) : s)) } : prev,
        );
        return progressOf(await setError(id, result.kind === 'key' ? 'key_deepgram' : 'network'));
      }
    }
  }

  rec = (await listRecordings()).find((r) => r.id === id) ?? null;
  if (!rec) return progressOf(null);
  if (rec.segments.every((s) => s.state === 'unusable')) {
    // Nothing could be transcribed (e.g. the app was killed in the first minutes): nothing to keep.
    await apiFetch(`/api/matches/${matchId}/recordings`, 'PATCH', { recording_id: id, status: 'failed' }, await token()).catch(
      () => undefined,
    );
    await dropRecording(id);
    return { step: 'error', segmentsDone: 0, segmentsTotal: rec.segments.length, error: 'analysis' };
  }
  if (!readyForAnalysis(rec)) return { ...progressOf(rec), step: 'waiting' };

  // 3. Analysis with the player's Claude key.
  report(matchId, progressOf(rec));
  const claude = await getAiKey('anthropic');
  if (!claude) return progressOf(await setError(id, 'key_anthropic'));
  await apiFetch(`/api/matches/${matchId}/recordings`, 'PATCH', { recording_id: id, status: 'analyzing' }, await token()).catch(
    () => undefined,
  );
  let utterances: TranscriptUtterance[];
  try {
    utterances = (
      await apiFetch<{ data: { utterances: TranscriptUtterance[] } }>(`/api/matches/${matchId}/transcripts`, 'GET', undefined, await token())
    ).data.utterances;
  } catch {
    return progressOf(await setError(id, 'network'));
  }
  const language = i18n.language?.startsWith('es') ? 'es' : 'en';
  const result = await runAnalysis(claude, input, utterances, language);
  if (!result.ok) {
    return progressOf(await setError(id, result.kind === 'key' ? 'key_anthropic' : result.kind === 'retry' ? 'network' : 'analysis'));
  }
  // What the official rules say about each debate. Optional: when it fails the recap is saved without
  // it and the match screen offers "Check with the rules".
  const debates = result.recap.rules_debates;
  if (debates.length > 0) {
    const lines = applyCorrections({ plays: (result.recap.plays ?? []) as Play[], speakers: [], annotations: [] }, []).plays;
    const checked = await runRulesCheck(debates, checkContext(input, lines, result.recap.annotations), language, getToken).catch(() => null);
    if (checked?.ok) result.recap.rules_debates = debates.map((d, i) => (checked.rulings[i] ? { ...d, ruling: checked.rulings[i] } : d));
  }
  try {
    await apiFetch(`/api/matches/${matchId}/narration`, 'PUT', result.recap, await token());
  } catch {
    return progressOf(await setError(id, 'server'));
  }
  // Nothing of this recording remains on the phone.
  rec = await putRecording(id, (prev) => (prev ? { ...prev, state: 'analyzed' } : prev));
  await dropRecording(id);
  return { step: 'done', segmentsDone: rec?.segments.length ?? 0, segmentsTotal: rec?.segments.length ?? 0, error: null };
}

async function storeText(rec: LocalRecording, index: number, token: string | undefined): Promise<boolean> {
  const utterances = await readText(rec.id, index);
  if (!utterances) {
    // Text lost (cache cleared): the audio is gone too, so the segment cannot come back.
    await putRecording(rec.id, (prev) =>
      prev ? { ...prev, segments: prev.segments.map((s) => (s.index === index ? { ...s, state: 'unusable' } : s)) } : prev,
    );
    return true;
  }
  try {
    await apiFetch(
      `/api/matches/${rec.matchId}/transcripts`,
      'POST',
      { recording_id: rec.id, segment_index: index, utterances },
      token,
    );
  } catch {
    return false;
  }
  await deleteText(rec.id, index);
  await putRecording(rec.id, (prev) =>
    prev ? { ...prev, segments: prev.segments.map((s) => (s.index === index ? { ...s, state: 'stored' } : s)) } : prev,
  );
  return true;
}

/**
 * Runs the pipeline for every stopped recording of a match on this phone. Safe to call often: a run
 * already going for the match is joined, not repeated. `force` (Retry) ignores the backoff.
 */
export function processMatch(matchId: string, getToken: TokenGetter, force = false): Promise<PipelineProgress> {
  const existing = running.get(matchId);
  if (existing) return existing;
  const run = (async () => {
    await sweepLocal();
    const recs = (await localRecordingsForMatch(matchId)).filter((r) => r.state === 'stopped' && r.id !== activeRecordingId());
    let last: PipelineProgress = progressOf(null);
    for (const rec of recs) {
      last = await processOne(rec, getToken, force);
      report(matchId, last);
    }
    return last;
  })().finally(() => running.delete(matchId));
  running.set(matchId, run);
  return run;
}

import {
  LEFTOVER_MAX_MS,
  type LocalRecording,
  type LocalSegment,
  SEGMENT_MS,
  afterFailure,
  closeDangling,
  deletionPlan,
  filesOf,
  leftovers,
  readyForAnalysis,
  recordedMs,
  retryDelayMs,
  segmentsToTranscribe,
  shouldRotate,
} from '@/services/recording/rules';

const seg = (index: number, state: LocalSegment['state'], extra: Partial<LocalSegment> = {}): LocalSegment => ({
  index,
  startedAt: index * SEGMENT_MS,
  endedAt: (index + 1) * SEGMENT_MS,
  state,
  attempts: 0,
  nextAttemptAt: 0,
  ...extra,
});
const rec = (extra: Partial<LocalRecording> = {}): LocalRecording => ({
  id: 'r1',
  matchId: 'm1',
  userId: 'u1',
  createdAt: 0,
  consentedAt: 0,
  state: 'stopped',
  segments: [seg(0, 'closed')],
  lastError: null,
  ...extra,
});

describe('chunking', () => {
  it('cuts a new file every 5 minutes while the app is open', () => {
    expect(shouldRotate(0, SEGMENT_MS - 1, true)).toBe(false);
    expect(shouldRotate(0, SEGMENT_MS, true)).toBe(true);
  });

  it('never cuts while the app is in the background (screen locked)', () => {
    expect(shouldRotate(0, SEGMENT_MS * 6, false)).toBe(false);
  });

  it('counts recorded time without pauses', () => {
    const r = rec({ segments: [seg(0, 'closed', { startedAt: 0, endedAt: 1000 }), seg(1, 'closed', { startedAt: 5000, endedAt: 6000 })] });
    expect(recordedMs(r, 10_000)).toBe(2000);
  });
});

describe('retry', () => {
  it('backs off 30 s, 1 min, 2 min … up to 30 min', () => {
    expect(retryDelayMs(0)).toBe(30_000);
    expect(retryDelayMs(1)).toBe(60_000);
    expect(retryDelayMs(2)).toBe(120_000);
    expect(retryDelayMs(20)).toBe(30 * 60_000);
  });

  it('a failed segment waits for its backoff unless Retry is pressed', () => {
    const failed = afterFailure(seg(0, 'closed'), 1000);
    expect(failed.attempts).toBe(1);
    expect(failed.nextAttemptAt).toBe(31_000);
    const r = rec({ segments: [failed] });
    expect(segmentsToTranscribe(r, 2000)).toHaveLength(0);
    expect(segmentsToTranscribe(r, 31_000)).toHaveLength(1);
    expect(segmentsToTranscribe(r, 2000, true)).toHaveLength(1);
  });

  it('a recording still running is never transcribed', () => {
    expect(segmentsToTranscribe(rec({ state: 'recording' }), 1e12, true)).toHaveLength(0);
  });

  it('is ready for analysis once every segment is stored or unusable', () => {
    expect(readyForAnalysis(rec({ segments: [seg(0, 'stored'), seg(1, 'transcribed')] }))).toBe(false);
    expect(readyForAnalysis(rec({ segments: [seg(0, 'stored'), seg(1, 'unusable')] }))).toBe(true);
    expect(readyForAnalysis(rec({ segments: [seg(0, 'unusable')] }))).toBe(false);
  });
});

describe('deletion rules', () => {
  it('after a successful transcription the segment has no audio file left', () => {
    expect(filesOf(seg(0, 'closed'))).toEqual({ audio: true, text: false });
    expect(filesOf(seg(0, 'transcribed'))).toEqual({ audio: false, text: true });
    expect(filesOf(seg(0, 'stored'))).toEqual({ audio: false, text: false });
  });

  it('deletes leftovers 72 hours after the recording started, without asking', () => {
    const r = rec({ createdAt: 0 });
    expect(deletionPlan([r], LEFTOVER_MAX_MS - 1, null).drop).toEqual([]);
    expect(deletionPlan([r], LEFTOVER_MAX_MS, null).drop).toEqual([{ id: 'r1', reason: 'expired' }]);
  });

  it('never drops the recording being written right now', () => {
    expect(deletionPlan([rec({ state: 'recording' })], LEFTOVER_MAX_MS * 2, 'r1').drop).toEqual([]);
  });

  it('drops finished recordings at once', () => {
    expect(deletionPlan([rec({ state: 'analyzed' })], 1, null).drop).toEqual([{ id: 'r1', reason: 'finished' }]);
  });

  it('closes a recording the app was killed in, and offers it as a leftover', () => {
    const r = rec({ state: 'recording', segments: [seg(0, 'recording', { endedAt: null })] });
    const closed = closeDangling(r, null, 123);
    expect(closed.state).toBe('stopped');
    expect(closed.segments[0]).toMatchObject({ state: 'closed', endedAt: 123 });
    expect(leftovers([closed], null)).toHaveLength(1);
    expect(closeDangling(r, 'r1', 123)).toBe(r);
  });
});

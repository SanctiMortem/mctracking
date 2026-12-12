/**
 * Deletion points, end to end on a fake phone: after a successful transcription (before the text
 * even reaches our server), on cancel, after 72 hours on launch, and on sign-out.
 */
import { makeFakeFs } from './fakeFs';

const mockFs = makeFakeFs();
let mockSeq = 0;
class MockRecorder {
  uri: string | null = null;
  private recording = false;
  async prepareToRecordAsync() {
    mockSeq += 1;
    this.uri = `file:///cache/Audio/rec-${mockSeq}.m4a`;
  }
  record() {
    this.recording = true;
    mockFs.files.set(this.uri!, 'AUDIO');
  }
  async stop() {
    this.recording = false;
  }
  getStatus() {
    return { isRecording: this.recording };
  }
  release() {}
}

jest.mock('@/services/recording/native', () => ({
  fileSystemModule: () => mockFs,
  audioModule: () => ({ setAudioModeAsync: jest.fn(async () => undefined) }),
  nativeAudio: () => ({ AudioRecorder: MockRecorder }),
  recordingSupported: () => true,
}));
const mockApiFetch = jest.fn();
jest.mock('@/services/api', () => ({ apiFetch: (...args: unknown[]) => mockApiFetch(...args) }));
jest.mock('@/services/labs/aiKeys', () => ({ getAiKey: jest.fn(async (p: string) => (p === 'deepgram' ? 'dg-key' : 'sk-ant-key')) }));
jest.mock('i18next', () => ({ language: 'en' }));

import { runLaunchSweep } from '@/services/recording/launch';
import { processMatch } from '@/services/recording/pipeline';
import { purgeRecordingData } from '@/services/recording/purge';
import { cancelRecording, checkHandOff, getRecorderSnapshot, startRecording, stopRecording } from '@/services/recording/recorder';
import { LEFTOVER_MAX_MS } from '@/services/recording/rules';
import { listRecordings } from '@/services/recording/store';

const getToken = async () => 'clerk-token';
const audioFiles = () => [...mockFs.files.keys()].filter((f) => f.endsWith('.m4a'));
const textFiles = () => [...mockFs.files.keys()].filter((f) => /seg-\d+\.json$/.test(f));

const recapInput = {
  match: { id: 'm1', createdAt: new Date().toISOString(), endedAt: null, status: 'completed' },
  result: null,
  players: [{ participationId: 'p1', player: 'Gabo', deck: 'd', commanders: ['Kambal'], colors: [], decklist: [] }],
  events: [],
};

beforeEach(async () => {
  mockApiFetch.mockReset();
  mockApiFetch.mockImplementation(async (path: string, method: string) => {
    if (path.endsWith('/recordings') && method === 'POST') return { data: { id: `rec-${Math.random().toString(36).slice(2, 10)}` } };
    if (path.endsWith('/recap-input')) return { data: recapInput };
    if (path.endsWith('/transcripts') && method === 'GET') return { data: { utterances: [] } };
    return { data: {} };
  });
  mockFs.uploadAsync.mockReset();
  await purgeRecordingData();
});

async function recordOneMatch(matchId = 'm1') {
  const r = await startRecording({ matchId, userId: 'u1', getToken });
  expect(r).toEqual({ ok: true });
  await stopRecording();
  expect(audioFiles()).toHaveLength(1);
}

describe('deletion points', () => {
  it('deletes the audio as soon as Deepgram returns, before the text is sent to our server', async () => {
    await recordOneMatch();
    let audioWhenTextSent: string[] | null = null;
    mockFs.uploadAsync.mockResolvedValue({
      status: 200,
      body: JSON.stringify({ results: { utterances: [{ start: 0, end: 1, speaker: 0, transcript: 'I attack' }] } }),
    });
    mockApiFetch.mockImplementation(async (path: string, method: string) => {
      if (path.endsWith('/recap-input')) return { data: recapInput };
      if (path.endsWith('/transcripts') && method === 'POST') {
        audioWhenTextSent = audioFiles();
        return { data: { stored: true } };
      }
      if (path.endsWith('/transcripts') && method === 'GET') return { data: { utterances: [] } };
      return { data: {} };
    });
    // Claude fails here on purpose: the point is what is left on the phone after transcription.
    global.fetch = jest.fn(async () => ({ ok: false, status: 500 })) as unknown as typeof fetch;

    await processMatch('m1', getToken);

    expect(audioWhenTextSent).toEqual([]);
    expect(audioFiles()).toEqual([]);
    expect(textFiles()).toEqual([]); // stored on the server, so the local copy went too
    // The upload went to Deepgram with the opt-out and the Deepgram key only.
    const [url, , options] = mockFs.uploadAsync.mock.calls[0];
    expect(new URL(url).hostname).toBe('api.deepgram.com');
    expect(new URL(url).searchParams.get('mip_opt_out')).toBe('true');
    expect(options.headers.Authorization).toBe('Token dg-key');
    // Our server never got a key or audio.
    for (const call of mockApiFetch.mock.calls) expect(JSON.stringify(call[2] ?? {})).not.toMatch(/dg-key|sk-ant-key|AUDIO/);
  });

  it('keeps the audio for a retry when Deepgram cannot be reached', async () => {
    await recordOneMatch();
    mockFs.uploadAsync.mockRejectedValue(new Error('offline'));
    const p = await processMatch('m1', getToken);
    expect(p.error).toBe('network');
    expect(audioFiles()).toHaveLength(1);
    const [rec] = await listRecordings();
    expect(rec.segments[0]).toMatchObject({ state: 'closed', attempts: 1 });
  });

  it('a draft saved means nothing of the recording is left on the phone', async () => {
    await recordOneMatch();
    mockFs.uploadAsync.mockResolvedValue({ status: 200, body: JSON.stringify({ results: { utterances: [] } }) });
    const analysis = {
      speakers: [],
      events: [],
      headline: 'h',
      narrative: 'n',
      key_moments: [],
      rules_debates: [],
    };
    global.fetch = jest.fn(async (url: string, init: { headers: Record<string, string> }) => {
      expect(url).toBe('https://api.anthropic.com/v1/messages');
      expect(init.headers['x-api-key']).toBe('sk-ant-key');
      return { ok: true, status: 200, json: async () => ({ content: [{ type: 'text', text: JSON.stringify(analysis) }] }) };
    }) as unknown as typeof fetch;
    const p = await processMatch('m1', getToken);
    expect(p.step).toBe('done');
    expect(await listRecordings()).toEqual([]);
    expect([...mockFs.files.keys()].filter((f) => f.includes('match-recordings/rec'))).toEqual([]);
    expect(mockApiFetch.mock.calls.some(([path, method]) => path.endsWith('/narration') && method === 'PUT')).toBe(true);
  });

  it('cancel deletes every file of the recording at once, without any upload', async () => {
    await startRecording({ matchId: 'm1', userId: 'u1', getToken });
    expect(audioFiles()).toHaveLength(1); // the file being written
    await cancelRecording();
    expect(audioFiles()).toEqual([]);
    expect(await listRecordings()).toEqual([]);
    expect(mockFs.uploadAsync).not.toHaveBeenCalled();
    expect(mockApiFetch.mock.calls.some(([, , body]) => (body as { status?: string })?.status === 'cancelled')).toBe(true);
  });

  it('deletes leftovers older than 72 hours on launch, and offers younger ones', async () => {
    await recordOneMatch();
    const [rec] = await listRecordings();
    expect(await runLaunchSweep('u1', rec.createdAt + LEFTOVER_MAX_MS - 1000)).toHaveLength(1);
    expect(await runLaunchSweep('u1', rec.createdAt + LEFTOVER_MAX_MS)).toEqual([]);
    expect(audioFiles()).toEqual([]);
    expect(await listRecordings()).toEqual([]);
  });

  it('sign-out leaves no audio or transcript text on the phone, even mid-recording', async () => {
    await recordOneMatch('m1');
    await startRecording({ matchId: 'm2', userId: 'u1', getToken });
    expect(audioFiles()).toHaveLength(2);
    await purgeRecordingData();
    expect([...mockFs.files.keys()]).toEqual([]);
    expect(await listRecordings()).toEqual([]);
  });

  it('stops and keeps its files when another phone takes over the match (REC-006)', async () => {
    await startRecording({ matchId: 'm1', userId: 'u1', getToken });
    const id = getRecorderSnapshot().recordingId;
    mockApiFetch.mockImplementation(async (path: string, method: string) =>
      path.endsWith('/recordings') && method === 'GET' ? { data: [{ id, status: 'handed_off', mine: true }] } : { data: {} },
    );
    await checkHandOff(true);
    expect(getRecorderSnapshot()).toMatchObject({ phase: 'idle', handedOffMatchId: 'm1' });
    const [rec] = await listRecordings();
    expect(rec.state).toBe('stopped');
    expect(audioFiles()).toHaveLength(1); // kept for upload at match end
  });

  it('keeps recording while the server still says recording', async () => {
    await startRecording({ matchId: 'm1', userId: 'u1', getToken });
    const id = getRecorderSnapshot().recordingId;
    mockApiFetch.mockImplementation(async () => ({ data: [{ id, status: 'recording', mine: true }] }));
    await checkHandOff(true);
    expect(getRecorderSnapshot().phase).toBe('recording');
    await cancelRecording();
  });
});

import {
  DEEPGRAM_HOST,
  assertDeepgramUrl,
  buildDeepgramRequest,
  buildKeyterms,
  classifyDeepgramStatus,
  parseDeepgramResponse,
  transcribeSegment,
} from '@/services/recording/deepgram';

const KEY = 'dg-secret-key-123';

describe('Deepgram request builder', () => {
  it('always opts out of the Model Improvement Program', () => {
    const { url } = buildDeepgramRequest({ key: KEY, keyterms: [], contentType: 'audio/mp4' });
    expect(new URL(url).searchParams.get('mip_opt_out')).toBe('true');
  });

  it('goes to api.deepgram.com over HTTPS, Nova-3 multilingual with diarization', () => {
    const { url } = buildDeepgramRequest({ key: KEY, keyterms: ['Sol Ring'], contentType: 'audio/mp4' });
    const u = new URL(url);
    expect(u.protocol).toBe('https:');
    expect(u.hostname).toBe(DEEPGRAM_HOST);
    expect(u.searchParams.get('model')).toBe('nova-3');
    expect(u.searchParams.get('language')).toBe('multi');
    expect(u.searchParams.get('diarize')).toBe('true');
    expect(u.searchParams.getAll('keyterm')).toEqual(['Sol Ring']);
  });

  it('puts the key only in the Authorization header, never in the URL', () => {
    const req = buildDeepgramRequest({ key: `  ${KEY} `, keyterms: [], contentType: 'audio/mp4' });
    expect(req.url).not.toContain(KEY);
    expect(req.headers.Authorization).toBe(`Token ${KEY}`);
  });

  it('refuses an empty key', () => {
    expect(() => buildDeepgramRequest({ key: ' ', keyterms: [], contentType: 'audio/mp4' })).toThrow();
  });

  it('refuses any other host and any request without the opt-out', () => {
    expect(() => assertDeepgramUrl('https://example.com/v1/listen?mip_opt_out=true')).toThrow();
    expect(() => assertDeepgramUrl('http://api.deepgram.com/v1/listen?mip_opt_out=true')).toThrow();
    expect(() => assertDeepgramUrl('https://api.deepgram.com/v1/listen')).toThrow();
    expect(() => assertDeepgramUrl('https://api.deepgram.com.evil.io/v1/listen?mip_opt_out=true')).toThrow();
  });
});

describe('transcribeSegment', () => {
  const okBody = JSON.stringify({ results: { utterances: [{ start: 1.5, end: 2.25, speaker: 1, transcript: ' I attack ' }] } });

  it('sends the key to Deepgram only, and maps times onto the match clock', async () => {
    const upload = jest.fn().mockResolvedValue({ status: 200, body: okBody });
    const r = await transcribeSegment({
      fileUri: 'file:///cache/seg-0.m4a',
      key: KEY,
      keyterms: [],
      segmentStartedAtMs: 1_000_000,
      recordingId: 'abcdef12-0000',
      upload,
    });
    expect(upload).toHaveBeenCalledTimes(1);
    const [url, file, headers] = upload.mock.calls[0];
    expect(new URL(url).hostname).toBe('api.deepgram.com');
    expect(new URL(url).searchParams.get('mip_opt_out')).toBe('true');
    expect(file).toBe('file:///cache/seg-0.m4a');
    expect(headers.Authorization).toBe(`Token ${KEY}`);
    expect(r).toEqual({ ok: true, utterances: [{ start: 1_001_500, end: 1_002_250, speaker: 'rabcdef12:1', text: 'I attack' }] });
  });

  it.each([
    [401, 'key'],
    [403, 'key'],
    [400, 'unusable'],
    [429, 'retry'],
    [503, 'retry'],
  ])('HTTP %s → %s', async (status, kind) => {
    const upload = jest.fn().mockResolvedValue({ status, body: '{}' });
    const r = await transcribeSegment({ fileUri: 'f', key: KEY, keyterms: [], segmentStartedAtMs: 0, recordingId: 'r', upload });
    expect(r).toEqual({ ok: false, kind, status });
  });

  it('a network failure is retried later', async () => {
    const upload = jest.fn().mockRejectedValue(new Error('offline'));
    const r = await transcribeSegment({ fileUri: 'f', key: KEY, keyterms: [], segmentStartedAtMs: 0, recordingId: 'r', upload });
    expect(r).toEqual({ ok: false, kind: 'retry' });
  });

  it('a 200 without utterances is not taken as success', async () => {
    const upload = jest.fn().mockResolvedValue({ status: 200, body: '{"results":{}}' });
    const r = await transcribeSegment({ fileUri: 'f', key: KEY, keyterms: [], segmentStartedAtMs: 0, recordingId: 'r', upload });
    expect(r.ok).toBe(false);
  });

  it('classifies statuses', () => {
    expect(classifyDeepgramStatus(200)).toBe('ok');
    expect(classifyDeepgramStatus(402)).toBe('key');
    expect(classifyDeepgramStatus(500)).toBe('retry');
  });
});

describe('keyterms and parsing', () => {
  it('puts commanders and players first, drops basics and duplicates, stays under the cap', () => {
    const big = Array.from({ length: 200 }, (_, i) => `Card Number ${i}`);
    const terms = buildKeyterms([
      { player: 'Gabo', commanders: ['Kambal, Profiteering Mayor'], decklist: ['Forest', 'Sol Ring', ...big] },
      { player: 'Ana', commanders: ['Atraxa'], decklist: ['Sol Ring', 'Fire // Ice'] },
    ]);
    expect(terms.slice(0, 4)).toEqual(['Kambal, Profiteering Mayor', 'Atraxa', 'Gabo', 'Ana']);
    expect(terms).not.toContain('Forest');
    expect(terms.filter((t) => t === 'Sol Ring')).toHaveLength(1);
    expect(terms).toContain('Fire');
    expect(terms.join('').length).toBeLessThanOrEqual(450);
  });

  it('parseDeepgramResponse returns null on an unexpected body', () => {
    expect(parseDeepgramResponse({}, 0, 'r')).toBeNull();
  });
});

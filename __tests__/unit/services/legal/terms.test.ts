/** R-K9: acceptance records (date + version, server-set) and re-asking on a new version. */
import { MAX_HISTORY, needsSheet, recordAcceptance, TERMS_VERSION } from '@/services/legal/terms';
import { acceptTerms, readTermsRecord } from '@/services/legal/termsServer';

describe('terms acceptance', () => {
  it('asks when never accepted or the version changed', () => {
    expect(needsSheet(null)).toBe(true);
    expect(needsSheet({ version: 'old' })).toBe(true);
    expect(needsSheet({ version: TERMS_VERSION })).toBe(false);
  });
  it('a key acceptance is kept in history but does not replace the sheet acceptance', () => {
    const a = recordAcceptance(null, { version: 'v1', context: 'sheet', at: '2026-01-01T00:00:00.000Z' });
    const b = recordAcceptance(a, { version: 'v1', context: 'key:deepgram', at: '2026-01-02T00:00:00.000Z' });
    expect(b.version).toBe('v1');
    expect(b.acceptedAt).toBe('2026-01-01T00:00:00.000Z');
    expect(b.history.map((h) => h.context)).toEqual(['sheet', 'key:deepgram']);
    const c = recordAcceptance(null, { version: 'v1', context: 'key:anthropic', at: 'x' });
    expect(needsSheet(c, 'v1')).toBe(true);
  });
  it('keeps at most MAX_HISTORY entries', () => {
    let r = null as ReturnType<typeof recordAcceptance> | null;
    for (let i = 0; i < MAX_HISTORY + 5; i++) r = recordAcceptance(r, { version: 'v', context: 'sheet', at: String(i) });
    expect(r!.history).toHaveLength(MAX_HISTORY);
    expect(r!.history[0].at).toBe('5');
  });

  describe('server (Clerk public metadata)', () => {
    const old = process.env.CLERK_SECRET_KEY;
    beforeAll(() => (process.env.CLERK_SECRET_KEY = 'sk_test_x'));
    afterAll(() => (process.env.CLERK_SECRET_KEY = old));
    it('reads, merges and writes with the server time and version', async () => {
      const calls: { url: string; init?: RequestInit }[] = [];
      const fetcher = (async (url: string, init?: RequestInit) => {
        calls.push({ url, init });
        if (!init?.method) return new Response(JSON.stringify({ public_metadata: { other: 1 } }), { status: 200 });
        return new Response('{}', { status: 200 });
      }) as unknown as typeof fetch;
      const out = await acceptTerms('user_1', 'sheet', new Date('2026-12-11T10:00:00Z'), fetcher);
      expect(out).toEqual({
        version: TERMS_VERSION,
        acceptedAt: '2026-12-11T10:00:00.000Z',
        history: [{ version: TERMS_VERSION, context: 'sheet', at: '2026-12-11T10:00:00.000Z' }],
      });
      expect(calls[1].url).toMatch(/\/users\/user_1\/metadata$/);
      expect(calls[1].init?.method).toBe('PATCH');
      expect(JSON.parse(String(calls[1].init?.body))).toEqual({ public_metadata: { terms: out } });
      expect(await readTermsRecord('user_1', fetcher)).toBeNull();
    });
    it('fails loudly when Clerk refuses', async () => {
      const fetcher = (async () => new Response('', { status: 500 })) as unknown as typeof fetch;
      await expect(acceptTerms('u', 'sheet', new Date(), fetcher)).rejects.toThrow(/500/);
    });
  });
});

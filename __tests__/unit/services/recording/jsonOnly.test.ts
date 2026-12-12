/** R-S1: no route of the recorder accepts audio, only small JSON bodies. */
import { MAX_JSON_BYTES, readJsonBody } from '@/services/recordingResponse';

const req = (body: string, type: string) =>
  new Request('https://example.test/api/matches/m/transcripts', { method: 'POST', headers: { 'content-type': type }, body });

describe('readJsonBody', () => {
  it('rejects audio and any non-JSON content type with 415', async () => {
    for (const type of ['audio/mp4', 'audio/mpeg', 'multipart/form-data; boundary=x', 'application/octet-stream']) {
      const r = await readJsonBody(req('xxxx', type));
      expect('error' in r && r.error.status).toBe(415);
    }
  });

  it('rejects bodies over the cap', async () => {
    const r = await readJsonBody(req(JSON.stringify({ a: 'x'.repeat(MAX_JSON_BYTES) }), 'application/json'));
    expect('error' in r && r.error.status).toBe(413);
  });

  it('accepts a JSON object', async () => {
    const r = await readJsonBody(req('{"a":1}', 'application/json; charset=utf-8'));
    expect(r).toEqual({ body: { a: 1 } });
  });
});

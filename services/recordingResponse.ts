/**
 * M2 — HTTP helpers for the recording and transcript routes.
 *
 * Only JSON is accepted, with a size cap: audio never reaches this server (R-S1), and a body that is
 * not JSON is rejected before it is read. Errors name ids and reasons only, never content (R-S3).
 */
import type { Denied } from '@/services/recordings';

export const MAX_JSON_BYTES = 2_000_000;

export async function readJsonBody(req: Request): Promise<{ body: Record<string, unknown> } | { error: Response }> {
  const type = (req.headers.get('content-type') ?? '').toLowerCase();
  if (!type.startsWith('application/json')) {
    return { error: Response.json({ error: 'UNSUPPORTED_MEDIA_TYPE', message: 'JSON only' }, { status: 415 }) };
  }
  const length = Number(req.headers.get('content-length') ?? '0');
  if (length > MAX_JSON_BYTES) {
    return { error: Response.json({ error: 'PAYLOAD_TOO_LARGE', message: 'Body too large' }, { status: 413 }) };
  }
  let text: string;
  try {
    text = await req.text();
  } catch {
    return { error: Response.json({ error: 'BAD_REQUEST', message: 'Unreadable body' }, { status: 400 }) };
  }
  if (text.length > MAX_JSON_BYTES) {
    return { error: Response.json({ error: 'PAYLOAD_TOO_LARGE', message: 'Body too large' }, { status: 413 }) };
  }
  try {
    const body = JSON.parse(text);
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('not an object');
    return { body };
  } catch {
    return { error: Response.json({ error: 'BAD_REQUEST', message: 'Body must be a JSON object' }, { status: 400 }) };
  }
}

export function recordingResponse<T>(result: { data: T } | Denied): Response {
  if ('notFound' in result) return Response.json({ error: 'NOT_FOUND', message: 'Not found' }, { status: 404 });
  if ('forbidden' in result) {
    return Response.json({ error: 'FORBIDDEN', message: 'Only the players of this match can do that' }, { status: 403 });
  }
  if ('invalid' in result) return Response.json({ error: 'BAD_REQUEST', message: result.invalid }, { status: 400 });
  return Response.json({ success: true, data: result.data });
}

/**
 * M2 — Deepgram transcription client (TRN-001). Runs on the recording phone only.
 *
 * The audio file goes from this phone straight to the recording player's own Deepgram account with
 * their own key; it never passes through our server. Every request carries `mip_opt_out=true`, so
 * Deepgram does not keep the audio for its Model Improvement Program (R-K6, S-DG1).
 *
 * The key is put in one place only: the Authorization header of a request whose host is
 * api.deepgram.com (`buildDeepgramRequest` refuses anything else). It is never logged, and errors
 * returned from here never contain it.
 *
 * Everything except `uploadSegment` is pure and unit-tested.
 */
import type { TranscriptUtterance } from '@/db/schema';
import { namespaceSpeaker } from '@/services/recording/transcriptRules';

export const DEEPGRAM_HOST = 'api.deepgram.com';
const LISTEN_URL = `https://${DEEPGRAM_HOST}/v1/listen`;

/** Deepgram caps keyterms at 500 tokens per request (worst case one token per character). */
const MAX_KEYTERMS = 90;
const MAX_KEYTERM_TOKENS = 450;

export interface DeepgramRequest {
  url: string;
  headers: Record<string, string>;
}

export function buildDeepgramRequest(input: { key: string; keyterms: string[]; contentType: string }): DeepgramRequest {
  const key = input.key.trim();
  if (!key) throw new Error('No Deepgram key');
  const params = new URLSearchParams({
    model: 'nova-3',
    language: 'multi', // Spanish + English mixed at the table
    // Classic diarizer: in the 2026-11-26 spike the v2 diarizer put a whole table on one speaker.
    diarize: 'true',
    utterances: 'true',
    punctuate: 'true',
    smart_format: 'true',
    // Do not let Deepgram keep the audio to improve its models (R-K6).
    mip_opt_out: 'true',
  });
  for (const k of input.keyterms) params.append('keyterm', k);
  const url = `${LISTEN_URL}?${params}`;
  assertDeepgramUrl(url);
  return { url, headers: { Authorization: `Token ${key}`, 'Content-Type': input.contentType } };
}

/** The key may only ever travel to Deepgram over HTTPS. */
export function assertDeepgramUrl(url: string): void {
  const u = new URL(url);
  if (u.protocol !== 'https:' || u.hostname !== DEEPGRAM_HOST) throw new Error('Deepgram requests go to api.deepgram.com only');
  if (u.searchParams.get('mip_opt_out') !== 'true') throw new Error('Deepgram requests must opt out of model improvement');
}

/**
 * Hints for card, commander and player names: commanders and players first, then decklist cards one
 * deck at a time in turn (so a cut does not fall on one player), within Deepgram's limits.
 */
export function buildKeyterms(players: { player: string; commanders: string[]; decklist: string[] }[]): string[] {
  const interleave = (lists: string[][]) => {
    const out: string[] = [];
    const longest = Math.max(0, ...lists.map((l) => l.length));
    for (let i = 0; i < longest; i++) for (const l of lists) if (i < l.length) out.push(l[i]);
    return out;
  };
  const ordered = [
    ...players.flatMap((p) => p.commanders),
    ...players.map((p) => p.player),
    ...interleave(players.map((p) => p.decklist)),
  ];
  const seen = new Set<string>();
  const out: string[] = [];
  let tokens = 0;
  for (const raw of ordered) {
    const term = raw.split('//')[0].trim(); // "Fire // Ice" → "Fire": people say the front face
    const key = term.toLowerCase();
    if (!term || seen.has(key) || /^(plains|island|swamp|mountain|forest)$/i.test(term)) continue;
    if (out.length >= MAX_KEYTERMS) break;
    if (tokens + term.length > MAX_KEYTERM_TOKENS) continue;
    seen.add(key);
    out.push(term);
    tokens += term.length;
  }
  return out;
}

/** Deepgram's utterances, moved onto the wall clock of the match log (segment start + offset). */
export function parseDeepgramResponse(
  data: unknown,
  segmentStartedAtMs: number,
  recordingId: string,
): TranscriptUtterance[] | null {
  const results = (data as { results?: { utterances?: unknown } } | null)?.results;
  if (!results || !Array.isArray(results.utterances)) return null;
  const out: TranscriptUtterance[] = [];
  for (const u of results.utterances as Record<string, unknown>[]) {
    if (typeof u?.start !== 'number' || typeof u?.end !== 'number' || typeof u?.transcript !== 'string') continue;
    const text = u.transcript.trim();
    if (!text) continue;
    out.push({
      start: Math.round(segmentStartedAtMs + u.start * 1000),
      end: Math.round(segmentStartedAtMs + u.end * 1000),
      speaker: namespaceSpeaker(recordingId, typeof u.speaker === 'number' ? u.speaker : 0),
      text: text.slice(0, 2000),
    });
  }
  return out;
}

export type TranscribeResult =
  | { ok: true; utterances: TranscriptUtterance[] }
  /** retry: try again later (network, rate limit, server error). key: the key was rejected. unusable: the file cannot be read. */
  | { ok: false; kind: 'retry' | 'key' | 'unusable'; status?: number };

/** HTTP status → what to do. Pure. */
export function classifyDeepgramStatus(status: number): 'ok' | 'retry' | 'key' | 'unusable' {
  if (status >= 200 && status < 300) return 'ok';
  if (status === 401 || status === 403 || status === 402) return 'key';
  if (status === 400 || status === 413 || status === 415 || status === 422) return 'unusable';
  return 'retry';
}

export type Uploader = (
  url: string,
  fileUri: string,
  headers: Record<string, string>,
) => Promise<{ status: number; body: string }>;

/** Sends one local file to Deepgram. The uploader is injected so this can be tested without a phone. */
export async function transcribeSegment(input: {
  fileUri: string;
  key: string;
  keyterms: string[];
  segmentStartedAtMs: number;
  recordingId: string;
  upload: Uploader;
}): Promise<TranscribeResult> {
  const req = buildDeepgramRequest({ key: input.key, keyterms: input.keyterms, contentType: 'audio/mp4' });
  let res: { status: number; body: string };
  try {
    res = await input.upload(req.url, input.fileUri, req.headers);
  } catch {
    return { ok: false, kind: 'retry' };
  }
  const kind = classifyDeepgramStatus(res.status);
  if (kind !== 'ok') return { ok: false, kind, status: res.status };
  let json: unknown;
  try {
    json = JSON.parse(res.body);
  } catch {
    return { ok: false, kind: 'retry', status: res.status };
  }
  const utterances = parseDeepgramResponse(json, input.segmentStartedAtMs, input.recordingId);
  if (!utterances) return { ok: false, kind: 'retry', status: res.status };
  return { ok: true, utterances };
}

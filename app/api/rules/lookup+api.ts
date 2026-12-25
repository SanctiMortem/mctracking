/**
 * POST /api/rules/lookup — LABS: rule excerpts and card rulings for the debates of a recap.
 *
 *   { items: [{ cards, terms, rules, concepts }], decks, seen }
 *     → { edition, items: [{ rules: [{ id, text }], cards, glossary, candidates, notFound }] }
 *
 * Takes card names and rules words only: no player, match or transcript text. Signed-in users only.
 * 503 when the Comprehensive Rules cannot be downloaded (services/rulesCheck/source.ts).
 */
import { getAuth } from '@/services/auth';
import { readJsonBody } from '@/services/recordingResponse';
import { lookupDebates } from '@/services/rulesCheck/source';
import { parseLookupItems, parseTableCards } from '@/services/rulesCheck/types';

export async function POST(req: Request) {
  const { userId } = await getAuth(req);
  if (!userId) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const read = await readJsonBody(req);
  if ('error' in read) return read.error;
  const items = parseLookupItems(read.body.items);
  if (!items.length) return Response.json({ error: 'BAD_REQUEST', message: 'items is required' }, { status: 400 });
  try {
    return Response.json({ success: true, data: await lookupDebates(items, parseTableCards(read.body)) });
  } catch (e) {
    console.warn('[rules] lookup failed', e instanceof Error ? e.message : 'unknown');
    return Response.json({ error: 'RULES_UNAVAILABLE', message: 'The rules could not be loaded' }, { status: 503 });
  }
}

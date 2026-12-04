/**
 * POST /api/table/records { oracle_ids: string[] } — the council's card records for the cards
 * at a table (rules engine, Labs). Cards without one are read on the phone from their text.
 */
import RECORDS from '@/rules/data/records.json';
import { getAuth } from '@/services/auth';

const ALL = RECORDS as Record<string, { name: string; faces: unknown }>;
const MAX = 800;

export async function POST(req: Request) {
  const { userId } = await getAuth(req);
  if (!userId) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  let ids: unknown;
  try {
    ids = ((await req.json()) as { oracle_ids?: unknown }).oracle_ids;
  } catch {
    return Response.json({ error: 'BAD_REQUEST' }, { status: 400 });
  }
  if (!Array.isArray(ids) || ids.length > MAX || ids.some((x) => typeof x !== 'string')) {
    return Response.json({ error: 'BAD_REQUEST', message: `oracle_ids: up to ${MAX} strings` }, { status: 400 });
  }
  const data: Record<string, { name: string; faces: unknown }> = {};
  for (const id of ids as string[]) if (ALL[id]) data[id] = ALL[id];
  return Response.json({ success: true, data });
}

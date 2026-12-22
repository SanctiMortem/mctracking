/**
 * POST /api/table/records { oracle_ids: string[] } — the council's card records for the cards
 * at a table (rules engine, Labs). Cards without one are read on the phone from their text.
 */
import RECORDS from '@/rules/data/records.json';
import { recordNames, type CouncilRecords } from '@/rules/engine/catalog';
import { getAuth } from '@/services/auth';

const ALL = RECORDS as Record<string, { name: string; faces: unknown }>;
const MAX = 800;
/** Card name (lower case) → oracle id, for cards a deck has without an oracle id. */
/** (A real card wins over an art or theme card of the same name: rules/engine/catalog.ts.) */
const BY_NAME = recordNames(ALL as unknown as CouncilRecords);

export async function POST(req: Request) {
  const { userId } = await getAuth(req);
  if (!userId) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  let ids: unknown;
  let names: unknown;
  try {
    const body = (await req.json()) as { oracle_ids?: unknown; names?: unknown };
    ids = body.oracle_ids;
    names = body.names ?? [];
  } catch {
    return Response.json({ error: 'BAD_REQUEST' }, { status: 400 });
  }
  if (!Array.isArray(ids) || ids.length > MAX || ids.some((x) => typeof x !== 'string')) {
    return Response.json({ error: 'BAD_REQUEST', message: `oracle_ids: up to ${MAX} strings` }, { status: 400 });
  }
  if (!Array.isArray(names) || names.length > MAX || names.some((x) => typeof x !== 'string')) {
    return Response.json({ error: 'BAD_REQUEST', message: `names: up to ${MAX} strings` }, { status: 400 });
  }
  const data: Record<string, { name: string; faces: unknown }> = {};
  for (const id of ids as string[]) if (ALL[id]) data[id] = ALL[id];
  // Cards a deck holds without an oracle id (older rows): matched by name.
  for (const n of names as string[]) { const id = BY_NAME.get(n.toLowerCase()); if (id) data[id] = ALL[id]; }
  return Response.json({ success: true, data });
}

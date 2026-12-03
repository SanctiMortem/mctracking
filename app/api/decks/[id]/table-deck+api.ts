/**
 * GET /api/decks/:id/table-deck — the deck's current list as cards ready for
 * the virtual table (Labs, docs/VIRTUAL_TABLE_PLAN.md Phase 1), for anyone
 * who can view the deck. 409 NO_LIST when the deck has no list yet.
 */
import { getAuth } from '@/services/auth';
import { getRouteParam } from '@/services/route-params';
import { getTableDeck } from '@/services/tableDeck';

export async function GET(req: Request) {
  const { userId } = await getAuth(req);
  if (!userId) return Response.json({ error: 'Unauthorized' }, { status: 401 });

  const id = getRouteParam(req, 'id');
  if (!id) return Response.json({ error: 'BAD_REQUEST', message: 'Missing id' }, { status: 400 });

  try {
    const result = await getTableDeck(userId, id);
    if ('notFound' in result) return Response.json({ error: 'NOT_FOUND' }, { status: 404 });
    if ('forbidden' in result) return Response.json({ error: 'Forbidden' }, { status: 403 });
    if ('noList' in result) return Response.json({ error: 'NO_LIST' }, { status: 409 });
    return Response.json({ success: true, data: result.data });
  } catch (e) {
    console.error('[GET /api/decks/:id/table-deck]', e);
    return Response.json(
      { error: 'INTERNAL', message: (e as Error).message ?? 'Internal server error' },
      { status: 500 },
    );
  }
}

/**
 * GET /api/table/tokens?q=soldier — tokens from Scryfall for the virtual
 * table's "Create token" sheet (Labs, docs/VIRTUAL_TABLE_PLAN.md Phase 1).
 */
import { getAuth } from '@/services/auth';
import { searchTokens } from '@/services/scryfall';

export async function GET(req: Request) {
  const { userId } = await getAuth(req);
  if (!userId) return Response.json({ error: 'Unauthorized' }, { status: 401 });

  const q = new URL(req.url).searchParams.get('q') ?? '';
  try {
    return Response.json({ success: true, data: await searchTokens(q) });
  } catch (e) {
    console.error('[GET /api/table/tokens]', e);
    return Response.json({ error: 'UPSTREAM', message: 'Scryfall is not answering' }, { status: 502 });
  }
}

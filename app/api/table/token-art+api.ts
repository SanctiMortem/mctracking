/**
 * GET /api/table/token-art?name=Soldier&power=1&toughness=1&colors=W&from=Some+Card — the printed token
 * to show for a token the rules engine made on the virtual table (Labs), and the others to choose from
 * ("Change art…"). Ranking: services/tokenArt.ts. Only card and token names go to Scryfall.
 */
import { getAuth } from '@/services/auth';
import { findTokenArt } from '@/services/scryfall';
import { tokenArtQueryOf } from '@/services/tokenArt';

export async function GET(req: Request) {
  const { userId } = await getAuth(req);
  if (!userId) return Response.json({ error: 'Unauthorized' }, { status: 401 });

  const q = tokenArtQueryOf(new URL(req.url).searchParams);
  if (!q) return Response.json({ success: true, data: { choices: [], best: null } });
  try {
    const { choices, ...want } = q;
    return Response.json({ success: true, data: await findTokenArt(want, { choices }) });
  } catch (e) {
    console.error('[GET /api/table/token-art]', e);
    return Response.json({ error: 'UPSTREAM', message: 'Scryfall is not answering' }, { status: 502 });
  }
}

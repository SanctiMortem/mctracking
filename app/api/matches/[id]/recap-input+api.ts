/**
 * GET /api/matches/:id/recap-input — M2: what the recording phone sends to Claude with its own key:
 * the match log, players, decks, commanders, colours and decklists (ANL-001..003).
 *
 * Also what a player's phone checks a fix of the recap against (services/labs/recapFixes.ts).
 * Only for players of this match and whoever recorded it. Card names are public data; nothing here is audio.
 */
import { getAuth } from '@/services/auth';
import { recordingResponse } from '@/services/recordingResponse';
import { getRecapInput } from '@/services/recordings';
import { getRouteParam } from '@/services/route-params';

export async function GET(req: Request) {
  const { userId } = await getAuth(req);
  if (!userId) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const id = getRouteParam(req, 'id');
  if (!id) return Response.json({ error: 'BAD_REQUEST', message: 'Missing id' }, { status: 400 });
  return recordingResponse(await getRecapInput(userId, id));
}

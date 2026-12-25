/**
 * POST /api/players/:id/claim-code — a code that hands a guest's seat to the person it stands for.
 * Only for guests the caller added. → 201 { success, data: { code, expires_at } }
 * See services/seatClaims.ts.
 */
import { getAuth } from '@/services/auth';
import { getRouteParam } from '@/services/route-params';
import { giveSeat, seatClaimsOn } from '@/services/seatClaims';

export async function POST(req: Request) {
  const { userId } = await getAuth(req);
  if (!userId) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  if (!seatClaimsOn()) return refuse('UNAVAILABLE', 'Seat codes are not available on this server', 503);

  const id = getRouteParam(req, 'id');
  if (!id) return refuse('BAD_REQUEST', 'Missing id', 400);

  const result = await giveSeat(userId, id);
  if ('data' in result) {
    return Response.json(
      { success: true, data: { code: result.data.code, expires_at: result.data.expiresAt.toISOString() } },
      { status: 201 },
    );
  }
  if ('notFound' in result) return refuse('NOT_FOUND', 'Player not found', 404);
  if ('forbidden' in result) return refuse('FORBIDDEN', 'You did not add this player', 403);
  if ('notGuest' in result) return refuse('PLAYER_HAS_ACCOUNT', 'This player already has an account', 409);
  return refuse('UNAVAILABLE', 'Seat codes are not available on this server', 503);
}

const refuse = (error: string, message: string, status: number) => Response.json({ error, message }, { status });

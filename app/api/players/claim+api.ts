/**
 * POST /api/players/claim { code, confirm? }
 *   Without `confirm`: what the code is for → 200 { success, data: { player_id, name, host_name, matches, wins } }
 *   With `confirm: true`: take the seat    → 200 { success, data: { player_id, matches } }
 * See services/seatClaims.ts.
 */
import { getAuth } from '@/services/auth';
import { previewSeat, seatClaimsOn, takeSeat } from '@/services/seatClaims';

export async function POST(req: Request) {
  const { userId } = await getAuth(req);
  if (!userId) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  if (!seatClaimsOn()) return refuse('UNAVAILABLE', 'Seat codes are not available on this server', 503);

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const code = body?.code;
  if (typeof code !== 'string' || code.length === 0 || code.length > 200) {
    return refuse('VALIDATION_ERROR', 'code is required', 400);
  }

  const result = body?.confirm === true ? await takeSeat(userId, code) : await previewSeat(userId, code);
  if ('data' in result) {
    const { data } = result;
    return Response.json({
      success: true,
      data:
        'player' in data
          ? { player_id: data.player.id, matches: data.matches }
          : { player_id: data.playerId, name: data.name, host_name: data.hostName, matches: data.matches, wins: data.wins },
    });
  }
  if ('invalidCode' in result) return refuse('CLAIM_INVALID', 'This code is not valid', 404);
  if ('expired' in result) return refuse('CLAIM_EXPIRED', 'This code has expired', 410);
  if ('gone' in result) return refuse('CLAIM_GONE', 'This seat was already taken or removed', 409);
  if ('ownGuest' in result) return refuse('CLAIM_OWN_GUEST', 'You added this player yourself', 409);
  if ('sharedMatches' in result) return refuse('CLAIM_SHARED_MATCH', 'You both played in the same match', 409);
  return refuse('ACTIVE_MATCH', 'This player is in a match that is still open', 409);
}

const refuse = (error: string, message: string, status: number) => Response.json({ error, message }, { status });

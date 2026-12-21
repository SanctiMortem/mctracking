/**
 * GET /api/stats/leaderboards — every leaderboard (fastest win, most kills,
 * biggest hit, …) for decks and players, in one payload.
 *
 * Query params:
 *   group_id (optional) — scope to that pod; the caller must be a member.
 *                         Without it the scope is "all my matches".
 */
import { getAuth } from '@/services/auth';
import { isPodMember } from '@/services/stats2/api';
import { getLeaderboards } from '@/services/stats2/leaderboardsApi';

export async function GET(req: Request) {
  const { userId } = await getAuth(req);
  if (!userId) return Response.json({ error: 'Unauthorized' }, { status: 401 });

  const groupId = new URL(req.url).searchParams.get('group_id');
  if (groupId && !(await isPodMember(userId, groupId))) {
    return Response.json({ error: 'FORBIDDEN', message: 'Not a member of this pod' }, { status: 403 });
  }

  try {
    const data = await getLeaderboards(userId, groupId);
    return Response.json({ success: true, data }, { status: 200 });
  } catch (e) {
    console.error('[GET /api/stats/leaderboards]', e);
    return Response.json(
      { error: 'INTERNAL', message: (e as Error).message ?? 'Internal server error' },
      { status: 500 },
    );
  }
}

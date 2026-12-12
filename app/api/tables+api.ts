/**
 * Virtual table games (Labs, docs/VIRTUAL_TABLE_PLAN.md Phase 2).
 *
 * POST /api/tables  { seats: [{ player_id, deck_id }], group_id? }
 *   Creates the match (mode 'table') and participations, then sets the game
 *   up on the table server. → { matchId, url } where `url` is the WebSocket
 *   address the phones open.
 * GET /api/tables
 *   Table games in progress where you have a seat.
 * GET /api/tables?group_id=<pod>
 *   That pod's table games (in progress and finished), for pod members only (403 otherwise).
 */
import { getAuth } from '@/services/auth';
import { getMembership } from '@/services/groups';
import { createTableGame, listOpenTables, listPodTables, type CreateTableInput } from '@/services/tables';

export async function POST(req: Request) {
  const { userId } = await getAuth(req);
  if (!userId) return Response.json({ error: 'Unauthorized' }, { status: 401 });

  let body: CreateTableInput;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: 'BAD_REQUEST', message: 'Body must be JSON' }, { status: 400 });
  }
  if (!Array.isArray(body?.seats) || body.seats.some((s) => !s?.player_id || !s?.deck_id)) {
    return Response.json({ error: 'BAD_REQUEST', message: 'seats: [{ player_id, deck_id }]' }, { status: 400 });
  }

  try {
    const r = await createTableGame(userId, body);
    if ('data' in r) return Response.json({ success: true, data: r.data }, { status: 201 });
    if ('notConfigured' in r) return Response.json({ error: 'NOT_CONFIGURED', message: 'The table server is not set up yet' }, { status: 503 });
    if ('invalid' in r) return Response.json({ error: 'BAD_REQUEST', message: r.invalid }, { status: 400 });
    if ('needsAccount' in r) {
      return Response.json(
        { error: 'NEEDS_ACCOUNT', message: `Every seat needs an account: ${r.needsAccount.join(', ')}`, players: r.needsAccount },
        { status: 409 },
      );
    }
    if ('notSeated' in r) return Response.json({ error: 'NOT_SEATED', message: 'Take a seat at your own table' }, { status: 400 });
    if ('noList' in r) return Response.json({ error: 'NO_LIST', message: `${r.noList} has no list yet` }, { status: 409 });
    if ('unresolved' in r) {
      const n = r.unresolved.reduce((sum, d) => sum + d.cards.length, 0);
      return Response.json(
        { error: 'UNRESOLVED_CARDS', message: `Fix ${n} card${n === 1 ? '' : 's'} first`, decks: r.unresolved },
        { status: 409 },
      );
    }
    if ('forbidden' in r) return Response.json({ error: 'Forbidden', deck_id: r.forbidden }, { status: 403 });
    if ('deckInActiveMatch' in r) {
      return Response.json({ error: 'DECK_IN_ACTIVE_MATCH', deck_id: r.deckInActiveMatch }, { status: 409 });
    }
    return Response.json({ error: 'TABLE_SERVER', message: 'The table server did not answer. Try again.' }, { status: 502 });
  } catch (e) {
    console.error('[POST /api/tables]', e);
    return Response.json({ error: 'INTERNAL', message: (e as Error).message ?? 'Internal server error' }, { status: 500 });
  }
}

export async function GET(req: Request) {
  const { userId } = await getAuth(req);
  if (!userId) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const groupId = new URL(req.url).searchParams.get('group_id');
  try {
    if (groupId !== null) {
      if (!/^[0-9a-f-]{36}$/i.test(groupId)) return Response.json({ error: 'BAD_REQUEST', message: 'group_id' }, { status: 400 });
      // The same pod-membership check as the pod's members and decks routes.
      if (!(await getMembership(groupId, userId))) return Response.json({ error: 'FORBIDDEN', message: 'Not a member of this group' }, { status: 403 });
      return Response.json({ success: true, data: await listPodTables(groupId, userId) });
    }
    return Response.json({ success: true, data: await listOpenTables(userId) });
  } catch (e) {
    console.error('[GET /api/tables]', e);
    return Response.json({ error: 'INTERNAL', message: (e as Error).message ?? 'Internal server error' }, { status: 500 });
  }
}

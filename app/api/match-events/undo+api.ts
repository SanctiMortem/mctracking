/**
 * POST /api/match-events/undo?match_id= — soft-undo (BR-TRACK-11).
 *
 * Body { event_ids: string[] } (bundles with grouped Undo):
 *   undoes EXACTLY those events of the match — the client picked them, the
 *   server never re-derives a target. Ids already undone (another phone got
 *   there first, or a retry) are reported and not reverted twice.
 *   → { success, data: { undone: MatchEvent[], alreadyUndone: string[], unknown: string[] } }
 *
 * No body (older app bundles):
 *   undoes the newest undoable group of the match, picked by
 *   `created_at desc, id desc`.
 *   → { success, data: { undone: MatchEvent | null, undoneEvents?: MatchEvent[] } }
 *   (`undone` keeps its old single-event shape; `undoneEvents` is the group.)
 *
 * Either way the events are marked is_undone=true and the participation
 * snapshot is reverted.
 *
 * TRACK-002 (EPIC-03)
 */
import { getAuth } from '@/services/auth';

import { MAX_UNDO_IDS, undoEvents, undoLastEvent } from '@/services/matchEvents';
import { isUuid } from '@/services/undoGroups';

export async function POST(req: Request) {
  const { userId } = await getAuth(req);
  if (!userId) return Response.json({ error: 'Unauthorized' }, { status: 401 });

  const url = new URL(req.url);
  const matchId = url.searchParams.get('match_id');

  if (!matchId) {
    return Response.json({ error: 'VALIDATION_ERROR', message: 'match_id query param is required' }, { status: 400 });
  }

  // Older bundles send no body at all; treat an empty/invalid body as that.
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const eventIds = body && typeof body === 'object' ? body.event_ids : undefined;

  if (eventIds !== undefined) {
    if (
      !Array.isArray(eventIds) ||
      eventIds.length === 0 ||
      eventIds.length > MAX_UNDO_IDS ||
      !eventIds.every(isUuid)
    ) {
      return Response.json(
        { error: 'VALIDATION_ERROR', message: `event_ids must be 1–${MAX_UNDO_IDS} event UUIDs` },
        { status: 400 },
      );
    }
    const result = await undoEvents(matchId, eventIds as string[]);
    if ('notFound' in result) {
      return Response.json({ error: 'NOT_FOUND', message: 'Match not found' }, { status: 404 });
    }
    return Response.json({ success: true, data: result.data }, { status: 200 });
  }

  const result = await undoLastEvent(matchId);

  if ('notFound' in result) {
    return Response.json({ error: 'NOT_FOUND', message: 'Match not found' }, { status: 404 });
  }

  if ('noEvents' in result) {
    return Response.json({ success: true, data: { undone: null } }, { status: 200 });
  }

  return Response.json({ success: true, data: { undone: result.data, undoneEvents: result.events } }, { status: 200 });
}

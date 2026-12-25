/**
 * GET  /api/matches — paginated match history with filters (HIST-001, EPIC-04)
 * POST /api/matches — create a new match with 2-4 participants (MATCH-002, EPIC-02)
 */
import { getAuth } from '@/services/auth';

import { getMembership } from '@/services/groups';
import { createMatch, listMatches } from '@/services/matches';
import type { ListMatchesFilters, ParticipantInput } from '@/services/matches';
import type { MatchLayout } from '@/db/schema';

const VALID_RESULTS = new Set(['win', 'lose', 'draw', 'abandoned']);

export async function GET(req: Request) {
  const { userId } = await getAuth(req);
  if (!userId) return Response.json({ error: 'Unauthorized' }, { status: 401 });

  const { searchParams } = new URL(req.url);

  const limitRaw = parseInt(searchParams.get('limit') ?? '20', 10);
  const offsetRaw = parseInt(searchParams.get('offset') ?? '0', 10);
  const limit = isNaN(limitRaw) || limitRaw < 1 ? 20 : Math.min(limitRaw, 100);
  const offset = isNaN(offsetRaw) || offsetRaw < 0 ? 0 : offsetRaw;

  const filters: ListMatchesFilters = { limit, offset };

  const playerId = searchParams.get('player_id');
  const deckId = searchParams.get('deck_id');
  const commanderId = searchParams.get('commander_id');
  const result = searchParams.get('result');
  const winCondition = searchParams.get('win_condition');
  const dateFrom = searchParams.get('date_from');
  const dateTo = searchParams.get('date_to');

  const groupId = searchParams.get('group_id');
  if (groupId) {
    // Pod scope returns every game in the pod, so only its members may ask for it.
    if (!(await getMembership(groupId, userId))) {
      return Response.json({ error: 'FORBIDDEN', message: 'Not a member of this group' }, { status: 403 });
    }
    filters.groupId = groupId;
  }
  if (playerId) filters.playerId = playerId;
  if (deckId) filters.deckId = deckId;
  if (commanderId) filters.commanderId = commanderId;
  if (result && VALID_RESULTS.has(result)) {
    filters.result = result as ListMatchesFilters['result'];
  }
  if (winCondition) filters.winCondition = winCondition;
  if (dateFrom) filters.dateFrom = dateFrom;
  if (dateTo) filters.dateTo = dateTo;

  const response = await listMatches(userId, filters);
  return Response.json({ success: true, data: response.data }, { status: 200 });
}

export async function POST(req: Request) {
  const { userId } = await getAuth(req);
  if (!userId) return Response.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== 'object') {
    return Response.json({ error: 'VALIDATION_ERROR', message: 'Invalid JSON body' }, { status: 400 });
  }

  const { participants } = body as Record<string, unknown>;

  if (!Array.isArray(participants)) {
    return Response.json(
      { error: 'VALIDATION_ERROR', message: 'participants must be an array' },
      { status: 400 },
    );
  }

  // Validate each element has the required shape
  for (const p of participants) {
    if (
      !p ||
      typeof p !== 'object' ||
      typeof (p as Record<string, unknown>).player_id !== 'string' ||
      typeof (p as Record<string, unknown>).deck_id !== 'string'
    ) {
      return Response.json(
        { error: 'VALIDATION_ERROR', message: 'Each participant must have player_id and deck_id strings' },
        { status: 400 },
      );
    }
  }

  const { group_id, starting_life_total, layout, tracks_turns } = body as Record<string, unknown>;
  const groupId = typeof group_id === 'string' ? group_id : undefined;

  // Seat layout is optional — absent means "no cross-device default", which is
  // how every match created before this field behaves. When present it's stored
  // verbatim as jsonb, so validate the shape here rather than letting arbitrary
  // client JSON into the column.
  let matchLayout: MatchLayout | undefined;
  if (layout !== undefined && layout !== null) {
    const l = layout as Partial<MatchLayout>;
    const rotationsValid =
      !!l.rotations &&
      typeof l.rotations === 'object' &&
      !Array.isArray(l.rotations) &&
      Object.values(l.rotations).every((v) => typeof v === 'number' && Number.isFinite(v));
    const orderValid =
      Array.isArray(l.playerOrder) && l.playerOrder.every((p) => typeof p === 'string');

    if (!rotationsValid || !orderValid || typeof l.layoutVariant !== 'string') {
      return Response.json(
        {
          error: 'VALIDATION_ERROR',
          message:
            'layout must be { rotations: Record<string, number>, playerOrder: string[], layoutVariant: string }',
        },
        { status: 400 },
      );
    }
    matchLayout = {
      rotations: l.rotations as Record<string, number>,
      playerOrder: l.playerOrder as string[],
      layoutVariant: l.layoutVariant,
    };
  }

  // "Turn timers" option. Optional: absent (an older app) means on, as before.
  if (tracks_turns !== undefined && typeof tracks_turns !== 'boolean') {
    return Response.json(
      { error: 'VALIDATION_ERROR', message: 'tracks_turns must be a boolean' },
      { status: 400 },
    );
  }
  const tracksTurns = tracks_turns !== false;

  let startingLife: number | undefined;
  if (starting_life_total !== undefined) {
    if (
      typeof starting_life_total !== 'number' ||
      !Number.isInteger(starting_life_total) ||
      starting_life_total < 1 ||
      starting_life_total > 999
    ) {
      return Response.json(
        { error: 'VALIDATION_ERROR', message: 'starting_life_total must be an integer between 1 and 999' },
        { status: 400 },
      );
    }
    startingLife = starting_life_total;
  }

  const result = await createMatch(
    userId,
    participants as ParticipantInput[],
    groupId,
    startingLife,
    matchLayout,
    tracksTurns,
  );

  if ('invalidPlayerCount' in result) {
    return Response.json(
      { error: 'MATCH_INVALID_PLAYER_COUNT', message: 'Match requires 2-4 participants' },
      { status: 400 },
    );
  }

  if ('duplicateDeck' in result) {
    return Response.json(
      { error: 'MATCH_DECK_DUPLICATE', message: 'Each deck can only appear once per match' },
      { status: 400 },
    );
  }

  if ('forbidden' in result) {
    return Response.json(
      { error: 'FORBIDDEN', message: `Deck ${result.forbidden} does not belong to you` },
      { status: 403 },
    );
  }

  if ('deckInActiveMatch' in result) {
    return Response.json(
      { error: 'DECK_IN_ACTIVE_MATCH', message: `Deck ${result.deckInActiveMatch} is already in an active match` },
      { status: 400 },
    );
  }

  return Response.json({ success: true, data: result.data }, { status: 201 });
}

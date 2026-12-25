/**
 * POST /api/match-events — record a tracker state change.
 *
 * Body (one event — every app bundle):
 *   { match_id, participation_id, event_type, delta, commander_id_source?, turn_duration_seconds?, debounce_group_id? }
 *   → 201 { success, data: MatchEvent }
 *   With `debounce_group_id` (a UUID) re-sending the event returns the one already written.
 *
 * Body (one debounce flush — bundles with grouped Undo, BR-TRACK-09):
 *   { match_id, participation_id, debounce_group_id,
 *     changes: [{ event_type, delta, commander_id_source? }, …] }
 *   → 201 { success, data: MatchEvent[] }
 *   Every change is written in one statement under `debounce_group_id` (a
 *   client-generated UUID) and Undo reverts them together. Re-sending the
 *   same group id returns what was already written (safe retry).
 *   event_type here is life_change | poison_change | commander_damage.
 *
 * Body (a dead player comes back): { match_id, participation_id, debounce_group_id, event_type: 'player_revived' }
 *   → 201 { success, data: MatchEvent } — takes their death back and logs it (services/comeback.ts).
 *
 * `turn_duration_seconds` is only meaningful on event_type = 'turn_passed' events;
 * it's the wall-time the outgoing player spent on their turn (excluding paused
 * intervals). Ignored on every other event type.
 *
 * The debounce window runs on the client (React Native).
 * The API receives the already-accumulated delta.
 *
 * TRACK-002 (EPIC-03)
 */
import { getAuth } from '@/services/auth';

import { recordEvent, recordEventGroup, revivePlayer } from '@/services/matchEvents';
import type { EventType, RecordEventResult } from '@/services/matchEvents';
import { isUuid, type FlushChange } from '@/services/undoGroups';

const GROUP_EVENT_TYPES = new Set(['life_change', 'poison_change', 'commander_damage']);
const MAX_CHANGES = 20;

function validationError(message: string) {
  return Response.json({ error: 'VALIDATION_ERROR', message }, { status: 400 });
}

/** Parse the `changes` of a grouped write; a string is the validation error. */
function parseChanges(raw: unknown[]): FlushChange[] | string {
  if (raw.length === 0 || raw.length > MAX_CHANGES) return `changes must hold 1–${MAX_CHANGES} items`;
  const out: FlushChange[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') return 'each change must be an object';
    const { event_type, delta, commander_id_source } = item as Record<string, unknown>;
    if (typeof event_type !== 'string' || !GROUP_EVENT_TYPES.has(event_type)) {
      return 'change event_type must be life_change, poison_change, or commander_damage';
    }
    if (typeof delta !== 'number' || !Number.isInteger(delta) || delta === 0) {
      return 'change delta must be a non-zero integer';
    }
    if (event_type === 'commander_damage' && typeof commander_id_source !== 'string') {
      return 'commander_id_source is required for commander_damage changes';
    }
    out.push({
      eventType: event_type as FlushChange['eventType'],
      delta,
      ...(event_type === 'commander_damage' ? { commanderIdSource: commander_id_source as string } : {}),
    });
  }
  return out;
}

const VALID_EVENT_TYPES = new Set<EventType>([
  'life_change',
  'poison_change',
  'commander_damage',
  'player_died',
  'turn_passed',
]);

export async function POST(req: Request) {
  const { userId } = await getAuth(req);
  if (!userId) return Response.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== 'object') {
    return Response.json({ error: 'VALIDATION_ERROR', message: 'Invalid JSON body' }, { status: 400 });
  }

  const { match_id, participation_id, event_type, delta, commander_id_source, turn_duration_seconds } =
    body as Record<string, unknown>;

  if (typeof match_id !== 'string' || !match_id) {
    return Response.json({ error: 'VALIDATION_ERROR', message: 'match_id is required' }, { status: 400 });
  }
  if (typeof participation_id !== 'string' || !participation_id) {
    return Response.json({ error: 'VALIDATION_ERROR', message: 'participation_id is required' }, { status: 400 });
  }

  // ── One debounce flush (grouped) ──
  const { changes, debounce_group_id } = body as Record<string, unknown>;
  if (changes !== undefined) {
    if (!Array.isArray(changes)) return validationError('changes must be an array');
    if (!isUuid(debounce_group_id)) return validationError('debounce_group_id must be a UUID');
    const parsed = parseChanges(changes);
    if (typeof parsed === 'string') return validationError(parsed);

    const result = await recordEventGroup({
      matchId: match_id,
      participationId: participation_id,
      debounceGroupId: debounce_group_id,
      changes: parsed,
    });
    if ('notFound' in result) {
      return Response.json({ error: 'NOT_FOUND', message: 'Match not found' }, { status: 404 });
    }
    if ('notInProgress' in result) {
      return Response.json({ error: 'MATCH_NOT_IN_PROGRESS', message: 'Match is not in progress' }, { status: 400 });
    }
    if ('missingCommander' in result) {
      return validationError('commander_id_source is required for commander_damage changes');
    }
    if ('forbidden' in result) {
      return Response.json(
        { error: 'FORBIDDEN', message: 'participation_id does not belong to this match' },
        { status: 403 },
      );
    }
    return Response.json({ success: true, data: result.data }, { status: 201 });
  }

  // ── A dead player comes back ──
  if (event_type === 'player_revived') {
    if (!isUuid(debounce_group_id)) return validationError('debounce_group_id must be a UUID');
    return eventResponse(
      await revivePlayer({ matchId: match_id, participationId: participation_id, debounceGroupId: debounce_group_id }),
    );
  }

  // ── One event (every bundle) ──
  if (typeof event_type !== 'string' || !VALID_EVENT_TYPES.has(event_type as EventType)) {
    return Response.json(
      { error: 'VALIDATION_ERROR', message: 'event_type must be life_change, poison_change, or commander_damage' },
      { status: 400 },
    );
  }
  if (typeof delta !== 'number' || !Number.isInteger(delta)) {
    return Response.json({ error: 'VALIDATION_ERROR', message: 'delta must be an integer' }, { status: 400 });
  }
  // player_died and turn_passed are marker events with delta=0; other events require non-zero delta
  if (delta === 0 && event_type !== 'player_died' && event_type !== 'turn_passed') {
    return Response.json({ error: 'VALIDATION_ERROR', message: 'delta must be non-zero for this event type' }, { status: 400 });
  }

  // turn_duration_seconds is optional. When present must be a positive integer
  // ≤ 24h (a guard against client clock weirdness / paused-forever sessions).
  let turnDuration: number | undefined;
  if (turn_duration_seconds !== undefined && turn_duration_seconds !== null) {
    if (
      typeof turn_duration_seconds !== 'number' ||
      !Number.isInteger(turn_duration_seconds) ||
      turn_duration_seconds < 0 ||
      turn_duration_seconds > 60 * 60 * 24
    ) {
      return Response.json(
        { error: 'VALIDATION_ERROR', message: 'turn_duration_seconds must be a non-negative integer ≤ 86400' },
        { status: 400 },
      );
    }
    turnDuration = turn_duration_seconds;
  }

  if (debounce_group_id !== undefined && !isUuid(debounce_group_id)) {
    return validationError('debounce_group_id must be a UUID');
  }

  return eventResponse(await recordEvent({
    matchId: match_id,
    participationId: participation_id,
    eventType: event_type as EventType,
    delta,
    commanderIdSource: typeof commander_id_source === 'string' ? commander_id_source : undefined,
    turnDurationSeconds: turnDuration,
    ...(typeof debounce_group_id === 'string' ? { debounceGroupId: debounce_group_id } : {}),
  }));
}

/** The answer to one recorded event. */
function eventResponse(result: RecordEventResult): Response {
  if ('notFound' in result) {
    return Response.json({ error: 'NOT_FOUND', message: 'Match not found' }, { status: 404 });
  }
  if ('notInProgress' in result) {
    return Response.json({ error: 'MATCH_NOT_IN_PROGRESS', message: 'Match is not in progress' }, { status: 400 });
  }
  if ('missingCommander' in result) {
    return Response.json(
      { error: 'VALIDATION_ERROR', message: 'commander_id_source is required for commander_damage events' },
      { status: 400 },
    );
  }
  if ('forbidden' in result) {
    return Response.json(
      { error: 'FORBIDDEN', message: 'participation_id does not belong to this match' },
      { status: 403 },
    );
  }

  return Response.json({ success: true, data: result.data }, { status: 201 });
}

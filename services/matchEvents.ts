/**
 * matchEvents service — recordEvent, recordEventGroup, undoEvents, undoLastEvent.
 *
 * ADR-002 (Option A): participations.commander_damage is the source of truth.
 * ADR-003 (Option A): participations.life_total is the source of truth.
 *
 * Both are updated sequentially (neon-http does not support transactions).
 * Undo marks the event as is_undone=true and reverts the participation snapshot.
 *
 * Every match_events query here goes through `matchEventsCore`, not
 * `matchEvents`: these are the tracker's hot paths and must keep working on a
 * database that does not have the "Killed by" columns yet. See
 * db/matchEventsCore.ts.
 *
 * TRACK-002 (EPIC-03)
 */
import { and, eq, inArray, sql, type SQL } from 'drizzle-orm';

import { db } from '@/services/db';
import { matches, participations } from '@/db/schema';
import { matchEventsCore, withNoKiller } from '@/db/matchEventsCore';
import type { MatchEvent } from '@/db/index';
import { findGroupEvents, insertEventRows, loadNewestUndoGroup } from '@/services/matchEventGroups';
import { counterDeltas, isEmptyDelta, sortEvents, type CounterDelta, type FlushChange } from '@/services/undoGroups';

// ─────────────────────────────────────────────
// Types
// ─────────────────────────────────────────────

export type EventType = 'life_change' | 'poison_change' | 'commander_damage' | 'player_died' | 'turn_passed';

export type RecordEventInput = {
  matchId: string;
  participationId: string;
  eventType: EventType;
  delta: number;
  commanderIdSource?: string; // required when eventType = 'commander_damage'
  /**
   * Seconds the outgoing player spent on the turn that just ended.
   * Only meaningful on eventType = 'turn_passed'; ignored on every other type.
   * Stored as null when omitted — time-based stats silently exclude null rows.
   */
  turnDurationSeconds?: number;
  /**
   * Client-generated id of this one event. Sending the same id again returns
   * the event already written, so the phone can retry until it gets an answer.
   */
  debounceGroupId?: string;
};

export type RecordEventResult =
  | { data: MatchEvent }
  | { notFound: true }         // match not found
  | { notInProgress: true }    // match is not in_progress
  | { missingCommander: true } // commander_damage without commanderIdSource
  | { forbidden: true };       // participationId not in this match

export type UndoResult =
  | { data: MatchEvent; events: MatchEvent[] } // newest event undone + every event undone (one group)
  | { noEvents: true }     // no non-undone events to undo
  | { notFound: true };    // match not found

export type RecordEventGroupInput = {
  matchId: string;
  participationId: string;
  /** Client-generated id shared by every event of this flush (BR-TRACK-09). */
  debounceGroupId: string;
  changes: FlushChange[];
};

export type RecordEventGroupResult =
  | { data: MatchEvent[] }
  | { notFound: true }
  | { notInProgress: true }
  | { missingCommander: true }
  | { forbidden: true };

export type UndoEventsResult =
  | {
      data: {
        /** Events this request flipped to undone (and whose counters it reverted). */
        undone: MatchEvent[];
        /** Requested ids that were already undone (by another device, or a retry). */
        alreadyUndone: string[];
        /** Requested ids that are not events of this match. */
        unknown: string[];
      };
    }
  | { notFound: true };

// ─────────────────────────────────────────────
// recordEvent
// ─────────────────────────────────────────────

/**
 * Records a tracker state change:
 *  1. Inserts a MatchEvent into match_events
 *  2. Updates the participation snapshot (life_total | poison_counters | commander_damage JSONB)
 *
 * The API client sends the debounce-accumulated delta — no debounce logic here.
 */
export async function recordEvent(input: RecordEventInput): Promise<RecordEventResult> {
  const { matchId, participationId, eventType, delta, commanderIdSource, turnDurationSeconds, debounceGroupId } = input;

  // Validate: commander_damage requires commanderIdSource
  if (eventType === 'commander_damage' && !commanderIdSource) {
    return { missingCommander: true };
  }

  // Fetch match — verify it exists and is in_progress
  const [match] = await db
    .select({ status: matches.status })
    .from(matches)
    .where(eq(matches.id, matchId))
    .limit(1);

  if (!match) return { notFound: true };
  if (match.status !== 'in_progress') return { notInProgress: true };

  // Verify participation belongs to this match
  const [part] = await db
    .select({ id: participations.id })
    .from(participations)
    .where(and(eq(participations.id, participationId), eq(participations.matchId, matchId)))
    .limit(1);

  if (!part) return { forbidden: true };

  if (debounceGroupId) {
    const [existing] = await findGroupEvents(matchId, debounceGroupId);
    if (existing) return { data: existing };
  }

  // 1. Insert MatchEvent (without a group id: exactly the pre-0018 SQL)
  const [inserted] = await insertEventRows(
    [
      {
        matchId,
        participationId,
        eventType,
        delta,
        commanderIdSource: commanderIdSource ?? null,
        // Only meaningful on turn_passed events. Validated >0 at the API layer.
        turnDurationSeconds: eventType === 'turn_passed' && typeof turnDurationSeconds === 'number'
          ? turnDurationSeconds
          : null,
      },
    ],
    debounceGroupId ?? null,
  );

  // 2. Update participation snapshot (player_died and turn_passed have no snapshot effect)
  await applyCounterDeltas(counterDeltas([inserted]), 1);

  // A new event never has a killer; one is added later, to a player_died
  // row, by services/setDeathKiller.ts.
  return { data: inserted };
}

// ─────────────────────────────────────────────
// revivePlayer
// ─────────────────────────────────────────────

/**
 * A dead player is back in the game: their death no longer counts, and the log
 * says so (services/comeback.ts). The log line is written last, so a retry of a
 * request that got half way finishes it, and one of a finished request does nothing.
 */
export async function revivePlayer(
  input: Pick<RecordEventInput, 'matchId' | 'participationId'> & { debounceGroupId: string },
): Promise<RecordEventResult> {
  const { matchId, participationId, debounceGroupId } = input;
  const [match] = await db
    .select({ status: matches.status })
    .from(matches)
    .where(eq(matches.id, matchId))
    .limit(1);
  if (!match) return { notFound: true };
  if (match.status !== 'in_progress') return { notInProgress: true };

  const [existing] = await findGroupEvents(matchId, debounceGroupId);
  if (existing) return { data: existing };

  const deaths = await db
    .select({ id: matchEventsCore.id })
    .from(matchEventsCore)
    .where(
      and(
        eq(matchEventsCore.matchId, matchId),
        eq(matchEventsCore.participationId, participationId),
        eq(matchEventsCore.eventType, 'player_died'),
        eq(matchEventsCore.isUndone, false),
      ),
    );
  if (deaths.length > 0) await undoEvents(matchId, deaths.map((d) => d.id));
  return recordEvent({ matchId, participationId, eventType: 'life_change', delta: 0, debounceGroupId });
}

// ─────────────────────────────────────────────
// Counter snapshot updates
// ─────────────────────────────────────────────

/**
 * Apply `sign` × each participation's net delta in ONE UPDATE per
 * participation (life, poison and every commander-damage source together),
 * so a group can never leave a participation half-applied.
 */
async function applyCounterDeltas(deltas: Map<string, CounterDelta>, sign: 1 | -1): Promise<void> {
  for (const [participationId, d] of deltas) {
    if (isEmptyDelta(d)) continue;
    const set: { lifeTotal?: SQL; poisonCounters?: SQL; commanderDamage?: SQL } = {};
    if (d.life !== 0) set.lifeTotal = sql`life_total + ${sign * d.life}`;
    if (d.poison !== 0) set.poisonCounters = sql`poison_counters + ${sign * d.poison}`;
    const sources = Object.entries(d.commanderDamage).filter(([, v]) => v !== 0);
    if (sources.length > 0) {
      let expr = sql`commander_damage`;
      for (const [src, v] of sources) {
        expr = sql`${expr} || jsonb_build_object(
          ${src}::text,
          (COALESCE((commander_damage->>cast(${src} as text))::int, 0) + ${sign * v})
        )`;
      }
      set.commanderDamage = expr;
    }
    await db.update(participations).set(set).where(eq(participations.id, participationId));
  }
}

// ─────────────────────────────────────────────
// recordEventGroup
// ─────────────────────────────────────────────

/**
 * Records one debounce flush of one player: every change in ONE insert
 * statement, all tagged with the flush's `debounceGroupId`, then the
 * participation snapshot in one update. Undo reverts the group as a unit.
 *
 * Idempotent on the group id: a retry of a flush that already landed returns
 * the events already written instead of applying the change twice. (Needs
 * migration 0018; without it a retry behaves as it always has.)
 */
export async function recordEventGroup(input: RecordEventGroupInput): Promise<RecordEventGroupResult> {
  const { matchId, participationId, debounceGroupId, changes } = input;

  if (changes.some((c) => c.eventType === 'commander_damage' && !c.commanderIdSource)) {
    return { missingCommander: true };
  }

  const [match] = await db
    .select({ status: matches.status })
    .from(matches)
    .where(eq(matches.id, matchId))
    .limit(1);

  if (!match) return { notFound: true };
  if (match.status !== 'in_progress') return { notInProgress: true };

  const [part] = await db
    .select({ id: participations.id })
    .from(participations)
    .where(and(eq(participations.id, participationId), eq(participations.matchId, matchId)))
    .limit(1);

  if (!part) return { forbidden: true };

  const existing = await findGroupEvents(matchId, debounceGroupId);
  if (existing.length > 0) return { data: sortEvents(existing) };

  const inserted = await insertEventRows(
    changes.map((c) => ({
      matchId,
      participationId,
      eventType: c.eventType,
      delta: c.delta,
      commanderIdSource: c.eventType === 'commander_damage' ? c.commanderIdSource ?? null : null,
      turnDurationSeconds: null,
    })),
    debounceGroupId,
  );

  await applyCounterDeltas(counterDeltas(inserted), 1);

  return { data: sortEvents(inserted) };
}

// ─────────────────────────────────────────────
// undoEvents — id-explicit undo
// ─────────────────────────────────────────────

/** Upper bound on ids per undo request (one group is a handful of events). */
export const MAX_UNDO_IDS = 50;

/**
 * Undo exactly `eventIds` of `matchId` — never anything else.
 *
 * The flip is ONE `UPDATE … WHERE is_undone = false RETURNING`, so when two
 * phones undo the same event at once only one of them gets the row back, and
 * only that one reverts the counters. Ids already undone are reported, not
 * reverted again. Undo is soft (BR-TRACK-11): rows stay in the log.
 */
export async function undoEvents(matchId: string, eventIds: string[]): Promise<UndoEventsResult> {
  const [match] = await db
    .select({ status: matches.status })
    .from(matches)
    .where(eq(matches.id, matchId))
    .limit(1);

  if (!match) return { notFound: true };

  const ids = Array.from(new Set(eventIds));
  if (ids.length === 0) return { data: { undone: [], alreadyUndone: [], unknown: [] } };

  // Mark as undone. For a player_died event this is also what removes its
  // killer: the "Killed by" columns are left as they are, and a killer on an
  // undone row counts for nothing (see the rule on `matchEvents`).
  const flipped = await db
    .update(matchEventsCore)
    .set({ isUndone: true })
    .where(
      and(
        eq(matchEventsCore.matchId, matchId),
        inArray(matchEventsCore.id, ids),
        eq(matchEventsCore.isUndone, false),
      ),
    )
    .returning();

  await applyCounterDeltas(counterDeltas(flipped), -1);

  const flippedIds = new Set(flipped.map((e) => e.id));
  const rest = ids.filter((id) => !flippedIds.has(id));
  let alreadyUndone: string[] = [];
  if (rest.length > 0) {
    const found = await db
      .select({ id: matchEventsCore.id })
      .from(matchEventsCore)
      .where(and(eq(matchEventsCore.matchId, matchId), inArray(matchEventsCore.id, rest)));
    const foundIds = new Set(found.map((r) => r.id));
    alreadyUndone = rest.filter((id) => foundIds.has(id));
  }

  return {
    data: {
      undone: sortEvents(flipped.map((row) => withNoKiller(row))),
      alreadyUndone,
      unknown: rest.filter((id) => !alreadyUndone.includes(id)),
    },
  };
}

// ─────────────────────────────────────────────
// undoLastEvent — legacy, id-less undo
// ─────────────────────────────────────────────

/**
 * The undo older app bundles send (no ids): picks the newest undoable group
 * of the match by `created_at desc, id desc` — deterministic, unlike the old
 * `created_at`-only order — and undoes it through `undoEvents`.
 *
 * Undo is soft — the event remains in the log (BR-TRACK-11).
 */
export async function undoLastEvent(matchId: string): Promise<UndoResult> {
  const [match] = await db
    .select({ status: matches.status })
    .from(matches)
    .where(eq(matches.id, matchId))
    .limit(1);

  if (!match) return { notFound: true };

  // A concurrent undo can take the group between the read and the flip; try
  // the next newest a couple of times before giving up.
  for (let attempt = 0; attempt < 3; attempt++) {
    const group = await loadNewestUndoGroup(matchId);
    if (group.length === 0) return { noEvents: true };

    const result = await undoEvents(matchId, group.map((e) => e.id));
    if ('notFound' in result) return { notFound: true };
    const { undone } = result.data;
    if (undone.length > 0) return { data: undone[undone.length - 1], events: undone };
  }
  return { noEvents: true };
}

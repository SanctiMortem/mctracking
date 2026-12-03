/**
 * matchEventGroups — every query that names `match_events.debounce_group_id`
 * (migration 0018). Server-only.
 *
 * Each one fails soft: on a database without the column it falls back to the
 * SQL the tracker sent before 0018 (through `matchEventsCore`) or answers
 * "no groups". So the deploy and the migration can land in either order; until
 * 0018 is applied, events are simply written and undone one at a time.
 *
 * The grouping/ordering rules themselves are pure, in services/undoGroups.ts.
 */
import { and, desc, eq, isNotNull } from 'drizzle-orm';

import { db } from '@/services/db';
import { matchEventsCore, matchEventsGrouped, withNoKiller } from '@/db/matchEventsCore';
import type { MatchEvent } from '@/db/index';
import { newestGroupFromDescRows } from '@/services/undoGroups';

/**
 * True when a query failed because `debounce_group_id` does not exist yet.
 * Drizzle wraps the driver's error, so the code is looked for on the error
 * and on its causes.
 */
export function isMissingGroupColumnError(error: unknown): boolean {
  let current: unknown = error;
  for (let depth = 0; depth < 4 && current && typeof current === 'object'; depth++) {
    const { code, message, cause } = current as { code?: unknown; message?: unknown; cause?: unknown };
    if (code === '42703') return true; // undefined_column
    if (
      typeof message === 'string' &&
      /does not exist/i.test(message) &&
      /debounce_group_id/i.test(message) &&
      // The driver's message, not Drizzle's "Failed query: <sql>" wrapper.
      !/^Failed query/i.test(message)
    ) {
      return true;
    }
    current = cause;
  }
  return false;
}

export type NewEventRow = {
  matchId: string;
  participationId: string;
  eventType: MatchEvent['eventType'];
  delta: number;
  commanderIdSource: string | null;
  turnDurationSeconds: number | null;
};

/**
 * Insert `rows` in ONE statement (so they share a created_at and either all
 * land or none do), tagged with `groupId` when the column exists.
 */
export async function insertEventRows(rows: NewEventRow[], groupId: string | null): Promise<MatchEvent[]> {
  const values = rows.map((r) => ({ ...r, isUndone: false }));
  if (groupId) {
    try {
      const inserted = await db
        .insert(matchEventsGrouped)
        .values(values.map((v) => ({ ...v, debounceGroupId: groupId })))
        .returning();
      return inserted.map((row) => withNoKiller(row));
    } catch (e) {
      if (!isMissingGroupColumnError(e)) throw e;
    }
  }
  const inserted = await db.insert(matchEventsCore).values(values).returning();
  return inserted.map((row) => withNoKiller(row));
}

/**
 * Events already written under `groupId` in this match — lets a retried
 * flush POST (first attempt landed, response lost) return what is there
 * instead of writing the change twice. Empty when the column is missing.
 */
export async function findGroupEvents(matchId: string, groupId: string): Promise<MatchEvent[]> {
  try {
    const rows = await db
      .select()
      .from(matchEventsGrouped)
      .where(and(eq(matchEventsGrouped.matchId, matchId), eq(matchEventsGrouped.debounceGroupId, groupId)));
    return rows.map((row) => withNoKiller(row));
  } catch (e) {
    if (isMissingGroupColumnError(e)) return [];
    throw e;
  }
}

/** Enough rows to always contain a whole group (life + poison + every source). */
const NEWEST_ROWS = 24;

/**
 * The newest undoable group of a match, ordered `created_at desc, id desc` —
 * the deterministic order the legacy undo and the sync poll use. Without the
 * column, the newest single event. Empty when nothing is undoable.
 */
export async function loadNewestUndoGroup(matchId: string): Promise<MatchEvent[]> {
  const where = (t: typeof matchEventsCore | typeof matchEventsGrouped) =>
    and(eq(t.matchId, matchId), eq(t.isUndone, false));
  try {
    const rows = await db
      .select()
      .from(matchEventsGrouped)
      .where(where(matchEventsGrouped))
      .orderBy(desc(matchEventsGrouped.createdAt), desc(matchEventsGrouped.id))
      .limit(NEWEST_ROWS);
    return newestGroupFromDescRows(rows.map((row) => withNoKiller(row)));
  } catch (e) {
    if (!isMissingGroupColumnError(e)) throw e;
  }
  const rows = await db
    .select()
    .from(matchEventsCore)
    .where(where(matchEventsCore))
    .orderBy(desc(matchEventsCore.createdAt), desc(matchEventsCore.id))
    .limit(1);
  return rows.map((row) => withNoKiller(row));
}

/**
 * id → group id for every grouped event of a match (opening/resuming a
 * match). Never throws. Empty when the column is missing — the events then read as groups
 * of one, which is exactly what they were before 0018.
 */
export async function loadGroupIds(matchId: string): Promise<Map<string, string>> {
  try {
    const rows = await db
      .select({ id: matchEventsGrouped.id, debounceGroupId: matchEventsGrouped.debounceGroupId })
      .from(matchEventsGrouped)
      .where(and(eq(matchEventsGrouped.matchId, matchId), isNotNull(matchEventsGrouped.debounceGroupId)));
    return new Map(rows.map((r) => [r.id, r.debounceGroupId as string]));
  } catch {
    // Missing column, or any other failure: opening a match must not depend
    // on this read. Without it the events read as groups of one.
    return new Map();
  }
}

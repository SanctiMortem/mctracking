/**
 * matchEventsCore — the match_events table WITHOUT the "Killed by" columns.
 *
 * Same physical table as `matchEvents` in db/schema.ts, built from the same
 * column definitions (`matchEventCoreColumns`), minus the three columns that
 * migration 0016 adds.
 *
 * WHY IT EXISTS
 *   Drizzle names every column of a table in each INSERT, in every
 *   `select()` without a column list and in every `.returning()`. Writing an
 *   event, Undo and opening a match all did one of those against
 *   `matchEvents`, so adding the killer columns there would have made all
 *   three fail with "column does not exist" on any database that has not had
 *   migration 0016 applied — a deploy landing before the migration would
 *   have stopped every tracker write.
 *
 *   Those code paths use this table instead, so the SQL they send is exactly
 *   what it was before "Killed by". Only the feature's own queries
 *   (services/deathKillers.ts) name the new columns, and they fail soft.
 *
 * It lives outside db/schema.ts on purpose: drizzle-kit reads only that
 * file, and must never see two tables called match_events.
 *
 * Once migration 0016 is applied everywhere this could be folded back into
 * `matchEvents`; keeping it costs nothing.
 */
import { pgTable, uuid } from 'drizzle-orm/pg-core';

import { matchEventCoreColumns } from './schema';
import type { MatchEvent } from './index';

export const matchEventsCore = pgTable('match_events', { ...matchEventCoreColumns });

export type MatchEventCore = typeof matchEventsCore.$inferSelect;

/**
 * matchEventsGrouped — the core columns plus `debounce_group_id`
 * (migration 0018), and still none of the "Killed by" columns.
 *
 * Used ONLY by services/matchEventGroups.ts, which catches "column does not
 * exist" and falls back to `matchEventsCore`, so the tracker keeps writing on
 * a database that has not had 0018 applied (it just loses the grouping).
 */
export const matchEventsGrouped = pgTable('match_events', {
  ...matchEventCoreColumns,
  debounceGroupId: uuid('debounce_group_id'),
});

export type MatchEventGrouped = typeof matchEventsGrouped.$inferSelect;

/**
 * A core row as a full MatchEvent, with no killer. True by construction for
 * the rows this is used on: a freshly inserted event, and an undone one (an
 * undone death has no killer — see the rule on `matchEvents`).
 *
 * `debounceGroupId` is taken from the row when it carries one (a
 * `matchEventsGrouped` row), else from the second argument, else null.
 */
export function withNoKiller(
  row: MatchEventCore & { debounceGroupId?: string | null },
  debounceGroupId: string | null = null,
): MatchEvent {
  return {
    ...row,
    debounceGroupId: row.debounceGroupId ?? debounceGroupId,
    killerParticipationId: null,
    killerCommanderId: null,
    deathCause: null,
  };
}

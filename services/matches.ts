/**
 * Match service — createMatch + closeMatch transactions + active-match helpers.
 *
 * isDeckInActiveMatch / isPlayerInActiveMatch are exported so that
 * services/decks.ts and services/players.ts can replace their stubs.
 *
 * MATCH-002, MATCH-003, MATCH-004 (EPIC-02)
 * HIST-001 (EPIC-04) — listMatches
 */
import { and, asc, count, desc, eq, gte, inArray, isNull, lte, ne, or, sql } from 'drizzle-orm';
import { alias } from 'drizzle-orm/pg-core';

import { db } from '@/services/db';
import { deletePlaysForMatch } from '@/services/recording/playsStore';
import {
  commanders,
  deckVersions,
  decks,
  groupMembers,
  matchEventAnnotations,
  matchEvents,
  matchNarrations,
  matchResults,
  matchRoasts,
  matches,
  narrationApprovals,
  narrationFlags,
  participations,
  players,
} from '@/db/schema';
import { matchEventsCore, withNoKiller } from '@/db/matchEventsCore';
import type { Commander, Deck, Match, MatchEvent, MatchResult, Participation, Player } from '@/db/index';
import type { MatchLayout } from '@/db/schema';
import { loadDeathKillers } from '@/services/deathKillers';
import { loadGroupIds } from '@/services/matchEventGroups';
import type { DeathKillerEntry } from '@/services/killedBy';
import { dateToBound } from '@/services/matchHistory';

// ─────────────────────────────────────────────
// Pod membership helper
// ─────────────────────────────────────────────

/** Check if a user is a member of a group. */
async function isGroupMember(userId: string, groupId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: groupMembers.id })
    .from(groupMembers)
    .where(and(eq(groupMembers.groupId, groupId), eq(groupMembers.userId, userId)))
    .limit(1);
  return !!row;
}

/** Check if a user is the creator of a match OR a member of the match's pod. */
async function canManageMatch(userId: string, match: Match): Promise<boolean> {
  if (match.createdBy === userId) return true;
  if (match.groupId) return isGroupMember(userId, match.groupId);
  return false;
}

/** The user's own account player plays in this match. */
async function isSeatedAt(userId: string, matchId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: participations.id })
    .from(participations)
    .innerJoin(players, eq(participations.playerId, players.id))
    .where(and(eq(participations.matchId, matchId), eq(players.accountUserId, userId)))
    .limit(1);
  return !!row;
}

/**
 * Read access to a match: the creator, a member of its pod, or the account
 * player who took part in it. Broader than `canManageMatch` on purpose —
 * a participant who doesn't own the match can still watch it.
 *
 * The rule for match visibility. `getMatchSyncState` repeats it inside its one
 * statement: change both together.
 */
export async function canViewMatch(userId: string, match: Match, matchId: string): Promise<boolean> {
  if (match.createdBy === userId) return true;

  if (match.groupId && (await isGroupMember(userId, match.groupId))) return true;

  const [accountPlayer] = await db
    .select({ id: players.id })
    .from(players)
    .where(and(eq(players.accountUserId, userId), isNull(players.deletedAt)))
    .limit(1);

  if (!accountPlayer) return false;

  const [participated] = await db
    .select({ id: participations.id })
    .from(participations)
    .where(and(eq(participations.matchId, matchId), eq(participations.playerId, accountPlayer.id)))
    .limit(1);

  return !!participated;
}

// ─────────────────────────────────────────────
// Active-match helpers (exported for use in other services)
// ─────────────────────────────────────────────

/**
 * Returns true if the deck is currently in an in_progress match.
 *
 * `liveOnly` counts live tracker matches only (mode 'paper') and ignores
 * virtual table games: the one-live-match-per-deck rule (BR-MATCH-04) never
 * looks at tables. Without it every in-progress match counts, which is what
 * deleting a deck needs.
 */
export async function isDeckInActiveMatch(deckId: string, opts: { liveOnly?: boolean } = {}): Promise<boolean> {
  const conditions = [eq(participations.deckId, deckId), eq(matches.status, 'in_progress')];
  if (opts.liveOnly) conditions.push(ne(matches.mode, 'table'));
  const [row] = await db
    .select({ id: participations.id })
    .from(participations)
    .innerJoin(matches, eq(participations.matchId, matches.id))
    .where(and(...conditions))
    .limit(1);
  return !!row;
}

/**
 * Whether a new match of this mode is held to the one-in-progress-match-per-deck
 * rule. Virtual table games are separate from the live tracker: a deck can sit
 * at any number of tables and in a live match at the same time. Only a new live
 * match is checked, and only against other live matches.
 */
export function deckRuleApplies(mode: 'paper' | 'table'): boolean {
  return mode !== 'table';
}

/** Returns true if the player is currently in an in_progress match. */
export async function isPlayerInActiveMatch(playerId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: participations.id })
    .from(participations)
    .innerJoin(matches, eq(participations.matchId, matches.id))
    .where(and(eq(participations.playerId, playerId), eq(matches.status, 'in_progress')))
    .limit(1);
  return !!row;
}

// ─────────────────────────────────────────────
// createMatch
// ─────────────────────────────────────────────

export type ParticipantInput = {
  player_id: string;
  deck_id: string;
};

export type CreateMatchResult =
  | { data: { match: Match; participations: Participation[] } }
  | { invalidPlayerCount: true }
  | { duplicateDeck: true }
  | { forbidden: string }      // deck_id that caused the 403
  | { deckInActiveMatch: string }; // deck_id already in a live match

/**
 * Creates a Match (status: in_progress) + Participations.
 *
 * Validations (in order):
 *  1. 2–4 participants (BR-MATCH-01)
 *  2. No duplicate deck_id in request (BR-MATCH-02)
 *  3. Deck ownership: personal match → deck.createdBy === userId;
 *     pod match → deck.createdBy must be a member of the group
 *  4. Live matches only: no deck already in another in_progress live match
 *     (BR-MATCH-04). Table games skip this and are never counted.
 *
 * If groupId is provided, the match is scoped to that pod.
 */
export async function createMatch(
  userId: string,
  participants: ParticipantInput[],
  groupId?: string | null,
  startingLifeTotal: number = 40,
  layout?: MatchLayout | null,
  tracksTurns: boolean = true,
  mode: 'paper' | 'table' = 'paper',
): Promise<CreateMatchResult> {
  // 1. Count
  if (participants.length < 2 || participants.length > 4) {
    return { invalidPlayerCount: true };
  }

  // 2. Duplicate deck_ids in this request
  const deckIds = participants.map((p) => p.deck_id);
  if (new Set(deckIds).size !== deckIds.length) {
    return { duplicateDeck: true };
  }

  // 3. Ownership check
  const deckRows = await db
    .select({ id: decks.id, createdBy: decks.createdBy })
    .from(decks)
    .where(and(inArray(decks.id, deckIds), isNull(decks.deletedAt)));

  if (groupId) {
    // Pod match: verify caller is a member, and each deck belongs to a pod member
    const memberRows = await db
      .select({ userId: groupMembers.userId })
      .from(groupMembers)
      .where(eq(groupMembers.groupId, groupId));

    const memberUserIds = new Set(memberRows.map((r) => r.userId));
    if (!memberUserIds.has(userId)) {
      return { forbidden: 'not_a_member' };
    }

    for (const deckId of deckIds) {
      const row = deckRows.find((d) => d.id === deckId);
      if (!row || !memberUserIds.has(row.createdBy)) {
        return { forbidden: deckId };
      }
    }
  } else {
    // Personal match: each deck must belong to the calling user
    for (const deckId of deckIds) {
      const row = deckRows.find((d) => d.id === deckId);
      if (!row || row.createdBy !== userId) {
        return { forbidden: deckId };
      }
    }
  }

  // 4. Conflict — no deck already in another live match. Table games are
  //    not checked and do not count (deckRuleApplies).
  if (deckRuleApplies(mode)) {
    for (const deckId of deckIds) {
      if (await isDeckInActiveMatch(deckId, { liveOnly: true })) {
        return { deckInActiveMatch: deckId };
      }
    }
  }

  // Each deck's current list version, so stats can be split by version (DECK-007).
  // Rows come back oldest → newest, so the last one written per deck wins.
  const versionRows = await db
    .select({ id: deckVersions.id, deckId: deckVersions.deckId })
    .from(deckVersions)
    .where(inArray(deckVersions.deckId, deckIds))
    .orderBy(asc(deckVersions.versionNumber));
  const currentVersion = new Map(versionRows.map((v) => [v.deckId, v.id]));

  // 5. Insert match then participations (neon-http does not support transactions)
  const [match] = await db
    .insert(matches)
    .values({ createdBy: userId, groupId: groupId ?? null, layout: layout ?? null, tracksTurns, mode })
    .returning();

  const inserted = await db
    .insert(participations)
    .values(
      participants.map((p) => ({
        matchId: match.id,
        playerId: p.player_id,
        deckId: p.deck_id,
        deckVersionId: currentVersion.get(p.deck_id) ?? null,
        lifeTotal: startingLifeTotal,
        poisonCounters: 0,
        commanderDamage: {},
      })),
    )
    .returning();

  return { data: { match, participations: inserted } };
}

// ─────────────────────────────────────────────
// closeMatch
// ─────────────────────────────────────────────

export type CloseAction =
  | { action: 'win'; winner_participation_id: string; win_condition: string }
  | { action: 'draw' }
  | { action: 'abandon' };

export type CloseMatchResult =
  | { data: { match: Match; result: MatchResult | null } }
  | { notFound: true }
  | { alreadyClosed: true }
  | { forbidden: true }
  | { invalidWinCondition: true }
  | { participationNotFound: true }; // winner_participation_id not in this match

const VALID_WIN_CONDITIONS = new Set([
  'combat_damage', 'commander_damage', 'infect', 'combo', 'mill', 'scoop', 'concede', 'other',
]);

/**
 * Closes a match in one of three ways:
 *  - win:    sets completed, creates MatchResult, marks winner/losers
 *  - draw:   sets completed, creates MatchResult (is_draw=true), marks all draw
 *  - abandon: sets abandoned, no MatchResult, participation results stay null (BR-MATCH-06)
 *
 * All mutations run in a single transaction.
 */
export async function closeMatch(
  userId: string,
  matchId: string,
  input: CloseAction,
): Promise<CloseMatchResult> {
  // 1. Fetch match
  const [match] = await db
    .select()
    .from(matches)
    .where(eq(matches.id, matchId))
    .limit(1);

  if (!match) return { notFound: true };
  if (match.status !== 'in_progress') return { alreadyClosed: true };

  // Allow creator or any pod member to close; at a table game, any seated player.
  if (!(await canManageMatch(userId, match)) && !(match.mode === 'table' && (await isSeatedAt(userId, matchId)))) {
    return { forbidden: true };
  }

  // 2. Validate win_condition enum
  if (input.action === 'win' && !VALID_WIN_CONDITIONS.has(input.win_condition)) {
    return { invalidWinCondition: true };
  }

  // 3. Fetch all participations for this match
  const parts = await db
    .select()
    .from(participations)
    .where(eq(participations.matchId, matchId));

  // 4. Validate winner belongs to this match
  if (input.action === 'win') {
    const winner = parts.find((p) => p.id === input.winner_participation_id);
    if (!winner) return { participationNotFound: true };
  }

  // 5. Sequential updates (neon-http does not support transactions)
  const now = new Date();
  const newStatus = input.action === 'abandon' ? 'abandoned' : 'completed';

  const [updatedMatch] = await db
    .update(matches)
    .set({ status: newStatus, endedAt: now })
    .where(eq(matches.id, matchId))
    .returning();

  let matchResult: MatchResult | null = null;

  if (input.action === 'win') {
    // Mark winner
    await db
      .update(participations)
      .set({ result: 'win' })
      .where(eq(participations.id, input.winner_participation_id));

    // Mark losers
    await db
      .update(participations)
      .set({ result: 'lose' })
      .where(and(eq(participations.matchId, matchId), ne(participations.id, input.winner_participation_id)));

    // Create MatchResult
    const [mr] = await db
      .insert(matchResults)
      .values({
        matchId,
        winnerParticipationId: input.winner_participation_id,
        winCondition: input.win_condition as MatchResult['winCondition'],
        isDraw: false,
      })
      .returning();
    matchResult = mr;

  } else if (input.action === 'draw') {
    // Mark all draw
    await db
      .update(participations)
      .set({ result: 'draw' })
      .where(eq(participations.matchId, matchId));

    // Create MatchResult (no winner, is_draw=true)
    const [mr] = await db
      .insert(matchResults)
      .values({
        matchId,
        winnerParticipationId: null,
        winCondition: 'other',
        isDraw: true,
      })
      .returning();
    matchResult = mr;
  }
  // abandon: no participation updates, no MatchResult

  return { data: { match: updatedMatch, result: matchResult } };
}

// ─────────────────────────────────────────────
// updateMatchResult (15-min edit window)
// ─────────────────────────────────────────────

/** How long after a match ends its result — and its "Killed by" choices — can still be edited. */
export const EDIT_WINDOW_MS = 15 * 60 * 1000; // 15 minutes

export type UpdateResultAction =
  | { action: 'update_result'; winner_participation_id: string; win_condition: string }
  | { action: 'update_result_draw' };

export type UpdateResultResult =
  | { data: { match: Match; result: MatchResult | null } }
  | { notFound: true }
  | { forbidden: true }
  | { editWindowExpired: true }
  | { notCompleted: true }
  | { invalidWinCondition: true }
  | { participationNotFound: true };

/**
 * Allows editing the winner and win condition of a completed match
 * within 15 minutes of endedAt.
 */
export async function updateMatchResult(
  userId: string,
  matchId: string,
  input: UpdateResultAction,
): Promise<UpdateResultResult> {
  const [match] = await db
    .select()
    .from(matches)
    .where(eq(matches.id, matchId))
    .limit(1);

  if (!match) return { notFound: true };
  if (!(await canManageMatch(userId, match))) return { forbidden: true };
  if (match.status !== 'completed') return { notCompleted: true };

  // Check 15-min edit window
  if (!match.endedAt || Date.now() - new Date(match.endedAt).getTime() > EDIT_WINDOW_MS) {
    return { editWindowExpired: true };
  }

  if (input.action === 'update_result') {
    if (!VALID_WIN_CONDITIONS.has(input.win_condition)) {
      return { invalidWinCondition: true };
    }

    const parts = await db
      .select()
      .from(participations)
      .where(eq(participations.matchId, matchId));

    const winner = parts.find((p) => p.id === input.winner_participation_id);
    if (!winner) return { participationNotFound: true };

    // Delete old result
    await db.delete(matchResults).where(eq(matchResults.matchId, matchId));

    // Reset all participation results
    await db
      .update(participations)
      .set({ result: 'lose' })
      .where(eq(participations.matchId, matchId));

    // Mark winner
    await db
      .update(participations)
      .set({ result: 'win' })
      .where(eq(participations.id, input.winner_participation_id));

    // Create new result
    const [mr] = await db
      .insert(matchResults)
      .values({
        matchId,
        winnerParticipationId: input.winner_participation_id,
        winCondition: input.win_condition as MatchResult['winCondition'],
        isDraw: false,
      })
      .returning();

    return { data: { match, result: mr } };
  }

  // update_result_draw
  await db.delete(matchResults).where(eq(matchResults.matchId, matchId));

  await db
    .update(participations)
    .set({ result: 'draw' })
    .where(eq(participations.matchId, matchId));

  const [mr] = await db
    .insert(matchResults)
    .values({
      matchId,
      winnerParticipationId: null,
      winCondition: 'other',
      isDraw: true,
    })
    .returning();

  return { data: { match, result: mr } };
}

// ─────────────────────────────────────────────
// getMatchById
// ─────────────────────────────────────────────

export type ParticipationDetail = Pick<
  Participation,
  'id' | 'matchId' | 'playerId' | 'deckId' | 'result' | 'lifeTotal' | 'poisonCounters' | 'commanderDamage' | 'createdAt'
> & {
  player: Pick<Player, 'id' | 'name'>;
  deck: Pick<Deck, 'id' | 'name'>;
  commander: Pick<Commander, 'id' | 'name' | 'colorIdentity' | 'artCrop' | 'isPartner'>;
  commander2: Pick<Commander, 'id' | 'name' | 'colorIdentity' | 'artCrop' | 'isPartner'> | null;
};

export type GetMatchByIdResult =
  | {
      data: {
        match: Match;
        participations: ParticipationDetail[];
        result: MatchResult | null;
        events: MatchEvent[];
        /**
         * "Killed by": the current selection of each dead player, in the
         * order they died. null = not available (the killer columns are not
         * in this database yet, or reading them failed).
         */
        deathKillers: DeathKillerEntry[] | null;
      };
    }
  | { notFound: true };

/**
 * Compact live state for a match, polled by every tracker that has it open.
 *
 * Turn state is derived HERE rather than shipping the raw event log, for two
 * reasons. First, the payload stays the same small size whether the match has
 * 10 events or 10,000 — this is polled every few seconds per device. Second,
 * undo needs no cursor bookkeeping: `is_undone` flips an existing row rather
 * than appending a new one, so an incremental "events since X" feed would
 * silently miss undos performed on another device. Re-deriving from current
 * rows each poll is always correct by construction.
 */
export type MatchSyncState = {
  status: Match['status'];
  /** Authoritative counter snapshot — the columns the event writer maintains. */
  participations: {
    id: string;
    lifeTotal: number;
    poisonCounters: number;
    commanderDamage: unknown;
  }[];
  /** participationId → turns taken. */
  turnCounts: Record<string, number>;
  /** participationId → seconds across COMPLETED turns (excludes the one in flight). */
  elapsed: Record<string, number>;
  /** Participation whose turn it currently is, or null before the first turn. */
  lastActorId: string | null;
  /** When that turn began — lets an observing device show a live in-flight clock. */
  lastTurnPassedAt: string | null;
  deadParticipationIds: string[];
  /** Players who died and came back into the game. Absent on an older server. */
  cameBackParticipationIds?: string[];
  /** Drives the Undo button's enabled state across devices. */
  undoableEventCount: number;
  /**
   * The match's newest undoable group (one debounce flush, or one event), by
   * `created_at desc, id desc` — what a match-wide Undo would revert if this
   * device has nothing newer. Lets a phone undo another phone's action by its
   * exact ids. Absent when the read failed (an older server never sends it).
   */
  undoTarget?: MatchEvent[];
  /**
   * "Killed by" (Labs): the current selection of each dead player, in the
   * order they died — one entry per dead player, including those with nothing
   * selected, so the list also gives the order of deaths.
   *
   * Only present when the caller asked for it (`?killers=1`), so devices
   * without the Labs switch cost and risk nothing extra per poll.
   *   array      the selections
   *   null       the killer columns are not in this database yet (older servers)
   *   left out   not asked for
   */
  deathKillers?: DeathKillerEntry[] | null;
  /**
   * Server time when this snapshot was built. A client compares its own
   * just-written events against it to tell "the server hasn't seen my write
   * yet" apart from "the server says this was undone elsewhere".
   */
  syncedAt: string;
  /**
   * Fingerprint of everything above except `syncedAt`. A client that sends it
   * back (`?since=`) gets `MatchSyncUnchanged` while nothing has changed.
   * Absent on an older server.
   */
  version?: string;
};

/** The answer to `?since=<version>` when the state is still that version. */
export type MatchSyncUnchanged = { unchanged: true; version: string; syncedAt: string };

export type GetMatchSyncStateResult =
  | { data: MatchSyncState | MatchSyncUnchanged }
  | { notFound: true };

const isoTime = (column: string) => sql.raw(`to_char(${column}, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`);

/**
 * One statement, because it runs every few seconds per device: Neon bills the
 * bytes of each answer, and one row costs a fraction of six result sets with
 * their column descriptions. The database builds the state, takes its
 * fingerprint, and sends the state only when it differs from `since`, so a
 * change can never be missed: the comparison is over the state itself.
 *
 * Who may see it: the same rule as `canViewMatch` (creator, pod member, or
 * the account player who took part). Keep the two in step.
 */
export async function getMatchSyncState(
  userId: string,
  matchId: string,
  options: { includeKillers?: boolean; since?: string | null } = {},
): Promise<GetMatchSyncStateResult> {
  const { rows } = await db.execute<{ version: string; state: MatchSyncState | string | null }>(sql`
    with m as (
      select id, status from matches
      where id = ${matchId} and (
        created_by = ${userId}
        or exists (select 1 from group_members g where g.group_id = matches.group_id and g.user_id = ${userId})
        or exists (
          select 1 from participations p join players pl on pl.id = p.player_id
          where p.match_id = matches.id and pl.account_user_id = ${userId} and pl.deleted_at is null
        )
      )
    ), e as materialized (
      select match_events.* from match_events join m on m.id = match_events.match_id where not is_undone
    ), turns as (
      -- The duration on a turn_passed event belongs to the OUTGOING player:
      -- the participation on the previous one. The first turn has none.
      select participation_id, turn_duration_seconds, created_at,
        lag(participation_id) over (order by created_at, id) as outgoing,
        row_number() over (order by created_at desc, id desc) as back
      from e where event_type = 'turn_passed'
    ), head as (
      select id, debounce_group_id from e order by created_at desc, id desc limit 1
    ), state as (
      select jsonb_build_object(
        'status', m.status,
        'participations', (
          select coalesce(jsonb_agg(jsonb_build_object(
            'id', p.id, 'lifeTotal', p.life_total, 'poisonCounters', p.poison_counters, 'commanderDamage', p.commander_damage
          ) order by p.created_at, p.id), '[]') from participations p where p.match_id = m.id),
        'turnCounts', (
          select coalesce(jsonb_object_agg(participation_id, n), '{}')
          from (select participation_id, count(*) as n from turns group by participation_id) t),
        'elapsed', (
          select coalesce(jsonb_object_agg(outgoing, seconds), '{}')
          from (
            select outgoing, sum(turn_duration_seconds) as seconds from turns
            where outgoing is not null and turn_duration_seconds is not null group by outgoing
          ) t),
        'lastActorId', (select participation_id from turns where back = 1),
        'lastTurnPassedAt', (select ${isoTime('created_at')} from turns where back = 1),
        'deadParticipationIds', (
          select coalesce(jsonb_agg(participation_id order by at, participation_id), '[]')
          from (select participation_id, min(created_at) as at from e where event_type = 'player_died' group by participation_id) d),
        -- A comeback is a life change of 0, see services/comeback.ts.
        'cameBackParticipationIds', (
          select coalesce(jsonb_agg(participation_id order by at, participation_id), '[]')
          from (select participation_id, min(created_at) as at from e where event_type = 'life_change' and delta = 0 group by participation_id) d),
        'undoableEventCount', (select count(*) from e),
        -- The newest event and the rest of its flush (services/undoGroups.ts).
        'undoTarget', (
          select coalesce(jsonb_agg(jsonb_build_object(
            'id', e.id, 'matchId', e.match_id, 'participationId', e.participation_id, 'eventType', e.event_type,
            'delta', e.delta, 'commanderIdSource', e.commander_id_source, 'isUndone', e.is_undone,
            'turnDurationSeconds', e.turn_duration_seconds, 'createdAt', ${isoTime('e.created_at')},
            'debounceGroupId', e.debounce_group_id,
            'killerParticipationId', null, 'killerCommanderId', null, 'deathCause', null
          ) order by date_trunc('milliseconds', e.created_at), e.id), '[]')
          from e join head on e.id = head.id or e.debounce_group_id = head.debounce_group_id)
      ) ${
        options.includeKillers
          ? sql`|| jsonb_build_object('deathKillers', (
          -- Each dead player's LATEST death, oldest first (latestDeathPerParticipation).
          select coalesce(jsonb_agg(jsonb_build_object(
            'participationId', participation_id, 'deathCause', death_cause,
            'killerParticipationId', killer_participation_id, 'killerCommanderId', killer_commander_id
          ) order by created_at, id), '[]')
          from (
            select distinct on (participation_id) * from e where event_type = 'player_died'
            order by participation_id, created_at desc, id desc
          ) d))`
          : sql``
      } as body from m
    )
    select md5(body::text) as version,
      case when md5(body::text) = ${options.since ?? ''} then null else body end as state
    from state`);

  const row = rows[0];
  if (!row) return { notFound: true };

  const syncedAt = new Date().toISOString();
  if (row.state === null) return { data: { unchanged: true, version: row.version, syncedAt } };
  const state = typeof row.state === 'string' ? (JSON.parse(row.state) as MatchSyncState) : row.state;
  return { data: { ...state, syncedAt, version: row.version } };
}

/**
 * Returns a match with participations (player + deck + commander[s] embedded), optional MatchResult,
 * and the full ordered event log (asc by createdAt — UI reverses for display).
 * Returns notFound if the match doesn't exist or was created by a different user.
 *
 * MATCH-004 (EPIC-02) · HIST-003 (EPIC-04) — added events
 */
export async function getMatchById(userId: string, matchId: string): Promise<GetMatchByIdResult> {
  // 1. Fetch match
  const [match] = await db
    .select()
    .from(matches)
    .where(eq(matches.id, matchId))
    .limit(1);

  if (!match) return { notFound: true };

  // Access check: creator, pod member, or account player who participated
  if (!(await canViewMatch(userId, match, matchId))) return { notFound: true };

  // 2. Fetch participations with player / deck / both commanders joined
  const c1 = alias(commanders, 'commander1');
  const c2 = alias(commanders, 'commander2');

  const rows = await db
    .select({
      id: participations.id,
      matchId: participations.matchId,
      playerId: participations.playerId,
      deckId: participations.deckId,
      result: participations.result,
      lifeTotal: participations.lifeTotal,
      poisonCounters: participations.poisonCounters,
      commanderDamage: participations.commanderDamage,
      createdAt: participations.createdAt,
      playerName: players.name,
      deckName: decks.name,
      c1Id: c1.id,
      c1Name: c1.name,
      c1ColorIdentity: c1.colorIdentity,
      c1ArtCrop: c1.artCrop,
      c1IsPartner: c1.isPartner,
      c2Id: c2.id,
      c2Name: c2.name,
      c2ColorIdentity: c2.colorIdentity,
      c2ArtCrop: c2.artCrop,
      c2IsPartner: c2.isPartner,
    })
    .from(participations)
    .innerJoin(players, eq(participations.playerId, players.id))
    .innerJoin(decks, eq(participations.deckId, decks.id))
    .innerJoin(c1, eq(decks.commanderId, c1.id))
    .leftJoin(c2, eq(decks.commanderId2, c2.id))
    .where(eq(participations.matchId, matchId))
    .orderBy(asc(participations.createdAt), asc(participations.id));

  const participationDetails: ParticipationDetail[] = rows.map((row) => ({
    id: row.id,
    matchId: row.matchId,
    playerId: row.playerId,
    deckId: row.deckId,
    result: row.result,
    lifeTotal: row.lifeTotal,
    poisonCounters: row.poisonCounters,
    commanderDamage: row.commanderDamage,
    createdAt: row.createdAt,
    player: { id: row.playerId, name: row.playerName },
    deck: { id: row.deckId, name: row.deckName },
    commander: {
      id: row.c1Id,
      name: row.c1Name,
      colorIdentity: row.c1ColorIdentity,
      artCrop: row.c1ArtCrop,
      isPartner: row.c1IsPartner,
    },
    commander2: row.c2Id !== null
      ? {
          id: row.c2Id,
          name: row.c2Name!,
          colorIdentity: row.c2ColorIdentity!,
          artCrop: row.c2ArtCrop,
          isPartner: row.c2IsPartner!,
        }
      : null,
  }));

  // 3. Fetch match result (null when in_progress or abandoned) + events in parallel.
  //
  // The events are read through `matchEventsCore` — the columns every
  // database has — so opening a match cannot fail on a database without the
  // "Killed by" columns. Those come from their own read, which answers
  // "unavailable" instead of throwing (and so cannot reject this Promise.all).
  const [matchResult, coreEvents, killers, groupIds] = await Promise.all([
    db
      .select()
      .from(matchResults)
      .where(eq(matchResults.matchId, matchId))
      .limit(1)
      .then(([r]) => r ?? null),
    db
      .select()
      .from(matchEventsCore)
      .where(eq(matchEventsCore.matchId, matchId))
      // id breaks created_at ties so every reader sees one deterministic order
      // (the same one Undo uses — services/undoGroups.ts).
      .orderBy(asc(matchEventsCore.createdAt), asc(matchEventsCore.id)),
    loadDeathKillers(matchId),
    // Never throws; empty without migration 0018 (events read as groups of one).
    loadGroupIds(matchId),
  ]);

  // A killer is reported only on a death that is not undone: `killers.rows`
  // holds nothing else, and every other event gets explicit nulls.
  const killerByEventId = new Map(
    killers.status === 'ok' ? killers.rows.map((k) => [k.id, k] as const) : [],
  );
  const events: MatchEvent[] = coreEvents.map((e) => {
    const k = killerByEventId.get(e.id);
    const debounceGroupId = groupIds.get(e.id) ?? null;
    return k
      ? {
          ...e,
          debounceGroupId,
          deathCause: k.deathCause,
          killerParticipationId: k.killerParticipationId,
          killerCommanderId: k.killerCommanderId,
        }
      : withNoKiller(e, debounceGroupId);
  });

  return {
    data: {
      match,
      participations: participationDetails,
      result: matchResult,
      events,
      deathKillers: killers.status === 'ok' ? killers.entries : null,
    },
  };
}

// ─────────────────────────────────────────────
// listMatches
// HIST-001 (EPIC-04) · ADR-008 (offset pagination)
// BR-MATCH-07 (exclude in_progress) · BR-STATS-08 (filters)
// ─────────────────────────────────────────────

export type ListMatchesFilters = {
  playerId?: string;
  deckId?: string;
  commanderId?: string;
  /** 'win' | 'lose' | 'draw' filter participation result; 'abandoned' filters match status */
  result?: 'win' | 'lose' | 'draw' | 'abandoned';
  winCondition?: string;
  /** ISO date string — inclusive lower bound on matches.ended_at */
  dateFrom?: string;
  /** ISO date string — inclusive upper bound on matches.ended_at; a plain day includes that whole day */
  dateTo?: string;
  /** Default 20, max 100 */
  limit?: number;
  /** Default 0 */
  offset?: number;
  /** When set, return matches scoped to this pod (group) instead of user-owned matches */
  groupId?: string;
};

export type MatchSummary = {
  match: Match;
  participations: ParticipationDetail[];
  result: MatchResult | null;
};

export type ListMatchesResult = {
  data: {
    matches: MatchSummary[];
    total: number;
    limit: number;
    offset: number;
    has_more: boolean;
  };
};

/**
 * Returns a paginated, filtered list of matches for a user (BR-MATCH-07: always excludes
 * in_progress). Each entry includes full participations (player + deck + commander embedded)
 * and the optional MatchResult.
 *
 * Filters that touch participations (player_id, deck_id, result, commander_id) resolve
 * qualifying match IDs via a separate subquery, then apply them as an IN clause on matches.
 * Pagination is offset-based (ADR-008).
 *
 * HIST-001 (EPIC-04)
 */
export async function listMatches(
  userId: string,
  filters: ListMatchesFilters = {},
): Promise<ListMatchesResult> {
  const {
    playerId, deckId, commanderId, result, winCondition,
    dateFrom, dateTo, limit = 20, offset = 0, groupId,
  } = filters;

  // ── Step 1: Base match conditions ──
  // BR-MATCH-07: always exclude in_progress
  // Pod scope: show all pod matches (the route has checked membership)
  // Personal scope: show matches where the user's account player participated
  //   OR matches the user created (covers guest-player-only matches)
  const matchConditions = [
    ne(matches.status, 'in_progress'),
    // Virtual table games are a Labs test: kept out of history until the feature is done.
    ne(matches.mode, 'table'),
    groupId
      ? eq(matches.groupId, groupId)
      : or(
          eq(matches.createdBy, userId),
          inArray(
            matches.id,
            db
              .select({ matchId: participations.matchId })
              .from(participations)
              .innerJoin(players, eq(participations.playerId, players.id))
              .where(and(eq(players.accountUserId, userId), isNull(players.deletedAt))),
          ),
        ),
    result === 'abandoned' ? eq(matches.status, 'abandoned') : undefined,
    dateFrom ? gte(matches.endedAt, new Date(dateFrom)) : undefined,
    dateTo ? lte(matches.endedAt, dateToBound(dateTo)) : undefined,
  ];

  // ── Step 2: Participation-based filters → qualifying match IDs ──
  const needsPartFilter = !!(
    playerId || deckId || commanderId || (result && result !== 'abandoned')
  );

  if (needsPartFilter) {
    const partConditions = [
      playerId ? eq(participations.playerId, playerId) : undefined,
      deckId ? eq(participations.deckId, deckId) : undefined,
      result && result !== 'abandoned'
        ? eq(participations.result, result as 'win' | 'lose' | 'draw')
        : undefined,
    ];

    let qualifyingRows: { matchId: string }[];

    if (commanderId) {
      // commander_id filter: match if either commander slot equals commanderId (BR-TRACK-03: partners)
      const commanderCond = or(
        eq(decks.commanderId, commanderId),
        eq(decks.commanderId2, commanderId),
      )!;
      qualifyingRows = await db
        .select({ matchId: participations.matchId })
        .from(participations)
        .innerJoin(decks, eq(participations.deckId, decks.id))
        .where(and(...partConditions, commanderCond))
        .groupBy(participations.matchId);
    } else {
      qualifyingRows = await db
        .select({ matchId: participations.matchId })
        .from(participations)
        .where(and(...partConditions))
        .groupBy(participations.matchId);
    }

    const qualifyingIds = qualifyingRows.map((r) => r.matchId);
    if (qualifyingIds.length === 0) {
      return { data: { matches: [], total: 0, limit, offset, has_more: false } };
    }
    matchConditions.push(inArray(matches.id, qualifyingIds));
  }

  // ── Step 3: win_condition filter via matchResults ──
  if (winCondition) {
    const mrRows = await db
      .select({ matchId: matchResults.matchId })
      .from(matchResults)
      .where(eq(matchResults.winCondition, winCondition as MatchResult['winCondition']));
    const mrIds = mrRows.map((r) => r.matchId);
    if (mrIds.length === 0) {
      return { data: { matches: [], total: 0, limit, offset, has_more: false } };
    }
    matchConditions.push(inArray(matches.id, mrIds));
  }

  const where = and(...matchConditions);

  // ── Step 4: Count + paginate (ADR-008: offset-based) ──
  const [countRow] = await db.select({ count: count() }).from(matches).where(where);
  const total = Number(countRow?.count ?? 0);

  const matchRows = await db
    .select()
    .from(matches)
    .where(where)
    .orderBy(desc(matches.endedAt))
    .limit(limit)
    .offset(offset);

  if (matchRows.length === 0) {
    return { data: { matches: [], total, limit, offset, has_more: false } };
  }

  const matchIds = matchRows.map((m) => m.id);

  // ── Step 5: Load participations for the paginated match IDs ──
  // The commanders come on their own: a page repeats the same few decks, and
  // their art addresses are the longest thing on a row.
  const partRows = await db
    .select({
      id: participations.id,
      matchId: participations.matchId,
      playerId: participations.playerId,
      deckId: participations.deckId,
      result: participations.result,
      lifeTotal: participations.lifeTotal,
      poisonCounters: participations.poisonCounters,
      commanderDamage: participations.commanderDamage,
      createdAt: participations.createdAt,
      playerName: players.name,
      deckName: decks.name,
      commanderId: decks.commanderId,
      commanderId2: decks.commanderId2,
    })
    .from(participations)
    .innerJoin(players, eq(participations.playerId, players.id))
    .innerJoin(decks, eq(participations.deckId, decks.id))
    .where(inArray(participations.matchId, matchIds));

  const pageCommanderIds = [
    ...new Set(partRows.flatMap((r) => [r.commanderId, r.commanderId2]).filter((id): id is string => !!id)),
  ];
  const [commanderRows, resultRows] = await Promise.all([
    pageCommanderIds.length > 0
      ? db
          .select({
            id: commanders.id,
            name: commanders.name,
            colorIdentity: commanders.colorIdentity,
            artCrop: commanders.artCrop,
            isPartner: commanders.isPartner,
          })
          .from(commanders)
          .where(inArray(commanders.id, pageCommanderIds))
      : [],
    // ── Step 6: match results for all returned IDs ──
    db.select().from(matchResults).where(inArray(matchResults.matchId, matchIds)),
  ]);
  const commanderById = new Map(commanderRows.map((c) => [c.id, c]));

  const partsByMatchId = new Map<string, ParticipationDetail[]>();
  for (const row of partRows) {
    const detail: ParticipationDetail = {
      id: row.id,
      matchId: row.matchId,
      playerId: row.playerId,
      deckId: row.deckId,
      result: row.result,
      lifeTotal: row.lifeTotal,
      poisonCounters: row.poisonCounters,
      commanderDamage: row.commanderDamage,
      createdAt: row.createdAt,
      player: { id: row.playerId, name: row.playerName },
      deck: { id: row.deckId, name: row.deckName },
      commander: commanderById.get(row.commanderId)!,
      commander2: (row.commanderId2 && commanderById.get(row.commanderId2)) || null,
    };
    if (!partsByMatchId.has(row.matchId)) partsByMatchId.set(row.matchId, []);
    partsByMatchId.get(row.matchId)!.push(detail);
  }

  const resultsByMatchId = new Map(resultRows.map((r) => [r.matchId, r]));

  // ── Step 7: Assemble response ──
  const matchSummaries: MatchSummary[] = matchRows.map((match) => ({
    match,
    participations: partsByMatchId.get(match.id) ?? [],
    result: resultsByMatchId.get(match.id) ?? null,
  }));

  return {
    data: {
      matches: matchSummaries,
      total,
      limit,
      offset,
      has_more: offset + limit < total,
    },
  };
}

// ─────────────────────────────────────────────
// deleteMatch
// ─────────────────────────────────────────────

/**
 * Hard-deletes a match and all its related data (participations, events, results).
 * Only completed or abandoned matches can be deleted.
 */
export async function deleteMatch(
  userId: string,
  matchId: string,
): Promise<{ ok: true } | { notFound: true } | { forbidden: true } | { activeMatch: true }> {
  const [match] = await db
    .select()
    .from(matches)
    .where(eq(matches.id, matchId))
    .limit(1);

  if (!match) return { notFound: true };
  if (!(await canManageMatch(userId, match))) return { forbidden: true };
  if (match.status === 'in_progress') return { activeMatch: true };

  // Delete in order: narration (LABS) → results → events → participations → match.
  // The narration rows reference the match and its events, so they go first.
  await deletePlaysForMatch(matchId);
  await db.delete(matchRoasts).where(eq(matchRoasts.matchId, matchId));
  await db.delete(narrationApprovals).where(eq(narrationApprovals.matchId, matchId));
  await db.delete(narrationFlags).where(eq(narrationFlags.matchId, matchId));
  await db.delete(matchEventAnnotations).where(eq(matchEventAnnotations.matchId, matchId));
  await db.delete(matchNarrations).where(eq(matchNarrations.matchId, matchId));
  await db.delete(matchResults).where(eq(matchResults.matchId, matchId));
  await db.delete(matchEvents).where(eq(matchEvents.matchId, matchId));
  await db.delete(participations).where(eq(participations.matchId, matchId));
  await db.delete(matches).where(eq(matches.id, matchId));

  return { ok: true };
}

/**
 * Stats service — on-demand player + deck + commander stats (no pre-computation — BR-STATS-09).
 *
 * All queries count completed matches only (BR-STATS-01), never virtual table games (services/statsScope.ts).
 * Abandoned matches are excluded entirely from the denominator (BR-STATS-03).
 * CALC-001: win_rate_pct = round((wins / total) * 100, 1) — null if total = 0.
 * BR-STATS-05: partner commanders (commander_id_2) counted independently.
 *
 * HIST-004, HIST-006, HIST-008 (EPIC-04)
 */
import { and, count, desc, eq, getTableColumns, inArray, isNotNull, isNull, or, sql, type SQL } from 'drizzle-orm';
import { countedMatch } from '@/services/statsScope';

import { db } from '@/services/db';
import { deckHasList } from '@/services/deckHasList';
import { commanders, decks, groupMembers, matchEvents, matchResults, matches, participations, players } from '@/db/schema';
import { getPodMemberUserIds } from '@/services/pods';
import type { Commander, Deck, Player } from '@/db/index';

/**
 * Personal scope, shared by every "my matches" surface so they agree with
 * History (listMatches): matches the user hosted, plus matches their account
 * player played in — whichever device/account recorded them.
 */
function personalMatchScope(userId: string): SQL {
  return or(
    eq(matches.createdBy, userId),
    inArray(
      matches.id,
      db
        .select({ matchId: participations.matchId })
        .from(participations)
        .innerJoin(players, eq(participations.playerId, players.id))
        .where(and(eq(players.accountUserId, userId), isNull(players.deletedAt))),
    ),
  )!;
}

// Pod members may view each other's deck + commander stats whenever those
// entities show up in a match the viewer also has access to. "Access" here
// means either the viewer created the match or the match is scoped to a group
// the viewer belongs to — this covers the common case of a pod member bringing
// a *personal* (group_id = null) deck to a group match.
export async function userCanViewDeck(userId: string, deck: Deck): Promise<boolean> {
  if (deck.createdBy === userId) return true;
  if (deck.groupId) {
    const [member] = await db
      .select({ id: groupMembers.id })
      .from(groupMembers)
      .where(and(eq(groupMembers.groupId, deck.groupId), eq(groupMembers.userId, userId)))
      .limit(1);
    if (member) return true;
  }
  // A pod-mate of whoever made the deck: the pod shares its decks, played or not (a new deck
  // with no match yet is listed to them, so it must open too). Editing stays the maker's.
  const [mate] = await db
    .select({ id: groupMembers.id })
    .from(groupMembers)
    .where(
      and(
        eq(groupMembers.userId, userId),
        inArray(
          groupMembers.groupId,
          db.select({ groupId: groupMembers.groupId }).from(groupMembers).where(eq(groupMembers.userId, deck.createdBy)),
        ),
      ),
    )
    .limit(1);
  if (mate) return true;
  const [hit] = await db
    .select({ id: matches.id })
    .from(participations)
    .innerJoin(matches, eq(participations.matchId, matches.id))
    .leftJoin(
      groupMembers,
      and(eq(groupMembers.groupId, matches.groupId), eq(groupMembers.userId, userId)),
    )
    .where(
      and(
        eq(participations.deckId, deck.id),
        or(personalMatchScope(userId), isNotNull(groupMembers.id)),
      ),
    )
    .limit(1);
  return !!hit;
}

// Mirrors userCanViewDeck: a viewer can see a player they share a pod or a
// match with. Account-linked players (account_user_id set) are also visible
// to any pod-mate of that account user — so tapping Peter on the Stats screen
// drills into his profile if you're in the same pod.
export async function userCanViewPlayer(userId: string, player: Player): Promise<boolean> {
  if (player.createdBy === userId) return true;

  // Same pod as the player's account user.
  if (player.accountUserId) {
    const [shared] = await db
      .select({ id: groupMembers.id })
      .from(groupMembers)
      .where(
        and(
          eq(groupMembers.userId, userId),
          inArray(
            groupMembers.groupId,
            db
              .select({ id: groupMembers.groupId })
              .from(groupMembers)
              .where(eq(groupMembers.userId, player.accountUserId)),
          ),
        ),
      )
      .limit(1);
    if (shared) return true;
  }

  // Shared a match (viewer is match owner, or viewer belongs to the match's pod).
  const [hit] = await db
    .select({ id: matches.id })
    .from(participations)
    .innerJoin(matches, eq(participations.matchId, matches.id))
    .leftJoin(
      groupMembers,
      and(eq(groupMembers.groupId, matches.groupId), eq(groupMembers.userId, userId)),
    )
    .where(
      and(
        eq(participations.playerId, player.id),
        or(personalMatchScope(userId), isNotNull(groupMembers.id)),
      ),
    )
    .limit(1);
  return !!hit;
}

async function userCanViewCommander(userId: string, commanderId: string, ownerId: string): Promise<boolean> {
  if (ownerId === userId) return true;
  const [hit] = await db
    .select({ id: matches.id })
    .from(participations)
    .innerJoin(decks, eq(participations.deckId, decks.id))
    .innerJoin(matches, eq(participations.matchId, matches.id))
    .leftJoin(
      groupMembers,
      and(eq(groupMembers.groupId, matches.groupId), eq(groupMembers.userId, userId)),
    )
    .where(
      and(
        or(eq(decks.commanderId, commanderId), eq(decks.commanderId2, commanderId)),
        or(personalMatchScope(userId), isNotNull(groupMembers.id)),
      ),
    )
    .limit(1);
  return !!hit;
}

// ─── CALC-001 ─────────────────────────────────────────────────────────────────

function calcWinRate(wins: number, total: number): number | null {
  if (total === 0) return null;
  return Math.round((wins / total) * 1000) / 10;
}

/**
 * Plays and wins per commander pair, one row for each deck line-up instead of
 * one per participation. Rows keep the order in which each pair first appears,
 * which is what settles equal counts in the lists built from them.
 */
async function commanderPlays(filter: SQL | undefined) {
  const { rows } = await db.execute<{ c1: string; c2: string | null; plays: string; wins: string; decks: string }>(sql`
    select c1, c2, count(*) as plays, count(*) filter (where result = 'win') as wins, count(distinct deck_id) as decks
    from (
      select participations.result, participations.deck_id, decks.commander_id as c1, decks.commander_id_2 as c2, row_number() over () as n
      from participations
      inner join matches on participations.match_id = matches.id
      inner join decks on participations.deck_id = decks.id
      where ${filter}
    ) x
    group by c1, c2 order by min(n)`);
  return rows.map((r) => ({
    commanderId1: r.c1,
    commanderId2: r.c2,
    plays: Number(r.plays),
    wins: Number(r.wins),
    decks: Number(r.decks),
  }));
}

// ─── Wins by win condition (STAT-001) ─────────────────────────────────────────

export type WinConditionCount = {
  /** winConditionEnum value. */
  condition: string;
  wins: number;
};

/**
 * How the winning participations matching `filter` won, grouped by the
 * win condition picked at match close. Completed matches only; draws have no
 * winner_participation_id and drop out of the join. Conditions with zero wins
 * are omitted. Sorted by wins DESC, then condition name for a stable order.
 */
async function getWinsByCondition(filter: SQL | undefined): Promise<WinConditionCount[]> {
  const rows = await db
    .select({ condition: matchResults.winCondition, wins: count(matchResults.id) })
    .from(matchResults)
    .innerJoin(participations, eq(matchResults.winnerParticipationId, participations.id))
    .innerJoin(matches, eq(participations.matchId, matches.id))
    .innerJoin(decks, eq(participations.deckId, decks.id))
    .where(and(countedMatch, eq(matchResults.isDraw, false), filter))
    .groupBy(matchResults.winCondition);

  return rows
    .map((r) => ({ condition: r.condition as string, wins: Number(r.wins ?? 0) }))
    .filter((r) => r.wins > 0)
    .sort((a, b) => b.wins - a.wins || a.condition.localeCompare(b.condition));
}

// ─── Career breakdown (DSTAT-002) ─────────────────────────────────────────────
// Win rate by pod size, game length and turn order, plus fastest win and
// longest game. Built only from data the tracker already records.

export type CareerBucket = {
  /** Pod size ("2".."6"), length band ("lt30" | "30to60" | "60to90" | "gt90"),
   *  or turn-order position ("1" = went first). */
  key: string;
  matches: number;
  wins: number;
  /** wins / matches for this bucket. The row also shows the record ("2 of 3
   *  won"), so a small sample is visible for what it is. */
  win_rate_pct: number | null;
};

export type CareerBreakdown = {
  by_pod_size: CareerBucket[];
  by_game_length: CareerBucket[];
  by_turn_order: CareerBucket[];
  fastest_win_seconds: number | null;
  longest_game_seconds: number | null;
};

/** A match left open overnight is not an 11-hour game — ignore for length stats. */
const MAX_PLAUSIBLE_GAME_SECONDS = 8 * 60 * 60;
/** A result typed in after the fact closes in seconds — not a real game length. */
const MIN_PLAUSIBLE_GAME_SECONDS = 3 * 60;

const GAME_LENGTH_BANDS: { key: string; maxSeconds: number }[] = [
  { key: 'lt30', maxSeconds: 30 * 60 },
  { key: '30to60', maxSeconds: 60 * 60 },
  { key: '60to90', maxSeconds: 90 * 60 },
  { key: 'gt90', maxSeconds: Infinity },
];

/**
 * `filter` selects the participations to roll up (one player's, or one
 * deck's). Completed matches only; draws count as matches, not wins.
 */
async function getCareerBreakdown(filter: SQL | undefined): Promise<CareerBreakdown> {
  // One short row per participation, with its pod size and turn position worked
  // out in the database: sending every turn of every match here to find who
  // went first was the bulk of what a player page read.
  //
  // Turn order: a turn_passed event belongs to the player whose turn is
  // STARTING, and the tracker writes one for the very first turn too (with no
  // duration), so the order in which participations first appear is the turn
  // order: first seen went first.
  const { rows: own } = await db.execute<{
    won: boolean;
    created: string;
    ended: string | null;
    size: string;
    pos: string | null;
  }>(sql`
    with own as (
      select participations.id, participations.match_id, participations.result, matches.created_at, matches.ended_at
      from participations inner join matches on participations.match_id = matches.id
      where ${and(countedMatch, filter)}
    ), sizes as (
      select match_id, count(*) as size from participations where match_id in (select match_id from own) group by match_id
    ), turns as (
      select participation_id, row_number() over (partition by match_id order by min(n)) as pos
      from (
        select match_id, participation_id, row_number() over (partition by match_id order by created_at, id) as n
        from match_events
        where match_id in (select match_id from own) and event_type = 'turn_passed' and not is_undone
      ) t
      group by match_id, participation_id
    )
    select coalesce(own.result = 'win', false) as won,
      floor(extract(epoch from own.created_at) * 1000)::bigint as created,
      floor(extract(epoch from own.ended_at) * 1000)::bigint as ended,
      sizes.size, turns.pos
    from own left join sizes on sizes.match_id = own.match_id left join turns on turns.participation_id = own.id`);

  const tally = () => new Map<string, { matches: number; wins: number }>();
  const bump = (m: Map<string, { matches: number; wins: number }>, key: string, won: boolean) => {
    const cur = m.get(key) ?? { matches: 0, wins: 0 };
    cur.matches += 1;
    if (won) cur.wins += 1;
    m.set(key, cur);
  };

  const bySize = tally();
  const byLength = tally();
  const byTurn = tally();
  let fastestWin: number | null = null;
  let longestGame: number | null = null;

  for (const r of own) {
    const { won } = r;
    if (r.size) bump(bySize, String(r.size), won);
    if (r.pos) bump(byTurn, String(r.pos), won);

    if (r.ended) {
      const seconds = Math.round((Number(r.ended) - Number(r.created)) / 1000);
      if (seconds >= MIN_PLAUSIBLE_GAME_SECONDS && seconds <= MAX_PLAUSIBLE_GAME_SECONDS) {
        const band = GAME_LENGTH_BANDS.find((b) => seconds < b.maxSeconds)!;
        bump(byLength, band.key, won);
        if (won && (fastestWin === null || seconds < fastestWin)) fastestWin = seconds;
        if (longestGame === null || seconds > longestGame) longestGame = seconds;
      }
    }
  }

  const toBuckets = (m: Map<string, { matches: number; wins: number }>, order: string[]): CareerBucket[] =>
    order
      .filter((k) => m.has(k))
      .map((k) => {
        const v = m.get(k)!;
        return {
          key: k,
          matches: v.matches,
          wins: v.wins,
          win_rate_pct: calcWinRate(v.wins, v.matches),
        };
      });

  const numeric = (m: Map<string, unknown>) => [...m.keys()].sort((a, b) => Number(a) - Number(b));

  return {
    by_pod_size: toBuckets(bySize, numeric(bySize)),
    by_game_length: toBuckets(byLength, GAME_LENGTH_BANDS.map((b) => b.key)),
    by_turn_order: toBuckets(byTurn, numeric(byTurn)),
    fastest_win_seconds: fastestWin,
    longest_game_seconds: longestGame,
  };
}

// ─── Types ────────────────────────────────────────────────────────────────────

export type FavoriteDeck = {
  deck: Deck;
  commanders: Commander[];   // 1 entry normally, 2 for partner decks (BR-STATS-05)
  matches: number;
  win_rate_pct: number | null;
};

export type FavoriteCommander = {
  commander: Commander;
  matches: number;
  win_rate_pct: number | null;
};

export type PlayerStats = {
  player: Player;
  total_matches: number;
  wins: number;
  losses: number;
  draws: number;
  win_rate_pct: number | null;
  favorite_decks: FavoriteDeck[];
  favorite_commanders: FavoriteCommander[];
  /**
   * Average wall-time per completed turn, across every visible timed match
   * the player has been in. null when no timed turns have been recorded.
   */
  avg_turn_time_seconds: number | null;
  /**
   * Longest single turn this player has taken, in seconds. null when no
   * timed turns have been recorded.
   */
  longest_turn_seconds: number | null;
  /** Count of timed turns aggregated — drives an explicit "no data" copy. */
  timed_turn_count: number;
  /** How this player's wins were achieved. Empty when no wins. */
  wins_by_condition: WinConditionCount[];
  career: CareerBreakdown;
  /**
   * Decks this player owns (created by their account), played or not, with
   * each deck's overall record across everyone who has used it. Ordered by
   * commander name. Empty for guest players, who have no account.
   */
  owned_decks: FavoriteDeck[];
};

export type GetPlayerStatsResult =
  | { data: PlayerStats }
  | { notFound: true }
  | { forbidden: true };

// ─── Service ──────────────────────────────────────────────────────────────────

export async function getPlayerStats(
  userId: string,
  playerId: string,
): Promise<GetPlayerStatsResult> {
  // 1. Player lookup — existence + ownership
  const [player] = await db
    .select()
    .from(players)
    .where(and(eq(players.id, playerId), isNull(players.deletedAt)))
    .limit(1);

  if (!player) return { notFound: true };
  if (!(await userCanViewPlayer(userId, player))) return { forbidden: true };

  // 2. Run all aggregation queries in parallel
  const [statsRows, deckStatRows, partRows, turnTimes, winsByCondition, career] = await Promise.all([
    // Overall stats — total completed matches, wins, losses, draws
    db
      .select({
        total: count(participations.id),
        wins: sql<number>`sum(case when ${participations.result} = 'win' then 1 else 0 end)`,
        losses: sql<number>`sum(case when ${participations.result} = 'lose' then 1 else 0 end)`,
        draws: sql<number>`sum(case when ${participations.result} = 'draw' then 1 else 0 end)`,
      })
      .from(participations)
      .innerJoin(matches, eq(participations.matchId, matches.id))
      .where(
        and(eq(participations.playerId, playerId), countedMatch),
      ),

    // Top 5 decks by match count with per-deck win count
    db
      .select({
        deckId: participations.deckId,
        matches: count(participations.id),
        wins: sql<number>`sum(case when ${participations.result} = 'win' then 1 else 0 end)`,
      })
      .from(participations)
      .innerJoin(matches, eq(participations.matchId, matches.id))
      .where(
        and(eq(participations.playerId, playerId), countedMatch),
      )
      .groupBy(participations.deckId)
      // Every deck the player has used, most played first. The screen shows
      // the top five and a "see all" toggle for the rest.
      .orderBy(desc(count(participations.id))),

    // Commander data — includes commander_id_2 for partner decks (BR-STATS-05)
    commanderPlays(and(eq(participations.playerId, playerId), countedMatch)),

    // This player's turn times. The duration on a turn_passed event belongs to
    // the OUTGOING player: the participation on the PREVIOUS turn_passed event
    // of the same match.
    db.execute<{ total: string | null; turns: string; longest: number | null }>(sql`
      select sum(t.seconds) as total, count(*) as turns, max(t.seconds) as longest
      from (
        select e.turn_duration_seconds as seconds,
          lag(e.participation_id) over (partition by e.match_id order by e.created_at, e.id) as outgoing
        from match_events e
        where e.event_type = 'turn_passed' and not e.is_undone and e.match_id in (
          select participations.match_id from participations inner join matches on participations.match_id = matches.id
          where ${and(eq(participations.playerId, playerId), countedMatch)}
        )
      ) t
      join participations p on p.id = t.outgoing and p.player_id = ${playerId}
      where t.seconds is not null`),

    getWinsByCondition(eq(participations.playerId, playerId)),
    getCareerBreakdown(eq(participations.playerId, playerId)),
  ]);

  // 3. Overall numbers (SQL SUM returns null when no rows match — coerce to 0)
  const statsRow = statsRows[0];
  const total = Number(statsRow?.total ?? 0);
  const wins = Number(statsRow?.wins ?? 0);
  const losses = Number(statsRow?.losses ?? 0);
  const draws = Number(statsRow?.draws ?? 0);

  // ── Turn times ────────────────────────────────────────────────────────────
  const timed = turnTimes.rows[0];
  const turnDurationCount = Number(timed?.turns ?? 0);
  const avgTurnTimeSeconds = turnDurationCount > 0
    ? Math.round(Number(timed.total) / turnDurationCount)
    : null;
  const longestTurnOrNull = turnDurationCount > 0 ? Number(timed.longest) : null;

  // 4. Resolve full Deck + Commander objects for top 5 decks
  let favoriteDecksList: FavoriteDeck[] = [];
  if (deckStatRows.length > 0) {
    const deckIds = deckStatRows.map((r) => r.deckId);
    const deckObjects = await db
      .select()
      .from(decks)
      .where(inArray(decks.id, deckIds));

    // Collect all commander IDs referenced by those decks (including partner)
    const deckCommanderIds = deckObjects
      .flatMap((d) => [d.commanderId, d.commanderId2])
      .filter(Boolean) as string[];

    const deckCommanderObjects = deckCommanderIds.length > 0
      ? await db.select().from(commanders).where(inArray(commanders.id, deckCommanderIds))
      : [];

    const deckMap = new Map(deckObjects.map((d) => [d.id, d]));
    const deckCmdMap = new Map(deckCommanderObjects.map((c) => [c.id, c]));

    favoriteDecksList = deckStatRows
      .map((r) => {
        const deck = deckMap.get(r.deckId);
        if (!deck) return null;
        const m = Number(r.matches ?? 0);
        const w = Number(r.wins ?? 0);
        const deckCommanders = [deck.commanderId, deck.commanderId2]
          .filter(Boolean)
          .map((id) => deckCmdMap.get(id!))
          .filter(Boolean) as Commander[];
        return { deck, commanders: deckCommanders, matches: m, win_rate_pct: calcWinRate(w, m) };
      })
      .filter((x): x is FavoriteDeck => x !== null);
  }

  // 4b. Decks the player owns — everything their account created, whether or
  //     not it has been played. Archived and deleted decks are left out.
  let ownedDecksList: FavoriteDeck[] = [];
  if (player.accountUserId) {
    const ownedDecks = await db
      .select()
      .from(decks)
      .where(and(
        eq(decks.createdBy, player.accountUserId),
        isNull(decks.deletedAt),
        isNull(decks.archivedAt),
      ));
    if (ownedDecks.length > 0) {
      const ownedIds = ownedDecks.map((d) => d.id);
      const ownedCmdIds = [
        ...new Set(ownedDecks.flatMap((d) => [d.commanderId, d.commanderId2].filter(Boolean) as string[])),
      ];
      const [ownedCmds, ownedStats] = await Promise.all([
        db.select().from(commanders).where(inArray(commanders.id, ownedCmdIds)),
        db
          .select({
            deckId: participations.deckId,
            matches: count(participations.id),
            wins: sql<number>`sum(case when ${participations.result} = 'win' then 1 else 0 end)`,
          })
          .from(participations)
          .innerJoin(matches, eq(participations.matchId, matches.id))
          .where(and(inArray(participations.deckId, ownedIds), countedMatch))
          .groupBy(participations.deckId),
      ]);
      const cmdById = new Map(ownedCmds.map((c) => [c.id, c]));
      const statById = new Map(ownedStats.map((r) => [r.deckId, r]));
      ownedDecksList = ownedDecks
        .map((deck) => {
          const m = Number(statById.get(deck.id)?.matches ?? 0);
          const w = Number(statById.get(deck.id)?.wins ?? 0);
          const deckCommanders = [deck.commanderId, deck.commanderId2]
            .filter(Boolean)
            .map((id) => cmdById.get(id!))
            .filter(Boolean) as Commander[];
          return { deck, commanders: deckCommanders, matches: m, win_rate_pct: calcWinRate(w, m) };
        })
        .sort((a, b) =>
          (a.commanders[0]?.name ?? a.deck.name).localeCompare(b.commanders[0]?.name ?? b.deck.name) ||
          a.deck.name.localeCompare(b.deck.name),
        );
    }
  }

  // 5. Aggregate commanders in JS — both partners count independently (BR-STATS-05)
  const cmdMap = new Map<string, { matches: number; wins: number }>();
  for (const row of partRows) {
    const cmdIds = [row.commanderId1, row.commanderId2].filter(Boolean) as string[];
    for (const cId of cmdIds) {
      const entry = cmdMap.get(cId) ?? { matches: 0, wins: 0 };
      entry.matches += row.plays;
      entry.wins += row.wins;
      cmdMap.set(cId, entry);
    }
  }

  let favoriteCommandersList: FavoriteCommander[] = [];
  if (cmdMap.size > 0) {
    const topCmdIds = [...cmdMap.entries()]
      .sort(([, a], [, b]) => b.matches - a.matches)
      .slice(0, 5)
      .map(([id]) => id);

    const cmdObjects = await db
      .select()
      .from(commanders)
      .where(inArray(commanders.id, topCmdIds));

    const cmdObjectMap = new Map(cmdObjects.map((c) => [c.id, c]));

    favoriteCommandersList = topCmdIds
      .map((cId) => {
        const commander = cmdObjectMap.get(cId);
        const stats = cmdMap.get(cId);
        if (!commander || !stats) return null;
        return {
          commander,
          matches: stats.matches,
          win_rate_pct: calcWinRate(stats.wins, stats.matches),
        };
      })
      .filter((x): x is FavoriteCommander => x !== null);
  }

  return {
    data: {
      player,
      total_matches: total,
      wins,
      losses,
      draws,
      win_rate_pct: calcWinRate(wins, total),
      avg_turn_time_seconds: avgTurnTimeSeconds,
      longest_turn_seconds: longestTurnOrNull,
      timed_turn_count: turnDurationCount,
      wins_by_condition: winsByCondition,
      career,
      favorite_decks: favoriteDecksList,
      favorite_commanders: favoriteCommandersList,
      owned_decks: ownedDecksList,
    },
  };
}

// ─── Deck Stats (HIST-006) ────────────────────────────────────────────────────

export type DeckWithCommanders = Deck & {
  commander: Commander;
  commander2?: Commander;
  /** Its current version has cards (services/playableDeck.ts). */
  hasList?: boolean;
};

export type PlayerUsage = {
  player: Player;
  matches: number;
  win_rate_pct: number | null;
};

export type MatchupBreakdown = {
  deck: Deck;
  matches: number;
  wins: number;
  win_rate_pct: number | null;
};

export type ColorMatchup = {
  /** Single color: 'W' | 'U' | 'B' | 'R' | 'G' | 'C' (colorless). */
  color: string;
  /** Matches won vs decks that include this color. */
  wins: number;
  /** Matches lost vs decks that include this color. */
  losses: number;
  /** wins − losses; used as the ranking score. */
  score: number;
};

export type ColorRecord = {
  /** 'W' | 'U' | 'B' | 'R' | 'G' | 'C' (colourless). */
  color: string;
  wins: number;
  losses: number;
};

export type DeckStats = {
  deck: DeckWithCommanders;
  total_matches: number;
  wins: number;
  win_rate_pct: number | null;
  players_used_by: PlayerUsage[];
  /** Top 3 opposing decks by highest win rate, min 2 matches against each */
  best_matchups: MatchupBreakdown[];
  /** Top 3 opposing decks by lowest win rate, min 2 matches against each */
  worst_matchups: MatchupBreakdown[];
  /** Colors this deck has the highest positive score against. Empty when none. */
  strong_against_colors: ColorMatchup[];
  /** Colors this deck has the lowest negative score against. Empty when none. */
  weak_against_colors: ColorMatchup[];
  /** How this deck's wins were achieved. Empty when no wins. */
  wins_by_condition: WinConditionCount[];
  career: CareerBreakdown;
  /**
   * Per colour, counted once per match: matches won with that colour across
   * the table, and matches lost to a winning deck of that colour. WUBRG
   * order, then 'C' for colourless. Colours never faced are omitted.
   */
  color_record: ColorRecord[];
};

/** Min number of DECISIVE matches against a single opposing deck for it
 *  to qualify as a matchup. "Decisive" means the winner was either the
 *  current deck or that specific opponent — matches won by a third deck
 *  don't count, because neither side actually beat the other. */
const MATCHUP_MIN_MATCHES = 3;

export type GetDeckStatsResult =
  | { data: DeckStats }
  | { notFound: true }
  | { forbidden: true };

export async function getDeckStats(
  userId: string,
  deckId: string,
): Promise<GetDeckStatsResult> {
  // 1. Deck lookup — existence + ownership
  const [deck] = await db
    .select({ ...getTableColumns(decks), hasList: deckHasList() })
    .from(decks)
    .where(and(eq(decks.id, deckId), isNull(decks.deletedAt)))
    .limit(1);

  if (!deck) return { notFound: true };
  if (!(await userCanViewDeck(userId, deck))) {
    return { forbidden: true };
  }

  // 2. Fetch commander(s) + aggregate stats in parallel
  const commanderIds = [deck.commanderId, deck.commanderId2].filter(Boolean) as string[];

  const [deckCommanderObjects, statsRows, perPlayerRows, ownMatchRows, winsByCondition, career] = await Promise.all([
    // Commander objects (1 or 2 for partner decks)
    db.select().from(commanders).where(inArray(commanders.id, commanderIds)),

    // Overall stats for this deck across all players
    db
      .select({
        total: count(participations.id),
        wins: sql<number>`sum(case when ${participations.result} = 'win' then 1 else 0 end)`,
      })
      .from(participations)
      .innerJoin(matches, eq(participations.matchId, matches.id))
      .where(and(eq(participations.deckId, deckId), countedMatch)),

    // Per-player breakdown: group by player_id
    db
      .select({
        playerId: participations.playerId,
        matches: count(participations.id),
        wins: sql<number>`sum(case when ${participations.result} = 'win' then 1 else 0 end)`,
      })
      .from(participations)
      .innerJoin(matches, eq(participations.matchId, matches.id))
      .where(and(eq(participations.deckId, deckId), countedMatch))
      .groupBy(participations.playerId)
      .orderBy(desc(count(participations.id))),

    // This deck's participations (matchId + result) — used to derive matchups
    db
      .select({ matchId: participations.matchId, result: participations.result })
      .from(participations)
      .innerJoin(matches, eq(participations.matchId, matches.id))
      .where(and(eq(participations.deckId, deckId), countedMatch)),

    getWinsByCondition(eq(participations.deckId, deckId)),
    getCareerBreakdown(eq(participations.deckId, deckId)),
  ]);

  // 3. Build DeckWithCommanders
  const cmdMap = new Map(deckCommanderObjects.map((c) => [c.id, c]));
  const commander = cmdMap.get(deck.commanderId);
  if (!commander) return { notFound: true }; // schema inconsistency guard

  const deckWithCommanders: DeckWithCommanders = {
    ...deck,
    commander,
    ...(deck.commanderId2 && cmdMap.has(deck.commanderId2)
      ? { commander2: cmdMap.get(deck.commanderId2)! }
      : {}),
  };

  // 4. Overall numbers
  const statsRow = statsRows[0];
  const total = Number(statsRow?.total ?? 0);
  const wins = Number(statsRow?.wins ?? 0);

  // 5. Resolve Player objects for per-player breakdown
  let playersUsedBy: PlayerUsage[] = [];
  if (perPlayerRows.length > 0) {
    const playerIds = perPlayerRows.map((r) => r.playerId);
    const playerObjects = await db
      .select()
      .from(players)
      .where(inArray(players.id, playerIds));

    const playerMap = new Map(playerObjects.map((p) => [p.id, p]));

    playersUsedBy = perPlayerRows
      .map((r) => {
        const player = playerMap.get(r.playerId);
        if (!player) return null;
        const m = Number(r.matches ?? 0);
        const w = Number(r.wins ?? 0);
        return { player, matches: m, win_rate_pct: calcWinRate(w, m) };
      })
      .filter((x): x is PlayerUsage => x !== null);
  }

  // 6. Deck-vs-deck matchups — DECISIVE matches only.
  //
  //    A match between the current deck and an opponent deck counts as a
  //    "decisive" matchup ONLY when the winner of the match is one of those
  //    two decks. If a third deck won, the match doesn't count for this pair
  //    (neither side actually beat the other). Draws also don't count.
  //
  //    For each qualifying opponent we also track the most recent decisive
  //    matchup timestamp, which becomes the third sort key for break ties
  //    at the bottom of the top-3 list (newer rivalry wins the slot).
  const ownResultByMatch = new Map<string, 'win' | 'lose' | 'draw' | null>();
  for (const r of ownMatchRows) ownResultByMatch.set(r.matchId, r.result);

  const matchIds = [...ownResultByMatch.keys()];
  const matchupTotals = new Map<string, { matches: number; wins: number; mostRecentDecisiveAt: number }>();
  // Per match, for the colour record: who won, and which decks sat across
  // the table from this one.
  const winnerDeckOf = new Map<string, string>();
  const opponentDecksOf = new Map<string, string[]>();

  if (matchIds.length > 0) {
    // Pull every participation in those matches, including result + match
    // createdAt. We need result to find each match's winning deck, and
    // createdAt to break sort ties on the most-recent rivalry.
    const allParts = await db
      .select({
        matchId: participations.matchId,
        deckId: participations.deckId,
        result: participations.result,
        matchCreatedAt: matches.createdAt,
      })
      .from(participations)
      .innerJoin(matches, eq(matches.id, participations.matchId))
      .where(inArray(participations.matchId, matchIds));

    // Index each match's winning deck (null = draw / abandoned / no winner)
    // and its creation timestamp.
    const winnerDeckByMatch = new Map<string, string>();
    const matchCreatedAtMs = new Map<string, number>();
    for (const p of allParts) {
      matchCreatedAtMs.set(p.matchId, p.matchCreatedAt.getTime());
      if (p.result === 'win') {
        winnerDeckByMatch.set(p.matchId, p.deckId);
        winnerDeckOf.set(p.matchId, p.deckId);
      }
      if (p.deckId !== deckId) {
        opponentDecksOf.set(p.matchId, [...(opponentDecksOf.get(p.matchId) ?? []), p.deckId]);
      }
    }

    // For every opponent participation, increment the pair counter only if
    // the match's winner is current OR that opponent — i.e. one of them
    // beat the other. Skip otherwise.
    for (const p of allParts) {
      if (p.deckId === deckId) continue;
      const winnerDeckId = winnerDeckByMatch.get(p.matchId);
      if (!winnerDeckId) continue;                                          // draw / no winner
      if (winnerDeckId !== deckId && winnerDeckId !== p.deckId) continue;   // third deck won
      const entry = matchupTotals.get(p.deckId) ?? { matches: 0, wins: 0, mostRecentDecisiveAt: 0 };
      entry.matches += 1;
      if (winnerDeckId === deckId) entry.wins += 1;
      const at = matchCreatedAtMs.get(p.matchId) ?? 0;
      if (at > entry.mostRecentDecisiveAt) entry.mostRecentDecisiveAt = at;
      matchupTotals.set(p.deckId, entry);
    }
  }

  let bestMatchups: MatchupBreakdown[] = [];
  let worstMatchups: MatchupBreakdown[] = [];
  let strongAgainstColors: ColorMatchup[] = [];
  let weakAgainstColors: ColorMatchup[] = [];
  let colorRecord: ColorRecord[] = [];
  if (matchupTotals.size > 0) {
    const allOpponentIds = [...matchupTotals.keys()];
    const opponentDeckObjects = await db.select().from(decks).where(inArray(decks.id, allOpponentIds));
    const opponentMap = new Map(opponentDeckObjects.map((d) => [d.id, d]));

    // Color-identity bucket (per-deck color combo) needs commander data.
    const opponentCommanderIds = [
      ...new Set(opponentDeckObjects.flatMap((d) => [d.commanderId, d.commanderId2].filter(Boolean) as string[])),
    ];
    const opponentCommanders = opponentCommanderIds.length > 0
      ? await db.select().from(commanders).where(inArray(commanders.id, opponentCommanderIds))
      : [];
    const cmdColorMap = new Map(opponentCommanders.map((c) => [c.id, c.colorIdentity]));

    // Per-color tally derived from the same decisive-only matchupTotals, so
    // "strong against U" / "weak against B" reflect actual head-to-head
    // results, not matches where a third deck took the win.
    const colorTally = new Map<string, { wins: number; losses: number }>();
    for (const [oppDeckId, totals] of matchupTotals) {
      const oppDeck = opponentMap.get(oppDeckId);
      if (!oppDeck) continue;
      const colors = colorIdentityForDeck(oppDeck, cmdColorMap);
      const keys = colors.length > 0 ? colors : ['C'];
      const losses = totals.matches - totals.wins;
      for (const c of keys) {
        const cur = colorTally.get(c) ?? { wins: 0, losses: 0 };
        cur.wins += totals.wins;
        cur.losses += losses;
        colorTally.set(c, cur);
      }
    }
    // ── Colour record: counted once per MATCH, not once per opponent ──
    //   won against X  = matches this deck won where at least one opposing
    //                    deck had X in its identity
    //   lost to X      = matches this deck lost where the WINNING deck had X
    // Colourless decks count under 'C'. Draws and matches won by a deck we
    // cannot resolve are skipped.
    const coloursOf = (id: string): string[] => {
      const d = opponentMap.get(id);
      if (!d) return [];
      const c = colorIdentityForDeck(d, cmdColorMap);
      return c.length > 0 ? c : ['C'];
    };
    const record = new Map<string, { wins: number; losses: number }>();
    const bumpRecord = (colours: Iterable<string>, key: 'wins' | 'losses') => {
      for (const c of colours) {
        const cur = record.get(c) ?? { wins: 0, losses: 0 };
        cur[key] += 1;
        record.set(c, cur);
      }
    };
    for (const [matchId, result] of ownResultByMatch) {
      const winnerDeckId = winnerDeckOf.get(matchId);
      if (!winnerDeckId) continue;
      if (result === 'win' && winnerDeckId === deckId) {
        bumpRecord(new Set((opponentDecksOf.get(matchId) ?? []).flatMap(coloursOf)), 'wins');
      } else if (result === 'lose' && winnerDeckId !== deckId) {
        bumpRecord(new Set(coloursOf(winnerDeckId)), 'losses');
      }
    }
    const COLOUR_ORDER = ['W', 'U', 'B', 'R', 'G', 'C'];
    colorRecord = COLOUR_ORDER.filter((c) => record.has(c)).map((c) => ({ color: c, ...record.get(c)! }));

    const tallyList: ColorMatchup[] = [...colorTally.entries()].map(
      ([color, v]) => ({ color, wins: v.wins, losses: v.losses, score: v.wins - v.losses }),
    );
    // Strong = colors tied for the highest positive score (WUBRG-sorted).
    const positives = tallyList.filter((x) => x.score > 0);
    if (positives.length > 0) {
      const top = Math.max(...positives.map((x) => x.score));
      strongAgainstColors = positives
        .filter((x) => x.score === top)
        .sort((a, b) => (WUBRG_ORDER[a.color] ?? 99) - (WUBRG_ORDER[b.color] ?? 99));
    }
    // Weak = colors tied for the lowest negative score.
    const negatives = tallyList.filter((x) => x.score < 0);
    if (negatives.length > 0) {
      const bottom = Math.min(...negatives.map((x) => x.score));
      weakAgainstColors = negatives
        .filter((x) => x.score === bottom)
        .sort((a, b) => (WUBRG_ORDER[a.color] ?? 99) - (WUBRG_ORDER[b.color] ?? 99));
    }

    // Qualifying opponents: at least MATCHUP_MIN_MATCHES (=3) decisive matches.
    const qualifying = [...matchupTotals.entries()]
      .filter(([, s]) => s.matches >= MATCHUP_MIN_MATCHES)
      .map(([id, s]) => {
        const opp = opponentMap.get(id);
        return {
          deckId: id,
          matches: s.matches,
          wins: s.wins,
          wr: calcWinRate(s.wins, s.matches),
          mostRecentAt: s.mostRecentDecisiveAt,
          name: opp?.name ?? '',
        };
      });

    if (qualifying.length > 0) {
      // Sort cascade (applied identically to both lists, just reversed on the
      // primary key):
      //   1. win rate   — DESC for best, ASC for worst
      //   2. matches    — DESC (more samples = higher confidence)
      //   3. mostRecent — DESC (newer rivalry wins ties at the bottom)
      //   4. deck name  — ASC (stable, deterministic last-resort)
      const best = qualifying
        .filter((q) => q.wr !== null && q.wr > 50)
        .sort((a, b) =>
          (b.wr ?? -1) - (a.wr ?? -1) ||
          b.matches - a.matches ||
          b.mostRecentAt - a.mostRecentAt ||
          a.name.localeCompare(b.name),
        )
        .slice(0, 3);

      const worst = qualifying
        .filter((q) => q.wr !== null && q.wr < 50)
        .sort((a, b) =>
          (a.wr ?? 101) - (b.wr ?? 101) ||
          b.matches - a.matches ||
          b.mostRecentAt - a.mostRecentAt ||
          a.name.localeCompare(b.name),
        )
        .slice(0, 3);

      const toBreakdown = (q: typeof qualifying[number]): MatchupBreakdown | null => {
        const d = opponentMap.get(q.deckId);
        if (!d) return null;
        return { deck: d, matches: q.matches, wins: q.wins, win_rate_pct: q.wr };
      };

      bestMatchups = best.map(toBreakdown).filter((x): x is MatchupBreakdown => x !== null);
      worstMatchups = worst.map(toBreakdown).filter((x): x is MatchupBreakdown => x !== null);
    }
  }

  return {
    data: {
      deck: deckWithCommanders,
      total_matches: total,
      wins,
      win_rate_pct: calcWinRate(wins, total),
      players_used_by: playersUsedBy,
      best_matchups: bestMatchups,
      worst_matchups: worstMatchups,
      strong_against_colors: strongAgainstColors,
      weak_against_colors: weakAgainstColors,
      color_record: colorRecord,
      wins_by_condition: winsByCondition,
      career,
    },
  };
}

const WUBRG_ORDER: Record<string, number> = { W: 0, U: 1, B: 2, R: 3, G: 4 };

/**
 * A deck's effective color identity = union of its commander(s) color identities,
 * sorted in WUBRG order. Returns [] for colorless decks.
 */
export function colorIdentityForDeck(
  deck: Deck,
  commanderColors: Map<string, string[]>,
): string[] {
  const set = new Set<string>();
  for (const cid of [deck.commanderId, deck.commanderId2]) {
    if (!cid) continue;
    for (const c of commanderColors.get(cid) ?? []) set.add(c);
  }
  return [...set].sort((a, b) => (WUBRG_ORDER[a] ?? 99) - (WUBRG_ORDER[b] ?? 99));
}

// ─── Commander Stats (HIST-008) ───────────────────────────────────────────────

export type DeckUsage = {
  deck: Deck;
  matches: number;
};

export type PlayerCommanderUsage = {
  player: Player;
  matches: number;
};

export type CommanderStats = {
  commander: Commander;
  total_matches: number;
  wins: number;
  win_rate_pct: number | null;
  decks_using: DeckUsage[];
  players_using: PlayerCommanderUsage[];
  /** How decks led by this commander won. Empty when no wins. */
  wins_by_condition: WinConditionCount[];
};

export type GetCommanderStatsResult =
  | { data: CommanderStats }
  | { notFound: true }
  | { forbidden: true };

export async function getCommanderStats(
  userId: string,
  commanderId: string,
): Promise<GetCommanderStatsResult> {
  // 1. Commander lookup — existence + ownership
  const [commander] = await db
    .select()
    .from(commanders)
    .where(and(eq(commanders.id, commanderId), isNull(commanders.deletedAt)))
    .limit(1);

  if (!commander) return { notFound: true };
  if (!(await userCanViewCommander(userId, commanderId, commander.createdBy))) {
    return { forbidden: true };
  }

  // Filter: participation's deck uses this commander (primary or partner — BR-STATS-05)
  const commanderFilter = and(
    or(eq(decks.commanderId, commanderId), eq(decks.commanderId2, commanderId)),
    countedMatch,
  );

  // 2. Run aggregation queries in parallel
  const [statsRows, perDeckRows, perPlayerRows, winsByCondition] = await Promise.all([
    // Overall stats
    db
      .select({
        total: count(participations.id),
        wins: sql<number>`sum(case when ${participations.result} = 'win' then 1 else 0 end)`,
      })
      .from(participations)
      .innerJoin(matches, eq(participations.matchId, matches.id))
      .innerJoin(decks, eq(participations.deckId, decks.id))
      .where(commanderFilter),

    // Per-deck breakdown
    db
      .select({
        deckId: participations.deckId,
        matches: count(participations.id),
      })
      .from(participations)
      .innerJoin(matches, eq(participations.matchId, matches.id))
      .innerJoin(decks, eq(participations.deckId, decks.id))
      .where(commanderFilter)
      .groupBy(participations.deckId)
      .orderBy(desc(count(participations.id))),

    // Per-player breakdown
    db
      .select({
        playerId: participations.playerId,
        matches: count(participations.id),
      })
      .from(participations)
      .innerJoin(matches, eq(participations.matchId, matches.id))
      .innerJoin(decks, eq(participations.deckId, decks.id))
      .where(commanderFilter)
      .groupBy(participations.playerId)
      .orderBy(desc(count(participations.id))),

    // Primary or partner slot (BR-STATS-05)
    getWinsByCondition(
      or(eq(decks.commanderId, commanderId), eq(decks.commanderId2, commanderId)),
    ),
  ]);

  // 3. Overall numbers
  const statsRow = statsRows[0];
  const total = Number(statsRow?.total ?? 0);
  const wins = Number(statsRow?.wins ?? 0);

  // 4. Resolve Deck objects for decks_using
  let decksUsing: DeckUsage[] = [];
  if (perDeckRows.length > 0) {
    const deckIds = perDeckRows.map((r) => r.deckId);
    // Include soft-deleted decks that have match history
    const deckObjects = await db
      .select()
      .from(decks)
      .where(inArray(decks.id, deckIds));

    const deckMap = new Map(deckObjects.map((d) => [d.id, d]));

    decksUsing = perDeckRows
      .map((r) => {
        const deck = deckMap.get(r.deckId);
        if (!deck) return null;
        return { deck, matches: Number(r.matches ?? 0) };
      })
      .filter((x): x is DeckUsage => x !== null);
  }

  // 5. Resolve Player objects for players_using
  let playersUsing: PlayerCommanderUsage[] = [];
  if (perPlayerRows.length > 0) {
    const playerIds = perPlayerRows.map((r) => r.playerId);
    const playerObjects = await db
      .select()
      .from(players)
      .where(inArray(players.id, playerIds));

    const playerMap = new Map(playerObjects.map((p) => [p.id, p]));

    playersUsing = perPlayerRows
      .map((r) => {
        const player = playerMap.get(r.playerId);
        if (!player) return null;
        return { player, matches: Number(r.matches ?? 0) };
      })
      .filter((x): x is PlayerCommanderUsage => x !== null);
  }

  return {
    data: {
      commander,
      total_matches: total,
      wins,
      win_rate_pct: calcWinRate(wins, total),
      decks_using: decksUsing,
      players_using: playersUsing,
      wins_by_condition: winsByCondition,
    },
  };
}

// ─── Matchup Selector Options ─────────────────────────────────────────────────

export type MatchupOptions = {
  players: Player[];
  decks: Deck[];
  commanders: Commander[];
};

/**
 * Returns the players / decks / commanders selectable on the head-to-head
 * matchup screen for a given scope.
 *
 *  - Personal scope (no scopeGroupId): the user's own active rows.
 *  - Pod scope: the union across every pod member — pod members' active
 *    players (account + guests they created), every deck owned by any pod
 *    member, and every commander referenced by those decks.
 *
 *  Archived decks are excluded; archived/soft-deleted commanders/players
 *  follow the same filters used on the personal endpoints.
 */
export async function getMatchupOptions(
  userId: string,
  scopeGroupId?: string | null,
): Promise<MatchupOptions> {
  // Resolve the set of "owners" whose entities are visible. In personal scope
  // that's just the caller; in pod scope, it's every pod member (plus the
  // caller, defensively, in case they're a member without an account player).
  let ownerIds: string[];
  if (scopeGroupId) {
    const memberIds = await getPodMemberUserIds(scopeGroupId);
    ownerIds = Array.from(new Set([...memberIds, userId]));
  } else {
    ownerIds = [userId];
  }

  if (ownerIds.length === 0) {
    return { players: [], decks: [], commanders: [] };
  }

  const [playerRows, deckRows] = await Promise.all([
    db
      .select()
      .from(players)
      .where(and(inArray(players.createdBy, ownerIds), isNull(players.deletedAt)))
      .orderBy(players.name),
    db
      .select()
      .from(decks)
      .where(
        and(
          inArray(decks.createdBy, ownerIds),
          isNull(decks.deletedAt),
          isNull(decks.archivedAt),
        ),
      )
      .orderBy(decks.name),
  ]);

  // Commanders referenced by any visible deck (primary or partner). Falling
  // back to the per-user list when no decks exist yet keeps the picker usable.
  const commanderIds = new Set<string>();
  for (const d of deckRows) {
    if (d.commanderId) commanderIds.add(d.commanderId);
    if (d.commanderId2) commanderIds.add(d.commanderId2);
  }

  const commanderRows = commanderIds.size
    ? await db
        .select()
        .from(commanders)
        .where(and(inArray(commanders.id, [...commanderIds]), isNull(commanders.deletedAt)))
        .orderBy(commanders.name)
    : [];

  return {
    players: playerRows,
    decks: deckRows,
    commanders: commanderRows,
  };
}

// ─── Matchup Stats (HIST-010) ─────────────────────────────────────────────────

export type MatchupResult = {
  entity_a_wins: number;
  entity_b_wins: number;
  draws: number;
  total_matches: number;
};

export type GetMatchupStatsResult =
  | { data: MatchupResult }
  | { notFound: string }
  | { forbidden: true };

export async function getMatchupStats(
  userId: string,
  entityType: 'player' | 'deck' | 'commander',
  entityAId: string,
  entityBId: string,
  scope: 'all' | '1v1',
  scopeGroupId?: string | null,
): Promise<GetMatchupStatsResult> {
  // When scopeGroupId is set, entities can be owned by any pod member and the
  // match search is restricted to matches in that pod. The API route already
  // validated the caller's membership; we treat ANY pod member's entity as
  // visible inside the pod scope.
  let allowedOwnerIds: Set<string> | null = null;
  if (scopeGroupId) {
    const memberIds = await getPodMemberUserIds(scopeGroupId);
    allowedOwnerIds = new Set(memberIds);
    // Also let the caller see their own entities — useful if they belong to
    // the pod but haven't created an account player yet.
    allowedOwnerIds.add(userId);
  }

  function entityOwnerAllowed(ownerId: string): boolean {
    if (allowedOwnerIds) return allowedOwnerIds.has(ownerId);
    return ownerId === userId;
  }

  // 1. Validate both entities exist and (in personal scope) belong to the user,
  //    or (in pod scope) belong to any pod member.
  if (entityType === 'player') {
    const [aRows, bRows] = await Promise.all([
      db.select().from(players).where(and(eq(players.id, entityAId), isNull(players.deletedAt))).limit(1),
      db.select().from(players).where(and(eq(players.id, entityBId), isNull(players.deletedAt))).limit(1),
    ]);
    if (!aRows[0]) return { notFound: 'entity_a' };
    if (!bRows[0]) return { notFound: 'entity_b' };
    if (!entityOwnerAllowed(aRows[0].createdBy) || !entityOwnerAllowed(bRows[0].createdBy)) {
      return { forbidden: true };
    }
  } else if (entityType === 'deck') {
    const [aRows, bRows] = await Promise.all([
      db.select().from(decks).where(and(eq(decks.id, entityAId), isNull(decks.deletedAt))).limit(1),
      db.select().from(decks).where(and(eq(decks.id, entityBId), isNull(decks.deletedAt))).limit(1),
    ]);
    if (!aRows[0]) return { notFound: 'entity_a' };
    if (!bRows[0]) return { notFound: 'entity_b' };
    if (!entityOwnerAllowed(aRows[0].createdBy) || !entityOwnerAllowed(bRows[0].createdBy)) {
      return { forbidden: true };
    }
  } else {
    const [aRows, bRows] = await Promise.all([
      db.select().from(commanders).where(and(eq(commanders.id, entityAId), isNull(commanders.deletedAt))).limit(1),
      db.select().from(commanders).where(and(eq(commanders.id, entityBId), isNull(commanders.deletedAt))).limit(1),
    ]);
    if (!aRows[0]) return { notFound: 'entity_a' };
    if (!bRows[0]) return { notFound: 'entity_b' };
    if (!entityOwnerAllowed(aRows[0].createdBy) || !entityOwnerAllowed(bRows[0].createdBy)) {
      return { forbidden: true };
    }
  }

  // 2. Head-to-head, one result per completed match both sat in (in pod scope,
  //    only that pod's). With several seats for one side (a commander mirror),
  //    the first seat speaks for it.
  const matchScopeFilter = scopeGroupId
    ? and(countedMatch, eq(matches.groupId, scopeGroupId))
    : countedMatch;
  const holds = (id: string) =>
    entityType === 'player'
      ? sql`p.player_id = ${id}`
      : entityType === 'deck'
        ? sql`p.deck_id = ${id}`
        : sql`(d.commander_id = ${id} or d.commander_id_2 is not distinct from ${id})`;

  const { rows: results } = await db.execute<{ a: string | null; b: string | null; n: string }>(sql`
    select a, b, count(*) as n
    from (
      select
        (array_agg(p.result order by p.created_at, p.id) filter (where ${holds(entityAId)}))[1] as a,
        (array_agg(p.result order by p.created_at, p.id) filter (where ${holds(entityBId)}))[1] as b
      from participations p
      inner join decks d on d.id = p.deck_id
      inner join matches on matches.id = p.match_id
      where ${matchScopeFilter}
      group by p.match_id
      having bool_or(${holds(entityAId)}) and bool_or(${holds(entityBId)})
        -- scope=1v1: only 2-player matches (BR-STATS-06)
        ${scope === '1v1' ? sql`and count(*) = 2` : sql``}
    ) m
    group by a, b`);

  let entityAWins = 0;
  let entityBWins = 0;
  let draws = 0;
  let totalMatches = 0;
  for (const r of results) {
    const n = Number(r.n);
    totalMatches += n;
    if (r.a === 'win') entityAWins += n;
    else if (r.b === 'win') entityBWins += n;
    else if (r.a === 'draw') draws += n;
  }

  return {
    data: {
      entity_a_wins: entityAWins,
      entity_b_wins: entityBWins,
      draws,
      total_matches: totalMatches,
    },
  };
}

// ─── Global Stats (HIST-010) ──────────────────────────────────────────────────

export type PlayerRanking = {
  player: Player;
  total_matches: number;
  wins: number;
  win_rate_pct: number | null;
  rank: number;
};

export type TopDeck = {
  deck: Deck;
  commanders: Commander[];
  total_matches: number;
  wins: number;
  win_rate_pct: number | null;
  /** Consecutive wins from the most recent match backward; 0 if the latest result wasn't a win. */
  current_streak: number;
};

export type TopCommander = {
  commander: Commander;
  total_matches: number;
  wins: number;
  win_rate_pct: number | null;
};

export type TopPlayerDeck = {
  deck: Deck;
  commanders: Commander[];
  total_matches: number;
};

export type TopPlayerDeckEntry = TopPlayerDeck & {
  /** The player whose most-played deck this is. */
  playerId: string;
};

export type GlobalStats = {
  total_matches: number;
  total_players: number;
  player_rankings: PlayerRanking[];
  top_decks: TopDeck[];
  top_commanders: TopCommander[];
  /** Rank-1 player's most-used deck — drives the hero image in the ranking list. */
  top_player_deck: TopPlayerDeck | null;
  /** Most-played deck per ranking for the top-3 players, keyed by playerId. */
  top_player_decks: TopPlayerDeckEntry[];
};

export type GlobalStatsOptions = {
  /**
   * Cap for top_decks + top_commanders. Default 5 (the stats dashboard).
   * Pass `null` to disable the cap entirely — used by the per-entity
   * "ALL" screens (/stats/decks, /stats/commanders).
   *
   * player_rankings is always unbounded — the ranking semantics need
   * the full denominator to compute ties correctly (BR-STATS-07).
   */
  limit?: number | null;
};

/** Minimum completed matches before a deck or commander qualifies for the
 *  Top-5 lists on the Stats screen. Raised 3 → 5 so a single lucky game can't
 *  top the board on a 100% win rate. */
const TOP_LIST_MIN_MATCHES = 5;

export async function getGlobalStats(
  userId: string,
  groupId?: string | null,
  options: GlobalStatsOptions = {},
): Promise<{ data: GlobalStats }> {
  const limit = options.limit === undefined ? 5 : options.limit;
  // Scope: when groupId is set, include any match with that groupId (the API route
  // validates membership). Otherwise, personal scope = matches the user hosted or played in (personalMatchScope).
  const matchScope = groupId
    ? and(eq(matches.groupId, groupId), countedMatch)
    : and(personalMatchScope(userId), countedMatch);

  // Phase 1: All aggregation queries in parallel
  const [totalMatchRows, playerStatRows, deckStatRows, commanderPartRows, perPlayerDeckRows] = await Promise.all([
    // Total completed matches
    db
      .select({ total: count(matches.id) })
      .from(matches)
      .where(matchScope),

    // Per-player stats
    db
      .select({
        playerId: participations.playerId,
        total: count(participations.id),
        wins: sql<number>`sum(case when ${participations.result} = 'win' then 1 else 0 end)`,
      })
      .from(participations)
      .innerJoin(matches, eq(participations.matchId, matches.id))
      .where(matchScope)
      .groupBy(participations.playerId),

    // Per-deck stats (all decks; min-3 filter applied in JS)
    db
      .select({
        deckId: participations.deckId,
        total: count(participations.id),
        wins: sql<number>`sum(case when ${participations.result} = 'win' then 1 else 0 end)`,
      })
      .from(participations)
      .innerJoin(matches, eq(participations.matchId, matches.id))
      .where(matchScope)
      .groupBy(participations.deckId),

    // Plays per commander pair, for JS aggregation (both primary + partner)
    commanderPlays(matchScope),

    // Per-player per-deck play counts (used to find top player's most-used deck)
    db
      .select({
        playerId: participations.playerId,
        deckId: participations.deckId,
        total: count(participations.id),
      })
      .from(participations)
      .innerJoin(matches, eq(participations.matchId, matches.id))
      .where(matchScope)
      .groupBy(participations.playerId, participations.deckId),
  ]);

  const totalMatchCount = Number(totalMatchRows[0]?.total ?? 0);

  // ── Player rankings with RANK (1, 1, 3 — not DENSE_RANK 1, 1, 2) ─────────────

  const playerStatsSorted = playerStatRows
    .map((r) => {
      const total = Number(r.total ?? 0);
      const wins = Number(r.wins ?? 0);
      return { playerId: r.playerId, total, wins, wr: calcWinRate(wins, total) };
    })
    .sort((a, b) => (b.wr ?? -1) - (a.wr ?? -1));

  // First pass: assign rank or 0 (=tie marker); second pass: propagate
  const ranked = playerStatsSorted.map((entry, i) => {
    const prev = playerStatsSorted[i - 1];
    return { ...entry, rank: prev === undefined || entry.wr !== prev.wr ? i + 1 : 0 };
  });
  for (let i = 1; i < ranked.length; i++) {
    if (ranked[i].rank === 0) ranked[i].rank = ranked[i - 1].rank;
  }

  // ── Top 5 decks (min TOP_LIST_MIN_MATCHES matches, by win_rate DESC) ─────────────────────────────

  const allDeckEntriesRanked = deckStatRows
    .map((r) => {
      const total = Number(r.total ?? 0);
      const wins = Number(r.wins ?? 0);
      return { deckId: r.deckId, total, wins, wr: calcWinRate(wins, total) };
    })
    .filter((e) => e.total >= TOP_LIST_MIN_MATCHES)
    .sort((a, b) => (b.wr ?? -1) - (a.wr ?? -1));
  const top5DeckEntries = limit === null ? allDeckEntriesRanked : allDeckEntriesRanked.slice(0, limit);

  // ── Top 5 commanders (min TOP_LIST_MIN_MATCHES, by win_rate DESC, both partners counted) ─

  const cmdStatsMap = new Map<string, { wins: number; total: number }>();
  for (const row of commanderPartRows) {
    const cmdIds = [row.commanderId1, row.commanderId2].filter(Boolean) as string[];
    for (const cId of cmdIds) {
      const entry = cmdStatsMap.get(cId) ?? { wins: 0, total: 0 };
      entry.total += row.plays;
      entry.wins += row.wins;
      cmdStatsMap.set(cId, entry);
    }
  }

  const allCmdEntriesRanked = [...cmdStatsMap.entries()]
    .map(([id, stats]) => ({ commanderId: id, ...stats, wr: calcWinRate(stats.wins, stats.total) }))
    .filter((e) => e.total >= TOP_LIST_MIN_MATCHES)
    .sort((a, b) => (b.wr ?? -1) - (a.wr ?? -1));
  const top5CmdEntries = limit === null ? allCmdEntriesRanked : allCmdEntriesRanked.slice(0, limit);

  // ── Top-3 players' most-used decks (hero thumbnails in the ranking list) ────

  const topPlayerIds = ranked
    .filter((r) => r.rank >= 1 && r.rank <= 3)
    .map((r) => r.playerId);
  /** Map<playerId, { deckId, plays }>. Highest-plays deck for each top-3 player. */
  const topPlayerDeckMap = new Map<string, { deckId: string; plays: number }>();
  if (topPlayerIds.length > 0) {
    const topSet = new Set(topPlayerIds);
    for (const r of perPlayerDeckRows) {
      if (!topSet.has(r.playerId)) continue;
      const total = Number(r.total ?? 0);
      const current = topPlayerDeckMap.get(r.playerId);
      if (!current || total > current.plays) {
        topPlayerDeckMap.set(r.playerId, { deckId: r.deckId, plays: total });
      }
    }
  }
  const topPlayerDeckIds = [...topPlayerDeckMap.values()].map((v) => v.deckId);

  // ── Phase 2: Resolve objects in parallel ─────────────────────────────────────

  const playerIds = ranked.map((r) => r.playerId);
  const deckIds = Array.from(
    new Set([
      ...top5DeckEntries.map((e) => e.deckId),
      ...topPlayerDeckIds,
    ]),
  );
  const topCmdIds = top5CmdEntries.map((e) => e.commanderId);

  const [playerObjects, deckObjectsRaw, topCmdObjects] = await Promise.all([
    playerIds.length > 0
      ? db.select().from(players).where(inArray(players.id, playerIds))
      : Promise.resolve([] as Player[]),
    deckIds.length > 0
      ? db.select().from(decks).where(inArray(decks.id, deckIds))
      : Promise.resolve([] as Deck[]),
    topCmdIds.length > 0
      ? db.select().from(commanders).where(inArray(commanders.id, topCmdIds))
      : Promise.resolve([] as Commander[]),
  ]);

  // Fetch commanders for top decks (color chips in UI)
  const deckCommanderIds = deckObjectsRaw
    .flatMap((d) => [d.commanderId, d.commanderId2])
    .filter(Boolean) as string[];

  const top5DeckIds = top5DeckEntries.map((e) => e.deckId);

  // The top commanders are already here; most top decks are theirs.
  const loadedCommanders = new Map(topCmdObjects.map((c) => [c.id, c]));
  const moreCommanderIds = [...new Set(deckCommanderIds)].filter((id) => !loadedCommanders.has(id));

  const [moreCommanders, streakRows] = await Promise.all([
    moreCommanderIds.length > 0
      ? db.select().from(commanders).where(inArray(commanders.id, moreCommanderIds))
      : Promise.resolve([] as Commander[]),

    // Current undefeated streak per top deck: its wins since the last result
    // that was not one, newest match first.
    top5DeckIds.length > 0
      ? db.execute<{ deck_id: string; streak: string }>(sql`
          select deck_id, count(*) filter (where broken = 0) as streak
          from (
            select participations.deck_id,
              count(*) filter (where participations.result is distinct from 'win') over (
                partition by participations.deck_id
                order by matches.ended_at desc, matches.created_at desc, participations.id
                rows unbounded preceding
              ) as broken
            from participations inner join matches on participations.match_id = matches.id
            where ${and(matchScope, inArray(participations.deckId, top5DeckIds))}
          ) r
          group by deck_id`).then((r) => r.rows)
      : Promise.resolve([] as { deck_id: string; streak: string }[]),
  ]);
  const deckCmdObjects = [...topCmdObjects, ...moreCommanders];
  const streakMap = new Map(streakRows.map((r) => [r.deck_id, Number(r.streak)]));

  // ── Assemble response ────────────────────────────────────────────────────────

  const playerMap = new Map(playerObjects.map((p) => [p.id, p]));
  const deckMap = new Map(deckObjectsRaw.map((d) => [d.id, d]));
  const deckCmdMap = new Map(deckCmdObjects.map((c) => [c.id, c]));
  const topCmdMap = new Map(topCmdObjects.map((c) => [c.id, c]));

  const playerRankings: PlayerRanking[] = ranked
    .map((r) => {
      const player = playerMap.get(r.playerId);
      if (!player) return null;
      return { player, total_matches: r.total, wins: r.wins, win_rate_pct: r.wr, rank: r.rank };
    })
    .filter((x): x is PlayerRanking => x !== null);

  const topDecks: TopDeck[] = top5DeckEntries
    .map((e) => {
      const deck = deckMap.get(e.deckId);
      if (!deck) return null;
      const deckCommanders = [deck.commanderId, deck.commanderId2]
        .filter(Boolean)
        .map((id) => deckCmdMap.get(id!))
        .filter(Boolean) as Commander[];
      return {
        deck,
        commanders: deckCommanders,
        total_matches: e.total,
        wins: e.wins,
        win_rate_pct: e.wr,
        current_streak: streakMap.get(e.deckId) ?? 0,
      };
    })
    .filter((x): x is TopDeck => x !== null);

  const topCommanders: TopCommander[] = top5CmdEntries
    .map((e) => {
      const commander = topCmdMap.get(e.commanderId);
      if (!commander) return null;
      return { commander, total_matches: e.total, wins: e.wins, win_rate_pct: e.wr };
    })
    .filter((x): x is TopCommander => x !== null);

  // ── Top-3 players' most-used decks — resolve into TopPlayerDeckEntry[] ──────

  const topPlayerDecks: TopPlayerDeckEntry[] = [];
  for (const [playerId, { deckId, plays }] of topPlayerDeckMap) {
    const deck = deckMap.get(deckId);
    if (!deck) continue;
    const tpdCommanders = [deck.commanderId, deck.commanderId2]
      .filter(Boolean)
      .map((id) => deckCmdMap.get(id!))
      .filter(Boolean) as Commander[];
    topPlayerDecks.push({ playerId, deck, commanders: tpdCommanders, total_matches: plays });
  }

  const rank1PlayerId = ranked.find((r) => r.rank === 1)?.playerId ?? null;
  const topPlayerDeck: TopPlayerDeck | null = rank1PlayerId
    ? topPlayerDecks.find((e) => e.playerId === rank1PlayerId) ?? null
    : null;

  return {
    data: {
      total_matches: totalMatchCount,
      total_players: playerIds.length,
      player_rankings: playerRankings,
      top_decks: topDecks,
      top_commanders: topCommanders,
      top_player_deck: topPlayerDeck,
      top_player_decks: topPlayerDecks,
    },
  };
}

// ─── Account Home Stats (PLAT-010) ────────────────────────────────────────────

export type AccountHomeMostPlayedDeck = {
  deck: Deck;
  commanders: Commander[];
  matches: number;
};

export type AccountHomeStats = {
  /** Account player linked to this user (null if user hasn't created one). */
  player: Player | null;
  total_matches: number;
  wins: number;
  win_rate_pct: number | null;
  most_played_deck: AccountHomeMostPlayedDeck | null;
  /** winConditionEnum value, or null when no wins yet. */
  most_common_wincon: string | null;
  /** Average number of turns elapsed in matches the account player won (rounded 1 dp). */
  avg_win_turn: number | null;
};

export async function getAccountHomeStats(
  userId: string,
): Promise<{ data: AccountHomeStats }> {
  // 1. Resolve the account player.
  const [accountPlayer] = await db
    .select()
    .from(players)
    .where(and(eq(players.accountUserId, userId), isNull(players.deletedAt)))
    .limit(1);

  if (!accountPlayer) {
    return {
      data: {
        player: null,
        total_matches: 0,
        wins: 0,
        win_rate_pct: null,
        most_played_deck: null,
        most_common_wincon: null,
        avg_win_turn: null,
      },
    };
  }

  const playerId = accountPlayer.id;
  const completedFilter = and(
    eq(participations.playerId, playerId),
    countedMatch,
  );

  // 2. Aggregations in parallel.
  const [overallRows, deckRows, winRows] = await Promise.all([
    db
      .select({
        total: count(participations.id),
        wins: sql<number>`sum(case when ${participations.result} = 'win' then 1 else 0 end)`,
      })
      .from(participations)
      .innerJoin(matches, eq(participations.matchId, matches.id))
      .where(completedFilter),

    db
      .select({
        deckId: participations.deckId,
        matches: count(participations.id),
      })
      .from(participations)
      .innerJoin(matches, eq(participations.matchId, matches.id))
      .where(completedFilter)
      .groupBy(participations.deckId)
      .orderBy(desc(count(participations.id)))
      .limit(1),

    // Won matches: the win condition used most, and the average number of the
    // winner's own turns (non-undone turn_passed events tagged to the WINNING
    // participation; counting everyone's would inflate it by the player count).
    // Wins with no recorded turn stay out of the average. A draw (BR-MATCH-08)
    // has no winner_participation_id and never joins.
    db.execute<{ wincon: string | null; turns: string | null; timed_wins: string }>(sql`
      with won as (
        select participations.id, participations.match_id
        from participations inner join matches on participations.match_id = matches.id
        where ${and(completedFilter, eq(participations.result, 'win'))}
      ), wincons as (
        select r.win_condition, row_number() over () as n
        from match_results r inner join won on won.id = r.winner_participation_id and won.match_id = r.match_id
      ), turns as (
        select count(*) as n from match_events e inner join won on won.id = e.participation_id and won.match_id = e.match_id
        where e.event_type = 'turn_passed' and not e.is_undone group by e.match_id
      )
      select (select win_condition from wincons group by win_condition order by count(*) desc, min(n) limit 1) as wincon,
        (select sum(n) from turns) as turns, (select count(*) from turns) as timed_wins`),
  ]);

  const overall = overallRows[0];
  const totalMatches = Number(overall?.total ?? 0);
  const wins = Number(overall?.wins ?? 0);

  // 3. Most-played deck — resolve into Deck + Commander[].
  let mostPlayedDeck: AccountHomeMostPlayedDeck | null = null;
  if (deckRows[0]) {
    const top = deckRows[0];
    const [deckRow] = await db.select().from(decks).where(eq(decks.id, top.deckId)).limit(1);
    if (deckRow) {
      const cmdIds = [deckRow.commanderId, deckRow.commanderId2].filter(Boolean) as string[];
      const cmdObjects = cmdIds.length > 0
        ? await db.select().from(commanders).where(inArray(commanders.id, cmdIds))
        : [];
      const cmdMap = new Map(cmdObjects.map((c) => [c.id, c]));
      const orderedCommanders = cmdIds
        .map((id) => cmdMap.get(id))
        .filter(Boolean) as Commander[];
      mostPlayedDeck = {
        deck: deckRow,
        commanders: orderedCommanders,
        matches: Number(top.matches ?? 0),
      };
    }
  }

  // 4. Most common wincon + average win turn from won matches.
  const won = winRows.rows[0];
  const mostCommonWincon = won?.wincon ?? null;
  const timedWins = Number(won?.timed_wins ?? 0);
  const avgWinTurn = timedWins > 0 ? Math.round((Number(won.turns) / timedWins) * 10) / 10 : null;

  return {
    data: {
      player: accountPlayer,
      total_matches: totalMatches,
      wins,
      win_rate_pct: calcWinRate(wins, totalMatches),
      most_played_deck: mostPlayedDeck,
      most_common_wincon: mostCommonWincon,
      avg_win_turn: avgWinTurn,
    },
  };
}

// ─── Global Aggregates (home screen) ─────────────────────────────────────────
//
// World-wide cross-match aggregates for the home dashboard: which wincon
// dominates, which commander shows up most, which commander has dealt the most
// commander damage in total, which commander wins the fastest on average, and
// the most popular color identity across distinct decks that have been played.
// Every user sees the same numbers — these are not scoped to the viewer.
// Only the commander objects and color enum/identity values are returned, so
// no private user data (deck names, player names) leaves the aggregation.

export type GlobalAggregateCommander = {
  commander: Commander;
  /** Plays for top_commander, total damage for top_damage_commander, wins for fastest_commander. */
  value: number;
};

export type GlobalAggregates = {
  total_matches: number;
  /** winConditionEnum value + count of wins that used it. Null if no completed wins. */
  top_wincon: { value: string; count: number } | null;
  /** Commander that shows up most across decks-in-matches (partners counted separately). */
  top_commander: GlobalAggregateCommander | null;
  /** Commander with the highest total commander-damage dealt (sum of non-undone events). */
  top_damage_commander: GlobalAggregateCommander | null;
  /** Commander with the lowest average winning-turn count. Requires ≥2 wins. */
  fastest_commander: (GlobalAggregateCommander & { avg_turns: number }) | null;
  /** Most popular color identity across decks played, e.g. ['U','B']. 'C' = colorless. */
  top_color_identity: { colors: string[]; count: number } | null;
};

export async function getGlobalAggregates(): Promise<{ data: GlobalAggregates }> {
  // World-wide scope: every completed match in the database, regardless of
  // owner or group.
  const matchScope = countedMatch;

  const [
    totalMatchRows,
    winconRows,
    deckCommanderRows,
    damageRows,
    winningRows,
  ] = await Promise.all([
    db
      .select({ total: count(matches.id) })
      .from(matches)
      .where(matchScope),

    // Wincons from completed matches (draws have is_draw=true; exclude them).
    db.execute<{ value: string; count: string }>(sql`
      select win_condition as value, count(*) as count
      from (
        select match_results.win_condition, row_number() over () as n
        from match_results inner join matches on match_results.match_id = matches.id
        where ${and(matchScope, eq(matchResults.isDraw, false))}
      ) x
      group by win_condition order by count(*) desc, min(n) limit 1`),

    // Plays and distinct decks per commander pair, for commander plays + color
    // identity aggregation.
    commanderPlays(matchScope),

    // Commander damage events tagged to a source commander (sum of non-undone deltas).
    db
      .select({
        commanderIdSource: matchEvents.commanderIdSource,
        totalDamage: sql<number>`sum(${matchEvents.delta})`,
      })
      .from(matchEvents)
      .innerJoin(matches, eq(matchEvents.matchId, matches.id))
      .where(and(
        matchScope,
        eq(matchEvents.eventType, 'commander_damage'),
        eq(matchEvents.isUndone, false),
        isNotNull(matchEvents.commanderIdSource),
      ))
      .groupBy(matchEvents.commanderIdSource),

    // Per commander pair: the winner's own turns across its won matches (for
    // fastest-commander avg turns). Wins with no recorded turns are skipped.
    db.execute<{ c1: string; c2: string | null; turns: string; wins: string }>(sql`
      select c1, c2, sum(turns) as turns, count(*) as wins
      from (
        select decks.commander_id as c1, decks.commander_id_2 as c2, t.turns, row_number() over () as n
        from participations
        inner join matches on participations.match_id = matches.id
        inner join decks on participations.deck_id = decks.id
        inner join (
          select match_id, participation_id, count(*) as turns from match_events
          where event_type = 'turn_passed' and not is_undone group by match_id, participation_id
        ) t on t.participation_id = participations.id and t.match_id = participations.match_id
        where ${and(matchScope, eq(participations.result, 'win'))}
      ) x
      group by c1, c2 order by min(n)`),
  ]);

  const totalMatchCount = Number(totalMatchRows[0]?.total ?? 0);

  // ── Top wincon ───────────────────────────────────────────────────────────
  const wincon = winconRows.rows[0];
  const topWincon = wincon ? { value: wincon.value, count: Number(wincon.count) } : null;

  // ── Top commander (plays across all participations) ──────────────────────
  const cmdPlayMap = new Map<string, number>();

  // Pre-fetch commander color identities for the decks we touched.
  const touchedCmdIds = Array.from(
    new Set(
      deckCommanderRows.flatMap((r) => [r.commanderId1, r.commanderId2]).filter(Boolean) as string[],
    ),
  );
  const touchedCmdObjects = touchedCmdIds.length > 0
    ? await db
        .select({ id: commanders.id, colorIdentity: commanders.colorIdentity })
        .from(commanders)
        .where(inArray(commanders.id, touchedCmdIds))
    : [];
  const cmdColorMap = new Map(touchedCmdObjects.map((c) => [c.id, c.colorIdentity]));

  for (const r of deckCommanderRows) {
    for (const cid of [r.commanderId1, r.commanderId2]) {
      if (!cid) continue;
      cmdPlayMap.set(cid, (cmdPlayMap.get(cid) ?? 0) + r.plays);
    }
  }

  // ── Color identity tally — count each distinct deck once ─────────────────
  // A deck's color identity = union of its commander(s) identities (so a
  // mono-U deck contributes to "U", a Kraum+Tymna partner deck to "WUB", etc.).
  // A commander whose identity is BG contributes 1 to "BG"; a separate
  // commander whose identity is BGR contributes 1 to "BGR" — BG is NOT
  // bumped by the BGR deck, they're independent buckets.
  const colorTally = new Map<string, number>();
  for (const { commanderId1: c1, commanderId2: c2, decks: deckCount } of deckCommanderRows) {
    const set = new Set<string>();
    for (const cid of [c1, c2]) {
      if (!cid) continue;
      for (const c of cmdColorMap.get(cid) ?? []) set.add(c);
    }
    const sorted = [...set].sort(
      (a, b) => (WUBRG_ORDER[a] ?? 99) - (WUBRG_ORDER[b] ?? 99),
    );
    const key = sorted.length > 0 ? sorted.join('') : 'C';
    colorTally.set(key, (colorTally.get(key) ?? 0) + deckCount);
  }

  let topCommanderEntry: { commanderId: string; count: number } | null = null;
  for (const [commanderId, c] of cmdPlayMap) {
    if (!topCommanderEntry || c > topCommanderEntry.count) {
      topCommanderEntry = { commanderId, count: c };
    }
  }

  // ── Top damage commander ────────────────────────────────────────────────
  let topDamageEntry: { commanderId: string; total: number } | null = null;
  for (const r of damageRows) {
    const cid = r.commanderIdSource;
    if (!cid) continue;
    const total = Number(r.totalDamage ?? 0);
    if (total <= 0) continue;
    if (!topDamageEntry || total > topDamageEntry.total) {
      topDamageEntry = { commanderId: cid, total };
    }
  }

  // ── Fastest commander (by avg winning-turn count) ───────────────────────
  let fastestEntry: { commanderId: string; avgTurns: number; wins: number } | null = null;
  // Partners counted separately.
  const perCmd = new Map<string, { total: number; wins: number }>();
  for (const r of winningRows.rows) {
    for (const cid of [r.c1, r.c2]) {
      if (!cid) continue;
      const cur = perCmd.get(cid) ?? { total: 0, wins: 0 };
      cur.total += Number(r.turns);
      cur.wins += Number(r.wins);
      perCmd.set(cid, cur);
    }
  }
  for (const [commanderId, { total, wins }] of perCmd) {
    if (wins < 2) continue; // noise filter
    const avg = total / wins;
    if (!fastestEntry || avg < fastestEntry.avgTurns) {
      fastestEntry = { commanderId, avgTurns: avg, wins };
    }
  }

  // ── The full commander objects, only for the ones shown ─────────────────
  const shownCmdIds = [
    ...new Set(
      [topCommanderEntry?.commanderId, topDamageEntry?.commanderId, fastestEntry?.commanderId].filter(
        (id): id is string => !!id,
      ),
    ),
  ];
  const shownCmds = shownCmdIds.length
    ? await db.select().from(commanders).where(inArray(commanders.id, shownCmdIds))
    : [];
  const cmdObjectMap = new Map(shownCmds.map((c) => [c.id, c]));

  // ── Top color identity ──────────────────────────────────────────────────
  let topColor: { colors: string[]; count: number } | null = null;
  for (const [key, c] of colorTally) {
    if (!topColor || c > topColor.count) {
      topColor = { colors: key === 'C' ? [] : key.split(''), count: c };
    }
  }

  // ── Assemble ────────────────────────────────────────────────────────────
  const topCommander: GlobalAggregateCommander | null =
    topCommanderEntry && cmdObjectMap.get(topCommanderEntry.commanderId)
      ? { commander: cmdObjectMap.get(topCommanderEntry.commanderId)!, value: topCommanderEntry.count }
      : null;

  const topDamageCommander: GlobalAggregateCommander | null =
    topDamageEntry && cmdObjectMap.get(topDamageEntry.commanderId)
      ? { commander: cmdObjectMap.get(topDamageEntry.commanderId)!, value: topDamageEntry.total }
      : null;

  const fastestCommander: (GlobalAggregateCommander & { avg_turns: number }) | null =
    fastestEntry && cmdObjectMap.get(fastestEntry.commanderId)
      ? {
          commander: cmdObjectMap.get(fastestEntry.commanderId)!,
          value: fastestEntry.wins,
          avg_turns: Math.round(fastestEntry.avgTurns * 10) / 10,
        }
      : null;

  return {
    data: {
      total_matches: totalMatchCount,
      top_wincon: topWincon,
      top_commander: topCommander,
      top_damage_commander: topDamageCommander,
      fastest_commander: fastestCommander,
      top_color_identity: topColor,
    },
  };
}

// ─── Pod Highlights (PLAT-XYZ — carousel on Stats screen pod view) ────────────

export type PodHighlightPlayer = {
  player: Player;
  value: number; // matches played, win rate %, etc.
};

export type PodHighlightLossStreak = {
  player: Player;
  streak: number;
};

export type PodHighlightWinconCount = {
  player: Player;
  wins: number;
};

/** Biggest single commander_damage event in scope. We attribute the
 *  dealer by joining the source commander back to the participation in
 *  the same match whose deck used it (primary or partner). */
export type PodHighlightBiggestHit = {
  damage: number;
  dealer_player: Player | null;
  dealer_deck: Deck | null;
  dealer_commander: Commander | null;
  receiver_player: Player | null;
};

/** Largest swing of life on a single participation in a single turn. */
export type PodHighlightLifeSwing = {
  player: Player;
  /** Signed delta (negative = lost, positive = gained) of the most extreme single turn. */
  swing: number;
  /** Turn number on the participation (1-indexed). */
  turn: number;
};

export type PodHighlights = {
  /** Completed matches in this pod. Drives the leading carousel slide. */
  total_matches: number;
  /** Distinct players who appear in at least one completed pod match. */
  total_players: number;
  most_active_player: PodHighlightPlayer | null;
  top_winner: (PodHighlightPlayer & { wins: number; total: number }) | null;
  total_play_time_seconds: number;
  /** Player with the most wins by win_condition='infect'. */
  most_infect_wins: PodHighlightWinconCount | null;
  /** Player with the most wins by win_condition='combo'. */
  most_combo_wins: PodHighlightWinconCount | null;
  /** Largest single commander_damage event with dealer + receiver attribution. */
  biggest_hit: PodHighlightBiggestHit | null;
  /** Player who has healed the most life across all in-scope matches. */
  highest_total_healed: (PodHighlightPlayer & { healed: number }) | null;
  /** Aggregate life lost across every participation in scope (positive number). */
  total_life_lost_pod: number;
  /** Player+turn with the biggest single-turn life swing (absolute value). */
  largest_life_swing_in_turn: PodHighlightLifeSwing | null;
  /** Longest single completed match in seconds. */
  longest_match_seconds: number;
  /** Average turn (across matches) when the first "violent" event occurs.
   *  Violent = any life_change <= -8 OR commander_damage >= 5. null when
   *  no match in scope has logged violence yet. */
  avg_violent_turn: number | null;
  /** Average wall-time per turn, in seconds, across every completed
   *  (turn_passed-with-duration) turn in scope. null when no timed turns
   *  have been recorded yet. */
  avg_turn_time_seconds: number | null;
  /** Player with the longest CURRENT (active, not all-time) losing run as
   *  of the most recent in-scope match. null when nobody is on a streak. */
  current_loss_streak: PodHighlightLossStreak | null;
};

export type GetPodHighlightsResult = { data: PodHighlights };

const TOP_WINNER_MIN_MATCHES = 3;

/** The scope's non-undone events in log order, as a CTE named `ev`: the rotation of play each falls in, and its effect on life. */
function lifeEvents(scope: SQL | undefined): SQL {
  return sql`ev as (
    select e.match_id, e.participation_id, e.seconds,
      e.n, 1 + sum(e.is_turn) over (partition by e.match_id order by e.n rows unbounded preceding) as rotation,
      case e.event_type when 'life_change' then e.delta when 'commander_damage' then -e.delta end as life,
      case e.event_type when 'life_change' then -e.delta end as life_loss,
      case e.event_type when 'commander_damage' then e.delta end as commander_hit
    from (
      select match_events.match_id, match_events.participation_id, match_events.event_type, match_events.delta,
        case when match_events.event_type = 'turn_passed' then match_events.turn_duration_seconds end as seconds,
        case when match_events.event_type = 'turn_passed' then 1 else 0 end as is_turn,
        row_number() over (partition by match_events.match_id order by match_events.created_at, match_events.id) as n
      from match_events inner join matches on matches.id = match_events.match_id
      where ${and(scope, eq(matchEvents.isUndone, false))}
    ) e
  )`;
}

/**
 * Compute Stats-screen highlights for either a pod or the caller's personal
 * scope. Returns nulls for any highlight that doesn't have enough data yet
 * (e.g. top_winner needs ≥3 matches per player, deck records need at least
 * one tracked turn_passed event). The caller can show / skip slides
 * accordingly.
 *
 *  - Pod scope (`groupId != null`): the route layer must have already
 *    validated that `userId` is a member of `groupId`.
 *  - Personal scope (`groupId == null`): matches `userId` hosted or played in
 *    (personalMatchScope), same as the personal-scope hero and History.
 */
export async function getPodHighlights(
  userId: string,
  groupId: string | null,
): Promise<GetPodHighlightsResult> {
  const matchScope = groupId
    ? and(eq(matches.groupId, groupId), countedMatch)
    : and(personalMatchScope(userId), countedMatch);

  // Fan-out the independent aggregations in parallel.
  const [
    totalMatchRows,
    playerCountRows,
    totalTimeRows,
    winconRows,
    biggestHitRows,
    lossStreakRows,
    healLostRows,
    longestMatchRows,
    swingRows,
    turnRows,
  ] = await Promise.all([
    // Total completed matches in the pod — drives the leading "Total Pod Matches" slide.
    db
      .select({ total: count(matches.id) })
      .from(matches)
      .where(matchScope),

    // Player → match count + wins (for both "most active" and "top winner").
    db
      .select({
        playerId: participations.playerId,
        total: count(participations.id),
        wins: sql<number>`sum(case when ${participations.result} = 'win' then 1 else 0 end)`,
      })
      .from(participations)
      .innerJoin(matches, eq(participations.matchId, matches.id))
      .where(matchScope)
      .groupBy(participations.playerId),

    // Sum of completed-match durations (seconds). Uses trailing-gap
    // truncation: if the gap between the last non-undone event and
    // ended_at exceeds 2 hours, the match is treated as ending at the
    // last event (abandoned-then-belatedly-closed matches would otherwise
    // report inflated durations). Mirrors services/matchDuration.ts.
    db
      .select({
        seconds: sql<number>`coalesce(sum(
          extract(epoch from (
            CASE
              WHEN (${matches.endedAt} - COALESCE(last_ev.max_at, ${matches.createdAt})) > INTERVAL '2 hours'
                THEN COALESCE(last_ev.max_at, ${matches.createdAt})
              ELSE ${matches.endedAt}
            END
          ) - ${matches.createdAt})
        ), 0)`,
      })
      .from(matches)
      .leftJoin(
        sql`LATERAL (
          SELECT MAX(created_at) AS max_at
          FROM match_events
          WHERE match_id = ${matches.id} AND is_undone = false
        ) AS last_ev`,
        sql`true`,
      )
      .where(and(matchScope, isNotNull(matches.endedAt))),

    // Per-player win counts grouped by win_condition — feeds both the
    // "Most Infect Wins" and "Most Combo Wins" slides. Joins match_results
    // via the winner participation back to its player.
    db
      .select({
        playerId: participations.playerId,
        winCondition: matchResults.winCondition,
        wins: count(matchResults.matchId),
      })
      .from(matchResults)
      .innerJoin(participations, eq(participations.id, matchResults.winnerParticipationId))
      .innerJoin(matches, eq(matches.id, matchResults.matchId))
      .where(matchScope)
      .groupBy(participations.playerId, matchResults.winCondition),

    // Biggest single commander_damage hit in scope. The receiver lives on
    // participations.id (linked via match_events.participationId); the
    // dealer lives on whichever participation in the same match used the
    // source commander on its deck. We grab the top 1 here and resolve
    // the dealer/receiver in JS below.
    db
      .select({
        matchId: matchEvents.matchId,
        receiverPid: matchEvents.participationId,
        delta: matchEvents.delta,
        commanderId: matchEvents.commanderIdSource,
      })
      .from(matchEvents)
      .innerJoin(matches, eq(matches.id, matchEvents.matchId))
      .where(and(
        matchScope,
        eq(matchEvents.eventType, 'commander_damage'),
        eq(matchEvents.isUndone, false),
        isNotNull(matchEvents.commanderIdSource),
      ))
      .orderBy(desc(matchEvents.delta))
      .limit(1),

    // Each player's CURRENT loss streak: losses since their last result that
    // was not a loss. A win or draw resets it. Highest first; between equals,
    // whoever shows up first in the pod's history.
    db.execute<{ player_id: string; streak: string }>(sql`
      select player_id, count(*) filter (where broken = 0) as streak
      from (
        select player_id, first_seen, count(*) filter (where result is distinct from 'lose') over (
          partition by player_id order by n desc rows unbounded preceding
        ) as broken
        from (
          select *, min(n) over (partition by player_id) as first_seen
          from (
            select participations.player_id, participations.result,
              row_number() over (order by matches.created_at) as n
            from participations inner join matches on participations.match_id = matches.id
            where ${matchScope}
          ) a
        ) b
      ) c
      group by player_id, first_seen
      order by streak desc, first_seen limit 1`),

    // Per-player sum of healing (positive life_change deltas) and total pod
    // life lost (sum of negative life_change deltas, always returned as a
    // positive number). One row per player; aggregate the lost sum after.
    db
      .select({
        playerId: participations.playerId,
        healed: sql<number>`coalesce(sum(case when ${matchEvents.delta} > 0 then ${matchEvents.delta} else 0 end), 0)`,
        lost: sql<number>`coalesce(sum(case when ${matchEvents.delta} < 0 then ${matchEvents.delta} else 0 end), 0)`,
      })
      .from(matchEvents)
      .innerJoin(participations, eq(participations.id, matchEvents.participationId))
      .innerJoin(matches, eq(matches.id, matchEvents.matchId))
      .where(and(
        matchScope,
        eq(matchEvents.eventType, 'life_change'),
        eq(matchEvents.isUndone, false),
      ))
      .groupBy(participations.playerId),

    // Single longest completed match in seconds — same trailing-gap
    // truncation as total_play_time above so a single abandoned match
    // doesn't win "Longest Match".
    db
      .select({
        matchId: matches.id,
        seconds: sql<number>`extract(epoch from (
          CASE
            WHEN (${matches.endedAt} - COALESCE(last_ev.max_at, ${matches.createdAt})) > INTERVAL '2 hours'
              THEN COALESCE(last_ev.max_at, ${matches.createdAt})
            ELSE ${matches.endedAt}
          END
        ) - ${matches.createdAt})`,
      })
      .from(matches)
      .leftJoin(
        sql`LATERAL (
          SELECT MAX(created_at) AS max_at
          FROM match_events
          WHERE match_id = ${matches.id} AND is_undone = false
        ) AS last_ev`,
        sql`true`,
      )
      .where(and(matchScope, isNotNull(matches.endedAt)))
      .orderBy(sql`extract(epoch from (
        CASE
          WHEN (${matches.endedAt} - COALESCE(last_ev.max_at, ${matches.createdAt})) > INTERVAL '2 hours'
            THEN COALESCE(last_ev.max_at, ${matches.createdAt})
          ELSE ${matches.endedAt}
        END
      ) - ${matches.createdAt}) desc`)
      .limit(1),

    // Largest life swing of one player within one rotation of play.
    //
    // A "rotation" is one player's active turn, demarcated by the match-wide
    // turn_passed sequence (events before any turn_passed are in rotation 1).
    // Bucketing by the receiver's OWN turn count is wrong: it lumps damage
    // taken on another player's turn into the receiver's previous turn window
    // whenever the receiver doesn't live to start their next turn.
    // Example: Faisan heals +3 +3 on his turn, Gabo's turn starts, Gabo hits
    // him for -34 and he dies: the swing is -34, not -28.
    //
    // Both life_change AND commander_damage contribute (cmd_damage delta is
    // stored positive but subtracts from life, so it is negated). The swing is
    // the running total at its furthest from zero, first one reached on ties.
    db.execute<{ match_id: string; participation_id: string; swing: string; rotation: string; players: string }>(sql`
      with ${lifeEvents(matchScope)}
      select x.match_id, x.participation_id, x.swing, x.rotation,
        (select count(*) from participations p where p.match_id = x.match_id) as players
      from (
        select match_id, participation_id, rotation, n,
          sum(life) over (partition by match_id, participation_id, rotation order by n rows unbounded preceding) as swing
        from ev where life is not null
      ) x
      order by abs(x.swing) desc, x.match_id, x.n limit 1`),

    // Two pod-wide averages over the same events:
    //  - the first "violent" rotation of each match (life_change <= -8 OR
    //    commander_damage >= 5), as a round: players think in rounds
    //    (everyone's turn N), so rotation / players, rounded up;
    //  - the length of a turn. The duration on a turn_passed event belongs to
    //    the OUTGOING player; for the pod-wide average that doesn't matter.
    db.execute<{ violent_rounds: string | null; violent_matches: string; seconds: string | null; timed_turns: string }>(sql`
      with ${lifeEvents(matchScope)}, violent as (
        select greatest(1, ceil(min(ev.rotation)::numeric / greatest(1, (select count(*) from participations p where p.match_id = ev.match_id)))) as round
        from ev where life_loss >= 8 or commander_hit >= 5 group by ev.match_id
      )
      select (select sum(round) from violent) as violent_rounds, (select count(*) from violent) as violent_matches,
        sum(ev.seconds) as seconds, count(ev.seconds) as timed_turns from ev`),
  ]);

  // ── Most active + top winner ───────────────────────────────────────────────
  let mostActiveRow: { playerId: string; total: number } | null = null;
  let topWinnerRow: { playerId: string; wins: number; total: number; wr: number } | null = null;
  for (const r of playerCountRows) {
    const total = Number(r.total ?? 0);
    const wins = Number(r.wins ?? 0);
    if (!mostActiveRow || total > mostActiveRow.total) {
      mostActiveRow = { playerId: r.playerId, total };
    }
    if (total >= TOP_WINNER_MIN_MATCHES) {
      const wr = wins / total;
      if (!topWinnerRow || wr > topWinnerRow.wr) {
        topWinnerRow = { playerId: r.playerId, wins, total, wr };
      }
    }
  }

  // ── Most infect / combo wins (highest per-player count for each wincon) ──
  let mostInfectRow: { playerId: string; wins: number } | null = null;
  let mostComboRow: { playerId: string; wins: number } | null = null;
  for (const r of winconRows) {
    const wins = Number(r.wins ?? 0);
    if (wins === 0) continue;
    if (r.winCondition === 'infect') {
      if (!mostInfectRow || wins > mostInfectRow.wins) {
        mostInfectRow = { playerId: r.playerId, wins };
      }
    } else if (r.winCondition === 'combo') {
      if (!mostComboRow || wins > mostComboRow.wins) {
        mostComboRow = { playerId: r.playerId, wins };
      }
    }
  }

  // ── Biggest hit (single largest commander_damage event) ───────────────────
  // We have the receiver participation id + the source commander id. To
  // attribute the dealer we look up participations in the same match whose
  // deck uses that commander (primary or partner). Skipped when no events.
  const hitTop = biggestHitRows[0] ?? null;
  let biggestHit: PodHighlightBiggestHit | null = null;
  let hitDealerPid: string | null = null;
  if (hitTop && hitTop.commanderId) {
    const dealerRows = await db
      .select({
        participationId: participations.id,
        playerId: participations.playerId,
        deckId: participations.deckId,
      })
      .from(participations)
      .innerJoin(decks, eq(decks.id, participations.deckId))
      .where(
        and(
          eq(participations.matchId, hitTop.matchId),
          or(eq(decks.commanderId, hitTop.commanderId), eq(decks.commanderId2, hitTop.commanderId)),
        ),
      )
      .limit(1);
    const dealer = dealerRows[0] ?? null;
    biggestHit = {
      damage: Number(hitTop.delta ?? 0),
      dealer_player: null,    // resolved below from playerMap
      dealer_deck: null,      // resolved below from deckMap
      dealer_commander: null, // resolved below from cmdMap
      receiver_player: null,  // resolved below
    };
    hitDealerPid = dealer?.participationId ?? null;
  }

  // ── Current loss streak ───────────────────────────────────────────────────
  // Skip ties / single losses to avoid noise.
  const topStreak = lossStreakRows.rows[0];
  const lossStreakRow = topStreak && Number(topStreak.streak) >= 2
    ? { playerId: topStreak.player_id, streak: Number(topStreak.streak) }
    : null;

  // ── Healed + life-lost aggregation ────────────────────────────────────────
  // healLostRows already groups per player. healed is the positive sum,
  // lost is a negative sum (we'll flip its sign for display).
  let highestHealRow: { playerId: string; healed: number } | null = null;
  let totalLifeLostPod = 0;
  for (const r of healLostRows) {
    const healed = Number(r.healed ?? 0);
    const lost = Number(r.lost ?? 0); // negative or zero
    totalLifeLostPod += -lost; // accumulate positive number
    if (healed > 0 && (!highestHealRow || healed > highestHealRow.healed)) {
      highestHealRow = { playerId: r.playerId, healed };
    }
  }

  // ── Longest match ─────────────────────────────────────────────────────────
  const longestMatchSeconds = Number(longestMatchRows[0]?.seconds ?? 0);

  // ── Life swing, first violent turn, average turn time ────────────────────
  const swing = swingRows.rows[0];
  const largestSwingRow = swing
    ? {
        participationId: swing.participation_id,
        swing: Number(swing.swing),
        // The round (active player's turn N), not the match-wide rotation.
        turn: Math.max(1, Math.ceil(Number(swing.rotation) / Math.max(1, Number(swing.players)))),
      }
    : null;

  const averages = turnRows.rows[0];
  const violentMatches = Number(averages?.violent_matches ?? 0);
  const avgViolentTurn: number | null = violentMatches > 0
    ? Math.round(Number(averages.violent_rounds) / violentMatches)
    : null;
  // Null when no timed turns have been recorded yet (pre-feature matches, or
  // matches with no completed turn_passed events).
  const timedTurns = Number(averages?.timed_turns ?? 0);
  const avgTurnTimeSeconds: number | null = timedTurns > 0
    ? Math.round(Number(averages.seconds) / timedTurns)
    : null;

  // ── Resolve player + deck + commander objects in one pass each ────────────
  // For biggest_hit we need an extra join: receiver participation → its player,
  // and dealer participation (from the lookup above) → its player + deck.
  const playerIdsNeeded = new Set<string>();
  if (mostActiveRow) playerIdsNeeded.add(mostActiveRow.playerId);
  if (topWinnerRow) playerIdsNeeded.add(topWinnerRow.playerId);
  if (lossStreakRow) playerIdsNeeded.add(lossStreakRow.playerId);
  if (mostInfectRow) playerIdsNeeded.add(mostInfectRow.playerId);
  if (mostComboRow) playerIdsNeeded.add(mostComboRow.playerId);
  if (highestHealRow) playerIdsNeeded.add(highestHealRow.playerId);

  // The largest life swing is keyed by participation_id; we need to resolve
  // it to a player by joining through the participations table. We'll do
  // that with a small targeted lookup below.

  // For biggest hit, fetch the receiver participation (→ playerId) and the
  // dealer participation (→ playerId + deckId). receiverPid + hitDealerPid
  // both live on the participations table. We piggy-back the swing
  // participation lookup onto the same query.
  const lookupParticipationIds: string[] = [];
  if (hitTop) lookupParticipationIds.push(hitTop.receiverPid);
  if (hitDealerPid) lookupParticipationIds.push(hitDealerPid);
  if (largestSwingRow) lookupParticipationIds.push(largestSwingRow.participationId);

  const hitPartRows = lookupParticipationIds.length
    ? await db
        .select({ id: participations.id, playerId: participations.playerId, deckId: participations.deckId })
        .from(participations)
        .where(inArray(participations.id, lookupParticipationIds))
    : [];
  const hitPartMap = new Map(hitPartRows.map((p) => [p.id, p]));
  for (const p of hitPartRows) playerIdsNeeded.add(p.playerId);

  const deckIdsNeeded = new Set<string>();
  if (hitDealerPid) {
    const dealerPart = hitPartMap.get(hitDealerPid);
    if (dealerPart) deckIdsNeeded.add(dealerPart.deckId);
  }

  const [playerRows, deckRows] = await Promise.all([
    playerIdsNeeded.size
      ? db.select().from(players).where(inArray(players.id, [...playerIdsNeeded]))
      : Promise.resolve([] as Player[]),
    deckIdsNeeded.size
      ? db.select().from(decks).where(inArray(decks.id, [...deckIdsNeeded]))
      : Promise.resolve([] as Deck[]),
  ]);
  const playerMap = new Map(playerRows.map((p) => [p.id, p]));
  const deckMap = new Map(deckRows.map((d) => [d.id, d]));

  // Commanders referenced by the biggest-hit dealer deck OR the source commander.
  const cmdIds = new Set<string>();
  if (hitTop?.commanderId) cmdIds.add(hitTop.commanderId);
  const cmdRows = cmdIds.size
    ? await db.select().from(commanders).where(inArray(commanders.id, [...cmdIds]))
    : [];
  const cmdMap = new Map(cmdRows.map((c) => [c.id, c]));

  // Stitch biggest_hit together now that all the lookups resolved.
  if (biggestHit && hitTop) {
    const receiverPart = hitPartMap.get(hitTop.receiverPid);
    const dealerPart = hitDealerPid ? hitPartMap.get(hitDealerPid) : null;
    biggestHit.dealer_player = dealerPart ? playerMap.get(dealerPart.playerId) ?? null : null;
    biggestHit.dealer_deck = dealerPart ? deckMap.get(dealerPart.deckId) ?? null : null;
    biggestHit.dealer_commander = hitTop.commanderId ? cmdMap.get(hitTop.commanderId) ?? null : null;
    biggestHit.receiver_player = receiverPart ? playerMap.get(receiverPart.playerId) ?? null : null;
  }

  function winconHighlight(row: { playerId: string; wins: number } | null): PodHighlightWinconCount | null {
    if (!row) return null;
    const player = playerMap.get(row.playerId);
    if (!player) return null;
    return { player, wins: row.wins };
  }

  return {
    data: {
      total_matches: Number(totalMatchRows[0]?.total ?? 0),
      total_players: playerCountRows.length,
      most_active_player: mostActiveRow && playerMap.get(mostActiveRow.playerId)
        ? { player: playerMap.get(mostActiveRow.playerId)!, value: mostActiveRow.total }
        : null,
      top_winner: topWinnerRow && playerMap.get(topWinnerRow.playerId)
        ? {
            player: playerMap.get(topWinnerRow.playerId)!,
            value: Math.round(topWinnerRow.wr * 1000) / 10,
            wins: topWinnerRow.wins,
            total: topWinnerRow.total,
          }
        : null,
      total_play_time_seconds: Number(totalTimeRows[0]?.seconds ?? 0),
      most_infect_wins: winconHighlight(mostInfectRow),
      most_combo_wins: winconHighlight(mostComboRow),
      biggest_hit: biggestHit,
      highest_total_healed: highestHealRow && playerMap.get(highestHealRow.playerId)
        ? { player: playerMap.get(highestHealRow.playerId)!, value: highestHealRow.healed, healed: highestHealRow.healed }
        : null,
      total_life_lost_pod: Math.round(totalLifeLostPod),
      largest_life_swing_in_turn: largestSwingRow
        ? (() => {
            const part = hitPartMap.get(largestSwingRow.participationId);
            const player = part ? playerMap.get(part.playerId) : null;
            if (!player) return null;
            return { player, swing: largestSwingRow.swing, turn: largestSwingRow.turn };
          })()
        : null,
      longest_match_seconds: Math.round(longestMatchSeconds),
      avg_violent_turn: avgViolentTurn,
      avg_turn_time_seconds: avgTurnTimeSeconds,
      current_loss_streak: lossStreakRow && playerMap.get(lossStreakRow.playerId)
        ? { player: playerMap.get(lossStreakRow.playerId)!, streak: lossStreakRow.streak }
        : null,
    },
  };
}

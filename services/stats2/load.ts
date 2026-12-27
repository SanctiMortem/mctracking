/**
 * Stats v2 loader — the only file in this folder that touches the database.
 *
 * Reads the completed matches of a scope, with everything the pure
 * calculations need, in a handful of SELECTs (one packed row per match).
 * Read-only by construction: there is no insert, update or delete here.
 *
 * ⚠️ Server-only (imports the database client). Import from API routes and
 *    scripts, never from the app bundle.
 */
import { and, eq, inArray, isNull, or, sql, type SQL } from 'drizzle-orm';
import { countedMatch } from '@/services/statsScope';

import { commanders, decks, matches, participations, players } from '@/db/schema';
import { db } from '@/services/db';

import type { LeaderEvent, LeaderMatch } from './leaderboards';
import { COLOR_ORDER, type Color, type EventKind, type MatchInput, type ParticipationInput } from './types';

export type StatsScope =
  /** Every completed match in the database. */
  | { kind: 'all' }
  /** One pod. The caller checks membership. */
  | { kind: 'group'; groupId: string }
  /** "All my matches": hosted by the user, or played by their account player. */
  | { kind: 'personal'; userId: string }
  /** Every completed match this deck was played in, anywhere (the deck page). */
  | { kind: 'deck'; deckId: string }
  /** Every completed match this player played in, anywhere (the player page). */
  | { kind: 'player'; playerId: string };

export interface LoadOptions {
  /**
   * What to read of the match events (the largest table by far):
   *   true (default)  every event that is not undone, as `LeaderEvent`s
   *   'deaths'        only what placement needs: per player, the time of their
   *                   last death mark and of their last counter change
   *   false           nothing; the counters of each participation (life,
   *                   poison, commander damage) are left at their start values
   *                   too, since only placement reads them
   */
  events?: boolean | 'deaths';
  /** Load the commanders' art addresses (only the leaderboards show them). Default false. */
  art?: boolean;
}

export interface EntityInfo {
  name: string;
  deleted: boolean;
}

export interface LoadedStats {
  matches: MatchInput[];
  players: Map<string, EntityInfo & { accountUserId: string | null }>;
  decks: Map<string, EntityInfo & { archived: boolean; commanderIds: string[]; colors: Color[] }>;
  commanders: Map<string, EntityInfo & { colors: Color[]; artCrop: string | null }>;
}

/** Same rule as `personalMatchScope` in services/stats.ts, so both agree with History. */
function scopeFilter(scope: StatsScope): SQL {
  const completed = countedMatch;
  if (scope.kind === 'all') return completed;
  if (scope.kind === 'group') return and(completed, eq(matches.groupId, scope.groupId))!;
  if (scope.kind === 'deck' || scope.kind === 'player') {
    return and(
      completed,
      inArray(
        matches.id,
        db
          .select({ matchId: participations.matchId })
          .from(participations)
          .where(
            scope.kind === 'deck'
              ? eq(participations.deckId, scope.deckId)
              : eq(participations.playerId, scope.playerId),
          ),
      ),
    )!;
  }
  return and(
    completed,
    or(
      eq(matches.createdBy, scope.userId),
      inArray(
        matches.id,
        db
          .select({ matchId: participations.matchId })
          .from(participations)
          .innerJoin(players, eq(participations.playerId, players.id))
          .where(and(eq(players.accountUserId, scope.userId), isNull(players.deletedAt))),
      ),
    ),
  )!;
}

function toColors(raw: readonly string[]): Color[] {
  const set = new Set(raw);
  const colors = COLOR_ORDER.filter((c) => c !== 'C' && set.has(c));
  return colors.length ? colors : ['C'];
}

// ─── The packed read ─────────────────────────────────────────────────────────
//
// Every screen that needs these numbers reads EVERY match of the scope, and
// the database's transfer is paid by the byte. Row by row, 7,000 events and
// 800 participations are 1.5 MB of repeated uuids; packed as below, with
// players and decks as positions in a list and seats as 0–3, the same facts
// are about a tenth of that. One row per match comes back.

type PackedMatch = {
  id: string;
  created: string;
  ended: string | null;
  draw: boolean | null;
  winner: string | null;
  /** "player.deck.result[.life.poison.maxCommanderDamage]" per seat, comma separated. */
  parts: string | null;
  events: string | null;
  /** On the first row only: the ids the positions stand for, comma separated. */
  players: string | null;
  decks: string | null;
  sources: string | null;
};

/** Milliseconds since 1970, cut (not rounded) like a JavaScript Date. */
const ms = (column: string) => sql.raw(`floor(extract(epoch from ${column}) * 1000)::bigint`);

const RESULTS = { w: 'win', l: 'lose', d: 'draw' } as const;
const EVENT_KINDS: Record<string, EventKind> = {
  l: 'life_change',
  p: 'poison_change',
  c: 'commander_damage',
  d: 'player_died',
  t: 'turn_passed',
};
/** seat, kind, delta, @ms since the match was created, then optional #source, k killer seat, x cause, s seconds. */
const EVENT = /^(\d*)([lpcdt])(-?\d+)@(-?\d+)(?:#(\d+))?(?:k(\d+))?(?:x([os]))?(?:s(-?\d+))?$/;

const NO_EVENTS = sql`select null::uuid as match_id, null::text as list where false`;

function eventsCte(events: boolean | 'deaths'): SQL {
  if (events === false) return NO_EVENTS;
  if (events === 'deaths') {
    return sql`
      select match_id, string_agg(seat || '.' || coalesce(died::text, '') || '.' || coalesce(counter::text, ''), ',') as list
      from (
        select p.match_id, p.seat,
          max(${ms('e.created_at')}) filter (where e.event_type = 'player_died') as died,
          max(${ms('e.created_at')}) filter (where e.event_type not in ('player_died', 'turn_passed')) as counter
        from match_events e join p on p.id = e.participation_id and p.match_id = e.match_id
        where not e.is_undone
        group by p.match_id, p.seat
      ) x group by match_id`;
  }
  return sql`
    select e.match_id, string_agg(
      coalesce(p.seat::text, '')
      || case e.event_type when 'life_change' then 'l' when 'poison_change' then 'p' when 'commander_damage' then 'c' when 'player_died' then 'd' else 't' end
      || e.delta || '@' || (${ms('e.created_at')} - ${ms('m.created_at')})
      || case when e.commander_id_source is null then '' else '#' || (e.source_rank - 1) end
      || coalesce('k' || k.seat, '')
      || case e.death_cause when 'opponent' then 'xo' when 'self' then 'xs' else '' end
      || coalesce('s' || e.turn_duration_seconds, ''),
      ',' order by date_trunc('milliseconds', e.created_at), e.id) as list
    from e
    join m on m.id = e.match_id
    left join p on p.id = e.participation_id and p.match_id = e.match_id
    left join p k on k.id = e.killer_participation_id and k.match_id = e.match_id
    group by e.match_id`;
}

function splitIds(list: string | null | undefined): string[] {
  return list ? list.split(',') : [];
}

export async function loadStatsMatches(scope: StatsScope, options: LoadOptions = {}): Promise<LoadedStats & { matches: LeaderMatch[] }> {
  const events = options.events ?? true;
  const full = events === true;

  const { rows } = await db.execute<PackedMatch>(sql`
    with m as (
      select matches.id, matches.created_at, matches.ended_at from matches where ${scopeFilter(scope)}
    ), p as (
      select p.*,
        dense_rank() over (order by p.player_id) - 1 as player_rank,
        dense_rank() over (order by p.deck_id) - 1 as deck_rank,
        -- In creation order, so "seat order" is stable between runs.
        row_number() over (partition by p.match_id order by date_trunc('milliseconds', p.created_at), p.id) - 1 as seat
      from participations p join m on m.id = p.match_id
    ), seats as (
      select match_id, string_agg(
        player_rank || '.' || deck_rank || '.' || coalesce(left(result::text, 1), '')
        ${events === false
          ? sql``
          : sql`|| '.' || life_total || '.' || poison_counters || '.' || coalesce(
              (select max(d.value::numeric) from jsonb_each_text(case when jsonb_typeof(commander_damage) = 'object' then commander_damage else '{}' end) d), 0)`},
        ',' order by seat) as list
      from p group by match_id
    ), ${full
      ? sql`e as (
      select e.*, dense_rank() over (order by e.commander_id_source) as source_rank
      from match_events e join m on m.id = e.match_id where not e.is_undone
    ), `
      : sql``}ev as (${eventsCte(events)})
    select m.id, ${ms('m.created_at')} as created, ${ms('m.ended_at')} as ended,
      r.is_draw as draw, w.seat as winner, seats.list as parts, ev.list as events,
      case when first.id = m.id then (select string_agg(id::text, ',' order by n) from (select distinct player_id as id, player_rank as n from p) x) end as players,
      case when first.id = m.id then (select string_agg(id::text, ',' order by n) from (select distinct deck_id as id, deck_rank as n from p) x) end as decks,
      ${full
        ? sql`case when first.id = m.id then (select string_agg(id::text, ',' order by n) from (select distinct commander_id_source as id, source_rank as n from e where commander_id_source is not null) x) end`
        : sql`null`} as sources
    from m
    cross join (select id from m order by created_at, id limit 1) first
    left join match_results r on r.match_id = m.id
    left join p w on w.id = r.winner_participation_id and w.match_id = m.id
    left join seats on seats.match_id = m.id
    left join ev on ev.match_id = m.id
    order by m.created_at, m.id`);

  const dictionary = rows.find((r) => r.players !== null);
  const playerIds = splitIds(dictionary?.players);
  const deckIds = splitIds(dictionary?.decks);
  const sourceIds = splitIds(dictionary?.sources);

  const [deckRows, playerRows] = await Promise.all([
    deckIds.length
      ? db
          .select({
            id: decks.id,
            name: decks.name,
            commanderId: decks.commanderId,
            commanderId2: decks.commanderId2,
            archivedAt: decks.archivedAt,
            deletedAt: decks.deletedAt,
          })
          .from(decks)
          .where(inArray(decks.id, deckIds))
      : [],
    playerIds.length
      ? db
          .select({ id: players.id, name: players.name, deletedAt: players.deletedAt, accountUserId: players.accountUserId })
          .from(players)
          .where(inArray(players.id, playerIds))
      : [],
  ]);
  const commanderIds = [
    ...new Set(deckRows.flatMap((d) => [d.commanderId, d.commanderId2]).filter((id): id is string => !!id)),
  ];
  const commanderRows = commanderIds.length
    ? await db
        .select({
          id: commanders.id,
          name: commanders.name,
          deletedAt: commanders.deletedAt,
          colorIdentity: commanders.colorIdentity,
          artCrop: options.art ? commanders.artCrop : sql<string | null>`null`,
        })
        .from(commanders)
        .where(inArray(commanders.id, commanderIds))
    : [];

  const commanderMap: LoadedStats['commanders'] = new Map(
    commanderRows.map((c) => [c.id, { name: c.name, deleted: c.deletedAt !== null, colors: toColors(c.colorIdentity), artCrop: c.artCrop ?? null }]),
  );
  const deckMap: LoadedStats['decks'] = new Map(
    deckRows.map((d) => {
      const ids = [d.commanderId, d.commanderId2].filter((id): id is string => !!id);
      const colors = toColors(ids.flatMap((id) => commanderMap.get(id)?.colors ?? []).filter((c) => c !== 'C'));
      return [
        d.id,
        { name: d.name, deleted: d.deletedAt !== null, archived: d.archivedAt !== null, commanderIds: ids, colors },
      ];
    }),
  );
  const playerMap: LoadedStats['players'] = new Map(
    playerRows.map((p) => [p.id, { name: p.name, deleted: p.deletedAt !== null, accountUserId: p.accountUserId }]),
  );

  // Within a match a seat needs an id only to point winner and events at it.
  const seatId = (matchId: string, seat: string | null | undefined) => (seat ? `${matchId}:${seat}` : '');

  const participationsOf = (row: PackedMatch): ParticipationInput[] =>
    splitIds(row.parts).map((part, seat): ParticipationInput => {
      const [player, deckAt, result, life, poison, maxCommanderDamage] = part.split('.');
      const deckId = deckIds[Number(deckAt)];
      const deck = deckMap.get(deckId);
      return {
        id: seatId(row.id, String(seat)),
        playerId: playerIds[Number(player)],
        deckId,
        commanderIds: deck?.commanderIds ?? [],
        colors: deck?.colors ?? ['C'],
        result: RESULTS[result as keyof typeof RESULTS] ?? null,
        lifeTotal: Number(life ?? 40),
        poisonCounters: Number(poison ?? 0),
        // Only the highest total matters (21 from one commander kills).
        commanderDamage: { highest: Number(maxCommanderDamage ?? 0) },
      };
    });

  const eventsOf = (row: PackedMatch): LeaderEvent[] => {
    const event = (e: Partial<LeaderEvent> & Pick<LeaderEvent, 'participationId' | 'type' | 'at'>, n: number): LeaderEvent => ({
      // The list is already in log order; the padded number keeps it on equal times.
      id: String(n).padStart(6, '0'),
      delta: 0,
      commanderIdSource: null,
      killerParticipationId: null,
      deathCause: null,
      turnDurationSeconds: null,
      ...e,
    });
    if (events === 'deaths') {
      return splitIds(row.events).flatMap((item) => {
        const [seat, died, counter] = item.split('.');
        const participationId = seatId(row.id, seat);
        return [
          ...(died ? [event({ participationId, type: 'player_died', at: new Date(Number(died)) }, 0)] : []),
          ...(counter ? [event({ participationId, type: 'life_change', at: new Date(Number(counter)) }, 0)] : []),
        ];
      });
    }
    const start = Number(row.created);
    return splitIds(row.events).map((item, n) => {
      const parsed = EVENT.exec(item);
      if (!parsed) throw new Error(`stats2/load: unreadable event "${item}"`);
      const [, seat, kind, delta, at, source, killer, cause, seconds] = parsed;
      return event(
        {
          participationId: seatId(row.id, seat),
          type: EVENT_KINDS[kind],
          delta: Number(delta),
          at: new Date(start + Number(at)),
          commanderIdSource: source === undefined ? null : sourceIds[Number(source)],
          killerParticipationId: seatId(row.id, killer) || null,
          deathCause: cause === undefined ? null : cause === 's' ? 'self' : 'opponent',
          turnDurationSeconds: seconds === undefined ? null : Number(seconds),
        },
        n,
      );
    });
  };

  const loaded = rows
    .map((row) => ({
      id: row.id,
      createdAt: new Date(Number(row.created)),
      endedAt: row.ended === null ? null : new Date(Number(row.ended)),
      isDraw: row.draw ?? false,
      winnerParticipationId: row.winner === null ? null : seatId(row.id, String(row.winner)),
      participations: participationsOf(row),
      events: eventsOf(row),
    }))
    .sort((x, y) => x.createdAt.getTime() - y.createdAt.getTime() || x.id.localeCompare(y.id));

  return { matches: loaded, players: playerMap, decks: deckMap, commanders: commanderMap };
}

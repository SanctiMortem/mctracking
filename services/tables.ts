/**
 * Virtual table games (docs/VIRTUAL_TABLE_PLAN.md, Phase 2).
 *
 * A table game is an ordinary match (`mode = 'table'`) with participations,
 * plus a Durable Object on the table server that holds the live game. This
 * file creates both and lists the open ones.
 *
 * Neon HTTP has no transactions: the match, its participations and seats are
 * written one after the other; if the table server cannot be set up, the
 * match is marked abandoned so it doesn't linger as "in progress".
 */
import { and, desc, eq, inArray, isNull, or, sql } from 'drizzle-orm';

import { decks, matches, participations, players, tableEvents, tableSeats } from '@/db/schema';
import { db } from '@/services/db';
import { createMatch, type ParticipantInput } from '@/services/matches';
import { getTableDeck } from '@/services/tableDeck';
import { sendTableInvites } from '@/services/tableInvites';
import type { TableDeck } from '@/game/types';

export type CreateTableInput = {
  seats: ParticipantInput[];
  group_id?: string | null;
};

export type CreateTableResult =
  | { data: { matchId: string; url: string } }
  | { notConfigured: true }
  | { invalid: string }
  | { needsAccount: string[] }
  | { notSeated: true }
  | { noList: string }
  | { unresolved: { deckId: string; deckName: string; cards: string[] }[] }
  | { forbidden: string }
  | { deckInActiveMatch: string }
  | { serverDown: string };

function serverConfig(): { http: string; ws: string; secret: string } | null {
  const http = process.env.TABLE_SERVER_URL?.replace(/\/+$/, '');
  const secret = process.env.TABLE_SETUP_SECRET;
  if (!http || !secret) return null;
  return { http, ws: http.replace(/^http/, 'ws'), secret };
}

/** The address a phone opens for one table. */
export function tableSocketUrl(matchId: string): string | null {
  const cfg = serverConfig();
  return cfg ? `${cfg.ws}/t/${matchId}` : null;
}

export async function createTableGame(userId: string, input: CreateTableInput): Promise<CreateTableResult> {
  const cfg = serverConfig();
  if (!cfg) return { notConfigured: true };

  const seats = input.seats ?? [];
  if (seats.length < 2 || seats.length > 4) return { invalid: 'A table has 2 to 4 seats' };
  if (new Set(seats.map((s) => s.player_id)).size !== seats.length) return { invalid: 'A player can only sit once' };

  // Every seat needs an account: each player plays on their own phone (D5).
  const playerRows = await db
    .select({ id: players.id, name: players.name, accountUserId: players.accountUserId })
    .from(players)
    .where(and(inArray(players.id, seats.map((s) => s.player_id)), isNull(players.deletedAt)));
  const byId = new Map(playerRows.map((p) => [p.id, p]));
  const missing = seats.filter((s) => !byId.get(s.player_id)?.accountUserId);
  if (missing.length) return { needsAccount: missing.map((s) => byId.get(s.player_id)?.name ?? s.player_id) };
  if (!playerRows.some((p) => p.accountUserId === userId)) return { notSeated: true };

  // Every deck must have a full list ("Fix 2 cards first", plan §3.8).
  const tableDecks: (TableDeck & { unresolved: string[] })[] = [];
  const unresolved: { deckId: string; deckName: string; cards: string[] }[] = [];
  for (const s of seats) {
    const r = await getTableDeck(userId, s.deck_id);
    if ('notFound' in r || 'forbidden' in r) return { forbidden: s.deck_id };
    if ('noList' in r) {
      const [d] = await db.select({ name: decks.name }).from(decks).where(eq(decks.id, s.deck_id)).limit(1);
      return { noList: d?.name ?? s.deck_id };
    }
    if (r.data.unresolved.length) unresolved.push({ deckId: s.deck_id, deckName: r.data.name, cards: r.data.unresolved });
    tableDecks.push(r.data);
  }
  if (unresolved.length) return { unresolved };

  const created = await createMatch(userId, seats, input.group_id ?? null, 40, null, true, 'table');
  if ('invalidPlayerCount' in created) return { invalid: 'A table has 2 to 4 seats' };
  if ('duplicateDeck' in created) return { invalid: 'Each seat needs a different deck' };
  if ('forbidden' in created) return { forbidden: created.forbidden };
  if ('deckInActiveMatch' in created) return { deckInActiveMatch: created.deckInActiveMatch };
  const { match, participations: parts } = created.data;

  // Seats follow the order they were picked in.
  const seatRows = seats.map((s, seat) => {
    const part = parts.find((p) => p.playerId === s.player_id && p.deckId === s.deck_id)!;
    return { matchId: match.id, seat, participationId: part.id };
  });
  await db.insert(tableSeats).values(seatRows).onConflictDoNothing();

  try {
    const res = await fetch(`${cfg.http}/t/${match.id}/setup`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-table-secret': cfg.secret },
      body: JSON.stringify({
        seats: seats.map((s, seat) => {
          const { unresolved: _u, ...deck } = tableDecks[seat];
          return {
            name: byId.get(s.player_id)!.name,
            userId: byId.get(s.player_id)!.accountUserId,
            playerId: s.player_id,
            participationId: seatRows[seat].participationId,
            deck,
          };
        }),
      }),
    });
    if (!res.ok) throw new Error(`table server answered ${res.status}: ${await res.text()}`);
  } catch (e) {
    console.error('[createTableGame] setup failed', e);
    await db
      .update(matches)
      .set({ status: 'abandoned', endedAt: new Date() })
      .where(and(eq(matches.id, match.id), eq(matches.status, 'in_progress')));
    return { serverDown: (e as Error).message };
  }

  // "X started a table with you" to the other seated accounts (best effort, never fails creation).
  const creatorName = playerRows.find((p) => p.accountUserId === userId)?.name ?? '';
  await sendTableInvites({
    matchId: match.id,
    creatorUserId: userId,
    inviterName: creatorName,
    seatUserIds: seats.map((s) => byId.get(s.player_id)?.accountUserId),
  });

  return { data: { matchId: match.id, url: `${cfg.ws}/t/${match.id}` } };
}

/**
 * The match was closed in the app: the table server sends every phone home.
 * Best effort: if it fails, phones still at the table see it end the next
 * time they reconnect, or after 14 idle days.
 */
export async function endTableOnServer(matchId: string, reason: 'completed' | 'abandoned'): Promise<void> {
  const cfg = serverConfig();
  if (!cfg) return;
  try {
    const res = await fetch(`${cfg.http}/t/${matchId}/end`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-table-secret': cfg.secret },
      body: JSON.stringify({ reason }),
    });
    if (!res.ok) console.error(`[endTableOnServer] ${matchId}: ${res.status} ${await res.text()}`);
  } catch (e) {
    console.error(`[endTableOnServer] ${matchId}`, e);
  }
}

export type OpenTable = {
  matchId: string;
  createdAt: string;
  url: string | null;
  seats: { seat: number; name: string; deckName: string; isMe: boolean }[];
  /**
   * Whose turn it is, from the table's last turn or step event (null before anyone went first, or
   * when the log has none). `step` is the step's label ("Draw step"), null right after a turn began.
   * Added 2026-12-21: older app bundles ignore it.
   */
  turn: { seat: number; number: number; step: string | null } | null;
  /**
   * Every opening hand is kept: the game has begun, even if nobody's turn is known yet (`turn` null).
   * Added 2026-12-27 with `opening`; only `listOpenTables` fills them in.
   */
  started?: boolean;
  /** Before the game begins: the seats done with their opening hand, and the ones it waits for. null when that could not be read. */
  opening?: { kept: number[]; waiting: number[] } | null;
};

/** The table events that name the active seat (`public.event.seat`). */
const TURN_EVENT_TYPES = ['starting_player', 'begin_turn', 'next_turn', 'step'];

/** Per table game: the active seat, turn number and step, from its latest turn/step event. */
async function currentTurns(ids: string[]): Promise<Map<string, NonNullable<OpenTable['turn']>>> {
  const rows = await db
    .selectDistinctOn([tableEvents.matchId], {
      matchId: tableEvents.matchId,
      turn: tableEvents.turn,
      type: tableEvents.type,
      // Only the two facts used: a whole event can be 2 KB of card data.
      seat: sql<unknown>`${tableEvents.public}->'event'->'seat'`,
      text: sql<unknown>`${tableEvents.public}->'text'`,
    })
    .from(tableEvents)
    .where(and(inArray(tableEvents.matchId, ids), isNull(tableEvents.undoneAt), inArray(tableEvents.type, TURN_EVENT_TYPES)))
    .orderBy(tableEvents.matchId, desc(tableEvents.seq));
  const out = new Map<string, NonNullable<OpenTable['turn']>>();
  for (const r of rows) {
    if (typeof r.seat !== 'number') continue;
    out.set(r.matchId, {
      seat: r.seat,
      number: r.turn,
      step: r.type === 'step' && typeof r.text === 'string' ? r.text : null,
    });
  }
  return out;
}

export type OpeningRow = {
  matchId: string;
  type: string;
  /** The turn the table was in after the event: 0 until the last hand is kept. */
  turn: number;
  seat: unknown;
  /** Cards put on the bottom (moves only). */
  cards: number | null;
};

/**
 * Per table game without a turn yet: its mulligans, kept hands, cards put on the bottom and players
 * who left. The table server copies these to `table_events` within about 10 seconds. A few rows of a
 * few bytes per table, and only asked for tables nobody has taken a turn at.
 */
function openingRows(ids: string[]): Promise<OpeningRow[]> {
  const event = sql`${tableEvents.public}->'event'`;
  return db
    .select({
      matchId: tableEvents.matchId,
      type: tableEvents.type,
      turn: tableEvents.turn,
      seat: sql<unknown>`${event}->'seat'`,
      cards: sql<number | null>`case when ${tableEvents.type} = 'move' then jsonb_array_length(${event}->'iids') end`,
    })
    .from(tableEvents)
    .where(
      and(
        inArray(tableEvents.matchId, ids),
        isNull(tableEvents.undoneAt),
        or(
          inArray(tableEvents.type, ['mulligan', 'keep', 'player_lost']),
          and(eq(tableEvents.type, 'move'), sql`${event}->>'to' = 'library'`, sql`${event}->>'where' = 'bottom'`),
        ),
      ),
    );
}

/** Where the opening hands stand, by the same rule as the table itself (`keep` and `maybeStartPlaying` in game/core.ts). */
export function openingState(rows: OpeningRow[], seats: number[]): Pick<OpenTable, 'started' | 'opening'> {
  if (rows.some((r) => r.turn > 0)) return { started: true, opening: null };
  const of = (seat: number, type: string) => rows.filter((r) => r.seat === seat && r.type === type);
  const kept: number[] = [];
  const waiting: number[] = [];
  for (const seat of seats) {
    // Somebody who left is not waited for.
    if (of(seat, 'player_lost').length > 0) continue;
    // The first mulligan is free; each one after it puts a card on the bottom once the hand is kept.
    const owed = Math.max(0, of(seat, 'mulligan').length - 1);
    const bottomed = of(seat, 'move').reduce((n, r) => n + (r.cards ?? 0), 0);
    (of(seat, 'keep').length > 0 && bottomed >= owed ? kept : waiting).push(seat);
  }
  return { started: false, opening: { kept, waiting } };
}

/** Table games in progress where the user has a seat, the ones still at their opening hands included. */
export async function listOpenTables(userId: string): Promise<OpenTable[]> {
  const mine = await db
    .select({ matchId: participations.matchId })
    .from(participations)
    .innerJoin(players, eq(participations.playerId, players.id))
    .innerJoin(matches, eq(participations.matchId, matches.id))
    .where(and(eq(players.accountUserId, userId), eq(matches.mode, 'table'), eq(matches.status, 'in_progress')));
  const ids = [...new Set(mine.map((m) => m.matchId))];
  if (ids.length === 0) return [];
  const tables = [...(await tablesWithSeats(ids, userId)).values()];
  const noTurn = tables.filter((t) => !t.turn).map((t) => t.matchId);
  // Fail soft, like the turns: without this the table is listed as not started, with no names to wait for.
  const rows = noTurn.length
    ? await openingRows(noTurn).catch((e) => {
        console.error('[tables] openingRows failed', e);
        return null;
      })
    : [];
  return tables.map((t) => {
    if (t.turn) return { ...t, started: true, opening: null };
    if (!rows) return { ...t, started: false, opening: null };
    return { ...t, ...openingState(rows.filter((r) => r.matchId === t.matchId), t.seats.map((s) => s.seat)) };
  });
}

export type PodTable = OpenTable & {
  status: 'in_progress' | 'completed';
  endedAt: string | null;
  /** The viewer has a seat: they can open (resume) it. */
  mine: boolean;
};

const POD_TABLES_SHOWN = 30;

/**
 * A pod's table games, in progress and finished (abandoned ones are left out), newest first.
 * Only for pod members: the caller checks membership first (`getMembership`, as the pod's members
 * and decks routes do). A table game made without a pod has no `group_id` and is in no pod.
 * Still a Labs test: this does not put table games in stats or the match history.
 */
export async function listPodTables(groupId: string, userId: string): Promise<PodTable[]> {
  const rows = await db
    .select({ id: matches.id, status: matches.status, endedAt: matches.endedAt })
    .from(matches)
    .where(and(eq(matches.groupId, groupId), eq(matches.mode, 'table'), inArray(matches.status, ['in_progress', 'completed'])))
    .orderBy(desc(matches.createdAt))
    .limit(POD_TABLES_SHOWN);
  if (rows.length === 0) return [];
  const withSeats = await tablesWithSeats(rows.map((r) => r.id), userId);
  return rows
    .filter((r) => withSeats.has(r.id))
    .map((r) => {
      const t = withSeats.get(r.id)!;
      return {
        ...t,
        status: r.status as PodTable['status'],
        endedAt: r.endedAt ? r.endedAt.toISOString() : null,
        mine: t.seats.some((x) => x.isMe),
      };
    });
}

/** The seats of these table games (names, decks, which one is the viewer's), newest game first. */
async function tablesWithSeats(ids: string[], userId: string): Promise<Map<string, OpenTable>> {
  // Fail soft: a broken turn read must not take the list down.
  const turnsP = currentTurns(ids).catch((e) => {
    console.error('[tables] currentTurns failed', e);
    return new Map<string, NonNullable<OpenTable['turn']>>();
  });
  const rows = await db
    .select({
      matchId: matches.id,
      createdAt: matches.createdAt,
      seat: tableSeats.seat,
      name: players.name,
      accountUserId: players.accountUserId,
      deckName: decks.name,
    })
    .from(tableSeats)
    .innerJoin(matches, eq(tableSeats.matchId, matches.id))
    .innerJoin(participations, eq(tableSeats.participationId, participations.id))
    .innerJoin(players, eq(participations.playerId, players.id))
    .innerJoin(decks, eq(participations.deckId, decks.id))
    .where(inArray(tableSeats.matchId, ids))
    .orderBy(desc(matches.createdAt), tableSeats.seat);

  const turns = await turnsP;
  const out = new Map<string, OpenTable>();
  for (const r of rows) {
    const t = out.get(r.matchId) ?? {
      matchId: r.matchId,
      createdAt: r.createdAt.toISOString(),
      url: tableSocketUrl(r.matchId),
      seats: [],
      turn: turns.get(r.matchId) ?? null,
    };
    t.seats.push({ seat: r.seat, name: r.name, deckName: r.deckName, isMe: r.accountUserId === userId });
    out.set(r.matchId, t);
  }
  return out;
}

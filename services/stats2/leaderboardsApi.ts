/**
 * Leaderboards — what GET /api/stats/leaderboards calls.
 *
 * ⚠️ Server-only. Read-only: loads the completed matches of the scope (the
 *    same rule as every other stats screen), their full event log, and runs
 *    the pure calculations in leaderboards.ts.
 */
import { and, eq, inArray } from 'drizzle-orm';

import { matchEvents } from '@/db/schema';
import { db } from '@/services/db';
import { isMissingKillerSchemaError } from '@/services/deathKillers';

import { BOARDS, buildLeaderboards, type BoardDef, type Boards, type LeaderEvent, type LeaderMatch } from './leaderboards';
import { loadStatsMatches, type StatsScope } from './load';
import type { Color } from './types';

export interface LeaderboardsPayload {
  boards: BoardDef[];
  decks: Boards;
  players: Boards;
  entities: {
    decks: Record<string, { name: string; owner: string | null; art: string | null; colors: Color[] }>;
    players: Record<string, { name: string }>;
  };
  coverage: ReturnType<typeof buildLeaderboards>['coverage'];
}

const CHUNK = 200;

async function loadEvents(matchIds: string[]): Promise<Map<string, LeaderEvent[]>> {
  const out = new Map<string, LeaderEvent[]>();
  for (let i = 0; i < matchIds.length; i += CHUNK) {
    const ids = matchIds.slice(i, i + CHUNK);
    const base = {
      id: matchEvents.id,
      matchId: matchEvents.matchId,
      participationId: matchEvents.participationId,
      eventType: matchEvents.eventType,
      delta: matchEvents.delta,
      createdAt: matchEvents.createdAt,
      commanderIdSource: matchEvents.commanderIdSource,
      turnDurationSeconds: matchEvents.turnDurationSeconds,
    };
    const where = and(inArray(matchEvents.matchId, ids), eq(matchEvents.isUndone, false));
    type Row = { [K in keyof typeof base]: any } & { killerParticipationId?: string | null; deathCause?: 'opponent' | 'self' | null };
    let rows: Row[];
    try {
      rows = await db
        .select({ ...base, killerParticipationId: matchEvents.killerParticipationId, deathCause: matchEvents.deathCause })
        .from(matchEvents)
        .where(where);
    } catch (e) {
      // A database without the "Killed by" columns: same events, no marked killers.
      if (!isMissingKillerSchemaError(e)) throw e;
      rows = await db.select(base).from(matchEvents).where(where);
    }
    for (const r of rows) {
      const list = out.get(r.matchId) ?? [];
      list.push({
        id: r.id,
        participationId: r.participationId,
        type: r.eventType,
        delta: r.delta,
        at: r.createdAt,
        commanderIdSource: r.commanderIdSource ?? null,
        killerParticipationId: r.killerParticipationId ?? null,
        deathCause: r.deathCause ?? null,
        turnDurationSeconds: r.turnDurationSeconds ?? null,
      });
      out.set(r.matchId, list);
    }
  }
  return out;
}

export async function getLeaderboards(userId: string, groupId?: string | null): Promise<LeaderboardsPayload> {
  const scope: StatsScope = groupId ? { kind: 'group', groupId } : { kind: 'personal', userId };
  const loaded = await loadStatsMatches(scope, { events: false });
  const events = await loadEvents(loaded.matches.map((m) => m.id));
  const matches: LeaderMatch[] = loaded.matches.map((m) => ({ ...m, events: events.get(m.id) ?? [] }));
  const result = buildLeaderboards(matches);

  // Deleted decks and players drop out of every board.
  const keep = (boards: Boards, alive: (id: string) => boolean): Boards => {
    const out = {} as Boards;
    for (const def of BOARDS) out[def.id] = boards[def.id].filter((r) => alive(r.id));
    return out;
  };
  const deckAlive = (id: string) => !!loaded.decks.get(id) && !loaded.decks.get(id)!.deleted;
  const playerAlive = (id: string) => !!loaded.players.get(id) && !loaded.players.get(id)!.deleted;

  // A deck's "owner" here: the player who played it most in this scope.
  const plays = new Map<string, Map<string, number>>();
  for (const m of loaded.matches) {
    for (const p of m.participations) {
      const byPlayer = plays.get(p.deckId) ?? new Map<string, number>();
      byPlayer.set(p.playerId, (byPlayer.get(p.playerId) ?? 0) + 1);
      plays.set(p.deckId, byPlayer);
    }
  }

  const deckEntities: LeaderboardsPayload['entities']['decks'] = {};
  for (const [id, d] of loaded.decks) {
    if (d.deleted) continue;
    const top = [...(plays.get(id) ?? [])].sort((a, b) => b[1] - a[1])[0];
    deckEntities[id] = {
      name: d.name,
      owner: top ? loaded.players.get(top[0])?.name ?? null : null,
      art: d.commanderIds.map((c) => loaded.commanders.get(c)?.artCrop).find((a): a is string => !!a) ?? null,
      colors: d.colors,
    };
  }
  const playerEntities: LeaderboardsPayload['entities']['players'] = {};
  for (const [id, p] of loaded.players) if (!p.deleted) playerEntities[id] = { name: p.name };

  return {
    boards: [...BOARDS],
    decks: keep(result.decks, deckAlive),
    players: keep(result.players, playerAlive),
    entities: { decks: deckEntities, players: playerEntities },
    coverage: result.coverage,
  };
}

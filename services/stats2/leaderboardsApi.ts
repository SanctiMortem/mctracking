/**
 * Leaderboards — what GET /api/stats/leaderboards calls.
 *
 * ⚠️ Server-only. Read-only: loads the completed matches of the scope (the
 *    same rule as every other stats screen), their full event log, and runs
 *    the pure calculations in leaderboards.ts.
 */
import { BOARDS, buildLeaderboards, type BoardDef, type Boards } from './leaderboards';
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

export async function getLeaderboards(userId: string, groupId?: string | null): Promise<LeaderboardsPayload> {
  const scope: StatsScope = groupId ? { kind: 'group', groupId } : { kind: 'personal', userId };
  const loaded = await loadStatsMatches(scope, { events: true, art: true });
  const result = buildLeaderboards(loaded.matches);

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

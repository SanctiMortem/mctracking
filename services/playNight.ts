/**
 * Play nights: finished matches grouped into the sessions they were played in,
 * and the score of a session. Pure functions, no database and no React.
 *
 * Used by the Night Card (app/match/night.tsx) and by the history list.
 */

/** Two games of the same pod belong together when the break between them is shorter than this. */
export const NIGHT_GAP_MS = 6 * 60 * 60 * 1000;

/** A game recorded as longer than this was left open and closed later; its end is not trusted beyond it. */
const LONGEST_GAME_MS = 12 * 60 * 60 * 1000;

export type NightMatch = {
  id: string;
  groupId?: string | null;
  createdAt: string | Date;
  endedAt?: string | Date | null;
};

export type PlayNight<M> = {
  /** Stable for a night while games are added to it: the pod and the night's first game. */
  key: string;
  groupId: string | null;
  /** ISO time the first game started. */
  startedAt: string;
  /** Newest first. */
  matches: M[];
};

const startMs = (m: NightMatch) => new Date(m.createdAt).getTime();

function endMs(m: NightMatch): number {
  const start = startMs(m);
  if (!m.endedAt) return start;
  return Math.min(Math.max(new Date(m.endedAt).getTime(), start), start + LONGEST_GAME_MS);
}

/** Newest night first, newest match first inside each. Matches without a pod form their own nights. */
export function groupIntoNights<M extends NightMatch>(matches: readonly M[]): PlayNight<M>[] {
  const oldestFirst = [...matches].sort((a, b) => startMs(a) - startMs(b));
  const nights: { groupId: string | null; end: number; matches: M[] }[] = [];
  const open = new Map<string | null, (typeof nights)[number]>();

  for (const m of oldestFirst) {
    const groupId = m.groupId ?? null;
    let night = open.get(groupId);
    if (!night || startMs(m) - night.end >= NIGHT_GAP_MS) {
      night = { groupId, end: endMs(m), matches: [] };
      nights.push(night);
      open.set(groupId, night);
    }
    night.matches.push(m);
    night.end = Math.max(night.end, endMs(m));
  }

  return nights
    .sort((a, b) => startMs(b.matches[b.matches.length - 1]) - startMs(a.matches[a.matches.length - 1]))
    .map(({ groupId, matches: played }) => ({
      key: `${groupId ?? 'personal'}:${played[0].id}`,
      groupId,
      startedAt: new Date(played[0].createdAt).toISOString(),
      matches: [...played].reverse(),
    }));
}

/** What nightScore reads of a match: `MatchSummary` and `MatchSummary['match'] & { participations }` both fit. */
export type ScoredMatch = {
  participations: readonly {
    playerId: string;
    result: 'win' | 'lose' | 'draw' | null;
    player: { name: string };
  }[];
};

export type NightScoreRow = { playerId: string; name: string; wins: number };

/** Everybody who played, most wins first, then by name. */
export function nightScore(matches: readonly ScoredMatch[]): NightScoreRow[] {
  const rows = new Map<string, NightScoreRow>();
  for (const m of matches) {
    for (const p of m.participations) {
      const row = rows.get(p.playerId) ?? { playerId: p.playerId, name: p.player.name, wins: 0 };
      if (p.result === 'win') row.wins += 1;
      rows.set(p.playerId, row);
    }
  }
  return [...rows.values()].sort((a, b) => b.wins - a.wins || a.name.localeCompare(b.name));
}

/** The one player with the most wins; null on a tie or when nobody won. */
export function nightWinner(score: readonly NightScoreRow[]): NightScoreRow | null {
  const [first, second] = score;
  if (!first || first.wins === 0) return null;
  return second && second.wins === first.wins ? null : first;
}

// ─── The biggest hit ─────────────────────────────────────────────────────────

type HitCommander = { id: string; name: string };

export type HitMatch = {
  participations: readonly {
    id: string;
    player: { name: string };
    commander: HitCommander;
    commander2: HitCommander | null;
  }[];
  events: readonly {
    participationId: string;
    eventType: string;
    delta: number;
    commanderIdSource: string | null;
    isUndone: boolean;
  }[];
};

export type BiggestHit = {
  amount: number;
  /** Who took it. */
  target: string;
  /** The commander that dealt it; null when only a loss of life was recorded. */
  source: string | null;
};

/** The largest single loss of life or commander damage. On equal amounts, one with a known source wins. */
export function biggestHit(matches: readonly HitMatch[]): BiggestHit | null {
  let best: BiggestHit | null = null;
  for (const m of matches) {
    for (const e of m.events) {
      if (e.isUndone) continue;
      const amount =
        e.eventType === 'life_change' ? -e.delta : e.eventType === 'commander_damage' ? e.delta : 0;
      if (amount <= 0 || (best && amount < best.amount)) continue;

      const source = e.eventType === 'commander_damage' ? commanderName(m, e.commanderIdSource) : null;
      if (best && amount === best.amount && (best.source || !source)) continue;

      const target = m.participations.find((p) => p.id === e.participationId)?.player.name;
      if (target) best = { amount, target, source };
    }
  }
  return best;
}

/** "Atraxa, Praetors' Voice" → "Atraxa". */
function commanderName(m: HitMatch, id: string | null): string | null {
  if (!id) return null;
  for (const p of m.participations) {
    const c = p.commander.id === id ? p.commander : p.commander2?.id === id ? p.commander2 : null;
    if (c) return c.name.split(' // ')[0].split(',')[0];
  }
  return null;
}

// ─── Finishing a match ───────────────────────────────────────────────────────

/** The only player without a death that still counts; null when nobody died or more than one is alive. */
export function lastPlayerStanding(
  participationIds: readonly string[],
  events: readonly { participationId: string; eventType: string; isUndone: boolean }[],
): string | null {
  const dead = new Set(
    events.filter((e) => e.eventType === 'player_died' && !e.isUndone).map((e) => e.participationId),
  );
  const alive = participationIds.filter((id) => !dead.has(id));
  return participationIds.length > 1 && alive.length === 1 ? alive[0] : null;
}

// ─── Words ───────────────────────────────────────────────────────────────────

/** "4 h 11", "52 min". */
export function tableTime(seconds: number): string {
  const mins = Math.max(0, Math.round(seconds / 60));
  if (mins < 60) return `${mins} min`;
  return `${Math.floor(mins / 60)} h ${String(mins % 60).padStart(2, '0')}`;
}

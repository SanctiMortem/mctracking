/**
 * Leaderboards — "who is the fastest / most aggressive / hits the hardest" rankings.
 *
 * Pure: takes the loaded matches plus their full event log and returns one
 * ranked board per metric, for decks and for players. No database here
 * (the loader lives in services/stats2/api.ts → getLeaderboards).
 *
 * What the data can and cannot say (read this before adding a board):
 *
 * - A life_change or poison_change row only says who LOST life, never who
 *   dealt it. We credit it to the ACTIVE player: the player whose turn it was.
 *   A turn_passed event marks the START of its owner's turn (the tracker writes
 *   one for the very first turn too, with no duration), so the active player at
 *   time t is the owner of the last turn_passed at or before t. Before the first
 *   one nobody is active. A hit on your own turn is not credited.
 *   This counts combat and most burn correctly; damage dealt on someone
 *   else's turn (instants, triggers) goes to whoever's turn it was.
 * - commander_damage rows carry the source commander, so commander boards are
 *   exact (the attacker is the seat whose deck has that commander).
 * - "Most kills" counts ONLY kills marked with "Killed by" (exact).
 *   "Estimated kills" (and kills per game, most aggressive) credit every death:
 *   a kill goes, in order, to: the killer marked with "Killed by"; the seat
 *   whose commander dealt the victim 21+; the active player when the death was
 *   recorded. A self-inflicted death ("self") is nobody's kill. Losers still
 *   alive when the match ended are counted as killed by the winner on the
 *   winner's last turn.
 * - "Turn N" is the active player's own turn count (their Nth turn = round N):
 *   the number of their turn_passed events so far. A win on turn N = the
 *   winner's Nth turn_passed. Same count as the home screen's "Avg win turn".
 *   Only matches with turn timers and at least one recorded pass are used.
 * - The duration on a turn_passed belongs to the OUTGOING player: the owner of
 *   the previous turn_passed in that match.
 */
import { matchOutcome, type EventKind, type MatchInput } from './types';

export interface LeaderEvent {
  id: string;
  participationId: string;
  type: EventKind;
  delta: number;
  at: Date;
  commanderIdSource: string | null;
  killerParticipationId: string | null;
  deathCause: 'opponent' | 'self' | null;
  turnDurationSeconds: number | null;
}

export type LeaderMatch = Omit<MatchInput, 'events'> & { events: LeaderEvent[] };

export type BoardId =
  | 'most_wins'
  | 'win_rate'
  | 'fastest_win'
  | 'earliest_kill'
  | 'most_kills'
  | 'estimated_kills'
  | 'kills_per_game'
  | 'biggest_hit'
  | 'damage_per_game'
  | 'biggest_commander_hit'
  | 'commander_damage'
  | 'poison_given'
  | 'life_gained'
  | 'first_to_die'
  | 'longest_turns'
  | 'quickest_turns'
  | 'most_played';

/** How the client formats `value`. */
export type BoardUnit = 'count' | 'pct' | 'turn' | 'damage' | 'seconds' | 'per_game';

export interface BoardDef {
  id: BoardId;
  unit: BoardUnit;
  /** true = lower is better (fastest win, earliest kill, quickest turns). */
  ascending: boolean;
  /** Minimum `sample` for a row to be ranked; rows below it are left out. */
  minSample: number;
}

export const BOARDS: readonly BoardDef[] = [
  { id: 'most_wins', unit: 'count', ascending: false, minSample: 1 },
  { id: 'win_rate', unit: 'pct', ascending: false, minSample: 5 },
  { id: 'fastest_win', unit: 'turn', ascending: true, minSample: 2 },
  { id: 'earliest_kill', unit: 'turn', ascending: true, minSample: 2 },
  { id: 'most_kills', unit: 'count', ascending: false, minSample: 1 },
  { id: 'estimated_kills', unit: 'count', ascending: false, minSample: 1 },
  { id: 'kills_per_game', unit: 'per_game', ascending: false, minSample: 5 },
  { id: 'biggest_hit', unit: 'damage', ascending: false, minSample: 1 },
  { id: 'damage_per_game', unit: 'per_game', ascending: false, minSample: 3 },
  { id: 'biggest_commander_hit', unit: 'damage', ascending: false, minSample: 1 },
  { id: 'commander_damage', unit: 'damage', ascending: false, minSample: 1 },
  { id: 'poison_given', unit: 'count', ascending: false, minSample: 1 },
  { id: 'life_gained', unit: 'per_game', ascending: false, minSample: 3 },
  { id: 'first_to_die', unit: 'count', ascending: false, minSample: 1 },
  { id: 'longest_turns', unit: 'seconds', ascending: false, minSample: 10 },
  { id: 'quickest_turns', unit: 'seconds', ascending: true, minSample: 10 },
  { id: 'most_played', unit: 'count', ascending: false, minSample: 1 },
];

export interface BoardRow {
  id: string;
  value: number;
  /** What the value was computed from: games, wins, kills or turns (board-dependent). */
  sample: number;
  /** estimated_kills only: how many of `value` were marked with "Killed by". */
  marked?: number;
}

export type Boards = Record<BoardId, BoardRow[]>;

export interface LeaderboardsResult {
  decks: Boards;
  players: Boards;
  coverage: {
    /** Completed matches in scope. */
    matches: number;
    /** Matches with a recorded event log (life, deaths). */
    with_events: number;
    /** Matches with recorded turns. */
    with_turns: number;
    /** Kills credited, and how many of those came from "Killed by". */
    kills: number;
    kills_marked: number;
  };
}

// ─── Per-entity accumulator ──────────────────────────────────────────────────

interface Acc {
  games: number;
  wins: number;
  eventGames: number;
  winTurns: number[];
  firstKillTurns: number[];
  kills: number;
  markedKills: number;
  biggestHit: number;
  damageDealt: number;
  biggestCmdHit: number;
  cmdDamage: number;
  poisonGiven: number;
  lifeGained: number;
  firstDeaths: number;
  turnSeconds: number;
  timedTurns: number;
}

function newAcc(): Acc {
  return {
    games: 0, wins: 0, eventGames: 0, winTurns: [], firstKillTurns: [], kills: 0, markedKills: 0, biggestHit: 0,
    damageDealt: 0, biggestCmdHit: 0, cmdDamage: 0, poisonGiven: 0, lifeGained: 0, firstDeaths: 0,
    turnSeconds: 0, timedTurns: 0,
  };
}

const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const round1 = (n: number) => Math.round(n * 10) / 10;

// ─── One match ───────────────────────────────────────────────────────────────

export interface MatchFacts {
  /** participationId → per-seat facts for this match. */
  seats: Map<string, Partial<Acc> & { winTurn?: number; firstKillTurn?: number; diedFirst?: boolean }>;
  hasEvents: boolean;
  hasTurns: boolean;
  kills: number;
  killsMarked: number;
}

/** Everything one match contributes, per seat. Exported for tests. */
export function matchFacts(m: LeaderMatch): MatchFacts {
  const events = [...m.events].sort((a, b) => a.at.getTime() - b.at.getTime() || a.id.localeCompare(b.id));
  const seatIds = new Set(m.participations.map((p) => p.id));
  const outcome = matchOutcome(m as MatchInput);
  const winnerId = outcome.kind === 'win' ? outcome.winnerId : null;

  const seats: MatchFacts['seats'] = new Map(m.participations.map((p) => [p.id, {}]));
  const seat = (id: string) => seats.get(id)!;
  const add = (id: string, key: keyof Acc, n: number) => {
    const s = seat(id) as Record<string, number>;
    s[key] = (s[key] ?? 0) + n;
  };
  const max = (id: string, key: keyof Acc, n: number) => {
    const s = seat(id) as Record<string, number>;
    s[key] = Math.max(s[key] ?? 0, n);
  };

  const passes = events.filter((e) => e.type === 'turn_passed' && seatIds.has(e.participationId));
  const hasTurns = passes.length > 0;
  const hasEvents = events.length > 0;

  // Owner of the last pass at or before t → the active player.
  const activeAt = (t: number): string | null => {
    let active: string | null = null;
    for (const p of passes) {
      if (p.at.getTime() > t) break;
      active = p.participationId;
    }
    return active;
  };
  // The seat's own turn count at time t (their Nth turn), at least 1.
  const turnOf = (seatId: string, t: number): number =>
    Math.max(1, passes.filter((p) => p.participationId === seatId && p.at.getTime() <= t).length);

  // Commander id → attacker seat (the seat whose deck has that commander).
  const cmdOwner = new Map<string, string>();
  for (const p of m.participations) for (const c of p.commanderIds) if (!cmdOwner.has(c)) cmdOwner.set(c, p.id);

  const cmdTaken = new Map<string, Map<string, number>>(); // victim → attacker → total
  const dead = new Set<string>();
  let kills = 0;
  let killsMarked = 0;

  const creditKill = (killer: string, t: number, marked: boolean) => {
    add(killer, 'kills', 1);
    if (marked) add(killer, 'markedKills', 1);
    kills += 1;
    if (marked) killsMarked += 1;
    if (hasTurns) {
      const turn = turnOf(killer, t);
      const s = seat(killer);
      if (s.firstKillTurn === undefined || turn < s.firstKillTurn) s.firstKillTurn = turn;
    }
  };

  let lastPassOwner: string | null = null;
  for (const e of events) {
    if (!seatIds.has(e.participationId)) continue;
    const t = e.at.getTime();
    if (e.type === 'turn_passed') {
      // The duration is the turn that just ENDED: the previous pass's owner.
      if (lastPassOwner && typeof e.turnDurationSeconds === 'number' && e.turnDurationSeconds > 0) {
        add(lastPassOwner, 'turnSeconds', e.turnDurationSeconds);
        add(lastPassOwner, 'timedTurns', 1);
      }
      lastPassOwner = e.participationId;
      continue;
    }
    if (e.type === 'commander_damage') {
      const attacker = e.commanderIdSource ? cmdOwner.get(e.commanderIdSource) : undefined;
      if (!attacker || attacker === e.participationId || e.delta <= 0) continue;
      add(attacker, 'cmdDamage', e.delta);
      max(attacker, 'biggestCmdHit', e.delta);
      const taken = cmdTaken.get(e.participationId) ?? new Map<string, number>();
      taken.set(attacker, (taken.get(attacker) ?? 0) + e.delta);
      cmdTaken.set(e.participationId, taken);
      continue;
    }
    if (e.type === 'life_change') {
      if (e.delta > 0) {
        add(e.participationId, 'lifeGained', e.delta);
        continue;
      }
      if (!hasTurns) continue;
      const active = activeAt(t);
      if (!active || active === e.participationId) continue;
      add(active, 'damageDealt', -e.delta);
      max(active, 'biggestHit', -e.delta);
      continue;
    }
    if (e.type === 'poison_change') {
      if (e.delta <= 0 || !hasTurns) continue;
      const active = activeAt(t);
      if (active && active !== e.participationId) add(active, 'poisonGiven', e.delta);
      continue;
    }
    if (e.type === 'player_died') {
      if (dead.has(e.participationId)) continue;
      if (dead.size === 0) seat(e.participationId).diedFirst = true;
      dead.add(e.participationId);
      if (e.deathCause === 'self') continue;
      const marked = e.killerParticipationId && seatIds.has(e.killerParticipationId) ? e.killerParticipationId : null;
      if (marked && marked !== e.participationId) {
        creditKill(marked, t, true);
        continue;
      }
      let lethal: string | null = null;
      for (const [attacker, total] of cmdTaken.get(e.participationId) ?? []) if (total >= 21) lethal = attacker;
      const killer = lethal ?? (hasTurns ? activeAt(t) : null);
      if (killer && killer !== e.participationId) creditKill(killer, t, false);
    }
  }

  // Losers still alive at the end: the winner finished them on their last turn.
  if (winnerId && hasEvents) {
    const end = (m.endedAt ?? events[events.length - 1]?.at ?? m.createdAt).getTime() + 1;
    for (const p of m.participations) {
      if (p.id === winnerId || dead.has(p.id)) continue;
      creditKill(winnerId, end, false);
    }
  }
  // A winner with no recorded turn of their own has no win turn (the home
  // screen's "Avg win turn" skips these wins too).
  const winnerPasses = winnerId ? passes.filter((p) => p.participationId === winnerId).length : 0;
  if (winnerId && winnerPasses > 0) seat(winnerId).winTurn = winnerPasses;

  return { seats, hasEvents, hasTurns, kills, killsMarked };
}

// ─── All matches → boards ────────────────────────────────────────────────────

function boardsFrom(accs: Map<string, Acc>): Boards {
  const pick: Record<BoardId, (a: Acc) => { value: number; sample: number; marked?: number } | null> = {
    most_wins: (a) => (a.wins > 0 ? { value: a.wins, sample: a.games } : null),
    win_rate: (a) => ({ value: round1((a.wins / a.games) * 100), sample: a.games }),
    fastest_win: (a) => (a.winTurns.length ? { value: round1(avg(a.winTurns)), sample: a.winTurns.length } : null),
    earliest_kill: (a) =>
      a.firstKillTurns.length ? { value: round1(avg(a.firstKillTurns)), sample: a.firstKillTurns.length } : null,
    most_kills: (a) => (a.markedKills > 0 ? { value: a.markedKills, sample: a.eventGames } : null),
    estimated_kills: (a) => (a.kills > 0 ? { value: a.kills, sample: a.eventGames, marked: a.markedKills } : null),
    kills_per_game: (a) => (a.eventGames ? { value: round1(a.kills / a.eventGames), sample: a.eventGames } : null),
    biggest_hit: (a) => (a.biggestHit > 0 ? { value: a.biggestHit, sample: a.eventGames } : null),
    damage_per_game: (a) =>
      a.eventGames && a.damageDealt > 0 ? { value: round1(a.damageDealt / a.eventGames), sample: a.eventGames } : null,
    biggest_commander_hit: (a) => (a.biggestCmdHit > 0 ? { value: a.biggestCmdHit, sample: a.eventGames } : null),
    commander_damage: (a) => (a.cmdDamage > 0 ? { value: a.cmdDamage, sample: a.eventGames } : null),
    poison_given: (a) => (a.poisonGiven > 0 ? { value: a.poisonGiven, sample: a.eventGames } : null),
    life_gained: (a) =>
      a.eventGames && a.lifeGained > 0 ? { value: round1(a.lifeGained / a.eventGames), sample: a.eventGames } : null,
    first_to_die: (a) => (a.firstDeaths > 0 ? { value: a.firstDeaths, sample: a.eventGames } : null),
    longest_turns: (a) => (a.timedTurns ? { value: Math.round(a.turnSeconds / a.timedTurns), sample: a.timedTurns } : null),
    quickest_turns: (a) => (a.timedTurns ? { value: Math.round(a.turnSeconds / a.timedTurns), sample: a.timedTurns } : null),
    most_played: (a) => ({ value: a.games, sample: a.games }),
  };

  const out = {} as Boards;
  for (const def of BOARDS) {
    const rows: BoardRow[] = [];
    for (const [id, a] of accs) {
      if (a.games === 0) continue;
      const r = pick[def.id](a);
      if (r && r.sample >= def.minSample) rows.push({ id, ...r });
    }
    rows.sort(
      (x, y) => (def.ascending ? x.value - y.value : y.value - x.value) || y.sample - x.sample || x.id.localeCompare(y.id),
    );
    out[def.id] = rows;
  }
  return out;
}

export function buildLeaderboards(matches: LeaderMatch[]): LeaderboardsResult {
  const decks = new Map<string, Acc>();
  const players = new Map<string, Acc>();
  const coverage = { matches: 0, with_events: 0, with_turns: 0, kills: 0, kills_marked: 0 };

  for (const m of matches) {
    coverage.matches += 1;
    const f = matchFacts(m);
    if (f.hasEvents) coverage.with_events += 1;
    if (f.hasTurns) coverage.with_turns += 1;
    coverage.kills += f.kills;
    coverage.kills_marked += f.killsMarked;
    const outcome = matchOutcome(m as MatchInput);

    for (const p of m.participations) {
      const s = f.seats.get(p.id) ?? {};
      for (const [map, key] of [[decks, p.deckId], [players, p.playerId]] as const) {
        const a = map.get(key) ?? newAcc();
        a.games += 1;
        if (outcome.kind === 'win' && outcome.winnerId === p.id) a.wins += 1;
        if (f.hasEvents) a.eventGames += 1;
        if (s.winTurn !== undefined) a.winTurns.push(s.winTurn);
        if (s.firstKillTurn !== undefined) a.firstKillTurns.push(s.firstKillTurn);
        a.kills += s.kills ?? 0;
        a.markedKills += s.markedKills ?? 0;
        a.biggestHit = Math.max(a.biggestHit, s.biggestHit ?? 0);
        a.damageDealt += s.damageDealt ?? 0;
        a.biggestCmdHit = Math.max(a.biggestCmdHit, s.biggestCmdHit ?? 0);
        a.cmdDamage += s.cmdDamage ?? 0;
        a.poisonGiven += s.poisonGiven ?? 0;
        a.lifeGained += s.lifeGained ?? 0;
        if (s.diedFirst) a.firstDeaths += 1;
        a.turnSeconds += s.turnSeconds ?? 0;
        a.timedTurns += s.timedTurns ?? 0;
        map.set(key, a);
      }
    }
  }

  return { decks: boardsFrom(decks), players: boardsFrom(players), coverage };
}

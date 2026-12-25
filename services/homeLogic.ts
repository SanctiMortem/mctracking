/**
 * What Home shows first (docs/APP_IMPROVEMENTS.md, idea 1). Pure, no React.
 */
import { NIGHT_GAP_MS } from '@/services/playNight';
import type { OpenTable } from '@/services/tables';

const HOUR = 60 * 60 * 1000;
/** A match left open longer than this no longer takes the top card; it stays listed below it. */
const FORGOTTEN_AFTER_MS = 24 * HOUR;
/** "Play again" is offered for the last game of the past two weeks. */
const PLAY_AGAIN_MS = 14 * 24 * HOUR;

type When = string | Date;
const ms = (d: When) => new Date(d).getTime();

export type RunningMatch = {
  id: string;
  group_id: string | null;
  started_at: string;
  /** Host's account player name; null when they have none. */
  host_name: string | null;
};

/**
 * The running match for the top card, and every other one. The selected pod's come first, then the
 * newest; one left open for more than a day never takes the card.
 */
export function splitRunning(
  running: RunningMatch[],
  context: 'personal' | string,
  now: number,
): { main: RunningMatch | null; others: RunningMatch[] } {
  const inContext = (m: RunningMatch) => (context === 'personal' ? m.group_id === null : m.group_id === context);
  const sorted = [...running].sort(
    (a, b) => Number(inContext(b)) - Number(inContext(a)) || ms(b.started_at) - ms(a.started_at),
  );
  const main = sorted.find((m) => now - ms(m.started_at) < FORGOTTEN_AFTER_MS) ?? null;
  return { main, others: sorted.filter((m) => m !== main) };
}

/** The last finished game, if it is recent enough to offer again. `summaries` is newest first. */
export function playAgainMatch<S extends { match: { status: string; createdAt: When; endedAt: When | null } }>(
  summaries: S[],
  now: number,
): S | null {
  const last = summaries.find((s) => s.match.status === 'completed');
  return last && now - ms(last.match.endedAt ?? last.match.createdAt) < PLAY_AGAIN_MS ? last : null;
}

/**
 * The play session still going on: its last game ended less than 6 hours ago, or a running match of
 * the same pod started less than 6 hours after it. `nights` is newest first.
 */
export function currentNight<
  N extends { groupId: string | null; matches: { createdAt: When; endedAt?: When | null }[] },
>(nights: N[], running: RunningMatch[], now: number): N | null {
  return (
    nights.find((night) => {
      const end = Math.max(...night.matches.map((m) => ms(m.endedAt ?? m.createdAt)));
      if (now - end < NIGHT_GAP_MS) return true;
      return running.some(
        (r) =>
          r.group_id === night.groupId &&
          now - ms(r.started_at) < FORGOTTEN_AFTER_MS &&
          ms(r.started_at) >= end &&
          ms(r.started_at) - end < NIGHT_GAP_MS,
      );
    }) ?? null
  );
}

/** Turn number of a match: the most turns anyone has taken. null when turns are not tracked. */
export function turnNumber(turnCounts: Record<string, number>): number | null {
  const max = Math.max(0, ...Object.values(turnCounts));
  return max > 0 ? max : null;
}

export type TableTurn = { table: OpenTable; name: string; mine: boolean; turn: number };

/** Open table games where it is somebody's turn, yours first. */
export function tableTurns(tables: OpenTable[]): TableTurn[] {
  return tables
    .flatMap((table) => {
      const active = table.turn && table.seats.find((s) => s.seat === table.turn!.seat);
      return active ? [{ table, name: active.name, mine: active.isMe, turn: table.turn!.number }] : [];
    })
    .sort((a, b) => Number(b.mine) - Number(a.mine));
}

/** Elapsed time as an i18n key under `home.` and its values. */
export function elapsed(since: When, now: number): { key: 'minutes' | 'hours' | 'days'; n: number; m: number } {
  const minutes = Math.max(0, Math.floor((now - ms(since)) / 60000)) || 0;
  if (minutes < 60) return { key: 'minutes', n: minutes, m: 0 };
  if (minutes < 24 * 60) return { key: 'hours', n: Math.floor(minutes / 60), m: minutes % 60 };
  return { key: 'days', n: Math.floor(minutes / (24 * 60)), m: 0 };
}

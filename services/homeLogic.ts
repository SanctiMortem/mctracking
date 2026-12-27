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

export type TableOpening = {
  table: OpenTable;
  /** It waits for the viewer. */
  mine: boolean;
  /** Who has not kept a hand yet; empty when that is not known. */
  waiting: string[];
  kept: number;
  of: number;
};
export type TablePlaying = {
  table: OpenTable;
  mine: boolean;
  /** null: the game has begun but nobody's turn is known yet. */
  turn: { name: string; number: number; step: string | null } | null;
};

/** Open table games: the ones still at their opening hands, and the ones being played. What waits for you comes first. */
export function splitTables(tables: OpenTable[]): { shuffling: TableOpening[]; playing: TablePlaying[] } {
  const shuffling: TableOpening[] = [];
  const playing: TablePlaying[] = [];
  for (const table of tables) {
    if (table.turn || table.started) {
      const active = table.turn && table.seats.find((s) => s.seat === table.turn!.seat);
      playing.push({
        table,
        mine: !!active?.isMe,
        turn: active ? { name: active.name, number: table.turn!.number, step: table.turn!.step } : null,
      });
    } else {
      const { kept = [], waiting = [] } = table.opening ?? {};
      const late = table.seats.filter((s) => waiting.includes(s.seat));
      shuffling.push({
        table,
        mine: late.some((s) => s.isMe),
        waiting: late.map((s) => s.name),
        kept: kept.length,
        of: kept.length + waiting.length,
      });
    }
  }
  const mineFirst = (a: { mine: boolean }, b: { mine: boolean }) => Number(b.mine) - Number(a.mine);
  return { shuffling: shuffling.sort(mineFirst), playing: playing.sort(mineFirst) };
}

/** What a table that has not begun waits for, and how many hands are kept. `say` gives the words of `table.openList`. */
export function openingWords(
  o: TableOpening,
  say: (key: string, vars?: Record<string, string | number>) => string,
): { line: string; count: string | null } {
  if (o.waiting.length === 0) return { line: say('notStarted'), count: null };
  const count = say('kept', { n: o.kept, of: o.of });
  if (o.mine) return { line: say('keepYours'), count };
  const last = o.waiting[o.waiting.length - 1];
  const rest = o.waiting.slice(0, -1).join(', ');
  // Spanish "y" becomes "e" before an i sound (Ana e Inés).
  const and = /^h?[ií](?![aeou])/i.test(last) ? 'andBeforeI' : 'and';
  return { line: say('waiting', { names: rest ? say(and, { a: rest, b: last }) : last }), count };
}

/** Elapsed time as an i18n key under `home.` and its values. */
export function elapsed(since: When, now: number): { key: 'minutes' | 'hours' | 'days'; n: number; m: number } {
  const minutes = Math.max(0, Math.floor((now - ms(since)) / 60000)) || 0;
  if (minutes < 60) return { key: 'minutes', n: minutes, m: 0 };
  if (minutes < 24 * 60) return { key: 'hours', n: Math.floor(minutes / 60), m: minutes % 60 };
  return { key: 'days', n: Math.floor(minutes / (24 * 60)), m: 0 };
}

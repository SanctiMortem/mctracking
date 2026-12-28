/**
 * "Always ask me" or "Skip what I can't do" (docs/ENGINE_SECRETS.md): each player's own setting.
 *
 * A question that nothing in a hand can answer is skipped by a player who chose so. The others can read that: not asked
 * means there was nothing. So the default is to ask, and "none" is then the only answer.
 */
import type { SeatId, TableState } from '@/game/types';

type Settings = {
  /** Seats that chose "Skip what I can't do". Nobody else: "Always ask me". */
  skipAsks?: number[];
  /** The same as it will be once the question asked now is over: its answers count the questions before it, so none may come or go meanwhile. */
  skipAsksNext?: number[];
};

/** What the seat chose, whether or not it counts yet. */
export const skipsAsks = (snap: Settings | undefined | null, seat: SeatId): boolean => !!(snap?.skipAsksNext ?? snap?.skipAsks)?.includes(seat);

/** The snapshot with what was chosen during a question, once none is asked. */
export function askSettingsNow<T extends Settings & { pending?: unknown }>(snap: T): T {
  if (!snap.skipAsksNext || snap.pending) return snap;
  const { skipAsksNext, skipAsks: _s, ...rest } = snap;
  void _s;
  return { ...rest, ...(skipAsksNext.length ? { skipAsks: skipAsksNext } : {}) } as T;
}

/** The snapshot after `seat` chose. */
export function withSkipAsks<T extends Settings & { pending?: unknown }>(snap: T, seat: SeatId, skip: boolean): T {
  const list = [...(snap.skipAsksNext ?? snap.skipAsks ?? []).filter((x) => x !== seat), ...(skip ? [seat] : [])].sort((a, b) => a - b);
  return askSettingsNow({ ...snap, skipAsksNext: list });
}

/**
 * With nothing to pick, is it asked all the same? `whose`: the one asked, and those whose hidden cards decide it. One player's
 * setting gives away nothing of another's hand: it is skipped only when all of them skip. Alone at a table there is nobody to tell.
 */
export function asksAnyway(table: TableState, whose: readonly SeatId[]): boolean {
  const now = table.rules && askSettingsNow(table.rules as Settings & { pending?: unknown });
  if (!now || table.players.filter((p) => !p.lost).length < 2) return false;
  return whose.some((s) => !!table.players[s] && !now.skipAsks?.includes(s));
}

/** All of them chose to skip it. */
export function skipped(table: TableState, whose: readonly SeatId[]): boolean {
  const now = table.rules && askSettingsNow(table.rules as Settings & { pending?: unknown });
  return !!now && whose.every((s) => !!now.skipAsks?.includes(s));
}

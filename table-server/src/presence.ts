/**
 * Who is at the table, per connection (review of 2026-12-22): a seat can have more than one phone open on it
 * (a phone and an iPad, a reconnect racing the old socket). The seat is away only when EVERY one of its
 * connections is closed or in the background; backgrounding one of two phones leaves it present.
 *
 * The time a seat went away is the server's (`Date.now()` in the Durable Object), never a phone's: the host's
 * "act for them" offer (rules/engine/actFor.ts) is checked against it, and every phone only displays it.
 * Pure, so jest can check it without a Durable Object.
 */

/** What the table knows about one socket (the Durable Object's attachment). */
export interface ConnectionPresence {
  authed: boolean;
  seat: number | null;
  /** The app is in the foreground (true until the phone says otherwise). */
  fg?: boolean;
}

/** Seats with at least one connection signed in and in the foreground. */
export function presentSeatsOf(conns: Iterable<ConnectionPresence>): Set<number> {
  const seats = new Set<number>();
  for (const c of conns) if (c.authed && c.seat !== null && c.fg !== false) seats.add(c.seat);
  return seats;
}

/**
 * The seat's "away since" after a change: none while one of its connections is present; otherwise the earlier
 * time it was already away from, or now (it just left).
 */
export function awayAfter(prev: number | undefined, present: boolean, now: number): number | undefined {
  if (present) return undefined;
  return prev ?? now;
}

/** What every phone gets about who is away: seats, since when (server ms), the server's clock now and the wait. */
export interface AwayInfo {
  away: number[];
  awaySince: Record<string, number>;
  now: number;
  waitMs: number;
}

export function awayInfo(pushAway: Record<string, number>, now: number, waitMs: number): AwayInfo {
  const away = Object.keys(pushAway).map(Number).filter((s) => Number.isInteger(s)).sort((a, b) => a - b);
  return { away, awaySince: Object.fromEntries(away.map((s) => [String(s), pushAway[s]])), now, waitMs };
}

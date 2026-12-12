/**
 * How long a table keeps its data on Cloudflare (G15 / R-T1, R-PUSH3 in
 * docs/planning/M2/PRIVACY_REQUIREMENTS.md). Pure, so the rules are unit tested
 * (__tests__/unit/table/retention.test.ts); `table.ts` applies them in its alarm.
 *
 * - A live table is kept while it is played. 14 days without activity (IDLE_MS) abandons it.
 * - Once a table has ended (closed in the app) or was abandoned, and every event is copied to
 *   Neon, its Durable Object storage is deleted: player names, decks, the log, push tokens.
 *   Until the copy succeeds nothing is deleted; the alarm retries.
 * - What stays is a tombstone with no personal data (`{ status, deletedAt }`), so a phone that
 *   reconnects is told the table ended, and a late /setup cannot bring the table back.
 * - A table that is played again before the 14 days (any action, a reconnect) is "live" with a
 *   new lastActivity, so the deletion never touches it.
 * - Push tokens: dropped when the storage goes, and at most 30 days after their last use
 *   (registration or a notification sent), whichever is first.
 */
import type { SeatPush, SeatSent } from './push';

export const IDLE_MS = 14 * 24 * 60 * 60 * 1000;
export const PUSH_TOKEN_MAX_MS = 30 * 24 * 60 * 60 * 1000;

export type TableStatus = 'live' | 'abandoned' | 'ended';

export interface Tombstone {
  status: 'abandoned' | 'ended';
  deletedAt: string;
}

export type StorageStep =
  | { do: 'keep'; nextCheck: number }
  | { do: 'abandon' }
  | { do: 'delete' }
  | { do: 'retry' };

/** What the alarm does with the table's storage now. */
export function storageStep(input: {
  status: TableStatus;
  lastActivity: number;
  now: number;
  /** Every event and the initial state are copied to Neon (or there is no Neon to copy to). */
  synced: boolean;
}): StorageStep {
  if (input.status === 'live') {
    if (input.now - input.lastActivity >= IDLE_MS) return { do: 'abandon' };
    return { do: 'keep', nextCheck: input.lastActivity + IDLE_MS };
  }
  return input.synced ? { do: 'delete' } : { do: 'retry' };
}

/** A registration with the time it was last used. */
export type SeatPushUsed = SeatPush & { usedAt?: number };

/** Drops tokens not used for 30 days. A registration without `usedAt` counts from `now` (kept). */
export function pruneTokens(
  regs: Record<string, SeatPushUsed>,
  sent: Record<string, SeatSent>,
  now: number,
): { regs: Record<string, SeatPushUsed>; changed: boolean } {
  const out: Record<string, SeatPushUsed> = {};
  let changed = false;
  for (const [seat, reg] of Object.entries(regs)) {
    const lastUse = Math.max(reg.usedAt ?? now, sent[seat]?.at ?? 0);
    if (now - lastUse >= PUSH_TOKEN_MAX_MS) changed = true;
    else out[seat] = reg;
  }
  return { regs: out, changed };
}

/** When the next token would expire, to wake the alarm for it (null: none). */
export function nextTokenExpiry(regs: Record<string, SeatPushUsed>, sent: Record<string, SeatSent>): number | null {
  let next: number | null = null;
  for (const [seat, reg] of Object.entries(regs)) {
    if (reg.usedAt === undefined) continue;
    const at = Math.max(reg.usedAt, sent[seat]?.at ?? 0) + PUSH_TOKEN_MAX_MS;
    next = next === null ? at : Math.min(next, at);
  }
  return next;
}

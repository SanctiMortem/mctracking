/**
 * Push devices (server only): the signed-in phones that may get "X started a table with you".
 *
 * Table `push_devices` (migration 0021). Until that migration is applied every function here
 * behaves as if the feature were off: Postgres answers 42P01 (undefined_table), which is caught,
 * so no route 500s. Tokens are never logged.
 *
 * Lifecycle: the app upserts its token on launch / sign-in (POST /api/push-devices), deletes it on
 * sign-out (DELETE), account deletion removes every row of the user, the daily cron removes rows
 * not seen for PUSH_DEVICE_RETENTION_DAYS, and a token Expo reports as DeviceNotRegistered is
 * deleted on the spot.
 */
import { and, eq, inArray, lt, sql } from 'drizzle-orm';

import { pushDevices } from '@/db/schema';
import { db } from '@/services/db';

export const PUSH_DEVICE_RETENTION_DAYS = 30;

const TOKEN = /^Expo(nent)?PushToken\[[A-Za-z0-9_-]{8,200}\]$/;

export type PushLocale = 'en' | 'es';

export interface DeviceRegistration {
  token: string;
  locale: PushLocale;
  tableInvites: boolean;
}

/** The body a phone sends, checked; null when malformed. */
export function parseDeviceRegistration(body: unknown): DeviceRegistration | null {
  if (!body || typeof body !== 'object') return null;
  const b = body as { token?: unknown; locale?: unknown; table_invites?: unknown };
  if (typeof b.token !== 'string' || !TOKEN.test(b.token)) return null;
  return { token: b.token, locale: b.locale === 'es' ? 'es' : 'en', tableInvites: b.table_invites !== false };
}

/** The table is not there yet (migration 0021 not applied). Drizzle wraps the driver's error. */
export function isMissingPushTable(error: unknown): boolean {
  let current: unknown = error;
  for (let depth = 0; depth < 4 && current && typeof current === 'object'; depth++) {
    const { code, message, cause } = current as { code?: unknown; message?: unknown; cause?: unknown };
    if (code === '42P01') return true;
    if (typeof message === 'string' && /relation "push_devices" does not exist/i.test(message)) return true;
    current = cause;
  }
  return false;
}

/** Runs `fn`; the missing table gives `fallback`. Any other error is thrown. */
async function tolerant<T>(fn: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (isMissingPushTable(e)) return fallback;
    throw e;
  }
}

/** Upsert this phone for this user. false: the table does not exist yet. */
export async function registerDevice(userId: string, reg: DeviceRegistration): Promise<boolean> {
  return tolerant(async () => {
    await db
      .insert(pushDevices)
      .values({ userId, token: reg.token, locale: reg.locale, tableInvites: reg.tableInvites })
      .onConflictDoUpdate({
        target: pushDevices.token,
        // A different account signing in on the same phone takes the row over.
        set: { userId, locale: reg.locale, tableInvites: reg.tableInvites, lastSeenAt: sql`now()` },
      });
    return true;
  }, false);
}

/** Sign-out: forget this phone for this user (only that user's row, never someone else's). */
export async function unregisterDevice(userId: string, token: string): Promise<void> {
  await tolerant(async () => {
    await db.delete(pushDevices).where(and(eq(pushDevices.userId, userId), eq(pushDevices.token, token)));
  }, undefined);
}

/** Account deletion. */
export async function deleteDevicesOfUser(userId: string): Promise<void> {
  await tolerant(async () => {
    // Raw SQL like the rest of account deletion (services/account.ts).
    await db.execute(sql`DELETE FROM push_devices WHERE user_id = ${userId}`);
  }, undefined);
}

/** Expo said the token is dead. */
export async function deleteDeadTokens(tokens: string[]): Promise<void> {
  if (!tokens.length) return;
  await tolerant(async () => {
    await db.delete(pushDevices).where(inArray(pushDevices.token, tokens));
  }, undefined);
}

/** The daily cron: phones not launched for 30 days. */
export async function pruneStaleDevices(now = new Date()): Promise<void> {
  const cutoff = new Date(now.getTime() - PUSH_DEVICE_RETENTION_DAYS * 24 * 60 * 60 * 1000);
  await tolerant(async () => {
    await db.delete(pushDevices).where(lt(pushDevices.lastSeenAt, cutoff));
  }, undefined);
}

export interface InviteDevice {
  userId: string;
  token: string;
  locale: PushLocale;
}

/** The phones of these users with "Table invites" on. Missing table: none. */
export async function inviteDevicesOf(userIds: string[]): Promise<InviteDevice[]> {
  if (!userIds.length) return [];
  return tolerant(async () => {
    const rows = await db
      .select({ userId: pushDevices.userId, token: pushDevices.token, locale: pushDevices.locale })
      .from(pushDevices)
      .where(and(inArray(pushDevices.userId, userIds), eq(pushDevices.tableInvites, true)));
    return rows.map((r) => ({ userId: r.userId, token: r.token, locale: r.locale === 'es' ? ('es' as const) : ('en' as const) }));
  }, []);
}

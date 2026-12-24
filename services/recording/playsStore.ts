/**
 * LABS (M2) — server storage for "what happened" (narration_plays) and the players' fixes
 * (narration_corrections). Migration 0022.
 *
 * Until 0022 is applied every function here behaves as if the feature were off: Postgres answers
 * 42P01 (undefined_table), which is caught, so no route 500s and the recap reads as before.
 * Logs ids only, never text (R-S3). Neon HTTP has no transactions: each write is one statement.
 */
import { and, desc, eq, ne } from 'drizzle-orm';

import { narrationCorrections, narrationPlays } from '@/db/schema';
import { db } from '@/services/db';
import { type Correction, type Play, sanitizePlays } from '@/services/recording/plays';

/** The table is not there yet. Drizzle wraps the driver's error. */
export function isMissingPlaysTable(error: unknown): boolean {
  let current: unknown = error;
  for (let depth = 0; depth < 4 && current && typeof current === 'object'; depth++) {
    const { code, message, cause } = current as { code?: unknown; message?: unknown; cause?: unknown };
    if (code === '42P01') return true;
    if (typeof message === 'string' && /relation "narration_(plays|corrections)" does not exist/i.test(message)) return true;
    current = cause;
  }
  return false;
}

async function orOff<T>(fn: () => Promise<T>, off: T): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (isMissingPlaysTable(e)) return off;
    throw e;
  }
}

/**
 * A new draft: store its plays as the original, and drop the old fixes that pointed at the old
 * lines. "That voice is X" fixes stay: speaker labels belong to the transcript, not to the run.
 */
export async function savePlays(matchId: string, raw: unknown[], seatNames: string[]): Promise<void> {
  const plays = sanitizePlays(raw, seatNames, null);
  await orOff(async () => {
    await db
      .insert(narrationPlays)
      .values({ matchId, plays })
      .onConflictDoUpdate({ target: narrationPlays.matchId, set: { plays, createdAt: new Date() } });
    await db.delete(narrationCorrections).where(and(eq(narrationCorrections.matchId, matchId), ne(narrationCorrections.kind, 'speaker')));
  }, undefined);
}

export type StoredPlays = { available: boolean; plays: Play[]; corrections: Correction[] };

export async function loadPlays(matchId: string, seatNames: string[]): Promise<StoredPlays> {
  return orOff<StoredPlays>(
    async () => {
      const [row] = await db.select().from(narrationPlays).where(eq(narrationPlays.matchId, matchId)).limit(1);
      const rows = await db
        .select()
        .from(narrationCorrections)
        .where(eq(narrationCorrections.matchId, matchId))
        .orderBy(narrationCorrections.createdAt);
      return {
        available: true,
        plays: sanitizePlays(row?.plays ?? [], seatNames, null),
        corrections: rows.map((r) => ({
          id: r.id,
          kind: r.kind as Correction['kind'],
          target: r.target,
          patch: (r.patch ?? {}) as Correction['patch'],
          created_by: r.createdBy,
          created_at: r.createdAt.toISOString(),
        })),
      };
    },
    { available: false, plays: [], corrections: [] },
  );
}

/** Null when the table is missing. */
export async function insertCorrection(
  matchId: string,
  userId: string,
  c: Pick<Correction, 'kind' | 'target' | 'patch'>,
): Promise<string | null> {
  return orOff(async () => {
    const [row] = await db
      .insert(narrationCorrections)
      .values({ matchId, kind: c.kind, target: c.target, patch: c.patch as Record<string, unknown>, createdBy: userId })
      .returning({ id: narrationCorrections.id });
    return row.id;
  }, null);
}

/** "Undo my last fix": the caller's newest correction (and the voice fix made with it in the same tap). */
export async function undoLastCorrection(matchId: string, userId: string): Promise<boolean> {
  return orOff(async () => {
    const mine = await db
      .select({ id: narrationCorrections.id, createdAt: narrationCorrections.createdAt })
      .from(narrationCorrections)
      .where(and(eq(narrationCorrections.matchId, matchId), eq(narrationCorrections.createdBy, userId)))
      .orderBy(desc(narrationCorrections.createdAt))
      .limit(2);
    if (mine.length === 0) return false;
    // One tap can store two rows (the line + "that voice is X"), written within a second.
    const ids = mine.filter((m) => mine[0].createdAt.getTime() - m.createdAt.getTime() < 2000).map((m) => m.id);
    for (const id of ids) await db.delete(narrationCorrections).where(eq(narrationCorrections.id, id));
    return true;
  }, false);
}

/** The stored plays as written (support deletion, publish scrub). */
export async function rawPlays(matchId: string): Promise<unknown[]> {
  return orOff(async () => {
    const [row] = await db.select({ plays: narrationPlays.plays }).from(narrationPlays).where(eq(narrationPlays.matchId, matchId)).limit(1);
    return Array.isArray(row?.plays) ? row.plays : [];
  }, []);
}

/** R-A6 / R-D9: rewrite the stored plays with some quotes removed. Text only; ids and facts unchanged. */
export async function setRawPlays(matchId: string, plays: unknown[]): Promise<void> {
  await orOff(async () => {
    await db.update(narrationPlays).set({ plays }).where(eq(narrationPlays.matchId, matchId));
  }, undefined);
}

/** Match / recording deletion: children before the match. Re-runnable. */
export async function deletePlaysForMatch(matchId: string): Promise<void> {
  await orOff(async () => {
    await db.delete(narrationCorrections).where(eq(narrationCorrections.matchId, matchId));
    await db.delete(narrationPlays).where(eq(narrationPlays.matchId, matchId));
  }, undefined);
}

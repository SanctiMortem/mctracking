/**
 * LABS (M2) — server storage for "what happened" (narration_plays) and the players' fixes
 * (narration_corrections). Migration 0022.
 *
 * Until 0022 is applied every function here behaves as if the feature were off: Postgres answers
 * 42P01 (undefined_table), which is caught, so no route 500s and the recap reads as before.
 * Logs ids only, never text (R-S3). Neon HTTP has no transactions: each write is one statement.
 */
import { and, eq, inArray, ne, sql } from 'drizzle-orm';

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

/**
 * Lines read out of an older recap's text ("Break the recap into lines"). Only when the match has
 * none yet, in one statement, so two phones cannot overwrite each other. The players' fixes stay.
 */
export async function saveDerivedPlays(matchId: string, raw: unknown[], seatNames: string[]): Promise<'saved' | 'exists' | 'off'> {
  const plays = sanitizePlays(raw, seatNames, null).map((p) => ({ ...p, source: 'recap' as const, quote: null, speaker: null, actor_is_speaker: false }));
  return orOff<'saved' | 'exists' | 'off'>(async () => {
    const rows = await db
      .insert(narrationPlays)
      .values({ matchId, plays })
      .onConflictDoUpdate({
        target: narrationPlays.matchId,
        set: { plays, createdAt: new Date() },
        setWhere: sql`jsonb_array_length(${narrationPlays.plays}) = 0`,
      })
      .returning({ id: narrationPlays.id });
    return rows.length ? 'saved' : 'exists';
  }, 'off');
}

/** A whole new recap text replaced the one these edits were for. */
export async function deleteTextEdits(matchId: string): Promise<void> {
  await orOff(async () => {
    await db.delete(narrationCorrections).where(and(eq(narrationCorrections.matchId, matchId), eq(narrationCorrections.kind, 'text')));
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

/**
 * The fixes of one tap, in one statement: all or none are stored, and they share `created_at`
 * (now() is fixed within a statement), which is how undo finds them. False when the table is missing.
 */
export async function insertCorrections(
  matchId: string,
  userId: string,
  fixes: Pick<Correction, 'kind' | 'target' | 'patch'>[],
): Promise<boolean> {
  if (fixes.length === 0) return true;
  return orOff(async () => {
    await db.insert(narrationCorrections).values(
      fixes.map((c) => ({ matchId, kind: c.kind, target: c.target, patch: c.patch as Record<string, unknown>, createdBy: userId })),
    );
    return true;
  }, false);
}

/** Take these fixes back; `undoOf` (debates.ts) says which ones one undo covers. */
export async function deleteCorrections(matchId: string, ids: string[]): Promise<void> {
  if (!ids.length) return;
  await orOff(async () => {
    await db.delete(narrationCorrections).where(and(eq(narrationCorrections.matchId, matchId), inArray(narrationCorrections.id, ids)));
  }, undefined);
}

/** What the rules say about a debate a player fixed: kept with that fix. */
export async function setCorrectionPatch(matchId: string, id: string, patch: Correction['patch']): Promise<void> {
  await orOff(async () => {
    await db
      .update(narrationCorrections)
      .set({ patch: patch as Record<string, unknown> })
      .where(and(eq(narrationCorrections.matchId, matchId), eq(narrationCorrections.id, id)));
  }, undefined);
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

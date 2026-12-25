/**
 * Account deletion — App Store Guideline 5.1.1(v) compliance.
 *
 * Deletes the authenticated user's data from the database, then deletes
 * the user from Clerk so the same credentials can no longer sign in.
 *
 * Strategy:
 *  - Personal data (matches with no group): hard delete + dependents
 *  - Pod-shared data (matches in groups): leave intact for other members
 *  - Decks/players created by user: soft delete (deletedAt)
 *  - Account player: anonymize to "Former player" so historical match
 *    references remain consistent for other pod members
 *  - Owned groups: archive (other members keep history, no new activity)
 *  - AI rows: everything on personal matches, the user's stats reports and
 *    their approvals; AI rows on pod matches stay with the pod, but the user's
 *    quotes are removed from them and their name shows as "Former player" (R-D6)
 *  - Recordings (M2): the user's recordings, segments, transcripts and reports
 *  - Group memberships, user_settings: hard delete
 *  - Clerk user: delete via Backend API (last step)
 *
 * Privacy Policy section 4 explicitly documents this behavior.
 *
 * Sequential queries — Neon HTTP does not support transactions.
 */
import { sql } from 'drizzle-orm';
import type { NarrationRulesDebate, NarrationSpeaker } from '@/db/schema';
import { narrationChanged, replaceName, scrubNarration, scrubPatch, scrubPlays } from '@/services/recording/formerPlayer';
import { isMissingPlaysTable } from '@/services/recording/playsStore';
import { deleteRecordingRows } from '@/services/recordings';
import { deleteDevicesOfUser } from '@/services/pushDevices';
import { db } from './db';

/**
 * Tables with a match_id, in the order they must be emptied for a personal
 * match: anything pointing at match_events or participations comes before
 * those two. Exported for the test.
 */
export const PERSONAL_MATCH_CHILDREN = [
  'recap_reports', // M2 (migration 0020)
  'match_transcripts', // -> match_recordings
  'match_recordings', // recording_segments are emptied first by deleteRecordingRows
  'match_event_annotations', // -> match_events, participations
  'narration_corrections', // migration 0022 (skipped while the table does not exist)
  'narration_plays', // migration 0022
  'narration_flags',
  'narration_approvals',
  'match_roasts',
  'match_narrations',
  'table_seats', // -> participations
  'table_events',
  'match_results', // -> participations
  'match_events', // -> participations
  'participations',
] as const;

/** Tables of migration 0022: until it is applied they do not exist, and that is fine. */
const OPTIONAL_TABLES: ReadonlySet<string> = new Set(['narration_corrections', 'narration_plays']);

async function optional(run: () => Promise<unknown>): Promise<void> {
  try {
    await run();
  } catch (e) {
    if (!isMissingPlaysTable(e)) throw e;
  }
}

/** Rows of a raw query (Neon HTTP returns `{ rows }`). */
async function rows(q: ReturnType<typeof sql>): Promise<Record<string, any>[]> {
  const res = (await db.execute(q)) as unknown as { rows?: Record<string, any>[] };
  return res?.rows ?? [];
}

/**
 * R-D6: in recaps that stay with a pod, remove the user's quotes and show their name as
 * "Former player". Runs before the account player is renamed (it needs the old name).
 * Re-runnable: a scrubbed recap no longer contains the name, so a second run changes nothing.
 */
export async function scrubPodRecaps(userId: string): Promise<void> {
  const players = await rows(sql`
    SELECT id, name FROM players WHERE account_user_id = ${userId}
  `);
  for (const player of players) {
    const name = String(player.name ?? '');
    // Their quotes as the cause of a life change.
    await db.execute(sql`
      UPDATE match_event_annotations SET evidence_quote = NULL
      WHERE evidence_quote IS NOT NULL AND source_participation_id IN (
        SELECT id FROM participations WHERE player_id = ${player.id}
      )
    `);
    const narrations = await rows(sql`
      SELECT id, headline, narrative, key_moments, rules_debates, speakers FROM match_narrations
      WHERE match_id IN (SELECT match_id FROM participations WHERE player_id = ${player.id})
    `);
    for (const n of narrations) {
      const before = {
        headline: String(n.headline ?? ''),
        narrative: String(n.narrative ?? ''),
        keyMoments: (n.key_moments ?? []) as string[],
        rulesDebates: (n.rules_debates ?? []) as NarrationRulesDebate[],
        speakers: (n.speakers ?? []) as NarrationSpeaker[],
      };
      const after = scrubNarration(before, name);
      if (!narrationChanged(before, after)) continue;
      await db.execute(sql`
        UPDATE match_narrations SET
          headline = ${after.headline},
          narrative = ${after.narrative},
          key_moments = ${JSON.stringify(after.keyMoments)}::jsonb,
          rules_debates = ${JSON.stringify(after.rulesDebates)}::jsonb,
          speakers = ${JSON.stringify(after.speakers)}::jsonb,
          updated_at = NOW()
        WHERE id = ${n.id}
      `);
    }
    // "What happened" lines and the fixes (migration 0022): name → "Former player", their voice's quotes out.
    const voicesByMatch = new Map<string, Set<string>>();
    for (const n of narrations) {
      const labels = ((n.speakers ?? []) as NarrationSpeaker[])
        .filter((sp) => sp.player && sp.player.trim().toLowerCase() === name.trim().toLowerCase())
        .map((sp) => sp.label);
      voicesByMatch.set(String(n.id), new Set(labels));
    }
    await optional(async () => {
      const playRows = await rows(sql`
        SELECT p.id, p.plays, n.id AS narration_id FROM narration_plays p
        LEFT JOIN match_narrations n ON n.match_id = p.match_id
        WHERE p.match_id IN (SELECT match_id FROM participations WHERE player_id = ${player.id})
      `);
      for (const r of playRows) {
        const before = (r.plays ?? []) as unknown[];
        const after = scrubPlays(before, name, voicesByMatch.get(String(r.narration_id)) ?? new Set());
        if (after !== before) {
          await db.execute(sql`UPDATE narration_plays SET plays = ${JSON.stringify(after)}::jsonb WHERE id = ${r.id}`);
        }
      }
      const fixes = await rows(sql`
        SELECT id, patch, created_by FROM narration_corrections
        WHERE match_id IN (SELECT match_id FROM participations WHERE player_id = ${player.id})
      `);
      for (const f of fixes) {
        const patch = (f.patch ?? {}) as Record<string, unknown>;
        const next = scrubPatch(patch, name);
        const author = f.created_by === userId ? 'deleted-user' : String(f.created_by);
        if (JSON.stringify(next) !== JSON.stringify(patch) || author !== f.created_by) {
          await db.execute(
            sql`UPDATE narration_corrections SET patch = ${JSON.stringify(next)}::jsonb, created_by = ${author} WHERE id = ${f.id}`,
          );
        }
      }
    });
    const roasts = await rows(sql`
      SELECT id, content FROM match_roasts
      WHERE match_id IN (SELECT match_id FROM participations WHERE player_id = ${player.id})
    `);
    for (const r of roasts) {
      const content = String(r.content ?? '');
      const next = replaceName(content, name);
      if (next !== content) {
        await db.execute(sql`UPDATE match_roasts SET content = ${next} WHERE id = ${r.id}`);
      }
    }
  }
}

export async function deleteAccount(userId: string): Promise<void> {
  // 0. Pod recaps: the user's quotes out, their name as "Former player" (needs the old name,
  //    so before step 3).
  await scrubPodRecaps(userId);

  // 0b. Recording rows (M2): the user's own recordings anywhere, and every recording of their
  //     personal matches, with segments and transcripts first (recording_segments has no match_id).
  const personal = await rows(sql`
    SELECT id FROM matches WHERE created_by = ${userId} AND group_id IS NULL
  `);
  await deleteRecordingRows(userId, personal.map((m) => String(m.id)));
  await db.execute(sql`DELETE FROM recap_reports WHERE user_id = ${userId}`);
  // 0c. Push devices (migration 0021; skipped while the table does not exist).
  await deleteDevicesOfUser(userId);

  // 1. Hard-delete personal matches (no group) and every row that points at
  //    them, children before parents. Each statement is safe to rerun: if a
  //    run stops halfway, the next run deletes what is left.
  //    The AI tables, the table-game tables and match_results all hold a
  //    foreign key to matches (and annotations / seats to events and
  //    participations), so they must go before match_events, participations
  //    and matches, or the match delete fails on a foreign key.
  for (const table of PERSONAL_MATCH_CHILDREN) {
    const run = () =>
      db.execute(sql`
        DELETE FROM ${sql.raw(table)}
        WHERE match_id IN (
          SELECT id FROM matches WHERE created_by = ${userId} AND group_id IS NULL
        )
      `);
    if (OPTIONAL_TABLES.has(table)) await optional(run);
    else await run();
  }
  await db.execute(sql`
    DELETE FROM matches WHERE created_by = ${userId} AND group_id IS NULL
  `);

  // 1b. The user's own AI rows outside their personal matches: their saved
  //     stats reports (private to them) and their approvals on pod matches.
  //     Narrations, roasts and flags on pod matches stay, like the pod
  //     matches themselves.
  await db.execute(sql`DELETE FROM stats_reports WHERE user_id = ${userId}`);
  await db.execute(sql`DELETE FROM narration_approvals WHERE user_id = ${userId}`);

  // 2. Soft-delete decks created by user
  await db.execute(sql`
    UPDATE decks SET deleted_at = NOW()
    WHERE created_by = ${userId} AND deleted_at IS NULL
  `);

  // 3. Anonymize the account player so pod history shows "Former player"
  await db.execute(sql`
    UPDATE players
    SET name = 'Former player', account_user_id = NULL, deleted_at = NOW()
    WHERE account_user_id = ${userId}
  `);

  // 4. Soft-delete other (non-account) players the user created
  await db.execute(sql`
    UPDATE players SET deleted_at = NOW()
    WHERE created_by = ${userId}
      AND deleted_at IS NULL
      AND account_user_id IS NULL
  `);

  // 5. Archive groups owned by the user (preserves history for other members)
  await db.execute(sql`
    UPDATE groups SET archived_at = NOW()
    WHERE owner_id = ${userId} AND archived_at IS NULL
  `);

  // 6. Remove user from all group memberships
  await db.execute(sql`DELETE FROM group_members WHERE user_id = ${userId}`);

  // 7. Delete user_settings
  await db.execute(sql`DELETE FROM user_settings WHERE user_id = ${userId}`);

  // 8. Delete the Clerk user — must succeed for credentials to be invalidated
  await deleteClerkUser(userId);
}

async function deleteClerkUser(userId: string): Promise<void> {
  const secret = process.env.CLERK_SECRET_KEY;
  if (!secret) {
    throw new Error('CLERK_SECRET_KEY is not configured');
  }
  const res = await fetch(`https://api.clerk.com/v1/users/${userId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${secret}` },
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Clerk user delete failed: ${res.status} ${text}`);
  }
}

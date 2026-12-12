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
 *    their approvals; AI rows on pod matches stay with the pod
 *  - Group memberships, user_settings: hard delete
 *  - Clerk user: delete via Backend API (last step)
 *
 * Privacy Policy section 4 explicitly documents this behavior.
 *
 * Sequential queries — Neon HTTP does not support transactions.
 */
import { sql } from 'drizzle-orm';
import { db } from './db';

/**
 * Tables with a match_id, in the order they must be emptied for a personal
 * match: anything pointing at match_events or participations comes before
 * those two. Exported for the test.
 */
export const PERSONAL_MATCH_CHILDREN = [
  'match_event_annotations', // -> match_events, participations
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

export async function deleteAccount(userId: string): Promise<void> {
  // 1. Hard-delete personal matches (no group) and every row that points at
  //    them, children before parents. Each statement is safe to rerun: if a
  //    run stops halfway, the next run deletes what is left.
  //    The AI tables, the table-game tables and match_results all hold a
  //    foreign key to matches (and annotations / seats to events and
  //    participations), so they must go before match_events, participations
  //    and matches, or the match delete fails on a foreign key.
  for (const table of PERSONAL_MATCH_CHILDREN) {
    await db.execute(sql`
      DELETE FROM ${sql.raw(table)}
      WHERE match_id IN (
        SELECT id FROM matches WHERE created_by = ${userId} AND group_id IS NULL
      )
    `);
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

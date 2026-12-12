/**
 * Support: delete one person's lines from a match (R-D9), or a whole match's recording and recap
 * when a child under 16 was recorded (R-D10). Procedure: docs/SUPPORT_DELETION.md.
 *
 * Run from the repo root with DATABASE_URL set to the PRODUCTION database (mtg-tracker-prod; never
 * .env.local; see docs/SUPPORT_DELETION.md for how to get it). Prints ids and counts only.
 *
 *   npx tsx scripts/support/recording-deletion.ts show   --match <id>
 *   npx tsx scripts/support/recording-deletion.ts person --match <id> [--seat <participationId>] [--speaker r1a2b3c4:0 ...] --yes
 *   npx tsx scripts/support/recording-deletion.ts child  --match <id> --yes
 *
 * Without --yes nothing is written.
 */
import { eq } from 'drizzle-orm';

import { matchNarrations, matchTranscripts, participations, players } from '@/db/schema';
import { db } from '@/services/db';
import { deleteMatchRecording, deletePersonLines } from '@/services/recording/supportDeletion';

const args = process.argv.slice(2);
const cmd = args[0];
const opt = (name: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : undefined;
};
const many = (name: string) => args.flatMap((a, i) => (a === `--${name}` && args[i + 1] ? [args[i + 1]] : []));
const yes = args.includes('--yes');
const matchId = opt('match');

async function main() {
  if (!matchId || !['show', 'person', 'child'].includes(cmd)) {
    console.log('usage: show|person|child --match <id> [--seat <participationId>] [--speaker <label>...] [--yes]');
    process.exit(2);
  }
  if (cmd === 'show') {
    const seats = await db
      .select({ seat: participations.id, name: players.name, account: players.accountUserId })
      .from(participations)
      .innerJoin(players, eq(participations.playerId, players.id))
      .where(eq(participations.matchId, matchId));
    const [n] = await db.select({ speakers: matchNarrations.speakers, status: matchNarrations.status }).from(matchNarrations).where(eq(matchNarrations.matchId, matchId));
    const t = await db.select({ id: matchTranscripts.id }).from(matchTranscripts).where(eq(matchTranscripts.matchId, matchId));
    console.log('seats (participation id, player, account?):');
    for (const s of seats) console.log(`  ${s.seat}  ${s.name}  ${s.account ? 'account' : 'guest'}`);
    console.log(`recap: ${n ? n.status : 'none'}; transcript segments still stored: ${t.length}`);
    console.log('speaker labels → mapped player (confidence):');
    for (const s of n?.speakers ?? []) console.log(`  ${s.label} → ${s.player ?? 'unknown'} (${s.confidence})`);
    return;
  }
  if (!yes) {
    console.log('Dry run: add --yes to delete.');
    return;
  }
  if (cmd === 'person') {
    const seat = opt('seat');
    const labels = many('speaker');
    console.log(await deletePersonLines({ matchId, participationId: seat, speakerLabels: labels }));
  } else {
    await deleteMatchRecording(matchId);
    console.log('done');
  }
}

main().then(
  () => process.exit(0),
  (e) => {
    console.error((e as Error).message);
    process.exit(1);
  },
);

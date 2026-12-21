/**
 * Leaderboards — print every board for the pod with the most matches. READ-ONLY.
 *   DATABASE_URL=<prod> npx tsx scripts/stats-compare/leaderboards.ts
 */
import { count, desc, isNotNull } from 'drizzle-orm';

import { matches } from '@/db/schema';
import { db } from '@/services/db';
import { getLeaderboards } from '@/services/stats2/leaderboardsApi';

async function main() {
  const [top] = await db
    .select({ groupId: matches.groupId, n: count(matches.id) })
    .from(matches)
    .where(isNotNull(matches.groupId))
    .groupBy(matches.groupId)
    .orderBy(desc(count(matches.id)))
    .limit(1);
  const start = Date.now();
  const data = await getLeaderboards('nobody', top.groupId);
  console.log(`(${Date.now() - start} ms)`, JSON.stringify(data.coverage));
  for (const kind of ['decks', 'players'] as const) {
    for (const b of data.boards) {
      const rows = data[kind][b.id].slice(0, 5).map((r) => {
        const e = kind === 'decks' ? data.entities.decks[r.id] : data.entities.players[r.id];
        return `${e?.name}${kind === 'decks' ? ` (${(e as any)?.owner})` : ''}=${r.value}/${r.sample}`;
      });
      console.log(kind.padEnd(7), b.id.padEnd(22), rows.join(' | '));
    }
  }
}
main().then(() => process.exit(0), (e) => { console.error(e); process.exit(1); });

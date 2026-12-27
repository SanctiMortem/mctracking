/**
 * Database transfer meter: how many queries and how many response bytes each
 * API route costs, measured by calling the real route handlers.
 *
 * READ-ONLY. Only GET handlers are called, and every statement goes through a
 * guard that refuses anything but a single SELECT (so a route that would
 * write fails here instead of writing).
 *
 * Run from the repo root with DATABASE_URL in the environment of this one command:
 *
 *   npx tsx scripts/db-transfer/measure.ts                    # the table
 *   npx tsx scripts/db-transfer/measure.ts --save before      # also out/before.json (sizes only)
 *   npx tsx scripts/db-transfer/measure.ts --explain          # per query, for the dearest routes
 *
 * Prints route shapes only, never ids or names.
 *
 * "db bytes" is the size of the JSON bodies Neon's HTTP endpoint sends back
 * (rows plus its column descriptions). Neon's bill counts network bytes, so
 * treat it as a close relative, good for comparing, not as the invoice.
 *
 * Every run is itself billed: about 100 queries, a few MB on the old code.
 */
import fs from 'node:fs';
import path from 'node:path';

import { neon } from '@neondatabase/serverless';

import { call, requireUrl, type Call } from './harness';

const arg = (name: string) => {
  const i = process.argv.indexOf(name);
  return i < 0 ? null : process.argv[i + 1];
};

async function main() {
  const sql = neon(requireUrl());

  // Realistic arguments: the pod with most matches and, in it, the busiest account.
  const [pod] = await sql`select group_id id from matches where status = 'completed' and mode <> 'table' group by 1 order by count(*) desc limit 1`;
  const [me] = await sql`
    select p.account_user_id uid, p.id pid from participations x
    join players p on p.id = x.player_id join group_members g on g.user_id = p.account_user_id and g.group_id = ${pod.id}
    where p.deleted_at is null group by 1, 2 order by count(*) desc limit 1`;
  const decks = await sql`
    select x.deck_id id, d.commander_id cmd from participations x join decks d on d.id = x.deck_id
    where d.deleted_at is null and d.created_by = ${me.uid} group by 1, 2 order by count(*) desc limit 2`;
  const rivals = await sql`select player_id id from participations group by 1 order by count(*) desc limit 2`;
  // A typical match, and the longest one.
  const [typical] = await sql`
    select m.id from matches m join match_events e on e.match_id = m.id
    where m.group_id = ${pod.id} and m.status = 'completed' and m.mode <> 'table'
    group by 1 order by abs(count(*) - 31), 1 limit 1`;
  const [longest] = await sql`
    select m.id from matches m join match_events e on e.match_id = m.id
    where m.group_id = ${pod.id} and m.status = 'completed' and m.mode <> 'table' group by 1 order by count(*) desc, 1 limit 1`;
  const user = me.uid as string;

  // What a phone that already has the state sends (empty on code without versions).
  const synced = JSON.parse((await call(user, 'matches/[id]/sync', `/api/matches/${longest.id}/sync`)).text) as { data?: { version?: string } };
  const version = synced.data?.version ?? '';

  const g = `group_id=${pod.id}`;
  const deck = decks[0].id;
  const routes: [label: string, file: string, url: string][] = [
    ['matches/:id/sync (typical match)', 'matches/[id]/sync', `/api/matches/${typical.id}/sync`],
    ['matches/:id/sync (longest match)', 'matches/[id]/sync', `/api/matches/${longest.id}/sync`],
    ['matches/:id/sync?since= (nothing new)', 'matches/[id]/sync', `/api/matches/${longest.id}/sync?since=${version}`],
    ['matches/:id/sync?killers=1 (longest)', 'matches/[id]/sync', `/api/matches/${longest.id}/sync?killers=1`],
    ['matches/:id (typical match)', 'matches/[id]', `/api/matches/${typical.id}`],
    ['matches/:id (longest match)', 'matches/[id]', `/api/matches/${longest.id}`],
    ['matches?limit=20 (all mine)', 'matches', '/api/matches?limit=20'],
    ['matches?limit=20 (pod)', 'matches', `/api/matches?limit=20&${g}`],
    ['auth/session', 'auth/session', '/api/auth/session'],
    ['settings', 'settings', '/api/settings'],
    ['players/account', 'players/account', '/api/players/account'],
    ['groups', 'groups', '/api/groups'],
    ['groups/:id/members', 'groups/[id]/members', `/api/groups/${pod.id}/members`],
    ['groups/:id/decks', 'groups/[id]/decks', `/api/groups/${pod.id}/decks`],
    ['decks', 'decks', '/api/decks'],
    ['players', 'players', '/api/players'],
    ['commanders', 'commanders', '/api/commanders'],
    ['tables', 'tables', '/api/tables'],
    ['tables (pod)', 'tables', `/api/tables?${g}`],
    ['stats/account-home', 'stats/account-home', '/api/stats/account-home'],
    ['stats/global (pod)', 'stats/global', `/api/stats/global?${g}`],
    ['stats/global (all mine)', 'stats/global', '/api/stats/global'],
    ['stats/global?limit=all (pod)', 'stats/global', `/api/stats/global?limit=all&${g}`],
    ['stats/pod-highlights (pod)', 'stats/pod-highlights', `/api/stats/pod-highlights?${g}`],
    ['stats/pod-highlights (all mine)', 'stats/pod-highlights', '/api/stats/pod-highlights'],
    ['stats/leaderboards (pod)', 'stats/leaderboards', `/api/stats/leaderboards?${g}`],
    ['stats/leaderboards (all mine)', 'stats/leaderboards', '/api/stats/leaderboards'],
    ['stats/v2/rankings (pod)', 'stats/v2/rankings', `/api/stats/v2/rankings?${g}`],
    ['stats/v2/rankings (all mine)', 'stats/v2/rankings', '/api/stats/v2/rankings'],
    ['stats/v2/players/:id', 'stats/v2/players/[id]', `/api/stats/v2/players/${me.pid}`],
    ['stats/v2/decks/:id', 'stats/v2/decks/[id]', `/api/stats/v2/decks/${deck}`],
    ['stats/v2/matchup', 'stats/v2/matchup', `/api/stats/v2/matchup?entity_type=player&entity_a_id=${rivals[0].id}&entity_b_id=${rivals[1].id}&scope=all&scope_group_id=${pod.id}`],
    ['stats/matchup', 'stats/matchup', `/api/stats/matchup?entity_type=player&entity_a_id=${rivals[0].id}&entity_b_id=${rivals[1].id}&scope=all&scope_group_id=${pod.id}`],
    ['stats/matchup-options (pod)', 'stats/matchup-options', `/api/stats/matchup-options?scope_group_id=${pod.id}`],
    ['stats/players/:id', 'stats/players/[id]', `/api/stats/players/${me.pid}`],
    ['stats/decks/:id', 'stats/decks/[id]', `/api/stats/decks/${deck}`],
    ['stats/commanders/:id', 'stats/commanders/[id]', `/api/stats/commanders/${decks[0].cmd}`],
    ['stats/global-aggregate (old bundles)', 'stats/global-aggregate', '/api/stats/global-aggregate'],
    ['decks/:id/decklist', 'decks/[id]/decklist', `/api/decks/${deck}/decklist`],
    ['decks/:id/table-deck', 'decks/[id]/table-deck', `/api/decks/${deck}/table-deck`],
    ['decks/:id/versions', 'decks/[id]/versions', `/api/decks/${deck}/versions`],
  ];

  const only = arg('--only');
  const rows: { route: string; status: number | string; queries: number; dbBytes: number; answerBytes: number; detail: Call[] }[] = [];
  for (const [label, file, url] of routes) {
    if (only && !new RegExp(only).test(label)) continue;
    const { status, text, calls } = await call(user, file, url);
    rows.push({ route: label, status, queries: calls.length, dbBytes: calls.reduce((n, c) => n + c.bytes, 0), answerBytes: text.length, detail: calls });
  }

  rows.sort((a, b) => b.dbBytes - a.dbBytes);
  console.table(rows.map(({ detail: _d, ...r }) => r));
  if (process.argv.includes('--explain')) {
    for (const r of rows.slice(0, only ? rows.length : 6)) {
      console.log(`\n${r.route}`);
      for (const c of [...r.detail].sort((a, b) => b.bytes - a.bytes)) console.log(`  ${String(c.bytes).padStart(9)}  ${c.sql.replace(/\s+/g, ' ').slice(0, 150)}`);
    }
  }
  const out = path.join(__dirname, 'out');
  fs.mkdirSync(out, { recursive: true });
  const save = arg('--save');
  if (save) fs.writeFileSync(path.join(out, `${save}.json`), JSON.stringify(rows.map(({ detail: _d, ...r }) => r), null, 1));
}

main().catch((e) => {
  console.error((e as Error).message);
  process.exit(1);
});

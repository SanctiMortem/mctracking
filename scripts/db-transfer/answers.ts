/**
 * Proof that a rewritten query changes no number: every answer of the routes
 * that were touched, for every match, player, busy deck, pod and account, saved
 * to out/<name>.answers.json. Run it on the old code and on the new code
 * against the same database, then compare the two files:
 *
 *   npx tsx scripts/db-transfer/answers.ts --save old     # in a checkout of the old code
 *   npx tsx scripts/db-transfer/answers.ts --save new     # in this one
 *   npx tsx scripts/db-transfer/answers.ts --diff old.answers.json new.answers.json
 *
 * READ-ONLY (see harness.ts). Hundreds of calls; tens of MB on the old code, so
 * not something to run for fun. out/ is gitignored: answers hold players' names.
 */
import fs from 'node:fs';
import path from 'node:path';

import { neon } from '@neondatabase/serverless';

type Json = null | boolean | number | string | Json[] | { [k: string]: Json };
const OUT = path.join(__dirname, 'out');

/** Not part of the answer: the time it was built, and the new fingerprint. */
const IGNORED = new Set(['syncedAt', 'version']);
/** Lists the old code returned in no particular order: compared as sets. */
const UNORDERED = /\/sync.*\.(participations|deadParticipationIds|cameBackParticipationIds)$|\/api\/matches\?.*\.participations$/;

function differences(a: Json, b: Json, at: string, out: string[]): void {
  if (out.length > 200) return;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return void out.push(`${at}: ${a.length} items, now ${b.length}`);
    const sorted = (x: Json[]) => (UNORDERED.test(at) ? [...x].sort((p, q) => (stable(p) < stable(q) ? -1 : 1)) : x);
    const [x, y] = [sorted(a), sorted(b)];
    x.forEach((v, i) => differences(v, y[i], `${at}[${i}]`, out));
  } else if (a && b && typeof a === 'object' && typeof b === 'object' && !Array.isArray(a) && !Array.isArray(b)) {
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
      if (!IGNORED.has(k)) differences(a[k] ?? null, b[k] ?? null, `${at}.${k}`, out);
    }
  } else if (a !== b) out.push(`${at}: ${JSON.stringify(a)?.slice(0, 80)} -> ${JSON.stringify(b)?.slice(0, 80)}`);
}

function stable(v: Json): string {
  if (Array.isArray(v)) return `[${v.map(stable).join()}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v).sort().map((k) => `${k}:${stable(v[k])}`).join()}}`;
  return JSON.stringify(v);
}

async function save(name: string) {
  const { call, requireUrl } = await import('./harness');
  const sql = neon(requireUrl());
  const ids = async (q: Promise<Record<string, unknown>[]>) => (await q).map((r) => r.id as string);

  const pods = await ids(sql`select id from groups order by created_at`);
  const users = await ids(sql`select account_user_id id from players where account_user_id is not null order by 1`);
  const matches = await sql`select id, created_by uid, group_id gid from matches order by created_at`;
  const players = await ids(sql`select id from players where deleted_at is null order by 1`);
  const decks = await sql`
    select d.id, d.created_by uid, d.commander_id cmd from decks d left join participations p on p.deck_id = d.id
    where d.deleted_at is null group by 1, 2, 3 order by count(p.id) desc, 1 limit 40`;
  const [boss] = await sql`select created_by uid, count(*) n from matches where status = 'completed' group by 1 order by n desc limit 1`;
  const me = boss.uid as string;

  const jobs: [user: string, file: string, url: string][] = [];
  for (const m of matches) jobs.push([m.uid as string, 'matches/[id]/sync', `/api/matches/${m.id}/sync?killers=1`]);
  // Who may see a match: every account against a spread of matches.
  for (const u of [...users, 'nobody']) for (const m of matches.filter((_, i) => i % 40 === 0)) jobs.push([u, 'matches/[id]/sync', `/api/matches/${m.id}/sync`]);
  for (const u of [...users, 'nobody']) {
    jobs.push([u, 'stats/account-home', '/api/stats/account-home'], [u, 'stats/global', '/api/stats/global'], [u, 'stats/global', '/api/stats/global?limit=all']);
    jobs.push([u, 'stats/pod-highlights', '/api/stats/pod-highlights'], [u, 'stats/v2/rankings', '/api/stats/v2/rankings'], [u, 'stats/leaderboards', '/api/stats/leaderboards']);
    jobs.push([u, 'matches', '/api/matches?limit=20'], [u, 'tables', '/api/tables']);
  }
  for (const g of pods) {
    const [member] = await sql`select user_id uid from group_members where group_id = ${g} limit 1`;
    if (!member) continue;
    const u = member.uid as string;
    for (const f of ['stats/global', 'stats/pod-highlights', 'stats/v2/rankings', 'stats/leaderboards', 'tables', 'matches']) jobs.push([u, f, `/api/${f}?group_id=${g}`]);
    jobs.push([u, 'stats/global', `/api/stats/global?limit=all&group_id=${g}`], [u, 'matches', `/api/matches?limit=100&offset=100&group_id=${g}`]);
    const both = (kind: string, a: string, b: string) => {
      for (const scope of ['all', '1v1']) for (const v of ['stats/matchup', 'stats/v2/matchup']) {
        jobs.push([u, v, `/api/${v}?entity_type=${kind}&entity_a_id=${a}&entity_b_id=${b}&scope=${scope}&scope_group_id=${g}`]);
      }
    };
    for (let i = 0; i < 6 && i + 1 < players.length; i++) both('player', players[i], players[i + 1]);
    for (let i = 0; i < 8; i++) both('deck', decks[i].id, decks[i + 1].id);
    for (let i = 0; i < 8; i++) if (decks[i].cmd !== decks[i + 1].cmd) both('commander', decks[i].cmd, decks[i + 1].cmd);
  }
  for (const p of players) jobs.push([me, 'stats/players/[id]', `/api/stats/players/${p}`], [me, 'stats/v2/players/[id]', `/api/stats/v2/players/${p}`]);
  for (const d of decks) {
    jobs.push([d.uid as string, 'stats/decks/[id]', `/api/stats/decks/${d.id}`], [d.uid as string, 'stats/v2/decks/[id]', `/api/stats/v2/decks/${d.id}`]);
    jobs.push([d.uid as string, 'decks/[id]/decklist', `/api/decks/${d.id}/decklist`]);
  }
  jobs.push([me, 'stats/global-aggregate', '/api/stats/global-aggregate'], [me, 'settings', '/api/settings'], [me, 'auth/session', '/api/auth/session']);
  for (const q of ['result=win', 'result=abandoned', 'win_condition=combo', `deck_id=${decks[0].id}`, `commander_id=${decks[0].cmd}`, `player_id=${players[0]}`]) jobs.push([me, 'matches', `/api/matches?${q}`]);

  const answers: Record<string, Json> = {};
  let bytes = 0;
  // One at a time: the harness meters one call at once.
  for (const [user, file, url] of jobs) {
    const r = await call(user, file, url);
    bytes += r.calls.reduce((n, c) => n + c.bytes, 0);
    let body: Json = null;
    try { body = JSON.parse(r.text) as Json; } catch { body = r.text; }
    answers[`${users.indexOf(user)} ${url}`] = { status: r.status, body };
  }
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, `${name}.answers.json`), JSON.stringify(answers));
  console.log(`${jobs.length} answers, ${(bytes / 1e6).toFixed(1)} MB from the database`);
}

function diff(oldFile: string, newFile: string) {
  const [a, b] = [oldFile, newFile].map((f) => JSON.parse(fs.readFileSync(path.resolve(OUT, f), 'utf8')) as Record<string, Json>);
  let same = 0;
  const bad: string[] = [];
  const statuses: Record<string, number> = {};
  for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const out: string[] = [];
    differences(a[key] ?? null, b[key] ?? null, key, out);
    const status = String((b[key] as { status?: Json } | undefined)?.status);
    statuses[status] = (statuses[status] ?? 0) + 1;
    if (out.length) bad.push(...out.slice(0, 6));
    else same++;
  }
  console.log(`${same} of ${Object.keys(a).length} answers are identical; statuses ${JSON.stringify(statuses)}`);
  for (const line of bad.slice(0, 80)) console.log(line);
  if (bad.length) process.exitCode = 1;
}

const [mode, x, y] = process.argv.slice(2);
if (mode === '--save' && x) save(x).catch((e) => { console.error((e as Error).message); process.exit(1); });
else if (mode === '--diff' && x && y) diff(x, y);
else console.error('Use --save <name> or --diff <old> <new>');

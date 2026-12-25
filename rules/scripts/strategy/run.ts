/**
 * Runs the decision tests (position.ts) and reports how often the computer plays what a strong player would,
 * by topic, with Smart AI off and on.
 *
 *   npx tsx rules/scripts/strategy/run.ts                     # all decks, both ways
 *   npx tsx rules/scripts/strategy/run.ts --only Y-07 --trace # one position, each step
 *   … --file henzie (positions/henzie*.ts only) --deck Yedora --plan off|on|both --plans plans.v1.json --bot old --set dev|held --json out.json
 *
 * `--shards 4`: in four processes. `--bot old`: the computer of an earlier commit, copied by old-bot.sh into scratch/ai-old.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { validatePlan, type GamePlan } from '../../ai/plan';
import { appDecks, tableDeckOf } from '../judge-sim/decks';
import { CURRENT, DECKS, keeps, play, TOPICS, type Bot, type DeckKey, type HandTest, type Position } from './position';

import { faults } from '../../ai/driver';
const args = process.argv.slice(2);
const opt = (k: string, d = '') => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const TRACE = args.includes('--trace');
const only = opt('only').split(',').filter(Boolean);

async function main() {
  const dir = path.join(__dirname, 'positions');
  const all: (Position | HandTest)[] = [];
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.ts') && x.startsWith(opt('file'))).sort()) { const m = await import(path.join(dir, f)); all.push(...(m.POSITIONS as Position[] ?? []), ...(m.HANDS as HandTest[] ?? [])); }
  const deck = opt('deck');
  // A third of the positions are held out: the changes to the computer were made without looking at them, so they tell
  // whether it got better or only learnt the others. (Y-03, Y-06 … and every third hand.)
  // (Round 2, ids with a digit before the dash, S2-01, C2-01…: written blind, scored once, then all used.)
  const held = (id: string) => !/^[A-Z]\d-/.test(id) && Number(/\d+$/.exec(id)?.[0] ?? 1) % 3 === 0;
  const set = opt('set', 'all');
  const list = all.filter((p) => (!deck || p.deck === deck) && (!only.length || only.includes(p.id)) && (set === 'all' || held(p.id) === (set === 'held')));
  let bot: Bot = CURRENT;
  let keep: unknown;
  if (opt('bot') === 'old') {
    const d = path.join(__dirname, '..', 'scratch', 'ai-old');
    const [pl, dr, mu, ty] = await Promise.all(['player', 'driver', 'mulligan', 'types'].map((f) => import(path.join(d, `${f}.ts`))));
    bot = { make: (seat, b, plan) => new pl.AiPlayer(seat, b, { plan, rng: ty.rngOf(1) }), step: dr.aiStep };
    keep = mu.keepable;
  }
  const planFile = path.join(__dirname, opt('plans', 'plans.json'));
  const raws = fs.existsSync(planFile) ? (JSON.parse(fs.readFileSync(planFile, 'utf8')) as Record<string, unknown>) : {};
  const plans = new Map<DeckKey, GamePlan | null>();
  for (const k of DECKS) {
    const raw = raws[k];
    const v = raw ? validatePlan(raw, tableDeckOf(appDecks().find((d) => d.commanders.some((c) => c.includes(k)))!).deck) : null;
    if (raw && !v) console.log(`${k}: the plan was rejected`);
    if (v?.unknown.length) console.log(`${k}: not in the deck: ${v.unknown.join(', ')}`);
    plans.set(k, v?.plan ?? null);
  }
  const which = opt('plan', 'both');
  const modes = (which === 'both' ? ['off', 'on'] : [which]) as ('off' | 'on')[];
  const rows: { id: string; deck: string; topic: string; title: string; expert: string; off?: boolean; on?: boolean; did: Record<string, string>; ms: number[] }[] = [];
  const say = (row: (typeof rows)[number]) => console.log(`${row.id.padEnd(6)} ${modes.map((m) => `${m}:${row[m] ? 'ok ' : 'NO '}`).join(' ')} [${row.topic}] ${row.title}${modes.some((m) => /^ERROR/.test(row.did[m] ?? '')) ? `  !! ${row.did[modes.find((m) => /^ERROR/.test(row.did[m] ?? ''))!].slice(0, 200)}` : ''}`);
  // `--shards n`: n processes, each its share of the positions.
  const shards = Number(opt('shards', '1')), [shard, of] = opt('shard', '0/1').split('/').map(Number);
  if (shards > 1) {
    const dirOut = fs.mkdtempSync(path.join(os.tmpdir(), 'positions-'));
    await Promise.all(Array.from({ length: shards }, (_, i) => new Promise<void>((ok) => {
      const f = path.join(dirOut, `${i}.json`);
      const c = spawn(process.execPath, [...process.execArgv, __filename, ...args.filter((x, j) => !['--shards', '--json'].includes(x) && !['--shards', '--json'].includes(args[j - 1])), '--shard', `${i}/${shards}`, '--json', f], { stdio: ['ignore', 'ignore', 'inherit'] });
      c.on('exit', () => { if (fs.existsSync(f)) rows.push(...JSON.parse(fs.readFileSync(f, 'utf8'))); else console.log(`!! part ${i} gave no result`); ok(); });
    })));
    rows.sort((x, y) => all.findIndex((p) => p.id === x.id) - all.findIndex((p) => p.id === y.id));
    rows.forEach(say);
  }
  for (const p of shards > 1 ? [] : list.filter((_, i) => i % of === shard)) {
    const row = { id: p.id, deck: p.deck, topic: p.topic as string, title: p.title, expert: p.expert, did: {} as Record<string, string>, ms: [] as number[] } as (typeof rows)[number];
    for (const m of modes) {
      const plan = m === 'on' ? plans.get(p.deck) ?? null : null;
      try {
        if ('hand' in p) { const k = keeps(p, plan, keep as never); row[m] = k === (p.expert === 'keep'); row.did[m] = k ? 'keep' : 'ship'; continue; }
        if (TRACE) console.log(`\n── ${p.id} (Smart AI ${m}) ${p.title}\n   expert: ${p.expert}`);
        const r = play(p, bot, plan, TRACE ? (l) => console.log('  ', l) : undefined);
        if (TRACE) console.log(r.s.dump());
        row[m] = !r.error && p.good(r);
        row.did[m] = `${r.error ? `ERROR ${r.error}; ` : ''}${r.words().join(' · ')}`;
        row.ms.push(...r.did.map((d) => d.ms));
      } catch (e) { row[m] = false; row.did[m] = `ERROR ${(e as Error).message}`; }
    }
    rows.push(row);
    say(row);
  }
  const pct = (xs: (boolean | undefined)[]) => { const v = xs.filter((x) => x !== undefined); return `${v.filter(Boolean).length}/${v.length}`; };
  console.log('\nby topic'.padEnd(16), modes.join('      '));
  for (const t of TOPICS) { const r = rows.filter((x) => x.topic === t); if (r.length) console.log(t.padEnd(14), modes.map((m) => pct(r.map((x) => x[m])).padEnd(8)).join(' ')); }
  for (const d of DECKS) { const r = rows.filter((x) => x.deck === d); if (r.length) console.log(d.padEnd(14), modes.map((m) => pct(r.map((x) => x[m])).padEnd(8)).join(' ')); }
  console.log('all'.padEnd(14), modes.map((m) => pct(rows.map((x) => x[m])).padEnd(8)).join(' '));
  const ms = rows.flatMap((r) => r.ms).sort((a, b) => a - b);
  if (ms.length) console.log(`decision and engine step, CPU ms: median ${ms[ms.length >> 1].toFixed(1)}, 95% ${ms[Math.floor(ms.length * 0.95)].toFixed(1)}, most ${ms[ms.length - 1].toFixed(0)}`);
  if (opt('json')) fs.writeFileSync(opt('json'), JSON.stringify(rows, null, 1));
}
process.on('exit', () => { if (faults.count) console.error(`!! ${faults.count} decisions threw; the last: ${faults.last.split('\n').slice(0, 4).join(' | ')}`); });
void main();

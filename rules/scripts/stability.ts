/**
 * The stability gate: plays seeded games between computers with every deck of the app (two seats and four) and fails
 * on any stall, stuck engine, exception, refused action of the computer, hidden information in what a seat is sent,
 * chance that isn't from the seed, anything the general checks find (docs/ENGINE_INVARIANTS.md), or game that comes out differently when played again in another process.
 *
 *   npx tsx rules/scripts/stability.ts                      # the gate: 300 games (200 with two seats, 100 with four), each twice
 *                                                           # and then every deck card through the coverage guard
 *   npx tsx rules/scripts/stability.ts --quick              # 24 games, about a minute
 *   npx tsx rules/scripts/stability.ts --four 0 --two 40 --seed 9001 --decks "Tokens,Elves"
 *   npx tsx rules/scripts/stability.ts --game 4-7012        # one game (seats-seed), step by step
 *
 * Flags: --two N, --four N, --seed N (7001: the first two-seat game; the four-seat ones start 1000 later), --turns2 40,
 * --has "A,B" (only the games with one of these decks in it, against all the others: a new deck's games),
 * --turns4 30, --shards 2 (processes at a time), --out file.json, --once (no second playing),
 * --deep 40 (the general checks that compare tables: one step in so many),
 * --no-census (without the coverage guard, which only the whole gate runs).
 * The exit code says whether it passed. What each game is checked for: rules/scripts/stability/game.ts and leaks.ts.
 *
 * Times: each step's is the smaller of its two playings, by processor time, so other programs count for little. The
 * budgets (rules/scripts/stability/budgets.ts) say what a phone can bear.
 *
 * Needs (gitignored, local): rules/data/generated/app-decks.json and the Scryfall oracle bulk file.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import RECORDS from '../data/records.json';
import { buildCatalog, type CouncilRecords } from '../engine/catalog';
import { appDecks, tableDeckOf } from './judge-sim/decks';
import { bundle, runBundled } from './stability/bundle';
import { DECISION_MS, ENGINE_MS } from './stability/budgets';
import { theGames, type Game } from './stability/games';
import { playGame, type GameResult, type StepTime } from './stability/game';
import { CHECKS, Watch } from './invariants';
import { KNOWN_SKIPS } from './invariants/secret';

const args = process.argv.slice(2);
const opt = (k: string, d: string) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const quick = args.includes('--quick');
const TWO = Number(opt('two', quick ? '16' : '200'));
const FOUR = Number(opt('four', quick ? '8' : '100'));
const SEED = Number(opt('seed', '7001'));
const SHARDS = Math.max(1, Math.min(3, Number(opt('shards', '2'))));
const TURNS: Record<number, number> = { 2: Number(opt('turns2', '40')), 4: Number(opt('turns4', '30')) };
/** Of the general checks that compare whole tables, one step in this many (they cost several steps each). */
const DEEP = Number(opt('deep', '40'));
const only = opt('decks', '').split(',').map((s) => s.trim()).filter(Boolean);

type Listed = ReturnType<typeof appDecks>[number];
const named = (d: Listed, names: string[]) => names.some((n) => d.name.toLowerCase() === n.toLowerCase() || d.commanders.some((c) => c.toLowerCase().includes(n.toLowerCase())));
const listed = appDecks().filter((d) => !only.length || named(d, only));
if (!listed.length) throw new Error('No such deck');
/** `--has "A,B"`: of the run's games, the ones one of these decks is in (new decks against all the others). */
const has = opt('has', '').split(',').map((s) => s.trim()).filter(Boolean);
const games = theGames(listed.length, TWO, FOUR, SEED).filter((g) => !has.length || g.decks.some((i) => named(listed[i], has)));

function play(g: Game, leaks: boolean, trace?: (l: string) => void): GameResult & { skips: string[] } {
  const decks = g.decks.map((i) => tableDeckOf(listed[i]));
  const catalog = buildCatalog(decks.map((s, seat) => ({ seat, defs: [...s.deck.commanders, ...s.deck.library.map((l) => l.def)] })), RECORDS as unknown as CouncilRecords);
  // What must hold after every step, whatever the cards (docs/ENGINE_INVARIANTS.md); the comparisons with a twin table one step in DEEP.
  const watch = leaks ? new Watch(catalog.behaviourOf, CHECKS.filter((c) => !c.whole || c.always), DEEP) : null, broken: GameResult['problems'] = [], skips: string[] = [];
  const r = playGame(decks.map((d) => d.deck), decks.map((d) => d.deck.name), catalog.behaviourOf, { seed: g.seed, maxTurns: TURNS[g.seats], leaks, trace,
    onStep: watch ? (before, events, after, at, action) => { for (const v of watch.step(before, action, events, after)) if (KNOWN_SKIPS.test(v.sort.replace(/^.*(?=asked or not: )/, ''))) skips.push(`${at}: ${v.sort}`); else if (broken.length < 50) broken.push({ kind: 'invariant', at, turn: after.turn, what: `${v.check} · ${v.sort}: ${v.what}` }); } : undefined });
  return { ...r, problems: [...r.problems, ...broken], skips };
}

type Row = GameResult & { skips: string[]; key: string; pass: number };

async function worker(): Promise<void> {
  const [shard, of] = opt('worker', '0/1').split('/').map(Number);
  // The second playing goes backwards and in the other process: nothing kept from the games before can agree by chance.
  const list = [...games.map((g, i) => ({ g, i, pass: 1 })), ...(args.includes('--once') ? [] : games.map((g, i) => ({ g, i: i + 1, pass: 2 })).reverse())].filter((x) => x.i % of === shard);
  // (Each game sent before the next begins: on a Mac a pipe is written only when the program lets go.)
  for (const { g, pass } of list) await new Promise<void>((sent) => { process.stdout.write(`${JSON.stringify({ ...play(g, pass === 1), key: `${g.seats}-${g.seed}`, pass } satisfies Row)}\n`, () => sent()); });
}

const pct = (sorted: number[], p: number) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] : 0);
const line = (list: number[]) => { const s = [...list].sort((a, b) => a - b); return `half under ${pct(s, 0.5).toFixed(0)} ms, 95% under ${pct(s, 0.95).toFixed(0)}, 99% under ${pct(s, 0.99).toFixed(0)}, longest ${(s[s.length - 1] ?? 0).toFixed(0)}`; };

async function main(): Promise<void> {
  if (opt('game', '')) {
    const [seats, seed] = opt('game', '').split('-').map(Number);
    const g = games.find((x) => x.seats === seats && x.seed === seed);
    if (!g) throw new Error('No such game in this run (same --two, --four, --seed as the run it is from)');
    const r = play(g, true, console.log);
    console.log(`${r.decks.join(' v ')}: ${r.end}, turn ${r.turns}, ${r.steps} steps`);
    for (const x of r.skips) console.log(`  known: ${x}`);
    for (const p of r.problems) console.log(`  ${p.kind} at step ${p.at}, turn ${p.turn}: ${p.what}`);
    return;
  }
  const from = Date.now();
  const cards = path.join(os.tmpdir(), `stability-cards-${process.pid}.jsonl`);
  const program = path.join(os.tmpdir(), `stability-${process.pid}.cjs`);
  bundle(__filename, program);
  const done = () => { for (const f of [cards, program]) fs.rmSync(f, { force: true }); };
  const tsx = path.join(process.cwd(), 'node_modules/.bin/tsx');
  if (!process.env.ORACLE_CARDS) { const r = spawnSync(tsx, [path.join(__dirname, 'slim-cards.ts'), cards], { stdio: ['ignore', 'ignore', 'inherit'] }); if (r.status) process.exit(1); }
  const rows: Row[] = [];
  const total = games.length * (args.includes('--once') ? 1 : 2);
  let failed = '';
  await Promise.all(Array.from({ length: SHARDS }, (_, k) => new Promise<void>((over) => {
    const child = runBundled(program, [...args, '--worker', `${k}/${SHARDS}`], ['--max-old-space-size=2048'], { env: { ORACLE_CARDS: process.env.ORACLE_CARDS ?? cards }, stdio: ['ignore', 'pipe', 'inherit'] });
    let rest = '';
    child.stdout!.on('data', (d: Buffer) => {
      rest += d.toString('utf8');
      const lines = rest.split('\n');
      rest = lines.pop()!;
      for (const l of lines) {
        const r = JSON.parse(l) as Row;
        rows.push(r);
        if (r.problems.length) console.log(`  ${r.key} (${r.decks.join(' v ')}): ${r.problems.length} problem${r.problems.length > 1 ? 's' : ''}, first: ${r.problems[0].kind}, turn ${r.problems[0].turn}: ${r.problems[0].what.slice(0, 240)}`);
        if (rows.length % 20 === 0) console.log(`… ${rows.length} of ${total} played, ${Math.round((Date.now() - from) / 1000)} s`);
      }
    });
    child.on('exit', (code) => { if (code) failed = `a process ended with ${code}`; over(); });
  })));
  done();

  // Same seed, same game.
  const first = rows.filter((r) => r.pass === 1), again = new Map(rows.filter((r) => r.pass === 2).map((r) => [r.key, r]));
  const different: string[] = [];
  for (const r of first) {
    const b = again.get(r.key);
    if (!b) continue;
    const at = r.chain.findIndex((x, i) => x !== b.chain[i]);
    if (at >= 0 || r.chain.length !== b.chain.length || r.final !== b.final) different.push(`${r.key} (${r.decks.join(' v ')}): ${at >= 0 ? `from step ${at}, turn ${r.times[at - 1]?.turn ?? '?'}` : 'only in the last table'}`);
  }
  const times: (StepTime & { key: string })[] = first.flatMap((r) => r.times.map((x, i) => { const y = again.get(r.key)?.times[i]; return { ...x, key: r.key, decide: Math.min(x.decide, y?.decide ?? x.decide), engine: Math.min(x.engine, y?.engine ?? x.engine) }; }));
  const kinds = ['stall', 'window', 'engine_stuck', 'exception', 'refused', 'leak', 'random', 'step_limit', 'invariant'] as const;
  const count = (k: string) => first.reduce((n, r) => n + r.problems.filter((p) => p.kind === k).length, 0);
  const ended = (seats: number, e: string) => first.filter((r) => r.key.startsWith(`${seats}-`) && r.end === e).length;
  console.log(`\nSTABILITY: ${first.length} games${again.size ? ', each played twice' : ''}, ${Math.round((Date.now() - from) / 1000)} s; ${new Set(first.flatMap((r) => r.decks)).size} decks; ${first.reduce((n, r) => n + r.turns, 0)} turns, ${times.length} steps of the computer`);
  for (const seats of [2, 4]) if (first.some((r) => r.key.startsWith(`${seats}-`))) console.log(`  ${seats} seats: ${ended(seats, 'win')} won, ${ended(seats, 'turn_limit')} at the turn limit (${TURNS[seats]}), ${first.filter((r) => r.key.startsWith(`${seats}-`)).length - ended(seats, 'win') - ended(seats, 'turn_limit')} ended by a fault`);
  console.log(`  ${kinds.map((k) => `${k.replace('_', ' ')} ${count(k)}`).join(', ')}, different when played again ${again.size ? different.length : 'not looked at'}`);
  console.log(`  questions skipped with nothing to choose, which the others can tell (known, the owner's list in docs/ENGINE_SECRETS.md): ${first.reduce((n, x) => n + x.skips.length, 0)}`);
  for (const d of different) console.log(`    ${d}`);
  console.log(`  largest board ${Math.max(...first.map((r) => r.maxPermanents))} permanents`);
  for (const [name, k, limit] of [['decision', 'decide', DECISION_MS], ['engine step', 'engine', ENGINE_MS]] as const) {
    console.log(`  ${name}: ${line(times.map((t) => t[k]))}; over ${limit} ms: ${times.filter((t) => t[k] > limit).length}`);
    for (const [lo, hi] of [[0, 30], [30, 60], [60, 100], [100, 200], [200, 1e9]]) { const list = times.filter((t) => t.permanents >= lo && t.permanents < hi); if (list.length) console.log(`     ${lo} to ${hi === 1e9 ? '…' : hi - 1} permanents (${list.length}): ${line(list.map((t) => t[k]))}`); }
    for (const t of [...times].sort((a, b) => b[k] - a[k]).slice(0, 5)) console.log(`     ${Math.round(t[k])} ms: ${t.key} turn ${t.turn} ${t.step}, ${t.permanents} permanents (${t.tokens} tokens), ${t.stack} on the stack, work ${t.work}: ${t.what}`);
  }
  if (opt('out', '')) fs.writeFileSync(opt('out', ''), JSON.stringify({ games: first.map(({ times: _t, chain: _c, ...r }) => r), different, times }));
  // Every deck card that resolved still does (the normal suite looks at one in ten).
  let lost = false;
  if (!quick && !args.some((a) => ['--no-census', '--decks', '--has', '--two', '--four'].includes(a))) {
    const at = Date.now();
    const r = spawnSync(path.join(process.cwd(), 'node_modules/.bin/jest'), ['engineCensus', '--maxWorkers=2', '--testTimeout=600000'], { env: { ...process.env, CENSUS: 'all' }, encoding: 'utf8', maxBuffer: 1 << 28 });
    lost = r.status !== 0;
    console.log(`  deck cards that still resolve: ${lost ? `NOT ALL\n${`${r.stdout}${r.stderr}`.slice(-6000)}` : 'all'}; ${/^Tests:.*$/m.exec(r.stderr)?.[0] ?? 'no summary'}, ${Math.round((Date.now() - at) / 1000)} s`);
  }
  const bad = failed || lost || first.length < games.length || different.length || first.some((r) => r.problems.length);
  console.log(bad ? `NOT PASSED${failed ? `: ${failed}` : ''}` : 'PASSED');
  process.exit(bad ? 1 : 0);
}

if (args.includes('--worker')) void worker(); else void main();

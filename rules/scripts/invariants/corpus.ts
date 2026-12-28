/**
 * The checks over everything there is to play (docs/ENGINE_INVARIANTS.md):
 *
 *   npx tsx rules/scripts/invariants/corpus.ts library                  # every game and scene of the replay library
 *   npx tsx rules/scripts/invariants/corpus.ts games --two 200 --four 100   # the stability gate's games
 *   npx tsx rules/scripts/invariants/corpus.ts focus --count 100 --seed 9001 # small decks whose cards keep meeting
 *   npx tsx rules/scripts/invariants/corpus.ts stages [r1-a …]          # the staged interactions of the audit
 *   npx tsx rules/scripts/invariants/corpus.ts seams                    # the seam scenes (docs/ENGINE_SEAMS.md)
 *
 * Flags: --only "log truth,priority", --deep (the checks that play steps again too), --out file.json, --show 3 (examples of each sort), --every 5 (of the deep checks, one step in five), --shards 2 (processes at a time, 3 at the most).
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { watchGame } from './playback';
import { files, readCards, readFile } from '../replay/library';
import { CHECKS, Watch, type Violation } from './index';
import { unhurried } from '../replay/record';
import { Tally } from './tally';
import RECORDS from '../../data/records.json';
import { buildCatalog, type CouncilRecords } from '../../engine/catalog';
import { smallGame } from './smallGame';
import { appDecks, tableDeckOf } from '../judge-sim/decks';
import { stageWatch } from '../audit/stage';
import { playRounds } from './rounds';
import { playGame } from '../stability/game';
import { theGames } from '../stability/games';
import { load, playScene } from '../seams/suite';
import { allCells } from '../matrix/cells';

const args = process.argv.slice(2), mode = args[0];
const opt = (k: string, d: string) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
// (By the start of a name: --only twins for all that compare.)
const only = opt('only', '').split(',').filter(Boolean);
const checks = CHECKS.filter((c) => (only.length ? only.some((o) => c.name.startsWith(o)) || (only.includes('twins') && !!c.deep) : args.includes('--deep') || !c.deep));
/** This process's part of the work, when several share it (`--shards 2` starts them). */
const [part, parts] = opt('shard', '0/1').split('/').map(Number);
const mine = (i: number) => i % parts === part;
const every = Number(opt('every', '1'));
const tally = new Tally(Number(opt('show', '3')));

function library(): void {
  let nth = 0;
  const cards = readCards(), named = args.slice(1).filter((a) => !a.startsWith('--') && files().some((f) => f.startsWith(a)));
  for (const f of files()) {
    if (named.length && !named.some((n) => f.startsWith(n))) continue;
    for (const g of readFile(f)) {
      // (A whole game is worth some thirty scenes: each kind is dealt out by itself.)
      if (!mine(g.head.table ? nth++ : files().indexOf(f))) continue;
      watchGame(g, cards, checks, every, (line, found, over) => tally.add(`${g.head.name}:${line}`, found, over));
    }
  }
}

/** The stability gate's games, played as it plays them. */
function games(): void {
  const listed = appDecks();
  const list = theGames(listed.length, Number(opt('two', '200')), Number(opt('four', '100')), Number(opt('seed', '7001')));
  list.forEach((g, i) => {
    if (!mine(i)) return;
    const decks = g.decks.map((x) => tableDeckOf(listed[x]));
    const { behaviourOf } = buildCatalog(decks.map((s, seat) => ({ seat, defs: [...s.deck.commanders, ...s.deck.library.map((l) => l.def)] })), RECORDS as unknown as CouncilRecords);
    const w = new Watch(behaviourOf, checks, every);
    playGame(decks.map((d) => d.deck), decks.map((d) => d.deck.name), behaviourOf, { seed: g.seed, maxTurns: g.seats === 2 ? 40 : 30, onStep: (before, events, after, at, action) => tally.add(`${g.seats}-${g.seed}:${at}`, w.step(before, action, events, after)) });
    tally.add(`${g.seats}-${g.seed}:end`, w.end(), true);
    if (i % 40 === part) console.error(`… game ${i} of ${list.length}, ${tally.all.reduce((n, x) => n + x.n, 0)} violations`);
  });
}

/**
 * Games of small decks: a dozen cards of one app deck, four of each, and lands that make every colour it needs. Those
 * cards meet each other over and over, which cards of a hundred-card deck hardly ever do.
 */
function focus(): void {
  const n = Number(opt('count', '100')), from = Number(opt('seed', '9001'));
  for (let i = 0; i < n; i++) {
    if (!mine(i)) continue;
    const { decks, behaviourOf } = smallGame(from + i);
    const w = new Watch(behaviourOf, checks, every);
    const r = playGame(decks, decks.map((d) => d.name), behaviourOf, { seed: from + i, maxTurns: 24, onStep: (before, events, after, at, action) => tally.add(`f-${from + i}:${at}`, w.step(before, action, events, after)) });
    tally.add(`f-${from + i}:end`, w.end(), true);
    for (const p of r.problems) tally.add(`f-${from + i}:${p.at}`, [{ check: 'the game itself', sort: p.kind, what: p.what }]);
    if (i % 20 === part) console.error(`… small game ${i} of ${n}, ${tally.all.reduce((k, x) => k + x.n, 0)} violations`);
  }
}

/** Lines of what was wrong with the run itself: a check that had nothing to look at must not read as one that found nothing. */
const wrong: string[] = [];

/** The audit's staged interactions, each round's scripts (./rounds.ts). */
function stages(): void {
  const byRound = new Map<string, { scenes: number; steps: number; views: number; seats: number }>();
  for (const r of playRounds(args.slice(1).filter((a) => /^[rR]\d/.test(a)), checks, every, tally, { ...(parts > 1 ? { mine } : {}), onFile: (x) => console.error(`${x.file}: ${x.scenes} scenes, ${x.steps} steps, ${x.views} seats' tables (up to ${x.seats} seats)`) })) {
    wrong.push(...r.broken.map((b) => `${r.file}: ${b}`));
    const k = r.file.split('-')[0], n = byRound.get(k) ?? { scenes: 0, steps: 0, views: 0, seats: 0 };
    byRound.set(k, { scenes: n.scenes + r.scenes, steps: n.steps + r.steps, views: n.views + r.views, seats: Math.max(n.seats, r.seats) });
  }
  for (const [k, n] of byRound) console.log(`${k}: ${n.scenes} scenes, ${n.steps} steps, ${n.views} seats' tables (up to ${n.seats} seats)`);
}

/** The staged seam scenes, and the matrix. */
function seams(what: 'scenes' | 'matrix'): void {
  const watches = new Map<object, Watch>(), print = console.log;
  let steps = 0, sense = 0;
  stageWatch.step = (s, before, a, events, after) => {
    let w = watches.get(s);
    // (The matrix puts its cards there by hand, in the middle too: where they are isn't counted.)
    if (!w) watches.set(s, w = new Watch(s.behaviourOf, what === 'matrix' ? checks.filter((c) => c.name !== 'one zone each') : checks, every));
    steps++;
    tally.add(`${s.id}:${s.steps}`, unhurried(() => w!.step(before, a, events, after)));
  };
  const one = (i: number, id: string, play: () => unknown) => { if (!mine(i)) return; const was = steps, r = play() as { na?: string } | undefined; for (const w of watches.values()) tally.add(`${id}:end`, unhurried(() => w.end()), true); watches.clear(); if (r?.na) sense++; else if (steps === was) wrong.push(`${id}: no step was played`); };
  console.log = () => {};
  try { if (what === 'matrix') allCells().forEach((c, i) => one(i, `cell ${i}`, () => c.play())); else load().forEach((d, i) => one(i, d.id, () => playScene(d))); } finally { console.log = print; delete stageWatch.step; }
  if (sense) console.log(`${sense} of them make no sense, and say why (nothing to play)`);
}

async function main(): Promise<void> {
  for (const o of only) if (o !== 'twins' && !CHECKS.some((c) => c.name.startsWith(o))) throw new Error(`--only ${o}: there is no such check`);
  if (!checks.length) throw new Error('no check is left to run');
  const from = Date.now(), shards = Math.min(3, Number(opt('shards', '1')));
  if (shards > 1) {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'invariants-'));
    await Promise.all(Array.from({ length: shards }, (_, k) => new Promise<void>((over, bad) => {
      const rest = args.filter((a, i) => !['--shards', '--out'].includes(a) && !['--shards', '--out'].includes(args[i - 1]));
      spawn(path.join(process.cwd(), 'node_modules/.bin/tsx'), [__filename, ...rest, '--shard', `${k}/${shards}`, '--quiet', '--out', path.join(tmp, `${k}.json`)], { stdio: ['ignore', 'ignore', 'inherit'] })
        .on('exit', (code) => (code ? bad(new Error(`a part ended with ${code}`)) : over()));
    })));
    for (let k = 0; k < shards; k++) tally.merge(JSON.parse(fs.readFileSync(path.join(tmp, `${k}.json`), 'utf8')));
    fs.rmSync(tmp, { recursive: true, force: true });
  } else if (mode === 'library') library();
  else if (mode === 'games') games();
  else if (mode === 'focus') focus();
  else if (mode === 'stages') stages();
  else if (mode === 'seams') seams('scenes');
  else if (mode === 'matrix') seams('matrix');
  else throw new Error('library, games, focus, stages, seams or matrix');
  if (!args.includes('--quiet')) tally.print();
  console.log(`${Math.round((Date.now() - from) / 1000)} s`);
  // (A part of several may have none of its own; the whole may not.)
  if (!tally.steps && parts === 1) wrong.push('not one step was played: nothing was checked');
  if (wrong.length) { for (const w of wrong.slice(0, 40)) console.error(`NOT CHECKED ${w}`); process.exitCode = 1; }
  if (opt('out', '')) fs.writeFileSync(path.resolve(opt('out', '')), JSON.stringify({ steps: tally.steps, all: tally.all }, null, 1));
}
void main();
export type { Violation };

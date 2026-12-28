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
      watchGame(g, cards, checks, every, (line, found) => tally.add(`${g.head.name}:${line}`, found));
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
    for (const p of r.problems) tally.add(`f-${from + i}:${p.at}`, [{ check: 'the game itself', sort: p.kind, what: p.what }]);
    if (i % 20 === part) console.error(`… small game ${i} of ${n}, ${tally.all.reduce((k, x) => k + x.n, 0)} violations`);
  }
}

/** The audit's staged interactions: each round's scripts, as they were played (what they print is dropped). */
async function stages(seams: 'scenes' | 'matrix' | null = null): Promise<void> {
  const dir = path.join(process.cwd(), 'rules/scripts/audit/rounds'), named = args.slice(1).filter((a) => /^r\d/.test(a));
  const watches = new WeakMap<object, Watch>(), print = console.log;
  stageWatch.step = (s, before, a, events, after) => {
    let w = watches.get(s);
    // (The matrix puts its cards there by hand, in the middle too: where they are isn't counted.)
    if (!w) watches.set(s, w = new Watch(s.behaviourOf, seams === 'matrix' ? checks.filter((c) => c.name !== 'one zone each') : checks, every));
    tally.add(`${s.id}:${s.steps}`, unhurried(() => w!.step(before, a, events, after)));
  };
  console.log = () => {};
  if (seams === 'matrix') { try { allCells().forEach((c, i) => { if (mine(i)) c.play(); }); } finally { console.log = print; stageWatch.step = undefined; } return; }
  if (seams) { try { load().forEach((d, i) => { if (mine(i)) playScene(d); }); } finally { console.log = print; stageWatch.step = undefined; } return; }
  // (A round's script takes ids from the command line: this program's own words would leave it none to play.)
  process.argv.length = 2; delete process.env.ONLY;
  try { for (const f of fs.readdirSync(dir).filter((x) => /^r\d.*\.ts$/.test(x) && (!named.length || named.some((n) => x.startsWith(n)))).sort().filter((_, i) => mine(i))) { await import(path.join(dir, f)); console.error(f); } } finally { console.log = print; }
}

async function main(): Promise<void> {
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
  else if (mode === 'stages') await stages();
  else if (mode === 'seams') await stages('scenes');
  else if (mode === 'matrix') await stages('matrix');
  else throw new Error('library, games, focus, stages, seams or matrix');
  if (!args.includes('--quiet')) tally.print();
  console.log(`${Math.round((Date.now() - from) / 1000)} s`);
  if (opt('out', '')) fs.writeFileSync(path.resolve(opt('out', '')), JSON.stringify({ steps: tally.steps, all: tally.all }, null, 1));
}
void main();
export type { Violation };

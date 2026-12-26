/**
 * The checks over everything there is to play (docs/ENGINE_INVARIANTS.md):
 *
 *   npx tsx rules/scripts/invariants/corpus.ts library                  # every game and scene of the replay library
 *   npx tsx rules/scripts/invariants/corpus.ts games --two 200 --four 100   # the stability gate's games
 *   npx tsx rules/scripts/invariants/corpus.ts focus --count 100 --seed 9001 # small decks whose cards keep meeting
 *   npx tsx rules/scripts/invariants/corpus.ts stages [r1-a …]          # the staged interactions of the audit
 *
 * Flags: --only "log truth,priority", --deep (the checks that play steps again too), --out file.json, --show 3 (examples of each sort), --every 5 (of the deep checks, one step in five), --shards 2 (processes at a time, 3 at the most).
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { rulesStep } from '@/rules/engine/live';
import { apply } from '@/game/core';
import { rngOf } from '@/rules/ai/types';
import { patched, bare, type LogEntry } from '@/components/table/soloLogFormat';
import type { TableState } from '@/game/types';
import { behaviourOfGame, files, logOf, readCards, readFile } from '../replay/library';
import { unhurried } from '../replay/record';
import { CHECKS, Watch, type Violation } from './index';
import { Tally } from './tally';
import RECORDS from '../../data/records.json';
import { buildCatalog, type CouncilRecords } from '../../engine/catalog';
import { appDecks, defOf, oracleCards, tableDeckOf } from '../judge-sim/decks';
import { stageWatch } from '../audit/stage';
import { playGame } from '../stability/game';
import { theGames } from '../stability/games';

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
      const behaviourOf = behaviourOfGame(g, cards), log = logOf(g, cards), w = new Watch(behaviourOf, checks, every);
      let t = log.header.table as TableState, base = t;
      g.entries.forEach((e: LogEntry, i) => {
        if (e.k === 'do' || e.k === 'ev') {
          const r = e.k === 'do' && !e.ev ? unhurried(() => rulesStep(t, e.a!, behaviourOf, rngOf(e.seed ?? 0))) : { events: e.ev ?? [] };
          const after = r.events.reduce(apply, t);
          tally.add(`${g.head.name}:${i + 2}`, unhurried(() => w.step(t, e.k === 'do' ? e.a! : null, r.events, after)));
          t = after;
        } else w.jump();
        if (e.key) { const exact = patched(e.key.from === 'start' ? (bare(log.header.table as TableState) as TableState) : base, e.key.diff) as TableState; base = exact; if (e.k !== 'do' && e.k !== 'ev') t = exact; }
      });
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
  const listed = appDecks(), n = Number(opt('count', '100')), from = Number(opt('seed', '9001')), tower = oracleCards().get('Command Tower')!;
  for (let i = 0; i < n; i++) {
    if (!mine(i)) continue;
    const rng = rngOf(from + i), seats = i % 4 === 3 ? 3 : 2;
    const decks = Array.from({ length: seats }, (_, k) => {
      const d = tableDeckOf(listed[(i * 7 + k * (3 + (i % 11))) % listed.length]), spells = d.deck.library.filter((l) => !/\bLand\b/.test(l.def.typeLine ?? '') || (l.def.typeLine ?? '').includes('//')), lands = d.deck.library.filter((l) => !spells.includes(l) && !/Basic/.test(l.def.typeLine ?? ''));
      const some = (list: typeof spells, m: number) => { const left = [...list]; return Array.from({ length: Math.min(m, left.length) }, () => left.splice(Math.floor(rng() * left.length), 1)[0]); };
      const cards = [...some(spells, 13).map((c) => ({ ...c, quantity: 4 })), ...some(lands, 6).map((c) => ({ ...c, quantity: 2 })), { def: defOf(tower), quantity: 26 }];
      return { ...d.deck, library: cards };
    });
    const { behaviourOf } = buildCatalog(decks.map((d, seat) => ({ seat, defs: [...d.commanders, ...d.library.map((l) => l.def)] })), RECORDS as unknown as CouncilRecords);
    const w = new Watch(behaviourOf, checks, every);
    const r = playGame(decks, decks.map((d) => d.name), behaviourOf, { seed: from + i, maxTurns: 24, onStep: (before, events, after, at, action) => tally.add(`f-${from + i}:${at}`, w.step(before, action, events, after)) });
    for (const p of r.problems) tally.add(`f-${from + i}:${p.at}`, [{ check: 'the game itself', sort: p.kind, what: p.what }]);
    if (i % 20 === part) console.error(`… small game ${i} of ${n}, ${tally.all.reduce((k, x) => k + x.n, 0)} violations`);
  }
}

/** The audit's staged interactions: each round's scripts, as they were played (what they print is dropped). */
async function stages(): Promise<void> {
  const dir = path.join(process.cwd(), 'rules/scripts/audit/rounds'), named = args.slice(1).filter((a) => /^r\d/.test(a));
  const watches = new WeakMap<object, Watch>(), print = console.log;
  stageWatch.step = (s, before, a, events, after) => {
    let w = watches.get(s);
    if (!w) watches.set(s, w = new Watch(s.behaviourOf, checks, every));
    tally.add(`${s.id}:${s.steps}`, unhurried(() => w!.step(before, a, events, after)));
  };
  console.log = () => {};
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
  else throw new Error('library, games, focus or stages');
  if (!args.includes('--quiet')) tally.print();
  console.log(`${Math.round((Date.now() - from) / 1000)} s`);
  if (opt('out', '')) fs.writeFileSync(path.resolve(opt('out', '')), JSON.stringify({ steps: tally.steps, all: tally.all }, null, 1));
}
void main();
export type { Violation };

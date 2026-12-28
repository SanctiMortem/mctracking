/**
 * The replay library (rules/scripts/replay/library.ts): recorded games the engine must play again to the same table.
 *
 *   npx tsx rules/scripts/replay-library.ts                        # check every game and scene
 *   npx tsx rules/scripts/replay-library.ts check two-7003         # one of them
 *   npx tsx rules/scripts/replay-library.ts coverage               # which cards and mechanics they exercise
 *   npx tsx rules/scripts/replay-library.ts accept "704.5k: why"   # a rule was fixed: write the games it changed again
 *                                          [names…] [--records]    #   (--records: with the cards' records of today)
 *   npx tsx rules/scripts/replay-library.ts candidates --dir D --two 80 --four 40 --shard 0/2   # record games to choose from
 *   npx tsx rules/scripts/replay-library.ts check --dir D          # check a larger set, kept outside the repository
 *   npx tsx rules/scripts/replay-library.ts choose --dir D --ms 12000 --kb 2500   # the library made anew from them
 *   TAP_SCENES=/tmp/tap.jsonl npx jest -c rules/scripts/replay/tap.config.js judgesLayers liveTriggers … --maxWorkers=2
 *   npx tsx rules/scripts/replay-library.ts scenes --from /tmp/tap.jsonl [--more /tmp/more.jsonl]   # the scenes, from the rules tests' own tables (of `more`, those that add a mechanic)
 *
 * The policy: `check` failing is a change in how the game goes. Either the engine is wrong (fix it), or a rule was
 * fixed: then `accept` with the reason. It shows for each game where it parts and what is different, keeps everything
 * up to there, plays the recorded actions on while the engine still takes them (the computer decides from the first
 * one it refuses), and adds the reason and those lines to CHANGES.md, to be read with the change it belongs to.
 *
 * `candidates` and `choose` need the local card data (as rules/scripts/stability.ts); the rest needs nothing.
 */
import fs from 'node:fs';
import path from 'node:path';

import { apply } from '@/game/core';
import type { TableState } from '@/game/types';
import RECORDS from '@/rules/data/records.json';
import { buildCatalog, type CouncilRecords } from '@/rules/engine/catalog';
import { rulesStep, snapshotOf } from '@/rules/engine/live';
import type { BehaviourOf } from '@/rules/engine/run';
import { rngOf } from '@/rules/ai/types';
import { appDecks, tableDeckOf } from './judge-sim/decks';
import { behaviourOfGame, fileOf, files, keptDef, LIBRARY, logOf, readCards, readFile, startTable, writeCards, writeFile, type Cards, type Game, type GameHead } from './replay/library';
import { Coverage, possible } from './replay/coverage';
import { playOn, unhurried, Writer } from './replay/record';
import { scenesFrom } from './replay/scenes';
import { replayLog, type Difference } from './solo-log/replay';

const args = process.argv.slice(2);
const opt = (k: string, d: string) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const words = args.filter((a, i) => !a.startsWith('--') && !(args[i - 1] ?? '').startsWith('--') || args[i - 1] === '--records');
const dir = opt('dir', LIBRARY);
const what = words[0] ?? 'check';

/** Where a game parts from its record, in words: what was being done, and what came out different. */
function saysOf(g: Game, d: Difference): string {
  const e = g.entries[d.at];
  const a = e?.a as { kind?: string; seat?: number } | undefined;
  return `turn ${d.turn}, ${d.step || '-'}, line ${d.at + 2}${a ? ` (${a.kind}${a.seat !== undefined ? `, seat ${a.seat}` : ''})` : ''}: ${d.what}${d.backAt !== undefined ? `; back on course at line ${d.backAt + 2}` : ''}`;
}

/** The records of today for the cards of the library, in place of the ones kept with it. */
function withRecords(cards: Cards): { cards: Cards; changed: string[] } {
  const out: Cards = {}, changed: string[] = [];
  const by = RECORDS as unknown as CouncilRecords;
  for (const [id, c] of Object.entries(cards)) {
    const now = by[id] ? buildCatalog([{ seat: 0, defs: [c.def] }], by).behaviourOf(id) : c.behaviour; // (one the reader read keeps that: its words aren't here)
    out[id] = { ...c, behaviour: now };
    if (JSON.stringify(now) !== JSON.stringify(c.behaviour)) changed.push(c.def.name);
  }
  return { cards: out, changed };
}

/** The games asked for by name (all of them otherwise), with the file each is in. */
const wanted = (names: string[]) => files(dir).flatMap((file) => readFile(file, dir).map((g) => ({ file, g }))).filter((x) => !names.length || names.some((n) => x.g.head.name === n || fileOf(n) === x.file));

function check(): void {
  const cards = readCards(dir), games = wanted(words.slice(1));
  let bad = 0;
  const from = performance.now();
  for (const { g } of games) {
    const r = unhurried(() => replayLog(logOf(g, cards), behaviourOfGame(g, cards)));
    if (r.differences.length) { bad++; console.log(`DIFFERENT ${g.head.name} (${g.head.about})`); for (const d of r.differences.slice(0, 5)) console.log(`   ${saysOf(g, d)}`); }
  }
  const moved = withRecords(cards).changed;
  console.log(`${games.length - bad} of ${games.length} play again to the same table (${Math.round(performance.now() - from)} ms)${moved.length ? `; ${moved.length} cards have another record today than the one kept here (accept … --records takes them in)` : ''}`);
  process.exit(bad || !games.length ? 1 : 0);
}

/** Processor time, so that a busy computer doesn't make the games look longer. */
const cpu = () => { const u = process.cpuUsage(); return (u.user + u.system) / 1000; };
function coverageOf(games: Game[], cards: Cards) {
  const each = games.map((g) => {
    const of = behaviourOfGame(g, cards), c = new Coverage(of);
    let ms = 0, last = cpu(), prev: TableState | null = null, prevAction: { kind: string } | null = null, maxPermanents = 0;
    const r = unhurried(() => replayLog(logOf(g, cards), of, { onEntry: (e, _i, before) => { ms += cpu() - last; if (prev) c.see(before, prevAction); maxPermanents = Math.max(maxPermanents, ...[before.players.reduce((n, p) => n + p.zones.battlefield.length, 0)]); prev = before; prevAction = (e.a as { kind: string } | undefined) ?? null; last = cpu(); } }));
    c.see(r.state, prevAction);
    return { g, c, ms, turns: r.state.turn, maxPermanents, same: !r.differences.length };
  });
  return each;
}

function coverage(): void {
  const cards = readCards(dir);
  const each = coverageOf(wanted([]).map((x) => x.g), cards);
  const all = possible(Object.values(cards).map((c) => c.behaviour));
  const got = new Set(each.flatMap((x) => [...x.c.mechanics])), played = new Set(each.flatMap((x) => [...x.c.cards]));
  for (const x of each) console.log(`${x.g.head.name.padEnd(28)} ${String(x.g.entries.length).padStart(5)} steps, turn ${String(x.turns).padStart(2)}, up to ${String(x.maxPermanents).padStart(3)} permanents, ${String(x.c.cards.size).padStart(3)} cards, ${String(x.c.mechanics.size).padStart(3)} mechanics, ${Math.round(x.ms)} ms  ${x.g.head.about}`);
  console.log(`\n${each.length} games and scenes, ${each.reduce((n, x) => n + x.g.entries.length, 0)} steps, ${Math.round(each.reduce((n, x) => n + x.ms, 0))} ms of replay`);
  console.log(`cards played: ${Object.keys(cards).filter((id) => played.has(id)).length} of the ${Object.keys(cards).length} in these decks`);
  const groups = [...new Set([...all].map((m) => m.split(' ')[0]))].sort();
  for (const k of groups) {
    const of = [...all].filter((m) => m.startsWith(`${k} `)), missing = of.filter((m) => !got.has(m)).map((m) => m.slice(k.length + 1)).sort();
    console.log(`${k}: ${of.length - missing.length} of ${of.length}${missing.length ? `; not yet: ${missing.join(', ')}` : ''}`);
  }
  console.log(`questions asked: ${[...got].filter((m) => m.startsWith('question ')).map((m) => m.slice(9)).sort().join(', ')}`);
}

/** The games of `candidates`: every deck in turn, two and four seats, from their own seeds. */
function candidates(): void {
  const decks = appDecks(), two = Number(opt('two', '70')), four = Number(opt('four', '35')), seed = Number(opt('seed', '5001'));
  const [shard, of] = opt('shard', '0/1').split('/').map(Number);
  const list = [
    ...Array.from({ length: two }, (_, g) => { const a = g % decks.length; return { seats: 2, seed: seed + g, decks: [a, (a + 1 + (Math.floor(g / decks.length) * 13 + 3) % (decks.length - 1)) % decks.length] }; }),
    ...Array.from({ length: four }, (_, g) => ({ seats: 4, seed: seed + 1000 + g, decks: [0, 1, 2, 3].map((k) => (g * 4 + k * (1 + Math.floor((g * 4) / decks.length)) + 1) % decks.length) })),
  ].filter((_, i) => i % of === shard);
  for (const x of list) {
    const sim = x.decks.map((i) => tableDeckOf(decks[i]).deck);
    const catalog = buildCatalog(sim.map((d, seat) => ({ seat, defs: [...d.commanders, ...d.library.map((l) => l.def)] })), RECORDS as unknown as CouncilRecords);
    const cards: Cards = {};
    for (const d of sim) for (const def of [...d.commanders, ...d.library.map((l) => l.def)]) cards[def.id] ??= { def: keptDef(def), behaviour: catalog.behaviourOf(def.id) };
    const head: GameHead = {
      name: `${x.seats === 2 ? 'two' : 'four'}-${x.seed}`, seed: x.seed, about: sim.map((d) => d.commanders.map((c) => c.name.split(',')[0]).join(' and ')).join(' v '),
      seats: sim.map((d, i) => ({ name: `Seat ${'ABCD'[i]}`, commanders: d.commanders.map((c) => c.id), library: d.library.map((l) => [l.def.id, l.quantity] as [string, number]) })),
    };
    const start = startTable(head, cards), w = new Writer(start);
    const g: Game = { head, entries: w.entries };
    const end = playOn(start, behaviourOfGame(g, cards), w, { seed: x.seed, maxTurns: x.seats === 2 ? 22 : 24 });
    const own = path.join(dir, head.name);
    writeCards(cards, own);
    console.log(`${head.name}: ${w.entries.length} steps, turn ${end.turn}, ${Math.round(writeFile(fileOf(head.name), [g], own) / 1024)} KB  ${head.about}`);
  }
}

/** The library made anew: the candidates that add most for the time they take to play again, until the limits. */
function choose(): void {
  const limitMs = Number(opt('ms', '12000')), limitKb = Number(opt('kb', '2500'));
  const all = fs.readdirSync(dir).filter((n) => fs.existsSync(path.join(dir, n, 'cards.json.gz'))).map((n) => {
    const own = path.join(dir, n), cards = readCards(own), [g] = readFile(fileOf(n), own);
    const [x] = coverageOf([g], cards);
    return { n, g, cards, ms: x.ms, kb: fs.statSync(path.join(own, `${n}.jsonl.gz`)).size / 1024, has: new Set([...x.c.mechanics, ...[...x.c.cards].map((c) => `card ${c}`)]), same: x.same, four: g.head.seats.length > 2 };
  });
  // (One recorded before the engine changed is no record of what it does now.)
  const old = all.filter((x) => !x.same);
  if (old.length) console.log(`left out, the engine plays them differently now: ${old.map((x) => x.n).join(', ')}`);
  const got = new Set<string>(), chosen: typeof all = [];
  // A mechanic nobody has shown yet is worth ten cards.
  const worth = (x: (typeof all)[number]) => [...x.has].reduce((n, k) => n + (got.has(k) ? 0 : k.startsWith('card ') ? 1 : 10), 0);
  let ms = 0, kb = 0;
  // (Four seats take longer for what they add, and are what is played: half of the time is theirs first.)
  const take = (from: typeof all, until: number) => {
    for (;;) {
      const left = from.filter((x) => x.same && !chosen.includes(x) && ms + x.ms <= until && kb + x.kb <= limitKb);
      const best = left.map((x) => ({ x, v: worth(x) / (x.ms + 100) })).sort((p, q) => q.v - p.v)[0];
      if (!best || worth(best.x) < 5) return;
      chosen.push(best.x); ms += best.x.ms; kb += best.x.kb;
      for (const k of best.x.has) got.add(k);
    }
  };
  take(all.filter((x) => x.four), limitMs / 2);
  take(all, limitMs);
  const cards: Cards = {};
  for (const x of chosen) Object.assign(cards, x.cards);
  for (const f of files(LIBRARY)) if (/^(two|four)-/.test(f)) fs.rmSync(path.join(LIBRARY, f));
  writeCards(cards, LIBRARY);
  for (const x of chosen) writeFile(fileOf(x.n), [x.g], LIBRARY);
  console.log(`${chosen.length} of ${all.length} chosen (${chosen.filter((x) => x.four).length} with four seats), ${Math.round(ms)} ms to play again, ${Math.round(kb)} KB, ${Object.keys(cards).length} cards; all the candidates together would show ${new Set(all.flatMap((x) => [...x.has])).size} mechanics and cards, these ${got.size}`);
}

/** Plays the recorded actions again as the engine is now; the computer goes on from the first it refuses. */
function again(g: Game, cards: Cards, of: BehaviourOf): { game: Game; by: 'actions' | 'computer'; at: number } {
  const start = startTable(g.head, cards), w = new Writer(start), log = logOf(g, cards);
  let t = start;
  const at = unhurried(() => {
    for (const [i, e] of g.entries.entries()) {
      let events = e.ev;
      // (An answer to a question that isn't asked any more: left out, and the game goes on.)
      if (e.k === 'do' && e.a!.kind === 'answer' && !snapshotOf(t)?.pending && !snapshotOf(t)?.stuck) continue;
      if (e.k === 'do') {
        const r = rulesStep(t, e.a!, of, rngOf(e.seed ?? 0));
        if (r.error || snapshotOf(t)?.stuck) return i;
        events = r.events;
      }
      try { t = (events ?? []).reduce(apply, t); } catch { return i; }
      // (A scene that goes on with another table, set by its test: that very table again.)
      if (e.k === 'resume') t = replayLog(log, of, { until: i + 1 }).state;
      const { fp: _f, key: _k, t: _t, st: _s, ...plain } = e;
      w.add(plain, t, e.k === 'resume');
    }
    return -1;
  });
  if (at < 0) w.end(t);
  else playOn(t, of, w, { seed: g.head.seed, maxTurns: g.head.seats.length > 2 ? 24 : 22, maxSteps: Math.max(20, g.entries.length - at) });
  return { game: { head: g.head, entries: w.entries }, by: at < 0 ? 'actions' : 'computer', at };
}

function accept(): void {
  const reason = words[1];
  if (!reason || !/\s/.test(reason)) throw new Error('Say why the games may change: accept "the reason, in a few words" [names…]');
  const kept = readCards(dir), { cards, changed } = args.includes('--records') ? withRecords(kept) : { cards: kept, changed: [] };
  const games = wanted(words.slice(2)), lines: string[] = [];
  for (const file of new Set(games.map((x) => x.file))) {
    let touched = false;
    const all = readFile(file, dir).map((g) => {
      if (!games.some((x) => x.g.head.name === g.head.name)) return g;
      const of = behaviourOfGame(g, cards);
      const r = unhurried(() => replayLog(logOf(g, cards), of));
      if (!r.differences.length) return g;
      touched = true;
      const next = again(g, cards, of);
      lines.push(`- ${g.head.name} (${g.head.about}): ${r.differences.length} difference${r.differences.length > 1 ? 's' : ''}; ${next.by === 'actions' ? 'the recorded actions still stand' : `the computer plays on from line ${next.at + 2}`}`, ...r.differences.slice(0, 3).map((d) => `  - ${saysOf(g, d)}`));
      return next.game;
    });
    if (touched) writeFile(file, all, dir);
  }
  if (args.includes('--records')) writeCards(cards, dir);
  if (!lines.length) { console.log(`Nothing to accept: every game plays again to the same table${changed.length ? `; ${changed.length} records taken in` : ''}`); return; }
  const text = `\n## ${new Date().toISOString().slice(0, 10)}: ${reason}\n\n${changed.length ? `Records taken in: ${changed.join(', ')}.\n\n` : ''}${lines.join('\n')}\n`;
  fs.appendFileSync(path.join(dir, 'CHANGES.md'), text);
  console.log(text);
}

/** The scenes of the rules tests, from what they were seen doing (replay/tap.config.js). */
function scenes(): void {
  const from = opt('from', '');
  const { games, left } = scenesFrom(from.split(','));
  // `--more`: of these only the scenes that show a mechanic neither the games nor the scenes before them do.
  if (opt('more', '')) {
    const cards = readCards(dir);
    const got = new Set([...coverageOf(files(dir).filter((f) => /^(two|four)-/.test(f)).flatMap((f) => readFile(f, dir)), cards), ...coverageOf(games, {})].flatMap((x) => [...x.c.mechanics]));
    const before = got.size, more = scenesFrom(opt('more', '').split(','));
    for (const x of coverageOf(more.games, {}).sort((a, b) => b.c.mechanics.size - a.c.mechanics.size)) {
      if ([...x.c.mechanics].every((m) => got.has(m))) continue;
      games.push(x.g);
      for (const m of x.c.mechanics) got.add(m);
    }
    console.log(`${before} mechanics, ${got.size} with ${games.length} scenes`);
  }
  const size = writeFile('scenes.jsonl.gz', games);
  console.log(`${games.length} scenes, ${games.reduce((n, g) => n + g.entries.length, 0)} steps, ${Math.round(size / 1024)} KB${left.length ? `; left out: ${left.join('; ')}` : ''}`);
}

const DO: Record<string, () => void> = { check, coverage, candidates, choose, accept, scenes };
if (!DO[what]) { console.error(`Unknown: ${what}. One of ${Object.keys(DO).join(', ')}`); process.exit(1); }
DO[what]();

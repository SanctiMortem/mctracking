/** One step of a recorded game, for looking into a violation: `npx tsx rules/scripts/invariants/step.ts two-5050:152 [context]`. */
import { apply } from '@/game/core';
import { describe } from '@/game/describe';
import { rngOf } from '@/rules/ai/types';
import { rulesStep, snapshotOf } from '@/rules/engine/live';
import { patched, bare, type LogEntry } from '@/components/table/soloLogFormat';
import type { TableState } from '@/game/types';
import { behaviourOfGame, files, logOf, readCards, readFile } from '../replay/library';
import { unhurried } from '../replay/record';

import RECORDS from '../../data/records.json';
import { buildCatalog, type CouncilRecords } from '../../engine/catalog';
import { appDecks, tableDeckOf } from '../judge-sim/decks';
import { smallGame } from './smallGame';
import { playGame } from '../stability/game';
import { theGames } from '../stability/games';

export function stepAt(name: string, line: number, each: (t: TableState, e: LogEntry, events: import('@/game/types').TableEvent[], after: TableState, behaviourOf: import('@/rules/engine/run').BehaviourOf, at: number) => void): void {
  const cards = readCards();
  for (const f of files()) {
    for (const g of readFile(f)) {
      if (g.head.name !== name) continue;
      const behaviourOf = behaviourOfGame(g, cards), log = logOf(g, cards);
      let t = log.header.table as TableState, base = t;
      g.entries.forEach((e: LogEntry, i) => {
        if (i + 2 > line) return;
        if (e.k === 'do' || e.k === 'ev') {
          const r = e.k === 'do' && !e.ev ? unhurried(() => rulesStep(t, e.a!, behaviourOf, rngOf(e.seed ?? 0))) : { events: e.ev ?? [] };
          const after = r.events.reduce(apply, t);
          each(t, e, r.events, after, behaviourOf, i + 2);
          t = after;
        }
        if (e.key) { const exact = patched(e.key.from === 'start' ? (bare(log.header.table as TableState) as TableState) : base, e.key.diff) as TableState; base = exact; if (e.k !== 'do' && e.k !== 'ev') t = exact; }
      });
    }
  }
}
/** The same for a game of the stability gate ("4-8100:344"): it is played from its seed up to there. */
export function gameStepAt(seats: number, seed: number, line: number, each: (t: TableState, a: unknown, events: import('@/game/types').TableEvent[], after: TableState, behaviourOf: import('@/rules/engine/run').BehaviourOf, at: number) => void): void {
  if (!seats) {
    const small = smallGame(seed);
    playGame(small.decks, small.decks.map((d) => d.name), small.behaviourOf, { seed, maxTurns: 24, maxSteps: line + 2, onStep: (b, events, after, at, action) => { if (at <= line) each(b, action, events, after, small.behaviourOf, at); } });
    return;
  }
  const listed = appDecks(), g = theGames(listed.length, 200, 100, 7001).find((x) => x.seats === seats && x.seed === seed)!;
  const decks = g.decks.map((x) => tableDeckOf(listed[x]));
  const { behaviourOf } = buildCatalog(decks.map((s, seat) => ({ seat, defs: [...s.deck.commanders, ...s.deck.library.map((l) => l.def)] })), RECORDS as unknown as CouncilRecords);
  playGame(decks.map((d) => d.deck), decks.map((d) => d.deck.name), behaviourOf, { seed, maxTurns: seats === 2 ? 40 : 30, maxSteps: line + 2, onStep: (b, events, after, at, action) => { if (at <= line) each(b, action, events, after, behaviourOf, at); } });
}
if (process.argv[1]?.endsWith('step.ts')) {
  const [name, at] = process.argv[2].split(':'), back = Number(process.argv[3] ?? 3);
  const show = (t: TableState, a: unknown, events: import('@/game/types').TableEvent[], after: TableState, _b: unknown, i: number) => {
    if (i <= Number(at) - back) return;
    console.log(`\n${i}: ${JSON.stringify(a)}   turn ${t.turn} ${t.step}, ${t.players[t.activeSeat].name}`);
    let u = t;
    for (const x of events) { if (x.type !== 'rules') console.log(`  log: ${describe(u, x)}   ${JSON.stringify(x)}`); u = apply(u, x); }
    const s = snapshotOf(after);
    for (const n of s?.recent ?? []) console.log(`  note: ${n}`);
    for (const x of s?.stack.items ?? []) console.log(`  stack: [${t.players[x.controller].name}] ${x.source.name}: ${x.text}`);
    if (s?.pending) console.log(`  ? ${t.players[s.pending.seat].name}: ${s.pending.text}  ${JSON.stringify(s.private[String(s.pending.seat)]?.question)?.slice(0, 500)}`);
    console.log(`  priority ${s?.stack.priority}, passed ${s?.stack.passed}`);
  };
  const g = /^([24f])-(\d+)$/.exec(name);
  if (g) gameStepAt(Number(g[1]) || 0, Number(g[2]), Number(at), show);
  else stepAt(name, Number(at), (t, e, events, after, b, i) => show(t, e.k === 'do' ? e.a : e.k, events, after, b, i));
}

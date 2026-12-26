/**
 * The library's scenes: the tables and actions of the rules tests (layers, copies, triggers, replacement effects, casting),
 * as tapSetup.ts wrote them down, one scene per test. The cards are the tests' made-up ones, with what the reader made
 * of them. A test that sets its table by hand between two steps gives a line that says so (`resume`, the exact table).
 */
import fs from 'node:fs';

import { apply } from '@/game/core';
import type { TableEvent, TableState } from '@/game/types';
import type { CardBehaviour } from '@/rules/behaviour/types';
import { bare } from '@/components/table/soloLogFormat';
import type { RulesAction } from '@/rules/engine/live';
import { replayLog } from '../solo-log/replay';
import { behaviourOfGame, bones, logOf, type Game } from './library';
import { unhurried, Writer } from './record';

interface Tapped { file: string; test: string; before: TableState; action: RulesAction; events: TableEvent[]; rolled: boolean; behaviours: Record<string, CardBehaviour | null> }

const plainOf = (t: TableState): TableState => {
  const b = bare(t);
  return JSON.parse(JSON.stringify({ ...b, defs: Object.fromEntries(Object.entries(b.defs).map(([id, d]) => [id, { ...d, oracleText: bones(d.oracleText), faces: d.faces?.map((f) => ({ ...f, oracleText: bones(f.oracleText) })) ?? null }])) })) as TableState;
};

export function scenesFrom(files: string[]): { games: Game[]; left: string[] } {
  const by = new Map<string, Tapped[]>();
  for (const f of files) for (const l of fs.readFileSync(f, 'utf8').split('\n')) {
    if (!l) continue;
    const x = JSON.parse(l) as Tapped;
    const k = `${x.file}: ${x.test}`;
    (by.get(k) ?? by.set(k, []).get(k)!).push(x);
  }
  const games: Game[] = [], left: string[] = [];
  const numbers = new Map<string, number>();
  for (const [about, steps] of [...by].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const start = plainOf(steps[0].before), w = new Writer(start);
    const file = steps[0].file, n = (numbers.get(file) ?? 0) + 1;
    numbers.set(file, n);
    let t = start;
    for (const s of steps) {
      const before = plainOf(s.before);
      if (JSON.stringify(before) !== JSON.stringify(plainOf(t))) { t = before; w.add({ k: 'resume' }, t, true); }
      t = s.events.reduce(apply, t);
      // (Dice given by the test can't be had from a seed: what they made is kept.)
      w.add(s.rolled ? { k: 'ev', ev: s.events } : { k: 'do', a: s.action }, t);
    }
    w.end(t);
    const known = Object.fromEntries(steps.flatMap((s) => Object.entries(s.behaviours)).filter(([id]) => !id.startsWith('token:'))) as Record<string, CardBehaviour>;
    const g: Game = { head: { name: `${file}-${n}`, seed: 1, about, seats: start.players.map((p) => ({ name: p.name, commanders: [], library: [] })), table: start, behaviours: known }, entries: w.entries };
    if (!g.entries.some((e) => e.k === 'do')) { left.push(`${about} (no step of the engine)`); continue; }
    const r = unhurried(() => replayLog(logOf(g, {}), behaviourOfGame(g, {})));
    if (r.differences.length) { left.push(`${about} (${r.differences[0].what})`); continue; }
    games.push(g);
  }
  return { games, left };
}

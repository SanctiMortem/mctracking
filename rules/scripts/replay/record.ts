/** Plays a game (or goes on from where one stands) with the computer in every seat, as a log the library keeps. */
import { startEvents } from '@/game/actions';
import { apply } from '@/game/core';
import type { TableState } from '@/game/types';
import { bare, diff, fingerprint, type LogEntry } from '@/components/table/soloLogFormat';
import { aiStep, waitingOn } from '@/rules/ai/driver';
import { AiPlayer } from '@/rules/ai/player';
import { rngOf } from '@/rules/ai/types';
import { BUDGET } from '@/rules/engine/budget';
import { gameEnded, rulesStep, snapshotOf, type RulesAction } from '@/rules/engine/live';
import type { BehaviourOf } from '@/rules/engine/run';

/** Nothing cut short by the clock: only the pauses for work done, the same on every machine. */
export function unhurried<T>(fn: () => T): T {
  const was = BUDGET.ms;
  BUDGET.ms = 3_600_000;
  try { return fn(); } finally { BUDGET.ms = was; }
}

/** Writes the lines of a log: a fingerprint after every step, the exact table (as a difference) at each new turn and at the end. */
export class Writer {
  readonly entries: LogEntry[] = [];
  private base: TableState;
  private turn = -1;
  constructor(start: TableState) { this.base = start; }
  add(e: LogEntry, after: TableState, last = false): void {
    const line: LogEntry = { ...e, t: after.turn, st: after.step ?? after.phase, fp: fingerprint(after) };
    if (after.turn !== this.turn || last) { this.turn = after.turn; line.key = this.key(after); }
    this.entries.push(line);
  }
  private key(t: TableState) { const now = JSON.parse(JSON.stringify(bare(t))) as TableState; const d = diff(this.base, now); this.base = now; return { from: 'last' as const, diff: d }; }
  /** The exact table at the very end, when the last line has none. */
  end(t: TableState): void { const l = this.entries[this.entries.length - 1]; if (l && !l.key) l.key = this.key(t); }
}

export interface PlayOn { seed: number; maxTurns: number; maxSteps?: number; /** After each step: the table, what was done, the engine's milliseconds. */ onStep?: (t: TableState, action: RulesAction | null, ms: number) => void }

/** Seeds of the steps: one for each, from the game's. */
export const stepSeed = (seed: number, step: number): number => (Math.imul(seed ^ 0x9e3779b9, 31) + Math.imul(step + 1, 0x85ebca6b)) >>> 0;
/** Dice that know whether they were used. */
export function dice(seed: number) { const r = rngOf(seed); const d = { seed, used: false, rng: () => { d.used = true; return r(); } }; return d; }

/** Play from `t` (a table just created is dealt first) until the game ends or passes `maxTurns`. */
export function playOn(t: TableState, behaviourOf: BehaviourOf, w: Writer, o: PlayOn): TableState {
  return unhurried(() => {
    const players = t.players.map((p) => new AiPlayer(p.seat, behaviourOf, { rng: rngOf(o.seed * 31 + p.seat) }));
    if (!t.seq) { const ev = startEvents(t, rngOf(o.seed)); t = ev.reduce(apply, t); w.add({ k: 'ev', ev }, t); }
    const from = w.entries.length;
    for (let n = 0; n < (o.maxSteps ?? 5000); n++) {
      if (gameEnded(t) || t.players.filter((p) => !p.lost).length <= 1 || t.turn > o.maxTurns || snapshotOf(t)?.stuck) break;
      let d = dice(stepSeed(o.seed, from + n));
      let action: RulesAction | null = null, events;
      if (t.phase === 'playing' && !t.rules) {
        action = { kind: 'start', flow: 'auto' };
        const r = rulesStep(t, action, behaviourOf, d.rng);
        if (r.error) throw new Error(r.error);
        events = r.events;
      } else {
        const seat = waitingOn(t);
        if (seat === null) break;
        const step = aiStep(t, seat, players[seat], behaviourOf, d.rng);
        if (!step) break;
        action = step.action;
        events = step.events;
        // As it will be done again: on its own, with fresh dice.
        if (action) { d = dice(d.seed); const from0 = performance.now(); events = rulesStep(t, action, behaviourOf, d.rng).events; o.onStep?.(t, null, performance.now() - from0); }
      }
      t = events.reduce(apply, t);
      w.add(action ? { k: 'do', a: action, ...(d.used ? { seed: d.seed } : {}) } : { k: 'ev', ev: events }, t);
      o.onStep?.(t, action, 0);
    }
    w.end(t);
    return t;
  });
}

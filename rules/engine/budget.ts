/**
 * A work budget for one engine step, so a loop the engine can't get out of (two triggers feeding
 * each other, a replacement that keeps applying, an auto-pass that never ends, a huge "repeat N
 * times") stops with a clear error instead of freezing the phone.
 *
 * `withBudget` runs one step; inside it, every engine loop calls `tick('what it is doing')`. A loop
 * that goes round too often, or a step that runs too long, throws `EngineStuck`, which the step
 * (rules/engine/live.ts) turns into "The rules engine got stuck on …: continue by hand". Outside a
 * step (drawing the board) `tick` does nothing.
 */

export class EngineStuck extends Error {
  constructor(public what: string) {
    super(`The rules engine got stuck on ${what}`);
    this.name = 'EngineStuck';
  }
}

/** How much one step may do: rounds of any one loop, and time (Hermes on a phone runs this code many times slower than node). */
export const BUDGET = { rounds: 20000, ms: 8000, /** The auto-pass hands priority back once a step has run this long (`tired`). */ pauseMs: 4000 };

interface Budget { started: number; deadline: number; rounds: Map<string, number>; checks: number; limit: number }
let active: Budget | null = null;

/** Run one engine step under a budget. */
export function withBudget<T>(fn: () => T, opts: { ms?: number; rounds?: number } = {}): T {
  const prev = active;
  active = { started: Date.now(), deadline: Date.now() + (opts.ms ?? BUDGET.ms), rounds: new Map(), checks: 0, limit: opts.rounds ?? BUDGET.rounds };
  try {
    return fn();
  } finally {
    active = prev;
  }
}

/** One round of an engine loop: throws `EngineStuck` when the step has done too much. */
export function tick(what: string): void {
  const b = active;
  if (!b) return;
  const n = (b.rounds.get(what) ?? 0) + 1;
  b.rounds.set(what, n);
  if (n > b.limit) throw new EngineStuck(what);
  if ((++b.checks & 31) === 0 && Date.now() > b.deadline) throw new EngineStuck(what);
}

/** Has this step run for half its time? A long pile of triggers then stops between two of them, with priority given as usual, and the next pass goes on. */
export function tired(): boolean {
  return !!active && Date.now() - active.started >= BUDGET.pauseMs;
}

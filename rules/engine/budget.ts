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

/**
 * How much one step may do: rounds of any one loop, and time (Hermes on a phone runs this code many times slower than node).
 *
 * `work` is the measure without a clock, for the table server (on Cloudflare the time may stand still while code runs):
 * each item resolved off the stack counts the permanents on the battlefield, since most of a resolution is reading the
 * board again. It never stops the engine; automatic passing pauses at a share of it, as with the time (`budgetUsed`).
 * Half of it is well over All Will Be One with 120 triggers (14,520) and every recorded ordinary turn (under 16,000);
 * a Scute Swarm landing on 156 to 529 permanents takes six steps instead of one of 14 seconds. A script that raises `ms` so nothing is cut short raises this too.
 */
export const BUDGET = {
  rounds: 20000, ms: 8000, work: 50000,
  /**
   * 117.4: at which share a long pile of triggers stops between two of them, with priority given as usual: to the
   * active player, to another player, and while an answer already given is still to be used further on.
   */
  pause: { active: 0.5, other: 0.7, answer: 0.9 },
};

interface Budget { from: number; deadline: number; rounds: Map<string, number>; checks: number; limit: number; work: number }
let active: Budget | null = null;

/** Run one engine step under a budget. */
export function withBudget<T>(fn: () => T, opts: { ms?: number; rounds?: number } = {}): T {
  const prev = active;
  const from = Date.now();
  active = { from, deadline: from + (opts.ms ?? BUDGET.ms), rounds: new Map(), checks: 0, limit: opts.rounds ?? BUDGET.rounds, work: 0 };
  try {
    return fn();
  } finally {
    active = prev;
  }
}

/** This much work was done in the step (`BUDGET.work`). */
export function worked(n: number): void {
  if (active) active.work += n;
}

/** How much of the step's time or work is used, whichever is more (1 = all, 0 outside a step): what can stop halfway stops before the limit. */
export function budgetUsed(): number {
  return active ? Math.max((Date.now() - active.from) / Math.max(1, active.deadline - active.from), active.work / BUDGET.work) : 0;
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

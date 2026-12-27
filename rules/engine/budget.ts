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
 * board again. It never stops the engine; automatic passing pauses at a share of it, as with the time (`budgetOver`).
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
  /**
   * The same by the clock comes at this part of those shares (not `answer`): nothing on the screen answers while a step
   * runs, so a pile stops after two seconds. At half of `ms`, four, it passed for a table that takes no taps any more.
   */
  pauseClock: 0.5,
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
    lastWork = active.work;
    active = prev;
  }
}

let lastWork = 0;
/** The work (`BUDGET.work`) of the step that ended last, for the scripts that measure. */
export const workDone = (): number => lastWork;

/** This much work was done in the step (`BUDGET.work`). */
export function worked(n: number): void {
  if (active) active.work += n;
}

let cuts = 0;
/**
 * How many times so far the clock, not the work done, stopped a step or part of it. Such a step comes out differently
 * on a faster machine: what keeps a record of it (components/table/soloLog.ts) keeps its events, not only the action.
 */
export const clockCuts = (): number => cuts;

/** Is more than this share of the step's time or work used (1 = all; never outside a step)? What can stop halfway stops then, before the limit. */
export function budgetOver(share: number, /** The share of the time, when it isn't the same. */ clock = share): boolean {
  if (!active) return false;
  if (active.work / BUDGET.work > share) return true;
  if ((Date.now() - active.from) / Math.max(1, active.deadline - active.from) <= clock) return false;
  cuts++;
  return true;
}

/** Look ahead without counting (the board in the middle of a resolution): the loop that asks for it counts, and says what it is doing. */
export function uncounted<T>(fn: () => T): T {
  const was = active;
  active = null;
  try { return fn(); } finally { active = was; }
}

/** One round of an engine loop: throws `EngineStuck` when the step has done too much. */
export function tick(what: string): void {
  const b = active;
  if (!b) return;
  const n = (b.rounds.get(what) ?? 0) + 1;
  b.rounds.set(what, n);
  if (n > b.limit) throw new EngineStuck(what);
  if ((++b.checks & 31) === 0 && Date.now() > b.deadline) { cuts++; throw new EngineStuck(what); }
}

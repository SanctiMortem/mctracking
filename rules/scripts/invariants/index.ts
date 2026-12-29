/**
 * The watch over a game: told every step, it says what doesn't hold (docs/ENGINE_INVARIANTS.md). One per game.
 *
 *   const w = new Watch(behaviourOf);
 *   w.step(before, action, events, after)   // → violations of this step
 */
import { apply } from '@/game/core';
import type { TableEvent, TableState } from '@/game/types';
import type { RulesAction } from '@/rules/engine/live';
import type { BehaviourOf } from '@/rules/engine/run';
import { lastingEnds, nothingDangles } from './lasting';
import { logTruth, noGhosts, nothingSilent, stepOf } from './log';
import { combatSteps, priority, rememberActor } from './priority';
import { sba } from './sba';
import { manaHasColor, newObject, typesTogether } from './objects';
import { layout, triggerOrder } from './order';
import { goesOn, handIsAnswer, questionTruth, takenBack } from './questions';
import { faceDownNamed, lastingIsSaid, lineForChange, saysWhatFollows } from './sentences';
import { chanceSecret, choiceSecret, maskedValues, placeSecret } from './secret';
import { TWINS } from './twin';
import { byHand, freshMemory, type Check, type Memory, type Step, type Violation } from './types';
import { wayOn } from './wayOn';
import { readable } from './words';
import { commanderHome, zones } from './zones';

export const CHECKS: Check[] = [goesOn, logTruth, noGhosts, nothingSilent, zones, commanderHome, sba, lastingEnds, nothingDangles, priority, readable, combatSteps, typesTogether, newObject, manaHasColor, ...TWINS, choiceSecret, placeSecret, chanceSecret, maskedValues, triggerOrder, layout, questionTruth, handIsAnswer, takenBack, saysWhatFollows, lastingIsSaid, faceDownNamed, lineForChange, wayOn];
export type { Check, Violation } from './types';

/** Which steps a check looks at when it looks at one in so many: its own, by its name, so that no other check moves them (one put in the middle of the list once moved all after it, 29 December 2026). */
export const startOf = (name: string): number => [...name].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 1_000_003, 7);
export const looksAt = (name: string, step: number, every: number): boolean => every <= 1 || (step * 7 + startOf(name)) % every === 0;

export class Watch {
  private memory: Memory = freshMemory();
  private last: Step | null = null;
  constructor(readonly behaviourOf: BehaviourOf, readonly checks: Check[] = CHECKS, /** Of the deep checks, only one step in this many (each its own steps): for a quick look. */ readonly every = 1) {}
  /** The table was set by hand (a scene goes on from another one): what was remembered of it no longer counts. */
  jump(): Violation[] { const out = this.end(); this.reset(); return out; }
  /** The scene or game is over: what a check was still waiting for is judged now. A run that leaves this out lets the last steps of every scene go unread. */
  end(): Violation[] {
    const s = this.last, out: Violation[] = [];
    this.last = null;
    if (s) for (const c of this.checks) if (c.end) {
      try { c.end(s, (sort, what) => out.push({ check: c.name, sort, what }), this.memory); }
      catch (err) { out.push({ check: c.name, sort: 'the check itself fell over', what: (err as Error).stack?.split('\n').slice(0, 4).join(' | ') ?? String(err) }); }
    }
    return out;
  }
  private reset(): void { this.memory = { ...freshMemory(), byHand: this.memory.byHand }; }
  step(before: TableState, action: RulesAction | null, events: TableEvent[], after?: TableState): Violation[] {
    const tables = [before];
    for (const e of events) tables.push(apply(tables[tables.length - 1], e));
    const s = stepOf({ before, action, events, after: after ?? tables[tables.length - 1], behaviourOf: this.behaviourOf, tables });
    if (byHand(action) && action) this.memory.byHand = true;
    rememberActor(s, this.memory);
    const out: Violation[] = [];
    for (const c of this.checks) {
      if (c.deep && !c.whole && !looksAt(c.name, this.memory.steps, this.every)) continue;
      try { c.run(s, (sort, what) => out.push({ check: c.name, sort, what }), this.memory); }
      catch (err) { out.push({ check: c.name, sort: 'the check itself fell over', what: (err as Error).stack?.split('\n').slice(0, 4).join(' | ') ?? String(err) }); }
    }
    this.memory.steps++; this.last = s;
    return out;
  }
}

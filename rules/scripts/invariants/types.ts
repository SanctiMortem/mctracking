/**
 * General checks of the rules engine (docs/ENGINE_INVARIANTS.md): what has to hold after every step of any game,
 * whatever the cards. Nothing here knows a card. A check reads the table before the step, the events, and the table
 * after it, and says in words what doesn't hold.
 */
import type { SeatId, TableEvent, TableState } from '@/game/types';
import { snapshotOf, type RulesAction, type RulesSnapshot } from '@/rules/engine/live';
import type { BehaviourOf } from '@/rules/engine/run';

export interface Step {
  before: TableState;
  /** What was asked of the engine; null: events that came from elsewhere (the deal, a scene set by hand). */
  action: RulesAction | null;
  events: TableEvent[];
  after: TableState;
  behaviourOf: BehaviourOf;
  /** The table before each event, and after the last (`events.length + 1` of them). */
  tables: TableState[];
  was: RulesSnapshot | null;
  now: RulesSnapshot | null;
}

export interface Violation {
  /** Which check (a name of docs/ENGINE_INVARIANTS.md). */
  check: string;
  /** What doesn't hold, in words, with the names of the cards. */
  what: string;
  /** The same for every violation of one kind: how a run of thousands is grouped. */
  sort: string;
}
export type Report = (sort: string, what: string) => void;

export interface Check {
  name: string;
  /** What it asserts, in a line. */
  asserts: string;
  rules: string;
  /** Costs more than a few milliseconds a step (it plays steps again). */
  deep?: boolean;
  /** It remembers what came before: it can't leave steps out. */
  whole?: boolean;
  /** The stability gate's games run it too, in every step it is about (they leave the other `whole` checks to games.ts and the library). */
  always?: boolean;
  run: (s: Step, say: Report, memory: Memory) => void;
  /** The scene or game is over, at this step: what the check was still waiting to see. */
  end?: (s: Step, say: Report, memory: Memory) => void;
}

/** What the checks remember from one step of a game to the next. */
export interface Memory {
  /** Turn an effect with a duration was first seen, by its number in the overlay. */
  since: Map<string, number>;
  /** Who may have priority though it isn't the active player's: the one who acted last (117.3c). */
  actor: SeatId | null;
  /** Cards each player owned as the watching began, tokens left out. */
  owned?: Record<number, number>;
  /** Commanders lying in a graveyard or in exile whose owner has been asked (or that were there from the start). */
  asked: Set<string>;
  /** A move by hand happened: what the table allows then isn't the engine's word. */
  byHand: boolean;
  /** What each seat has been shown (rules/scripts/stability/leaks.ts). */
  leaks?: unknown;
  /** Cards whose face everybody has seen since they last left a hand or library. */
  faces?: Set<string>;
  /** The table before the spell or ability now being announced. */
  start?: TableState;
  /** This combat had attackers declared (508.8). */
  attacked?: boolean;
  /** What each thing on the stack is about, and which of those permanents left the battlefield since it was put there (400.7). */
  about?: Map<string, { on: Set<string>; left: Set<string> }>;
  steps: number;
}
export const freshMemory = (): Memory => ({ since: new Map(), actor: null, asked: new Set(), byHand: false, steps: 0 });

export const snap = snapshotOf;
export const fieldOf = (t: TableState): string[] => t.players.flatMap((p) => p.zones.battlefield);
/** A card's name for a report: what it is and what it looks like. */
export const nameIn = (t: TableState, iid: string): string => {
  const c = t.cards[iid];
  if (!c) return iid;
  const own = t.defs[c.defId]?.name ?? c.defId;
  const as = c.copyOf && c.copyOf !== c.defId ? ` as a copy of ${t.defs[c.copyOf]?.name ?? c.copyOf}` : '';
  return `${own}${as}${c.faceDown ? ' (face down)' : ''}${c.faceIndex ? ' (back face)' : ''}`;
};
/** Nothing is being asked, nothing waits: a player has priority, so state-based actions have been carried out (704.3). */
export const atRest = (s: Step): boolean => {
  const n = s.now;
  return !!n && !n.pending && !n.stuck && !n.sbaHeld && s.after.phase === 'playing' && n.stack.priority !== null && !n.stack.stepEnded && !n.stack.mustOrder.length && s.after.players.filter((p) => !p.lost).length > (s.after.players.length > 1 ? 1 : 0);
};
/** A step made by hand (a card dragged, a fix): what it says happened is the player's word. */
export const byHand = (a: RulesAction | null): boolean => !a || ['manual', 'by_hand', 'fix', 'modify', 'exile_top', 'let_play', 'put_ability', 'stop'].includes(a.kind);

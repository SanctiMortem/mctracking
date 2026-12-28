/**
 * For scripts and tests only (the coverage census, rules/scripts/census/): told what the engine resolves as it
 * happens, so "this ability really ran" is seen, not guessed from a lack of notes. Nothing sets it in the app.
 */
import type { Effect } from '../behaviour/types';
import type { StackItem } from './stack';

export const watch: {
  /** An item began to resolve, and how it came out (asked again after each answer). */
  resolving?: (item: StackItem, outcome: string, manual: string[]) => void;
  /** One instruction is being carried out (608.2c). */
  effect?: (item: StackItem, effect: Effect) => void;
  /** A question is asked whose answer settles something that comes after it, and there are no words for that. */
  unsaid?: (question: { text: string; kind: string }, later: Effect[]) => void;
  /** A triggered mana ability (605.1b), which never uses the stack, added its mana. */
  mana?: (sourceIid: string, face: number, index: number) => void;
} = {};

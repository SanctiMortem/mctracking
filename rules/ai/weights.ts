/**
 * Difficulty levels of the built-in opponent, as weight sets (types.ts `Weights`). Only "normal"
 * is offered on the phone today. "easy" and "hard" are sketches of where the dials go: an easy
 * opponent plays random legal moves more often and develops slower; a hard one would trade more
 * readily and keep less back. Adding a level = adding a set here and a choice in the picker.
 */
import type { Weights } from './types';

export const NORMAL: Weights = {
  randomness: 0,
  skipDevelop: 0,
  manaValue: 1,
  commander: 3,
  body: 0.25,
  ramp: 4,
  rampUntil: 6,
  removal: 2,
  wipeMargin: 3,
  tradeRatio: 1,
  safetyLife: 0,
  chumpLife: 6,
  maxActionsPerWindow: 24,
};

/** Not offered yet. */
export const EASY: Weights = { ...NORMAL, randomness: 0.6, skipDevelop: 0.35, tradeRatio: 0.6, chumpLife: 2 };

/** Not offered yet. */
export const HARD: Weights = { ...NORMAL, tradeRatio: 1.3, safetyLife: 4, chumpLife: 8 };

export type Difficulty = 'easy' | 'normal' | 'hard';

export const WEIGHTS: Record<Difficulty, Weights> = { easy: EASY, normal: NORMAL, hard: HARD };

/**
 * "This much mana" (what a source makes, what floats): up to 4 of a symbol are drawn as icons, 5 or more as one icon
 * and "×N". Never for a printed cost ({2}{G}{G}), which stays as printed. Drawn by PoolPips (ManaPips.tsx).
 */
import { MANA_KEYS, type ManaKey, type ManaPool } from '@/rules/engine/mana';

import { tw } from './words';

/** This many of one symbol, and more, are one icon and a count. */
export const MANY_MANA = 5;

export interface ManaRun { k: ManaKey; n: number; /** One icon and "×n". */ grouped: boolean }

/** An amount by symbol, in WUBRG order, then colourless, then "any colour". */
export const manaRuns = (pool: ManaPool | undefined): ManaRun[] =>
  MANA_KEYS.flatMap((k) => { const n = pool?.[k] ?? 0; return n > 0 ? [{ k, n, grouped: n >= MANY_MANA }] : []; });

/** The amount inside a line of words, for ManaText: "{W}{W} {G}×12" ("✶" for any colour). */
export const manaAmountText = (pool: ManaPool | undefined): string =>
  manaRuns(pool).map(({ k, n, grouped }) => { const s = k === 'any' ? '✶' : `{${k}}`; return grouped ? `${s}×${n}` : s.repeat(n); }).join(' ');

/** One run for a screen reader: "12 green mana". */
export const manaRunWords = ({ k, n }: Pick<ManaRun, 'k' | 'n'>): string => tw(`pips.${n === 1 ? 'one' : 'many'}.${k}`, { n });

/** The whole amount for a screen reader: "2 white mana, 12 green mana". */
export const manaAmountWords = (pool: ManaPool | undefined): string => manaRuns(pool).map(manaRunWords).join(', ');

/** Mana written out symbol by symbol ("{G}{G}{G}{G}{G}{W}"), its long runs counted: "{G}×5 {W}". Only for amounts, never for a cost. */
export const groupSymbols = (text: string): string =>
  text.replace(/(\{[WUBRGC]\})\1{4,}(?=(\{)?)/g, (run, s: string, more?: string) => `${s}×${run.length / s.length}${more ? ' ' : ''}`);

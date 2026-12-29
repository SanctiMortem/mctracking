/**
 * More mana floating than a cost takes (118.3a): the player taps what they spend. One rule wherever mana is paid: a tap on
 * mana spends it. The engine says every way to pay (`SpendAsk`); a pip that belongs to none of them can't be tapped.
 */
import type { ManaPool } from '@/rules/engine/mana';
import { wayOf, type SpendAsk } from '@/rules/engine/manaLeft';

/** Each mana there is, one id each: "W0", "W1", "G0". */
export const unitsOf = (s: SpendAsk): { id: string; k: string }[] => s.have.flatMap(([k, n]) => Array.from({ length: n }, (_, i) => ({ id: `${k}${i}`, k })));
const kindOf = (id: string) => id.replace(/\d+$/, '');
const counts = (s: SpendAsk, ids: string[]) => s.have.map(([k]) => ids.filter((x) => kindOf(x) === k).length);
/** Can these still be part of a payment? */
const fits = (s: SpendAsk, ids: string[]) => { const n = counts(s, ids); return s.ways.some((w) => w.every((x, i) => x >= n[i])); };

/** Spent whatever is chosen (the white mana for a {W}): tapped as the question opens. */
export const surelySpent = (s: SpendAsk): string[] => s.have.flatMap(([k], i) => Array.from({ length: Math.min(...s.ways.map((w) => w[i])) }, (_, j) => `${k}${j}`));

/** After a tap on `id`: spent, or no longer. One too many takes the place of the one tapped longest ago that it can. */
export function tapped(s: SpendAsk, picked: string[], id: string): string[] {
  if (picked.includes(id)) return picked.filter((x) => x !== id);
  if (fits(s, [...picked, id])) return [...picked, id];
  const out = picked.find((x) => fits(s, [...picked.filter((y) => y !== x), id]));
  return out === undefined ? picked : [...picked.filter((y) => y !== out), id];
}
/** Would a tap on it do anything? */
export const canTap = (s: SpendAsk, picked: string[], id: string): boolean => picked.includes(id) || tapped(s, picked, id) !== picked;

/** What the engine is answered once they pay the cost, or null. */
export const spentAnswer = (s: SpendAsk, picked: string[]): string[] | null => { const a = picked.map(kindOf); return wayOf(s, a) >= 0 ? a : null; };
/** How much mana it takes, as far as it is known (a hybrid symbol may take more of one than of another). */
export const spendTotal = (s: SpendAsk, picked: string[]): number => { const n = counts(s, picked), open = s.ways.filter((w) => w.every((x, i) => x >= n[i])).map((w) => w.reduce((a, b) => a + b, 0)); return Math.min(...open); };
/** What stays floating. */
export const willHave = (s: SpendAsk, picked: string[]): ManaPool => { const n = counts(s, picked); return Object.fromEntries(s.have.map(([k, h], i) => [k, h - n[i]]).filter(([, h]) => Number(h) > 0)) as ManaPool; };
export const poolOfWay = (s: SpendAsk, way: number[]): string[] => s.have.flatMap(([k], i) => Array.from({ length: way[i] }, () => k as string));

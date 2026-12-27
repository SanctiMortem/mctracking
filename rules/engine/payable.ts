/**
 * 118.3: a player can't pay a cost they don't have all of. The one check of a cost's parts other than its mana,
 * for the costs of casting and activating (live.ts) and those asked for while something resolves (stack/resolve.ts).
 * Pure: `PayEnv` answers for the table as it is at that moment.
 */
import type { Amount, Cost } from '../behaviour/types';

export const isEnergy = (c: Cost): c is Extract<Cost, { kind: 'keyword' }> => c.kind === 'keyword' && /^(energy|\{e\})$/i.test(c.name);
export const energyOf = (c: Extract<Cost, { kind: 'keyword' }>, amount: (a: Amount) => number | null): number | null => (c.amount !== undefined ? amount(c.amount) : ((c.param ?? '').match(/\{E\}/g) ?? ['']).length);

export interface PayEnv {
  /** An amount as a number; null when it can't be worked out (that part isn't judged). */
  amount: (a: Amount) => number | null;
  /** Can they pay this much life in all (119.4, 119.8)? */
  life: (n: number) => boolean;
  energy: () => number;
  /** How many cards are left in their library. */
  library: () => number;
  /** Can the source itself be tapped / untapped for it? */
  source: (kind: 'tap' | 'untap') => boolean;
  /** The permanents that have this many of the counters. */
  holders: (c: Extract<Cost, { kind: 'remove_counters' }>, n: number) => string[];
  /** Can the counters of this part be put (118.3, 614.17b)? Left out: not judged. */
  canPut?: (c: Extract<Cost, { kind: 'put_counters' | 'loyalty' }>) => boolean;
  /** What could pay one part, and how many of them it takes; null: a part that names nothing the engine can count. */
  among: (c: Cost) => { among: string[]; n: number } | null;
}

/**
 * Could all of this be paid now, its mana left out? Every part together: the life of all its parts, and a different
 * object for each thing sacrificed, returned, exiled or discarded (118.10).
 */
export function canPayRest(costs: readonly Cost[], env: PayEnv): boolean {
  let lives = 0, energy = 0;
  const picks: string[][] = [];
  for (const c of costs) {
    if (c.kind === 'mana' || c.kind === 'mana_amount' || c.kind === 'unparsed') continue; // (an unparsed cost: the player's word)
    if (c.kind === 'pay_life') { lives += Math.max(0, env.amount(c.amount) ?? 0); continue; }
    if (isEnergy(c)) { energy += energyOf(c, env.amount) ?? Infinity; continue; }
    if (c.kind === 'one_of') { if (!c.options.some((o) => canPayRest([...costs.filter((x) => x !== c), ...o], env))) return false; continue; }
    if (c.kind === 'tap' || c.kind === 'untap') { if (!env.source(c.kind)) return false; continue; }
    if (c.kind === 'mill') { const n = env.amount(c.amount); if (n !== null && env.library() < n) return false; continue; }
    if (c.kind === 'remove_counters') { const n = env.amount(c.amount); if (n !== null && !env.holders(c, n).length) return false; continue; }
    if ((c.kind === 'put_counters' || c.kind === 'loyalty') && env.canPut?.(c) === false) return false;
    const w = env.among(c);
    if (!w) continue;
    if (w.among.length < w.n) return false;
    // (Tapping, revealing or choosing something doesn't use it up for another part.)
    if (!['tap_other', 'untap_other', 'reveal', 'choose'].includes(c.kind)) for (let k = 0; k < w.n; k++) picks.push(w.among);
  }
  if (lives > 0 && !env.life(lives)) return false;
  if (energy > 0 && energy > env.energy()) return false;
  return eachItsOwn(picks);
}

/** One object never pays two parts (118.10): can every part get its own, out of what could pay it? */
export function eachItsOwn(picks: readonly string[][]): boolean {
  const holds = new Map<string, number>();
  const place = (k: number, seen: Set<string>): boolean => picks[k].some((x) => {
    if (seen.has(x)) return false;
    seen.add(x);
    const h = holds.get(x);
    if (h !== undefined && !place(h, seen)) return false;
    holds.set(x, k);
    return true;
  });
  return picks.every((_, k) => place(k, new Set()));
}

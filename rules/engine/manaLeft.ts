/**
 * What a player may be left with after paying a mana cost out of more mana than it takes (118.3a, 601.2h): the payer
 * chooses which mana is spent, so generic mana paid with {W} or with {G} leaves two different pools. The engine asks
 * only when those pools differ (rules/engine/live.ts `payFloating`).
 */
import { costTotal, MANA_KEYS, payFromPool, payLots, poolTotal, type CostParts, type ManaKey, type SnowPool } from './mana';

/** The mana there is to pay with, by kind, and each way to pay as how many of each kind it spends (in the order of `have`). */
export interface SpendAsk { have: [ManaKey, number][]; ways: number[][] }

/** The pools a payment may leave, told as what is spent. */
export function spendAsk(pool: SnowPool, left: SnowPool[]): SpendAsk {
  const have = MANA_KEYS.filter((k) => (pool[k] ?? 0) > 0).map((k): [ManaKey, number] => [k, pool[k]!]);
  return { have, ways: left.map((p) => have.map(([k, n]) => n - (p[k] ?? 0))) };
}

/** Which way these symbols are ("W", "W", "G"); -1: none of them. */
export const wayOf = (s: SpendAsk, spent: readonly unknown[]): number => s.ways.findIndex((w) => w.reduce((a, b) => a + b, 0) === spent.length && s.have.every(([k], i) => spent.filter((x) => x === k).length === w[i]));

/** More ways to spend than this aren't laid out: the pool pays in its usual order (colourless first, "any" last). */
const MOST = 1500;

/** Is keeping `a` at least as good as keeping `b`: every mana of `b` is there, or mana of any colour in its place? */
function covers(a: SnowPool, b: SnowPool): boolean {
  if ((a.C ?? 0) < (b.C ?? 0)) return false;
  let short = 0;
  for (const k of ['W', 'U', 'B', 'R', 'G'] as ManaKey[]) short += Math.max(0, (b[k] ?? 0) - (a[k] ?? 0));
  if ((a.any ?? 0) - (b.any ?? 0) < short) return false;
  return MANA_KEYS.every((k) => (a.snow?.[k] ?? 0) >= Math.min(b.snow?.[k] ?? 0, a[k] ?? 0));
}

/** This much of a pool, as few of it from snow sources as can be (`snowy`: as many), and the pool without it. */
function parted(pool: SnowPool, n: Partial<Record<ManaKey, number>>, snowy: boolean): { spent: SnowPool; left: SnowPool } {
  const spent: SnowPool = {}, left: SnowPool = {}, spentSnow: SnowPool = {}, leftSnow: SnowPool = {};
  for (const k of MANA_KEYS) {
    const has = pool[k] ?? 0, use = n[k] ?? 0, snow = Math.min(pool.snow?.[k] ?? 0, has);
    const fromSnow = snowy ? Math.min(use, snow) : Math.max(0, use - (has - snow));
    if (use) spent[k] = use;
    if (has - use) left[k] = has - use;
    if (fromSnow) spentSnow[k] = fromSnow;
    if (snow - fromSnow) leftSnow[k] = snow - fromSnow;
  }
  const withIt = (p: SnowPool, s: SnowPool): SnowPool => (Object.keys(s).length ? { ...p, snow: s } : p);
  return { spent: withIt(spent, spentSnow), left: withIt(left, leftSnow) };
}

/** Does exactly this mana pay the cost, none of it over? */
function paysExactly(spent: SnowPool, cost: CostParts): boolean {
  const left = payFromPool(spent, cost);
  if (left && !poolTotal(left)) return true;
  const lots = payLots([spent], cost);
  return !costTotal(lots.rest) && !poolTotal(lots.left[0]);
}

/**
 * The pools this cost can leave, the usual one first; one that is no better than another (a {W} kept where mana of any
 * colour could be) isn't among them. One entry: there is nothing to choose. `before`: what was floating before the
 * player tapped sources for this very payment: when those can pay it, that is what they were tapped for, and the mana
 * that was there stays. Null when the pool doesn't cover the cost.
 */
export function leftovers(pool: SnowPool | undefined, cost: CostParts, before?: SnowPool): SnowPool[] | null {
  const usual = payFromPool(pool, cost);
  const kinds = MANA_KEYS.filter((k) => (pool?.[k] ?? 0) > 0);
  if (!pool || kinds.length < 2 || !costTotal(cost) || poolTotal(pool) <= costTotal(cost)) return usual && [usual];
  const most = costTotal(cost) + cost.hybrid.filter((h) => h.includes('generic2')).length;
  const found: SnowPool[] = [];
  let tried = 0;
  const go = (i: number, n: Partial<Record<ManaKey, number>>, sum: number): boolean => {
    if (i === kinds.length) {
      if (sum < costTotal(cost)) return true;
      if (++tried > MOST) return false;
      for (const snowy of cost.snow ? [false, true] : [false]) {
        const { spent, left } = parted(pool, n, snowy);
        if (paysExactly(spent, cost)) { found.push(left); break; }
      }
      return true;
    }
    const room = kinds.slice(i + 1).reduce((m, k) => m + (pool[k] ?? 0), 0);
    for (let use = Math.max(0, costTotal(cost) - sum - room); use <= Math.min(pool[kinds[i]] ?? 0, most - sum); use++) if (!go(i + 1, { ...n, [kinds[i]]: use }, sum + use)) return false;
    return true;
  };
  if (!go(0, {}, 0) || !found.length) return usual && [usual];
  const best = found.filter((x, i) => !found.some((y, j) => j !== i && covers(y, x) && (!covers(x, y) || j < i)));
  const kept = before && poolTotal(before) ? best.filter((x) => MANA_KEYS.every((k) => (x[k] ?? 0) >= (before[k] ?? 0))) : [];
  const out = kept.length ? kept : best;
  const first = usual ? out.findIndex((x) => MANA_KEYS.every((k) => (x[k] ?? 0) === (usual[k] ?? 0))) : -1;
  return first > 0 ? [out[first], ...out.filter((_, i) => i !== first)] : out;
}

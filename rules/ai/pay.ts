/**
 * How the computer pays a mana cost. The engine's `suggestSources` (rules/engine/mana.ts) picks a simple set of
 * sources; on top of it, here:
 *   - the payment that wastes least: a creature or land that makes a lot of mana isn't tapped for {1} when a small
 *     source does it (mana left over is lost as the step ends, 106.4);
 *   - mana abilities that cost mana themselves (a Signet's {1}, a filter land's {R/G}): used when the plain sources
 *     alone don't pay the cost, each fed by the plain source that is worth least.
 * The list returned is in the order to tap: what feeds a filter comes before it.
 */
import { costTotal, parseCost, payFromPool, poolTotal, sourcesCover, suggestSources, type CostParts, type ManaPool, type ManaSource } from '@/rules/engine/mana';

/** A mana ability with a mana cost of its own ("{1}, {T}: add {G}{W}"). */
export interface FilterSource extends ManaSource {
  /** What it costs to use. */
  mana: string;
}

const made = (xs: ManaSource[]) => xs.reduce((n, s) => n + poolTotal(s.makes), 0);
const ranks = (xs: ManaSource[]) => xs.reduce((n, s) => n + s.rank, 0);

/** The sources to tap for this cost from plain sources only: the fewest mana wasted, then the least to give up. */
function plain(pool: ManaPool | undefined, parts: CostParts, sources: ManaSource[]): ManaSource[] | null {
  const first = suggestSources(pool, parts, sources);
  if (!first || !first.length || !sources.some((s) => poolTotal(s.makes) > 1)) return first;
  const need = costTotal(parts) - poolTotal(pool);
  if (made(first) <= need) return first;
  // The same choice with the small sources first, and with the big ones first: whichever wastes least.
  let best = first;
  for (const order of [(s: ManaSource) => poolTotal(s.makes) * 10 + s.rank, (s: ManaSource) => -poolTotal(s.makes) * 10 + s.rank]) {
    const back = new Map<ManaSource, ManaSource>();
    const got = suggestSources(pool, parts, sources.map((s) => { const c = { ...s, rank: order(s) }; back.set(c, s); return c; }))?.map((c) => back.get(c)!);
    if (got && (made(got) < made(best) || (made(got) === made(best) && ranks(got) < ranks(best)))) best = got;
  }
  return best;
}

/** Most payments tried through filters for one cost (a phone decides this many times a turn). */
const MAX_TRIES = 24;

/** The sources to tap, in order, or null when the cost can't be paid. */
export function choosePayment(pool: ManaPool | undefined, parts: CostParts, sources: ManaSource[], filters: FilterSource[] = []): ManaSource[] | null {
  const direct = plain(pool, parts, sources);
  if (direct || !filters.length) return direct;
  // Not enough mana whatever the colours: nothing to try.
  const gain = filters.reduce((n, f) => n + Math.max(0, poolTotal(f.makes) - costTotal(parseCost(f.mana))), 0);
  if (poolTotal(pool) + made(sources) + gain < costTotal(parts)) return null;
  let tries = 0;
  const go = (from: ManaSource[], left: FilterSource[], fed: Map<ManaSource, ManaSource[]>): ManaSource[] | null => {
    for (let i = 0; i < left.length; i++) {
      const f = left[i];
      const cost = parseCost(f.mana);
      const rest = from.filter((s) => s.iid !== f.iid);
      // One feeder of each sort (what it makes): two Forests are the same choice.
      const seen = new Set<string>();
      for (const s of rest) {
        const sort = `${JSON.stringify(s.makes)}${(s.options ?? []).join('')}`;
        if (seen.has(sort) || poolTotal(s.makes) !== costTotal(cost) || !sourcesCover(undefined, cost, [s])) continue;
        seen.add(sort);
        if (++tries > MAX_TRIES) return null;
        const pair: ManaSource = { iid: f.iid, index: f.index, makes: f.makes, ...(f.options ? { options: f.options } : {}), rank: f.rank + s.rank };
        const now = [...rest.filter((x) => x !== s), pair];
        const chain = new Map(fed).set(pair, [...(fed.get(s) ?? [s])]);
        const got = suggestSources(pool, parts, now);
        // (Filters and what feeds them first: the engine settles every undecided colour as a filter's own cost is paid.)
        if (got) return [...got.filter((g) => chain.has(g)).flatMap((g) => [...chain.get(g)!, g]), ...got.filter((g) => !chain.has(g))];
        const deeper = go(now, left.slice(i + 1), chain);
        if (deeper) return deeper;
      }
    }
    return null;
  };
  // Floating mana feeds the first filter too: a filter paid from the pool.
  for (const f of filters) {
    const after = payFromPool(pool, parseCost(f.mana));
    if (!after) continue;
    const got = suggestSources(after, parts, [...sources.filter((s) => s.iid !== f.iid), f]);
    if (got?.includes(f)) return [f, ...got.filter((g) => g !== f)];
  }
  return go(sources, filters, new Map());
}
